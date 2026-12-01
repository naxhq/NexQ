import { describe, expect, it } from "vitest";
import { hasConfiguredLlm, shouldAutoSummarize, spokenSegmentCount } from "./autoSummary";
import type { TranscriptSegment } from "./types";

const on = { autoSummary: true, hasLlm: true, spokenSegments: 3, hasSummary: false };

describe("shouldAutoSummarize", () => {
  it("runs when the setting is on, a model is set up, something was said and no summary exists", () => {
    expect(shouldAutoSummarize(on)).toBe(true);
  });

  it.each([
    ["the setting is off", { autoSummary: false }],
    ["no model is configured", { hasLlm: false }],
    ["nothing was said", { spokenSegments: 0 }],
    ["a summary already exists", { hasSummary: true }],
  ])("does not run when %s", (_name, change) => {
    expect(shouldAutoSummarize({ ...on, ...change })).toBe(false);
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
