import { useCallback } from "react";
import { CalendarClock } from "lucide-react";
import { openCalendarJoin } from "../lib/ipc";
import { nextEventLabel } from "../lib/calendar";
import { showToast } from "../stores/toastStore";
import { useNextCalendarEvent } from "../hooks/useNextCalendarEvent";
import { useT } from "../i18n";
import { TruncatedText } from "../ui";

/**
 * "Next: Weekly sync at 14:00 · Join" under the launcher header. Shown only when a calendar
 * is added and an event is running or starts within a day. Join opens the link in the
 * browser after the click: NexQ never opens it, reminds, or notifies by itself.
 */
export function NextMeetingLine({ enabled = true }: { enabled?: boolean }) {
  const t = useT("launcher");
  const event = useNextCalendarEvent(enabled);

  const join = useCallback(() => {
    if (!event) return;
    openCalendarJoin(event.id).catch((e) => showToast(e instanceof Error ? e.message : String(e), "error"));
  }, [event]);

  if (!event) return null;
  const { lead, title, when } = nextEventLabel(event);
  const app = event.join_app_name;

  return (
    <div className="flex min-w-0 items-center gap-2 border-b border-border px-5 py-1.5 ui-meta text-muted-foreground" data-testid="next-meeting">
      <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <TruncatedText text={`${t("next.lead", { lead })}${title}${when ? ` ${when}` : ""}`} className="min-w-0">
        <span>{t("next.lead", { lead })}</span>
        <span className="font-medium text-foreground">{title}</span>
        {when && <span> {when}</span>}
      </TruncatedText>
      {event.has_join && (
        <>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={join}
            aria-label={app ? t("next.joinIn", { title, app }) : t("next.join", { title })}
            className="shrink-0 cursor-pointer rounded font-medium text-primary outline-none hover:underline ui-focus"
          >
            {t("next.joinButton")}
          </button>
        </>
      )}
    </div>
  );
}
