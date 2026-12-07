import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ClipboardCheck, Loader2, RotateCcw, UserCheck } from "lucide-react";
import { Button, HelpTip, Tooltip, TruncatedText } from "../../ui";
import { getRecognizeInfo } from "../../lib/ipc";
import { recognizeJobOf, recognizePeopleIn, recognizeStepText, speakersReason } from "../../lib/recognizePeople";
import { speakerMemoryWanted } from "../../lib/speakers";
import type { JobView, SpeakersInfo } from "../../lib/types";
import { useConfigStore } from "../../stores/configStore";
import { useJobStore } from "../../stores/jobStore";
import { useRecognizeStore } from "../../stores/recognizeStore";
import { openPeopleSettings } from "../../settings/peopleSettings";
import { jobStatusText } from "../import/importForm";
import { useT } from "../../i18n";

/** The backend's code for "Recognize people I've named" being off. */
const MEMORY_OFF = "speakers.memoryOff";

interface Props {
  meetingId: string;
  speakers: number;
  named: number;
}

/**
 * The top of the Speakers tab: "11 speakers, 4 named", the one help text, and the one action "Recognize people".
 * While it runs the button becomes a progress control with the step and Cancel; when it stops it says why, with
 * Retry. Everything it says sits together on one row: no banner, no second help on the button.
 */
export function RecognizeToolbar({ meetingId, speakers, named }: Props) {
  const t = useT("meeting");
  const wanted = useConfigStore((s) => speakerMemoryWanted(s.speakers));
  const jobs = useJobStore((s) => s.jobs);
  const cancelJob = useJobStore((s) => s.cancel);
  const retryJob = useJobStore((s) => s.retry);
  const dismissJob = useJobStore((s) => s.dismiss);
  const job = recognizeJobOf(jobs, meetingId);
  const ready = useRecognizeStore((s) => !!s.ready[meetingId]);
  const openReview = useRecognizeStore((s) => s.openReview);
  const [info, setInfo] = useState<SpeakersInfo | null>(null);
  const [starting, setStarting] = useState(false);

  const reload = useCallback(() => {
    getRecognizeInfo(meetingId).then(setInfo).catch(() => setInfo(null));
  }, [meetingId]);

  // Whether the button is on is the backend's answer (the setting, a live meeting, a missing model or recording, a run
  // that is already going), asked again when the setting changes or a run starts or ends.
  useEffect(() => {
    setInfo(null);
    reload();
  }, [reload, wanted, job?.status]);

  // The setting is off here, or the backend says so (it knows the value it runs with): the row below says it and
  // links to the setting. Every other reason is said on hover of the disabled button.
  const memoryOn = wanted && info?.reason_code !== MEMORY_OFF;
  const reason = memoryOn ? speakersReason(info) : null;
  const blocked = !memoryOn || !info || !info.available || starting;

  const start = async () => {
    if (blocked) return;
    setStarting(true);
    try {
      await recognizePeopleIn(meetingId);
    } finally {
      setStarting(false);
      reload();
    }
  };

  const stopped = job?.status === "failed" || job?.status === "interrupted";
  const summary = speakers === 0 ? t("recognize.noSpeakers") : t("recognize.counts", { count: speakers, named });

  return (
    <div data-testid="recognize-toolbar" className="mb-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-1">
        <p data-testid="recognize-counts" className="ui-section text-foreground">
          {summary}
        </p>
        <HelpTip label={t("recognize.title")} body={t("recognize.help")} />
        <div className="ml-1 flex flex-wrap items-center gap-1.5">
          {job && !stopped ? (
            <ProgressControl job={job} onCancel={() => void cancelJob(job.id)} />
          ) : stopped && job ? (
            <StoppedControl job={job} onRetry={() => void retryJob(job.id)} onRemove={() => void dismissJob(job.id)} />
          ) : (
            <>
              <Tooltip content={reason ?? ""} disabled={!reason}>
                <Button
                  variant="primary"
                  aria-disabled={blocked || undefined}
                  className={blocked ? "opacity-60" : undefined}
                  onClick={() => void start()}
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("recognize.action")}
                </Button>
              </Tooltip>
              {ready && memoryOn && (
                <Button variant="quiet" onClick={() => openReview(meetingId)}>
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("recognize.reviewResults")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      {!memoryOn && !job && (
        <p data-testid="recognize-off" className="ui-meta mt-1.5 flex flex-wrap items-center gap-x-2 px-1 text-muted-foreground">
          <span>{t("recognize.offReason")}</span>
          <Button size="sm" variant="quiet" onClick={openPeopleSettings}>
            {t("recognize.openSettings")}
          </Button>
        </p>
      )}
    </div>
  );
}

/** The button while the run goes on: the step, a determinate bar behind it, and Cancel. */
function ProgressControl({ job, onCancel }: { job: JobView; onCancel: () => void }) {
  const t = useT("meeting");
  const running = job.status === "running";
  const percent = Math.round(Math.min(1, Math.max(0, job.progress)) * 100);
  const text = running ? recognizeStepText(job) : jobStatusText(job);
  return (
    <>
      <div
        role="progressbar"
        aria-label={t("recognize.progressLabel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={running ? percent : undefined}
        aria-valuetext={text}
        data-testid="recognize-progress"
        className="ui-field relative flex h-8 min-w-[14rem] items-center overflow-hidden rounded-lg border border-border"
      >
        {running && (
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 bg-primary/25 transition-[width] duration-300 ease-out motion-reduce:transition-none"
            style={{ width: `${percent}%` }}
          />
        )}
        <span className="ui-body relative flex min-w-0 items-center gap-2 px-3 text-foreground">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <span role="status" aria-live="off" className="min-w-0">
            <TruncatedText text={text} />
          </span>
          {running && <span className="shrink-0 tabular-nums text-muted-foreground">{percent}%</span>}
        </span>
      </div>
      <Tooltip content={t("recognize.cancelTip")}>
        <Button variant="ghost" onClick={onCancel}>
          {t("recognize.cancel")}
        </Button>
      </Tooltip>
    </>
  );
}

/** The run stopped (failed, or the app closed under it): what happened, and Retry. */
function StoppedControl({ job, onRetry, onRemove }: { job: JobView; onRetry: () => void; onRemove: () => void }) {
  const t = useT("meeting");
  return (
    <>
      <p data-testid="recognize-stopped" role="alert" className="ui-body flex min-w-0 max-w-[32rem] items-center gap-1.5 text-foreground">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
        <span className="min-w-0">
          <span className="font-medium">{t("recognize.stopped")}</span> <span className="text-muted-foreground">{jobStatusText(job)}</span>
        </span>
      </p>
      <Button variant="primary" onClick={onRetry}>
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        {t("recognize.retry")}
      </Button>
      <Button variant="ghost" onClick={onRemove}>
        {t("recognize.remove")}
      </Button>
    </>
  );
}
