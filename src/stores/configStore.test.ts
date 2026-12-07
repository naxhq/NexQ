import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// In-memory plugin-store and a recording `invoke`.
const saved = vi.hoisted(() => new Map<string, unknown>());
const invoke = vi.hoisted(() => vi.fn(async (_cmd: string, _args?: unknown): Promise<unknown> => null));

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => void saved.set(key, value),
    onKeyChange: async () => () => {},
  }),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: (cmd: string, args?: unknown) => invoke(cmd, args) }));

async function freshStore() {
  vi.resetModules();
  return (await import("./configStore")).useConfigStore;
}

/** Arguments of every `set_cli_agent_config` call so far, for one agent. */
function pushedConfigs(kind = "claude_cli") {
  return invoke.mock.calls
    .filter(([cmd, args]) => cmd === "set_cli_agent_config" && (args as { kind: string }).kind === kind)
    .map(([, args]) => (args as { config: Record<string, unknown> }).config);
}

const HAIKU_MODEL = {
  value: "haiku",
  resolved_model: "claude-haiku-4-5",
  display_name: "Haiku 4.5",
  description: "",
  supports_effort: false,
  effort_levels: [],
};
const CODEX_MODEL = {
  value: "gpt-6-sol",
  resolved_model: "gpt-6-sol",
  display_name: "GPT-6 Sol",
  description: "",
  supports_effort: true,
  effort_levels: ["low", "medium", "high"],
  default_effort: "medium",
};
const KINDS = ["claude_cli", "antigravity_cli", "codex_cli", "opencode_cli"] as const;

describe("meeting AI backup", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
  });

  it.each([undefined, false])("preserves a legacy backup URL with strict setting %s", async (strict) => {
    saved.set("llmFallback", { provider: "lm_studio", model: "legacy" });
    saved.set("llmBaseUrls", { lm_studio: "http://127.0.0.1:5321/v1/" });
    if (strict != null) saved.set("requireAiBeforeMeeting", strict);
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().meetingAiReserve).toEqual({ provider: "lm_studio", model: "legacy", base_url: "http://127.0.0.1:5321/v1" });
    expect(store.getState().requireAiBeforeMeeting).toBe(strict ?? true);
  });

  it("omits a URL with credentials from the saved backup", async () => {
    const store = await freshStore();
    store.getState().setMeetingAiReserve({ provider: "custom", model: "backup", base_url: "http://user:example@localhost/v1" });
    await vi.waitFor(() => {
      expect(saved.get("llmFallback")).toEqual({ provider: "custom", model: "", base_url: "" });
    });
  });

  it("migrates a legacy shortcut for overlay click-through", async () => {
    saved.set("hotkeys", { overlay_click_through: "F8" });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().overlayMouseShortcut).toBe("F8");
    expect(saved.get("overlayMouseShortcut")).toBe("F8");
  });
});

