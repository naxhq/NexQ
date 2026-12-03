import { renderHook, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobView } from "../lib/types";

const h = vi.hoisted(() => ({
  order: [] as string[],
  handler: undefined as ((job: JobView) => void) | undefined,
  finished: [] as unknown[],
  reported: [] as string[],
}));

vi.mock("../lib/events", () => ({
  onJobProgress: (handler: (job: JobView) => void) => {
    h.order.push("listen");
    h.handler = handler;
    return Promise.resolve(() => {});
  },
}));
vi.mock("../lib/ipc", () => ({
  listJobs: () => {
    h.order.push("list");
    return Promise.resolve([]);
  },
  takeFinishedJobs: () => {
    h.order.push("take");
    return Promise.resolve(h.finished);
  },
}));
vi.mock("../lib/jobs", () => ({
  realJobDoneDeps: () => ({}),
  onJobReported: (job: JobView) => {
    h.reported.push(`${job.id}:${job.status}`);
    return Promise.resolve(true);
  },
}));

import { useJobs } from "./useJobs";
import { useJobStore } from "../stores/jobStore";

function job(id: string, status: JobView["status"], kind: JobView["kind"] = "import"): JobView {
  return {
    id,
    kind,
    meeting_id: status === "done" ? "m1" : null,
    status,
    progress: status === "done" ? 1 : 0,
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

async function mount() {
  const view = renderHook(() => useJobs(true));
  await act(async () => {});
  return view;
}

beforeEach(() => {
  h.order = [];
  h.handler = undefined;
  h.finished = [];
  h.reported = [];
  useJobStore.setState({ jobs: {}, loaded: false });
});

describe("useJobs", () => {
  it("listens before it reads the list, so a report cannot fall between the two", async () => {
    await mount();
    expect(h.order.slice(0, 2)).toEqual(["listen", "list"]);
  });

  it("runs the after-meeting steps of an import that finished before it was listening", async () => {
    h.finished = [job("early", "done")];
    await mount();
    expect(h.order).toEqual(["listen", "list", "take"]);
    expect(h.reported).toEqual(["early:done"]);
  });

  it("a finished import reported live also clears the backend mark", async () => {
    await mount();
    h.order = [];
    await act(async () => h.handler?.(job("a", "done")));
    expect(h.reported).toContain("a:done");
    expect(h.order).toContain("take");
  });

  it("progress of a running import does not touch the mark", async () => {
    await mount();
    h.order = [];
    await act(async () => h.handler?.(job("a", "running")));
    expect(h.order).toEqual([]);
  });
});
