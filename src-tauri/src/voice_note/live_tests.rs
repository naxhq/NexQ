use std::sync::Mutex;

use super::*;

/// What a fake engine does.
#[derive(Clone, Copy, PartialEq)]
pub enum Fake {
    /// One line: how many samples it was given.
    Counts,
    Silent,
    FailsToOpen,
    Fails,
    Panics,
    /// Takes nothing and never answers, until aborted.
    Stuck,
}

struct FakeEngine {
    does: Fake,
    heard: usize,
    abort: Arc<AtomicBool>,
}

impl LiveEngine for FakeEngine {
    fn push(&mut self, samples: &[i16]) -> Result<(), String> {
        match self.does {
            Fake::Fails => return Err("broke".into()),
            Fake::Panics => panic!("the engine"),
            Fake::Stuck => {
                while !self.abort.load(Ordering::SeqCst) {
                    std::thread::sleep(Duration::from_millis(2));
                }
                return Err("aborted".into());
            }
            _ => self.heard += samples.len(),
        }
        Ok(())
    }
    fn finish(self: Box<Self>) -> Result<Ready, String> {
        Ok(Ready::Lines(if self.does == Fake::Counts { vec![format!("{} samples", self.heard)] } else { Vec::new() }))
    }
}

/// A session with a fake engine, the channel to it and the flag that stops it.
pub fn fake(does: Fake) -> (LiveSession, std_mpsc::Sender<Vec<i16>>, Arc<AtomicBool>) {
    let seen = Arc::new(Mutex::new(None));
    let kept = seen.clone();
    let (session, audio) = LiveSession::start(move |abort| {
        *kept.lock().unwrap() = Some(abort.clone());
        if does == Fake::FailsToOpen {
            return Err("no model".into());
        }
        Ok(Box::new(FakeEngine { does, heard: 0, abort }) as Box<dyn LiveEngine>)
    })
    .unwrap();
    let abort = session.abort.clone();
    (session, audio, abort)
}

/// The session's lines for `samples` sent in one piece and then ended.
fn heard(does: Fake, samples: usize) -> Ended {
    let (session, audio, _) = fake(does);
    let _ = audio.send(vec![1; samples]);
    drop(audio);
    session.finish(samples, &|| true, Duration::from_millis(100))
}

#[test]
fn a_session_hears_all_of_the_take_and_says_how_it_ended() {
    assert_eq!(heard(Fake::Counts, 40_000), Ended::Ready(Ready::Lines(vec!["40000 samples".into()])));
    assert_eq!(heard(Fake::Silent, 100), Ended::Ready(Ready::Lines(Vec::new())));
    assert_eq!(heard(Fake::FailsToOpen, 100), Ended::Failed("no model".into()));
    assert_eq!(heard(Fake::Fails, 100), Ended::Failed("broke".into()));
    assert_eq!(heard(Fake::Panics, 100), Ended::Failed("the engine crashed".into()));
}

#[test]
fn a_stuck_engine_never_holds_the_sender_and_is_given_up_on() {
    let (session, audio, abort) = fake(Fake::Stuck);
    // A whole take, chunk by chunk as the microphone gives it: no send waits.
    let started = Instant::now();
    for _ in 0..(10 * 60 * 100) {
        audio.send(vec![0; 160]).unwrap();
    }
    assert!(started.elapsed() < Duration::from_secs(5));
    assert_eq!(session.behind(1_000), 1_000);
    drop(audio);
    // The stall time plus twice what is still waiting (nothing here, as the total says).
    assert_eq!(session.finish(0, &|| true, Duration::from_millis(100)), Ended::Failed("the engine stopped answering".into()));
    assert!(abort.load(Ordering::SeqCst), "given up on: told to stop");
}

#[test]
fn a_cancel_ends_the_wait_and_stops_the_engine() {
    let (session, audio, abort) = fake(Fake::Stuck);
    audio.send(vec![0; 160]).unwrap();
    drop(audio);
    assert_eq!(session.finish(160, &|| false, STALL), Ended::Cancelled);
    assert!(abort.load(Ordering::SeqCst));

    // Dropping a session that is still being fed stops it without waiting for it.
    let (session, audio, abort) = fake(Fake::Stuck);
    audio.send(vec![0; 160]).unwrap();
    drop(session);
    assert!(abort.load(Ordering::SeqCst));
    drop(audio);
}

