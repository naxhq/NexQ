import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INTERIM_LIFETIME_MS, useTranscriptStore } from "./transcriptStore";
import { resetSavedSegments, segmentsToSave } from "../lib/transcriptPersistence";
import type { TranscriptSegment } from "../lib/types";

function seg(text: string, is_final: boolean, id = "them_1_acc_1"): TranscriptSegment {
  return { id, text, speaker: "Them", speaker_id: "them", timestamp_ms: 1_000, is_final, confidence: 0.9 };
}

describe("transcript selection", () => {
  beforeEach(() => useTranscriptStore.getState().clearSegments());

  it("keeps an absorbed line as a hidden removal for persistence and drops its selection", () => {
    const store = useTranscriptStore.getState();
    store.updateInterimSegment(seg("መጀመሪያ ቀጣይ", true, "owner"));
    store.updateInterimSegment(seg("Duplicated fallback", true, "covered"));
    store.setSelectedSegmentIds(["covered"]);
    store.updateInterimSegment({ ...seg("", true, "covered"), turn: "removed" as TranscriptSegment["turn"] });
    const state = useTranscriptStore.getState();
    expect(state.segments.filter((s) => !s.hidden).map((s) => s.text)).toEqual(["መጀመሪያ ቀጣይ"]);
    expect(state.segments.find((s) => s.id === "covered")).toMatchObject({ is_final: true, hidden: true, turn: "removed" });
    expect(state.selectedSegmentIds).toEqual([]);
    store.updateInterimSegment(seg("A late stale fallback", true, "covered"));
    expect(useTranscriptStore.getState().segments.filter((s) => !s.hidden).map((s) => s.text)).toEqual(["መጀመሪያ ቀጣይ"]);
  });

  it("selects only existing final segments, deduplicates, and excludes incoming lines", () => {
    const store = useTranscriptStore.getState();
    store.appendSegment(seg("First", true, "a"));
    store.appendSegment(seg("Still talking", false, "b"));
    store.setSelectedSegmentIds(["a", "a", "b", "missing"]);
    store.appendSegment(seg("New words", true, "c"));
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual(["a"]);
    store.clearSelection();
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual([]);
  });

  it("clears selection together with the transcript", () => {
    const store = useTranscriptStore.getState();
    store.appendSegment(seg("Question", true, "a"));
    store.setSelectedSegmentIds(["a"]);
    store.clearSegments();
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual([]);
  });

  it("deselects a growing final when new words are confirmed under the same ID", () => {
    const store = useTranscriptStore.getState();
    store.appendSegment(seg("First question?", true, "a"));
    store.appendSegment(seg("Another question?", true, "b"));
    store.setSelectedSegmentIds(["a", "b"]);
    store.updateInterimSegment(seg("First question? More words", false, "a"));
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual(["a", "b"]);
    store.updateInterimSegment(seg("First question? More words confirmed.", true, "a"));
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual(["b"]);
  });

  it("keeps the selection while new lines arrive and drops a line that leaves the transcript", () => {
    const store = useTranscriptStore.getState();
    store.appendSegment(seg("First", true, "a"));
    store.appendSegment(seg("Second", true, "b"));
    store.setSelectedSegmentIds(["a", "b"]);
    store.appendSegment(seg("Third", true, "c"));
    store.updateInterimSegment(seg("Fourth, still going", false, "d"));
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual(["a", "b"]);
    useTranscriptStore.setState((st) => ({ segments: st.segments.filter((x) => x.id !== "a") }));
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual(["b"]);
    store.clearInterimSegment("d");
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual(["b"]);
  });

  it("also deselects new words committed by finalizeAllInterim", () => {
    const store = useTranscriptStore.getState();
    store.appendSegment(seg("Confirmed", true, "a"));
    store.setSelectedSegmentIds(["a"]);
    store.updateInterimSegment(seg("Confirmed plus new words", false, "a"));
    store.finalizeAllInterim();
    expect(useTranscriptStore.getState().selectedSegmentIds).toEqual([]);
  });
});

