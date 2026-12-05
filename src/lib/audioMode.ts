import type { AudioMode, MeetingAudioConfig } from "./types";

/**
 * Whether a meeting starts no "You" transcriber. In-person meetings transcribe
 * everyone through the room mic ("Them"); "You" is muted and its lines are
 * discarded, so its provider would only cost credits or CPU.
 */
export function skipYouStt(mode: AudioMode): boolean {
  return mode === "in_person";
}

/**
 * The microphone an in-person meeting records the room with, unless one is
 * picked when it starts: Them's microphone when Them is on one (a room or
 * conference mic someone set up), else the "You" microphone, which an
 * in-person meeting doesn't transcribe. Them on PC sound or one app is for
 * online calls: in a room it would record what this computer plays, silence.
 */
export function defaultRoomMic(config: Pick<MeetingAudioConfig, "you" | "them">): string {
  return config.them.is_input_device ? config.them.device_id : config.you.device_id;
}

/**
 * The audio setup a meeting runs with. In person, the Room (Them) is the
 * meeting's room microphone whatever Them listens to in online calls; the
 * saved setup is left as it is, so the next online call still hears the PC.
 * Online, or before a room mic is known, it is the saved setup.
 */
export function liveAudioConfig<C extends Pick<MeetingAudioConfig, "you" | "them">>(
  config: C,
  mode: AudioMode,
  roomMic: string | null,
): C {
  if (!skipYouStt(mode) || roomMic === null) return config;
  if (config.them.is_input_device && config.them.device_id === roomMic) return config;
  return { ...config, them: { ...config.them, device_id: roomMic, is_input_device: true } };
}
