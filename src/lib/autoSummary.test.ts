import { describe, expect, it, vi } from "vitest";
import { hasConfiguredLlm, MIN_AUTO_SUMMARY_LINES, MIN_AUTO_SUMMARY_SECONDS, shouldAutoSummarize, spokenSegmentCount } from "./autoSummary";
import type { Meeting } from "./types";
import type { TranscriptSegment } from "./types";

const on = { autoSummary: true, hasLlm: true, spokenSegments: 12, hasSummary: false, aiPrivate: false, durationSeconds: 1800 };

describe("shouldAutoSummarize", () => {
  it("runs when the setting is on, a model is set up, something was said and no summary exists", () => {
    expect(shouldAutoSummarize(on)).toBe(true);
  });

  it.each([
    ["the setting is off", { autoSummary: false }],
    ["no model is configured", { hasLlm: false }],
    ["nothing was said", { spokenSegments: 0 }],
    ["only a few lines were said", { spokenSegments: MIN_AUTO_SUMMARY_LINES - 1 }],
    ["the meeting was very short", { durationSeconds: MIN_AUTO_SUMMARY_SECONDS - 1 }],
    ["a summary already exists", { hasSummary: true }],
    ["the meeting is kept out of AI", { aiPrivate: true }],
  ])("does not run when %s", (_name, change) => {
    expect(shouldAutoSummarize({ ...on, ...change })).toBe(false);
  });

  it("runs for a meeting just over the limits, and when the length or privacy is not known", () => {
    expect(shouldAutoSummarize({ ...on, spokenSegments: MIN_AUTO_SUMMARY_LINES, durationSeconds: MIN_AUTO_SUMMARY_SECONDS })).toBe(true);
    expect(shouldAutoSummarize({ autoSummary: true, hasLlm: true, spokenSegments: 12, hasSummary: false })).toBe(true);
    expect(shouldAutoSummarize({ ...on, durationSeconds: null })).toBe(true);
  });
});

describe("what counts as a transcript", () => {
  const seg = (text: string, is_final = true) => ({ id: text, text, speaker: "User", timestamp_ms: 0, is_final, confidence: 1 }) as TranscriptSegment;

  it("counts final lines with text only", () => {
    expect(spokenSegmentCount({ transcript: [seg("hi"), seg("   "), seg("interim", false), seg("bye")] })).toBe(2);
    expect(spokenSegmentCount({ transcript: [] })).toBe(0);
  });
});

describe("hasConfiguredLlm", () => {
  it("is a chosen model, or a subscription CLI that has its own default", () => {
    expect(hasConfiguredLlm({ llmProvider: "openai", llmModel: "gpt-4o" })).toBe(true);
    expect(hasConfiguredLlm({ llmProvider: "openai", llmModel: "" })).toBe(false);
    expect(hasConfiguredLlm({ llmProvider: "claude_cli", llmModel: "" })).toBe(true);
  });
});

describe("the automatic summary request", () => {
  it("runs in the background, so a question asked meanwhile is not refused", async () => {
    const generateAssist = vi.fn().mockRejectedValue(new Error("stop here"));
    vi.resetModules();
    vi.doMock("./ipc", () => ({ generateAssist, cancelGeneration: vi.fn() }));
    vi.doMock("./events", () => ({
      onStreamToken: async () => () => {},
      onStreamEnd: async () => () => {},
      onStreamError: async () => () => {},
    }));
    const { generateSummaryText: run } = await import("./autoSummary");
    const meeting = { id: "m1", transcript: [], speakers: [] } as unknown as Meeting;
    expect(await run(meeting, 1000)).toBeNull();
    expect(generateAssist).toHaveBeenCalledTimes(1);
    const [mode, , opts] = generateAssist.mock.calls[0];
    expect(mode).toBe("MeetingSummary");
    expect(opts).toMatchObject({ pastMeetingId: "m1", background: true });
    vi.doUnmock("./ipc");
    vi.doUnmock("./events");
  });
});

describe("the automatic summary's scenario prompt", () => {
  async function runWith(aiScenario: string | undefined) {
    const generateAssist = vi.fn().mockRejectedValue(new Error("stop here"));
    vi.resetModules();
    vi.doMock("./ipc", () => ({ generateAssist, cancelGeneration: vi.fn() }));
    vi.doMock("./events", () => ({
      onStreamToken: async () => () => {},
      onStreamEnd: async () => () => {},
      onStreamError: async () => () => {},
    }));
    vi.doMock("@tauri-apps/plugin-store", () => ({
      load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
    }));
    const { useScenarioStore } = await import("../stores/scenarioStore");
    useScenarioStore.setState({
      customScenarios: [{ id: "custom_1", name: "Board", summary_prompt: "Write a board memo." } as never],
      scenarioOverrides: {},
    });
    const { generateSummaryText: run } = await import("./autoSummary");
    const meeting = { id: "m1", transcript: [], speakers: [], ai_scenario: aiScenario } as unknown as Meeting;
    await run(meeting, 1000);
    vi.doUnmock("./ipc");
    vi.doUnmock("./events");
    vi.doUnmock("@tauri-apps/plugin-store");
    return generateAssist.mock.calls[0][2];
  }

  it("is the prompt of the scenario the meeting was held with", async () => {
    expect((await runWith("custom_1")).summaryPrompt).toBe("Write a board memo.");
  });

  it("is none for a deleted scenario, so the standard summary is written", async () => {
    expect((await runWith("custom_gone")).summaryPrompt).toBeUndefined();
    expect((await runWith(undefined)).summaryPrompt).toBeUndefined();
  });
});
