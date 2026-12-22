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
Condense the following into a brief, clear response that could be spoken in about 20 seconds (around 50 words). \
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

/// Most characters of a scenario's summary text that are taken (the rest is cut), so a pasted document
/// cannot crowd out the transcript.
pub const SCENARIO_SUMMARY_MAX_CHARS: usize = 6000;

/// The summary prompt for a meeting held with a scenario: the scenario's text says what to write, NexQ's
/// fixed rules go around it. Only for a summary, and only when the text is not blank (otherwise the
/// standard `MEETING_SUMMARY_PROMPT` stands). Old saved texts spell English "## Attendees" headings, and a
/// model copies a heading it is shown (#306), so the language rule, which comes last, has them translated.
/// A language the text asks for wins, and is named first in the rule: as a closing exception the model
/// ignored it.
pub fn scenario_summary_prompt(mode: &str, text: Option<&str>) -> Option<String> {
    if mode != "MeetingSummary" {
        return None;
    }
    let text = text?.trim();
    if text.is_empty() {
        return None;
    }
    let text: String = text.chars().take(SCENARIO_SUMMARY_MAX_CHARS).collect();
    let text = text.trim_end();
    Some(format!(
        "Generate a meeting summary from the full transcript provided. What it should contain and how it is laid out:\n\
\n\
{text}\n\
\n\
IMPORTANT formatting rules:\n\
- Use plain ## for section headers. Never wrap headers in bold (**) markers, and do not number them.\n\
- Start every header and column name with a capital letter.\n\
- Use bullet points (- item) for lists.\n\
- Base everything strictly on the transcript. Do not add speculation or interpretation.\n\
- If the text above asks for times, give a time only where the transcript lines show it. Never estimate or invent one.\n\
\n\
IMPORTANT language rule, in this order:\n\
1. If the text above asks for a certain language (for example \"answer in English\"), write everything in that language, whatever the transcript's language is.\n\
2. Otherwise write everything in the same language used in the conversation transcript, the section headers and any table's column names too. Translate headers or column names the text above shows in another language. The language these instructions are written in is not a request for that language."
    ))
}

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
- \"note\": string — brief description (about 10-15 words) of why this moment matters, in the same language used in the transcript\n\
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
    fn a_scenarios_summary_text_is_wrapped_in_the_fixed_rules() {
        let text = "Summarize this lecture as study notes.\n- the key topics\n- definitions";
        let p = scenario_summary_prompt("MeetingSummary", Some(&format!("  {text}\n\n "))).unwrap();
        assert!(p.contains(text));
        assert!(!p.contains(&format!("{text}\n\n \n")), "the text is trimmed");
        assert!(p.contains("plain ## for section headers"));
        assert!(p.contains("Never wrap headers in bold"));
        // the rules of the standard prompt that keep a lowercase description from becoming "## overview"
        assert!(p.contains("Start every header and column name with a capital letter."));
        assert!(p.contains("Use bullet points (- item) for lists."));
        assert!(p.contains("strictly on the transcript"));
        // the language rule is the last thing the model reads: a language the text asks for comes first, then
        // the transcript's, headings the text spells out included
        let rule = p.find("IMPORTANT language rule, in this order:").unwrap();
        assert!(p.find(text).unwrap() < rule);
        let asked = p.find("1. If the text above asks for a certain language").unwrap();
        let spoken = p.find("2. Otherwise write everything in the same language used in the conversation transcript").unwrap();
        assert!(rule < asked && asked < spoken);
        assert_eq!(p[spoken..].lines().count(), 1);
        assert!(p[spoken..].contains("the section headers and any table's column names too"));
        assert!(p[spoken..].contains("Translate headers or column names"));
    }

    /// An old saved text holds a literal English heading (#306): it is given as it is and told to be translated.
    #[test]
    fn an_old_text_with_english_headings_is_still_translated() {
        let old = "Summarize this meeting with the following structure:\n## Attendees\nList all speakers.";
        let p = scenario_summary_prompt("MeetingSummary", Some(old)).unwrap();
        assert!(p.contains("## Attendees"));
        assert!(p.lines().last().unwrap().contains("Translate headers"));
    }

    /// The stateless route can send lines without times: a time is never made up, and the rule adds none to a layout
    /// that did not ask. It sits before the language rule, which stays last.
    #[test]
    fn a_scenarios_summary_never_invents_a_time() {
        let p = scenario_summary_prompt("MeetingSummary", Some("- the key topics")).unwrap();
        let rule = "- If the text above asks for times, give a time only where the transcript lines show it. Never estimate or invent one.";
        let at = p.find(rule).expect("the time rule");
        assert!(at > p.find("- Base everything strictly on the transcript.").unwrap());
        assert!(at < p.find("IMPORTANT language rule, in this order:").unwrap());
        assert_eq!(p.matches(rule).count(), 1);
        assert!(p.lines().last().unwrap().starts_with("2. Otherwise write everything"));
    }

    #[test]
    fn only_a_summary_with_some_text_takes_a_scenarios_prompt() {
        assert!(scenario_summary_prompt("MeetingSummary", None).is_none());
        assert!(scenario_summary_prompt("MeetingSummary", Some("")).is_none());
        assert!(scenario_summary_prompt("MeetingSummary", Some(" \n\t ")).is_none());
        for mode in ["Assist", "Recap", "ActionItemsExtraction", "BookmarkSuggestions", "MeetingAsk", "custom_1"] {
            assert!(scenario_summary_prompt(mode, Some("Summarize it.")).is_none(), "{mode}");
        }
    }

    #[test]
    fn a_long_text_is_cut_by_characters_not_bytes() {
        let long = "\u{e9}".repeat(SCENARIO_SUMMARY_MAX_CHARS + 500);
        let p = scenario_summary_prompt("MeetingSummary", Some(&long)).unwrap();
        assert_eq!(p.matches('\u{e9}').count(), SCENARIO_SUMMARY_MAX_CHARS);
        let short = scenario_summary_prompt("MeetingSummary", Some("\u{65e5}\u{672c}")).unwrap();
        assert!(short.contains("\u{65e5}\u{672c}"));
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
