//! The recordings and context documents of an older version move into the data
//! folder, once (see `app_paths::legacy_moves`).
//!
//! - It runs at start, after the database opens and before anything reads a
//!   recording or a document.
//! - File by file: a rename, else a copy whose size is checked. A copied file's
//!   old copy is deleted only once the database names the new one.
//! - The paths the database holds (`meetings.recording_path`, `waveform_path`,
//!   `context_resources.file_path`) change right after each file is placed (one
//!   transaction per file), and only for rows whose file moved. If that
//!   transaction fails, the file goes back and no more files are moved.
//! - A run cut short between a file landing and its row changing leaves one
//!   row naming a missing old path; the next start finds such rows (the new
//!   folder has a file of that name) and mends them before anything else.
//! - A file that can't move stays where it is, and so does its row, so nothing
//!   ever names a missing file. It is tried again at the next start; only a
//!   run that leaves nothing behind is recorded as done.
//! - An old folder is removed only when it is empty afterwards.

use rusqlite::{params, Connection, OptionalExtension};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// The `app_state` row that records that the move is done.
const DONE_KEY: &str = "folders_moved_to_data_dir";

/// What a run did.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Report {
    /// Files now in the new folder.
    pub moved: usize,
    /// Files (or entries) still in an old folder.
    pub left: usize,
    /// Database paths changed.
    pub rows: usize,
}

/// Moves the files of each `(old, new)` folder unless an earlier run finished
/// the job. None when there was nothing to do.
pub fn run_once(conn: &Connection, moves: &[(PathBuf, PathBuf)]) -> Option<Report> {
    if is_done(conn) {
        // Cheap (it only looks at rows still naming an old folder): a row a cut-short run left behind is mended
        // even when a later start already called the job done.
        repair(conn, moves);
        return None;
    }
    let report = run(conn, moves);
    if report.left == 0 {
        if let Err(e) = conn.execute("INSERT OR REPLACE INTO app_state (key, value) VALUES (?1, '1')", params![DONE_KEY]) {
            log::warn!("Couldn't record that the recordings moved: {e}");
        }
    } else {
        log::warn!("{} file(s) stay in the old folders; they are tried again at the next start", report.left);
    }
    if report.moved > 0 {
        log::info!("Moved {} file(s) into the data folder ({} database path(s) updated)", report.moved, report.rows);
    }
    Some(report)
}

fn is_done(conn: &Connection) -> bool {
    conn.query_row("SELECT value FROM app_state WHERE key = ?1", params![DONE_KEY], |r| r.get::<_, Option<String>>(0))
        .optional()
        .ok()
        .flatten()
        .flatten()
        .is_some()
}

/// How a file got to its new place.
#[derive(Debug, PartialEq, Eq)]
enum How {
    /// Renamed: the old path is gone.
    Renamed,
    /// Copied: the old file is still there.
    Copied,
    /// Already there from an earlier run that couldn't delete the old copy.
    Already,
}

struct Placed {
    old: PathBuf,
    new: PathBuf,
    how: How,
}

/// Every step of the move, whatever was done before.
pub fn run(conn: &Connection, moves: &[(PathBuf, PathBuf)]) -> Report {
    let mut report = Report::default();
    // A row left naming an old path by a run that was cut short (the file got
    // there, the row didn't follow) is mended before anything else. One that can't be mended
    // keeps the job from being called done.
    let (mended, unmended) = repair(conn, moves);
    report.rows += mended;
    report.left += unmended;
    // The database refused a change: the files stay where their rows say, and
    // nothing more is moved this run (every file would wait out the same lock).
    let mut db_failed = false;
    for (from, to) in moves {
        if !from.is_dir() || same_folder(from, to) {
            continue;
        }
        let entries = match fs::create_dir_all(to).and_then(|()| fs::read_dir(from)) {
            Ok(entries) => entries,
            Err(e) => {
                log::warn!("Couldn't move {} to {}: {e}", from.display(), to.display());
                report.left += 1;
                continue;
            }
        };
        for entry in entries.flatten() {
            let old = entry.path();
            if !entry.file_type().is_ok_and(|t| t.is_file()) {
                log::warn!("Leaving {} where it is: not a file", old.display());
                report.left += 1;
                continue;
            }
            if db_failed {
                report.left += 1;
                continue;
            }
            let new = to.join(entry.file_name());
            match place(&old, &new) {
                Ok(how) => settle(conn, &Placed { old, new, how }, &mut report, &mut db_failed),
                Err(e) => {
                    log::warn!("Couldn't move {}: {e}", old.display());
                    report.left += 1;
                }
            }
        }
    }

    for (from, _) in moves {
        remove_if_empty(from);
    }
    report
}

