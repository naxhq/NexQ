// What the launcher does when a background job reports in. A recording that has become a
// meeting goes through the same after-meeting steps as one recorded here: the one flow in
// postMeeting.ts (summary, AI title, export), so it has a single owner.
import type { JobView, RecognizedPerson, SpeakersFound } from "./types";
import { realPostMeetingDeps, runPostMeeting } from "./postMeeting";
import type { ToastAction } from "../stores/toastStore";
import i18n from "../i18n";
import { formatList } from "../i18n/format";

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

/** The distinct names of the people of one kind in a "Recognize people" result. */
function namesOf(found: SpeakersFound, kind: RecognizedPerson["kind"]): string[] {
  return [...new Set((found.people ?? []).filter((p) => p.kind === kind && p.name.trim()).map((p) => p.name.trim()))];
}

/**
 * What "Recognize people" did for a meeting, in a few short sentences: who was learned (new or updated), who
 * was recognized, who needs a choice, and the user's own voice. When nothing was learned or matched it says why.
 */
export function recognizedMessage(found: SpeakersFound): string {
  const title = found.title.trim() || String(i18n.t("backend:job.untitledRecording"));
  const you = String(i18n.t("app:jobs.yourVoice"));
  const made = namesOf(found, "new");
  const updated = [...namesOf(found, "updated"), ...(found.self_updated ? [you] : [])];
  const known = [...namesOf(found, "known"), ...(found.self_known && !found.self_updated ? [you] : [])];
  const matched = namesOf(found, "matched");
  const suggested = namesOf(found, "suggested");
  const ambiguous = namesOf(found, "ambiguous");
  const parts: string[] = [];
  const say = (key: string, names: string[]) => {
    if (names.length > 0) parts.push(String(i18n.t(key, { names: formatList(names) })));
  };
  say("app:jobs.recognizedNew", made);
  say("app:jobs.recognizedUpdated", updated);
  say("app:jobs.recognizedMatched", matched);
  say("app:jobs.recognizedSuggested", suggested);
  say("app:jobs.recognizedAmbiguous", ambiguous);
  say("app:jobs.recognizedKnown", known);
  if (parts.length === 0) return String(i18n.t((found.unheard ?? 0) > 0 ? "app:jobs.recognizedNoSpeech" : "app:jobs.recognizedNothing", { title }));
  if ((found.unheard ?? 0) > 0) parts.push(String(i18n.t("app:jobs.recognizedFewWords")));
  return String(i18n.t("app:jobs.recognizedResult", { title, result: parts.join(" ") }));
}

/** Opens the People settings (loaded when it is needed: this file is read by every window). */
function openPeople(): void {
  void import("../settings/peopleSettings").then((m) => m.openPeopleSettings());
}

/** Takes back what a "Recognize people" run added, and says so. */
export function undoRecognize(found: SpeakersFound, toast: JobDoneDeps["toast"] = realJobDoneDeps().toast): void {
  const undo = found.undo;
  if (!undo) return;
  void import("./ipc")
    .then((m) => m.undoRecognizePeople(found.meeting_id, undo))
    // `false`: nothing was left to take back (another window did it already).
    .then((removed) => toast(String(i18n.t(removed ? "app:jobs.recognizedUndone" : "app:jobs.recognizedNothingToUndo"))))
    .catch(() => {
      void import("../stores/toastStore").then(({ showToast }) => showToast(String(i18n.t("app:jobs.recognizedUndoFailed")), "error"));
    });
}

/**
 * "Find speakers" made a new transcript: say so once (the other results are shown in the meeting itself).
 * "Recognize people" says what it learned, with a way to the People settings and, when it added people or voices,
 * an Undo; its new transcript, if it made one, is not announced again.
 */
export function speakersFoundToast(found: SpeakersFound, toast: JobDoneDeps["toast"] = realJobDoneDeps().toast, viewPeople: () => void = openPeople): void {
  if (found.recognize) {
    const secondary = found.undo ? { label: String(i18n.t("app:jobs.undo")), onClick: () => undoRecognize(found, toast) } : undefined;
    toast(recognizedMessage(found), { label: String(i18n.t("app:jobs.viewPeople")), onClick: viewPeople, ...(secondary && { secondary }) });
    return;
  }
  if (found.kind !== "new_version") return;
  const title = found.title.trim() || String(i18n.t("backend:job.untitledRecording"));
  toast(i18n.t(found.active ? "app:jobs.speakersFound" : "app:jobs.speakersFoundKept", { title }));
}
