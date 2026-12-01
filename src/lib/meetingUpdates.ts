// Changes made to a meeting by something other than the open view, so an open
// details view can follow them: a summary written by itself when the meeting
// ended, and a clean-up run (retention) that removed its recording or transcript
// or deleted it.
import type { RetentionTotals } from "./types";

/** Frontend-only event (same window): the after-meeting work saved a summary. */
export const SUMMARY_SAVED_EVENT = "nexq:meeting_summary_saved";

export interface SummarySaved {
  meetingId: string;
  summary: string;
}

export function publishSummarySaved(meetingId: string, summary: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<SummarySaved>(SUMMARY_SAVED_EVENT, { detail: { meetingId, summary } }));
}

/** Calls `handler` for every saved summary; returns the way to stop. */
export function onSummarySaved(handler: (e: SummarySaved) => void): () => void {
  const listener = (e: Event) => handler((e as CustomEvent<SummarySaved>).detail);
  window.addEventListener(SUMMARY_SAVED_EVENT, listener);
  return () => window.removeEventListener(SUMMARY_SAVED_EVENT, listener);
}

/** What a clean-up run did to one meeting: removed it, changed what it holds, or nothing. */
export type CleanupEffect = "gone" | "changed" | null;

export function cleanupEffect(totals: RetentionTotals, meetingId: string): CleanupEffect {
  if (totals.deleted_meeting_ids?.includes(meetingId)) return "gone";
  if (totals.meeting_ids?.includes(meetingId)) return "changed";
  return null;
}
