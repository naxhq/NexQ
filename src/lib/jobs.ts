// What the launcher does when a background job reports in. A recording that has become a
// meeting goes through the same after-meeting steps as one recorded here: the one flow in
// postMeeting.ts (summary, AI title, export), so it has a single owner.
import type { JobView } from "./types";
import { realPostMeetingDeps, runPostMeeting } from "./postMeeting";

export interface JobDoneDeps {
  /** The meeting list and the open workspace show what was saved. */
  refresh: () => void;
  toast: (message: string) => void;
  /** The after-meeting flow for a meeting id. */
  postMeeting: (meetingId: string) => Promise<void>;
}

export function realJobDoneDeps(): JobDoneDeps {
  return {
    refresh: () => {
      void import("../stores/meetingStore").then(({ useMeetingStore }) => useMeetingStore.getState().loadRecentMeetings());
      void import("../stores/workspaceStore").then(({ useWorkspaceStore }) => useWorkspaceStore.getState().refresh());
    },
    toast: (message) => {
      void import("../stores/toastStore").then(({ showToast }) => showToast(message, "success"));
    },
    postMeeting: async (id) => runPostMeeting(id, await realPostMeetingDeps()),
  };
}

/** The ids of finished jobs already handled (each job reports `done` once, but two windows may both hear it). */
const handled = new Set<string>();

export function resetHandledJobs(): void {
  handled.clear();
}

/**
 * A job reported in. An import that has just become a meeting goes through the after-meeting steps; a
 * transcript made again says it is ready (the meeting keeps its own until the user switches).
 */
export async function onJobReported(job: JobView, deps: JobDoneDeps): Promise<boolean> {
  if (job.status !== "done" || !job.meeting_id) return false;
  if (job.kind === "retranscribe") {
    if (handled.has(job.id)) return false;
    handled.add(job.id);
    deps.toast(`A new transcript of "${job.title}" is ready. Open Versions in the meeting to compare it or use it.`);
    return true;
  }
  if (job.kind !== "import") return false;
  if (handled.has(job.id)) return false;
  handled.add(job.id);
  deps.refresh();
  deps.toast(`Added "${job.title}" as a meeting`);
  try {
    await deps.postMeeting(job.meeting_id);
  } catch (err) {
    console.warn("[jobs] the after-meeting steps failed:", err);
  }
  return true;
}
