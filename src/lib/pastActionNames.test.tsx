import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

import i18n, { setLanguage } from "../i18n";
import { CallLogEntry } from "../calllog/CallLogEntry";
import { ResponseHistoryList } from "../overlay/ResponseHistoryList";
import { AIInteractionLog } from "../launcher/meeting-details/AIInteractionLog";
import { useAIActionsStore } from "../stores/aiActionsStore";
import { pastActionName } from "./actionNames";
import type { ActionConfig, AIInteraction, AIResponse, LogEntry } from "./types";

const CUSTOM = "custom_1735000000000";

function custom(name: string): ActionConfig {
  const base = useAIActionsStore.getState().configs.actions.Assist;
  return { ...base, id: CUSTOM, name, mode: CUSTOM, isBuiltIn: false };
}

function setActions(withCustom: boolean) {
  const { configs } = useAIActionsStore.getState();
  const { [CUSTOM]: _gone, ...rest } = configs.actions;
  useAIActionsStore.setState({
    configs: { ...configs, actions: withCustom ? { ...rest, [CUSTOM]: custom("Board prep") } : rest },
  });
}

const t = i18n.t.bind(i18n);

describe("the name of a past answer's action", () => {
  beforeEach(() => setActions(true));
  afterEach(async () => {
    cleanup();
    await setLanguage("en");
  });

  it("is the catalog's name for a built-in mode and the action's own name for a custom one", async () => {
    const { actions } = useAIActionsStore.getState().configs;
    expect(pastActionName(actions, "WhatToSay", t)).toBe("Say");
    expect(pastActionName(actions, CUSTOM, t)).toBe("Board prep");
    await setLanguage("de");
    expect(pastActionName(actions, "Recap", t)).toBe(t("common:actionNames.Recap"));
    expect(pastActionName(actions, CUSTOM, t)).toBe("Board prep");
  });

  it("is a plain 'Custom action', never the raw key or nothing, once the custom action is deleted", async () => {
    setActions(false);
    const { actions } = useAIActionsStore.getState().configs;
    expect(pastActionName(actions, CUSTOM, t)).toBe("Custom action");
    await setLanguage("de");
    expect(pastActionName(actions, CUSTOM, t)).toBe("Benutzerdefinierte Aktion");
    await setLanguage("ja");
    expect(pastActionName(actions, CUSTOM, t)).toBe("カスタムアクション");
  });

  it("shows on the call log row", async () => {
    const entry = { id: "e1", timestamp: 1, mode: CUSTOM, provider: "openai", model: "gpt", status: "complete" } as unknown as LogEntry;
    const { unmount } = render(<CallLogEntry entry={entry} isSelected={false} />);
    expect(screen.getAllByText("Board prep").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain("custom_");
    expect(document.body.textContent).not.toContain("mode.");
    unmount();

    setActions(false);
    await setLanguage("de");
    render(<CallLogEntry entry={entry} isSelected={false} />);
    expect(screen.getAllByText("Benutzerdefinierte Aktion").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain("custom_");
  });

  it("shows in the overlay's answer history and the meeting's AI log", () => {
    const response = {
      id: "r1", content: "Answer text", mode: CUSTOM, timestamp: 1, pinned: false, model: "m", provider: "p", latency_ms: 10,
    } as unknown as AIResponse;
    const { unmount } = render(
      <ResponseHistoryList responses={[response]} pinnedIds={new Set()} selectedId={null} meetingStart={null} onSelect={() => {}} onClose={() => {}} />,
    );
    expect(screen.getByText("Board prep")).toBeInTheDocument();
    unmount();

    setActions(false);
    const interaction = {
      id: "i1", mode: CUSTOM, question_context: "Why?", response: "Because", latency_ms: 5, provider: "p", model: "m", timestamp: 1,
    } as unknown as AIInteraction;
    render(<AIInteractionLog interactions={[interaction]} expandedId={null} onToggle={() => {}} />);
    expect(screen.getByText("Custom action")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("custom_");
  });
});
