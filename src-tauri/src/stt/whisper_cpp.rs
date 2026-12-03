// Dual-pass local Whisper.cpp STT provider.
//
// Two passes on the same audio stream:
//   Fast pass  (~1s chunks): immediate speculative words as interim
//   Correction (full line audio): higher-accuracy result, word-level diff patches
//
// Key design:
//   - Voice activity gate: only queue inference when the VAD hears speech
//     (stt/vad.rs; adaptive energy if Silero cannot load, never a fixed RMS)
//   - Hallucination filter: strip [BLANK_AUDIO], brackets, common whisper artifacts
//   - Correction uses ALL audio for the current line (not a rolling window)
//   - Pause detection: with a VAD, a line ends after ~0.8 s without speech once
//     every pass for it has returned; otherwise (and as a backstop) no new
//     words for `pause_secs`
//   - Aggressive stop: drop channels immediately, don't block on pending tasks
//   - Queue limit: drop stale fast passes if inference falls behind

use async_trait::async_trait;
use std::collections::BinaryHeap;
use std::cmp::Ordering;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering as AtomicOrdering};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};
use tokio::sync::mpsc;

use crate::audio::AudioChunk;
use crate::stt::provider::{DualPassConfig, STTProvider, STTProviderType, TranscriptResult};
use crate::stt::vad::SpeechTracker;
use crate::stt::word_diff;

const SAMPLE_RATE: u32 = 16000;

/// Maximum line duration in seconds before force-finalize.
const MAX_LINE_SECS: f32 = 30.0;

/// Seconds without speech that end a line when a voice activity detector is
/// listening (the `pause_secs` default of 1.5 s was tuned for word-based detection).
const VAD_PAUSE_SECS: f32 = 0.8;
/// `DualPassConfig::default().pause_secs`: a setting still at this value gets `VAD_PAUSE_SECS`.
const DEFAULT_PAUSE_SECS: f32 = 1.5;
/// Speech followed by this much silence is sent to the fast pass without waiting for a full chunk.
const EARLY_FLUSH_SILENCE_SECS: f32 = 0.3;
/// Shortest buffer worth an early fast pass.
const EARLY_FLUSH_MIN_SAMPLES: usize = SAMPLE_RATE as usize * 4 / 10;
/// Audio kept when a line has seen nothing but silence for a while.
const IDLE_KEEP_SAMPLES: usize = SAMPLE_RATE as usize / 2;

/// Maximum number of pending tasks before we start dropping old fast passes.
const MAX_QUEUE_SIZE: usize = 6;

// ── Hallucination filter ──

/// Strip whisper hallucination artifacts from output text.
/// Returns empty string if the entire text is a hallucination.
pub(crate) fn clean_whisper_text(text: &str) -> String {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return String::new();
    }

    // Remove all bracket/paren-enclosed content: [anything], (anything)
    let mut result = String::new();
    let mut in_bracket = 0i32;
    let mut in_paren = 0i32;
    for ch in trimmed.chars() {
        match ch {
            '[' => in_bracket += 1,
            ']' if in_bracket > 0 => { in_bracket -= 1; continue; }
            '(' => in_paren += 1,
            ')' if in_paren > 0 => { in_paren -= 1; continue; }
            _ if in_bracket > 0 || in_paren > 0 => continue,
            _ => result.push(ch),
        }
    }

    let cleaned = result.trim().to_string();

    // Check for common hallucination patterns (whisper produces these on silence)
    let lower = cleaned.to_lowercase();
    if lower.is_empty()
        || lower == "you"
        || lower == "thank you."
        || lower == "thank you"
        || lower == "thanks for watching."
        || lower == "thanks for watching"
        || lower == "bye."
        || lower == "bye"
        || lower == "the end"
        || lower == "so"
        || lower == "hmm"
        || lower == "uh"
        || lower.starts_with("subscribe")
        || lower.starts_with("please subscribe")
        || lower.contains("blank_audio")
        || lower.contains("blank audio")
    {
        return String::new();
    }

    // Too short to be meaningful (single punctuation, etc.)
    if cleaned.len() < 2 {
        return String::new();
    }

    cleaned
}

