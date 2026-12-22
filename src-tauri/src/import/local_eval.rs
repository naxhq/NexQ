//! What a file import loses or misplaces with a real ONNX model. Needs a model, so it is ignored.
//!
//! `NEXQ_PARAKEET_DIR=<model dir> NEXQ_TEST_WAVS=<folder or one file> NEXQ_EVAL_REFERENCES=<folder
//! of <name>.txt> cargo test --lib import_against_what_is_said -- --ignored --nocapture`
//! `NEXQ_EVAL_SECS=60,600`; `NEXQ_EVAL_LANGUAGE` (default en-US).

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use super::transcribe::{transcribe, FileProvider};

const SECOND: usize = 16_000;

struct Clip {
    samples: Vec<i16>,
    said: String,
}

/// A take and where each clip is in it, in ms.
struct Take {
    name: String,
    samples: Vec<i16>,
    said: Vec<(u64, u64, String)>,
}

impl Take {
    fn new(name: String, silence_before_secs: usize) -> Self {
        Self { name, samples: vec![0; silence_before_secs * SECOND], said: Vec::new() }
    }

    fn add(&mut self, samples: &[i16], said: &str, pause_secs: f64) {
        let ms = |n: usize| (n * 1000 / SECOND) as u64;
        let start = self.samples.len();
        self.samples.extend_from_slice(samples);
        self.said.push((ms(start), ms(self.samples.len()), said.to_string()));
        self.samples.resize(self.samples.len() + (pause_secs * SECOND as f64) as usize, 0);
    }

    /// Whole clips, one after another, until the take is `secs` long.
    fn repeat(mut self, clips: &[Clip], secs: usize, pause_secs: f64) -> Self {
        for clip in clips.iter().cycle() {
            self.add(&clip.samples, &clip.said, pause_secs);
            if self.samples.len() >= secs * SECOND {
                break;
            }
        }
        self
    }
}

fn words(text: &str) -> Vec<String> {
    text.to_lowercase().split(|c: char| !c.is_alphanumeric() && c != '\'').filter(|w| !w.is_empty()).map(str::to_string).collect()
}

/// Word edits from `said` to `heard`, and the pairs of equal words the alignment matched.
fn align(said: &[String], heard: &[String]) -> (usize, Vec<(usize, usize)>) {
    let width = heard.len() + 1;
    let mut cost = vec![0u32; (said.len() + 1) * width];
    for (j, cell) in cost.iter_mut().take(width).enumerate() {
        *cell = j as u32;
    }
    for i in 1..=said.len() {
        cost[i * width] = i as u32;
        for j in 1..width {
            let diagonal = cost[(i - 1) * width + j - 1] + u32::from(said[i - 1] != heard[j - 1]);
            cost[i * width + j] = diagonal.min(cost[(i - 1) * width + j] + 1).min(cost[i * width + j - 1] + 1);
        }
    }
    let (mut i, mut j, mut matched) = (said.len(), heard.len(), Vec::new());
    while i > 0 && j > 0 {
        let here = cost[i * width + j];
        if here == cost[(i - 1) * width + j - 1] + u32::from(said[i - 1] != heard[j - 1]) {
            if said[i - 1] == heard[j - 1] {
                matched.push((i - 1, j - 1));
            }
            (i, j) = (i - 1, j - 1);
        } else if here == cost[(i - 1) * width + j] + 1 {
            i -= 1;
        } else {
            j -= 1;
        }
    }
    (cost[cost.len() - 1] as usize, matched)
}

/// The working set of this process, in MB.
#[cfg(windows)]
fn working_set_mb() -> usize {
    #[repr(C)]
    #[derive(Default)]
    struct Counters {
        cb: u32,
        page_faults: u32,
        sizes: [usize; 8],
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> isize;
        fn K32GetProcessMemoryInfo(process: isize, counters: *mut Counters, cb: u32) -> i32;
    }
    let mut counters = Counters { cb: std::mem::size_of::<Counters>() as u32, ..Counters::default() };
    // SAFETY: PROCESS_MEMORY_COUNTERS of this process, with its size.
    unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut counters, counters.cb) };
    counters.sizes[1] / (1024 * 1024) // the current working set
}
#[cfg(not(windows))]
fn working_set_mb() -> usize {
    0
}

/// Runs `work` and gives the largest working set seen meanwhile, in MB above what it started at.
fn memory_of<T>(work: impl FnOnce() -> T) -> (T, usize) {
    let (done, peak, before) = (AtomicBool::new(false), AtomicUsize::new(0), working_set_mb());
    let out = std::thread::scope(|scope| {
        scope.spawn(|| {
            while !done.load(Ordering::Relaxed) {
                peak.fetch_max(working_set_mb(), Ordering::Relaxed);
                std::thread::sleep(Duration::from_millis(50));
            }
        });
        let out = work();
        done.store(true, Ordering::Relaxed);
        out
    });
    (out, peak.load(Ordering::Relaxed).saturating_sub(before))
}

