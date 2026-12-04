import { useEffect, useState } from "react";
import { ConfirmDialog, Button } from "../../ui";
import { deleteMeetingRecap, getMeetingRecap } from "../../lib/ipc";
import { useMeetingStore } from "../../stores/meetingStore";
import { showToast } from "../../stores/toastStore";
import { useWorkspaceStore } from "../../stores/workspaceStore";
import type { MeetingRecap } from "../../lib/types";
import i18n, { useT, formatDate } from "../../i18n";
/** "12 Nov 2026": the day a recap was written. */
export function recapDate(created_at: number): string {
  return formatDate(created_at, { day: "numeric", month: "short", year: "numeric" }, i18n.language === "en" ? "en-GB" : i18n.language);
}

/**
 * The short recap the AI wrote for a meeting that has no summary, read-only. Deleting it asks first and
 * it is not written again. Shows nothing when there is none.
 */
export function RecapBlock({ meetingId }: { meetingId: string }) {
  const t = useT("meeting");
  const [recap, setRecap] = useState<MeetingRecap | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let live = true;
    setRecap(null);
    getMeetingRecap(meetingId)
      .then((r) => live && setRecap(r && typeof r.text === "string" && r.text.trim() ? r : null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [meetingId]);

  if (!recap) return null;

  const remove = async () => {
    setAsking(false);
    try {
      await deleteMeetingRecap(meetingId);
      setRecap(null);
      void useMeetingStore.getState().loadRecentMeetings();
      void useWorkspaceStore.getState().refresh();
    } catch (e) {
      showToast(i18n.t("meeting:recap.deleteFailed", { error: e instanceof Error ? e.message : String(e) }), "error");
    }
  };

  return (
    <section aria-label={t("recap.label")} className="mx-auto mb-4 max-w-3xl px-6 pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="ui-section text-foreground">{t("recap.heading", { date: recapDate(recap.created_at) })}</h3>
        <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>
          {t("recap.delete")}
        </Button>
      </div>
      <p className="ui-meta ui-measure mt-0.5 text-muted-foreground">{t("recap.note")}</p>
      <p className="ui-body ui-measure mt-2 whitespace-pre-wrap rounded-lg border-l-2 border-[hsl(var(--hue-violet)/0.6)] bg-[hsl(var(--hue-violet)/0.08)] px-3 py-2 text-foreground">{recap.text}</p>
      <ConfirmDialog
        open={asking}
        tone="danger"
        title={t("recap.dialogTitle")}
        body={t("recap.dialogBody")}
        confirmLabel={t("recap.dialogConfirm")}
        onConfirm={() => void remove()}
        onCancel={() => setAsking(false)}
      />
    </section>
  );
}