/// The pause that ends a line, in seconds: a user-set `pause_secs` is kept;
/// the default is shortened because a VAD tells speech from noise.
fn vad_pause_secs(configured: f32) -> f32 {
    if (configured - DEFAULT_PAUSE_SECS).abs() < 1e-3 { VAD_PAUSE_SECS } else { configured }
}

/// Whether a line ends now, when a VAD is listening: its speech has been quiet
/// for `pause`, no speech is waiting to be sent, and every pass for it has returned.
fn line_has_ended(silence_secs: f32, pause: f32, speech_unsent: bool, passes_outstanding: usize) -> bool {
    silence_secs >= pause && !speech_unsent && passes_outstanding == 0
}

// ── Inference task types ──

enum InferenceTask {
    FastPass {
        samples: Vec<f32>,
        segment_id: String,
        timestamp_ms: u64,
    },
    CorrectionPass {
        samples: Vec<f32>,
        segment_id: String,
        timestamp_ms: u64,
        fast_words: Vec<String>,
    },
    Finalize {
        segment_id: String,
        text: String,
        timestamp_ms: u64,
    },
    Shutdown,
}

impl InferenceTask {
    fn priority(&self) -> u8 {
        match self {
            InferenceTask::FastPass { .. } => 10,
            InferenceTask::CorrectionPass { .. } => 8,
            InferenceTask::Finalize { .. } => 5,
            InferenceTask::Shutdown => 0,
        }
    }
}

struct PrioritizedTask {
    task: InferenceTask,
    seq: u64,
}

impl PartialEq for PrioritizedTask {
    fn eq(&self, other: &Self) -> bool {
        self.task.priority() == other.task.priority() && self.seq == other.seq
    }
}
impl Eq for PrioritizedTask {}

impl PartialOrd for PrioritizedTask {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for PrioritizedTask {
    fn cmp(&self, other: &Self) -> Ordering {
        self.task
            .priority()
            .cmp(&other.task.priority())
            .then_with(|| other.seq.cmp(&self.seq))
    }
}

/// Feedback from inference thread back to the provider.
struct FastPassFeedback {
    text: String,
}

// ── WhisperCppSTT ──

pub struct WhisperCppSTT {
    model_path: PathBuf,
    language: String,
    /// Custom vocabulary (workspace terms first), given to the model as its initial prompt.
    vocabulary: Vec<String>,
    is_streaming: bool,
    result_tx: Option<mpsc::Sender<TranscriptResult>>,
    stop_flag: Arc<AtomicBool>,
    start_time: Option<Instant>,
    config: Arc<RwLock<DualPassConfig>>,

    // Fast-pass buffer: drain when short_chunk_secs reached
    fast_buffer: Vec<i16>,

    // ALL audio for the current line (for correction pass)
    line_audio: Vec<i16>,

    // Whether the current fast_buffer has speech (as the VAD hears it)
    buffer_has_speech: bool,

    // Follows the stream with a voice activity detector
    tracker: Option<SpeechTracker>,

    // Fast passes sent and not yet answered (or dropped) by the inference thread
    passes_outstanding: Arc<AtomicUsize>,

    // Accumulated fast-pass text for current line (fed by feedback channel)
    fast_text_this_line: String,

    // Previous snapshot for detecting new content
    prev_fast_text: String,

    // Line counter for segment IDs
    line_counter: u64,

    // Whether any fast pass produced real content on the current line
    has_content_this_line: bool,

    // Word-based pause detection: last time new words were produced
    last_new_content_time: Option<Instant>,

    // Correction pass throttle
    last_correction_time: Option<Instant>,

    // Inference thread
    inference_tx: Option<std::sync::mpsc::Sender<InferenceTask>>,
    inference_thread: Option<std::thread::JoinHandle<()>>,

