import { useState, useEffect, useCallback, useRef } from "react";
import { useConfigStore } from "../stores/configStore";
import { showToast } from "../stores/toastStore";
import { isOutdated } from "../lib/agentUsage";
import {
  getLLMProviders,
  listModels,
  setActiveModel,
  setLLMProvider,
  testLLMConnection,
  storeApiKey,
  deleteApiKey,
  getApiKey,
  hasApiKey,
  listOpenRouterModels,
} from "../lib/ipc";
import type { CustomLlmAuthType as CustomAuthType, LLMProviderType, ModelInfo, OpenRouterModel } from "../lib/types";
import { OpenRouterModelCatalog } from "./openrouter/OpenRouterModelCatalog";
import { CliAgentSettings } from "./CliAgentSettings";
import { cliTierLabel, isCliAgent } from "../lib/cliAgents";
import { ThinkingSettings } from "./ThinkingSettings";
import { ProviderCard, type StatusTone } from "./ProviderCard";
import { SettingsSection } from "./SettingsSection";
import { requestOptionFields } from "../lib/llmRequestOptions";
import { useAgentStore } from "../stores/agentStore";
import i18n, { useT } from "../i18n";
import { useSecretStore } from "../lib/secretStore";
import { Button, IconButton, Select, SettingRow, Tooltip } from "../ui";
import {
  CheckCircle,
  XCircle,
  Loader2,
  Eye,
  EyeOff,
  RefreshCw,
  Wifi,
  Server,
  Cloud,
  Settings2,
  Zap,
} from "lucide-react";

type ConnectionStatus = "idle" | "testing" | "success" | "error";

/** The translate function of this screen. Status words are built outside components, so they take it as an argument. */
type T = ReturnType<typeof useT>;

// Brand names stay as they are. The descriptions and help texts are in the catalog under `providers.<id>`.
const PROVIDER_DISPLAY: Record<LLMProviderType, { label: string; requiresKey: boolean; isLocal: boolean }> = {
  ollama: { label: "Ollama", requiresKey: false, isLocal: true },
  lm_studio: { label: "LM Studio", requiresKey: false, isLocal: true },
  openai: { label: "OpenAI", requiresKey: true, isLocal: false },
  anthropic: { label: "Anthropic", requiresKey: true, isLocal: false },
  groq: { label: "Groq", requiresKey: true, isLocal: false },
  gemini: { label: "Google Gemini", requiresKey: true, isLocal: false },
  openrouter: { label: "OpenRouter", requiresKey: true, isLocal: false },
  custom: { get label() { return i18n.t("common:llm.custom"); }, requiresKey: false, isLocal: false },
  // Not in ALL_PROVIDERS: it gets its own "Subscription (local CLI)" group.
  // isLocal is false here because that flag drives the local-server hints below.
  claude_cli: { get label() { return i18n.t("models:agentChip.cardTitleSubscription", { name: "Claude" }); }, requiresKey: false, isLocal: false },
  // Subscription CLI agents (cards in CliAgentSettings).
  antigravity_cli: { get label() { return i18n.t("models:agentChip.cardTitleSubscription", { name: "Antigravity" }); }, requiresKey: false, isLocal: false },
  codex_cli: { get label() { return i18n.t("models:agentChip.cardTitleSubscription", { name: "Codex" }); }, requiresKey: false, isLocal: false },
  opencode_cli: { label: "OpenCode", requiresKey: false, isLocal: false },
};

const ALL_PROVIDERS: LLMProviderType[] = [
  "ollama", "lm_studio", "openai", "anthropic", "groq", "gemini", "openrouter", "custom",
];

// Filter out known embedding-only models
const EMBEDDING_ONLY_PATTERNS = [
  "all-minilm", "mxbai-embed", "nomic-embed", "bge-",
  "text-embedding", "snowflake-arctic-embed", "jina-embeddings",
];

function filterChatModels(models: ModelInfo[]): ModelInfo[] {
  return models.filter(
    (m) => !EMBEDDING_ONLY_PATTERNS.some((p) => m.id.toLowerCase().includes(p))
  );
}

