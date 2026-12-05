import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Clock, Loader2, RotateCcw, UserCheck } from "lucide-react";
import { Button, HelpTip } from "../../ui";
import { getRecognizeInfo, startRecognizePeople } from "../../lib/ipc";
import { onJobProgress, onSpeakersFound } from "../../lib/events";
import { recognizedMessage } from "../../lib/jobs";
import { speakerMemoryWanted } from "../../lib/speakers";
import type { SpeakersFound, SpeakersInfo } from "../../lib/types";
import { openJobsOf, useJobStore } from "../../stores/jobStore";
import { useConfigStore } from "../../stores/configStore";
import { showToast } from "../../stores/toastStore";
import { messageOf } from "../../lib/plainError";
import { openPeopleSettings } from "../../settings/peopleSettings";
import { jobStatusText } from "../import/importForm";
import { JobProgressBar } from "../import/JobRows";
import { useT } from "../../i18n";
import { ActionTip } from "./ActionTip";
import { speakersReason } from "./FindSpeakers";

interface Props {
  meetingId: string;
}

/**
 * "Recognize people" in a past meeting: works out each speaker's voice from the saved recording, on this PC,
 * and matches it with the people the person has named. With "Recognize people I've named" off, the button is off
 * and says so, with a button that opens the setting. While it runs the panel shows a progress bar with Cancel;
 * when it is done it says who was recognized.
 */
export function RecognizePeople({ meetingId }: Props) {
  const t = useT("meeting");
  const memoryOn = useConfigStore((s) => speakerMemoryWanted(s.speakers));
  const [info, setInfo] = useState<SpeakersInfo | null>(null);
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState<SpeakersFound | null>(null);
  const jobs = useJobStore((s) => s.jobs);
  const cancelJob = useJobStore((s) => s.cancel);
  const retryJob = useJobStore((s) => s.retry);
  const dismissJob = useJobStore((s) => s.dismiss);
  const job = openJobsOf(jobs).find((j) => j.kind === "speakers" && j.meeting_id === meetingId && j.recognize) ?? null;

  const reload = useCallback(() => {
    getRecognizeInfo(meetingId).then(setInfo).catch(() => setInfo(null));
  }, [meetingId]);

  useEffect(() => {
    setInfo(null);
    setResult(null);
    reload();
  }, [reload, memoryOn]);

  useEffect(() => {
    let cancelled = false;
    const stops: Array<() => void> = [];
    const keep = (p: Promise<() => void>) =>
      p.then((fn) => { if (cancelled) fn(); else stops.push(fn); }).catch(() => {});
    // Started, moved on, stopped or removed (by this panel or by Find speakers): whether the button is on has changed.
    keep(onJobProgress((j) => {
      if (j.kind === "speakers" && j.meeting_id === meetingId) reload();
    }));
    keep(onSpeakersFound((outcome) => {
      if (outcome.meeting_id !== meetingId) return;
      if (outcome.recognize) setResult(outcome);
      reload();
    }));
    return () => { cancelled = true; stops.forEach((fn) => fn()); };
  }, [meetingId, reload]);

  const reason = !memoryOn ? t("recognize.offReason") : speakersReason(info);
  const blocked = !memoryOn || !info || !info.available || starting;

  const start = async () => {
    if (blocked) return;
    setStarting(true);
    setResult(null);
    try {
      useJobStore.getState().apply(await startRecognizePeople(meetingId));
    } catch (e) {
      showToast(messageOf(e), "error");
    } finally {
      setStarting(false);
      reload();
    }
  };

  const stopped = job?.status === "failed" || job?.status === "interrupted";
  const running = job?.status === "running";

  return (
    <div data-testid="recognize-people" className="mx-3 mt-3 rounded-lg border border-border px-3 py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="ui-section flex items-center gap-1.5 text-foreground">
            <UserCheck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            {job ? (stopped ? t("recognize.stopped") : t("recognize.working")) : t("recognize.title")}
            <HelpTip label={t("recognize.title")} body={t("recognize.help")} />
          </p>
          {job ? (
            <p
              data-testid="recognize-people-status"
              className="ui-meta mt-0.5 flex items-center gap-1.5 text-muted-foreground"
              role={stopped ? "alert" : "status"}
              aria-live={running ? "off" : "polite"}
            >
              {stopped ? (
                <AlertTriangle className="h-3 w-3 shrink-0 text-warning" aria-hidden="true" />
              ) : running ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <span>{jobStatusText(job)}</span>
            </p>
          ) : (
            <p className="ui-meta mt-0.5 text-muted-foreground">{t("recognize.description")}</p>
          )}
          {running && <JobProgressBar job={job} />}
          {!job && reason && (
            <p data-testid="recognize-people-reason" className="ui-meta mt-1 text-muted-foreground">
              {reason}
            </p>
          )}
          {result && !job && (
            <p data-testid="recognize-people-result" role="status" className="ui-meta mt-1 flex items-start gap-1.5 text-foreground">
              <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" aria-hidden="true" />
              <span>{recognizedMessage(result)}</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {job ? (
            stopped ? (
              <>
                <ActionTip name={t("findSpeakers.retry")} effect={t("findSpeakers.retryTip")}>
                  <Button size="sm" onClick={() => void retryJob(job.id)}>
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {t("findSpeakers.retry")}
                  </Button>
                </ActionTip>
                <ActionTip name={t("findSpeakers.remove")} effect={t("findSpeakers.removeTip")}>
                  <Button size="sm" variant="ghost" onClick={() => void dismissJob(job.id)}>
                    {t("findSpeakers.remove")}
                  </Button>
                </ActionTip>
              </>
            ) : (
              <ActionTip name={t("findSpeakers.cancel")} effect={t("findSpeakers.cancelTip")}>
                <Button size="sm" variant="ghost" onClick={() => void cancelJob(job.id)}>
                  {t("findSpeakers.cancel")}
                </Button>
              </ActionTip>
            )
          ) : (
            <>
              {!memoryOn && (
                <ActionTip name={t("recognize.openSettings")} effect={t("recognize.openSettingsTip")}>
                  <Button size="sm" onClick={openPeopleSettings}>
                    {t("recognize.openSettings")}
                  </Button>
                </ActionTip>
              )}
              <ActionTip name={t("recognize.action")} effect={reason ?? t("recognize.tip")}>
                <Button variant="primary" aria-disabled={blocked || undefined} className={blocked ? "opacity-60" : undefined} onClick={() => void start()}>
                  {t("recognize.action")}
                </Button>
              </ActionTip>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
