import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTO_AI_GRACE_MS,
  discardPostMeeting,
  exportFailedNotice,
  failureReason,
  resetPostMeeting,
  restorePostMeeting,
  resumePendingPostMeetings,
  retrySummary,
  graceLeftMs,
  runPostMeeting,
  type PostMeetingDeps,
  type PostMeetingSettings,
} from "./postMeeting";
import type { Meeting, TranscriptSegment } from "./types";

const line = (text: string): TranscriptSegment => ({ id: text, text, speaker: "User", timestamp_ms: 0, is_final: true, confidence: 1 });
/** Enough spoken lines for a summary to be worth writing (a very short meeting gets none by itself). */
const SPOKEN = ["We should move the launch to March", "Agreed, the build is not ready", "Marketing needs two more weeks", "Then we ship on the first of March"].map(line);

const meeting = (over: Partial<Meeting> = {}): Meeting => ({
  id: "m1",
  title: "Meeting 2026-11-30 14:05",
  start_time: "2026-11-30T14:05:00Z",
  end_time: "2026-11-30T14:35:00Z",
  duration_seconds: 1800,
  transcript: SPOKEN,
  ai_interactions: [],
  summary: null,
  config_snapshot: null,
  ...over,
});

const allOn: PostMeetingSettings = {
  autoSummary: true,
  aiTitles: true,
  autoExport: { enabled: true, folder: "C:\\Meetings", formats: ["markdown"] },
  llmProvider: "openai",
  llmModel: "gpt-4o",
};

function setup(settings: Partial<PostMeetingSettings> = {}, stored: Meeting = meeting()) {
  const order: string[] = [];
  const state = { current: stored };
  const deps: PostMeetingDeps = {
    settings: () => ({ ...allOn, ...settings }),
    getMeeting: vi.fn(async () => state.current),
    generateSummary: vi.fn(async () => {
      order.push("summary");
      return "Overview: launch moved";
    }),
    saveSummary: vi.fn(async (_id, summary) => {
      state.current = { ...state.current, summary };
    }),
    suggestTitle: vi.fn(async () => {
      order.push("title");
      state.current = { ...state.current, title: "Launch moved to March" };
      return "Launch moved to March";
    }),
    exportMeeting: vi.fn(async () => {
      order.push("export");
      return ["/out/a.md"];
    }),
    refresh: vi.fn(),
    summarySaved: vi.fn(),
    startPastSession: vi.fn(),
    endPastSession: vi.fn(),
    sleep: vi.fn(async () => {}),
    notify: vi.fn(),
    markPending: vi.fn(async () => {}),
    clearPending: vi.fn(async () => {}),
    pendingIds: vi.fn(async () => []),
    markExported: vi.fn(async () => {}),
    exportedIds: vi.fn(async () => []),
    isMeetingActive: vi.fn(() => false),
  };
  return { deps, order, state };
}

