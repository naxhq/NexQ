// Every control of the "Subscription (local CLI)" settings has hover help, for each agent and each
// state of its connection (no allowlist), and the screen passes axe in all of them.

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSessionStatus, ClaudeCliStatus, ClaudeModelInfo, CliAgentKind } from "../lib/types";

type Handler = (e: { payload: unknown }) => void;
const listeners = vi.hoisted(() => new Map<string, Set<(e: { payload: unknown }) => void>>());

vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, cb: Handler) => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name)!.add(cb);
    return () => listeners.get(name)!.delete(cb);
  },
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: vi.fn() }));

const ipc = vi.hoisted(() => ({
  cliAgentStatus: vi.fn(),
  cliAgentModels: vi.fn(),
  setCliAgentConfig: vi.fn(),
  getAgentSessions: vi.fn(),
  openCliLoginTerminal: vi.fn(),
  listModels: vi.fn(),
  getApiKey: vi.fn(),
}));

vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  cliAgentStatus: (kind: string) => ipc.cliAgentStatus(kind),
  cliAgentModels: (...args: unknown[]) => ipc.cliAgentModels(...args),
  setCliAgentConfig: (...args: unknown[]) => ipc.setCliAgentConfig(...args),
  getAgentSessions: () => ipc.getAgentSessions(),
  openCliLoginTerminal: (...args: unknown[]) => ipc.openCliLoginTerminal(...args),
  listModels: (...args: unknown[]) => ipc.listModels(...args),
  getApiKey: (...args: unknown[]) => ipc.getApiKey(...args),
}));

import { CliAgentSettings } from "./CliAgentSettings";
import { EMPTY_USAGE } from "../lib/agentUsage";
import { resetAgentStoreForTests } from "../stores/agentStore";
import { DEFAULT_CLI_AGENT_CONFIGS, useConfigStore } from "../stores/configStore";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { expectNoAxeViolations } from "../test/axe";
import { findTitleAttributes } from "../test/titleAttr";
// @ts-ignore node typings are not part of the app's tsconfig
import { readFileSync } from "node:fs";

const KINDS: CliAgentKind[] = ["claude_cli", "antigravity_cli", "codex_cli", "opencode_cli"];
const PATH = "C:\\Users\\me\\bin\\agent.exe";

const NOT_INSTALLED: ClaudeCliStatus = { installed: false, binary_path: null, version: null, auth: null, npm_only: false, required_version: null };
const NPM_ONLY: ClaudeCliStatus = { ...NOT_INSTALLED, npm_only: true };
const LOGGED_OUT: ClaudeCliStatus = {
  installed: true,
  binary_path: PATH,
  version: "1.19.6",
  auth: { logged_in: false, auth_method: "none", subscription_type: null, email: null, login: "logged_out" },
  npm_only: false,
  required_version: null,
};
const API_KEY_LOGIN: ClaudeCliStatus = { ...LOGGED_OUT, auth: { ...LOGGED_OUT.auth!, auth_method: "api_key" } };
const CONNECTED: ClaudeCliStatus = {
  ...LOGGED_OUT,
  auth: { logged_in: true, auth_method: "claude.ai", subscription_type: "max", email: "me@example.com", login: "subscription" },
};
const API_BILLED: ClaudeCliStatus = { ...LOGGED_OUT, auth: { ...CONNECTED.auth!, login: "api_billed", auth_method: "api_key" } };
const OUTDATED: ClaudeCliStatus = { ...CONNECTED, version: "2.1.206 (Claude Code)", required_version: "2.1.259" };
const OUTDATED_OPENCODE: ClaudeCliStatus = { ...CONNECTED, version: "1.20.1", required_version: "1.19.x" };

