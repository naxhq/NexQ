import { invoke } from "@tauri-apps/api/core";

/**
 * Keep one meeting out of AI (workspace chats and the meeting's own recap), or allow it again.
 * The backend lands with the context-truth work (branch w34/context-truth); this is only the call.
 */
export async function setMeetingAiPrivate(meetingId: string, value: boolean): Promise<void> {
  return invoke("set_meeting_ai_private", { meetingId, private: value });
}
