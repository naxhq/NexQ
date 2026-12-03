// The one action behind every change of what "Them" hears: the Listen to control, the app list and the
// Levels box all call it, so the cards and the list can never disagree.

import { planListenTo, sourceEquals, type ListenTo } from "../lib/themSource";
import { updatePartyConfig } from "../lib/sideLanguage";
import { useConfigStore } from "../stores/configStore";

/** Make Them listen to `to`, with the device or app that goes with it. */
export function changeListenTo(to: ListenTo, pick: Parameters<typeof planListenTo>[3] = {}): void {
  const state = useConfigStore.getState();
  const current = state.meetingAudioConfig;
  if (!current) return;
  const next = planListenTo(current.them, state.themAudioSource, to, pick);
  // The source first: a running meeting replaces only Them's capture for it, then the device change
  // (when there is one) restarts the capture. Neither touches the other side's speech-to-text.
  if (!sourceEquals(next.source, state.themAudioSource)) {
    state.setThemAudioSource(next.source);
  }
  if (next.them.device_id !== current.them.device_id || next.them.is_input_device !== current.them.is_input_device) {
    state.setMeetingAudioConfig(updatePartyConfig(current, "them", next.them));
  }
}
