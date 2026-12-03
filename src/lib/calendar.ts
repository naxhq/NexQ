import type { CalendarFeedStatus, NextCalendarEvent } from "./types";

/** The most calendars that can be added (the backend refuses more). */
export const MAX_CALENDARS = 5;

const clock = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "Last updated 10:42", or the problem when the last read failed ("Couldn't reach the calendar"). */
export function feedStatusLine(feed: Pick<CalendarFeedStatus, "last_updated" | "error">): string {
  const when = feed.last_updated ? new Date(feed.last_updated) : null;
  const updated = when && !Number.isNaN(when.getTime()) ? `Last updated ${clock(when)}` : null;
  if (feed.error) return updated ? `${feed.error}. ${updated}` : feed.error;
  return updated ?? "Reading the calendar...";
}

/** "at 14:00", "tomorrow at 09:00", "Thu at 09:00" (a time later than now). */
export function whenLabel(start: Date, now: Date): string {
  if (sameDay(start, now)) return `at ${clock(start)}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(start, tomorrow)) return `tomorrow at ${clock(start)}`;
  return `${start.toLocaleDateString([], { weekday: "short" })} at ${clock(start)}`;
}

/** The label of the "Next" line: how the event is named and when. */
export function nextEventLabel(event: Pick<NextCalendarEvent, "title" | "start" | "end" | "in_progress">, now: Date = new Date()): { lead: string; title: string; when: string } {
  const title = event.title.trim() || "Untitled event";
  if (event.in_progress) {
    const end = new Date(event.end);
    const until = Number.isNaN(end.getTime()) || end <= new Date(event.start) ? "" : `until ${clock(end)}`;
    return { lead: "Now", title, when: until };
  }
  return { lead: "Next", title, when: whenLabel(new Date(event.start), now) };
}