describe("configStore: CLI agent config", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
    // loadConfig narrates its migrations.
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts with the defaults and the last active provider as fallback, and pushes every agent on load", async () => {
    saved.set("llmProvider", "openai");
    saved.set("llmModel", "gpt-4o");
    const store = await freshStore();
    await store.getState().loadConfig();

    expect(store.getState().cliAgentConfigs.claude_cli).toEqual({
      fast_model: "haiku",
      fast_effort: "low",
      deep_model: "sonnet",
      deep_effort: "medium",
      fast_thinking: false,
      deep_thinking: true,
      fallback_provider: "openai",
      fallback_model: "gpt-4o",
    });
    // Antigravity names its own models; Codex's empty model means "first listed".
    expect(store.getState().cliAgentConfigs.antigravity_cli).toMatchObject({
      fast_model: "gemini-3.8-flash-low",
      deep_model: "gemini-4-neon-medium",
      fallback_provider: "openai",
    });
    expect(store.getState().cliAgentConfigs.codex_cli).toMatchObject({
      fast_model: "",
      deep_model: "",
      fast_effort: "low",
      deep_effort: "medium",
    });
    // OpenCode saves no model either, and none is picked for the user.
    expect(store.getState().cliAgentConfigs.opencode_cli).toMatchObject({
      fast_model: "",
      deep_model: "",
      fallback_provider: "openai",
    });
    for (const kind of KINDS) {
      await vi.waitFor(() => expect(pushedConfigs(kind)).toContainEqual(store.getState().cliAgentConfigs[kind]));
    }
  });

  it("loads a config saved by v3.1.0 (three agents, no OpenCode) and gives OpenCode its defaults", async () => {
    const v310 = {
      claude_cli: { fast_model: "opus", fast_effort: "high", deep_model: "opus", deep_effort: "max", fast_thinking: false, deep_thinking: true, fallback_provider: "groq", fallback_model: "llama-3.3-70b" },
      antigravity_cli: { fast_model: "gemini-3.8-flash-low", fast_effort: "low", deep_model: "gemini-4-neon-medium", deep_effort: "medium", fast_thinking: false, deep_thinking: false, fallback_provider: null, fallback_model: null },
      codex_cli: { fast_model: "gpt-6-sol", fast_effort: "low", deep_model: "gpt-6-sol", deep_effort: "high", fast_thinking: false, deep_thinking: false, fallback_provider: null, fallback_model: null },
    };
    saved.set("llmProvider", "codex_cli");
    saved.set("cliAgentConfigs", v310);
    saved.set("cliAgentModels", { codex_cli: [CODEX_MODEL] });
    const store = await freshStore();
    await store.getState().loadConfig();
    const s = () => store.getState();
    // What was saved is untouched ...
    expect(s().cliAgentConfigs.claude_cli).toEqual(v310.claude_cli);
    expect(s().cliAgentConfigs.codex_cli).toEqual(v310.codex_cli);
    expect(s().llmProvider).toBe("codex_cli");
    // ... and the new agent starts from its own defaults, with no models listed yet.
    expect(s().cliAgentConfigs.opencode_cli).toMatchObject({ fast_model: "", deep_model: "", fast_effort: "low", deep_effort: "medium", deep_thinking: false });
    expect(s().cliAgentModels.opencode_cli).toBeUndefined();
    await vi.waitFor(() => expect(pushedConfigs("opencode_cli")).toContainEqual(s().cliAgentConfigs.opencode_cli));
    // The next save writes all four.
    s().setCliAgentConfig("opencode_cli", { ...s().cliAgentConfigs.opencode_cli, deep_model: "openai/gpt-5" });
    await vi.waitFor(() =>
      expect(saved.get("cliAgentConfigs")).toMatchObject({ claude_cli: { fast_model: "opus" }, opencode_cli: { deep_model: "openai/gpt-5" } }),
    );
  });

  it("restores a saved per-agent config and pushes it on load", async () => {
    const config = {
      fast_model: "gpt-6-sol",
      fast_effort: "high",
      deep_model: "gpt-6-sol",
      deep_effort: "ultra",
      fallback_provider: null,
      fallback_model: null,
    };
    saved.set("llmProvider", "codex_cli");
    saved.set("cliAgentConfigs", { codex_cli: config });
    const store = await freshStore();
    await store.getState().loadConfig();

    // Saved before the thinking settings existed: they load with their defaults.
    const loaded = { ...config, fast_thinking: false, deep_thinking: false };
    expect(store.getState().cliAgentConfigs.codex_cli).toEqual(loaded);
    // An agent missing from the saved map keeps its defaults.
    expect(store.getState().cliAgentConfigs.claude_cli).toMatchObject({ fast_model: "haiku" });
    await vi.waitFor(() => expect(pushedConfigs("codex_cli")).toContainEqual(loaded));
    // With Codex active, the backend's model slot gets its Fast model.
    await vi.waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("set_active_model", { provider: "codex_cli", modelId: "gpt-6-sol" }),
    );
  });

  it("migrates a config saved before the per-agent keys (Claude's old keys)", async () => {
    const oldConfig = {
      fast_model: "sonnet",
      fast_effort: "high",
      deep_model: "opus",
      deep_effort: "max",
      fast_thinking: true,
      deep_thinking: false,
      fallback_provider: "groq",
      fallback_model: "llama-3.3-70b",
    };
    saved.set("llmProvider", "claude_cli");
    saved.set("claudeCliConfig", oldConfig);
    saved.set("claudeCliFallbackPinned", true);
    saved.set("claudeModels", [HAIKU_MODEL]);
    const store = await freshStore();
    await store.getState().loadConfig();

    const s = () => store.getState();
    expect(s().cliAgentConfigs.claude_cli).toEqual(oldConfig);
    expect(s().cliFallbackPinned).toEqual({ claude_cli: true });
    expect(s().cliAgentModels).toEqual({ claude_cli: [HAIKU_MODEL] });
    // The new agents start from their defaults, not from Claude's saved values.
    expect(s().cliAgentConfigs.codex_cli).toMatchObject({ fast_model: "", fast_effort: "low" });
    await vi.waitFor(() => expect(pushedConfigs("claude_cli")).toContainEqual(oldConfig));
    await vi.waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("set_active_model", { provider: "claude_cli", modelId: "sonnet" }),
    );
    await vi.waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("seed_cli_agent_models", { kind: "claude_cli", models: [HAIKU_MODEL] }),
    );

    // The next change writes the per-agent keys, so the old ones are no longer needed.
    s().setCliAgentConfig("claude_cli", { ...oldConfig, deep_model: "fable" });
    await vi.waitFor(() =>
      expect(saved.get("cliAgentConfigs")).toMatchObject({
        claude_cli: { deep_model: "fable", fast_model: "sonnet" },
        codex_cli: { fast_model: "" },
      }),
    );
  });

  it("prefers the per-agent keys over Claude's old ones", async () => {
    saved.set("claudeCliConfig", { fast_model: "sonnet" });
    saved.set("claudeModels", [HAIKU_MODEL]);
    saved.set("cliAgentConfigs", { claude_cli: { fast_model: "opus" } });
    saved.set("cliAgentModels", { codex_cli: [CODEX_MODEL] });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().cliAgentConfigs.claude_cli.fast_model).toBe("opus");
    expect(store.getState().cliAgentModels).toEqual({ claude_cli: [HAIKU_MODEL], codex_cli: [CODEX_MODEL] });
  });

  it("seeds the backend with every saved model catalog on load", async () => {
    saved.set("cliAgentModels", { claude_cli: [HAIKU_MODEL], codex_cli: [CODEX_MODEL] });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().cliAgentModels.codex_cli).toEqual([CODEX_MODEL]);
    await vi.waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("seed_cli_agent_models", { kind: "claude_cli", models: [HAIKU_MODEL] }),
    );
    await vi.waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("seed_cli_agent_models", { kind: "codex_cli", models: [CODEX_MODEL] }),
    );
    // Nothing saved for Antigravity: nothing to seed.
    expect(invoke).not.toHaveBeenCalledWith(
      "seed_cli_agent_models",
      expect.objectContaining({ kind: "antigravity_cli" }),
    );
  });

  it("keeps each agent's catalog apart and persists it", async () => {
    const store = await freshStore();
    store.getState().setCliAgentModels("codex_cli", [CODEX_MODEL]);
    store.getState().setCliAgentModels("claude_cli", [HAIKU_MODEL]);
    const both = { codex_cli: [CODEX_MODEL], claude_cli: [HAIKU_MODEL] };
    expect(store.getState().cliAgentModels).toEqual(both);
    await vi.waitFor(() => expect(saved.get("cliAgentModels")).toEqual(both));
  });

  it("persists and pushes every change", async () => {
    const store = await freshStore();
    store.getState().setCliAgentConfig("claude_cli", { ...store.getState().cliAgentConfigs.claude_cli, deep_model: "fable" });

    await vi.waitFor(() => expect(pushedConfigs().pop()).toMatchObject({ deep_model: "fable" }));
    await vi.waitFor(() => expect(saved.get("cliAgentConfigs")).toMatchObject({ claude_cli: { deep_model: "fable" } }));
  });

  it("follows the active non-CLI provider and its model until the user picks a fallback", async () => {
    const store = await freshStore();
    const s = () => store.getState();

    s().setLLMProvider("groq");
    s().setLLMModel("llama-3.3-70b");
    for (const kind of KINDS) {
      expect(s().cliAgentConfigs[kind]).toMatchObject({ fallback_provider: "groq", fallback_model: "llama-3.3-70b" });
    }

    // A CLI agent itself and "custom" never become the fallback.
    s().setLLMProvider("claude_cli");
    s().setLLMProvider("codex_cli");
    s().setLLMProvider("custom");
    expect(s().cliAgentConfigs.claude_cli.fallback_provider).toBe("groq");

    // Pinning one agent's fallback leaves the others following.
    s().setCliAgentFallback("codex_cli", "ollama", "llama3.2");
    s().setLLMProvider("openai");
    expect(s().cliAgentConfigs.codex_cli).toMatchObject({ fallback_provider: "ollama", fallback_model: "llama3.2" });
    expect(s().cliAgentConfigs.claude_cli.fallback_provider).toBe("openai");
    await vi.waitFor(() => expect(saved.get("cliFallbackPinned")).toEqual({ codex_cli: true }));
  });

  it("keeps the generic model slot on the Fast model while a CLI agent is active", async () => {
    const store = await freshStore();
    store.setState({ llmProvider: "claude_cli", llmModel: "haiku" });
    store.getState().setCliAgentConfig("claude_cli", { ...store.getState().cliAgentConfigs.claude_cli, fast_model: "sonnet" });

    expect(store.getState().llmModel).toBe("sonnet");
    await vi.waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("set_active_model", { provider: "claude_cli", modelId: "sonnet" }),
    );

    // Another agent's change leaves the slot alone.
    invoke.mockClear();
    store.getState().setCliAgentConfig("codex_cli", { ...store.getState().cliAgentConfigs.codex_cli, fast_model: "gpt-6-sol" });
    expect(store.getState().llmModel).toBe("sonnet");
    expect(invoke).not.toHaveBeenCalledWith("set_active_model", expect.anything());
  });

  it("activating Codex fills the backend's model slot with its Fast model, empty included", async () => {
    const store = await freshStore();
    store.setState({ llmProvider: "claude_cli", llmModel: "haiku" });
    await store.getState().activateLLMProvider("codex_cli");
    expect(invoke).toHaveBeenCalledWith("set_llm_provider", { provider: JSON.stringify({ provider_type: "codex_cli" }) });
    expect(invoke).toHaveBeenCalledWith("set_active_model", { provider: "codex_cli", modelId: "" });
    expect(store.getState().llmProvider).toBe("codex_cli");
    expect(store.getState().llmModel).toBe("");
  });

  it("activating Codex with a catalog and an empty Fast model fills the slot with the first listed model", async () => {
    const store = await freshStore();
    store.setState({ llmProvider: "claude_cli", llmModel: "haiku" });
    store.getState().setCliAgentModels("codex_cli", [CODEX_MODEL]);
    await store.getState().activateLLMProvider("codex_cli");
    expect(invoke).toHaveBeenCalledWith("set_active_model", { provider: "codex_cli", modelId: "gpt-6-sol" });
    expect(store.getState().llmModel).toBe("gpt-6-sol");
    // The saved Fast model stays "" (first listed).
    expect(store.getState().cliAgentConfigs.codex_cli.fast_model).toBe("");
  });

  it("activating Codex from an API provider clears the previous provider's model in the backend", async () => {
    const store = await freshStore();
    store.setState({ llmProvider: "openai", llmModel: "gpt-4o" });
    await store.getState().activateLLMProvider("codex_cli");
    expect(invoke).toHaveBeenCalledWith("set_active_model", { provider: "codex_cli", modelId: "" });
  });

  it("a model the backend refuses is reported and not recorded", async () => {
    const store = await freshStore();
    store.setState({ llmProvider: "ollama", llmModel: "llama3.2", lastModelByProvider: { openai: "gpt-4o" } });
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "set_active_model") throw new Error("unknown model");
      return null;
    });
    await expect(store.getState().activateLLMProvider("openai")).rejects.toThrow(/unknown model/);
    expect(store.getState().llmModel).toBe("llama3.2");
    expect(saved.get("llmModel")).toBeUndefined();
    invoke.mockImplementation(async () => null);
  });

  it("remembers a model under its own provider even when set before the provider", async () => {
    const store = await freshStore();
    const s = () => store.getState();
    store.setState({ llmProvider: "ollama", lastModelByProvider: { ollama: "llama3.2" } });

    // First-run wizard order: model, then provider.
    s().setLLMModel("gpt-4o", "openai");
    s().setLLMProvider("openai");

    expect(s().lastModelByProvider).toEqual({ ollama: "llama3.2", openai: "gpt-4o" });
    expect(s().cliAgentConfigs.claude_cli).toMatchObject({ fallback_provider: "openai", fallback_model: "gpt-4o" });
  });

  it("remembering a browsed model touches neither the active model nor other providers", async () => {
    const store = await freshStore();
    const s = () => store.getState();
    store.setState({
      llmProvider: "ollama",
      llmModel: "llama3.2",
      lastModelByProvider: { ollama: "llama3.2" },
      cliAgentConfigs: {
        ...s().cliAgentConfigs,
        claude_cli: { ...s().cliAgentConfigs.claude_cli, fallback_provider: "ollama", fallback_model: "llama3.2" },
      },
    });

    s().rememberModel("openrouter", "openai/gpt-4o-mini");

    expect(s().llmModel).toBe("llama3.2");
    expect(s().lastModelByProvider).toEqual({ ollama: "llama3.2", openrouter: "openai/gpt-4o-mini" });
    expect(s().cliAgentConfigs.claude_cli).toMatchObject({ fallback_provider: "ollama", fallback_model: "llama3.2" });
    // A CLI agent never gets a remembered model.
    s().rememberModel("claude_cli", "haiku");
    s().rememberModel("codex_cli", "gpt-6-sol");
    expect(s().lastModelByProvider.claude_cli).toBeUndefined();
    expect(s().lastModelByProvider.codex_cli).toBeUndefined();
  });
});

