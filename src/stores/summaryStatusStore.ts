// Where the summary of each meeting stands while NexQ writes it without a view (after a meeting,
// "Summarize" in a meeting's menu): being written, or failed with a short reason. The Summary
// tab of the meeting reads this, so a failure shows there with Try again. In memory only: after a
// restart a meeting without a summary simply offers Summarize again. Nothing retries by itself.
import { create } from "zustand";

interface SummaryStatusState {
  writing: Record<string, true>;
  failed: Record<string, string>;
  begin: (meetingId: string) => void;
  fail: (meetingId: string, reason: string) => void;
  finish: (meetingId: string) => void;
  clearFailure: (meetingId: string) => void;
}

export const useSummaryStatusStore = create<SummaryStatusState>((set) => ({
  writing: {},
  failed: {},
  begin: (id) =>
    set((s) => {
      const { [id]: _gone, ...failed } = s.failed;
      return { writing: { ...s.writing, [id]: true }, failed };
    }),
  fail: (id, reason) =>
    set((s) => {
      const { [id]: _gone, ...writing } = s.writing;
      return { writing, failed: { ...s.failed, [id]: reason } };
    }),
  finish: (id) =>
    set((s) => {
      const { [id]: _gone, ...writing } = s.writing;
      return { writing };
    }),
  clearFailure: (id) =>
    set((s) => {
      const { [id]: _gone, ...failed } = s.failed;
      return { failed };
    }),
}));

/** What the Summary tab of this meeting should know: a summary being written, or why one failed. */
export function useSummaryStatus(meetingId: string | null | undefined): { writing: boolean; failure: string | null } {
  const writing = useSummaryStatusStore((s) => (meetingId ? !!s.writing[meetingId] : false));
  const failure = useSummaryStatusStore((s) => (meetingId ? (s.failed[meetingId] ?? null) : null));
  return { writing, failure };
}
