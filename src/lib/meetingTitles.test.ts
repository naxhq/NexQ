import { describe, expect, it } from "vitest";
import {
  FIRST_TITLE_MS,
  MAX_TITLE_INPUT_CHARS,
  MIN_TITLE_WORDS,
  REFRESH_TITLE_MS,
  countSpeechWords,
  finalTitleInput,
  nextLiveTitleStep,
  stageAfter,
  titleTranscript,
} from "./meetingTitles";
import type { TranscriptSegment } from "./types";

const seg = (id: string, speaker: TranscriptSegment["speaker"], text: string, is_final = true): TranscriptSegment => ({
  id,
  speaker,
  text,
  timestamp_ms: 0,
  is_final,
  confidence: 1,
});

const base = { enabled: true, hasLlm: true, words: 200, stage: 0 as const };

describe("when a live title is asked for", () => {
  it("waits for 3 minutes, asks once, then refreshes once at 10 minutes", () => {
    expect(nextLiveTitleStep({ ...base, elapsedMs: FIRST_TITLE_MS - 1 })).toBeNull();
    expect(nextLiveTitleStep({ ...base, elapsedMs: FIRST_TITLE_MS })).toBe("first");
    expect(nextLiveTitleStep({ ...base, elapsedMs: REFRESH_TITLE_MS - 1, stage: 1 })).toBeNull();
    expect(nextLiveTitleStep({ ...base, elapsedMs: REFRESH_TITLE_MS, stage: 1 })).toBe("refresh");
    expect(nextLiveTitleStep({ ...base, elapsedMs: REFRESH_TITLE_MS * 3, stage: 2 })).toBeNull();
    expect(stageAfter("first")).toBe(1);
    expect(stageAfter("refresh")).toBe(2);
  });

  it("a meeting that missed the first title goes straight to the refresh", () => {
    expect(nextLiveTitleStep({ ...base, elapsedMs: REFRESH_TITLE_MS + 5000 })).toBe("refresh");
  });

  it("asks nothing when off, without a model, or with too little said", () => {
    const at = { elapsedMs: FIRST_TITLE_MS + 1000 };
    expect(nextLiveTitleStep({ ...base, ...at, enabled: false })).toBeNull();
    expect(nextLiveTitleStep({ ...base, ...at, hasLlm: false })).toBeNull();
    expect(nextLiveTitleStep({ ...base, ...at, words: MIN_TITLE_WORDS - 1 })).toBeNull();
    expect(nextLiveTitleStep({ ...base, ...at, words: MIN_TITLE_WORDS })).toBe("first");
  });
});

describe("what the model reads", () => {
  it("counts words, two CJK characters as one", () => {
    expect(countSpeechWords("hello there, world")).toBe(3);
    expect(countSpeechWords("会议开始了")).toBe(2);
    expect(countSpeechWords("")).toBe(0);
  });

  it("labels final lines You / Them and leaves out interim and empty ones", () => {
    const text = titleTranscript([
      seg("1", "User", "  Let us plan Q4  "),
      seg("2", "Them", "Agreed"),
      seg("3", "Them", "still talking", false),
      seg("4", "User", "   "),
    ]);
    expect(text).toBe("You: Let us plan Q4\nThem: Agreed");
  });

  it("cuts a very long transcript to a sendable size, keeping both ends", () => {
    const segs = Array.from({ length: 6000 }, (_, i) => seg(String(i), "Them", `line number ${i} with some words`));
    const text = titleTranscript(segs);
    expect(text.length).toBeLessThanOrEqual(MAX_TITLE_INPUT_CHARS + 10);
    expect(text.startsWith("Them: line number 0 ")).toBe(true);
    expect(text.endsWith("line number 5999 with some words")).toBe(true);
    expect(text).toContain("[...]");
  });

  it("makes the final title from the summary when there is one, else from the transcript", () => {
    const transcript = [seg("1", "User", "We chose the new vendor")];
    expect(finalTitleInput({ summary: "<think>x</think>Overview: vendor choice", transcript })).toEqual({ kind: "summary", text: "Overview: vendor choice" });
    expect(finalTitleInput({ summary: null, transcript })).toEqual({ kind: "transcript", text: "You: We chose the new vendor" });
    expect(finalTitleInput({ summary: "<think>only thoughts</think>", transcript })?.kind).toBe("transcript");
    expect(finalTitleInput({ summary: "  ", transcript: [] })).toBeNull();
  });
});
