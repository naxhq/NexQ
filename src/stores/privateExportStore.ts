import { create } from "zustand";

/**
 * A private meeting saved into a library folder that the AI chats read: the file is written only after the
 * person says yes. The export code asks here (it is not a component); the meeting view shows the question.
 */
interface PrivateExportState {
  /** The library folder the file was about to go into. */
  pending: { folder: string; resolve: (ok: boolean) => void } | null;
  ask: (folder: string) => Promise<boolean>;
  answer: (ok: boolean) => void;
}

export const usePrivateExportStore = create<PrivateExportState>((set, get) => ({
  pending: null,
  ask: (folder) =>
    new Promise<boolean>((resolve) => {
      // A question still open is answered no: only one is ever on screen.
      get().pending?.resolve(false);
      set({ pending: { folder, resolve } });
    }),
  answer: (ok) => {
    const pending = get().pending;
    if (!pending) return;
    set({ pending: null });
    pending.resolve(ok);
  },
}));
