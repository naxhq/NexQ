import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { RetentionTotals } from "../lib/types";

const run = vi.hoisted(() => ({ fire: undefined as undefined | ((t: RetentionTotals) => void), unlisten: vi.fn() }));
vi.mock("../lib/events", () => ({
  onRetentionRunComplete: (fn: (t: RetentionTotals) => void) => {
    run.fire = fn;
    return Promise.resolve(run.unlisten);
  },
}));

import { publishSummarySaved } from "../lib/meetingUpdates";
import { useMeetingExternalUpdates } from "./useMeetingExternalUpdates";

const totals = (over: Partial<RetentionTotals>): RetentionTotals => ({
  audio_meetings: 0, audio_files: 0, audio_bytes: 0, transcript_meetings: 0, transcript_segments: 0,
  transcript_bytes: 0, deleted_meetings: 0, deleted_bytes: 0, failed: 0, ...over,
});

function setup(meetingId = "m1") {
  const handlers = { onSummary: vi.fn(), onChanged: vi.fn(), onGone: vi.fn() };
  const view = renderHook(({ id }) => useMeetingExternalUpdates(id, handlers), { initialProps: { id: meetingId } });
  return { handlers, ...view };
}

beforeEach(() => {
  run.fire = undefined;
  run.unlisten.mockClear();
});

describe("useMeetingExternalUpdates", () => {
  it("shows a summary saved for the open meeting, and ignores another meeting's", async () => {
    const { handlers } = setup();
    act(() => publishSummarySaved("other", "Not mine"));
    act(() => publishSummarySaved("m1", "Overview"));
    expect(handlers.onSummary).toHaveBeenCalledTimes(1);
    expect(handlers.onSummary).toHaveBeenCalledWith("Overview");
  });

  it("reloads when a clean-up trimmed the meeting and closes when it deleted it", async () => {
    const { handlers } = setup();
    await vi.waitFor(() => expect(run.fire).toBeDefined());
    act(() => run.fire!(totals({ audio_meetings: 1, meeting_ids: ["x"] })));
    expect(handlers.onChanged).not.toHaveBeenCalled();
    act(() => run.fire!(totals({ audio_meetings: 1, meeting_ids: ["m1"] })));
    expect(handlers.onChanged).toHaveBeenCalledTimes(1);
    expect(handlers.onGone).not.toHaveBeenCalled();
    act(() => run.fire!(totals({ deleted_meetings: 1, meeting_ids: ["m1"], deleted_meeting_ids: ["m1"] })));
    expect(handlers.onGone).toHaveBeenCalledTimes(1);
    expect(handlers.onChanged).toHaveBeenCalledTimes(1);
  });

  it("stops listening when the view closes", async () => {
    const { unmount } = setup();
    await vi.waitFor(() => expect(run.fire).toBeDefined());
    unmount();
    await vi.waitFor(() => expect(run.unlisten).toHaveBeenCalled());
  });
});
