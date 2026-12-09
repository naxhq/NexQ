import { loadNamespaces } from "./index";
import type { Namespace } from "./namespaces";

/**
 * Which catalogs each lazily loaded screen needs. The entry chunk has the core ones (common,
 * help, app). A screen's loader (src/lazyViews.ts, and main.tsx for the small windows) awaits
 * `loadScreen`, which loads SHARED_NAMESPACES plus the screen's own list together with the
 * screen's code, so its text is ready on the first render.
 *
 * Adding a namespace to a screen's code means adding it here. namespaceLoading.test.tsx walks the
 * screen's imports and fails when a namespace it uses is in neither list.
 */
export interface ScreenNamespaces {
  /** The screen's module, relative to src/ (the test starts its import walk here). */
  entry: string;
  namespaces: readonly Namespace[];
}

/**
 * Logic every screen shares words messages from these catalogs outside any component: the stores
 * and helpers that App.tsx imports (workspace problems and notes, the model picker, chat
 * instructions, live note pages). Every window shows a screen, so each loads them with it.
 */
export const SHARED_NAMESPACES = ["workspace", "models", "chat", "liveNotes", "audio", "images", "calendar", "backend"] as const;

export const SCREENS = {
  launcher: {
    entry: "launcher/LauncherView.tsx",
    namespaces: [
      "launcher",
      "meeting",
      "meetingTranscript",
      "stats",
      "context",
      "chatContext",
      "talkingPoints",
      "settings-sources",
      "audio",
      "overlay",
    ],
  },
  overlay: {
    entry: "overlay/OverlayView.tsx",
    namespaces: ["overlay", "talkingPoints", "liveBrief", "context", "settings", "settings-sources", "audio", "calllog"],
  },
  settings: {
    entry: "settings/SettingsOverlay.tsx",
    namespaces: [
      "settings",
      "settings-llm",
      "settings-stt",
      "settings-ai",
      "settings-context",
      "settings-sources",
      "settings-translation",
      "settings-cli",
      "audio",
      "calendar",
      "connect",
      "vocabulary",
      "voice",
    ],
  },
  wizard: { entry: "components/wizard/FirstRunWizard.tsx", namespaces: ["wizard", "audio", "overlay", "settings-cli"] },
  updateDialog: { entry: "components/UpdateDialog.tsx", namespaces: [] },
  starPrompt: { entry: "components/StarPrompt.tsx", namespaces: [] },
  selectionToolbar: { entry: "components/SelectionToolbar.tsx", namespaces: ["meeting"] },
  resizeHandles: { entry: "overlay/OverlayResizeHandles.tsx", namespaces: [] },
  demoPicker: { entry: "demo/DemoPicker.tsx", namespaces: [] },
  demoBadge: { entry: "demo/DemoBadge.tsx", namespaces: [] },
  /** The meeting prompt window (main.tsx loads it on its own). */
  meetingPrompt: { entry: "meeting-prompt/MeetingPrompt.tsx", namespaces: ["launcher", "context"] },
  /** The dictation pill and the voice question window (main.tsx loads them on their own). */
  voicePill: { entry: "voice/VoicePill.tsx", namespaces: ["voice"] },
  // settings-sources: the confirm before an answer's link opens (lib/answerMarkdown.tsx).
  voiceAsk: { entry: "voice/VoiceAskWindow.tsx", namespaces: ["voice", "settings-sources"] },
} as const satisfies Record<string, ScreenNamespaces>;

export type ScreenName = keyof typeof SCREENS;

/** Everything `loadScreen` loads for a screen, besides the core catalogs. */
export function screenNamespaces(name: ScreenName): Namespace[] {
  return [...new Set<Namespace>([...SHARED_NAMESPACES, ...SCREENS[name].namespaces])];
}

/**
 * A screen's code together with its catalogs: resolves when both are ready, so the screen
 * renders its text on the first frame. A catalog that fails to load is logged, not fatal
 * (the screen still opens).
 */
export async function loadScreen<M>(name: ScreenName, code: Promise<M>): Promise<M> {
  const catalogs = loadNamespaces(screenNamespaces(name)).catch((e) => console.warn(`[i18n] could not load the ${name} catalogs`, e));
  const [module] = await Promise.all([code, catalogs]);
  return module;
}
