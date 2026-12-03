import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

const ipc = vi.hoisted(() => ({
  getTranscriptEditStatus: vi.fn(),
  reindexMeetingTranscript: vi.fn(),
  restoreTranscriptEdits: vi.fn(),
  setTranscriptLineEdits: vi.fn(),
}));
vi.mock("../lib/ipc", () => ipc);
vi.mock("../stores/toastStore", () => ({ showToast: vi.fn() }));

import { REINDEX_AFTER_MS, applyChanges, changesForText, countEdits, useTranscriptEditing } from "./useTranscriptEditing";
import { mergeConsecutiveSegments, type MergedSegment } from "../lib/mergeSegments";
import { showToast } from "../stores/toastStore";
import type { TranscriptEditStatus, TranscriptSegment } from "../lib/types";

const seg = (id: string, text: string, ts: number, extra: Partial<TranscriptSegment> = {}): TranscriptSegment => ({
  id,
  text,
  speaker: "Them",
  speaker_id: "them",
  timestamp_ms: ts,
  is_final: true,
  confidence: 1,
  ...extra,
});

const status = (over: Partial<TranscriptEditStatus> = {}): TranscriptEditStatus => ({ active_version_id: "v1", edited_count: 0, hidden_count: 0, changed_at: null, summary_at: null, summary_stale: false, ...over });

function setup(initial: TranscriptSegment[], enabled = true) {
  return renderHook(() => {
    const [transcript, setTranscript] = useState(initial);
    const editing = useTranscriptEditing({ meetingId: "m1", transcript, setTranscript, enabled, active: true });
    const rows = mergeConsecutiveSegments(transcript);
    return { transcript, editing, rows };
  });
}

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  ipc.getTranscriptEditStatus.mockResolvedValue(status());
  ipc.setTranscriptLineEdits.mockImplementation(async () => status({ edited_count: 1, summary_stale: true }));
  ipc.reindexMeetingTranscript.mockResolvedValue(undefined);
  ipc.restoreTranscriptEdits.mockResolvedValue(status());
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

const LINES = [seg("a", "teh plan", 0), seg("b", "is set", 10_000), seg("c", "see you", 20_000)];
const rowOf = (rows: MergedSegment[], id: string) => rows.find((r) => r.originalIds.includes(id))!;

describe("editing a saved transcript", () => {
  it("shows an edit at once and saves it beside the original, which is never touched", async () => {
    const { result } = setup(LINES);
    await flush();
    act(() => result.current.editing.rowEditing!.onSave(rowOf(result.current.rows, "a"), "the plan"));
    expect(result.current.transcript[0]).toMatchObject({ text: "teh plan", edited_text: "the plan" });
    await flush();
    expect(ipc.setTranscriptLineEdits).toHaveBeenCalledWith("m1", [{ segment_id: "a", edit: { edited_text: "the plan", hidden: false, edited_speaker: null } }]);
    expect(result.current.rows[0].text).toBe("the plan");
    expect(result.current.rows[0].originalText).toBe("teh plan");
    expect(result.current.editing.counts).toEqual({ edited: 1, removed: 0 });
    expect(result.current.editing.status?.summary_stale).toBe(true);
  });

  it("takes the change back and says so when it cannot be saved", async () => {
    ipc.setTranscriptLineEdits.mockRejectedValueOnce(new Error("disk full"));
    const { result } = setup(LINES);
    await flush();
    act(() => result.current.editing.rowEditing!.onSave(rowOf(result.current.rows, "a"), "the plan"));
    await flush();
    expect(result.current.transcript[0].edited_text ?? null).toBeNull();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining("Couldn't save"), "error");
    expect(result.current.editing.canUndo).toBe(false);
  });

  it("does nothing when the text did not change, and puts the original back when it is typed again", async () => {
    const { result } = setup([seg("a", "teh plan", 0, { edited_text: "the plan" })]);
    await flush();
    act(() => result.current.editing.rowEditing!.onSave(rowOf(result.current.rows, "a"), "the plan"));
    await flush();
    expect(ipc.setTranscriptLineEdits).not.toHaveBeenCalled();
    act(() => result.current.editing.rowEditing!.onSave(rowOf(result.current.rows, "a"), "teh plan"));
    await flush();
    expect(ipc.setTranscriptLineEdits).toHaveBeenCalledWith("m1", [{ segment_id: "a", edit: null }]);
    expect(result.current.transcript[0].edited_text ?? null).toBeNull();
  });

  it("writes a row made of several lines into the first and empties the others", () => {
    const rows = mergeConsecutiveSegments([seg("a", "so", 0), seg("b", "we ship", 1_000)]);
    expect(changesForText(rows[0], [seg("a", "so", 0), seg("b", "we ship", 1_000)], "so we ship Friday")).toEqual([
      { segment_id: "a", edit: { edited_text: "so we ship Friday", hidden: false, edited_speaker: null } },
      { segment_id: "b", edit: { edited_text: "", hidden: false, edited_speaker: null } },
    ]);
  });

  it("a line saved empty is a line taken out", async () => {
    const { result } = setup(LINES);
    await flush();
    act(() => result.current.editing.rowEditing!.onSave(rowOf(result.current.rows, "b"), "   "));
    await flush();
    expect(result.current.transcript[1].hidden).toBe(true);
    expect(rowOf(result.current.rows, "b").removed).toBe(true);
  });
});