/// One file is in its new place: the database follows right away (so a crash
/// leaves at most this one file with its row not yet changed, which `repair`
/// mends at the next start), and only then does the old copy go. If the
/// database refuses, the file goes back.
fn settle(conn: &Connection, p: &Placed, report: &mut Report, db_failed: &mut bool) {
    match rewrite(conn, p) {
        Ok(rows) => {
            report.rows += rows;
            report.moved += 1;
            if p.how != How::Renamed {
                if let Err(e) = fs::remove_file(&p.old) {
                    log::warn!("Couldn't delete the old copy {}: {e}", p.old.display());
                    report.left += 1;
                }
            }
        }
        Err(e) => {
            log::warn!("Couldn't update the path of {}, so the file stays: {e}", p.old.display());
            report.left += 1;
            *db_failed = true;
            put_back(p);
        }
    }
}

/// Rows that name a file in an old folder that is no longer there while the
/// same name exists in the new folder: the file moved, the row did not follow.
/// Returns the rows changed and the number of lookups or changes that failed.
fn repair(conn: &Connection, moves: &[(PathBuf, PathBuf)]) -> (usize, usize) {
    let (mut rows, mut failed) = (0, 0);
    if moves.is_empty() {
        return (0, 0);
    }
    for (table, column) in [("meetings", "recording_path"), ("meetings", "waveform_path"), ("context_resources", "file_path")] {
        let paths: Vec<String> = match conn
            .prepare(&format!("SELECT DISTINCT {column} FROM {table} WHERE {column} IS NOT NULL AND {column} != ''"))
            .and_then(|mut q| q.query_map([], |r| r.get::<_, String>(0)).and_then(Iterator::collect))
        {
            Ok(paths) => paths,
            Err(e) => {
                log::warn!("Couldn't look for recording paths left behind in {table}: {e}");
                failed += 1;
                continue;
            }
        };
        for path in paths {
            let old = Path::new(&path);
            let (Some(parent), Some(name)) = (old.parent(), old.file_name()) else { continue };
            let Some((_, to)) = moves.iter().find(|(from, _)| from.as_path() == parent) else { continue };
            let new = to.join(name);
            if fs::symlink_metadata(old).is_ok() || !new.is_file() {
                continue;
            }
            match conn.execute(&format!("UPDATE {table} SET {column} = ?2 WHERE {column} = ?1"), params![path, new.to_string_lossy()]) {
                Ok(n) => {
                    rows += n;
                    log::info!("Mended the path of {} (the file had moved)", new.display());
                }
                Err(e) => {
                    log::warn!("Couldn't mend the path of {}: {e}", new.display());
                    failed += 1;
                }
            }
        }
    }
    (rows, failed)
}

/// Puts `old` at `new`: a rename, else a copy of the same size.
fn place(old: &Path, new: &Path) -> io::Result<How> {
    let size = fs::metadata(old)?.len();
    if fs::symlink_metadata(new).is_ok() {
        // Names are meeting and document ids, so a file with the same bytes is
        // this one, copied by a run that couldn't delete the original.
        return if fs::metadata(new)?.len() == size && same_bytes(old, new).unwrap_or(false) {
            Ok(How::Already)
        } else {
            Err(io::Error::new(io::ErrorKind::AlreadyExists, format!("{} already exists", new.display())))
        };
    }
    if fs::rename(old, new).is_ok() {
        return Ok(How::Renamed);
    }
    // Another filesystem.
    copy_whole(old, new, size).map(|()| How::Copied)
}

