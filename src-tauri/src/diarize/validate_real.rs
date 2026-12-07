//! Runs "Recognize people" on a COPY of a real database, with the real recordings (read in place), the real speech
//! detector and the real speaker model, and prints what the review says. Not part of the normal test run:
//!
//! ```text
//! NEXQ_VALIDATE_DB=<copy of nexq.db> NEXQ_SPEAKER_MODEL=<campplus .onnx> NEXQ_VALIDATE_MEETINGS=id1,id2 \
//!   cargo test --release --lib validate_real -- --ignored --nocapture
//! ```
//!
//! Meeting ids may be prefixes. The database must be a copy: the run writes to it.

use std::path::Path;
use std::sync::{Arc, Mutex};

use rusqlite::{params, Connection};

use super::apply::{self, Action, ReviewDecision};
use super::cluster::cosine;
use super::memory;
use super::past::{self, Outcome, SpeakersHost, SpeakersParams};
use super::pipeline::Embed;
use super::review;
use crate::audio::recording_decode::RecordingPcm;
use crate::jobs::engine::{JobCtx, JobDb};
use crate::jobs::store::{self, JobKind};
use crate::stt::vad::Vad;
use crate::user_error::UserError;

struct RealHost {
    db: Arc<Mutex<Connection>>,
    model: String,
}

impl SpeakersHost for RealHost {
    fn db(&self) -> Arc<dyn JobDb> {
        self.db.clone()
    }
    fn decode(&self, path: &Path) -> Result<RecordingPcm, String> {
        crate::audio::recording_decode::decode_recording(path)
    }
    fn embedder(&self) -> Result<Box<dyn Embed>, UserError> {
        let e = crate::diarize::embedder::SpeakerEmbedder::load(Path::new(&self.model)).map_err(|e| UserError::because("speakers.modelFailed", e))?;
        Ok(Box::new(e))
    }
    fn vad(&self) -> Box<dyn Vad> {
        crate::stt::vad::create()
    }
    fn memory_on(&self) -> bool {
        true
    }
    fn forget_generation(&self) -> u64 {
        0
    }
    fn finished(&self, _outcome: &Outcome) {}
}

fn matrix(title: &str, prints: &std::collections::BTreeMap<String, super::voiceprint::Voiceprint>) {
    println!("  {title}");
    let keys: Vec<&String> = prints.keys().collect();
    print!("    {:>10}", "");
    for k in &keys {
        print!(" {:>9}", k.trim_start_matches("them:"));
    }
    println!();
    for a in &keys {
        print!("    {:>10}", a.trim_start_matches("them:"));
        for b in &keys {
            print!(" {:>9.3}", cosine(&prints[*a].embedding, &prints[*b].embedding));
        }
        println!("  ({:.0} s)", prints[*a].seconds);
    }
}

fn show_review(r: &review::RecognizeReview) {
    for s in &r.speakers {
        let cands: Vec<String> = s.candidates.iter().map(|c| format!("{} {}% ({:.3})", c.label, c.pct, c.score)).collect();
        let names: Vec<String> = s.name_matches.iter().map(|n| format!("{} {:?}%", n.label, n.pct)).collect();
        println!(
            "  {:<10} {:<14} {:<10} talk {:>5.1} min  clip {:?}  candidates [{}]  same name [{}]  reason {:?}",
            s.speaker_id,
            s.label,
            format!("{:?}", s.status),
            s.talk_ms as f64 / 60_000.0,
            s.clip.map(|c| (c.start_ms / 1000, c.end_ms / 1000)),
            cands.join(", "),
            names.join(", "),
            s.reason.as_ref().map(|r| (&r.code, &r.params))
        );
    }
    for p in &r.same_voice {
        println!("  SAME VOICE: {} and {} ({:.3})", p.a, p.b, p.score);
    }
    if r.same_voice.is_empty() {
        println!("  (no pair sounds like one voice)");
    }
}

