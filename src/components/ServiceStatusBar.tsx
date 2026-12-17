// Shared service status bar used in both Dashboard and Meeting Overlay footers.
// Shows LLM, You STT, and Them STT with provider + model, lighting up when active.
// During recording: STT chips are interactive (click to swap provider), with mute toggles.

import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import {
  Brain, Mic, MicOff, Volume2, VolumeX, Zap, Cpu,
  ChevronUp, CheckCircle, Globe, Monitor, HardDrive, Cloud, ArrowUpCircle,
} from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { useLiveAudioConfig } from "../stores/liveAudioConfig";
import { useStreamStore } from "../stores/streamStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useSpeakerStore } from "../stores/speakerStore";
import { useAudioLevel } from "../hooks/useAudioLevel";
import { hasApiKey, listLocalSTTEngines, getApiKey } from "../lib/ipc";
import { hasSttCredential } from "../lib/whisperApi";
import type { STTProviderType, LLMProviderType, LocalSTTEngineInfo } from "../lib/types";
import { STT_GROUPS, sttEngineOffered, sttGroup, sttGroupMenuLabel, type SttGroupId } from "../lib/sttGroups";
import { showToast } from "../stores/toastStore";
import { useSttSetupIssues } from "../hooks/useSttSetupIssues";
import { sttSetupBlockMessage, sttSetupShort, type SttSetupIssue } from "../lib/sttSetup";
import { LLM_LABELS } from "../lib/llmLabels";
import { useUpdaterStore } from "../stores/updaterStore";
import { useAgentStore } from "../stores/agentStore";
import { AgentStatusChip } from "./AgentStatusChip";
import { isOutdated } from "../lib/agentUsage";
import { ProviderLogo } from "./icons/ProviderLogos";
import { StreamLatency } from "./StreamLatency";
import { CLI_AGENTS, cliAgentInfo, cliTierLabel, isCliAgent } from "../lib/cliAgents";
import { openUpdateDialog } from "../hooks/useUpdater";
import { SideLanguagePicker } from "../overlay/SideLanguagePicker";
import { ThemSourcePicker } from "../overlay/ThemSourcePicker";
import { AnchoredBox } from "../ui/Popover";
import { Tooltip } from "../ui/Tooltip";
import { whisperLiveNote } from "../lib/whisperLive";
import { usePickerKeys } from "./usePickerKeys";
import { useElementSize } from "../overlay/useElementSize";
import { useT } from "../i18n";
import { TruncatedText } from "../ui/TruncatedText";

// ── Human-friendly provider labels ──
export const STT_LABELS: Record<string, string> = {
  web_speech: "Web Speech",
  whisper_cpp: "Whisper.cpp",
  deepgram: "Deepgram",
  whisper_api: "Whisper API",
  azure_speech: "Azure",
  azure_mai_streaming: "Azure MAI Streaming",
  groq_whisper: "Groq STT",
  cartesia: "Cartesia",
  gigaam: "GigaAM Streaming",
  sherpa_onnx: "Sherpa-ONNX",
  ort_streaming: "ORT Streaming",
  parakeet_tdt: "Parakeet TDT",
  windows_native: "Windows Speech",
};

// ── STT provider options for the quick-swap picker ──
// Mirrors MeetingAudioSettings.tsx STT_OPTIONS — same availability rules apply.
const STT_PROVIDER_OPTIONS: {
  value: STTProviderType;
  label: string;
  IconComponent: React.ComponentType<{ className?: string }>;
  requiresKey: boolean;
  inputOnly?: boolean;
  requiresDownload?: string;
}[] = [
  { value: "web_speech", label: "Web Speech", IconComponent: Globe, requiresKey: false, inputOnly: true },
  { value: "windows_native", label: "Windows Speech", IconComponent: Monitor, requiresKey: false, inputOnly: true },
  { value: "gigaam", label: "GigaAM Streaming", IconComponent: Cpu, requiresKey: false, requiresDownload: "gigaam" },
  { value: "sherpa_onnx", label: "Sherpa-ONNX", IconComponent: HardDrive, requiresKey: false, requiresDownload: "sherpa_onnx" },
  { value: "ort_streaming", label: "ORT Streaming", IconComponent: Zap, requiresKey: false, requiresDownload: "ort_streaming" },
  { value: "parakeet_tdt", label: "Parakeet TDT", IconComponent: Cpu, requiresKey: false, requiresDownload: "parakeet_tdt" },
  { value: "whisper_cpp", label: "Whisper.cpp", IconComponent: HardDrive, requiresKey: false, requiresDownload: "whisper_cpp" },
  { value: "deepgram", label: "Deepgram", IconComponent: Cloud, requiresKey: true },
  { value: "whisper_api", label: "Whisper API", IconComponent: Cloud, requiresKey: true },
  { value: "azure_speech", label: "Azure Speech", IconComponent: Cloud, requiresKey: true },
  { value: "azure_mai_streaming", label: "Azure MAI Streaming", IconComponent: Cloud, requiresKey: true },
  { value: "groq_whisper", label: "Groq Whisper", IconComponent: Zap, requiresKey: true },
  { value: "cartesia", label: "Cartesia", IconComponent: Cloud, requiresKey: true },
];

/** Green stays on this computer, blue goes online. */
const groupColor = (id: SttGroupId) => (id === "device" ? "text-emerald-400" : "text-blue-400");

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

// ── LLM provider options for quick-swap ──
const LLM_PROVIDER_OPTIONS: {
  value: LLMProviderType;
  label: string;
  IconComponent: React.ComponentType<{ className?: string }>;
  requiresKey: boolean;
  isLocal: boolean;
}[] = [
  { value: "ollama", label: "Ollama", IconComponent: Monitor, requiresKey: false, isLocal: true },
  { value: "lm_studio", label: "LM Studio", IconComponent: Monitor, requiresKey: false, isLocal: true },
  { value: "openai", label: "OpenAI", IconComponent: Cloud, requiresKey: true, isLocal: false },
  { value: "anthropic", label: "Anthropic", IconComponent: Cloud, requiresKey: true, isLocal: false },
  { value: "groq", label: "Groq", IconComponent: Zap, requiresKey: true, isLocal: false },
  { value: "gemini", label: "Gemini", IconComponent: Cloud, requiresKey: true, isLocal: false },
  { value: "openrouter", label: "OpenRouter", IconComponent: Globe, requiresKey: true, isLocal: false },
  { value: "custom", get label() { return LLM_LABELS.custom; }, IconComponent: HardDrive, requiresKey: false, isLocal: false },
];

