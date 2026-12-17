import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { WindowMeetingEndedEvent } from "../lib/types";

const handlers = vi.hoisted(() => ({ ended: undefined as undefined | ((e: WindowMeetingEndedEvent) => void) }));
vi.mock("../lib/events", () => ({
  onWindowMeetingEnded: (fn: (e: WindowMeetingEndedEvent) => void) => {
    handlers.ended = fn;
    return Promise.resolve(() => {});
  },
}));

const post = vi.hoisted(() => ({
  runPostMeeting: vi.fn(async () => {}),
  resumePendingPostMeetings: vi.fn(async () => {}),
}));
vi.mock("../lib/postMeeting", () => ({
  realPostMeetingDeps: async () => ({ fake: true }),
  ...post,
}));
const speakers = vi.hoisted(() => ({ finishMeetingSpeakers: vi.fn(async (_id: string) => true) }));
vi.mock("../lib/ipc", () => speakers);
const markPostMeetingPending = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../lib/postMeetingPending", () => ({ markPostMeetingPending }));

import { RESUME_DELAY_MS, SPEAKER_PASS_TIMEOUT_MS, resetPostMeetingResume, usePostMeeting } from "./usePostMeeting";

beforeEach(() => {
  vi.useFakeTimers();
  resetPostMeetingResume();
  handlers.ended = undefined;
  speakers.finishMeetingSpeakers.mockReset();
  speakers.finishMeetingSpeakers.mockImplementation(async () => true);
  post.runPostMeeting.mockClear();
  post.resumePendingPostMeetings.mockClear();
  markPostMeetingPending.mockClear();
});
afterEach(() => vi.useRealTimers());

async function flush() {
  await vi.advanceTimersByTimeAsync(0);
}

describe("usePostMeeting", () => {
  it("waits for both windows after a tray Stop, and marks the meeting pending at once", async () => {
    renderHook(() => usePostMeeting(true));
    await flush();
    handlers.ended!({ window: "launcher", meetingId: "m1", everyWindow: true });
    await flush();
    expect(markPostMeetingPending).toHaveBeenCalledWith("m1");
    expect(post.runPostMeeting).not.toHaveBeenCalled();
    handlers.ended!({ window: "overlay", everyWindow: true });
    await flush();
    expect(post.runPostMeeting).toHaveBeenCalledWith("m1", { fake: true });
  });

  it("a late report from the second window does not write the marker again once the run was handed over", async () => {
    renderHook(() => usePostMeeting(true));
    await flush();
    handlers.ended!({ window: "launcher", meetingId: "m1", everyWindow: true });
    await flush();
    // the wait for the overlay runs out
    await vi.advanceTimersByTimeAsync(10_000);
    expect(post.runPostMeeting).toHaveBeenCalledTimes(1);
    markPostMeetingPending.mockClear();
    handlers.ended!({ window: "overlay", meetingId: "m1", everyWindow: true });
    await flush();
    expect(markPostMeetingPending).not.toHaveBeenCalled();
  });

  it("starts right away for a meeting ended in one window, and never for a demo", async () => {
    renderHook(() => usePostMeeting(true));
    await flush();
    handlers.ended!({ window: "launcher" });
    await flush();
    expect(post.runPostMeeting).not.toHaveBeenCalled();
    handlers.ended!({ window: "overlay", meetingId: "m2" });
    await flush();
    expect(post.runPostMeeting).toHaveBeenCalledWith("m2", { fake: true });
  });

  describe("the after-meeting speaker pass", () => {
    it("finishes first, for the meeting that ended, and the steps start after it", async () => {
      let done: (changed: boolean) => void = () => {};
      speakers.finishMeetingSpeakers.mockImplementation(() => new Promise<boolean>((resolve) => { done = resolve; }));
      renderHook(() => usePostMeeting(true));
      await flush();
      handlers.ended!({ window: "overlay", meetingId: "m2" });
      await flush();
      expect(speakers.finishMeetingSpeakers).toHaveBeenCalledWith("m2");
      expect(post.runPostMeeting).not.toHaveBeenCalled();
      done(true);
      await flush();
      expect(post.runPostMeeting).toHaveBeenCalledWith("m2", { fake: true });
    });

    it("never holds the steps back for longer than the timeout", async () => {
      speakers.finishMeetingSpeakers.mockImplementation(() => new Promise<boolean>(() => {}));
      renderHook(() => usePostMeeting(true));
      await flush();
      handlers.ended!({ window: "overlay", meetingId: "m2" });
      await vi.advanceTimersByTimeAsync(SPEAKER_PASS_TIMEOUT_MS - 1);
      expect(post.runPostMeeting).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(post.runPostMeeting).toHaveBeenCalledWith("m2", { fake: true });
    });

    it("goes on when the pass fails", async () => {
      speakers.finishMeetingSpeakers.mockRejectedValue(new Error("no such command"));
      renderHook(() => usePostMeeting(true));
      await flush();
      handlers.ended!({ window: "overlay", meetingId: "m2" });
      await flush();
      expect(post.runPostMeeting).toHaveBeenCalledWith("m2", { fake: true });
    });

    it("is not asked for a demo, nor for a meeting picked up after a restart", async () => {
      renderHook(() => usePostMeeting(true));
      await flush();
      handlers.ended!({ window: "launcher" });
      await vi.advanceTimersByTimeAsync(RESUME_DELAY_MS);
      expect(speakers.finishMeetingSpeakers).not.toHaveBeenCalled();
    });
  });

  it("picks up unfinished meetings once, a little after start", async () => {
    const { unmount } = renderHook(() => usePostMeeting(true));
    await vi.advanceTimersByTimeAsync(RESUME_DELAY_MS - 1);
    expect(post.resumePendingPostMeetings).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(post.resumePendingPostMeetings).toHaveBeenCalledTimes(1);
    unmount();
    renderHook(() => usePostMeeting(true));
    await vi.advanceTimersByTimeAsync(RESUME_DELAY_MS * 2);
    expect(post.resumePendingPostMeetings).toHaveBeenCalledTimes(1);
  });

  it("does nothing outside the launcher window", async () => {
    renderHook(() => usePostMeeting(false));
    await vi.advanceTimersByTimeAsync(RESUME_DELAY_MS * 2);
    expect(handlers.ended).toBeUndefined();
    expect(post.resumePendingPostMeetings).not.toHaveBeenCalled();
  });
});
