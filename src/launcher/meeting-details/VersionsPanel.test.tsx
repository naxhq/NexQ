import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({ setActiveTranscriptVersion: vi.fn(), deleteTranscriptVersion: vi.fn(), cancelJob: vi.fn(), retryJob: vi.fn(), dismissJob: vi.fn() }));
vi.mock("../../lib/ipc", () => ipc);
vi.mock("../../stores/toastStore", () => ({ showToast: vi.fn() }));

import { VersionsPanel } from "./VersionsPanel";
import { useJobStore } from "../../stores/jobStore";
import { showToast } from "../../stores/toastStore";
import type { JobView, RetranscribeInfo, TranscriptVersion } from "../../lib/types";

const v = (id: string, over: Partial<TranscriptVersion> = {}): TranscriptVersion => ({
  id,
  meeting_id: "m1",
  label: id === "live" ? "Live" : "Transcribed again · Deepgram nova-3",
  source: id === "live" ? "live" : "retranscribe",
  provider: id === "live" ? null : "deepgram",
  model: id === "live" ? null : "nova-3",
  language: null,
  created_at: "2026-11-10T11:00:00Z",
  status: "ready",
  is_active: id === "live",
  line_count: 120,
  word_count: 1500,
  edited_count: id === "live" ? 3 : 0,
  ...over,
});
const job = (id: string, meeting: string, over: Partial<JobView> = {}): JobView => ({
  id,
  kind: "retranscribe",
  meeting_id: meeting,
  status: "running",
  progress: 0.42,
  provider: "deepgram",
  error: null,
  created_at: "2026-11-10T11:00:00Z",
  updated_at: "2026-11-10T11:00:00Z",
  phase: "Transcribing",
  waiting: null,
  title: "T",
  local: false,
  workspace_id: null,
  ...over,
});
const VERSIONS = [v("again"), v("live")];
const AVAILABLE: RetranscribeInfo = { available: true, reason: null, layout: "split", running_job: null };

function mount(over: Partial<React.ComponentProps<typeof VersionsPanel>> = {}) {
  const props = {
    open: true,
    onClose: vi.fn(),
    meetingId: "m1",
    versions: VERSIONS,
    onVersions: vi.fn(),
    onSwitched: vi.fn(),
    onCompare: vi.fn(),
    info: AVAILABLE,
    onTranscribeAgain: vi.fn(),
    ...over,
  };
  render(<VersionsPanel {...props} />);
  return props;
}

