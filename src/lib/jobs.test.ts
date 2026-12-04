import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobView } from "./types";
import { jobTitle, onJobReported, resetHandledJobs, type JobDoneDeps } from "./jobs";

function job(over: Partial<JobView> = {}): JobView {
  return {
    id: "j1",
    kind: "import",
    meeting_id: "m1",
    status: "done",
    progress: 1,
    provider: "deepgram",
    error: null,
    created_at: "2026-02-10T10:00:00Z",
    updated_at: "2026-02-10T10:05:00Z",
    phase: null,
    waiting: null,
    title: "Budget call",
    local: false,
    workspace_id: "general",
    ...over,
  };
}

function deps(): JobDoneDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    refresh: vi.fn(() => void calls.push("refresh")),
    toast: vi.fn((m: string) => void calls.push(`toast:${m}`)),
    postMeeting: vi.fn(async (id: string) => void calls.push(`post:${id}`)),
  };
}

beforeEach(() => resetHandledJobs());

describe("what a job is called", () => {
  it("is its title, and Recording when the backend found neither a title nor a file name", () => {
    expect(jobTitle(job())).toBe("Budget call");
    expect(jobTitle(job({ title: "  " }))).toBe("Recording");
  });
});

describe("what the launcher does when a job reports in", () => {
  it("a finished import refreshes the lists, says so and runs the after-meeting steps for the new meeting", async () => {
    const d = deps();
    expect(await onJobReported(job(), d)).toBe(true);
    expect(d.calls).toEqual(["refresh", 'toast:Added "Budget call" as a meeting', "post:m1"]);
  });

  it("a job that is not finished does nothing", async () => {
    const d = deps();
    for (const status of ["queued", "running", "failed", "interrupted", "cancelled"] as const) {
      expect(await onJobReported(job({ status, meeting_id: null }), d)).toBe(false);
    }
    expect(d.calls).toEqual([]);
  });

  it("a transcript made again says it is ready, once, and runs none of the after-meeting steps", async () => {
    const d = deps();
    const again = job({ id: "r1", kind: "retranscribe", title: "Budget call" });
    expect(await onJobReported(again, d)).toBe(true);
    expect(d.toast).toHaveBeenCalledWith(expect.stringContaining('A new transcript of "Budget call" is ready'));
    expect(d.postMeeting).not.toHaveBeenCalled();
    expect(d.refresh).not.toHaveBeenCalled();
    expect(await onJobReported(again, d)).toBe(false);
  });

  it("a transcript made again that is not done says nothing", async () => {
    const d = deps();
    expect(await onJobReported(job({ kind: "retranscribe", status: "running" }), d)).toBe(false);
    expect(await onJobReported(job({ kind: "retranscribe", status: "failed" }), d)).toBe(false);
    expect(d.calls).toEqual([]);
  });

  it("a done job without a meeting does nothing", async () => {
    const d = deps();
    expect(await onJobReported(job({ meeting_id: null }), d)).toBe(false);
  });

  it("hearing the same finished job twice runs the steps once", async () => {
    const d = deps();
    expect(await onJobReported(job(), d)).toBe(true);
    expect(await onJobReported(job(), d)).toBe(false);
    expect(d.postMeeting).toHaveBeenCalledTimes(1);
    // A different job is its own.
    expect(await onJobReported(job({ id: "j2", meeting_id: "m2" }), d)).toBe(true);
    expect(d.postMeeting).toHaveBeenCalledTimes(2);
  });

  it("the after-meeting steps failing does not undo the import", async () => {
    const d = deps();
    d.postMeeting = vi.fn(async () => {
      throw new Error("no model");
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await onJobReported(job(), d)).toBe(true);
    expect(d.refresh).toHaveBeenCalled();
  });
});
