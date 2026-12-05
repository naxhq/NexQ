import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Clock, Loader2, RotateCcw, Users } from "lucide-react";
import { Button, HelpTip } from "../../ui";
import { getSpeakersInfo, startFindSpeakers } from "../../lib/ipc";
import { onJobProgress, onSpeakersFound } from "../../lib/events";
import { backendTextNow } from "../../lib/backendMessage";
import type { SpeakersFound, SpeakersInfo } from "../../lib/types";
import { openJobsOf, useJobStore } from "../../stores/jobStore";
import { messageOf } from "../../lib/plainError";
import { showToast } from "../../stores/toastStore";
import { jobStatusText } from "../import/importForm";
import { useT } from "../../i18n";
import { ActionTip } from "./ActionTip";

interface Props {
  meetingId: string;
  /** The job ended with a new transcript: the open meeting reads it again. */
  onFound: (found: SpeakersFound) => void;
}

/** Why "Find speakers" is off, in the UI language (null when it is on). */
export function speakersReason(info: SpeakersInfo | null): string | null {
  if (!info || info.available || !info.reason) return null;
  return backendTextNow({ code: info.reason_code ?? "", params: info.reason_params ?? {}, message: info.reason });
}

/**
 * "Tell speakers apart" in a past meeting: one button that works out who spoke from the saved recording, on
 * this PC. Shows its progress with Cancel, and says what it did when it is done. When it cannot run, the
 * button stays in place and its hover text says why.
 */
export function FindSpeakers({ meetingId, onFound }: Props) {
  const t = useT("meeting");
  const [info, setInfo] = useState<SpeakersInfo | null>(null);
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState<SpeakersFound | null>(null);
  const jobs = useJobStore((s) => s.jobs);
  const cancelJob = useJobStore((s) => s.cancel);
  const retryJob = useJobStore((s) => s.retry);
  const dismissJob = useJobStore((s) => s.dismiss);
  // The newest callback, so a parent that makes a new one on every render does not re-subscribe the listeners.
  const found = useRef(onFound);
  found.current = onFound;
  const job = openJobsOf(jobs).find((j) => j.kind === "speakers" && j.meeting_id === meetingId) ?? null;

  const reload = useCallback(() => {
    getSpeakersInfo(meetingId).then(setInfo).catch(() => setInfo(null));
  }, [meetingId]);

  useEffect(() => {
    setInfo(null);
    setResult(null);
    reload();
  }, [reload]);

  useEffect(() => {
    let cancelled = false;
    const stops: Array<() => void> = [];
    const keep = (p: Promise<() => void>) =>
      p.then((fn) => { if (cancelled) fn(); else stops.push(fn); }).catch(() => {});
    // Started, moved on, stopped or removed: whether the button is on has changed.
    keep(onJobProgress((j) => {
      if (j.kind === "speakers" && j.meeting_id === meetingId) reload();
    }));
    keep(onSpeakersFound((outcome) => {
      if (outcome.meeting_id !== meetingId) return;
      setResult(outcome);
      reload();
      if (outcome.kind === "new_version") found.current(outcome);
    }));
    return () => { cancelled = true; stops.forEach((fn) => fn()); };
  }, [meetingId, reload]);

  const voices = info?.mode === "voices";
  const reason = speakersReason(info);
  const blocked = !info || !info.available || starting;

  const start = async () => {
    if (blocked) return;
    setStarting(true);
    setResult(null);
    try {
      const view = await startFindSpeakers(meetingId);
      useJobStore.getState().apply(view);
    } catch (e) {
      showToast(messageOf(e), "error");
    } finally {
      setStarting(false);
      reload();
    }
  };

  const stopped = job?.status === "failed" || job?.status === "interrupted";
  const running = job?.status === "running";
  const resultText = result && !job ? resultLine(result, t) : null;

  return (
    <div data-testid="find-speakers" className="mx-3 mt-3 rounded-lg border border-border px-3 py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="ui-section flex items-center gap-1.5 text-foreground">
            <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            {job ? (stopped ? t("findSpeakers.stopped") : t("findSpeakers.working")) : t("findSpeakers.title")}
            <HelpTip label={t("findSpeakers.title")} body={t(voices ? "findSpeakers.helpVoices" : "findSpeakers.help")} />
          </p>
          {job ? (
            <p
              data-testid="find-speakers-status"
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
            <p className="ui-meta mt-0.5 text-muted-foreground">{t(voices ? "findSpeakers.descriptionVoices" : "findSpeakers.description")}</p>
          )}
          {!job && reason && (
            <p data-testid="find-speakers-reason" className="ui-meta mt-1 text-muted-foreground">
              {reason}
            </p>
          )}
          {resultText && (
            <p data-testid="find-speakers-result" role="status" className="ui-meta mt-1 flex items-start gap-1.5 text-foreground">
              <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" aria-hidden="true" />
              <span>{resultText}</span>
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
            <ActionTip name={t(voices ? "findSpeakers.actionVoices" : "findSpeakers.action")} effect={reason ?? t(voices ? "findSpeakers.tipVoices" : "findSpeakers.tip")}>
              <Button variant="primary" aria-disabled={blocked || undefined} className={blocked ? "opacity-60" : undefined} onClick={() => void start()}>
                {t(voices ? "findSpeakers.actionVoices" : "findSpeakers.action")}
              </Button>
            </ActionTip>
          )}
        </div>
      </div>
    </div>
  );
}

/** What a finished job did, in one sentence. */
function resultLine(found: SpeakersFound, t: (key: string) => string): string {
  switch (found.kind) {
    case "new_version":
      return t(found.active ? "findSpeakers.resultNew" : "findSpeakers.resultNewKept");
    case "voices":
      return t("findSpeakers.resultVoices");
    case "single_speaker":
      return t("findSpeakers.resultSingle");
    default:
      return t("findSpeakers.resultNothing");
  }
}
