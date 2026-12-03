import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClaudeCliStatus } from "../../lib/types";
import { controlsWithoutHelp } from "../../test/helpCoverage";

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

const ipc = vi.hoisted(() => ({ cliAgentStatus: vi.fn(), cliAgentModels: vi.fn(), openCliLoginTerminal: vi.fn() }));
vi.mock("../../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/ipc")>()),
  cliAgentStatus: (kind: string) => ipc.cliAgentStatus(kind),
  cliAgentModels: (...a: unknown[]) => ipc.cliAgentModels(...a),
  openCliLoginTerminal: (...a: unknown[]) => ipc.openCliLoginTerminal(...a),
  listModels: async () => [],
}));

import { LLMSetupStep } from "./LLMSetupStep";
import { resetAgentStoreForTests } from "../../stores/agentStore";
import { DEFAULT_CLI_AGENT_CONFIGS, useConfigStore } from "../../stores/configStore";

const LOGGED_IN: ClaudeCliStatus = {
  installed: true,
  binary_path: "claude.exe",
  version: "2.1.0",
  auth: { logged_in: true, auth_method: "claude.ai", subscription_type: "max", email: "me@example.com", login: "subscription" },
  npm_only: false, required_version: null,
};

describe("LLMSetupStep (first-run wizard)", () => {
  const activate = vi.fn(async () => {});

  beforeEach(() => {
    resetAgentStoreForTests();
    ipc.cliAgentStatus.mockReset().mockResolvedValue(LOGGED_IN);
    ipc.cliAgentModels.mockReset().mockResolvedValue([]);
    activate.mockClear();
    ipc.openCliLoginTerminal.mockReset().mockResolvedValue(undefined);
    useConfigStore.setState({ llmProvider: "ollama", llmModel: "", activateLLMProvider: activate, cliAgentConfigs: DEFAULT_CLI_AGENT_CONFIGS, cliAgentModels: {} });
  });

  afterEach(() => cleanup());

  it("activates Claude through the shared activation action", async () => {
    render(<LLMSetupStep ollamaRunning={false} ollamaModels={[]} lmStudioRunning={false} lmStudioModels={[]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Claude/ }));
    fireEvent.click(screen.getByRole("button", { name: "Use Claude" }));
    await waitFor(() => expect(activate).toHaveBeenCalledWith("claude_cli"));
  });

  it("offers only the agents found on this PC, and activates the chosen one", async () => {
    ipc.cliAgentStatus.mockImplementation(async (kind: string) =>
      kind === "claude_cli"
        ? { installed: false, binary_path: null, version: null, auth: null, npm_only: false, required_version: null }
        : kind === "codex_cli"
          ? { ...LOGGED_IN, auth: { ...LOGGED_IN.auth!, email: "me@openai.example" } }
          : { installed: false, binary_path: null, version: null, auth: null, npm_only: false, required_version: null },
    );
    render(<LLMSetupStep ollamaRunning={false} ollamaModels={[]} lmStudioRunning={false} lmStudioModels={[]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Codex/ }));
    expect(screen.queryByRole("button", { name: /^Claude/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Antigravity/ })).not.toBeInTheDocument();
    expect(screen.getByText("Your Codex login (me@openai.example)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use Codex" }));
    await waitFor(() => expect(activate).toHaveBeenCalledWith("codex_cli"));
  });

  const NOT_INSTALLED: ClaudeCliStatus = { installed: false, binary_path: null, version: null, auth: null, npm_only: false, required_version: null };
  const OPENCODE_SIGNED_IN: ClaudeCliStatus = {
    installed: true,
    binary_path: "C:\\opencode.exe",
    version: "1.19.6",
    auth: { logged_in: true, auth_method: "opencode", subscription_type: null, email: null, login: "subscription" },
    npm_only: false,
    required_version: null,
  };
  const onlyOpenCode = (status: ClaudeCliStatus) =>
    ipc.cliAgentStatus.mockImplementation(async (kind: string) => (kind === "opencode_cli" ? status : NOT_INSTALLED));

  const MODELS = [
    { value: "anthropic/x", resolved_model: "anthropic/x", display_name: "Anthropic/X", description: "", supports_effort: false, effort_levels: [] },
    { value: "openai/y", resolved_model: "openai/y", display_name: "OpenAI/Y", description: "Uses a key from this PC's environment. This provider bills you per use.", supports_effort: false, effort_levels: [] },
  ];

  it("OpenCode signed in with no model picked loads its models and offers the pickers, not success", async () => {
    onlyOpenCode(OPENCODE_SIGNED_IN);
    ipc.cliAgentModels.mockResolvedValue(MODELS);
    render(<LLMSetupStep ollamaRunning={false} ollamaModels={[]} lmStudioRunning={false} lmStudioModels={[]} />);
    // It is not a subscription, and the wizard says whose accounts it uses.
    expect(await screen.findByText("Your own provider accounts")).toBeInTheDocument();
    expect(screen.queryByText("Subscription")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /^OpenCode/ }));
    expect(await screen.findByTestId("agent-pick-model")).toHaveTextContent(/pick a model for each tier/);
    expect(screen.queryByRole("button", { name: "Use OpenCode" })).not.toBeInTheDocument();
    expect(screen.queryByText(/is your AI provider/)).not.toBeInTheDocument();
    // The catalog was empty: the wizard asked OpenCode for it, and the pickers are grouped by
    // provider, without the provider in each option.
    const fast = (await screen.findByLabelText("Fast model")) as HTMLSelectElement;
    expect(ipc.cliAgentModels).toHaveBeenCalledWith("opencode_cli", true);
    expect(Array.from(fast.querySelectorAll("optgroup")).map((g) => g.label)).toEqual(["Anthropic", "OpenAI (pay per use)"]);
    expect(Array.from(fast.options).map((o) => o.textContent)).toEqual(["Pick a model", "X", "Y"]);
    // The same focus ring as the wizard's other selects.
    expect(fast.className).toContain("focus:ring-primary/20");
    expect(screen.queryByRole("button", { name: "Check again" })).not.toBeInTheDocument();
    // Picking both tiers makes it ready.
    fireEvent.change(fast, { target: { value: "anthropic/x" } });
    fireEvent.change(screen.getByLabelText("Deep model"), { target: { value: "openai/y" } });
    expect(await screen.findByRole("button", { name: "Use OpenCode" })).toBeInTheDocument();
    expect(screen.queryByTestId("agent-pick-model")).not.toBeInTheDocument();
  });

  it("OpenCode that lists no models says to sign in, and Check again refreshes the status, then the models", async () => {
    onlyOpenCode(OPENCODE_SIGNED_IN);
    ipc.cliAgentModels.mockResolvedValue([]);
    render(<LLMSetupStep ollamaRunning={false} ollamaModels={[]} lmStudioRunning={false} lmStudioModels={[]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^OpenCode/ }));
    expect(await screen.findByText(/OpenCode listed no models/)).toBeInTheDocument();
    expect(screen.getByText(/opencode auth login/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Fast model")).not.toBeInTheDocument();
    const statusCalls = ipc.cliAgentStatus.mock.calls.length;
    ipc.cliAgentModels.mockResolvedValue(MODELS);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByLabelText("Fast model")).toBeInTheDocument();
    expect(ipc.cliAgentStatus.mock.calls.length).toBeGreaterThan(statusCalls);
  });

  it("signing in to OpenCode during the wizard loads its models once Check again sees the login", async () => {
    onlyOpenCode({ ...OPENCODE_SIGNED_IN, auth: { logged_in: false, auth_method: "", subscription_type: null, email: null, login: "logged_out" } });
    ipc.cliAgentModels.mockResolvedValue(MODELS);
    render(<LLMSetupStep ollamaRunning={false} ollamaModels={[]} lmStudioRunning={false} lmStudioModels={[]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^OpenCode/ }));
    expect(await screen.findByRole("button", { name: "Open terminal to log in" })).toBeInTheDocument();
    expect(ipc.cliAgentModels).not.toHaveBeenCalled();
    // The user signs in in the terminal, then comes back.
    onlyOpenCode(OPENCODE_SIGNED_IN);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByLabelText("Fast model")).toBeInTheDocument();
    expect(ipc.cliAgentModels).toHaveBeenCalledWith("opencode_cli", true);
    expect(screen.queryByRole("button", { name: "Open terminal to log in" })).not.toBeInTheDocument();
  });

  it("an OpenCode release NexQ is not tested with says to install 1.19, not to update", async () => {
    onlyOpenCode({ ...OPENCODE_SIGNED_IN, version: "1.20.1", required_version: "1.19.x" });
    render(<LLMSetupStep ollamaRunning={false} ollamaModels={[]} lmStudioRunning={false} lmStudioModels={[]} />);
    expect(await screen.findByText("Needs OpenCode 1.19.x: install 1.19 to use it")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^OpenCode/ }));
    // The detail names the release and the command once, not the title again.
    const detail = await screen.findByText(/NexQ is tested with OpenCode 1\.19\.x\. Install it with `npm i -g opencode-ai@1\.19`/);
    expect(detail).toBeInTheDocument();
    expect(detail.textContent).not.toMatch(/^Needs OpenCode/);
  });

  it("a Claude Code that is too old is not offered as ready, even when logged in", async () => {
    ipc.cliAgentStatus.mockImplementation(async (kind: string) =>
      kind === "claude_cli"
        ? { ...LOGGED_IN, version: "2.1.206 (Claude Code)", required_version: "2.1.259" }
        : { installed: false, binary_path: null, version: null, auth: null, npm_only: false, required_version: null },
    );
    render(<LLMSetupStep ollamaRunning={false} ollamaModels={[]} lmStudioRunning={false} lmStudioModels={[]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Claude/ }));
    expect(screen.getByText("Claude Code 2.1.206 is too old: update it to use it")).toBeInTheDocument();
    expect(
      screen.getByText(/Claude Code 2\.1\.206 is too old\. NexQ needs Claude Code 2\.1\.259 or newer/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use Claude" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open terminal to log in" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check again" })).toBeInTheDocument();
  });

  it("a found agent that is logged out offers its own login terminal", async () => {
    const loggedOut = { ...LOGGED_IN, auth: { ...LOGGED_IN.auth!, logged_in: false, login: "logged_out" as const } };
    ipc.cliAgentStatus.mockImplementation(async (kind: string) =>
      kind === "antigravity_cli"
        ? loggedOut
        : { installed: false, binary_path: null, version: null, auth: null, npm_only: false, required_version: null },
    );
    render(<LLMSetupStep ollamaRunning={false} ollamaModels={[]} lmStudioRunning={false} lmStudioModels={[]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Antigravity/ }));
    expect(screen.getByText("Antigravity found. Log in to use it.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open terminal to log in" }));
    await waitFor(() => expect(ipc.openCliLoginTerminal).toHaveBeenCalledWith("antigravity_cli"));
  });
  it("a Codex API-key login is not usable: login terminal and Check again, not Use Codex", async () => {
    const apiKey = {
      ...LOGGED_IN,
      auth: { logged_in: false, auth_method: "api_key", subscription_type: null, email: null, login: "logged_out" as const },
    };
    ipc.cliAgentStatus.mockImplementation(async (kind: string) =>
      kind === "codex_cli" ? apiKey : { installed: false, binary_path: null, version: null, auth: null, npm_only: false, required_version: null },
    );
    render(<LLMSetupStep ollamaRunning={false} ollamaModels={[]} lmStudioRunning={false} lmStudioModels={[]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Codex/ }));
    expect(screen.getByText(/Sign in with ChatGPT/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use Codex" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open terminal to log in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check again" })).toBeInTheDocument();
  });
  it("every control has hover help: signed in, logged out, and the online providers", async () => {
    const out = { ...LOGGED_IN, auth: { logged_in: false, auth_method: null, subscription_type: null, email: null, login: "logged_out" as const } };
    ipc.cliAgentStatus.mockImplementation(async (kind: string) =>
      kind === "codex_cli" ? out : kind === "claude_cli" ? LOGGED_IN : { installed: false, binary_path: null, version: null, auth: null, npm_only: false, required_version: null },
    );
    const { container } = render(<LLMSetupStep ollamaRunning lmStudioRunning ollamaModels={["llama3.2"]} lmStudioModels={[]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Claude/ }));
    expect(controlsWithoutHelp(container), "signed in").toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /^Codex/ }));
    expect(controlsWithoutHelp(container), "logged out").toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /^OpenAI/ }));
    expect(controlsWithoutHelp(container), "online").toEqual([]);
  });
});
