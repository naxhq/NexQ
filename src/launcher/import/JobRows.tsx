import { AlertTriangle, FileAudio, Loader2, RotateCcw, X } from "lucide-react";
import { Button, IconButton } from "../../ui";
import { cn } from "../../lib/utils";
import { openJobsOf, useJobStore } from "../../stores/jobStore";
import type { JobView } from "../../lib/types";
import { jobStatusText } from "./importForm";
import { jobTitle } from "../../lib/jobs";
import { useT } from "../../i18n";
import { TruncatedText } from "../../ui/TruncatedText";

/** The bar under a running job: the list of jobs and the meeting use this one. */
export function JobProgressBar({ job }: { job: JobView }) {
  const t = useT("launcher");
  const percent = Math.round(Math.min(1, Math.max(0, job.progress)) * 100);
  return (
    <div role="progressbar" aria-label={t("import.job.progressLabel", { title: jobTitle(job) })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-1.5 h-1 overflow-hidden rounded-full bg-secondary">
      <div className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** One job: "Transcribing… 42%" with Cancel, the reason it waits, or why it failed with Retry. */
export function JobRow({ job, onCancel, onRetry, onDismiss }: { job: JobView; onCancel: () => void; onRetry: () => void; onDismiss: () => void }) {
  const t = useT("launcher");
  const stopped = job.status === "failed" || job.status === "interrupted";
  const running = job.status === "running";
  const text = jobStatusText(job);
  const title = jobTitle(job);
  return (
    <li className="rounded-lg border border-border bg-card/60 px-2.5 py-2" aria-label={t("import.job.rowLabel", { title, status: text })}>
      <div className="flex items-start gap-2">
        {stopped ? (
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
        ) : running ? (
          <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : (
          <FileAudio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <TruncatedText as="p" text={title} className="ui-section text-foreground" />
          <p className={cn("ui-meta", stopped ? "text-foreground" : "text-muted-foreground")} role={stopped ? "alert" : "status"} aria-live={running ? "off" : "polite"}>
            {stopped && job.status === "interrupted" ? t("import.job.interruptedHint") : text}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {stopped ? (
            <>
              <Button size="sm" onClick={onRetry}>
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                {t("import.job.retry")}
              </Button>
              <IconButton aria-label={t("import.job.remove", { title })} onClick={onDismiss}>
                <X className="h-3 w-3" aria-hidden="true" />
              </IconButton>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              {t("import.job.cancel")}
            </Button>
          )}
        </div>
      </div>
      {running && <JobProgressBar job={job} />}
    </li>
  );
}

/** Recordings being added or transcribed again, and the ones that stopped, at the top of the meetings list. */
export function JobRows() {
  const t = useT("launcher");
  const jobs = useJobStore((s) => s.jobs);
  const cancel = useJobStore((s) => s.cancel);
  const retry = useJobStore((s) => s.retry);
  const dismiss = useJobStore((s) => s.dismiss);
  const list = openJobsOf(jobs);
  if (list.length === 0) return null;
  return (
    <ul aria-label={t("import.job.listLabel")} className="space-y-1.5 px-2 pb-2 pt-1">
      {list.map((job) => (
        <JobRow key={job.id} job={job} onCancel={() => void cancel(job.id)} onRetry={() => void retry(job.id)} onDismiss={() => void dismiss(job.id)} />
      ))}
    </ul>
  );
}
