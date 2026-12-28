import { create } from "zustand";
import { load, Store } from "@tauri-apps/plugin-store";
import { DEFAULT_HOTKEYS, migrateSavedHotkeys, sanitizeHotkeys } from "../lib/hotkeys";
import {
  DEFAULT_APP_SHORTCUTS,
  DEFAULT_ASSIST_SHORTCUT,
  DEFAULT_CAPTURE_SHORTCUT,
  DEFAULT_STEALTH_SHORTCUT,
  defaultBindings,
  normalizeAppShortcuts,
  normalizeGlobalKey,
  normalizeGlobalOff,
  normalizeGlobalOn,
  OPT_IN_GLOBAL_ACTIONS,
  reconcileBindings,
  withBinding,
  type AppShortcuts,
  type GlobalActionId,
  type ShortcutBindings,
  type ShortcutId,
} from "../lib/shortcuts";
import { DEFAULT_MEETING_DETECTION, normalizeMeetingDetection } from "../lib/meetingApps";
import type {
  ImageSupport,
  ThemeMode,
  LLMProviderType,
  CustomLlmAuthType,
  MeetingDetectionConfig,
  ThemAudioSource,
  ProxyConfig,
  STTProviderType,
  HotkeyConfig,
  MeetingAudioConfig,
  ContextStrategy,
  WhisperDualPassConfig,
  DeepgramConfig,
  GroqConfig,
  AudioMode,
  AIScenario,
  ClaudeCliConfig,
  ClaudeModelInfo,
  CliAgentKind,
  ContextScopeSetting,
  ThinkingSetting,
  AutoExportConfig,
  RetentionConfig,
  ImportProviderChoice,
  SpeakersSetting,
  StatsPeriod,
  ModelIdleMinutes,
  ModelPickerPrefs,
} from "../lib/types";
import {
  normalizeExtraJsonMap,
  normalizeThinkingMap,
  requestOptionFields,
} from "../lib/llmRequestOptions";
import { sanitizePlacement, sanitizeSetups, type SetupEntry, type WindowPlacement } from "../lib/windowPlacement";
import { CLI_AGENTS, cliAgentInfo, cliAgentName, isCliAgent } from "../lib/cliAgents";
import { clampMinutes, DEFAULT_CONTEXT_SCOPE, SCOPE_KINDS } from "../lib/contextScope";
import { DEFAULT_OVERLAY_OPACITY } from "../overlay/backing";
import {
  DEFAULT_MODEL_IDLE_MINUTES,
  DEFAULT_PICKER_PREFS,
  normalizeIdleMinutes,
  normalizePickerPrefs,
} from "../lib/modelPicker";
import { DEFAULT_AUTO_EXPORT, normalizeAutoExport, savedAutoExport } from "../lib/autoExportConfig";
import { DEFAULT_RETENTION, normalizeRetention } from "../lib/retentionConfig";
import { ALL_SYSTEM_AUDIO, normalizeThemAudioSource } from "../lib/themSource";
import { DEFAULT_SPEAKERS, localDiarizationWanted, migrateSpeakers, readSpeakers, speakerMemoryWanted, withDerivedDiarize } from "../lib/speakers";
import { freshInstallAudioConfig, isFreshInstall, legacyDeviceAudioConfig, withoutUnrunnableEngines } from "../lib/freshInstall";
import { sttEngineOffered } from "../lib/sttGroups";
import { DEFAULT_UI_LANGUAGE, normalizeUiLanguage, type UiLanguage } from "../lib/uiLanguage";
import { DEFAULT_STATS_PERIOD, DEFAULT_STATS_SCOPE, normalizeStatsPeriod, normalizeStatsScope } from "../lib/statsPrefs";
import { setLanguage } from "../i18n/setLanguage";
import i18n from "../i18n";
import { plainError } from "../lib/plainError";
import { keepOnTopMode } from "../lib/keepOnTop";

const DEFAULT_DEEPGRAM_CONFIG: DeepgramConfig = {
  model: "nova-3",
  smart_format: false,
  interim_results: true,
  endpointing: 300,
  punctuate: true,
  // Derived from `speakers` (off by default), never edited on its own (see lib/speakers.ts).
  diarize: false,
  profanity_filter: false,
  numerals: false,
  dictation: false,
  vad_events: true,
  keyterms: [],
};

const DEFAULT_GROQ_CONFIG: GroqConfig = {
  model: "whisper-large-v3-turbo",
  language: "en",
  temperature: 0,
  response_format: "json",
  timestamp_granularities: [],
  prompt: "",
  segment_duration_secs: 5.0,
};

const STORE_FILE = "config.json";

/** Claude CLI defaults (mirror Rust `ClaudeCliConfig::default`). */
export const DEFAULT_CLAUDE_CLI_CONFIG: ClaudeCliConfig = cliAgentInfo("claude_cli").defaultConfig;

/** Per-agent defaults (mirror Rust `ClaudeCliConfig::default_for`). */
export const DEFAULT_CLI_AGENT_CONFIGS: Record<CliAgentKind, ClaudeCliConfig> = Object.fromEntries(
  CLI_AGENTS.map((a) => [a.id, a.defaultConfig]),
) as Record<CliAgentKind, ClaudeCliConfig>;

/**
 * Providers that can stand in for a CLI agent. "custom" is left out: the
 * fallback is built from the provider type alone and custom needs its URL.
 */
export const CLI_FALLBACK_PROVIDERS: LLMProviderType[] = [
  "ollama", "lm_studio", "openai", "anthropic", "groq", "gemini", "openrouter",
];

function isFallbackCandidate(provider: string): boolean {
  return (CLI_FALLBACK_PROVIDERS as string[]).includes(provider);
}

/**
 * The generic model slot of an active CLI agent: its Fast model, or, when that
 * is "" (Codex: "first listed"), the first model of its catalog. Still "" while
 * no catalog is known; the backend then lets the CLI provider pick its own.
 */
export function cliSlotModel(config: ClaudeCliConfig, catalog?: ClaudeModelInfo[], kind?: CliAgentKind): string {
  // OpenCode: never the first listed model (it may be a key from the environment that bills the user).
  if (kind === "opencode_cli") return config.fast_model;
  return config.fast_model || catalog?.[0]?.value || "";
}

/** Push one CLI agent's config to the backend, which holds it in memory only. */
function pushCliAgentConfig(kind: CliAgentKind, config: ClaudeCliConfig): void {
  import("../lib/ipc").then(({ setCliAgentConfig }) =>
    setCliAgentConfig(kind, config).catch((e) => {
      console.warn(`[configStore] Failed to push the ${kind} config:`, e);
      import("./toastStore").then(({ showToast }) =>
        showToast(i18n.t("app:config.cliNotApplied", { agent: cliAgentName(kind), error: e instanceof Error ? e.message : String(e) }), "error")
      );
    })
  );
}

/** Saved per-agent configs over each agent's defaults (tolerates fields added later). */
function mergeAgentConfigs(
  saved: Partial<Record<string, Partial<ClaudeCliConfig>>> | null | undefined,
): Record<CliAgentKind, ClaudeCliConfig> {
  const out = {} as Record<CliAgentKind, ClaudeCliConfig>;
  for (const a of CLI_AGENTS) out[a.id] = { ...a.defaultConfig, ...(saved?.[a.id] ?? {}) };
  return out;
}

/** Only non-empty catalogs of known agents. */
function cleanAgentModels(saved: unknown): Partial<Record<CliAgentKind, ClaudeModelInfo[]>> {
  const out: Partial<Record<CliAgentKind, ClaudeModelInfo[]>> = {};
  if (!saved || typeof saved !== "object") return out;
  for (const a of CLI_AGENTS) {
    const list = (saved as Record<string, unknown>)[a.id];
    if (Array.isArray(list) && list.length > 0) out[a.id] = list as ClaudeModelInfo[];
  }
  return out;
}

// Singleton store instance, lazily initialized
let storeInstance: Store | null = null;

async function getStore(): Promise<Store> {
  if (!storeInstance) {
    storeInstance = await load(STORE_FILE, { autoSave: true, defaults: {} });
  }
  return storeInstance;
}

/**
 * Persist a key-value pair to the Tauri plugin-store.
 * Fire-and-forget: errors are logged but do not block the UI.
 */
/** A saved/synced scope with a known kind and minutes in range (else the default). */
function normalizeContextScope(value: Partial<ContextScopeSetting> | null | undefined): ContextScopeSetting {
  if (!value || !SCOPE_KINDS.includes(value.kind as ContextScopeSetting["kind"])) return DEFAULT_CONTEXT_SCOPE;
  return { kind: value.kind as ContextScopeSetting["kind"], minutes: clampMinutes(value.minutes ?? DEFAULT_CONTEXT_SCOPE.minutes) };
}

/**
 * Backend config JSON for `provider` from what is stored: its API key, or for
 * the custom provider the persisted base URL, auth type and token (saved in
 * the credential manager under "custom").
 */
export async function storedProviderConfig(provider: LLMProviderType): Promise<string> {
  const { getApiKey } = await import("../lib/ipc");
  const config: Record<string, unknown> = { provider_type: provider };
  const { llmThinking, llmExtraRequestJson } = useConfigStore.getState();
  Object.assign(config, requestOptionFields(provider, llmThinking[provider], llmExtraRequestJson[provider]));
  if (provider === "custom") {
    const { customLlmBaseUrl, customLlmAuthType } = useConfigStore.getState();
    if (customLlmBaseUrl) config.base_url = customLlmBaseUrl;
    if (customLlmAuthType !== "none") {
      config.auth_type = customLlmAuthType;
      const token = await getApiKey("custom").catch(() => null);
      if (token) config.auth_value = token;
    }
  } else if (!isCliAgent(provider)) {
    const key = await getApiKey(provider).catch(() => null);
    if (key) config.api_key = key;
  }
  return JSON.stringify(config);
}

/**
 * Changes of the backend's provider run one after another, in the order they
 * were asked for: both activating a provider and re-applying its options load
 * credentials first, so a slow one must not land after a later switch and put
 * the old provider back.
 */
let providerChanges: Promise<unknown> = Promise.resolve();
function enqueueProviderChange<T>(task: () => Promise<T>): Promise<T> {
  const run = providerChanges.then(task, task);
  providerChanges = run.catch(() => {});
  return run;
}

/**
 * A request option of the provider in use changed: the backend gets the whole
 * config again (it keeps the model). A provider not in use gets it on activation.
 * The check of which provider is in use runs when its turn comes, after any
 * switch asked for earlier, so a stale update is dropped.
 */
function reapplyIfActive(provider: LLMProviderType): void {
  if (isCliAgent(provider)) return;
  enqueueProviderChange(async () => {
    if (useConfigStore.getState().llmProvider !== provider) return;
    const config = await storedProviderConfig(provider);
    if (useConfigStore.getState().llmProvider !== provider) return;
    const ipc = await import("../lib/ipc");
    await ipc.setLLMProvider(config);
  })
    .catch((e) => {
      console.warn("[configStore] Failed to apply the request options:", e);
      import("./toastStore").then(({ showToast }) =>
        showToast(i18n.t("app:config.aiSettingNotApplied", { error: e instanceof Error ? e.message : String(e) }), "error"),
      );
    });
}

/** Meeting detection defaults: on, asking for meeting apps and leaving chat apps alone. */
export { DEFAULT_MEETING_DETECTION };

/** A saved proxy setting with every field present; anything missing or unknown is "system". */
export function normalizeProxy(saved: Partial<ProxyConfig> | null | undefined): ProxyConfig {
  const mode = saved?.mode;
  return {
    mode: mode === "none" || mode === "manual" || mode === "system" ? mode : DEFAULT_PROXY.mode,
    url: typeof saved?.url === "string" ? saved.url : "",
    username: typeof saved?.username === "string" ? saved.username : "",
    bypass: typeof saved?.bypass === "string" ? saved.bypass : "",
  };
}

/** `sync`: the saved value at load (leaves a choice made for the running meeting alone). */
function pushThemAudioSource(source: ThemAudioSource, sync: boolean): void {
  import("../lib/ipc").then(({ setThemAudioSource, syncThemAudioSource }) =>
    (sync ? syncThemAudioSource(source) : setThemAudioSource(source, false)).catch((e) =>
      console.warn("[configStore] Failed to apply the audio source for Them:", e),
    ),
  );
}

/** Whether the backend runs the voice model on this PC: it reads this when a meeting starts. */
function pushLocalDiarization(state: {
  speakers: SpeakersSetting;
  meetingAudioConfig: MeetingAudioConfig | null;
  sttProvider: string;
  deepgramConfig: DeepgramConfig;
}): void {
  const provider = state.meetingAudioConfig?.them?.stt_provider ?? state.sttProvider;
  const wanted = localDiarizationWanted(state.speakers, provider, state.deepgramConfig.model);
  import("../lib/ipc").then(({ setLocalDiarization, setSpeakerMemory }) => {
    setLocalDiarization(wanted).catch((e) => console.warn("[configStore] Failed to update speakers on the backend:", e));
    // Speaker memory rides along: it never runs while speakers are off.
    setSpeakerMemory?.(speakerMemoryWanted(state.speakers))?.catch((e) =>
      console.warn("[configStore] Failed to update speaker memory on the backend:", e),
    );
  });
}

function pushMeetingDetection(config: MeetingDetectionConfig): void {
  import("../lib/ipc").then(({ setMeetingDetectionConfig }) =>
    setMeetingDetectionConfig(config).catch((e) =>
      console.warn("[configStore] Failed to apply meeting detection settings:", e),
    ),
  );
}

