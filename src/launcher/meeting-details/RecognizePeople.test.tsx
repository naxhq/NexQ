import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
}));

const h = vi.hoisted(() => ({
  info: vi.fn(),
  start: vi.fn(),
  cancelJob: vi.fn(),
  openPeople: vi.fn(),
  found: undefined as ((found: unknown) => void) | undefined,
}));
vi.mock("../../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/ipc")>()),
  getRecognizeInfo: (...args: unknown[]) => h.info(...args),
  startRecognizePeople: (...args: unknown[]) => h.start(...args),
  cancelJob: (...args: unknown[]) => h.cancelJob(...args),
}));
vi.mock("../../lib/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/events")>()),
  onSpeakersFound: (fn: (found: unknown) => void) => {
    h.found = fn;
    return Promise.resolve(() => {});
  },
  onJobProgress: () => Promise.resolve(() => {}),
}));
vi.mock("../../settings/peopleSettings", () => ({ openPeopleSettings: () => h.openPeople() }));

import { RecognizePeople } from "./RecognizePeople";
import { useJobStore } from "../../stores/jobStore";
import { useConfigStore } from "../../stores/configStore";
import { DEFAULT_SPEAKERS } from "../../lib/speakers";
import type { JobView, SpeakersFound, SpeakersInfo } from "../../lib/types";

const ON: SpeakersInfo = { available: true, reason: null, mode: "recognize", running_job: null };

function job(over: Partial<JobView> = {}): JobView {
  return {
    id: "j1",
    kind: "speakers",
    meeting_id: "m1",
    status: "running",
    progress: 0.4,
    provider: "speaker_model",
    error: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    phase: "Recognizing people",
    phase_code: "job.phaseRecognizing",
    title: "Planning",
    recognize: true,
    ...over,
  } as JobView;
}

const found = (over: Partial<SpeakersFound>): SpeakersFound => ({
  meeting_id: "m1", title: "Planning", kind: "voices", speakers: 2, lines: 0, version_id: null, active: false, recognize: true, recognized: 2, suggested: 0, people: [{ person_id: "p1", name: "Ana", kind: "matched" }, { person_id: "p2", name: "Bo", kind: "matched" }], ...over,
});

const setMemory = (on: boolean) => useConfigStore.setState({ speakers: { ...DEFAULT_SPEAKERS, enabled: on, recognizePeople: on } });

beforeEach(() => {
  h.info.mockReset().mockResolvedValue(ON);
  h.start.mockReset().mockResolvedValue(job({ status: "queued", progress: 0 }));
  h.cancelJob.mockReset().mockResolvedValue(true);
  h.openPeople.mockReset();
  h.found = undefined;
  useJobStore.setState({ jobs: {}, loaded: true });
  setMemory(true);
});
afterEach(() => {
  cleanup();
  setMemory(false);
});

describe("RecognizePeople", () => {
  it("starts the job for this meeting from the button", async () => {
    render(<RecognizePeople meetingId="m1" />);
    const button = await screen.findByRole("button", { name: "Recognize people" });
    await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
    await userEvent.click(button);
    expect(h.start).toHaveBeenCalledWith("m1");
  });

  it("is off with speaker memory off: it says to turn the setting on, has a button that opens it, and does nothing when pressed", async () => {
    setMemory(false);
    h.info.mockResolvedValue({ ...ON, available: false, reason: "x", reason_code: "speakers.memoryOff" });
    render(<RecognizePeople meetingId="m1" />);
    expect(await screen.findByTestId("recognize-people-reason")).toHaveTextContent('Turn on "Recognize people I\'ve named" in Settings to use this.');
    const button = screen.getByRole("button", { name: "Recognize people" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(button);
    expect(h.start).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Open Settings" }));
    expect(h.openPeople).toHaveBeenCalledTimes(1);
  });

  it("shows the reason in the hover text when the meeting cannot be done (no recording)", async () => {
    h.info.mockResolvedValue({ available: false, reason: "This meeting has no recording, so its speakers can not be found.", reason_code: "speakers.noRecording", mode: "recognize", running_job: null });
    render(<RecognizePeople meetingId="m1" />);
    await screen.findByTestId("recognize-people-reason");
    await userEvent.hover(screen.getByRole("button", { name: "Recognize people" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("no recording");
  });

  it("has a help tip that says it runs on this PC and keeps named speakers", async () => {
    render(<RecognizePeople meetingId="m1" />);
    const tip = await screen.findByRole("button", { name: "About Recognize people" });
    await userEvent.hover(tip);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Speakers you named keep their names");
  });

  it("shows a progress bar and a Cancel that stops the job while it runs", async () => {
    useJobStore.setState({ jobs: { j1: job() } });
    render(<RecognizePeople meetingId="m1" />);
    expect(await screen.findByTestId("recognize-people-status")).toHaveTextContent("Recognizing people");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    expect(screen.queryByRole("button", { name: "Recognize people" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(h.cancelJob).toHaveBeenCalledWith("j1");
  });

  it("ignores the job of another meeting and a Find speakers job of this one", async () => {
    useJobStore.setState({ jobs: { j9: job({ id: "j9", meeting_id: "other" }), j8: job({ id: "j8", recognize: false }) } });
    render(<RecognizePeople meetingId="m1" />);
    expect(await screen.findByRole("button", { name: "Recognize people" })).toBeInTheDocument();
    expect(screen.queryByTestId("recognize-people-status")).toBeNull();
  });

  it("says who was recognized when it is done, and ignores other meetings and Find speakers results", async () => {
    render(<RecognizePeople meetingId="m1" />);
    await waitFor(() => expect(h.found).toBeDefined());
    act(() => h.found?.(found({ meeting_id: "other" })));
    act(() => h.found?.(found({ recognize: false })));
    expect(screen.queryByTestId("recognize-people-result")).toBeNull();
    act(() => h.found?.(found({})));
    expect(await screen.findByTestId("recognize-people-result")).toHaveTextContent('"Planning": Recognized Ana and Bo.');
    act(() => h.found?.(found({ recognized: 0, suggested: 0, people: [], unheard: 1 })));
    expect(await screen.findByTestId("recognize-people-result")).toHaveTextContent('Nothing learned in "Planning": the speakers you named have too little speech');
  });
});