function model(value: string, display: string, levels: string[] = ["low", "medium", "high"]): ClaudeModelInfo {
  return { value, resolved_model: value, display_name: display, description: "", supports_effort: levels.length > 0, effort_levels: levels };
}
const CATALOGS: Record<CliAgentKind, ClaudeModelInfo[]> = {
  // Haiku takes no effort level: its effort row is disabled, with its reason in words.
  claude_cli: [model("haiku", "Haiku 4.5", []), model("sonnet", "Sonnet 5.5"), model("opus", "Opus 5.5"), model("claude-opus-4-6", "Opus 4.6")],
  antigravity_cli: [model("gemini-3.8-flash-low", "Gemini 3.8 Flash (Low)", []), model("gemini-4-neon-medium", "Gemini 4 Neon (Medium)", [])],
  codex_cli: [model("gpt-6-sol", "GPT-6 Sol"), model("gpt-6-mini", "GPT-6 Mini", ["low", "medium"])],
  opencode_cli: [
    { ...model("anthropic/claude-sonnet-4-5", "Anthropic/Claude Sonnet 4.5", []), takes_images: true },
    { ...model("google/gemini-3-flash", "Google/Gemini 3 Flash", []), description: "Uses a key from this PC's environment. This provider bills you per use." },
  ],
};

/** A saved choice for every tier, so OpenCode counts as ready. */
function withPickedModels(kind: CliAgentKind) {
  const base = DEFAULT_CLI_AGENT_CONFIGS[kind];
  const [a, b] = CATALOGS[kind];
  return { ...DEFAULT_CLI_AGENT_CONFIGS, [kind]: { ...base, fast_model: a.value, deep_model: b.value } };
}

function stub(status: ClaudeCliStatus | Promise<ClaudeCliStatus>) {
  ipc.cliAgentStatus.mockImplementation(() => Promise.resolve(status));
}

function show(kind: CliAgentKind, activeProvider = "ollama") {
  return render(<CliAgentSettings selectedProvider={kind} activeProvider={activeProvider} onSelect={() => {}} />);
}

const dot = (kind: CliAgentKind) => {
  const name = { claude_cli: "claude", antigravity_cli: "antigravity", codex_cli: "codex", opencode_cli: "opencode" }[kind];
  return screen.getByTestId(`${name}-status-dot`);
};

/** The viewed agent has an answer (or, for the checking case, has been asked). */
async function settled(kind: CliAgentKind, state?: string) {
  await waitFor(() => {
    const now = dot(kind).getAttribute("data-state");
    if (state) expect(now).toBe(state);
    else expect(now).not.toBe("checking");
  });
  await act(async () => {});
}

async function check(container: HTMLElement) {
  expectHelpOnEveryControl(container, {});
  await expectNoAxeViolations(container);
}

