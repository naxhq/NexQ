// The CLI agents (Claude, Antigravity, Codex, OpenCode): one data array
// that the settings, footer and status chip all read, plus the model and
// effort wording they share. Mirrors Rust `CliAgentKind`.

import type { CliLogoId } from "../components/icons/ProviderLogos";
import { CLAUDE_EFFORT_VALUES, CLI_EFFORT_RANKS, effectiveEffort, findClaudeModel, isClaudeAlias } from "./claudeModels";
import { isMacPlatform } from "./shortcutLabel";
import i18n from "../i18n";
import type { ClaudeCliConfig, ClaudeModelInfo, CliAgentKind } from "./types";

export interface CliAgentInfo {
  /** Provider id, the same as the backend's `CliAgentKind`. */
  id: CliAgentKind;
  /** Short name: "Claude", "Antigravity", "Codex". */
  name: string;
  logo: CliLogoId;
  /** Has an effort level per tier. Antigravity bakes effort into its model names. */
  supportsEffort: boolean;
  /** Said under the models when there is no effort setting. */
  effortNote?: string;
  /** Has the extended thinking switch (Claude only). */
  supportsThinking: boolean;
  /** Said when the user is logged out: how the login works. */
  loginHint: string;
  /** Said when the CLI is not installed. */
  installHint: string;
  /** Where to get it, when there is a page for that. */
  installUrl?: string;
  installLinkLabel?: string;
  /** Mirrors Rust `ClaudeCliConfig::default_for(kind)`. */
  defaultConfig: ClaudeCliConfig;
}

const BASE_CONFIG: ClaudeCliConfig = {
  fast_model: "haiku",
  fast_effort: "low",
  deep_model: "sonnet",
  deep_effort: "medium",
  fast_thinking: false,
  deep_thinking: true,
  fallback_provider: null,
  fallback_model: null,
};

export const CLAUDE_INSTALL_URL = "https://code.claude.com/docs/en/setup";
export const ANTIGRAVITY_INSTALL_URL = "https://antigravity.google";
export const OPENCODE_INSTALL_URL = "https://opencode.ai";

/**
 * OpenCode switch: while this is false it is not offered anywhere (settings,
 * footer, setup, model picker). On since it was run for real against OpenCode
 * 1.19, on Windows only (its program is found the Windows way). Mirrors Rust
 * `OPENCODE_ENABLED` (`llm/cli_agent/mod.rs`): flip both together.
 */
export const OPENCODE_ENABLED = true;

/** The agents shown, given whether OpenCode is switched on. */
export function visibleCliAgents(all: readonly CliAgentInfo[], opencodeOn: boolean): CliAgentInfo[] {
  return all.filter((a) => a.id !== "opencode_cli" || opencodeOn);
}

const ALL_CLI_AGENTS: CliAgentInfo[] = [
  {
    id: "claude_cli",
    name: "Claude",
    logo: "claude_cli",
    supportsEffort: true,
    supportsThinking: true,
    loginHint:
      "Log in once in a terminal: Claude opens there and walks you through it. Your login stays between you and Claude.",
    installHint: "Claude Code isn't installed on this PC. Install it, log in once, then check the connection.",
    installUrl: CLAUDE_INSTALL_URL,
    installLinkLabel: "Install Claude Code",
    defaultConfig: BASE_CONFIG,
  },
  {
    id: "antigravity_cli",
    name: "Antigravity",
    logo: "antigravity_cli",
    supportsEffort: false,
    effortNote: "Antigravity puts the effort level in the model name, so there is no separate effort setting.",
    supportsThinking: false,
    loginHint:
      "Log in once in a terminal: Antigravity opens there and asks you to sign in with Google. Your login stays between you and Google.",
    installHint:
      "Antigravity isn't installed on this PC. Install it from antigravity.google, sign in once, then check the connection.",
    installUrl: ANTIGRAVITY_INSTALL_URL,
    installLinkLabel: "Get Antigravity",
    defaultConfig: {
      ...BASE_CONFIG,
      fast_model: "gemini-3.8-flash-low",
      deep_model: "gemini-4-neon-medium",
      deep_thinking: false,
    },
  },
  {
    id: "codex_cli",
    name: "Codex",
    logo: "codex_cli",
    supportsEffort: true,
    supportsThinking: false,
    loginHint:
      "Log in once in a terminal: choose Sign in with ChatGPT there. Your login stays between you and OpenAI.",
    installHint:
      "Codex isn't installed on this PC. Install it with `npm i -g @openai/codex`, sign in once, then check the connection.",
    defaultConfig: { ...BASE_CONFIG, fast_model: "", deep_model: "", deep_thinking: false },
  },
  {
    id: "opencode_cli",
    name: "OpenCode",
    logo: "opencode_cli",
    supportsEffort: false,
    effortNote: "OpenCode runs each model at its own effort level, so there is no separate effort setting.",
    supportsThinking: false,
    loginHint:
      "Sign in once in a terminal: run `opencode auth login` and pick a provider. Your credentials stay with OpenCode. NexQ only uses models of the providers you signed in to, and never picks one for you.",
    // The release to install comes from the backend's status (`opencodeInstallHint`), not from here.
    installHint:
      "OpenCode isn't installed on this PC. Install the release NexQ is tested with, run `opencode auth login` once, then check the connection.",
    installUrl: OPENCODE_INSTALL_URL,
    installLinkLabel: "Get OpenCode",
    defaultConfig: { ...BASE_CONFIG, fast_model: "", deep_model: "", deep_thinking: false },
  },
];

