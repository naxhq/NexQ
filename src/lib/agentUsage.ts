// Pure helpers for Claude session status and usage, shared by the footer chip,
// the AI Log header and the fallback toast.

import i18n, { formatNumber } from "../i18n";
import type { AgentSessionStatus, ClaudeCliStatus, SessionUsage } from "./types";

/** Shown wherever a login that bills an API account would read as connected. */
export function apiBilledNoteFor(agentName: string): string {
  return i18n.t("models:agentChip.apiBilled", { name: agentName });
}

/** Shown when only an npm install of Claude Code (`claude.cmd`) was found. */
export const npmOnlyNote = (): string => i18n.t("models:agentChip.note.npmOnly");

/** Claude Code is installed but older than NexQ can launch (the backend sets `required_version` only then). */
export function isOutdated(status: ClaudeCliStatus | undefined | null): boolean {
  return !!status?.installed && !!status.required_version;
}

/** The `2.1.206` of a `--version` output such as "2.1.206 (Claude Code)", or null. */
export function versionNumber(version: string | null | undefined): string | null {
  return version?.match(/\d+\.\d+\.\d+/)?.[0] ?? null;
}

/** The release line NexQ needs of OpenCode ("1.19.x"): what the backend says, nothing is written here. */
export function releaseLineOf(status: ClaudeCliStatus | undefined | null): string | null {
  return status?.tested_release ?? status?.required_version ?? null;
}

/** "1.19" of "1.19.x" (what npm takes after the `@`). */
function releaseSpec(status: ClaudeCliStatus | undefined | null): string | null {
  return releaseLineOf(status)?.replace(/\.x$/, "") ?? null;
}

/** The command that installs the OpenCode release line NexQ is tested with. */
export function opencodeInstallCommand(status: ClaudeCliStatus | undefined | null): string {
  const spec = releaseSpec(status);
  return spec ? `npm i -g opencode-ai@${spec}` : "npm i -g opencode-ai";
}

/**
 * Claude Code reports the oldest version it needs (`2.1.328`); OpenCode the release
 * line it is tested with (`1.19.x`), because a newer one is refused too. The status
 * does not name its CLI, so a caller that knows it passes `kind`; without one the
 * shape of the requirement tells (a minimum version is never a line).
 */
export function needsReleaseLine(status: ClaudeCliStatus | undefined | null, kind?: string): boolean {
  if (!status?.required_version) return false;
  return kind ? kind === "opencode_cli" : status.required_version.endsWith(".x");
}

/** "Claude Code 2.1.206 is too old" (the version is left out when unknown); "Needs OpenCode 1.19.x". */
export function outdatedLine(status: ClaudeCliStatus | undefined | null, kind?: string): string {
  if (needsReleaseLine(status, kind)) return i18n.t("app:cli.outdated.needsRelease", { line: releaseLineOf(status) });
  const version = versionNumber(status?.version);
  return version
    ? i18n.t("app:cli.outdated.line", { product: "Claude Code", version })
    : i18n.t("app:cli.outdated.lineNoVersion", { product: "Claude Code" });
}

/** What to do about an outdated Claude Code, or an OpenCode release NexQ is not tested with. */
export function outdatedNote(status: ClaudeCliStatus | undefined | null, kind?: string): string {
  if (needsReleaseLine(status, kind)) {
    return i18n.t("app:cli.outdated.noteRelease", { line: releaseLineOf(status), command: opencodeInstallCommand(status) });
  }
  return status?.required_version
    ? i18n.t("app:cli.outdated.noteMinimum", { version: status.required_version })
    : i18n.t("app:cli.outdated.noteNewer");
}

/** A Windows path (drive letter or network share). */
function isWindowsPath(path: string): boolean {
  return /^[A-Za-z]:[\\/]|^\\\\/.test(path);
}

/** Where the update command is typed: "PowerShell" (a program name) or "terminal" (the caller says it in words). */
export function updateShell(binaryPath: string): "PowerShell" | "terminal" {
  return isWindowsPath(binaryPath) ? "PowerShell" : "terminal";
}

/**
 * The command that updates the Claude Code at `binaryPath`. Single quotes, so a
 * `$` in the path stays literal; PowerShell also needs its call operator to run
 * a quoted path.
 */
export function updateCommand(binaryPath: string): string {
  return isWindowsPath(binaryPath)
    ? `& '${binaryPath.replace(/'/g, "''")}' update`
    : `'${binaryPath.replace(/'/g, "'\\''")}' update`;
}

/** The Claude login bills an API account (usable, but not the subscription). */
export function isApiBilled(status: ClaudeCliStatus | undefined | null): boolean {
  return status?.auth?.login === "api_billed";
}

