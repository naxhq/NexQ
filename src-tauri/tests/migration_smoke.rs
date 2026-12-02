//! Smoke test for the 3.3.0 migrations (steps 22 jobs, 23 transcript versions) on a COPY of a real database.
//! Ignored; run by hand:
//!   NEXQ_SMOKE_DIR=<folder holding a copy of nexq.db> cargo test --release --test migration_smoke -- --ignored --nocapture
//! It opens the copy through the app's own `DatabaseManager::new` (migrations + workspace steps) and prints the
//! invariants a 3.3.0 database must hold. Never point it at the live app data folder.
//!
//! Decode smoke (no cloud call): NEXQ_SMOKE_AUDIO=<file> decodes a recording through both the retranscribe decoder
//! (`audio::recording_decode`) and the import decoder (`import::decode`) and prints channels and duration.

use nexq_lib::db::DatabaseManager;
use rusqlite::Connection;

fn one(conn: &Connection, sql: &str) -> i64 {
    conn.query_row(sql, [], |r| r.get(0)).unwrap_or(-1)
}

#[test]
#[ignore]
fn migrate_a_copy_and_check_invariants() {
    let dir = std::path::PathBuf::from(std::env::var("NEXQ_SMOKE_DIR").expect("NEXQ_SMOKE_DIR"));
    let manager = DatabaseManager::new(dir).expect("open + migrate");
    let c = manager.connection();
    println!("user_version={}", one(c, "PRAGMA user_version"));
    println!("meetings={}", one(c, "SELECT COUNT(*) FROM meetings"));
    println!("segments={}", one(c, "SELECT COUNT(*) FROM transcript_segments"));
    println!("versions={}", one(c, "SELECT COUNT(*) FROM transcript_versions"));
    println!("active_versions={}", one(c, "SELECT COUNT(*) FROM transcript_versions WHERE is_active = 1"));
    println!("meetings_with_transcript={}", one(c, "SELECT COUNT(DISTINCT meeting_id) FROM transcript_segments"));
    println!(
        "meetings_with_transcript_and_not_exactly_one_active={}",
        one(c, "SELECT COUNT(*) FROM meetings m WHERE EXISTS (SELECT 1 FROM transcript_segments s WHERE s.meeting_id = m.id)
                 AND (SELECT COUNT(*) FROM transcript_versions v WHERE v.meeting_id = m.id AND v.is_active = 1) != 1")
    );
    println!(
        "meetings_with_more_than_one_active={}",
        one(c, "SELECT COUNT(*) FROM (SELECT meeting_id FROM transcript_versions WHERE is_active = 1 GROUP BY meeting_id HAVING COUNT(*) > 1)")
    );
    println!("segments_without_version={}", one(c, "SELECT COUNT(*) FROM transcript_segments WHERE version_id IS NULL"));
    println!(
        "segments_in_a_version_of_another_meeting={}",
        one(c, "SELECT COUNT(*) FROM transcript_segments s JOIN transcript_versions v ON v.id = s.version_id WHERE v.meeting_id != s.meeting_id")
    );
    println!("summaries={}", one(c, "SELECT COUNT(*) FROM meetings WHERE summary IS NOT NULL AND TRIM(summary) != ''"));
    println!("summary_at_set={}", one(c, "SELECT COUNT(*) FROM meetings WHERE summary_at IS NOT NULL"));
    println!(
        "summaries_without_summary_at={}",
        one(c, "SELECT COUNT(*) FROM meetings WHERE summary IS NOT NULL AND TRIM(summary) != '' AND summary_at IS NULL")
    );
    println!("jobs_table_rows={}", one(c, "SELECT COUNT(*) FROM jobs"));
    println!("meetings_source_import={}", one(c, "SELECT COUNT(*) FROM meetings WHERE source = 'import'"));
    println!("meetings_source_live={}", one(c, "SELECT COUNT(*) FROM meetings WHERE source = 'live'"));
    println!("retention_keep_forever={}", one(c, "SELECT COUNT(*) FROM meetings WHERE keep_forever = 1"));
    println!("retention_added_at_null={}", one(c, "SELECT COUNT(*) FROM meetings WHERE added_at IS NULL"));
    println!("retention_transcript_removed_note={}", one(c, "SELECT COUNT(*) FROM meetings WHERE transcript_removed_note IS NOT NULL"));
    println!("retention_recording_removed_note={}", one(c, "SELECT COUNT(*) FROM meetings WHERE recording_removed_note IS NOT NULL"));
    println!("integrity_check={}", c.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0)).unwrap_or_default());
    let fk = c.prepare("PRAGMA foreign_key_check").map(|mut s| s.query_map([], |_| Ok(())).map(|r| r.count()).unwrap_or(0)).unwrap_or(0);
    println!("foreign_key_violations={fk}");
}

#[test]
#[ignore]
fn decode_a_recording_both_ways() {
    let path = std::path::PathBuf::from(std::env::var("NEXQ_SMOKE_AUDIO").expect("NEXQ_SMOKE_AUDIO"));
    let name = path.file_name().unwrap().to_string_lossy().to_string();
    let t = std::time::Instant::now();
    let pcm = nexq_lib::audio::recording_decode::decode_recording(&path).expect("retranscribe decoder");
    println!(
        "RETRANSCRIBE decode {name}: layout={:?} channels={} rate={} samples/ch={} duration={:.3}s (took {:.2}s)",
        pcm.layout, pcm.channels.len(), pcm.sample_rate, pcm.len(), pcm.len() as f64 / pcm.sample_rate as f64, t.elapsed().as_secs_f64()
    );
    for (i, ch) in pcm.channels.iter().enumerate() {
        let peak = ch.iter().map(|s| (*s as i32).abs()).max().unwrap_or(0);
        let rms = (ch.iter().map(|s| (*s as f64).powi(2)).sum::<f64>() / ch.len().max(1) as f64).sqrt();
        println!("  channel {i}: peak={peak} rms={rms:.0}");
    }
    let t = std::time::Instant::now();
    let mut ticks = 0;
    let decoded = nexq_lib::import::decode::decode_file(&path, &mut |_p| { ticks += 1; true }).expect("import decoder");
    println!("IMPORT decode {name}: mono samples={} duration_ms={} (took {:.2}s, {} progress ticks)", decoded.samples.len(), decoded.duration_ms, t.elapsed().as_secs_f64(), ticks);
}
