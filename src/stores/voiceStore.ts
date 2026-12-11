import { create } from "zustand";
import { getStore, useConfigStore } from "./configStore";
import { setVoiceSettings } from "../lib/ipc";
import type { ImportProviderChoice, VoiceAnswerLength, VoiceAskOptions, VoicePillPosition, VoiceSettings, VoiceTrigger } from "../lib/types";

/**
 * Settings > Voice: dictation into any app and spoken questions to the AI.
 *
 * Saved under one key ("voice") in the settings file, so every window hears a change. The
 * launcher is the one window that hands them to the backend (`useVoiceBackendSync`): with the
 * language and microphone resolved, because "" there means "the same as in meetings".
 */

const KEY = "voice";

export const DEFAULT_ASK_OPTIONS: VoiceAskOptions = {
  use_documents: true,
  workspace_id: "",
  length: "brief",
  instructions: "",
  name_first: true,
};

/** Off until the person turns them on: each takes a key from every other app. */
export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  dictation: false,
  ask: false,
  trigger: "toggle",
  pill_always: true,
  pill_position: "bottom_center",
  paste: true,
  provider: null,
  language: "",
  microphone: "",
  sounds: true,
  ask_options: DEFAULT_ASK_OPTIONS,
};

/** Longest instructions kept (the prompt pays for every word on every question). */
export const MAX_INSTRUCTIONS = 1200;

const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);

function provider(v: unknown): ImportProviderChoice | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Partial<ImportProviderChoice>;
  if (typeof p.id !== "string" || !p.id) return null;
  return { id: p.id, model: typeof p.model === "string" && p.model ? p.model : null };
}

export const PILL_POSITIONS: readonly VoicePillPosition[] = ["top_left", "top_center", "top_right", "bottom_left", "bottom_center", "bottom_right"];

function pillPosition(v: unknown): VoicePillPosition {
  return PILL_POSITIONS.includes(v as VoicePillPosition) ? (v as VoicePillPosition) : DEFAULT_VOICE_SETTINGS.pill_position;
}

/** What was saved (any shape: an older version, a hand edit) as full settings. */
export function normalizeVoiceSettings(raw: unknown): VoiceSettings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const a = r.ask_options && typeof r.ask_options === "object" ? (r.ask_options as Record<string, unknown>) : {};
  const d = DEFAULT_VOICE_SETTINGS;
  const trigger: VoiceTrigger = r.trigger === "hold" ? "hold" : "toggle";
  const length: VoiceAnswerLength = a.length === "detailed" ? "detailed" : "brief";
  return {
    dictation: bool(r.dictation, d.dictation),
    ask: bool(r.ask, d.ask),
    trigger,
    pill_always: bool(r.pill_always, d.pill_always),
    pill_position: pillPosition(r.pill_position),
    paste: bool(r.paste, d.paste),
    provider: provider(r.provider),
    language: str(r.language),
    microphone: str(r.microphone),
    sounds: bool(r.sounds, d.sounds),
    ask_options: {
      use_documents: bool(a.use_documents, DEFAULT_ASK_OPTIONS.use_documents),
      workspace_id: str(a.workspace_id),
      length,
      instructions: str(a.instructions).slice(0, MAX_INSTRUCTIONS),
      name_first: bool(a.name_first, DEFAULT_ASK_OPTIONS.name_first),
    },
  };
}

/** The settings as the backend takes them: "" language and microphone become the meetings' own. */
export function resolveForBackend(s: VoiceSettings, meetings: { language: string; microphone: string | null }): VoiceSettings {
  return {
    ...s,
    language: s.language || meetings.language || "auto",
    microphone: s.microphone || meetings.microphone || "",
  };
}

export type VoicePatch = Partial<Omit<VoiceSettings, "ask_options">> & { ask_options?: Partial<VoiceAskOptions> };

interface VoiceState {
  settings: VoiceSettings;
  loaded: boolean;
  /** Read the saved settings and follow changes other windows make. Once per window. */
  load: () => Promise<void>;
  update: (patch: VoicePatch) => void;
}

let loading: Promise<void> | null = null;
/** The saved settings couldn't be read: changes then stay in this window, never over the file. */
let unreadable = false;

export const useVoiceStore = create<VoiceState>((set, get) => ({
  settings: DEFAULT_VOICE_SETTINGS,
  loaded: false,

  load: () => {
    loading ??= (async () => {
      try {
        const store = await getStore();
        set({ settings: normalizeVoiceSettings(await store.get<unknown>(KEY)), loaded: true });
        await store.onKeyChange<unknown>(KEY, (value) => set({ settings: normalizeVoiceSettings(value) }));
      } catch (e) {
        console.warn("[voice] Couldn't read the voice settings:", e);
        unreadable = true;
        set({ loaded: true });
      }
    })();
    return loading;
  },

  update: (patch) => {
    const apply = () => {
      const current = get().settings;
      const next = normalizeVoiceSettings({
        ...current,
        ...patch,
        ask_options: { ...current.ask_options, ...(patch.ask_options ?? {}) },
      });
      set({ settings: next });
      if (unreadable) {
        console.error("[voice] The voice settings couldn't be read, so this change isn't saved (it would overwrite them)");
        return;
      }
      getStore()
        .then((store) => store.set(KEY, next))
        .catch((e) => console.error("[voice] Couldn't save the voice settings:", e));
    };
    // A change before the saved settings are read would be made to the defaults and saved over them.
    if (get().loaded) apply();
    else void get().load().then(apply);
  },
}));

/** Hand the settings to the backend now (the launcher does it on every change). */
export function pushVoiceSettings(): Promise<void> {
  const config = useConfigStore.getState();
  const resolved = resolveForBackend(useVoiceStore.getState().settings, { language: config.sttLanguage, microphone: config.micDeviceId });
  return setVoiceSettings(resolved);
}
