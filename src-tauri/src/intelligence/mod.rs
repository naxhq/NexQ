pub mod action_config;
pub mod asker;
pub mod context_builder;
pub mod context_scope;
pub mod prompt_templates;
pub mod question_detector;
pub mod question_packs;
pub mod selection;
pub mod transcript_buffer;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::Emitter;

use action_config::AllActionConfigs;
use context_builder::ContextBuilder;
use question_detector::{DetectedQuestion, QuestionDetector, QuestionLanguage};
use transcript_buffer::TranscriptBuffer;

use crate::llm::provider::{CancelToken, GenerationParams};

/// Event payload for question detection events emitted to the frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionDetectedPayload {
    pub question: DetectedQuestion,
}

/// The generation currently in flight: its request id and cancel token.
type InFlight = Option<(String, Arc<CancelToken>)>;

/// Background generations (the automatic summary): request id and cancel token.
/// They never take the foreground slot, so a question asked meanwhile is not refused.
type Background = Arc<Mutex<std::collections::HashMap<String, Arc<CancelToken>>>>;

/// Holds a background generation's cancel token until it is dropped. Unlike
/// [`GenerationGuard`] it does not mark the engine busy and does not tell the live
/// gate that a live answer runs.
pub struct BackgroundGuard {
    id: String,
    background: Background,
    cancel_token: Arc<CancelToken>,
}

impl BackgroundGuard {
    pub fn cancel_token(&self) -> Arc<CancelToken> {
        self.cancel_token.clone()
    }
}

impl Drop for BackgroundGuard {
    fn drop(&mut self) {
        if let Ok(mut map) = self.background.lock() {
            // Only our own entry: a newer run with the same id keeps its token.
            if map.get(&self.id).is_some_and(|t| Arc::ptr_eq(t, &self.cancel_token)) {
                map.remove(&self.id);
            }
        }
    }
}

/// What `generate_assist` holds while it runs: the foreground slot, or (for an
/// automatic summary) a background entry.
pub enum Claim {
    Foreground(GenerationGuard),
    Background(BackgroundGuard),
}

impl Claim {
    pub fn cancel_token(&self) -> Arc<CancelToken> {
        match self {
            Claim::Foreground(g) => g.cancel_token(),
            Claim::Background(g) => g.cancel_token(),
        }
    }
}

/// RAII hold on the engine's "generating" state. Dropping it (on any exit path of
/// `generate_assist`, including early `?` returns) marks the engine idle again and
/// forgets the in-flight generation. Owns the fresh `CancelToken` of this generation.
pub struct GenerationGuard {
    is_generating: Arc<AtomicBool>,
    in_flight: Arc<Mutex<InFlight>>,
    cancel_token: Arc<CancelToken>,
    /// Tells `ai_runs` a live answer runs, so notes, chats and the brief on
    /// the same local server wait or stop. An atomic add: no added latency.
    _live: crate::ai_runs::LiveBusy,
}

impl GenerationGuard {
    /// Token that `cancel_generation` fires to stop this generation.
    pub fn cancel_token(&self) -> Arc<CancelToken> {
        self.cancel_token.clone()
    }
}

impl Drop for GenerationGuard {
    fn drop(&mut self) {
        if let Ok(mut slot) = self.in_flight.lock() {
            *slot = None;
        }
        self.is_generating.store(false, Ordering::SeqCst);
    }
}

/// The language one side of the meeting is transcribed in, as far as the
/// question detector needs it: the one picked for the side and, while that is
/// Auto-detect, the one the speech engine reported last.
#[derive(Debug, Clone, Default)]
struct SideLanguage {
    configured: String,
    reported: Option<String>,
}

impl SideLanguage {
    fn question_language(&self) -> QuestionLanguage {
        QuestionLanguage::resolve(&self.configured, self.reported.as_deref())
    }
}

/// Which of the two sides a speaker label is: 0 for "You" (the microphone, labelled
/// "User" by the browser's speech recognition), 1 for "Them" or the room.
fn side_index(speaker: &str) -> usize {
    usize::from(!(speaker.eq_ignore_ascii_case("you") || speaker.eq_ignore_ascii_case("user")))
}

