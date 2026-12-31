import { describe, expect, it } from "vitest";
import settingsCli from "../i18n/locales/en/settings-cli.json";
import {
  CLI_AGENTS,
  cliAgentInfo,
  cliAgentName,
  cliEffectiveEffort,
  cliModelLabel,
  cliTierLabel,
  isCliAgent,
  OPENCODE_ENABLED,
  opencodeOffered,
  agentNeedsModel,
  opencodeModelName,
  modelOptionLabel,
  opencodeModelLabel,
  opencodeProviderGroups,
  resolveListedModel,
  visibleCliAgents,
} from "./cliAgents";
import { supportsThinking } from "./llmRequestOptions";
import { isClaudeEntry } from "../calllog/stats";
import type { ClaudeModelInfo } from "./types";

function model(value: string, display: string, levels: string[], def?: string): ClaudeModelInfo {
  return {
    value,
    resolved_model: value,
    display_name: display,
    description: "",
    supports_effort: levels.length > 0,
    effort_levels: levels,
    ...(def && { default_effort: def }),
  };
}

describe("OpenCode switch", () => {
  it("is on in the shipped build and listed; the switch still hides it when off", () => {
    expect(OPENCODE_ENABLED).toBe(true);
    expect(visibleCliAgents(CLI_AGENTS, false).map((a) => a.id)).toEqual(["claude_cli", "antigravity_cli", "codex_cli"]);
    expect(visibleCliAgents(CLI_AGENTS, true).map((a) => a.id)).toContain("opencode_cli");
  });
});

describe("OpenCode needs a model picked", () => {
  const config = (fast: string, deep: string) => ({ ...cliAgentInfo("opencode_cli").defaultConfig, fast_model: fast, deep_model: deep });
  const model = (value: string, display: string) => ({
    value, resolved_model: value, display_name: display, description: "", supports_effort: false, effort_levels: [],
  });
  const listed = [model("anthropic/claude-x", "Anthropic/Claude X"), model("github-copilot/gpt-5", "GitHub Copilot/GPT-5")];

  it("is not ready while a tier has none, or one the list no longer offers", () => {
    expect(agentNeedsModel("opencode_cli", config("", ""), listed)).toBe(true);
    expect(agentNeedsModel("opencode_cli", config("anthropic/claude-x", ""), listed)).toBe(true);
    expect(agentNeedsModel("opencode_cli", config("anthropic/claude-x", "gone/model"), listed)).toBe(true);
    expect(agentNeedsModel("opencode_cli", config("anthropic/claude-x", "github-copilot/gpt-5"), listed)).toBe(false);
    // No list yet: the picks stand. Other agents pick on their own.
    expect(agentNeedsModel("opencode_cli", config("a/b", "a/b"), undefined)).toBe(false);
    expect(agentNeedsModel("codex_cli", config("", ""), listed)).toBe(false);
  });

  it("names provider groups as OpenCode does, and options without the provider", () => {
    const groups = opencodeProviderGroups(listed);
    expect(groups.map((g) => g.label)).toEqual(["Anthropic", "GitHub Copilot"]);
    expect(opencodeModelName(listed[1])).toBe("GPT-5");
    expect(opencodeModelName(model("x/y", ""))).toBe("x/y");
    // A model known not to read images says so in a list; one that does, or that nobody says, does not
    expect(opencodeModelLabel({ ...listed[1], takes_images: false })).toBe("GPT-5 (text only)");
    expect(opencodeModelLabel({ ...listed[1], takes_images: true })).toBe("GPT-5");
    expect(opencodeModelLabel(listed[1])).toBe("GPT-5");
    expect(modelOptionLabel({ ...model("codex", "Codex Fast"), takes_images: false })).toBe("Codex Fast (text only)");
  });
});

describe("OpenCode is Windows only", () => {
  it("is offered on Windows, not on macOS or Linux, and always in tests", () => {
    expect(opencodeOffered(false, false, false)).toBe(true);
    expect(opencodeOffered(true, false, false)).toBe(false);
    expect(opencodeOffered(false, false, true)).toBe(false);
    expect(opencodeOffered(true, true, false)).toBe(true);
    expect(opencodeOffered(false, true, true)).toBe(true);
  });
});

