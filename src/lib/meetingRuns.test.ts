import { afterEach, describe, expect, it } from "vitest";
import { meetingIsStarting, meetingRuns, meetingRunsOrStarts } from "./meetingRuns";
import { useMeetingStore } from "../stores/meetingStore";
import { useDemoStore } from "../demo/demoStore";
import type { Meeting } from "./types";

afterEach(() => {
  useMeetingStore.setState({ activeMeeting: null, meetingStarting: false });
  useDemoStore.setState({ isDemoActive: false });
});

describe("a meeting that runs or is starting", () => {
  it("is neither when idle", () => {
    expect([meetingRuns(), meetingIsStarting(), meetingRunsOrStarts()]).toEqual([false, false, false]);
  });

  it("runs once it has an active meeting", () => {
    useMeetingStore.setState({ activeMeeting: { id: "m" } as Meeting });
    expect([meetingRuns(), meetingIsStarting(), meetingRunsOrStarts()]).toEqual([true, false, true]);
  });

  it("is starting while its setup is under way (no active meeting yet)", () => {
    useMeetingStore.setState({ meetingStarting: true });
    expect([meetingRuns(), meetingIsStarting(), meetingRunsOrStarts()]).toEqual([false, true, true]);
  });

  it("never counts a demo's fake meeting as running", () => {
    useDemoStore.setState({ isDemoActive: true });
    useMeetingStore.setState({ activeMeeting: { id: "demo-meeting" } as Meeting });
    expect([meetingRuns(), meetingRunsOrStarts()]).toEqual([false, false]);
  });
});