function formatModel(model: string): string {
  if (!model) return "—";
  const afterSlash = model.split("/").pop() || model;
  return afterSlash.split(":")[0] || afterSlash;
}

function formatSttModel(modelId: string): string {
  if (!modelId) return "";
  return modelId
    .replace(/^sherpa-onnx-nemo-/, "")
    .replace(/^sherpa-onnx-/, "")
    .replace(/^parakeet-/, "")
    .replace(/-\d{4}-\d{2}-\d{2}$/, "")  // Strip date suffix
    .replace(/-int8$/, "")
    .split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/** "Deepgram / Nova-3": the engine with its model, when it has one. */
function engineLabel(stt: { provider: string; model: string }): string {
  return stt.model ? `${stt.provider} / ${stt.model}` : stt.provider;
}

function formatSttLabel(provider: string, localModelId?: string): { provider: string; model: string } {
  const providerLabel = STT_LABELS[provider] || provider;
  if (provider === "azure_mai_streaming") {
    return { provider: providerLabel, model: "MAI-Transcribe-2-Streaming" };
  }
  const localProviders = ["gigaam", "whisper_cpp", "sherpa_onnx", "ort_streaming", "parakeet_tdt"];
  if (localProviders.includes(provider) && localModelId) {
    return { provider: providerLabel, model: formatSttModel(localModelId) };
  }
  return { provider: providerLabel, model: "" };
}

/**
 * Unified service status bar for both Dashboard footer and Meeting overlay footer.
 * Reads directly from Zustand stores so it reacts to settings changes immediately.
 *
 * `compact` — used in the meeting overlay (less padding, tighter spacing)
 *
 * During an active recording, STT chips become interactive:
 * - Click to open an upward dropdown to switch STT provider
 * - Mute toggle button to silence each audio source
 */
export function ServiceStatusBar({ compact = false }: { compact?: boolean }) {
  const t = useT("overlay");
  // Config (reactive)
  const llmProvider = useConfigStore((s) => s.llmProvider);
  const llmModel = useConfigStore((s) => s.llmModel);
  const meetingAudioConfig = useConfigStore((s) => s.meetingAudioConfig);
  // What each side records from in this meeting (in person, the Room is its microphone). Engine changes
  // below still save from the saved setup, so the room microphone is never written to it.
  const liveAudio = useLiveAudioConfig();
  const activeWhisperModel = useConfigStore((s) => s.activeWhisperModel);
  const activeModelPerEngine = useConfigStore((s) => s.activeModelPerEngine);
  const setMeetingAudioConfig = useConfigStore((s) => s.setMeetingAudioConfig);

  // Active state
  const isRecording = useMeetingStore((s) => s.isRecording);
  const audioMode = useMeetingStore((s) => s.audioMode);
  // People shown: one joined into another is not counted.
  const speakerCount = useSpeakerStore((s) => s.speakerOrder.filter((id) => !s.speakers[id]?.joined_into).length);
  const isStreaming = useStreamStore((s) => s.isStreaming);
  const streamProvider = useStreamStore((s) => s.currentProvider);
  const streamModel = useStreamStore((s) => s.currentModel);
  const { micLevel, systemLevel } = useAudioLevel();
  const setupIssues = useSttSetupIssues();

  // Mute state (session-only, not persisted)
  const mutedYou = useConfigStore((s) => s.mutedYou);
  const mutedThem = useConfigStore((s) => s.mutedThem);
  const toggleMuteYou = useConfigStore((s) => s.toggleMuteYou);
  const toggleMuteThem = useConfigStore((s) => s.toggleMuteThem);

  // Picker state (LLM or STT)
  const [pickerOpen, setPickerOpen] = useState<"llm" | "you" | "them" | null>(null);
  const activateLLMProvider = useConfigStore((s) => s.activateLLMProvider);

  // ── Derive display values ──
  // While an answer streams, name what serves it (it can be a fallback);
  // otherwise the active provider. The stream store keeps the last stream's
  // provider until the meeting ends, so it must not outlive the stream.
  const shownProvider = (isStreaming && streamProvider) || llmProvider;
  const shownModel = (isStreaming && streamModel) || llmModel;
  const llmProviderLabel = LLM_LABELS[shownProvider] || shownProvider;
  const llmModelLabel = formatModel(shownModel);

  const DEFAULT_MODEL_PER_ENGINE: Record<string, string> = {
    sherpa_onnx: "streaming-zipformer-en-20M",
    ort_streaming: "zipformer-en-20M",
    parakeet_tdt: "parakeet-tdt-0.6b-v3-int8",
  };

  const youSttProvider = meetingAudioConfig?.you.stt_provider ?? "web_speech";
  const youLocalModel = meetingAudioConfig?.you.local_model_id
    || activeModelPerEngine[youSttProvider]
    || DEFAULT_MODEL_PER_ENGINE[youSttProvider]
    || (youSttProvider === "whisper_cpp" ? activeWhisperModel : undefined);
  const youStt = formatSttLabel(youSttProvider, youLocalModel || undefined);
  const youActive = isRecording && !mutedYou && micLevel > 0.02;

  const themSttProvider = meetingAudioConfig?.them.stt_provider ?? "—";
  const themLocalModel = meetingAudioConfig?.them.local_model_id
    || activeModelPerEngine[themSttProvider]
    || DEFAULT_MODEL_PER_ENGINE[themSttProvider]
    || (themSttProvider === "whisper_cpp" ? activeWhisperModel : undefined);
  const themStt = formatSttLabel(themSttProvider, themLocalModel || undefined);
  const themActive = isRecording && !mutedThem && systemLevel > 0.02;

  // ── Provider change handler ──
  // Updates meetingAudioConfig; useAudioConfigSync automatically restarts capture.
  const handleProviderChange = useCallback((party: "you" | "them", provider: STTProviderType) => {
    if (!meetingAudioConfig) return;
    const updates: Partial<typeof meetingAudioConfig.you> = { stt_provider: provider };
    if (provider === "sherpa_onnx" || provider === "ort_streaming" || provider === "parakeet_tdt") {
      const activeModelPerEngine = useConfigStore.getState().activeModelPerEngine;
      const engineModel = activeModelPerEngine[provider]
        ?? DEFAULT_MODEL_PER_ENGINE[provider]
        ?? useConfigStore.getState().activeWhisperModel;
      if (engineModel) updates.local_model_id = engineModel;
    } else if (provider === "whisper_cpp") {
      const model = useConfigStore.getState().activeWhisperModel;
      if (model) updates.local_model_id = model;
    }
    setMeetingAudioConfig({
      ...meetingAudioConfig,
      [party]: { ...meetingAudioConfig[party], ...updates },
      preset_name: null,
    });
    setPickerOpen(null);
  }, [meetingAudioConfig, setMeetingAudioConfig]);

  // The meeting footer is one row that can never overlap, whatever the names are. It starts with
  // everything and gives up one thing at a time while the row overflows (measured, not by width):
  // 1 model names, 2 the YOU / THEM words, 3 STT names (icon and dot only), 4 the LLM name is cut
  // with an ellipsis. Every chip keeps its full name in a tooltip.
  const [barRef, bar] = useElementSize<HTMLDivElement>();
  const elRef = useRef<HTMLDivElement | null>(null);
  const setBar = useCallback(
    (el: HTMLDivElement | null) => {
      elRef.current = el;
      barRef(el);
    },
    [barRef],
  );
  const narrow = compact && bar.w > 0 && bar.w < 640;
  const [level, setLevel] = useState(0);
  const sig = [llmProviderLabel, llmModelLabel, youStt.provider, youStt.model, themStt.provider, themStt.model, isRecording, audioMode, bar.w].join("|");
  const lastSig = useRef(sig);
  useLayoutEffect(() => {
    if (!compact) return;
    if (lastSig.current !== sig) {
      lastSig.current = sig;
      if (level !== 0) {
        setLevel(0);
        return;
      }
    }
    const el = elRef.current;
    if (el && level < 4 && el.scrollWidth > el.clientWidth + 1) setLevel(level + 1);
  });
  const hideModel = compact && level >= 1;
  const hideLabel = compact && level >= 2;
  const iconOnly = compact && level >= 3;
  const llmShrinks = compact && level >= 4;

  return (
    <div
      ref={setBar}
      className={`flex items-center ${compact ? "flex-nowrap gap-1 overflow-hidden" : "flex-wrap gap-2.5"} ${narrow ? "px-2 py-2" : compact ? "px-3 py-2" : "px-5 py-2.5"}`}
    >
      {/* LLM — always interactive */}
      <div className={`relative ${compact ? (llmShrinks ? "min-w-0 shrink" : "shrink-0") : ""}`}>
        {isCliAgent(llmProvider) ? (
          <AgentStatusChip
            kind={llmProvider}
            compact={compact}
            pickerOpen={pickerOpen === "llm"}
            onClick={() => setPickerOpen(pickerOpen === "llm" ? null : "llm")}
          />
        ) : (
          <STTChip
            icon={<Brain className="h-3.5 w-3.5" />}
            provider={llmProviderLabel}
            model={llmModelLabel}
            active={isStreaming}
            color="blue"
            label=""
            muted={false}
            interactive={true}
            pickerOpen={pickerOpen === "llm"}
            onClick={() => setPickerOpen(pickerOpen === "llm" ? null : "llm")}
            tooltip={t("statusBar.llmTooltip", { provider: llmProviderLabel, model: llmModelLabel })}
            hideModel={hideModel}
          />
        )}
        {pickerOpen === "llm" && (
          <LLMPickerDropdown
            currentProvider={llmProvider}
            currentModel={llmModel}
            onApply={async (provider, model) => {
              try {
                await activateLLMProvider(provider as LLMProviderType, { model });
              } catch (e) {
                console.warn("[ServiceStatusBar] Failed to switch LLM:", e);
                showToast(t("statusBar.switchFailed", { error: e instanceof Error ? e.message : String(e) }), "error");
              }
              setPickerOpen(null);
            }}
            onClose={() => setPickerOpen(null)}
          />
        )}
      </div>

      {!narrow && <Divider />}

      {audioMode === "in_person" ? (
        /* In-Person mode: single Room STT indicator + speaker count */
        <div className="flex items-center gap-2">
          <div className="relative">
            <STTChip
              icon={<Mic className="h-3.5 w-3.5" />}
              provider={themStt.provider}
              model={themStt.model}
              active={themActive || youActive}
              color="purple"
              label={t("audio:party.room")}
              muted={mutedThem}
              interactive={isRecording}
              pickerOpen={pickerOpen === "them"}
              onClick={() => setPickerOpen(pickerOpen === "them" ? null : "them")}
              tooltip={t("statusBar.roomTooltip", { engine: engineLabel(themStt) })}
              needsSetup={setupIssues.them}
              hideModel={hideModel}
                hideLabel={hideLabel}
                iconOnly={iconOnly}
            />
            {pickerOpen === "them" && (
              <STTPickerDropdown
                currentProvider={themSttProvider as STTProviderType}
                isInput={liveAudio?.them.is_input_device ?? false}
                onSelect={(p) => handleProviderChange("them", p)}
                onClose={() => setPickerOpen(null)}
                otherPartyProvider={meetingAudioConfig?.you.stt_provider ?? null}
                otherPartyLabel={t("audio:party.you")}
              />
            )}
          </div>
          {isRecording && compact && <SideLanguagePicker side="them" />}
          <span className="text-xs text-muted-foreground/60">
            {speakerCount > 0 ? t("statusBar.speakersDetected", { count: speakerCount }) : ""}
          </span>
        </div>
      ) : (
        <>
          {/* Online mode: You STT — interactive during recording */}
          <div className={`flex items-center gap-1 ${compact ? "shrink-0" : ""}`}>
            <div className={`relative ${compact ? "shrink-0" : ""}`}>
              <STTChip
                icon={<Mic className="h-3.5 w-3.5" />}
                provider={youStt.provider}
                model={youStt.model}
                active={youActive}
                color="sky"
                label={t("audio:party.you")}
                muted={mutedYou}
                interactive={isRecording}
                pickerOpen={pickerOpen === "you"}
                onClick={() => setPickerOpen(pickerOpen === "you" ? null : "you")}
                tooltip={t("statusBar.youTooltip", { engine: engineLabel(youStt) })}
                needsSetup={setupIssues.you}
                hideModel={hideModel}
                hideLabel={hideLabel}
                iconOnly={iconOnly}
              />
              {pickerOpen === "you" && (
                <STTPickerDropdown
                  currentProvider={youSttProvider as STTProviderType}
                  isInput={liveAudio?.you.is_input_device ?? true}
                  onSelect={(p) => handleProviderChange("you", p)}
                  onClose={() => setPickerOpen(null)}
                  otherPartyProvider={meetingAudioConfig?.them.stt_provider ?? null}
                  otherPartyLabel={t("audio:party.them")}
                />
              )}
            </div>
            {isRecording && !narrow && (
              <MuteButton type="mic" muted={mutedYou} onToggle={toggleMuteYou} label={t("audio:party.you")} />
            )}
            {isRecording && compact && <SideLanguagePicker side="you" />}
          </div>

          {!narrow && <Divider />}

          {/* Online mode: Them STT — interactive during recording */}
          <div className={`flex items-center gap-1 ${compact ? "shrink-0" : ""}`}>
            <div className={`relative ${compact ? "shrink-0" : ""}`}>
              <STTChip
                icon={<Volume2 className="h-3.5 w-3.5" />}
                provider={themStt.provider}
                model={themStt.model}
                active={themActive}
                color="amber"
                label={t("audio:party.them")}
                muted={mutedThem}
                interactive={isRecording}
                pickerOpen={pickerOpen === "them"}
                onClick={() => setPickerOpen(pickerOpen === "them" ? null : "them")}
                tooltip={t("statusBar.themTooltip", { engine: engineLabel(themStt) })}
                needsSetup={setupIssues.them}
                hideModel={hideModel}
                hideLabel={hideLabel}
                iconOnly={iconOnly}
          />
          {pickerOpen === "them" && (
            <STTPickerDropdown
              currentProvider={themSttProvider as STTProviderType}
              isInput={liveAudio?.them.is_input_device ?? false}
              onSelect={(p) => handleProviderChange("them", p)}
              onClose={() => setPickerOpen(null)}
              otherPartyProvider={meetingAudioConfig?.you.stt_provider ?? null}
              otherPartyLabel={t("audio:party.you")}
            />
          )}
            </div>
            {isRecording && !narrow && (
              <MuteButton type="speaker" muted={mutedThem} onToggle={toggleMuteThem} label={t("audio:party.them")} />
            )}
            {isRecording && compact && <ThemSourcePicker />}
            {isRecording && compact && <SideLanguagePicker side="them" />}
          </div>
        </>
      )}

      {/* Latency: live timer while an answer streams, then the last answer's time */}
      <StreamLatency divider={narrow ? <span /> : <Divider />} />

      {/* Update ready — launcher footer only (the updater runs in the launcher) */}
      {!compact && <UpdatePill />}
    </div>
  );
}

// ── Update Pill ────────────────────────────────────────────────────

export function UpdatePill() {
  const t = useT("overlay");
  const phase = useUpdaterStore((s) => s.phase);
  const version = useUpdaterStore((s) => s.version);

  if (phase !== "ready" || !version) return null;

  return (
    <>
      <Divider />
      <button
        onClick={openUpdateDialog}
        aria-label={t("statusBar.updateAria", { version })}
        className="flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
      >
        <ArrowUpCircle className="h-3 w-3" />
        <span>{t("statusBar.updateReady", { version })}</span>
        <span className="text-primary/50">—</span>
        <span className="font-semibold">{t("statusBar.whatsNew")}</span>
      </button>
    </>
  );
}

// ── Color Map ──────────────────────────────────────────────────────

const COLOR_MAP = {
  blue: {
    active: "text-info",
    dot: "bg-info",
    bg: "bg-info/10",
    border: "border-info/20",
    glow: "shadow-info/20",
  },
  sky: {
    active: "text-info",
    dot: "bg-info",
    bg: "bg-info/10",
    border: "border-info/20",
    glow: "shadow-info/20",
  },
  amber: {
    active: "text-warning",
    dot: "bg-warning",
    bg: "bg-warning/10",
    border: "border-warning/20",
    glow: "shadow-warning/20",
  },
  purple: {
    active: "text-purple-400",
    dot: "bg-purple-400",
    bg: "bg-purple-400/10",
    border: "border-purple-400/20",
    glow: "shadow-purple-400/20",
  },
} as const;

// ── STT Chip (interactive during recording) ─────────────────────────

function STTChip({
  icon,
  provider,
  model,
  active,
  color,
  label,
  muted,
  interactive,
  pickerOpen,
  onClick,
  tooltip,
  hideModel = false,
  hideLabel = false,
  iconOnly = false,
  needsSetup,
}: {
  /** The saved engine cannot run: shown as "Needs setup" instead of the model. */
  needsSetup?: SttSetupIssue;
  hideModel?: boolean;
  hideLabel?: boolean;
  iconOnly?: boolean;
  icon: React.ReactNode;
  provider: string;
  model: string;
  active: boolean;
  color: keyof typeof COLOR_MAP;
  label: string;
  muted: boolean;
  interactive: boolean;
  pickerOpen: boolean;
  onClick: () => void;
  tooltip: string;
}) {
  const t = useT("overlay");
  const c = COLOR_MAP[color];
  const setupText = needsSetup
    ? { tooltip, short: sttSetupShort(), reason: needsSetup.short, action: sttSetupBlockMessage() }
    : null;

  const Root = interactive ? "button" : "div";
  const chip = (
    <Root
      {...(interactive ? { type: "button" as const, "aria-haspopup": "dialog" as const, "aria-expanded": pickerOpen } : {})}
      aria-label={setupText ? t("statusBar.needsSetupAria", setupText) : tooltip}
      className={`flex min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-left transition-all duration-200 ui-focus ${hideModel || iconOnly ? "overflow-hidden" : ""} ${
        muted
          ? "bg-destructive/5 border border-destructive/10"
          : active
            ? `${c.bg} border ${c.border} shadow-sm ${c.glow}`
            : "bg-secondary/30 border border-transparent"
      } ${interactive ? "cursor-pointer hover:brightness-110" : ""}`}
      onClick={interactive ? onClick : undefined}
    >
      {/* Status dot */}
      <span className="relative flex h-2 w-2 shrink-0">
        {active && !muted && (
          <span className={`absolute inline-flex h-full w-full animate-pulse rounded-full ${c.dot} opacity-40`} />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full transition-colors duration-200 ${
          muted ? "bg-destructive/50" : needsSetup ? "bg-warning" : active ? c.dot : "bg-muted-foreground/30"
        }`} />
      </span>

      {/* Icon */}
      <span className={`shrink-0 transition-colors duration-200 ${
        muted ? "text-destructive/60" : active ? c.active : "text-muted-foreground/60"
      }`}>
        {icon}
      </span>

      {/* Text */}
      <span className={`flex items-center gap-1 min-w-0 ${iconOnly ? "hidden" : ""}`}>
        {label && !hideLabel && (
          <span className={`shrink-0 text-meta font-semibold uppercase tracking-wide transition-colors duration-200 ${
            muted ? "text-destructive/50" : active ? c.active : "text-muted-foreground/60"
          }`}>
            {label}
          </span>
        )}
        <TruncatedText text={provider} className={`text-xs font-medium max-w-[100px] transition-colors duration-200 ${
 muted ?"text-destructive/50 line-through" : active ?"text-foreground/90" :"text-muted-foreground/70"
 }`} />
        {needsSetup && !muted && (
          <TruncatedText text={sttSetupShort()} className="text-meta font-semibold max-w-[90px] text-warning" />
        )}
        {model && !muted && !hideModel && !needsSetup && (
          <TruncatedText text={model} className={`text-meta max-w-[70px] transition-colors duration-200 ${
 active ?"text-foreground/60" :"text-muted-foreground/60"
 }`} />
        )}
      </span>

      {/* Chevron — visible only when interactive */}
      {interactive && !iconOnly && (
        <ChevronUp className={`h-2.5 w-2.5 shrink-0 transition-all duration-200 ${
          pickerOpen ? "text-foreground/60 rotate-0" : "text-muted-foreground/50 rotate-180"
        }`} />
      )}
    </Root>
  );
  return <Tooltip content={setupText ? t("statusBar.needsSetupTip", setupText) : tooltip}>{chip}</Tooltip>;
}

// ── Mute Button ─────────────────────────────────────────────────────

function MuteButton({
  type,
  muted,
  onToggle,
  label,
}: {
  type: "mic" | "speaker";
  muted: boolean;
  onToggle: () => void;
  label: string;
}) {
  const t = useT("overlay");
  const name = muted ? t("statusBar.unmute", { who: label }) : t("statusBar.mute", { who: label });
  return (
    <Tooltip content={name}>
    <button
      onClick={onToggle}
      className={`shrink-0 rounded-full p-1 transition-all duration-150 cursor-pointer ui-focus ${
        muted
          ? "bg-red-500/10 text-red-400 hover:bg-red-500/20"
          : "text-muted-foreground/60 hover:text-foreground/70 hover:bg-accent/40"
      }`}
      aria-label={name}
    >
      {type === "mic"
        ? (muted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />)
        : (muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />)
      }
    </button>
    </Tooltip>
  );
}

// ── STT Provider Picker Dropdown (opens upward from footer) ─────────

function STTPickerDropdown({
  currentProvider,
  isInput,
  onSelect,
  onClose,
  otherPartyProvider,
  otherPartyLabel,
}: {
  currentProvider: STTProviderType;
  isInput: boolean;
  onSelect: (provider: STTProviderType) => void;
  onClose: () => void;
  otherPartyProvider: STTProviderType | null;
  otherPartyLabel: string;
}) {
  const t = useT("overlay");
  const ref = useRef<HTMLDivElement>(null);
  usePickerKeys(ref);
  const [apiKeyStatus, setApiKeyStatus] = useState<Record<string, boolean>>({});
  const [localEngines, setLocalEngines] = useState<LocalSTTEngineInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [stealTarget, setStealTarget] = useState<STTProviderType | null>(null);

  // Load availability data on mount (lazy — only when dropdown opens)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cloudProviders = ["deepgram", "whisper_api", "azure_speech", "azure_mai_streaming", "groq_whisper", "cartesia"];
        const [engines, ...keyResults] = await Promise.all([
          listLocalSTTEngines(),
          ...cloudProviders.map(async (p) => {
            try {
              const keyExists = await hasSttCredential(p);
              const regionExists = p !== "azure_mai_streaming" || !keyExists
                ? true
                : await hasApiKey("azure_mai_streaming_region");
              return { p, ok: keyExists && regionExists };
            }
            catch { return { p, ok: false }; }
          }),
        ]);
        if (cancelled) return;
        setLocalEngines(engines);
        const status: Record<string, boolean> = {};
        for (const k of keyResults) status[k.p] = k.ok;
        setApiKeyStatus(status);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Click outside to close
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setStealTarget(null);
        onClose();
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  // Escape to close
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setStealTarget(null);
        onClose();
      }
    }
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  function isLocalEngineReady(engineId: string): boolean {
    const eng = localEngines.find((e) => e.engine === engineId);
    if (!eng) return false;
    return eng.models.some((m) => !m.id.startsWith("binary-") && m.is_downloaded);
  }

  function isAvailable(opt: (typeof STT_PROVIDER_OPTIONS)[0]): boolean {
    if (!sttEngineOffered(opt.value)) return false;
    if (opt.inputOnly && !isInput) return false;
    if (opt.requiresDownload) return isLocalEngineReady(opt.requiresDownload);
    // Assume available if key status hasn't loaded yet — prevents false fallbacks
    if (opt.requiresKey) return apiKeyStatus[opt.value] ?? true;
    return true;
  }

  function isExclusiveLocked(opt: (typeof STT_PROVIDER_OPTIONS)[0]): boolean {
    if (!isExclusiveProvider(opt.value)) return false;
    if (!otherPartyProvider) return false;
    return isExclusiveProvider(otherPartyProvider);
  }

  function findExclusiveFallback(): STTProviderType | null {
    for (const provider of EXCLUSIVE_FALLBACK_ORDER) {
      const opt = STT_PROVIDER_OPTIONS.find((o) => o.value === provider);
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
      onSelect(stealTarget);
      setStealTarget(null);
      onClose();
      return;
    }

    const fallback = findExclusiveFallback();
    if (!fallback) {
      showToast(t("audio:provider.noFallback"), "error");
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

    const stealLabel = STT_PROVIDER_OPTIONS.find((o) => o.value === stealTarget)?.label ?? stealTarget;
    const fallbackLabel = STT_PROVIDER_OPTIONS.find((o) => o.value === fallback)?.label ?? fallback;
    showToast(
      t("audio:provider.moved", {
        engine: stealLabel,
        side: t(`audio:party.${thisRole}`),
        other: t(`audio:party.${otherRole}`),
        fallback: fallbackLabel,
      }),
      "info",
    );

    setStealTarget(null);
    onClose();
  }

  const groups = STT_GROUPS.map((group) => ({
    ...group,
    options: STT_PROVIDER_OPTIONS.filter((o) => sttGroup(o.value) === group.id && isAvailable(o)),
  })).filter((group) => group.options.length > 0);

  return (
    <AnchoredBox
      boxRef={ref}
      className="min-w-[200px] rounded-xl border border-border/30 bg-popover shadow-2xl z-50 overflow-hidden"
    >
      {loading ? (
        <div className="px-4 py-3 text-xs text-muted-foreground">{t("statusBar.loadingProviders")}</div>
      ) : (
        <>
          {groups.map((group, i) => (
            <div key={group.id} className={i > 0 ? "border-t border-border/20" : ""}>
              <div className="flex items-center gap-1.5 bg-muted/20 px-3 py-1.5 border-b border-border/20">
                <GroupIcon id={group.id} />
                <span className="text-meta font-semibold uppercase tracking-wider text-muted-foreground/70">
                  {sttGroupMenuLabel(group.id)}
                </span>
              </div>
              {group.options.map((opt) => {
                const Icon = opt.IconComponent;
                const selected = currentProvider === opt.value;
                const locked = isExclusiveLocked(opt);
                return (
                  <button
                    key={opt.value}
                    onClick={() => {
                      if (locked) {
                        setStealTarget(opt.value);
                      } else {
                        onSelect(opt.value);
                      }
                    }}
                    className={`flex w-full items-center gap-2.5 px-3 py-2 text-xs transition-colors cursor-pointer ${
                      locked ? "opacity-50 hover:opacity-70" : ""
                    } ${
                      selected ? "bg-primary/10 text-primary" : "text-foreground/80 hover:bg-accent/40"
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 shrink-0 ${selected ? "text-primary" : groupColor(group.id)}`} />
                    <span className="flex-1 text-left font-medium">
                      {opt.label}
                      {locked && (
                        <span className="block text-meta text-muted-foreground/50">{t("audio:provider.inUse", { side: otherPartyLabel })}</span>
                      )}
                      {opt.value === "whisper_cpp" && !locked && (
                        <span className="block text-meta font-normal text-muted-foreground/60">{whisperLiveNote()}</span>
                      )}
                    </span>
                    {selected && !locked && <CheckCircle className="h-3 w-3 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
          ))}

          {groups.length === 0 && (
            <p className="px-4 py-3 text-meta text-muted-foreground/60">
              {t("statusBar.noProviders")}
            </p>
          )}

          {stealTarget && (
            <div className="border-t border-border/20 bg-amber-500/5 px-3 py-2.5">
              <p className="text-meta leading-relaxed text-amber-200/80 mb-2">
                <span className="font-semibold text-amber-400">
                  {STT_PROVIDER_OPTIONS.find((o) => o.value === stealTarget)?.label}
                </span>{" "}
                {t("audio:provider.stealPrompt", {
                  fallback: (() => {
                    const fb = findExclusiveFallback();
                    return fb ? (STT_PROVIDER_OPTIONS.find((o) => o.value === fb)?.label ?? fb) : t("audio:provider.noEngine");
                  })(),
                })}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleStealConfirm}
                  className="rounded-lg bg-amber-500/20 border border-amber-500/30 px-3 py-1 text-meta font-semibold text-amber-400 hover:bg-amber-500/30 cursor-pointer"
                >
                  {t("audio:provider.switch")}
                </button>
                <button
                  type="button"
                  onClick={() => setStealTarget(null)}
                  className="rounded-lg bg-muted/30 px-3 py-1 text-meta font-medium text-muted-foreground hover:bg-muted/50 cursor-pointer"
                >
                  {t("audio:provider.cancel")}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </AnchoredBox>
  );
}

// ── LLM Provider + Model Picker (single interaction, opens upward) ───
// Shows verified providers, loads models inline when provider is picked.
// User selects provider → models load → user picks model → dropdown closes.

const EMBEDDING_PATTERNS = [
  "embed", "all-minilm", "nomic-embed", "bge-",
  "text-embedding", "snowflake-arctic", "jina-embedding",
];

function LLMPickerDropdown({
  currentProvider,
  currentModel,
  onApply,
  onClose,
}: {
  currentProvider: string;
  currentModel: string;
  onApply: (provider: string, model: string) => void;
  onClose: () => void;
}) {
  const t = useT("overlay");
  const ref = useRef<HTMLDivElement>(null);
  usePickerKeys(ref);
  const verifiedProviders = useConfigStore((s) => s.verifiedCloudProviders);
  const cliAgentConfigs = useConfigStore((s) => s.cliAgentConfigs);
  const cliAgentModels = useConfigStore((s) => s.cliAgentModels);
  const agentStatuses = useAgentStore((s) => s.statuses);
  const refreshAgentStatus = useAgentStore((s) => s.refreshStatus);
  const customBaseUrl = useConfigStore((s) => s.customLlmBaseUrl);
  const customAuthType = useConfigStore((s) => s.customLlmAuthType);
  const lastModelByProvider = useConfigStore((s) => s.lastModelByProvider);
  // A local server that started after the app answers when the picker opens (never switches anything).
  const [reachable, setReachable] = useState<string[]>([]);
  // The model the custom endpoint is set up with: the active one, else the last one used with it.
  const customModel = currentProvider === "custom" ? currentModel : lastModelByProvider["custom"] ?? "";

  // Look again every time the picker opens: a subscription login or a local server that became
  // ready while the app ran shows up now, not after a restart. These are cheap local checks
  // (no model call).
  useEffect(() => {
    // A subscription status younger than a minute is reused (it was just looked at).
    const checkedAt = useAgentStore.getState().checkedAt;
    for (const { id } of CLI_AGENTS) {
      const at = checkedAt[id];
      if (at == null || Date.now() - at > 60_000) void refreshAgentStatus(id);
    }
    let cancelled = false;
    (async () => {
      const { listModels } = await import("../lib/ipc");
      for (const o of LLM_PROVIDER_OPTIONS) {
        if (!o.isLocal || o.value === "custom") continue;
        try {
          await Promise.race([
            listModels(JSON.stringify({ provider_type: o.value })),
            new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 2500)),
          ]);
          if (!cancelled) setReachable((r) => (r.includes(o.value) ? r : [...r, o.value]));
        } catch {
          /* not running */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshAgentStatus]);
  const availableAgents = CLI_AGENTS.filter(
    (a) => currentProvider === a.id || (!!agentStatuses[a.id]?.auth?.logged_in && !isOutdated(agentStatuses[a.id])),
  );

  // Internal state: pending provider (may differ from active while browsing)
  const [pendingProvider, setPendingProvider] = useState(currentProvider);
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);

  // Load models when pending provider changes (a CLI agent has none to pick:
  // Fast / Deep come from its settings)
  useEffect(() => {
    let cancelled = false;
    setModels([]);
    if (isCliAgent(pendingProvider)) {
      setModelsLoading(false);
      return;
    }
    setModelsLoading(true);
    (async () => {
      try {
        const { listModels } = await import("../lib/ipc");
        const key = await getApiKey(pendingProvider).catch(() => null);
        const config = JSON.stringify({
          provider_type: pendingProvider,
          ...(key && { api_key: key }),
          ...(pendingProvider === "custom" && customBaseUrl && { base_url: customBaseUrl, auth_type: customAuthType }),
        });
        const modelList = await listModels(config);
        if (cancelled) return;
        const chatModels = modelList.filter(
          (m: { id: string }) => !EMBEDDING_PATTERNS.some((p) => m.id.toLowerCase().includes(p))
        );
        const list = chatModels.map((m: { id: string; name?: string }) => ({ id: m.id, name: m.name || m.id }));
        // The endpoint's own model stays offered even when it does not list models.
        if (pendingProvider === "custom" && customModel && !list.some((m) => m.id === customModel)) {
          list.unshift({ id: customModel, name: customModel });
        }
        setModels(list);
      } catch {
        if (!cancelled) setModels(pendingProvider === "custom" && customModel ? [{ id: customModel, name: customModel }] : []);
      } finally {
        if (!cancelled) setModelsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [pendingProvider]);

  // Click outside / Escape to close
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  useEffect(() => {
    function handler(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  // Only show verified/ready providers
  // A configured provider stays in the list (the custom endpoint once it has a URL); a local one
  // that answered just now shows up even if it was never verified in Settings.
  const available = LLM_PROVIDER_OPTIONS.filter((o) => {
    if (o.value === "custom") return !!customBaseUrl;
    return verifiedProviders.includes(o.value) || reachable.includes(o.value);
  });
  // Fallback: always include the current active provider
  if (!available.some((o) => o.value === currentProvider)) {
    const opt = LLM_PROVIDER_OPTIONS.find((o) => o.value === currentProvider);
    if (opt) available.unshift(opt);
  }

  const hostOf = (url: string) => {
    try {
      return new URL(url).host;
    } catch {
      return "";
    }
  };
  const statusOf = (v: string): string =>
    currentProvider === v
      ? t("statusBar.active")
      : v === "custom"
        ? hostOf(customBaseUrl)
        : !verifiedProviders.includes(v) && reachable.includes(v)
          ? t("statusBar.running")
          : "";

  const localOpts = available.filter((o) => o.isLocal);
  const cloudOpts = available.filter((o) => !o.isLocal);

  return (
    <AnchoredBox
      boxRef={ref}
      className="min-w-[240px] rounded-xl border border-border/30 bg-popover shadow-2xl z-50 overflow-hidden"
    >
      {/* ── Provider section ── */}
      {localOpts.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 bg-muted/20 px-3 py-1.5 border-b border-border/20">
            <HardDrive className="h-2.5 w-2.5 text-emerald-400" />
            <span className="text-meta font-semibold uppercase tracking-wider text-muted-foreground/70">{t("statusBar.local")}</span>
          </div>
          {localOpts.map((opt) => {
            const Icon = opt.IconComponent;
            const isPending = pendingProvider === opt.value;
            const isActive = currentProvider === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setPendingProvider(opt.value)}
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-xs transition-colors cursor-pointer ${
                  isPending ? "bg-primary/10 text-primary" : "text-foreground/80 hover:bg-accent/40"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${isPending ? "text-primary" : "text-emerald-400"}`} />
                <span className="flex-1 text-left font-medium">{opt.label}</span>
                {statusOf(opt.value) && <span className={`text-meta ${isActive ? "text-primary/80" : "text-muted-foreground/70"}`}>{statusOf(opt.value)}</span>}
              </button>
            );
          })}
        </div>
      )}

      {cloudOpts.length > 0 && (
        <div className={localOpts.length > 0 ? "border-t border-border/20" : ""}>
          <div className="flex items-center gap-1.5 bg-muted/20 px-3 py-1.5 border-b border-border/20">
            <Cloud className="h-2.5 w-2.5 text-blue-400" />
            <span className="text-meta font-semibold uppercase tracking-wider text-muted-foreground/70">{t("statusBar.cloud")}</span>
          </div>
          {cloudOpts.map((opt) => {
            const Icon = opt.IconComponent;
            const isPending = pendingProvider === opt.value;
            const isActive = currentProvider === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setPendingProvider(opt.value)}
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-xs transition-colors cursor-pointer ${
                  isPending ? "bg-primary/10 text-primary" : "text-foreground/80 hover:bg-accent/40"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${isPending ? "text-primary" : "text-blue-400"}`} />
                <span className="flex-1 text-left font-medium">{opt.label}</span>
                {statusOf(opt.value) && <span className={`text-meta ${isActive ? "text-primary/80" : "text-muted-foreground/70"}`}>{statusOf(opt.value)}</span>}
              </button>
            );
          })}
        </div>
      )}

      {availableAgents.length > 0 && (
        <div className={available.length > 0 ? "border-t border-border/20" : ""}>
          <div className="flex items-center gap-1.5 bg-muted/20 px-3 py-1.5 border-b border-border/20">
            <Cpu className="h-2.5 w-2.5 text-muted-foreground" />
            <span className="text-meta font-semibold uppercase tracking-wider text-muted-foreground/70">{t("statusBar.subscription")}</span>
          </div>
          {availableAgents.map((agent) => (
            <button
              key={agent.id}
              onClick={() => setPendingProvider(agent.id)}
              className={`flex w-full items-center gap-2.5 px-3 py-2 text-xs transition-colors cursor-pointer ${
                pendingProvider === agent.id ? "bg-primary/10 text-primary" : "text-foreground/80 hover:bg-accent/40"
              }`}
            >
              <ProviderLogo id={agent.logo} className="h-3.5 w-3.5 shrink-0" />
              <span className="flex-1 text-left font-medium">{agent.name}</span>
              {currentProvider === agent.id && <span className="text-meta text-primary/80">{t("statusBar.active")}</span>}
            </button>
          ))}
        </div>
      )}

      {available.length === 0 && availableAgents.length === 0 && (
        <div className="px-4 py-3 text-meta text-muted-foreground/60">
          {t("statusBar.noVerified")}
        </div>
      )}

      {/* ── CLI agent: no model list, Fast / Deep come from its settings ── */}
      {isCliAgent(pendingProvider) ? (
        <div className="border-t border-border/20">
          <button
            onClick={() => onApply(pendingProvider, cliAgentConfigs[pendingProvider].fast_model)}
            className={`flex w-full items-center gap-2.5 px-3 py-2 text-xs transition-colors cursor-pointer ${
              currentProvider === pendingProvider ? "bg-primary/10 text-primary" : "text-foreground/80 hover:bg-accent/40"
            }`}
          >
            <span className="flex-1 text-left">
              <span className="block font-medium">
                {t(currentProvider === pendingProvider ? "statusBar.using" : "statusBar.use", { name: cliAgentInfo(pendingProvider).name })}
              </span>
              <span className="block text-meta text-muted-foreground">
                {t("statusBar.tiers", {
                  fast: cliTierLabel(
                    pendingProvider,
                    cliAgentConfigs[pendingProvider].fast_model,
                    cliAgentConfigs[pendingProvider].fast_effort,
                    cliAgentModels[pendingProvider],
                  ),
                  deep: cliTierLabel(
                    pendingProvider,
                    cliAgentConfigs[pendingProvider].deep_model,
                    cliAgentConfigs[pendingProvider].deep_effort,
                    cliAgentModels[pendingProvider],
                  ),
                })}
              </span>
            </span>
            {currentProvider === pendingProvider && <CheckCircle className="h-3 w-3 shrink-0 text-primary" />}
          </button>
        </div>
      ) : (
        /* ── Model section (for pending provider) ── */
        <div className="border-t border-border/20">
          <div className="flex items-center gap-1.5 bg-muted/20 px-3 py-1.5 border-b border-border/20">
            <Brain className="h-2.5 w-2.5 text-violet-400" />
            <span className="text-meta font-semibold uppercase tracking-wider text-muted-foreground/70">
              {t("statusBar.modelHeading", { provider: LLM_LABELS[pendingProvider] || pendingProvider })}
            </span>
            {modelsLoading && (
              <span className="text-meta text-muted-foreground/60 animate-pulse ml-auto">{t("statusBar.loadingModels")}</span>
            )}
          </div>
          {models.length > 0 ? (
            <div className="max-h-[160px] overflow-y-auto">
              {models.map((m) => {
                const isCurrentModel = currentProvider === pendingProvider && currentModel === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => onApply(pendingProvider, m.id)}
                    className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                      isCurrentModel ? "bg-primary/10 text-primary" : "text-foreground/80 hover:bg-accent/40"
                    }`}
                  >
                    <TruncatedText text={formatModel(m.id)} className="flex-1 text-left font-medium" />
                    {isCurrentModel && <CheckCircle className="h-3 w-3 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
          ) : !modelsLoading ? (
            <div className="px-3 py-2 text-meta text-muted-foreground/60">
              {t("statusBar.noModels")}
            </div>
          ) : null}
        </div>
      )}
    </AnchoredBox>
  );
}

// ── Divider ─────────────────────────────────────────────────────────

function Divider() {
  return <div className="h-4 w-px shrink-0 bg-border/20" />;
}