/** Tells the backend when to free unused models; it also reads the saved value itself at startup. */
/** Put the windows' always-on-top flags in line with the setting (the backend decides per window). */
function pushKeepOnTop(enabled: boolean): void {
  import("../lib/ipc")
    .then(({ setKeepOnTop }) => setKeepOnTop(keepOnTopMode(enabled)))
    .catch((e) => console.warn("[configStore] Failed to apply keep on top:", e));
}

function pushModelIdleMinutes(minutes: ModelIdleMinutes): void {
  import("../lib/ipc").then(({ setModelIdleMinutes }) =>
    setModelIdleMinutes(minutes).catch((e) =>
      console.warn("[configStore] Failed to apply the model idle setting:", e),
    ),
  );
}

/** Network default: follow the system (and environment) proxy. */
export const DEFAULT_PROXY: ProxyConfig = { mode: "system", url: "", username: "", bypass: "" };

/**
 * Applies the proxy setting in the backend. Resolves to an error message when
 * the backend refused it (a manual address that is not valid), else null.
 */
async function pushProxy(config: ProxyConfig): Promise<string | null> {
  try {
    const { setProxyConfig } = await import("../lib/ipc");
    await setProxyConfig(config);
    return null;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.warn("[configStore] Failed to apply the proxy setting:", message);
    return message;
  }
}

// The defaults live with the rest of the shortcut table (lib/shortcuts.ts).
export { DEFAULT_STEALTH_SHORTCUT, DEFAULT_ASSIST_SHORTCUT, DEFAULT_CAPTURE_SHORTCUT };

/** The shortcut settings of a config state, as one set of bindings. */
export function shortcutBindingsOf(s: Pick<ConfigState, "hotkeys" | "appShortcuts" | "stealthShortcut" | "assistShortcut" | "captureShortcut">): ShortcutBindings {
  return { hotkeys: s.hotkeys, app: s.appShortcuts, stealth: s.stealthShortcut, assist: s.assistShortcut, capture: s.captureShortcut };
}

export async function persistValue(key: string, value: unknown): Promise<void> {
  try {
    const store = await getStore();
    await store.set(key, value);
  } catch (err) {
    console.error(`[configStore] Failed to persist "${key}":`, err);
  }
}

/** The saved engine for voice notes; anything else is the default (null). */
function readVoiceNoteEngine(value: unknown): ImportProviderChoice | null {
  const saved = value as Partial<ImportProviderChoice> | null | undefined;
  return typeof saved?.id === "string" && saved.id ? { id: saved.id, model: saved.model ?? null } : null;
}

function cleanStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}

let keytermMove: Promise<void> | null = null;

/** Two config objects hold the same keys with the same values (key order does not matter). */
function sameKeys(a: object, b: object): boolean {
  const left = Object.entries(a);
  const right = b as Record<string, unknown>;
  return left.length === Object.keys(b).length && left.every(([k, v]) => JSON.stringify(v) === JSON.stringify(right[k]));
}

function cleanCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** The union of two keyterm lists without regard to case, the first spelling kept. */
function unionTerms(a: readonly string[], b: readonly string[]): string[] {
  const seen = new Set<string>();
  return [...a, ...b].filter((t) => {
    const key = t.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * One vocabulary (3.4.0): the Deepgram keyterms move to the top of the global Vocabulary. The backend
 * reads and replaces the list in ONE transaction (`move_keyterms_to_vocabulary`) and fails when it cannot
 * read it, so a failed read never becomes an empty list written over the person's own terms. Only after
 * that succeeds are the results (`vocabularyOverflow`, `vocabularyMoved`) saved, THEN the keyterms cleared
 * from the Deepgram config, and the `vocabularyMerged` marker written last. A failure at any point leaves
 * the keyterms where they were (the backend keeps sending them) and the next load tries again; running it
 * twice changes nothing more. It also runs when the marker is set but keyterms are back in the config
 * (written by something that predates the move), so none is ever stranded.
 */
export function moveKeytermsToVocabulary(): Promise<void> {
  keytermMove ??= runKeytermMove().finally(() => {
    keytermMove = null;
  });
  return keytermMove;
}

async function runKeytermMove(): Promise<void> {
  try {
    const store = await getStore();
    // What is saved is the truth: another window may have moved them a moment ago.
    const savedDeepgram = await store.get<Partial<DeepgramConfig>>("deepgramConfig");
    const keyterms = cleanStringList(savedDeepgram?.keyterms);
    if (keyterms.length === 0 && (await store.get<boolean>("vocabularyMerged")) === true) {
      // Nothing to move and done before. The other window may have written the notice: read it.
      useConfigStore.setState({
        vocabularyMerged: true,
        vocabularyOverflow: cleanStringList(await store.get<unknown>("vocabularyOverflow")),
        vocabularyMoved: cleanCount(await store.get<unknown>("vocabularyMoved")),
      });
      return;
    }
    if (keyterms.length > 0) {
      const { moveKeytermsToVocabulary: moveInBackend, updateDeepgramConfig } = await import("../lib/ipc");
      const done = await moveInBackend(keyterms);
      // A notice not yet dismissed keeps what it said; a second batch adds to it (never double counted:
      // the same keyterms moved again give the same count).
      const overflow = unionTerms(cleanStringList(await store.get<unknown>("vocabularyOverflow")), done.overflow);
      const moved = Math.max(cleanCount(await store.get<unknown>("vocabularyMoved")), cleanCount(done.moved));
      // The notice first, the keyterms cleared after: a crash between the two leaves the keyterms to be
      // moved again (a no-op), never a cleared config with no notice.
      await store.set("vocabularyOverflow", overflow);
      await store.set("vocabularyMoved", moved);
      const cleared = { ...useConfigStore.getState().deepgramConfig, keyterms: [] };
      await store.set("deepgramConfig", cleared);
      useConfigStore.setState({ deepgramConfig: cleared, vocabularyOverflow: overflow, vocabularyMoved: moved });
      updateDeepgramConfig(cleared).catch((e) => console.warn("[configStore] Failed to send the Deepgram config after the keyterm move:", e));
      console.log(`[configStore] Moved ${done.moved} Deepgram keyterms into the vocabulary${done.overflow.length ? `, ${done.overflow.length} did not fit` : ""}`);
    }
    await store.set("vocabularyMerged", true);
    useConfigStore.setState({ vocabularyMerged: true });
  } catch (e) {
    // The meetings file may not be open yet: the keyterms stay in the Deepgram config and are sent as before.
    console.warn("[configStore] The Deepgram keyterms were not moved into the vocabulary yet:", e);
  }
}

interface ConfigState {
  // Appearance
  theme: ThemeMode;

  // Providers
  sttProvider: STTProviderType;
  sttLanguage: string;
  llmProvider: LLMProviderType;
  llmModel: string;
  /** Last model used with each provider (default model of the Claude fallback). */
  lastModelByProvider: Record<string, string>;
  /** How much each provider's model thinks; a provider not listed is "auto". */
  llmThinking: Record<string, ThinkingSetting>;
  /** Advanced: extra JSON merged into each provider's request (only valid JSON is kept). */
  llmExtraRequestJson: Record<string, string>;

  // CLI agent (subscription) settings by provider id; the backend gets a copy on load and on change.
  cliAgentConfigs: Record<CliAgentKind, ClaudeCliConfig>;
  /**
   * The user picked that agent's fallback themselves. Until then it follows
   * the last active non-CLI provider and its model.
   */
  cliFallbackPinned: Partial<Record<CliAgentKind, boolean>>;
  /**
   * Last model catalog each CLI agent reported (refreshed by the launcher on
   * every start and on Check connection). Missing until fetched once; the
   * pickers then offer the static aliases (Claude) or what the config names.
   */
  cliAgentModels: Partial<Record<CliAgentKind, ClaudeModelInfo[]>>;
  // Custom LLM provider (persisted so a custom endpoint survives restarts).
  // The auth token itself is stored via the credential manager under "custom".
  customLlmBaseUrl: string;
  /** What servers said about their models reading images, by `imageSupportKey`. Not saved. */
  modelImageSupport: Record<string, ImageSupport>;
  customLlmAuthType: CustomLlmAuthType;

  // Audio (legacy — kept for backward compat, new code uses meetingAudioConfig)
  micDeviceId: string | null;
  systemDeviceId: string | null;
  recordingEnabled: boolean;

  // Two-Party Audio Config (new)
  meetingAudioConfig: MeetingAudioConfig | null;

  // User-saved custom presets (persisted)
  customPresets: MeetingAudioConfig[];

  // Local STT — globally active whisper model (e.g., "base", "small")
  activeWhisperModel: string | null;

  // Per-engine active models — each engine independently selects its own model
  // Keys are engine IDs (e.g., "sherpa_onnx", "ort_streaming", "whisper_cpp")
  activeModelPerEngine: Record<string, string>;

  // Cloud providers that have been tested and verified (persisted)
  verifiedCloudProviders: string[];

  // Whisper dual-pass config
  whisperDualPass: WhisperDualPassConfig;

  // Deepgram model/feature config
  deepgramConfig: DeepgramConfig;

  // Groq Whisper config
  groqConfig: GroqConfig;

  // Universal pause threshold for transcript line-breaking (ms)
  pauseThresholdMs: number;

  // Intelligence
  autoTrigger: boolean;
  autoSummary: boolean;
  /** Short AI titles for meetings (default on). */
  aiTitles: boolean;
  /**
   * A config saved before Auto-Summary and AI titles really ran has not been told yet that they now do:
   * the launcher shows one quiet notice, then clears this (and saves `autoSummaryNoticeShown`).
   */
  postMeetingNoticePending: boolean;
  /** Write each finished meeting to a folder (default off). */
  autoExport: AutoExportConfig;
  /** How long recordings and transcripts are kept (default: forever, also for configs saved before this existed). */
  retention: RetentionConfig;
  contextWindowSeconds: number;

  // System
  startOnLogin: boolean;
  dataDirectory: string;
  firstRunCompleted: boolean;

  // Hotkeys
  hotkeys: HotkeyConfig;

  // Context Strategy
  contextStrategy: ContextStrategy;

  // In-person meeting mode settings
  rememberedMeetingSetup: { audioMode: AudioMode; scenario: AIScenario } | null;
  /** The transcription provider last used to add a meeting from a recording (null: the default is offered). */
  importProvider: ImportProviderChoice | null;
  /** The engine chosen for voice notes ("best_local" or a file engine); null: the same as meetings. */
  voiceNoteEngine: ImportProviderChoice | null;
  /**
   * Telling speakers apart (Them / the Room; You is always You). `deepgramConfig.diarize` is derived from it,
   * so change it only through `setSpeakers`. Replaces the older `diarizationEnabled`, which is no longer read.
   */
  speakers: SpeakersSetting;
  /**
   * The Deepgram keyterms were moved into the global Vocabulary (3.4.0, once). Until then the
   * keyterms stay in `deepgramConfig.keyterms` and the backend sends them as before.
   */
  vocabularyMerged: boolean;
  /** Keyterms the move could not store (list full, or unusable text); shown once, then dismissed. */
  vocabularyOverflow: string[];
  /** How many keyterms the move put in the Vocabulary, for the one-time notice ("N moved, now also used by ..."); 0 when none. */
  vocabularyMoved: number;
  /** Language of NexQ's own screens ("en" by default, even on a Windows that is not English). */
  uiLanguage: UiLanguage;
  /** The Stats view's last scope ("all" or a workspace id) and period. */
  statsScope: string;
  statsPeriod: StatsPeriod;
  /** Remove the other side's voice that "You" picks up from the speakers. */
  echoCancellation: boolean;
  /** The speaker model is on this PC (not saved: asked of the backend). */
  speakerModelReady: boolean;
  noisePreset: string | null;
  confidenceThreshold: number;
  confidenceHighlightEnabled: boolean;

  // Typeset settings
  transcriptFontSize: number;
  translationFontSize: number;
  transcriptTextColor: string;
  translationTextColor: string;
  aiResponseTextColor: string;
  aiResponseFontSize: number;
  aiResponseLineHeight: number;
  aiResponseHPad: number;
  aiResponseAlign: "left" | "center" | "right";

  // Overlay appearance
  overlayOpacity: number;
  /** Meeting window's dock layout, as saved (sanitized by the dock on load). Only the overlay window writes it. */
  overlayDock: unknown;
  /** Panels the user opened for the current meeting only (Escape closes the last one). */
  overlayDockTransient: string[];
  /** Last size and place of each window (null: never saved). Each window writes only its own. */
  launcherPlacement: WindowPlacement | null;
  overlayPlacement: WindowPlacement | null;
  /** Each window's place per monitor setup (docked, undocked...), newest first, at most 6. */
  launcherSetups: SetupEntry[];
  overlaySetups: SetupEntry[];

  // Transcript scope of user actions (overlay picker)
  contextScope: ContextScopeSetting;
  /** Keep the picked scope for the next actions; off = back to the default after one action. */
  contextScopeSticky: boolean;

  // Post-meeting translation
  showPostMeetingTranslation: boolean;

  // OpenRouter catalog
  openrouterFavorites: string[];
  openrouterRecentlyUsed: string[];

  // Tray settings
  trayNotifications: boolean;
  trayAutoStart: boolean;
  trayStartMinimized: boolean;
  trayAutoDetectMeeting: boolean;
  trayStealthEnabled: boolean;
  /**
   * Stealth mode ("Hide from screen share"): NexQ's windows stay visible to
   * the user but are left out of screen sharing, recordings and screenshots.
   */
  stealthMode: boolean;
  /** Global shortcut that toggles stealth mode. */
  stealthShortcut: string;
  /**
   * Keep NexQ on top of other apps. Unset (a config saved before this existed) means the live meeting
   * window stays on top and the dashboard does not; `false` means no window does; `true` means both do.
   * See lib/keepOnTop.ts.
   */
  keepOnTop?: boolean;
  /** System-wide shortcuts the person turned off (their key goes back to other apps), by action id. */
  globalShortcutsOff: GlobalActionId[];
  /** The system-wide shortcuts that are off until turned on (`OPT_IN_GLOBAL_ACTIONS`) and the person turned on. */
  globalShortcutsOn: GlobalActionId[];
  /**
   * Start/end meeting, switch overlay/dashboard, open settings and the overlay's single keys. Saved with
   * every entry; a config from before they could be changed has none and gets the original keys.
   */
  appShortcuts: AppShortcuts;
  assistShortcut: string;
  /** Global shortcut that opens the area picker and attaches the area to Ask. */
  captureShortcut: string;
  /** Offer to start NexQ when Zoom, Teams, Meet… start a call. */
  meetingDetection: MeetingDetectionConfig;
  /**
   * Which audio "Them" listens to: all system audio (the default, also for
   * configs saved before this setting), the call app, or one app by exe name.
   * Kept apart from meetingAudioConfig so changing it mid-meeting never
   * restarts transcription.
   */
  themAudioSource: ThemAudioSource;
  /** Proxy for every outgoing connection (password is in the OS credential store). */
  proxy: ProxyConfig;
  /** Why the backend refused the proxy setting, or null. */
  proxyError: string | null;
  /** Minutes without use after which models kept in memory between meetings are freed (0 = never). */
  modelIdleMinutes: ModelIdleMinutes;
  /** How the local model list is sorted and filtered (remembered). */
  modelPickerPrefs: ModelPickerPrefs;

  // Loading state
  _loaded: boolean;

  // Mute state (non-persisted, session-only — resets on app restart)
  mutedYou: boolean;
  mutedThem: boolean;
  toggleMuteYou: () => void;
  toggleMuteThem: () => void;

  // Actions
  setTheme: (theme: ThemeMode) => void;
  setContextStrategy: (strategy: ContextStrategy) => void;
  setSTTProvider: (provider: STTProviderType) => void;
  setSTTLanguage: (language: string) => void;
  setLLMProvider: (provider: LLMProviderType) => void;
  /**
   * Set the active model. `provider` names the model's provider (defaults to
   * the active one); the model is remembered for that provider.
   */
  setLLMModel: (model: string, provider?: string) => void;
  /**
   * Make `provider` the active LLM: backend first, then this store (persisted,
   * so every window follows) and mark it verified. The single activation
   * path: Settings, the Claude panel, the footer and the first-run wizard. `model` defaults to the model last used with the provider; Claude
   * always takes its Fast model. `providerConfig` is the backend config JSON
   * (defaults to the provider type plus its stored API key). Throws when the
   * backend refuses the provider (nothing changes) or the model (the
   * provider is switched, the model is not recorded).
   */
  activateLLMProvider: (
    provider: LLMProviderType,
    options?: { model?: string; providerConfig?: string },
  ) => Promise<void>;
  /** Remember `model` as the last one used with `provider` (no activation). */
  rememberModel: (provider: string, model: string) => void;
  /** Set how much `provider`'s model thinks (persisted, synced, applied at once when it is active). */
  setLlmThinking: (provider: LLMProviderType, value: ThinkingSetting) => void;
  /** Set `provider`'s extra request JSON; the caller passes valid JSON or "". */
  setLlmExtraRequestJson: (provider: LLMProviderType, json: string) => void;
  /** Replace one CLI agent's config (persisted + pushed to the backend). */
  setCliAgentConfig: (kind: CliAgentKind, config: ClaudeCliConfig) => void;
  /** The user's fallback choice for `kind`: pins it so it no longer follows the active provider. */
  setCliAgentFallback: (kind: CliAgentKind, provider: string | null, model: string | null) => void;
  /** Keep the latest model catalog of one CLI agent (persisted, shared with every window). */
  setCliAgentModels: (kind: CliAgentKind, models: ClaudeModelInfo[]) => void;
  setCustomLlmConfig: (baseUrl: string, authType: CustomLlmAuthType) => void;
  setMicDeviceId: (id: string | null) => void;
  setSystemDeviceId: (id: string | null) => void;
  setRecordingEnabled: (enabled: boolean) => void;
  setMeetingAudioConfig: (config: MeetingAudioConfig) => void;
  saveCustomPreset: (name: string) => void;
  deleteCustomPreset: (name: string) => void;
  setActiveWhisperModel: (modelId: string | null) => void;
  setActiveModelForEngine: (engineId: string, modelId: string | null) => void;
  getActiveModelForEngine: (engineId: string) => string | null;
  setWhisperDualPass: (config: WhisperDualPassConfig) => void;
  setDeepgramConfig: (config: DeepgramConfig) => void;
  setGroqConfig: (config: GroqConfig) => void;
  setPauseThresholdMs: (ms: number) => void;
  setAutoTrigger: (enabled: boolean) => void;
  setAutoSummary: (enabled: boolean) => void;
  setAiTitles: (enabled: boolean) => void;
  /** The upgrade notice about Auto-Summary and AI titles has been shown: never show it again. */
  markPostMeetingNoticeShown: () => void;
  /** Saves how long recordings and transcripts are kept. Callers confirm a shorter period first. */
  setRetention: (config: RetentionConfig) => void;
  /** Saves `enabled` / `formats` in config.json. The folder is kept by the backend (see pickExportFolder). */
  setAutoExport: (config: Partial<Omit<AutoExportConfig, "folder">>) => void;
  /** Reads the backend-held export folder into `autoExport.folder`. */
  refreshExportFolder: () => Promise<void>;
  /** Native folder picker; the backend checks and keeps the folder. */
  pickExportFolder: () => Promise<void>;
  clearExportFolder: () => Promise<void>;
  setContextWindowSeconds: (seconds: number) => void;
  setStartOnLogin: (enabled: boolean) => void;
  setDataDirectory: (dir: string) => void;
  setFirstRunCompleted: (completed: boolean) => void;
  setHotkeys: (hotkeys: HotkeyConfig) => void;
  setVerifiedCloudProviders: (providers: string[]) => void;
  setRememberedMeetingSetup: (setup: { audioMode: AudioMode; scenario: AIScenario } | null) => void;
  setImportProvider: (choice: ImportProviderChoice | null) => void;
  setVoiceNoteEngine: (choice: ImportProviderChoice | null) => void;
  /** Changes the speakers setting and derives `deepgramConfig.diarize` from it (saved and sent to the backend). */
  setSpeakers: (patch: Partial<SpeakersSetting>) => void;
  /** The notice about the moved keyterms was shown (what did not fit, how many moved): forget both. */
  dismissVocabularyOverflow: () => void;
  setUiLanguage: (language: UiLanguage) => void;
  setStatsScope: (scope: string) => void;
  setStatsPeriod: (period: StatsPeriod) => void;
  setEchoCancellation: (enabled: boolean) => void;
  setSpeakerModelReady: (ready: boolean) => void;
  setNoisePreset: (preset: string | null) => void;
  setConfidenceThreshold: (threshold: number) => void;
  setConfidenceHighlightEnabled: (enabled: boolean) => void;
  setTranscriptFontSize: (size: number) => void;
  setTranslationFontSize: (size: number) => void;
  setTranscriptTextColor: (color: string) => void;
  setTranslationTextColor: (color: string) => void;
  setAiResponseTextColor: (color: string) => void;
  setAiResponseFontSize: (size: number) => void;
  setAiResponseLineHeight: (v: number) => void;
  setAiResponseHPad: (v: number) => void;
  setAiResponseAlign: (align: "left" | "center" | "right") => void;
  setOverlayOpacity: (opacity: number) => void;
  setOverlayDock: (dock: unknown) => void;
  setOverlayDockTransient: (panels: string[]) => void;
  setWindowPlacement: (label: "launcher" | "overlay", placement: WindowPlacement) => void;
  setWindowSetups: (label: "launcher" | "overlay", entries: SetupEntry[], latest: WindowPlacement) => void;
  /** Forget every saved window place (the "Reset window positions" command). */
  clearWindowPlacements: () => void;
  setContextScope: (scope: ContextScopeSetting) => void;
  setContextScopeSticky: (sticky: boolean) => void;
  setShowPostMeetingTranslation: (enabled: boolean) => void;
  toggleOpenRouterFavorite: (id: string) => void;
  addOpenRouterRecentlyUsed: (id: string) => void;
  removeOpenRouterRecentlyUsed: (id: string) => void;
  clearOpenRouterRecentlyUsed: () => void;
  setTrayNotifications: (enabled: boolean) => void;
  setTrayAutoStart: (enabled: boolean) => void;
  setTrayStartMinimized: (enabled: boolean) => void;
  setTrayAutoDetectMeeting: (enabled: boolean) => void;
  setTrayStealthEnabled: (enabled: boolean) => void;
  /** Turn stealth mode on/off (backend first; throws if it refuses, nothing changes). */
  setStealthMode: (enabled: boolean) => Promise<void>;
  /** Record a stealth change the backend already applied (tray toggle). */
  stealthModeApplied: (enabled: boolean) => void;
  setStealthShortcut: (shortcut: string) => void;
  /** Turn "Keep NexQ on top" on or off: saved, then applied to the windows. */
  setKeepOnTop: (enabled: boolean) => void;
  /** Turn one system-wide shortcut on or off (persisted, every window follows). */
  setGlobalShortcutOn: (id: GlobalActionId, on: boolean) => void;
  /** Give one action a new key (any kind; the caller has checked it for clashes). */
  setShortcut: (id: ShortcutId, key: string) => void;
  /** Every shortcut back to its original key (the on/off switches stay as they are). */
  resetShortcuts: () => void;
  setAssistShortcut: (shortcut: string) => void;
  setCaptureShortcut: (shortcut: string) => void;
  /** Replace the meeting detection settings (persisted + pushed to the backend). */
  setMeetingDetection: (config: MeetingDetectionConfig) => void;
  /** Choose when unused models are freed from memory (persisted + applied in the backend). */
  setModelIdleMinutes: (minutes: ModelIdleMinutes) => void;
  /** Change the model list's sort and filters (persisted, shared with every window). */
  setModelPickerPrefs: (prefs: Partial<ModelPickerPrefs>) => void;
  /** Choose what "Them" listens to (persisted + applied at once, also in a running meeting). */
  setThemAudioSource: (source: ThemAudioSource) => void;
  /** Replace the proxy setting (persisted + applied to new connections). */
  setProxy: (config: ProxyConfig) => void;
  loadConfig: () => Promise<void>;
}

/**
 * While the fallback is not pinned, point it at `provider` (a non-CLI
 * provider just made active) with the last model used there.
 */
function followFallback(provider: string): void {
  if (!isFallbackCandidate(provider)) return;
  for (const { id } of CLI_AGENTS) {
    const state = useConfigStore.getState();
    if (state.cliFallbackPinned[id]) continue;
    const model = state.lastModelByProvider[provider] ?? null;
    const cfg = state.cliAgentConfigs[id];
    if (cfg.fallback_provider === provider && cfg.fallback_model === model) continue;
    state.setCliAgentConfig(id, { ...cfg, fallback_provider: provider, fallback_model: model });
  }
}

export const useConfigStore = create<ConfigState>((set, get) => ({
  theme: "dark",
  sttProvider: "windows_native",
  sttLanguage: "en-US",
  llmProvider: "ollama",
  llmModel: "",
  lastModelByProvider: {},
  llmThinking: {},
  llmExtraRequestJson: {},
  cliAgentConfigs: DEFAULT_CLI_AGENT_CONFIGS,
  cliFallbackPinned: {},
  cliAgentModels: {},
  customLlmBaseUrl: "",
  modelImageSupport: {},
  customLlmAuthType: "none",
  micDeviceId: null,
  systemDeviceId: null,
  recordingEnabled: false,
  meetingAudioConfig: null,
  customPresets: [],
  activeWhisperModel: null,
  activeModelPerEngine: {},
  verifiedCloudProviders: [],
  whisperDualPass: { shortChunkSecs: 1.0, longChunkSecs: 3.0, pauseSecs: 1.5 },
  deepgramConfig: DEFAULT_DEEPGRAM_CONFIG,
  groqConfig: DEFAULT_GROQ_CONFIG,
  pauseThresholdMs: 3000,
  autoTrigger: true,
  autoSummary: true,
  aiTitles: true,
  postMeetingNoticePending: false,
  autoExport: DEFAULT_AUTO_EXPORT,
  retention: DEFAULT_RETENTION,
  contextWindowSeconds: 120,
  startOnLogin: false,
  dataDirectory: "",
  firstRunCompleted: false,
  contextStrategy: "stuffing",
  hotkeys: DEFAULT_HOTKEYS,
  rememberedMeetingSetup: null,
  importProvider: null,
  voiceNoteEngine: null,
  speakers: DEFAULT_SPEAKERS,
  vocabularyMerged: false,
  vocabularyOverflow: [],
  vocabularyMoved: 0,
  uiLanguage: DEFAULT_UI_LANGUAGE,
  statsScope: DEFAULT_STATS_SCOPE,
  statsPeriod: DEFAULT_STATS_PERIOD,
  echoCancellation: true,
  speakerModelReady: false,
  noisePreset: null,
  confidenceThreshold: 0.7,
  confidenceHighlightEnabled: true,
  transcriptFontSize: 13,
  translationFontSize: 12,
  transcriptTextColor: "#e4e4e7",
  translationTextColor: "#fbbf24",
  aiResponseTextColor: "#d4d4d8",
  aiResponseFontSize: 12,
  aiResponseLineHeight: 1.6,
  aiResponseHPad: 0,
  aiResponseAlign: "left" as const,
  overlayOpacity: DEFAULT_OVERLAY_OPACITY,
  overlayDock: null,
  overlayDockTransient: [],
  launcherPlacement: null,
  overlayPlacement: null,
  launcherSetups: [],
  overlaySetups: [],
  contextScope: DEFAULT_CONTEXT_SCOPE,
  contextScopeSticky: true,
  showPostMeetingTranslation: true,
  openrouterFavorites: [],
  openrouterRecentlyUsed: [],
  trayNotifications: true,
  trayAutoStart: false,
  trayStartMinimized: true,
  trayAutoDetectMeeting: false,
  trayStealthEnabled: true,
  stealthMode: false,
  stealthShortcut: DEFAULT_STEALTH_SHORTCUT,
  globalShortcutsOff: [],
  globalShortcutsOn: [],
  appShortcuts: { ...DEFAULT_APP_SHORTCUTS },
  assistShortcut: DEFAULT_ASSIST_SHORTCUT,
  captureShortcut: DEFAULT_CAPTURE_SHORTCUT,
  meetingDetection: DEFAULT_MEETING_DETECTION,
  themAudioSource: ALL_SYSTEM_AUDIO,
  proxy: DEFAULT_PROXY,
  proxyError: null,
  modelIdleMinutes: DEFAULT_MODEL_IDLE_MINUTES,
  modelPickerPrefs: DEFAULT_PICKER_PREFS,
  _loaded: false,
  mutedYou: false,
  mutedThem: false,
  toggleMuteYou: () => {
    const next = !useConfigStore.getState().mutedYou;
    set({ mutedYou: next });
    import("../lib/ipc").then(({ setSourceMuted }) =>
      setSourceMuted("you", next)
        .catch((e) => console.warn("[configStore] Failed to set You muted:", e))
    );
  },
  toggleMuteThem: () => {
    const next = !useConfigStore.getState().mutedThem;
    set({ mutedThem: next });
    import("../lib/ipc").then(({ setSourceMuted }) =>
      setSourceMuted("them", next)
        .catch((e) => console.warn("[configStore] Failed to set Them muted:", e))
    );
  },

  setContextStrategy: (strategy) => {
    set({ contextStrategy: strategy });
    persistValue("contextStrategy", strategy);
  },
  setTheme: (theme) => {
    set({ theme });
    persistValue("theme", theme);
  },
  setSTTProvider: (provider) => {
    set({ sttProvider: provider });
    persistValue("sttProvider", provider);
  },
  setSTTLanguage: (language) => {
    set({ sttLanguage: language });
    persistValue("sttLanguage", language);
    // Apply immediately to Rust backend
    import("../lib/ipc").then(({ setSTTLanguage: setBackendSTTLanguage }) =>
      setBackendSTTLanguage(language)
        .catch((e) => console.warn("[configStore] Failed to update STT language:", e))
    );
  },
  setLLMProvider: (provider) => {
    set({ llmProvider: provider });
    persistValue("llmProvider", provider);
    followFallback(provider);
  },
  setLLMModel: (model, provider) => {
    set({ llmModel: model });
    persistValue("llmModel", model);
    useConfigStore.getState().rememberModel(provider ?? useConfigStore.getState().llmProvider, model);
  },
  activateLLMProvider: (provider, options = {}) => enqueueProviderChange(async () => {
    const ipc = await import("../lib/ipc");
    const before = useConfigStore.getState();
    let providerConfig = options.providerConfig;
    if (providerConfig == null) providerConfig = await storedProviderConfig(provider);
    await ipc.setLLMProvider(providerConfig);
    before.setLLMProvider(provider);
    // An activated provider counts as verified (the "Ready" badge in Settings).
    const verified = useConfigStore.getState().verifiedCloudProviders;
    if (!verified.includes(provider)) useConfigStore.getState().setVerifiedCloudProviders([...verified, provider]);
    // A CLI agent ignores the model (Fast / Deep come from its settings) but the
    // backend needs one: its Fast model fills the slot.
    const state = useConfigStore.getState();
    const model = isCliAgent(provider)
      ? cliSlotModel(state.cliAgentConfigs[provider], state.cliAgentModels[provider], provider)
      : options.model || before.lastModelByProvider[provider] || "";
    // Without a model, an agent's Fast model must not carry over to the new provider,
    // and an agent with no model yet must not inherit the previous provider's.
    if (model || isCliAgent(provider) || isCliAgent(before.llmProvider)) {
      try {
        await ipc.setActiveModel(provider, model);
      } catch (e) {
        // The backend kept its previous model: don't record one it refused.
        throw new Error(`model ${model || "(none)"} not applied: ${e instanceof Error ? e.message : String(e)}`);
      }
      useConfigStore.getState().setLLMModel(model, provider);
    }
  }),
  rememberModel: (provider, model) => {
    if (!model || isCliAgent(provider)) return;
    const { lastModelByProvider } = useConfigStore.getState();
    if (lastModelByProvider[provider] !== model) {
      const next = { ...lastModelByProvider, [provider]: model };
      set({ lastModelByProvider: next });
      persistValue("lastModelByProvider", next);
    }
    // An unpinned fallback on this provider tracks its latest model.
    for (const { id } of CLI_AGENTS) {
      const { cliFallbackPinned, cliAgentConfigs } = useConfigStore.getState();
      const cfg = cliAgentConfigs[id];
      if (!cliFallbackPinned[id] && cfg.fallback_provider === provider && cfg.fallback_model !== model) {
        useConfigStore.getState().setCliAgentConfig(id, { ...cfg, fallback_model: model });
      }
    }
  },
  setLlmThinking: (provider, value) => {
    const { [provider]: _previous, ...others } = useConfigStore.getState().llmThinking;
    const next = value === "auto" ? others : { ...others, [provider]: value };
    set({ llmThinking: next });
    persistValue("llmThinking", next);
    reapplyIfActive(provider);
  },
  setLlmExtraRequestJson: (provider, json) => {
    const { [provider]: _previous, ...others } = useConfigStore.getState().llmExtraRequestJson;
    const next = json.trim() ? { ...others, [provider]: json } : others;
    set({ llmExtraRequestJson: next });
    persistValue("llmExtraRequestJson", next);
    reapplyIfActive(provider);
  },
  setCliAgentConfig: (kind, config) => {
    const { llmProvider, llmModel, cliAgentConfigs, cliAgentModels } = useConfigStore.getState();
    const next = { ...cliAgentConfigs, [kind]: config };
    set({ cliAgentConfigs: next });
    persistValue("cliAgentConfigs", next);
    pushCliAgentConfig(kind, config);
    // While this agent is active the generic model slot mirrors its Fast model:
    // the provider ignores it, but the backend needs one and the footer shows it.
    const slot = cliSlotModel(config, cliAgentModels[kind], kind);
    if (llmProvider === kind && llmModel !== slot) {
      set({ llmModel: slot });
      persistValue("llmModel", slot);
      import("../lib/ipc").then(({ setActiveModel }) =>
        setActiveModel(kind, slot)
          .catch((e) => console.warn(`[configStore] Failed to set the ${kind} model:`, e))
      );
    }
  },
  setCliAgentModels: (kind, models) => {
    const next = { ...useConfigStore.getState().cliAgentModels, [kind]: models };
    set({ cliAgentModels: next });
    persistValue("cliAgentModels", next);
  },
  setCliAgentFallback: (kind, provider, model) => {
    const pinned = { ...useConfigStore.getState().cliFallbackPinned, [kind]: true };
    set({ cliFallbackPinned: pinned });
    persistValue("cliFallbackPinned", pinned);
    const cfg = useConfigStore.getState().cliAgentConfigs[kind];
    useConfigStore.getState().setCliAgentConfig(kind, {
      ...cfg,
      fallback_provider: provider,
      fallback_model: provider ? model : null,
    });
  },
  setCustomLlmConfig: (baseUrl, authType) => {
    set({ customLlmBaseUrl: baseUrl, customLlmAuthType: authType });
    persistValue("customLlmBaseUrl", baseUrl);
    persistValue("customLlmAuthType", authType);
  },
  setMicDeviceId: (id) => {
    set({ micDeviceId: id });
    persistValue("micDeviceId", id);
  },
  setSystemDeviceId: (id) => {
    set({ systemDeviceId: id });
    persistValue("systemDeviceId", id);
  },
  setRecordingEnabled: (enabled) => {
    set({ recordingEnabled: enabled });
    persistValue("recordingEnabled", enabled);
  },
  setMeetingAudioConfig: (config) => {
    set({ meetingAudioConfig: config });
    persistValue("meetingAudioConfig", config);
    // Keep legacy fields in sync for backward compatibility
    set({
      micDeviceId: config.you.device_id || null,
      systemDeviceId: config.them.device_id || null,
      recordingEnabled: config.recording_enabled,
    });
    persistValue("micDeviceId", config.you.device_id || null);
    persistValue("systemDeviceId", config.them.device_id || null);
    persistValue("recordingEnabled", config.recording_enabled);
    // A side's engine decides who tells speakers apart.
    pushLocalDiarization(get());
  },
  saveCustomPreset: (name) => {
    const state = useConfigStore.getState();
    if (!state.meetingAudioConfig) return;
    const preset: MeetingAudioConfig = {
      ...state.meetingAudioConfig,
      preset_name: name,
    };
    // Replace if exists, else append
    const existing = state.customPresets.filter((p) => p.preset_name !== name);
    const updated = [...existing, preset];
    set({ customPresets: updated });
    persistValue("customPresets", updated);
  },
  deleteCustomPreset: (name) => {
    const state = useConfigStore.getState();
    const updated = state.customPresets.filter((p) => p.preset_name !== name);
    set({ customPresets: updated });
    persistValue("customPresets", updated);
  },
  setActiveWhisperModel: (modelId) => {
    set({ activeWhisperModel: modelId });
    persistValue("activeWhisperModel", modelId);
    // Also update local_model_id on any party using whisper_cpp
    const state = useConfigStore.getState();
    if (state.meetingAudioConfig && modelId) {
      const cfg = { ...state.meetingAudioConfig };
      let changed = false;
      if (cfg.you.stt_provider === "whisper_cpp") {
        cfg.you = { ...cfg.you, local_model_id: modelId };
        changed = true;
      }
      if (cfg.them.stt_provider === "whisper_cpp") {
        cfg.them = { ...cfg.them, local_model_id: modelId };
        changed = true;
      }
      if (changed) {
        set({ meetingAudioConfig: cfg });
        persistValue("meetingAudioConfig", cfg);
      }
    }
  },
  setActiveModelForEngine: (engineId, modelId) => {
    const state = useConfigStore.getState();
    const updated = { ...state.activeModelPerEngine };
    if (modelId) {
      updated[engineId] = modelId;
    } else {
      delete updated[engineId];
    }
    set({ activeModelPerEngine: updated });
    persistValue("activeModelPerEngine", updated);
    // Dev log: model activation
    import("../stores/devLogStore").then(({ useDevLogStore }) => {
      useDevLogStore.getState().addEntry(
        "info", "config",
        `Model activated: ${engineId} → ${modelId ?? "none"}`
      );
    });
    // Also update local_model_id on any party using this engine
    if (state.meetingAudioConfig && modelId) {
      const cfg = { ...state.meetingAudioConfig };
      let changed = false;
      if (cfg.you.stt_provider === engineId) {
        cfg.you = { ...cfg.you, local_model_id: modelId };
        changed = true;
      }
      if (cfg.them.stt_provider === engineId) {
        cfg.them = { ...cfg.them, local_model_id: modelId };
        changed = true;
      }
      if (changed) {
        set({ meetingAudioConfig: cfg });
        persistValue("meetingAudioConfig", cfg);
        import("../stores/devLogStore").then(({ useDevLogStore }) => {
          useDevLogStore.getState().addEntry(
            "info", "config",
            `Model change propagated to audio config` +
            (cfg.you.stt_provider === engineId ? ` (You → ${modelId})` : "") +
            (cfg.them.stt_provider === engineId ? ` (Them → ${modelId})` : "")
          );
        });
      }
    }
  },
  getActiveModelForEngine: (engineId: string): string | null => {
    const state = useConfigStore.getState();
    return state.activeModelPerEngine[engineId] ?? null;
  },
  setWhisperDualPass: (config) => {
    set({ whisperDualPass: config });
    persistValue("whisperDualPass", config);
    // Apply immediately to Rust backend
    import("../lib/ipc").then(({ updateWhisperDualPassConfig }) =>
      updateWhisperDualPassConfig(config.shortChunkSecs, config.longChunkSecs, config.pauseSecs)
        .catch((e) => console.warn("[configStore] Failed to update whisper dual-pass config:", e))
    );
  },
  setDeepgramConfig: (rawConfig) => {
    // `diarize` follows the Speakers setting whatever the caller passes.
    const config = withDerivedDiarize(rawConfig, get().speakers);
    set({ deepgramConfig: config });
    persistValue("deepgramConfig", config);
    pushLocalDiarization(get());
    // Apply immediately to Rust backend
    import("../lib/ipc").then(({ updateDeepgramConfig }) =>
      updateDeepgramConfig(config)
        .catch((e) => console.warn("[configStore] Failed to update Deepgram config:", e))
    );
  },
  setGroqConfig: (config) => {
    set({ groqConfig: config });
    persistValue("groqConfig", config);
    // Apply immediately to Rust backend
    import("../lib/ipc").then(({ updateGroqConfig }) =>
      updateGroqConfig(config)
        .catch((e) => console.warn("[configStore] Failed to update Groq config:", e))
    );
  },
  setPauseThresholdMs: (ms) => {
    set({ pauseThresholdMs: ms });
    persistValue("pauseThresholdMs", ms);
    // Apply immediately to Rust backend
    import("../lib/ipc").then(({ setPauseThreshold }) =>
      setPauseThreshold(ms)
        .catch((e) => console.warn("[configStore] Failed to update pause threshold:", e))
    );
  },
  setAutoTrigger: (enabled) => {
    set({ autoTrigger: enabled });
    persistValue("autoTrigger", enabled);
  },
  setAutoSummary: (enabled) => {
    set({ autoSummary: enabled });
    persistValue("autoSummary", enabled);
  },
  setAiTitles: (enabled) => {
    set({ aiTitles: enabled });
    persistValue("aiTitles", enabled);
  },
  markPostMeetingNoticeShown: () => {
    set({ postMeetingNoticePending: false });
    persistValue("autoSummaryNoticeShown", true);
  },
  setRetention: (config) => {
    const next = normalizeRetention(config);
    set({ retention: next });
    persistValue("retention", next);
  },
  setAutoExport: (config) => {
    const current = useConfigStore.getState().autoExport;
    const next = { ...normalizeAutoExport({ ...current, ...config }), folder: current.folder };
    set({ autoExport: next });
    persistValue("autoExport", savedAutoExport(next));
  },
  refreshExportFolder: async () => {
    try {
      const { getExportFolder } = await import("../lib/ipc");
      const info = await getExportFolder();
      set((s) => ({ autoExport: { ...s.autoExport, folder: info.folder ?? "" } }));
    } catch (err) {
      console.warn("[configStore] Failed to read the export folder:", err);
    }
  },
  pickExportFolder: async () => {
    try {
      const { pickExportFolder } = await import("../lib/ipc");
      const folder = await pickExportFolder();
      if (folder) {
        set((s) => ({ autoExport: { ...s.autoExport, folder } }));
      }
    } catch (err) {
      console.error("Failed to choose the export folder:", err);
      import("./toastStore").then(({ showToast }) => showToast(plainError(err, i18n.t("app:config.exportFolderUnusable")), "error"));
    }
  },
  clearExportFolder: async () => {
    try {
      const { clearExportFolder } = await import("../lib/ipc");
      await clearExportFolder();
    } catch (err) {
      console.error("Failed to clear the export folder:", err);
    }
    await useConfigStore.getState().refreshExportFolder();
  },
  setContextWindowSeconds: (seconds) => {
    set({ contextWindowSeconds: seconds });
    persistValue("contextWindowSeconds", seconds);
  },
  setStartOnLogin: (enabled) => {
    set({ startOnLogin: enabled });
    persistValue("startOnLogin", enabled);
    // The backend adds or removes the Windows login item (it also re-applies the saved value at each start).
    import("../lib/ipc")
      .then(({ setLoginItem }) => setLoginItem(enabled))
      .catch((e) => {
        console.warn("[configStore] Failed to change the login item:", e);
        if (useConfigStore.getState().startOnLogin === enabled) {
          set({ startOnLogin: !enabled });
          persistValue("startOnLogin", !enabled);
        }
      });
  },
  setDataDirectory: (dir) => {
    set({ dataDirectory: dir });
    persistValue("dataDirectory", dir);
  },
  setFirstRunCompleted: (completed) => {
    set({ firstRunCompleted: completed });
    persistValue("firstRunCompleted", completed);
  },
  setHotkeys: (hotkeys) => {
    const clean = sanitizeHotkeys(hotkeys);
    set({ hotkeys: clean });
    persistValue("hotkeys", clean);
  },
  setVerifiedCloudProviders: (providers) => {
    set({ verifiedCloudProviders: providers });
    persistValue("verifiedCloudProviders", providers);
  },
  setRememberedMeetingSetup: (setup) => {
    set({ rememberedMeetingSetup: setup });
    persistValue("rememberedMeetingSetup", setup);
  },
  setImportProvider: (choice) => {
    set({ importProvider: choice });
    persistValue("importProvider", choice);
  },
  setVoiceNoteEngine: (choice) => {
    set({ voiceNoteEngine: choice });
    persistValue("voiceNoteEngine", choice);
  },
  setSpeakers: (patch) => {
    const speakers: SpeakersSetting = { ...get().speakers, ...patch };
    const deepgramConfig = withDerivedDiarize(get().deepgramConfig, speakers);
    set({ speakers, deepgramConfig });
    persistValue("speakers", speakers);
    pushLocalDiarization(get());
    // The backend reads `diarize` from this config (and applies it to Them / the Room only).
    persistValue("deepgramConfig", deepgramConfig);
    import("../lib/ipc").then(({ updateDeepgramConfig }) =>
      updateDeepgramConfig(deepgramConfig)
        .catch((e) => console.warn("[configStore] Failed to update Deepgram config:", e))
    );
  },
  dismissVocabularyOverflow: () => {
    // One notice: what did not fit and how many moved are dismissed together.
    set({ vocabularyOverflow: [], vocabularyMoved: 0 });
    persistValue("vocabularyOverflow", []);
    persistValue("vocabularyMoved", 0);
  },
  setUiLanguage: (language) => {
    const uiLanguage = normalizeUiLanguage(language);
    set({ uiLanguage });
    persistValue("uiLanguage", uiLanguage);
    setLanguage(uiLanguage);
  },
  setStatsScope: (scope) => {
    const statsScope = normalizeStatsScope(scope);
    set({ statsScope });
    persistValue("statsScope", statsScope);
  },
  setStatsPeriod: (period) => {
    const statsPeriod = normalizeStatsPeriod(period);
    set({ statsPeriod });
    persistValue("statsPeriod", statsPeriod);
  },
  setEchoCancellation: (enabled) => {
    set({ echoCancellation: enabled });
    persistValue("echoCancellation", enabled);
    // Applies mid-meeting: the capture loop reads it per chunk.
    import("../lib/ipc").then(({ setEchoCancellation }) =>
      setEchoCancellation(enabled)
        .catch((e) => console.warn("[configStore] Failed to update echo cancellation:", e))
    );
  },
  setSpeakerModelReady: (ready) => set({ speakerModelReady: ready }),
  setNoisePreset: (preset) => {
    set({ noisePreset: preset });
    persistValue("noisePreset", preset);
  },
  setConfidenceThreshold: (threshold) => {
    set({ confidenceThreshold: threshold });
    persistValue("confidenceThreshold", threshold);
  },
  setConfidenceHighlightEnabled: (enabled) => {
    set({ confidenceHighlightEnabled: enabled });
    persistValue("confidenceHighlightEnabled", enabled);
  },
  setTranscriptFontSize: (size) => {
    set({ transcriptFontSize: size });
    persistValue("transcriptFontSize", size);
  },
  setTranslationFontSize: (size) => {
    set({ translationFontSize: size });
    persistValue("translationFontSize", size);
  },
  setTranscriptTextColor: (color) => {
    set({ transcriptTextColor: color });
    persistValue("transcriptTextColor", color);
  },
  setTranslationTextColor: (color) => {
    set({ translationTextColor: color });
    persistValue("translationTextColor", color);
  },
  setAiResponseTextColor: (color) => {
    set({ aiResponseTextColor: color });
    persistValue("aiResponseTextColor", color);
  },
  setAiResponseFontSize: (size) => {
    set({ aiResponseFontSize: size });
    persistValue("aiResponseFontSize", size);
  },
  setAiResponseLineHeight: (v) => {
    set({ aiResponseLineHeight: v });
    persistValue("aiResponseLineHeight", v);
  },
  setAiResponseHPad: (v) => {
    set({ aiResponseHPad: v });
    persistValue("aiResponseHPad", v);
  },
  setAiResponseAlign: (align) => {
    set({ aiResponseAlign: align });
    persistValue("aiResponseAlign", align);
  },
  setOverlayOpacity: (opacity) => {
    set({ overlayOpacity: opacity });
    persistValue("overlayOpacity", opacity);
  },
  setOverlayDock: (dock) => {
    set({ overlayDock: dock });
    persistValue("overlayDock", dock);
  },
  setOverlayDockTransient: (panels) => {
    set({ overlayDockTransient: panels });
    persistValue("overlayDockTransient", panels);
  },
  setWindowPlacement: (label, placement) => {
    if (label === "launcher") set({ launcherPlacement: placement });
    else set({ overlayPlacement: placement });
    persistValue(`${label}Placement`, placement);
  },
  setWindowSetups: (label, entries, latest) => {
    if (label === "launcher") set({ launcherSetups: entries, launcherPlacement: latest });
    else set({ overlaySetups: entries, overlayPlacement: latest });
    persistValue(`${label}Setups`, entries);
    persistValue(`${label}Placement`, latest);
  },
  clearWindowPlacements: () => {
    set({ launcherSetups: [], overlaySetups: [], launcherPlacement: null, overlayPlacement: null });
    for (const k of ["launcherSetups", "overlaySetups", "launcherPlacement", "overlayPlacement"]) persistValue(k, null);
  },
  setContextScope: (scope) => {
    const next = normalizeContextScope(scope);
    set({ contextScope: next });
    persistValue("contextScope", next);
  },
  setContextScopeSticky: (sticky) => {
    set({ contextScopeSticky: sticky });
    persistValue("contextScopeSticky", sticky);
  },
  setShowPostMeetingTranslation: (enabled) => {
    set({ showPostMeetingTranslation: enabled });
    persistValue("showPostMeetingTranslation", enabled);
  },
  toggleOpenRouterFavorite: (id) => {
    const { openrouterFavorites } = useConfigStore.getState();
    const next = openrouterFavorites.includes(id)
      ? openrouterFavorites.filter((fav) => fav !== id)
      : [...openrouterFavorites, id];
    set({ openrouterFavorites: next });
    persistValue("openrouterFavorites", next);
  },
  addOpenRouterRecentlyUsed: (id) => {
    const { openrouterRecentlyUsed } = useConfigStore.getState();
    const next = [id, ...openrouterRecentlyUsed.filter((r) => r !== id)].slice(0, 5);
    set({ openrouterRecentlyUsed: next });
    persistValue("openrouterRecentlyUsed", next);
  },
  removeOpenRouterRecentlyUsed: (id) => {
    const { openrouterRecentlyUsed } = useConfigStore.getState();
    const next = openrouterRecentlyUsed.filter((r) => r !== id);
    set({ openrouterRecentlyUsed: next });
    persistValue("openrouterRecentlyUsed", next);
  },
  clearOpenRouterRecentlyUsed: () => {
    set({ openrouterRecentlyUsed: [] });
    persistValue("openrouterRecentlyUsed", []);
  },
  setTrayNotifications: (enabled) => {
    set({ trayNotifications: enabled });
    persistValue("trayNotifications", enabled);
  },
  setTrayAutoStart: (enabled) => {
    set({ trayAutoStart: enabled });
    persistValue("trayAutoStart", enabled);
  },
  setTrayStartMinimized: (enabled) => {
    set({ trayStartMinimized: enabled });
    persistValue("trayStartMinimized", enabled);
  },
  setTrayAutoDetectMeeting: (enabled) => {
    set({ trayAutoDetectMeeting: enabled });
    persistValue("trayAutoDetectMeeting", enabled);
  },
  setTrayStealthEnabled: (enabled) => {
    set({ trayStealthEnabled: enabled });
    persistValue("trayStealthEnabled", enabled);
  },
  setStealthMode: async (enabled) => {
    const { setStealthMode: applyStealthMode } = await import("../lib/ipc");
    await applyStealthMode(enabled);
    useConfigStore.getState().stealthModeApplied(enabled);
  },
  stealthModeApplied: (enabled) => {
    set({ stealthMode: enabled });
    persistValue("stealthMode", enabled);
  },
  setStealthShortcut: (shortcut) => {
    set({ stealthShortcut: shortcut });
    persistValue("stealthShortcut", shortcut);
  },
  setKeepOnTop: (enabled) => {
    set({ keepOnTop: enabled });
    persistValue("keepOnTop", enabled);
    pushKeepOnTop(enabled);
  },
  setGlobalShortcutOn: (id, on) => {
    if (OPT_IN_GLOBAL_ACTIONS.includes(id)) {
      const turnedOn = get().globalShortcutsOn.filter((k) => k !== id);
      if (on) turnedOn.push(id);
      set({ globalShortcutsOn: turnedOn });
      persistValue("globalShortcutsOn", turnedOn);
      return;
    }
    const off = get().globalShortcutsOff.filter((k) => k !== id);
    if (!on) off.push(id);
    set({ globalShortcutsOff: off });
    persistValue("globalShortcutsOff", off);
  },
  setShortcut: (id, key) => {
    const before = shortcutBindingsOf(get());
    const next = withBinding(before, id, key);
    if (next.stealth !== before.stealth) get().setStealthShortcut(next.stealth);
    else if (next.assist !== before.assist) get().setAssistShortcut(next.assist);
    else if (next.capture !== before.capture) get().setCaptureShortcut(next.capture);
    else if (next.app !== before.app) {
      set({ appShortcuts: next.app });
      persistValue("appShortcuts", next.app);
    } else if (next.hotkeys !== before.hotkeys) get().setHotkeys(next.hotkeys);
  },
  resetShortcuts: () => {
    const defaults = defaultBindings();
    get().setStealthShortcut(defaults.stealth);
    get().setAssistShortcut(defaults.assist);
    get().setCaptureShortcut(defaults.capture);
    set({ appShortcuts: defaults.app });
    persistValue("appShortcuts", defaults.app);
    get().setHotkeys(defaults.hotkeys);
  },
  setAssistShortcut: (shortcut) => {
    set({ assistShortcut: shortcut });
    persistValue("assistShortcut", shortcut);
  },
  setCaptureShortcut: (shortcut) => {
    set({ captureShortcut: shortcut });
    persistValue("captureShortcut", shortcut);
  },
  setMeetingDetection: (config) => {
    set({ meetingDetection: config });
    persistValue("meetingDetection", config);
    pushMeetingDetection(config);
  },
  setModelIdleMinutes: (minutes) => {
    set({ modelIdleMinutes: minutes });
    persistValue("modelIdleMinutes", minutes);
    pushModelIdleMinutes(minutes);
  },
  setModelPickerPrefs: (prefs) => {
    const next = normalizePickerPrefs({ ...get().modelPickerPrefs, ...prefs });
    set({ modelPickerPrefs: next });
    persistValue("modelPickerPrefs", next);
  },
  setThemAudioSource: (source) => {
    const normalized = normalizeThemAudioSource(source);
    set({ themAudioSource: normalized });
    persistValue("themAudioSource", normalized);
    pushThemAudioSource(normalized, false);
  },
  setProxy: (config) => {
    set({ proxy: config, proxyError: null });
    persistValue("proxy", config);
    void pushProxy(config).then((error) => {
      // Ignore the answer to an edit that was replaced meanwhile.
      if (get().proxy === config) set({ proxyError: error });
    });
  },

  /**
   * Load all persisted config values from the Tauri plugin-store on app start.
   * Any key not found in the store will keep its default value.
   * Auto-migrates old single-provider fields to the new per-party MeetingAudioConfig.
   * IMPORTANT: Migrations only run on first load. Subsequent calls (e.g., navigating
   * to settings mid-meeting) just reload values without applying destructive migrations.
   */
  loadConfig: async () => {
    try {
      const alreadyLoaded = useConfigStore.getState()._loaded;
      const store = await getStore();

      const theme = await store.get<ThemeMode>("theme");
      const sttProvider = await store.get<STTProviderType>("sttProvider");
      const sttLanguage = await store.get<string>("sttLanguage");
      const llmProvider = await store.get<LLMProviderType>("llmProvider");
      const llmModel = await store.get<string>("llmModel");
      const customLlmBaseUrl = await store.get<string>("customLlmBaseUrl");
      const customLlmAuthType = await store.get<CustomLlmAuthType>("customLlmAuthType");
      const micDeviceId = await store.get<string | null>("micDeviceId");
      const systemDeviceId = await store.get<string | null>("systemDeviceId");
      const recordingEnabled = await store.get<boolean>("recordingEnabled");
      const meetingAudioConfig = await store.get<MeetingAudioConfig>("meetingAudioConfig");
      const customPresets = await store.get<MeetingAudioConfig[]>("customPresets");
      const autoTrigger = await store.get<boolean>("autoTrigger");
      const autoSummary = await store.get<boolean>("autoSummary");
      const aiTitles = await store.get<boolean>("aiTitles");
      const autoExport = await store.get<unknown>("autoExport");
      const retention = await store.get<unknown>("retention");
      const contextWindowSeconds = await store.get<number>("contextWindowSeconds");
      const startOnLogin = await store.get<boolean>("startOnLogin");
      const dataDirectory = await store.get<string>("dataDirectory");
      const firstRunCompleted = await store.get<boolean>("firstRunCompleted");
      const autoSummaryNoticeShown = await store.get<boolean>("autoSummaryNoticeShown");
      const savedHotkeys = await store.get<unknown>("hotkeys");
      // Older versions saved bindings nothing read (Ctrl+1..5 after a Reset): fix them here.
      const hotkeys = migrateSavedHotkeys(savedHotkeys);
      const activeWhisperModel = await store.get<string | null>("activeWhisperModel");
      const whisperDualPass = await store.get<WhisperDualPassConfig>("whisperDualPass");
      const contextStrategy = await store.get<ContextStrategy>("contextStrategy");
      const verifiedCloudProviders = await store.get<string[]>("verifiedCloudProviders");
      const deepgramConfig = await store.get<DeepgramConfig>("deepgramConfig");
      const groqConfig = await store.get<GroqConfig>("groqConfig");
      const pauseThresholdMs = await store.get<number>("pauseThresholdMs");
      const activeModelPerEngine = await store.get<Record<string, string>>("activeModelPerEngine");
      const rememberedMeetingSetup = await store.get<{ audioMode: AudioMode; scenario: AIScenario } | null>("rememberedMeetingSetup");
      const importProvider = await store.get<ImportProviderChoice | null>("importProvider");
      const voiceNoteEngine = await store.get<ImportProviderChoice | null>("voiceNoteEngine");
      // 3.4.0 keys: a config saved before them has none of these (see the migrations below).
      const savedSpeakers = readSpeakers(await store.get<unknown>("speakers"));
      const vocabularyMergedSaved = (await store.get<boolean>("vocabularyMerged")) === true;
      const vocabularyOverflowSaved = cleanStringList(await store.get<unknown>("vocabularyOverflow"));
      const vocabularyMovedSaved = cleanCount(await store.get<unknown>("vocabularyMoved"));
      const uiLanguage = normalizeUiLanguage(await store.get<unknown>("uiLanguage"));
      const statsScope = normalizeStatsScope(await store.get<unknown>("statsScope"));
      const statsPeriod = normalizeStatsPeriod(await store.get<unknown>("statsPeriod"));
      const echoCancellation = await store.get<boolean>("echoCancellation");
      const noisePreset = await store.get<string | null>("noisePreset");
      const confidenceThreshold = await store.get<number>("confidenceThreshold");
      const confidenceHighlightEnabled = await store.get<boolean>("confidenceHighlightEnabled");
      const openrouterFavorites = await store.get<string[]>("openrouterFavorites");
      const openrouterRecentlyUsed = await store.get<string[]>("openrouterRecentlyUsed");
      const transcriptFontSize = await store.get<number>("transcriptFontSize");
      const translationFontSize = await store.get<number>("translationFontSize");
      const transcriptTextColor = await store.get<string>("transcriptTextColor");
      const translationTextColor = await store.get<string>("translationTextColor");
      const aiResponseTextColor = await store.get<string>("aiResponseTextColor");
      const aiResponseFontSize = await store.get<number>("aiResponseFontSize");
      const aiResponseLineHeight = await store.get<number>("aiResponseLineHeight");
      const aiResponseHPad = await store.get<number>("aiResponseHPad");
      const aiResponseAlign = await store.get<string>("aiResponseAlign");
      const overlayOpacity = await store.get<number>("overlayOpacity");
      const overlayDock = await store.get<unknown>("overlayDock");
      const overlayDockTransient = await store.get<unknown>("overlayDockTransient");
      const launcherPlacement = await store.get<unknown>("launcherPlacement");
      const overlayPlacement = await store.get<unknown>("overlayPlacement");
      const launcherSetups = await store.get<unknown>("launcherSetups");
      const overlaySetups = await store.get<unknown>("overlaySetups");
      const contextScope = await store.get<ContextScopeSetting>("contextScope");
      const contextScopeSticky = await store.get<boolean>("contextScopeSticky");
      const showPostMeetingTranslation = await store.get<boolean>("showPostMeetingTranslation");
      const trayNotifications = await store.get<boolean>("trayNotifications");
      const trayAutoStart = await store.get<boolean>("trayAutoStart");
      const trayStartMinimized = await store.get<boolean>("trayStartMinimized");
      const trayAutoDetectMeeting = await store.get<boolean>("trayAutoDetectMeeting");
      const trayStealthEnabled = await store.get<boolean>("trayStealthEnabled");
      const stealthShortcut = await store.get<string>("stealthShortcut");
      const savedGlobalShortcutsOff = await store.get<unknown>("globalShortcutsOff");
      const globalShortcutsOn = normalizeGlobalOn(await store.get<unknown>("globalShortcutsOn"));
      const savedAppShortcuts = await store.get<unknown>("appShortcuts");
      const assistShortcut = await store.get<string>("assistShortcut");
      const captureShortcut = await store.get<string>("captureShortcut");
      // Every shortcut together: an old config has no appShortcuts (it gets today's keys), and keys that
      // clash with each other are settled once here (the first to claim a key keeps it).
      const loadedBindings = reconcileBindings({
        hotkeys,
        app: normalizeAppShortcuts(savedAppShortcuts),
        stealth: normalizeGlobalKey(stealthShortcut, DEFAULT_STEALTH_SHORTCUT),
        assist: normalizeGlobalKey(assistShortcut, DEFAULT_ASSIST_SHORTCUT),
        capture: normalizeGlobalKey(captureShortcut, DEFAULT_CAPTURE_SHORTCUT),
      });
      const globalShortcutsOff = normalizeGlobalOff(savedGlobalShortcutsOff);
      const saveIfChanged = (key: string, saved: unknown, value: unknown) => {
        if (saved != null && JSON.stringify(saved) !== JSON.stringify(value)) persistValue(key, value);
      };
      saveIfChanged("hotkeys", savedHotkeys, loadedBindings.hotkeys);
      saveIfChanged("appShortcuts", savedAppShortcuts, loadedBindings.app);
      saveIfChanged("stealthShortcut", stealthShortcut, loadedBindings.stealth);
      saveIfChanged("assistShortcut", assistShortcut, loadedBindings.assist);
      saveIfChanged("captureShortcut", captureShortcut, loadedBindings.capture);
      // Turned-off keys used to be saved by accelerator ("CmdOrCtrl+B"): saved by action id now.
      saveIfChanged("globalShortcutsOff", savedGlobalShortcutsOff, globalShortcutsOff);
      const stealthMode = await store.get<boolean>("stealthMode");
      // A config saved before "Keep NexQ on top" has no key: that keeps today's behaviour (meeting window only).
      const keepOnTop = await store.get<boolean>("keepOnTop");
      // A config saved by v3.1.0 has one boolean per app and none of the newer keys.
      const meetingDetection = normalizeMeetingDetection(await store.get<unknown>("meetingDetection"));
      // A config saved before per-app audio has no key: that means all system audio.
      const themAudioSource = normalizeThemAudioSource(await store.get<unknown>("themAudioSource"));
      // A config saved before the proxy setting has no key: that means "system".
      const savedProxy = await store.get<Partial<ProxyConfig>>("proxy");
      const proxy = normalizeProxy(savedProxy);
      // Configs saved before the model list settings existed have neither key: 10 minutes, and the list as it was.
      const modelIdleMinutes = normalizeIdleMinutes(await store.get<number>("modelIdleMinutes"));
      const modelPickerPrefs = normalizePickerPrefs(await store.get<unknown>("modelPickerPrefs"));
      const storedLastModels = await store.get<Record<string, string>>("lastModelByProvider");
      // Per-agent keys; configs saved before them hold Claude's under the old keys.
      const storedAgentConfigs = await store.get<Partial<Record<string, Partial<ClaudeCliConfig>>>>("cliAgentConfigs");
      const storedClaudeCliConfig = await store.get<Partial<ClaudeCliConfig>>("claudeCliConfig");
      const storedFallbackPinned = await store.get<Record<string, boolean>>("cliFallbackPinned");
      const oldClaudeFallbackPinned = (await store.get<boolean>("claudeCliFallbackPinned")) ?? false;
      const storedAgentModels = await store.get<unknown>("cliAgentModels");
      const oldClaudeModels = await store.get<ClaudeModelInfo[]>("claudeModels");
      // Absent in configs saved before these settings: every provider is Auto, no extra JSON.
      const llmThinking = normalizeThinkingMap(await store.get<unknown>("llmThinking"));
      const llmExtraRequestJson = normalizeExtraJsonMap(await store.get<unknown>("llmExtraRequestJson"));

      // Last model per provider; seeded from the saved active provider on upgrade.
      const lastModelByProvider: Record<string, string> = { ...(storedLastModels ?? {}) };
      if (llmProvider && llmModel && !isCliAgent(llmProvider) && !lastModelByProvider[llmProvider]) {
        lastModelByProvider[llmProvider] = llmModel;
      }
      // CLI agent configs: saved values over the defaults (tolerates fields
      // added later). Without a saved config an agent's fallback starts as the
      // last active non-CLI provider and its model.
      const savedConfigs = storedAgentConfigs ?? (storedClaudeCliConfig ? { claude_cli: storedClaudeCliConfig } : null);
      const cliAgentConfigs = mergeAgentConfigs(savedConfigs);
      const cliFallbackPinned: Partial<Record<CliAgentKind, boolean>> = {
        ...(oldClaudeFallbackPinned && { claude_cli: true }),
        ...(storedFallbackPinned ?? {}),
      };
      for (const { id } of CLI_AGENTS) {
        if (!savedConfigs?.[id] && !cliFallbackPinned[id] && llmProvider && isFallbackCandidate(llmProvider)) {
          cliAgentConfigs[id] = {
            ...cliAgentConfigs[id],
            fallback_provider: llmProvider,
            fallback_model: lastModelByProvider[llmProvider] ?? null,
          };
        }
      }
      const cliAgentModels = cleanAgentModels({
        ...(Array.isArray(oldClaudeModels) && { claude_cli: oldClaudeModels }),
        ...(storedAgentModels && typeof storedAgentModels === "object" ? storedAgentModels : {}),
      });

      // Nothing saved at all: a fresh install. It starts on this PC (Parakeet on both sides, "needs setup"
      // until the model is downloaded). A saved config, however old, never gets this.
      const freshInstall =
        !alreadyLoaded &&
        isFreshInstall({ meetingAudioConfig, micDeviceId, systemDeviceId, sttProvider, llmProvider, firstRunCompleted });

      // Auto-migrate: if no meetingAudioConfig exists but old fields do,
      // build a MeetingAudioConfig from legacy fields.
      // ONLY run migrations on first load — not when re-entering settings mid-meeting.
      let resolvedMeetingConfig = meetingAudioConfig ?? null;
      if (!alreadyLoaded && !resolvedMeetingConfig && (micDeviceId || systemDeviceId)) {
        // The saved devices stay. Each side keeps the saved top-level engine when it can run there, else
        // it starts on this PC: nothing is ever moved to an online engine the person did not pick.
        resolvedMeetingConfig = legacyDeviceAudioConfig({ micDeviceId, systemDeviceId, sttProvider, recordingEnabled });
        await store.set("meetingAudioConfig", resolvedMeetingConfig);
        console.log("[configStore] Migrated legacy audio config to meetingAudioConfig");
      }

      // Upgraders (a config saved by a version before Auto-Summary and AI titles really ran, so the marker
      // is absent) get one notice. A fresh install has no saved config: it is marked now and never sees it.
      let postMeetingNoticePending = false;
      if (!alreadyLoaded && autoSummaryNoticeShown !== true) {
        if (firstRunCompleted === true || meetingAudioConfig != null || llmProvider != null) {
          postMeetingNoticePending = true;
        } else {
          await store.set("autoSummaryNoticeShown", true);
        }
      }

      // A saved config is loaded exactly as it was saved. Loading never moves a side to another engine,
      // and never to an online one: a choice that cannot run (no model downloaded, two sides on the one
      // microphone engine, a microphone-only engine on the other side's audio) stays, shows "needs setup"
      // (src/lib/sttSetup.ts) and the meeting does not start on it. Earlier versions rewrote whisper_cpp
      // to Web Speech or Deepgram and a second microphone engine to Deepgram here, because whisper_cpp
      // used to be batch only; it is a live engine now and those rewrites sent audio online unasked.

      // The top-level provider is only a default for configs that never had one, and that default is local.
      let resolvedSttProvider = sttProvider;
      // A fresh install: both sides on this PC. Nothing is downloaded or sent anywhere until the person says so.
      // Written before the top-level provider: a window that sees that one finds this one too.
      if (freshInstall && !resolvedMeetingConfig) {
        resolvedMeetingConfig = freshInstallAudioConfig();
        await store.set("meetingAudioConfig", resolvedMeetingConfig);
        console.log("[configStore] Fresh install: created meetingAudioConfig (Parakeet TDT v3 int8 on both sides)");
      }

      // An older config with no audio config and no saved devices (it has an AI provider or a finished first
      // run): the same local default as a fresh install, never Web Speech or Deepgram (first load only).
      if (!alreadyLoaded && !resolvedMeetingConfig) {
        resolvedMeetingConfig = freshInstallAudioConfig();
        await store.set("meetingAudioConfig", resolvedMeetingConfig);
        console.log("[configStore] Created default meetingAudioConfig (Parakeet TDT v3 int8 on both sides)");
      }

      // The missing top-level provider takes the engine of the audio config as it is now resolved (the fresh
      // install's, a legacy one, the default one, or the one another window created a moment ago), never a
      // guess from "is this a fresh install": a second window that starts while the first is writing the audio
      // config sees it as saved and would otherwise overwrite the local default with another engine.
      if (!alreadyLoaded && !resolvedSttProvider) {
        resolvedSttProvider = (resolvedMeetingConfig?.you?.stt_provider ?? "parakeet_tdt") as STTProviderType;
        await store.set("sttProvider", resolvedSttProvider);
        console.log(`[configStore] Set the missing top-level sttProvider to ${resolvedSttProvider}`);
      }

      // A config saved by 3.6.0 on Linux or macOS can hold an engine that platform can't run (Windows Speech,
      // Web Speech on Linux). Those move once to the fresh-install engine, saved so the next load finds nothing
      // to move; the rest of the config stays as it was. A quiet notice says so (first load only).
      let resolvedCustomPresets = customPresets;
      if (!alreadyLoaded) {
        const moved = withoutUnrunnableEngines(
          { meetingAudioConfig: resolvedMeetingConfig, customPresets, sttProvider: resolvedSttProvider },
          (provider) => sttEngineOffered(provider),
        );
        if (moved.changed) {
          resolvedMeetingConfig = moved.meetingAudioConfig;
          resolvedCustomPresets = moved.customPresets;
          resolvedSttProvider = moved.sttProvider;
          if (resolvedMeetingConfig) await store.set("meetingAudioConfig", resolvedMeetingConfig);
          if (resolvedCustomPresets != null) await store.set("customPresets", resolvedCustomPresets);
          if (resolvedSttProvider) await store.set("sttProvider", resolvedSttProvider);
          console.log("[configStore] Moved a speech engine this platform can't run to Parakeet TDT");
          void import("./toastStore").then(({ showToast }) => showToast(i18n.t("app:config.engineMoved"), "info"));
        }
      }

      // Speakers (3.4.0). A config saved before it has no key: it is on when the diarized side (Them, or the
      // Room) used Deepgram Nova with diarize on, else off. Saved once, so the next load reads it as saved.
      // `deepgramConfig.diarize` is derived from it from then on (the backend still reads that field).
      // Two windows that start together both migrate; the setting is read again just before it is written, so
      // the one that finished first (or a change the person made meanwhile) is never overwritten.
      const migratedSpeakers = savedSpeakers ?? (alreadyLoaded ? get().speakers : migrateSpeakers(deepgramConfig, resolvedMeetingConfig));
      const otherWindowSpeakers = !alreadyLoaded && !savedSpeakers ? readSpeakers(await store.get<unknown>("speakers")) : null;
      const speakers = otherWindowSpeakers ?? migratedSpeakers;
      if (!alreadyLoaded && !savedSpeakers && !otherWindowSpeakers) {
        await store.set("speakers", speakers);
        console.log(`[configStore] Speakers setting created from the saved Deepgram diarize: ${speakers.enabled ? "on" : "off"}`);
      }
      // A saved config can lack fields (an older or partly saved one): it is completed with the defaults before
      // anything is pushed to the backend, and saved complete when that changed it (as the other window's
      // key-change path always did).
      const completeDeepgram = deepgramConfig != null ? { ...DEFAULT_DEEPGRAM_CONFIG, ...deepgramConfig } : DEFAULT_DEEPGRAM_CONFIG;
      const effectiveDeepgram = withDerivedDiarize(completeDeepgram, speakers);
      if (deepgramConfig != null && !sameKeys(effectiveDeepgram, deepgramConfig)) await store.set("deepgramConfig", effectiveDeepgram);

      set((state) => ({
        ...state,
        _loaded: true,
        ...(theme != null && { theme }),
        ...(resolvedSttProvider != null && { sttProvider: resolvedSttProvider }),
        ...(sttLanguage != null && { sttLanguage }),
        ...(llmProvider != null && { llmProvider }),
        ...(llmModel != null && { llmModel }),
        lastModelByProvider,
        llmThinking,
        llmExtraRequestJson,
        cliAgentConfigs,
        cliFallbackPinned,
        cliAgentModels,
        ...(customLlmBaseUrl != null && { customLlmBaseUrl }),
        ...(customLlmAuthType != null && { customLlmAuthType }),
        ...(micDeviceId !== undefined && { micDeviceId }),
        ...(systemDeviceId !== undefined && { systemDeviceId }),
        ...(recordingEnabled != null && { recordingEnabled }),
        ...(resolvedMeetingConfig != null && { meetingAudioConfig: resolvedMeetingConfig }),
        ...(resolvedCustomPresets != null && { customPresets: resolvedCustomPresets }),
        ...(autoTrigger != null && { autoTrigger }),
        ...(autoSummary != null && { autoSummary }),
        ...(aiTitles != null && { aiTitles }),
        ...(postMeetingNoticePending && { postMeetingNoticePending: true }),
        ...(autoExport != null && { autoExport: { ...normalizeAutoExport(autoExport), folder: state.autoExport.folder } }),
        ...(retention != null && { retention: normalizeRetention(retention) }),
        ...(contextWindowSeconds != null && { contextWindowSeconds }),
        ...(startOnLogin != null && { startOnLogin }),
        ...(dataDirectory != null && { dataDirectory }),
        ...(firstRunCompleted != null && { firstRunCompleted }),
        hotkeys: loadedBindings.hotkeys,
        appShortcuts: loadedBindings.app,
        stealthShortcut: loadedBindings.stealth,
        assistShortcut: loadedBindings.assist,
        captureShortcut: loadedBindings.capture,
        globalShortcutsOff,
        globalShortcutsOn,
        ...(activeWhisperModel !== undefined && { activeWhisperModel }),
        ...(activeModelPerEngine != null && { activeModelPerEngine }),
        ...(whisperDualPass != null && { whisperDualPass }),
        ...(contextStrategy != null && { contextStrategy }),
        ...(verifiedCloudProviders != null && { verifiedCloudProviders }),
        deepgramConfig: effectiveDeepgram,
        speakers,
        vocabularyMerged: vocabularyMergedSaved,
        vocabularyOverflow: vocabularyOverflowSaved,
        vocabularyMoved: vocabularyMovedSaved,
        uiLanguage,
        statsScope,
        statsPeriod,
        ...(groqConfig != null && { groqConfig }),
        ...(pauseThresholdMs != null && { pauseThresholdMs }),
        ...(rememberedMeetingSetup !== undefined && { rememberedMeetingSetup: rememberedMeetingSetup ?? null }),
        // A config saved before this setting has no key: nothing is remembered, the default is offered.
        ...(importProvider != null && typeof importProvider.id === "string" && { importProvider: { id: importProvider.id, model: importProvider.model ?? null } }),
        ...(voiceNoteEngine !== undefined && { voiceNoteEngine: readVoiceNoteEngine(voiceNoteEngine) }),
        ...(echoCancellation != null && { echoCancellation }),
        ...(noisePreset !== undefined && { noisePreset: noisePreset ?? null }),
        ...(confidenceThreshold != null && { confidenceThreshold }),
        ...(confidenceHighlightEnabled != null && { confidenceHighlightEnabled }),
        ...(openrouterFavorites != null && { openrouterFavorites }),
        ...(openrouterRecentlyUsed != null && { openrouterRecentlyUsed }),
        transcriptFontSize: transcriptFontSize ?? 13,
        translationFontSize: translationFontSize ?? 12,
        transcriptTextColor: transcriptTextColor ?? "#e4e4e7",
        translationTextColor: translationTextColor ?? "#fbbf24",
        aiResponseTextColor: aiResponseTextColor ?? "#d4d4d8",
        aiResponseFontSize: aiResponseFontSize ?? 12,
        aiResponseLineHeight: aiResponseLineHeight ?? 1.6,
        aiResponseHPad: aiResponseHPad ?? 0,
        aiResponseAlign: (aiResponseAlign as "left" | "center" | "right") ?? "left",
        overlayOpacity: overlayOpacity ?? DEFAULT_OVERLAY_OPACITY,
        overlayDock: overlayDock ?? null,
        overlayDockTransient: Array.isArray(overlayDockTransient)
          ? overlayDockTransient.filter((p): p is string => typeof p === "string")
          : [],
        launcherPlacement: sanitizePlacement(launcherPlacement),
        overlayPlacement: sanitizePlacement(overlayPlacement),
        launcherSetups: sanitizeSetups(launcherSetups),
        overlaySetups: sanitizeSetups(overlaySetups),
        contextScope: normalizeContextScope(contextScope),
        contextScopeSticky: contextScopeSticky ?? true,
        sttLanguage: sttLanguage ?? "en-US",
        showPostMeetingTranslation: showPostMeetingTranslation ?? true,
        ...(trayNotifications != null && { trayNotifications }),
        ...(trayAutoStart != null && { trayAutoStart }),
        ...(trayStartMinimized != null && { trayStartMinimized }),
        ...(trayAutoDetectMeeting != null && { trayAutoDetectMeeting }),
        ...(trayStealthEnabled != null && { trayStealthEnabled }),
        ...(stealthMode != null && { stealthMode }),
        ...(typeof keepOnTop === "boolean" && { keepOnTop }),
        meetingDetection,
        themAudioSource,
        proxy,
        modelIdleMinutes,
        modelPickerPrefs,
      }));

      // Post-load: ensure local providers have a local_model_id so footer/backend use the right model
      if (resolvedMeetingConfig) {
        const amp = activeModelPerEngine ?? {};
        const defaultModels: Record<string, string> = {
          sherpa_onnx: "streaming-zipformer-en-20M",
          ort_streaming: "zipformer-en-20M",
          parakeet_tdt: "parakeet-tdt-0.6b-v3-int8",
        };
        const localProviders = ["sherpa_onnx", "ort_streaming", "parakeet_tdt", "whisper_cpp"];
        let needsPersist = false;
        for (const party of ["you", "them"] as const) {
          const p = resolvedMeetingConfig[party];
          if (localProviders.includes(p.stt_provider) && !p.local_model_id) {
            resolvedMeetingConfig[party] = {
              ...p,
              local_model_id: amp[p.stt_provider] ?? defaultModels[p.stt_provider] ?? undefined,
            };
            needsPersist = true;
          }
        }
        if (needsPersist) {
          set({ meetingAudioConfig: resolvedMeetingConfig });
          persistValue("meetingAudioConfig", resolvedMeetingConfig);
        }
      }

      // Set up cross-window sync: when another window changes the store,
      // update this window's Zustand state automatically.
      store.onKeyChange<MeetingAudioConfig>("meetingAudioConfig", (val) => {
        if (val != null) set({ meetingAudioConfig: val });
      });
      store.onKeyChange<string>("activeWhisperModel", (val) => {
        if (val !== undefined) set({ activeWhisperModel: val ?? null });
      });
      store.onKeyChange<Record<string, string>>("activeModelPerEngine", (val) => {
        if (val != null) set({ activeModelPerEngine: val });
      });
      store.onKeyChange<DeepgramConfig>("deepgramConfig", (val) => {
        if (val != null) set({ deepgramConfig: withDerivedDiarize({ ...DEFAULT_DEEPGRAM_CONFIG, ...val }, get().speakers) });
      });
      store.onKeyChange<unknown>("speakers", (val) => {
        const next = readSpeakers(val);
        if (next) set((s) => ({ speakers: next, deepgramConfig: withDerivedDiarize(s.deepgramConfig, next) }));
      });
      store.onKeyChange<unknown>("uiLanguage", (val) => {
        // The language chosen in one window reaches the others at once, no restart.
        const next = normalizeUiLanguage(val);
        set({ uiLanguage: next });
        setLanguage(next);
      });
      store.onKeyChange<unknown>("vocabularyMerged", (val) => {
        if (val === true) set({ vocabularyMerged: true });
      });
      // The notice written by the window that moved the keyterms (and its dismissal) reaches the others.
      store.onKeyChange<unknown>("vocabularyOverflow", (val) => set({ vocabularyOverflow: cleanStringList(val) }));
      store.onKeyChange<unknown>("vocabularyMoved", (val) => set({ vocabularyMoved: cleanCount(val) }));
      store.onKeyChange<STTProviderType>("sttProvider", (val) => {
        if (val != null) set({ sttProvider: val });
      });
      store.onKeyChange<string>("sttLanguage", (val) => {
        if (val != null) set({ sttLanguage: val });
      });
      store.onKeyChange<LLMProviderType>("llmProvider", (val) => {
        if (val != null) set({ llmProvider: val });
      });
      store.onKeyChange<string>("llmModel", (val) => {
        if (val != null) set({ llmModel: val });
      });
      store.onKeyChange<Partial<Record<string, Partial<ClaudeCliConfig>>>>("cliAgentConfigs", (val) => {
        if (val != null) set({ cliAgentConfigs: mergeAgentConfigs(val) });
      });
      store.onKeyChange<unknown>("cliAgentModels", (val) => {
        const models = cleanAgentModels(val);
        if (Object.keys(models).length > 0) set({ cliAgentModels: models });
      });
      store.onKeyChange<Record<string, boolean>>("cliFallbackPinned", (val) => {
        if (val != null) set({ cliFallbackPinned: val });
      });
      store.onKeyChange<Record<string, string>>("lastModelByProvider", (val) => {
        if (val != null) set({ lastModelByProvider: val });
      });
      store.onKeyChange<Record<string, ThinkingSetting>>("llmThinking", (val) => {
        set({ llmThinking: normalizeThinkingMap(val) });
      });
      store.onKeyChange<Record<string, string>>("llmExtraRequestJson", (val) => {
        set({ llmExtraRequestJson: normalizeExtraJsonMap(val) });
      });
      // The launcher window runs the automatic summary, title and export: it follows the
      // settings the overlay window saves.
      store.onKeyChange<boolean>("autoSummary", (val) => {
        if (val != null) set({ autoSummary: val });
      });
      store.onKeyChange<boolean>("aiTitles", (val) => {
        if (val != null) set({ aiTitles: val });
      });
      store.onKeyChange<unknown>("retention", (val) => {
        if (val != null) set({ retention: normalizeRetention(val) });
      });
      store.onKeyChange<unknown>("autoExport", (val) => {
        if (val != null) set((s) => ({ autoExport: { ...normalizeAutoExport(val), folder: s.autoExport.folder } }));
      });
      store.onKeyChange<ContextStrategy>("contextStrategy", (val) => {
        if (val != null) set({ contextStrategy: val });
      });
      store.onKeyChange<WhisperDualPassConfig>("whisperDualPass", (val) => {
        if (val != null) set({ whisperDualPass: val });
      });
      store.onKeyChange<ContextScopeSetting>("contextScope", (val) => {
        if (val != null) set({ contextScope: normalizeContextScope(val) });
      });
      store.onKeyChange<boolean>("contextScopeSticky", (val) => {
        if (val != null) set({ contextScopeSticky: val });
      });
      // The theme chosen in one window reaches the others at once (the meeting window stays mounted).
      store.onKeyChange<ThemeMode>("theme", (val) => {
        if (val === "dark" || val === "light" || val === "system") set({ theme: val });
      });
      store.onKeyChange<number>("overlayOpacity", (val) => {
        if (val != null) set({ overlayOpacity: val });
      });
      // The overlay window writes the layout; the launcher (demo mode) only reads it.
      store.onKeyChange<unknown>("overlayDock", (val) => {
        set({ overlayDock: val ?? null });
      });
      // Window places: the other window clears them in "Reset window positions"; this one must hear it
      // (a null included), or its next save writes its old list back.
      store.onKeyChange<unknown>("launcherSetups", (val) => set({ launcherSetups: sanitizeSetups(val) }));
      store.onKeyChange<unknown>("overlaySetups", (val) => set({ overlaySetups: sanitizeSetups(val) }));
      store.onKeyChange<unknown>("launcherPlacement", (val) => set({ launcherPlacement: sanitizePlacement(val) }));
      store.onKeyChange<unknown>("overlayPlacement", (val) => set({ overlayPlacement: sanitizePlacement(val) }));
      store.onKeyChange<string>("customLlmBaseUrl", (val) => {
        if (val != null) set({ customLlmBaseUrl: val });
      });
      store.onKeyChange<CustomLlmAuthType>("customLlmAuthType", (val) => {
        if (val != null) set({ customLlmAuthType: val });
      });
      store.onKeyChange<unknown>("hotkeys", (val) => {
        if (val != null) set({ hotkeys: sanitizeHotkeys(val) });
      });
      store.onKeyChange<boolean>("stealthMode", (val) => {
        if (val != null) set({ stealthMode: val });
      });
      store.onKeyChange<string>("stealthShortcut", (val) => {
        if (val != null) set({ stealthShortcut: normalizeGlobalKey(val, DEFAULT_STEALTH_SHORTCUT) });
      });
      store.onKeyChange<boolean>("keepOnTop", (val) => {
        if (typeof val === "boolean") set({ keepOnTop: val });
      });
      store.onKeyChange<unknown>("globalShortcutsOff", (val) => {
        if (Array.isArray(val)) set({ globalShortcutsOff: normalizeGlobalOff(val) });
      });
      store.onKeyChange<unknown>("globalShortcutsOn", (val) => {
        if (Array.isArray(val)) set({ globalShortcutsOn: normalizeGlobalOn(val) });
      });
      // The engine for voice notes, chosen in another window: the key must use it. Null is a choice.
      store.onKeyChange<unknown>("voiceNoteEngine", (val) => set({ voiceNoteEngine: readVoiceNoteEngine(val) }));
      store.onKeyChange<unknown>("appShortcuts", (val) => {
        if (val != null) set({ appShortcuts: normalizeAppShortcuts(val) });
      });
      store.onKeyChange<string>("assistShortcut", (val) => {
        if (val != null) set({ assistShortcut: normalizeGlobalKey(val, DEFAULT_ASSIST_SHORTCUT) });
      });
      store.onKeyChange<string>("captureShortcut", (val) => {
        if (val != null) set({ captureShortcut: normalizeGlobalKey(val, DEFAULT_CAPTURE_SHORTCUT) });
      });
      store.onKeyChange<MeetingDetectionConfig>("meetingDetection", (val) => {
        if (val != null) set({ meetingDetection: normalizeMeetingDetection(val) });
      });
      store.onKeyChange<number>("modelIdleMinutes", (val) => {
        if (val != null) set({ modelIdleMinutes: normalizeIdleMinutes(val) });
      });
      store.onKeyChange<unknown>("modelPickerPrefs", (val) => {
        if (val != null) set({ modelPickerPrefs: normalizePickerPrefs(val) });
      });
      store.onKeyChange<unknown>("themAudioSource", (val) => {
        if (val != null) set({ themAudioSource: normalizeThemAudioSource(val) });
      });
      store.onKeyChange<ProxyConfig>("proxy", (val) => {
        if (val != null) set({ proxy: normalizeProxy(val) });
      });

      // The backend detector stays idle until it has the saved settings.
      pushMeetingDetection(meetingDetection);
      pushThemAudioSource(themAudioSource, true);
      // Every window pushes it too, so a late-opening window never leaves the backend on an older one.
      void pushProxy(proxy).then((error) => {
        if (error) set({ proxyError: error });
      });
      pushModelIdleMinutes(modelIdleMinutes);

      // A saved choice is applied to the windows (every window asks; the backend leaves a window that is
      // already right alone). Never set means the windows are built the way that default wants.
      if (typeof keepOnTop === "boolean") pushKeepOnTop(keepOnTop);

      // The backend already restored it natively at startup; this re-applies it
      // and, if the windows can't be hidden, shows the setting as off.
      if (stealthMode) {
        import("../lib/ipc").then(({ setStealthMode: applyStealthMode }) =>
          applyStealthMode(true).catch((e) => {
            console.warn("[configStore] Failed to restore stealth mode:", e);
            set({ stealthMode: false });
          }),
        );
      }

      // Sync persisted STT language to Rust backend on startup.
      const loadedSttLanguage = sttLanguage ?? "en-US";
      import("../lib/ipc").then(({ setSTTLanguage: setBackendSTTLanguage }) =>
        setBackendSTTLanguage(loadedSttLanguage)
          .catch((e) => console.warn("[configStore] Failed to sync STT language on load:", e))
      );

      // Sync persisted dual-pass config to Rust backend on startup.
      // The Rust side starts with DualPassConfig::default(); this pushes saved values.
      const loadedDualPass = whisperDualPass ?? { shortChunkSecs: 1.0, longChunkSecs: 3.0, pauseSecs: 1.5 };
      import("../lib/ipc").then(({ updateWhisperDualPassConfig }) =>
        updateWhisperDualPassConfig(
          loadedDualPass.shortChunkSecs,
          loadedDualPass.longChunkSecs,
          loadedDualPass.pauseSecs,
        ).catch((e) => console.warn("[configStore] Failed to sync dual-pass config on load:", e))
      );

      // Sync persisted Deepgram config to Rust backend on startup.
      const loadedDgConfig = effectiveDeepgram;
      import("../lib/ipc").then(({ updateDeepgramConfig }) =>
        updateDeepgramConfig(loadedDgConfig)
          .catch((e) => console.warn("[configStore] Failed to sync Deepgram config on load:", e))
      );

      // The language of NexQ's own screens.
      setLanguage(uiLanguage);

      // One vocabulary: the Deepgram keyterms move into the global list, once (retried next load if it fails).
      // It also runs when the marker is set but keyterms are in the config again (nothing is stranded).
      if (!vocabularyMergedSaved || cleanStringList(effectiveDeepgram.keyterms).length > 0) void moveKeytermsToVocabulary();

      // Sync persisted Groq config to Rust backend on startup.
      const loadedGroqConfig = groqConfig ?? DEFAULT_GROQ_CONFIG;
      import("../lib/ipc").then(({ updateGroqConfig }) =>
        updateGroqConfig(loadedGroqConfig)
          .catch((e) => console.warn("[configStore] Failed to sync Groq config on load:", e))
      );

      // Sync persisted pause threshold to Rust backend on startup.
      const loadedPauseThreshold = pauseThresholdMs ?? 3000;
      import("../lib/ipc").then(({ setPauseThreshold }) =>
        setPauseThreshold(loadedPauseThreshold)
          .catch((e) => console.warn("[configStore] Failed to sync pause threshold on load:", e))
      );

      // Sync echo cancellation to the backend (it starts on).
      import("../lib/ipc").then(({ setEchoCancellation }) =>
        setEchoCancellation(echoCancellation ?? true)
          .catch((e) => console.warn("[configStore] Failed to sync echo cancellation on load:", e))
      );

      // Tell the backend whether speakers are on (it runs the voice model for a side whose engine can't do it).
      pushLocalDiarization({
        speakers,
        meetingAudioConfig: resolvedMeetingConfig,
        sttProvider: get().sttProvider,
        deepgramConfig: effectiveDeepgram,
      });

      import("../lib/ipc").then(({ getSpeakerModelStatus }) =>
        getSpeakerModelStatus()
          .then((status) => set({ speakerModelReady: status.downloaded }))
          .catch(() => {})
      );

      // Sync every CLI agent's config to the backend (it starts with the
      // defaults and keeps the config in memory only).
      for (const { id } of CLI_AGENTS) pushCliAgentConfig(id, cliAgentConfigs[id]);
      // ...and the saved model catalogs, so effort is clamped even before (or
      // without) this start's probe. A fresher probe answer always wins.
      for (const { id } of CLI_AGENTS) {
        const saved = cliAgentModels[id];
        if (!saved || saved.length === 0) continue;
        import("../lib/ipc").then(({ seedCliAgentModels }) =>
          seedCliAgentModels(id, saved).catch((e) =>
            console.warn(`[configStore] Failed to seed the ${id} model list:`, e),
          ),
        );
      }

      // Sync persisted LLM provider + model to Rust backend on startup.
      // The Rust side starts with Ollama as default; this pushes the user's saved provider.
      // A CLI agent ignores the model; its slot carries its Fast model.
      const loadedLLMProvider = llmProvider ?? "ollama";
      const loadedLLMModel = isCliAgent(loadedLLMProvider)
        ? cliSlotModel(cliAgentConfigs[loadedLLMProvider], cliAgentModels[loadedLLMProvider], loadedLLMProvider)
        : (llmModel ?? "");
      if (loadedLLMProvider) {
        import("../lib/ipc").then(async ({ setLLMProvider: ipcSetLLM, setActiveModel: ipcSetModel }) => {
          try {
            await ipcSetLLM(await storedProviderConfig(loadedLLMProvider));
            if (loadedLLMModel) {
              await ipcSetModel(loadedLLMProvider, loadedLLMModel);
            }
            console.log(`[configStore] LLM synced to backend: ${loadedLLMProvider} / ${loadedLLMModel}`);
          } catch (e) {
            console.warn("[configStore] Failed to sync LLM to backend:", e);
          }
        });
      }

      // The export folder is kept by the backend; a folder an older build saved in config.json is never
      // used (the backend only reports that one exists, so the settings can ask for a new pick).
      void useConfigStore.getState().refreshExportFolder();

      console.log("[configStore] Config loaded from store (with cross-window sync)");
    } catch (err) {
      console.error("[configStore] Failed to load config:", err);
      set({ _loaded: true });
    }
  },
}));
