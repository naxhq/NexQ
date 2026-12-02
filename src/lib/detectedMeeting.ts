// Meetings that start from a detected call without the offer card ("Start
// automatically"), and Undo for one that has just started.
import { composeMeetingTitle } from "./meetingTitle";
import { pickScenario } from "../workspace/scenarioOrder";
import type { AIScenario, DetectedMeeting, MeetingPromptInfo, WorkspaceSummary } from "./types";

/** What an automatic start opens the meeting with: the card's own defaults, nothing asked. */
export function autoStartRequest(
  info: MeetingPromptInfo,
  defaultWorkspace: Pick<WorkspaceSummary, "default_scenario">,
  now = new Date(),
): { title: string; scenario: AIScenario; detected: DetectedMeeting } {
  return {
    title: composeMeetingTitle(info.meeting.title?.trim() || info.meeting.app_name, now),
    // The workspace's scenario beats "Start as", as on the card.
    scenario: pickScenario({ workspaceDefault: defaultWorkspace.default_scenario, startAs: info.default_scenario }),
    detected: info.meeting,
  };
}

/** Undo deletes the meeting, so it only exists for the meeting's first minute. */
export const UNDO_WINDOW_MS = 60_000;

export interface UndoDeps {
  /** The meeting running in this window, if any. */
  activeMeetingId: () => string | null;
  /** When the running meeting started (ms since the epoch); null when unknown. */
  startedAtMs: () => number | null;
  /** The clock (a test sets it). */
  now?: () => number;
  /** The after-meeting steps (summary, title, export) hold back from it while it is being deleted. */
  discard: (meetingId: string) => void;
  /** The meeting stays: lift what `discard` did (and run the steps that were held back). */
  restore: (meetingId: string) => void;
  /** End it through every window; false when it did not end cleanly. */
  endMeeting: () => Promise<boolean>;
  deleteMeeting: (meetingId: string) => Promise<void>;
  /** The meeting list shows what is left. */
  refresh: () => void;
}

/** True when Undo was refused only because the meeting is past the Undo window. */
export function tooLateToUndo(meetingId: string, deps: Pick<UndoDeps, "activeMeetingId" | "startedAtMs" | "now">): boolean {
  if (deps.activeMeetingId() !== meetingId) return false;
  const startedAt = deps.startedAtMs();
  return startedAt !== null && (deps.now ?? Date.now)() - startedAt > UNDO_WINDOW_MS;
}

/**
 * Undo "Meeting started": end the meeting and delete it. Only the meeting the
 * pill is about, only in its first minute (a longer one has content worth keeping),
 * and only once it has ended cleanly (a meeting that is still recording is never
 * deleted). Whether it was deleted. Whenever the meeting is kept (it did not end, ending threw, or
 * deleting it failed) its after-meeting steps are let go again: a kept meeting still gets its summary.
 */
export async function undoDetectedMeeting(meetingId: string, deps: UndoDeps): Promise<boolean> {
  if (deps.activeMeetingId() !== meetingId) return false;
  if (deps.startedAtMs() === null || tooLateToUndo(meetingId, deps)) return false;
  deps.discard(meetingId);
  let deleted = false;
  try {
    const ended = await deps.endMeeting();
    if (!ended) return false;
    await deps.deleteMeeting(meetingId);
    deleted = true;
    deps.refresh();
    return true;
  } finally {
    if (!deleted) deps.restore(meetingId);
  }
}
