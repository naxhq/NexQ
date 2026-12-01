import { create } from "zustand";
import * as ipc from "../lib/ipc";
import type { JobView } from "../lib/types";
import { isOpenJob } from "../launcher/import/importForm";

/**
 * The background jobs the list shows: recordings being added as meetings (and, later,
 * saved meetings transcribed again). The backend owns them; this holds what it last said.
 */
interface JobState {
  jobs: Record<string, JobView>;
  loaded: boolean;
  /** Reads the open jobs from the backend. */
  load: () => Promise<void>;
  /** Takes in what the backend said about one job (the `job_progress` event). */
  apply: (job: JobView) => void;
  cancel: (id: string) => Promise<void>;
  retry: (id: string) => Promise<void>;
  dismiss: (id: string) => Promise<void>;
}

export const useJobStore = create<JobState>((set, get) => ({
  jobs: {},
  loaded: false,

  load: async () => {
    try {
      const list = await ipc.listJobs();
      set({ jobs: Object.fromEntries(list.filter(isOpenJob).map((j) => [j.id, j])), loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  apply: (job) => {
    const jobs = { ...get().jobs };
    if (isOpenJob(job)) jobs[job.id] = job;
    else delete jobs[job.id];
    set({ jobs });
  },

  cancel: async (id) => {
    await ipc.cancelJob(id);
  },
  retry: async (id) => {
    await ipc.retryJob(id);
  },
  dismiss: async (id) => {
    await ipc.dismissJob(id);
  },
}));

/** The open jobs, oldest first. */
export function openJobsOf(jobs: Record<string, JobView>): JobView[] {
  return Object.values(jobs).sort((a, b) => a.created_at.localeCompare(b.created_at));
}