describe("transcriptStore upsert", () => {
  beforeEach(() => useTranscriptStore.getState().clearSegments());

  it("replaces a line in place when its final grows (same id)", () => {
    const { updateInterimSegment } = useTranscriptStore.getState();
    updateInterimSegment(seg("We ship", true));
    updateInterimSegment(seg("other", true, "you_1_acc_1"));
    updateInterimSegment(seg("We ship on Friday", true));
    const { segments } = useTranscriptStore.getState();
    expect(segments.map((s) => s.text)).toEqual(["We ship on Friday", "other"]);
  });

  it("keeps a final line final while interim words extend it", () => {
    const { updateInterimSegment } = useTranscriptStore.getState();
    updateInterimSegment(seg("We ship", true));
    updateInterimSegment(seg("We ship on fri", false));
    let line = useTranscriptStore.getState().segments[0];
    expect(line).toMatchObject({ text: "We ship", is_final: true, pending_text: "We ship on fri" });

    updateInterimSegment(seg("We ship on Friday.", true));
    line = useTranscriptStore.getState().segments[0];
    expect(line).toMatchObject({ text: "We ship on Friday.", is_final: true });
    expect(line.pending_text).toBeUndefined();
  });

  it("an interim for a new line is added as interim", () => {
    useTranscriptStore.getState().updateInterimSegment(seg("hel", false));
    expect(useTranscriptStore.getState().segments[0]).toMatchObject({ text: "hel", is_final: false });
  });

  it("puts a line that comes out late where it was spoken, and still saves it", () => {
    resetSavedSegments();
    const at = (id: string, timestamp_ms: number) => ({ ...seg(id, true, id), timestamp_ms });
    const store = useTranscriptStore.getState();
    store.updateInterimSegment(at("first", 1_000));
    store.updateInterimSegment(at("third", 9_000));
    const { nextIndex } = segmentsToSave(useTranscriptStore.getState().segments, 0);
    store.updateInterimSegment({ ...at("second", 5_000), is_final: false });
    store.updateInterimSegment(at("second", 5_000));
    const lines = useTranscriptStore.getState().segments;
    expect(lines.map((s) => s.id)).toEqual(["first", "second", "third"]);
    expect(segmentsToSave(lines, nextIndex).toSave.map((s) => s.id)).toContain("second");
    // A line on another clock stays at the end.
    store.updateInterimSegment(at("epoch", 1_700_000_000_000));
    store.updateInterimSegment(at("relative", 3));
    expect(useTranscriptStore.getState().segments.map((s) => s.id).slice(3)).toEqual(["epoch", "relative"]);
  });

  it("finalizing interims commits pending words", () => {
    const { updateInterimSegment, finalizeAllInterim } = useTranscriptStore.getState();
    updateInterimSegment(seg("We ship", true));
    updateInterimSegment(seg("We ship today", false));
    updateInterimSegment(seg("Sure", false, "you_1_acc_1"));
    finalizeAllInterim();
    const { segments } = useTranscriptStore.getState();
    expect(segments.map((s) => [s.text, s.is_final, s.pending_text])).toEqual([
      ["We ship today", true, undefined],
      ["Sure", true, undefined],
    ]);
  });

  it("withdraws only the unconfirmed content and allows a later real final", () => {
    const { updateInterimSegment, clearInterimSegment } = useTranscriptStore.getState();
    updateInterimSegment(seg("Confirmed.", true));
    updateInterimSegment(seg("Confirmed. Maybe", false));
    updateInterimSegment(seg("Unconfirmed", false, "you_1_acc_1"));
    clearInterimSegment("them_1_acc_1");
    clearInterimSegment("you_1_acc_1");
    expect(useTranscriptStore.getState().segments).toEqual([seg("Confirmed.", true)]);
    updateInterimSegment(seg("Confirmed. Yes.", true));
    expect(useTranscriptStore.getState().segments).toEqual([seg("Confirmed. Yes.", true)]);
  });
});

describe("interim lifetime", () => {
  const you = (text: string, is_final = false) => seg(text, is_final, "you_1_acc_1");
  const texts = () => useTranscriptStore.getState().segments.map((s) => s.text);

  beforeEach(() => {
    vi.useFakeTimers();
    useTranscriptStore.getState().clearSegments();
  });
  afterEach(() => vi.useRealTimers());

  it("drops an interim line no final followed", () => {
    const { updateInterimSegment, dropStaleInterim } = useTranscriptStore.getState();
    updateInterimSegment(you("Good"));
    vi.advanceTimersByTime(INTERIM_LIFETIME_MS - 1);
    dropStaleInterim();
    expect(texts()).toEqual(["Good"]);

    vi.advanceTimersByTime(1);
    dropStaleInterim();
    expect(texts()).toEqual([]);
  });

  it("keeps an interim that is still being updated", () => {
    const { updateInterimSegment, dropStaleInterim } = useTranscriptStore.getState();
    updateInterimSegment(you("Good"));
    vi.advanceTimersByTime(INTERIM_LIFETIME_MS - 1);
    updateInterimSegment(you("Good morning"));
    vi.advanceTimersByTime(INTERIM_LIFETIME_MS - 1);
    dropStaleInterim();
    expect(texts()).toEqual(["Good morning"]);
  });

  it("drops stale pending words but keeps their final line", () => {
    const { updateInterimSegment, dropStaleInterim } = useTranscriptStore.getState();
    updateInterimSegment(seg("We ship", true));
    updateInterimSegment(seg("We ship on fri", false));
    vi.advanceTimersByTime(INTERIM_LIFETIME_MS);
    dropStaleInterim();
    const [line] = useTranscriptStore.getState().segments;
    expect(line).toMatchObject({ text: "We ship", is_final: true });
    expect(line.pending_text).toBeUndefined();
  });

  it("never touches a final line, and adds a final that arrives late", () => {
    const { updateInterimSegment, dropStaleInterim } = useTranscriptStore.getState();
    updateInterimSegment(seg("We ship", true));
    updateInterimSegment(you("Good"));
    vi.advanceTimersByTime(INTERIM_LIFETIME_MS);
    dropStaleInterim();
    expect(texts()).toEqual(["We ship"]);

    updateInterimSegment(you("Good morning", true));
    vi.advanceTimersByTime(INTERIM_LIFETIME_MS * 2);
    dropStaleInterim();
    expect(texts()).toEqual(["We ship", "Good morning"]);
  });

  it("stops holding back the lines after it from being saved", () => {
    resetSavedSegments();
    const { updateInterimSegment, dropStaleInterim } = useTranscriptStore.getState();
    updateInterimSegment(you("Good"));
    updateInterimSegment(seg("Thanks for joining", true));
    expect(segmentsToSave(useTranscriptStore.getState().segments, 0).toSave).toEqual([]);

    vi.advanceTimersByTime(INTERIM_LIFETIME_MS);
    dropStaleInterim();
    const { toSave } = segmentsToSave(useTranscriptStore.getState().segments, 0);
    expect(toSave.map((s) => s.text)).toEqual(["Thanks for joining"]);
  });

  it("does nothing when no interim is stale", () => {
    const { updateInterimSegment, dropStaleInterim } = useTranscriptStore.getState();
    updateInterimSegment(you("Good"));
    const before = useTranscriptStore.getState().segments;
    dropStaleInterim();
    expect(useTranscriptStore.getState().segments).toBe(before);
  });
});
