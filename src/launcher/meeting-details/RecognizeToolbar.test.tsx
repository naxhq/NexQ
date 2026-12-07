import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
}));

const ipc = vi.hoisted(() => ({
  getRecognizeInfo: vi.fn(),
  startRecognizePeople: vi.fn(),
  cancelJob: vi.fn(),
  retryJob: vi.fn(),
  dismissJob: vi.fn(),
}));
vi.mock("../../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/ipc")>()),
  getRecognizeInfo: (...a: unknown[]) => ipc.getRecognizeInfo(...a),
  startRecognizePeople: (...a: unknown[]) => ipc.startRecognizePeople(...a),
  cancelJob: (...a: unknown[]) => ipc.cancelJob(...a),
  retryJob: (...a: unknown[]) => ipc.retryJob(...a),
  dismissJob: (...a: unknown[]) => ipc.dismissJob(...a),
}));

import { RecognizeToolbar } from "./RecognizeToolbar";
import * as peopleSettings from "../../settings/peopleSettings";
import { DEFAULT_SPEAKERS } from "../../lib/speakers";
import { useConfigStore } from "../../stores/configStore";
import { useJobStore } from "../../stores/jobStore";
import { useRecognizeStore } from "../../stores/recognizeStore";
import { useToastStore } from "../../stores/toastStore";
import type { JobView } from "../../lib/types";

const job = (over: Partial<JobView> = {}): JobView => ({
  id: "j1", kind: "speakers", meeting_id: "m1", status: "running", progress: 0.36, provider: null, error: null,
  created_at: "2026-12-07T10:00:00Z", updated_at: "2026-12-07T10:00:00Z", phase: null, waiting: null, title: "Budget call",
  local: true, workspace_id: null, recognize: true, step: { code: "read", done: 4, total: 11 }, ...over,
});

const memory = (on: boolean) => useConfigStore.setState({ speakers: { ...DEFAULT_SPEAKERS, enabled: on, recognizePeople: on } });

beforeEach(() => {
  ipc.getRecognizeInfo.mockReset().mockResolvedValue({ available: true, reason: null, mode: "recognize", running_job: null });
  ipc.startRecognizePeople.mockReset().mockImplementation(async () => job({ status: "queued", progress: 0, step: null }));
  ipc.cancelJob.mockReset().mockResolvedValue(true);
  ipc.retryJob.mockReset().mockResolvedValue(true);
  ipc.dismissJob.mockReset().mockResolvedValue(true);
  memory(true);
  useJobStore.setState({ jobs: {}, loaded: true });
  useRecognizeStore.setState({ reviewFor: null, ready: {}, changed: null });
  useToastStore.setState({ toasts: [] });
});
afterEach(cleanup);

const recognizeButton = () => screen.getByRole("button", { name: "Recognize people" });

