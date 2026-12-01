import { useEffect, useRef } from "react";
import { onRetentionRunComplete } from "../lib/events";
import { cleanupEffect, onSummarySaved } from "../lib/meetingUpdates";

export interface MeetingExternalUpdates {
  /** The after-meeting work saved this meeting's summary. */
  onSummary: (summary: string) => void;
  /** A clean-up run removed this meeting's recording or transcript: load it again. */
  onChanged: () => void;
  /** A clean-up run deleted this meeting: the view has nothing left to show. */
  onGone: () => void;
}

/**
 * Keeps an open meeting view in step with what changes the meeting behind it:
 * the automatic summary and the retention clean-up (its notice tells which
 * meetings it touched).
 */
export function useMeetingExternalUpdates(meetingId: string, handlers: MeetingExternalUpdates): void {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => onSummarySaved((e) => {
    if (e.meetingId === meetingId) latest.current.onSummary(e.summary);
  }), [meetingId]);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    onRetentionRunComplete((totals) => {
      const effect = cleanupEffect(totals, meetingId);
      if (effect === "gone") latest.current.onGone();
      else if (effect === "changed") latest.current.onChanged();
    })
      .then((fn) => { if (cancelled) fn(); else unlisten = fn; })
      .catch(() => {});
    return () => { cancelled = true; unlisten?.(); };
  }, [meetingId]);
}
