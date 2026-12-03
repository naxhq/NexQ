// The built-in action names on screen follow the interface language (checked with the pseudo-locale,
// which marks every catalog string), while a name the user typed is shown untouched.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async () => undefined,
    set: async () => {},
    save: async () => {},
    onKeyChange: async () => () => {},
  }),
}));
vi.mock("./ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ipc")>()),
  getActionConfigs: vi.fn(async () => {
    throw new Error("no backend in tests");
  }),
  updateActionConfigs: vi.fn(async () => {}),
  setCustomInstructions: vi.fn(async () => {}),
}));

import { pseudoize, setLanguage } from "../i18n";
import { ModeButtons } from "../overlay/ModeButtons";
import { SelectionBar } from "../overlay/SelectionBar";
import { ResponseProgress } from "../overlay/ResponseProgress";
import { AIActionsSettings } from "../settings/AIActionsSettings";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { useStreamStore } from "../stores/streamStore";
import type { ActionConfig } from "./types";

const base = useAIActionsStore.getState().configs;

/** The default actions, with one built-in renamed and one custom action added. */
function withRenamed(mode: string, name: string) {
  const actions: Record<string, ActionConfig> = { ...base.actions, [mode]: { ...base.actions[mode], name } };
  actions.Mine = { ...base.actions.Assist, id: "Mine", mode: "Mine", name: "Mine", isBuiltIn: false };
  useAIActionsStore.setState({ isLoaded: true, configs: { ...base, actions } });
}

beforeEach(() => {
  withRenamed("Recap", "Wrap up");
});

afterEach(async () => {
  cleanup();
  useStreamStore.getState().resetForMeeting();
  useAIActionsStore.setState({ configs: base });
  await setLanguage("en");
});

const names = (container: HTMLElement) => Array.from(container.querySelectorAll("button span")).map((s) => s.textContent);

describe("the assistant's action buttons", () => {
  it("read as before in English", () => {
    const { container } = render(<ModeButtons />);
    expect(names(container)).toEqual(expect.arrayContaining(["Assist", "Say", "Short", "F/U", "Wrap up", "Ask", "Mine"]));
  });

  it("show the built-in names from the catalog and a renamed or custom one as typed", async () => {
    await setLanguage("en-XA");
    const { container } = render(<ModeButtons />);
    const shown = names(container);
    for (const name of ["Assist", "Say", "Short", "F/U", "Ask"]) expect(shown).toContain(pseudoize(name));
    expect(shown).toContain("Wrap up");
    expect(shown).toContain("Mine");
    expect(shown).not.toContain("Say");
  });

  it("follow a change of language while they are on screen", async () => {
    const { container } = render(<ModeButtons />);
    expect(names(container)).toContain("Say");
    await act(() => setLanguage("en-XA"));
    expect(names(container)).toContain(pseudoize("Say"));
  });
});

describe("the transcript's selection bar", () => {
  it("shows the built-in names from the catalog", async () => {
    await setLanguage("en-XA");
    const { container } = render(<SelectionBar count={2} />);
    const shown = names(container);
    for (const name of ["Assist", "Say", "F/U"]) expect(shown).toContain(pseudoize(name));
  });
});

describe("the progress line of a running answer", () => {
  it("names a built-in from the catalog and a renamed one as typed", async () => {
    await setLanguage("en-XA");
    useStreamStore.getState().setPending("WhatToSay", "r1");
    const first = render(<ResponseProgress />);
    expect(screen.getByText(pseudoize("Say"))).toBeTruthy();
    first.unmount();
    useStreamStore.getState().resetForMeeting();
    useStreamStore.getState().setPending("Recap", "r2");
    render(<ResponseProgress />);
    expect(screen.getByText("Wrap up")).toBeTruthy();
  });
});

describe("Settings > AI Actions", () => {
  it("lists the built-ins translated, a renamed one and a custom one as typed", async () => {
    await setLanguage("en-XA");
    render(<AIActionsSettings />);
    await screen.findByText(pseudoize("Say"));
    for (const name of ["Assist", "F/U", "Ask"]) expect(screen.getByText(pseudoize(name))).toBeTruthy();
    expect(screen.getByText("Wrap up")).toBeTruthy();
    expect(screen.getAllByText("Mine").length).toBeGreaterThan(0);
    expect(screen.queryByText("Say")).toBeNull();
  });
});
