import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => ({ saved: undefined as unknown }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => disk.saved, set: async () => {} }),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  updateActionConfigs: vi.fn(() => Promise.resolve()),
  setCustomInstructions: vi.fn(() => Promise.resolve()),
}));

import rustSource from "../../src-tauri/src/commands/intelligence_commands.rs?raw";
import { useAIActionsStore, composeInstructions, OPINION_INSTRUCTION } from "./aiActionsStore";

describe("a new install", () => {
  it("detects questions, and leaves answering them to you", () => {
    expect(useAIActionsStore.getState().configs.globalDefaults).toMatchObject({
      questionDetection: true,
      autoTrigger: false,
    });
  });
});

describe("loadConfigs with saved settings", () => {
  beforeEach(() => {
    // The shape versions before Question Detection saved.
    disk.saved = {
      actions: {},
      globalDefaults: { autoTrigger: false, ragTopK: 9, temperature: 0.7, transcriptWindowSeconds: 120 },
    };
  });

  it("turns on a setting that didn't exist when they were saved", async () => {
    await useAIActionsStore.getState().loadConfigs();
    expect(useAIActionsStore.getState().configs.globalDefaults.questionDetection).toBe(true);
    expect(useAIActionsStore.getState().configs.globalDefaults).toMatchObject({
      gigaamSilenceMs: 1000, autoAnswerDelayMs: 1500,
    });
  });

  it("bounds invalid timings before syncing and keeps an explicit zero delay", async () => {
    disk.saved = { actions: {}, globalDefaults: { gigaamSilenceMs: -1, autoAnswerDelayMs: 0 } };
    await useAIActionsStore.getState().loadConfigs();
    expect(useAIActionsStore.getState().configs.globalDefaults).toMatchObject({
      gigaamSilenceMs: 100, autoAnswerDelayMs: 0,
    });
    disk.saved = { actions: {}, globalDefaults: { gigaamSilenceMs: null, autoAnswerDelayMs: 8000 } };
    await useAIActionsStore.getState().loadConfigs();
    expect(useAIActionsStore.getState().configs.globalDefaults).toMatchObject({
      gigaamSilenceMs: 1000, autoAnswerDelayMs: 3000,
    });
  });

  it("keeps what was saved", async () => {
    await useAIActionsStore.getState().loadConfigs();
    expect(useAIActionsStore.getState().configs.globalDefaults).toMatchObject({
      autoTrigger: false,
      ragTopK: 9,
      temperature: 0.7,
      transcriptWindowSeconds: 120,
    });
  });

  it("keeps Auto-Answer on when it was saved on", async () => {
    disk.saved = { actions: {}, globalDefaults: { autoTrigger: true } };
    await useAIActionsStore.getState().loadConfigs();
    expect(useAIActionsStore.getState().configs.globalDefaults.autoTrigger).toBe(true);
  });

  it("keeps Question Detection off when it was saved off", async () => {
    disk.saved = { actions: {}, globalDefaults: { questionDetection: false, autoTrigger: false } };
    await useAIActionsStore.getState().loadConfigs();
    expect(useAIActionsStore.getState().configs.globalDefaults.questionDetection).toBe(false);
  });
});

describe("the opinion preset", () => {
  it("asks for a section in the answer's language, with no English heading", () => {
    const text = composeInstructions({ opinion: "add" } as never, "");
    expect(text).toBe(OPINION_INSTRUCTION);
    expect(text).not.toContain("My Take");
    expect(text).toContain("same language as your answer");
  });

  it("is the same text as the backend's", () => {
    const m = rustSource.match(/const OPINION_INSTRUCTION: &str = "((?:[^"\\]|\\.)*)";/);
    expect(m).not.toBeNull();
    expect(m![1]).toBe(OPINION_INSTRUCTION);
  });
});
