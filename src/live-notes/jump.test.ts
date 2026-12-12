import { describe, expect, it } from "vitest";
import { segmentAt } from "./jump";
import type { TranscriptSegment } from "../lib/types";

const START = 1_700_000_000_000;
const seg = (id: string, timestamp_ms: number): TranscriptSegment => ({
  id, text: id, speaker: "Them", speaker_id: "them", timestamp_ms, is_final: true, confidence: 1,
});

describe("segmentAt", () => {
  it("finds the line at a meeting time for relative stamps (whisper-1)", () => {
    const segs = [seg("a", 0), seg("b", 5000), seg("c", 12000)];
    expect(segmentAt(segs, 6000, START)?.id).toBe("b");
    expect(segmentAt(segs, 12000, START)?.id).toBe("c");
    expect(segmentAt(segs, 100, START)?.id).toBe("a");
  });

  it("finds the same line for epoch stamps", () => {
    const segs = [seg("a", START), seg("b", START + 5000), seg("c", START + 12000)];
    expect(segmentAt(segs, 6000, START)?.id).toBe("b");
    expect(segmentAt(segs, 12000, START)?.id).toBe("c");
  });

  it("works without a start time", () => {
    const segs = [seg("a", START), seg("b", START + 5000)];
    expect(segmentAt(segs, 5000, null)?.id).toBe("b");
    expect(segmentAt([seg("a", 0), seg("b", 5000)], 5000, null)?.id).toBe("b");
  });

  it("returns the first line after the time when none is before it", () => {
    expect(segmentAt([seg("a", 5000)], 1000, START)?.id).toBe("a");
    expect(segmentAt([], 1000, START)).toBeNull();
  });
});
