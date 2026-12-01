import { describe, it, expect } from "vitest";
import { effectiveSegments, effectiveText } from "./transcriptText";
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
