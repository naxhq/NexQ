import { useEffect, useState, type ReactElement } from "react";
import { open } from "@tauri-apps/plugin-shell";
import { ExternalLink, Loader2, RefreshCw, Terminal } from "lucide-react";
import {
  isOutdated,
  isRateLimited,
  needsReleaseLine,
  opencodeInstallCommand,
  updateCommand,
  updateShell,
  isApiKeyLogin,
} from "../lib/agentUsage";
import { getApiKey, listModels, openCliLoginTerminal } from "../lib/ipc";
import { ProviderLogo } from "../components/icons/ProviderLogos";
import { CLAUDE_EFFORT_VALUES, STATIC_CLAUDE_MODELS, findClaudeModel, groupClaudeModels } from "../lib/claudeModels";
import {
  CLI_AGENTS,
  cliAgentInfo,
  cliEffectiveEffort,
  cliModelLabel,
  effortRanks,
  resolveListedModel,
  agentNeedsModel,
  modelOptionLabel,
  opencodeModelLabel,
  opencodeProviderGroups,
  type CliAgentInfo,
} from "../lib/cliAgents";
import type { AgentSessionStatus, ClaudeCliConfig, ClaudeModelInfo, CliAgentKind, CliAgentStatus } from "../lib/types";
import { isSessionRunning, useAgentStore } from "../stores/agentStore";
import { CLI_FALLBACK_PROVIDERS, useConfigStore } from "../stores/configStore";
import { showToast } from "../stores/toastStore";
import { formatList, useT } from "../i18n";
import { Button, Select, SettingRow, Switch, Tooltip, type SelectOption } from "../ui";
import { ProviderCard } from "./ProviderCard";
import {
  STATE_TONE,
  checkResult,
  checkedAgo,
  effortName,
  installHint,
  outdatedLine,
  outdatedNote,
  rowLabel,
  statusLine,
  type ConnectionState,
  type SessionIssue,
  type T,
} from "./cliAgentCopy";
import { TruncatedText } from "../ui/TruncatedText";

const FALLBACK_LABELS: Record<string, string> = {
  ollama: "Ollama",
  lm_studio: "LM Studio",
  openai: "OpenAI",
  anthropic: "Anthropic",
  groq: "Groq",
  gemini: "Google Gemini",
  openrouter: "OpenRouter",
};

/** The two model tiers of an agent and the config fields each one saves. */
const TIERS = [
  { id: "fast", model: "fast_model", effort: "fast_effort", thinking: "fast_thinking" },
  { id: "deep", model: "deep_model", effort: "deep_effort", thinking: "deep_thinking" },
] as const;

/** The first failed plain session, as the card shows it. */
function sessionIssueOf(sessions: AgentSessionStatus[]): SessionIssue | null {
  const failed = sessions.filter((s) => s.state === "error" && !s.with_sources);
  if (failed.length === 0) return null;
  const real = failed.filter((s) => !isRateLimited(s));
  const pick = real[0] ?? failed[0];
  // OpenCode refused to start for want of a model: the user's next step is the picker, not an error.
  if (pick.error_kind === "no_model") return { kind: "pick_model", detail: pick.detail ?? "" };
  return { kind: real.length === 0 ? "limited" : "error", detail: pick.detail ?? "" };
}

function connectionState(
  status: CliAgentStatus | undefined,
  failed: boolean,
  issue: SessionIssue | null,
): ConnectionState {
  // No answer yet: still checking, or the check itself failed.
  if (!status) return failed ? "failed" : "checking";
  if (!status.installed) return status.npm_only ? "npm_only" : "not_installed";
  // Too old to launch: whatever the login says, nothing works until it is updated.
  if (isOutdated(status)) return "outdated";
  if (!status.auth) return "unknown";
  if (!status.auth.logged_in) return "logged_out";
  // Only a subscription login counts as connected; any other login bills an API account.
  if (status.auth.login !== "subscription") return "api_billed";
  return issue ? issue.kind : "connected";
}

/** Current time, re-read every `ms` so relative times stay honest. */
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}

/** While waiting for a login in the terminal: re-check this often, this many times. */
const LOGIN_POLL_MS = 4000;
const LOGIN_POLL_TRIES = 30;

