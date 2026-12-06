// The audio setup the running meeting uses: the saved one, with the room microphone as Them in an
// in-person meeting (see `liveAudioConfig`); between meetings, the saved one. Whatever starts, restarts or describes the capture reads
// it here, so a meeting can never record one device while the screen or a restart uses another.

import { useMemo } from "react";
import { liveAudioConfig } from "../lib/audioMode";
import type { MeetingAudioConfig } from "../lib/types";
import { useConfigStore } from "./configStore";
import { useMeetingStore } from "./meetingStore";

/** The live setup now, for event handlers and timers. */
export function getLiveAudioConfig(): MeetingAudioConfig | null {
  const saved = useConfigStore.getState().meetingAudioConfig;
  if (!saved) return saved;
  const { isRecording, audioMode, roomMic } = useMeetingStore.getState();
  return isRecording ? liveAudioConfig(saved, audioMode, roomMic) : saved;
}

/** The live setup, for components: changes with the saved setup, the meeting's mode and its room microphone. */
export function useLiveAudioConfig(): MeetingAudioConfig | null {
  const saved = useConfigStore((s) => s.meetingAudioConfig);
  const isRecording = useMeetingStore((s) => s.isRecording);
  const audioMode = useMeetingStore((s) => s.audioMode);
  const roomMic = useMeetingStore((s) => s.roomMic);
  return useMemo(
    () => (saved && isRecording ? liveAudioConfig(saved, audioMode, roomMic) : saved),
    [saved, isRecording, audioMode, roomMic],
  );
}
