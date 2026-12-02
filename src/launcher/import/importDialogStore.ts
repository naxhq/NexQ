import { create } from "zustand";

/** Whether "Add a meeting from a recording" is open, and the file it was opened with (a drop). */
interface ImportDialogState {
  open: boolean;
  path: string | null;
  show: (path?: string | null) => void;
  hide: () => void;
}

export const useImportDialog = create<ImportDialogState>((set) => ({
  open: false,
  path: null,
  show: (path = null) => set({ open: true, path }),
  hide: () => set({ open: false, path: null }),
}));
