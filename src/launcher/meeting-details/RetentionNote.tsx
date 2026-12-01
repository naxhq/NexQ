import { Info } from "lucide-react";
import type { Meeting } from "../../lib/types";

/**
 * What the retention settings removed from this meeting, in the words they were saved with
 * ("Transcript removed after 1 month"). Nothing shows for a meeting that lost nothing.
 */
export function RetentionNote({ meeting }: { meeting: Pick<Meeting, "transcript_removed_note" | "recording_removed_note"> }) {
  const notes = [meeting.transcript_removed_note, meeting.recording_removed_note].filter((n): n is string => !!n);
  if (notes.length === 0) return null;
  return (
    <div role="note" className="flex items-start gap-2 border-b border-border/20 px-5 py-2 text-xs text-muted-foreground">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        {notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
      </div>
    </div>
  );
}
