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
  found: undefined as ((found: unknown) => void) | undefined,
  progress: undefined as ((job: unknown) => void) | undefined,
}));
vi.mock("../../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/ipc")>()),
  getSpeakersInfo: (...args: unknown[]) => h.info(...args),
  startFindSpeakers: (...args: unknown[]) => h.start(...args),
  cancelJob: (...args: unknown[]) => h.cancelJob(...args),
}));
vi.mock("../../lib/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/events")>()),
  onSpeakersFound: (fn: (found: unknown) => void) => {
    h.found = fn;
    return Promise.resolve(() => {});
  },
  onJobProgress: (fn: (job: unknown) => void) => {
    h.progress = fn;
    return Promise.resolve(() => {});
  },
}));

import { FindSpeakers } from "./FindSpeakers";
import { useJobStore } from "../../stores/jobStore";
import type { JobView, SpeakersFound, SpeakersInfo } from "../../lib/types";

const ON: SpeakersInfo = { available: true, reason: null, mode: "find", running_job: null };
const OFF: SpeakersInfo = {
  available: false,
  reason: "The speaker model is not on this PC. Download it in Settings, under Audio and devices.",
  reason_code: "speakers.noModel",
  mode: "find",
  running_job: null,
};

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
    phase: "Telling speakers apart",
    phase_code: "job.phaseFindingSpeakers",
    title: "Planning",
    ...over,
  } as JobView;
}

const found = (over: Partial<SpeakersFound>): SpeakersFound => ({
  meeting_id: "m1",
  title: "Planning",
  kind: "new_version",
  speakers: 2,
  lines: 10,
  version_id: "v2",
  active: true,
  ...over,
});

beforeEach(() => {
  h.info.mockReset().mockResolvedValue(ON);
  h.start.mockReset().mockResolvedValue(job({ status: "queued", progress: 0 }));
  h.cancelJob.mockReset().mockResolvedValue(true);
  useJobStore.setState({ jobs: {}, loaded: true });
});
afterEach(cleanup);

describe("FindSpeakers", () => {
  it("starts the job for this meeting from the button", async () => {
    render(<FindSpeakers meetingId="m1" />);
    const button = await screen.findByRole("button", { name: "Find speakers" });
    await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
    await userEvent.click(button);
    expect(h.start).toHaveBeenCalledWith("m1");
  });

  it("explains on the page why it is off, and does nothing when pressed", async () => {
    h.info.mockResolvedValue(OFF);
    render(<FindSpeakers meetingId="m1" />);
    expect(await screen.findByTestId("find-speakers-reason")).toHaveTextContent("The speaker model is not on this PC");
    const button = screen.getByRole("button", { name: "Find speakers" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(button);
    expect(h.start).not.toHaveBeenCalled();
  });

  it("shows the reason in the hover text of the button", async () => {
    h.info.mockResolvedValue(OFF);
    render(<FindSpeakers meetingId="m1" />);
    await screen.findByTestId("find-speakers-reason");
    await userEvent.hover(screen.getByRole("button", { name: "Find speakers" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("The speaker model is not on this PC");
  });

  it("has a help tip that says it runs on this PC", async () => {
    render(<FindSpeakers meetingId="m1" />);
    const tip = await screen.findByRole("button", { name: "About Tell speakers apart" });
    await userEvent.hover(tip);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Runs on this PC");
  });

  it("is called Match voices when the meeting already has speakers", async () => {
    h.info.mockResolvedValue({ ...ON, mode: "voices" });
    render(<FindSpeakers meetingId="m1" />);
    expect(await screen.findByRole("button", { name: "Match voices" })).toBeInTheDocument();
  });

  it("shows progress with a Cancel that stops the job", async () => {
    useJobStore.setState({ jobs: { j1: job() } });
    render(<FindSpeakers meetingId="m1" />);
    expect(await screen.findByTestId("find-speakers-status")).toHaveTextContent("Telling speakers apart");
    expect(screen.queryByRole("button", { name: "Find speakers" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(h.cancelJob).toHaveBeenCalledWith("j1");
  });

  it("ignores the job of another meeting", async () => {
    useJobStore.setState({ jobs: { j9: job({ id: "j9", meeting_id: "other" }) } });
    render(<FindSpeakers meetingId="m1" />);
    expect(await screen.findByRole("button", { name: "Find speakers" })).toBeInTheDocument();
    expect(screen.queryByTestId("find-speakers-status")).toBeNull();
  });

  it("says what it found when there is a new transcript", async () => {
    render(<FindSpeakers meetingId="m1" />);
    await screen.findByRole("button", { name: "Find speakers" });
    await waitFor(() => expect(h.found).toBeDefined());
    act(() => h.found?.(found({})));
    expect(await screen.findByTestId("find-speakers-result")).toHaveTextContent("The new transcript is in use");
  });

  it("says so when the new transcript is only saved, and when there was one voice", async () => {
    render(<FindSpeakers meetingId="m1" />);
    await waitFor(() => expect(h.found).toBeDefined());
    act(() => h.found?.(found({ active: false })));
    expect(await screen.findByTestId("find-speakers-result")).toHaveTextContent("saved under Versions");
    act(() => h.found?.(found({ kind: "single_speaker", version_id: null })));
    expect(await screen.findByTestId("find-speakers-result")).toHaveTextContent("Only one voice");
  });

  it("shows a progress bar while it runs, and leaves a Recognize people job and its result to its own panel", async () => {
    useJobStore.setState({ jobs: { j1: job() } });
    const { unmount } = render(<FindSpeakers meetingId="m1" />);
    expect(await screen.findByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
    unmount();
    useJobStore.setState({ jobs: { j2: job({ id: "j2", recognize: true }) } });
    render(<FindSpeakers meetingId="m1" />);
    expect(await screen.findByRole("button", { name: "Find speakers" })).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
    await waitFor(() => expect(h.found).toBeDefined());
    act(() => h.found?.({ ...found({ kind: "voices" }), recognize: true, recognized: 1, suggested: 0 }));
    expect(screen.queryByTestId("find-speakers-result")).toBeNull();
  });

  it("does not react to the result of another meeting", async () => {
    render(<FindSpeakers meetingId="m1" />);
    await waitFor(() => expect(h.found).toBeDefined());
    act(() => h.found?.(found({ meeting_id: "other" })));
    expect(screen.queryByTestId("find-speakers-result")).toBeNull();
  });
});
