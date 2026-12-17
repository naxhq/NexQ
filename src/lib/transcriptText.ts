/**
 * The one place that says what a saved transcript line reads as. Exports,
 * summaries and other AI prompts, search, stats and titles all read saved
 * transcripts through here, so what a line means is decided once. The live
 * in-meeting stream does not use it.
 *
 * A line reads as its edited text when it has one, else its original `text`
 * (which never changes). A hidden line is left out; an edited speaker replaces
 * the speaker. Mirrors `db::transcript` in Rust.
 */

/** What a line needs to be read: its original text, and the edit saved beside it. */
export interface HasTranscriptText {
  text: string;
  edited_text?: string | null;
  hidden?: boolean;
}

/** The text a saved line reads as: the edit when there is one, else the original. */
export function effectiveText(segment: HasTranscriptText): string {
  return segment.edited_text ?? segment.text;
}

/** The saved lines that count (hidden ones are left out), in their order. */
export function effectiveSegments<T extends HasTranscriptText>(segments: readonly T[]): T[] {
  return segments.filter((s) => !s.hidden);
}

/** The line has been changed: its text, or hidden. */
export function isEdited(segment: HasTranscriptText & { edited_speaker?: string | null; edited_speaker_key?: string | null }): boolean {
  return segment.edited_text != null || !!segment.hidden || segment.edited_speaker != null || segment.edited_speaker_key != null;
}

/** The speaker a saved line reads as. */
export function effectiveSpeaker<T extends { speaker: string; edited_speaker?: string | null }>(segment: T): string {
  return segment.edited_speaker ?? segment.speaker;
}