beforeEach(() => {
  listeners.clear();
  resetAgentStoreForTests();
  useConfigStore.setState({ llmProvider: "ollama", cliAgentConfigs: DEFAULT_CLI_AGENT_CONFIGS, cliFallbackPinned: {}, lastModelByProvider: {}, cliAgentModels: {} });
  ipc.cliAgentStatus.mockReset();
  ipc.cliAgentModels.mockReset().mockImplementation((kind: CliAgentKind) => Promise.resolve(CATALOGS[kind]));
  ipc.setCliAgentConfig.mockReset().mockResolvedValue(undefined);
  ipc.getAgentSessions.mockReset().mockResolvedValue([]);
  ipc.openCliLoginTerminal.mockReset().mockResolvedValue(undefined);
  ipc.listModels.mockReset().mockResolvedValue([]);
  ipc.getApiKey.mockReset().mockResolvedValue(null);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CLI agent settings: help on every control and axe (no allowlist)", () => {
  for (const kind of KINDS) {
    describe(kind, () => {
      it("not installed", async () => {
        stub(NOT_INSTALLED);
        const { container } = show(kind);
        await settled(kind, "not_installed");
        expect(screen.getByRole("button", { name: /^Use / })).toBeDisabled();
        await check(container);
      });

      it("installed, logged out", async () => {
        stub(LOGGED_OUT);
        const { container } = show(kind);
        await settled(kind, "logged_out");
        expect(screen.getByRole("button", { name: /open terminal to log in/i })).toBeInTheDocument();
        await check(container);
      });

      it("installed and connected, not in use", async () => {
        stub(CONNECTED);
        useConfigStore.setState({ cliAgentConfigs: withPickedModels(kind), cliAgentModels: { [kind]: CATALOGS[kind] } });
        const { container } = show(kind);
        await settled(kind, "connected");
        expect(screen.getByRole("button", { name: /^Use / })).toBeEnabled();
        await check(container);
      });

      it("installed and connected, in use, with the model lists open", async () => {
        stub(CONNECTED);
        useConfigStore.setState({ cliAgentConfigs: withPickedModels(kind), cliAgentModels: { [kind]: CATALOGS[kind] } });
        const { container } = show(kind, kind);
        await settled(kind, "connected");
        expect(screen.queryByRole("button", { name: /^Use / })).toBeNull();
        await check(container);
        // A fallback provider picked: its model row is live too.
        await userEvent.click(screen.getByRole("combobox", { name: "Fallback provider" }));
        await userEvent.click(screen.getByRole("option", { name: "OpenAI" }));
        await check(container);
      });

      it("checking", async () => {
        stub(new Promise<ClaudeCliStatus>(() => {}));
        const { container } = show(kind);
        await settled(kind, "checking");
        expect(screen.getByRole("button", { name: "Checking…" })).toBeDisabled();
        await check(container);
      });

      it("the check itself failed", async () => {
        ipc.cliAgentStatus.mockRejectedValue(new Error("spawn failed"));
        const { container } = show(kind);
        await settled(kind, "failed");
        await check(container);
        // The result line says it, and Check connection tries again.
        fireEvent.click(screen.getByRole("button", { name: "Check connection" }));
        await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Couldn't check: spawn failed"));
        await check(container);
      });

      it("logged in with an API account", async () => {
        stub(API_BILLED);
        const { container } = show(kind);
        await settled(kind, "api_billed");
        await check(container);
      });

      it("needs an update", async () => {
        stub(kind === "opencode_cli" ? OUTDATED_OPENCODE : OUTDATED);
        const { container } = show(kind);
        await settled(kind, "outdated");
        expect(screen.getByTestId("update-command")).toBeInTheDocument();
        await check(container);
      });
    });
  }

  it("Claude: an npm-only install links to the native installer", async () => {
    stub(NPM_ONLY);
    const { container } = show("claude_cli");
    await settled("claude_cli", "npm_only");
    expect(screen.getByRole("link", { name: /install claude code/i })).toBeInTheDocument();
    await check(container);
  });

  it("Codex: an API-key login", async () => {
    stub(API_KEY_LOGIN);
    const { container } = show("codex_cli");
    await settled("codex_cli", "logged_out");
    await check(container);
  });

  it("OpenCode: signed in with no model picked yet", async () => {
    stub({ ...CONNECTED, version: "1.19.6" });
    useConfigStore.setState({ cliAgentModels: { opencode_cli: CATALOGS.opencode_cli } });
    const { container } = show("opencode_cli");
    await settled("opencode_cli", "pick_model");
    await check(container);
  });

  it("Claude: the agent in use hit its usage limit, and a change waits for the next session", async () => {
    stub(CONNECTED);
    useConfigStore.setState({ cliAgentModels: { claude_cli: CATALOGS.claude_cli } });
    const { container } = show("claude_cli", "claude_cli");
    await settled("claude_cli", "connected");
    const limited: AgentSessionStatus = {
      scope: "live",
      meeting_id: "m1",
      tier: "fast",
      state: "error",
      model: "haiku",
      detail: "Usage limit reached. Resets at 3:40 PM",
      error_kind: "rate_limited",
      with_sources: false,
      sources_notice: null,
      usage: { ...EMPTY_USAGE },
    };
    await act(async () => listeners.get("agent_session_status")?.forEach((cb) => cb({ payload: limited })));
    await settled("claude_cli", "limited");
    await check(container);
    await act(async () => listeners.get("agent_session_status")?.forEach((cb) => cb({ payload: { ...limited, state: "ready", detail: null, error_kind: null } })));
    fireEvent.click(screen.getByRole("switch", { name: "Fast extended thinking" }));
    expect(screen.getByText("Applies to the next session")).toBeInTheDocument();
    await check(container);
  });

  it("the screen has no title attributes", () => {
    const src = readFileSync("src/settings/CliAgentSettings.tsx", "utf8") as string;
    expect(findTitleAttributes(src)).toEqual([]);
  });
});
