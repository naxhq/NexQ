import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { ImportProviderOption } from "../lib/types";

const listed = vi.hoisted(() => ({ options: [] as unknown[], languages: [] as string[] }));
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
}));

import { VoiceNoteEngineSetting } from "./VoiceNoteEngineSetting";
import { useConfigStore } from "../stores/configStore";

function option(o: Partial<ImportProviderOption>): ImportProviderOption {
  return { id: "x", model: null, label: "X", detail: "", local: true, uploads: false, diarizes: false, available: true, unavailable_reason: null, is_default: false, ...o };
}

beforeEach(() => {
  listed.languages = [];
  listed.options = [
    option({ id: "parakeet_tdt", model: "v3", label: "Parakeet" }),
    option({ id: "deepgram", model: "nova-3", label: "Deepgram", local: false, uploads: true }),
  ];
  useConfigStore.setState({ voiceNoteEngine: null, sttLanguage: "de-DE", meetingAudioConfig: null });
});

it("starts on the best model on this PC, and says the audio stays here", async () => {
  render(<VoiceNoteEngineSetting />);
  expect(screen.getByRole("combobox", { name: "Engine for voice notes" }).textContent).toContain("Best model on this PC");
  expect(screen.getByText("The audio of your notes stays on this PC.")).toBeTruthy();
  await waitFor(() => expect(listed.languages).toEqual(["de-DE"]));
});

it("a service is used only when picked, and then it says where the audio goes", async () => {
  render(<VoiceNoteEngineSetting />);
  await waitFor(() => expect(listed.languages.length).toBe(1));
  await userEvent.click(screen.getByRole("combobox", { name: "Engine for voice notes" }));
  await userEvent.click(await screen.findByRole("option", { name: /Deepgram/ }));
  expect(useConfigStore.getState().voiceNoteEngine).toEqual({ id: "deepgram", model: "nova-3" });
  expect(await screen.findByText("The audio of your notes is sent to Deepgram.")).toBeTruthy();
  // Back to the default: nothing saved.
  await userEvent.click(screen.getByRole("combobox", { name: "Engine for voice notes" }));
  await userEvent.click(await screen.findByRole("option", { name: /Best model on this PC/ }));
  expect(useConfigStore.getState().voiceNoteEngine).toBeNull();
});
