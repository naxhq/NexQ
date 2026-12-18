// The summary prompts the built-in scenarios shipped with until the summary started to use them (the prompt was never
// read before). A custom scenario cloned from a built-in one holds its text word for word, with English "## X" headings, so
// resolving a meeting's summary prompt swaps an exact old text for the current one (see `scenarioSummaryPrompt`).
// Saved settings are never rewritten. Do not edit these strings: they are what old saved settings hold.

export const LEGACY_BUILT_IN_SUMMARY_PROMPTS: Record<string, string> = {
  team_meeting: `Summarize this meeting with the following structure:
## Attendees
List all speakers who participated.

## Key Decisions
Bullet points of decisions made, attributed to speakers.

## Action Items
- [ ] Action item (Owner) — due date if mentioned

## Open Questions
Items that were discussed but not resolved.`,
  lecture: `Summarize this lecture as study notes:
## Key Topics
List major topics covered with timestamps.

## Definitions
Important terms and their definitions as explained by the lecturer.

## Examples
Key examples used to illustrate concepts.

## Q&A
Questions asked by audience members and the lecturer's responses.`,
  interview: `Summarize this interview:
## Questions & Answers
For each question, provide:
- **Q:** The question asked
- **A:** Summary of the response
- **Notes:** Any follow-up or notable observations

## Key Themes
Major topics or skills discussed.

## Assessment Notes
Objective observations about the conversation flow.`,
  webinar: `Summarize this webinar:
## Presentation Outline
Key points in presentation order with timestamps.

## Key Takeaways
Actionable insights for attendees.

## Q&A Session
Audience questions and presenter responses.`,
  oral_exam: `Summarize this oral exam practice session:
## Questions Asked
List each practice question, in order.

## Student Performance
For each question:
- **Q:** The examiner's question
- **Student answered:** Yes / Partial / No
- **Key points covered:** what the student said correctly
- **Gaps:** what was missing or incorrect

## Topics to Review
Concepts where the student struggled or gave incomplete answers.

## Overall Assessment
Brief honest evaluation of the session.`,
};

/**
 * The summary text a new custom scenario was given until the summary used it. Nobody wrote it, and it had no effect,
 * so it counts as no text of one's own (the standard summary), not as a two-part layout. Do not edit this string.
 */
export const LEGACY_CUSTOM_SUMMARY_STARTER = "Summarize this meeting with key points and action items.";
