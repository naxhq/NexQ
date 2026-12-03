// The per-provider Thinking select and the advanced extra request JSON.

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => new Map<string, unknown>());

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    set: async (key: string, value: unknown) => {
      saved.set(key, value);
    },
    get: async (key: string) => saved.get(key),
    onKeyChange: async () => () => {},
  }),
}));

const ipc = vi.hoisted(() => ({ setLLMProvider: vi.fn() }));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  setLLMProvider: (...a: unknown[]) => ipc.setLLMProvider(...a),
  getApiKey: async () => null,
}));

import { ThinkingSettings } from "./ThinkingSettings";
import { useConfigStore } from "../stores/configStore";

/** The row and its field share the label: the field is the one with the box in it. */
const jsonBox = () => screen.getAllByLabelText("Extra request JSON").find((el) => el.tagName === "TEXTAREA") as HTMLTextAreaElement;
const thinking = () => screen.getByRole("combobox", { name: "Thinking" });
async function pick(user: ReturnType<typeof userEvent.setup>, option: string) {
  await user.click(thinking());
  await user.click(screen.getByRole("option", { name: option }));
}
async function openAdvanced(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /Advanced: extra request JSON/ }));
}

describe("ThinkingSettings", () => {
  beforeEach(() => {
    saved.clear();
    ipc.setLLMProvider.mockReset().mockResolvedValue(undefined);
    useConfigStore.setState({ llmProvider: "ollama", llmThinking: {}, llmExtraRequestJson: {} });
  });
  afterEach(() => cleanup());

  it("offers Auto, Off, Low and High, starting on Auto, with the hint", async () => {
    const user = userEvent.setup();
    render(<ThinkingSettings provider="ollama" />);
    expect(thinking()).toHaveTextContent("Auto");
    await user.click(thinking());
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Auto", "Off", "Low", "High"]);
    expect(
      screen.getByText("Off answers faster. Not every model supports it; NexQ falls back automatically."),
    ).toBeInTheDocument();
  });

  it("a choice persists with its provider and is applied to the active provider", async () => {
    const user = userEvent.setup();
    render(<ThinkingSettings provider="ollama" />);
    await pick(user, "Off");

    expect(useConfigStore.getState().llmThinking).toEqual({ ollama: "off" });
    await waitFor(() => expect(saved.get("llmThinking")).toEqual({ ollama: "off" }));
    // The backend gets the provider again, now with the setting.
    await waitFor(() =>
      expect(ipc.setLLMProvider).toHaveBeenCalledWith(JSON.stringify({ provider_type: "ollama", thinking: "off" })),
    );

    // Back to Auto leaves nothing behind: the config is what it was before the setting.
    await pick(user, "Auto");
    expect(useConfigStore.getState().llmThinking).toEqual({});
    await waitFor(() =>
      expect(ipc.setLLMProvider).toHaveBeenLastCalledWith(JSON.stringify({ provider_type: "ollama" })),
    );
  });

  it("a provider that is not active is not re-applied (it is used when activated)", async () => {
    const user = userEvent.setup();
    render(<ThinkingSettings provider="groq" />);
    await pick(user, "Low");
    await waitFor(() => expect(saved.get("llmThinking")).toEqual({ groq: "low" }));
    expect(ipc.setLLMProvider).not.toHaveBeenCalled();
  });

  it("shows the saved choice of the provider it is for", () => {
    useConfigStore.setState({ llmThinking: { openai: "high", ollama: "off" } });
    render(<ThinkingSettings provider="openai" />);
    expect(thinking()).toHaveTextContent("High");
  });

  it("offers the extra JSON only to providers that take it, collapsed by default", () => {
    const advanced = () => screen.queryByRole("button", { name: /Advanced: extra request JSON/ });
    const { unmount } = render(<ThinkingSettings provider="ollama" />);
    expect(advanced()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryAllByLabelText("Extra request JSON")).toHaveLength(0);
    unmount();

    for (const provider of ["lm_studio", "openrouter", "custom"] as const) {
      const r = render(<ThinkingSettings provider={provider} />);
      expect(advanced()).not.toBeNull();
      r.unmount();
    }
    for (const provider of ["openai", "anthropic", "groq", "gemini"] as const) {
      const r = render(<ThinkingSettings provider={provider} />);
      expect(advanced()).toBeNull();
      r.unmount();
    }
  });

  it("shows nothing for the Claude subscription, which has its own settings", () => {
    const { container } = render(<ThinkingSettings provider="claude_cli" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("invalid JSON shows an inline error and is never saved or sent", async () => {
    render(<ThinkingSettings provider="ollama" />);
    await openAdvanced(userEvent.setup());
    const box = jsonBox();

    fireEvent.change(box, { target: { value: '{"options": {"num_ctx": ' } });
    expect(screen.getByRole("alert")).toHaveTextContent(/Not valid JSON/);
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(useConfigStore.getState().llmExtraRequestJson).toEqual({});
    expect(saved.has("llmExtraRequestJson")).toBe(false);
    expect(ipc.setLLMProvider).not.toHaveBeenCalled();

    // A JSON value that is not an object is refused too.
    fireEvent.change(box, { target: { value: "[1, 2]" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/must be a JSON object/i);
    expect(useConfigStore.getState().llmExtraRequestJson).toEqual({});
  });

  it("valid JSON is saved and applied; fixing the error clears it", async () => {
    render(<ThinkingSettings provider="ollama" />);
    await openAdvanced(userEvent.setup());
    const box = jsonBox();

    fireEvent.change(box, { target: { value: '{"options": {' } });
    expect(screen.getByRole("alert")).toBeInTheDocument();

    const text = '{"options": {"num_ctx": 8192}}';
    fireEvent.change(box, { target: { value: text } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(useConfigStore.getState().llmExtraRequestJson).toEqual({ ollama: text });
    await waitFor(() => expect(saved.get("llmExtraRequestJson")).toEqual({ ollama: text }));
    await waitFor(() =>
      expect(ipc.setLLMProvider).toHaveBeenCalledWith(
        JSON.stringify({ provider_type: "ollama", extra_request_json: text }),
      ),
    );

    // Emptying the box removes it.
    fireEvent.change(box, { target: { value: "" } });
    expect(useConfigStore.getState().llmExtraRequestJson).toEqual({});
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