/// Copies `old` to `new` under a temporary name, checks the copy is whole, and only then
/// gives it its real name. A run that is cut short (a crash, a power cut) leaves at most a
/// `.part` file, never a half-written file under the name a row will use. Never replaces a
/// file already at `new`.
fn copy_whole(old: &Path, new: &Path, size: u64) -> io::Result<()> {
    let part = part_name(new);
    let _ = fs::remove_file(&part); // left by an earlier run that didn't finish
    let copied = fs::copy(old, &part).and_then(|_| {
        fs::OpenOptions::new().write(true).open(&part)?.sync_all()?; // flushing needs a handle that can write (Windows)
        let got = fs::metadata(&part)?.len();
        if got != size {
            return Err(io::Error::other(format!("the copy has {got} of {size} bytes")));
        }
        // A file that appeared since the caller looked (rename would replace it).
        if fs::symlink_metadata(new).is_ok() {
            return Err(io::Error::new(io::ErrorKind::AlreadyExists, format!("{} already exists", new.display())));
        }
        fs::rename(&part, new)
    });
    if copied.is_err() {
        let _ = fs::remove_file(&part);
    }
    copied
}

/// Do the two files hold the same bytes? (Read in blocks; the sizes are known to match.)
fn same_bytes(a: &Path, b: &Path) -> io::Result<bool> {
    use std::io::Read;
    let (mut a, mut b) = (io::BufReader::new(fs::File::open(a)?), io::BufReader::new(fs::File::open(b)?));
    let (mut left, mut right) = (vec![0u8; 64 * 1024], vec![0u8; 64 * 1024]);
    loop {
        let n = a.read(&mut left)?;
        if n == 0 {
            return Ok(b.read(&mut right)? == 0);
        }
        match b.read_exact(&mut right[..n]) {
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => return Ok(false),
            other => other?,
        }
        if left[..n] != right[..n] {
            return Ok(false);
        }
    }
}

/// `file.ogg` -> `file.ogg.part`: where a copy is made before it gets its name.
fn part_name(new: &Path) -> PathBuf {
    let mut name = new.as_os_str().to_os_string();
    name.push(".part");
    PathBuf::from(name)
}

/// The new path, in one transaction, for rows naming the file that moved.
fn rewrite(conn: &Connection, p: &Placed) -> rusqlite::Result<usize> {
    let tx = crate::db::immediate_tx(conn)?;
    let (old, new) = (p.old.to_string_lossy(), p.new.to_string_lossy());
    let mut rows = tx.execute("UPDATE meetings SET recording_path = ?2 WHERE recording_path = ?1", params![old, new])?;
    rows += tx.execute("UPDATE meetings SET waveform_path = ?2 WHERE waveform_path = ?1", params![old, new])?;
    rows += tx.execute("UPDATE context_resources SET file_path = ?2 WHERE file_path = ?1", params![old, new])?;
    tx.commit()?;
    Ok(rows)
}

/// After a failed transaction: the file back where its row says it is.
fn put_back(p: &Placed) {
    let undone = match p.how {
        How::Renamed => fs::rename(&p.new, &p.old),
        How::Copied => fs::remove_file(&p.new),
        How::Already => Ok(()),
    };
    if let Err(e) = undone {
        log::warn!("Couldn't put {} back at {}: {e}", p.new.display(), p.old.display());
    }
}

/// Removes `dir` if it is empty, then its parent if that is empty too (the
/// `~/.config/com.nexq.app` or `~/.nexq` that held only it).
fn remove_if_empty(dir: &Path) {
    if fs::remove_dir(dir).is_ok() {
        log::info!("Removed the empty old folder {}", dir.display());
        if let Some(parent) = dir.parent() {
            let _ = fs::remove_dir(parent);
        }
    }
}

