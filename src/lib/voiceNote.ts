// Voice note: the system-wide key that speaks a note into the workspace you are in
// (src-tauri/src/voice_note). The launcher holds the key and knows where the person is, so it says
// where the note goes and how it is heard; the backend records, transcribes and saves it.

import { useConfigStore } from "../stores/configStore";
import { defaultWorkspaceOf, useWorkspaceStore, workspaceById } from "../stores/workspaceStore";
import { getVoiceNoteStatus, voiceNoteToggle } from "./ipc";
import { meetingEngine } from "./voiceNoteEngine";
import type { VoiceNoteTarget } from "./types";

/**
 * Where a note goes: `workspaceId`, else the workspace open in the dashboard, else the default one
 * (notes are off during a meeting). It is heard with the person's own microphone and language in a
 * meeting, by the engine chosen for voice notes (none: the one that transcribes them in meetings).
 */
export function voiceNoteTarget(workspaceId?: string): VoiceNoteTarget {
  const config = useConfigStore.getState();
  const workspaces = useWorkspaceStore.getState();
  const open = workspaceById(workspaces.workspaces, workspaceId ?? workspaces.openId);
  const you = config.meetingAudioConfig?.you;
  const microphone = you ? (you.is_input_device ? you.device_id : "") : (config.micDeviceId ?? "");
  return {
    workspace_id: open && !open.archived ? open.id : defaultWorkspaceOf(workspaces.workspaces).id,
    microphone,
    language: you?.language || config.sttLanguage || "auto",
    engine: config.voiceNoteEngine,
    meeting_engine: meetingEngine(you, config.sttProvider, config.activeModelPerEngine),
  };
}

/** A press of the voice note key: start a note, or save the one being recorded. */
export function pressVoiceNote(): void {
  voiceNoteToggle(voiceNoteTarget()).catch((e) => console.warn("[voiceNote] the key press failed:", e));
}

/**
 * The microphone beside a workspace's Library: the key's press for that workspace. A note already
 * being recorded is left running (the press would end it); its card is on screen.
 */
export function recordVoiceNote(workspaceId: string): Promise<void> {
  // A double click asks once: the second press would stop the note the first one starts.
  starting ??= startNote(workspaceId).finally(() => {
    starting = null;
  });
  return starting;
}

let starting: Promise<void> | null = null;

async function startNote(workspaceId: string): Promise<void> {
  try {
    const status = await getVoiceNoteStatus().catch(() => null);
    if (status?.phase === "listening") return;
    await voiceNoteToggle(voiceNoteTarget(workspaceId));
  } catch (e) {
    console.warn("[voiceNote] couldn't start a note:", e);
  }
}

/**
 * A held key repeats its press. Presses before the release are that repeat: they would stop the
 * note just started. A press long after the last one counts again even without a release in
 * between, so a release the desktop never sent can't leave the key dead (a held key keeps the
 * presses coming closer together than this).
 */
const REPEAT_GAP_MS = 1500;

export function voiceNoteKeyGate(now: () => number = Date.now) {
  let down = false;
  let last = -Infinity;
  return {
    /** The key went down (or repeated): true when this press counts. */
    press(): boolean {
      const t = now();
      const counts = !down || t - last > REPEAT_GAP_MS;
      down = true;
      last = t;
      return counts;
    },
    release(): void {
      down = false;
    },
  };
}
