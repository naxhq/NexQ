import i18n from "../i18n";
import type { RetentionConfig, RetentionPeriod, RetentionTotals } from "./types";

/** Longest first. A later entry removes things sooner. */
export const RETENTION_PERIODS: { value: RetentionPeriod; label: string }[] = [
  { value: "forever", label: "Forever" },
  { value: "1y", label: "1 year" },
  { value: "3m", label: "3 months" },
  { value: "1m", label: "1 month" },
  { value: "1w", label: "1 week" },
  { value: "1d", label: "1 day" },
];

/** Nothing is ever removed unless the user chooses it: every install starts here. */
export const DEFAULT_RETENTION: RetentionConfig = { audio: "forever", transcripts: "forever", deleteMeeting: false };

const RANK: Record<RetentionPeriod, number> = { forever: 0, "1y": 1, "3m": 2, "1m": 3, "1w": 4, "1d": 5 };

function period(value: unknown): RetentionPeriod {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(RANK, value) ? (value as RetentionPeriod) : "forever";
}

/**
 * A saved retention setting as a complete one. A config saved by an older version (no key),
 * a partial or a damaged value falls back to "Forever" field by field.
 */
export function normalizeRetention(value: unknown): RetentionConfig {
  if (!value || typeof value !== "object") return { ...DEFAULT_RETENTION };
  const v = value as Partial<Record<keyof RetentionConfig, unknown>>;
  return { audio: period(v.audio), transcripts: period(v.transcripts), deleteMeeting: v.deleteMeeting === true };
}

/** The label of a period ("3 months"). */
export function periodLabel(value: RetentionPeriod): string {
  return RETENTION_PERIODS.find((p) => p.value === value)?.label ?? "Forever";
}

/**
 * Whether saving `next` can remove something that `current` would not: a shorter period for
 * either, or "delete the whole meeting" turned on while transcripts expire. Lengthening a
 * period, or turning the checkbox off, never needs a question.
 */
export function removesMore(current: RetentionConfig, next: RetentionConfig): boolean {
  if (RANK[next.audio] > RANK[current.audio]) return true;
  if (RANK[next.transcripts] > RANK[current.transcripts]) return true;
  return next.deleteMeeting && !current.deleteMeeting && next.transcripts !== "forever";
}

/** "1.4 GB", "820 MB", "12 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** The name of the system trash, for the words ("Recycle Bin" on Windows, "Trash" on a Mac). */
export function trashName(userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  return /Mac/i.test(userAgent) ? "Trash" : "Recycle Bin";
}

/** What the confirmation says will go, one line per kind. Empty when nothing is old enough yet. */
export function describeTotals(t: RetentionTotals, trash: string = trashName()): string[] {
  const lines: string[] = [];
  if (t.audio_meetings > 0) {
    lines.push(`${plural(t.audio_meetings, "recording", "recordings")} (${formatBytes(t.audio_bytes)}) will go to the ${trash}.`);
  }
  if (t.transcript_meetings > 0) {
    lines.push(
      `${plural(t.transcript_meetings, "transcript", "transcripts")} (${plural(t.transcript_segments, "line", "lines")}) will be deleted. The meetings stay with their summary, notes and action items.`,
    );
  }
  if (t.deleted_meetings > 0) {
    lines.push(
      `${plural(t.deleted_meetings, "meeting", "meetings")} will be deleted with their transcripts and recordings (${formatBytes(t.deleted_bytes)}). Recordings go to the ${trash}.`,
    );
  }
  return lines;
}

/** The one quiet notice after a run that removed something. Null when it removed nothing. */
export function runMessage(t: RetentionTotals, trash: string = trashName()): string | null {
  const parts: string[] = [];
  if (t.audio_meetings > 0) parts.push(`${plural(t.audio_meetings, "recording", "recordings")} moved to the ${trash}`);
  if (t.transcript_meetings > 0) parts.push(`${plural(t.transcript_meetings, "transcript", "transcripts")} deleted`);
  if (t.deleted_meetings > 0) parts.push(`${plural(t.deleted_meetings, "meeting", "meetings")} deleted`);
  return parts.length > 0 ? `${parts.join(", ")}, as set in Settings.` : null;
}

/** Said on the Keep pin, on the meeting page and in the list. */
export const keepTooltip = (): string => i18n.t("common:retention.keepTooltip");
