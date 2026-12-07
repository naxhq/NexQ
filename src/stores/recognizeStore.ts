import { create } from "zustand";

/**
 * What the launcher knows about the review "Who spoke in this meeting?": which meeting's review is open, which
 * meetings have a finished run nobody has saved yet (so the Speakers tab can offer "Review results" again after
 * Skip), and a counter that moves when names were saved or taken back, so an open meeting reads its speakers again.
 */
interface RecognizeState {
  /** The meeting whose review is open. */
  reviewFor: string | null;
  /** Meetings with a finished run whose review has not been saved. */
  ready: Record<string, true>;
  /** The last meeting whose speakers were saved or taken back, and a number that is new each time. */
  changed: { meetingId: string; rev: number } | null;
  openReview: (meetingId: string) => void;
  closeReview: (meetingId?: string) => void;
  markReady: (meetingId: string) => void;
  clearReady: (meetingId: string) => void;
  notifyChanged: (meetingId: string) => void;
}

export const useRecognizeStore = create<RecognizeState>((set, get) => ({
  reviewFor: null,
  ready: {},
  changed: null,
  openReview: (meetingId) => set({ reviewFor: meetingId }),
  closeReview: (meetingId) => {
    if (meetingId && get().reviewFor !== meetingId) return;
    set({ reviewFor: null });
  },
  markReady: (meetingId) => set((s) => ({ ready: { ...s.ready, [meetingId]: true } })),
  clearReady: (meetingId) =>
    set((s) => {
      const rest = { ...s.ready };
      delete rest[meetingId];
      return { ready: rest };
    }),
  notifyChanged: (meetingId) => set((s) => ({ changed: { meetingId, rev: (s.changed?.rev ?? 0) + 1 } })),
}));