    // Feedback channel
    feedback_rx: Option<std::sync::Mutex<std::sync::mpsc::Receiver<FastPassFeedback>>>,
    /// Counts this provider as a live local session (decides the thread count).
    _local_session: crate::stt::local_threads::LocalSession,
}

impl WhisperCppSTT {
    pub fn new(model_path: PathBuf, config: Arc<RwLock<DualPassConfig>>) -> Self {
        Self {
            model_path,
            language: "en".to_string(),
            vocabulary: Vec::new(),
            is_streaming: false,
            result_tx: None,
            stop_flag: Arc::new(AtomicBool::new(false)),
            start_time: None,
            config,
            fast_buffer: Vec::new(),
            line_audio: Vec::new(),
            buffer_has_speech: false,
            tracker: None,
            passes_outstanding: Arc::new(AtomicUsize::new(0)),
            fast_text_this_line: String::new(),
            prev_fast_text: String::new(),
            line_counter: 0,
            has_content_this_line: false,
            last_new_content_time: None,
            last_correction_time: None,
            inference_tx: None,
            inference_thread: None,
            feedback_rx: None,
            _local_session: crate::stt::local_threads::LocalSession::register(),
        }
    }

    /// The custom vocabulary for this provider's meeting (see `crate::vocabulary`).
    pub fn set_vocabulary(&mut self, terms: Vec<String>) {
        self.vocabulary = terms;
    }

    fn current_segment_id(&self) -> String {
        format!("line_{}", self.line_counter)
    }

    fn i16_to_f32(samples: &[i16]) -> Vec<f32> {
        samples.iter().map(|&s| s as f32 / 32768.0).collect()
    }

    fn send_task(&self, task: InferenceTask) {
        if let Some(ref tx) = self.inference_tx {
            let _ = tx.send(task);
        }
    }

    fn drain_feedback(&mut self) {
        if let Some(ref rx_mutex) = self.feedback_rx {
            if let Ok(rx) = rx_mutex.lock() {
                while let Ok(fb) = rx.try_recv() {
                    if !fb.text.is_empty() {
                        if !self.fast_text_this_line.is_empty() {
                            self.fast_text_this_line.push(' ');
                        }
                        self.fast_text_this_line.push_str(&fb.text);
                    }
                }
            }
        }
    }

    fn start_new_line(&mut self) {
        self.line_counter += 1;
        self.fast_text_this_line.clear();
        self.prev_fast_text.clear();
        self.fast_buffer.clear();
        self.line_audio.clear();
        self.buffer_has_speech = false;
        self.has_content_this_line = false;
        self.last_new_content_time = None;
        self.last_correction_time = None;
    }
}

#[async_trait]
impl STTProvider for WhisperCppSTT {
    fn provider_name(&self) -> &str {
        "Whisper.cpp (Local)"
    }

    fn provider_type(&self) -> STTProviderType {
        STTProviderType::WhisperCpp
    }

    async fn start_stream(
        &mut self,
        result_tx: mpsc::Sender<TranscriptResult>,
    ) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        if self.is_streaming {
            return Err("Stream already active".into());
        }

        if !self.model_path.exists() {
            return Err(format!(
                "Whisper model not found at: {}",
                self.model_path.display()
            )
            .into());
        }

        let config = self.config.read().unwrap().clone();
        log::info!(
            "WhisperCppSTT: Starting stream (model: {}, fast: {}s, correction: {}s, pause: {}s)",
            self.model_path.display(),
            config.short_chunk_secs,
            config.long_chunk_secs,
            config.pause_secs,
        );

        let (inf_tx, inf_rx) = std::sync::mpsc::channel::<InferenceTask>();
        let (fb_tx, fb_rx) = std::sync::mpsc::channel::<FastPassFeedback>();
        let model_path = self.model_path.clone();
        let language = self.language.clone();
        let initial_prompt = crate::vocabulary::whisper_prompt("", &self.vocabulary);
        let stop_flag = Arc::clone(&self.stop_flag);
        let tx = result_tx.clone();
        let outstanding = Arc::clone(&self.passes_outstanding);
        let threads = crate::stt::local_threads::session_threads() as i32;
        log::info!("WhisperCppSTT: {threads} threads");

