// When the after-meeting work may start. A meeting ended in every window (the
// tray's Stop, an update restart) is saved in two places: the overlay holds
// speakers, bookmarks and action items, the launcher the rest. The summary has to
// read what both saved, so it waits for both windows to report, with a timeout
// so one silent window never leaves the meeting without its summary. A meeting
// ended in one window alone (the End button) starts as soon as that window reports.
import type { WindowMeetingEndedEvent } from "./types";

/** The windows that report when a meeting is ended in every window. */
export const MEETING_END_WINDOWS: readonly string[] = ["launcher", "overlay"];
/** Longest wait for the second window before going on with what is saved. */
export const BOTH_WINDOWS_TIMEOUT_MS = 10_000;

export interface EndedGate {
  handle: (event: WindowMeetingEndedEvent) => void;
  /** Drop timers and anything still waiting (unmount). */
  dispose: () => void;
}

/** Calls `ready(meetingId)` once per ended meeting, when its windows have reported (or the wait ran out). */
export function createEndedGate(
  ready: (meetingId: string) => void,
  timeoutMs: number = BOTH_WINDOWS_TIMEOUT_MS,
  windows: readonly string[] = MEETING_END_WINDOWS,
): EndedGate {
  let pendingId: string | null = null;
  let seen = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const reset = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    pendingId = null;
    seen = new Set();
  };
  const release = () => {
    const id = pendingId;
    reset();
    if (id) ready(id);
  };

  return {
    handle(event) {
      if (event.meetingId && pendingId && pendingId !== event.meetingId) release();

      if (event.meetingId && !event.everyWindow) {
        // Ended in this window alone: nothing else will report.
        if (pendingId === event.meetingId) reset();
        ready(event.meetingId);
        return;
      }
      if (!event.everyWindow) return; // a demo, or a window with nothing to say

      seen.add(event.window);
      if (event.meetingId) pendingId = event.meetingId;
      // Waiting at most this long, for the other window or for the meeting's own report.
      timer ??= setTimeout(() => (pendingId ? release() : reset()), timeoutMs);
      if (pendingId && windows.every((w) => seen.has(w))) release();
    },
    dispose: reset,
  };
}
