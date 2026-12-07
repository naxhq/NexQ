import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobView } from "../../lib/types";

const ipc = vi.hoisted(() => ({
  cancelJob: vi.fn(async () => true),
  retryJob: vi.fn(async () => true),
  dismissJob: vi.fn(async () => true),
  listJobs: vi.fn(async () => [] as unknown[]),
}));
vi.mock("../../lib/ipc", () => ipc);

import { useJobStore } from "../../stores/jobStore";
import { JobRows } from "./JobRows";

function job(over: Partial<JobView> = {}): JobView {
  return {
    id: "j1",
    kind: "import",
    meeting_id: null,
    status: "running",
    progress: 0.42,
    provider: "deepgram",
    error: null,
    created_at: "2026-02-10T10:00:00Z",
    updated_at: "2026-02-10T10:00:00Z",
    phase: "Transcribing",
    waiting: null,
    title: "Budget call",
    local: false,
    workspace_id: "general",
    ...over,
  };
}

beforeEach(() => {
  Object.values(ipc).forEach((f) => f.mockClear());
  useJobStore.setState({ jobs: {}, ended: {}, loaded: true });
});
afterEach(() => cleanup());

describe("the job rows of the meetings list", () => {
  it("shows nothing when there is no job", () => {
    const { container } = render(<JobRows />);
    expect(container).toBeEmptyDOMElement();
  });

  it("a running import shows its progress and a Cancel that stops it", () => {
    useJobStore.getState().apply(job());
    render(<JobRows />);
    expect(screen.getByText("Budget call")).toBeInTheDocument();
    expect(screen.getByText("Transcribing… 42%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Budget call progress" })).toHaveAttribute("aria-valuenow", "42");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(ipc.cancelJob).toHaveBeenCalledWith("j1");
  });

  it("follows the job as the backend reports it, and the row goes when it is done", () => {
    render(<JobRows />);
    act(() => useJobStore.getState().apply(job({ progress: 0.1, phase: "Reading the file" })));
    expect(screen.queryByText("Reading the file… 10%")).not.toBeNull();
    act(() => useJobStore.getState().apply(job({ progress: 0.7 })));
    expect(screen.queryByText("Transcribing… 70%")).not.toBeNull();
    act(() => useJobStore.getState().apply(job({ status: "done", progress: 1, meeting_id: "m9" })));
    expect(screen.queryByText("Budget call")).toBeNull();
  });

  it("a job waiting for a meeting to end says so and can still be cancelled", () => {
    useJobStore.getState().apply(job({ status: "queued", progress: 0, waiting: "Waiting for your meeting to end", local: true }));
    render(<JobRows />);
    expect(screen.getByText("Waiting for your meeting to end")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(ipc.cancelJob).toHaveBeenCalledWith("j1");
  });

  it("a failed job shows the reason with Retry and a way to remove it", () => {
    useJobStore.getState().apply(job({ status: "failed", error: "Deepgram did not accept the API key. Check it in Settings." }));
    render(<JobRows />);
    expect(screen.getByRole("alert")).toHaveTextContent("Deepgram did not accept the API key. Check it in Settings.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(ipc.retryJob).toHaveBeenCalledWith("j1");
    fireEvent.click(screen.getByRole("button", { name: "Remove Budget call from the list" }));
    expect(ipc.dismissJob).toHaveBeenCalledWith("j1");
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });

  it("a job interrupted by a restart says Interrupted and offers Retry", () => {
    useJobStore.getState().apply(job({ status: "interrupted", error: "NexQ closed while this was running." }));
    render(<JobRows />);
    expect(screen.getByText(/Interrupted · Retry/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(ipc.retryJob).toHaveBeenCalledWith("j1");
  });

  it("lists several jobs oldest first", () => {
    useJobStore.getState().apply(job({ id: "b", title: "Second", created_at: "2026-02-10T11:00:00Z" }));
    useJobStore.getState().apply(job({ id: "a", title: "First", created_at: "2026-02-10T10:00:00Z", status: "queued", progress: 0 }));
    render(<JobRows />);
    const titles = screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label")?.split(":")[0]);
    expect(titles).toEqual(["First", "Second"]);
  });

  it("loads the open jobs the backend has (after a restart)", async () => {
    ipc.listJobs.mockResolvedValueOnce([job({ status: "interrupted" }), job({ id: "old", status: "done" })]);
    await useJobStore.getState().load();
    expect(Object.keys(useJobStore.getState().jobs)).toEqual(["j1"]);
  });
});
