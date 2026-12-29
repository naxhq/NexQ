import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_SELECTED_CHARS,
  MAX_SELECTED_LINES,
  askAboutSelection,
  bubbleIds,
  isPickable,
  pickBubble,
  refusedMessage,
  revealSelection,
  selectedBubbleCount,
  selectedLinesLabel,
  sendableIds,
  transcriptBubbles,
} from "./transcriptSelection";
import * as autoAnswer from "./autoAnswer";
import { useTranscriptStore } from "../stores/transcriptStore";
import { useToastStore } from "../stores/toastStore";
import type { TranscriptSegment } from "./types";

const seg = (id: string, text: string, t: number, extra: Partial<TranscriptSegment> = {}): TranscriptSegment => ({
  id, text, speaker: "Them", speaker_id: "them", timestamp_ms: t, is_final: true, confidence: 1, ...extra,
});
const line = (n: number) => seg(`s${n}`, `line ${n}`, n * 10_000);

describe("bubbles", () => {
  it("does not render or select a covered line's hidden removal", () => {
    const all = [seg("owner", "መጀመሪያ ቀጣይ", 1000), seg("covered", "", 3500, { hidden: true, turn: "removed" })];
    expect(transcriptBubbles(all, []).map(bubbleIds)).toEqual([["owner"]]);
    expect(isPickable(all[1])).toBe(false);
  });
  it("merges neighbours of one speaker, but never across the edge of the picked lines", () => {
    const all = [seg("a", "One", 1000), seg("b", "Two", 2000), seg("c", "Three", 3000)];
    expect(transcriptBubbles(all, []).map(bubbleIds)).toEqual([["a", "b", "c"]]);
    expect(transcriptBubbles(all, ["a", "b"]).map(bubbleIds)).toEqual([["a", "b"], ["c"]]);
  });

  it("keeps interim lines last and on their own", () => {
    const all = [seg("a", "One", 1000), seg("i", "Hal", 1500, { is_final: false }), seg("b", "Two", 2000)];
    expect(transcriptBubbles(all, []).map((b) => b.id)).toEqual(["a", "i"]);
  });

  it("counts picked bubbles as the user sees them, not lines", () => {
    const all = [seg("a", "One", 1000), seg("b", "Two", 2000), seg("c", "Far", 60_000)];
    expect(selectedBubbleCount(all, ["a", "b", "c"])).toBe(2);
    expect(selectedBubbleCount(all, [])).toBe(0);
    expect(selectedLinesLabel(1)).toBe("1 selected line");
    expect(selectedLinesLabel(3)).toBe("3 selected lines");
  });

  it("a line is pickable when it is final and not growing", () => {
    expect(isPickable(seg("a", "x", 0))).toBe(true);
    expect(isPickable(seg("a", "x", 0, { is_final: false }))).toBe(false);
    expect(isPickable(seg("a", "x", 0, { pending_text: "x more" }))).toBe(false);
    expect(isPickable(seg("a", " ", 0))).toBe(false);
  });
});

describe("pickBubble", () => {
  const all = [line(0), line(1), line(2), line(3)];
  const bubbles = transcriptBubbles(all, []);
  const pick = (kind: Parameters<typeof pickBubble>[0]["kind"], target: number, selected: string[] = [], anchor: string | null = null) =>
    pickBubble({ segments: all, bubbles, target: bubbles[target], selected, anchor, kind });

  it("toggles one bubble in and out and moves the anchor", () => {
    const on = pick("toggle", 1);
    expect(on).toEqual({ ids: ["s1"], anchor: "s1", refused: null });
    expect(pick("toggle", 1, on.ids, on.anchor).ids).toEqual([]);
  });

  it("a range runs from the anchor to the target, either way, and replaces the selection", () => {
    expect(pick("range", 3, ["s0"], "s0").ids).toEqual(["s0", "s1", "s2", "s3"]);
    expect(pick("range", 0, ["s3"], "s3").ids).toEqual(["s0", "s1", "s2", "s3"]);
    expect(pick("range", 1, ["s0", "s3"], "s0").ids).toEqual(["s0", "s1"]);
    // no anchor yet: it is the bubble itself
    expect(pick("range", 2)).toMatchObject({ ids: ["s2"], anchor: "s2" });
  });

  it("an added range keeps what was picked", () => {
    expect(pick("add-range", 3, ["s0"], "s2").ids).toEqual(["s0", "s2", "s3"]);
  });

  it("never picks a line that is still being transcribed", () => {
    const withInterim = [line(0), seg("i", "hal", 9000, { is_final: false })];
    const b = transcriptBubbles(withInterim, []);
    const r = pickBubble({ segments: withInterim, bubbles: b, target: b[1], selected: [], anchor: null, kind: "toggle" });
    expect(r.ids).toEqual([]);
  });

  it("stops at the line cap and leaves the selection as it was", () => {
    const lots = Array.from({ length: MAX_SELECTED_LINES + 1 }, (_, i) => line(i));
    const b = transcriptBubbles(lots, []);
    const first = lots.slice(0, MAX_SELECTED_LINES).map((s) => s.id);
    const full = pickBubble({ segments: lots, bubbles: b, target: b[MAX_SELECTED_LINES - 1], selected: [], anchor: "s0", kind: "range" });
    expect(full.ids).toEqual(first);
    const over = pickBubble({ segments: lots, bubbles: b, target: b[MAX_SELECTED_LINES], selected: first, anchor: "s0", kind: "toggle" });
    expect(over).toEqual({ ids: first, anchor: "s0", refused: "lines" });
    expect(refusedMessage("lines")).toContain(String(MAX_SELECTED_LINES));
  });

  it("stops at the text cap, but lets one long line stand alone", () => {
    const long = seg("a", "x".repeat(MAX_SELECTED_CHARS + 500), 0);
    const mid = seg("b", "y".repeat(MAX_SELECTED_CHARS / 2), 10_000);
    const mid2 = seg("c", "z".repeat(MAX_SELECTED_CHARS / 2 + 1), 20_000);
    const segs = [long, mid, mid2];
    const b = transcriptBubbles(segs, []);
    const alone = pickBubble({ segments: segs, bubbles: b, target: b[0], selected: [], anchor: null, kind: "toggle" });
    expect(alone.refused).toBeNull();
    const more = pickBubble({ segments: segs, bubbles: b, target: b[1], selected: ["a"], anchor: "a", kind: "toggle" });
    expect(more.refused).toBe("chars");
    const two = pickBubble({ segments: segs, bubbles: b, target: b[2], selected: ["b"], anchor: "b", kind: "toggle" });
    expect(two.refused).toBe("chars");
  });
});