        let thread = std::thread::Builder::new().name(format!("whisper-inf-{}", crate::stt::lat_probe::tag())).spawn(move || {
            use whisper_rs::{
                FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters,
            };

            // Suppress whisper.cpp verbose output by setting log callback to no-op
            // (whisper-rs 0.16 may not expose this; we rely on params instead)

            let model_str = model_path.to_string_lossy().to_string();
            let ctx = match WhisperContext::new_with_params(
                &model_str,
                WhisperContextParameters::default(),
            ) {
                Ok(ctx) => ctx,
                Err(e) => {
                    log::error!("WhisperCppSTT: Failed to load model: {}", e);
                    return;
                }
            };

            let mut state = match ctx.create_state() {
                Ok(s) => s,
                Err(e) => {
                    log::error!("WhisperCppSTT: Failed to create state: {}", e);
                    return;
                }
            };

            log::info!("WhisperCppSTT: Model loaded, inference thread ready");

            let mut pending = BinaryHeap::<PrioritizedTask>::new();
            let mut seq_counter = 0u64;
            let mut last_emitted_text = String::new();

            let run_whisper = |state: &mut whisper_rs::WhisperState,
                               samples: &[f32],
                               lang: &str|
             -> (String, Option<String>) {
                let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
                let lang_code = lang.split('-').next().unwrap_or(lang);
                params.set_language(if lang_code.eq_ignore_ascii_case("auto") {
                    None
                } else {
                    Some(lang_code)
                });
                params.set_print_special(false);
                params.set_print_progress(false);
                params.set_print_realtime(false);
                params.set_print_timestamps(false);
                params.set_n_threads(threads);
                params.set_no_context(true);
                // Suppress blank/silence hallucinations
                params.set_suppress_blank(true);
                params.set_suppress_nst(true);
                // Higher no-speech threshold to avoid transcribing silence
                params.set_no_speech_thold(0.6);
                // Names and terms to spell right (224 tokens at most; applies with no_context too).
                if !initial_prompt.is_empty() {
                    params.set_initial_prompt(&initial_prompt);
                }

                match crate::stt::lat_probe::timed(|| state.full(params, samples)) {
                    Ok(()) => {
                        let n = state.full_n_segments();
                        let mut text = String::new();
                        for i in 0..n {
                            if let Some(seg) = state.get_segment(i) {
                                if let Ok(t) = seg.to_str() {
                                    text.push_str(t);
                                }
                            }
                        }
                        // Apply hallucination filter
                        let detected_language = if lang_code.eq_ignore_ascii_case("auto") {
                            whisper_rs::get_lang_str(state.full_lang_id_from_state())
                                .map(str::to_string)
                        } else {
                            Some(lang.to_string())
                        };
                        (clean_whisper_text(&text), detected_language)
                    }
                    Err(e) => {
                        log::error!("WhisperCppSTT: Inference failed: {}", e);
                        (String::new(), crate::stt::provider::reported_language(lang))
                    }
                }
            };

            loop {
                // Check stop flag FIRST — exit immediately if stopped
                if stop_flag.load(AtomicOrdering::SeqCst) {
                    log::info!("WhisperCppSTT: Stop flag set, exiting inference thread");
                    break;
                }

                // Drain all available tasks
                while let Ok(task) = inf_rx.try_recv() {
                    seq_counter += 1;
                    pending.push(PrioritizedTask {
                        task,
                        seq: seq_counter,
                    });
                }

                // If empty, block until one arrives (with timeout to check stop_flag)
                if pending.is_empty() {
                    match inf_rx.recv_timeout(Duration::from_millis(100)) {
                        Ok(task) => {
                            seq_counter += 1;
                            pending.push(PrioritizedTask {
                                task,
                                seq: seq_counter,
                            });
                        }
                        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => continue,
                        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                    }
                    // Drain any more that arrived
                    while let Ok(task) = inf_rx.try_recv() {
                        seq_counter += 1;
                        pending.push(PrioritizedTask {
                            task,
                            seq: seq_counter,
                        });
                    }
                }

                // Queue limit: if too many tasks, drop older fast passes
                while pending.len() > MAX_QUEUE_SIZE {
                    // Peek — if it's a FastPass, drop it; otherwise keep it
                    if let Some(ptask) = pending.peek() {
                        match ptask.task {
                            InferenceTask::FastPass { .. } => {
                                pending.pop(); // drop stale fast pass
                                outstanding.fetch_sub(1, AtomicOrdering::SeqCst);
                            }
                            _ => break, // don't drop non-fast tasks
                        }
                    } else {
                        break;
                    }
                }

                // Pop highest priority task
                let ptask = match pending.pop() {
                    Some(t) => t,
                    None => continue,
                };

                // Check stop flag again before expensive inference
                if stop_flag.load(AtomicOrdering::SeqCst) {
                    break;
                }

                match ptask.task {
                    InferenceTask::Shutdown => break,

                    InferenceTask::FastPass {
                        samples,
                        segment_id,
                        timestamp_ms,
                    } => {
                        let (text, detected_language) = run_whisper(&mut state, &samples, &language);
                        if !text.is_empty() {
                            let _ = fb_tx.send(FastPassFeedback {
                                text: text.clone(),
                            });

                            if text != last_emitted_text {
                                last_emitted_text = text.clone();
                                let _ = tx.blocking_send(TranscriptResult {
                                    text,
                                    is_final: false,
                                    confidence: 0.80,
                                    timestamp_ms,
                                    speaker: None,
                                    language: detected_language,
                                    segment_id: Some(segment_id),
                                    duration_ms: None,
                                    speaker_tag: None,
                                    turn: None,
                                });
                            }
                        }
                        // After the feedback above, so the text can be read once the count reads zero.
                        outstanding.fetch_sub(1, AtomicOrdering::SeqCst);
                    }

                    InferenceTask::CorrectionPass {
                        samples,
                        segment_id,
                        timestamp_ms,
                        fast_words,
                    } => {
                        let (correction_text, detected_language) =
                            run_whisper(&mut state, &samples, &language);
                        if correction_text.is_empty() {
                            continue;
                        }

                        let correction_words: Vec<&str> =
                            correction_text.split_whitespace().collect();
                        let old_words: Vec<&str> =
                            fast_words.iter().map(|s| s.as_str()).collect();

                        let merged = word_diff::merge_correction(&old_words, &correction_words);

                        if !merged.is_empty() && merged != last_emitted_text {
                            last_emitted_text = merged.clone();
                            let _ = tx.blocking_send(TranscriptResult {
                                text: merged,
                                is_final: false,
                                confidence: 0.92,
                                timestamp_ms,
                                speaker: None,
                                language: detected_language,
                                segment_id: Some(segment_id),
                                duration_ms: None,
                                speaker_tag: None,
                                turn: None,
                            });
                        }
                    }

                    InferenceTask::Finalize {
                        segment_id,
                        text,
                        timestamp_ms,
                    } => {
                        last_emitted_text.clear();

                        if !text.is_empty() {
                            let _ = tx.blocking_send(TranscriptResult {
                                text,
                                is_final: true,
                                confidence: 0.92,
                                timestamp_ms,
                                speaker: None,
                                language: crate::stt::provider::reported_language(&language),
                                segment_id: Some(segment_id),
                                duration_ms: None,
                                speaker_tag: None,
                                turn: None,
                            });
                        }
                    }
                }
            }

            log::info!("WhisperCppSTT: Inference thread exiting");
        })?;

