// Naming a speaker of a saved meeting, with speaker memory: the one decision both the Speakers tab and the
// Transcript tab follow, so a name typed in either asks the same questions ("Remember Jill's voice?", "Which Jack?").
import i18n from "../../i18n";
import { getMeetingPeople, getRecognizeInfo, renameSpeaker, renameSpeakerAs, resolvePersonForName, startRecognizePeople } from "../../lib/ipc";
import { messageOf } from "../../lib/plainError";
import type { PersonCandidate } from "../../lib/types";
import { useJobStore } from "../../stores/jobStore";
import { showToast } from "../../stores/toastStore";
import { speakersReason } from "../../lib/recognizePeople";
import type { LearnPrompt } from "./LearnVoicePrompt";

/** "Remember Jill's voice?" or "Update Jill's voice with this meeting?": the questions a rename can ask. */
export type LearnQuestion = Extract<LearnPrompt, { kind: "remember" | "update" }>;

/** What to do with a name typed for a speaker. */
export type RenamePlan =
  /** Several people share the name (or the one does not fit this voice): ask which, before anything is saved. */
  | { kind: "choose"; candidates: PersonCandidate[] }
  /** The voice is known: save the name, then ask whether to learn it. */
  | { kind: "learn"; learn: LearnQuestion }
  /** Save the name; `find` asks to look for the speaker's voice when the meeting has none for it. */
  | { kind: "plain"; find: LearnPrompt | null };

/**
 * Works out what a rename needs, from what speaker memory knows. `linkedName` is the name of the person the
 * speaker is linked to now: a speaker already linked to a person of this name has nothing new to ask.
 * With speaker memory off, or outside the app, it is a plain rename.
 */
export async function planRename(meetingId: string, speakerId: string, newName: string, linkedName?: string): Promise<RenamePlan> {
  let resolution = null;
  try {
    resolution = await resolvePersonForName(meetingId, speakerId, newName);
  } catch {
    // not available (speaker memory is off or this is not the app): a plain rename
  }
  if (resolution?.enabled && resolution.has_print && !resolution.auto_link && resolution.candidates.length > 0) {
    return { kind: "choose", candidates: resolution.candidates };
  }
  // The name this speaker was renamed away from: naming it again is taking that back, which links the person
  // without a question (the backend does it as part of the rename).
  if (resolution?.enabled && resolution.restores) return { kind: "plain", find: null };
  const alreadyThem = linkedName?.trim().toLowerCase() === newName.trim().toLowerCase();
  if (resolution?.enabled && resolution.has_print && !alreadyThem) {
    return { kind: "learn", learn: resolution.auto_link ? { kind: "update", name: newName, personId: resolution.auto_link } : { kind: "remember", name: newName } };
  }
  return { kind: "plain", find: resolution?.enabled && resolution.can_learn && !resolution.has_print && !alreadyThem ? { kind: "find", name: newName, waiting: false, missed: false } : null };
}

/** Saves the name the way the plan says (a `choose` plan saves nothing: the choice does). The voice is learned only when the person says so. */
export async function saveRename(meetingId: string, speakerId: string, newName: string, plan: RenamePlan): Promise<void> {
  if (plan.kind === "learn") await renameSpeakerAs(meetingId, speakerId, newName, { kind: "skip" });
  else if (plan.kind === "plain") await renameSpeaker(meetingId, speakerId, newName);
}

/** Learns the voice the way a "Remember" or "Update" question was answered. */
export function learnChoice(prompt: LearnQuestion) {
  return prompt.kind === "remember" ? ({ kind: "new" } as const) : ({ kind: "person", person_id: prompt.personId } as const);
}

/**
 * The Transcript tab's "Find this voice": a speaker named like a person has no voice in this meeting, so the
 * toast says so with the action the Speakers tab has (it runs Recognize people for this meeting). When that cannot
 * run (no model, no recording, a live meeting) the toast says why instead, as the disabled button does there.
 */
async function offerFindVoice(meetingId: string, name: string): Promise<void> {
  let info = null;
  try {
    info = await getRecognizeInfo(meetingId);
  } catch {
    // not available: the toast below says it cannot run
  }
  const message = String(i18n.t("meeting:speakersTab.people.noPrint"));
  if (!info || !info.available) {
    const reason = speakersReason(info);
    showToast(reason ? `${message} ${reason}` : message, "info");
    return;
  }
  showToast(message, "info", {
    label: String(i18n.t("meeting:speakersTab.people.findVoice")),
    onClick: () => {
      startRecognizePeople(meetingId)
        .then((view) => useJobStore.getState().apply(view))
        .catch((err) => {
          console.error(`[Transcript] Could not start finding the voice of ${name}:`, err);
          showToast(messageOf(err), "error");
        });
    },
  });
}

/**
 * A name typed in the Transcript tab. The same plan as in the Speakers tab; as there is no room for an inline
 * question here, it is a toast with the answer as its action. A name that needs a choice is saved and the choice
 * is made in the Speakers tab (`openSpeakers`), where it waits under the speaker.
 */
export async function renameFromTranscript(meetingId: string, speakerKey: string, name: string, openSpeakers: () => void): Promise<void> {
  let linkedName: string | undefined;
  try {
    linkedName = (await getMeetingPeople(meetingId)).find((p) => p.speaker_id === speakerKey)?.person?.name;
  } catch {
    // speaker memory is not available: nothing to compare with
  }
  const plan = await planRename(meetingId, speakerKey, name, linkedName);
  if (plan.kind === "choose") {
    await renameSpeakerAs(meetingId, speakerKey, name, { kind: "skip" });
    showToast(String(i18n.t("meeting:speakersTab.people.chooseInTab", { name })), "info", {
      label: String(i18n.t("meeting:speakersTab.people.openSpeakers")),
      onClick: openSpeakers,
    });
    return;
  }
  await saveRename(meetingId, speakerKey, name, plan);
  if (plan.kind === "plain" && plan.find) {
    await offerFindVoice(meetingId, name);
    return;
  }
  if (plan.kind !== "learn") return;
  const prompt = plan.learn;
  const remember = prompt.kind === "remember";
  showToast(String(remember ? i18n.t("meeting:speakersTab.people.remember", { name }) : i18n.t("meeting:speakersTab.people.update", { name })), "info", {
    label: String(remember ? i18n.t("meeting:speakersTab.people.rememberYes") : i18n.t("meeting:speakersTab.people.updateYes")),
    onClick: () => {
      renameSpeakerAs(meetingId, speakerKey, name, learnChoice(prompt)).catch((err) => {
        console.error("[Transcript] Failed to learn the voice:", err);
        showToast(String(i18n.t("meeting:container.speakerSaveFailed")), "error");
      });
    },
  });
}