beforeEach(() => {
  useJobStore.setState({ jobs: {}, loaded: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the list of transcripts", () => {
  it("lists every version, marks the one in use, and shows where each came from and what edits it has", () => {
    mount();
    const rows = screen.getAllByTestId("version-row");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText("Transcribed again · Deepgram nova-3")).toBeTruthy();
    expect(within(rows[0]).getByText("Transcribed again with Deepgram nova-3")).toBeTruthy();
    expect(within(rows[0]).queryByText("In use")).toBeNull();
    expect(within(rows[1]).getByText("In use")).toBeTruthy();
    expect(within(rows[1]).getByText(/3 edited/)).toBeTruthy();
    expect(within(rows[1]).getByText(/120 lines · 1,500 words/)).toBeTruthy();
  });

  it("the one in use can be neither switched to nor deleted", () => {
    mount();
    const live = screen.getAllByTestId("version-row")[1];
    expect(within(live).queryByRole("button")).toBeNull();
  });

  it("switching asks the file, hands over the new list, and tells the window which one is in use now", async () => {
    const next = [v("again", { is_active: true }), v("live", { is_active: false })];
    ipc.setActiveTranscriptVersion.mockResolvedValue(next);
    const props = mount();
    await userEvent.click(screen.getByRole("button", { name: "Use this transcript" }));
    expect(ipc.setActiveTranscriptVersion).toHaveBeenCalledWith("m1", "again");
    expect(props.onVersions).toHaveBeenCalledWith(next);
    expect(props.onSwitched).toHaveBeenCalledWith(expect.objectContaining({ id: "again", is_active: true }));
  });

  it("says why when a switch fails", async () => {
    ipc.setActiveTranscriptVersion.mockRejectedValue("That transcript did not finish, so it can not be used.");
    const props = mount();
    await userEvent.click(screen.getByRole("button", { name: "Use this transcript" }));
    expect(showToast).toHaveBeenCalledWith("That transcript did not finish, so it can not be used.", "error");
    expect(props.onSwitched).not.toHaveBeenCalled();
  });

  it("compares a version with the one in use", async () => {
    const props = mount();
    await userEvent.click(screen.getByRole("button", { name: /Compare with the one in use/ }));
    expect(props.onCompare).toHaveBeenCalledWith("live", "again");
  });
});

describe("deleting a version", () => {
  it("asks first, and a no deletes nothing", async () => {
    mount();
    await userEvent.click(screen.getByRole("button", { name: /Delete the transcript/ }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete this transcript?" });
    expect(dialog.textContent).toContain("removed for good");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(ipc.deleteTranscriptVersion).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("deletes after a yes, and shows the list that is left", async () => {
    ipc.deleteTranscriptVersion.mockResolvedValue([v("live")]);
    const props = mount();
    await userEvent.click(screen.getByRole("button", { name: /Delete the transcript/ }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete transcript" }));
    expect(ipc.deleteTranscriptVersion).toHaveBeenCalledWith("m1", "again");
    expect(props.onVersions).toHaveBeenCalledWith([expect.objectContaining({ id: "live" })]);
  });
});

describe("transcribing again", () => {
  it("is offered when the recording is there", async () => {
    const props = mount();
    await userEvent.click(screen.getByRole("button", { name: "Transcribe again" }));
    expect(props.onTranscribeAgain).toHaveBeenCalledTimes(1);
  });

  it("is off, with the reason shown, when the recording is gone", () => {
    mount({ info: { available: false, reason: "The recording of this meeting is gone, so it can not be transcribed again.", layout: "mixed", running_job: null } });
    expect(screen.getByRole("button", { name: "Transcribe again" })).toBeDisabled();
    expect(screen.getByTestId("retranscribe-reason").textContent).toContain("is gone");
  });

  it("shows the job that is working on this meeting, and not another meeting's", () => {
    useJobStore.setState({ jobs: { a: job("a", "m1"), b: job("b", "other") }, loaded: true });
    mount();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("42%");
  });

  it("a running job shows the spinner and Cancel, a waiting one only Cancel", async () => {
    useJobStore.setState({ jobs: { a: job("a", "m1"), b: job("b", "m1", { status: "queued", waiting: "Waiting for your meeting to end" }) }, loaded: true });
    mount();
    const rows = screen.getAllByTestId("again-job");
    expect(rows[0].querySelector(".animate-spin")).not.toBeNull();
    expect(rows[1].querySelector(".animate-spin")).toBeNull();
    expect(within(rows[1]).getByText("Waiting for your meeting to end")).toBeTruthy();
    await userEvent.click(within(rows[1]).getByRole("button", { name: "Cancel" }));
    expect(ipc.cancelJob).toHaveBeenCalledWith("b");
    expect(within(rows[1]).queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("a failed job shows its error with Retry and Remove, and no spinner or Cancel", async () => {
    useJobStore.setState({ jobs: { a: job("a", "m1", { status: "failed", error: "Deepgram refused the key." }) }, loaded: true });
    mount();
    const row = screen.getByTestId("again-job");
    expect(row.querySelector(".animate-spin")).toBeNull();
    expect(within(row).getByText("Deepgram refused the key.")).toBeTruthy();
    expect(within(row).queryByRole("button", { name: "Cancel" })).toBeNull();
    await userEvent.click(within(row).getByRole("button", { name: "Retry" }));
    expect(ipc.retryJob).toHaveBeenCalledWith("a");
    await userEvent.click(within(row).getByRole("button", { name: "Remove" }));
    expect(ipc.dismissJob).toHaveBeenCalledWith("a");
  });

  it("an interrupted job can be retried or removed too", () => {
    useJobStore.setState({ jobs: { a: job("a", "m1", { status: "interrupted" }) }, loaded: true });
    mount();
    const row = screen.getByTestId("again-job");
    expect(within(row).getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(within(row).getByRole("button", { name: "Remove" })).toBeTruthy();
    expect(row.querySelector(".animate-spin")).toBeNull();
  });
});
