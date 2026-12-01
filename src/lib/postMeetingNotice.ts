// The one-time notice for people who upgraded: Auto-Summary and AI titles used to show as on
// but never ran; now they call the person's AI provider after each meeting.
import { hasConfiguredLlm } from "./autoSummary";
import { LLM_LABELS } from "./llmLabels";
import { isLocalLlm } from "./meetingTitles";

export interface PostMeetingNoticeInput {
  pending: boolean;
  autoSummary: boolean;
  aiTitles: boolean;
  llmProvider: string | null | undefined;
  llmModel: string | null | undefined;
  customLlmBaseUrl?: string | null;
}

export type PostMeetingNotice =
  /** Nothing to say yet (not an upgrader, or no AI provider is set up so nothing runs). */
  | { show: false; markShown: false }
  /** Both are off: nothing will run, so there is nothing to tell. Remember that. */
  | { show: false; markShown: true }
  | { show: true; message: string };

/** What the notice says, or why there is none. `pending` is false for a new install and once shown. */
export function postMeetingNotice(i: PostMeetingNoticeInput): PostMeetingNotice {
  if (!i.pending) return { show: false, markShown: false };
  if (!i.autoSummary && !i.aiTitles) return { show: false, markShown: true };
  if (!hasConfiguredLlm(i)) return { show: false, markShown: false };
  const provider = i.llmProvider === "custom" ? "your custom AI server" : (LLM_LABELS[i.llmProvider ?? ""] ?? i.llmProvider ?? "your AI provider");
  const what = i.autoSummary && i.aiTitles ? "Auto-Summary and AI titles now run" : i.autoSummary ? "Auto-Summary now runs" : "AI titles now run";
  // Titles also run during the meeting, but only with a cloud or subscription AI.
  const live = i.aiTitles && !isLocalLlm(i.llmProvider, i.customLlmBaseUrl);
  return { show: true, message: `${what} ${live ? "during and after" : "after"} each meeting with ${provider}.` };
}
