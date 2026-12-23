import { expect, it, vi } from "vitest";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { recordVoiceNote, voiceNoteKeyGate } from "./voiceNote";
import { meetingEngine } from "./voiceNoteEngine";
import type { PartyAudioConfig } from "./types";

const backend = vi.hoisted(() => ({ presses: 0, done: () => {} }));
vi.mock("./ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ipc")>()),
  getVoiceNoteStatus: async () => ({ phase: "idle" }),
  voiceNoteToggle: () => {
    backend.presses += 1;
    return new Promise<void>((resolve) => (backend.done = resolve));
  },
}));

it("a held key's repeats are one press; a press after the release counts", () => {
  let now = 0;
  const gate = voiceNoteKeyGate(() => now);
  expect(gate.press()).toBe(true);
  for (now = 30; now < 3000; now += 30) expect(gate.press()).toBe(false);
  gate.release();
  expect(gate.press()).toBe(true);
});

it("a release the desktop never sent doesn't leave the key dead", () => {
  let now = 0;
  const gate = voiceNoteKeyGate(() => now);
  expect(gate.press()).toBe(true);
  now = 5000;
  expect(gate.press()).toBe(true);
});

it("asks for the engine of the person's own side in meetings, with that engine's model", () => {
  const you = (stt_provider: string, local_model_id?: string) => ({ stt_provider, local_model_id }) as PartyAudioConfig;
  const active = { whisper_cpp: "small", parakeet_tdt: "parakeet-v3" };
  expect(meetingEngine(you("whisper_cpp", "medium"), "deepgram", active)).toEqual({ id: "whisper_cpp", model: "medium" });
  expect(meetingEngine(you("parakeet_tdt"), "deepgram", active)).toEqual({ id: "parakeet_tdt", model: "parakeet-v3" });
  expect(meetingEngine(you("deepgram"), "whisper_cpp", active)).toEqual({ id: "deepgram", model: null });
  // A config saved before each side had its own: the shared provider.
  expect(meetingEngine(undefined, "groq_whisper", active)).toEqual({ id: "groq_whisper", model: null });
  expect(meetingEngine(null, "", {})).toBeNull();
});

it("a double click on Record a note presses once; the next click counts again", async () => {
  useWorkspaceStore.setState({ workspaces: [{ id: "w", is_default: true, archived: false }] as never });
  const first = recordVoiceNote("w");
  const second = recordVoiceNote("w");
  await vi.waitFor(() => expect(backend.presses).toBe(1));
  backend.done();
  await Promise.all([first, second]);
  expect(backend.presses).toBe(1);
  void recordVoiceNote("w");
  await vi.waitFor(() => expect(backend.presses).toBe(2));
});