describe("CLI_AGENTS", () => {
  it("lists Claude, Antigravity, Codex and OpenCode with their capabilities", () => {
    expect(CLI_AGENTS.map((a) => [a.id, a.name, a.supportsEffort, a.supportsThinking])).toEqual([
      ["claude_cli", "Claude", true, true],
      ["antigravity_cli", "Antigravity", false, false],
      ["codex_cli", "Codex", true, false],
      ["opencode_cli", "OpenCode", false, false],
    ]);
    // The words around each agent live in the settings-cli catalog.
    const copy = settingsCli.agents as Record<string, Record<string, string>>;
    for (const a of CLI_AGENTS) {
      expect(copy[a.id].loginHint).not.toBe("");
      expect(copy[a.id].installHint).not.toBe("");
    }
    expect(copy.codex_cli.installHint).toContain("npm i -g @openai/codex");
    expect(copy.antigravity_cli.installHint).toContain("antigravity.google");
    // OpenCode: the sign-in command is named, and no copy claims another vendor's subscription.
    const opencode = cliAgentInfo("opencode_cli");
    expect(copy.opencode_cli.loginHint).toContain("opencode auth login");
    // The release to install is not written here: the backend's status names it (`opencodeInstallCommand`).
    expect(copy.opencode_cli.installHint).toContain("Install the release NexQ is tested with");
    expect(copy.opencode_cli.installHint).not.toMatch(/1\.19/);
    expect(opencode.installUrl).toBe("https://opencode.ai");
    expect(`${copy.opencode_cli.loginHint} ${copy.opencode_cli.installHint} ${copy.opencode_cli.effortNote}`).not.toMatch(/subscription|ChatGPT|Claude|Google|Gemini/i);
    expect(opencode.logo).toBe("opencode_cli");
  });

  it("isCliAgent is true for the four agents only (Gemini CLI is gone)", () => {
    expect(isCliAgent("claude_cli")).toBe(true);
    expect(isCliAgent("antigravity_cli")).toBe(true);
    expect(isCliAgent("codex_cli")).toBe(true);
    expect(isCliAgent("opencode_cli")).toBe(true);
    expect(isCliAgent("gemini_cli")).toBe(false);
    expect(isCliAgent("gemini")).toBe(false);
    expect(isCliAgent("ollama")).toBe(false);
    expect(isCliAgent(null)).toBe(false);
    expect(isCliAgent(undefined)).toBe(false);
    expect(cliAgentName("codex_cli")).toBe("Codex");
    expect(cliAgentName("opencode_cli")).toBe("OpenCode");
  });

  it("matches the backend defaults of each agent", () => {
    expect(cliAgentInfo("claude_cli").defaultConfig).toMatchObject({ fast_model: "haiku", deep_model: "sonnet", deep_thinking: true });
    expect(cliAgentInfo("antigravity_cli").defaultConfig).toMatchObject({
      fast_model: "gemini-3.8-flash-low",
      deep_model: "gemini-4-neon-medium",
    });
    expect(cliAgentInfo("codex_cli").defaultConfig).toMatchObject({ fast_model: "", deep_model: "", fast_effort: "low", deep_effort: "medium" });
    // OpenCode saves no model, and none is picked for the user.
    expect(cliAgentInfo("opencode_cli").defaultConfig).toMatchObject({ fast_model: "", deep_model: "", fast_effort: "low", deep_effort: "medium", deep_thinking: false });
  });

  it("no CLI agent gets the API providers' thinking setting; the API providers keep it", () => {
    expect(supportsThinking("claude_cli")).toBe(false);
    expect(supportsThinking("antigravity_cli")).toBe(false);
    expect(supportsThinking("codex_cli")).toBe(false);
    expect(supportsThinking("opencode_cli")).toBe(false);
    expect(supportsThinking("openai")).toBe(true);
  });

  it("the call log treats every CLI agent's answers as session answers", () => {
    expect(isClaudeEntry({ provider: "Codex (subscription)", sessionKey: undefined })).toBe(true);
    expect(isClaudeEntry({ provider: "Antigravity (subscription)", sessionKey: undefined })).toBe(true);
    expect(isClaudeEntry({ provider: "OpenAI", sessionKey: undefined })).toBe(false);
  });
});

describe("model and effort wording", () => {
  const codex = [
    model("gpt-6-sol", "GPT-6 Sol", ["low", "medium", "high"], "medium"),
    model("gpt-6-max", "GPT-6 Max", ["medium", "high", "ultra"], "high"),
  ];

  it("an empty or retired model is the first listed one", () => {
    expect(resolveListedModel(codex, "")?.value).toBe("gpt-6-sol");
    expect(resolveListedModel(codex, "gone")?.value).toBe("gpt-6-sol");
    expect(resolveListedModel(codex, "gpt-6-max")?.value).toBe("gpt-6-max");
    expect(resolveListedModel([], "")).toBeUndefined();
    expect(resolveListedModel(undefined, "x")).toBeUndefined();
  });

  it("Codex clamps on a scale that has ultra", () => {
    expect(cliEffectiveEffort("codex_cli", codex[1], "low")).toBe("medium");
    expect(cliEffectiveEffort("codex_cli", codex[0], "ultra")).toBe("high");
    expect(cliEffectiveEffort("codex_cli", codex[1], "ultra")).toBe("ultra");
  });

  it("labels", () => {
    expect(cliModelLabel("claude_cli", "haiku")).toBe("Haiku");
    expect(cliModelLabel("codex_cli", "", codex)).toBe("GPT-6 Sol");
    expect(cliTierLabel("codex_cli", "gpt-6-max", "low", codex)).toBe("GPT-6 Max · Medium");
    expect(cliTierLabel("antigravity_cli", "x", "high", [model("x", "Gemini X", [])])).toBe("Gemini X");
  });
});
