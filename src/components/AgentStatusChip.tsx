// Footer chip for the active subscription CLI agent (Claude, Antigravity, Codex): a status dot, the live
// session's state during a meeting, and a hover card with login state, model,
// effort and thinking per tier, and the meeting's usage and response times.
// Rendered by ServiceStatusBar in both windows.

import { useEffect, useId, useState, type ReactNode } from "react";
import { AnchoredBox } from "../ui/Popover";
import { BUBBLE_SURFACE, BUBBLE_Z } from "../ui/Tooltip";
import { cn } from "../lib/utils";
import { ChevronUp } from "lucide-react";
import i18n, { useT } from "../i18n";
import { ProviderLogo } from "./icons/ProviderLogos";
import { useAgentStore } from "../stores/agentStore";
import { useConfigStore } from "../stores/configStore";
import { useMeetingAgentUsage } from "../hooks/useMeetingAgentUsage";
import {
  npmOnlyNote,
  apiBilledNoteFor,
  avgFirstTokenMs,
  avgLatencyMs,
  formatAgo,
  formatCostEstimate,
  formatDuration,
  formatTokenUsage,
  isApiBilled,
  isOutdated,
  isRateLimited,
  needsReleaseLine,
  outdatedLine,
  outdatedNote,
} from "../lib/agentUsage";
import { agentNeedsModel, cliAgentInfo, cliTierLabel } from "../lib/cliAgents";
import type {
  AgentSessionStatus,
  ClaudeCliConfig,
  ClaudeCliStatus,
  ClaudeModelInfo,
  CliAgentKind,
  SessionUsage,
} from "../lib/types";
import { TruncatedText } from "../ui/TruncatedText";

export type AgentChipState = "idle" | "starting" | "ready" | "busy" | "error" | "limited" | "attention";

// Color carries the state: green ready, amber starting / busy / needs the
// user / limit hit, red error, neutral unknown. Only starting and busy pulse.
const STATE_STYLE: Record<AgentChipState, { dot: string; pill: string; pulse: boolean }> = {
  ready: { dot: "bg-success", pill: "bg-success/10 border border-success/20", pulse: false },
  starting: { dot: "bg-warning", pill: "bg-warning/10 border border-warning/20", pulse: true },
  busy: { dot: "bg-warning", pill: "bg-warning/10 border border-warning/20", pulse: true },
  limited: { dot: "bg-warning", pill: "bg-warning/10 border border-warning/20", pulse: false },
  attention: { dot: "bg-warning", pill: "bg-warning/10 border border-warning/20", pulse: false },
  error: { dot: "bg-destructive", pill: "bg-destructive/10 border border-destructive/20", pulse: false },
  idle: { dot: "bg-muted-foreground/30", pill: "bg-secondary/30 border border-transparent", pulse: false },
};

// Keys of the session state words, translated where they are drawn.
const SESSION_STATE_KEY: Record<AgentSessionStatus["state"], string> = {
  starting: "agentChip.sessionState.starting",
  ready: "agentChip.sessionState.ready",
  busy: "agentChip.sessionState.busy",
  error: "agentChip.sessionState.error",
  closed: "agentChip.sessionState.closed",
};

function sessionState(sessions: AgentSessionStatus[]): { state: AgentChipState; label: string } {
  // A with-sources session that failed to start is reported on the sources
  // pills; the plain session still answers, so the chip stays as it was.
  const errors = sessions.filter((s) => s.state === "error" && !s.with_sources);
  if (errors.length > 0) {
    // A real fault outranks a limit on the other tier.
    return errors.every(isRateLimited)
      ? { state: "limited", label: i18n.t("models:agentChip.label.usageLimit") }
      : { state: "error", label: i18n.t("models:agentChip.label.sessionError") };
  }
  if (sessions.some((s) => s.state === "busy")) return { state: "busy", label: i18n.t("models:agentChip.label.thinking") };
  if (sessions.some((s) => s.state === "starting")) return { state: "starting", label: i18n.t("models:agentChip.label.starting") };
  return { state: "ready", label: i18n.t("models:agentChip.label.sessionReady") };
}

function providerState(
  status: ClaudeCliStatus | undefined,
  statusError: string | undefined,
  kind: CliAgentKind,
  needsModel: boolean,
): { state: AgentChipState; label: string } {
  if (!status) return { state: "idle", label: statusError ? "" : i18n.t("models:agentChip.label.checking") };
  if (!status.installed) {
    return { state: "attention", label: status.npm_only ? i18n.t("models:agentChip.label.needsNativeInstall") : i18n.t("models:agentChip.label.notInstalled") };
  }
  if (isOutdated(status)) {
    return { state: "attention", label: needsReleaseLine(status, kind) ? outdatedLine(status, kind) : i18n.t("models:agentChip.label.needsUpdate") };
  }
  if (!status.auth) return { state: "idle", label: "" };
  if (!status.auth.logged_in) return { state: "attention", label: i18n.t("models:agentChip.label.notLoggedIn") };
  // Usable, but never green: it doesn't use the subscription.
  if (isApiBilled(status)) return { state: "attention", label: i18n.t("models:agentChip.label.apiAccount") };
  // OpenCode runs only a model the user picked.
  if (needsModel) return { state: "attention", label: i18n.t("models:agentChip.label.pickModel") };
  return { state: "ready", label: i18n.t("models:agentChip.label.ready") };
}

