import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

// The window's connections: the backend's status and levels in, the Save and Cancel commands out.
const backend = vi.hoisted(() => ({
  onStatus: (_status: unknown) => {},
  status: { phase: "idle" } as unknown,
  sent: [] as string[],
}));
vi.mock("../lib/events", () => ({
  onVoiceNoteStatus: (handler: (status: unknown) => void) => {
    backend.onStatus = handler;
    return Promise.resolve(() => {});
  },
  onVoiceNoteLevel: () => Promise.resolve(() => {}),
}));
vi.mock("../lib/ipc", () => ({
  getVoiceNoteStatus: () => Promise.resolve(backend.status),
  voiceNoteSave: () => {
    backend.sent.push("save");
    return Promise.resolve();
  },
  voiceNoteCancel: () => {
    backend.sent.push("cancel");
    return Promise.resolve();
  },
}));

import { VoiceNoteWindow } from "./VoiceNoteWindow";

const acme = { id: "acme", name: "Acme" };

beforeEach(() => {
  backend.status = { phase: "idle" };
  backend.sent = [];
});

it("shows nothing while no note is recorded", async () => {
  const { container } = render(<VoiceNoteWindow />);
  await act(async () => {});
  expect(container.textContent).toBe("");
});

it("picks up a note already being recorded when the page loads", async () => {
  backend.status = { phase: "listening", workspace: acme };
  render(<VoiceNoteWindow />);
  expect(await screen.findByText("Listening…")).toBeTruthy();
  expect(screen.getByText("Note for Acme")).toBeTruthy();
});

it("while listening, Save saves and Cancel drops the note", async () => {
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(backend.sent).toEqual(["save", "cancel"]);
});

it("says where the note was saved, and only Cancel is offered while it is saved", async () => {
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "saving", workspace: acme }));
  expect(screen.getByText("Saving the note…")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  await act(async () => backend.onStatus({ phase: "saved", workspace: acme }));
  expect(screen.getByText("Note saved")).toBeTruthy();
  expect(screen.getByText("In Acme")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("names the default workspace as the app does, and an error in the person's words", async () => {
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "saved", workspace: { id: "general", name: "General" } }));
  expect(screen.getByText("In General")).toBeTruthy();
  await act(async () => backend.onStatus({ phase: "error", error: { code: "voiceNote.noMicrophone", params: {}, message: "" } }));
  expect(screen.getByText("Note not saved")).toBeTruthy();
  expect(screen.getByText("No microphone found.")).toBeTruthy();
});