/** A hover tip for a button that can be disabled (a disabled button gets no pointer events of its own). */
function Hint({ content, children }: { content: string; children: ReactElement }) {
  return (
    <Tooltip content={content}>
      <span className="inline-flex">{children}</span>
    </Tooltip>
  );
}

/** The agent's status as the store has it, plus the state derived from it. */
function useAgentConnection(kind: CliAgentKind, active: boolean) {
  const status = useAgentStore((s) => s.statuses[kind]);
  const checking = useAgentStore((s) => !!s.checking[kind]);
  const statusFailed = useAgentStore((s) => !!s.statusErrors[kind]);
  const sessions = useAgentStore((s) => s.sessions);
  // Sessions belong to the agent in use.
  const issue = active ? sessionIssueOf(Object.values(sessions)) : null;
  const config = useConfigStore((s) => s.cliAgentConfigs[kind]);
  const models = useConfigStore((s) => s.cliAgentModels[kind]);
  const base = connectionState(status, statusFailed && !checking, issue);
  // OpenCode runs only a model the user picked: signed in is not ready while a tier has none.
  const state = base === "connected" && agentNeedsModel(kind, config, models) ? "pick_model" : base;
  return { status, checking, state, issue };
}

interface CliAgentSettingsProps {
  /** Provider id being viewed (shows its details); anything else shows none. */
  selectedProvider: string;
  /** Provider in use. */
  activeProvider: string;
  /** Name of the provider in use, for the "Viewing Claude" line while another one is. */
  inUseLabel?: string;
  onSelect: (kind: CliAgentKind) => void;
}

/**
 * "Subscription (local CLI)" group of the AI provider settings: Claude,
 * Antigravity and Codex driven through the user's own login, and OpenCode through
 * the provider accounts it was given (Beta). One tile per agent; the selected one
 * shows its connection, models and fallback.
 */
