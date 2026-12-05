// Sub-PRD 6: Assemble prompt per template with context resources
//
// Architecture: UNIVERSAL, data-driven prompt builder.
// - System message = per-action editable system prompt + composed instructions (tone/format/length/custom).
//   This is the ONLY instruction the LLM receives. Configured entirely from the settings page.
// - User message = data sections ONLY, each controlled by a per-action toggle:
//   1. Reference Materials (RAG chunks) — controlled by `include_context`
//   2. Meeting Transcript — controlled by `include_transcript`, windowed by caller
//   3. Who asked — the asker's name and what workspace memory says about them (live answers only; see `asker.rs`)
//   4. User's Question — always included when provided (user explicitly typed it)
//   5. Detected Question — controlled by `include_question`
//
// NO hardcoded per-mode instructions. Custom actions work identically to built-in ones.

use crate::llm::provider::LLMMessage;

use super::question_detector::DetectedQuestion;

/// Builds the full prompt (list of LLMMessages) sent to the LLM.
/// Universal builder — no hardcoded per-mode logic. All behavior is driven
/// by the per-action config from the settings page.
pub struct ContextBuilder;

impl Default for ContextBuilder {
    fn default() -> Self {
        Self::new()
    }
}

impl ContextBuilder {
    pub fn new() -> Self {
        Self
    }

    /// Build prompt with per-action configuration flags.
    ///
    /// The caller (intelligence_commands.rs) resolves all settings:
    /// - system_prompt: per-action editable prompt + composed instructions
    /// - include_context: whether RAG chunks appear in user message
    /// - include_transcript: whether transcript appears in user message
    /// - include_question: whether auto-detected question appears
    /// - asker: the "Who asked" section body (empty: none), shown only next to a question
    /// - transcript windowing and RAG top_k are applied BEFORE calling this
    /// - temperature is passed separately to the LLM provider
    // Every argument is a separate input; a parameter struct would only restate them.
    #[allow(clippy::too_many_arguments)]
    pub fn build_prompt_with_config(
        &self,
        system_prompt: &str,
        transcript_text: &str,
        question: Option<&DetectedQuestion>,
        context_text: &str,
        custom_question: Option<&str>,
        include_context: bool,
        include_transcript: bool,
        include_question: bool,
        asker: &str,
    ) -> Vec<LLMMessage> {
        let mut messages: Vec<LLMMessage> = Vec::new();

        // 1. System prompt — the ONLY instruction.
        // Already contains: per-action editable prompt + composed instructions
        // (tone/format/length/custom text) if `include_custom_instructions` is on.
        // This is fully configurable from the settings page.
        messages.push(LLMMessage {
            role: "system".to_string(),
            content: system_prompt.to_string(),
        });

        // 2. User message — ONLY data sections, NO hardcoded instructions.
        // Each section is independently togglable per action.
        let mut user_parts: Vec<String> = Vec::new();

        // RAG chunks (controlled by `includeRagChunks` per-action toggle)
        // top_k filtering already applied by caller before reaching here
        if include_context && !context_text.is_empty() {
            user_parts.push(format!(
                "## Reference Materials\n{}\n",
                context_text
            ));
        }

        // Transcript (controlled by `includeTranscript` per-action toggle)
        // Window filtering already applied by caller (per-action or global window)
        if include_transcript && !transcript_text.is_empty() {
            user_parts.push(format!(
                "## Meeting Transcript (Recent)\n{}\n",
                transcript_text
            ));
        }

        // Who asked: right before the question it belongs to, after the transcript, so the
        // text before it stays the same from one question to the next.
        if !asker.trim().is_empty() && (custom_question.is_some_and(|q| !q.is_empty()) || (include_question && question.is_some())) {
            user_parts.push(format!("{}\n{}\n", super::asker::HEADER, asker.trim()));
        }

        // User's typed question — always included when provided.
        // The user explicitly typed this, so it's always relevant.
        if let Some(q) = custom_question {
            if !q.is_empty() {
                user_parts.push(format!("## User's Question\n{}\n", q));
            }
        }

        // Detected question (controlled by `includeDetectedQuestion` per-action toggle)
        if include_question {
            if let Some(q) = question {
                user_parts.push(format!(
                    "## Detected Question (confidence: {:.0}%)\n{}\n",
                    q.confidence * 100.0,
                    q.text
                ));
            }
        }

        let user_content = user_parts.join("\n");
        messages.push(LLMMessage {
            role: "user".to_string(),
            content: user_content,
        });

        messages
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user_message(asker: &str, custom: Option<&str>, detected: Option<&DetectedQuestion>, include_question: bool) -> String {
        let messages = ContextBuilder::new().build_prompt_with_config(
            "system", "[00:01] Them: Why this role?", detected, "", custom, false, true, include_question, asker,
        );
        messages[1].content.clone()
    }

    fn detected() -> DetectedQuestion {
        DetectedQuestion { text: "Why this role?".into(), confidence: 0.9, timestamp_ms: 1, source: "Them".into(), speaker_tag: None }
    }

    #[test]
    fn who_asked_sits_between_the_transcript_and_the_question() {
        let msg = user_message("Asked by: Alice", Some("Why this role?"), None, true);
        let transcript = msg.find("## Meeting Transcript").unwrap();
        let who = msg.find("## Who asked\nAsked by: Alice").unwrap();
        let question = msg.find("## User's Question").unwrap();
        assert!(transcript < who && who < question);
    }

    #[test]
    fn no_asker_leaves_the_prompt_as_it_was() {
        let with_none = user_message("", Some("Why this role?"), None, true);
        assert!(!with_none.contains("Who asked"));
        // byte for byte what a request without an asker (a private meeting, a past one) always got
        assert_eq!(
            with_none,
            "## Meeting Transcript (Recent)\n[00:01] Them: Why this role?\n\n## User's Question\nWhy this role?\n"
        );
    }

    #[test]
    fn the_asker_needs_a_question_in_the_prompt() {
        assert!(!user_message("Asked by: Alice", None, None, true).contains("Who asked"));
        assert!(!user_message("Asked by: Alice", None, Some(&detected()), false).contains("Who asked"));
        assert!(user_message("Asked by: Alice", None, Some(&detected()), true).contains("Who asked"));
    }
}
