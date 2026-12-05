// Translation Settings: provider selector with API key management, language config, and behavior toggles.
// Follows the STT/LLM settings pattern: provider grid, API key input, test connection, make active.

import { useState, useEffect, useCallback } from "react";
import { useTranslationStore } from "../stores/translationStore";
import { useConfigStore } from "../stores/configStore";
import {
  setTranslationProvider,
  testTranslationConnection,
  getTranslationLanguages,
  storeApiKey,
  getApiKey,
  hasApiKey,
  deleteApiKey,
} from "../lib/ipc";
import type { TranslationProviderType, TranslationLanguage, TranslationConnectionStatus } from "../lib/types";
import { Globe, Cloud, Server, Layers, Brain, CheckCircle, XCircle, Eye, EyeOff, Loader2, Wifi, Zap, Info } from "lucide-react";
import { OpusMtModelManager } from "./OpusMtModelManager";
import { listOpusMtModels } from "../lib/ipc";
import type { OpusMtModelStatus } from "../lib/types";
import { opusMtDescription } from "../lib/opusMt";
import { backendTextNow } from "../lib/backendMessage";
import { useT } from "../i18n";
import { useSecretStore } from "../lib/secretStore";
import { Button, IconButton, Select, SettingRow, Switch, Tooltip } from "../ui";
import { SettingsSection } from "./SettingsSection";

// ── Provider definitions ──

interface ProviderOption {
  value: TranslationProviderType;
  requiresApiKey: boolean;
  isLocal: boolean;
  credentialKey: string;
  needsRegion?: boolean;
  helpUrl?: string;
}

const LOCAL_PROVIDERS: ProviderOption[] = [
  { value: "opus-mt", requiresApiKey: false, isLocal: true, credentialKey: "" },
  { value: "llm", requiresApiKey: false, isLocal: true, credentialKey: "" },
];

const CLOUD_PROVIDERS: ProviderOption[] = [
  {
    value: "microsoft",
    requiresApiKey: true,
    isLocal: false,
    credentialKey: "translation_microsoft",
    needsRegion: true,
    helpUrl: "https://learn.microsoft.com/en-us/azure/cognitive-services/translator/quickstart-text-rest-api",
  },
  {
    value: "google",
    requiresApiKey: true,
    isLocal: false,
    credentialKey: "translation_google",
    helpUrl: "https://cloud.google.com/translate/docs/setup",
  },
  {
    value: "deepl",
    requiresApiKey: true,
    isLocal: false,
    credentialKey: "translation_deepl",
    helpUrl: "https://www.deepl.com/pro-api",
  },
];

const ALL_PROVIDERS: ProviderOption[] = [...LOCAL_PROVIDERS, ...CLOUD_PROVIDERS];

// ── Languages (comprehensive default list; names come from the catalog by code) ──

const DEFAULT_TARGET_CODES = [
  "af", "ar", "bn", "bg", "zh", "zh-TW", "cs", "da", "nl", "en", "et", "fa", "fi", "fr", "de", "el", "he", "hi", "hu", "id",
  "it", "ja", "ko", "ms", "no", "pl", "pt", "ro", "ru", "sk", "sl", "es", "sv", "th", "tr", "uk", "ur", "vi",
];

// ── Azure Regions ──

const AZURE_REGIONS = [
  "global",
  "eastus",
  "eastus2",
  "westus",
  "westus2",
  "centralus",
  "northeurope",
  "westeurope",
  "southeastasia",
  "eastasia",
  "japaneast",
  "australiaeast",
  "brazilsouth",
  "canadacentral",
  "uksouth",
];

// ── Badge logic ──

type BadgeVariant = "ready" | "available" | "no-key";
interface BadgeState {
  text: string;
  variant: BadgeVariant;
}

const BADGE_STYLES: Record<BadgeVariant, string> = {
  ready: "bg-success/20 text-success border-success/20",
  available: "bg-info/20 text-info border-info/20",
  "no-key": "bg-muted text-muted-foreground border-border/30",
};