function providerNote(kind: CliAgentKind, status: ClaudeCliStatus | undefined, needsModel: boolean): string {
  const product = kind === "claude_cli" ? "Claude Code" : cliAgentInfo(kind).name;
  if (status && !status.installed) return status.npm_only ? npmOnlyNote() : i18n.t("models:agentChip.note.notInstalled", { product });
  if (isOutdated(status)) return i18n.t("models:agentChip.note.outdated", { line: outdatedLine(status, kind), note: outdatedNote(status, kind) });
  if (status?.auth && !status.auth.logged_in) return i18n.t("models:agentChip.note.signIn");
  if (needsModel) return i18n.t("models:agentChip.note.pickModel");
  return "";
}

/** "Signed in · Max plan" / "Not logged in" / "" when unknown. */
function loginLine(status: ClaudeCliStatus | undefined): string {
  if (!status?.installed || !status.auth) return "";
  if (!status.auth.logged_in) return i18n.t("models:agentChip.login.notLoggedIn");
  const plan = status.auth.subscription_type;
  return plan
    ? i18n.t("models:agentChip.login.signedInPlan", { plan: `${plan.charAt(0).toUpperCase()}${plan.slice(1)}` })
    : i18n.t("models:agentChip.login.signedIn");
}

interface TierRow {
  tier: "fast" | "deep";
  label: string;
  thinking: boolean;
  state: AgentSessionStatus["state"] | null;
}

function tierRows(
  kind: CliAgentKind,
  sessions: AgentSessionStatus[],
  cfg: ClaudeCliConfig,
  models?: ClaudeModelInfo[],
): TierRow[] {
  return (["fast", "deep"] as const).map((tier) => {
    const s = sessions.find((x) => x.tier === tier && !x.with_sources) ?? sessions.find((x) => x.tier === tier);
    const effort = tier === "fast" ? cfg.fast_effort : cfg.deep_effort;
    const model = s?.model ?? (tier === "fast" ? cfg.fast_model : cfg.deep_model);
    return {
      tier,
      label: cliTierLabel(kind, model, effort, models),
      thinking: tier === "fast" ? cfg.fast_thinking : cfg.deep_thinking,
      state: s?.state ?? null,
    };
  });
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right tabular-nums text-foreground/90">{children}</dd>
    </div>
  );
}

function HoverCard({
  id,
  kind,
  sessions,
  usage,
  cfg,
  status,
  note,
  apiBilled,
  models,
}: {
  id: string;
  kind: CliAgentKind;
  sessions: AgentSessionStatus[];
  usage: SessionUsage;
  cfg: ClaudeCliConfig;
  status: ClaudeCliStatus | undefined;
  note: string;
  apiBilled: boolean;
  models?: ClaudeModelInfo[];
}) {
  const t = useT("models");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const inSession = sessions.length > 0;
  const login = loginLine(status);
  // A Claude that is too old fails every session the same way: the update note says more.
  const detail = isOutdated(status) ? undefined : sessions.find((s) => s.state === "error" && s.detail)?.detail;
  const avg = avgLatencyMs(usage);
  const avgFirst = avgFirstTokenMs(usage);
  const agent = cliAgentInfo(kind);

  return (
    <AnchoredBox
      id={id}
      role="tooltip"
      data-testid="agent-hover-card"
      z={BUBBLE_Z}
      className={cn(BUBBLE_SURFACE, "w-80")}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-semibold text-foreground">
          {apiBilled ? t("agentChip.cardTitleApi", { name: agent.name }) : t("agentChip.cardTitleSubscription", { name: agent.name })}
        </span>
        {login && <TruncatedText text={login} className="text-muted-foreground" />}
      </div>
      {apiBilled && <p className="mt-1 text-warning">{apiBilledNoteFor(agent.name)}</p>}

      <dl className="mt-2.5 space-y-1">
        {tierRows(kind, sessions, cfg, models).map((row) => (
          <Row key={row.tier} label={t(`agentChip.tier.${row.tier}`)}>
            {row.label}
            {agent.supportsThinking && <> · {row.thinking ? t("agentChip.thinkingOn") : t("agentChip.thinkingOff")}</>}
            {row.state && <span className="text-muted-foreground"> · {t(SESSION_STATE_KEY[row.state])}</span>}
          </Row>
        ))}
      </dl>

      {inSession && (
        <dl className="mt-2.5 space-y-1 border-t border-border/30 pt-2.5">
          <Row label={t("agentChip.row.requests")}>{usage.requests}</Row>
          {usage.requests > 0 && usage.last_request_at_ms > 0 && (
            <Row label={t("agentChip.row.lastRequest")}>
              {formatAgo(usage.last_request_at_ms, Math.max(now, usage.last_request_at_ms))} ·{" "}
              {formatDuration(usage.last_latency_ms)}
            </Row>
          )}
          {avg != null && (
            <Row label={t("agentChip.row.avgResponse")}>
              {formatDuration(avg)}
              {avgFirst != null && (
                <span className="text-muted-foreground"> · {t("agentChip.row.firstWords", { duration: formatDuration(avgFirst) })}</span>
              )}
            </Row>
          )}
          <Row label={t("agentChip.row.tokens")}>{formatTokenUsage(usage)}</Row>
          <p className="pt-0.5 text-muted-foreground">{formatCostEstimate(usage, apiBilled)}</p>
        </dl>
      )}

      {(detail || note) && (
        <p className={`mt-2.5 border-t border-border/30 pt-2.5 ${detail ? "text-destructive" : "text-muted-foreground"}`}>
          {detail ?? note}
        </p>
      )}
    </AnchoredBox>
  );
}