export function CliAgentSettings({ selectedProvider, activeProvider, inUseLabel, onSelect }: CliAgentSettingsProps) {
  const t = useT("settings-cli");
  const refreshStatus = useAgentStore((s) => s.refreshStatus);
  const initAgentStore = useAgentStore((s) => s.init);

  // The viewed agent is checked each time the panel opens; the others only if
  // never checked (the launcher already did at start), so a tile never sits
  // on "Checking…" and opening Settings doesn't start three CLIs.
  useEffect(() => {
    initAgentStore();
    const store = useAgentStore.getState();
    for (const { id } of CLI_AGENTS) {
      if (id === selectedProvider || !store.statuses[id]) void refreshStatus(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initAgentStore, refreshStatus]);

  // A different agent opened: check it too.
  useEffect(() => {
    if (CLI_AGENTS.some((a) => a.id === selectedProvider)) void refreshStatus(selectedProvider as CliAgentKind);
  }, [selectedProvider, refreshStatus]);

  const viewed = CLI_AGENTS.find((a) => a.id === selectedProvider);

  return (
    <div className="rounded-xl border border-border/30 bg-card/50 p-5">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-primary/80">{t("title")}</h3>
        <Tooltip content={t("beta.help")}>
          <span className="rounded-full border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-meta font-semibold uppercase tracking-wider text-warning">
            {t("beta.label")}
          </span>
        </Tooltip>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t("intro", { agents: formatList(CLI_AGENTS.map((a) => a.name), "disjunction") })}</p>

      <div className={`mt-4 grid gap-2.5 ${CLI_AGENTS.length > 3 ? "grid-cols-2" : "grid-cols-3"}`}>
        {CLI_AGENTS.map((agent) => (
          <AgentTile
            key={agent.id}
            agent={agent}
            active={activeProvider === agent.id}
            viewing={selectedProvider === agent.id}
            onSelect={() => onSelect(agent.id)}
          />
        ))}
      </div>

      {viewed && (
        <AgentDetails
          key={viewed.id}
          agent={viewed}
          active={activeProvider === viewed.id}
          inUseLabel={inUseLabel}
        />
      )}
    </div>
  );
}

function AgentTile({
  agent,
  active,
  viewing,
  onSelect,
}: {
  agent: CliAgentInfo;
  active: boolean;
  viewing: boolean;
  onSelect: () => void;
}) {
  const t = useT("settings-cli");
  const { state, status } = useAgentConnection(agent.id, active);
  const label =
    state === "outdated" && needsReleaseLine(status, agent.id) ? outdatedLine(t, status) : rowLabel(t, state);
  return (
    <ProviderCard
      name={agent.name}
      icon={<ProviderLogo id={agent.logo} className="h-3.5 w-3.5 shrink-0" />}
      status={{ label, tone: STATE_TONE[state] }}
      inUse={active}
      viewing={viewing}
      onClick={onSelect}
      help={t("tile.help", { name: agent.name })}
      dotTestId={`${agent.name.toLowerCase()}-status-dot`}
      dotState={state}
    />
  );
}

function AgentDetails({
  agent,
  active,
  inUseLabel,
}: {
  agent: CliAgentInfo;
  active: boolean;
  inUseLabel?: string;
}) {
  const t = useT("settings-cli");
  const kind = agent.id;
  const { status, checking, state, issue } = useAgentConnection(kind, active);
  const [awaitingLogin, setAwaitingLogin] = useState(false);
  const [activating, setActivating] = useState(false);
  const refreshStatus = useAgentStore((s) => s.refreshStatus);
  const refreshModels = useAgentStore((s) => s.refreshModels);
  const checkedAt = useAgentStore((s) => s.checkedAt[kind]);
  const statusError = useAgentStore((s) => s.statusErrors[kind]);
  const modelsRefreshing = useAgentStore((s) => !!s.modelsRefreshing[kind]);
  const now = useNow(15_000);
  const result = checkResult(t, state, statusError, status, kind);
  // A check covers both the connection and the model list.
  const busy = checking || modelsRefreshing;

  // A check also refreshes the model catalog (nothing to ask a missing CLI). One
  // that was too old is checked first: after an update its models load too.
  const handleCheck = async () => {
    const checked = refreshStatus(kind, { refresh: true });
    if (isOutdated(status)) {
      await checked;
      if (isOutdated(useAgentStore.getState().statuses[kind])) return;
    }
    if (status?.installed !== false) void refreshModels(kind);
  };
  // Same rule as "Set as Active": usable unless known to be missing, too old or logged out.
  const unusable = state === "not_installed" || state === "npm_only" || state === "outdated" || state === "logged_out";

  // The same store action as the footer, so both always agree.
  const handleActivate = async () => {
    setActivating(true);
    try {
      await useConfigStore.getState().activateLLMProvider(kind);
    } catch (e) {
      showToast(t("viewing.switchFailed", { name: agent.name, message: e instanceof Error ? e.message : String(e) }), "error");
    } finally {
      setActivating(false);
    }
  };

  // After the login terminal opens: re-check on window focus and every few
  // seconds for a while, until the CLI reports a login.
  useEffect(() => {
    if (!awaitingLogin) return;
    if (state === "connected") {
      setAwaitingLogin(false);
      return;
    }
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      void refreshStatus(kind, { refresh: true });
      if (tries >= LOGIN_POLL_TRIES) setAwaitingLogin(false);
    }, LOGIN_POLL_MS);
    const onFocus = () => void refreshStatus(kind, { refresh: true });
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [awaitingLogin, state, refreshStatus, kind]);

  const handleOpenLogin = async () => {
    try {
      await openCliLoginTerminal(kind);
      setAwaitingLogin(true);
    } catch (e) {
      showToast(t("login.openFailed", { message: e instanceof Error ? e.message : String(e) }), "error");
    }
  };

  const openInstallPage = (url: string) =>
    open(url).catch((err) =>
      showToast(t("install.openFailed", { message: err instanceof Error ? err.message : String(err) }), "error"),
    );

  const versionLine = [status?.version && t("binary.version", { version: status.version }), status?.binary_path]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mt-4 space-y-4 border-t border-border/20 pt-4">
      {!active && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3">
          <p className="text-xs text-muted-foreground">
            {t("viewing.line", { name: agent.name, inUse: inUseLabel ?? t("viewing.anotherProvider") })}
          </p>
          <Hint content={t("viewing.useHelp", { name: agent.name })}>
            <Button
              onClick={handleActivate}
              disabled={unusable || activating}
              className="shrink-0 border border-primary/30 text-primary hover:bg-primary/10"
            >
              {activating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t("viewing.use", { name: agent.name })}
            </Button>
          </Hint>
        </div>
      )}

      {/* Connection */}
      <div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p
              className={`text-xs font-medium ${state === "limited" || state === "error" || state === "outdated" ? "text-warning" : "text-foreground"}`}
            >
              {statusLine(t, kind, state, status, issue)}
            </p>
            {status?.installed && (
              <TruncatedText as="p" text={versionLine} tip={status.binary_path ? t("binary.help", { path: status.binary_path }) : undefined} className="mt-0.5 font-mono text-meta text-muted-foreground/70" />
            )}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {!busy && result && checkedAt !== undefined && (
              <TruncatedText
                text={`${result.text} · ${t("result.checked", { ago: checkedAgo(t, checkedAt, Math.max(now, checkedAt)) })}`}
                role="status"
                className={`max-w-[16rem] text-meta ${result.className}`}
              >
                {result.text}
                <span className="text-muted-foreground">
                  {" · "}
                  {t("result.checked", { ago: checkedAgo(t, checkedAt, Math.max(now, checkedAt)) })}
                </span>
              </TruncatedText>
            )}
            <Hint content={t("check.help", { name: agent.name })}>
              <Button onClick={handleCheck} disabled={busy}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                {busy ? t("check.busy") : t("check.button")}
              </Button>
            </Hint>
          </div>
        </div>

        {(state === "not_installed" || state === "npm_only") && (
          <div
            className={`mt-3 rounded-lg border px-4 py-3 ${
              state === "npm_only" ? "border-warning/20 bg-warning/5" : "border-border/30 bg-accent/20"
            }`}
          >
            <p className="text-xs text-muted-foreground">
              {state === "npm_only" ? t("install.npmNote") : installHint(t, kind, status)}
            </p>
            {agent.installUrl && (
              <Tooltip content={t("install.linkHelp", { name: agent.name })}>
                <a
                  href={agent.installUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    e.preventDefault();
                    void openInstallPage(agent.installUrl as string);
                  }}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  {t(`agents.${kind}.installLink`, { defaultValue: t("install.linkDefault", { name: agent.name }) })}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </Tooltip>
            )}
          </div>
        )}

        {state === "outdated" && status && (
          <div className="mt-3 rounded-lg border border-warning/20 bg-warning/5 px-4 py-3">
            <p className="text-xs text-muted-foreground">{outdatedNote(t, status, kind)}</p>
            {(needsReleaseLine(status, kind) || status.binary_path) && (
              <>
                <p className="mt-2 text-meta text-muted-foreground">
                  {t("outdated.in", {
                    where: needsReleaseLine(status, kind) ? t("outdated.terminal") : shellName(t, status.binary_path ?? ""),
                  })}
                </p>
                <code
                  data-testid="update-command"
                  className="mt-1 block select-all break-all rounded-md border border-border/30 bg-background px-2.5 py-1.5 font-mono text-meta text-foreground"
                >
                  {needsReleaseLine(status, kind) ? opencodeInstallCommand(status) : updateCommand(status.binary_path ?? "")}
                </code>
              </>
            )}
          </div>
        )}

        {(state === "logged_out" || state === "unknown" || state === "api_billed") && (
          <div className="mt-3 rounded-lg border border-warning/20 bg-warning/5 px-4 py-3">
            {state === "api_billed" ? (
              <ApiBilledNote kind={kind} />
            ) : isApiKeyLogin(status) ? (
              <p className="text-xs font-medium text-warning">{t("codexApiKey")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{t(`agents.${kind}.loginHint`)}</p>
            )}
            <div className="mt-2.5 flex items-center gap-3">
              <Hint content={t("login.help", { name: agent.name })}>
                <Button onClick={handleOpenLogin}>
                  <Terminal className="h-3.5 w-3.5" />
                  {t("login.open")}
                </Button>
              </Hint>
              {awaitingLogin && <span className="text-meta text-muted-foreground">{t("login.waiting")}</span>}
            </div>
          </div>
        )}
      </div>

      <ModelSettings agent={agent} active={active} />
      <FallbackSettings agent={agent} />
    </div>
  );
}