// ── Provider status ──
// One word per card, always about the provider itself and never about whether
// it is the one in use. Local servers are probed once when the panel opens.
type LocalReach = "checking" | "up" | "down";
interface ProviderStatus {
  label: string;
  tone: StatusTone;
}

const LOCAL_PROVIDERS: LLMProviderType[] = ["ollama", "lm_studio"];
/** A local server that doesn't answer this fast is treated as not running. */
const REACH_TIMEOUT_MS = 3000;

function getProviderStatus(
  t: T,
  providerType: LLMProviderType,
  verifiedProviders: string[],
  keyExists: boolean,
  reach: LocalReach,
  customConfigured: boolean,
): ProviderStatus {
  const info = PROVIDER_DISPLAY[providerType];

  if (info.isLocal) {
    if (reach === "checking") return { label: t("status.checking"), tone: "checking" };
    return reach === "up"
      ? { label: t("status.ready"), tone: "ok" }
      : { label: t("status.notRunning"), tone: "warn" };
  }
  if (info.requiresKey) {
    return verifiedProviders.includes(providerType) || keyExists
      ? { label: t("status.ready"), tone: "ok" }
      : { label: t("status.noKey"), tone: "warn" };
  }
  // Custom endpoint
  return verifiedProviders.includes(providerType) || customConfigured
    ? { label: t("status.ready"), tone: "ok" }
    : { label: t("status.notSetUp"), tone: "neutral" };
}

// ══════════════════════════════════════════════════════════════

/** Tauri rejects with the backend's text as a plain string, not an Error. */
function connectionErrorText(err: unknown, fallback: string): string {
  const raw = typeof err === "string" ? err : err instanceof Error ? err.message : "";
  return raw.replace(/^Connection test failed:\s*/, "").trim() || fallback;
}

