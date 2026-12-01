import { create } from "zustand";
import type { LocalSTTEngineInfo } from "../lib/types";

/**
 * The local speech engines and which models are downloaded, as last read from the backend.
 * `null` until the first read: nothing is called "needs setup" before it is known.
 */
interface SttSetupState {
  engines: LocalSTTEngineInfo[] | null;
  setEngines: (engines: LocalSTTEngineInfo[]) => void;
  /** Reads the engines from the backend; resolves to them, or to the last known list when it fails. */
  refresh: () => Promise<LocalSTTEngineInfo[] | null>;
}

export const useSttSetupStore = create<SttSetupState>((set, get) => ({
  engines: null,
  setEngines: (engines) => set({ engines }),
  refresh: async () => {
    try {
      const { listLocalSTTEngines } = await import("../lib/ipc");
      const engines = await listLocalSTTEngines();
      set({ engines });
      return engines;
    } catch (err) {
      console.warn("[sttSetupStore] Could not read the local engines:", err);
      return get().engines;
    }
  },
}));
