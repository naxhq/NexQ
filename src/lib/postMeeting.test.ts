import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPostMeeting, runPostMeeting, type PostMeetingDeps, type PostMeetingSettings } from "./postMeeting";
import type { Meeting, TranscriptSegment } from "./types";

const line = (text: string): TranscriptSegment => ({ id: text, text, speaker: "User", timestamp_ms: 0, is_final: true, confidence: 1 });

const meeting = (over: Partial<Meeting> = {}): Meeting => ({
  id: "m1",
  title: "Meeting 2026-11-30 14:05",
  start_time: "2026-11-30T14:05:00Z",
  end_time: "2026-11-30T14:35:00Z",
  duration_seconds: 1800,
  transcript: [line("We should move the launch to March")],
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
    startPastSession: vi.fn(),
    endPastSession: vi.fn(),
    sleep: vi.fn(async () => {}),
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
  });

  it("does not summarize when Auto-Summary is off, but still titles from the transcript", async () => {
    const { deps } = setup({ autoSummary: false });
    await runPostMeeting("m1", deps);
    expect(deps.generateSummary).not.toHaveBeenCalled();
    expect(deps.suggestTitle).toHaveBeenCalledWith("m1", "transcript", "You: We should move the launch to March", "Meeting 2026-11-30 14:05");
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

  it("a failed summary or title never stops the export, and nothing is shown to the user", async () => {
    const { deps } = setup();
    vi.mocked(deps.generateSummary).mockRejectedValue(new Error("rate limited"));
    vi.mocked(deps.suggestTitle).mockRejectedValue(new Error("no key"));
    await expect(runPostMeeting("m1", deps)).resolves.toBeUndefined();
    expect(deps.saveSummary).not.toHaveBeenCalled();
    expect(deps.exportMeeting).toHaveBeenCalledTimes(1);
    expect(deps.endPastSession).toHaveBeenCalled();
  });

  it("a summary that came back empty is not saved", async () => {
    const { deps } = setup();
    vi.mocked(deps.generateSummary).mockResolvedValue(null);
    await runPostMeeting("m1", deps);
    expect(deps.saveSummary).not.toHaveBeenCalled();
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