/// Orchestrates: read transcript -> detect question -> load context -> build prompt -> LLM stream
pub struct IntelligenceEngine {
    pub transcript_buffer: TranscriptBuffer,
    question_detector: QuestionDetector,
    /// What each side is transcribed in ("You", then "Them"), to pick the question word lists.
    languages: [SideLanguage; 2],
    auto_trigger: AtomicBool,
    is_generating: Arc<AtomicBool>,
    /// Request id + cancel token of the generation in flight (for the cancelled end event).
    in_flight: Arc<Mutex<InFlight>>,
    background: Background,
    last_detected_question: Option<DetectedQuestion>,
    /// Start time of the paragraph from Them whose questions Assist stopped
    /// using because a newer question started. A final that re-sends that
    /// paragraph must not bring any of them back.
    dismissed_paragraph: Option<u64>,
    /// Id of the last final line from Them, to tell a line that continues from
    /// one that starts.
    them_final_line: Option<String>,
    action_configs: AllActionConfigs,
}

impl Default for IntelligenceEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl IntelligenceEngine {
    pub fn new() -> Self {
        Self {
            transcript_buffer: TranscriptBuffer::new(),
            question_detector: QuestionDetector::new(),
            languages: Default::default(),
            auto_trigger: AtomicBool::new(true),
            is_generating: Arc::new(AtomicBool::new(false)),
            in_flight: Arc::new(Mutex::new(None)),
            background: Arc::new(Mutex::new(std::collections::HashMap::new())),
            last_detected_question: None,
            dismissed_paragraph: None,
            them_final_line: None,
            action_configs: AllActionConfigs::default(),
        }
    }

    /// Set the transcription language of a side (a BCP-47 code or "auto"), so its
    /// lines are read with the question words of that language. Call it when a
    /// meeting starts and whenever a side's language changes; it drops the
    /// language the engine reported before.
    pub fn set_side_language(&mut self, speaker: &str, configured: &str) {
        self.languages[side_index(speaker)] = SideLanguage {
            configured: configured.to_string(),
            reported: None,
        };
    }

    /// The transcription languages picked for the two sides ("You", then "Them"): BCP-47
    /// codes or "auto", empty before any capture.
    pub fn side_languages(&self) -> [&str; 2] {
        [self.languages[0].configured.as_str(), self.languages[1].configured.as_str()]
    }

    /// Note the language the speech engine reports for a side's results. It
    /// counts only while the side is on Auto-detect.
    pub fn note_reported_language(&mut self, speaker: &str, language: &str) {
        let side = &mut self.languages[side_index(speaker)];
        if !language.is_empty() && side.reported.as_deref() != Some(language) {
            side.reported = Some(language.to_string());
        }
    }

    /// The question word lists a speaker's lines are read with.
    fn question_language(&self, speaker: &str) -> QuestionLanguage {
        self.languages[side_index(speaker)].question_language()
    }

    /// Push a transcript segment into the buffer and run question detection.
    /// Returns detected questions (if any) so the caller can emit events.
    pub fn push_transcript(
        &mut self,
        text: String,
        speaker: String,
        timestamp_ms: u64,
        is_final: bool,
    ) -> Vec<DetectedQuestion> {
        self.push_tagged_transcript(text, speaker, timestamp_ms, is_final, None)
    }

    /// [`push_transcript`](Self::push_transcript) for a line that carries a
    /// diarization tag ("S2"): the questions found in it say who asked.
    pub fn push_tagged_transcript(
        &mut self,
        text: String,
        speaker: String,
        timestamp_ms: u64,
        is_final: bool,
        speaker_tag: Option<&str>,
    ) -> Vec<DetectedQuestion> {
        self.push_transcript_with_context(text, speaker, timestamp_ms, is_final, speaker_tag, None)
    }

    pub fn push_accumulated_transcript(
        &mut self,
        output: &crate::stt::segment_accumulator::AccumulatorOutput,
        speaker: &str,
        line_id: &str,
    ) -> Vec<DetectedQuestion> {
        use crate::stt::provider::TurnSignal;
        if output.turn == Some(TurnSignal::Removed) {
            self.transcript_buffer.remove_segment(speaker, output.timestamp_ms);
            if self.them_final_line.as_deref() == Some(line_id) { self.them_final_line = None; }
            if self.last_detected_question.as_ref().is_some_and(|q| q.source == speaker && q.timestamp_ms == output.timestamp_ms) {
                self.last_detected_question = None;
            }
            return Vec::new();
        }
        // The corrected text decides again whether its line is the current question.
        let was_current = output.turn == Some(TurnSignal::Replacement)
            && self.last_detected_question.as_ref().is_some_and(|q| q.source == speaker && q.timestamp_ms == output.timestamp_ms);
        if was_current { self.last_detected_question = None; }
        if output.turn == Some(TurnSignal::Replacement) && !was_current && self.them_final_line.as_deref().is_some_and(|id| id != line_id) {
            self.transcript_buffer.push_segment(output.text.clone(), speaker.into(), output.timestamp_ms, output.is_final);
            return Vec::new();
        }
        if output.turn == Some(TurnSignal::Replacement) && self.them_final_line.is_none() {
            self.them_final_line = Some(line_id.to_string());
        }
        self.push_transcript_with_context(output.text.clone(), speaker.into(), output.timestamp_ms, output.is_final,
            output.speaker_tag.as_deref(), output.question_context.as_deref())
    }

