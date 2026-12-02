import { describe, expect, it } from "vitest";
import { withChapters } from "./chapterDividers";
import type { TranscriptSegment } from "../lib/types";

const seg = (id: string, timestamp_ms: number): TranscriptSegment => ({
  id, text: id, speaker: "Them", timestamp_ms, is_final: true, confidence: 1,
});

describe("withChapters", () => {
  it("returns only the lines when there are no chapters (live notes off)", () => {
    const items = withChapters([seg("a", 0), seg("b", 1000)], [], null);
    expect(items.map((i) => i.kind)).toEqual(["line", "line"]);
  });

  it("puts a divider before the first line at or after the chapter start", () => {
    const items = withChapters(
      [seg("a", 0), seg("b", 30_000), seg("c", 70_000)],
      [{ id: "t1", title: "Budget", start_ms: 60_000 }],
      null,
    );
    expect(items.map((i) => (i.kind === "chapter" ? `# ${i.section.title}` : i.segment.id))).toEqual(["a", "b", "# Budget", "c"]);
  });

  it("reads epoch stamps against the meeting start", () => {
    const start = 1_800_000_000_000;
    const items = withChapters(
      [seg("a", start + 1_000), seg("b", start + 65_000)],
      [{ id: "t1", title: "Budget", start_ms: 60_000 }],
      start,
    );
    expect(items.map((i) => i.kind)).toEqual(["line", "chapter", "line"]);
  });

  it("a chapter newer than every line goes last", () => {
    const items = withChapters([seg("a", 0)], [{ id: "t1", title: "New", start_ms: 90_000 }], null);
    expect(items.map((i) => i.kind)).toEqual(["line", "chapter"]);
  });
});
