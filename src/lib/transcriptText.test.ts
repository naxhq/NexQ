import { describe, it, expect } from "vitest";
import { effectiveSegments, effectiveSpeaker, effectiveText, isEdited } from "./transcriptText";
import { exportToMarkdown } from "./export";
import { titleTranscript } from "./meetingTitles";
import type { Meeting, TranscriptSegment } from "./types";

const seg = (id: string, text: string, speaker: TranscriptSegment["speaker"] = "Them", ms = 0): TranscriptSegment => ({
  id,
  text,
  speaker,
  timestamp_ms: ms,
  is_final: true,
  confidence: 1,
});

describe("transcript text accessor", () => {
  it("reads a saved line as its text, and keeps every line in order", () => {
    const lines = [seg("a", "Hello there"), seg("b", "General", "User", 1000)];
    expect(effectiveText(lines[0])).toBe("Hello there");
    expect(effectiveSegments(lines).map((s) => s.id)).toEqual(["a", "b"]);
    expect(effectiveSegments(lines)).not.toBe(lines);
  });

  it("is what exports and title prompts read", () => {
    const meeting = {
      id: "m",
      title: "T",
      start_time: "2026-01-01T00:00:00Z",
      end_time: null,
      duration_seconds: 60,
      summary: null,
      transcript: [seg("a", "The budget is fifty")],
      ai_interactions: [],
      speakers: [],
      action_items: [],
      bookmarks: [],
      topic_sections: [],
    } as unknown as Meeting;
    expect(exportToMarkdown(meeting)).toContain("The budget is fifty");
    expect(titleTranscript(meeting.transcript)).toContain("The budget is fifty");
  });
});

describe("transcript text accessor with edits", () => {
  it("reads an edited line as its edit, and the original is untouched", () => {
    const line = { ...seg("a", "teh budget"), edited_text: "the budget" };
    expect(effectiveText(line)).toBe("the budget");
    expect(line.text).toBe("teh budget");
    expect(isEdited(line)).toBe(true);
    expect(isEdited(seg("b", "fine"))).toBe(false);
  });

  it("an edit to nothing reads as nothing, not as the original", () => {
    expect(effectiveText({ ...seg("a", "words"), edited_text: "" })).toBe("");
  });

  it("leaves hidden lines out and keeps the order of the rest", () => {
    const lines = [seg("a", "one"), { ...seg("b", "two"), hidden: true }, seg("c", "three")];
    expect(effectiveSegments(lines).map((s) => s.id)).toEqual(["a", "c"]);
  });

  it("reads the edited speaker instead of the speaker", () => {
    expect(effectiveSpeaker({ speaker: "Them", edited_speaker: "Erin" })).toBe("Erin");
    expect(effectiveSpeaker({ speaker: "Them", edited_speaker: null })).toBe("Them");
  });

  it("is what exports and prompts read: a hidden line is not exported, an edit is", () => {
    const meeting = {
      id: "m",
      title: "T",
      start_time: "2026-01-01T00:00:00Z",
      end_time: null,
      duration_seconds: 60,
      summary: null,
      transcript: [{ ...seg("a", "teh budget"), edited_text: "The budget is fifty" }, { ...seg("b", "private aside", "User", 1000), hidden: true }],
      ai_interactions: [],
      speakers: [],
      action_items: [],
      bookmarks: [],
      topic_sections: [],
    } as unknown as Meeting;
    const md = exportToMarkdown(meeting);
    expect(md).toContain("The budget is fifty");
    expect(md).not.toContain("teh budget");
    expect(md).not.toContain("private aside");
    expect(titleTranscript(meeting.transcript)).not.toContain("private aside");
  });
});
