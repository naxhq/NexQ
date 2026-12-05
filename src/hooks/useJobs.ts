import { useEffect } from "react";
import { onJobProgress, onSpeakersFound } from "../lib/events";
import { takeFinishedJobs } from "../lib/ipc";
import { onJobReported, realJobDoneDeps, speakersFoundToast } from "../lib/jobs";
import { useJobStore } from "../stores/jobStore";

/**
 * LAUNCHER window only: keeps the job list current and, when a recording has become a
 * meeting, runs the after-meeting steps for it (the same flow as a meeting recorded here).
 *
 * The listener is registered before anything is read, so no report falls between the two. A job that
 * finished before this window was listening (a queued import resumed at start-up) is handed over by
 * the backend, which remembers it until it is taken up.
 */
export function useJobs(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let unlisten: (() => void) | undefined;
    let unlistenFound: (() => void) | undefined;
    let cancelled = false;
    const deps = realJobDoneDeps();

    /** Runs the after-meeting steps of every import the backend still has marked (each once). */
    const takeUp = async () => {
      try {
        for (const job of await takeFinishedJobs()) await onJobReported(job, deps);
      } catch {
        /* the next report, or the next start, tries again */
      }
    };

    void (async () => {
      try {
        const fn = await onJobProgress((job) => {
          useJobStore.getState().apply(job);
          void onJobReported(job, deps);
          // The backend marks a finished import until it is taken up: clear that mark now.
          if (job.status === "done" && job.kind === "import") void takeUp();
        });
        if (cancelled) fn();
        else unlisten = fn;
      } catch {
        /* no live updates: the list below still loads */
      }
      try {
        // "Find speakers" ended with a new transcript (also when it started by itself after an import).
        const fn = await onSpeakersFound((found) => speakersFoundToast(found));
        if (cancelled) fn();
        else unlistenFound = fn;
      } catch {
        /* no message: the new transcript is still under Versions */
      }
      if (cancelled) return;
      await useJobStore.getState().load();
      if (!cancelled) await takeUp();
    })();

    return () => {
      cancelled = true;
      unlisten?.();
      unlistenFound?.();
    };
  }, [enabled]);
}
