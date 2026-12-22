import { expect, it } from "vitest";
import { voiceNoteKeyGate } from "./voiceNote";
import { meetingEngine } from "./voiceNoteEngine";
import type { PartyAudioConfig } from "./types";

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