describe("configStore: capture shortcut", () => {
  beforeEach(() => {
    saved.clear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("an old saved config without it loads with Ctrl+Shift+S, other shortcuts untouched", async () => {
    saved.set("stealthShortcut", "CmdOrCtrl+Alt+H");
    saved.set("assistShortcut", "CmdOrCtrl+Alt+A");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().captureShortcut).toBe("CmdOrCtrl+Shift+S");
    expect(store.getState().stealthShortcut).toBe("CmdOrCtrl+Alt+H");
    expect(store.getState().assistShortcut).toBe("CmdOrCtrl+Alt+A");
  });

  it("restores a saved one and persists a change", async () => {
    saved.set("captureShortcut", "CmdOrCtrl+Alt+S");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().captureShortcut).toBe("CmdOrCtrl+Alt+S");

    store.getState().setCaptureShortcut("CmdOrCtrl+Alt+X");
    await vi.waitFor(() => expect(saved.get("captureShortcut")).toBe("CmdOrCtrl+Alt+X"));
  });
});

describe("configStore: hotkeys", () => {
  beforeEach(() => {
    saved.clear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts with the keys the app really uses", async () => {
    const store = await freshStore();
    expect(store.getState().hotkeys).toEqual({
      mode_assist: "Space",
      mode_say: "1",
      mode_shorten: "2",
      mode_followup: "3",
      mode_recap: "4",
      mode_ask: "5",
    });
  });

  it("an old config with no hotkeys loads the defaults", async () => {
    saved.set("theme", "dark");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().hotkeys.mode_say).toBe("1");
    expect(store.getState().hotkeys.mode_ask).toBe("5");
  });

  it("an old config with the unused Ctrl+1..5 values loads the defaults and is cleaned up", async () => {
    saved.set("hotkeys", {
      toggle_assist: "Space", start_end_meeting: "Ctrl+M", show_hide: "Ctrl+B", open_settings: "Ctrl+,", escape: "Escape",
      mode_assist: "Space", mode_say: "Ctrl+1", mode_shorten: "Ctrl+2", mode_followup: "Ctrl+3", mode_recap: "Ctrl+4", mode_ask: "Ctrl+5",
    });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().hotkeys).toMatchObject({ mode_say: "1", mode_shorten: "2", mode_followup: "3", mode_recap: "4", mode_ask: "5" });
    expect(Object.keys(store.getState().hotkeys)).toHaveLength(6);
    await vi.waitFor(() => expect(saved.get("hotkeys")).toEqual(store.getState().hotkeys));
  });

  it("a deliberate Ctrl+1 survives setHotkeys and the next load", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    store.getState().setHotkeys({ ...store.getState().hotkeys, mode_say: "Ctrl+1" });
    expect(store.getState().hotkeys.mode_say).toBe("Ctrl+1");
    await vi.waitFor(() => expect(saved.get("hotkeys")).toMatchObject({ mode_say: "Ctrl+1" }));

    const reloaded = await freshStore();
    await reloaded.getState().loadConfig();
    expect(reloaded.getState().hotkeys.mode_say).toBe("Ctrl+1");
    expect(saved.get("hotkeys")).toMatchObject({ mode_say: "Ctrl+1" });
  });

  it("restores a saved choice and persists a change", async () => {
    saved.set("hotkeys", { mode_say: "Q" });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().hotkeys.mode_say).toBe("Q");
    expect(store.getState().hotkeys.mode_shorten).toBe("2");

    store.getState().setHotkeys({ ...store.getState().hotkeys, mode_recap: "R" });
    await vi.waitFor(() => expect(saved.get("hotkeys")).toMatchObject({ mode_say: "Q", mode_recap: "R" }));
  });
});

