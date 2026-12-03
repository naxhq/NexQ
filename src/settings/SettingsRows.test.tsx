import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeepgramConfig, VocabularyUsage } from "../lib/types";
import type * as IPC from "../lib/ipc";

const ipc = vi.hoisted(() => ({ usage: vi.fn() }));

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: async () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof IPC>()),
  getVocabularyUsage: (workspaceId?: string | null) => ipc.usage(workspaceId),
  listLocalSTTEngines: async () => [],
}));

import { KeytermsFromVocabularyRow } from "./KeytermsFromVocabularyRow";
import { SpeakersLinkRow } from "./SpeakersLinkRow";
import { GroqExtraPrompt } from "./GroqExtraPrompt";
import { NavLabel } from "./NavLabel";
import { onOpenSettingsTab, openSettingsTab } from "./settingsNav";
import { DEEPGRAM_PRESETS, configMatchesPreset } from "./STTSettings";
import { expectHelpOnEveryControl } from "../test/helpCoverage";

const usage = (over: Partial<VocabularyUsage> = {}): VocabularyUsage => ({
  total: 0,
  deepgram: 0,
  deepgram_model_supported: true,
  whisper: 0,
  ai: 0,
  ...over,
});

beforeEach(() => {
  ipc.usage.mockReset().mockResolvedValue(usage({ total: 37, deepgram: 37 }));
});
afterEach(cleanup);

describe("settingsNav", () => {
  it("tells the listener which tab was asked for, and stops when unsubscribed", () => {
    const seen: string[] = [];
    const stop = onOpenSettingsTab((tab) => seen.push(tab));
    openSettingsTab("vocabulary");
    openSettingsTab("meeting_audio");
    stop();
    openSettingsTab("about");
    expect(seen).toEqual(["vocabulary", "meeting_audio"]);
  });

  it("ignores an event with no tab in it", () => {
    const seen: string[] = [];
    const stop = onOpenSettingsTab((tab) => seen.push(tab));
    window.dispatchEvent(new CustomEvent("nexq:settings-tab", { detail: "" }));
    window.dispatchEvent(new CustomEvent("nexq:settings-tab"));
    stop();
    expect(seen).toEqual([]);
  });
});

describe("Keyterms row on the Deepgram card", () => {
  it("says how many of the Vocabulary go out, and has no word box of its own", async () => {
    render(<KeytermsFromVocabularyRow />);
    expect(await screen.findByText("Keyterms come from your Vocabulary: 37 sent (first 100).")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("opens the Vocabulary tab from Edit vocabulary", async () => {
    const seen: string[] = [];
    const stop = onOpenSettingsTab((tab) => seen.push(tab));
    const { container } = render(<KeytermsFromVocabularyRow />);
    await screen.findByText(/37 sent/);
    await userEvent.click(screen.getByRole("button", { name: "Edit vocabulary" }));
    stop();
    expect(seen).toEqual(["vocabulary"]);
    expectHelpOnEveryControl(container);
  });

  it("says so when the Deepgram model takes no keyterms", async () => {
    ipc.usage.mockResolvedValue(usage({ deepgram_model_supported: false }));
    render(<KeytermsFromVocabularyRow />);
    expect(await screen.findByText(/takes no keyterms/)).toBeInTheDocument();
  });

  it("still shows the row when the count cannot be read", async () => {
    ipc.usage.mockRejectedValue(new Error("boom"));
    render(<KeytermsFromVocabularyRow />);
    expect(await screen.findByText("Keyterms come from your Vocabulary (first 100).")).toBeInTheDocument();
  });
});

describe("Speakers link row", () => {
  it("replaces the old switch with a link to Audio & Devices", async () => {
    const seen: string[] = [];
    const stop = onOpenSettingsTab((tab) => seen.push(tab));
    const { container } = render(<SpeakersLinkRow />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("Tell remote speakers apart")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open Audio & Devices" }));
    stop();
    expect(seen).toEqual(["meeting_audio"]);
    expectHelpOnEveryControl(container);
  });
});

describe("Groq extra prompt", () => {
  it("is called Extra prompt (optional), shows the token count and passes edits on", async () => {
    const onChange = vi.fn();
    const { container, rerender } = render(<GroqExtraPrompt value="" onChange={onChange} />);
    const box = screen.getByRole("textbox", { name: /Extra prompt \(optional\)/ });
    fireEvent.change(box, { target: { value: "NexQ" } });
    expect(onChange).toHaveBeenCalledWith("NexQ");
    rerender(<GroqExtraPrompt value={"x".repeat(40)} onChange={onChange} />);
    expect(screen.getByText(/~10 tokens/)).toBeInTheDocument();
    expectHelpOnEveryControl(container);
  });
});

describe("Deepgram preset matching", () => {
  it("ignores diarize, and still sees a real difference", () => {
    for (const preset of DEEPGRAM_PRESETS) {
      const flipped: DeepgramConfig = { ...preset.config, diarize: !preset.config.diarize };
      expect(configMatchesPreset(flipped, preset.config), preset.id).toBe(true);
      expect(configMatchesPreset({ ...preset.config, endpointing: (preset.config.endpointing ?? 0) + 1 }, preset.config), preset.id).toBe(false);
    }
  });

  it("ignores the keyterms a 3.3.0 config still carries", () => {
    const preset = DEEPGRAM_PRESETS[0];
    expect(configMatchesPreset({ ...preset.config, keyterms: ["Kubernetes", "NexQ"] }, preset.config)).toBe(true);
  });
});

describe("NavLabel", () => {
  const sizes = (scroll: number, client: number) => {
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => scroll });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => client });
  };
  afterEach(() => {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  });

  it("is one line that truncates, and has no tooltip while the words fit", () => {
    sizes(100, 100);
    render(<NavLabel label="Connect AI apps" />);
    const label = screen.getByText("Connect AI apps");
    expect(label.className).toContain("truncate");
    expect(label).not.toHaveAttribute("data-has-tooltip");
  });

  it("shows the whole name in a tooltip when the sidebar cuts it", async () => {
    sizes(180, 100);
    render(<NavLabel label="Verbinde KI-Apps mit deinen Besprechungen" />);
    const label = screen.getByText("Verbinde KI-Apps mit deinen Besprechungen");
    expect(label).toHaveAttribute("data-has-tooltip");
    await act(async () => {
      fireEvent.mouseEnter(label);
    });
    await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent("Verbinde KI-Apps mit deinen Besprechungen"));
  });
});
