// Saved settings keep a copy of every built-in prompt. One nobody edited has to follow the app's
// current text, or a fixed prompt (the answer language, #306) never reaches people with saved settings.
import promptSource from "../../src-tauri/src/intelligence/prompt_templates.rs?raw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AllActionConfigs } from "../lib/types";

const disk = vi.hoisted(() => ({ saved: undefined as unknown }));
const sent = vi.hoisted(() => [] as AllActionConfigs[]);

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => disk.saved, set: async () => {}, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", () => ({
  updateActionConfigs: async (c: AllActionConfigs) => void sent.push(c),
  getActionConfigs: async () => Promise.reject(new Error("none")),
  setCustomInstructions: async () => {},
}));

import { useAIActionsStore } from "./aiActionsStore";

const defaults = structuredClone(useAIActionsStore.getState().configs);

/** A Rust string constant as the text it holds. */
function rustPrompt(name: string): string {
  const source = promptSource.replace(/\r\n/g, "\n");
  const literal = source.match(new RegExp(`pub const ${name}: &str = "((?:[^"\\\\]|\\\\[\\s\\S])*)";`))![1];
  return JSON.parse(`"${literal.replace(/\\\n\s*/g, "")}"`);
}

describe("built-in prompts", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it.each([
    ["Assist", "ASSIST_PROMPT"],
    ["WhatToSay", "WHAT_TO_SAY_PROMPT"],
    ["Shorten", "SHORTEN_PROMPT"],
    ["FollowUp", "FOLLOW_UP_PROMPT"],
    ["Recap", "RECAP_PROMPT"],
    ["AskQuestion", "ASK_QUESTION_PROMPT"],
  ])("%s is the same text as in the backend", (mode, constant) => {
    expect(defaults.actions[mode].systemPrompt).toBe(rustPrompt(constant));
  });

  it("gives a saved prompt nobody edited today's text, and keeps an edited one", async () => {
    const saved = structuredClone(defaults);
    for (const mode of ["Recap", "Assist"]) saved.actions[mode].systemPrompt = "saved long ago";
    saved.actions.Assist.isDefaultPrompt = false;
    saved.actions.custom_1 = { ...saved.actions.Recap, id: "custom_1", mode: "custom_1", isBuiltIn: false };
    disk.saved = saved;
    await useAIActionsStore.getState().loadConfigs();
    const { actions } = useAIActionsStore.getState().configs;
    expect(actions.Recap.systemPrompt).toBe(defaults.actions.Recap.systemPrompt);
    expect(actions.Assist.systemPrompt).toBe("saved long ago");
    expect(actions.custom_1.systemPrompt).toBe("saved long ago");
    expect(sent[sent.length - 1]?.actions.Recap.systemPrompt).toBe(defaults.actions.Recap.systemPrompt);
  });
});
