import { describe, expect, it } from "vitest";
import { mergeConsecutiveSegments } from "./mergeSegments";
import type { TranscriptSegment } from "./types";

function seg(id: string, ts: number, extra: Partial<TranscriptSegment> = {}): TranscriptSegment {
  return { id, text: id, speaker: "Them", speaker_id: "them", timestamp_ms: ts, is_final: true, confidence: 1, ...extra };
}

describe("mergeConsecutiveSegments", () => {
  it("merges close lines of one person only", () => {
    const merged = mergeConsecutiveSegments([
      seg("a", 0, { speaker_tag: "S1" }),
      seg("b", 1_000, { speaker_tag: "S1" }),
      seg("c", 2_000, { speaker_tag: "S2" }),
    ]);
    expect(merged.map((m) => m.originalIds)).toEqual([["a", "b"], ["c"]]);
  });

  it("leaves a line that is still growing on its own", () => {
    const merged = mergeConsecutiveSegments([seg("a", 0), seg("b", 1_000, { pending_text: "b and" })]);
    expect(merged.map((m) => m.originalIds)).toEqual([["a"], ["b"]]);
    expect(merged[1].pending_text).toBe("b and");
  });

  describe("with edits", () => {
    it("reads each row as its edited text and keeps the original beside it", () => {
      const [row] = mergeConsecutiveSegments([seg("a", 0, { text: "teh plan", edited_text: "the plan" }), seg("b", 1_000, { text: "is set" })]);
      expect(row.text).toBe("the plan is set");
      expect(row.originalText).toBe("teh plan is set");
      expect(row.edited).toBe(true);
      expect(row.removed).toBe(false);
    });

    it("leaves a hidden line as a row of its own, removed, between the lines around it", () => {
      const merged = mergeConsecutiveSegments([seg("a", 0), seg("b", 1_000, { hidden: true }), seg("c", 2_000)]);
      expect(merged.map((m) => [m.originalIds, m.removed])).toEqual([[["a"], false], [["b"], true], [["c"], false]]);
      expect(merged[1].originalText).toBe("b");
    });

    it("joins lines emptied by an edit into the line that took their words, and counts it as removed only when nothing is left", () => {
      const [row] = mergeConsecutiveSegments([seg("a", 0, { text: "so", edited_text: "so we agreed" }), seg("b", 1_000, { text: "we agreed", edited_text: "" })]);
      expect(row.text).toBe("so we agreed");
      expect(row.originalIds).toEqual(["a", "b"]);
      expect(row.removed).toBe(false);
      const [gone] = mergeConsecutiveSegments([seg("a", 0, { edited_text: "" })]);
      expect(gone.removed).toBe(true);
    });

    it("keeps a line with an edited speaker apart from its neighbours", () => {
      const merged = mergeConsecutiveSegments([seg("a", 0), seg("b", 1_000, { edited_speaker: "Erin" }), seg("c", 2_000, { edited_speaker: "Erin" })]);
      expect(merged.map((m) => m.originalIds)).toEqual([["a"], ["b", "c"]]);
    });
  });
});

describe("lines given to another person", () => {
  it("merge with that person's lines, not with the person they were saved under", () => {
    const merged = mergeConsecutiveSegments([
      seg("a", 0, { speaker_tag: "S1" }),
      seg("b", 1_000, { speaker_tag: "S1", edited_speaker_key: "them:S2" }),
      seg("c", 2_000, { speaker_tag: "S2" }),
    ]);
    expect(merged.map((m) => m.originalIds)).toEqual([["a"], ["b", "c"]]);
    expect(merged[1].moved).toBe(true);
    expect(merged[0].moved).toBe(false);
    // a line moved is not an edit of its text
    expect(merged[1].edited).toBe(false);
  });

  it("read as they were saved while the original is shown", () => {
    const merged = mergeConsecutiveSegments(
      [seg("a", 0, { speaker_tag: "S1" }), seg("b", 1_000, { speaker_tag: "S1", edited_speaker_key: "them:S2" })],
      { original: true },
    );
    expect(merged.map((m) => m.originalIds)).toEqual([["a", "b"]]);
  });
});
