/**
 * The one place that says what a saved transcript line reads as. Exports,
 * summaries and other AI prompts, search, stats and titles all read saved
 * transcripts through here, so a change in what a line means (edited text,
 * hidden lines) is made once. The live in-meeting stream does not use it.
 *
 * Today a line reads as its `text`. Mirrors `db::transcript` in Rust.
 */

/** What a line needs to be read: its original text. */
export interface HasTranscriptText {
  text: string;
}

/** The text a saved line reads as. */
export function effectiveText(segment: HasTranscriptText): string {
  return segment.text;
}

/** The saved lines that count (none are left out yet), in their order. */
export function effectiveSegments<T extends HasTranscriptText>(segments: readonly T[]): T[] {
  return segments.slice();
}
