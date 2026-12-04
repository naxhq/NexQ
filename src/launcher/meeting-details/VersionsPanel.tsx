import { useState } from "react";
import { AlertTriangle, Check, Clock, GitCompare, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, SlideOver } from "../../ui";
import { deleteTranscriptVersion, setActiveTranscriptVersion } from "../../lib/ipc";
import type { JobView, RetranscribeInfo, TranscriptVersion } from "../../lib/types";
import { openJobsOf, useJobStore } from "../../stores/jobStore";
import { messageOf } from "../../lib/plainError";
import { showToast } from "../../stores/toastStore";
import { jobStatusText } from "../import/importForm";
import { useT } from "../../i18n";
import { ActionTip } from "./ActionTip";
import { retranscribeReason, shortWhen, versionOrigin, versionSize } from "./versionText";

/** One transcribe-again job as it stands: working (Cancel), waiting (Cancel), or stopped (the reason, Retry, Remove). */
function AgainJobRow({ job, onCancel, onRetry, onDismiss }: { job: JobView; onCancel: () => void; onRetry: () => void; onDismiss: () => void }) {
  const t = useT("meetingTranscript");
  const stopped = job.status === "failed" || job.status === "interrupted";
  const running = job.status === "running";
  const text = stopped && job.status === "interrupted" ? t("versions.jobInterrupted") : jobStatusText(job);
  return (
    <div data-testid="again-job" className="rounded-lg border border-border px-3 py-2" aria-label={t("versions.jobLabel", { text })}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="ui-section flex items-center gap-2 text-foreground">
            {stopped ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            ) : running ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none text-muted-foreground" aria-hidden="true" />
            ) : (
              <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            {stopped ? t("versions.jobStoppedTitle") : t("versions.jobTitle")}
          </p>
          <p className="ui-meta text-muted-foreground" role={stopped ? "alert" : "status"} aria-live={running ? "off" : "polite"}>
            {text}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {stopped ? (
            <>
              <Button size="sm" onClick={onRetry}>
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                {t("versions.retry")}
              </Button>
              <Button size="sm" variant="ghost" onClick={onDismiss}>
                {t("versions.remove")}
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              {t("versions.cancel")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  meetingId: string;
  versions: TranscriptVersion[];
  /** The versions changed (one was deleted, or another is in use now). */
  onVersions: (versions: TranscriptVersion[]) => void;
  /** Another version is in use: the meeting is read again, and the summary may be offered anew. */
  onSwitched: (version: TranscriptVersion) => void;
  onCompare: (leftId: string, rightId: string) => void;
  info: RetranscribeInfo | null;
  onTranscribeAgain: () => void;
}

/**
 * Every transcript the meeting has had: the one it uses, the ones made since from the recording. Switch,
 * compare, delete (never the one in use), or make a new one from the recording.
 */
export function VersionsPanel({ open, onClose, meetingId, versions, onVersions, onSwitched, onCompare, info, onTranscribeAgain }: Props) {
  const t = useT("meetingTranscript");
  const jobs = useJobStore((s) => s.jobs);
  const cancelJob = useJobStore((s) => s.cancel);
  const retryJob = useJobStore((s) => s.retry);
  const dismissJob = useJobStore((s) => s.dismiss);
  const working = openJobsOf(jobs).filter((j) => j.kind === "retranscribe" && j.meeting_id === meetingId);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TranscriptVersion | null>(null);
  const active = versions.find((v) => v.is_active);

  const use = async (version: TranscriptVersion) => {
    setBusy(version.id);
    try {
      const next = await setActiveTranscriptVersion(meetingId, version.id);
      onVersions(next);
      onSwitched(next.find((v) => v.id === version.id) ?? version);
    } catch (e) {
      showToast(messageOf(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const version = deleting;
    if (!version) return;
    setBusy(version.id);
    try {
      onVersions(await deleteTranscriptVersion(meetingId, version.id));
      setDeleting(null);
    } catch (e) {
      showToast(messageOf(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <SlideOver
        open={open}
        onClose={onClose}
        title={t("versions.panelTitle")}
        description={t("versions.panelDescription")}
        footer={<Button onClick={onClose}>{t("versions.close")}</Button>}
      >
        <div className="space-y-3">
          <div>
            <ActionTip name={t("retranscribe.action")} effect={t("help.retranscribe")}>
              <Button variant="primary" onClick={onTranscribeAgain} disabled={!info?.available}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {t("retranscribe.action")}
              </Button>
            </ActionTip>
            {retranscribeReason(info) && (
              <p data-testid="retranscribe-reason" className="ui-meta mt-1.5 text-muted-foreground">
                {retranscribeReason(info)}
              </p>
            )}
          </div>

          {working.map((job) => (
            <AgainJobRow key={job.id} job={job} onCancel={() => void cancelJob(job.id)} onRetry={() => void retryJob(job.id)} onDismiss={() => void dismissJob(job.id)} />
          ))}

          <ul className="space-y-2" aria-label={t("versions.panelTitle")}>
            {versions.map((v) => (
              <li key={v.id} data-testid="version-row" className="rounded-lg border border-border px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="ui-section min-w-0 text-foreground">{v.label}</p>
                  {v.is_active && (
                    <span className="ui-meta inline-flex shrink-0 items-center gap-1 rounded-md bg-success/15 px-1.5 py-0.5 font-medium text-success">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      {t("versions.inUse")}
                    </span>
                  )}
                </div>
                <p className="ui-meta text-muted-foreground">{versionOrigin(v)}</p>
                <p className="ui-meta text-muted-foreground">
                  {v.edited_count > 0
                    ? t("versions.metaEdited", { when: shortWhen(v.created_at), size: versionSize(v), count: v.edited_count })
                    : t("versions.meta", { when: shortWhen(v.created_at), size: versionSize(v) })}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {!v.is_active && (
                    <Button size="sm" variant="primary" onClick={() => void use(v)} disabled={busy !== null}>
                      {t("versions.useThis")}
                    </Button>
                  )}
                  {!v.is_active && active && (
                    <ActionTip name={t("versions.compareWithActive")} effect={t("help.compare")}>
                      <Button size="sm" onClick={() => onCompare(active.id, v.id)}>
                        <GitCompare className="h-3 w-3" aria-hidden="true" />
                        {t("versions.compareWithActive")}
                      </Button>
                    </ActionTip>
                  )}
                  {!v.is_active && (
                    <Button size="sm" variant="ghost" onClick={() => setDeleting(v)} disabled={busy !== null} aria-label={t("versions.deleteLabel", { label: v.label })}>
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      {t("versions.delete")}
                    </Button>
                  )}
                </div>
              </li>
            ))}
            {versions.length === 0 && <li className="ui-body text-muted-foreground">{t("versions.empty")}</li>}
          </ul>
        </div>
      </SlideOver>
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={t("versions.deleteTitle")}
        body={deleting ? t("versions.deleteBody", { label: deleting.label }) : undefined}
        confirmLabel={t("versions.deleteConfirm")}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