describe("configStore: a saved STT config loads exactly as saved", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  type Side = { role: string; device_id: string; is_input_device: boolean; stt_provider: string; local_model_id?: string };
  const side = (role: "You" | "Them", provider: string, input: boolean, model?: string): Side => ({
    role,
    device_id: "default",
    is_input_device: input,
    stt_provider: provider,
    ...(model ? { local_model_id: model } : {}),
  });
  const v310 = (you: Side, them: Side, preset: string | null = "My preset") => ({
    you,
    them,
    recording_enabled: false,
    preset_name: preset,
  });

  const engines = (downloaded: boolean) =>
    JSON.stringify([
      {
        engine: "whisper_cpp",
        name: "Whisper.cpp",
        description: "",
        models: [{ definition: { model_id: "base", engine: "whisper_cpp", display_name: "Base", size_bytes: 1, accuracy_rating: 3, speed_rating: 3, is_streaming: false }, is_downloaded: downloaded }],
      },
    ]);

  const fixtures: Record<string, ReturnType<typeof v310>> = {
    "whisper_cpp on both sides": v310(side("You", "whisper_cpp", true, "base"), side("Them", "whisper_cpp", false, "base")),
    "web_speech + windows_native (Them on a microphone)": v310(side("You", "web_speech", true), side("Them", "windows_native", true)),
    "web_speech + windows_native (Them on system audio)": v310(side("You", "web_speech", true), side("Them", "windows_native", false)),
    "deepgram + whisper_cpp": v310(side("You", "deepgram", true), side("Them", "whisper_cpp", false, "base")),
    "whisper_cpp + deepgram": v310(side("You", "whisper_cpp", true, "base"), side("Them", "deepgram", false)),
    "In-Person preset on whisper_cpp": v310(side("You", "web_speech", true), side("Them", "whisper_cpp", true, "base"), "In-Person"),
  };

  for (const downloaded of [true, false]) {
    for (const [name, config] of Object.entries(fixtures)) {
      it(`loads a v3.1.0 config unchanged: ${name}, model ${downloaded ? "downloaded" : "not downloaded"}`, async () => {
        invoke.mockImplementation(async (cmd: string) => (cmd === "list_local_stt_engines" ? engines(downloaded) : null));
        saved.set("meetingAudioConfig", structuredClone(config));
        const store = await freshStore();
        await store.getState().loadConfig();

        expect(store.getState().meetingAudioConfig).toEqual(config);
        // Nothing was written back either: the saved config is the one the person made.
        expect(saved.get("meetingAudioConfig")).toEqual(config);
      });
    }
  }

  it("never writes a cloud provider onto a side that was local, whatever the pair and the devices", async () => {
    const cloud = ["deepgram", "groq_whisper", "whisper_api", "azure_speech", "azure_mai_streaming", "cartesia", "web_speech"];
    const all = [
      "whisper_cpp", "sherpa_onnx", "ort_streaming", "parakeet_tdt", "windows_native",
      "web_speech", "deepgram", "groq_whisper", "whisper_api", "azure_speech", "azure_mai_streaming", "cartesia",
    ];
    for (const youProvider of all) {
      for (const themProvider of all) {
        for (const themInput of [true, false]) {
          for (const modelsPresent of [true, false]) {
            saved.clear();
            invoke.mockImplementation(async (cmd: string) => (cmd === "list_local_stt_engines" ? engines(modelsPresent) : null));
            const config = v310(side("You", youProvider, true), side("Them", themProvider, themInput));
            saved.set("meetingAudioConfig", structuredClone(config));
            const store = await freshStore();
            await store.getState().loadConfig();
            const loaded = store.getState().meetingAudioConfig!;
            const written = saved.get("meetingAudioConfig") as typeof config;
            for (const [who, was] of [["you", youProvider], ["them", themProvider]] as const) {
              const now = loaded[who].stt_provider;
              expect(now, `${who}: ${youProvider}/${themProvider}`).toBe(was);
              expect(written[who].stt_provider).toBe(was);
              if (!cloud.includes(was)) expect(cloud, `${who} went from ${was} to ${now}`).not.toContain(now);
            }
          }
        }
      }
    }
  }, 20_000); // every pair and device combination: slow when the full suite shares the CPU

  it("a top-level whisper_cpp provider stays", async () => {
    saved.set("sttProvider", "whisper_cpp");
    saved.set("meetingAudioConfig", v310(side("You", "whisper_cpp", true), side("Them", "whisper_cpp", false)));
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().sttProvider).toBe("whisper_cpp");
    expect(saved.get("sttProvider")).toBe("whisper_cpp");
  });
});

