import { beforeEach, describe, expect, it, vi } from "vitest";

const startRecognizePeople = vi.fn();
vi.mock("./ipc", () => ({ startRecognizePeople: (...a: unknown[]) => startRecognizePeople(...a) }));

import { recognizeFinished, recognizeJobOf, recognizePeopleIn, recognizeStepText } from "./recognizePeople";
import { useJobStore } from "../stores/jobStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useRecognizeStore } from "../stores/recognizeStore";
import { useToastStore } from "../stores/toastStore";
import type { JobView, SpeakersFound } from "./types";

function job(over: Partial<JobView> = {}): JobView {
  return {
    id: "j1", kind: "speakers", meeting_id: "m1", status: "running", progress: 0.4, provider: null, error: null,
    created_at: "2026-12-07T10:00:00Z", updated_at: "2026-12-07T10:00:00Z", phase: null, waiting: null, title: "Budget call",
    local: true, workspace_id: null, recognize: true, step: null, ...over,
  };
}

function found(over: Partial<SpeakersFound> = {}): SpeakersFound {
  return { meeting_id: "m1", title: "Budget call", kind: "voices", speakers: 4, lines: 0, version_id: null, active: false, recognize: true, review_ready: true, ...over };
}

beforeEach(() => {
  startRecognizePeople.mockReset();
  useRecognizeStore.setState({ reviewFor: null, ready: {}, changed: null });
  useMeetingStore.setState({ currentView: "launcher", selectedMeetingId: null });
});

describe("recognizeStepText", () => {
  it("names the step a run is in, with the count while voices are read", () => {
    expect(recognizeStepText(job({ step: { code: "separate" } }))).toBe("Separating voices");
    expect(recognizeStepText(job({ step: { code: "read", done: 4, total: 11 } }))).toBe("Reading voices 4/11");
    expect(recognizeStepText(job({ step: { code: "match" } }))).toBe("Matching");
  });

  it("never counts past the total, and drops the count when there is none", () => {
    expect(recognizeStepText(job({ step: { code: "read", done: 15, total: 11 } }))).toBe("Reading voices 11/11");
    expect(recognizeStepText(job({ step: { code: "read" } }))).toBe("Reading voices");
  });

  it("without a step (a phase has no counts) says the phase the backend names, else that it is working", () => {
    expect(recognizeStepText(job({ step: undefined, phase: "Matching with people", phase_code: null }))).toBe("Matching with people");
    expect(recognizeStepText(job({ step: undefined, phase: null }))).toBe("Recognizing people");
  });

  it("says it is working before the first step is known", () => {
    expect(recognizeStepText(job({ step: null }))).toBe("Recognizing people");
  });
});

describe("recognizeJobOf", () => {
  it("finds the open Recognize job of a meeting, and no other job", () => {
    const jobs = {
      a: job({ id: "a", meeting_id: "m2" }),
      b: job({ id: "b", recognize: false }),
      c: job({ id: "c", kind: "retranscribe" }),
      e: job({ id: "e" }),
    };
    expect(recognizeJobOf(jobs, "m1")?.id).toBe("e");
    expect(recognizeJobOf(jobs, "m3")).toBeNull();
  });

  it("keeps a stopped run: it shows Retry", () => {
    expect(recognizeJobOf({ a: job({ id: "a", status: "failed" }) }, "m1")?.id).toBe("a");
  });
});

describe("recognizePeopleIn", () => {
  it("starts the job and tracks it", async () => {
    startRecognizePeople.mockResolvedValue(job({ id: "j9" }));
    await recognizePeopleIn("m1");
    expect(startRecognizePeople).toHaveBeenCalledWith("m1");
    expect(useJobStore.getState().jobs["j9"]).toBeTruthy();
  });

  it("says a refusal in a toast", async () => {
    startRecognizePeople.mockRejectedValue(new Error("There is no recording."));
    await recognizePeopleIn("m1");
    expect(useToastStore.getState().toasts.some((t) => t.type === "error")).toBe(true);
  });
});

describe("recognizeFinished", () => {
  it("opens the review at once when the person is looking at that meeting", () => {
    useMeetingStore.setState({ currentView: "launcher", selectedMeetingId: "m1" });
    const toast = vi.fn();
    recognizeFinished(found(), toast);
    expect(useRecognizeStore.getState().reviewFor).toBe("m1");
    expect(useRecognizeStore.getState().ready["m1"]).toBe(true);
    expect(toast).not.toHaveBeenCalled();
  });

  it("offers the review in a toast when the person is somewhere else, and the toast opens that meeting and the review", () => {
    useMeetingStore.setState({ currentView: "launcher", selectedMeetingId: "m2" });
    const toast = vi.fn();
    recognizeFinished(found(), toast);
    expect(useRecognizeStore.getState().reviewFor).toBeNull();
    expect(useRecognizeStore.getState().ready["m1"]).toBe(true);
    expect(toast).toHaveBeenCalledTimes(1);
    const [message, action] = toast.mock.calls[0];
    expect(message).toContain("Budget call");
    expect(action.label).toBe("Review");
    action.onClick();
    expect(useMeetingStore.getState().selectedMeetingId).toBe("m1");
    expect(useRecognizeStore.getState().reviewFor).toBe("m1");
  });

  it("is a toast, not a review, when the person is in the overlay", () => {
    useMeetingStore.setState({ currentView: "overlay", selectedMeetingId: "m1" });
    const toast = vi.fn();
    recognizeFinished(found(), toast);
    expect(useRecognizeStore.getState().reviewFor).toBeNull();
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it("says there is nothing to review, with no review and no action, when the run found nothing", () => {
    useMeetingStore.setState({ currentView: "launcher", selectedMeetingId: "m1" });
    const toast = vi.fn();
    recognizeFinished(found({ review_ready: false }), toast);
    expect(useRecognizeStore.getState().reviewFor).toBeNull();
    expect(useRecognizeStore.getState().ready["m1"]).toBeUndefined();
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][1]).toBeUndefined();
  });
});
