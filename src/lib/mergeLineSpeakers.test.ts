import { describe, expect, it } from "vitest";
import { mergeLineSpeakers } from "./mergeLineSpeakers";
import type { TranscriptSegment } from "./types";

const line = (id: string, over: Partial<TranscriptSegment> = {}): TranscriptSegment => ({
  id,
  text: `text ${id}`,
  speaker: "Them",
  timestamp_ms: 1,
  is_final: true,
  confidence: 1,
  speaker_id: "them",
  speaker_tag: "S1",
  ...over,
});

describe("mergeLineSpeakers", () => {
  it("takes the speaker of each line and nothing else", () => {
    const current = [line("a", { edited_text: "my words", edited_at: "now" }), line("b")];
    const fresh = [line("a", { text: "other text", speaker_tag: "S2" }), line("b", { speaker_id: "speaker_3", speaker_tag: undefined })];
    const out = mergeLineSpeakers(current, fresh);
    expect(out[0]).toMatchObject({ text: "text a", edited_text: "my words", edited_at: "now", speaker_id: "them", speaker_tag: "S2" });
    expect(out[1]).toMatchObject({ text: "text b", speaker_id: "speaker_3" });
    expect("speaker_tag" in out[1]).toBe(false);
  });

  it("keeps the lines that did not change speaker as they are, and the array when none did", () => {
    const current = [line("a"), line("b")];
    expect(mergeLineSpeakers(current, [line("a"), line("b")])).toBe(current);
    const out = mergeLineSpeakers(current, [line("a"), line("b", { speaker_tag: "S2" })]);
    expect(out).not.toBe(current);
    expect(out[0]).toBe(current[0]);
  });

  it("neither adds nor drops lines", () => {
    const current = [line("a"), line("b")];
    const out = mergeLineSpeakers(current, [line("b", { speaker_tag: "S3" }), line("c")]);
    expect(out.map((l) => l.id)).toEqual(["a", "b"]);
    expect(out[1].speaker_tag).toBe("S3");
  });
});