describe("RecognizeToolbar, nothing running", () => {
  it("says how many speakers there are and how many are named, with one primary action and one help", async () => {
    render(<RecognizeToolbar meetingId="m1" speakers={11} named={4} />);
    expect(screen.getByTestId("recognize-counts")).toHaveTextContent("11 speakers, 4 named");
    await waitFor(() => expect(recognizeButton()).not.toHaveAttribute("aria-disabled"));
    expect(screen.getAllByRole("button", { name: "Recognize people" })).toHaveLength(1);
    expect(screen.queryByTestId("recognize-off")).toBeNull();
    expect(screen.queryByTestId("recognize-progress")).toBeNull();
  });

  it("says 'No speakers yet' before there are any, and the singular for one", () => {
    const { rerender } = render(<RecognizeToolbar meetingId="m1" speakers={0} named={0} />);
    expect(screen.getByTestId("recognize-counts")).toHaveTextContent("No speakers yet");
    rerender(<RecognizeToolbar meetingId="m1" speakers={1} named={0} />);
    expect(screen.getByTestId("recognize-counts")).toHaveTextContent("1 speaker, 0 named");
  });

  it("starts one run for this meeting when it is pressed", async () => {
    render(<RecognizeToolbar meetingId="m1" speakers={3} named={1} />);
    await waitFor(() => expect(recognizeButton()).not.toHaveAttribute("aria-disabled"));
    await userEvent.click(recognizeButton());
    await waitFor(() => expect(ipc.startRecognizePeople).toHaveBeenCalledWith("m1"));
    expect(ipc.startRecognizePeople).toHaveBeenCalledTimes(1);
  });

  it("is disabled with the reason as its hover help when there is no recording, and does not start", async () => {
    ipc.getRecognizeInfo.mockResolvedValue({ available: false, reason: "This meeting has no recording.", reason_code: "", mode: "recognize", running_job: null });
    render(<RecognizeToolbar meetingId="m1" speakers={3} named={1} />);
    await waitFor(() => expect(recognizeButton()).toHaveAttribute("aria-disabled", "true"));
    await userEvent.click(recognizeButton());
    expect(ipc.startRecognizePeople).not.toHaveBeenCalled();
    await userEvent.hover(recognizeButton());
    expect(await screen.findByText("This meeting has no recording.")).toBeInTheDocument();
    // The button has no title: the help is the app's own tooltip.
    expect(recognizeButton()).not.toHaveAttribute("title");
  });

  it("with the setting off explains it in one row and links to the setting, and starts nothing", async () => {
    memory(false);
    const openSettings = vi.spyOn(peopleSettings, "openPeopleSettings").mockImplementation(() => {});
    render(<RecognizeToolbar meetingId="m1" speakers={3} named={1} />);
    expect(screen.getByTestId("recognize-off")).toHaveTextContent("Turn on");
    expect(recognizeButton()).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(recognizeButton());
    expect(ipc.startRecognizePeople).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Open Settings" }));
    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });

  it("follows the backend when it says the setting is off, even if the window thinks it is on", async () => {
    ipc.getRecognizeInfo.mockResolvedValue({ available: false, reason: "Turn it on.", reason_code: "speakers.memoryOff", mode: "recognize", running_job: null });
    render(<RecognizeToolbar meetingId="m1" speakers={3} named={1} />);
    expect(await screen.findByTestId("recognize-off")).toBeInTheDocument();
    await userEvent.click(recognizeButton());
    expect(ipc.startRecognizePeople).not.toHaveBeenCalled();
  });

  it.each([
    ["a live meeting", "speakers.meetingLive", "This meeting is still being recorded. Use Recognize people when it has ended."],
    ["a missing speaker model", "speakers.noModel", "The speaker model is not on this PC. Download it in Settings, under Speakers & People."],
    ["a run already going", "speakers.alreadyRunning", "Recognize people is already working on this meeting."],
  ])("is disabled for %s with the backend's sentence as its hover help, and no settings row", async (_name, code, message) => {
    ipc.getRecognizeInfo.mockResolvedValue({ available: false, reason: message, reason_code: code, mode: "recognize", running_job: null });
    render(<RecognizeToolbar meetingId="m1" speakers={3} named={1} />);
    await waitFor(() => expect(recognizeButton()).toHaveAttribute("aria-disabled", "true"));
    expect(screen.queryByTestId("recognize-off")).toBeNull();
    await userEvent.hover(recognizeButton());
    expect(await screen.findByText(message)).toBeInTheDocument();
    await userEvent.click(recognizeButton());
    expect(ipc.startRecognizePeople).not.toHaveBeenCalled();
  });

  it("offers 'Review results' again after the review was skipped, and it opens the review", async () => {
    act(() => useRecognizeStore.getState().markReady("m1"));
    render(<RecognizeToolbar meetingId="m1" speakers={3} named={1} />);
    await userEvent.click(screen.getByRole("button", { name: "Review results" }));
    expect(useRecognizeStore.getState().reviewFor).toBe("m1");
  });

  it("has no 'Review results' for another meeting's run", () => {
    act(() => useRecognizeStore.getState().markReady("m2"));
    render(<RecognizeToolbar meetingId="m1" speakers={3} named={1} />);
    expect(screen.queryByRole("button", { name: "Review results" })).toBeNull();
  });
});

describe("RecognizeToolbar, running", () => {
  it("turns the button into a determinate progress control with the step, the percent and Cancel", async () => {
    useJobStore.setState({ jobs: { j1: job() }, loaded: true });
    render(<RecognizeToolbar meetingId="m1" speakers={11} named={4} />);
    const bar = screen.getByRole("progressbar", { name: "Recognize people progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "36");
    expect(bar).toHaveAttribute("aria-valuetext", "Reading voices 4/11");
    expect(bar).toHaveTextContent("Reading voices 4/11");
    expect(bar).toHaveTextContent("36%");
    expect(screen.queryByRole("button", { name: "Recognize people" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(ipc.cancelJob).toHaveBeenCalledWith("j1");
  });

  it("follows the steps as the job moves on", () => {
    useJobStore.setState({ jobs: { j1: job({ progress: 0.05, step: { code: "separate" } }) }, loaded: true });
    render(<RecognizeToolbar meetingId="m1" speakers={0} named={0} />);
    expect(screen.getByRole("progressbar")).toHaveTextContent("Separating voices");
    act(() => useJobStore.setState({ jobs: { j1: job({ progress: 0.9, step: { code: "match" } }) } }));
    expect(screen.getByRole("progressbar")).toHaveTextContent("Matching");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "90");
  });

  it("shows no progress bar for another meeting's run", async () => {
    useJobStore.setState({ jobs: { j1: job({ meeting_id: "m2" }) }, loaded: true });
    render(<RecognizeToolbar meetingId="m1" speakers={3} named={1} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    await waitFor(() => expect(recognizeButton()).not.toHaveAttribute("aria-disabled"));
  });
});

describe("RecognizeToolbar, stopped", () => {
  it("says it stopped and offers Retry and Remove", async () => {
    useJobStore.setState({ jobs: { j1: job({ status: "failed", error: "Out of memory", step: null }) }, loaded: true });
    render(<RecognizeToolbar meetingId="m1" speakers={3} named={1} />);
    expect(screen.getByTestId("recognize-stopped")).toHaveTextContent("Recognizing people stopped");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(ipc.retryJob).toHaveBeenCalledWith("j1");
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(ipc.dismissJob).toHaveBeenCalledWith("j1");
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});
