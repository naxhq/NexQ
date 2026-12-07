import { startRecognizePeople } from "./ipc";
import { messageOf } from "./plainError";
import { useJobStore } from "../stores/jobStore";
import { showToast } from "../stores/toastStore";

/**
 * "Recognize people" for a past meeting: starts the job. It shows in the jobs list and in the meeting,
 * and says who it recognized when it is done; a refusal is said in a toast.
 * The meetings list menu and the meeting header's AI menu both start it here.
 */
export async function recognizePeopleIn(meetingId: string): Promise<void> {
  try {
    useJobStore.getState().apply(await startRecognizePeople(meetingId));
  } catch (e) {
    showToast(messageOf(e), "error");
  }
}