        self.result_tx = Some(result_tx);
        self.inference_tx = Some(inf_tx);
        self.feedback_rx = Some(std::sync::Mutex::new(fb_rx));
        self.inference_thread = Some(thread);
        self.is_streaming = true;
        self.stop_flag.store(false, AtomicOrdering::SeqCst);
        self.start_time = Some(Instant::now());
        self.fast_buffer.clear();
        self.line_audio.clear();
        self.buffer_has_speech = false;
        self.passes_outstanding.store(0, AtomicOrdering::SeqCst);
        self.tracker = Some(SpeechTracker::create());
        self.fast_text_this_line.clear();
        self.prev_fast_text.clear();
        self.line_counter = 0;
        self.has_content_this_line = false;
        self.last_new_content_time = None;
        self.last_correction_time = None;

        log::info!("WhisperCppSTT: Stream started");
        Ok(())
    }

    async fn feed_audio(
        &mut self,
        chunk: AudioChunk,
    ) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        if !self.is_streaming || self.stop_flag.load(AtomicOrdering::SeqCst) {
            return Ok(());
        }

        // Drain feedback
        self.drain_feedback();

        // Read live config
        let config = self.config.read().unwrap().clone();
        let short_samples = (SAMPLE_RATE as f32 * config.short_chunk_secs) as usize;
        let max_line_samples = (SAMPLE_RATE as f32 * MAX_LINE_SECS) as usize;