export function LLMSettings() {
  const t = useT("settings-llm");
  const secretStore = useSecretStore();
  const llmProvider = useConfigStore((s) => s.llmProvider);
  const llmModel = useConfigStore((s) => s.llmModel);
  const setConfigModel = useConfigStore((s) => s.setLLMModel);
  const activateLLMProvider = useConfigStore((s) => s.activateLLMProvider);
  const verifiedCloudProviders = useConfigStore((s) => s.verifiedCloudProviders);
  const setVerifiedCloudProviders = useConfigStore((s) => s.setVerifiedCloudProviders);
  const cliAgentConfigs = useConfigStore((s) => s.cliAgentConfigs);
  const cliAgentModels = useConfigStore((s) => s.cliAgentModels);
  const agentStatuses = useAgentStore((s) => s.statuses);

  const [selectedProvider, setSelectedProvider] = useState<LLMProviderType>(llmProvider);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [openRouterModels, setOpenRouterModels] = useState<OpenRouterModel[]>([]);
  const [selectedModel, setSelectedModel] = useState(llmModel);
  const [apiKey, setApiKeyValue] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("idle");
  const [connectionMessage, setConnectionMessage] = useState("");
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [keyStatusMap, setKeyStatusMap] = useState<Record<string, boolean>>({});
  // The user typed in the key field since it loaded. An empty field only means "remove the key" then:
  // a key the keyring would not give back (locked, prompt cancelled) loads as empty too.
  const [apiKeyEdited, setApiKeyEdited] = useState(false);
  // Whether the local servers answer: asked once when the panel opens, kept for its lifetime.
  const [localReach, setLocalReach] = useState<Record<string, LocalReach>>({
    ollama: "checking",
    lm_studio: "checking",
  });
  const reachChecked = useRef(false);

  // The active provider changed elsewhere (the footer, in this or the other
  // window): show that provider, so Settings never offers to "activate" the
  // one just replaced. A switch made here already has it selected.
  const selectedRef = useRef(selectedProvider);
  selectedRef.current = selectedProvider;
  useEffect(() => {
    if (llmProvider === selectedRef.current) return;
    handleProviderChange(llmProvider);
    setSelectedModel(useConfigStore.getState().llmModel);
  }, [llmProvider]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (selectedRef.current === useConfigStore.getState().llmProvider) setSelectedModel(llmModel);
  }, [llmModel]);

  // Custom provider fields — hydrated from persisted config so they survive restarts
  const storedCustomBaseUrl = useConfigStore((s) => s.customLlmBaseUrl);
  const storedCustomAuthType = useConfigStore((s) => s.customLlmAuthType);
  const setCustomLlmConfig = useConfigStore((s) => s.setCustomLlmConfig);

  const [customBaseUrl, setCustomBaseUrl] = useState(storedCustomBaseUrl);
  const [customAuthType, setCustomAuthType] = useState<"none" | "bearer" | "api_key">(storedCustomAuthType);
  const [customAuthValue, setCustomAuthValue] = useState("");

  // Check which providers have stored API keys (for badge display)
  useEffect(() => {
    async function checkAllKeys() {
      const cloudProviders = ["openai", "anthropic", "groq", "gemini", "openrouter"];
      const status: Record<string, boolean> = {};
      for (const p of cloudProviders) {
        try { status[p] = await hasApiKey(p); } catch { status[p] = false; }
      }
      setKeyStatusMap(status);
    }
    checkAllKeys();
  }, []);

  // Cheap reachability probe of the local servers (the same call as Test
  // Connection, short timeout), once per panel.
  useEffect(() => {
    if (reachChecked.current) return;
    reachChecked.current = true;
    let alive = true;
    for (const p of LOCAL_PROVIDERS) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), REACH_TIMEOUT_MS);
      });
      Promise.race([testLLMConnection(JSON.stringify({ provider_type: p })).catch(() => false), timeout])
        // A manual Test Connection that finished first wins: only fill in a still-unknown status.
        .then((ok) =>
          alive &&
          setLocalReach((prev) => (prev[p] === "checking" ? { ...prev, [p]: ok ? "up" : "down" } : prev)),
        )
        .finally(() => clearTimeout(timer));
    }
    return () => {
      alive = false;
      reachChecked.current = false;
    };
  }, []);

  // Load API key when provider changes
  useEffect(() => {
    const info = PROVIDER_DISPLAY[selectedProvider];
    if (info?.requiresKey) {
      setApiKeyEdited(false);
      getApiKey(selectedProvider)
        .then((key) => setApiKeyValue(key || ""))
        .catch(() => setApiKeyValue(""));
    } else {
      setApiKeyValue("");
    }
    setConnectionStatus("idle");
    setConnectionMessage("");
    setModels([]);
    setOpenRouterModels([]);
    setModelsError("");
  }, [selectedProvider]);

  // Custom provider: load persisted base URL / auth type + stored token when the
  // provider is selected, so the user's endpoint is restored after a restart.
  useEffect(() => {
    if (selectedProvider !== "custom") return;
    setCustomBaseUrl(useConfigStore.getState().customLlmBaseUrl);
    setCustomAuthType(useConfigStore.getState().customLlmAuthType);
    getApiKey("custom")
      .then((v) => setCustomAuthValue(v || ""))
      .catch(() => setCustomAuthValue(""));
  }, [selectedProvider]);

  // Persist base URL / auth type as the user edits them (token is saved on blur).
  useEffect(() => {
    if (selectedProvider !== "custom") return;
    setCustomLlmConfig(customBaseUrl, customAuthType);
  }, [selectedProvider, customBaseUrl, customAuthType, setCustomLlmConfig]);

  // Build the provider config JSON for backend calls
  // `custom` overrides a Custom field changed in this same event (its state isn't updated yet).
  const buildProviderConfig = useCallback((custom: { authType?: CustomAuthType; authValue?: string } = {}) => {
    const config: Record<string, unknown> = { provider_type: selectedProvider };
    const { llmThinking, llmExtraRequestJson } = useConfigStore.getState();
    Object.assign(
      config,
      requestOptionFields(selectedProvider, llmThinking[selectedProvider], llmExtraRequestJson[selectedProvider]),
    );
    if (apiKey) config.api_key = apiKey;
    if (selectedProvider === "custom") {
      const authType = custom.authType ?? customAuthType;
      if (customBaseUrl) config.base_url = customBaseUrl;
      if (authType !== "none") {
        config.auth_type = authType;
        config.auth_value = (custom.authValue ?? customAuthValue).trim();
      }
    }
    return JSON.stringify(config);
  }, [selectedProvider, apiKey, customBaseUrl, customAuthType, customAuthValue]);

  // Custom is the provider in use: a changed base URL, auth type or token
  // applies to it at once, not only after a restart or a provider switch.
  const applyCustomIfActive = (custom: { authType?: CustomAuthType; authValue?: string } = {}) => {
    if (selectedProvider !== "custom" || useConfigStore.getState().llmProvider !== "custom" || !customBaseUrl.trim()) return;
    setLLMProvider(buildProviderConfig(custom)).catch((e) =>
      showToast(t("toast.customApplyFailed", { error: e instanceof Error ? e.message : String(e) }), "error"),
    );
  };

  // The token is saved without spaces around it (a pasted key often has some).
  const saveCustomToken = async () => {
    const token = customAuthValue.trim();
    if (token !== customAuthValue) setCustomAuthValue(token);
    await storeApiKey("custom", token).catch(() => {});
    applyCustomIfActive({ authValue: token });
  };

  const handleProviderChange = (provider: LLMProviderType) => {
    setSelectedProvider(provider);
    setSelectedModel("");
    setModels([]);
    setOpenRouterModels([]);
    setConnectionStatus("idle");
    setConnectionMessage("");
    setModelsError("");
  };

  const handleSaveApiKey = async () => {
    if (!apiKey) {
      if (apiKeyEdited) await handleRemoveApiKey();
      return;
    }
    try {
      await storeApiKey(selectedProvider, apiKey);
      setKeyStatusMap((prev) => ({ ...prev, [selectedProvider]: true }));
    } catch {
      showToast(t("toast.keySaveFailed"), "error");
    }
  };

  // The field was emptied: remove the stored key, so the provider reads "No key" again.
  const handleRemoveApiKey = async () => {
    try {
      await deleteApiKey(selectedProvider);
      setApiKeyEdited(false);
      setKeyStatusMap((prev) => ({ ...prev, [selectedProvider]: false }));
      if (verifiedCloudProviders.includes(selectedProvider)) {
        setVerifiedCloudProviders(verifiedCloudProviders.filter((p) => p !== selectedProvider));
      }
    } catch {
      showToast(t("toast.keyRemoveFailed"), "error");
    }
  };

  // Test connection — on success, add to verifiedCloudProviders
  const handleTestConnection = async () => {
    setConnectionStatus("testing");
    setConnectionMessage("");
    try {
      if (apiKey) await storeApiKey(selectedProvider, apiKey).catch(() => {});
      const configJson = buildProviderConfig();
      const success = await testLLMConnection(configJson);
      if (LOCAL_PROVIDERS.includes(selectedProvider)) {
        setLocalReach((prev) => ({ ...prev, [selectedProvider]: success ? "up" : "down" }));
      }
      if (success) {
        setConnectionStatus("success");
        setConnectionMessage(t("connection.success"));
        // Mark as verified
        if (!verifiedCloudProviders.includes(selectedProvider)) {
          setVerifiedCloudProviders([...verifiedCloudProviders, selectedProvider]);
        }
        setKeyStatusMap((prev) => ({ ...prev, [selectedProvider]: true }));
      } else {
        setConnectionStatus("error");
        setConnectionMessage(t("connection.failed"));
      }
    } catch (err) {
      if (LOCAL_PROVIDERS.includes(selectedProvider)) {
        setLocalReach((prev) => ({ ...prev, [selectedProvider]: "down" }));
      }
      setConnectionStatus("error");
      setConnectionMessage(connectionErrorText(err, t("connection.failed")));
    }
  };

  const handleLoadModels = async () => {
    setModelsLoading(true);
    setModelsError("");
    setModels([]);
    // Don't clear openRouterModels here — keep showing existing catalog during refresh
    try {
      if (apiKey) await storeApiKey(selectedProvider, apiKey).catch(() => {});

      if (selectedProvider === "openrouter") {
        // Browsing only: the key is already stored, so this never touches the active provider
        // Use enriched OpenRouter endpoint
        const orModels = await listOpenRouterModels(true);
        setOpenRouterModels(orModels);
        if (orModels.length === 0) {
          setModelsError(t("model.noTextModels"));
        }
      } else {
        // Use generic model listing for other providers
        const configJson = buildProviderConfig();
        const modelList = await listModels(configJson);
        const chatModels = filterChatModels(modelList);
        setModels(chatModels);
        if (chatModels.length === 0) {
          setModelsError(modelList.length > 0 ? t("model.noChatModels") : t("model.noModels"));
        }
      }
    } catch (err) {
      setModelsError(err instanceof Error ? err.message : t("model.loadFailed"));
    } finally {
      setModelsLoading(false);
    }
  };

  const handleModelSelect = async (modelId: string) => {
    setSelectedModel(modelId);
    // Only the active provider's model is applied now; for a browsed provider
    // the selection is applied by "Set as Active Provider".
    if (selectedProvider !== llmProvider) return;
    setConfigModel(modelId, selectedProvider);
    try { await setActiveModel(selectedProvider, modelId); } catch {}
  };

  const info = PROVIDER_DISPLAY[selectedProvider];
  const requiresApiKey = info?.requiresKey ?? false;
  const isLocal = info?.isLocal ?? false;
  const isCustom = selectedProvider === "custom";
  const isCliProvider = isCliAgent(selectedProvider);
  // A CLI agent can be made active once the CLI is found and logged in (or
  // while its login state is unknown); it has no model of its own to pick here.
  const agentStatus = isCliAgent(selectedProvider) ? agentStatuses[selectedProvider] : undefined;
  const cliUnusable =
    isCliProvider &&
    !!agentStatus &&
    (!agentStatus.installed || isOutdated(agentStatus) || agentStatus.auth?.logged_in === false);

  // Same path as the footer. Without a pick, the model last used with the
  // provider; Claude takes its Fast model.
  const handleActivate = async () => {
    try {
      if (selectedProvider === "custom") {
        if (customAuthValue) await storeApiKey("custom", customAuthValue).catch(() => {});
        setCustomLlmConfig(customBaseUrl, customAuthType);
      } else if (apiKey) {
        await storeApiKey(selectedProvider, apiKey).catch(() => {});
      }
      await activateLLMProvider(selectedProvider, {
        model: selectedModel,
        providerConfig: buildProviderConfig(),
      });
    } catch (e) {
      showToast(t("toast.switchFailed", { error: e instanceof Error ? e.message : String(e) }), "error");
    }
  };

  const inUseLabel = PROVIDER_DISPLAY[llmProvider]?.label || llmProvider;
  const selectedLabel = info?.label || selectedProvider;
  const noKeyPlaceholder = t("apiKey.placeholder", { provider: selectedLabel });
  const useHelp = t("use.help", { provider: selectedLabel });

  const bannerDetail = isCliAgent(llmProvider)
    ? t("banner.fastDeep", {
        fast: cliTierLabel(llmProvider, cliAgentConfigs[llmProvider].fast_model, cliAgentConfigs[llmProvider].fast_effort, cliAgentModels[llmProvider]),
        deep: cliTierLabel(llmProvider, cliAgentConfigs[llmProvider].deep_model, cliAgentConfigs[llmProvider].deep_effort, cliAgentModels[llmProvider]),
      })
    : llmModel || t("banner.noModel");

  const modelOptions = models.map((m) => ({
    value: m.id,
    label: m.context_window ? t("model.optionWithContext", { name: m.name, k: Math.round(m.context_window / 1000) }) : m.name,
  }));

  return (
    <div className="space-y-6">
      {/* In-use provider + model banner */}
      <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-5 py-3.5">
        <Zap className="h-4 w-4 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-foreground">
            {`${t("banner.inUse", { provider: inUseLabel })} · ${bannerDetail}`}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {!isCliAgent(llmProvider) && !llmModel ? t("banner.setupHint") : t("banner.usingThis")}
          </p>
        </div>
      </div>

      {/* Subscription (local CLI) providers */}
      <CliAgentSettings
        selectedProvider={selectedProvider}
        activeProvider={llmProvider}
        inUseLabel={inUseLabel}
        onSelect={handleProviderChange}
      />

      {/* Provider Selection */}
      <SettingsSection title={t("providers.title")} description={t("providers.description")}>
        <div className="grid grid-cols-4 gap-2.5">
          {ALL_PROVIDERS.map((pType) => {
            const display = PROVIDER_DISPLAY[pType];
            const status = getProviderStatus(
              t,
              pType,
              verifiedCloudProviders,
              keyStatusMap[pType] ?? false,
              localReach[pType] ?? "checking",
              !!storedCustomBaseUrl.trim(),
            );
            return (
              <ProviderCard
                key={pType}
                name={display.label}
                icon={
                  display.isLocal ? (
                    <Server className="h-3.5 w-3.5 text-muted-foreground" />
                  ) : pType === "custom" ? (
                    <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                  ) : (
                    <Cloud className="h-3.5 w-3.5 text-muted-foreground" />
                  )
                }
                detail={t(`providers.${pType}.description`)}
                help={t(`providers.${pType}.help`)}
                status={status}
                inUse={llmProvider === pType}
                viewing={selectedProvider === pType}
                onClick={() => handleProviderChange(pType)}
              />
            );
          })}
        </div>
      </SettingsSection>

      {/* Viewing a provider that isn't in use: say so, and offer the switch right here */}
      {!isCliProvider && selectedProvider !== llmProvider && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3">
          <p className="text-xs text-muted-foreground">
            {t("viewing.line", { viewing: selectedLabel, inUse: inUseLabel })}
          </p>
          <Tooltip content={useHelp}>
            <Button type="button" onClick={handleActivate} className="shrink-0 border border-primary/30 text-primary hover:bg-primary/10">
              {t("viewing.use", { provider: selectedLabel })}
            </Button>
          </Tooltip>
        </div>
      )}

      {/* API Key Input (for cloud providers) */}
      {requiresApiKey && (
        <SettingsSection title={t("apiKey.title")}>
          <SettingRow
            label={t("apiKey.label")}
            description={t("apiKey.description")}
            help={{ body: t("apiKey.help", { provider: selectedLabel, ...secretStore }), defaultValue: t("apiKey.default") }}
            layout="stacked"
          >
            {({ controlId }) => (
              <div className="relative">
                <input
                  id={controlId}
                  type={showApiKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => {
                    setApiKeyValue(e.target.value);
                    setApiKeyEdited(true);
                  }}
                  onBlur={handleSaveApiKey}
                  placeholder={noKeyPlaceholder}
                  maxLength={256}
                  autoComplete="off"
                  className="w-full rounded-lg border border-border/50 bg-background px-3.5 py-2.5 pr-10 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
                />
                <IconButton
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-1 top-1/2 -translate-y-1/2"
                  aria-label={showApiKey ? t("apiKey.hide") : t("apiKey.show")}
                  aria-pressed={showApiKey}
                >
                  {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </IconButton>
              </div>
            )}
          </SettingRow>
        </SettingsSection>
      )}

      {/* Custom Provider Config */}
      {isCustom && (
        <SettingsSection title={t("custom.title")}>
          <SettingRow
            label={t("custom.baseUrl.label")}
            help={{ body: t("custom.baseUrl.help"), defaultValue: t("custom.baseUrl.default") }}
            layout="stacked"
          >
            {({ controlId }) => (
              <input
                id={controlId}
                type="text"
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                onBlur={() => applyCustomIfActive()}
                placeholder="http://localhost:8080/v1"
                maxLength={512}
                className="w-full rounded-lg border border-border/50 bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
              />
            )}
          </SettingRow>
          <SettingRow
            label={t("custom.authType.label")}
            help={{ body: t("custom.authType.help"), defaultValue: t("custom.authType.none") }}
          >
            <Select
              label={t("custom.authType.label")}
              value={customAuthType}
              onChange={(v) => {
                const authType = v as CustomAuthType;
                setCustomAuthType(authType);
                applyCustomIfActive({ authType });
              }}
              options={[
                { value: "none", label: t("custom.authType.none") },
                { value: "bearer", label: t("custom.authType.bearer") },
                { value: "api_key", label: t("custom.authType.apiKey") },
              ]}
            />
          </SettingRow>
          {customAuthType !== "none" && (
            <SettingRow
              label={customAuthType === "bearer" ? t("custom.token.bearerLabel") : t("custom.token.apiKeyLabel")}
              help={{ body: t("custom.token.help") }}
              layout="stacked"
            >
              {({ controlId }) => (
                <input
                  id={controlId}
                  type="password"
                  value={customAuthValue}
                  onChange={(e) => setCustomAuthValue(e.target.value)}
                  onBlur={() => { void saveCustomToken(); }}
                  placeholder={customAuthType === "bearer" ? t("custom.token.bearerPlaceholder") : t("custom.token.apiKeyPlaceholder")}
                  maxLength={256}
                  autoComplete="off"
                  className="w-full rounded-lg border border-border/50 bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
                />
              )}
            </SettingRow>
          )}
        </SettingsSection>
      )}

      {/* Local Provider Status */}
      {isLocal && (
        <div className="flex items-center gap-3 rounded-xl border border-border/30 bg-accent/20 px-4 py-3">
          <Server className="h-4 w-4 text-muted-foreground shrink-0" />
          <span className="text-xs text-muted-foreground">
            {selectedProvider === "ollama" ? t("local.ollama") : t("local.lmStudio")}
          </span>
        </div>
      )}

      {/* Connection Test & Model Loading (the CLI agents have their own above) */}
      {!isCliProvider && (
        <SettingsSection title={t("connection.title")}>
          <SettingRow
            label={t("connection.test.label")}
            description={t("connection.test.description")}
            help={{ body: t("connection.test.help", { provider: selectedLabel }) }}
            layout="stacked"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={handleTestConnection}
                disabled={connectionStatus === "testing" || (requiresApiKey && !apiKey) || (isCustom && !customBaseUrl)}
              >
                {connectionStatus === "testing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
                {t("connection.test.button")}
              </Button>
              {connectionStatus === "success" && (
                <div className="flex items-center gap-1 text-success">
                  <CheckCircle className="h-3.5 w-3.5" />
                  <span className="text-xs">{connectionMessage}</span>
                </div>
              )}
              {connectionStatus === "error" && (
                <div className="flex items-center gap-1 text-destructive">
                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-xs max-w-[360px]">{connectionMessage}</span>
                </div>
              )}
            </div>
          </SettingRow>
          <SettingRow
            label={t("connection.load.label")}
            description={t("connection.load.description")}
            help={{ body: t("connection.load.help", { provider: selectedLabel }) }}
            layout="stacked"
          >
            <Button
              onClick={handleLoadModels}
              disabled={modelsLoading || (requiresApiKey && !apiKey) || (isCustom && !customBaseUrl)}
            >
              {modelsLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {t("connection.load.button")}
            </Button>
          </SettingRow>
        </SettingsSection>
      )}

      {/* Model Selection (the CLI agents use their Fast / Deep settings instead) */}
      {!isCliProvider && (
        <SettingsSection title={t("model.title")}>
          {selectedProvider === "openrouter" && openRouterModels.length > 0 ? (
            <OpenRouterModelCatalog models={openRouterModels} />
          ) : (
            <SettingRow
              label={t("model.label")}
              help={{ body: t("model.help"), defaultValue: t("model.default") }}
              layout="stacked"
            >
              {models.length > 0 ? (
                <Select
                  label={t("model.label")}
                  value={selectedModel || null}
                  onChange={handleModelSelect}
                  options={modelOptions}
                  placeholder={t("model.placeholder")}
                  filterable={models.length > 10}
                  emptyText={t("model.filterEmpty")}
                  className="w-full"
                />
              ) : (
                <div className="rounded-lg border border-border/30 bg-accent/20 px-4 py-3">
                  <p className="text-xs text-muted-foreground">
                    {modelsError || (modelsLoading ? t("model.loading") : t("model.loadHint"))}
                  </p>
                </div>
              )}
            </SettingRow>
          )}
        </SettingsSection>
      )}

      {/* Thinking (how long the model reasons before answering) + advanced request JSON */}
      {!isCliProvider && <ThinkingSettings key={selectedProvider} provider={selectedProvider} />}

      {/* Use button: only when this is not the provider in use (CLI agents: disabled while unusable) */}
      {selectedProvider !== llmProvider && (
        <Tooltip content={useHelp}>
          <span className="block">
            <Button
              variant="primary"
              size="lg"
              disabled={cliUnusable}
              onClick={handleActivate}
              className="w-full"
            >
              {t("use.button", { provider: selectedLabel })}
            </Button>
          </span>
        </Tooltip>
      )}
    </div>
  );
}
