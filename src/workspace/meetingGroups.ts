import type { MeetingSummary } from "../lib/types";
import { getDateGroup } from "../lib/utils";
import i18n from "../i18n";
import { formatClock, formatDayMonth } from "./whenFormat";

export interface MeetingGroup {
  label: string;
  meetings: MeetingSummary[];
}

const LABELS: Record<string, () => string> = {
  Today: () => i18n.t("workspace:groups.today"),
  Yesterday: () => i18n.t("workspace:groups.yesterday"),
  "This Week": () => i18n.t("workspace:groups.thisWeek"),
  Earlier: () => i18n.t("workspace:groups.earlier"),
};

/** Date groups in reading order; empty groups are left out. Input order is kept inside a group. */
export function groupMeetingsByDate(meetings: MeetingSummary[]): MeetingGroup[] {
  const order = ["Today", "Yesterday", "This Week", "Earlier"];
  const buckets = new Map<string, MeetingSummary[]>(order.map((k) => [k, []]));
  for (const m of meetings) buckets.get(getDateGroup(m.start_time))?.push(m);
  return order
    .map((k) => ({ label: LABELS[k](), meetings: buckets.get(k) ?? [] }))
    .filter((g) => g.meetings.length > 0);
}

export type MeetingFilter = "all" | "favorites" | "with_summary" | "online" | "in_person";

// `label` is read when the menu draws (a getter), so a language switch shows at once.
export const MEETING_FILTERS: ReadonlyArray<{ key: MeetingFilter; label: string }> = [
  { key: "all", get label() { return i18n.t("workspace:filters.all"); } },
  { key: "favorites", get label() { return i18n.t("workspace:filters.favorites"); } },
  { key: "with_summary", get label() { return i18n.t("workspace:filters.with_summary"); } },
  { key: "online", get label() { return i18n.t("workspace:filters.online"); } },
  { key: "in_person", get label() { return i18n.t("workspace:filters.in_person"); } },
];

export function filterMeetings(list: MeetingSummary[], filter: MeetingFilter, favorites: Set<string>): MeetingSummary[] {
  switch (filter) {
    case "favorites":
      return list.filter((m) => favorites.has(m.id));
    case "with_summary":
      return list.filter((m) => m.has_summary);
    case "online":
      return list.filter((m) => m.audio_mode === "online");
    case "in_person":
      return list.filter((m) => m.audio_mode === "in_person");
    default:
      return list;
  }
}

/**
 * When a meeting happened, quietly: the time for today and yesterday (the date
 * group already says which), else "15 Nov", with the year only when it is not this one.
 */
export function formatMeetingWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 86400000;
  if (day(now) - day(d) <= 1) return formatClock(d);
  return formatDayMonth(d, d.getFullYear() !== now.getFullYear());
}