describe("asking about the picked lines", () => {
  let run: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    run = vi.spyOn(autoAnswer, "runYourAction").mockResolvedValue();
    useTranscriptStore.getState().clearSegments();
    useToastStore.setState({ toasts: [] });
    useTranscriptStore.setState({ segments: [seg("a", "One", 1000), seg("b", "Two", 20_000), seg("c", "Three", 40_000)] });
  });
  afterEach(() => run.mockRestore());

  const toasts = () => useToastStore.getState().toasts.map((t) => t.message);

  it("sends ids, never text, and hands the lines over to the request", () => {
    useTranscriptStore.getState().setSelectedSegmentIds(["c", "a"]);
    expect(askAboutSelection("Assist")).toBe(true);
    expect(run).toHaveBeenCalledWith("Assist", undefined, undefined, { segmentIds: ["c", "a"], count: 2 });
    expect(JSON.stringify(run.mock.calls)).not.toContain("Three");
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual([]);
  });

  it("carries the typed question as the user's own words", () => {
    useTranscriptStore.getState().setSelectedSegmentIds(["b"]);
    askAboutSelection("AskQuestion", { typed: "  Why?  " });
    expect(run).toHaveBeenCalledWith("AskQuestion", "Why?", undefined, { segmentIds: ["b"], count: 1 });
  });

  it("with nothing picked it sends nothing", () => {
    expect(askAboutSelection("Assist")).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("leaves out a line that has started to grow, and says so when nothing is left", () => {
    useTranscriptStore.getState().setSelectedSegmentIds(["a", "b"]);
    useTranscriptStore.setState((s) => ({ segments: s.segments.map((x) => (x.id === "a" ? { ...x, pending_text: "One and" } : x)) }));
    expect(sendableIds(useTranscriptStore.getState().segments, ["a", "b"])).toEqual(["b"]);
    expect(askAboutSelection("Assist")).toBe(true);
    expect(run.mock.calls[0][3]).toEqual({ segmentIds: ["b"], count: 1 });
    useTranscriptStore.setState({ selectedSegmentIds: ["a"] });
    expect(askAboutSelection("Assist")).toBe(false);
    expect(toasts().some((m) => /still being transcribed/.test(m))).toBe(true);
  });

  it("puts the lines and the typed words back when the request cannot start", async () => {
    run.mockRejectedValueOnce("Generation already in progress");
    useTranscriptStore.getState().setSelectedSegmentIds(["a", "b"]);
    const failed = vi.fn();
    askAboutSelection("AskQuestion", { typed: "Why?", onFailed: failed });
    await Promise.resolve();
    await Promise.resolve();
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual(["a", "b"]);
    expect(failed).toHaveBeenCalledWith("Why?");
    expect(toasts()).toContain("Generation already in progress");
  });

  it("does not overwrite a new selection made while the failed request was starting", async () => {
    run.mockRejectedValueOnce("nope");
    useTranscriptStore.getState().setSelectedSegmentIds(["a"]);
    askAboutSelection("Assist");
    useTranscriptStore.getState().setSelectedSegmentIds(["c"]);
    await Promise.resolve();
    await Promise.resolve();
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual(["c"]);
  });
});

describe("revealSelection", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("scrolls to the lines, marks them for a moment and stops following the live end", () => {
    document.body.innerHTML = `<div data-segment-ids="a b" id="one"></div><div data-segment-ids="c" id="two"></div>`;
    const one = document.getElementById("one")!;
    one.scrollIntoView = vi.fn();
    useTranscriptStore.setState({ autoScroll: true });
    vi.useFakeTimers();
    expect(revealSelection(["b", "zzz"])).toBe(true);
    expect(one.scrollIntoView).toHaveBeenCalled();
    expect(one.classList.contains("transcript-line-flash")).toBe(true);
    expect(document.getElementById("two")!.classList.contains("transcript-line-flash")).toBe(false);
    expect(useTranscriptStore.getState().autoScroll).toBe(false);
    vi.advanceTimersByTime(1300);
    expect(one.classList.contains("transcript-line-flash")).toBe(false);
  });

  it("says so when the lines are not on screen", () => {
    useToastStore.setState({ toasts: [] });
    expect(revealSelection(["gone"])).toBe(false);
    expect(useToastStore.getState().toasts[0].message).toMatch(/not on screen/);
  });
});
