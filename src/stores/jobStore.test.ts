import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobView } from "../lib/types";

const h = vi.hoisted(() => ({
  release: undefined as ((list: unknown[]) => void) | undefined,
  fail: undefined as ((err: Error) => void) | undefined,
}));

vi.mock("../lib/ipc", () => ({
  listJobs: () =>
    new Promise<unknown[]>((resolve, reject) => {
      h.release = resolve;
      h.fail = reject;
    }),
}));

import { useJobStore } from "./jobStore";

function job(id: string, status: JobView["status"], progress = 0): JobView {
  return {
    id,
    kind: "import",
    meeting_id: status === "done" ? "m1" : null,
    status,
    progress,
    provider: null,
    error: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    phase: null,
    waiting: null,
    title: id,
    local: true,
    workspace_id: null,
  };
}

beforeEach(() => {
  useJobStore.setState({ jobs: {}, loaded: false });
});

describe("jobStore", () => {
  it("a job that finishes while the list is being read does not come back as running", async () => {
    const loading = useJobStore.getState().load();
    // The report is newer than the list the backend is about to hand over.
    useJobStore.getState().apply(job("a", "done", 1));
    h.release?.([job("a", "running", 0.5), job("b", "queued")]);
    await loading;
    expect(Object.keys(useJobStore.getState().jobs)).toEqual(["b"]);
  });

  it("progress reported while the list is being read wins over the older list", async () => {
    const loading = useJobStore.getState().load();
    useJobStore.getState().apply(job("a", "running", 0.9));
    h.release?.([job("a", "running", 0.2)]);
    await loading;
    expect(useJobStore.getState().jobs.a.progress).toBe(0.9);
  });

  it("a job first reported while the list is being read stays when the list has not heard of it", async () => {
    const loading = useJobStore.getState().load();
    useJobStore.getState().apply(job("new", "queued"));
    h.release?.([]);
    await loading;
    expect(Object.keys(useJobStore.getState().jobs)).toEqual(["new"]);
  });

  it("keeps the reports when the list could not be read", async () => {
    const loading = useJobStore.getState().load();
    useJobStore.getState().apply(job("a", "running", 0.3));
    h.fail?.(new Error("no"));
    await loading;
    expect(useJobStore.getState().loaded).toBe(true);
    expect(useJobStore.getState().jobs.a.progress).toBe(0.3);
  });

  it("reports after the list was read apply as before", async () => {
    const loading = useJobStore.getState().load();
    h.release?.([job("a", "running", 0.1)]);
    await loading;
    useJobStore.getState().apply(job("a", "done", 1));
    expect(useJobStore.getState().jobs).toEqual({});
  });
});
