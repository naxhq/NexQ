// Where each local speech model download stands, for screens that offer a download button.
//
// The backend downloads in the background and reports with `model_download_progress` events. This
// store keeps the last report per model for the whole session, so a screen that mounts later (or
// again, after the person went to the next step) still knows a download is running, failed or was
// cancelled. A failed or cancelled download stays that way until it is started again.
import { create } from "zustand";
import type { ModelDownloadProgress } from "../lib/types";
import { backendTextNow } from "../lib/backendMessage";

export type LocalDownloadPhase = "idle" | "starting" | "downloading" | "verifying" | "extracting" | "complete" | "error" | "cancelled";

export interface LocalDownload {
  phase: LocalDownloadPhase;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  /** The reason when it could not start (the backend's own sentence); empty for a failed transfer. */
  message: string;
  /** Cancel was pressed and the backend has not confirmed yet. */
  cancelling: boolean;
}

export const IDLE_DOWNLOAD: LocalDownload = { phase: "idle", downloadedBytes: 0, totalBytes: 0, percent: 0, message: "", cancelling: false };

export const downloadKey = (engine: string, modelId: string) => `${engine}:${modelId}`;

/** The phases in which bytes are still moving or being prepared. */
export function isBusy(d: LocalDownload): boolean {
  return d.phase === "starting" || d.phase === "downloading" || d.phase === "verifying" || d.phase === "extracting";
}

interface State {
  byKey: Record<string, LocalDownload>;
  /** Starts the download; the progress comes with the events. */
  start: (engine: string, modelId: string) => Promise<void>;
  cancel: (engine: string, modelId: string) => Promise<void>;
  /** Applies one progress event. Exposed for the listener and for tests. */
  apply: (event: ModelDownloadProgress) => void;
  reset: () => void;
}

export const useLocalDownloadStore = create<State>((set, get) => ({
  byKey: {},
  start: async (engine, modelId) => {
    const key = downloadKey(engine, modelId);
    if (isBusy(get().byKey[key] ?? IDLE_DOWNLOAD)) return;
    ensureListening();
    set((s) => ({ byKey: { ...s.byKey, [key]: { ...IDLE_DOWNLOAD, phase: "starting" } } }));
    try {
      const { downloadLocalSTTModel } = await import("../lib/ipc");
      await downloadLocalSTTModel(engine, modelId);
    } catch (err) {
      const message = typeof err === "string" ? err : err instanceof Error ? err.message : "";
      set((s) => ({ byKey: { ...s.byKey, [key]: { ...IDLE_DOWNLOAD, phase: "error", message } } }));
    }
  },
  cancel: async (engine, modelId) => {
    const key = downloadKey(engine, modelId);
    const current = get().byKey[key];
    if (!current || !isBusy(current)) return;
    set((s) => ({ byKey: { ...s.byKey, [key]: { ...current, cancelling: true } } }));
    try {
      const { cancelModelDownload } = await import("../lib/ipc");
      await cancelModelDownload(engine, modelId);
    } catch (err) {
      // Could not cancel: the transfer goes on, and the button comes back.
      console.warn("[localDownloadStore] cancel failed:", err);
      set((s) => ({ byKey: { ...s.byKey, [key]: { ...(s.byKey[key] ?? current), cancelling: false } } }));
    }
  },
  apply: (event) => {
    const key = downloadKey(event.engine, event.model_id);
    const phase: LocalDownloadPhase = event.status;
    set((s) => ({
      byKey: {
        ...s.byKey,
        [key]: {
          phase,
          downloadedBytes: event.downloaded_bytes,
          totalBytes: event.total_bytes,
          percent: Math.max(0, Math.min(100, event.percent)),
          // A failed download says why when the backend does (a coded reason, in the language of the window).
          message: phase === "error" && (event.code || event.message) ? backendTextNow(event) : "",
          cancelling: (s.byKey[key]?.cancelling ?? false) && (phase === "downloading" || phase === "verifying" || phase === "extracting"),
        },
      },
    }));
  },
  reset: () => set({ byKey: {} }),
}));

let listening: Promise<void> | null = null;

/** One listener for the whole session (it is never removed: events must not be missed between screens). */
export function ensureListening(): Promise<void> {
  if (!listening) {
    listening = import("../lib/events")
      .then(({ onModelDownloadProgress }) => onModelDownloadProgress((e) => useLocalDownloadStore.getState().apply(e)))
      .then(() => undefined)
      .catch((err) => {
        console.warn("[localDownloadStore] could not listen for progress:", err);
        listening = null;
      });
  }
  return listening;
}

/** For tests: forget the listener so the next screen registers again. */
export function resetListeningForTests(): void {
  listening = null;
}

/** What the store knows about one model. */
export function selectDownload(byKey: Record<string, LocalDownload>, engine: string, modelId: string): LocalDownload {
  return byKey[downloadKey(engine, modelId)] ?? IDLE_DOWNLOAD;
}
