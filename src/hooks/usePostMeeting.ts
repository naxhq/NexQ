import { useEffect } from "react";
import { onWindowMeetingEnded } from "../lib/events";
import { realPostMeetingDeps, runPostMeeting } from "../lib/postMeeting";

/**
 * LAUNCHER window only: when a meeting ends (in any window), write its summary,
 * give it its final AI title and export it, as the settings say. Mounted at the
 * app root, so it carries on whatever the user is looking at.
 */
export function usePostMeeting(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    onWindowMeetingEnded((event) => {
      if (!event.meetingId) return; // a demo has nothing to save
      const id = event.meetingId;
      realPostMeetingDeps()
        .then((deps) => runPostMeeting(id, deps))
        .catch((err) => console.warn("[postMeeting] failed:", err));
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [enabled]);
}
