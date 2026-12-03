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
    let fk = foreign_key_violations(c);
    println!("foreign_key_violations={fk}");
    assert_eq!(fk, 0, "foreign key violations after the upgrade");
}

/// FNV-1a over every value of every row of `sql`, in the order it returns them.
fn hash_rows(conn: &Connection, sql: &str) -> u64 {
    use rusqlite::types::ValueRef;
    let mut h: u64 = 0xcbf29ce484222325;
    let mut mix = |bytes: &[u8]| {
        for b in bytes {
            h ^= *b as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
        h ^= 0xff;
        h = h.wrapping_mul(0x100000001b3);
    };
    let mut stmt = conn.prepare(sql).unwrap();
    let cols = stmt.column_count();
    let mut rows = stmt.query([]).unwrap();
    while let Some(row) = rows.next().unwrap() {
        for i in 0..cols {
            match row.get_ref(i).unwrap() {
                ValueRef::Null => mix(b"\x00null"),
                ValueRef::Integer(v) => mix(&v.to_le_bytes()),
                ValueRef::Real(v) => mix(&v.to_le_bytes()),
                ValueRef::Text(t) => mix(t),
                ValueRef::Blob(b) => mix(b),
            }
        }
    }
    h
}

fn table_exists(conn: &Connection, name: &str) -> bool {
    one(conn, &format!("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = '{name}'")) == 1
}

#[derive(Debug, PartialEq)]
struct Fingerprint {
    user_version: i64,
    meetings: i64,
    segments: i64,
    versions: i64,
    /// id, meeting, text, speaker, time of every segment.
    segment_hash: u64,
    /// id, title, start, duration, summary of every meeting (the columns every schema has).
    meeting_hash: u64,
    integrity: String,
}

fn fingerprint(conn: &Connection) -> Fingerprint {
    Fingerprint {
        user_version: one(conn, "PRAGMA user_version"),
        meetings: one(conn, "SELECT COUNT(*) FROM meetings"),
        segments: one(conn, "SELECT COUNT(*) FROM transcript_segments"),
        versions: if table_exists(conn, "transcript_versions") { one(conn, "SELECT COUNT(*) FROM transcript_versions") } else { 0 },
        segment_hash: hash_rows(conn, "SELECT id, meeting_id, text, speaker, timestamp_ms FROM transcript_segments ORDER BY id"),
        meeting_hash: hash_rows(conn, "SELECT id, title, start_time, duration_seconds, summary FROM meetings ORDER BY id"),
        integrity: conn.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0)).unwrap_or_default(),
    }
}

