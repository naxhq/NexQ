import { useState } from "react";
import { AlertTriangle, Check, Clock, GitCompare, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, SlideOver } from "../../ui";
import { deleteTranscriptVersion, setActiveTranscriptVersion } from "../../lib/ipc";
import type { JobView, RetranscribeInfo, TranscriptVersion } from "../../lib/types";
import { openJobsOf, useJobStore } from "../../stores/jobStore";
import { showToast } from "../../stores/toastStore";
import { jobStatusText } from "../import/importForm";
import { shortWhen, versionOrigin, versionSize } from "./versionText";

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : typeof e === "string" ? e : "Something went wrong.";
}

/** One transcribe-again job as it stands: working (Cancel), waiting (Cancel), or stopped (the reason, Retry, Remove). */
function AgainJobRow({ job, onCancel, onRetry, onDismiss }: { job: JobView; onCancel: () => void; onRetry: () => void; onDismiss: () => void }) {
  const stopped = job.status === "failed" || job.status === "interrupted";
  const running = job.status === "running";
  const text = stopped && job.status === "interrupted" ? "Interrupted. Retry to start it again." : jobStatusText(job);
  return (
    <div data-testid="again-job" className="rounded-lg border border-border px-3 py-2" aria-label={`Transcribing again: ${text}`}>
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
            {stopped ? "Transcribing again stopped" : "Transcribing again"}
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
                Retry
              </Button>
              <Button size="sm" variant="ghost" onClick={onDismiss}>
                Remove
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Cancel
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
        title="Transcript versions"
        description="Every transcript this meeting has had. Search, summaries and exports use the one in use."
        footer={<Button onClick={onClose}>Close</Button>}
      >
        <div className="space-y-3">
          <div>
            <Button variant="primary" onClick={onTranscribeAgain} disabled={!info?.available}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Transcribe again
            </Button>
            {info && !info.available && info.reason && (
              <p data-testid="retranscribe-reason" className="ui-meta mt-1.5 text-muted-foreground">
                {info.reason}
              </p>
            )}
          </div>

          {working.map((job) => (
            <AgainJobRow key={job.id} job={job} onCancel={() => void cancelJob(job.id)} onRetry={() => void retryJob(job.id)} onDismiss={() => void dismissJob(job.id)} />
          ))}

          <ul className="space-y-2" aria-label="Transcript versions">
            {versions.map((v) => (
              <li key={v.id} data-testid="version-row" className="rounded-lg border border-border px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="ui-section min-w-0 text-foreground">{v.label}</p>
                  {v.is_active && (
                    <span className="ui-meta inline-flex shrink-0 items-center gap-1 rounded-md bg-success/15 px-1.5 py-0.5 font-medium text-success">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      In use
                    </span>
                  )}
                </div>
                <p className="ui-meta text-muted-foreground">{versionOrigin(v)}</p>
                <p className="ui-meta text-muted-foreground">
                  {shortWhen(v.created_at)} · {versionSize(v)}
                  {v.edited_count > 0 ? ` · ${v.edited_count} edited` : ""}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {!v.is_active && (
                    <Button size="sm" variant="primary" onClick={() => void use(v)} disabled={busy !== null}>
                      Use this transcript
                    </Button>
                  )}
                  {!v.is_active && active && (
                    <Button size="sm" onClick={() => onCompare(active.id, v.id)}>
                      <GitCompare className="h-3 w-3" aria-hidden="true" />
                      Compare with the one in use
                    </Button>
                  )}
                  {!v.is_active && (
                    <Button size="sm" variant="ghost" onClick={() => setDeleting(v)} disabled={busy !== null} aria-label={`Delete the transcript ${v.label}`}>
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Delete
                    </Button>
                  )}
                </div>
              </li>
            ))}
            {versions.length === 0 && <li className="ui-body text-muted-foreground">This meeting has no saved transcript yet.</li>}
          </ul>
        </div>
      </SlideOver>
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title="Delete this transcript?"
        body={deleting ? `"${deleting.label}" and any edits made to it are removed for good. The recording and the transcript in use are not touched.` : undefined}
        confirmLabel="Delete transcript"
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