#[test]
fn an_engine_that_hears_the_same_way_is_kept_and_another_hears_the_take_from_its_start() {
    let mut live: Option<(&str, LiveSession)> = None;
    let mut opened = Vec::new();
    let mut tapped = Vec::new();
    let mut aborts = Vec::new();
    for spec in [Some("parakeet en"), Some("parakeet en"), Some("parakeet de"), None, None] {
        retune(
            &mut live,
            spec,
            |spec| {
                opened.push(spec);
                let (session, audio, abort) = fake(Fake::Counts);
                aborts.push(abort);
                Some((session, audio))
            },
            |tap| tapped.push(tap.is_some()),
        );
    }
    // The same spec again: nothing happens. Another: a new one, replayed. A service: none.
    assert_eq!(opened, ["parakeet en", "parakeet de"]);
    assert_eq!(tapped, [true, true, false]);
    assert!(aborts.iter().all(|a| a.load(Ordering::SeqCst)) && live.is_none());
}

fn words_of(term: &str) -> Vec<String> {
    vec![term.to_string()]
}

#[test]
fn an_upload_encoded_while_recording_is_the_one_made_after() {
    let take: Vec<i16> = (0..48_000).map(|n| ((n as f64 * 0.05).sin() * 8_000.0) as i16).collect();
    let (session, audio) = open(LiveSpec::Upload).unwrap();
    for chunk in take.chunks(480) {
        audio.send(chunk.to_vec()).unwrap();
    }
    drop(audio);
    let ahead = crate::audio::encoder::encode_mono_samples_to_opus(&take).unwrap();
    assert_eq!(session.finish(take.len(), &|| true, STALL), Ended::Ready(Ready::Upload(ahead)));
}

#[test]
fn nothing_is_sent_to_a_service_before_save_and_vocabulary_matters_only_to_whisper() {
    use crate::import::cloud::{DeepgramRequest, WhisperRequest};
    let deepgram = FileProvider::Deepgram(DeepgramRequest { base_url: "u".into(), api_key: "k".into(), model: "nova-3".into(), language: "en".into(), keyterms: vec![] });
    let groq = FileProvider::Whisper(WhisperRequest {
        service: "Groq".into(),
        base_url: "u".into(),
        api_key: "k".into(),
        model: "whisper-large-v3".into(),
        language: None,
        prompt: String::new(),
        retry_base: Duration::from_secs(1),
    });
    // Nothing to send with: the Whisper services get nothing done ahead, Deepgram's upload is
    // only encoded, by a spec that knows no address and no key.
    assert!(deepgram.sends_audio_away() && groq.sends_audio_away());
    assert_eq!(LiveSpec::of(&groq, "en-US", &[]), None);
    assert_eq!(LiveSpec::of(&deepgram, "en-US", &words_of("NexQ")), Some(LiveSpec::Upload));

    let words = words_of("NexQ");
    let onnx = FileProvider::Onnx { model_dir: "m".into() };
    assert_eq!(LiveSpec::of(&onnx, "en-US", &[]), LiveSpec::of(&onnx, "en-US", &words));
    assert_ne!(LiveSpec::of(&onnx, "en-US", &[]), LiveSpec::of(&onnx, "de-DE", &[]));
    let whisper = FileProvider::WhisperCpp { model_path: "w".into() };
    assert_ne!(LiveSpec::of(&whisper, "en-US", &[]), LiveSpec::of(&whisper, "en-US", &words));
}

#[test]
fn only_whisper_ever_prefers_the_whole_take() {
    let whisper = LiveSpec::Whisper { model_path: "w".into(), language: "en".into(), prompt: String::new() };
    let onnx = LiveSpec::Onnx { model_dir: "m".into(), language: "en".into() };
    let minutes = 60 * SECOND;
    assert!(whisper.whole_take_is_faster(2 * minutes, 2 * minutes), "nothing heard yet");
    assert!(!whisper.whole_take_is_faster(20 * SECOND, 2 * minutes), "a tail");
    assert!(!whisper.whole_take_is_faster(minutes / 2 + 1, 2 * minutes), "less than half");
    assert!(!onnx.whole_take_is_faster(2 * minutes, 2 * minutes));
}

// ---- cutting a running take