export function AgentStatusChip({
  kind = "claude_cli",
  compact = false,
  onClick,
  pickerOpen = false,
}: {
  /** The CLI agent in use. */
  kind?: CliAgentKind;
  compact?: boolean;
  onClick?: () => void;
  pickerOpen?: boolean;
}) {
  const t = useT("models");
  const agent = cliAgentInfo(kind);
  const status = useAgentStore((s) => s.statuses[kind]);
  const statusError = useAgentStore((s) => s.statusErrors[kind]);
  const cfg = useConfigStore((s) => s.cliAgentConfigs[kind]);
  const agentModels = useConfigStore((s) => s.cliAgentModels[kind]);
  const { sessions, usage } = useMeetingAgentUsage();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const cardId = useId();

  // Session updates only arrive once the store has subscribed (per window).
  useEffect(() => {
    const store = useAgentStore.getState();
    store.init();
    if (!store.statuses[kind]) void store.refreshStatus(kind);
  }, [kind]);

  // Closed sessions are dropped from the store, so any session here is open.
  const inSession = sessions.length > 0;
  const apiBilled = isApiBilled(status);
  // Too old to start: its failed sessions only repeat it, so the update need leads.
  const needsModel = agentNeedsModel(kind, cfg, agentModels);
  const chip = inSession && !isOutdated(status) ? sessionState(sessions) : providerState(status, statusError, kind, needsModel);
  // An API-billed login is never shown green, in a session or not.
  const state: AgentChipState = apiBilled && chip.state === "ready" ? "attention" : chip.state;
  const label = chip.label;
  const style = STATE_STYLE[state];
  // The picker replaces the card while it is open.
  const cardOpen = (hovered || focused) && !dismissed && !pickerOpen;
  const Chip = onClick ? "button" : "div";

  return (
    <div
      className="relative"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        setDismissed(false);
      }}
    >
      <Chip
        {...(onClick ? { type: "button" as const, "aria-haspopup": "dialog" as const } : { tabIndex: 0 })}
        data-testid="agent-status-chip"
        aria-label={label ? t("agentChip.ariaWithState", { name: agent.name, state: label }) : t("agentChip.aria", { name: agent.name })}
        aria-describedby={cardOpen ? cardId : undefined}
        aria-expanded={onClick ? pickerOpen : undefined}
        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-left transition-colors duration-200 ui-focus ${style.pill} ${
          onClick ? "cursor-pointer hover:brightness-110" : ""
        }`}
        onClick={onClick}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setDismissed(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setDismissed(true);
        }}
      >
        <span className="relative flex h-2 w-2 shrink-0">
          {style.pulse && (
            <span className={`absolute inline-flex h-full w-full animate-pulse rounded-full ${style.dot} opacity-40`} />
          )}
          <span
            data-testid="agent-status-dot"
            data-state={state}
            className={`relative inline-flex h-2 w-2 rounded-full transition-colors duration-200 ${style.dot}`}
          />
        </span>
        <ProviderLogo id={agent.logo} className={`h-3.5 w-3.5 shrink-0 ${state === "idle" ? "opacity-50" : ""}`} />
        <span className="flex min-w-0 items-center gap-1">
          {!compact && <span className="text-xs font-medium text-foreground/90">{agent.name}</span>}
          {label && (
            <TruncatedText text={label} className={`${compact ?"text-xs font-medium text-foreground/90" :"text-meta text-foreground/60"}`} />
          )}
        </span>
        {onClick && (
          <ChevronUp
            className={`h-2.5 w-2.5 shrink-0 transition-all duration-200 ${
              pickerOpen ? "rotate-0 text-foreground/60" : "rotate-180 text-muted-foreground/50"
            }`}
          />
        )}
      </Chip>
      {cardOpen && (
        <HoverCard
          id={cardId}
          kind={kind}
          sessions={sessions}
          usage={usage}
          cfg={cfg}
          status={status}
          note={inSession && !isOutdated(status) ? "" : providerNote(kind, status, needsModel)}
          apiBilled={apiBilled}
          models={agentModels}
        />
      )}
    </div>
  );
}