        // Track if this chunk has speech, and how long the speaker has been quiet
        let tracker = self.tracker.get_or_insert_with(SpeechTracker::create);
        if tracker.push(&chunk.pcm_data) {
            self.buffer_has_speech = true;
        }
        let silence_secs = tracker.silence_secs();

        // Accumulate audio
        self.fast_buffer.extend_from_slice(&chunk.pcm_data);
        self.line_audio.extend_from_slice(&chunk.pcm_data);

        // A line that has heard nothing for a while does not keep its silence
        // (the correction pass would decode it, and a long one gets truncated).
        if !self.has_content_this_line
            && !self.buffer_has_speech
            && silence_secs >= 1.0
            && self.line_audio.len() > IDLE_KEEP_SAMPLES
        {
            self.line_audio.drain(..self.line_audio.len() - IDLE_KEEP_SAMPLES);
        }

        let timestamp_ms = self
            .start_time
            .map(|t| t.elapsed().as_millis() as u64)
            .unwrap_or(chunk.timestamp_ms);

        // ── Fast pass: fire when buffer full AND contains speech, or when the
        // speaker stopped, so the last words don't wait for the chunk to fill ──
        let speaker_stopped = self.buffer_has_speech
            && silence_secs >= EARLY_FLUSH_SILENCE_SECS
            && self.fast_buffer.len() >= EARLY_FLUSH_MIN_SAMPLES;
        if self.fast_buffer.len() >= short_samples || speaker_stopped {
            if self.buffer_has_speech {
                let samples_i16 = std::mem::take(&mut self.fast_buffer);
                let samples_f32 = Self::i16_to_f32(&samples_i16);
                let seg_id = self.current_segment_id();

                self.passes_outstanding.fetch_add(1, AtomicOrdering::SeqCst);
                self.send_task(InferenceTask::FastPass {
                    samples: samples_f32,
                    segment_id: seg_id,
                    timestamp_ms,
                });

                self.has_content_this_line = true;
            } else {
                // No speech — discard the buffer, don't queue inference
                self.fast_buffer.clear();
            }
            self.buffer_has_speech = false;
        }

        // ── Word-based pause detection ──
        if self.fast_text_this_line != self.prev_fast_text {
            self.last_new_content_time = Some(Instant::now());
            self.prev_fast_text = self.fast_text_this_line.clone();
        }

        // ── Correction pass: transcribe FULL line audio, throttled ──
        let min_correction_samples = (SAMPLE_RATE as f32 * config.long_chunk_secs) as usize;
        let should_correct = self.has_content_this_line
            && !self.fast_text_this_line.is_empty()
            && self.line_audio.len() >= min_correction_samples
            && match self.last_correction_time {
                Some(last) => last.elapsed().as_secs_f32() >= config.long_chunk_secs,
                None => true,
            };