/** Shown where a Codex API-key login would otherwise read as connected. */
export const codexApiKeyNote = (): string => i18n.t("app:cli.codexApiKey");

/** Codex is logged in with an API key: not usable (the backend reports it as not logged in, with this method). */
export function isApiKeyLogin(status: ClaudeCliStatus | undefined | null): boolean {
  return status?.auth?.auth_method === "api_key" && !status.auth.logged_in;
}

export function formatTokens(n: number): string {
  return formatNumber(Math.round(n));
}

const dollars = (usd: number): string => formatNumber(usd, { style: "currency", currency: "USD" });

export function formatCost(usd: number): string {
  if (usd > 0 && usd < 0.005) return i18n.t("models:usage.costTiny", { amount: dollars(0.01) });
  return dollars(usd);
}

export const EMPTY_USAGE: SessionUsage = {
  input_tokens: 0,
  cache_read_tokens: 0,
  cache_write_tokens: 0,
  output_tokens: 0,
  thinking_tokens: 0,
  cost_usd: 0,
  requests: 0,
  total_latency_ms: 0,
  total_first_token_ms: 0,
  last_latency_ms: 0,
  last_request_at_ms: 0,
};

/** Every prompt token: uncached, cache reads and cache writes. */
export function promptTokens(u: Pick<SessionUsage, "input_tokens" | "cache_read_tokens" | "cache_write_tokens">): number {
  return u.input_tokens + (u.cache_read_tokens ?? 0) + (u.cache_write_tokens ?? 0);
}

/** "850 ms" / "1.2 s" / "31 s" / "2 min 5 s" */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return i18n.t("models:usage.duration.ms", { value: formatNumber(Math.round(ms)) });
  const s = ms / 1000;
  if (s < 10) {
    const one = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
    return i18n.t("models:usage.duration.seconds", { value: formatNumber(Math.round(s * 10) / 10, one) });
  }
  if (s < 60) return i18n.t("models:usage.duration.seconds", { value: formatNumber(Math.round(s)) });
  const m = Math.floor(s / 60);
  const rest = Math.round(s - m * 60);
  return rest > 0
    ? i18n.t("models:usage.duration.minutesSeconds", { min: formatNumber(m), sec: formatNumber(rest) })
    : i18n.t("models:usage.duration.minutes", { min: formatNumber(m) });
}

/** "Last answer: 1.2 s total, first words after 600 ms" */
export function lastAnswerTooltip(latencyMs: number, firstTokenMs: number | null): string {
  return firstTokenMs != null
    ? i18n.t("models:usage.lastAnswerFirst", { total: formatDuration(latencyMs), first: formatDuration(firstTokenMs) })
    : i18n.t("models:usage.lastAnswer", { total: formatDuration(latencyMs) });
}

/** "just now" / "40 s ago" / "2 min ago" / "3 h ago" */
export function formatAgo(atMs: number, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - atMs) / 1000));
  if (s < 10) return i18n.t("models:usage.ago.now");
  if (s < 60) return i18n.t("models:usage.ago.seconds", { value: formatNumber(s) });
  const m = Math.floor(s / 60);
  if (m < 60) return i18n.t("models:usage.ago.minutes", { value: formatNumber(m) });
  return i18n.t("models:usage.ago.hours", { value: formatNumber(Math.floor(m / 60)) });
}

/** Average wall time per answered request (ms), or null before the first one. */
export function avgLatencyMs(u: SessionUsage): number | null {
  return u.requests > 0 ? u.total_latency_ms / u.requests : null;
}

/** Average time to the first words per answered request (ms), or null. */
export function avgFirstTokenMs(u: SessionUsage): number | null {
  return u.requests > 0 ? u.total_first_token_ms / u.requests : null;
}

/** "45,210 in (38,000 cached)": every prompt token, and how many came from the cache. */
export function formatPromptTokens(u: Pick<SessionUsage, "input_tokens" | "cache_read_tokens" | "cache_write_tokens">): string {
  const cached = u.cache_read_tokens ?? 0;
  return cached > 0
    ? i18n.t("models:usage.promptInCached", { tokens: formatTokens(promptTokens(u)), cached: formatTokens(cached) })
    : i18n.t("models:usage.promptIn", { tokens: formatTokens(promptTokens(u)) });
}