describe("configStore: the upgrade notice about Auto-Summary and AI titles", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockReset();
    invoke.mockImplementation(async () => null);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("is pending for a config saved by an older version, which has no marker", async () => {
    saved.set("firstRunCompleted", true);
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().postMeetingNoticePending).toBe(true);
    expect(saved.has("autoSummaryNoticeShown")).toBe(false);
  });

  it("is pending when only a saved audio config or AI provider marks the config as older", async () => {
    saved.set("llmProvider", "openai");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().postMeetingNoticePending).toBe(true);
  });

  it("is never pending on a fresh install, which is marked as told", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().postMeetingNoticePending).toBe(false);
    expect(saved.get("autoSummaryNoticeShown")).toBe(true);
  });

  it("is not pending again once shown, and the marker is saved", async () => {
    saved.set("firstRunCompleted", true);
    const store = await freshStore();
    await store.getState().loadConfig();
    store.getState().markPostMeetingNoticeShown();
    expect(store.getState().postMeetingNoticePending).toBe(false);
    await vi.waitFor(() => expect(saved.get("autoSummaryNoticeShown")).toBe(true));

    const next = await freshStore();
    await next.getState().loadConfig();
    expect(next.getState().postMeetingNoticePending).toBe(false);
  });
});

describe("configStore: AI titles and automatic export", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("an old saved config without the keys loads with the documented defaults", async () => {
    saved.set("autoTrigger", false); // a config from before these settings
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().autoSummary).toBe(true);
    expect(store.getState().aiTitles).toBe(true);
    expect(store.getState().autoExport).toEqual({ enabled: false, folder: "", formats: ["markdown"] });
    expect(store.getState().autoTrigger).toBe(false);
  });

  it("an old saved config without the autoSummary key reads as ON, and leaves the other settings as saved", async () => {
    // a config saved before "Write a summary after each meeting" had its own key
    saved.set("llmProvider", "openai");
    saved.set("llmModel", "gpt-4o");
    saved.set("aiTitles", false);
    expect(saved.has("autoSummary")).toBe(false);
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().autoSummary).toBe(true);
    expect(store.getState().aiTitles).toBe(false);
    expect(store.getState().llmProvider).toBe("openai");
    expect(store.getState().llmModel).toBe("gpt-4o");
    // turning it off is saved, and a later start reads it back as OFF
    store.getState().setAutoSummary(false);
    await vi.waitFor(() => expect(saved.get("autoSummary")).toBe(false));
    const again = await freshStore();
    await again.getState().loadConfig();
    expect(again.getState().autoSummary).toBe(false);
  });

  it("an old saved config keeps everything forever: no retention key reads as Forever for both", async () => {
    saved.set("autoTrigger", false); // a config from before retention existed
    const store = await freshStore();
    expect(store.getState().retention).toEqual({ audio: "forever", transcripts: "forever", deleteMeeting: false });
    await store.getState().loadConfig();
    expect(store.getState().retention).toEqual({ audio: "forever", transcripts: "forever", deleteMeeting: false });
    // a damaged value does not remove anything either
    saved.set("retention", { audio: "2 years", transcripts: 3, deleteMeeting: "yes" });
    const again = await freshStore();
    await again.getState().loadConfig();
    expect(again.getState().retention).toEqual({ audio: "forever", transcripts: "forever", deleteMeeting: false });
  });

  it("restores and saves the retention setting in config.json for the backend to read", async () => {
    saved.set("retention", { audio: "1m", transcripts: "1y", deleteMeeting: true });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().retention).toEqual({ audio: "1m", transcripts: "1y", deleteMeeting: true });
    store.getState().setRetention({ audio: "1w", transcripts: "forever", deleteMeeting: false });
    await vi.waitFor(() => expect(saved.get("retention")).toEqual({ audio: "1w", transcripts: "forever", deleteMeeting: false }));
  });

  it("restores saved values and a damaged export value still gives a complete setting", async () => {
    saved.set("aiTitles", false);
    saved.set("autoSummary", false);
    saved.set("autoExport", { enabled: true });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().aiTitles).toBe(false);
    expect(store.getState().autoSummary).toBe(false);
    expect(store.getState().autoExport).toEqual({ enabled: true, folder: "", formats: ["markdown"] });
  });

  it("takes the export folder from the backend and never from config.json", async () => {
    saved.set("autoExport", { enabled: true, folder: "C:/Old", formats: ["markdown"] });
    invoke.mockImplementation(async (cmd: string) => (cmd === "get_export_folder" ? { folder: null } : null));
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().autoExport.folder).toBe("");

    invoke.mockImplementation(async (cmd: string) => (cmd === "get_export_folder" ? { folder: "D:/Out" } : null));
    await store.getState().refreshExportFolder();
    expect(store.getState().autoExport.folder).toBe("D:/Out");
    invoke.mockImplementation(async () => null);
  });

  it("a folder is picked and cleared by the backend", async () => {
    saved.set("autoExport", { enabled: true, folder: "C:/Old", formats: ["markdown"] });
    invoke.mockImplementation(async (cmd: string) => (cmd === "pick_export_folder" ? "D:/Picked" : null));
    const store = await freshStore();
    await store.getState().loadConfig();
    await store.getState().pickExportFolder();
    expect(invoke).toHaveBeenCalledWith("pick_export_folder", undefined);
    expect(store.getState().autoExport.folder).toBe("D:/Picked");

    invoke.mockImplementation(async (cmd: string) => (cmd === "get_export_folder" ? { folder: null } : null));
    await store.getState().clearExportFolder();
    expect(invoke).toHaveBeenCalledWith("clear_export_folder", undefined);
    expect(store.getState().autoExport.folder).toBe("");
    invoke.mockImplementation(async () => null);
  });

  it("a refused folder shows the specific reason in a toast, and a JavaScript error the general one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = await freshStore();
    const { useToastStore } = await import("./toastStore");
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "pick_export_folder") throw new Error("That folder can't be used for exports");
      return null;
    });
    await store.getState().pickExportFolder();
    await vi.waitFor(() => expect(useToastStore.getState().toasts.map((t) => t.message)).toContain("That folder can't be used for exports"));
    useToastStore.setState({ toasts: [] });
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "pick_export_folder") throw new TypeError("Cannot read properties of null (reading 'x')");
      return null;
    });
    await store.getState().pickExportFolder();
    await vi.waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    expect(useToastStore.getState().toasts[0].message).not.toMatch(/Cannot read/);
    invoke.mockImplementation(async () => null);
  });

  it("persists a change, merging into the saved export setting", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    store.getState().setAiTitles(false);
    store.getState().setAutoExport({ enabled: true });
    store.getState().setAutoExport({ formats: ["vtt", "bogus" as never] });
    await vi.waitFor(() => expect(saved.get("autoExport")).toEqual({ enabled: true, formats: ["vtt"] }));
    expect(saved.get("aiTitles")).toBe(false);
  });
});