        if should_correct {
            let samples_f32 = Self::i16_to_f32(&self.line_audio);
            let seg_id = self.current_segment_id();
            let fast_words: Vec<String> = self
                .fast_text_this_line
                .split_whitespace()
                .map(|w| w.to_string())
                .collect();

            self.send_task(InferenceTask::CorrectionPass {
                samples: samples_f32,
                segment_id: seg_id,
                timestamp_ms,
                fast_words,
            });

            self.last_correction_time = Some(Instant::now());
        }

        // ── Pause detection: finalize once the speaker has been quiet for the
        // pause and every pass for the line has returned. The word-based rule
        // (no new words for pause_secs) stays as a backstop. ──
        let passes_outstanding = self.passes_outstanding.load(AtomicOrdering::SeqCst);
        let line_ended = line_has_ended(
            silence_secs,
            vad_pause_secs(config.pause_secs),
            self.buffer_has_speech,
            passes_outstanding,
        );
        let words_stopped = match self.last_new_content_time {
            Some(last) => last.elapsed().as_secs_f32() >= config.pause_secs,
            None => false,
        };
        let should_finalize = self.has_content_this_line
            && !self.fast_text_this_line.is_empty()
            && (line_ended || words_stopped);

        // A line whose passes found no words is dropped once it has gone quiet.
        if self.has_content_this_line && self.fast_text_this_line.is_empty() && line_ended {
            self.start_new_line();
        }

        let force_finalize =
            self.has_content_this_line && self.line_audio.len() >= max_line_samples;

        if should_finalize || force_finalize {
            self.drain_feedback();

            let seg_id = self.current_segment_id();
            let text = self.fast_text_this_line.clone();

            self.send_task(InferenceTask::Finalize {
                segment_id: seg_id,
                text,
                timestamp_ms,
            });

            self.start_new_line();
        }

        Ok(())
    }

    async fn stop_stream(&mut self) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        if !self.is_streaming {
            return Ok(());
        }

        log::info!("WhisperCppSTT: Stopping stream");

        // Set stop flag IMMEDIATELY — inference thread checks this before each task
        self.stop_flag.store(true, AtomicOrdering::SeqCst);

        // Send shutdown signal
        self.send_task(InferenceTask::Shutdown);

        // Drop channels immediately to prevent old results from leaking
        // into new meetings. This closes the mpsc channels, causing
        // blocking_send to fail and recv to return None.
        self.inference_tx = None;
        self.feedback_rx = None;
        self.result_tx = None;

        // Join with timeout — don't block forever if inference is stuck
        if let Some(thread) = self.inference_thread.take() {
            let join_deadline = Instant::now() + Duration::from_secs(2);
            loop {
                if thread.is_finished() {
                    let _ = thread.join();
                    break;
                }
                if Instant::now() >= join_deadline {
                    log::warn!("WhisperCppSTT: Inference thread didn't stop in 2s, detaching");
                    // Thread will exit eventually when it checks stop_flag
                    // or when the channel is closed
                    break;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
        }

        self.is_streaming = false;
        self.start_time = None;
        // The voice detector (a Silero session) goes with the stream, not with the provider.
        self.tracker = None;

        log::info!("WhisperCppSTT: Stream stopped");
        Ok(())
    }

    async fn test_connection(&self) -> Result<bool, Box<dyn std::error::Error + Send + Sync>> {
        Ok(self.model_path.exists())
    }

    fn set_language(&mut self, language: &str) {
        self.language = language.split('-').next().unwrap_or(language).to_string();
        log::info!("WhisperCppSTT: Language set to {}", self.language);
    }
}

