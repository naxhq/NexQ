import { useCallback, useId, useState } from "react";
import { useConfigStore } from "../stores/configStore";
import { previewRetention } from "../lib/ipc";
import { showToast } from "../stores/toastStore";
import { describeTotals, periodLabel, removesMore, RETENTION_PERIODS, trashName } from "../lib/retentionConfig";
import type { RetentionConfig, RetentionPeriod, RetentionTotals } from "../lib/types";
import { ConfirmDialog, Select } from "../ui";

/** A shorter period waits here, with what it would remove, until the person confirms. */
interface Pending {
  next: RetentionConfig;
  totals: RetentionTotals;
}

/**
 * How long recordings and transcripts are kept. "Forever" (the default) removes nothing. A
 * period that can remove more than the saved one is never saved on the first click: the
 * backend counts exactly what it would remove and a dialog asks first.
 */
export function RetentionSettings() {
  const retention = useConfigStore((s) => s.retention);
  const setRetention = useConfigStore((s) => s.setRetention);
  const [pending, setPending] = useState<Pending | null>(null);
  const [checking, setChecking] = useState(false);
  const checkId = useId();

  const change = useCallback(
    async (next: RetentionConfig) => {
      const current = useConfigStore.getState().retention;
      if (!removesMore(current, next)) {
        setRetention(next);
        return;
      }
      setChecking(true);
      try {
        const totals = await previewRetention(next);
        setPending({ next, totals });
      } catch (err) {
        console.error("[RetentionSettings] Preview failed:", err);
        showToast("Couldn't check what would be removed, so nothing was changed", "error");
      } finally {
        setChecking(false);
      }
    },
    [setRetention],
  );

  const confirm = useCallback(() => {
    if (pending) setRetention(pending.next);
    setPending(null);
  }, [pending, setRetention]);

  const options = RETENTION_PERIODS.map((p) => ({ value: p.value, label: p.label }));
  const lines = pending ? describeTotals(pending.totals) : [];
  const nothingYet = pending !== null && lines.length === 0;
  const trash = trashName();

  return (
    <div className="rounded-xl border border-border/30 bg-card/50 p-5">
      <div className="mb-4">
        <h3 className="text-sm font-medium text-foreground">Keeping recordings and transcripts</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Nothing is deleted unless you choose a period. NexQ checks once a day, never during a meeting. Meetings you pin with Keep are never touched, and
          neither are copies saved to your export folder. Recordings go to the {trash}.
        </p>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <label className="text-sm text-foreground">Keep audio recordings</label>
          <Select
            label="Keep audio recordings"
            className="w-40"
            value={retention.audio}
            options={options}
            disabled={checking}
            onChange={(v) => void change({ ...retention, audio: v as RetentionPeriod })}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <label className="text-sm text-foreground">Keep transcripts</label>
          <Select
            label="Keep transcripts"
            className="w-40"
            value={retention.transcripts}
            options={options}
            disabled={checking}
            onChange={(v) => void change({ ...retention, transcripts: v as RetentionPeriod })}
          />
        </div>

        <div className="flex items-start gap-2 pt-1">
          <input
            id={checkId}
            type="checkbox"
            className="mt-0.5 h-3.5 w-3.5 accent-[hsl(var(--primary))] disabled:opacity-50"
            checked={retention.deleteMeeting}
            disabled={retention.transcripts === "forever" || checking}
            onChange={(e) => void change({ ...retention, deleteMeeting: e.target.checked })}
          />
          <label htmlFor={checkId} className={`text-xs ${retention.transcripts === "forever" ? "text-muted-foreground/60" : "text-foreground"}`}>
            Delete the whole meeting instead
            <span className="block text-muted-foreground">
              {retention.transcripts === "forever"
                ? "Applies when transcripts are not kept forever."
                : "When a transcript expires, the meeting goes with it: summary, notes, action items and recording."}
            </span>
          </label>
        </div>
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={nothingYet ? "Save this period?" : "Remove what is older than this?"}
        confirmLabel={nothingYet ? "Save" : "Save and remove"}
        tone={nothingYet ? "default" : "danger"}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
        body={
          pending ? (
            <>
              <span className="block">
                Recordings: {periodLabel(pending.next.audio)}. Transcripts: {periodLabel(pending.next.transcripts)}
                {pending.next.deleteMeeting && pending.next.transcripts !== "forever" ? ", deleting the whole meeting." : "."}
              </span>
              {nothingYet ? (
                <span className="mt-2 block">Nothing is that old yet, so nothing is removed now. Older items are removed from the next daily check on.</span>
              ) : (
                <span className="mt-2 block">NexQ will remove this at its next daily check, and again as things get older:</span>
              )}
            </>
          ) : undefined
        }
      >
        {lines.length > 0 && (
          <ul className="space-y-1.5 text-sm text-foreground/90" aria-label="What will be removed">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </ConfirmDialog>
    </div>
  );
}
