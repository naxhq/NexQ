import { useMeetingStore } from "../stores/meetingStore";
import { useDemoStore } from "../demo/demoStore";

/** A real meeting is running in this window (a demo's fake one is not). */
export function meetingRuns(): boolean {
  return !!useMeetingStore.getState().activeMeeting && !useDemoStore.getState().isDemoActive;
}

/** A meeting is being set up: `activeMeeting` is only set at the end of that. */
export function meetingIsStarting(): boolean {
  return useMeetingStore.getState().meetingStarting;
}

/**
 * One guard for every entry that starts a meeting (the tray, Ctrl+M, the start dialog, the first-run wizard): a
 * start never begins while a meeting runs or another start is still under way, or two meetings would be made.
 */
export function meetingRunsOrStarts(): boolean {
  return meetingRuns() || meetingIsStarting();
}
