import { useCallback, useEffect, useId, useState } from "react";
import { CalendarDays, Trash2 } from "lucide-react";
import { addCalendarFeed, getCalendarStatus, refreshCalendar, removeCalendarFeed } from "../lib/ipc";
import { onCalendarUpdated } from "../lib/events";
import { feedStatusLine, MAX_CALENDARS } from "../lib/calendar";
import type { CalendarStatus } from "../lib/types";
import { Button } from "../ui";

const INPUT =
  "w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20";

/** Where to find the link, one line per service. */
export const GOOGLE_STEPS =
  "Open Google Calendar on the web. Settings, then the calendar under Settings for my calendars, then Integrate calendar. Copy the Secret address in iCal format.";
export const OUTLOOK_STEPS =
  "Open Outlook on the web. Settings, Calendar, Shared calendars, Publish a calendar. Pick the calendar and Can view all details, choose Publish, then copy the ICS link. Some organizations turn publishing off.";

/**
 * Settings → General → Calendar. A calendar is added by pasting its secret ICS link (no sign-in).
 * The link goes straight to the system credential store: this page never gets it back, only
 * a masked form, so removing and pasting again is the way to change it.
 */
export function CalendarSettings() {
  const [status, setStatus] = useState<CalendarStatus | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<"add" | "refresh" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const linkId = useId();
  const errorId = useId();

  useEffect(() => {
    let gone = false;
    const load = () => {
      getCalendarStatus()
        .then((s) => !gone && setStatus(s))
        .catch(() => {});
    };
    load();
    let off: (() => void) | undefined;
    onCalendarUpdated(load)
      .then((u) => (gone ? u() : (off = u)))
      .catch(() => {});
    return () => {
      gone = true;
      off?.();
    };
  }, []);

  const feeds = status?.feeds ?? [];
  const max = status?.max_feeds ?? MAX_CALENDARS;
  const full = feeds.length >= max;

  const add = useCallback(async () => {
    const value = link.trim();
    if (!value) return;
    setBusy("add");
    setError(null);
    try {
      setStatus(await addCalendarFeed(value));
      setLink("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [link]);

  const remove = useCallback(async (slot: number) => {
    setError(null);
    try {
      setStatus(await removeCalendarFeed(slot));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const refresh = useCallback(async () => {
    setBusy("refresh");
    setError(null);
    try {
      setStatus(await refreshCalendar());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, []);

  return (
    <div className="space-y-4 rounded-xl border border-border/30 bg-card/50 p-5">
      <div className="flex gap-2.5">
        <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div>
          <h3 className="text-sm font-medium text-foreground">Calendar</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Paste a calendar's secret link. When a meeting starts, NexQ names it after the event and remembers who was invited, and the home screen shows your next
            meeting with a Join button. NexQ reads the link every 15 minutes through your network settings. No sign-in, no reminders, and nothing else leaves
            your computer. The link is kept in the system credential store, not in settings.
          </p>
        </div>
      </div>

      {feeds.length > 0 && (
        <ul className="divide-y divide-border/30 rounded-lg border border-border/40" aria-label="Calendars">
          {feeds.map((feed) => (
            <li key={feed.slot} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm text-foreground">{feed.masked}</p>
                <p className={`text-meta ${feed.error ? "text-warning" : "text-muted-foreground"}`}>{feedStatusLine(feed)}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => void remove(feed.slot)} aria-label={`Remove calendar ${feed.masked}`}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div>
        <label htmlFor={linkId} className="mb-1.5 block text-xs font-medium text-foreground/80">
          Calendar link
        </label>
        <div className="flex gap-2">
          <input
            id={linkId}
            type="text"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && void add()}
            placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
            spellCheck={false}
            autoComplete="off"
            disabled={full || busy === "add"}
            aria-describedby={error ? errorId : undefined}
            aria-invalid={error ? true : undefined}
            className={INPUT}
          />
          <Button variant="primary" onClick={() => void add()} disabled={!link.trim() || full || busy === "add"}>
            {busy === "add" ? "Adding..." : "Add"}
          </Button>
        </div>
        {error && (
          <p id={errorId} role="alert" className="mt-1.5 text-meta text-destructive">
            {error}
          </p>
        )}
        {full && <p className="mt-1.5 text-meta text-muted-foreground">You can add up to {max} calendars. Remove one to add another.</p>}
      </div>

      {feeds.length > 0 && (
        <div>
          <Button size="sm" onClick={() => void refresh()} disabled={busy !== null}>
            {busy === "refresh" ? "Updating..." : "Update now"}
          </Button>
        </div>
      )}

      <details className="group text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none rounded font-medium text-foreground/80 outline-none ui-focus">Where do I find the link?</summary>
        <div className="mt-2 space-y-2.5">
          <p>
            <span className="font-medium text-foreground/80">Google Calendar. </span>
            {GOOGLE_STEPS}
          </p>
          <p>
            <span className="font-medium text-foreground/80">Outlook. </span>
            {OUTLOOK_STEPS}
          </p>
          <p>Anyone who has the link can read that calendar, so keep it to yourself. If it gets out, reset it in the calendar's settings and paste the new one here.</p>
        </div>
      </details>
    </div>
  );
}
