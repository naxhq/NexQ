// AI meeting titles: when a title is asked for during a meeting, what the model
// reads, and how a new title reaches the stores. The model call itself is the
// `suggest_meeting_title` command (src-tauri/src/meeting_title.rs), which never
// replaces a title the user typed.
import type { TranscriptSegment, Meeting, SpeakerIdentity } from "./types";
import { assistSegments } from "./assistSegments";
import { effectiveSegments, effectiveText } from "./transcriptText";

/** First provisional title once the meeting has this much talk. */
export const FIRST_TITLE_MS = 3 * 60_000;
/** The one refresh. */
export const REFRESH_TITLE_MS = 10 * 60_000;
/** Words said before a first title is worth a model call. */
export const MIN_TITLE_WORDS = 30;
/** Most characters of transcript sent over IPC (the backend cuts to about 3,000 tokens). */
export const MAX_TITLE_INPUT_CHARS = 60_000;

/** How far a running meeting's titling got: 0 none, 1 provisional made, 2 refreshed. */
export type LiveTitleStage = 0 | 1 | 2;

export interface LiveTitleState {
  enabled: boolean;
  hasLlm: boolean;
  elapsedMs: number;
  words: number;
  stage: LiveTitleStage;
}

/**
 * What to ask for now: the provisional title ("first"), the one refresh
 * ("refresh"), or nothing. A meeting whose first title never ran (too little
 * said, no model yet) goes straight to the refresh at the 10 minute mark.
 */
export function nextLiveTitleStep(s: LiveTitleState): "first" | "refresh" | null {
  if (!s.enabled || !s.hasLlm || s.stage >= 2 || s.words < MIN_TITLE_WORDS) return null;
  if (s.elapsedMs >= REFRESH_TITLE_MS) return "refresh";
  if (s.stage === 0 && s.elapsedMs >= FIRST_TITLE_MS) return "first";
  return null;
}

/** The stage after a step ran (it is not asked again, whether or not it made a title). */
export function stageAfter(step: "first" | "refresh"): LiveTitleStage {
  return step === "first" ? 1 : 2;
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;

/** Words in a text; two CJK characters count as one word. */
export function countSpeechWords(text: string): number {
  const cjk = (text.match(CJK) ?? []).length;
  const latin = (text.replace(CJK, " ").match(/[\p{L}\p{N}]+/gu) ?? []).length;
  return latin + Math.floor(cjk / 2);
}

type TitleSegment = Pick<TranscriptSegment, "id" | "text" | "speaker" | "timestamp_ms" | "is_final"> & {
  speaker_id?: string;
  speaker_tag?: string;
};

/** "You: ..." / "Them: ..." lines of the final segments, cut to a size that can be sent. */
export function titleTranscript(segments: TitleSegment[], speakers?: SpeakerIdentity[]): string {
  const finals = effectiveSegments(segments).filter((s) => s.is_final && effectiveText(s).trim().length > 0);
  const lines = assistSegments(finals, false, speakers).map(
    (s) => `${s.speaker === "User" ? "You" : s.speaker}: ${s.text.trim()}`,
  );
  const text = lines.join("\n");
  if (text.length <= MAX_TITLE_INPUT_CHARS) return text;
  const head = Math.floor(MAX_TITLE_INPUT_CHARS * 0.6);
  return `${text.slice(0, head)}\n[...]\n${text.slice(text.length - (MAX_TITLE_INPUT_CHARS - head))}`;
}

/** Model "thinking" tags out of a stored summary. */
function stripThink(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<think>[\s\S]*/gi, "").trim();
}

/**
 * What the final title is made from: the summary when one exists, else the
 * transcript. `null` when there is nothing to name.
 */
export function finalTitleInput(
  meeting: Pick<Meeting, "summary" | "transcript" | "speakers">,
): { kind: "summary" | "transcript"; text: string } | null {
  const summary = meeting.summary ? stripThink(meeting.summary) : "";
  if (summary) return { kind: "summary", text: summary.slice(0, MAX_TITLE_INPUT_CHARS) };
  const text = titleTranscript(meeting.transcript, meeting.speakers);
  return text ? { kind: "transcript", text } : null;
}
