import { useEffect } from "react";
import { onJobProgress } from "../lib/events";
import { onJobReported, realJobDoneDeps } from "../lib/jobs";
import { useJobStore } from "../stores/jobStore";

/**
 * LAUNCHER window only: keeps the job list current and, when a recording has become a
 * meeting, runs the after-meeting steps for it (the same flow as a meeting recorded here).
 */
export function useJobs(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void useJobStore.getState().load();
    onJobProgress((job) => {
      useJobStore.getState().apply(job);
      void onJobReported(job, realJobDoneDeps());
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [enabled]);
}
