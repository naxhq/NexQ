import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

// The window's connections: the backend's status and levels in, the Save and Cancel commands out.
const backend = vi.hoisted(() => ({
  onStatus: (_status: unknown) => {},
  status: { phase: "idle" } as unknown,
  sent: [] as string[],
  workspaces: [] as unknown[],
  sizes: [] as number[],
  /** Holds the next voiceNoteSetWorkspace answer back until released. */
  hold: null as null | (() => void),
}));
vi.mock("@tauri-apps/api/window", () => ({
  LogicalSize: class {
    constructor(
      public width: number,
      public height: number,
    ) {}
  },
  getCurrentWindow: () => ({
    setSize: (size: { height: number }) => {
      backend.sizes.push(size.height);
      return Promise.resolve();
    },
  }),
}));
vi.mock("../lib/events", () => ({
  onVoiceNoteStatus: (handler: (status: unknown) => void) => {
    backend.onStatus = handler;
    return Promise.resolve(() => {});
  },
  onVoiceNoteLevel: () => Promise.resolve(() => {}),
  onWorkspacesChanged: () => Promise.resolve(() => {}),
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
  voiceNoteSetWorkspace: (id: string) => {
    backend.sent.push(`workspace:${id}`);
    return new Promise<void>((resolve) => {
      if (backend.hold) backend.hold = () => resolve();
      else resolve();
    });
  },
  listWorkspaces: () => Promise.resolve(backend.workspaces),
}));

import { noteWorkspaces, VoiceNoteWindow } from "./VoiceNoteWindow";
import type { WorkspaceSummary } from "../lib/types";

const acme = { id: "acme", name: "Acme" };

const summary = (id: string, name: string, extra: Partial<WorkspaceSummary> = {}) =>
  ({ id, name, color: null, icon: null, archived: false, pinned: false, is_default: false, sort: 0, ...extra }) as WorkspaceSummary;

beforeEach(() => {
  backend.status = { phase: "idle" };
  backend.sent = [];
  backend.workspaces = [];
  backend.sizes = [];
  backend.hold = null;
});

/** Opens the list from the chip; it shows once the window has grown. */
async function openList(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: `Workspace for the note: ${name}` }));
  return screen.findByRole("listbox", { name: "Workspace for the note" });
}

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

it("lists the workspaces a note can go to in the rail's order, without the archived ones", () => {
  const list = noteWorkspaces([
    summary("zeta", "Zeta", { sort: 2 }),
    summary("general", "General"),
    summary("home", "Home", { is_default: true }),
    summary("old", "Old", { archived: true }),
    summary("alpha", "Alpha", { sort: 1 }),
    summary("pin", "Pinned", { pinned: true }),
  ]);
  // General comes after the pinned ones, as in the rail, even when another workspace is the default.
  expect(list.map((w) => w.id)).toEqual(["pin", "general", "home", "alpha", "zeta"]);
});

it("while listening, the workspace can be changed from the card", async () => {
  backend.workspaces = [summary("general", "General", { is_default: true }), summary("acme", "Acme"), summary("globex", "Globex")];
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme }));
  const list = await openList("Acme");
  // The window grew for the list before it showed.
  expect(backend.sizes[backend.sizes.length - 1]).toBeGreaterThan(64);
  const options = screen.getAllByRole("option");
  expect(options.map((o) => o.textContent)).toEqual(["General", "Acme", "Globex"]);
  expect(options[1].getAttribute("aria-selected")).toBe("true");
  // The keyboard works once the list is open: down to Globex, Enter picks it.
  fireEvent.keyDown(list, { key: "ArrowDown" });
  fireEvent.keyDown(list, { key: "Enter" });
  expect(backend.sent).toEqual(["workspace:globex"]);
  expect(screen.queryByRole("listbox")).toBeNull();
  await act(async () => {});
  expect(backend.sizes[backend.sizes.length - 1]).toBe(64);
  // The backend's status names the new workspace, and screen readers hear it.
  await act(async () => backend.onStatus({ phase: "listening", workspace: { id: "globex", name: "Globex" } }));
  expect(screen.getByRole("button", { name: "Workspace for the note: Globex" })).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("Note for Globex");
});

it("picking the workspace the note already goes to sends nothing; Escape and a click outside close the list", async () => {
  backend.workspaces = [summary("acme", "Acme"), summary("globex", "Globex")];
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme }));
  await openList("Acme");
  fireEvent.click(screen.getAllByRole("option")[0]);
  expect(backend.sent).toEqual([]);

  await openList("Acme");
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();

  await openList("Acme");
  fireEvent.pointerDown(screen.getByText("Listening…"));
  expect(screen.queryByRole("listbox")).toBeNull();
});

it("Save right after a pick waits for the pick, so the note is saved where it was moved", async () => {
  backend.workspaces = [summary("acme", "Acme"), summary("globex", "Globex")];
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme }));
  await openList("Acme");
  backend.hold = () => {};
  fireEvent.click(screen.getAllByRole("option")[1]);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await act(async () => {});
  expect(backend.sent).toEqual(["workspace:globex"]);
  await act(async () => backend.hold?.());
  expect(backend.sent).toEqual(["workspace:globex", "save"]);
});

it("offers no choice with a single workspace, nor once the note is being saved", async () => {
  backend.workspaces = [summary("acme", "Acme")];
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme }));
  expect(screen.getByText("Note for Acme")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Workspace for the note/ })).toBeNull();

  backend.workspaces = [summary("acme", "Acme"), summary("globex", "Globex")];
  await act(async () => backend.onStatus({ phase: "saving", workspace: acme }));
  expect(screen.getByText("Note for Acme")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Workspace for the note/ })).toBeNull();
});