#[test]
#[ignore]
fn import_against_what_is_said() {
    let env = |name: &str| std::env::var(name).ok().filter(|v| !v.is_empty());
    let model_dir = PathBuf::from(env("NEXQ_PARAKEET_DIR").expect("set NEXQ_PARAKEET_DIR"));
    let wavs = PathBuf::from(env("NEXQ_TEST_WAVS").expect("set NEXQ_TEST_WAVS"));
    let references = PathBuf::from(env("NEXQ_EVAL_REFERENCES").expect("set NEXQ_EVAL_REFERENCES"));
    let language = env("NEXQ_EVAL_LANGUAGE").unwrap_or_else(|| "en-US".into());
    let lengths: Vec<usize> = env("NEXQ_EVAL_SECS").unwrap_or_else(|| "60,600".into()).split(',').filter_map(|s| s.trim().parse().ok()).collect();

    let mut files: Vec<PathBuf> = match std::fs::read_dir(&wavs) {
        Ok(entries) => entries.filter_map(|e| e.ok().map(|e| e.path())).filter(|p| p.extension().is_some_and(|x| x == "wav")).collect(),
        Err(_) => vec![wavs],
    };
    files.sort();
    let clips: Vec<Clip> = files
        .iter()
        .map(|f| Clip {
            samples: crate::import::decode::decode_file(f, &mut |_| true).expect("a readable WAV").samples,
            said: std::fs::read_to_string(references.join(f.with_extension("txt").file_name().unwrap())).expect("what is said"),
        })
        .collect();

    let mut takes = Vec::new();
    for &secs in &lengths {
        for pause in [0.8, 0.0] {
            takes.push(Take::new(format!("{secs} s, pauses {pause} s"), 0).repeat(&clips, secs, pause));
        }
    }
    takes.push(Take::new("30 s of silence, then 30 s".into(), 30).repeat(&clips, 60, 0.8));

    let runtime = tokio::runtime::Runtime::new().expect("a runtime");
    let provider = FileProvider::Onnx { model_dir };
    let run = |samples: &[i16]| {
        let started = Instant::now();
        let (out, mb) = memory_of(|| transcribe(runtime.handle(), &provider, samples, &language, &[], &|| Ok(()), &|_| {}).expect("transcribed"));
        (out.lines, started.elapsed(), mb)
    };

    for take in &takes {
        let (lines, took, mb) = run(&take.samples);
        let (mut said, mut said_clip, mut heard, mut heard_line) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        for (n, (_, _, text)) in take.said.iter().enumerate() {
            said.extend(words(text));
            said_clip.resize(said.len(), n);
        }
        for (n, line) in lines.iter().enumerate() {
            heard.extend(words(&line.text));
            heard_line.resize(heard.len(), n);
        }
        let (edits, matched) = align(&said, &heard);
        // How far a word's line is from the clip the word was said in.
        let off = |&(s, h): &(usize, usize)| {
            let ((start, end, _), line) = (&take.said[said_clip[s]], &lines[heard_line[h]]);
            (line.start_ms.saturating_sub(*end)).max(start.saturating_sub(line.end_ms))
        };
        println!(
            "{}: {:.0} s of audio in {:.1} s, {} lines, {} of {} words, WER {:.2}%, worst line time off by {} ms ({} words misplaced), +{mb} MB",
            take.name,
            take.samples.len() as f64 / SECOND as f64,
            took.as_secs_f64(),
            lines.len(),
            heard.len(),
            said.len(),
            100.0 * edits as f64 / said.len() as f64,
            matched.iter().map(off).max().unwrap_or(0),
            matched.iter().filter(|m| off(m) > 0).count(),
        );
    }

    // Very short stretches: the first 1.2 s of each clip, 4 s apart.
    let mut short = Take::new("short stretches".into(), 1);
    for clip in clips.iter().cycle().take(8) {
        short.add(&clip.samples[..clip.samples.len().min(SECOND * 6 / 5)], &clip.said, 4.0);
    }
    let (lines, took, _) = run(&short.samples);
    println!("{}: {} stretches, {} lines in {:.1} s", short.name, short.said.len(), lines.len(), took.as_secs_f64());
    for line in &lines {
        println!("  {}-{} ms: {}", line.start_ms, line.end_ms, line.text);
    }
}
