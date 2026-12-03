/**
 * Word-level comparison of two transcripts (and of a line against its edit).
 *
 *  - [`diffWords`]: the longest common subsequence of the words of two texts,
 *    as one list of marked words for each side.
 *  - [`alignByTime`]: pairs the lines of two versions by when they were said.
 *  - [`compareVersions`]: both together, with the numbers for the header
 *    ("312 words differ (4.1%)").
 *
 * A stretch of words that exists on only one side is a deletion or an
 * insertion; a stretch that was replaced by another is a change (marked on both
 * sides). The compare view marks them with more than colour: strike-through
 * for words only the left has, underline for words only the right has, a wavy
 * underline for words that were replaced.
 */
import { meetingBase, relMs } from "./time";
import i18n, { formatNumber } from "../i18n";

export type WordKind = "same" | "remove" | "add" | "change";

/** One word of a text and what the comparison says about it. */
export interface MarkedWord {
  text: string;
  kind: WordKind;
}

export interface WordDiff {
  /** The words of the first text: `same`, `remove` (not in the other) or `change`. */
  left: MarkedWord[];
  /** The words of the second text: `same`, `add` (not in the first) or `change`. */
  right: MarkedWord[];
  /** Words that differ: for a replaced stretch, the longer side counts. */
  differ: number;
}

export interface DiffOptions {
  /**
   * Compare words without their capitals and the punctuation around them, so a
   * different comma or a capital letter does not count as a different word.
   * Off for an edit (any change to a line shows); on when comparing two
   * transcripts.
   */
  loose?: boolean;
}

/** The words of a text. */
export function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

function normalize(word: string, loose: boolean): string {
  if (!loose) return word;
  const cleaned = word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return cleaned || word.toLowerCase();
}

/** Above this many cells the matrix is not built: the middle is treated as replaced. */
const MAX_CELLS = 4_000_000;

