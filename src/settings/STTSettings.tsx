// STT Settings — provider selector with inline model management per provider.
// Badges: always-ready=green, no model/key=red, downloaded-not-active=amber,
//         cloud-key-stored=amber, cloud-tested=green.
// Every control is a SettingRow (or has a Tooltip) so it has hover help; text is in "settings-stt".

import { useState, useEffect, useCallback, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { skipYouStt } from "../lib/audioMode";
import {
  AUTO_STT_LANGUAGE,
  sttLanguageName,
  sttLanguageOptions,
  autoDetectProblem,
  cartesiaSupportsLanguage,
  isDeepgramNova3,
  sideLanguage,
  sideLanguageHint,
} from "../lib/sttLanguages";
import {
  setSTTProvider,
  testSTTConnection,
  testAzureMaiConnection,
  listLocalSTTEngines,
  deleteApiKey,
} from "../lib/ipc";
import { storeApiKey, getApiKey, hasApiKey } from "../lib/ipc";
import {
  OPENAI_LIVE,
  WHISPER_API_KEY,
  WHISPER_API_CUSTOM_KEY,
  WHISPER_API_BASE_URL_KEY,
  WHISPER_API_MODEL_KEY,
  isCustomWhisperEndpoint,
  isInsecureRemoteHttp,
  isValidWhisperBaseUrl,
} from "../lib/whisperApi";
import type { STTProviderType, LocalSTTEngineInfo } from "../lib/types";
import { STT_GROUPS, sttEngineOffered, sttGroup } from "../lib/sttGroups";
import { useSttSetupIssues } from "../hooks/useSttSetupIssues";
import {
  CheckCircle,
  XCircle,
  Loader2,
  Eye,
  EyeOff,
  Cloud,
  Server,
  Globe,
  Wifi,
  HardDrive,
  Monitor,
  Zap,
  Trash2,
  Cpu,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import { useT } from "../i18n";
import { useSecretStore } from "../lib/secretStore";
import { Button, IconButton, Select, SettingRow, Tooltip } from "../ui";
import { LocalModelManager } from "./LocalModelManager";
import { SettingsSection } from "./SettingsSection";
import { DeepgramAdvancedSettings } from "./SttDeepgramCard";
import { GroqAdvancedSettings } from "./SttGroqCard";
import { VoiceNoteEngineSetting } from "./VoiceNoteEngineSetting";
import { DualPassSettings, PauseThresholdSetting } from "./SttWhisperTuning";
import { open } from "@tauri-apps/plugin-shell";

// The presets are tested through this module (and read by the Deepgram card).
export { DEEPGRAM_PRESETS, configMatchesPreset } from "./SttDeepgramCard";

// ── Provider definitions ──
// Names are product names, so they are not translated; descriptions and help are in the catalog.

interface ProviderOption {
  value: STTProviderType;
  label: string;
  requiresApiKey: boolean;
  credentialKey: string;
  needsRegion?: boolean;
  regionCredentialKey?: string;
  defaultRegion?: string;
  /** Region values (names are in the catalog: region.<value>); a text box when absent. */
  regionOptions?: readonly string[];
  /** Engine ID whose models must be downloaded + activated for readiness */
  requiresModels?: string;
  /** Always ready (no download / key needed) */
  alwaysReady?: boolean;
}

/** The model's own name (not translated). */
const AZURE_MAI_MODEL = "MAI-Transcribe-2-Streaming";

const AZURE_MAI_REGIONS = ["swedencentral", "centralus", "eastus2", "southeastasia"] as const;

const AZURE_MAI_GUIDE_URL =
  "https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk";

const PROVIDER_OPTIONS: ProviderOption[] = [
  { value: "web_speech", label: "Web Speech", requiresApiKey: false, credentialKey: "", alwaysReady: true },
  { value: "windows_native", label: "Windows Speech", requiresApiKey: false, credentialKey: "", alwaysReady: true },
  { value: "gigaam", label: "GigaAM Streaming", requiresApiKey: false, credentialKey: "", requiresModels: "gigaam" },
  { value: "sherpa_onnx", label: "Sherpa-ONNX", requiresApiKey: false, credentialKey: "", requiresModels: "sherpa_onnx" },
  { value: "ort_streaming", label: "ORT Streaming", requiresApiKey: false, credentialKey: "", requiresModels: "ort_streaming" },
  { value: "whisper_cpp", label: "Whisper.cpp", requiresApiKey: false, credentialKey: "", requiresModels: "whisper_cpp" },
  { value: "parakeet_tdt", label: "Parakeet TDT", requiresApiKey: false, credentialKey: "", requiresModels: "parakeet_tdt" },
  { value: "deepgram", label: "Deepgram", requiresApiKey: true, credentialKey: "deepgram" },
  { value: "whisper_api", label: "Whisper API", requiresApiKey: true, credentialKey: "whisper_api" },
  {
    value: "azure_speech",
    label: "Azure Speech",
    requiresApiKey: true,
    credentialKey: "azure_speech",
    needsRegion: true,
    regionCredentialKey: "azure_speech_region",
  },
  {
    value: "azure_mai_streaming",
    label: "Azure MAI Streaming",
    requiresApiKey: true,
    credentialKey: "azure_mai_streaming",
    needsRegion: true,
    regionCredentialKey: "azure_mai_streaming_region",
    defaultRegion: "swedencentral",
    regionOptions: AZURE_MAI_REGIONS,
  },
  { value: "groq_whisper", label: "Groq Whisper", requiresApiKey: true, credentialKey: "groq_whisper" },
  { value: "cartesia", label: "Cartesia", requiresApiKey: true, credentialKey: "cartesia" },
  { value: "openai_live", label: "OpenAI Live", requiresApiKey: true, credentialKey: WHISPER_API_KEY },
];

type ConnectionStatus = "idle" | "testing" | "success" | "error";
type BadgeVariant = "ready" | "warning" | "error";
interface BadgeState { text: string; variant: BadgeVariant }

export function STTSettings() {
  const t = useT("settings-stt");
  const secretStore = useSecretStore();
  const sttProvider = useConfigStore((s) => s.sttProvider);
  const setConfigSTTProvider = useConfigStore((s) => s.setSTTProvider);
  const meetingAudioConfig = useConfigStore((s) => s.meetingAudioConfig);
  const setMeetingAudioConfig = useConfigStore((s) => s.setMeetingAudioConfig);
  const setupIssues = useSttSetupIssues();
  const sttLanguage = useConfigStore((s) => s.sttLanguage);
  const setSTTLanguage = useConfigStore((s) => s.setSTTLanguage);
  const activeWhisperModel = useConfigStore((s) => s.activeWhisperModel);
  const deepgramModel = useConfigStore((s) => s.deepgramConfig.model);
  // Persisted: providers whose key has been saved + tested successfully
  const verifiedCloudProviders = useConfigStore((s) => s.verifiedCloudProviders);
  const setVerifiedCloudProviders = useConfigStore((s) => s.setVerifiedCloudProviders);

  // Starts on the provider "You" actually uses (Audio & Devices can change it).
  const youProvider = meetingAudioConfig?.you.stt_provider;
  const [selectedProvider, setSelectedProvider] =
    useState<STTProviderType>(youProvider ?? sttProvider);
  const selectedProviderRef = useRef(selectedProvider);
  useEffect(() => {
    if (youProvider && youProvider !== selectedProviderRef.current) {
      selectedProviderRef.current = youProvider;
      setSelectedProvider(youProvider);
    }
  }, [youProvider]);
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [hasStoredKey, setHasStoredKey] = useState(false);
  const [credentialStateProvider, setCredentialStateProvider] =
    useState<STTProviderType | null>(null);
  const [credentialStateLoading, setCredentialStateLoading] = useState(false);
  // keyDirty: user has typed a new key that differs from stored — show Save & Test
  const [keyDirty, setKeyDirty] = useState(false);
  const keyDirtyRef = useRef(false);
  keyDirtyRef.current = keyDirty;
  const prevProviderRef = useRef<STTProviderType | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("idle");
  const [statusMessage, setStatusMessage] = useState("");

  const [azureRegion, setAzureRegion] = useState("eastus");
  const [azureMaiRegion, setAzureMaiRegion] = useState("swedencentral");

  // Whisper API: optional custom OpenAI-compatible endpoint + model (non-secret).
  const [whisperBaseUrl, setWhisperBaseUrl] = useState("");
  const [whisperModel, setWhisperModel] = useState("");
  const [whisperDirty, setWhisperDirty] = useState(false);
  const [whisperLoaded, setWhisperLoaded] = useState(false);
  const [whisperEndpointError, setWhisperEndpointError] = useState("");
  // Stored endpoint / OpenAI key presence, for the provider badge (any selected provider).
  const [whisperSavedBaseUrl, setWhisperSavedBaseUrl] = useState("");
  const [whisperStoredKey, setWhisperStoredKey] = useState(false);
  // Last values written to the credential store, to skip no-op blur saves.
  const savedWhisperRef = useRef({ baseUrl: "", model: "" });
  // The blur save in flight (Save & Test waits for it before reading the saved state).
  const whisperSaveRef = useRef<Promise<void>>(Promise.resolve());
  // Bumped on every config edit; a Save & Test that finishes under an older value is ignored.
  const whisperRevisionRef = useRef(0);

  const [localEngines, setLocalEngines] = useState<LocalSTTEngineInfo[]>([]);
  const activeParakeetModel = useConfigStore((s) =>
    s.activeModelPerEngine.parakeet_tdt ?? "parakeet-tdt-0.6b-v3-int8"
  );
  const activeOrtStreamingModel = useConfigStore((s) => s.activeModelPerEngine.ort_streaming);

  // The "You" side as meetings will run it; before the audio setup exists, the picker's choice.
  const youSide = meetingAudioConfig
    ? { provider: meetingAudioConfig.you.stt_provider, localModel: meetingAudioConfig.you.local_model_id }
    : { provider: selectedProvider, localModel: undefined };
  const autoModels = { deepgram: deepgramModel, whisperCpp: activeWhisperModel, parakeet: activeParakeetModel, ortStreaming: activeOrtStreamingModel };
  const autoDetectionSelected = sttLanguage === AUTO_STT_LANGUAGE;
  const inPerson = useMeetingStore((s) => skipYouStt(s.audioMode));
  // This page picks the "You" provider; the "Them" side is set in Audio & Devices.
  // A side with a language of its own is judged by that one, not the shared one.
  const youAuto = sideLanguage(meetingAudioConfig?.you, sttLanguage) === AUTO_STT_LANGUAGE;
  const themAuto = sideLanguage(meetingAudioConfig?.them, sttLanguage) === AUTO_STT_LANGUAGE;
  // Whatever sets a side to Auto-detect (the shared language or its own) can run into it.
  const autoProblems = [
    inPerson || !youAuto ? null : autoDetectProblem(youSide, autoModels, t("setup.side.you")),
    meetingAudioConfig && themAuto
      ? autoDetectProblem(
          { provider: meetingAudioConfig.them.stt_provider, localModel: meetingAudioConfig.them.local_model_id },
          autoModels,
          inPerson ? t("language.roomSet") : t("language.themSet"),
        )
      : null,
  ].filter((p): p is string => p !== null);
  const showAutoDetectionWarning = autoProblems.length > 0;

  // The hints below follow the language "You" is transcribed in: its own, else the shared one.
  const youLanguage = sideLanguage(meetingAudioConfig?.you, sttLanguage);
  const languageHint = sideLanguageHint(
    {
      provider: selectedProvider,
      localModel: meetingAudioConfig?.you.stt_provider === selectedProvider ? meetingAudioConfig.you.local_model_id : undefined,
    },
    youLanguage,
    autoModels,
  );
  // Sides with a language of their own, which this shared setting doesn't decide.
  const ownLanguageNotes = (
    [
      meetingAudioConfig?.you.language && !inPerson ? { name: t("setup.side.you"), language: meetingAudioConfig.you.language } : null,
      meetingAudioConfig?.them.language
        ? { name: inPerson ? t("setup.side.room") : t("setup.side.them"), language: meetingAudioConfig.them.language }
        : null,
    ].filter((note) => note !== null)
  ).map((note) => t("language.ownNote", { side: note.name, language: sttLanguageName(note.language) }));

  const currentProviderOption = PROVIDER_OPTIONS.find(
    (p) => p.value === selectedProvider
  );
  const credentialStateReady = credentialStateProvider === selectedProvider;
  const isWhisperApi = selectedProvider === "whisper_api";
  const isOpenAiLive = selectedProvider === OPENAI_LIVE;
  // A custom endpoint makes the API key optional (local servers usually need none).
  const whisperEndpointSet = isWhisperApi && isCustomWhisperEndpoint(whisperBaseUrl);
  // While a Whisper test runs its inputs are locked, so the result matches what is saved.
  const whisperTesting = isWhisperApi && connectionStatus === "testing";
  // The OpenAI key and a custom server's key live in separate slots; the OpenAI
  // key is never used for a custom endpoint.
  const activeCredentialKey = whisperEndpointSet
    ? WHISPER_API_CUSTOM_KEY
    : currentProviderOption?.credentialKey;
  const shownApiKey = credentialStateReady ? apiKey : "";
  const shownHasStoredKey = credentialStateReady && hasStoredKey;
  const shownKeyDirty = credentialStateReady && keyDirty;
  const shownConnectionStatus = credentialStateReady ? connectionStatus : "idle";
  const credentialsAreLoading =
    currentProviderOption?.requiresApiKey === true &&
    (!credentialStateReady || credentialStateLoading);
  const showMaiKeyReentryHint =
    selectedProvider === "azure_mai_streaming" &&
    shownHasStoredKey &&
    shownKeyDirty &&
    !shownApiKey.trim();

  // ── Load readiness state ──

  const loadLocalEngines = useCallback(async () => {
    try {
      const data = await listLocalSTTEngines();
      setLocalEngines(data);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    loadLocalEngines();
  }, [loadLocalEngines]);

  // Refresh engine readiness whenever any model download completes
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    listen<{ status: string }>("model_download_progress", (event) => {
      if (event.payload.status === "complete") {
        loadLocalEngines();
      }
    }).then((fn) => { unlisten = fn; });
    return () => { unlisten?.(); };
  }, [loadLocalEngines]);

  // ── Badge & readiness logic ──

  function getEngineDownloadedModels(engineId: string) {
    const engine = localEngines.find((e) => e.engine === engineId);
    if (!engine) return [];
    return engine.models.filter(
      (m) => !m.id.startsWith("binary-") && m.is_downloaded
    );
  }

  function getBadgeState(p: ProviderOption): BadgeState {
    if (p.alwaysReady) return { text: t("provider.badge.ready"), variant: "ready" };

    if (p.requiresApiKey) {
      // Verified = key was saved+tested successfully (persisted across page navigations)
      if (verifiedCloudProviders.includes(p.value)) return { text: t("provider.badge.ready"), variant: "ready" };
      if (p.value === "whisper_api" && (whisperSavedBaseUrl !== "" || whisperStoredKey)) {
        return { text: t("provider.badge.notTested"), variant: "warning" };
      }
      if (p.value === OPENAI_LIVE && whisperStoredKey) return { text: t("provider.badge.notTested"), variant: "warning" };
      return { text: t("provider.badge.noKey"), variant: "error" };
    }

    if (p.requiresModels) {
      const downloaded = getEngineDownloadedModels(p.requiresModels);
      if (downloaded.length === 0) return { text: t("provider.badge.noModel"), variant: "error" };
      return { text: t("provider.badge.ready"), variant: "ready" };
    }

    return { text: t("provider.badge.ready"), variant: "ready" };
  }

  function isProviderReady(p: ProviderOption): boolean {
    return getBadgeState(p).variant === "ready";
  }

  // ── Key loading (load stored key display when switching providers) ──

  useEffect(() => {
    let cancelled = false;
    const loadKeyForProvider = async () => {
      whisperRevisionRef.current += 1;
      // Switching a Whisper endpoint on or off swaps the key slot but keeps a key being typed.
      const providerChanged = prevProviderRef.current !== selectedProvider;
      prevProviderRef.current = selectedProvider;
      const keepTyped = !providerChanged && keyDirtyRef.current;
      setCredentialStateProvider(selectedProvider);
      setCredentialStateLoading(currentProviderOption?.requiresApiKey === true);
      if (!keepTyped) {
        setApiKey("");
        setKeyDirty(false);
      }
      setShowApiKey(false);
      setHasStoredKey(false);
      setConnectionStatus("idle");
      setStatusMessage("");

      if (!currentProviderOption?.requiresApiKey) {
        setCredentialStateLoading(false);
        return;
      }

      const credKey = activeCredentialKey;
      if (!credKey) {
        setCredentialStateLoading(false);
        return;
      }

      if (selectedProvider === "azure_mai_streaming") {
        setAzureMaiRegion(currentProviderOption.defaultRegion ?? "swedencentral");
      }

      try {
        const keyExists = await hasApiKey(credKey);
        if (cancelled) return;
        setHasStoredKey(keyExists);
        // MAI keys are write-only in the UI: discover presence, but never
        // read the long-lived secret back into JavaScript or the input field.
        if (keyExists && selectedProvider !== "azure_mai_streaming" && !keepTyped) {
          const stored = await getApiKey(credKey);
          if (cancelled) return;
          if (stored) setApiKey(stored);
        }
      } catch (e) {
        if (!cancelled) console.warn("Failed to load STT API key:", e);
      }

      if (cancelled) return;
      if (currentProviderOption.needsRegion && currentProviderOption.regionCredentialKey) {
        try {
          const regionExists = await hasApiKey(currentProviderOption.regionCredentialKey);
          if (cancelled) return;
          if (regionExists) {
            const stored = await getApiKey(currentProviderOption.regionCredentialKey);
            if (cancelled) return;
            if (stored) {
              if (selectedProvider === "azure_mai_streaming") setAzureMaiRegion(stored);
              else setAzureRegion(stored);
            }
          }
        } catch (e) {
          if (!cancelled) console.warn("Failed to load speech region:", e);
        }
      }
      if (!cancelled) setCredentialStateLoading(false);
    };
    void loadKeyForProvider();
    return () => {
      cancelled = true;
    };
  }, [
    selectedProvider,
    activeCredentialKey,
    currentProviderOption?.requiresApiKey,
    currentProviderOption?.needsRegion,
    currentProviderOption?.regionCredentialKey,
    currentProviderOption?.defaultRegion,
  ]);

  // ── Whisper API endpoint + model (loaded once; the Whisper card shows them whichever provider is selected) ──

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const load = async (credKey: string) =>
          (await hasApiKey(credKey)) ? (await getApiKey(credKey)) ?? "" : "";
        const [baseUrl, model, hasOpenAiKey] = await Promise.all([
          load(WHISPER_API_BASE_URL_KEY),
          load(WHISPER_API_MODEL_KEY),
          hasApiKey(WHISPER_API_KEY),
        ]);
        if (cancelled) return;
        setWhisperBaseUrl(baseUrl);
        setWhisperModel(model);
        setWhisperSavedBaseUrl(baseUrl);
        setWhisperStoredKey(hasOpenAiKey);
        savedWhisperRef.current = { baseUrl, model };
      } catch (e) {
        if (!cancelled) console.warn("Failed to load Whisper endpoint:", e);
      } finally {
        if (!cancelled) setWhisperLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ── Handlers ──

  const handleProviderChange = useCallback(
    async (provider: STTProviderType) => {
      if (provider === selectedProviderRef.current) return;
      selectedProviderRef.current = provider;
      setSelectedProvider(provider);
      setCredentialStateProvider(provider);
      setCredentialStateLoading(
        PROVIDER_OPTIONS.find((option) => option.value === provider)?.requiresApiKey === true,
      );
      setApiKey("");
      setShowApiKey(false);
      setHasStoredKey(false);
      setKeyDirty(false);
      setConnectionStatus("idle");
      setStatusMessage("");
      try {
        await setSTTProvider(provider);
        setConfigSTTProvider(provider);
        // Sync meetingAudioConfig so useAudioConfigSync hot-swaps the live capture.
        if (meetingAudioConfig && meetingAudioConfig.you.stt_provider !== provider) {
          const { activeModelPerEngine, activeWhisperModel } = useConfigStore.getState();
          const model = activeModelPerEngine[provider]
            ?? (provider === "whisper_cpp" ? activeWhisperModel ?? undefined : undefined);
          setMeetingAudioConfig({
            ...meetingAudioConfig,
            you: { ...meetingAudioConfig.you, stt_provider: provider, local_model_id: model },
          });
        }
      } catch (e) {
        console.error("Failed to set STT provider:", e);
      }
    },
    [setConfigSTTProvider, meetingAudioConfig, setMeetingAudioConfig]
  );

  const updateVerifiedProvider = useCallback((provider: STTProviderType, verified: boolean) => {
    const current = useConfigStore.getState().verifiedCloudProviders;
    const updated = verified
      ? Array.from(new Set([...current, provider]))
      : current.filter((value) => value !== provider);
    setVerifiedCloudProviders(updated);
  }, [setVerifiedCloudProviders]);

  /**
   * Write (or, when empty, delete) the Whisper API endpoint and model.
   * The OpenAI URL is the default, so it is stored as empty.
   */
  const persistWhisperEndpoint = useCallback(async (baseUrl: string, model: string) => {
    const base = isCustomWhisperEndpoint(baseUrl) ? baseUrl.trim() : "";
    const entries: [string, string][] = [
      [WHISPER_API_BASE_URL_KEY, base],
      [WHISPER_API_MODEL_KEY, model.trim()],
    ];
    for (const [credKey, value] of entries) {
      if (value) await storeApiKey(credKey, value);
      else await deleteApiKey(credKey).catch(() => {});
    }
    savedWhisperRef.current = { baseUrl: base, model: model.trim() };
    setWhisperSavedBaseUrl(base);
  }, []);

  /**
   * Save the endpoint/model on blur; a changed endpoint or model must be tested again.
   * Saves are chained so overlapping blurs write in order, and a write that would
   * not change what is stored is skipped. Save & Test awaits the chain's tail.
   */
  const handleSaveWhisperEndpoint = useCallback(() => {
    if (!isValidWhisperBaseUrl(whisperBaseUrl)) {
      setWhisperEndpointError(t("whisperApi.endpointError"));
      return Promise.resolve();
    }
    setWhisperEndpointError("");
    const baseUrl = whisperBaseUrl;
    const model = whisperModel;
    const base = isCustomWhisperEndpoint(baseUrl) ? baseUrl.trim() : "";
    const run = whisperSaveRef.current.then(async () => {
      const saved = savedWhisperRef.current;
      if (saved.baseUrl === base && saved.model === model.trim()) return;
      try {
        await persistWhisperEndpoint(baseUrl, model);
        updateVerifiedProvider("whisper_api", false);
      } catch (e) {
        console.warn("Failed to save Whisper endpoint:", e);
      }
    });
    whisperSaveRef.current = run;
    return run;
  }, [whisperBaseUrl, whisperModel, persistWhisperEndpoint, updateVerifiedProvider, t]);

  /**
   * Whisper API Save & Test. The key is written only when the user typed or
   * cleared it, into the slot for the current endpoint (OpenAI key or the custom
   * server's key). A failed test restores the key slot and the verified flag.
   * The endpoint and model stay saved: the blur save already wrote them.
   */
  const handleWhisperSaveAndTest = useCallback(async () => {
    const provider: STTProviderType = "whisper_api";
    const isStillSelected = () => selectedProviderRef.current === provider;
    const fail = (message: string) => {
      if (!isStillSelected()) return;
      setConnectionStatus("error");
      setStatusMessage(message);
    };

    if (!isValidWhisperBaseUrl(whisperBaseUrl)) {
      setWhisperEndpointError(t("whisperApi.endpointError"));
      fail(t("whisperApi.endpointError"));
      return;
    }
    setWhisperEndpointError("");

    const custom = isCustomWhisperEndpoint(whisperBaseUrl);
    const slot = custom ? WHISPER_API_CUSTOM_KEY : WHISPER_API_KEY;
    const typed = apiKey.trim();
    if (!custom && !typed) {
      fail(t("whisperApi.needKey"));
      return;
    }

    setConnectionStatus("testing");
    setStatusMessage(t("apiKey.status.testing"));
    const revision = whisperRevisionRef.current;
    const isStale = () => whisperRevisionRef.current !== revision;

    // Blur saves may still be writing the endpoint/model: let all of them finish first.
    await whisperSaveRef.current;
    const wasVerified = useConfigStore.getState().verifiedCloudProviders.includes(provider);
    let previousKey: string | null = null;
    let keyWritten = false;
    try {
      if (keyDirty) {
        if (hasStoredKey) previousKey = await getApiKey(slot).catch(() => null);
        keyWritten = true;
        if (typed) await storeApiKey(slot, typed);
        else await deleteApiKey(slot).catch(() => {});
      }
      await persistWhisperEndpoint(whisperBaseUrl, whisperModel);

      const success = await testSTTConnection(provider);
      if (!success) throw new Error(t("apiKey.messages.connectionFailed"));

      // OpenAI Live uses this key too, and hasn't tested the new one.
      if (slot === WHISPER_API_KEY && keyDirty) updateVerifiedProvider(OPENAI_LIVE, false);
      // The config changed while testing: this result is not about what is saved now.
      if (isStale()) return;
      updateVerifiedProvider(provider, true);
      const keyPresent = keyDirty ? typed !== "" : hasStoredKey;
      if (slot === WHISPER_API_KEY) setWhisperStoredKey(keyPresent);
      if (isStillSelected()) {
        setHasStoredKey(keyPresent);
        setKeyDirty(false);
        setWhisperDirty(false);
        setConnectionStatus("success");
        setStatusMessage(t("apiKey.messages.successDot"));
      }
    } catch (e) {
      // Put back the key slot and the verified flag; the endpoint stays saved.
      if (keyWritten) {
        if (previousKey) await storeApiKey(slot, previousKey).catch(() => {});
        else await deleteApiKey(slot).catch(() => {});
      }
      if (isStale()) return;
      updateVerifiedProvider(provider, wasVerified);
      if (isStillSelected() && keyWritten) setHasStoredKey(previousKey !== null);
      fail(e instanceof Error ? e.message : String(e));
    }
  }, [
    apiKey,
    keyDirty,
    hasStoredKey,
    whisperBaseUrl,
    whisperModel,
    persistWhisperEndpoint,
    updateVerifiedProvider,
    t,
  ]);

  /**
   * OpenAI Live Save & Test. Its key is Whisper API's OpenAI key, so a failed test puts
   * the previous key back, and a new key makes Whisper API "not tested" again.
   */
  const handleOpenAiLiveSaveAndTest = useCallback(async () => {
    const provider: STTProviderType = OPENAI_LIVE;
    const isStillSelected = () => selectedProviderRef.current === provider;
    const typed = apiKey.trim();
    if (!typed) return;
    setConnectionStatus("testing");
    setStatusMessage(t("apiKey.status.testing"));
    let previousKey: string | null = null;
    let keyWritten = false;
    try {
      if (keyDirty) {
        if (hasStoredKey) previousKey = await getApiKey(WHISPER_API_KEY);
        keyWritten = typed !== previousKey;
        if (keyWritten) await storeApiKey(WHISPER_API_KEY, typed);
      }
      const success = await testSTTConnection(provider);
      if (!success) throw new Error(t("apiKey.messages.connectionFailed"));
      updateVerifiedProvider(provider, true);
      if (keyWritten && !isCustomWhisperEndpoint(savedWhisperRef.current.baseUrl)) updateVerifiedProvider("whisper_api", false);
      setWhisperStoredKey(true);
      if (isStillSelected()) {
        setHasStoredKey(true);
        setKeyDirty(false);
        setConnectionStatus("success");
        setStatusMessage(t("apiKey.messages.success"));
      }
    } catch (e) {
      if (keyWritten) {
        if (previousKey) await storeApiKey(WHISPER_API_KEY, previousKey).catch(() => {});
        else await deleteApiKey(WHISPER_API_KEY).catch(() => {});
      } else {
        updateVerifiedProvider(provider, false);
      }
      if (isStillSelected()) {
        setConnectionStatus("error");
        setStatusMessage(t("apiKey.messages.testFailed", { error: e instanceof Error ? e.message : String(e) }));
      }
    }
  }, [apiKey, keyDirty, hasStoredKey, updateVerifiedProvider, t]);

  /** Save & Test: test key first, only persist on success. */
  const handleSaveAndTest = useCallback(async () => {
    if (!apiKey.trim() || !currentProviderOption?.credentialKey) return;

    const provider = selectedProvider;
    const option = currentProviderOption;
    const isStillSelected = () => selectedProviderRef.current === provider;
    setConnectionStatus("testing");
    setStatusMessage(t("apiKey.status.testing"));

    // Unlike the legacy Azure Speech path below, MAI credentials are passed
    // directly to its probe and only persisted after a successful response.
    if (provider === "azure_mai_streaming") {
      const key = apiKey.trim();
      const region = azureMaiRegion.trim();
      if (!region || !option.regionCredentialKey) {
        setConnectionStatus("error");
        setStatusMessage(t("apiKey.messages.chooseRegion"));
        return;
      }
      try {
        const success = await testAzureMaiConnection(key, region);
        if (!success) {
          if (isStillSelected()) {
            setConnectionStatus("error");
            setStatusMessage(
              hasStoredKey
                ? t("apiKey.messages.keptCreds")
                : t("apiKey.messages.notSavedCreds"),
            );
          }
          return;
        }

        await storeApiKey(option.credentialKey, key);
        await storeApiKey(option.regionCredentialKey, region);
        updateVerifiedProvider(provider, true);
        if (!isStillSelected()) return;
        setHasStoredKey(true);
        setKeyDirty(false);
        setConnectionStatus("success");
        setStatusMessage(t("apiKey.messages.success"));
      } catch (e) {
        if (isStillSelected()) {
          setConnectionStatus("error");
          setStatusMessage(t("apiKey.messages.testFailed", { error: e instanceof Error ? e.message : String(e) }));
        }
      }
      return;
    }

    // Legacy cloud-provider flow remains unchanged.
    try {
      // Temporarily store so the backend can read it during test
      await storeApiKey(option.credentialKey, apiKey.trim());
      if (option.needsRegion && azureRegion.trim()) {
        await storeApiKey("azure_speech_region", azureRegion.trim());
      }

      const success = await testSTTConnection(provider);
      if (success) {
        updateVerifiedProvider(provider, true);
        if (isStillSelected()) {
          setHasStoredKey(true);
          setKeyDirty(false);
          setConnectionStatus("success");
          setStatusMessage(t("apiKey.messages.success"));
        }
      } else {
        // Remove the key we temporarily stored — test failed
        await deleteApiKey(option.credentialKey).catch(() => {});
        updateVerifiedProvider(provider, false);
        if (isStillSelected()) {
          setHasStoredKey(false);
          setConnectionStatus("error");
          setStatusMessage(t("apiKey.messages.keyNotSaved"));
        }
      }
    } catch (e) {
      await deleteApiKey(option.credentialKey).catch(() => {});
      updateVerifiedProvider(provider, false);
      if (isStillSelected()) {
        setHasStoredKey(false);
        setConnectionStatus("error");
        setStatusMessage(t("apiKey.messages.testFailed", { error: String(e) }));
      }
    }
  }, [
    apiKey,
    azureRegion,
    azureMaiRegion,
    selectedProvider,
    currentProviderOption,
    hasStoredKey,
    updateVerifiedProvider,
    t,
  ]);

  const handleClearApiKey = useCallback(async () => {
    const provider = selectedProvider;
    const option = currentProviderOption;
    if (!option?.credentialKey) return;
    const slot = activeCredentialKey ?? option.credentialKey;
    whisperRevisionRef.current += 1;
    try { await deleteApiKey(slot); } catch { /* ok */ }
    if (slot === WHISPER_API_KEY) {
      setWhisperStoredKey(false);
      // Whisper API and OpenAI Live lose the same key. A custom Whisper endpoint doesn't need it.
      updateVerifiedProvider(OPENAI_LIVE, false);
      if (!isCustomWhisperEndpoint(savedWhisperRef.current.baseUrl)) updateVerifiedProvider("whisper_api", false);
    }
    if (provider === "azure_mai_streaming" && option.regionCredentialKey) {
      try { await deleteApiKey(option.regionCredentialKey); } catch { /* ok */ }
    }
    updateVerifiedProvider(provider, false);
    if (selectedProviderRef.current === provider) {
      setApiKey("");
      setHasStoredKey(false);
      setKeyDirty(false);
      setConnectionStatus("idle");
      setStatusMessage("");
    }
  }, [
    currentProviderOption,
    activeCredentialKey,
    selectedProvider,
    updateVerifiedProvider,
  ]);

  const handleSaveRegion = useCallback(async () => {
    if (!azureRegion.trim()) return;
    try {
      await storeApiKey("azure_speech_region", azureRegion.trim());
    } catch (e) {
      console.warn("Failed to save Azure region:", e);
    }
  }, [azureRegion]);

  /** Test Connection — only for local/always-ready providers; cloud uses handleSaveAndTest. */
  const handleTestConnection = useCallback(async () => {
    setConnectionStatus("testing");
    setStatusMessage(t("connection.testing"));

    try {
      if (currentProviderOption?.requiresModels) {
        const engines = await listLocalSTTEngines();
        setLocalEngines(engines);
        const eng = engines.find((e) => e.engine === currentProviderOption.requiresModels);
        const downloaded = eng?.models.filter((m) => m.is_downloaded && !m.id.startsWith("binary-")) ?? [];
        if (downloaded.length === 0) {
          setConnectionStatus("error");
          setStatusMessage(t("connection.noModel"));
          return;
        }
        setConnectionStatus("success");
        setStatusMessage(t("connection.readyModels", { count: downloaded.length }));
        return;
      }

      const success = await testSTTConnection(selectedProvider);
      setConnectionStatus(success ? "success" : "error");
      setStatusMessage(success ? t("connection.ready") : t("connection.failed"));
    } catch (e) {
      setConnectionStatus("error");
      setStatusMessage(t("apiKey.messages.testFailed", { error: String(e) }));
    }
  }, [selectedProvider, currentProviderOption, t]);

  // Does the selected provider need an inline model panel?
  const showModelPanel = !!currentProviderOption?.requiresModels;
  const modelEngineId = currentProviderOption?.requiresModels;
  const providerName = (value: string) => PROVIDER_OPTIONS.find((o) => o.value === value)?.label ?? value;
  const keyLabel = whisperEndpointSet ? t("apiKey.labelOptional") : t("apiKey.label");
  const liveTesting = isOpenAiLive && shownConnectionStatus === "testing";
  const keyBusy = whisperTesting || liveTesting || (selectedProvider === "azure_mai_streaming" && shownConnectionStatus === "testing");
  const showSaveTest =
    shownKeyDirty ||
    (!shownHasStoredKey && shownApiKey.trim()) ||
    // The key may have been saved for Whisper API and never tried here.
    (isOpenAiLive && shownHasStoredKey && !verifiedCloudProviders.includes(OPENAI_LIVE)) ||
    (credentialStateReady && isWhisperApi && (whisperDirty || (whisperEndpointSet && !verifiedCloudProviders.includes("whisper_api"))));

  return (
    <div className="space-y-6">
      {/* A side whose saved engine cannot run is kept as chosen: it needs a model or another choice */}
      {(setupIssues.you || setupIssues.them) && meetingAudioConfig && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
          <div className="text-xs leading-relaxed text-amber-200/80">
            <p>
              <span className="font-semibold text-amber-400">{t("setup.title")}</span> {t("setup.body")}
            </p>
            <ul className="mt-1 list-disc pl-4">
              {(["you", "them"] as const).map((side) => {
                const issue = setupIssues[side];
                if (!issue) return null;
                return (
                  <li key={side}>
                    {t("setup.item", {
                      side: t(`setup.side.${side}`),
                      provider: providerName(meetingAudioConfig[side].stt_provider),
                      issue: t(`setup.reason.${issue.reason}`),
                    })}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {/* Provider selection, grouped by where the audio goes */}
      <SettingsSection title={t("provider.title")} description={t("provider.description")}>
        {STT_GROUPS.filter((group) => PROVIDER_OPTIONS.some((p) => sttGroup(p.value) === group.id && sttEngineOffered(p.value))).map((group) => (
          <SettingRow
            key={group.id}
            layout="stacked"
            label={t(`provider.groups.${group.id}.label`)}
            description={t(`provider.groups.${group.id}.note`)}
            help={{ term: "onPcVsOnline", title: t(`provider.groups.${group.id}.label`), body: t(`provider.groups.${group.id}.help`) }}
          >
            <div className="grid grid-cols-2 gap-2">
              {PROVIDER_OPTIONS.filter((p) => sttGroup(p.value) === group.id && sttEngineOffered(p.value)).map((p) => (
                <ProviderCard
                  key={p.value}
                  provider={p}
                  description={t(`provider.${p.value}.description`)}
                  help={t(`provider.${p.value}.help`)}
                  isSelected={selectedProvider === p.value}
                  badge={getBadgeState(p)}
                  onClick={() => handleProviderChange(p.value)}
                />
              ))}
            </div>
          </SettingRow>
        ))}
      </SettingsSection>

      {/* Inline Model Panel — shown when the selected provider needs models */}
      {showModelPanel && modelEngineId && (
        <SettingsSection
          title={t("models.title", { provider: currentProviderOption?.label })}
          description={t("models.description")}
          action={<HardDrive className="h-4 w-4 text-primary/80" aria-hidden />}
        >
          <LocalModelManager engineFilter={modelEngineId} />
        </SettingsSection>
      )}

      {/* Whisper API: optional custom OpenAI-compatible endpoint + model (above the key card) */}
      {isWhisperApi && (
        <SettingsSection title={t("whisperApi.title")}>
          <SettingRow
            layout="stacked"
            label={t("whisperApi.endpoint.label")}
            description={t("whisperApi.endpoint.description")}
            help={{ body: t("whisperApi.endpoint.help"), defaultValue: t("whisperApi.endpoint.default") }}
          >
            {({ controlId, describedBy }) => (
              <div>
                <input
                  id={controlId}
                  type="text"
                  value={whisperBaseUrl}
                  disabled={!whisperLoaded || whisperTesting}
                  onChange={(e) => {
                    whisperRevisionRef.current += 1;
                    setWhisperBaseUrl(e.target.value);
                    setWhisperDirty(true);
                    setWhisperEndpointError("");
                    setConnectionStatus("idle");
                    setStatusMessage("");
                  }}
                  onBlur={handleSaveWhisperEndpoint}
                  placeholder={t("whisperApi.endpoint.placeholder")}
                  aria-invalid={whisperEndpointError ? true : undefined}
                  aria-describedby={[whisperEndpointError ? "stt-whisper-endpoint-error" : null, describedBy].filter(Boolean).join(" ")}
                  className={`${FIELD} aria-[invalid=true]:border-destructive`}
                />
                {whisperEndpointError && (
                  <p id="stt-whisper-endpoint-error" role="alert" className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive">
                    <XCircle className="h-3 w-3" aria-hidden />
                    {whisperEndpointError}
                  </p>
                )}
              </div>
            )}
          </SettingRow>
          <SettingRow
            layout="stacked"
            label={t("whisperApi.model.label")}
            description={t("whisperApi.model.description")}
            help={{ body: t("whisperApi.model.help"), defaultValue: t("whisperApi.model.default") }}
          >
            {({ controlId, describedBy }) => (
              <input
                id={controlId}
                type="text"
                value={whisperModel}
                disabled={!whisperLoaded || whisperTesting}
                onChange={(e) => {
                  whisperRevisionRef.current += 1;
                  setWhisperModel(e.target.value);
                  setWhisperDirty(true);
                  setConnectionStatus("idle");
                  setStatusMessage("");
                }}
                onBlur={handleSaveWhisperEndpoint}
                placeholder={t("whisperApi.model.placeholder")}
                aria-describedby={describedBy}
                className={FIELD}
              />
            )}
          </SettingRow>
        </SettingsSection>
      )}

      {/* API Key — cloud providers only. Save & Test flow: test first, persist only on success. */}
      {currentProviderOption?.requiresApiKey && (
        <SettingsSection>
          <SettingRow
            layout="stacked"
            label={keyLabel}
            help={{ body: whisperEndpointSet ? t("apiKey.helpOptional", secretStore) : t("apiKey.help", secretStore), defaultValue: t("apiKey.default") }}
          >
            {({ controlId }) => (
              <div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      id={controlId}
                      type={showApiKey ? "text" : "password"}
                      disabled={credentialsAreLoading || keyBusy}
                      value={shownApiKey}
                      onChange={(e) => {
                        whisperRevisionRef.current += 1;
                        setApiKey(e.target.value);
                        setKeyDirty(true);
                        setConnectionStatus("idle");
                        setStatusMessage("");
                      }}
                      placeholder={
                        credentialsAreLoading
                          ? t("apiKey.placeholder.loading")
                          : shownHasStoredKey && showMaiKeyReentryHint
                            ? t("apiKey.placeholder.mai")
                            : shownHasStoredKey && !shownKeyDirty
                              ? t("apiKey.placeholder.stored")
                              : whisperEndpointSet
                                ? t("apiKey.placeholder.optional")
                                : t("apiKey.placeholder.enter", { provider: currentProviderOption.label })
                      }
                      aria-describedby={showMaiKeyReentryHint ? "stt-mai-key-reentry-hint" : undefined}
                      className={`${FIELD} pr-10`}
                    />
                    <Tooltip content={t("apiKey.showHelp")}>
                      <IconButton
                        onClick={() => setShowApiKey(!showApiKey)}
                        className="absolute right-1 top-1/2 -translate-y-1/2"
                        aria-label={showApiKey ? t("apiKey.hide") : t("apiKey.show")}
                        aria-pressed={showApiKey}
                      >
                        {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </IconButton>
                    </Tooltip>
                  </div>

                  {/* Save & Test — shown whenever user has typed a key */}
                  {showSaveTest && (
                    <Tooltip content={t("apiKey.saveTestHelp")}>
                      <Button
                        variant="primary"
                        onClick={isWhisperApi ? handleWhisperSaveAndTest : isOpenAiLive ? handleOpenAiLiveSaveAndTest : handleSaveAndTest}
                        disabled={(!shownApiKey.trim() && !whisperEndpointSet) || shownConnectionStatus === "testing" || credentialsAreLoading}
                      >
                        {shownConnectionStatus === "testing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
                        {t("apiKey.saveTest")}
                      </Button>
                    </Tooltip>
                  )}

                  {/* Clear — only if key is stored and verified, and user hasn't started typing a new one */}
                  {shownHasStoredKey && (selectedProvider === "azure_mai_streaming" ? !shownApiKey.trim() : !shownKeyDirty) && (
                    <Tooltip content={t("apiKey.clearHelp")}>
                      <Button variant="quiet" onClick={handleClearApiKey} disabled={whisperTesting || liveTesting} className="text-destructive">
                        <Trash2 className="h-3.5 w-3.5" />
                        {t("apiKey.clear")}
                      </Button>
                    </Tooltip>
                  )}
                </div>

                {/* Status feedback */}
                <div className="mt-2 min-h-[18px]" role="status" aria-live="polite">
                  {credentialsAreLoading && <p className="text-xs text-muted-foreground">{t("apiKey.status.loading")}</p>}
                  {!credentialsAreLoading && shownConnectionStatus === "success" && (
                    <div className="flex items-center gap-1.5 text-xs text-success">
                      <CheckCircle className="h-3 w-3" aria-hidden />
                      {statusMessage}
                    </div>
                  )}
                  {!credentialsAreLoading && shownConnectionStatus === "testing" && (
                    <p className="text-xs text-muted-foreground">{t("apiKey.status.testing")}</p>
                  )}
                  {!credentialsAreLoading && shownConnectionStatus === "error" && (
                    <div className="flex items-center gap-1.5 text-xs text-destructive">
                      <XCircle className="h-3 w-3" aria-hidden />
                      {statusMessage}
                    </div>
                  )}
                  {!credentialsAreLoading && shownConnectionStatus === "idle" && shownHasStoredKey && !shownKeyDirty && (
                    <p className="text-xs text-success/70">
                      {selectedProvider === "azure_mai_streaming"
                        ? t("apiKey.status.maiStored")
                        : (isWhisperApi || isOpenAiLive) && !verifiedCloudProviders.includes(selectedProvider)
                          ? t("apiKey.status.storedUntested")
                          : t("apiKey.status.verified")}
                    </p>
                  )}
                  {!credentialsAreLoading && shownConnectionStatus === "idle" && shownHasStoredKey && showMaiKeyReentryHint && (
                    <p id="stt-mai-key-reentry-hint" className="text-xs text-muted-foreground">
                      {t("apiKey.status.maiReenter")}
                    </p>
                  )}
                  {!credentialsAreLoading && shownConnectionStatus === "idle" && !shownHasStoredKey && (
                    <p className="text-xs text-muted-foreground">
                      {whisperEndpointSet ? t("apiKey.status.testEndpoint") : t("apiKey.status.enterThenTest")}
                    </p>
                  )}
                  {!credentialsAreLoading &&
                    whisperEndpointSet &&
                    isInsecureRemoteHttp(whisperBaseUrl) &&
                    (shownApiKey.trim() || shownHasStoredKey) && <p className="text-xs text-warning">{t("whisperApi.insecure")}</p>}
                </div>
              </div>
            )}
          </SettingRow>
        </SettingsSection>
      )}

      {/* Azure Region Input */}
      {currentProviderOption?.needsRegion && (
        <SettingsSection>
          <SettingRow
            layout="stacked"
            label={selectedProvider === "azure_mai_streaming" ? t("region.labelMai") : t("region.labelAzure")}
            description={selectedProvider === "azure_mai_streaming" ? t("region.descriptionMai") : t("region.descriptionAzure")}
            help={
              selectedProvider === "azure_mai_streaming"
                ? { body: t("region.helpMai"), defaultValue: t("region.defaultMai") }
                : { body: t("region.helpAzure"), defaultValue: t("region.defaultAzure") }
            }
          >
            {({ controlId, describedBy }) => {
              const described = [describedBy, showMaiKeyReentryHint ? "stt-mai-key-reentry-hint" : null].filter(Boolean).join(" ") || undefined;
              return currentProviderOption.regionOptions ? (
                <Select
                  label={t("region.labelMai")}
                  value={azureMaiRegion}
                  disabled={shownConnectionStatus === "testing"}
                  onChange={(value) => {
                    setAzureMaiRegion(value);
                    if (selectedProvider === "azure_mai_streaming") setKeyDirty(true);
                    setConnectionStatus("idle");
                    setStatusMessage("");
                  }}
                  describedBy={described}
                  options={currentProviderOption.regionOptions.map((region) => ({
                    value: region,
                    label: t("region.option", { label: t(`region.${region}`), value: region }),
                  }))}
                />
              ) : (
                <input
                  id={controlId}
                  type="text"
                  value={azureRegion}
                  onChange={(e) => setAzureRegion(e.target.value)}
                  onBlur={handleSaveRegion}
                  aria-describedby={described}
                  placeholder={t("region.placeholder")}
                  className={FIELD}
                />
              );
            }}
          </SettingRow>
        </SettingsSection>
      )}

      {selectedProvider === "azure_mai_streaming" && (
        <SettingsSection
          title={t("mai.title")}
          action={
            <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-meta font-semibold text-warning">
              {t("mai.preview")}
            </span>
          }
        >
          <div>
            <dl className="grid gap-2 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">{t("mai.model")}</dt>
                <dd className="font-medium text-foreground">{AZURE_MAI_MODEL}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("mai.resource")}</dt>
                <dd className="font-medium text-foreground">{t("mai.resourceValue")}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t("mai.note")}</p>
          </div>
          <SettingRow label={t("mai.guide.label")} description={t("mai.guide.description")} help={{ body: t("mai.guide.help") }}>
            <Button
              variant="quiet"
              size="sm"
              onClick={() => void open(AZURE_MAI_GUIDE_URL).catch((error) => console.warn("Failed to open Azure MAI guide:", error))}
            >
              {t("mai.guide.open")}
              <ExternalLink aria-hidden="true" className="h-3 w-3" />
            </Button>
          </SettingRow>
        </SettingsSection>
      )}

      {/* Universal Pause Detection */}
      <PauseThresholdSetting />

      {/* Deepgram Advanced Settings — shown when Deepgram is selected */}
      {selectedProvider === "deepgram" && <DeepgramAdvancedSettings />}

      {/* Groq Whisper Settings — shown when Groq is selected */}
      {selectedProvider === "groq_whisper" && <GroqAdvancedSettings />}

      {/* Whisper.cpp Dual-Pass Settings */}
      {selectedProvider === "whisper_cpp" && <DualPassSettings />}

      {/* Language Selection */}
      <SettingsSection>
        <SettingRow
          layout="stacked"
          label={t("language.label")}
          help={{ body: t("language.help"), defaultValue: sttLanguageName("en-US") }}
        >
          <div>
            <Select
              filterable
              label={t("language.label")}
              value={sttLanguage}
              onChange={setSTTLanguage}
              describedBy={autoDetectionSelected || showAutoDetectionWarning ? "provider-stt-auto-description" : undefined}
              options={sttLanguageOptions()}
            />
            {(autoDetectionSelected || showAutoDetectionWarning) && (
              <div
                id="provider-stt-auto-description"
                className={`mt-2 space-y-1 text-xs ${showAutoDetectionWarning ? "text-warning" : "text-muted-foreground"}`}
              >
                {showAutoDetectionWarning ? (
                  autoProblems.map((problem) => <p key={problem}>{problem}</p>)
                ) : (
                  <p>
                    {selectedProvider === "azure_mai_streaming"
                      ? t("language.autoMai")
                      : selectedProvider === "deepgram" && isDeepgramNova3(deepgramModel)
                        ? t("language.autoNova3")
                        : t("language.autoOther")}
                  </p>
                )}
              </div>
            )}
            {ownLanguageNotes.map((note) => (
              <p key={note} className="mt-2 text-xs text-muted-foreground">
                {note}
              </p>
            ))}
            {languageHint && (
              <p className={`mt-2 text-xs ${languageHint.tone === "warning" ? "text-warning" : "text-muted-foreground"}`}>{languageHint.text}</p>
            )}
            {selectedProvider === "cartesia" && (youLanguage === AUTO_STT_LANGUAGE || cartesiaSupportsLanguage(youLanguage)) && (
              <p className="mt-2 text-xs text-muted-foreground">{t("language.cartesia")}</p>
            )}
          </div>
        </SettingRow>
      </SettingsSection>

      {/* Test Connection — only for local/always-ready providers; cloud uses Save & Test in the key section */}
      {!currentProviderOption?.requiresApiKey && (
        <SettingsSection title={t("connection.title")}>
          <SettingRow
            label={t("connection.label")}
            description={
              <span role="status">
                {connectionStatus === "success" ? (
                  <span className="inline-flex items-center gap-1 text-success">
                    <CheckCircle className="h-3.5 w-3.5" aria-hidden />
                    {statusMessage}
                  </span>
                ) : connectionStatus === "error" ? (
                  <span className="inline-flex items-center gap-1 text-destructive">
                    <XCircle className="h-3.5 w-3.5" aria-hidden />
                    {statusMessage}
                  </span>
                ) : (
                  t("connection.description")
                )}
              </span>
            }
            help={{ body: t("connection.help") }}
          >
            <Button variant="quiet" onClick={handleTestConnection} disabled={connectionStatus === "testing"}>
              {connectionStatus === "testing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
              {t("connection.button")}
            </Button>
          </SettingRow>
        </SettingsSection>
      )}

      <VoiceNoteEngineSetting
        refreshKey={[hasStoredKey, whisperStoredKey, verifiedCloudProviders.join(), localEngines.flatMap((e) => e.models.filter((m) => m.is_downloaded).map((m) => m.id)).join()].join("|")}
      />
    </div>
  );
}

const FIELD =
  "w-full rounded-lg border border-border/50 bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20 disabled:opacity-60";

// ── Provider Card ──

function ProviderCard({
  provider,
  description,
  help,
  isSelected,
  badge,
  onClick,
}: {
  provider: ProviderOption;
  description: string;
  help: string;
  isSelected: boolean;
  badge: BadgeState;
  onClick: () => void;
}) {
  return (
    <Tooltip content={help}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={isSelected}
        className={`ui-focus relative flex flex-col items-start rounded-xl border p-3 text-left outline-none transition-all duration-150 ${
          isSelected
            ? "border-primary bg-primary/10 ring-1 ring-primary/20 shadow-sm"
            : "border-border/40 bg-card/30 hover:border-border/70 hover:bg-accent/60"
        }`}
      >
        <div className="mb-1 flex w-full items-start justify-between gap-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <ProviderIcon value={provider.value} isSelected={isSelected} />
            <span className={`text-xs font-medium leading-tight ${isSelected ? "text-primary" : "text-foreground"}`}>{provider.label}</span>
          </div>
          <ProviderBadge text={badge.text} variant={badge.variant} />
        </div>
        <span className="text-meta leading-snug text-muted-foreground/70">{description}</span>
      </button>
    </Tooltip>
  );
}

// ── Provider Badge ──

function ProviderBadge({ text, variant }: { text: string; variant: BadgeVariant }) {
  const styles: Record<BadgeVariant, string> = {
    ready: "bg-success/20 text-success border-success/20",
    warning: "bg-warning/20 text-warning border-warning/20",
    error: "bg-destructive/20 text-destructive border-destructive/20",
  };
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[8px] font-semibold tracking-wide ${styles[variant]}`}
    >
      {text}
    </span>
  );
}

// ── Provider icon helper ──

function ProviderIcon({ value, isSelected }: { value: STTProviderType; isSelected?: boolean }) {
  const cls = `h-3.5 w-3.5 shrink-0 ${isSelected ? "text-primary" : "text-muted-foreground"}`;
  switch (value) {
    case "web_speech":
      return <Globe className={cls} aria-hidden />;
    case "windows_native":
      return <Monitor className={cls} aria-hidden />;
    case "whisper_cpp":
    case "sherpa_onnx":
      return <HardDrive className={cls} aria-hidden />;
    case "ort_streaming":
      return <Zap className={cls} aria-hidden />;
    case "parakeet_tdt":
      return <Cpu className={cls} aria-hidden />;
    case "deepgram":
    case "whisper_api":
    case "azure_speech":
    case "azure_mai_streaming":
    case "cartesia":
    case "openai_live":
      return <Cloud className={cls} aria-hidden />;
    case "groq_whisper":
      return <Zap className={cls} aria-hidden />;
    default:
      return <Server className={cls} aria-hidden />;
  }
}
