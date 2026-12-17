import type { TranscriptSegment } from "./types";
import { effectiveText } from "./transcriptText";
import { lineIdentity } from "./speakerLabels";

export interface MergedSegment extends TranscriptSegment {
  mergedCount: number;
  originalIds: string[];
  /**
   * The saved lines as they were said, joined: what "Show original" and the edit
   * tooltip read. `text` is what the row reads as, with the edits applied.
   */
  originalText: string;
  /** A line of the row has been changed (text or speaker). */
  edited: boolean;
  /** A line of the row was given to another person of the meeting (what the row shows is that person). */
  moved: boolean;
  /** Nothing of the row counts: its lines are hidden, or were edited down to nothing. */
  removed: boolean;
}

const MERGE_GAP_MS = 3000;
const MERGE_MAX_CHARS = 300;

function speakerKey(seg: TranscriptSegment, original: boolean): string {
  // Remote people share speaker "them" but differ by speaker tag. A line given to another person goes with that person.
  const { speaker, speaker_id, speaker_tag } = lineIdentity(seg, original);
  return `${speaker_id ?? speaker}|${speaker_tag ?? ""}`;
}

function joinText(a: string, b: string): string {
  const next = b.trim();
  if (!next) return a;
  return a ? `${a} ${next}` : next;
}

/** One saved line as a row of its own. */
function rowOf(seg: TranscriptSegment): MergedSegment {
  const text = effectiveText(seg).trim();
  return {
    ...seg,
    text,
    mergedCount: 1,
    originalIds: [seg.id],
    originalText: seg.text.trim(),
    edited: seg.edited_text != null || seg.edited_speaker != null,
    moved: seg.edited_speaker_key != null,
    removed: !!seg.hidden || text === "",
  };
}

/**
 * The saved lines as the rows the transcript shows: lines by the same speaker
 * within a few seconds are one row. The text of a row is what its lines read
 * as (edits applied); a hidden line is a row of its own, so it can be shown as
 * removed and brought back.
 */
export function mergeConsecutiveSegments(segments: TranscriptSegment[], options: { original?: boolean } = {}): MergedSegment[] {
  const original = !!options.original;
  if (segments.length === 0) return [];

  const result: MergedSegment[] = [];
  let current = rowOf(segments[0]);

  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    const gap = seg.timestamp_ms - current.timestamp_ms;
    const sameKey = speakerKey(seg, original) === speakerKey(current, original);
    const mine = effectiveText(seg);
    const wouldExceedLength = (current.text + " " + mine.trim()).length > MERGE_MAX_CHARS;

    // A line still growing (interim words pending) stays on its own.
    const growing = current.pending_text !== undefined || seg.pending_text !== undefined;
    // A removed line stays on its own, and nothing joins a removed row.
    const keepsApart = !!seg.hidden || !!current.hidden;

    if (sameKey && gap <= MERGE_GAP_MS && !wouldExceedLength && seg.is_final && !growing && !keepsApart) {
      current = {
        ...current,
        text: joinText(current.text, mine),
        confidence: Math.min(current.confidence, seg.confidence),
        mergedCount: current.mergedCount + 1,
        originalIds: [...current.originalIds, seg.id],
        originalText: joinText(current.originalText, seg.text),
        edited: current.edited || seg.edited_text != null || seg.edited_speaker != null,
        moved: current.moved || seg.edited_speaker_key != null,
        removed: current.removed && effectiveText(seg).trim() === "",
      };
    } else {
      result.push(current);
      current = rowOf(seg);
    }
  }
  result.push(current);

  return result;
}
