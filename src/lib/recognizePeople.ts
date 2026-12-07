import { startRecognizePeople } from "./ipc";
import { messageOf } from "./plainError";
import { backendTextNow } from "./backendMessage";
import i18n from "../i18n";
import { openJobsOf, useJobStore } from "../stores/jobStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useRecognizeStore } from "../stores/recognizeStore";
import { showToast, type ToastAction } from "../stores/toastStore";
import type { JobView, SpeakersFound, SpeakersInfo } from "./types";

/**
 * "Recognize people" for a past meeting: starts the job. It shows as a progress control in the meeting's Speakers
 * tab and in the jobs list; when it is done the review "Who spoke in this meeting?" opens (or, when the person is
 * somewhere else, a toast offers it). A refusal is said in a toast.
 * The meetings list menu, the meeting header's AI menu and the Speakers tab all start it here.
 */
export async function recognizePeopleIn(meetingId: string): Promise<void> {
  try {
    useJobStore.getState().apply(await startRecognizePeople(meetingId));
  } catch (e) {
    showToast(messageOf(e), "error");
  }
}

/** The open "Recognize people" job of a meeting (queued, running, or stopped), if there is one. */
export function recognizeJobOf(jobs: Record<string, JobView>, meetingId: string): JobView | null {
  return openJobsOf(jobs).find((j) => j.kind === "speakers" && j.meeting_id === meetingId && j.recognize) ?? null;
}

/** Why "Recognize people" cannot run, in the UI language (null when it can). */
export function speakersReason(info: SpeakersInfo | null): string | null {
  if (!info || info.available || !info.reason) return null;
  return backendTextNow({ code: info.reason_code ?? "", params: info.reason_params ?? {}, message: info.reason });
}

/** The step a running job is in, as text: "Separating voices", "Reading voices 4/11", "Matching". */
export function recognizeStepText(job: JobView): string {
  const step = job.step;
  switch (step?.code) {
    case "separate":
      return String(i18n.t("meeting:recognize.step.separate"));
    case "read":
      return step.total
        ? String(i18n.t("meeting:recognize.step.read", { done: Math.min(step.done ?? 0, step.total), total: step.total }))
        : String(i18n.t("meeting:recognize.step.readPlain"));
    case "match":
      return String(i18n.t("meeting:recognize.step.match"));
    default:
      // A phase without counts has no step: the backend still names it (in its own catalog).
      return job.phase ? backendTextNow({ code: job.phase_code ?? "", params: {}, message: job.phase }) : String(i18n.t("meeting:recognize.working"));
  }
}

/** The run ended with a review to read: open it where the person is, else offer it in a toast. */
export function recognizeFinished(found: SpeakersFound, toast: (message: string, action?: ToastAction) => void = (m, a) => showToast(m, "success", a)): void {
  const title = found.title.trim() || String(i18n.t("backend:job.untitledRecording"));
  const store = useRecognizeStore.getState();
  if (!found.review_ready) {
    toast(String(i18n.t("app:jobs.recognizeNothing", { title })));
    return;
  }
  store.markReady(found.meeting_id);
  const meetings = useMeetingStore.getState();
  const viewing = meetings.currentView === "launcher" && meetings.selectedMeetingId === found.meeting_id;
  if (viewing) {
    store.openReview(found.meeting_id);
    return;
  }
  toast(String(i18n.t("app:jobs.recognizeReady", { title })), {
    label: String(i18n.t("app:jobs.review")),
    onClick: () => {
      useMeetingStore.getState().openMeetingAt(found.meeting_id);
      useRecognizeStore.getState().openReview(found.meeting_id);
    },
  });
}