describe("configStore: proxy", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const pushedProxies = () =>
    invoke.mock.calls.filter(([cmd]) => cmd === "set_proxy_config").map(([, args]) => (args as { config: unknown }).config);

  it("a config saved before the setting existed means the system proxy, and is pushed to the backend", async () => {
    saved.set("theme", "dark");
    saved.set("llmProvider", "openai");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().proxy).toEqual({ mode: "system", url: "", username: "", bypass: "" });
    expect(store.getState().proxyError).toBeNull();
    await vi.waitFor(() => expect(pushedProxies()).toContainEqual({ mode: "system", url: "", username: "", bypass: "" }));
    // loading must not write the key: an old config stays as it was until the user changes it
    expect(saved.has("proxy")).toBe(false);
  });

  it("a saved config with a missing field or an unknown mode loads safely", async () => {
    saved.set("proxy", { mode: "manual", url: "proxy.corp:8080" });
    let store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().proxy).toEqual({ mode: "manual", url: "proxy.corp:8080", username: "", bypass: "" });

    saved.set("proxy", { mode: "pac", url: 42 });
    store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().proxy).toEqual({ mode: "system", url: "", username: "", bypass: "" });
  });

  it("a change is saved without the password and applied right away", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    await vi.waitFor(() => expect(pushedProxies()).toHaveLength(1));
    invoke.mockClear();
    const next = { mode: "manual" as const, url: "http://p:8080", username: "alice", bypass: "a.com" };
    store.getState().setProxy(next);
    await vi.waitFor(() => expect(saved.get("proxy")).toEqual(next));
    expect(pushedProxies()).toEqual([next]);
    expect(Object.keys(saved.get("proxy") as object)).not.toContain("password");
  });

  it("shows why the backend refused a setting", async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "set_proxy_config") throw new Error("Enter the proxy address");
      return null;
    });
    try {
      const store = await freshStore();
      await store.getState().loadConfig();
      store.getState().setProxy({ mode: "manual", url: "", username: "", bypass: "" });
      await vi.waitFor(() => expect(store.getState().proxyError).toBe("Enter the proxy address"));
      store.getState().setProxy({ mode: "none", url: "", username: "", bypass: "" });
      expect(store.getState().proxyError).toBeNull();
    } finally {
      invoke.mockImplementation(async () => null);
    }
  });
});

