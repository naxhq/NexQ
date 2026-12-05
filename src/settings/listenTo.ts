// The one action behind every change of what "Them" hears: the Listen to control, the app list and the
// Levels box all call it, so the cards and the list can never disagree.

import { isSideDevice } from "../lib/audioLevels";
import { planListenTo, sourceEquals, type ListenTo } from "../lib/themSource";
import type { AudioDeviceList } from "../lib/types";
import { updatePartyConfig } from "../lib/sideLanguage";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { skipYouStt } from "../lib/audioMode";

/**
 * In a running in-person meeting, Them is the Room: one microphone, chosen for this meeting. Picking a
 * microphone changes it for the meeting only (the saved setup, for online calls, is left as it is),
 * and this PC's sound or an app don't apply. Returns whether the change was handled here.
 */
function inPersonRoomChange(to: ListenTo, mic: string | undefined): boolean {
  const meeting = useMeetingStore.getState();
  if (!meeting.isRecording || !skipYouStt(meeting.audioMode)) return false;
  if (to === "mic" && mic) meeting.setRoomMic(mic);
  return true;
}

/** Make Them listen to `to`, with the device or app that goes with it. */
export function changeListenTo(to: ListenTo, pick: Parameters<typeof planListenTo>[3] = {}): void {
  if (inPersonRoomChange(to, pick.mic)) return;
  const state = useConfigStore.getState();
  const current = state.meetingAudioConfig;
  if (!current) return;
  const next = planListenTo(current.them, state.themAudioSource, to, pick);
  // The source first: a source switch inside the same capture (PC sound, one app, auto) replaces only
  // Them's capture for it and leaves the other side alone. A device change restarts the whole capture,
  // both sides, so it is made only when the device really differs.
  if (!sourceEquals(next.source, state.themAudioSource)) {
    state.setThemAudioSource(next.source);
  }
  if (next.them.device_id !== current.them.device_id || next.them.is_input_device !== current.them.is_input_device) {
    state.setMeetingAudioConfig(updatePartyConfig(current, "them", next.them));
  }
}

/**
 * Them on a device row of the Levels box: a microphone ("mic") or an output ("PC sound"). A device Them is
 * on already (a saved "default" counts as the real default) is kept as saved, so a source-only change,
 * One app to PC sound on the same output, never swaps "default" for a fixed device and never restarts capture.
 */
export function changeThemDevice(kind: "in" | "out", id: string, devices: AudioDeviceList): void {
  if (inPersonRoomChange(kind === "in" ? "mic" : "pc", kind === "in" ? id : undefined)) return;
  const current = useConfigStore.getState().meetingAudioConfig;
  if (!current) return;
  const same = isSideDevice(current.them, kind, id, devices);
  if (kind === "in") changeListenTo("mic", same ? {} : { mic: id });
  else changeListenTo("pc", same ? {} : { output: id });
}
