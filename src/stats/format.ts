import type { TFunction } from "i18next";
import { formatDate, formatNumber } from "../i18n/format";
import type { StatsLine, StatsPeriod } from "../lib/types";

/** The translate function of the "stats" namespace (what `useT("stats")` returns). */
export type T = TFunction;

const nf = (n: number, digits = 0) => formatNumber(n, { maximumFractionDigits: digits });

/** "11.2 h", "42 min", "0 h": hours to one decimal, minutes under an hour. */
export function formatHours(seconds: number, t: T): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return t("unit.hours", { value: "0" });
  if (seconds < 3600) return t("unit.minutes", { value: nf(Math.max(1, Math.round(seconds / 60))) });
  const h = Math.round((seconds / 3600) * 10) / 10;
  return t("unit.hours", { value: nf(h, 1) });
}

/** "14 s", "2 min 10 s", "1 h 5 min": a stretch of speaking or a meeting, two units at most. */
export function formatSpan(seconds: number, t: T): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return t("unit.seconds", { value: nf(s) });
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const rest = s % 60;
    return rest === 0 ? t("unit.minutes", { value: nf(m) }) : t("unit.minutesSeconds", { minutes: nf(m), seconds: nf(rest) });
  }
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (m === 60) return t("unit.hours", { value: nf(h + 1) });
  return m === 0 ? t("unit.hours", { value: nf(h) }) : t("unit.hoursMinutes", { hours: nf(h), minutes: nf(m) });
}

/** Meetings in words, in the UI language: "14 meetings". */
export const meetingsText = (n: number, t: T) => t("count.meetings", { count: n, formatted: nf(n) });

/** The home card's one sentence (its accessible name): "This month: 14 meetings · 11.2 h · 9 open action items". */
export function statsCardText(line: StatsLine, t: T): string {
  if (line.meetings === 0) return t("card.none");
  const parts = [meetingsText(line.meetings, t), formatHours(line.seconds, t)];
  if (line.open_items > 0) parts.push(t("count.openItems", { count: line.open_items, formatted: nf(line.open_items) }));
  return t("card.summary", { parts: parts.join(" · ") });
}

/** Is this what the backend sends? The home card hides itself for anything else rather than show nonsense. */
export function isStatsLine(x: unknown): x is StatsLine {
  const l = x as StatsLine | null;
  return !!l && typeof l === "object" && typeof l.meetings === "number" && typeof l.seconds === "number" && typeof l.open_items === "number" && typeof l.any === "boolean";
}

/** A "YYYY-MM-DD" day as a local date (a bare `new Date("2026-12-01")` is UTC midnight, the evening before in the Americas). */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const dayLabel = (day: string) => formatDate(parseDay(day), { weekday: "short", day: "numeric", month: "short", year: "numeric" });
export const shortDay = (day: string) => formatDate(parseDay(day), { day: "numeric", month: "short" });
export const monthName = (day: string) => formatDate(parseDay(day), { month: "short" });

/** "Mon" ... "Sun" for 0 to 6 (Monday first), long or short, in the UI language. */
export function weekdayName(weekday: number, style: "short" | "long" = "short"): string {
  return formatDate(new Date(2024, 0, 1 + weekday), { weekday: style }); // 2024-01-01 was a Monday
}

/** "December 2026", "Q4 2026" or "2026": what the period is, from its first day. */
export function periodLabel(period: StatsPeriod, periodStart: string, t: T): string {
  const d = parseDay(periodStart);
  if (period === "month") return formatDate(d, { month: "long", year: "numeric" });
  if (period === "quarter") return t("period.quarterLabel", { quarter: Math.floor(d.getMonth() / 3) + 1, year: d.getFullYear() });
  return String(d.getFullYear());
}

/** What the cell of a day says, to the eye (tooltip) and the ear (label). */
export function dayText(day: string, meetings: number, seconds: number, t: T): string {
  if (meetings === 0) return t("year.cellNone", { day: dayLabel(day) });
  return t("year.cell", { day: dayLabel(day), meetings: meetingsText(meetings, t), time: formatHours(seconds, t) });
}

/** Share of `a` in `a + b`, whole percent; null when there is nothing to share. */
export function sharePercent(a: number, b: number): number | null {
  const total = a + b;
  return total > 0 ? Math.round((a / total) * 100) : null;
}

/** The hour rows of the "when you meet" grid: before 7:00, one row per hour from 7:00 to 21:00, and 21:00 onwards. */
export const FIRST_HOUR = 7;
export const LAST_HOUR = 21; // the first hour that belongs to "late"
export type HourRow = "early" | number | "late";
export const HOUR_ROWS: HourRow[] = ["early", ...Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => FIRST_HOUR + i), "late"];

export function rowOfHour(hour: number): HourRow {
  return hour < FIRST_HOUR ? "early" : hour >= LAST_HOUR ? "late" : hour;
}
