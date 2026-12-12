// The background check of the AI when a meeting starts.
//
// The start flow fires it after the meeting is running and never waits for it. The backend sends
// one fixed short prompt (no meeting material), which also loads a local model into memory so the
// first real answer is fast. Nothing shows on success. When the AI is not answering, every window
// shows one toast under `MEETING_AI_CHECK_KEY`: the launcher runs the check, but the overlay is
// the window on screen during a meeting.

import i18n from "../i18n";
import { backendCode, backendTextNow } from "./backendMessage";
import { emitMeetingAiCheck, type MeetingAiCheckEvent } from "./events";
import { checkMeetingAi } from "./ipc";
import { isCliAgent } from "./cliAgents";
import { useConfigStore } from "../stores/configStore";
import { useToastStore } from "../stores/toastStore";

export const MEETING_AI_CHECK_KEY = "meeting-ai-check";

/** A check still running after this long gets a soft "slow to load" notice: a cold local model can take minutes. */
export const SLOW_AFTER_MS = 30_000;

/** The backend code of a wait that ran out: "slow to load", never "broken". */
const SLOW_CODE = "ai.meetingCheckSlow";

/** Is there an AI to check? A model is picked (or the provider is a CLI agent, which picks its own). */
export function aiIsSetUp(): boolean {
  const { llmProvider, llmModel } = useConfigStore.getState();
  return !!llmProvider && (llmModel.trim() !== "" || isCliAgent(llmProvider));
}

/**
 * Check the AI for the meeting `meetingId`. Resolves when done and never throws. `isOpen` says whether
 * that meeting is still the running one: a result that arrives after it ended is dropped silently.
 */
export async function runMeetingAiCheck(meetingId: string, isOpen: () => boolean): Promise<void> {
  if (!aiIsSetUp()) return;
  const publish = (event: Omit<MeetingAiCheckEvent, "meetingId">) => {
    if (isOpen()) void emitMeetingAiCheck({ meetingId, ...event }).catch(() => {});
  };
  const slow = setTimeout(() => publish({ status: "slow" }), SLOW_AFTER_MS);
  try {
    const result = await checkMeetingAi();
    if (result === "ready") publish({ status: "ready" });
  } catch (err) {
    if (backendCode(err) === SLOW_CODE) publish({ status: "slow" });
    else publish({ status: "failed", reason: backendTextNow(err) });
  } finally {
    clearTimeout(slow);
  }
}

/** A provider's error can run to a paragraph; the notice keeps its first sentence or 140 characters, and AI settings show the rest. */
export function shortReason(reason: string): string {
  const text = reason.trim().replace(/\s+/g, " ");
  const sentence = text.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? text;
  if (sentence.length <= 140) return sentence;
  const cut = sentence.slice(0, 140);
  const space = cut.lastIndexOf(" ");
  return `${(space > 80 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}…`;
}

/** Show or clear the notice for what the check found. Runs in every window. */
export function showMeetingAiCheck(event: MeetingAiCheckEvent, openAiSettings: () => void): void {
  const toasts = useToastStore.getState();
  if (event.status === "ready") {
    toasts.dismissByKey(MEETING_AI_CHECK_KEY);
  } else if (event.status === "slow") {
    toasts.setKeyedToast(MEETING_AI_CHECK_KEY, i18n.t("app:meeting.aiSlowToLoad"), "info");
  } else {
    toasts.setStickyToast(
      MEETING_AI_CHECK_KEY,
      i18n.t("app:meeting.aiNotAnswering", { reason: shortReason(event.reason ?? "") }).replace(/\s{2,}/g, " "),
      "warning",
      { label: i18n.t("app:meeting.openAiSettings"), onClick: openAiSettings },
    );
  }
}

/** The AI answered something else later (a live answer, or the next check): the notice no longer holds. */
export function clearMeetingAiCheck(): void {
  useToastStore.getState().dismissByKey(MEETING_AI_CHECK_KEY);
}
