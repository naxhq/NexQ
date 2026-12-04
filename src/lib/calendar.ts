import { backendTextNow } from "./backendMessage";
import i18n from "../i18n";
import type { CalendarFeedStatus, NextCalendarEvent } from "./types";

const say = (key: string, values?: Record<string, string>): string => i18n.t(key, { ns: "calendar", ...values });

/** The most calendars that can be added (the backend refuses more). */
export const MAX_CALENDARS = 5;

const clock = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "Last updated 10:42", or the problem when the last read failed ("Couldn't reach the calendar"). */
export function feedStatusLine(feed: Pick<CalendarFeedStatus, "last_updated" | "error" | "error_code" | "error_params">): string {
  const when = feed.last_updated ? new Date(feed.last_updated) : null;
  const updated = when && !Number.isNaN(when.getTime()) ? say("status.updated", { time: clock(when) }) : null;
  if (feed.error) {
    const error = feed.error_code ? backendTextNow({ code: feed.error_code, params: feed.error_params ?? {}, message: feed.error }) : feed.error;
    return updated ? say("status.withError", { error, updated }) : error;
  }
  return updated ?? say("status.reading");
}

/** "at 14:00", "tomorrow at 09:00", "Thu at 09:00" (a time later than now). */
export function whenLabel(start: Date, now: Date): string {
  if (sameDay(start, now)) return say("next.at", { time: clock(start) });
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(start, tomorrow)) return say("next.tomorrowAt", { time: clock(start) });
  return say("next.dayAt", { day: start.toLocaleDateString([], { weekday: "short" }), time: clock(start) });
}

/** The label of the "Next" line: how the event is named and when. */
export function nextEventLabel(event: Pick<NextCalendarEvent, "title" | "start" | "end" | "in_progress">, now: Date = new Date()): { lead: string; title: string; when: string } {
  const title = event.title.trim() || say("next.untitled");
  if (event.in_progress) {
    const end = new Date(event.end);
    const until = Number.isNaN(end.getTime()) || end <= new Date(event.start) ? "" : say("next.until", { time: clock(end) });
    return { lead: say("next.now"), title, when: until };
  }
  return { lead: say("next.next"), title, when: whenLabel(new Date(event.start), now) };
}
