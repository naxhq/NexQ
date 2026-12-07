import i18n, { formatListPlain, formatNumber } from "../i18n";
import type { RetentionConfig, RetentionPeriod, RetentionTotals } from "./types";

/** Longest first. A later entry removes things sooner. The words are `settings:retention.periods.<value>`. */
export const RETENTION_PERIODS: { value: RetentionPeriod }[] = [
  { value: "forever" },
  { value: "1y" },
  { value: "3m" },
  { value: "1m" },
  { value: "1w" },
  { value: "1d" },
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
  // B, KB, MB and GB are symbols, the same in every language; only the number follows the language.
  if (bytes < 1024) return `${formatNumber(bytes)} B`;
  if (bytes < 1024 * 1024) return `${formatNumber(Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${formatNumber(Math.round(bytes / (1024 * 1024)))} MB`;
  return `${formatNumber(bytes / (1024 * 1024 * 1024), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`;
}

/** "12 recordings": a counted noun, in the window's language (`common:retention.count.<noun>`). */
const counted = (noun: "recording" | "transcript" | "line" | "meeting", n: number): string =>
  i18n.t(`common:retention.count.${noun}`, { count: n, n: formatNumber(n) });

/** The name of the system trash, for the words ("Recycle Bin" on Windows, "Trash" on a Mac or Linux). */
export function trashName(userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent): string {
  if (/Mac/i.test(userAgent)) return i18n.t("common:retention.trash.mac");
  if (/Linux/i.test(userAgent) && !/Android/i.test(userAgent)) return i18n.t("common:retention.trash.linux");
  return i18n.t("common:retention.trash.other");
}

/** What the confirmation says will go, one line per kind. Empty when nothing is old enough yet. */
export function describeTotals(t: RetentionTotals, trash: string = trashName()): string[] {
  const lines: string[] = [];
  if (t.audio_meetings > 0) {
    lines.push(i18n.t("common:retention.willGo", { recordings: counted("recording", t.audio_meetings), size: formatBytes(t.audio_bytes), trash }));
  }
  if (t.transcript_meetings > 0) {
    lines.push(
      i18n.t("common:retention.willDeleteTranscripts", {
        transcripts: counted("transcript", t.transcript_meetings),
        lines: counted("line", t.transcript_segments),
      }),
    );
  }
  if (t.deleted_meetings > 0) {
    lines.push(
      i18n.t("common:retention.willDeleteMeetings", { meetings: counted("meeting", t.deleted_meetings), size: formatBytes(t.deleted_bytes), trash }),
    );
  }
  return lines;
}

/** The one quiet notice after a run that removed something. Null when it removed nothing. */
export function runMessage(t: RetentionTotals, trash: string = trashName()): string | null {
  const parts: string[] = [];
  if (t.audio_meetings > 0) parts.push(i18n.t("common:retention.run.recordings", { recordings: counted("recording", t.audio_meetings), trash }));
  if (t.transcript_meetings > 0) parts.push(i18n.t("common:retention.run.transcripts", { transcripts: counted("transcript", t.transcript_meetings) }));
  if (t.deleted_meetings > 0) parts.push(i18n.t("common:retention.run.meetings", { meetings: counted("meeting", t.deleted_meetings) }));
  return parts.length > 0 ? i18n.t("common:retention.run.done", { parts: formatListPlain(parts) }) : null;
}

/** Said on the Keep pin, on the meeting page and in the list. */
export const keepTooltip = (): string => i18n.t("common:retention.keepTooltip");
