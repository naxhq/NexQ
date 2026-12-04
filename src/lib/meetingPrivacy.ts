import { setMeetingAiPrivateIpc } from "./ipc";
import { useMeetingStore } from "../stores/meetingStore";

/**
 * "Keep out of AI": turns the switch of a meeting on or off. A private meeting's transcript, summary and extract
 * are never sent to any model: not in a chat, an automatic summary, a suggestion, the brief, or another AI app. Saves it in
 * the backend (which also ends the sessions that could read the meeting) and shows the new state in the lists.
 * Throws when the backend refuses, so the caller can say so.
 */
export async function setMeetingAiPrivate(meetingId: string, value: boolean): Promise<void> {
  await setMeetingAiPrivateIpc(meetingId, value);
  useMeetingStore.getState().applyMeetingAiPrivate(meetingId, value);
}

/** Whether a meeting (a list row or an opened meeting) is kept out of AI. */
export function isMeetingAiPrivate(meeting: { ai_private?: boolean } | null | undefined): boolean {
  return meeting?.ai_private === true;
}

/**
 * Whether an opened meeting is kept out of AI right now: what the user last set in this run, else what the
 * meeting was loaded with.
 */
export function useMeetingAiPrivate(meeting: { id: string; ai_private?: boolean } | null | undefined): boolean {
  const now = useMeetingStore((s) => (meeting ? s.aiPrivateNow[meeting.id] : undefined));
  return now ?? isMeetingAiPrivate(meeting);
}

/** [`useMeetingAiPrivate`] for code outside a component (an export, a background step). */
export function meetingAiPrivateNow(meeting: { id: string; ai_private?: boolean } | null | undefined): boolean {
  if (!meeting) return false;
  return useMeetingStore.getState().aiPrivateNow[meeting.id] ?? isMeetingAiPrivate(meeting);
}