#[test]
#[ignore = "needs NEXQ_VALIDATE_DB (a copy), NEXQ_SPEAKER_MODEL and NEXQ_VALIDATE_MEETINGS"]
fn validate_real() {
    let db_path = std::env::var("NEXQ_VALIDATE_DB").expect("NEXQ_VALIDATE_DB");
    let model = std::env::var("NEXQ_SPEAKER_MODEL").expect("NEXQ_SPEAKER_MODEL");
    let wanted = std::env::var("NEXQ_VALIDATE_MEETINGS").expect("NEXQ_VALIDATE_MEETINGS");
    let conn = Connection::open(&db_path).unwrap();
    // The copy may be older than this build.
    crate::db::workspace_migrations::run_steps(&conn, None, crate::db::workspace_migrations::STEPS).unwrap();
    let host = RealHost { db: Arc::new(Mutex::new(conn)), model };
    for prefix in wanted.split(',').filter(|p| !p.is_empty()) {
        let id: String = host.db.lock().unwrap().query_row("SELECT id FROM meetings WHERE id LIKE ?1 || '%'", params![prefix], |r| r.get(0)).unwrap();
        let title: String = host.db.lock().unwrap().query_row("SELECT title FROM meetings WHERE id = ?1", params![id], |r| r.get(0)).unwrap();
        println!("\n=== {id} {title}");
        let before_prints = memory::meeting_prints(&host.db.lock().unwrap(), &id).unwrap();
        matrix("voices stored before (what the old job read)", &before_prints);
        // The old voices are what the old reading made: read them again the new way.
        // NEXQ_VALIDATE_KEEP_PRINTS=1 keeps them, as the owner's own database would: the job must then replace or drop them.
        if std::env::var("NEXQ_VALIDATE_KEEP_PRINTS").is_err() {
            for key in before_prints.keys() {
                memory::forget_meeting_print(&host.db.lock().unwrap(), &id, key).unwrap();
            }
        }
        let params_json = serde_json::to_value(SpeakersParams { meeting_id: id.clone(), title: title.clone(), base_version_id: None, recognize: true }).unwrap();
        let job = store::enqueue(&host.db.lock().unwrap(), JobKind::Speakers, Some(past::PROVIDER), &params_json).unwrap();
        let ctx = JobCtx::for_test(job, Arc::new(Default::default()), Arc::new(Default::default()), Arc::new(Mutex::new(Vec::new())));
        let run = past::recognize(&host, &ctx, &SpeakersParams { meeting_id: id.clone(), title, base_version_id: None, recognize: true });
        let run = match run {
            Ok(run) => run,
            Err(e) => {
                println!("  the job failed: {e:?}");
                continue;
            }
        };
        let t = &run.timings;
        println!(
            "  timing: decode {:?}, model load {:?}, separate {:?}, speech detection {:?}, speaker model {:?} over {} voice(s) / {:.0} s of speech, total {:?}",
            t.decode, t.model_load, t.separate, t.vad, t.embed, t.speakers_read, t.speech_seconds, t.total
        );
        println!("  outcome: kind {:?}, speakers {}, learned {:?}", run.outcome.kind, run.outcome.speakers, run.outcome.learned);
        let after_prints = memory::meeting_prints(&host.db.lock().unwrap(), &id).unwrap();
        matrix("voices read now (clean clips)", &after_prints);
        let r = review::build(&host.db.lock().unwrap(), &id).unwrap();
        show_review(&r);

        // A simulated confirm: the first speaker with a leading candidate is given to that person, then undone.
        let target = r.speakers.iter().find_map(|s| s.candidates.first().filter(|_| s.speaker_id != memory::YOU_ID).map(|c| (s.speaker_id.clone(), c.person_id.clone(), c.label.clone())));
        if let Some((speaker, person, label)) = target {
            let conf = |conn: &Connection| memory::list_people(conn).unwrap().into_iter().find(|p| p.id == person).map(|p| (p.confidence, p.confidence_parts.samples, p.confidence_parts.seconds, p.confidence_parts.agreement));
            let before = conf(&host.db.lock().unwrap());
            let done = apply::apply(&host.db.lock().unwrap(), &id, &[ReviewDecision { speaker_id: speaker.clone(), action: Action::Person { person_id: person.clone() } }]).unwrap();
            let after = conf(&host.db.lock().unwrap());
            println!("  confirm {speaker} as {label}: confidence (percent, samples, seconds, agreement) {before:?} -> {after:?}  {done:?}");
            let undone = apply::undo(&host.db.lock().unwrap(), &id, &done.undo_id).unwrap();
            println!("  undo: {undone}, confidence back to {:?}", conf(&host.db.lock().unwrap()));
        }
    }
}
