import { useState } from "react";
import { History, PenLine, Undo2 } from "lucide-react";
import { Button, ConfirmDialog, Kbd, Switch } from "../../ui";
import type { TranscriptEditing } from "../../hooks/useTranscriptEditing";
import type { TranscriptVersion } from "../../lib/types";
import { formatShortcut } from "../../lib/shortcutLabel";
import i18n, { useT } from "../../i18n";
import { ActionTip } from "./ActionTip";

/** "2 lines edited · 1 line removed". */
export function editSummary(counts: { edited: number; removed: number }): string {
  const edited = counts.edited > 0 ? i18n.t("meetingTranscript:editBar.summary.edited", { count: counts.edited }) : "";
  const removed = counts.removed > 0 ? i18n.t("meetingTranscript:editBar.summary.removed", { count: counts.removed }) : "";
  if (edited && removed) return i18n.t("meetingTranscript:editBar.summary.join", { first: edited, second: removed });
  return edited || removed;
}

interface Props {
  editing: TranscriptEditing;
  versions: TranscriptVersion[];
  onOpenVersions: () => void;
}

/**
 * The transcript editor's own strip (a labelled, tinted toolbar above a saved transcript, apart from the
 * meeting actions above the tabs): what has been edited, "Show original", "Restore all edits", Undo,
 * and the way to the transcript versions.
 */
export function TranscriptEditBar({ editing, versions, onOpenVersions }: Props) {
  const t = useT("meetingTranscript");
  const [asking, setAsking] = useState(false);
  const { counts } = editing;
  const total = counts.edited + counts.removed;
  const active = versions.find((v) => v.is_active);
  const canEdit = !!editing.rowEditing;

  if (!canEdit && versions.length === 0) return null;

  return (
    <div
      role="toolbar"
      aria-label={t("editBar.label")}
      className="mx-1 mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-border/40 bg-secondary/20 px-2.5 py-1"
      data-testid="transcript-edit-bar"
    >
      <span className="ui-meta inline-flex items-center gap-1.5 font-semibold text-foreground/80">
        <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
        {t("editBar.label")}
      </span>
      {total > 0 ? (
        <p role="status" className="ui-meta text-muted-foreground">
          {editSummary(counts)}
        </p>
      ) : (
        canEdit && <p className="ui-meta text-muted-foreground">{t("editBar.hint")}</p>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {total > 0 && (
          <>
            <ActionTip name={t("editBar.showOriginal")} effect={t("help.showOriginal")}>
              <span className="inline-flex">
                <Switch checked={editing.showOriginal} onChange={editing.setShowOriginal} label={t("editBar.showOriginal")} />
              </span>
            </ActionTip>
            <ActionTip name={t("editBar.restoreAll")} effect={t("help.restoreAll")}>
              <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
                {t("editBar.restoreAll")}
              </Button>
            </ActionTip>
          </>
        )}
        {canEdit && (
          <ActionTip name={t("editBar.undo")} shortcut={formatShortcut("Ctrl+Z")} effect={t("help.undo")}>
            <Button size="sm" variant="ghost" onClick={editing.undo} disabled={!editing.canUndo} aria-keyshortcuts="Control+Z">
              <Undo2 className="h-3 w-3" aria-hidden="true" />
              {t("editBar.undo")}
              <Kbd>{formatShortcut("Ctrl+Z")}</Kbd>
            </Button>
          </ActionTip>
        )}
        {versions.length > 0 && (
          <ActionTip name={t("editBar.versions")} effect={t("help.versions")}>
            <Button size="sm" onClick={onOpenVersions}>
              <History className="h-3 w-3" aria-hidden="true" />
              {t("editBar.versions")}
              <span className="ui-meta text-muted-foreground">
                {active ? (versions.length > 1 ? t("editBar.versionsBadgeMany", { label: active.label, count: versions.length }) : active.label) : versions.length}
              </span>
            </Button>
          </ActionTip>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        tone="danger"
        title={t("editBar.restoreTitle")}
        body={t("editBar.restoreBody", { summary: editSummary(counts) })}
        confirmLabel={t("editBar.restoreAll")}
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
  const t = useT("meetingTranscript");
  return (
    <div role="status" data-testid="stale-summary-banner" className="mx-1 mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-accent/50 px-3 py-1.5">
      <p className="ui-body text-foreground">{t("editBar.staleText")}</p>
      <span aria-hidden="true" className="text-muted-foreground">
        ·
      </span>
      <ActionTip name={t("editBar.regenerate")} effect={t("help.regenerate")}>
        <Button size="sm" variant="ghost" onClick={onRegenerate} disabled={busy}>
          {t("editBar.regenerate")}
        </Button>
      </ActionTip>
    </div>
  );
}
