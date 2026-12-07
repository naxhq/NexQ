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
  /** Jobs seen finished, cancelled or removed: a later open report for one is stale and is ignored. */
  ended: Record<string, true>;
  loaded: boolean;
  /** Reads the open jobs from the backend. */
  load: () => Promise<void>;
  /** Takes in what the backend said about one job (the `job_progress` event). */
  apply: (job: JobView) => void;
  cancel: (id: string) => Promise<void>;
  retry: (id: string) => Promise<void>;
  dismiss: (id: string) => Promise<void>;
}

/** The jobs after one report: an open job is set, a finished or removed one goes. */
function withJob(jobs: Record<string, JobView>, job: JobView): Record<string, JobView> {
  const next = { ...jobs };
  if (isOpenJob(job)) next[job.id] = job;
  else delete next[job.id];
  return next;
}

/** The reports seen since each list read that is still under way (one buffer per read). */
const reading: JobView[][] = [];

export const useJobStore = create<JobState>((set, get) => ({
  jobs: {},
  ended: {},
  loaded: false,

  load: async () => {
    // Reports that arrive while the list is being read are newer than that list, and a finished
    // job's report removes it (the snapshot would bring it back as running): keep them, and lay
    // them over the snapshot when it arrives.
    const mine: JobView[] = [];
    reading.push(mine);
    try {
      const list = await ipc.listJobs();
      const base = Object.fromEntries(list.filter(isOpenJob).map((j) => [j.id, j]));
      set({ jobs: mine.reduce(withJob, base), loaded: true });
    } catch {
      set({ loaded: true });
    } finally {
      reading.splice(reading.indexOf(mine), 1);
    }
  },

  apply: (job) => {
    const open = isOpenJob(job);
    // A job never re-opens once it ended, so an open report for it is older than the one that ended it.
    // The answer to a start request can arrive after the job already finished (a short job), and
    // without this it would put the finished job back as waiting, with no way to clear it.
    if (open && get().ended[job.id]) return;
    for (const buffer of reading) buffer.push(job);
    set({ jobs: withJob(get().jobs, job), ...(open ? {} : { ended: { ...get().ended, [job.id]: true as const } }) });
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
