// What the launcher does when a background job reports in. A recording that has become a
// meeting goes through the same after-meeting steps as one recorded here: the one flow in
// postMeeting.ts (summary, AI title, export), so it has a single owner.
import type { JobView, SpeakersFound } from "./types";
import { realPostMeetingDeps, runPostMeeting } from "./postMeeting";
import type { ToastAction } from "../stores/toastStore";
import i18n from "../i18n";

export interface JobDoneDeps {
  /** The meeting list and the open workspace show what was saved. */
  refresh: () => void;
  toast: (message: string, action?: ToastAction) => void;
  /** The after-meeting flow for a meeting id. */
  postMeeting: (meetingId: string) => Promise<void>;
}

export function realJobDoneDeps(): JobDoneDeps {
  return {
    refresh: () => {
      void import("../stores/meetingStore").then(({ useMeetingStore }) => useMeetingStore.getState().loadRecentMeetings());
      void import("../stores/workspaceStore").then(({ useWorkspaceStore }) => useWorkspaceStore.getState().refresh());
    },
    toast: (message, action) => {
      void import("../stores/toastStore").then(({ showToast }) => showToast(message, "success", action));
    },
    postMeeting: async (id) => runPostMeeting(id, await realPostMeetingDeps()),
  };
}

/** What to call a job in a list or a message: its title, else the file's name, else "Recording". */
export function jobTitle(job: JobView): string {
  return job.title.trim() || String(i18n.t("backend:job.untitledRecording"));
}

/** The ids of finished jobs already handled (each job reports `done` once, but two windows may both hear it). */
const handled = new Set<string>();

export function resetHandledJobs(): void {
  handled.clear();
}

/**
 * A job reported in. An import that has just become a meeting goes through the after-meeting steps; a
 * transcript made again says it is ready (the meeting keeps its own until the user switches).
 */
export async function onJobReported(job: JobView, deps: JobDoneDeps): Promise<boolean> {
  if (job.status !== "done" || !job.meeting_id) return false;
  if (job.kind === "retranscribe") {
    if (handled.has(job.id)) return false;
    handled.add(job.id);
    deps.toast(i18n.t("app:jobs.retranscribed", { title: jobTitle(job) }));
    return true;
  }
  if (job.kind !== "import") return false;
  if (handled.has(job.id)) return false;
  handled.add(job.id);
  deps.refresh();
  deps.toast(i18n.t("app:jobs.imported", { title: jobTitle(job) }));
  try {
    await deps.postMeeting(job.meeting_id);
  } catch (err) {
    console.warn("[jobs] the after-meeting steps failed:", err);
  }
  return true;
}

/**
 * A speakers job ended. "Recognize people" opens the review "Who spoke in this meeting?" where the person is, or
 * offers it in a toast (lib/recognizePeople.ts, loaded when it is needed: this file is read by every window).
 * A new transcript made by finding the speakers (also when it started by itself after an import) is said once.
 */
export function speakersFoundToast(found: SpeakersFound, toast: JobDoneDeps["toast"] = realJobDoneDeps().toast): void {
  if (found.recognize) {
    void import("./recognizePeople").then((m) => m.recognizeFinished(found, toast));
    return;
  }
  if (found.kind !== "new_version") return;
  const title = found.title.trim() || String(i18n.t("backend:job.untitledRecording"));
  toast(i18n.t(found.active ? "app:jobs.speakersFound" : "app:jobs.speakersFoundKept", { title }));
}
