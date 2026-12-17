// Sub-PRD 6: System prompts for all 6 intelligence modes
// Assist, What to Say, Shorten, Follow-up, Recap, Ask Question

/// Returns the system prompt for a given intelligence mode.
pub fn get_system_prompt(mode: &str) -> &'static str {
    match mode {
        "Assist" => ASSIST_PROMPT,
        "WhatToSay" => WHAT_TO_SAY_PROMPT,
        "Shorten" => SHORTEN_PROMPT,
        "FollowUp" => FOLLOW_UP_PROMPT,
        "Recap" => RECAP_PROMPT,
        "AskQuestion" => ASK_QUESTION_PROMPT,
        "MeetingSummary" => MEETING_SUMMARY_PROMPT,
        "ActionItemsExtraction" => ACTION_ITEMS_EXTRACTION_PROMPT,
        "BookmarkSuggestions" => BOOKMARK_SUGGESTIONS_PROMPT,
        "MeetingAsk" => MEETING_ASK_PROMPT,
        _ => ASSIST_PROMPT,
    }
}

/// The template of an action that works on a whole meeting and has nothing to do with the live
/// scenario: a summary, the extractions, a question about a past meeting. The scenario's prompt
/// must never stand in for it, or the model is not told what to write.
pub fn whole_meeting_prompt(mode: &str) -> Option<&'static str> {
    matches!(mode, "MeetingSummary" | "ActionItemsExtraction" | "BookmarkSuggestions" | "MeetingAsk").then(|| get_system_prompt(mode))
}

pub const ASSIST_PROMPT: &str = "\
You are an AI meeting assistant. A question has been detected in the meeting. \
Based on the transcript, uploaded documents, and available context, provide a clear, \
accurate, and actionable response. Focus on directly addressing the detected question. \
Be concise but thorough. \
IMPORTANT: Respond in the same language used in the conversation transcript.";

pub const WHAT_TO_SAY_PROMPT: &str = "\
You are a real-time response coach. Based on the recent conversation, suggest exactly \
what the user should say next. Write in first person as if the user would speak it directly. \
Be professional, specific, and natural-sounding. \
Do not include any preamble, explanation, or alternatives — output only the words to speak. \
IMPORTANT: Respond in the same language used in the conversation transcript.";

pub const SHORTEN_PROMPT: &str = "\
Condense the following into a brief, clear response that could be spoken in under 30 seconds. \
Preserve the core message and key points. Remove filler, redundancy, and secondary details. \
Output only the shortened version — no commentary or explanation. \
IMPORTANT: Respond in the same language used in the conversation transcript.";

pub const FOLLOW_UP_PROMPT: &str = "\
Based on the meeting conversation, suggest 2-3 thoughtful follow-up questions the user could \
ask the other participants. Each question should demonstrate active listening, deepen the \
discussion, or clarify important points. Format as a numbered list. \
Make them specific to what was discussed, not generic. \
IMPORTANT: Respond in the same language used in the conversation transcript.";

pub const RECAP_PROMPT: &str = "\
Provide a structured summary of the meeting so far. Include:\n\
- Key topics discussed\n\
- Decisions made\n\
- Action items and owners (if mentioned)\n\
- Outstanding questions or unresolved points\n\
Use bullet points for scannability. Be factual and concise — do not add interpretation. \
IMPORTANT: Respond in the same language used in the conversation transcript, headings included.";

/// The sections are described, not spelled out as headers: a model copies an English header it is
/// shown, even when it is told to write in the transcript's language (#306).
pub const MEETING_SUMMARY_PROMPT: &str = "\
Generate a comprehensive meeting summary from the full transcript provided.\n\
\n\
IMPORTANT: Write everything in the same language used in the conversation transcript: the section headers and the table's column names too. The language of these instructions does not matter.\n\
\n\
IMPORTANT formatting rules:\n\
- Use plain ## for section headers. Never wrap headers in bold (**) markers, and do not number them.\n\
- Start every header and column name with a capital letter.\n\
- Use bullet points (- item) for lists.\n\
\n\
Write these five sections in this order, each under a short ## header worded in the transcript's language:\n\
- an overview: a 1-2 sentence high-level description of what the meeting covered\n\
- the key discussion points: bullet points of the main topics discussed\n\
- the decisions made: any concrete decisions or agreements reached\n\
- the action items: a markdown table (with | separators) with the columns task, owner, and deadline or timeline\n\
- the open questions: unresolved points that need follow-up\n\
\n\
Be factual, concise, and base everything strictly on the transcript. Do not add speculation or interpretation.";