/// Speech where the sample is loud, as a stand-in for a detector.
struct Loud;
impl Vad for Loud {
    fn push_window(&mut self, window: &[f32]) -> bool {
        window.iter().map(|s| s.abs()).fold(0.0, f32::max) > 0.05
    }
    fn reset(&mut self) {}
    fn name(&self) -> &'static str {
        "loud"
    }
}

/// Audio of `(seconds, speaking)` stretches; every speech sample differs from its neighbours, so a
/// lost or repeated one shows.
fn audio(stretches: &[(f64, bool)]) -> Vec<i16> {
    let mut out = Vec::new();
    for &(secs, speaking) in stretches {
        for _ in 0..(secs * SECOND as f64) as usize {
            let n = out.len();
            out.push(if speaking { 4_000 + (n % 9_973) as i16 } else { 0 });
        }
    }
    out
}

/// The pieces of `samples` fed 100 ms at a time.
fn pieces(rules: CutRules, samples: &[i16]) -> Vec<Vec<i16>> {
    let mut cutter = Cutter::new(rules, Box::new(Loud));
    let mut out: Vec<Vec<i16>> = samples.chunks(FEED).flat_map(|c| cutter.push(c)).collect();
    out.extend(cutter.finish());
    out
}

#[test]
fn whisper_pieces_touch_end_to_end_and_are_cut_in_pauses() {
    let take = audio(&[(10.0, true), (1.0, false), (8.0, true), (1.0, false), (20.0, true), (0.8, false), (3.0, true)]);
    let cut = pieces(WHISPER_CUTS, &take);
    assert_eq!(cut.concat(), take, "no sample lost or repeated");
    // The pause at 10 s comes too early (under 15 s), the one at 19 s cuts; then the one after 20 s more.
    assert_eq!(cut.len(), 3, "{:?}", cut.iter().map(Vec::len).collect::<Vec<_>>());
    for piece in &cut[..2] {
        assert!(piece.len() >= 15 * SECOND && piece.len() <= 28 * SECOND);
        assert_eq!(piece[piece.len() - 1], 0, "ends in a pause");
    }
}

#[test]
fn speech_without_a_pause_is_cut_at_the_longest_piece() {
    let take = audio(&[(70.0, true)]);
    let cut = pieces(WHISPER_CUTS, &take);
    assert_eq!(cut.concat(), take);
    assert_eq!(cut.len(), 3);
    assert!(cut.iter().all(|p| p.len() <= 28 * SECOND));
}

#[test]
fn stretches_of_speech_leave_long_silence_behind() {
    let take = audio(&[(20.0, false), (3.0, true), (0.5, false), (2.0, true), (20.0, false), (4.0, true), (30.0, false)]);
    let cut = pieces(SHERPA_CUTS, &take);
    assert_eq!(cut.len(), 2, "{:?}", cut.iter().map(Vec::len).collect::<Vec<_>>());
    // All the speech is in the pieces, once.
    let speech = |s: &[i16]| s.iter().copied().filter(|&x| x != 0).collect::<Vec<_>>();
    assert_eq!(speech(&cut.concat()), speech(&take));
    assert!(cut[0].len() < 8 * SECOND && cut[1].len() < 7 * SECOND, "the silence around them is not run");
    // A silent take gives nothing to run.
    assert!(pieces(SHERPA_CUTS, &audio(&[(40.0, false)])).is_empty());
    assert!(pieces(WHISPER_CUTS, &audio(&[(40.0, false)])).is_empty());
}

#[test]
fn pieces_are_heard_as_they_close_and_the_tail_at_the_end() {
    let take = audio(&[(16.0, true), (1.0, false), (5.0, true)]);
    let lengths = Arc::new(Mutex::new(Vec::new()));
    let seen = lengths.clone();
    let mut engine = Box::new(Pieces {
        cutter: Cutter::new(WHISPER_CUTS, Box::new(Loud)),
        lines: Vec::new(),
        hear: Box::new(move |piece| {
            seen.lock().unwrap().push(piece.len());
            Ok(vec![format!("piece {}", seen.lock().unwrap().len())])
        }),
    });
    for chunk in take.chunks(FEED) {
        engine.push(chunk).unwrap();
    }
    assert_eq!(lengths.lock().unwrap().len(), 1, "the first piece before Save");
    assert_eq!(engine.finish().unwrap(), Ready::Lines(vec!["piece 1".into(), "piece 2".into()]));
    assert_eq!(lengths.lock().unwrap().iter().sum::<usize>(), take.len());
}

