import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const h = vi.hoisted(() => ({
  configs: [] as Record<string, unknown>[],
  models: [] as { id: string; name: string; provider: string; context_window: number | null }[],
}));
vi.mock("../lib/ipc", () => ({
  getAutomaticModel: async () => null,
  cliAgentStatus: async () => null,
  getApiKey: async (provider: string) => (provider === "custom" ? "server-token" : null),
  listModels: async (config: string) => {
    const asked = JSON.parse(config);
    h.configs.push(asked);
    return asked.provider_type === "custom" ? h.models : [];
  },
}));

import { ModelPicker } from "./ModelPicker";
import { resetModelCacheForTests } from "./catalog";
import { useConfigStore } from "../stores/configStore";

const model = (id: string) => ({ id, name: id, provider: "custom", context_window: null });

function show(value: { provider: string; model: string } | null = { provider: "ollama", model: "llama3" }) {
  const onPick = vi.fn();
  render(
    <ModelPicker value={value} onPick={onPick} label="Model" onOpenSettings={() => {}}>
      pick
    </ModelPicker>,
  );
  return onPick;
}
const toggle = () => userEvent.click(screen.getByRole("button", { name: "Model" }));
const customCalls = () => h.configs.filter((c) => c.provider_type === "custom");

beforeEach(() => {
  h.configs.length = 0;
  h.models = [model("qwen-server"), model("mistral-server")];
  resetModelCacheForTests();
  useConfigStore.setState({
    llmProvider: "ollama",
    verifiedCloudProviders: [],
    customLlmBaseUrl: "http://10.0.0.5:8080/v1",
    customLlmAuthType: "bearer",
    lastModelByProvider: {},
    llmThinking: {},
    llmExtraRequestJson: {},
  } as never);
});

describe("the custom server in the model picker (issue 322)", () => {
  it("lists the server's models while another provider is in use, and one can be picked", async () => {
    const onPick = show();
    await toggle();
    await userEvent.click(await screen.findByRole("option", { name: "qwen-server" }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ provider: "custom", model: "qwen-server" }));
    expect(customCalls()).toEqual([
      { provider_type: "custom", base_url: "http://10.0.0.5:8080/v1", auth_type: "bearer", auth_value: "server-token" },
    ]);
  });

  it("offers the model last used with a server that lists none", async () => {
    h.models = [];
    useConfigStore.setState({ lastModelByProvider: { custom: "my-model" } });
    show();
    await toggle();
    expect(await screen.findByRole("option", { name: "my-model" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Loading models")).toBeNull());
    expect(screen.queryByText(/Couldn't list models/)).toBeNull();
  });

  it("says so, with a way to the settings, when there is no model to offer; looks again at the next opening", async () => {
    h.models = [];
    show();
    await toggle();
    expect(await screen.findByText(/Couldn't list models/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open provider settings" })).toBeInTheDocument();
    h.models = [model("late-model")];
    await toggle();
    await toggle();
    expect(await screen.findByRole("option", { name: "late-model" })).toBeInTheDocument();
  });

  it("asks the new address after it changes", async () => {
    show();
    await toggle();
    await screen.findByRole("option", { name: "qwen-server" });
    await toggle();
    h.models = [model("other-model")];
    useConfigStore.setState({ customLlmBaseUrl: "http://10.0.0.9/v1" });
    await toggle();
    expect(await screen.findByRole("option", { name: "other-model" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "qwen-server" })).toBeNull();
    expect(customCalls().slice(-1)[0]?.base_url).toBe("http://10.0.0.9/v1");
  });

  it("is not offered and not asked without an address", async () => {
    useConfigStore.setState({ customLlmBaseUrl: "" });
    show();
    await toggle();
    expect(screen.queryByText("Custom server")).toBeNull();
    expect(customCalls()).toEqual([]);
  });
});
