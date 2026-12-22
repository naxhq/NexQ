import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { ImportProviderOption } from "../lib/types";

const listed = vi.hoisted(() => ({
  options: [] as unknown[],
  languages: [] as string[],
  /** What "Same as your meetings" resolves to, or the backend's refusal. */
  meetings: null as unknown,
  asked: [] as unknown[],
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, save: async () => {}, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  listImportProviders: async (language: string) => {
    listed.languages.push(language);
    return listed.options;
  },
  voiceNoteDefaultEngine: async (meeting: unknown) => {
    listed.asked.push(meeting);
    const found = listed.meetings as { code?: string };
    if (found.code) throw found;
    return found;
  },
}));

import { VoiceNoteEngineSetting } from "./VoiceNoteEngineSetting";
import { useConfigStore } from "../stores/configStore";

function option(o: Partial<ImportProviderOption>): ImportProviderOption {
  return { id: "x", model: null, label: "X", detail: "", local: true, uploads: false, diarizes: false, available: true, unavailable_reason: null, is_default: false, ...o };
}

beforeEach(() => {
  listed.languages = [];
  listed.asked = [];
  listed.meetings = { name: "Deepgram", uploads: true };
  listed.options = [
    option({ id: "parakeet_tdt", model: "v3", label: "Parakeet" }),
    option({ id: "groq_whisper", model: "w", label: "Groq (w)", local: false, uploads: true }),
  ];
  useConfigStore.setState({ voiceNoteEngine: null, sttLanguage: "de-DE", meetingAudioConfig: null, sttProvider: "deepgram", activeModelPerEngine: {} });
});

const engineList = () => screen.getByRole("combobox", { name: "Engine for voice notes" });

it("starts on the meeting engine, names it, and says where the audio goes", async () => {
  render(<VoiceNoteEngineSetting />);
  expect(engineList().textContent).toContain("Same as your meetings");
  expect(await screen.findByText("The audio of your notes is sent to Deepgram.")).toBeTruthy();
  expect(listed.asked).toEqual([{ id: "deepgram", model: null }]);
  await userEvent.click(engineList());
  expect((await screen.findByRole("option", { name: /Same as your meetings/ })).textContent).toContain("Uses Deepgram now.");
});

it("says the audio stays here when the meeting engine is on this PC", async () => {
  listed.meetings = { name: "Parakeet", uploads: false };
  render(<VoiceNoteEngineSetting />);
  expect(await screen.findByText("The audio of your notes stays on this PC.")).toBeTruthy();
});

it("says why when nothing can transcribe a note, and claims nothing about the audio", async () => {
  listed.meetings = { code: "voiceNote.noLocalModel", params: {}, message: "" };
  render(<VoiceNoteEngineSetting />);
  expect(await screen.findByText(/Neither your meeting engine nor a model on this PC/)).toBeTruthy();
  expect(screen.queryByText(/The audio of your notes/)).toBeNull();
});

it("saves the best model on this PC apart from the default, and a service only when picked", async () => {
  render(<VoiceNoteEngineSetting />);
  await waitFor(() => expect(listed.languages.length).toBe(1));
  const pick = async (name: RegExp) => {
    await userEvent.click(engineList());
    await userEvent.click(await screen.findByRole("option", { name }));
  };
  await pick(/Best model on this PC/);
  expect(useConfigStore.getState().voiceNoteEngine).toEqual({ id: "best_local", model: null });
  expect(screen.getByText("The audio of your notes stays on this PC.")).toBeTruthy();
  await pick(/Groq/);
  expect(useConfigStore.getState().voiceNoteEngine).toEqual({ id: "groq_whisper", model: "w" });
  expect(await screen.findByText("The audio of your notes is sent to Groq.")).toBeTruthy();
  await pick(/Same as your meetings/);
  expect(useConfigStore.getState().voiceNoteEngine).toBeNull();
});

it("keeps a chosen service when its model changes", async () => {
  useConfigStore.setState({ voiceNoteEngine: { id: "groq_whisper", model: "an-older-model" } });
  render(<VoiceNoteEngineSetting />);
  expect(await screen.findByText("The audio of your notes is sent to Groq.")).toBeTruthy();
  expect(engineList().textContent).toContain("Groq (w)");
});
