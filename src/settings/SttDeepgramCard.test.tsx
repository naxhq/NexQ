// The Deepgram card of the STT tab: the model is picked from a grid of cards (tier badge, what it is
// good at, price per minute), and every row sits in one flat list (no Advanced Settings submenu).
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as IPC from "../lib/ipc";

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: async () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof IPC>()),
  getVocabularyUsage: async () => ({ total: 3, deepgram: 3, deepgram_model_supported: true, openai_live: 0, whisper: 3, ai: 3 }),
  listLocalSTTEngines: async () => [],
}));

import { DEEPGRAM_MODELS, DEEPGRAM_PRESETS, DeepgramAdvancedSettings } from "./SttDeepgramCard";
import { useConfigStore } from "../stores/configStore";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import { expectNoAxeViolations } from "../test/axe";

const initial = useConfigStore.getState().deepgramConfig;
const setModel = (model: string) => useConfigStore.setState({ deepgramConfig: { ...DEEPGRAM_PRESETS[0].config, model } });

beforeEach(() => setModel("nova-3"));
afterEach(() => {
  cleanup();
  useConfigStore.setState({ deepgramConfig: initial });
});

const grid = () => screen.getByRole("radiogroup", { name: "Model" });

describe("Deepgram model grid", () => {
  it("shows every model as a card with what it is good at and its price per minute, and badges only the latest", () => {
    render(<DeepgramAdvancedSettings />);
    const cards = within(grid()).getAllByRole("radio");
    expect(cards).toHaveLength(DEEPGRAM_MODELS.length);
    expect(screen.queryByRole("combobox", { name: "Model" })).toBeNull();

    const nova3 = within(grid()).getByRole("radio", { name: /^Nova 3/ });
    expect(nova3).toHaveTextContent("Latest");
    expect(nova3).toHaveTextContent("Best accuracy, latest model");
    expect(nova3).toHaveTextContent("$0.0059/min");

    const flux = within(grid()).getByRole("radio", { name: /^Flux Multilingual/ });
    expect(flux).toHaveTextContent("Turn detection in 10 languages");
    expect(flux).toHaveTextContent("$0.0078/min");

    const base = within(grid()).getByRole("radio", { name: /^Base/ });
    // Only the latest model carries a badge, the same small pill as the provider cards.
    expect(base).not.toHaveTextContent("Economy");
    expect(base).toHaveTextContent("$0.0043/min");
    const badge = within(nova3).getByText("Latest");
    expect(badge.className).toContain("text-[8px]");
    expect(badge.className).toContain("rounded-full");
  });

  it("marks the chosen model, and choosing a card sets the model", async () => {
    render(<DeepgramAdvancedSettings />);
    expect(within(grid()).getByRole("radio", { name: /^Nova 3/ })).toBeChecked();
    expect(within(grid()).getByRole("radio", { name: /^Nova 2/ })).not.toBeChecked();

    await userEvent.click(within(grid()).getByRole("radio", { name: /^Nova 2/ }));
    expect(useConfigStore.getState().deepgramConfig.model).toBe("nova-2");
    expect(within(grid()).getByRole("radio", { name: /^Nova 2/ })).toBeChecked();
    expect(within(grid()).getByRole("radio", { name: /^Nova 3/ })).not.toBeChecked();

    await userEvent.click(within(grid()).getByRole("radio", { name: /^Whisper Tiny/ }));
    expect(useConfigStore.getState().deepgramConfig.model).toBe("whisper-tiny");
  });

  it("keeps the other settings when the model changes", async () => {
    useConfigStore.setState({ deepgramConfig: { ...DEEPGRAM_PRESETS[2].config, model: "nova-3", keyterms: ["NexQ"] } });
    render(<DeepgramAdvancedSettings />);
    await userEvent.click(within(grid()).getByRole("radio", { name: /^Enhanced/ }));
    const next = useConfigStore.getState().deepgramConfig;
    expect(next.model).toBe("enhanced");
    expect(next.smart_format).toBe(true);
    expect(next.numerals).toBe(true);
    expect(next.keyterms).toEqual(["NexQ"]);
  });

  it("has hover help on the Model row and on every card, and no accessibility violations", async () => {
    const { container } = render(<DeepgramAdvancedSettings />);
    expectHelpOnEveryControl(container);
    await expectNoAxeViolations(container);
  });
});

describe("Deepgram card: one flat list", () => {
  it("has no Advanced Settings button and shows the former advanced rows directly", async () => {
    render(<DeepgramAdvancedSettings />);
    expect(screen.queryByRole("button", { name: "Advanced Settings" })).toBeNull();
    expect(screen.queryByRole("button", { expanded: false })).toBeNull();
    expect(screen.getByText("Tell remote speakers apart")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Speakers & People" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Numerals" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Profanity Filter" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Dictation" })).toBeInTheDocument();
    expect(await screen.findByText(/Keyterms come from your Vocabulary/)).toBeInTheDocument();
  });

  it("drops Dictation (and the Nova-only rows) for a Flux model, and keeps the rest", async () => {
    setModel("flux-general-en");
    render(<DeepgramAdvancedSettings />);
    expect(screen.getByRole("switch", { name: "Numerals" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Profanity Filter" })).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Dictation" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Smart Format" })).toBeNull();
  });
});
