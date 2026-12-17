import type { TranscriptSegment } from "./types";

/**
 * The open transcript with the speakers of `fresh` (the same meeting, read again): each line keeps
 * everything else it has on screen (its text, the edits the user just made and are being saved, its
 * identity, so open rows and the scroll position stay as they are) and takes only `speaker_id` and
 * `speaker_tag`. Lines are matched by id; lines only one side has are left as they are. Returns `current`
 * itself when no line changed speaker.
 */
export function mergeLineSpeakers(current: TranscriptSegment[], fresh: TranscriptSegment[]): TranscriptSegment[] {
  const byId = new Map<string, TranscriptSegment>();
  for (const line of fresh) if (line.id) byId.set(line.id, line);
  let changed = false;
  const merged = current.map((line) => {
    const next = line.id ? byId.get(line.id) : undefined;
    if (!next) return line;
    if (next.speaker_id === line.speaker_id && next.speaker_tag === line.speaker_tag) return line;
    changed = true;
    const { speaker_id: _id, speaker_tag: _tag, ...rest } = line;
    return {
      ...rest,
      ...(next.speaker_id !== undefined ? { speaker_id: next.speaker_id } : {}),
      ...(next.speaker_tag !== undefined ? { speaker_tag: next.speaker_tag } : {}),
    };
  });
  return changed ? merged : current;
}
