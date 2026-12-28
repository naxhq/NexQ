import { create } from "zustand";
import type { GlobalActionId } from "../lib/shortcuts";

/** System keys this webview actually holds. Never persisted or inferred from settings. */
export const useRegisteredShortcuts = create<Partial<Record<GlobalActionId, string>>>(() => ({}));