/** Is OpenCode offered: switched on and on Windows (always in tests, which cover its code). */
export function opencodeOffered(mac = isMacPlatform(), test = import.meta.env.MODE === "test"): boolean {
  return (OPENCODE_ENABLED && !mac) || test;
}

/** The agents the UI offers (OpenCode only where `opencodeOffered`). */
export const CLI_AGENTS: CliAgentInfo[] = visibleCliAgents(ALL_CLI_AGENTS, opencodeOffered());

const BY_ID = new Map<string, CliAgentInfo>(CLI_AGENTS.map((a) => [a.id, a]));

/** True when `provider` is one of the subscription CLI agents. */
export function isCliAgent(provider: string | null | undefined): provider is CliAgentKind {
  return !!provider && BY_ID.has(provider);
}

/** The data row of a CLI agent (throws for an unknown id: use `isCliAgent` first). */
export function cliAgentInfo(id: CliAgentKind): CliAgentInfo {
  return BY_ID.get(id) as CliAgentInfo;
}

/** "Claude" / "Antigravity" / "Codex" / "OpenCode"; the id itself for anything else. */
export function cliAgentName(provider: string): string {
  return BY_ID.get(provider)?.name ?? provider;
}

export const CLI_EFFORT_LABELS: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
  ultra: "Ultra",
};

export function cliEffortLabel(effort: string): string {
  return CLI_EFFORT_LABELS[effort] ?? effort;
}

/**
 * The catalog entry a session of a non-Claude agent runs: the saved model when
 * the CLI lists it, else the first listed one (what the backend does too; Codex
 * saves "" for "first listed"). For OpenCode only the saved one: no model is
 * picked for the user (its first listed one may be a key from the environment
 * that bills them). Undefined while the catalog is empty.
 */
export function resolveListedModel(
  models: ClaudeModelInfo[] | undefined | null,
  saved: string,
  kind?: CliAgentKind,
): ClaudeModelInfo | undefined {
  if (!models || models.length === 0) return undefined;
  const listed = saved ? findClaudeModel(models, saved) : undefined;
  if (listed) return listed;
  if (kind === "opencode_cli") return undefined;
  return models[0];
}

/** "haiku" → "Haiku", a pinned id → its name ("Opus 4.8"); unknown ids as they are. */
function claudeModelLabel(model: string, models?: ClaudeModelInfo[] | null): string {
  if (isClaudeAlias(model)) return model.charAt(0).toUpperCase() + model.slice(1);
  return (models ? findClaudeModel(models, model)?.display_name : undefined) || model;
}

/** The name of the model a tier shows for `kind`; "Default" when nothing is known yet. */
export function cliModelLabel(kind: CliAgentKind, model: string, models?: ClaudeModelInfo[] | null): string {
  if (kind === "claude_cli") return claudeModelLabel(model, models);
  const info = resolveListedModel(models, model, kind);
  return info?.display_name || info?.value || model || (kind === "opencode_cli" ? "No model picked" : "Default");
}

