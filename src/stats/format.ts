import type { StatsLine, StatsPeriod } from "../lib/types";

/** "11.2 h", "42 min", "0 h": hours to one decimal, minutes under an hour. */
export function formatHours(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0 h";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min`;
  const h = Math.round((seconds / 3600) * 10) / 10;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** The quiet line on the home: "This month: 14 meetings · 11.2 h · 9 open action items". */
export function statsLineText(line: StatsLine): string {
  if (line.meetings === 0) return "This month: no meetings yet";
  const parts = [plural(line.meetings, "meeting", "meetings"), formatHours(line.seconds)];
  if (line.open_items > 0) parts.push(`${plural(line.open_items, "open action item", "open action items")}`);
  return `This month: ${parts.join(" · ")}`;
}

/** Is this what the backend sends? The home line hides itself for anything else rather than show nonsense. */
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

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const monthFmt = new Intl.DateTimeFormat(undefined, { month: "short" });
const monthYearFmt = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

export const dayLabel = (day: string) => dayFmt.format(parseDay(day));
export const shortDay = (day: string) => shortFmt.format(parseDay(day));
export const monthName = (day: string) => monthFmt.format(parseDay(day));

/** "December 2026", "Q4 2026" or "2026": what the period is, from its first day. */
export function periodLabel(period: StatsPeriod, periodStart: string): string {
  const d = parseDay(periodStart);
  if (period === "month") return monthYearFmt.format(d);
  if (period === "quarter") return `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
  return String(d.getFullYear());
}

/** What the cell of a day says, to the eye (tooltip) and the ear (label). */
export function dayText(day: string, meetings: number, seconds: number): string {
  if (meetings === 0) return `${dayLabel(day)}: no meetings`;
  return `${dayLabel(day)}: ${plural(meetings, "meeting", "meetings")}, ${formatHours(seconds)}`;
}

/** Share of `a` in `a + b`, whole percent; null when there is nothing to share. */
export function sharePercent(a: number, b: number): number | null {
  const total = a + b;
  return total > 0 ? Math.round((a / total) * 100) : null;
}
