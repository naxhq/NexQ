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
  /** The model runs on this PC (Ollama, LM Studio, a local custom endpoint): too heavy to run during a meeting. */
  localLlm?: boolean;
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
  if (!s.enabled || !s.hasLlm || s.localLlm || s.stage >= 2 || s.words < MIN_TITLE_WORDS) return null;
  if (s.elapsedMs >= REFRESH_TITLE_MS) return "refresh";
  if (s.stage === 0 && s.elapsedMs >= FIRST_TITLE_MS) return "first";
  return null;
}

/**
 * Whether the chosen AI runs on this PC: Ollama, LM Studio, or a custom endpoint
 * at localhost. Titles are made live only on cloud and CLI providers, so a local
 * model is not loaded in the middle of a meeting; it still titles after the call.
 */
export function isLocalLlm(provider: string | null | undefined, customBaseUrl?: string | null): boolean {
  if (provider === "ollama" || provider === "lm_studio") return true;
  if (provider !== "custom") return false;
  const url = (customBaseUrl ?? "").trim();
  if (!url) return false;
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `http://${url}`).hostname.toLowerCase();
    return host === "localhost" || host === "[::1]" || host === "::1" || host.endsWith(".localhost")
      || /^127\.\d+\.\d+\.\d+$/.test(host) || host === "0.0.0.0";
  } catch {
    return false;
  }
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
  edited_speaker?: string | null;
  edited_speaker_key?: string | null;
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