beforeEach(() => {
  resetPostMeeting();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("after a meeting ends", () => {
  it("writes the summary, then the title from it, then exports the stored meeting", async () => {
    const { deps, order } = setup();
    await runPostMeeting("m1", deps);
    expect(order).toEqual(["summary", "title", "export"]);
    expect(deps.saveSummary).toHaveBeenCalledWith("m1", "Overview: launch moved");
    expect(deps.suggestTitle).toHaveBeenCalledWith("m1", "summary", "Overview: launch moved", "Meeting 2026-11-30 14:05");
    // the export reads the meeting again, so it has the new title and summary
    const exported = vi.mocked(deps.exportMeeting).mock.calls[0][0];
    expect(exported.title).toBe("Launch moved to March");
    expect(exported.summary).toBe("Overview: launch moved");
    expect(deps.refresh).toHaveBeenCalled();
    // an open view of the meeting is told, so it does not keep saying "No summary yet"
    expect(deps.summarySaved).toHaveBeenCalledWith("m1", "Overview: launch moved");
  });

  it("does not summarize when Auto-Summary is off, but still titles from the transcript", async () => {
    const { deps } = setup({ autoSummary: false });
    await runPostMeeting("m1", deps);
    expect(deps.generateSummary).not.toHaveBeenCalled();
    expect(deps.suggestTitle).toHaveBeenCalledWith("m1", "transcript", expect.stringContaining("You: We should move the launch to March"), "Meeting 2026-11-30 14:05");
  });

  it("does not touch the model without one configured, and keeps today's behavior", async () => {
    const { deps } = setup({ llmModel: "", llmProvider: "openai" });
    await runPostMeeting("m1", deps);
    expect(deps.generateSummary).not.toHaveBeenCalled();
    expect(deps.suggestTitle).not.toHaveBeenCalled();
  });

  it("skips an empty transcript and a meeting that already has a summary", async () => {
    const empty = setup({}, meeting({ transcript: [] }));
    await runPostMeeting("m1", empty.deps);
    expect(empty.deps.generateSummary).not.toHaveBeenCalled();
    expect(empty.deps.suggestTitle).not.toHaveBeenCalled();

    resetPostMeeting();
    const done = setup({}, meeting({ summary: "Already written" }));
    await runPostMeeting("m1", done.deps);
    expect(done.deps.generateSummary).not.toHaveBeenCalled();
    expect(done.deps.suggestTitle).toHaveBeenCalledWith("m1", "summary", "Already written", expect.any(String));
  });

  it("never writes a summary or sends the transcript for a meeting kept out of AI", async () => {
    const { deps } = setup({}, meeting({ ai_private: true }));
    await runPostMeeting("m1", deps);
    expect(deps.generateSummary).not.toHaveBeenCalled();
    expect(deps.saveSummary).not.toHaveBeenCalled();
    // the title step would send the transcript too: it is skipped for a private meeting (the backend refuses it as well)
    expect(deps.suggestTitle).not.toHaveBeenCalled();
  });

  it("waits before the automatic AI steps, and a meeting kept out of AI during the wait is skipped by both", async () => {
    const { deps, state } = setup();
    vi.mocked(deps.sleep).mockImplementation(async (ms) => {
      // the person switches "Keep out of AI" on while the run waits
      if (ms === AUTO_AI_GRACE_MS) state.current = { ...state.current, ai_private: true };
    });
    await runPostMeeting("m1", deps);
    expect(deps.sleep).toHaveBeenCalledWith(AUTO_AI_GRACE_MS);
    expect(AUTO_AI_GRACE_MS).toBeGreaterThanOrEqual(30_000);
    expect(deps.generateSummary).not.toHaveBeenCalled();
    expect(deps.suggestTitle).not.toHaveBeenCalled();
  });

  it("does not wait when no automatic AI step would run", async () => {
    const { deps } = setup({ autoSummary: false, aiTitles: false });
    await runPostMeeting("m1", deps);
    expect(deps.sleep).not.toHaveBeenCalledWith(AUTO_AI_GRACE_MS);
  });

  it("writes no summary for a very short meeting (under two minutes, or only a few lines)", async () => {
    const quick = setup({}, meeting({ duration_seconds: 45 }));
    await runPostMeeting("m1", quick.deps);
    expect(quick.deps.generateSummary).not.toHaveBeenCalled();

    resetPostMeeting();
    const brief = setup({}, meeting({ transcript: SPOKEN.slice(0, 2) }));
    await runPostMeeting("m1", brief.deps);
    expect(brief.deps.generateSummary).not.toHaveBeenCalled();
  });

  it("does not title when AI titles are off, and does not export when export is off or has no folder", async () => {
    const off = setup({ aiTitles: false, autoExport: { enabled: false, folder: "C:\\x", formats: ["markdown"] } });
    await runPostMeeting("m1", off.deps);
    expect(off.deps.suggestTitle).not.toHaveBeenCalled();
    expect(off.deps.exportMeeting).not.toHaveBeenCalled();

    resetPostMeeting();
    const noFolder = setup({ autoExport: { enabled: true, folder: "", formats: ["markdown"] } });
    await runPostMeeting("m1", noFolder.deps);
    expect(noFolder.deps.exportMeeting).not.toHaveBeenCalled();
  });

  it("a failed summary or title never stops the export; only the summary is said, once", async () => {
    const { deps } = setup();
    vi.mocked(deps.generateSummary).mockRejectedValue(new Error("rate limited"));
    vi.mocked(deps.suggestTitle).mockRejectedValue(new Error("no key"));
    await expect(runPostMeeting("m1", deps)).resolves.toBeUndefined();
    expect(deps.saveSummary).not.toHaveBeenCalled();
    expect(deps.exportMeeting).toHaveBeenCalledTimes(1);
    expect(deps.endPastSession).toHaveBeenCalled();
    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.notify).toHaveBeenCalledWith({ message: "Summary couldn't be written", actionLabel: "Try again", action: "retry_summary", meetingId: "m1" });
  });

  it("a summary that came back empty is not saved, and is said once", async () => {
    const { deps } = setup();
    vi.mocked(deps.generateSummary).mockResolvedValue(null);
    await runPostMeeting("m1", deps);
    expect(deps.saveSummary).not.toHaveBeenCalled();
    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.suggestTitle).toHaveBeenCalledWith("m1", "transcript", expect.any(String), expect.any(String));
  });

  it("handles each meeting once, even when two windows announce its end", async () => {
    const { deps } = setup();
    await Promise.all([runPostMeeting("m1", deps), runPostMeeting("m1", deps)]);
    expect(deps.exportMeeting).toHaveBeenCalledTimes(1);
    expect(deps.generateSummary).toHaveBeenCalledTimes(1);
  });

  it("gives up on a title that takes too long and still exports", async () => {
    vi.useFakeTimers();
    try {
      const { deps } = setup();
      vi.mocked(deps.suggestTitle).mockReturnValue(new Promise(() => {}));
      const run = runPostMeeting("m1", deps);
      await vi.advanceTimersByTimeAsync(61_000);
      await run;
      expect(deps.exportMeeting).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does nothing when the meeting cannot be loaded", async () => {
    const { deps } = setup();
    vi.mocked(deps.getMeeting).mockRejectedValue(new Error("gone"));
    await runPostMeeting("m1", deps);
    expect(deps.generateSummary).not.toHaveBeenCalled();
    expect(deps.exportMeeting).not.toHaveBeenCalled();
  });
});

describe("a meeting held back and then kept", () => {
  it("is held back while it is being deleted", async () => {
    const { deps } = setup();
    discardPostMeeting("m1");
    await runPostMeeting("m1", deps);
    expect(deps.getMeeting).not.toHaveBeenCalled();
  });

  it("runs its steps as usual after it is restored", async () => {
    const { deps, order } = setup();
    discardPostMeeting("m1");
    await restorePostMeeting("m1", async () => deps);
    expect(deps.getMeeting).not.toHaveBeenCalled();
    await runPostMeeting("m1", deps);
    expect(order).toEqual(["summary", "title", "export"]);
  });

  it("runs the steps that were asked for while it was held back, once, when it is restored", async () => {
    const { deps, order } = setup();
    discardPostMeeting("m1");
    await runPostMeeting("m1", deps);
    expect(order).toEqual([]);
    await restorePostMeeting("m1", async () => deps);
    expect(order).toEqual(["summary", "title", "export"]);
    await restorePostMeeting("m1", async () => deps);
    await runPostMeeting("m1", deps);
    expect(order).toEqual(["summary", "title", "export"]);
  });

  it("restoring a meeting that was never held back does nothing", async () => {
    const { deps } = setup();
    const makeDeps = vi.fn(async () => deps);
    await restorePostMeeting("m1", makeDeps);
    expect(makeDeps).not.toHaveBeenCalled();
  });
});

describe("failure notices", () => {
  it("says once when the export fails, with the folder and the reason", async () => {
    const { deps } = setup({ autoExport: { enabled: true, folder: " C:/Meetings ", formats: ["markdown"] } });
    vi.mocked(deps.exportMeeting).mockRejectedValue(new Error("Access is denied. (os error 5)\nmore detail"));
    await runPostMeeting("m1", deps);
    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.notify).toHaveBeenCalledWith(
      exportFailedNotice("Launch moved to March", "C:/Meetings", "Access is denied. (os error 5)"),
    );
    const notice = exportFailedNotice("A", "C:/M", "full");
    expect(notice.message).toBe("Couldn't save 'A' to C:/M: full");
    expect(notice.actionLabel).toBe("Choose folder");
  });

  it("says nothing when everything worked", async () => {
    const { deps } = setup();
    await runPostMeeting("m1", deps);
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it("Try again writes just the summary", async () => {
    const { deps, order } = setup();
    await retrySummary("m1", deps);
    expect(order).toEqual(["summary"]);
    expect(deps.saveSummary).toHaveBeenCalledWith("m1", "Overview: launch moved");
    expect(deps.exportMeeting).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it("Try again that fails again says so again", async () => {
    const { deps } = setup();
    vi.mocked(deps.generateSummary).mockResolvedValue(null);
    await retrySummary("m1", deps);
    expect(deps.notify).toHaveBeenCalledTimes(1);
  });

  it("failureReason keeps one short line", () => {
    expect(failureReason("disk full")).toBe("disk full");
    expect(failureReason(new Error("x".repeat(300))).length).toBeLessThanOrEqual(140);
    expect(failureReason(undefined)).toBe("unknown error");
  });
});

describe("a restart in the middle", () => {
  it("marks the meeting pending while it works and clears it when done", async () => {
    const { deps } = setup();
    await runPostMeeting("m1", deps);
    expect(deps.markPending).toHaveBeenCalledWith("m1");
    expect(deps.clearPending).toHaveBeenCalledWith("m1");
  });

  it("still clears the marker after a failed step", async () => {
    const { deps } = setup();
    vi.mocked(deps.exportMeeting).mockRejectedValue(new Error("nope"));
    await runPostMeeting("m1", deps);
    expect(deps.clearPending).toHaveBeenCalledWith("m1");
  });

  it("resumes an ended meeting that did not finish, without waiting", async () => {
    const { deps } = setup();
    vi.mocked(deps.pendingIds).mockResolvedValue(["m1"]);
    await resumePendingPostMeetings(deps);
    expect(deps.sleep).not.toHaveBeenCalled();
    expect(deps.generateSummary).toHaveBeenCalledTimes(1);
    expect(deps.exportMeeting).toHaveBeenCalledTimes(1);
    expect(deps.clearPending).toHaveBeenCalledWith("m1");
  });

  it("a resumed run waits out the rest of the wait counted from the end of the meeting, and re-reads the meeting", async () => {
    const { deps, state } = setup();
    vi.mocked(deps.pendingIds).mockResolvedValue(["m1"]);
    // ended 10 s ago: 20 s are left
    deps.now = () => Date.parse("2026-11-30T14:35:10Z");
    vi.mocked(deps.sleep).mockImplementation(async () => {
      // the person keeps the meeting out of AI during the wait
      state.current = { ...state.current, ai_private: true };
    });
    await resumePendingPostMeetings(deps);
    expect(deps.sleep).toHaveBeenCalledWith(20_000);
    expect(deps.generateSummary).not.toHaveBeenCalled();
    expect(deps.suggestTitle).not.toHaveBeenCalled();
  });

  it("a resumed run does not wait when the wait is over, or for a meeting that needs no AI step", async () => {
    const over = setup();
    vi.mocked(over.deps.pendingIds).mockResolvedValue(["m1"]);
    over.deps.now = () => Date.parse("2026-11-30T14:35:31Z");
    await resumePendingPostMeetings(over.deps);
    expect(over.deps.sleep).not.toHaveBeenCalled();
    expect(over.deps.generateSummary).toHaveBeenCalledTimes(1);

    resetPostMeeting();
    const off = setup({ autoSummary: false, aiTitles: false });
    vi.mocked(off.deps.pendingIds).mockResolvedValue(["m1"]);
    off.deps.now = () => Date.parse("2026-11-30T14:35:01Z");
    await resumePendingPostMeetings(off.deps);
    expect(off.deps.sleep).not.toHaveBeenCalled();
  });

  it("how much of the wait is left", () => {
    const m = meeting();
    const end = Date.parse("2026-11-30T14:35:00Z");
    expect(graceLeftMs(m, end)).toBe(AUTO_AI_GRACE_MS);
    expect(graceLeftMs(m, end + 12_000)).toBe(AUTO_AI_GRACE_MS - 12_000);
    expect(graceLeftMs(m, end + 60_000)).toBe(0);
    expect(graceLeftMs(m, end - 60_000)).toBe(AUTO_AI_GRACE_MS);
    expect(graceLeftMs(meeting({ end_time: "not a date" }), end)).toBe(AUTO_AI_GRACE_MS);
  });

  it("records the export once it is written, and not when it fails", async () => {
    const ok = setup();
    await runPostMeeting("m1", ok.deps);
    expect(ok.deps.markExported).toHaveBeenCalledWith("m1");
    resetPostMeeting();
    const bad = setup();
    vi.mocked(bad.deps.exportMeeting).mockRejectedValue(new Error("nope"));
    await runPostMeeting("m1", bad.deps);
    expect(bad.deps.markExported).not.toHaveBeenCalled();
  });

  it("a resumed run does not export again when the export was already written", async () => {
    const { deps } = setup();
    vi.mocked(deps.pendingIds).mockResolvedValue(["m1"]);
    vi.mocked(deps.exportedIds).mockResolvedValue(["m1"]);
    await resumePendingPostMeetings(deps);
    expect(deps.generateSummary).toHaveBeenCalledTimes(1);
    expect(deps.exportMeeting).not.toHaveBeenCalled();
    expect(deps.clearPending).toHaveBeenCalledWith("m1");
  });

  it("leaves a meeting that is still running alone", async () => {
    const { deps } = setup();
    vi.mocked(deps.pendingIds).mockResolvedValue(["m1"]);
    vi.mocked(deps.isMeetingActive).mockReturnValue(true);
    await resumePendingPostMeetings(deps);
    expect(deps.getMeeting).not.toHaveBeenCalled();
    expect(deps.clearPending).not.toHaveBeenCalled();
  });

  it("drops a marker for a meeting that never ended", async () => {
    const { deps } = setup({}, meeting({ end_time: null }));
    vi.mocked(deps.pendingIds).mockResolvedValue(["m1"]);
    await resumePendingPostMeetings(deps);
    expect(deps.generateSummary).not.toHaveBeenCalled();
    expect(deps.exportMeeting).not.toHaveBeenCalled();
    expect(deps.clearPending).toHaveBeenCalledWith("m1");
  });

  it("a late report of a finished meeting clears the marker it wrote and does not run again", async () => {
    const { deps } = setup();
    await runPostMeeting("m1", deps);
    expect(deps.generateSummary).toHaveBeenCalledTimes(1);
    vi.mocked(deps.clearPending).mockClear();
    // the second window reported after the wait ran out: the marker is back, and the run is refused
    await runPostMeeting("m1", deps);
    expect(deps.generateSummary).toHaveBeenCalledTimes(1);
    expect(deps.markPending).toHaveBeenCalledTimes(1);
    expect(deps.clearPending).toHaveBeenCalledWith("m1");
  });

  it("a second call while the first still runs leaves the marker alone", async () => {
    const { deps } = setup();
    let release: () => void = () => {};
    vi.mocked(deps.generateSummary).mockImplementation(() => new Promise((r) => { release = () => r("A summary"); }));
    const first = runPostMeeting("m1", deps);
    await vi.waitFor(() => expect(deps.generateSummary).toHaveBeenCalled());
    vi.mocked(deps.clearPending).mockClear();
    await runPostMeeting("m1", deps);
    expect(deps.clearPending).not.toHaveBeenCalled();
    release();
    await first;
    expect(deps.clearPending).toHaveBeenCalledWith("m1");
  });
});