/// Every table, every row, every value, in a stable order: what "a rerun changes nothing" is measured on.
fn whole_database_hash(conn: &Connection) -> Vec<(String, i64, u64)> {
    let mut names: Vec<String> = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .unwrap()
        .query_map([], |r| r.get::<_, String>(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    names.sort();
    names
        .into_iter()
        .map(|t| {
            let count = one(conn, &format!("SELECT COUNT(*) FROM \"{t}\""));
            // by rowid where the table has one (virtual and WITHOUT ROWID tables are read in their own order)
            let ordered = format!("SELECT * FROM \"{t}\" ORDER BY rowid");
            let sql = if conn.prepare(&ordered).is_ok() { ordered } else { format!("SELECT * FROM \"{t}\"") };
            let hash = hash_rows(conn, &sql);
            (t, count, hash)
        })
        .collect()
}

fn foreign_key_violations(conn: &Connection) -> usize {
    let mut stmt = conn.prepare("PRAGMA foreign_key_check").expect("foreign_key_check");
    let rows = stmt.query_map([], |_| Ok(())).expect("foreign_key_check rows");
    rows.count()
}

/// Every table that exists, every row and value, but without the columns in `skip_columns` ("table.column")
/// and the tables in `skip_tables`: what "the upgrade changed nothing else" is measured on.
fn whole_database_hash_excluding(conn: &Connection, skip_tables: &[&str], skip_columns: &[&str]) -> Vec<(String, i64, u64)> {
    let names: Vec<String> = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .unwrap()
        .query_map([], |r| r.get::<_, String>(0))
        .unwrap()
        .map(Result::unwrap)
        .filter(|t| !skip_tables.contains(&t.as_str()))
        .collect();
    names
        .into_iter()
        .map(|t| {
            let columns: Vec<String> = conn
                .prepare(&format!("SELECT name FROM pragma_table_info('{t}') ORDER BY cid"))
                .unwrap()
                .query_map([], |r| r.get::<_, String>(0))
                .unwrap()
                .map(Result::unwrap)
                .filter(|c| !skip_columns.contains(&format!("{t}.{c}").as_str()))
                .collect();
            let list = columns.iter().map(|c| format!("\"{c}\"")).collect::<Vec<_>>().join(", ");
            let count = one(conn, &format!("SELECT COUNT(*) FROM \"{t}\""));
            let ordered = format!("SELECT {list} FROM \"{t}\" ORDER BY rowid");
            let sql = if conn.prepare(&ordered).is_ok() { ordered } else { format!("SELECT {list} FROM \"{t}\"") };
            (t, count, hash_rows(conn, &sql))
        })
        .collect()
}

/// Before and after the migrations of this version on a COPY of the real database (`NEXQ_SMOKE_DIR`): same
/// counts and segment hashes, integrity ok, calendar step in place, and a second run changes nothing at all.
#[test]
#[ignore]
fn migrate_a_copy_and_compare_before_and_after() {
    let dir = std::path::PathBuf::from(std::env::var("NEXQ_SMOKE_DIR").expect("NEXQ_SMOKE_DIR"));
    // The calendar step adds one column (meetings.calendar_event) and records itself in schema_steps; nothing
    // else in the database may change, so the rest is hashed before and after, table by table.
    const NEW_COLUMNS: &[&str] = &["meetings.calendar_event"];
    const NEW_TABLES: &[&str] = &["schema_steps"];
    let (before, whole_before) = {
        let c = Connection::open(dir.join("nexq.db")).unwrap();
        (fingerprint(&c), whole_database_hash_excluding(&c, NEW_TABLES, NEW_COLUMNS))
    };
    println!("BEFORE {before:?}");

    let first = {
        let manager = DatabaseManager::new(dir.clone()).expect("open + migrate");
        let c = manager.connection();
        let f = fingerprint(c);
        println!("AFTER_1 {f:?}");
        println!("calendar_event_column={}", one(c, "SELECT COUNT(*) FROM pragma_table_info('meetings') WHERE name = 'calendar_event'"));
        println!("meetings_with_calendar_event={}", one(c, "SELECT COUNT(*) FROM meetings WHERE calendar_event IS NOT NULL"));
        println!("active_versions={}", one(c, "SELECT COUNT(*) FROM transcript_versions WHERE is_active = 1"));
        let fk = foreign_key_violations(c);
        println!("foreign_key_violations={fk}");
        assert_eq!(fk, 0, "foreign key violations after the upgrade");
        let all = whole_database_hash(c);
        // 23 to 24: every table keeps every value, except the one new column and the step record
        let kept = whole_database_hash_excluding(c, NEW_TABLES, NEW_COLUMNS);
        (f, all, kept)
    };

    let second = {
        let manager = DatabaseManager::new(dir.clone()).expect("open + migrate again");
        let c = manager.connection();
        let f = fingerprint(c);
        println!("AFTER_2 {f:?}");
        (f, whole_database_hash(c))
    };

    // the data is the data: counts, segment hash, meeting hash and integrity do not move
    assert_eq!(first.0.meetings, before.meetings, "meetings");
    assert_eq!(first.0.segments, before.segments, "segments");
    assert_eq!(first.0.segment_hash, before.segment_hash, "segment hash");
    assert_eq!(first.0.meeting_hash, before.meeting_hash, "meeting hash");
    assert_eq!(first.0.integrity, "ok");
    assert!(first.0.versions >= before.versions, "versions only grow (a migration may make the first one)");
    if before.user_version >= 23 {
        assert_eq!(first.0.versions, before.versions, "versions: same count when the database already had them");
    }
    assert_eq!(first.0.user_version, 24, "the calendar step (24) is the newest");
    if before.user_version == 23 {
        // every table that was there: same row count, same hash of every value, but for the new column and schema_steps
        let before_names: Vec<&str> = whole_before.iter().map(|(t, _, _)| t.as_str()).collect();
        let kept_of_before: Vec<_> = first.2.iter().filter(|(t, _, _)| before_names.contains(&t.as_str())).cloned().collect();
        assert_eq!(kept_of_before, whole_before, "a table changed in the 23 to 24 upgrade");
        println!("RESULT whole-database hash identical before and after 23 to 24 ({} tables, new column and schema_steps excluded)", whole_before.len());
    } else {
        println!("whole-database hash before/after skipped: the copy is at user_version {} (it needs 23 to compare only step 24)", before.user_version);
    }
    // a second run changes nothing: not one value in any table
    assert_eq!(first.0, second.0);
    assert_eq!(first.1, second.1, "a second run changed a table");
    println!("RESULT same counts, same hashes, integrity ok, second run identical ({} tables compared)", second.1.len());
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

/// What Deepgram is sent before and after the one-time keyterm move, on a COPY of the real config and database
/// (`NEXQ_SMOKE_DIR` holds `config.json` and `nexq.db`). Before: the keyterms saved in `deepgramConfig` and the
/// vocabulary as it is now. After: the move run on the migrated copy, then the keyterm box empty. Counts and
/// "same terms in the same order" only; no term is printed. `NEXQ_SMOKE_EXTRA_KEYTERMS=a,b,c` adds keyterms to the
/// copy's config first (a what-if for a config that has some).
#[test]
#[ignore]
fn keyterms_sent_before_and_after_the_move() {
    let dir = std::path::PathBuf::from(std::env::var("NEXQ_SMOKE_DIR").expect("NEXQ_SMOKE_DIR"));
    let config: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(dir.join("config.json")).expect("config.json")).expect("config json");
    let dg = &config["deepgramConfig"];
    let model = dg["model"].as_str().unwrap_or("nova-3").to_string();
    let mut own: Vec<String> = dg["keyterms"].as_array().map(|a| a.iter().filter_map(|t| t.as_str().map(String::from)).collect()).unwrap_or_default();
    if let Ok(extra) = std::env::var("NEXQ_SMOKE_EXTRA_KEYTERMS") {
        own.extend(extra.split(',').map(str::trim).filter(|t| !t.is_empty()).map(String::from));
    }
    let manager = DatabaseManager::new(dir).expect("open + migrate");
    let c = manager.connection();
    let global = nexq_lib::vocabulary::try_list(c, None).expect("read the vocabulary");
    // what the backend did before: the keyterms the vocabulary accepts, then the vocabulary
    let own_clean = nexq_lib::vocabulary::clean_list(&own, &[]).terms;
    let before = nexq_lib::vocabulary::deepgram_keyterms(&model, &own_clean, &global);
    let done = nexq_lib::vocabulary::move_keyterms(c, &own).expect("the move");
    let stored = nexq_lib::vocabulary::try_list(c, None).expect("read the vocabulary again");
    let after = nexq_lib::vocabulary::deepgram_keyterms(&model, &[], &stored);
    println!("model={model}");
    println!("keyterms_in_config={}", own.len());
    println!("global_terms_before={}", global.len());
    println!("keyterms_moved={}", done.moved);
    println!("keyterms_overflow={}", done.overflow.len());
    println!("global_terms_after={}", stored.len());
    println!("deepgram_sent_before={}", before.len());
    println!("deepgram_sent_after={}", after.len());
    println!("deepgram_sent_same_terms_same_order={}", before == after);
    // a second run changes nothing
    let again = nexq_lib::vocabulary::move_keyterms(c, &own).expect("the move again");
    println!("second_run_identical={}", again.terms == stored && again.overflow == done.overflow);
    assert_eq!(before, after, "Deepgram must be sent the same terms in the same order");
}