// ---- with a real model ----

/// Words only, lower case: what is compared.
fn words(text: &str) -> Vec<String> {
    text.to_lowercase().split(|c: char| !c.is_alphanumeric() && c != '\'').filter(|w| !w.is_empty()).map(str::to_string).collect()
}

/// Word error rate of `text` against `reference`.
fn wer(reference: &str, text: &str) -> f64 {
    let (r, h) = (words(reference), words(text));
    let mut row: Vec<usize> = (0..=h.len()).collect();
    for (i, expected) in r.iter().enumerate() {
        let mut above_left = row[0];
        row[0] = i + 1;
        for (j, got) in h.iter().enumerate() {
            let best = (above_left + usize::from(expected != got)).min(row[j] + 1).min(row[j + 1] + 1);
            above_left = row[j + 1];
            row[j + 1] = best;
        }
    }
    row[h.len()] as f64 / r.len().max(1) as f64
}

/// Process CPU time so far, in seconds.
#[cfg(windows)]
fn cpu_secs() -> f64 {
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Threading::{GetCurrentProcess, GetProcessTimes};
    let (mut a, mut b, mut kernel, mut user) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
    // SAFETY: four FILETIMEs to fill, on this process.
    let _ = unsafe { GetProcessTimes(GetCurrentProcess(), &mut a, &mut b, &mut kernel, &mut user) };
    let secs = |t: FILETIME| ((t.dwHighDateTime as u64) << 32 | t.dwLowDateTime as u64) as f64 / 1e7;
    secs(kernel) + secs(user)
}
#[cfg(not(windows))]
fn cpu_secs() -> f64 {
    0.0
}

