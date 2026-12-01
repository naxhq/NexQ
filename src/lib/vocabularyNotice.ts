import { useMeetingStore } from "../stores/meetingStore";
import { showToast } from "../stores/toastStore";

export const VOCABULARY_DROPPED_NOTICE = "Deepgram didn't accept your vocabulary; this meeting runs without it";

/** The meeting the notice was last shown for (none when it is not showing). */
let shownFor: string | null = null;

/**
 * Deepgram refused a stream's vocabulary (a stream tells once, and a meeting has two streams): say so
 * once per meeting, quietly. The key is the meeting's id, or "live" while only recording is known.
 */
export function noteVocabularyDropped(): void {
  const { activeMeeting, isRecording } = useMeetingStore.getState();
  const key = activeMeeting?.id ?? (isRecording ? "live" : "idle");
  if (shownFor === key) return;
  shownFor = key;
  showToast(VOCABULARY_DROPPED_NOTICE, "info");
}

/** Forget the shown meeting (a new meeting is a new notice). */
export function resetVocabularyNotice(): void {
  shownFor = null;
}

// A meeting that ends clears it, whichever window raised it.
useMeetingStore.subscribe((s, prev) => {
  if (prev.isRecording && !s.isRecording) shownFor = null;
});