/**
 * "Sonnet · Medium" with the effort the session actually gets; just the model
 * when it (or the agent) takes no effort. Antigravity never shows an effort.
 */
export function cliTierLabel(
  kind: CliAgentKind,
  model: string,
  effort: string,
  models?: ClaudeModelInfo[] | null,
): string {
  const label = cliModelLabel(kind, model, models);
  if (!cliAgentInfo(kind).supportsEffort) return label;
  const info = kind === "claude_cli" ? (models ? findClaudeModel(models, model) : undefined) : resolveListedModel(models, model, kind);
  const effective = cliEffectiveEffort(kind, info, effort);
  return effective === null ? label : `${label} · ${cliEffortLabel(effective)}`;
}

/** The effort levels of `kind`, lowest first (Codex adds "ultra" on top). */
export function effortRanks(kind: CliAgentKind): readonly string[] {
  return kind === "codex_cli" ? CLI_EFFORT_RANKS : CLAUDE_EFFORT_VALUES;
}

/** The effort a session of `kind` gets for a saved one (null: the model takes none); mirrors Rust. */
export function cliEffectiveEffort(kind: CliAgentKind, model: ClaudeModelInfo | undefined, saved: string): string | null {
  return effectiveEffort(model, saved, effortRanks(kind));
}

/** What the backend says under an OpenCode model that is on offer only because of a key in the environment. */
export const OPENCODE_ENV_KEY_NOTE = "Uses a key from this PC's environment. This provider bills you per use.";

export interface OpenCodeProviderGroup {
  /** The provider part of `provider/model`. */
  id: string;
  /** As OpenCode names it: "Anthropic", "OpenAI", "GitHub Copilot". */
  label: string;
  /** Its models are on offer because of a key in the environment: the provider bills per use. */
  perUse: boolean;
  models: ClaudeModelInfo[];
}

/** The provider part of an OpenCode display name ("OpenAI/GPT-5" gives "OpenAI"), if it has one. */
function displayProvider(m: ClaudeModelInfo): string | null {
  const at = (m.display_name ?? "").indexOf("/");
  return at > 0 ? m.display_name.slice(0, at) : null;
}

/** An OpenCode model's name without its provider ("OpenAI/GPT-5" gives "GPT-5"): the group says it. */
export function opencodeModelName(m: ClaudeModelInfo): string {
  const at = (m.display_name ?? "").indexOf("/");
  return (at > 0 ? m.display_name.slice(at + 1) : m.display_name) || m.value;
}

/** The name in a model list: a model that is known not to read images says so, so nobody pastes a screenshot into it. */
export function opencodeModelLabel(m: ClaudeModelInfo): string {
  const name = opencodeModelName(m);
  return m.takes_images === false ? `${name}${i18n.t("images.textOnlySuffix", { ns: "wizard" })}` : name;
}

/** OpenCode's models grouped by provider, in the order the providers first appear. */
export function opencodeProviderGroups(models: readonly ClaudeModelInfo[]): OpenCodeProviderGroup[] {
  const groups: OpenCodeProviderGroup[] = [];
  for (const m of models) {
    const id = m.value.split("/")[0] || m.value;
    let group = groups.find((g) => g.id === id);
    if (!group) {
      // OpenCode's own name for the provider, else its id.
      group = { id, label: displayProvider(m) ?? id, perUse: false, models: [] };
      groups.push(group);
    }
    group.models.push(m);
    if (m.description === OPENCODE_ENV_KEY_NOTE) group.perUse = true;
  }
  return groups;
}

/**
 * OpenCode runs a tier only with a model the user picked, so it is not ready while a
 * tier has none (or has one the list no longer offers). Mirrors Rust `opencode_model_missing`.
 */
export function agentNeedsModel(
  kind: CliAgentKind,
  config: ClaudeCliConfig | undefined,
  models: readonly ClaudeModelInfo[] | undefined | null,
): boolean {
  if (kind !== "opencode_cli") return false;
  const missing = (model: string | undefined) =>
    !model || (!!models && models.length > 0 && !models.some((m) => m.value === model));
  return missing(config?.fast_model) || missing(config?.deep_model);
}