/// The time from Save to text, live and whole-take, on takes of about 60 and 113 s built from
/// the WAV files of a folder: joined with pauses, and end to end without. Audio is fed at the
/// pace of a microphone.
///
/// `NEXQ_PARAKEET_DIR=<model dir> NEXQ_TEST_WAVS=<folder or one file> cargo test --lib live_against_whole_take -- --ignored --nocapture`
/// `NEXQ_EVAL_SECS=60,113`; `NEXQ_EVAL_LANGUAGE` (default en-US). `NEXQ_EVAL_REFERENCES`: a folder
/// with what is said in each WAV (`<name>.txt`), for the error rates against it.
#[test]
#[ignore]
fn live_against_whole_take() {
    let env = |name: &str| std::env::var(name).ok().filter(|v| !v.is_empty());
    let model = PathBuf::from(env("NEXQ_PARAKEET_DIR").expect("set NEXQ_PARAKEET_DIR"));
    let wavs = PathBuf::from(env("NEXQ_TEST_WAVS").expect("set NEXQ_TEST_WAVS"));
    let language = env("NEXQ_EVAL_LANGUAGE").unwrap_or_else(|| "en-US".to_string());
    let lengths: Vec<usize> = env("NEXQ_EVAL_SECS").unwrap_or_else(|| "60,113".into()).split(',').map(|s| s.trim().parse().unwrap()).collect();
    crate::ort_runtime::ensure_loaded().expect("ONNX Runtime");
    let mut files: Vec<PathBuf> = if wavs.is_dir() {
        std::fs::read_dir(&wavs).expect("wavs").flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "wav")).collect()
    } else {
        vec![wavs]
    };
    files.sort();
    let clips: Vec<Vec<i16>> = files.iter().map(|f| crate::import::decode::decode_file(f, &mut |_| true).expect("decode").samples).collect();
    let runtime = tokio::runtime::Runtime::new().unwrap();
    let provider = FileProvider::Onnx { model_dir: model };

    let references: Vec<Option<String>> = files
        .iter()
        .map(|f| env("NEXQ_EVAL_REFERENCES").and_then(|dir| std::fs::read_to_string(PathBuf::from(dir).join(f.with_extension("txt").file_name()?)).ok()))
        .collect();

    let mut worse = Vec::new();
    for (secs, pause) in lengths.iter().flat_map(|&s| [(s, 0.8), (s, 0.0)]) {
        // Whole clips, so that what is said is known.
        let mut take = Vec::new();
        let mut said = Vec::new();
        for (clip, reference) in clips.iter().zip(&references).cycle() {
            take.extend_from_slice(clip);
            take.resize(take.len() + (pause * SECOND as f64) as usize, 0);
            said.push(reference.clone());
            if take.len() >= secs * SECOND {
                break;
            }
        }
        let secs = take.len() as f64 / SECOND as f64;
        let said: Option<Vec<String>> = said.into_iter().collect();

        // As today: the model loads and the whole take runs after Save.
        let (started, cpu) = (Instant::now(), cpu_secs());
        let whole = crate::import::transcribe::transcribe(runtime.handle(), &provider, &take, &language, &[], &|| Ok(()), &|_| {}).expect("whole take");
        let (before_ms, before_cpu) = (started.elapsed().as_millis(), cpu_secs() - cpu);
        let whole: Vec<&str> = whole.lines.iter().map(|l| l.text.as_str()).collect();
        let whole = whole.join(" ");

        let spec = LiveSpec::of(&provider, &language, &[]).unwrap();
        // Fed at the pace of a microphone.
        let cpu = cpu_secs();
        let (session, audio) = open(spec).unwrap();
        let fed = Instant::now();
        for (n, chunk) in take.chunks(FEED).enumerate() {
            std::thread::sleep((Duration::from_millis(100 * n as u64)).saturating_sub(fed.elapsed()));
            audio.send(chunk.to_vec()).unwrap();
        }
        let during_cpu = cpu_secs() - cpu;
        let behind = session.behind(take.len()) as f64 / SECOND as f64;
        let saved = Instant::now();
        drop(audio);
        let Ended::Ready(Ready::Lines(lines)) = session.finish(take.len(), &|| true, STALL) else { panic!("the live session failed") };
        let after_ms = saved.elapsed().as_millis();
        let live = lines.join(" ");

        println!(
            "{secs:.0} s, pauses {pause} s: whole take {before_ms} ms ({before_cpu:.1} CPU s); live {after_ms} ms, {behind:.1} s behind at Save, {during_cpu:.1} CPU s while recording ({:.2} cores); \
             WER live vs whole {:.2}%, {} / {} words",
            during_cpu / secs,
            100.0 * wer(&whole, &live),
            words(&live).len(),
            words(&whole).len()
        );
        if let Some(said) = said {
            let said = said.join(" ");
            let (whole_wer, live_wer) = (wer(&said, &whole), wer(&said, &live));
            println!("  WER vs what is said: whole {:.2}%, live {:.2}%", 100.0 * whole_wer, 100.0 * live_wer);
            // Without any pause, languages change mid-sentence: the two cut at different places,
            // the model guesses, and either can be ahead. One language must hold up.
            if pause > 0.0 || clips.len() == 1 {
                worse.push((secs, pause, live_wer - whole_wer));
            }
        }
        if env("NEXQ_EVAL_TEXT").is_some() {
            println!("  whole: {whole}\n  live:  {live}");
        }
    }

    for (secs, pause, by) in worse {
        assert!(by < 0.05, "{secs:.0} s, pauses {pause} s: the live text is worse than the whole take's by {:.1} points", 100.0 * by);
    }

    // What encoding a Deepgram upload after Save would cost, and what is left of it when it is
    // encoded while recording.
    let take: Vec<i16> = clips.iter().flatten().copied().cycle().take(113 * SECOND).collect();
    let started = Instant::now();
    let opus = crate::audio::encoder::encode_mono_samples_to_opus(&take).expect("opus");
    println!("Opus encode of 113 s after Save: {} ms, {} KB", started.elapsed().as_millis(), opus.len() / 1024);
    let (session, audio) = open(LiveSpec::Upload).unwrap();
    for chunk in take.chunks(FEED) {
        audio.send(chunk.to_vec()).unwrap();
    }
    std::thread::sleep(Duration::from_secs(3)); // as if it had been recorded
    let started = Instant::now();
    drop(audio);
    let Ended::Ready(Ready::Upload(ahead)) = session.finish(take.len(), &|| true, STALL) else { panic!("no upload") };
    println!("  encoded while recording: {} ms after Save", started.elapsed().as_millis());
    assert_eq!(ahead, opus);
}
