import { useEffect } from "react";
import { onWindowMeetingEnded } from "../lib/events";
import { realPostMeetingDeps, resumePendingPostMeetings, runPostMeeting } from "../lib/postMeeting";
import { createEndedGate } from "../lib/postMeetingGate";
import { markPostMeetingPending } from "../lib/postMeetingPending";

/** Wait after start-up before finishing meetings left over from the last run. */
export const RESUME_DELAY_MS = 12_000;

// Carry on with meetings that ended before the last quit: once per app start.
let resumed = false;

/** Forget that the start-up resume ran (tests). */
export function resetPostMeetingResume(): void {
  resumed = false;
}

/**
 * LAUNCHER window only: when a meeting ends, write its summary, give it its
 * final AI title and export it, as the settings say. Starts once both windows
 * have saved their part (or after a short wait for the second one), and picks up
 * a meeting that ended but did not finish before the app was closed. Mounted at
 * the app root, so it carries on whatever the user is looking at.
 */
export function usePostMeeting(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    // Meetings handed to the after-meeting work already. A report that comes later (the second window
    // after the wait ran out) must not write a pending marker nobody would clear.
    const dispatched = new Set<string>();
    const gate = createEndedGate((id) => {
      dispatched.add(id);
      realPostMeetingDeps()
        .then((deps) => runPostMeeting(id, deps))
        .catch((err) => console.warn("[postMeeting] failed:", err));
    });

    onWindowMeetingEnded((event) => {
      if (!event.meetingId) return gate.handle(event); // a demo has nothing to save
      if (!dispatched.has(event.meetingId)) void markPostMeetingPending(event.meetingId);
      gate.handle(event); // both reports still reach the gate
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    // Later, so the settings have loaded and the app has settled.
    const resumeTimer = resumed
      ? undefined
      : setTimeout(() => {
          resumed = true;
          realPostMeetingDeps()
            .then((deps) => resumePendingPostMeetings(deps))
            .catch((err) => console.warn("[postMeeting] resume failed:", err));
        }, RESUME_DELAY_MS);

    return () => {
      cancelled = true;
      if (resumeTimer) clearTimeout(resumeTimer);
      gate.dispose();
      unlisten?.();
    };
  }, [enabled]);
}
