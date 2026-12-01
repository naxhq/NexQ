import { meetingBase, relMs } from "../lib/time";
import type { TopicSection, TranscriptSegment } from "../lib/types";

export type TranscriptItem =
  | { kind: "chapter"; section: TopicSection }
  | { kind: "line"; segment: TranscriptSegment };

/**
 * Lines with each chapter's divider in front of the first line that starts at or after it.
 * A chapter newer than every line goes last. No chapters, no change: the lines come back alone.
 */
export function withChapters(
  segments: TranscriptSegment[],
  sections: TopicSection[],
  meetingStartMs: number | null | undefined,
): TranscriptItem[] {
  if (sections.length === 0) return segments.map((segment) => ({ kind: "line", segment }));
  const base = meetingBase(meetingStartMs, segments.map((s) => s.timestamp_ms));
  const ordered = [...sections].sort((a, b) => a.start_ms - b.start_ms);
  const items: TranscriptItem[] = [];
  let next = 0;
  for (const segment of segments) {
    const at = relMs(segment.timestamp_ms, base);
    while (next < ordered.length && ordered[next].start_ms <= at) {
      items.push({ kind: "chapter", section: ordered[next++] });
    }
    items.push({ kind: "line", segment });
  }
  while (next < ordered.length) items.push({ kind: "chapter", section: ordered[next++] });
  return items;
}
