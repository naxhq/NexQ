import { Info } from "lucide-react";
import { backendTextNow } from "../../lib/backendMessage";
import type { Meeting } from "../../lib/types";

/** Older versions saved the note as English text ("Transcript removed after 1 month"); these are the codes of the same words. */
const PERIODS: Record<string, string> = {
  "1 year": "year",
  "3 months": "threeMonths",
  "1 month": "month",
  "1 week": "week",
  "1 day": "day",
};
const LEGACY = /^(Transcript|Recording) removed after (.+)$/;

/**
 * What a saved note says, in the user's language. A note is saved as the code of its text
 * ("retention.transcriptRemoved.month"); one saved by an older version is English text, matched
 * to the same code. Anything else is shown as it is.
 */
export function retentionNoteText(note: string): string {
  if (note.startsWith("retention.")) return backendTextNow({ code: note, params: {}, message: note });
  const match = LEGACY.exec(note);
  const period = match ? PERIODS[match[2]] : undefined;
  if (match && period) {
    const group = match[1] === "Transcript" ? "transcriptRemoved" : "recordingRemoved";
    return backendTextNow({ code: `retention.${group}.${period}`, params: {}, message: note });
  }
  return note;
}

/**
 * What the retention settings removed from this meeting ("Transcript removed after 1 month").
 * Nothing shows for a meeting that lost nothing.
 */
export function RetentionNote({ meeting }: { meeting: Pick<Meeting, "transcript_removed_note" | "recording_removed_note"> }) {
  const notes = [meeting.transcript_removed_note, meeting.recording_removed_note].filter((n): n is string => !!n);
  if (notes.length === 0) return null;
  return (
    <div role="note" className="flex items-start gap-2 border-b border-border/20 px-5 py-2 text-xs text-muted-foreground">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        {notes.map((n) => (
          <p key={n}>{retentionNoteText(n)}</p>
        ))}
      </div>
    </div>
  );
}