/// Transcribes a whole clip with one whisper.cpp pass and times loading and decoding. Used to
/// check a model on import and to time it on this PC. Blocks until the clip is done.
pub fn transcribe_clip(
    model_path: &std::path::Path,
    language: &str,
    samples: &[i16],
) -> Result<super::local_engines::validate::ClipRun, String> {
    use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

    let started = Instant::now();
    let model_str = model_path.to_string_lossy().to_string();
    let ctx = WhisperContext::new_with_params(&model_str, WhisperContextParameters::default())
        .map_err(|e| format!("whisper.cpp could not load the model: {e}"))?;
    let mut state = ctx.create_state().map_err(|e| format!("whisper.cpp could not start: {e}"))?;
    let loaded = Instant::now();

    let audio: Vec<f32> = samples.iter().map(|&s| s as f32 / 32768.0).collect();
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    let code = language.split('-').next().unwrap_or(language);
    params.set_language(if code.eq_ignore_ascii_case("auto") { None } else { Some(code) });
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    params.set_n_threads(std::thread::available_parallelism().map(|n| n.get().min(4) as i32).unwrap_or(4));
    params.set_no_context(true);
    state.full(params, &audio).map_err(|e| format!("whisper.cpp could not read the clip: {e}"))?;
    let mut text = String::new();
    for i in 0..state.full_n_segments() {
        if let Some(segment) = state.get_segment(i) {
            if let Ok(t) = segment.to_str() {
                text.push_str(t);
            }
        }
    }
    let finished = Instant::now();
    Ok(super::local_engines::validate::ClipRun {
        text: clean_whisper_text(&text),
        load_secs: loaded.duration_since(started).as_secs_f64(),
        decode_secs: finished.duration_since(loaded).as_secs_f64(),
        audio_secs: samples.len() as f64 / SAMPLE_RATE as f64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_default_pause_is_shortened_with_a_vad_and_a_custom_one_is_kept() {
        assert_eq!(vad_pause_secs(DualPassConfig::default().pause_secs), VAD_PAUSE_SECS);
        assert_eq!(vad_pause_secs(3.0), 3.0);
        assert_eq!(vad_pause_secs(0.5), 0.5);
    }

    #[test]
    fn a_line_ends_only_when_quiet_nothing_is_unsent_and_every_pass_returned() {
        assert!(line_has_ended(0.8, 0.8, false, 0));
        assert!(!line_has_ended(0.5, 0.8, false, 0), "still inside the pause");
        assert!(!line_has_ended(2.0, 0.8, true, 0), "speech waits to be sent");
        assert!(!line_has_ended(2.0, 0.8, false, 1), "a pass has not returned yet");
    }

    #[test]
    fn the_default_pause_is_the_one_the_vad_shortens() {
        assert_eq!(DualPassConfig::default().pause_secs, DEFAULT_PAUSE_SECS);
    }

    /// With a real ggml file: it is recognised, passes the import check and gets a speed.
    /// `NEXQ_WHISPER_BIN=<path to ggml-tiny.bin> cargo test --lib whisper_cpp -- --ignored --nocapture`
    #[test]
    #[ignore = "needs a downloaded ggml model"]
    fn a_real_ggml_file_passes_the_import_check_and_gets_a_speed() {
        use crate::stt::local_engines::{custom_models, validate};
        let path = std::path::PathBuf::from(std::env::var("NEXQ_WHISPER_BIN").expect("set NEXQ_WHISPER_BIN"));
        assert_eq!(custom_models::detect_layout(&path).unwrap(), custom_models::ModelLayout::WhisperMultilingual);
        let run = validate::check_decodes(&path).expect("decodes the validation clip");
        println!("import check text: {}", run.text);
        let timed = validate::run_clip(&path, &validate::speed_clip()).unwrap();
        let check = validate::SpeedCheck::from_run("whisper_cpp", "tiny", true, &timed).unwrap();
        println!("rtf {:.3} load {:.1}s decode {:.1}s -> {:?}", check.rtf, check.load_secs, check.decode_secs, check.verdict);
    }
}