describe("configStore: the provider last used to add a recording", () => {
  beforeEach(() => {
    saved.clear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("a config saved by an older version has none: nothing is remembered", async () => {
    saved.set("sttLanguage", "fr-FR");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().importProvider).toBeNull();
    expect(store.getState().sttLanguage).toBe("fr-FR");
  });

  it("restores a saved one and persists a change", async () => {
    saved.set("importProvider", { id: "deepgram", model: "nova-3" });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().importProvider).toEqual({ id: "deepgram", model: "nova-3" });

    store.getState().setImportProvider({ id: "whisper_cpp", model: "small" });
    await vi.waitFor(() => expect(saved.get("importProvider")).toEqual({ id: "whisper_cpp", model: "small" }));
    store.getState().setImportProvider(null);
    await vi.waitFor(() => expect(saved.get("importProvider")).toBeNull());
  });

  it("a saved value that is not a provider is ignored", async () => {
    saved.set("importProvider", "deepgram");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().importProvider).toBeNull();
    saved.set("importProvider", { model: "x" });
    const again = await freshStore();
    await again.getState().loadConfig();
    expect(again.getState().importProvider).toBeNull();
  });

  it("a choice saved without a model comes back with a null one", async () => {
    saved.set("importProvider", { id: "groq_whisper" });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().importProvider).toEqual({ id: "groq_whisper", model: null });
  });
});

describe("configStore: model list settings", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const pushedIdle = () => invoke.mock.calls.filter(([cmd]) => cmd === "set_model_idle_minutes").map(([, args]) => (args as { minutes: number }).minutes);

  it("a config saved before these settings existed frees idle models after 10 minutes and sorts as Recommended, and tells the backend", async () => {
    saved.set("theme", "dark");
    saved.set("llmProvider", "openai");
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().modelIdleMinutes).toBe(10);
    expect(store.getState().modelPickerPrefs).toEqual({ sort: "recommended", language: "any", availability: "all", downloadedOnly: false });
    await vi.waitFor(() => expect(pushedIdle()).toContain(10));
    expect(saved.has("modelIdleMinutes")).toBe(false);
    expect(saved.has("modelPickerPrefs")).toBe(false);
  });

  it("keeps saved choices and repairs ones it does not know", async () => {
    saved.set("modelIdleMinutes", 30);
    saved.set("modelPickerPrefs", { sort: "speed", language: "es", availability: "live", downloadedOnly: true });
    let store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().modelIdleMinutes).toBe(30);
    expect(store.getState().modelPickerPrefs).toEqual({ sort: "speed", language: "es", availability: "live", downloadedOnly: true });
    await vi.waitFor(() => expect(pushedIdle()).toContain(30));

    saved.set("modelIdleMinutes", 7);
    saved.set("modelPickerPrefs", { sort: "weirdest", downloadedOnly: "yes" });
    store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().modelIdleMinutes).toBe(10);
    expect(store.getState().modelPickerPrefs.sort).toBe("recommended");
    expect(store.getState().modelPickerPrefs.downloadedOnly).toBe(false);
  });

  it("persists a change and applies the idle choice in the backend, including Never", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    store.getState().setModelIdleMinutes(0);
    await vi.waitFor(() => expect(saved.get("modelIdleMinutes")).toBe(0));
    await vi.waitFor(() => expect(pushedIdle()).toContain(0));
    store.getState().setModelPickerPrefs({ sort: "size" });
    store.getState().setModelPickerPrefs({ availability: "files" });
    await vi.waitFor(() => expect(saved.get("modelPickerPrefs")).toEqual({ sort: "size", language: "any", availability: "files", downloadedOnly: false }));
  });
});

describe("configStore: audio source for Them", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const pushed = (cmd: string) => invoke.mock.calls.filter(([c]) => c === cmd).map(([, args]) => args);

  it("a v3.1.0 config without the key captures all system audio, and loading never writes it", async () => {
    saved.set("theme", "dark");
    saved.set("meetingAudioConfig", {
      you: { role: "You", device_id: "mic", is_input_device: true, stt_provider: "deepgram" },
      them: { role: "Them", device_id: "default", is_input_device: false, stt_provider: "deepgram" },
      recording_enabled: true,
      preset_name: null,
    });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().themAudioSource).toEqual({ mode: "all" });
    await vi.waitFor(() => expect(pushed("sync_them_audio_source")).toEqual([{ source: { mode: "all" } }]));
    expect(saved.has("themAudioSource")).toBe(false);
    // the load sync never touches a choice made for the running meeting
    expect(pushed("set_them_audio_source")).toEqual([]);
  });

  it("a saved app comes back by exe name, and a broken value loads as all system audio", async () => {
    saved.set("themAudioSource", { mode: "app", exe: "Zoom.exe", name: "Zoom" });
    let store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().themAudioSource).toEqual({ mode: "app", exe: "zoom.exe", name: "Zoom" });

    for (const broken of [{ mode: "app" }, { mode: "from_the_future" }, "zoom", 7]) {
      saved.set("themAudioSource", broken);
      store = await freshStore();
      await store.getState().loadConfig();
      expect(store.getState().themAudioSource).toEqual({ mode: "all" });
    }
  });

  it("a change is saved and applied right away, as the saved source (not for one meeting)", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    invoke.mockClear();
    store.getState().setThemAudioSource({ mode: "call_app_auto" });
    await vi.waitFor(() => expect(saved.get("themAudioSource")).toEqual({ mode: "call_app_auto" }));
    await vi.waitFor(() =>
      expect(pushed("set_them_audio_source")).toEqual([{ source: { mode: "call_app_auto" }, meetingOnly: false }]),
    );
    // it is not part of the meeting audio config, so changing it never restarts transcription
    expect(store.getState().meetingAudioConfig?.them).not.toHaveProperty("source");
  });
});

describe("configStore: meeting detection saved by v3.1.0", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const V3_1_0 = {
    enabled: true,
    zoom: true,
    teams: false,
    google_meet: true,
    webex: true,
    slack: true,
    discord: false,
    auto_dismiss_secs: 120,
    default_scenario: "interview",
    check_interval_secs: 5,
  };
  const pushed = () =>
    invoke.mock.calls
      .filter(([cmd]) => cmd === "set_meeting_detection_config")
      .map(([, args]) => (args as { config: Record<string, unknown> }).config);

  it("keeps every choice as Ask or Don't ask, turns auto-end on, and pushes the new shape to the backend", async () => {
    saved.set("meetingDetection", V3_1_0);
    const store = await freshStore();
    await store.getState().loadConfig();
    const c = store.getState().meetingDetection;
    expect(c.app_policies).toMatchObject({ zoom: "ask", teams: "off", slack: "ask", discord: "off", goto: "ask", whatsapp: "off" });
    expect(c).toMatchObject({ enabled: true, auto_dismiss_secs: 120, default_scenario: "interview", check_interval_secs: 5, end_when_call_ends: true });
    await vi.waitFor(() => expect(pushed()).toHaveLength(1));
    expect(pushed()[0]).not.toHaveProperty("zoom");
    expect(pushed()[0].app_policies).toMatchObject({ teams: "off", slack: "ask" });
    // Loading does not rewrite what was saved: it changes when the user changes it.
    expect(saved.get("meetingDetection")).toEqual(V3_1_0);
  });

  it("a config saved before detection existed gets the defaults", async () => {
    saved.set("theme", "dark");
    const store = await freshStore();
    await store.getState().loadConfig();
    const c = store.getState().meetingDetection;
    expect(c.enabled).toBe(true);
    expect(c.app_policies.zoom).toBe("ask");
    expect(c.app_policies.discord).toBe("off");
  });
});

