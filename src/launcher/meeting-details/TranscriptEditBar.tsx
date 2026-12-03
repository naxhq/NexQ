import { useState } from "react";
import { History, Undo2 } from "lucide-react";
import { Button, ConfirmDialog, Kbd, Switch } from "../../ui";
import type { TranscriptEditing } from "../../hooks/useTranscriptEditing";
import type { TranscriptVersion } from "../../lib/types";
import { formatShortcut } from "../../lib/shortcutLabel";

/** "2 lines edited · 1 line removed". */
export function editSummary(counts: { edited: number; removed: number }): string {
  const parts: string[] = [];
  if (counts.edited > 0) parts.push(`${counts.edited} ${counts.edited === 1 ? "line" : "lines"} edited`);
  if (counts.removed > 0) parts.push(`${counts.removed} ${counts.removed === 1 ? "line" : "lines"} removed`);
  return parts.join(" · ");
}

interface Props {
  editing: TranscriptEditing;
  versions: TranscriptVersion[];
  onOpenVersions: () => void;
}

/**
 * The strip above a saved transcript: what has been edited, "Show original", "Restore all edits", Undo,
 * and the way to the transcript versions.
 */
export function TranscriptEditBar({ editing, versions, onOpenVersions }: Props) {
  const [asking, setAsking] = useState(false);
  const { counts } = editing;
  const total = counts.edited + counts.removed;
  const active = versions.find((v) => v.is_active);
  const canEdit = !!editing.rowEditing;

  if (!canEdit && versions.length === 0) return null;

  return (
    <div className="mx-1 mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1" data-testid="transcript-edit-bar">
      {total > 0 ? (
        <p role="status" className="ui-meta text-muted-foreground">
          {editSummary(counts)}
        </p>
      ) : (
        canEdit && <p className="ui-meta text-muted-foreground">Hover a line to edit it. Your original is always kept.</p>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {total > 0 && (
          <>
            <Switch checked={editing.showOriginal} onChange={editing.setShowOriginal} label="Show original" />
            <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
              Restore all edits
            </Button>
          </>
        )}
        {canEdit && (
          <Button size="sm" variant="ghost" onClick={editing.undo} disabled={!editing.canUndo} aria-keyshortcuts="Control+Z">
            <Undo2 className="h-3 w-3" aria-hidden="true" />
            Undo
            <Kbd>{formatShortcut("Ctrl+Z")}</Kbd>
          </Button>
        )}
        {versions.length > 0 && (
          <Button size="sm" onClick={onOpenVersions}>
            <History className="h-3 w-3" aria-hidden="true" />
            Versions
            <span className="ui-meta text-muted-foreground">
              {active ? `${active.label}${versions.length > 1 ? ` · ${versions.length}` : ""}` : versions.length}
            </span>
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        tone="danger"
        title="Restore every original line?"
        body={`${editSummary(counts)}. All of them go back to what was said. This can't be undone.`}
        confirmLabel="Restore all edits"
        onConfirm={() => {
          setAsking(false);
          void editing.restoreAll();
        }}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}

interface BannerProps {
  onRegenerate: () => void;
  busy?: boolean;
}

/** The summary is older than the last edit. Nothing is written again by itself. */
export function StaleSummaryBanner({ onRegenerate, busy = false }: BannerProps) {
  return (
    <div role="status" data-testid="stale-summary-banner" className="mx-1 mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-accent/50 px-3 py-1.5">
      <p className="ui-body text-foreground">Transcript edited since this summary</p>
      <span aria-hidden="true" className="text-muted-foreground">
        ·
      </span>
      <Button size="sm" variant="ghost" onClick={onRegenerate} disabled={busy}>
        Regenerate
      </Button>
    </div>
  );
}
