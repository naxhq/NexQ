import { describe, expect, it, vi } from "vitest";
import { cleanupEffect, onSummarySaved, publishSummarySaved } from "./meetingUpdates";
import type { RetentionTotals } from "./types";

const totals = (over: Partial<RetentionTotals> = {}): RetentionTotals => ({
  audio_meetings: 0,
  audio_files: 0,
  audio_bytes: 0,
  transcript_meetings: 0,
  transcript_segments: 0,
  transcript_bytes: 0,
  deleted_meetings: 0,
  deleted_bytes: 0,
  failed: 0,
  ...over,
});

describe("what a clean-up did to one meeting", () => {
  it("tells a deleted meeting from a changed one from an untouched one", () => {
    const t = totals({ meeting_ids: ["a", "b"], deleted_meeting_ids: ["b"] });
    expect(cleanupEffect(t, "a")).toBe("changed");
    expect(cleanupEffect(t, "b")).toBe("gone");
    expect(cleanupEffect(t, "c")).toBeNull();
  });

  it("reads a run from an older build (no ids) as touching nothing", () => {
    expect(cleanupEffect(totals(), "a")).toBeNull();
  });
});

describe("a saved summary", () => {
  it("reaches the listeners and stops after the way out is used", () => {
    const seen = vi.fn();
    const stop = onSummarySaved(seen);
    publishSummarySaved("m1", "Overview");
    expect(seen).toHaveBeenCalledWith({ meetingId: "m1", summary: "Overview" });
    stop();
    publishSummarySaved("m1", "Again");
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