    fn push_transcript_with_context(
        &mut self, text: String, speaker: String, timestamp_ms: u64, is_final: bool,
        speaker_tag: Option<&str>, question_context: Option<&str>,
    ) -> Vec<DetectedQuestion> {
        self.transcript_buffer
            .push_segment(text.clone(), speaker.clone(), timestamp_ms, is_final);

        // Only detect questions on final segments
        if !is_final {
            return Vec::new();
        }

        let mut questions = self
            .question_detector
            .detect_questions_in(question_context.unwrap_or(&text), timestamp_ms, &speaker, self.question_language(&speaker));
        if let Some(tag) = speaker_tag.filter(|t| !t.is_empty()) {
            for q in &mut questions {
                q.speaker_tag = Some(tag.to_string());
            }
        }

        // Store the most recent high-confidence question, unless it is one
        // Assist already dropped (the final re-sends its old line)
        let dismissed = self.dismissed_paragraph;
        let best = questions
            .iter()
            .filter(|q| !(q.source == "Them" && dismissed == Some(q.timestamp_ms)))
            .max_by(|a, b| {
                a.confidence
                    .partial_cmp(&b.confidence)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .cloned();
        if let Some(q) = best {
            self.last_detected_question = Some(q);
        }

        questions
    }

    /// Tell the engine about a line from Them (interim or final) with the
    /// accumulator's line id and text. When an interim starts a new line that
    /// reads as a question, the question detected from the earlier line of
    /// Them is stale: Assist stops using it until a final detects a new one.
    /// Other talk ("Mm-hmm", an answer) keeps it. Interims grow, so each one
    /// is checked; a final that starts a line is checked too. Call this before
    /// `push_transcript` so a question in that final becomes the new one. Without a question Assist works from the recent transcript.
    pub fn note_them_line(&mut self, line_id: &str, text: &str, is_final: bool) {
        // A line that continues the last final one (also the old paragraph a
        // new final re-sends) changes nothing. Providers that only send
        // placeholder interims reach a new line through its final.
        let continues = self.them_final_line.as_deref() == Some(line_id);
        if is_final {
            self.them_final_line = Some(line_id.to_string());
        }
        if continues {
            return;
        }
        if !question_detector::looks_like_new_question(text, self.question_language("Them")) {
            return;
        }
        if self.last_detected_question.as_ref().is_some_and(|q| q.source == "Them") {
            if let Some(q) = self.last_detected_question.take() {
                self.dismissed_paragraph = Some(q.timestamp_ms);
            }
        }
    }

    /// Main entry point: generate AI assistance in the given mode.
    /// Orchestrates the full pipeline: transcript -> question -> context -> prompt -> LLM stream.
    ///
    /// This is called from the Tauri command layer. The LLMRouter and ContextManager
    /// are passed in because they live in AppState under separate locks.
    // Every argument is a separate input; a parameter struct would only restate them.
    #[allow(clippy::too_many_arguments)]
    pub async fn generate_assist(
        system_prompt: &str,
        mode: &str,
        custom_question: Option<&str>,
        transcript_text: String,
        last_question: Option<DetectedQuestion>,
        context_text: String,
        include_context: bool,
        include_transcript: bool,
        include_question: bool,
        include_rag: bool,
        include_instructions: bool,
        // The "Who asked" section body (empty: none), see `asker.rs`.
        asker: &str,
        llm_provider: Arc<tokio::sync::Mutex<Box<dyn crate::llm::provider::LLMProvider>>>,
        model: String,
        provider_name: String,
        params: GenerationParams,
        // New metadata fields for StreamStartEvent
        temperature: f64,
        rag_query: Option<String>,
        rag_chunks: Vec<crate::llm::provider::RagChunkInfo>,
        rag_chunks_filtered: usize,
        rag_total_candidates: usize,
        transcript_window_seconds: u64,
        transcript_segments_count: usize,
        transcript_segments_total: usize,
        scope_label: Option<String>,
        app_handle: tauri::AppHandle,
        cancel_token: Arc<CancelToken>,
    ) -> Result<(), String> {
        // The token is created by `begin_generation` (before the guard is handed out),
        // so a Stop pressed while the prompt is still being assembled is not lost.
        let params = GenerationParams {
            cancel: Some(cancel_token.clone()),
            ..params
        };

        // Build the prompt using configurable flags.
        // The system prompt IS the only instruction (per-action editable + composed instructions).
        // The user message contains only togglable data sections (transcript, RAG, questions).
        let builder = ContextBuilder::new();
        let messages = builder.build_prompt_with_config(
            system_prompt,
            &transcript_text,
            last_question.as_ref(),
            &context_text,
            custom_question,
            include_context,
            include_transcript,
            include_question,
            asker,
        );

        // Check for cancellation before starting
        if cancel_token.is_cancelled() {
            return Ok(());
        }

        // Extract actual messages for the call log
        let system_msg = messages.iter()
            .find(|m| m.role == "system")
            .map(|m| m.content.clone())
            .unwrap_or_default();
        let user_msg = messages.iter()
            .find(|m| m.role == "user")
            .map(|m| m.content.clone())
            .unwrap_or_default();

        // Emit stream start with actual prompt data
        let _ = app_handle.emit(
            "llm_stream_start",
            crate::llm::provider::StreamStartPayload {
                mode: mode.to_string(),
                model: model.clone(),
                provider: provider_name.clone(),
                system_prompt: system_msg,
                user_prompt: user_msg,
                include_transcript,
                include_rag,
                include_instructions,
                include_question,
                temperature,
                rag_query,
                rag_chunks,
                rag_chunks_filtered,
                rag_total_candidates,
                transcript_window_seconds,
                transcript_segments_count,
                transcript_segments_total,
                request_id: params.request_id.clone(),
                session_key: None,
                scope_label,
            },
        );

        // Call the LLM provider's stream_completion
        let provider_guard = llm_provider.lock().await;
        let result = provider_guard
            .stream_completion(messages, &model, params, app_handle.clone(), None)
            .await;

        // The provider already emitted llm_stream_end / llm_stream_error for this request.
        // A cancelled stream is a normal stop: `cancel_generation` emitted the end event.
        // An error that merely surfaced because the stream was stopped is not a failure.
        match result {
            Ok(_) | Err(crate::llm::provider::LLMError::Cancelled) => Ok(()),
            Err(_) if cancel_token.is_cancelled() => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }

    /// Claim the engine for a new generation. Returns `None` if one is already running.
    /// Creates a fresh cancel token and records it with `request_id` so `cancel_generation`
    /// can stop it and address its cancelled end event. The guard releases the engine on drop.
    pub fn begin_generation(&self, request_id: &str) -> Option<GenerationGuard> {
        self.is_generating
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .ok()?;
        let cancel_token = Arc::new(CancelToken::new());
        if let Ok(mut slot) = self.in_flight.lock() {
            *slot = Some((request_id.to_string(), cancel_token.clone()));
        }
        Some(GenerationGuard {
            is_generating: self.is_generating.clone(),
            in_flight: self.in_flight.clone(),
            cancel_token,
            _live: crate::ai_runs::LiveGate::global().enter(),
        })
    }

    /// Register a background generation. Always succeeds: it does not use the
    /// foreground slot, so [`begin_generation`](Self::begin_generation) still works.
    pub fn begin_background_generation(&self, request_id: &str) -> BackgroundGuard {
        let cancel_token = Arc::new(CancelToken::new());
        if let Ok(mut map) = self.background.lock() {
            map.insert(request_id.to_string(), cancel_token.clone());
        }
        BackgroundGuard { id: request_id.to_string(), background: self.background.clone(), cancel_token }
    }

    /// Ask the in-flight generation to stop. Returns its request id when one is running
    /// (consuming it, so the cancelled end event is emitted once).
    pub fn cancel(&self) -> Option<String> {
        let (request_id, token) = self.in_flight.lock().ok()?.take()?;
        token.cancel();
        Some(request_id)
    }

    /// Like `cancel`, but only when `request_id` is the generation in flight,
    /// so stopping one answer can never stop another that took its place.
    pub fn cancel_request(&self, request_id: &str) -> Option<String> {
        let mut slot = self.in_flight.lock().ok()?;
        if slot.as_ref().map(|(id, _)| id.as_str()) != Some(request_id) {
            // A background generation (the automatic summary) is stopped by its own id.
            let token = self.background.lock().ok()?.remove(request_id)?;
            token.cancel();
            return Some(request_id.to_string());
        }
        let (request_id, token) = slot.take()?;
        token.cancel();
        Some(request_id)
    }

    /// Check if currently generating.
    pub fn is_generating(&self) -> bool {
        self.is_generating.load(Ordering::SeqCst)
    }

    /// Toggle auto-detection of questions.
    pub fn set_auto_trigger(&self, enabled: bool) {
        self.auto_trigger.store(enabled, Ordering::SeqCst);
    }

    /// Check if auto-trigger is enabled.
    pub fn auto_trigger_enabled(&self) -> bool {
        self.auto_trigger.load(Ordering::SeqCst)
    }

    /// Set the transcript buffer context window size.
    pub fn set_context_window(&mut self, seconds: u64) {
        self.transcript_buffer.set_window_seconds(seconds);
    }

    /// Get the most recently detected question.
    pub fn last_detected_question(&self) -> Option<&DetectedQuestion> {
        self.last_detected_question.as_ref()
    }

    /// Get recent transcript text within the configured window.
    pub fn get_recent_transcript(&self) -> String {
        let window = self.transcript_buffer.window_seconds();
        self.transcript_buffer.get_recent_text(window)
    }

    /// Get all transcript text (for Recap mode with window=0).
    pub fn get_all_transcript(&self) -> String {
        self.transcript_buffer.get_all_text()
    }

    /// Set action configs (called from IPC when frontend syncs).
    pub fn set_action_configs(&mut self, mut configs: AllActionConfigs) {
        configs.refresh_default_prompts();
        self.action_configs = configs;
    }

    /// Get action configs.
    pub fn get_action_configs(&self) -> &AllActionConfigs {
        &self.action_configs
    }

    /// Get a specific action config by mode key.
    pub fn get_action_config(&self, mode: &str) -> Option<&action_config::ActionConfig> {
        self.action_configs.actions.get(mode)
    }

    /// Reset per-meeting state so the next meeting starts clean.
    /// Clears the transcript buffer and last detected question.
    pub fn clear_session(&mut self) {
        self.transcript_buffer.clear();
        self.last_detected_question = None;
        self.dismissed_paragraph = None;
        self.them_final_line = None;
        log::info!("[intelligence] session cleared for new meeting");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_question_corrected_to_a_statement_is_no_longer_the_question() {
        use crate::stt::{provider::TurnSignal, segment_accumulator::AccumulatorOutput};
        let line = |id: &str, text: &str, timestamp_ms, turn| AccumulatorOutput {
            id: id.into(), text: text.into(), speaker: "Them".into(), speaker_tag: None, timestamp_ms,
            is_final: true, confidence: 1.0, turn: Some(turn), question_context: None, context_only: false,
        };
        let mut engine = IntelligenceEngine::new();
        let say = |engine: &mut IntelligenceEngine, id: &str, text: &str, ms| {
            engine.note_them_line(id, text, true);
            engine.push_accumulated_transcript(&line(id, text, ms, TurnSignal::End), "Them", id);
        };
        say(&mut engine, "a", "What is blocking the release?", 1_000);
        assert!(engine.last_detected_question.is_some());
        // Talk that asks nothing keeps the question; correcting the question itself does not.
        say(&mut engine, "b", "Mm-hmm.", 3_000);
        assert!(engine.last_detected_question.is_some());
        engine.push_accumulated_transcript(&line("a", "Nothing is blocking the release.", 1_000, TurnSignal::Replacement), "Them", "a");
        assert!(engine.last_detected_question.is_none());
        // Correcting an older line leaves a newer question alone.
        say(&mut engine, "c", "When do we ship it?", 5_000);
        engine.push_accumulated_transcript(&line("a", "Something is blocking it.", 1_000, TurnSignal::Replacement), "Them", "a");
        assert_eq!(engine.last_detected_question.as_ref().unwrap().timestamp_ms, 5_000);
    }

    #[test]
    fn guard_blocks_second_generation_until_dropped() {
        let engine = IntelligenceEngine::new();
        let guard = engine.begin_generation("req-1").expect("first claim succeeds");
        assert!(engine.is_generating());
        assert!(engine.begin_generation("req-2").is_none());
        drop(guard);
        assert!(!engine.is_generating());
        assert!(engine.begin_generation("req-3").is_some());
    }

    #[test]
    fn a_background_generation_never_blocks_a_question() {
        let engine = IntelligenceEngine::new();
        let summary = engine.begin_background_generation("auto-summary");
        assert!(!engine.is_generating(), "the foreground slot stays free");
        let ask = engine.begin_generation("ask-1").expect("a question is not refused while the summary runs");
        assert!(engine.begin_generation("ask-2").is_none(), "a second question still waits for the first");
        // Stopping the question leaves the summary running, and the other way round.
        assert_eq!(engine.cancel_request("ask-1"), Some("ask-1".to_string()));
        assert!(ask.cancel_token().is_cancelled() && !summary.cancel_token().is_cancelled());
        drop(ask);
        assert_eq!(engine.cancel_request("auto-summary"), Some("auto-summary".to_string()));
        assert!(summary.cancel_token().is_cancelled());
        assert_eq!(engine.cancel_request("auto-summary"), None, "stopped once");
    }

    #[test]
    fn a_finished_background_generation_is_forgotten() {
        let engine = IntelligenceEngine::new();
        drop(engine.begin_background_generation("auto-summary"));
        assert_eq!(engine.cancel_request("auto-summary"), None);
        // a stop with no id never reaches a background generation
        let summary = engine.begin_background_generation("auto-summary");
        assert_eq!(engine.cancel(), None);
        assert!(!summary.cancel_token().is_cancelled());
    }

    #[test]
    fn guard_releases_on_early_error_return() {
        fn failing(engine: &IntelligenceEngine) -> Result<(), String> {
            let _guard = engine.begin_generation("req-1").ok_or("busy")?;
            Err("no active provider".to_string())
        }
        let engine = IntelligenceEngine::new();
        assert!(failing(&engine).is_err());
        assert!(!engine.is_generating());
        assert!(engine.begin_generation("req-2").is_some());
    }

    #[test]
    fn cancel_returns_request_id_once_and_fires_token() {
        let engine = IntelligenceEngine::new();
        assert_eq!(engine.cancel(), None); // nothing running
        let guard = engine.begin_generation("req-1").unwrap();
        let token = guard.cancel_token();
        assert!(!token.is_cancelled());
        assert_eq!(engine.cancel(), Some("req-1".to_string()));
        assert!(token.is_cancelled());
        assert_eq!(engine.cancel(), None);
    }

    #[test]
    fn cancelling_a_named_request_leaves_any_other_running() {
        let engine = IntelligenceEngine::new();
        assert_eq!(engine.cancel_request("auto-1"), None); // nothing running
        let guard = engine.begin_generation("yours").unwrap();
        // An automatic answer that already ended must not stop yours.
        assert_eq!(engine.cancel_request("auto-1"), None);
        assert!(!guard.cancel_token().is_cancelled());
        assert_eq!(engine.cancel_request("yours"), Some("yours".to_string()));
        assert!(guard.cancel_token().is_cancelled());
        assert_eq!(engine.cancel_request("yours"), None);
    }

    #[test]
    fn each_generation_gets_a_fresh_cancel_token() {
        let engine = IntelligenceEngine::new();
        let first = engine.begin_generation("req-1").unwrap();
        engine.cancel();
        assert!(first.cancel_token().is_cancelled());
        drop(first);
        let second = engine.begin_generation("req-2").unwrap();
        assert!(!second.cancel_token().is_cancelled());
    }

    fn them_final(engine: &mut IntelligenceEngine, id: &str, text: &str, ts: u64) {
        engine.note_them_line(id, text, true);
        engine.push_transcript(text.to_string(), "Them".to_string(), ts, true);
    }

    #[test]
    fn a_new_question_from_them_drops_the_old_detected_question() {
        let mut engine = IntelligenceEngine::new();
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        assert!(engine.last_detected_question().is_some());
        // An interim that extends the same line keeps it.
        engine.note_them_line("acc_1", "Why do you want this job? and", false);
        assert!(engine.last_detected_question().is_some());
        // A new line that is a question has started after a pause.
        engine.note_them_line("acc_2", "So how did you handle that", false);
        assert!(engine.last_detected_question().is_none());
        // The final that starts that line re-sends the old line first: it must
        // not bring the question back.
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        them_final(&mut engine, "acc_2", "So how did you handle that?", 62_000);
        assert_eq!(
            engine.last_detected_question().map(|q| q.text.as_str()),
            Some("So how did you handle that?")
        );
    }

    #[test]
    fn talk_that_is_not_a_question_keeps_the_detected_question() {
        for text in ["Mm-hmm.", "Take your time with that.", "Yeah, that makes sense.", "Okay"] {
            let mut engine = IntelligenceEngine::new();
            them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
            engine.note_them_line("acc_2", text, false);
            assert!(engine.last_detected_question().is_some(), "{text}");
            // The final of that line does not touch it either.
            them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
            them_final(&mut engine, "acc_2", text, 62_000);
            assert_eq!(
                engine.last_detected_question().map(|q| q.text.as_str()),
                Some("Why do you want this job?"),
                "{text}"
            );
        }
    }

    #[test]
    fn a_short_question_drops_it_and_so_does_a_line_that_grows_into_one() {
        let mut engine = IntelligenceEngine::new();
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        engine.note_them_line("acc_2", "Why?", false);
        assert!(engine.last_detected_question().is_none());

        let mut engine = IntelligenceEngine::new();
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        engine.note_them_line("acc_2", "Okay", false);
        assert!(engine.last_detected_question().is_some());
        engine.note_them_line("acc_2", "Okay, and what about the budget", false);
        assert!(engine.last_detected_question().is_none());
    }

    #[test]
    fn every_question_of_the_dropped_paragraph_stays_dropped() {
        let mut engine = IntelligenceEngine::new();
        let old = "Why this company? And why now?";
        them_final(&mut engine, "acc_1", old, 1_000);
        assert!(engine.last_detected_question().is_some());
        engine.note_them_line("acc_2", "How would you start", false);
        assert!(engine.last_detected_question().is_none());
        // The final re-sends the old paragraph: neither of its questions returns.
        them_final(&mut engine, "acc_1", old, 1_000);
        assert!(engine.last_detected_question().is_none());
    }

    #[test]
    fn a_final_only_line_drops_the_question_only_when_it_is_a_question() {
        // Providers with placeholder interims reach a new line only through its final.
        let mut engine = IntelligenceEngine::new();
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        assert!(engine.last_detected_question().is_some(), "a re-send changes nothing");
        engine.note_them_line("acc_2", "So why did you choose Rust.", true);
        assert!(engine.last_detected_question().is_none());
        engine.push_transcript("So why did you choose Rust.".to_string(), "Them".to_string(), 62_000, true);
        assert!(engine.last_detected_question().is_none(), "no detected question in a plain sentence");
        // The old paragraph re-sent by the next final stays dropped.
        them_final(&mut engine, "acc_2", "So why did you choose Rust.", 62_000);
        assert!(engine.last_detected_question().is_none());

        let mut engine = IntelligenceEngine::new();
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        them_final(&mut engine, "acc_2", "Take your time with that.", 62_000);
        assert!(engine.last_detected_question().is_some());
    }

    #[test]
    fn a_final_that_starts_a_line_with_a_question_becomes_the_new_question() {
        let mut engine = IntelligenceEngine::new();
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        them_final(&mut engine, "acc_2", "What is your salary expectation?", 62_000);
        assert_eq!(
            engine.last_detected_question().map(|q| q.text.as_str()),
            Some("What is your salary expectation?")
        );
    }

    #[test]
    fn a_question_says_who_asked_when_the_line_has_a_tag() {
        let mut engine = IntelligenceEngine::new();
        let tagged = engine.push_tagged_transcript("Why do you want this job?".to_string(), "Them".to_string(), 1_000, true, Some("S2"));
        assert_eq!(tagged.len(), 1);
        assert_eq!(tagged[0].speaker_tag.as_deref(), Some("S2"));
        assert_eq!(engine.last_detected_question().and_then(|q| q.speaker_tag.as_deref()), Some("S2"));
        // the event payload carries it, and leaves it out when there is none
        assert_eq!(serde_json::to_value(&tagged[0]).unwrap()["speaker_tag"], "S2");
        let plain = engine.push_transcript("What is your salary expectation?".to_string(), "Them".to_string(), 62_000, true);
        assert!(plain[0].speaker_tag.is_none());
        assert!(serde_json::to_value(&plain[0]).unwrap().get("speaker_tag").is_none());
    }

    #[test]
    fn a_question_from_you_is_kept_when_them_starts_a_question() {
        let mut engine = IntelligenceEngine::new();
        engine.push_transcript("Can I ask about the team?".to_string(), "You".to_string(), 1_000, true);
        engine.note_them_line("acc_1", "Why?", false);
        assert!(engine.last_detected_question().is_some());
    }

    #[test]
    fn clearing_the_session_forgets_the_dropped_question() {
        let mut engine = IntelligenceEngine::new();
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        engine.note_them_line("acc_2", "Why?", false);
        engine.clear_session();
        them_final(&mut engine, "acc_1", "Why do you want this job?", 1_000);
        assert!(engine.last_detected_question().is_some());
    }

    #[test]
    fn a_generation_marks_the_live_gate_busy_until_its_guard_is_dropped() {
        // The gate is shared by every test in the process: only "busy while held" is stable.
        let engine = IntelligenceEngine::new();
        let guard = engine.begin_generation("req-gate").expect("claim");
        assert!(crate::ai_runs::LiveGate::global().is_busy());
        drop(guard);
    }

    fn detected(engine: &mut IntelligenceEngine, speaker: &str, text: &str) -> usize {
        engine.push_transcript(text.to_string(), speaker.to_string(), 1_000, true).len()
    }

    #[test]
    fn each_side_reads_its_lines_with_the_words_of_its_language() {
        let mut engine = IntelligenceEngine::new();
        engine.set_side_language("You", "en-US");
        engine.set_side_language("Them", "de-DE");
        assert_eq!(detected(&mut engine, "Them", "Warum haben Sie sich bei uns beworben"), 1);
        assert_eq!(detected(&mut engine, "Them", "Was hast du bisher gemacht"), 1);
        assert_eq!(detected(&mut engine, "Them", "It was fine"), 0);
        // The other side keeps English; the browser's speech recognition calls it "User".
        assert_eq!(detected(&mut engine, "User", "Warum haben Sie sich bei uns beworben"), 0);
        assert_eq!(detected(&mut engine, "User", "What did you do"), 1);
        // A side can change its language during the meeting.
        engine.set_side_language("Them", "en-US");
        assert_eq!(detected(&mut engine, "Them", "Was hast du bisher gemacht"), 0);
        assert_eq!(detected(&mut engine, "Them", "What did you do"), 1);
    }

    #[test]
    fn auto_detect_uses_the_reported_language_and_otherwise_the_safe_words() {
        let mut engine = IntelligenceEngine::new();
        engine.set_side_language("Them", "auto");
        // Nothing reported: only words that are not English ("was" is held back).
        assert_eq!(detected(&mut engine, "Them", "Was hast du bisher gemacht"), 0);
        assert_eq!(detected(&mut engine, "Them", "Warum haben Sie sich bei uns beworben"), 1);
        assert_eq!(detected(&mut engine, "Them", "It was fine"), 0);
        engine.note_reported_language("Them", "de");
        assert_eq!(detected(&mut engine, "Them", "Was hast du bisher gemacht"), 1);
        assert_eq!(detected(&mut engine, "Them", "It was fine"), 0);
        // The engine reports English: German no longer counts.
        engine.note_reported_language("Them", "en");
        assert_eq!(detected(&mut engine, "Them", "Warum haben Sie sich bei uns beworben"), 0);
        // Setting the language again ends what the engine reported.
        engine.set_side_language("Them", "auto");
        assert_eq!(detected(&mut engine, "Them", "Warum haben Sie sich bei uns beworben"), 1);
        // A language picked for the side wins over a report.
        engine.set_side_language("Them", "es-ES");
        engine.note_reported_language("Them", "de");
        assert_eq!(detected(&mut engine, "Them", "Cómo resolverías este problema"), 1);
        assert_eq!(detected(&mut engine, "Them", "Was hast du bisher gemacht"), 0);
    }

    #[test]
    fn a_new_german_question_replaces_the_old_one() {
        let mut engine = IntelligenceEngine::new();
        engine.set_side_language("Them", "de-DE");
        them_final(&mut engine, "acc_1", "Warum möchten Sie bei uns arbeiten", 1_000);
        assert!(engine.last_detected_question().is_some());
        engine.note_them_line("acc_2", "So warum haben Sie gekündigt", false);
        assert!(engine.last_detected_question().is_none());
    }
}