/** "in 45,210 (38,000 cached) · out 1,240 (thinking 300)" */
export function formatTokenUsage(u: SessionUsage): string {
  const cached = u.cache_read_tokens ?? 0;
  const thinking = u.thinking_tokens ?? 0;
  const tokensIn = cached > 0
    ? i18n.t("models:usage.tokensInCached", { tokens: formatTokens(promptTokens(u)), cached: formatTokens(cached) })
    : i18n.t("models:usage.tokensIn", { tokens: formatTokens(promptTokens(u)) });
  const tokensOut = thinking > 0
    ? i18n.t("models:usage.tokensOutThinking", { tokens: formatTokens(u.output_tokens), thinking: formatTokens(thinking) })
    : i18n.t("models:usage.tokensOut", { tokens: formatTokens(u.output_tokens) });
  return `${tokensIn} · ${tokensOut}`;
}

/** "3 requests · 45,210 in (38,000 cached) / 1,240 out · avg 1.4 s" */
export function formatUsageSummary(u: SessionUsage): string {
  const parts = [
    i18n.t("models:usage.requests", { count: u.requests }),
    i18n.t("models:usage.promptOut", { prompt: formatPromptTokens(u), out: formatTokens(u.output_tokens) }),
  ];
  const avg = avgLatencyMs(u);
  if (avg != null) parts.push(i18n.t("models:usage.avg", { duration: formatDuration(avg) }));
  return parts.join(" · ");
}

/**
 * The cost line shown wherever usage appears. `apiBilled` null: the agent that
 * ran the sessions is unknown, so no billing claim is made.
 */
export function formatCostEstimate(u: SessionUsage, apiBilled: boolean | null = false): string {
  const cost = formatCost(u.cost_usd);
  if (apiBilled === null) return i18n.t("models:usage.costEstimate", { cost });
  return i18n.t(apiBilled ? "models:usage.costEstimateApi" : "models:usage.costEstimateSubscription", { cost });
}

/** Name used when the agent behind the sessions is not known. */
export const neutralAgentLabel = (): string => i18n.t("models:usage.neutralAgent");

/**
 * Who the meeting's agent sessions are attributed to. Session rows carry no
 * agent kind, so only an active CLI agent can be named (and its billing
 * claimed); with an API provider active the sessions may come from any agent,
 * so the label is neutral and no billing is claimed.
 */
export function usageAttribution(
  llmProvider: string,
  statuses: Record<string, ClaudeCliStatus | undefined>,
  agentName: (provider: string) => string,
  isAgent: (provider: string) => boolean,
): { label: string; apiBilled: boolean | null } {
  if (!isAgent(llmProvider)) return { label: neutralAgentLabel(), apiBilled: null };
  return { label: agentName(llmProvider), apiBilled: isApiBilled(statuses[llmProvider]) };
}

/** Live-scope sessions of one meeting (fast and/or deep). */
export function liveSessionsOf(
  sessions: Record<string, AgentSessionStatus>,
  meetingId: string | null,
): AgentSessionStatus[] {
  if (!meetingId) return [];
  return Object.values(sessions).filter((s) => s.scope === "live" && s.meeting_id === meetingId);
}

/** Cumulative fields of `SessionUsage` (only ever grow within a scope). */
const CUMULATIVE: Array<Exclude<keyof SessionUsage, "last_latency_ms" | "last_request_at_ms">> = [
  "input_tokens",
  "cache_read_tokens",
  "cache_write_tokens",
  "output_tokens",
  "thinking_tokens",
  "cost_usd",
  "requests",
  "total_latency_ms",
  "total_first_token_ms",
];

/**
 * Cumulative usage of a meeting. Every session carries the usage of its whole
 * scope (both tiers), snapshotted when that session last changed, so tiers are
 * not summed: the larger snapshot per field is the latest one. The "last
 * request" fields come from the snapshot that saw the latest request.
 */
export function scopeUsage(list: AgentSessionStatus[]): SessionUsage {
  return list.reduce<SessionUsage>((acc, s) => {
    const u = { ...EMPTY_USAGE, ...s.usage };
    const next = { ...acc };
    for (const field of CUMULATIVE) next[field] = Math.max(acc[field], u[field]);
    if (u.last_request_at_ms > acc.last_request_at_ms) {
      next.last_request_at_ms = u.last_request_at_ms;
      next.last_latency_ms = u.last_latency_ms;
    }
    return next;
  }, { ...EMPTY_USAGE });
}

/** Text fallback for a limit error when the backend sent no `error_kind`. */
export function isRateLimitText(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text.toLowerCase();
  return (
    t.includes("rate limit") ||
    t.includes("usage limit") ||
    (t.includes("limit reached") && !t.includes("context")) ||
    t.includes("too many requests") ||
    t.includes("per minute")
  );
}

/** The session stopped on a usage / rate limit (not a fault). */
export function isRateLimited(s: Pick<AgentSessionStatus, "error_kind" | "detail">): boolean {
  return s.error_kind != null ? s.error_kind === "rate_limited" : isRateLimitText(s.detail);
}