/** Where the update command is typed: PowerShell on a Windows path, else "a terminal". */
function shellName(t: T, binaryPath: string): string {
  const shell = updateShell(binaryPath);
  return shell === "PowerShell" ? shell : t("outdated.terminal");
}

function ApiBilledNote({ kind }: { kind: CliAgentKind }) {
  const t = useT("settings-cli");
  const name = cliAgentInfo(kind).name;
  const hint = kind === "claude_cli" || kind === "codex_cli" ? kind : "other";
  return (
    <>
      <p className="text-xs font-medium text-warning">{t("apiBilled.note", { name })}</p>
      <p className="mt-1 text-xs text-muted-foreground">{t(`apiBilled.hint.${hint}`, { name })}</p>
    </>
  );
}

/** The model list of an agent: Claude falls back to its static aliases; the others have none until fetched. */
function modelsFor(kind: CliAgentKind, catalog: ClaudeModelInfo[] | undefined): ClaudeModelInfo[] {
  return catalog ?? (kind === "claude_cli" ? STATIC_CLAUDE_MODELS : []);
}

/** A group's name in a model list: shown, never chosen. */
function heading(value: string, label: string): SelectOption {
  return { value: `group:${value}`, label, disabled: true };
}

function ModelSettings({ agent, active }: { agent: CliAgentInfo; active: boolean }) {
  const t = useT("settings-cli");
  const kind = agent.id;
  const config = useConfigStore((s) => s.cliAgentConfigs[kind]);
  const setAgentConfig = useConfigStore((s) => s.setCliAgentConfig);
  const sessionRunning = useAgentStore((s) => active && Object.values(s.sessions).some(isSessionRunning));
  const catalog = useConfigStore((s) => s.cliAgentModels[kind]);
  const modelsError = useAgentStore((s) => s.modelsErrors[kind]);
  const [changed, setChanged] = useState(false);
  const models = modelsFor(kind, catalog);
  const isClaude = kind === "claude_cli";
  const { latest, pinned } = groupClaudeModels(models);

  // The hint is about sessions running now; once they end it no longer applies.
  useEffect(() => {
    if (!sessionRunning) setChanged(false);
  }, [sessionRunning]);

  const update = (patch: Partial<ClaudeCliConfig>) => {
    setAgentConfig(kind, { ...config, ...patch });
    setChanged(true);
  };

  // Picking a model whose effort levels don't include the saved one saves a
  // level it takes (its own default where it names one), so what is saved is
  // what runs.
  const pickModel = (row: (typeof TIERS)[number], value: string) => {
    const next = findClaudeModel(models, value);
    const patch: Partial<ClaudeCliConfig> = { [row.model]: value };
    if (agent.supportsEffort && next && next.supports_effort && !next.effort_levels.includes(config[row.effort])) {
      patch[row.effort] =
        next.default_effort && next.effort_levels.includes(next.default_effort)
          ? next.default_effort
          : (cliEffectiveEffort(kind, next, config[row.effort]) ?? config[row.effort]);
    }
    update(patch);
  };

  const isOpenCode = kind === "opencode_cli";
  const openCodeGroups = isOpenCode ? opencodeProviderGroups(models) : [];

  /** The model list of the picker, with the group names as headings the pick skips. */
  const modelOptions = (saved: string, info: ClaudeModelInfo | undefined, listed: boolean): SelectOption[] => {
    if (isClaude) {
      const out: SelectOption[] = [];
      if (!listed) out.push({ value: saved, label: info?.display_name || saved });
      const grouped = pinned.length > 0;
      if (grouped) out.push(heading("latest", t("models.latest")));
      out.push(...latest.map((o) => ({ value: o.value, label: o.label })));
      if (grouped) {
        out.push(heading("pinned", t("models.pinned")));
        out.push(...pinned.map((o) => ({ value: o.value, label: o.label })));
      }
      return out;
    }
    if (isOpenCode) {
      // Nothing is chosen until the user picks: the first listed model never runs on its own.
      const out: SelectOption[] = [];
      if (!info) out.push({ value: "", label: models.length === 0 ? t("models.none") : t("models.pick"), disabled: true });
      for (const g of openCodeGroups) {
        out.push(heading(g.id, g.perUse ? t("models.perUseGroup", { label: g.label }) : g.label));
        out.push(...g.models.map((m) => ({ value: m.value, label: opencodeModelLabel(m) })));
      }
      return out;
    }
    if (models.length === 0) return [{ value: saved, label: saved || t("models.defaultModel") }];
    return models.map((m) => ({ value: m.value, label: modelOptionLabel(m) }));
  };

  /** What a tier starts as, for the help bubble. */
  const defaultModel = (tier: "fast" | "deep"): string => {
    const saved = agent.defaultConfig[tier === "fast" ? "fast_model" : "deep_model"];
    if (!saved) return isOpenCode ? t("models.defaultNone") : t("models.defaultFirst");
    return cliModelLabel(kind, saved, models);
  };

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h4 className="text-xs font-semibold text-foreground">{t("models.title")}</h4>
        {changed && sessionRunning ? (
          <span className="text-meta text-muted-foreground">{t("models.appliesNext")}</span>
        ) : (
          modelsError && (
            <Tooltip content={modelsError}>
              <span className="text-meta text-muted-foreground">
                {catalog === undefined
                  ? isClaude
                    ? t("models.unavailableClaude")
                    : t("models.unavailableOther")
                  : t("models.stale")}
              </span>
            </Tooltip>
          )
        )}
      </div>
      {isOpenCode && (
        <p className="mt-1 text-meta text-muted-foreground" data-testid="opencode-privacy">
          {t("opencode.privacy")}
        </p>
      )}
      {isOpenCode && (
        <p className="mt-1 text-meta text-muted-foreground" data-testid="opencode-providers">
          {openCodeGroups.length === 0
            ? t("opencode.noProvider")
            : t("opencode.connected", {
                providers: openCodeGroups
                  .map((g) => (g.perUse ? t("opencode.perUseKey", { label: g.label }) : g.label))
                  .join(", "),
              })}
        </p>
      )}
      <div className="mt-2 space-y-2">
        {TIERS.map((row) => {
          const saved = config[row.model];
          // Claude passes its aliases through; the others run the first listed model when the saved one is gone.
          const info = isClaude ? findClaudeModel(models, saved) : resolveListedModel(models, saved, kind);
          const listed = isClaude
            ? [...latest, ...pinned].some((o) => o.value === saved)
            : models.some((m) => m.value === info?.value);
          // Only a fetched catalog can say a model is gone.
          const unavailable = catalog !== undefined && (isClaude ? !info : !!saved && !findClaudeModel(models, saved));
          const noEffort = !!info && !info.supports_effort;
          const levels = info
            ? info.effort_levels
            : isClaude
              ? [...CLAUDE_EFFORT_VALUES]
              : [...effortRanks(kind)];
          // Shown as the session will run it; the saved effort is kept as chosen.
          const effort = cliEffectiveEffort(kind, info, config[row.effort]) ?? "";
          const selectValue = isClaude ? saved : isOpenCode ? (info?.value ?? "") : (info?.value ?? saved);
          return (
            <div key={row.id} className="divide-y divide-border/20 rounded-lg border border-border/30 px-3">
              <SettingRow
                label={t(`models.${row.id}.model.label`)}
                description={t(`models.${row.id}.model.description`)}
                help={{ body: t(`models.${row.id}.model.help`), defaultValue: defaultModel(row.id) }}
              >
                {({ describedBy }) => (
                  <div className="w-64 max-w-full">
                    <Tooltip content={info?.description ?? ""} disabled={!info?.description}>
                      <span className="block">
                        <Select
                          label={t(`models.${row.id}.model.label`)}
                          value={selectValue}
                          options={modelOptions(saved, info, listed)}
                          onChange={(value) => pickModel(row, value)}
                          describedBy={describedBy}
                          className={`w-full ${unavailable ? "border-warning/50" : ""}`}
                        />
                      </span>
                    </Tooltip>
                    {!isClaude && info?.description && (
                      <p className="mt-1 text-meta text-muted-foreground" data-testid={`${row.model}-note`}>
                        {info.description}
                      </p>
                    )}
                    {unavailable && (
                      <p className="mt-1 text-meta text-warning">
                        {isClaude
                          ? t("models.noLongerClaude")
                          : isOpenCode
                            ? t("models.noLongerPick")
                            : t("models.noLongerUsing", { model: info?.display_name || info?.value })}
                      </p>
                    )}
                  </div>
                )}
              </SettingRow>
              {agent.supportsEffort && (
                <SettingRow
                  label={t(`models.${row.id}.effort.label`)}
                  description={t(`models.${row.id}.effort.description`)}
                  help={{
                    body: t(`models.${row.id}.effort.help`),
                    defaultValue: effortName(t, agent.defaultConfig[row.effort]),
                  }}
                  disabled={noEffort}
                  disabledReason={noEffort ? t("models.effortNone") : undefined}
                >
                  {({ describedBy }) => (
                    <Select
                      label={t(`models.${row.id}.effort.label`)}
                      value={effort}
                      disabled={noEffort}
                      options={
                        noEffort
                          ? [{ value: "", label: t("models.notSupported") }]
                          : levels.map((level) => ({ value: level, label: effortName(t, level) }))
                      }
                      onChange={(value) => update({ [row.effort]: value })}
                      describedBy={describedBy}
                      className="w-36"
                    />
                  )}
                </SettingRow>
              )}
              {agent.supportsThinking && (
                <SettingRow
                  label={t(`models.${row.id}.thinking.label`)}
                  description={t("models.thinkingHint")}
                  help={{
                    body: t(`models.${row.id}.thinking.help`),
                    defaultValue: agent.defaultConfig[row.thinking] ? t("common:on") : t("common:off"),
                  }}
                >
                  <Switch
                    aria-label={t(`models.${row.id}.thinking.label`)}
                    checked={config[row.thinking]}
                    onChange={(on) => update({ [row.thinking]: on })}
                  />
                </SettingRow>
              )}
            </div>
          );
        })}
      </div>
      {!agent.supportsEffort && t(`agents.${kind}.effortNote`, { defaultValue: "" }) !== "" && (
        <p className="mt-2 text-meta text-muted-foreground/70">{t(`agents.${kind}.effortNote`)}</p>
      )}
    </div>
  );
}