fn same_folder(a: &Path, b: &Path) -> bool {
    a == b || matches!((fs::canonicalize(a), fs::canonicalize(b)), (Ok(x), Ok(y)) if x == y)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Rig {
        root: PathBuf,
        conn: Connection,
        old_rec: PathBuf,
        new_rec: PathBuf,
        old_ctx: PathBuf,
        new_ctx: PathBuf,
    }

    impl Rig {
        fn new() -> Self {
            let root = std::env::temp_dir().join(format!("nexq-folder-move-{}", uuid::Uuid::new_v4()));
            let conn = Connection::open_in_memory().unwrap();
            crate::db::migrations::run(&conn).unwrap();
            let rig = Rig {
                old_rec: root.join("home/.config/com.nexq.app/recordings"),
                new_rec: root.join("data/recordings"),
                old_ctx: root.join("home/.nexq/context"),
                new_ctx: root.join("data/context"),
                root,
                conn,
            };
            fs::create_dir_all(&rig.old_rec).unwrap();
            fs::create_dir_all(&rig.old_ctx).unwrap();
            rig
        }

        fn moves(&self) -> Vec<(PathBuf, PathBuf)> {
            vec![(self.old_rec.clone(), self.new_rec.clone()), (self.old_ctx.clone(), self.new_ctx.clone())]
        }

        /// A meeting with its recording and waveform in the old folder.
        fn meeting(&self, id: &str) {
            let (rec, wave) = (self.old_rec.join(format!("{id}.ogg")), self.old_rec.join(format!("{id}.waveform.json")));
            fs::write(&rec, format!("audio of {id}")).unwrap();
            fs::write(&wave, "[0.1,0.2]").unwrap();
            self.conn
                .execute(
                    "INSERT INTO meetings (id, title, start_time, recording_path, waveform_path) VALUES (?1, ?1, '2026-01-01T00:00:00Z', ?2, ?3)",
                    params![id, rec.to_string_lossy(), wave.to_string_lossy()],
                )
                .unwrap();
        }

        fn document(&self, id: &str) {
            let path = self.old_ctx.join(format!("{id}_notes.txt"));
            fs::write(&path, "notes").unwrap();
            self.conn
                .execute(
                    "INSERT INTO context_resources (id, name, file_type, file_path, loaded_at) VALUES (?1, 'notes.txt', 'txt', ?2, 'now')",
                    params![id, path.to_string_lossy()],
                )
                .unwrap();
        }

        fn paths(&self, id: &str) -> (String, String) {
            self.conn
                .query_row("SELECT recording_path, waveform_path FROM meetings WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))
                .unwrap()
        }

        fn document_path(&self, id: &str) -> String {
            self.conn.query_row("SELECT file_path FROM context_resources WHERE id = ?1", [id], |r| r.get(0)).unwrap()
        }
    }

    impl Drop for Rig {
        fn drop(&mut self) {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&self.old_rec, fs::Permissions::from_mode(0o755));
            }
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn every_file_moves_and_the_rows_follow_once() {
        let rig = Rig::new();
        rig.meeting("m1");
        rig.meeting("m2");
        rig.document("d1");
        // A file no row names (a meeting's sides file) moves too.
        fs::write(rig.old_rec.join("m1.sides.json"), "{}").unwrap();

        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report, Report { moved: 6, left: 0, rows: 5 });

        for id in ["m1", "m2"] {
            let (rec, wave) = rig.paths(id);
            assert_eq!(PathBuf::from(&rec), rig.new_rec.join(format!("{id}.ogg")));
            assert_eq!(PathBuf::from(&wave), rig.new_rec.join(format!("{id}.waveform.json")));
            assert_eq!(fs::read_to_string(&rec).unwrap(), format!("audio of {id}"));
        }
        assert_eq!(PathBuf::from(rig.document_path("d1")), rig.new_ctx.join("d1_notes.txt"));
        assert!(rig.new_rec.join("m1.sides.json").is_file());
        // The old folders, and the folders that held only them, are gone.
        assert!(!rig.old_rec.exists() && !rig.old_rec.parent().unwrap().exists());
        assert!(!rig.old_ctx.exists() && !rig.old_ctx.parent().unwrap().exists());
        // Never twice.
        assert_eq!(run_once(&rig.conn, &rig.moves()), None);
    }

    #[test]
    fn a_row_whose_file_did_not_move_keeps_its_path() {
        let rig = Rig::new();
        rig.meeting("m1");
        // m2's recording is already in the new folder under a different size:
        // it can't be overwritten, so it stays, and so does its row.
        rig.meeting("m2");
        fs::create_dir_all(&rig.new_rec).unwrap();
        fs::write(rig.new_rec.join("m2.ogg"), "something else entirely").unwrap();
        // Something that is not a file stays as well.
        fs::create_dir_all(rig.old_rec.join("stray")).unwrap();

        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report.left, 2);
        assert_eq!(report.moved, 3);

        let (rec, wave) = rig.paths("m2");
        assert_eq!(PathBuf::from(&rec), rig.old_rec.join("m2.ogg"));
        assert!(Path::new(&rec).is_file(), "the row names a file that is still there");
        assert_eq!(PathBuf::from(&wave), rig.new_rec.join("m2.waveform.json"));
        assert!(Path::new(&wave).is_file());
        let (rec, _) = rig.paths("m1");
        assert_eq!(PathBuf::from(&rec), rig.new_rec.join("m1.ogg"));
        // The old folder isn't empty, so it stays, and the run isn't done.
        assert!(rig.old_rec.is_dir());
        assert!(!is_done(&rig.conn));

        // Once the clash is gone, the next start finishes the job.
        fs::remove_file(rig.new_rec.join("m2.ogg")).unwrap();
        fs::remove_dir(rig.old_rec.join("stray")).unwrap();
        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report, Report { moved: 1, left: 0, rows: 1 });
        assert_eq!(PathBuf::from(rig.paths("m2").0), rig.new_rec.join("m2.ogg"));
        assert!(!rig.old_rec.exists());
        assert!(is_done(&rig.conn));
    }

    #[cfg(unix)]
    #[test]
    fn an_old_folder_that_cannot_be_read_is_left_as_it_is() {
        use std::os::unix::fs::PermissionsExt;
        let rig = Rig::new();
        rig.meeting("m1");
        fs::set_permissions(&rig.old_rec, fs::Permissions::from_mode(0o000)).unwrap();
        if fs::read_dir(&rig.old_rec).is_ok() {
            return; // running as root: permissions don't stop anything
        }

        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report.left, 1);
        assert_eq!(PathBuf::from(rig.paths("m1").0), rig.old_rec.join("m1.ogg"));
        assert!(!is_done(&rig.conn));
    }

    #[test]
    fn when_the_database_cant_change_no_file_moves_and_the_one_placed_goes_back() {
        let rig = Rig::new();
        rig.meeting("m1");
        rig.document("d1");
        // A database that refuses the update.
        rig.conn
            .execute_batch(
                "CREATE TRIGGER no_rec BEFORE UPDATE OF recording_path ON meetings BEGIN SELECT RAISE(ABORT, 'no'); END;
                 CREATE TRIGGER no_wave BEFORE UPDATE OF waveform_path ON meetings BEGIN SELECT RAISE(ABORT, 'no'); END;
                 CREATE TRIGGER no_doc BEFORE UPDATE OF file_path ON context_resources BEGIN SELECT RAISE(ABORT, 'no'); END;",
            )
            .unwrap();

        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report.moved, 0);
        assert_eq!(report.left, 3);
        for (old, _) in [("m1.ogg", ()), ("m1.waveform.json", ())] {
            assert!(rig.old_rec.join(old).is_file(), "{old} is back");
            assert!(!rig.new_rec.join(old).exists());
        }
        assert!(rig.old_ctx.join("d1_notes.txt").is_file());
        assert_eq!(PathBuf::from(rig.paths("m1").0), rig.old_rec.join("m1.ogg"));
        assert_eq!(PathBuf::from(rig.document_path("d1")), rig.old_ctx.join("d1_notes.txt"));
        assert!(!is_done(&rig.conn));
    }

    /// A run cut short right after files were renamed, before their rows changed.
    #[test]
    fn a_row_left_naming_a_missing_old_path_is_mended_at_the_next_start() {
        let rig = Rig::new();
        rig.meeting("m1");
        rig.document("d1");
        // The crash: both of m1's files and the document arrived, no row followed,
        // and the old folders are empty (so the old code would have called this done).
        fs::create_dir_all(&rig.new_rec).unwrap();
        fs::create_dir_all(&rig.new_ctx).unwrap();
        for name in ["m1.ogg", "m1.waveform.json"] {
            fs::rename(rig.old_rec.join(name), rig.new_rec.join(name)).unwrap();
        }
        fs::rename(rig.old_ctx.join("d1_notes.txt"), rig.new_ctx.join("d1_notes.txt")).unwrap();

        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report, Report { moved: 0, left: 0, rows: 3 });
        let (rec, wave) = rig.paths("m1");
        assert_eq!(PathBuf::from(&rec), rig.new_rec.join("m1.ogg"));
        assert!(Path::new(&rec).is_file() && Path::new(&wave).is_file());
        assert!(Path::new(&rig.document_path("d1")).is_file());
        assert!(is_done(&rig.conn));
    }

    #[test]
    fn a_repair_the_database_refuses_keeps_the_job_open_until_it_works() {
        let rig = Rig::new();
        rig.meeting("m1");
        fs::create_dir_all(&rig.new_rec).unwrap();
        for name in ["m1.ogg", "m1.waveform.json"] {
            fs::rename(rig.old_rec.join(name), rig.new_rec.join(name)).unwrap();
        }
        rig.conn
            .execute_batch("CREATE TRIGGER no_rec BEFORE UPDATE OF recording_path ON meetings BEGIN SELECT RAISE(ABORT, 'no'); END;")
            .unwrap();

        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report.left, 1, "one row could not be mended");
        assert!(!is_done(&rig.conn), "a row still names a missing file, so the job is not done");
        assert_eq!(PathBuf::from(rig.paths("m1").0), rig.old_rec.join("m1.ogg"));

        // the next start, with the database working again
        rig.conn.execute_batch("DROP TRIGGER no_rec;").unwrap();
        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report.left, 0);
        assert_eq!(PathBuf::from(rig.paths("m1").0), rig.new_rec.join("m1.ogg"));
        assert!(is_done(&rig.conn));
    }

    #[test]
    fn a_row_left_behind_is_mended_even_after_the_job_was_called_done() {
        let rig = Rig::new();
        rig.meeting("m1");
        assert!(run_once(&rig.conn, &rig.moves()).is_some());
        assert!(is_done(&rig.conn));
        // a row that names the old folder again, its file only in the new one (as a restore of an older database would)
        let old = rig.old_rec.join("m1.ogg");
        rig.conn.execute("UPDATE meetings SET recording_path = ?1 WHERE id = 'm1'", [old.to_string_lossy()]).unwrap();
        assert_eq!(run_once(&rig.conn, &rig.moves()), None);
        assert_eq!(PathBuf::from(rig.paths("m1").0), rig.new_rec.join("m1.ogg"));
    }

    #[test]
    fn the_repair_works_when_the_old_folder_is_gone_and_leaves_other_rows_alone() {
        let rig = Rig::new();
        rig.meeting("m1");
        rig.meeting("m2");
        fs::create_dir_all(&rig.new_rec).unwrap();
        fs::rename(rig.old_rec.join("m1.ogg"), rig.new_rec.join("m1.ogg")).unwrap();
        fs::rename(rig.old_rec.join("m1.waveform.json"), rig.new_rec.join("m1.waveform.json")).unwrap();
        // m2's recording is gone from both places (deleted by hand): its row stays as it is.
        fs::remove_file(rig.old_rec.join("m2.ogg")).unwrap();
        // A row that points elsewhere entirely is none of this job's business.
        rig.conn.execute("UPDATE meetings SET waveform_path = '/elsewhere/m2.waveform.json' WHERE id = 'm2'", []).unwrap();
        fs::remove_dir_all(rig.root.join("home")).unwrap();

        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report.rows, 2);
        assert_eq!(PathBuf::from(rig.paths("m1").0), rig.new_rec.join("m1.ogg"));
        assert_eq!(PathBuf::from(rig.paths("m1").1), rig.new_rec.join("m1.waveform.json"));
        assert_eq!(PathBuf::from(rig.paths("m2").0), rig.old_rec.join("m2.ogg"));
        assert_eq!(rig.paths("m2").1, "/elsewhere/m2.waveform.json");
    }

    #[test]
    fn each_row_follows_its_file_at_once_not_at_the_end() {
        let rig = Rig::new();
        rig.meeting("m1");
        rig.meeting("m2");
        // Refuse only m2's recording row: m1's rows keep their new paths whatever the order of the listing.
        rig.conn
            .execute_batch("CREATE TRIGGER no_m2 BEFORE UPDATE OF recording_path ON meetings WHEN old.id = 'm2' BEGIN SELECT RAISE(ABORT, 'no'); END;")
            .unwrap();
        run_once(&rig.conn, &rig.moves()).unwrap();
        // Every row names a file that exists; m2's recording went back.
        for id in ["m1", "m2"] {
            let (rec, wave) = rig.paths(id);
            assert!(Path::new(&rec).is_file(), "{rec}");
            assert!(Path::new(&wave).is_file(), "{wave}");
        }
        assert_eq!(PathBuf::from(rig.paths("m2").0), rig.old_rec.join("m2.ogg"));
        assert!(!is_done(&rig.conn));
    }

    #[test]
    fn a_copy_left_by_an_earlier_run_is_taken_and_the_old_one_deleted() {
        let rig = Rig::new();
        rig.meeting("m1");
        fs::create_dir_all(&rig.new_rec).unwrap();
        fs::copy(rig.old_rec.join("m1.ogg"), rig.new_rec.join("m1.ogg")).unwrap();

        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report, Report { moved: 2, left: 0, rows: 2 });
        assert!(!rig.old_rec.exists());
        assert_eq!(fs::read_to_string(rig.paths("m1").0).unwrap(), "audio of m1");
    }

    #[test]
    fn a_file_with_the_same_size_but_other_bytes_is_never_taken_for_the_same_file() {
        let rig = Rig::new();
        rig.meeting("m1");
        fs::create_dir_all(&rig.new_rec).unwrap();
        let theirs = fs::read(rig.old_rec.join("m1.ogg")).unwrap().iter().map(|b| b ^ 1).collect::<Vec<u8>>();
        fs::write(rig.new_rec.join("m1.ogg"), &theirs).unwrap();

        let report = run_once(&rig.conn, &rig.moves()).unwrap();
        assert_eq!(report.left, 1);
        assert_eq!(fs::read(rig.new_rec.join("m1.ogg")).unwrap(), theirs, "never overwritten");
        assert!(rig.old_rec.join("m1.ogg").is_file());
        assert_eq!(PathBuf::from(rig.paths("m1").0), rig.old_rec.join("m1.ogg"));
    }

    #[test]
    fn a_copy_gets_its_name_only_when_whole_and_never_replaces_a_file() {
        let rig = Rig::new();
        rig.meeting("m1");
        let (old, new) = (rig.old_rec.join("m1.ogg"), rig.new_rec.join("m1.ogg"));
        let size = fs::metadata(&old).unwrap().len();
        fs::create_dir_all(&rig.new_rec).unwrap();
        // The leftover of a run that was cut short is replaced.
        fs::write(part_name(&new), "half").unwrap();
        copy_whole(&old, &new, size).unwrap();
        assert_eq!(fs::read(&new).unwrap(), fs::read(&old).unwrap());
        assert!(!part_name(&new).exists(), "no temporary file is left");
        // A file at the new name stays as it is.
        fs::write(&new, "not yours").unwrap();
        assert!(copy_whole(&old, &new, size).is_err());
        assert_eq!(fs::read_to_string(&new).unwrap(), "not yours");
        assert!(!part_name(&new).exists());
        // A copy that comes out another size is refused (here: a wrong expected size).
        fs::remove_file(&new).unwrap();
        assert!(copy_whole(&old, &new, size + 1).is_err());
        assert!(!new.exists() && !part_name(&new).exists());
    }

    #[test]
    fn nothing_to_move_is_done_at_once() {
        let rig = Rig::new();
        fs::remove_dir_all(rig.root.join("home")).unwrap();
        assert_eq!(run_once(&rig.conn, &rig.moves()), Some(Report::default()));
        assert_eq!(run_once(&rig.conn, &rig.moves()), None);
        // Nor does Windows (no old folders) ever look again.
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&conn).unwrap();
        assert_eq!(run_once(&conn, &[]), Some(Report::default()));
        assert_eq!(run_once(&conn, &[]), None);
    }
}
