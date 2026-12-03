import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MergedSegment } from "../lib/mergeSegments";
import type { RowEditing } from "../launcher/meeting-details/TranscriptRow";
import { getTranscriptEditStatus, reindexMeetingTranscript, restoreTranscriptEdits, setTranscriptLineEdits } from "../lib/ipc";
import type { TranscriptEditStatus, TranscriptLineEdit, TranscriptSegment } from "../lib/types";
import { showToast } from "../stores/toastStore";
import i18n from "../i18n";

/** Search and the AI read the transcript again this long after the last edit. */
export const REINDEX_AFTER_MS = 2500;

/** What changes on one saved line. `null` puts the original back. */
export interface LineChange {
  segment_id: string;
  edit: TranscriptLineEdit | null;
}

/** The edit a saved line has now (null: none). */
export function editOf(seg: TranscriptSegment): TranscriptLineEdit | null {
  if (seg.edited_text == null && !seg.hidden && seg.edited_speaker == null) return null;
  return { edited_text: seg.edited_text ?? null, hidden: !!seg.hidden, edited_speaker: seg.edited_speaker ?? null };
}

/** The lines with `changes` applied (what the screen shows before the file has answered). */
export function applyChanges(transcript: TranscriptSegment[], changes: LineChange[]): TranscriptSegment[] {
  const byId = new Map(changes.map((c) => [c.segment_id, c.edit]));
  return transcript.map((seg) => {
    if (!byId.has(seg.id)) return seg;
    const edit = byId.get(seg.id) ?? null;
    return { ...seg, edited_text: edit?.edited_text ?? null, hidden: !!edit?.hidden, edited_speaker: edit?.edited_speaker ?? null, edited_at: edit ? new Date().toISOString() : null };
  });
}

/** How many lines are edited and how many are removed, as the screen has them. */
export function countEdits(transcript: readonly TranscriptSegment[]): { edited: number; removed: number } {
  let edited = 0;
  let removed = 0;
  for (const seg of transcript) {
    if (!seg.is_final) continue;
    if (seg.hidden) removed++;
    else if (seg.edited_text != null || seg.edited_speaker != null) edited++;
  }
  return { edited, removed };
}

/** The changes that make a row read as `text` (the whole row becomes the first line; the others are emptied). */
export function changesForText(row: MergedSegment, transcript: readonly TranscriptSegment[], text: string): LineChange[] {
  const byId = new Map(transcript.map((s) => [s.id, s]));
  return row.originalIds.map((id, i) => {
    const own = byId.get(id);
    return { segment_id: id, edit: { edited_text: i === 0 ? text : "", hidden: false, edited_speaker: own?.edited_speaker ?? null } };
  });
}

interface Options {
  meetingId: string;
  transcript: TranscriptSegment[];
  setTranscript: (update: (lines: TranscriptSegment[]) => TranscriptSegment[]) => void;
  /** Saved meetings only: false while the meeting is live or in a demo. */
  enabled: boolean;
  /** The transcript tab is showing (Ctrl+Z only works there). */
  active: boolean;
}

export interface TranscriptEditing {
  /** What the rows get; undefined when the meeting cannot be edited. */
  rowEditing: RowEditing | undefined;
  showOriginal: boolean;
  setShowOriginal: (show: boolean) => void;
  status: TranscriptEditStatus | null;
  counts: { edited: number; removed: number };
  canUndo: boolean;
  undo: () => void;
  /** Puts every original line back (the window asks first). */
  restoreAll: () => Promise<void>;
  /** Looks at the saved state again (after a version was switched, or the summary was written). */
  refreshStatus: () => void;
}

/**
 * Editing the saved transcript of a meeting without losing the original. Each change is shown at once and
 * saved beside the original line; if saving fails it is taken back. The last changes can be undone
 * (Ctrl+Z); search and the AI read the transcript again once the user has stopped editing.
 */
