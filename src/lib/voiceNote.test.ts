import { expect, it } from "vitest";
import { voiceNoteKeyGate } from "./voiceNote";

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
