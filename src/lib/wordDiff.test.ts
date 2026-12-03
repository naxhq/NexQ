import { describe, it, expect } from "vitest";
import { alignByTime, compareVersions, diffWords, formatDifferHeader, percentDiffer, type TimedLine } from "./wordDiff";

const line = (id: string, text: string, ms: number, speaker = "Them"): TimedLine => ({ id, text, timestamp_ms: ms, speaker, speaker_tag: null });
const kinds = (marked: { kind: string }[]) => marked.map((w) => w.kind);

describe("diffWords", () => {
  it("finds nothing in two equal texts", () => {
    const d = diffWords("we ship on Friday", "we ship on Friday");
    expect(d.differ).toBe(0);
    expect(kinds(d.left)).toEqual(["same", "same", "same", "same"]);
  });

  it("marks a replaced word on both sides as a change and counts it once", () => {
    const d = diffWords("the budget is teh same", "the budget is the same");
    expect(d.differ).toBe(1);
    expect(d.left.map((w) => w.kind)).toEqual(["same", "same", "same", "change", "same"]);
    expect(d.right.map((w) => w.kind)).toEqual(["same", "same", "same", "change", "same"]);
  });

  it("marks words only one side has as removed or added", () => {
    const removed = diffWords("we really ship on Friday", "we ship on Friday");
    expect(kinds(removed.left)).toEqual(["same", "remove", "same", "same", "same"]);
    expect(removed.differ).toBe(1);
    const added = diffWords("we ship Friday", "we ship on Friday");
    expect(kinds(added.right)).toEqual(["same", "same", "add", "same"]);
  });

  it("counts a replaced stretch by its longer side", () => {
    const d = diffWords("send it to Dana right now", "send it to the finance team tomorrow morning");
    // "Dana right now" (3) became "the finance team tomorrow morning" (5)
    expect(d.differ).toBe(5);
    expect(kinds(d.left).filter((k) => k === "change")).toHaveLength(3);
    expect(kinds(d.right).filter((k) => k === "change")).toHaveLength(5);
  });

  it("keeps the longest common run when words move apart", () => {
    const d = diffWords("a b c d e", "a x c y e");
    expect(d.differ).toBe(2);
    expect(d.left.map((w) => w.kind)).toEqual(["same", "change", "same", "change", "same"]);
  });

  it("is strict by default and loose on request: capitals and punctuation", () => {
    expect(diffWords("Hello, world.", "hello world").differ).toBe(2);
    expect(diffWords("Hello, world.", "hello world", { loose: true }).differ).toBe(0);
  });

  it("handles empty texts", () => {
    expect(diffWords("", "").differ).toBe(0);
    const d = diffWords("", "all new words");
    expect(d.differ).toBe(3);
    expect(kinds(d.right)).toEqual(["add", "add", "add"]);
    expect(diffWords("gone words", "").left.every((w) => w.kind === "remove")).toBe(true);
  });

  it("copes with long texts without building an enormous matrix", () => {
    const a = Array.from({ length: 5000 }, (_, i) => `a${i}`).join(" ");
    const b = Array.from({ length: 5000 }, (_, i) => `b${i}`).join(" ");
    const d = diffWords(a, b);
    expect(d.differ).toBe(5000);
  });
});

describe("the numbers of the header", () => {
  it("is a percent of the longer text, to one decimal", () => {
    expect(percentDiffer(312, 7600, 7500)).toBe(4.1);
    expect(percentDiffer(0, 0, 0)).toBe(0);
    expect(percentDiffer(5, 0, 10)).toBe(50);
  });

  it("says it the way the design asks", () => {
    expect(formatDifferHeader(312, 4.1)).toBe("312 words differ (4.1%)");
    expect(formatDifferHeader(1, 0.3)).toBe("1 word differs (0.3%)");
    expect(formatDifferHeader(1234, 12)).toBe("1,234 words differ (12.0%)");
    expect(formatDifferHeader(0, 0)).toBe("No words differ");
  });
});

describe("alignByTime", () => {
  it("puts the lines of the other version in the stretch where they were said", () => {
    const left = [line("a1", "one", 0), line("a2", "two", 10_000), line("a3", "three", 20_000)];
    const right = [line("b1", "uno", 500), line("b2", "dos a", 9_000), line("b3", "dos b", 11_000), line("b4", "tres", 21_000)];
    const rows = alignByTime(left, right);
    expect(rows.map((r) => [r.left.map((l) => l.id), r.right.map((l) => l.id)])).toEqual([
      [["a1"], ["b1", "b2"]],
      [["a2"], ["b3"]],
      [["a3"], ["b4"]],
    ]);
  });

  it("gives lines before the first line, and lines of an empty side, rows of their own", () => {
    const rows = alignByTime([line("a1", "late", 5_000)], [line("b1", "early", 1_000), line("b2", "with it", 5_100)]);
    expect(rows.map((r) => [r.left.length, r.right.length])).toEqual([
      [0, 1],
      [1, 1],
    ]);
    expect(alignByTime([], [line("b1", "x", 0), line("b2", "y", 1)])).toHaveLength(2);
    expect(alignByTime([line("a", "x", 0)], [])[0].right).toEqual([]);
  });

  it("does not depend on the order the lines arrive in", () => {
    const left = [line("a2", "two", 10_000), line("a1", "one", 0)];
    const right = [line("b2", "dos", 10_500), line("b1", "uno", 100)];
    expect(alignByTime(left, right).map((r) => r.left[0].id)).toEqual(["a1", "a2"]);
  });
});

describe("compareVersions", () => {
  it("counts the words that differ across all the rows and says it in the header", () => {
    const left = [line("a1", "so let us start the review", 0), line("a2", "the budget is teh same", 10_000)];
    const right = [line("b1", "so let's start the review", 200), line("b2", "the budget is the same", 10_100)];
    const c = compareVersions(left, right);
    expect(c.rows).toHaveLength(2);
    // "us" -> "let's"? "let us" (2 words) became "let's" (1): the longer side counts, plus "teh" -> "the"
    expect(c.differ).toBe(3);
    expect(c.leftWords).toBe(11);
    expect(c.rightWords).toBe(10);
    expect(c.percent).toBe(27.3);
    expect(c.header).toBe("3 words differ (27.3%)");
  });

  it("is zero for two equal transcripts, even when they are cut into lines differently", () => {
    const left = [line("a1", "hello there everyone", 0)];
    const right = [line("b1", "Hello there", 0), line("b2", "everyone.", 900)];
    const c = compareVersions(left, right);
    expect(c.differ).toBe(0);
    expect(c.header).toBe("No words differ");
  });
});
