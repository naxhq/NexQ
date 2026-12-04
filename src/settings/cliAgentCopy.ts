// The words of the "Subscription (local CLI)" settings: each state of an agent as a sentence in the
// window's language. The decisions (is it too old, is it logged in) stay with src/lib/agentUsage.ts;
// this file only says them, from the settings-cli catalog.

import { isApiKeyLogin, needsReleaseLine, opencodeInstallCommand, releaseLineOf, versionNumber } from "../lib/agentUsage";
import { cliAgentInfo, cliEffortLabel } from "../lib/cliAgents";
import type { StatusTone } from "./ProviderCard";
import type { useT } from "../i18n";
import type { CliAgentKind, CliAgentStatus } from "../lib/types";

/** The translate function of the settings-cli namespace. */
export type T = ReturnType<typeof useT>;

export type ConnectionState =
  | "checking"
  | "failed"
  | "connected"
  | "api_billed"
  | "logged_out"
  | "not_installed"
  | "npm_only"
  | "outdated"
  | "pick_model"
  | "unknown"
  | "limited"
  | "error";

/** A session of the agent in use that stopped: a usage limit, or a fault. */
export interface SessionIssue {
  kind: "limited" | "error" | "pick_model";
  detail: string;
}

// Color carries the state: green ok, amber needs the user, neutral absent.
export const STATE_TONE: Record<ConnectionState, StatusTone> = {
  checking: "checking",
  failed: "warn",
  connected: "ok",
  api_billed: "warn",
  logged_out: "warn",
  unknown: "warn",
  not_installed: "neutral",
  npm_only: "warn",
  outdated: "warn",
  pick_model: "warn",
  limited: "warn",
  error: "warn",
};

/** What the status line calls the program ("Claude Code"; the others by their own name). */
export function productName(kind: CliAgentKind): string {
  return kind === "claude_cli" ? "Claude Code" : cliAgentInfo(kind).name;
}

function planLabel(plan: string | null): string | null {
  if (!plan) return null;
  return plan.charAt(0).toUpperCase() + plan.slice(1);
}

/** Short state shown on the provider row. */
export function rowLabel(t: T, state: ConnectionState): string {
  return t(`state.${state}`);
}

/** "Claude Code 2.1.206 is too old" (the version is left out when unknown); "Needs OpenCode 1.19.x". */
export function outdatedLine(t: T, status: CliAgentStatus | undefined, kind?: string): string {
  if (needsReleaseLine(status, kind)) return t("outdated.needsRelease", { line: releaseLineOf(status) });
  const version = versionNumber(status?.version);
  return version
    ? t("outdated.line", { product: "Claude Code", version })
    : t("outdated.lineNoVersion", { product: "Claude Code" });
}

/** What to do about an outdated Claude Code, or an OpenCode release NexQ is not tested with. */
export function outdatedNote(t: T, status: CliAgentStatus | undefined, kind?: string): string {
  if (needsReleaseLine(status, kind)) {
    return t("outdated.noteRelease", { line: releaseLineOf(status), command: opencodeInstallCommand(status) });
  }
  return status?.required_version
    ? t("outdated.noteMinimum", { version: status.required_version })
    : t("outdated.noteNewer");
}

/** Full state line of the details panel. */
export function statusLine(
  t: T,
  kind: CliAgentKind,
  state: ConnectionState,
  status: CliAgentStatus | undefined,
  issue: SessionIssue | null,
): string {
  switch (state) {
    case "checking":
      return t("line.checking", { product: productName(kind) });
    case "failed":
      return t("line.failed", { product: productName(kind) });
    case "not_installed":
      return t("line.notInstalled");
    case "npm_only":
      return t("line.npmOnly");
    case "outdated":
      return outdatedLine(t, status, kind);
    case "pick_model":
      return t("line.pickModel");
    case "unknown":
      return t("line.unknown");
    case "logged_out":
      return isApiKeyLogin(status) ? t("line.apiKeyLogin") : t("line.loggedOut");
    case "limited":
    case "error":
      return issue?.detail || (state === "limited" ? t("line.limited") : t("line.stopped"));
    case "connected":
    case "api_billed": {
      const auth = status?.auth;
      const who =
        auth?.email ??
        (auth?.auth_method === "google"
          ? t("line.google")
          : auth?.auth_method === "opencode"
            ? t("line.provider")
            : t("line.loggedIn"));
      return state === "api_billed"
        ? [who, t("line.notSubscription")].join(" · ")
        : [who, planLabel(auth?.subscription_type ?? null)].filter(Boolean).join(" · ");
    }
  }
}

/** Outcome of the last check, shown next to Check connection; color only where it means something. */
export function checkResult(
  t: T,
  state: ConnectionState,
  error: string | undefined,
  status?: CliAgentStatus,
  kind?: CliAgentKind,
): { text: string; className: string } | null {
  if (state === "checking") return null;
  // The last check itself failed: say so, not the state an earlier check found.
  if (error) return { text: t("result.couldntCheckWhy", { error }), className: "text-warning" };
  switch (state) {
    case "connected":
    case "limited":
    case "error":
      return { text: t("result.connected"), className: "text-success" };
    case "api_billed":
      return { text: t("result.notSubscription"), className: "text-warning" };
    case "logged_out":
      return { text: t("result.notLoggedIn"), className: "text-warning" };
    case "unknown":
      return { text: t("result.loginUnavailable"), className: "text-warning" };
    case "npm_only":
      return { text: t("result.npmOnly"), className: "text-warning" };
    case "outdated":
      // An OpenCode newer than the tested line is not "too old": it needs that line.
      return {
        text: needsReleaseLine(status, kind) ? outdatedLine(t, status, kind) : t("result.updateNeeded"),
        className: "text-warning",
      };
    case "pick_model":
      return { text: t("result.pickModel"), className: "text-warning" };
    case "not_installed":
      return { text: t("result.notInstalled"), className: "text-muted-foreground" };
    case "failed":
      return { text: t("result.couldntCheck"), className: "text-warning" };
  }
}

/** "just now", "5 min ago", "2 h ago", "3 d ago". */
export function checkedAgo(t: T, at: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  if (seconds < 60) return t("ago.justNow");
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t("ago.minutes", { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("ago.hours", { count: hours });
  return t("ago.days", { count: Math.floor(hours / 24) });
}

/** The name of an effort level in the window's language; a level nobody named stays as the CLI says it. */
export function effortName(t: T, level: string): string {
  return t(`effort.${level}`, { defaultValue: cliEffortLabel(level) });
}

/** What the not-installed panel says for `kind`. */
export function installHint(t: T, kind: CliAgentKind, status: CliAgentStatus | undefined): string {
  return kind === "opencode_cli"
    ? t("agents.opencode_cli.installHint", { command: opencodeInstallCommand(status) })
    : t(`agents.${kind}.installHint`);
}