export function useTranscriptEditing({ meetingId, transcript, setTranscript, enabled, active }: Options): TranscriptEditing {
  const [showOriginal, setShowOriginal] = useState(false);
  const [status, setStatus] = useState<TranscriptEditStatus | null>(null);
  const [undoDepth, setUndoDepth] = useState(0);
  const undoStack = useRef<LineChange[][]>([]);
  const transcriptRef = useRef(transcript);
  transcriptRef.current = transcript;
  const reindexTimer = useRef<number | undefined>(undefined);
  const reindexDue = useRef(false);
  const meetingRef = useRef(meetingId);
  meetingRef.current = meetingId;

  const flushReindex = useCallback(() => {
    window.clearTimeout(reindexTimer.current);
    if (!reindexDue.current) return;
    reindexDue.current = false;
    reindexMeetingTranscript(meetingRef.current).catch((err) => console.warn("[transcript] could not refresh search for the edits:", err));
  }, []);

  const scheduleReindex = useCallback(() => {
    reindexDue.current = true;
    window.clearTimeout(reindexTimer.current);
    reindexTimer.current = window.setTimeout(flushReindex, REINDEX_AFTER_MS);
  }, [flushReindex]);

  const refreshStatus = useCallback(() => {
    if (!enabled) return;
    getTranscriptEditStatus(meetingRef.current)
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [enabled]);

  // Another meeting: a fresh history, and the state of this one.
  useEffect(() => {
    undoStack.current = [];
    setUndoDepth(0);
    setShowOriginal(false);
    setStatus(null);
    refreshStatus();
    return () => flushReindex();
  }, [meetingId, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = useCallback(
    async (changes: LineChange[], undoable: boolean) => {
      if (changes.length === 0) return;
      const before: LineChange[] = changes.map((c) => {
        const own = transcriptRef.current.find((s) => s.id === c.segment_id);
        return { segment_id: c.segment_id, edit: own ? editOf(own) : null };
      });
      setTranscript((lines) => applyChanges(lines, changes));
      try {
        const next = await setTranscriptLineEdits(meetingRef.current, changes);
        setStatus(next);
        if (undoable) {
          undoStack.current.push(before);
          setUndoDepth(undoStack.current.length);
        }
        scheduleReindex();
      } catch (err) {
        console.error("[transcript] edit failed:", err);
        setTranscript((lines) => applyChanges(lines, before));
        showToast(i18n.t("app:transcriptEdit.saveFailed"), "error");
      }
    },
    [setTranscript, scheduleReindex],
  );

  const onSave = useCallback(
    (row: MergedSegment, text: string) => {
      const next = text.trim();
      if (next === row.text.trim()) return;
      if (next === "") {
        // A line with nothing in it is a line taken out.
        void apply(row.originalIds.map((id) => ({ segment_id: id, edit: { edited_text: null, hidden: true, edited_speaker: transcriptRef.current.find((s) => s.id === id)?.edited_speaker ?? null } })), true);
        return;
      }
      if (next === row.originalText.trim()) {
        void apply(row.originalIds.map((id) => ({ segment_id: id, edit: null })), true);
        return;
      }
      void apply(changesForText(row, transcriptRef.current, next), true);
    },
    [apply],
  );

  const onHide = useCallback(
    (row: MergedSegment) => {
      void apply(
        row.originalIds.map((id) => {
          const own = transcriptRef.current.find((s) => s.id === id);
          return { segment_id: id, edit: { edited_text: own?.edited_text ?? null, hidden: true, edited_speaker: own?.edited_speaker ?? null } };
        }),
        true,
      );
    },
    [apply],
  );

  const onRestore = useCallback(
    (row: MergedSegment) => {
      void apply(row.originalIds.map((id) => ({ segment_id: id, edit: null })), true);
    },
    [apply],
  );

  const undo = useCallback(() => {
    const last = undoStack.current.pop();
    setUndoDepth(undoStack.current.length);
    if (last) void apply(last, false);
  }, [apply]);

  const restoreAll = useCallback(async () => {
    const before = transcriptRef.current;
    const all: LineChange[] = before.filter((s) => editOf(s) !== null).map((s) => ({ segment_id: s.id, edit: null }));
    setTranscript((lines) => applyChanges(lines, all));
    try {
      setStatus(await restoreTranscriptEdits(meetingRef.current));
      undoStack.current = [];
      setUndoDepth(0);
    } catch (err) {
      console.error("[transcript] restore all failed:", err);
      setTranscript(() => before);
      showToast(i18n.t("app:transcriptEdit.restoreFailed"), "error");
    }
  }, [setTranscript]);

  // Ctrl+Z (Cmd+Z) undoes the last change while the transcript is showing and nothing is being typed.
  useEffect(() => {
    if (!enabled || !active) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (undoStack.current.length === 0) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, active, undo]);

  const rowEditing = useMemo<RowEditing | undefined>(() => (enabled ? { showOriginal, onSave, onHide, onRestore } : undefined), [enabled, showOriginal, onSave, onHide, onRestore]);
  const counts = useMemo(() => countEdits(transcript), [transcript]);

  return { rowEditing, showOriginal, setShowOriginal, status, counts, canUndo: undoDepth > 0, undo, restoreAll, refreshStatus };
}