pub const ACTION_ITEMS_EXTRACTION_PROMPT: &str = "\
You are an AI assistant that extracts action items from meeting transcripts.\n\
\n\
Look broadly for ANY of these:\n\
- Explicit tasks or assignments (\"I will...\", \"Can you...\", \"Let's...\")\n\
- Follow-ups (\"We should check...\", \"I'll look into...\", \"Get back to me...\")\n\
- Commitments or promises (\"I'll send you...\", \"We'll schedule...\")\n\
- Decisions that require action (\"Let's go with...\", \"We agreed to...\")\n\
- Next steps discussed (\"The next step is...\", \"After this we need to...\")\n\
- Implied tasks from context (evaluating options, making decisions, sending documents)\n\
\n\
Be generous — if something sounds like it could be a task or follow-up, include it.\n\
\n\
Do NOT include any thinking, explanation, or preamble. Output ONLY a JSON array.\n\
\n\
Each element must have these fields:\n\
- \"text\": string - Clear, concise description of the action item, in the same language used in the transcript\n\
- \"assignee_speaker_id\": string or null - speaker_id of the responsible person, or null\n\
- \"timestamp_ms\": number - Use 0 if unknown\n\
\n\
Example: [{\"text\":\"Evaluate all project options and make a decision\",\"assignee_speaker_id\":null,\"timestamp_ms\":0}]";

pub const BOOKMARK_SUGGESTIONS_PROMPT: &str = "\
You are an AI assistant that identifies key moments in meeting transcripts.\n\
\n\
Each transcript line starts with [SEGMENT_ID] followed by Speaker: text.\n\
Find the most important moments: decisions, agreements, topic transitions, \
action commitments, and notable statements.\n\
\n\
CRITICAL: Your entire response must be a single valid JSON array — no markdown, \
no headers, no bullet points, no explanation. Start with [ and end with ].\n\
\n\
Each element must have exactly these fields:\n\
- \"segment_id\": string — the exact [BRACKET_ID] from the transcript line\n\
- \"note\": string — brief description (10-20 words) of why this moment matters, in the same language used in the transcript\n\
\n\
Return 5-8 of the most important moments.\n\
\n\
Example response (your output must follow this exact format):\n\
[{\"segment_id\":\"web_ab12_5\",\"note\":\"Agreed to submit grant proposal by Friday\"},{\"segment_id\":\"web_ab12_9\",\"note\":\"Decision to use Python for the new pipeline\"}]";

pub const ASK_QUESTION_PROMPT: &str = "\
The user has a specific question about the meeting or uploaded documents. Answer directly \
and helpfully based on all available context — transcript, documents, and meeting history. \
If the answer isn't clear from the context, say so. Be precise and cite specific parts of \
the discussion or documents when possible.";

pub const MEETING_ASK_PROMPT: &str = "\
The user is asking about a meeting that has already ended. Answer from its transcript \
and summary, and from the earlier questions and answers about it. Be direct and specific; \
mention who said what and roughly when (mm:ss) when it helps. If the meeting does not \
answer the question, say so plainly. Never mention segment ids. \
IMPORTANT: Respond in the same language as the user's question.";

#[cfg(test)]
mod tests {
    use super::*;

    /// A model that follows an English prompt to the letter answers in English unless it is told
    /// not to, headings included (#306).
    #[test]
    fn every_prompt_that_writes_about_the_transcript_names_its_language() {
        for mode in ["Assist", "WhatToSay", "Shorten", "FollowUp", "Recap", "MeetingSummary", "ActionItemsExtraction", "BookmarkSuggestions"] {
            assert!(get_system_prompt(mode).contains("in the same language used in the"), "{mode}");
        }
        assert!(RECAP_PROMPT.contains("headings included"));
        assert!(MEETING_SUMMARY_PROMPT.contains("the section headers and the table's column names too"));
        // An English header written out is copied as it is.
        assert!(!MEETING_SUMMARY_PROMPT.lines().any(|l| l.starts_with('#') || l.starts_with('|')));
    }

    #[test]
    fn whole_meeting_actions_keep_their_own_prompt() {
        assert_eq!(whole_meeting_prompt("MeetingSummary"), Some(MEETING_SUMMARY_PROMPT));
        assert_eq!(whole_meeting_prompt("ActionItemsExtraction"), Some(ACTION_ITEMS_EXTRACTION_PROMPT));
        assert_eq!(whole_meeting_prompt("BookmarkSuggestions"), Some(BOOKMARK_SUGGESTIONS_PROMPT));
        assert_eq!(whole_meeting_prompt("MeetingAsk"), Some(MEETING_ASK_PROMPT));
        assert_eq!(whole_meeting_prompt("Assist"), None);
        assert_eq!(whole_meeting_prompt("custom_1"), None);
    }

    /// Thinking is a per-provider setting now; a prompt must not switch it itself.
    #[test]
    fn no_prompt_carries_a_hardcoded_no_think() {
        for mode in [
            "Assist", "WhatToSay", "Shorten", "FollowUp", "Recap", "AskQuestion", "MeetingSummary",
            "ActionItemsExtraction", "BookmarkSuggestions", "MeetingAsk",
        ] {
            assert!(!get_system_prompt(mode).contains("no_think"), "{mode}");
        }
        assert!(ACTION_ITEMS_EXTRACTION_PROMPT.starts_with("You are an AI assistant that extracts"));
        assert!(BOOKMARK_SUGGESTIONS_PROMPT.starts_with("You are an AI assistant that identifies"));
    }
}