// Status dot colors derived from badge variant
const DOT_COLORS: Record<BadgeVariant, string> = {
  ready: "bg-success",
  available: "bg-info",
  "no-key": "bg-muted-foreground/40",
};

type ConnectionStatus = "idle" | "testing" | "success" | "error";

/** Why a connection test failed, in the UI language. */
function connectionErrorText(result: TranslationConnectionStatus): string {
  if (!result.error) return "";
  return backendTextNow({ code: result.error_code ?? "", params: result.error_params ?? {}, message: result.error });
}

/** Brand names, never translated. The LLM provider's name is in the catalog. */
const PROVIDER_NAMES: Record<string, string> = {
  "opus-mt": "OPUS-MT",
  microsoft: "Microsoft Translator",
  google: "Google Translate",
  deepl: "DeepL",
};

const langKey =(code: string) => `lang.${code.replace("-", "_")}`;

// ══════════════════════════════════════════════════════════════

export function TranslationSettings() {
  const t = useT("settings-translation");
  const secretStore = useSecretStore();
  const provider = useTranslationStore((s) => s.provider);
  const setStoreProvider = useTranslationStore((s) => s.setProvider);
  const targetLang = useTranslationStore((s) => s.targetLang);
  const setTargetLang = useTranslationStore((s) => s.setTargetLang);
  const sourceLang = useTranslationStore((s) => s.sourceLang);
  const setSourceLang = useTranslationStore((s) => s.setSourceLang);
  const selectionToolbarEnabled = useTranslationStore((s) => s.selectionToolbarEnabled);
  const setSelectionToolbarEnabled = useTranslationStore((s) => s.setSelectionToolbarEnabled);
  const cacheEnabled = useTranslationStore((s) => s.cacheEnabled);
  const setCacheEnabled = useTranslationStore((s) => s.setCacheEnabled);
  const showPostMeetingTranslation = useConfigStore((s) => s.showPostMeetingTranslation);
  const setShowPostMeetingTranslation = useConfigStore((s) => s.setShowPostMeetingTranslation);

  const [selectedProvider, setSelectedProvider] = useState<TranslationProviderType>(provider);
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [hasStoredKey, setHasStoredKey] = useState(false);
  const [keyDirty, setKeyDirty] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [, setResponseMs] = useState<number | null>(null);
  const [azureRegion, setAzureRegion] = useState("global");
  const [keyStatusMap, setKeyStatusMap] = useState<Record<string, boolean>>({});
  const [availableLanguages, setAvailableLanguages] = useState<TranslationLanguage[]>([]);
  const [testedProviders, setTestedProviders] = useState<Set<string>>(new Set());
  const [opusMtModels, setOpusMtModels] = useState<OpusMtModelStatus[]>([]);

  const providerLabel = (v: string) => (v === "llm" ? t("provider.llm.label") : (PROVIDER_NAMES[v] ?? v));
  const languageName = (code: string) => t(langKey(code), { defaultValue: code });

  // Sync selectedProvider grid when the active provider loads from storage
  // (loadConfig runs async after mount, so useState initial value may be stale)
  useEffect(() => {
    setSelectedProvider(provider);
  }, [provider]);

  const currentProviderOption = ALL_PROVIDERS.find((p) => p.value === selectedProvider);

  // ── Load OPUS-MT model status for badge display + language filtering ──
  // Refreshes when the active provider changes (e.g., after activating a new model)

  const refreshOpusMtModels = useCallback(
    (fresh?: OpusMtModelStatus[]) => {
      const apply = (models: OpusMtModelStatus[]) => {
        setOpusMtModels(models);
        // When OPUS-MT is active, sync targetLang to the active model's target
        if (provider === "opus-mt") {
          const active = models.find((m) => m.is_active);
          if (active && targetLang !== active.definition.target_lang) {
            setTargetLang(active.definition.target_lang);
            setSourceLang(active.definition.source_lang);
          }
        }
      };
      if (fresh) {
        apply(fresh);
      } else {
        listOpusMtModels().then(apply).catch(() => {});
      }
    },
    [provider, targetLang, setTargetLang, setSourceLang],
  );

  useEffect(() => {
    refreshOpusMtModels();
  }, [provider, refreshOpusMtModels]);

  const opusMtDownloadedCount = opusMtModels.filter((m) => m.is_downloaded).length;
  const opusMtHasActive = opusMtModels.some((m) => m.is_active);

  // ── Check which cloud providers have stored keys (for badge display) ──

  useEffect(() => {
    async function checkAllKeys() {
      const status: Record<string, boolean> = {};
      for (const p of CLOUD_PROVIDERS) {
        try {
          status[p.credentialKey] = await hasApiKey(p.credentialKey);
        } catch {
          status[p.credentialKey] = false;
        }
      }
      setKeyStatusMap(status);
    }
    checkAllKeys();
  }, []);

  // ── Fetch languages from active provider on initial load ──

  useEffect(() => {
    async function fetchLanguages() {
      try {
        const langs = await getTranslationLanguages();
        if (langs.length > 0) setAvailableLanguages(langs);
      } catch {
        /* fallback to defaults */
      }
    }
    fetchLanguages();
  }, []);

  // ── Load key when provider changes ──

  useEffect(() => {
    const loadKeyForProvider = async () => {
      setApiKey("");
      setShowApiKey(false);
      setHasStoredKey(false);
      setKeyDirty(false);
      setConnectionStatus("idle");
      setStatusMessage("");
      setResponseMs(null);

      if (!currentProviderOption?.requiresApiKey) return;

      const credKey = currentProviderOption.credentialKey;
      if (!credKey) return;

      try {
        const keyExists = await hasApiKey(credKey);
        setHasStoredKey(keyExists);
        if (keyExists) {
          const stored = await getApiKey(credKey);
          if (stored) setApiKey(stored);
        }
      } catch (e) {
        console.warn("Failed to load translation API key:", e);
      }

      if (currentProviderOption.needsRegion) {
        try {
          const regionExists = await hasApiKey("translation_microsoft_region");
          if (regionExists) {
            const stored = await getApiKey("translation_microsoft_region");
            if (stored) setAzureRegion(stored);
          }
        } catch (e) {
          console.warn("Failed to load Azure region:", e);
        }
      }
    };
    loadKeyForProvider();
  }, [selectedProvider, currentProviderOption?.credentialKey, currentProviderOption?.requiresApiKey, currentProviderOption?.needsRegion]);

  // ── Badge state ──

  function getBadgeState(p: ProviderOption): BadgeState {
    if (p.isLocal) {
      if (p.value === "llm") {
        return { text: t("badge.available"), variant: "available" };
      }
      // OPUS-MT: dynamic badge based on model presence
      if (p.value === "opus-mt") {
        if (opusMtHasActive) return { text: t("badge.ready"), variant: "ready" };
        if (opusMtDownloadedCount > 0) return { text: t("badge.models", { count: opusMtDownloadedCount }), variant: "available" };
        return { text: t("badge.noModels"), variant: "no-key" };
      }
      return { text: t("badge.notReady"), variant: "no-key" };
    }
    // Cloud providers
    if (testedProviders.has(p.value)) return { text: t("badge.ready"), variant: "ready" };
    if (keyStatusMap[p.credentialKey]) return { text: t("badge.hasKey"), variant: "available" };
    return { text: t("badge.noKey"), variant: "no-key" };
  }

  // ── Handlers ──

  const handleProviderSelect = (prov: TranslationProviderType) => {
    setSelectedProvider(prov);
    setConnectionStatus("idle");
    setStatusMessage("");
    setResponseMs(null);
  };

  const handleSaveAndTest = useCallback(async () => {
    if (!currentProviderOption?.requiresApiKey) return;
    if (!apiKey.trim()) return;

    setConnectionStatus("testing");
    setStatusMessage(t("status.testingConnection"));
    setResponseMs(null);

    try {
      // Store the key in CredentialManager
      await storeApiKey(currentProviderOption.credentialKey, apiKey.trim());

      // Store region for Microsoft
      if (currentProviderOption.needsRegion && azureRegion.trim()) {
        await storeApiKey("translation_microsoft_region", azureRegion.trim());
      }

      // Temporarily set this provider on backend to test it
      const previousProvider = provider; // the currently active provider
      await setTranslationProvider(selectedProvider, currentProviderOption.needsRegion ? azureRegion : undefined);

      // Test the connection
      const result: TranslationConnectionStatus = await testTranslationConnection(selectedProvider);

      if (result.connected) {
        // Test passed: keep this provider active on backend
        setHasStoredKey(true);
        setKeyDirty(false);
        setConnectionStatus("success");
        setResponseMs(result.response_ms);
        setStatusMessage(t("status.connectedAvailable", { languages: result.language_count, ms: result.response_ms }));
        setKeyStatusMap((prev) => ({ ...prev, [currentProviderOption.credentialKey]: true }));
        setTestedProviders((prev) => new Set(prev).add(selectedProvider));

        // Load available languages
        try {
          const langs = await getTranslationLanguages();
          if (langs.length > 0) setAvailableLanguages(langs);
        } catch {
          /* ignore: fallback to defaults */
        }

        // Restore previous active provider on backend (don't change active yet, the user must click Make Active)
        if (previousProvider && previousProvider !== selectedProvider) {
          await setTranslationProvider(previousProvider).catch(() => {});
        }
      } else {
        // Test failed: restore previous provider on backend
        if (previousProvider) {
          await setTranslationProvider(previousProvider).catch(() => {});
        }
        setConnectionStatus("error");
        setStatusMessage(connectionErrorText(result) || t("status.connectionFailed"));
      }
    } catch (e) {
      setConnectionStatus("error");
      setStatusMessage(typeof e === "string" ? e : e instanceof Error ? e.message : String(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, azureRegion, selectedProvider, currentProviderOption, setStoreProvider]);

  const handleTestLocal = useCallback(async () => {
    setConnectionStatus("testing");
    setStatusMessage(t("status.testing"));
    setResponseMs(null);

    const previousProvider = provider;
    try {
      await setTranslationProvider(selectedProvider);
      const result = await testTranslationConnection(selectedProvider);

      if (result.connected) {
        setConnectionStatus("success");
        setResponseMs(result.response_ms);
        setStatusMessage(t("status.connectedLanguages", { languages: result.language_count, ms: result.response_ms }));
        setTestedProviders((prev) => new Set(prev).add(selectedProvider));
        setStoreProvider(selectedProvider);
      } else {
        // Restore previous provider on test failure
        if (previousProvider && previousProvider !== selectedProvider) {
          await setTranslationProvider(previousProvider).catch(() => {});
        }
        setConnectionStatus("error");
        setStatusMessage(connectionErrorText(result) || t("status.connectionFailed"));
      }
    } catch (e) {
      // Restore previous provider on exception
      if (previousProvider && previousProvider !== selectedProvider) {
        await setTranslationProvider(previousProvider).catch(() => {});
      }
      setConnectionStatus("error");
      setStatusMessage(e instanceof Error ? e.message : t("status.testFailed"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProvider, provider, setStoreProvider]);

  const handleMakeActive = useCallback(async () => {
    try {
      if (currentProviderOption?.requiresApiKey && apiKey) {
        await storeApiKey(currentProviderOption.credentialKey, apiKey).catch(() => {});
      }
      await setTranslationProvider(selectedProvider, currentProviderOption?.needsRegion ? azureRegion : undefined);
      setStoreProvider(selectedProvider);
    } catch {
      /* ignore */
    }
  }, [selectedProvider, apiKey, azureRegion, currentProviderOption, setStoreProvider]);

  const clearStoredKey = async () => {
    if (!currentProviderOption) return;
    try {
      await deleteApiKey(currentProviderOption.credentialKey);
      setHasStoredKey(false);
      setApiKey("");
      setConnectionStatus("idle");
      setStatusMessage("");
      setTestedProviders((prev) => {
        const next = new Set(prev);
        next.delete(selectedProvider);
        return next;
      });
      setKeyStatusMap((prev) => ({ ...prev, [currentProviderOption.credentialKey]: false }));
    } catch {
      /* ignore */
    }
  };

  // ── Language list for dropdowns ──
  // Always use the comprehensive default list as the base.
  // If the provider returned additional languages not in the defaults, merge them in.

  const languageOptions = (() => {
    // When OPUS-MT is active, only show the active model's target language
    if (provider === "opus-mt" && opusMtModels.length > 0) {
      const activeModel = opusMtModels.find((m) => m.is_active);
      if (activeModel) {
        const code = activeModel.definition.target_lang;
        const known = DEFAULT_TARGET_CODES.includes(code);
        return [{ code, name: known ? languageName(code) : activeModel.definition.target_name }];
      }
    }

    const base = DEFAULT_TARGET_CODES.map((code) => ({ code, name: languageName(code) }));
    if (availableLanguages.length > 0) {
      const existingCodes = new Set(base.map((l) => l.code));
      for (const pl of availableLanguages) {
        if (!existingCodes.has(pl.code)) {
          base.push({ code: pl.code, name: pl.name });
        }
      }
    }
    return base.sort((a, b) => a.name.localeCompare(b.name));
  })();

  const isCloud = currentProviderOption?.requiresApiKey ?? false;
  const isOpusMt = selectedProvider === "opus-mt";
  const isLlm = selectedProvider === "llm";
  const selectedLabel = providerLabel(selectedProvider);

  // ── "Make Active" gating logic ──
  // Cloud: tested this session OR has a stored key (and key not dirty). OPUS-MT: when model is active. LLM: always.
  const canMakeActive = (() => {
    if (selectedProvider === provider) return false; // already active
    if (isOpusMt) return opusMtHasActive;
    if (isCloud) return (testedProviders.has(selectedProvider) || hasStoredKey) && !keyDirty;
    if (isLlm) return true;
    return false;
  })();

  const testButton = (label: string) => (
    <Tooltip content={t("apiKey.testHelp")}>
      <Button variant="primary" onClick={handleSaveAndTest} disabled={connectionStatus === "testing"}>
        {connectionStatus === "testing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
        {label}
      </Button>
    </Tooltip>
  );

  return (
    <div className="space-y-5">
      {/* ── Active Provider Banner (full-width above grid) ── */}
      <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-5 py-3.5">
        <Globe className="h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">{t("banner.active", { provider: providerLabel(provider), language: languageName(targetLang) })}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("banner.usedFor")}</p>
        </div>
        {connectionStatus === "success" && selectedProvider === provider && (
          <div className="flex shrink-0 items-center gap-1 text-success">
            <CheckCircle className="h-3.5 w-3.5" />
            <span className="text-xs">{t("banner.connected")}</span>
          </div>
        )}
      </div>

      {/* ── Two-column grid ── */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* ═══ LEFT COLUMN: Provider-specific ═══ */}
        <div className="space-y-5">
          {/* ── Provider Selection Grid ── */}
          <SettingsSection title={t("provider.title")}>
            <SettingRow
              layout="stacked"
              label={t("provider.local.title")}
              description={t("provider.local.tag")}
              help={{ term: "onPcVsOnline", body: t("provider.local.help") }}
            >
              <div className="grid grid-cols-2 gap-2">
                {LOCAL_PROVIDERS.map((p) => (
                  <ProviderCard
                    key={p.value}
                    value={p.value}
                    label={providerLabel(p.value)}
                    description={p.value === "opus-mt" ? opusMtDescription(opusMtModels) : t("provider.llm.description")}
                    help={t(`provider.${p.value === "opus-mt" ? "opusMt" : "llm"}.help`)}
                    isSelected={selectedProvider === p.value}
                    isActive={provider === p.value}
                    badge={getBadgeState(p)}
                    activeHint={t("provider.activeDot", { status: getBadgeState(p).text })}
                    onClick={() => handleProviderSelect(p.value)}
                  />
                ))}
              </div>
            </SettingRow>
            <SettingRow
              layout="stacked"
              label={t("provider.cloud.title")}
              description={t("provider.cloud.tag")}
              help={{ term: "onPcVsOnline", body: t("provider.cloud.help") }}
            >
              <div className="grid grid-cols-2 gap-2">
                {CLOUD_PROVIDERS.map((p) => (
                  <ProviderCard
                    key={p.value}
                    value={p.value}
                    label={providerLabel(p.value)}
                    description={t(`provider.${p.value}.description`)}
                    help={t(`provider.${p.value}.help`)}
                    isSelected={selectedProvider === p.value}
                    isActive={provider === p.value}
                    badge={getBadgeState(p)}
                    activeHint={t("provider.activeDot", { status: getBadgeState(p).text })}
                    onClick={() => handleProviderSelect(p.value)}
                  />
                ))}
              </div>
            </SettingRow>
          </SettingsSection>

          {/* ── API Key Configuration (cloud providers only) ── */}
          {isCloud && (
            <SettingsSection title={t("apiKey.title")}>
              <SettingRow layout="stacked" label={t("apiKey.label")} help={{ body: t("apiKey.help", secretStore) }}>
                {({ controlId }) => (
                  <div>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          id={controlId}
                          type={showApiKey ? "text" : "password"}
                          value={apiKey}
                          onChange={(e) => {
                            setApiKey(e.target.value);
                            setKeyDirty(true);
                            setConnectionStatus("idle");
                            setStatusMessage("");
                          }}
                          placeholder={hasStoredKey && !keyDirty ? t("apiKey.stored") : t("apiKey.enter", { provider: selectedLabel })}
                          maxLength={256}
                          className="w-full rounded-lg border border-border/50 bg-background px-3.5 py-2.5 pr-10 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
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

                      {/* State 1: Key is new or changed: Save & Test */}
                      {keyDirty && apiKey.trim() && testButton(t("apiKey.saveTest"))}

                      {/* State 2: Key stored, not yet tested this session: Test Connection */}
                      {hasStoredKey && !keyDirty && !testedProviders.has(selectedProvider) && testButton(t("apiKey.test"))}

                      {/* Clear stored key */}
                      {hasStoredKey && !keyDirty && (
                        <Tooltip content={t("apiKey.clearHelp", secretStore)}>
                          <Button variant="quiet" onClick={clearStoredKey} className="text-destructive">
                            <XCircle className="h-3.5 w-3.5" />
                            {t("apiKey.clear")}
                          </Button>
                        </Tooltip>
                      )}
                    </div>

                    {/* Help link */}
                    {currentProviderOption?.helpUrl && (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        <a
                          href={currentProviderOption.helpUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary/70 underline-offset-2 hover:text-primary hover:underline"
                        >
                          {t("apiKey.getKey")} &rarr;
                        </a>
                      </p>
                    )}

                    {/* Status feedback */}
                    <div className="mt-2 min-h-[18px]" aria-live="polite">
                      {connectionStatus === "success" && (
                        <div className="flex items-center gap-1.5 text-xs text-success">
                          <CheckCircle className="h-3 w-3" />
                          {statusMessage}
                        </div>
                      )}
                      {connectionStatus === "error" && (
                        <div className="flex items-center gap-1.5 text-xs text-destructive">
                          <XCircle className="h-3 w-3" />
                          {statusMessage}
                        </div>
                      )}
                      {connectionStatus === "idle" && hasStoredKey && !keyDirty && <p className="text-xs text-success/70">{t("apiKey.storedSecurely")}</p>}
                      {connectionStatus === "idle" && !hasStoredKey && <p className="text-xs text-muted-foreground">{t("apiKey.enterThenTest")}</p>}
                    </div>
                  </div>
                )}
              </SettingRow>

              {/* Azure Region (Microsoft only) */}
              {currentProviderOption?.needsRegion && (
                <SettingRow label={t("region.label")} description={t("region.description")} help={{ body: t("region.help"), defaultValue: "global" }}>
                  <Select
                    label={t("region.label")}
                    value={azureRegion}
                    onChange={setAzureRegion}
                    options={AZURE_REGIONS.map((r) => ({ value: r, label: r }))}
                    className="w-44"
                  />
                </SettingRow>
              )}
            </SettingsSection>
          )}

          {/* ── OPUS-MT Model Manager ── */}
          {isOpusMt && <OpusMtModelManager onModelsChanged={refreshOpusMtModels} />}

          {/* ── LLM local provider: Test Connection ── */}
          {isLlm && (
            <SettingsSection title={t("connection.title")}>
              <SettingRow layout="stacked" label={t("connection.label")} help={{ body: t("connection.help") }}>
                <div className="flex flex-wrap items-center gap-2">
                  <Tooltip content={t("connection.testHelp")}>
                    <Button onClick={handleTestLocal} disabled={connectionStatus === "testing"}>
                      {connectionStatus === "testing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
                      {t("apiKey.test")}
                    </Button>
                  </Tooltip>

                  {canMakeActive && (
                    <Tooltip content={t("connection.makeActiveHelp")}>
                      <Button variant="primary" onClick={handleMakeActive}>
                        <Zap className="h-3.5 w-3.5" />
                        {t("connection.makeActive")}
                      </Button>
                    </Tooltip>
                  )}

                  <span aria-live="polite" className="contents">
                    {connectionStatus === "success" && (
                      <span className="flex items-center gap-1 text-success">
                        <CheckCircle className="h-3.5 w-3.5" />
                        <span className="text-xs">{statusMessage}</span>
                      </span>
                    )}
                    {connectionStatus === "error" && (
                      <span className="flex items-center gap-1 text-destructive">
                        <XCircle className="h-3.5 w-3.5" />
                        <span className="text-xs">{statusMessage}</span>
                      </span>
                    )}
                  </span>
                </div>
              </SettingRow>
            </SettingsSection>
          )}

          {/* Make Active: full-width at bottom of left column */}
          {canMakeActive && (
            <Tooltip content={t("connection.makeActiveHelp")}>
              <button
                type="button"
                onClick={handleMakeActive}
                className="ui-focus w-full cursor-pointer rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm font-medium text-primary outline-none transition-all duration-150 hover:-translate-y-px hover:bg-primary/10 active:translate-y-px active:scale-[0.99]"
              >
                {t("connection.setActive", { provider: selectedLabel })}
              </button>
            </Tooltip>
          )}
        </div>

        {/* ═══ RIGHT COLUMN: Common settings ═══ */}
        <div className="space-y-5">
          {/* ── Language Settings ── */}
          <SettingsSection title={t("language.title")}>
            {/* Banner: activate provider to see its languages */}
            {selectedProvider !== provider && (
              <div className="flex items-center gap-2 rounded-lg border border-info/20 bg-info/5 px-3 py-2">
                <Info className="h-3.5 w-3.5 shrink-0 text-info" />
                <p className="text-xs text-muted-foreground">{t("language.activateHint", { provider: selectedLabel })}</p>
              </div>
            )}

            <SettingRow layout="stacked" label={t("language.target.label")} description={t("language.target.description")} help={{ body: t("language.target.help"), defaultValue: languageName("es") }}>
              <Select
                label={t("language.target.label")}
                value={targetLang}
                onChange={setTargetLang}
                options={languageOptions.map((l) => ({ value: l.code, label: l.name }))}
                filterable
                className="w-full"
              />
            </SettingRow>
            <SettingRow layout="stacked" label={t("language.source.label")} description={t("language.source.description")} help={{ body: t("language.source.help"), defaultValue: t("language.source.auto") }}>
              <Select
                label={t("language.source.label")}
                value={sourceLang}
                onChange={setSourceLang}
                options={[{ value: "auto", label: t("language.source.auto") }, ...languageOptions.map((l) => ({ value: l.code, label: l.name }))]}
                filterable
                className="w-full"
              />
            </SettingRow>
          </SettingsSection>

          {/* ── Behavior Toggles ── */}
          <SettingsSection title={t("behavior.title")}>
            <SettingRow
              label={t("behavior.selection.label")}
              description={t("behavior.selection.description")}
              help={{ body: t("behavior.selection.help"), defaultValue: t("common:on") }}
            >
              <Switch checked={selectionToolbarEnabled} onChange={setSelectionToolbarEnabled} aria-label={t("behavior.selection.label")} />
            </SettingRow>
            <SettingRow
              label={t("behavior.postMeeting.label")}
              description={t("behavior.postMeeting.description")}
              help={{ body: t("behavior.postMeeting.help"), defaultValue: t("common:on") }}
            >
              <Switch checked={showPostMeetingTranslation} onChange={setShowPostMeetingTranslation} aria-label={t("behavior.postMeeting.label")} />
            </SettingRow>
            <SettingRow
              label={t("behavior.cache.label")}
              description={t("behavior.cache.description")}
              help={{ body: t("behavior.cache.help"), defaultValue: t("common:on") }}
            >
              <Switch checked={cacheEnabled} onChange={setCacheEnabled} aria-label={t("behavior.cache.label")} />
            </SettingRow>
          </SettingsSection>
        </div>
      </div>
    </div>
  );
}

// ── Provider Card ──

function ProviderCard({
  value,
  label,
  description,
  help,
  isSelected,
  isActive,
  badge,
  activeHint,
  onClick,
}: {
  value: TranslationProviderType;
  label: string;
  description: string;
  help: string;
  isSelected: boolean;
  isActive: boolean;
  badge: BadgeState;
  activeHint: string;
  onClick: () => void;
}) {
  return (
    <Tooltip content={help}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={isSelected}
        className={`ui-focus relative flex cursor-pointer flex-col items-start rounded-xl border p-3 text-left outline-none transition-all duration-150 ${
          isSelected ? "border-primary bg-primary/10 shadow-sm ring-1 ring-primary/20" : "border-border/40 bg-card/30 hover:border-border/70 hover:bg-accent/60"
        }`}
      >
        {/* Status dot: color reflects the badge state; the hint is read with the card */}
        {isActive && (
          <div className="absolute -right-1 -top-1">
            <div className={`h-2.5 w-2.5 rounded-full ring-2 ring-card ${DOT_COLORS[badge.variant]}`} aria-hidden="true" />
            <span className="sr-only">{activeHint}</span>
          </div>
        )}
        <div className="mb-1 flex w-full min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
          <ProviderIcon value={value} isSelected={isSelected} />
          <span className={`min-w-0 break-words text-xs font-medium ${isSelected ? "text-primary" : "text-foreground"}`}>{label}</span>
          <span className={`ml-auto inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[8px] font-semibold tracking-wide ${BADGE_STYLES[badge.variant]}`}>
            {badge.text}
          </span>
        </div>
        <span className="text-meta leading-tight text-muted-foreground/70">{description}</span>
      </button>
    </Tooltip>
  );
}

// ── Provider icon helper ──

function ProviderIcon({ value, isSelected }: { value: TranslationProviderType; isSelected?: boolean }) {
  const cls = `h-3.5 w-3.5 shrink-0 ${isSelected ? "text-primary" : "text-muted-foreground"}`;
  switch (value) {
    case "opus-mt":
      return <Layers className={cls} />;
    case "llm":
      return <Brain className={cls} />;
    case "microsoft":
      return <Cloud className={cls} />;
    case "google":
      return <Globe className={cls} />;
    case "deepl":
      return <Cloud className={cls} />;
    default:
      return <Server className={cls} />;
  }
}