function FallbackSettings({ agent }: { agent: CliAgentInfo }) {
  const t = useT("settings-cli");
  const kind = agent.id;
  const config = useConfigStore((s) => s.cliAgentConfigs[kind]);
  const lastModelByProvider = useConfigStore((s) => s.lastModelByProvider);
  const setFallback = useConfigStore((s) => s.setCliAgentFallback);
  const provider = config.fallback_provider;
  const [models, setModels] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  // The fallback provider's models, for the model picker.
  useEffect(() => {
    setModels([]);
    if (!provider) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const key = await getApiKey(provider).catch(() => null);
        const list = await listModels(JSON.stringify({ provider_type: provider, ...(key && { api_key: key }) }));
        if (!cancelled) setModels(list.map((m) => m.id));
      } catch {
        // No list (server down, no key): the saved model and the default stay available.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [provider]);

  const modelOptions = Array.from(
    new Set([config.fallback_model, ...models].filter((m): m is string => !!m)),
  );

  return (
    <div>
      <h4 className="text-xs font-semibold text-foreground">{t("fallback.title")}</h4>
      <p className="mt-0.5 text-meta text-muted-foreground/70">{t("fallback.description", { name: agent.name })}</p>
      <div className="mt-2 divide-y divide-border/20 rounded-lg border border-border/30 px-3">
        <SettingRow
          label={t("fallback.provider.label")}
          help={{ body: t("fallback.provider.help", { name: agent.name }), defaultValue: t("fallback.none") }}
        >
          <Select
            label={t("fallback.provider.label")}
            value={provider ?? ""}
            onChange={(value) => {
              const next = value || null;
              setFallback(kind, next, next ? lastModelByProvider[next] ?? null : null);
            }}
            options={[
              { value: "", label: t("fallback.none") },
              ...CLI_FALLBACK_PROVIDERS.map((p) => ({ value: p, label: FALLBACK_LABELS[p] ?? p })),
            ]}
            className="w-56"
          />
        </SettingRow>
        <SettingRow
          label={t("fallback.model.label")}
          help={{ body: t("fallback.model.help"), defaultValue: t("fallback.firstModel") }}
          disabled={!provider}
        >
          <Select
            label={t("fallback.model.label")}
            value={config.fallback_model ?? ""}
            disabled={!provider}
            onChange={(value) => setFallback(kind, provider, value || null)}
            options={[
              { value: "", label: loading ? t("fallback.loading") : t("fallback.firstModel") },
              ...modelOptions.map((m) => ({ value: m, label: m })),
            ]}
            className="w-56"
          />
        </SettingRow>
      </div>
    </div>
  );
}