describe("configStore: speakers and the voice model on this PC", () => {
  beforeEach(() => {
    saved.clear();
    invoke.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const pushedSwitch = () =>
    invoke.mock.calls.filter(([cmd]) => cmd === "set_local_diarization").map(([, args]) => (args as { enabled: boolean }).enabled);

  it("is off by default, and an old saved config without the key keeps it off in the backend too", async () => {
    saved.set("autoTrigger", false); // a config from before this setting
    const store = await freshStore();
    expect(store.getState().speakers.enabled).toBe(false);
    await store.getState().loadConfig();
    expect(store.getState().speakers.enabled).toBe(false);
    await vi.waitFor(() => expect(pushedSwitch()).toEqual([false]));
  });

  it("restores a saved choice and tells the backend (only on this PC: always the voice model)", async () => {
    saved.set("speakers", { enabled: true, localOnly: true });
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().speakers.enabled).toBe(true);
    await vi.waitFor(() => expect(pushedSwitch()).toEqual([true]));
  });

  it("an old key from a pre-release build is ignored: speakers is the only switch", async () => {
    saved.set("localDiarization", true);
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().speakers.enabled).toBe(false);
    await vi.waitFor(() => expect(pushedSwitch()).toEqual([false]));
    expect(saved.has("localDiarization") && saved.get("localDiarization")).toBe(true); // left alone, never read
  });

  it("saves a change and applies it for the next meeting", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    await vi.waitFor(() => expect(pushedSwitch()).toEqual([false])); // the load's own sync
    invoke.mockClear();
    store.getState().setSpeakers({ enabled: true, localOnly: true });
    await vi.waitFor(() => expect((saved.get("speakers") as { enabled: boolean }).enabled).toBe(true));
    await vi.waitFor(() => expect(pushedSwitch()).toEqual([true]));
  });

  it("follows the Them engine: Deepgram Nova does it itself, any other engine leaves it to this PC", async () => {
    saved.set("speakers", { enabled: true, localOnly: false });
    const store = await freshStore();
    await store.getState().loadConfig();
    const config = store.getState().meetingAudioConfig!;
    const them = (stt_provider: string) => ({ ...config, them: { ...config.them, stt_provider } }) as never;
    await vi.waitFor(() => expect(pushedSwitch()).toEqual([true])); // the load's own sync (default Them engine is not Nova-only here)
    invoke.mockClear();
    store.getState().setMeetingAudioConfig(them("deepgram"));
    await vi.waitFor(() => expect(pushedSwitch()).toEqual([false]));
    store.getState().setMeetingAudioConfig(them("parakeet_tdt"));
    await vi.waitFor(() => expect(pushedSwitch()).toEqual([false, true]));
    store.getState().setDeepgramConfig({ ...store.getState().deepgramConfig, model: "flux-general-en" });
    store.getState().setMeetingAudioConfig(them("deepgram"));
    await vi.waitFor(() => expect(pushedSwitch().slice(-1)).toEqual([true])); // Flux can't tell voices apart
  });

  const pushedMemory = () =>
    invoke.mock.calls.filter(([cmd]) => cmd === "set_speaker_memory").map(([, args]) => (args as { enabled: boolean }).enabled);

  it("Recognize people I've named: a config saved before it existed loads with it off, and nothing else changes", async () => {
    saved.set("speakers", { enabled: true, localOnly: true }); // saved by 3.4.x: no recognizePeople key
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().speakers).toEqual({ enabled: true, localOnly: true, recognizePeople: false });
    await vi.waitFor(() => expect(pushedMemory()).toEqual([false]));
    expect(saved.get("speakers")).toEqual({ enabled: true, localOnly: true }); // loading does not rewrite it
  });

  it("Recognize people I've named: off by default, saved when switched on and told to the backend", async () => {
    const store = await freshStore();
    await store.getState().loadConfig();
    expect(store.getState().speakers.recognizePeople).toBe(false);
    await vi.waitFor(() => expect(pushedMemory()).toEqual([false]));
    invoke.mockClear();
    store.getState().setSpeakers({ enabled: true, recognizePeople: true });
    await vi.waitFor(() => expect((saved.get("speakers") as { recognizePeople: boolean }).recognizePeople).toBe(true));
    await vi.waitFor(() => expect(pushedMemory()).toEqual([true]));
    // Speakers off: nothing is remembered, whatever the switch says.
    store.getState().setSpeakers({ enabled: false });
    await vi.waitFor(() => expect(pushedMemory()).toEqual([true, false]));
    expect(store.getState().speakers.recognizePeople).toBe(true);
  });

  it("knows whether the speaker model is on this PC from the backend, not from the saved config", async () => {
    invoke.mockImplementation(async (cmd: string) =>
      cmd === "get_speaker_model_status" ? { engine: "diarization", model_id: "m", display_name: "m", size_bytes: 1, downloaded: true } : null,
    );
    try {
      const store = await freshStore();
      expect(store.getState().speakerModelReady).toBe(false);
      await store.getState().loadConfig();
      await vi.waitFor(() => expect(store.getState().speakerModelReady).toBe(true));
    } finally {
      invoke.mockImplementation(async () => null);
    }
  });
});