describe("hiding and restoring lines", () => {
  it("collapses a hidden line, and Restore on that line brings it back", async () => {
    const { result } = setup(LINES);
    await flush();
    act(() => result.current.editing.rowEditing!.onHide(rowOf(result.current.rows, "b")));
    await flush();
    expect(ipc.setTranscriptLineEdits).toHaveBeenLastCalledWith("m1", [{ segment_id: "b", edit: { edited_text: null, hidden: true, edited_speaker: null } }]);
    expect(rowOf(result.current.rows, "b").removed).toBe(true);
    expect(result.current.editing.counts).toEqual({ edited: 0, removed: 1 });

    act(() => result.current.editing.rowEditing!.onRestore(rowOf(result.current.rows, "b")));
    await flush();
    expect(ipc.setTranscriptLineEdits).toHaveBeenLastCalledWith("m1", [{ segment_id: "b", edit: null }]);
    expect(rowOf(result.current.rows, "b").removed).toBe(false);
    expect(result.current.editing.counts).toEqual({ edited: 0, removed: 0 });
  });

  it("restore all puts every original back and forgets the undo history", async () => {
    const { result } = setup([seg("a", "teh plan", 0, { edited_text: "the plan" }), seg("b", "is set", 10_000, { hidden: true }), seg("c", "see you", 20_000)]);
    await flush();
    await act(async () => {
      await result.current.editing.restoreAll();
    });
    expect(ipc.restoreTranscriptEdits).toHaveBeenCalledWith("m1");
    expect(result.current.transcript.map((s) => [s.edited_text ?? null, !!s.hidden])).toEqual([[null, false], [null, false], [null, false]]);
    expect(result.current.editing.canUndo).toBe(false);
  });
});

describe("undo", () => {
  it("Undo takes back the last edit, then the one before it", async () => {
    const { result } = setup(LINES);
    await flush();
    act(() => result.current.editing.rowEditing!.onSave(rowOf(result.current.rows, "a"), "the plan"));
    await flush();
    act(() => result.current.editing.rowEditing!.onHide(rowOf(result.current.rows, "c")));
    await flush();
    expect(result.current.editing.canUndo).toBe(true);

    act(() => result.current.editing.undo());
    await flush();
    expect(result.current.transcript[2].hidden).toBe(false);
    expect(result.current.transcript[0].edited_text).toBe("the plan");
    act(() => result.current.editing.undo());
    await flush();
    expect(result.current.transcript[0].edited_text ?? null).toBeNull();
    expect(result.current.editing.canUndo).toBe(false);
    // the undo itself is saved the same way
    expect(ipc.setTranscriptLineEdits).toHaveBeenLastCalledWith("m1", [{ segment_id: "a", edit: null }]);
  });

  it("Ctrl+Z undoes outside a text box, and leaves the keys of a text box to the box", async () => {
    const { result } = setup(LINES);
    await flush();
    act(() => result.current.editing.rowEditing!.onHide(rowOf(result.current.rows, "b")));
    await flush();
    const box = document.createElement("textarea");
    document.body.appendChild(box);
    act(() => {
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    });
    await flush();
    expect(result.current.transcript[1].hidden).toBe(true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    });
    await flush();
    expect(result.current.transcript[1].hidden).toBe(false);
    box.remove();
  });

  it("does nothing on Ctrl+Z when there is nothing to undo", async () => {
    const { result } = setup(LINES);
    await flush();
    const event = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(ipc.setTranscriptLineEdits).not.toHaveBeenCalled();
    expect(result.current.editing.canUndo).toBe(false);
  });
});

describe("search and the AI read the transcript again once the user stops", () => {
  it("asks once, a little after the last edit, not after each one", async () => {
    const { result } = setup(LINES);
    await flush();
    act(() => result.current.editing.rowEditing!.onSave(rowOf(result.current.rows, "a"), "the plan"));
    await flush();
    act(() => vi.advanceTimersByTime(REINDEX_AFTER_MS - 500));
    act(() => result.current.editing.rowEditing!.onHide(rowOf(result.current.rows, "c")));
    await flush();
    act(() => vi.advanceTimersByTime(REINDEX_AFTER_MS - 500));
    expect(ipc.reindexMeetingTranscript).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(600));
    expect(ipc.reindexMeetingTranscript).toHaveBeenCalledTimes(1);
    expect(ipc.reindexMeetingTranscript).toHaveBeenCalledWith("m1");
  });

  it("asks at once when the meeting is closed with an edit still waiting", async () => {
    const { result, unmount } = setup(LINES);
    await flush();
    act(() => result.current.editing.rowEditing!.onHide(rowOf(result.current.rows, "c")));
    await flush();
    expect(ipc.reindexMeetingTranscript).not.toHaveBeenCalled();
    unmount();
    expect(ipc.reindexMeetingTranscript).toHaveBeenCalledWith("m1");
  });
});

describe("where editing is not offered", () => {
  it("a live or demo meeting has no editing and does not ask the file about edits", async () => {
    const { result } = setup(LINES, false);
    await flush();
    expect(result.current.editing.rowEditing).toBeUndefined();
    expect(ipc.getTranscriptEditStatus).not.toHaveBeenCalled();
  });
});

describe("the helpers", () => {
  it("count edited and removed lines among the final ones only", () => {
    expect(countEdits([seg("a", "x", 0, { edited_text: "y" }), seg("b", "x", 1, { hidden: true }), seg("c", "x", 2, { is_final: false, edited_text: "z" }), seg("d", "x", 3)])).toEqual({ edited: 1, removed: 1 });
  });

  it("apply a change to the lines it names and no others", () => {
    const next = applyChanges(LINES, [{ segment_id: "b", edit: { edited_text: "now", hidden: false, edited_speaker: null } }]);
    expect(next[1].edited_text).toBe("now");
    expect(next[0]).toBe(LINES[0]);
  });
});