/** The pairs (i, j) of equal words in a longest common subsequence of `a` and `b`. */
function commonPairs(a: string[], b: string[]): [number, number][] {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return [];
  if (n * m > MAX_CELLS) return [];
  // lengths[i][j]: the longest common subsequence of a[i..] and b[j..]
  const width = m + 1;
  const lengths = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lengths[i * width + j] =
        a[i] === b[j] ? lengths[(i + 1) * width + j + 1] + 1 : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

/** Compares two texts word by word. */
export function diffWords(first: string, second: string, options: DiffOptions = {}): WordDiff {
  const loose = options.loose ?? false;
  const a = words(first);
  const b = words(second);
  const na = a.map((w) => normalize(w, loose));
  const nb = b.map((w) => normalize(w, loose));

  // The words both texts start and end with need no matrix.
  let head = 0;
  while (head < na.length && head < nb.length && na[head] === nb[head]) head++;
  let tail = 0;
  while (tail < na.length - head && tail < nb.length - head && na[na.length - 1 - tail] === nb[nb.length - 1 - tail]) tail++;
  const midA = na.slice(head, na.length - tail);
  const midB = nb.slice(head, nb.length - tail);
  const pairs = commonPairs(midA, midB).map(([i, j]) => [i + head, j + head] as [number, number]);

  const left: MarkedWord[] = a.map((text) => ({ text, kind: "same" as WordKind }));
  const right: MarkedWord[] = b.map((text) => ({ text, kind: "same" as WordKind }));
  let differ = 0;
  // Between two matched pairs (and before the first, after the last) lie the words that differ.
  const anchors: [number, number][] = [[-1, -1], ...Array.from({ length: head }, (_, k) => [k, k] as [number, number]), ...pairs];
  for (let k = 0; k < tail; k++) anchors.push([na.length - tail + k, nb.length - tail + k]);
  anchors.push([na.length, nb.length]);
  anchors.sort((x, y) => x[0] - y[0]);
  for (let k = 0; k + 1 < anchors.length; k++) {
    const [ai, bi] = anchors[k];
    const [aj, bj] = anchors[k + 1];
    const removed = aj - ai - 1;
    const added = bj - bi - 1;
    if (removed <= 0 && added <= 0) continue;
    differ += Math.max(removed, added, 0);
    const kindLeft: WordKind = added > 0 ? "change" : "remove";
    const kindRight: WordKind = removed > 0 ? "change" : "add";
    for (let x = ai + 1; x < aj; x++) left[x].kind = kindLeft;
    for (let y = bi + 1; y < bj; y++) right[y].kind = kindRight;
  }
  return { left, right, differ };
}

/** The share of words that differ, as "4.1": of the longer of the two texts. */
export function percentDiffer(differ: number, leftWords: number, rightWords: number): number {
  const longest = Math.max(leftWords, rightWords);
  if (longest === 0) return 0;
  return Math.round((differ / longest) * 1000) / 10;
}

/** The header of the compare view: "312 words differ (4.1%)". */
export function formatDifferHeader(differ: number, percent: number): string {
  if (differ === 0) return i18n.t("meetingTranscript:compare.noneDiffer");
  const one = { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;
  return i18n.t("meetingTranscript:compare.header", { count: differ, number: formatNumber(differ), percent: formatNumber(percent / 100, one) });
}

/** What the compare view needs of a line. */
export interface TimedLine {
  id: string;
  speaker: string;
  speaker_tag: string | null;
  text: string;
  timestamp_ms: number;
}

/** One row of the compare view: what each version has said in the same stretch of time. */
export interface AlignedRow<L extends TimedLine = TimedLine> {
  /** Where the stretch starts (ms). */
  at: number;
  left: L[];
  right: L[];
}

function byTime<L extends TimedLine>(lines: readonly L[]): L[] {
  return lines.slice().sort((a, b) => a.timestamp_ms - b.timestamp_ms || a.id.localeCompare(b.id));
}

/**
 * Pairs the lines of two versions by time. Each line of the left version starts
 * a row that runs until the next one; the lines of the right version that begin
 * in that stretch go beside it. Right lines before the first left line get a row
 * of their own, and so does everything when the left version is empty.
 */
export function alignByTime<L extends TimedLine>(leftLines: readonly L[], rightLines: readonly L[]): AlignedRow<L>[] {
  const left = byTime(leftLines);
  const right = byTime(rightLines);
  const rows: AlignedRow<L>[] = [];
  let r = 0;
  if (left.length === 0) {
    return right.map((line) => ({ at: line.timestamp_ms, left: [], right: [line] }));
  }
  // right lines before the first left line
  const before: L[] = [];
  while (r < right.length && right[r].timestamp_ms < left[0].timestamp_ms) before.push(right[r++]);
  if (before.length > 0) rows.push({ at: before[0].timestamp_ms, left: [], right: before });
  for (let i = 0; i < left.length; i++) {
    const same = [left[i]];
    // left lines said at the very same moment stay in one row
    while (i + 1 < left.length && left[i + 1].timestamp_ms === left[i].timestamp_ms) same.push(left[++i]);
    const stop = i + 1 < left.length ? left[i + 1].timestamp_ms : Infinity;
    const mine: L[] = [];
    while (r < right.length && right[r].timestamp_ms < stop) mine.push(right[r++]);
    rows.push({ at: same[0].timestamp_ms, left: same, right: mine });
  }
  return rows;
}

export interface ComparedRow<L extends TimedLine = TimedLine> extends AlignedRow<L> {
  diff: WordDiff;
}

export interface Comparison<L extends TimedLine = TimedLine> {
  rows: ComparedRow<L>[];
  differ: number;
  leftWords: number;
  rightWords: number;
  percent: number;
  header: string;
}

function joined(lines: readonly TimedLine[]): string {
  return lines.map((l) => l.text.trim()).filter(Boolean).join(" ");
}

/** Two versions side by side: aligned by time, compared word by word, with the numbers for the header. */
export function compareVersions<L extends TimedLine>(leftLines: readonly L[], rightLines: readonly L[]): Comparison<L> {
  const rows = alignByTime(leftLines, rightLines).map((row): ComparedRow<L> => ({ ...row, diff: diffWords(joined(row.left), joined(row.right), { loose: true }) }));
  const differ = rows.reduce((sum, row) => sum + row.diff.differ, 0);
  const leftWords = rows.reduce((sum, row) => sum + row.diff.left.length, 0);
  const rightWords = rows.reduce((sum, row) => sum + row.diff.right.length, 0);
  const percent = percentDiffer(differ, leftWords, rightWords);
  return { rows, differ, leftWords, rightWords, percent, header: formatDifferHeader(differ, percent) };
}

/**
 * `compareVersions` on the meeting's own clock. Versions stamp their lines differently (the live
 * one in ms since the start, a transcribed-again one in epoch ms, or the other way round), so each
 * line is mapped to ms since the meeting started first, and the rows' times are on that clock.
 */
export function compareOnMeetingClock<L extends TimedLine>(leftLines: readonly L[], rightLines: readonly L[], meetingStartMs: number | null | undefined): Comparison<L> {
  const base = meetingBase(meetingStartMs, [...leftLines, ...rightLines].map((l) => l.timestamp_ms));
  const onClock = (lines: readonly L[]): L[] => lines.map((l) => ({ ...l, timestamp_ms: relMs(l.timestamp_ms, base) }));
  return compareVersions(onClock(leftLines), onClock(rightLines));
}
