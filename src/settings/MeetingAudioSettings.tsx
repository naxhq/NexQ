// Settings > Audio & Devices: what NexQ hears on each side of a meeting and which engine writes it down.
// Two panels, You (left) and Them (right), then Speakers, recording, echo cancellation and the levels.

import { useEffect, useState, useCallback, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { freshInstallAudioConfig } from "../lib/freshInstall";
import { skipYouStt } from "../lib/audioMode";
import {
  AUTO_STT_LANGUAGE,
  SAME_AS_SHARED_LANGUAGE,
  STT_LANGUAGES,
  sideLanguage,
  type SideLanguageHint,
} from "../lib/sttLanguages";
import { sideLanguageProblems, updatePartyConfig } from "../lib/sideLanguage";
import {
  listAudioDevices,
  setRecordingEnabled,
  hasApiKey,
  listLocalSTTEngines,
  startDeviceMonitor,
  stopDeviceMonitor,
  type DevicePeakLevel,
} from "../lib/ipc";
import { hasSttCredential } from "../lib/whisperApi";
import { showToast } from "../stores/toastStore";
import type {
  AudioDeviceList,
  LocalSTTEngineInfo,
  MeetingAudioConfig,
  PartyAudioConfig,
  STTProviderType,
} from "../lib/types";
import { STT_GROUPS, sttGroup, sttGroupMenuLabel, type SttGroupId } from "../lib/sttGroups";
import { useSttSetupIssues } from "../hooks/useSttSetupIssues";
import { sttSetupBlockMessage, sttSetupShort, type SttSetupIssue } from "../lib/sttSetup";
import { whisperLiveNote } from "../lib/whisperLive";
import { useT } from "../i18n";
import { HelpTip, IconButton, Select, SettingRow, Switch, Tooltip, type SelectOption } from "../ui";
import {
  Mic,
  Volume2,
  RefreshCw,
  Monitor,
  Globe,
  HardDrive,
  Cloud,
  Zap,
  ChevronDown,
  CheckCircle,
  AlertTriangle,
  Cpu,
  Info,
} from "lucide-react";
import { BUILT_IN_PRESETS, type MeetingPreset, applyPreset } from "./presets";
import { SpeakersCard } from "./SpeakersCard";
import { ThemListenTo } from "./ThemListenTo";

// STT provider options (whisper_cpp is a live engine: voice-activity detection plus fast passes)
const STT_OPTIONS: {
  value: STTProviderType;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
  requiresKey: boolean;
  inputOnly?: boolean;
  requiresDownload?: string;
}[] = [
  {
    value: "web_speech",
    label: "Web Speech",
    shortLabel: "Web Speech",
    icon: <Globe className="h-3.5 w-3.5" />,
    requiresKey: false,
    inputOnly: true,
  },
  {
    value: "windows_native",
    label: "Windows Speech",
    shortLabel: "Windows Speech",
    icon: <Monitor className="h-3.5 w-3.5" />,
    requiresKey: false,
    inputOnly: true,
  },
  {
    value: "sherpa_onnx",
    label: "Sherpa-ONNX",
    shortLabel: "Sherpa-ONNX",
    icon: <HardDrive className="h-3.5 w-3.5" />,
    requiresKey: false,
    requiresDownload: "sherpa_onnx",
  },
  {
    value: "ort_streaming",
    label: "ORT Streaming",
    shortLabel: "ORT",
    icon: <Zap className="h-3.5 w-3.5" />,
    requiresKey: false,
    requiresDownload: "ort_streaming",
  },
  {
    value: "parakeet_tdt",
    label: "Parakeet TDT (Best Local)",
    shortLabel: "Parakeet",
    icon: <Cpu className="h-3.5 w-3.5" />,
    requiresKey: false,
    requiresDownload: "parakeet_tdt",
  },
  {
    value: "whisper_cpp",
    label: "Whisper.cpp",
    shortLabel: "Whisper.cpp",
    icon: <HardDrive className="h-3.5 w-3.5" />,
    requiresKey: false,
    requiresDownload: "whisper_cpp",
  },
  {
    value: "deepgram",
    label: "Deepgram",
    shortLabel: "Deepgram",
    icon: <Cloud className="h-3.5 w-3.5" />,
    requiresKey: true,
  },
  {
    value: "whisper_api",
    label: "Whisper API",
    shortLabel: "Whisper API",
    icon: <Cloud className="h-3.5 w-3.5" />,
    requiresKey: true,
  },
  {
    value: "azure_speech",
    label: "Azure Speech",
    shortLabel: "Azure",
    icon: <Cloud className="h-3.5 w-3.5" />,
    requiresKey: true,
  },
  {
    value: "azure_mai_streaming",
    label: "Azure MAI Streaming",
    shortLabel: "Azure MAI Streaming",
    icon: <Cloud className="h-3.5 w-3.5" />,
    requiresKey: true,
  },
  {
    value: "groq_whisper",
    label: "Groq Whisper",
    shortLabel: "Groq",
    icon: <Zap className="h-3.5 w-3.5" />,
    requiresKey: true,
  },
  {
    value: "cartesia",
    label: "Cartesia",
    shortLabel: "Cartesia",
    icon: <Cloud className="h-3.5 w-3.5" />,
    requiresKey: true,
  },
];

/** Green stays on this computer, blue goes online. */
const groupColor = (id: SttGroupId) => (id === "device" ? "text-emerald-500" : "text-blue-500");

function GroupIcon({ id }: { id: SttGroupId }) {
  const Icon = id === "device" ? HardDrive : id === "builtin" ? Globe : Cloud;
  return <Icon className={`h-2.5 w-2.5 ${groupColor(id)}`} />;
}

// ── Web Speech / Windows Speech mutual exclusion ──
// These providers capture from the OS default mic via a single SpeechRecognition instance.
// Only one can be active across both parties at any time.
const EXCLUSIVE_PROVIDERS: STTProviderType[] = ["web_speech", "windows_native"];

const EXCLUSIVE_FALLBACK_ORDER: STTProviderType[] = [
  "deepgram", "groq_whisper", "whisper_api", "azure_speech", "azure_mai_streaming", "cartesia",
  "sherpa_onnx", "ort_streaming", "parakeet_tdt",
];


function isExclusiveProvider(provider: string): boolean {
  return EXCLUSIVE_PROVIDERS.includes(provider as STTProviderType);
}

// ── Party color config — must use full Tailwind class strings (no interpolation) ──
const PARTY_CONFIG = {
  you: {
    iconColor: "text-sky-400",
    iconBg: "bg-sky-500/10",
    border: "border-sky-500/20",
    headerGrad: "from-sky-500/10",
    dot: "bg-sky-400",
    ping: "bg-sky-400",
  },
  them: {
    iconColor: "text-amber-400",
    iconBg: "bg-amber-500/10",
    border: "border-amber-500/20",
    headerGrad: "from-amber-500/10",
    dot: "bg-amber-400",
    ping: "bg-amber-400",
  },
} as const;

const DEFAULT_DEVICE = "default";

export function MeetingAudioSettings() {
  const t = useT("audio");
  const {
    meetingAudioConfig,
    setMeetingAudioConfig,
    micDeviceId,
    systemDeviceId,
    recordingEnabled,
  } = useConfigStore();
  const echoCancellation = useConfigStore((s) => s.echoCancellation);
  const setEchoCancellation = useConfigStore((s) => s.setEchoCancellation);
  const sttLanguage = useConfigStore((s) => s.sttLanguage);
  const setSTTLanguage = useConfigStore((s) => s.setSTTLanguage);

  const [devices, setDevices] = useState<AudioDeviceList>({
    inputs: [],
    outputs: [],
  });
  const [loadingDevices, setLoadingDevices] = useState(true);
  const [apiKeyStatus, setApiKeyStatus] = useState<Record<string, boolean>>({});
  const [localEngines, setLocalEngines] = useState<LocalSTTEngineInfo[]>([]);
  const activeWhisperModel = useConfigStore((s) => s.activeWhisperModel);
  const setupIssues = useSttSetupIssues();
  const activeParakeetModel = useConfigStore((s) => s.activeModelPerEngine.parakeet_tdt);
  const activeOrtStreamingModel = useConfigStore((s) => s.activeModelPerEngine.ort_streaming);
  const deepgramModel = useConfigStore((s) => s.deepgramConfig.model);
  const inPerson = useMeetingStore((s) => skipYouStt(s.audioMode));

  const [deviceLevels, setDeviceLevels] = useState<Record<string, number>>({});
  const [devicePeaks, setDevicePeaks] = useState<Record<string, number>>({});

  const configLoaded = useConfigStore((s) => s._loaded);
  // Shown until the saved config is read: the same local default a fresh install gets, never persisted by this render.
  const config: MeetingAudioConfig = meetingAudioConfig ?? freshInstallAudioConfig({ micDeviceId, systemDeviceId, recordingEnabled });

  const autoModels = { deepgram: deepgramModel, whisperCpp: activeWhisperModel, parakeet: activeParakeetModel, ortStreaming: activeOrtStreamingModel };
  // Each side is judged by its own language: its pick, else the shared one.
  const youLanguage = sideLanguage(config.you, sttLanguage);
  const themLanguage = sideLanguage(config.them, sttLanguage);
  const youName = t("party.you");
  const themName = t("party.them");
  const roomName = t("party.room");
  const themLabel = inPerson ? roomName : themName;
  const sharedLanguageLabel = STT_LANGUAGES.find((l) => l.value === sttLanguage)?.label ?? sttLanguage;
  const sideProblems = (party: PartyAudioConfig, language: string, label: string) =>
    sideLanguageProblems(party, language, autoModels, label);
  // In an in-person meeting only the room microphone ("Them") is transcribed.
  const youProblems = inPerson ? { auto: null, hint: null } : sideProblems(config.you, youLanguage, youName);
  const themProblems = sideProblems(config.them, themLanguage, themLabel);
  const youAutoProblem = youProblems.auto;
  const themAutoProblem = themProblems.auto;
  const unsupportedAutoChannels = [
    youAutoProblem && youName,
    themAutoProblem && themLabel,
  ].filter(Boolean) as string[];

  // Until the saved config is read the controls below show a placeholder: an edit now would be saved over
  // what is on disk, so they stay disabled (see updateParty).
  const controlsDisabled = !configLoaded;

  // Only once the saved config has been read, and only if there is truly none: opening settings before the
  // load finished would otherwise save the placeholder over what is on disk.
  useEffect(() => {
    if (configLoaded && !meetingAudioConfig) {
      setMeetingAudioConfig(config);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configLoaded]);

  useEffect(() => {
    loadDevices();
    checkApiKeys();
    loadLocalEngines();
  }, []);

  // Device monitor: runs for the entire component lifetime, independent of recording state.
  // During recording, audio_level events supplement this with selected-source PCM levels.
  useEffect(() => {
    startDeviceMonitor().catch(() => {});

    const unlistenPromise = listen<DevicePeakLevel[]>("device_levels", (event) => {
      setDeviceLevels((prev) => {
        const next = { ...prev };
        for (const { device_id, level } of event.payload) {
          next[device_id] = level;
        }
        return next;
      });
      // Track peak per device with slow decay (used for peak markers on bars)
      setDevicePeaks((prev) => {
        const next = { ...prev };
        for (const { device_id, level } of event.payload) {
          const cur = next[device_id] ?? 0;
          next[device_id] = level > cur ? level : cur * 0.95;
        }
        return next;
      });
    });

    return () => {
      stopDeviceMonitor().catch(() => {});
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  async function loadDevices() {
    setLoadingDevices(true);
    try {
      const deviceList = await listAudioDevices();
      setDevices(deviceList);
    } catch (err) {
      console.error("Failed to load audio devices:", err);
    } finally {
      setLoadingDevices(false);
    }
  }

  async function checkApiKeys() {
    const providers = ["deepgram", "whisper_api", "azure_speech", "azure_mai_streaming", "groq_whisper", "cartesia"];
    const status: Record<string, boolean> = {};
    for (const p of providers) {
      try {
        status[p] = await hasSttCredential(p);
        if (p === "azure_mai_streaming" && status[p]) {
          status[p] = await hasApiKey("azure_mai_streaming_region");
        }
      } catch {
        status[p] = false;
      }
    }
    setApiKeyStatus(status);
  }

  async function loadLocalEngines() {
    try {
      const data = await listLocalSTTEngines();
      setLocalEngines(data);
    } catch (err) {
      console.error("Failed to load local STT engines:", err);
    }
  }

  const updateParty = useCallback(
    (party: "you" | "them", updates: Partial<PartyAudioConfig>) => {
      // Shared with the meeting overlay's language picker.
      setMeetingAudioConfig(updatePartyConfig(config, party, updates));
    },
    [config, setMeetingAudioConfig]
  );

  async function handleRecordingToggle(enabled: boolean) {
    const newConfig = { ...config, recording_enabled: enabled };
    setMeetingAudioConfig(newConfig);
    try {
      await setRecordingEnabled(enabled);
      showToast(enabled ? t("record.on") : t("record.off"), "success");
    } catch (err) {
      console.error("Failed to set recording:", err);
      showToast(t("record.failed"), "error");
    }
  }

  function handlePresetSelect(preset: MeetingPreset) {
    const allDevices = [...devices.inputs, ...devices.outputs];
    const resolved = applyPreset(preset, allDevices);
    // A preset picks devices and providers; the languages people chose stay.
    for (const side of ["you", "them"] as const) {
      const language = config[side].language;
      if (language) resolved[side] = { ...resolved[side], language };
    }
    setMeetingAudioConfig(resolved);
    showToast(t("presets.applied", { name: t(`presets.${preset.id}.name`, { defaultValue: preset.label ?? preset.name }) }), "success");
  }

  // "You": one control for the source (a microphone, or an output a virtual cable plays on).
  const youOptions: SelectOption[] = [
    { value: `in:${DEFAULT_DEVICE}`, label: loadingDevices ? t("device.loading") : t("device.defaultMic") },
    ...devices.inputs.map((d) => ({
      value: `in:${d.id}`,
      label: d.is_default ? `${d.name} (${t("device.defaultMark")})` : d.name,
      description: t("device.microphone"),
    })),
    ...devices.outputs.map((d) => ({
      value: `out:${d.id}`,
      label: d.is_default ? `${d.name} (${t("device.defaultMark")})` : d.name,
      description: t("device.output"),
    })),
  ];
  const youValue = `${config.you.is_input_device ? "in" : "out"}:${config.you.device_id}`;
  if (!youOptions.some((o) => o.value === youValue)) {
    youOptions.push({ value: youValue, label: t("device.notConnected", { name: config.you.device_id }) });
  }
  const youDeviceRow = (
    <SettingRow
      label={t("party.source")}
      layout="stacked"
      help={{ body: t("party.sourceHelpYou"), defaultValue: t("device.defaultMic") }}
    >
      <Select
        label={t("party.sourceLabel", { side: youName })}
        value={youValue}
        disabled={loadingDevices || controlsDisabled}
        onChange={(value) => {
          const [kind, ...rest] = value.split(":");
          updateParty("you", { device_id: rest.join(":"), is_input_device: kind === "in" });
        }}
        options={youOptions}
        className="w-full"
      />
    </SettingRow>
  );

  return (
    <div className="flex flex-col gap-4">
      <p className="ui-meta text-muted-foreground">{t("intro")}</p>

      {/* ── Quick Presets ── */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/20 bg-card/40 px-4 py-2.5">
        <div role="group" aria-label={t("presets.label")} className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-2">
          <span className="mr-1 shrink-0 text-meta font-semibold uppercase tracking-wider text-muted-foreground/60">
            {t("presets.label")}
          </span>
          {BUILT_IN_PRESETS.map((preset) => (
            <Tooltip key={preset.name} content={t(`presets.${preset.id}.description`, { defaultValue: preset.description })}>
              <button
                type="button"
                onClick={() => handlePresetSelect(preset)}
                disabled={controlsDisabled}
                aria-pressed={config.preset_name === preset.name}
                className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium transition-all duration-150 active:scale-95 disabled:cursor-default disabled:opacity-50 disabled:active:scale-100 ${
                  config.preset_name === preset.name
                    ? "border-primary/50 bg-primary/10 text-primary shadow-sm shadow-primary/10"
                    : "border-border/30 text-muted-foreground/70 hover:border-border/60 hover:bg-accent/40 hover:text-foreground"
                }`}
              >
                {t(`presets.${preset.id}.name`, { defaultValue: preset.label ?? preset.name })}
                {preset.badge && (
                  <span className="ml-1.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-meta font-medium text-primary">
                    {t(`presets.${preset.id}.badge`, { defaultValue: preset.badge })}
                  </span>
                )}
              </button>
            </Tooltip>
          ))}
        </div>
        <div data-help-row className="flex shrink-0 items-center gap-1">
          <span className="ui-meta font-semibold uppercase tracking-wider text-muted-foreground/60">{t("language.label")}</span>
          <Select
            label={t("language.label")}
            value={sttLanguage}
            onChange={(value) => setSTTLanguage(value)}
            options={STT_LANGUAGES.map((l) => ({ value: l.value, label: l.label }))}
            describedBy={sttLanguage === AUTO_STT_LANGUAGE ? "audio-stt-auto-description" : undefined}
            className="min-w-[10rem]"
          />
          <HelpTip label={t("language.label")} body={t("language.help")} defaultValue={t("language.default")} />
        </div>
      </div>

      {sttLanguage === AUTO_STT_LANGUAGE && (
        <p id="audio-stt-auto-description" className={`mb-3 text-xs ${unsupportedAutoChannels.length ? "text-warning" : "text-muted-foreground"}`}>
          {unsupportedAutoChannels.length
            ? t(unsupportedAutoChannels.length > 1 ? "language.autoWontWorkMany" : "language.autoWontWorkOne", {
                sides: unsupportedAutoChannels.join(` ${t("language.and")} `),
              })
            : (
                (!inPerson && youLanguage === AUTO_STT_LANGUAGE && config.you.stt_provider === "azure_mai_streaming") ||
                (themLanguage === AUTO_STT_LANGUAGE && config.them.stt_provider === "azure_mai_streaming")
              )
              ? t("language.autoMai")
              : t("language.autoSwitching")}
        </p>
      )}

      {/* ── Main two-panel: YOU | THEM ── */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-4">
        <PartyPanel
          label={youName}
          description={t("party.youDescription")}
          badge={t("party.youBadge")}
          role="you"
          icon={<Mic className="h-4 w-4" />}
          party={config.you}
          level={deviceLevels[config.you.device_id] ?? 0}
          peak={devicePeaks[config.you.device_id] ?? 0}
          deviceRow={youDeviceRow}
          apiKeyStatus={apiKeyStatus}
          activeWhisperModel={activeWhisperModel}
          localEngines={localEngines}
          otherPartyProvider={config.them.stt_provider}
          otherPartyLabel={themName}
          setupIssue={setupIssues.you}
          autoProblem={youAutoProblem}
          languageHint={youProblems.hint}
          // In-person meetings don't transcribe "You": there is nothing to set.
          showLanguage={!inPerson}
          sideName={youName}
          sharedLanguageLabel={sharedLanguageLabel}
          disabled={controlsDisabled}
          onChange={(updates) => updateParty("you", updates)}
        />
        <PartyPanel
          label={themName}
          labelSuffix={<span className="text-xs font-semibold uppercase tracking-wide text-purple-400">/&nbsp;{roomName}</span>}
          description={t("party.themDescription")}
          role="them"
          icon={<Volume2 className="h-4 w-4" />}
          party={config.them}
          level={deviceLevels[config.them.device_id] ?? 0}
          peak={devicePeaks[config.them.device_id] ?? 0}
          deviceRow={<ThemListenTo them={config.them} devices={devices} loadingDevices={loadingDevices} inPerson={inPerson} disabled={controlsDisabled} />}
          apiKeyStatus={apiKeyStatus}
          activeWhisperModel={activeWhisperModel}
          localEngines={localEngines}
          otherPartyProvider={config.you.stt_provider}
          otherPartyLabel={youName}
          setupIssue={setupIssues.them}
          autoProblem={themAutoProblem}
          languageHint={themProblems.hint}
          showLanguage
          sideName={themLabel}
          sharedLanguageLabel={sharedLanguageLabel}
          disabled={controlsDisabled}
          onChange={(updates) => updateParty("them", updates)}
        />
      </div>

      {/* ── Speakers: one card for Deepgram and this PC alike ── */}
      <SpeakersCard />

      {/* ── Recording Toggle ── */}
      <div className="rounded-xl border border-border/20 bg-card/40 px-4">
        <SettingRow
          label={t("record.label")}
          description={t("record.description")}
          help={{ body: t("record.help"), defaultValue: t("common:off") }}
        >
          <Switch
            checked={config.recording_enabled}
            onChange={(enabled) => void handleRecordingToggle(enabled)}
            aria-label={t("record.label")}
            disabled={controlsDisabled}
          />
        </SettingRow>
      </div>

      {/* ── Echo Cancellation — needs the other side's output as the reference ── */}
      {!config.them.is_input_device && (
        <div className="rounded-xl border border-border/20 bg-card/40 px-4">
          <SettingRow
            label={t("echo.label")}
            description={t("echo.description")}
            help={{ term: "echoCancellation", defaultValue: t("common:on") }}
          >
            <Switch checked={echoCancellation} onChange={setEchoCancellation} aria-label={t("echo.label")} />
          </SettingRow>
        </div>
      )}

      {/* ── Levels ── */}
      <div className="flex flex-col rounded-xl border border-border/20 bg-card/40 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <span className="text-xs font-semibold text-foreground">{t("levels.title")}</span>
            <div className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" aria-hidden="true" />
            <HelpTip label={t("levels.title")} body={t("levels.help")} />
          </div>
          <Tooltip content={t("levels.refreshHelp")}>
            <IconButton aria-label={t("levels.refresh")} onClick={loadDevices} disabled={loadingDevices}>
              <RefreshCw className={`h-3 w-3 ${loadingDevices ? "animate-spin" : ""}`} aria-hidden="true" />
            </IconButton>
          </Tooltip>
        </div>
        <div className="space-y-1.5">
          {devices.inputs.map((d) => (
            <DeviceLevelRow
              key={`in:${d.id}`}
              name={d.name}
              icon={<Mic className="h-3 w-3" />}
              level={deviceLevels[d.id] ?? 0}
              peak={devicePeaks[d.id] ?? 0}
              isSelected={d.id === config.you.device_id || d.id === config.them.device_id}
            />
          ))}
          {devices.outputs.map((d) => (
            <DeviceLevelRow
              key={`out:${d.id}`}
              name={d.name}
              icon={<Volume2 className="h-3 w-3" />}
              level={deviceLevels[d.id] ?? 0}
              peak={devicePeaks[d.id] ?? 0}
              isSelected={d.id === config.you.device_id || d.id === config.them.device_id}
            />
          ))}
        </div>
        <p className="mt-2 shrink-0 text-meta text-muted-foreground/60">{t("levels.note")}</p>
      </div>

      {/* ── Info Callout ── */}
      <div className="flex items-start gap-3 rounded-xl border border-border/20 bg-card/40 px-4 py-3">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden="true" />
        <p className="text-xs text-muted-foreground/70">
          <span className="font-medium text-foreground">{t("callout.title")}</span> {t("callout.body")}
        </p>
      </div>
    </div>
  );
}

// ── Party Panel Component ──

function PartyPanel({
  label,
  labelSuffix,
  description,
  badge,
  role,
  icon,
  party,
  level,
  peak,
  deviceRow,
  apiKeyStatus,
  activeWhisperModel,
  localEngines,
  otherPartyProvider,
  otherPartyLabel,
  setupIssue,
  autoProblem,
  languageHint,
  showLanguage,
  sideName,
  sharedLanguageLabel,
  disabled = false,
  onChange,
}: {
  label: string;
  labelSuffix?: React.ReactNode;
  description?: string;
  badge?: string;
  role: "you" | "them";
  icon: React.ReactNode;
  party: PartyAudioConfig;
  level: number;
  peak: number;
  /** The control for this side's source: a device list for You, "Listen to" for Them. */
  deviceRow: React.ReactNode;
  apiKeyStatus: Record<string, boolean>;
  activeWhisperModel: string | null;
  localEngines: LocalSTTEngineInfo[];
  otherPartyProvider: STTProviderType | null;
  otherPartyLabel: string;
  /** This side's saved engine cannot run: it is kept, and the meeting will not start on it. */
  setupIssue?: SttSetupIssue;
  /** Why Auto-detect won't work for this side, when it is selected. */
  autoProblem?: string | null;
  /** What to know about this side's provider and its language, when it isn't Auto-detect. */
  languageHint?: SideLanguageHint | null;
  /** Whether this side is transcribed, so its language can be set. */
  showLanguage?: boolean;
  /** "You", "Them" or "Room": names the language picker. */
  sideName: string;
  /** The shared transcription language's name, which the "Default" option stands for. */
  sharedLanguageLabel: string;
  /** The saved config is not read yet: nothing here may be changed. */
  disabled?: boolean;
  onChange: (updates: Partial<PartyAudioConfig>) => void;
}) {
  const t = useT("audio");
  const c = PARTY_CONFIG[role];

  // Amplify then sqrt for perceptual sensitivity — 2.5× gain makes typical peaks fill the bar
  const amplified = Math.min(level * 2.5, 1);
  const scaledLv = Math.sqrt(amplified);
  const isActive = level > 0.005;
  const barWidth = isActive ? Math.min(100, Math.round(scaledLv * 100)) : 0;

  function handleProviderChange(newProvider: STTProviderType) {
    const updates: Partial<PartyAudioConfig> = { stt_provider: newProvider };
    if (newProvider === "sherpa_onnx" || newProvider === "ort_streaming" || newProvider === "parakeet_tdt") {
      // Use per-engine active model, falling back to legacy activeWhisperModel
      const activeModelPerEngine = useConfigStore.getState().activeModelPerEngine;
      const DEFAULT_MODEL_PER_ENGINE: Record<string, string> = {
        sherpa_onnx: "streaming-zipformer-en-20M",
        ort_streaming: "zipformer-en-20M",
        parakeet_tdt: "parakeet-tdt-0.6b-v3-int8",
      };
      const engineModel = activeModelPerEngine[newProvider]
        ?? DEFAULT_MODEL_PER_ENGINE[newProvider]
        ?? activeWhisperModel;
      if (engineModel) updates.local_model_id = engineModel;
    } else {
      updates.local_model_id = newProvider === "whisper_cpp" ? activeWhisperModel ?? undefined : undefined;
    }
    // Dev log: provider change
    import("../stores/devLogStore").then(({ useDevLogStore }) => {
      useDevLogStore.getState().addEntry(
        "info", "config",
        `[${party.role === "You" ? "You" : "Them"}] Provider → ${newProvider}` +
        (updates.local_model_id ? ` (model: ${updates.local_model_id})` : "")
      );
    });
    onChange(updates);
  }

  const languageOptions: SelectOption[] = [
    { value: SAME_AS_SHARED_LANGUAGE, label: t("language.defaultOption", { language: sharedLanguageLabel }) },
    ...STT_LANGUAGES.map((l) => ({ value: l.value, label: l.label })),
  ];

  return (
    <div className={`flex flex-col rounded-xl border bg-card/40 ${c.border}`}>

      {/* ── Header ── */}
      <div className={`flex items-center gap-3 rounded-t-xl bg-gradient-to-r ${c.headerGrad} to-transparent border-b border-border/20 px-4 py-3`}>
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${c.iconBg}`}>
          <span className={c.iconColor}>{icon}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className={`text-xs font-semibold uppercase tracking-wide ${c.iconColor}`}>{label}</p>
            {labelSuffix}
          </div>
          <p className="mt-0.5 text-meta text-muted-foreground/60">{description ?? t("party.defaultDescription")}</p>
          {badge && (
            <span className="mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium bg-sky-500/10 text-sky-400 border border-sky-500/20">
              {badge}
            </span>
          )}
        </div>
        {/* Live activity indicator */}
        <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
          <span className="relative flex h-2 w-2">
            {isActive && (
              <span className={`absolute inline-flex h-full w-full animate-pulse rounded-full ${c.ping} opacity-40`} />
            )}
            <span className={`relative inline-flex h-2 w-2 rounded-full transition-colors duration-150 ${isActive ? c.dot : "bg-muted-foreground/20"}`} />
          </span>
          <span className="w-7 text-right text-meta tabular-nums font-medium text-muted-foreground/60">
            {barWidth}%
          </span>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="flex flex-col gap-2 p-4">

        {deviceRow}

        {/* Level bar — gradient zones */}
        <div className="relative h-3 overflow-hidden rounded-full bg-muted/20" aria-hidden="true">
          <div
            className="absolute inset-y-0 left-0 rounded-full audio-level-gradient audio-bar-spring"
            style={{ width: `${scaledLv * 100}%` }}
          />
          {peak > 0.005 && (
            <div
              className="absolute inset-y-0 w-[2px] rounded-full bg-foreground/50 transition-all duration-150"
              style={{ left: `${Math.sqrt(Math.min(peak * 2.5, 1)) * 100}%` }}
            />
          )}
        </div>

        {/* STT Provider */}
        <SettingRow label={t("party.stt")} layout="stacked" help={{ term: "stt", defaultValue: undefined }}>
          <ProviderSelect
            ariaLabel={t("party.sttLabel", { side: sideName })}
            value={party.stt_provider}
            isInput={party.is_input_device}
            apiKeyStatus={apiKeyStatus}
            localEngines={localEngines}
            otherPartyProvider={otherPartyProvider}
            otherPartyLabel={otherPartyLabel}
            disabled={disabled}
            onChange={handleProviderChange}
          />
        </SettingRow>

        {party.stt_provider === "whisper_cpp" && (
          <p data-testid={`whisper-live-note-${role}`} className="text-meta leading-relaxed text-muted-foreground/70">
            {whisperLiveNote()}
          </p>
        )}

        {setupIssue && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
            <p className="text-meta leading-relaxed text-amber-200/80">
              <span className="font-semibold text-amber-400">{sttSetupShort()}.</span>{" "}
              {setupIssue.short}. {sttSetupBlockMessage()}
              {setupIssue.reason === "model" ? ` ${t("party.sttProvidersTab")}` : "."}
            </p>
          </div>
        )}

        {/* Language for this side alone; empty follows the shared transcription language */}
        {showLanguage && (
          <SettingRow
            label={t("party.language")}
            layout="stacked"
            help={{ body: t("party.languageHelp"), defaultValue: t("party.languageDefault") }}
          >
            <Select
              label={t("party.languageLabel", { side: sideName })}
              value={party.language ?? SAME_AS_SHARED_LANGUAGE}
              onChange={(value) => onChange({ language: value || undefined })}
              disabled={disabled}
              options={languageOptions}
              className="w-full"
            />
          </SettingRow>
        )}

        {/* This side's provider can't handle its language well */}
        {languageHint && (
          languageHint.tone === "warning" ? (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
              <p className="text-meta leading-relaxed text-amber-200/80">{languageHint.text}</p>
            </div>
          ) : (
            <p className="text-meta leading-relaxed text-muted-foreground/70">{languageHint.text}</p>
          )
        )}

        {/* Auto-detect can't work with this side's provider or model */}
        {autoProblem && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
            <p className="text-meta leading-relaxed text-amber-200/80">{autoProblem}</p>
          </div>
        )}

        {/* Device + Provider mismatch warning */}
        {(party.stt_provider === "web_speech" || party.stt_provider === "windows_native") &&
          party.is_input_device &&
          party.device_id !== "default" && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
            <p className="text-meta leading-relaxed text-amber-200/80">
              <span className="font-semibold text-amber-400">{t("party.overrideTitle")}</span>{" "}
              {t("party.overrideBody", { engine: party.stt_provider === "web_speech" ? "Web Speech" : "Windows Speech" })}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Custom STT Provider Dropdown ──

function ProviderSelect({
  ariaLabel,
  value,
  isInput,
  apiKeyStatus,
  localEngines,
  otherPartyProvider,
  otherPartyLabel,
  disabled = false,
  onChange,
}: {
  ariaLabel: string;
  value: STTProviderType;
  isInput: boolean;
  apiKeyStatus: Record<string, boolean>;
  localEngines: LocalSTTEngineInfo[];
  otherPartyProvider: STTProviderType | null;
  otherPartyLabel: string;
  disabled?: boolean;
  onChange: (val: STTProviderType) => void;
}) {
  const t = useT("audio");
  const [open, setOpen] = useState(false);
  const [stealTarget, setStealTarget] = useState<STTProviderType | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setStealTarget(null);
      }
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  function isLocalEngineReady(engineId: string): boolean {
    if (localEngines.length === 0) return true; // Still loading — don't trigger fallback
    const eng = localEngines.find((e) => e.engine === engineId);
    if (!eng) return false;
    return eng.models.some((m) => !m.id.startsWith("binary-") && m.is_downloaded);
  }

  function isAvailable(opt: typeof STT_OPTIONS[0]): boolean {
    // Don't show providers that require downloads/keys even if currently selected
    if (opt.inputOnly && !isInput) return false;
    if (opt.requiresDownload) return isLocalEngineReady(opt.requiresDownload);
    // If API key status hasn't loaded yet, assume available to prevent false fallbacks
    if (opt.requiresKey) return apiKeyStatus[opt.value] ?? true;
    return true;
  }

  function isExclusiveLocked(opt: typeof STT_OPTIONS[0]): boolean {
    if (!isExclusiveProvider(opt.value)) return false;
    if (!otherPartyProvider) return false;
    return isExclusiveProvider(otherPartyProvider);
  }

  function findExclusiveFallback(): STTProviderType | null {
    for (const provider of EXCLUSIVE_FALLBACK_ORDER) {
      const opt = STT_OPTIONS.find(o => o.value === provider);
      if (opt && isAvailable(opt)) return provider;
    }
    return null;
  }

  function handleStealConfirm() {
    if (!stealTarget) return;
    const freshConfig = useConfigStore.getState().meetingAudioConfig;
    if (!freshConfig) return;

    const thisRole = freshConfig.you.stt_provider === otherPartyProvider ? "them" : "you";
    const otherRole = thisRole === "you" ? "them" : "you";
    const otherStillExclusive = isExclusiveProvider(freshConfig[otherRole].stt_provider);

    if (!otherStillExclusive) {
      onChange(stealTarget);
      setStealTarget(null);
      setOpen(false);
      return;
    }

    const fallback = findExclusiveFallback();
    if (!fallback) {
      showToast(t("provider.noFallback"), "error");
      setStealTarget(null);
      return;
    }

    const updatedConfig = { ...freshConfig };
    updatedConfig[thisRole] = {
      ...updatedConfig[thisRole],
      stt_provider: stealTarget,
      local_model_id: undefined,
    };
    updatedConfig[otherRole] = {
      ...updatedConfig[otherRole],
      stt_provider: fallback,
      local_model_id: undefined,
    };
    useConfigStore.getState().setMeetingAudioConfig(updatedConfig);

    const stealLabel = STT_OPTIONS.find(o => o.value === stealTarget)?.label ?? stealTarget;
    const fallbackLabel = STT_OPTIONS.find(o => o.value === fallback)?.label ?? fallback;
    showToast(
      t("provider.moved", {
        engine: stealLabel,
        side: thisRole === "you" ? t("party.you") : t("party.them"),
        other: otherRole === "you" ? t("party.you") : t("party.them"),
        fallback: fallbackLabel,
      }),
      "info"
    );

    setStealTarget(null);
    setOpen(false);
  }

  // A saved provider that cannot run now (its model was deleted, its key removed) is kept: the side
  // shows "needs setup" and the meeting does not start on it. Nothing here switches it to another
  // engine on its own, least of all an online one.

  const groups = STT_GROUPS.map((group) => ({
    ...group,
    options: STT_OPTIONS.filter((o) => sttGroup(o.value) === group.id && isAvailable(o)),
  })).filter((group) => group.options.length > 0);
  const hasAny = groups.length > 0;

  const current = STT_OPTIONS.find((o) => o.value === value);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        className={`flex w-full cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors disabled:cursor-default disabled:opacity-50 ${
          open
            ? "border-primary bg-background ring-1 ring-primary/20"
            : "border-border/50 bg-background hover:border-border"
        }`}
      >
        <span className="shrink-0 text-muted-foreground" aria-hidden="true">{current?.icon}</span>
        <span className="flex-1 truncate text-left font-medium">
          {current?.label ?? value}
        </span>
        <ChevronDown className={`h-3 w-3 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-border/50 bg-popover shadow-xl">
          {groups.map((group, i) => (
            <div key={group.id} className={i > 0 ? "border-t border-border/20" : ""}>
              <div className="flex items-center gap-1.5 border-b border-border/20 bg-muted/30 px-3 py-1.5">
                <GroupIcon id={group.id} />
                <span className="text-meta font-semibold uppercase tracking-wider text-muted-foreground">
                  {sttGroupMenuLabel(group.id)}
                </span>
              </div>
              {group.options.map((opt) => {
                const locked = isExclusiveLocked(opt);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      if (locked) {
                        setStealTarget(opt.value);
                      } else {
                        onChange(opt.value);
                        setOpen(false);
                      }
                    }}
                    className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2.5 text-xs transition-colors hover:bg-accent ${
                      locked ? "opacity-50 hover:opacity-70" : ""
                    } ${
                      value === opt.value ? "bg-primary/5 text-primary" : "text-foreground"
                    }`}
                  >
                    <span className={`shrink-0 ${value === opt.value ? "text-primary" : groupColor(group.id)}`} aria-hidden="true">
                      {opt.icon}
                    </span>
                    <span className="flex-1 text-left">
                      {opt.label}
                      {locked && (
                        <span className="block text-meta text-muted-foreground/50">{t("provider.inUse", { side: otherPartyLabel })}</span>
                      )}
                    </span>
                    {value === opt.value && !locked && (
                      <CheckCircle className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          ))}

          {!hasAny && (
            <p className="px-3 py-3 text-meta text-muted-foreground">{t("provider.none")}</p>
          )}

          {stealTarget && (
            <div className="border-t border-border/20 bg-amber-500/5 px-3 py-2.5">
              <p className="text-meta leading-relaxed text-amber-200/80 mb-2">
                <span className="font-semibold text-amber-400">
                  {STT_OPTIONS.find(o => o.value === stealTarget)?.label}
                </span>{" "}
                {t("provider.stealPrompt", {
                  fallback: (() => {
                    const fb = findExclusiveFallback();
                    return fb ? (STT_OPTIONS.find(o => o.value === fb)?.label ?? fb) : t("provider.noEngine");
                  })(),
                })}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleStealConfirm}
                  className="rounded-lg bg-amber-500/20 border border-amber-500/30 px-3 py-1 text-meta font-semibold text-amber-400 hover:bg-amber-500/30 cursor-pointer"
                >
                  {t("provider.switch")}
                </button>
                <button
                  type="button"
                  onClick={() => setStealTarget(null)}
                  className="rounded-lg bg-muted/30 px-3 py-1 text-meta font-medium text-muted-foreground hover:bg-muted/50 cursor-pointer"
                >
                  {t("provider.cancel")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Device Level Row ──

function DeviceLevelRow({
  name,
  icon,
  level,
  peak,
  isSelected,
}: {
  name: string;
  icon: React.ReactNode;
  level: number;
  peak: number;
  isSelected?: boolean;
}) {
  const amplified = Math.min(Math.max(level, 0) * 2.5, 1);
  const scaled = Math.sqrt(amplified);

  return (
    <div className="flex items-center gap-2">
      <span className={isSelected ? "text-primary" : "text-muted-foreground/60"} aria-hidden="true">{icon}</span>
      <span className={`w-28 truncate text-meta ${isSelected ? "font-medium text-foreground" : "text-muted-foreground/60"}`}>
        {name}
      </span>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-muted/20" aria-hidden="true">
        <div
          className="absolute inset-y-0 left-0 rounded-full audio-level-gradient audio-bar-spring"
          style={{ width: `${scaled * 100}%` }}
        />
        {peak > 0.005 && (
          <div
            className="absolute inset-y-0 w-[2px] rounded-full bg-foreground/30 transition-all duration-150"
            style={{ left: `${Math.sqrt(Math.min(peak * 2.5, 1)) * 100}%` }}
          />
        )}
      </div>
      <span className="w-7 text-right text-meta tabular-nums text-muted-foreground/70">
        {level > 0.005 ? `${Math.round(scaled * 100)}%` : "—"}
      </span>
    </div>
  );
}
