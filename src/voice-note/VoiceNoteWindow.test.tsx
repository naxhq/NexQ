import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

// The window's connections: the backend's status and levels in, the Save and Cancel commands out.
const backend = vi.hoisted(() => ({
  onStatus: (_status: unknown) => {},
  status: { phase: "idle" } as unknown,
  sent: [] as string[],
  workspaces: [] as unknown[],
  sizes: [] as number[],
  /** What the settings file holds. */
  saved: {} as Record<string, unknown>,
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
vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async (key: string) => backend.saved[key] }) }));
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
  voiceNoteRetry: (settings: unknown) => {
    backend.sent.push(`retry:${JSON.stringify(settings)}`);
    return Promise.resolve();
  },
  voiceNoteHide: () => {
    backend.sent.push("hide");
    return Promise.resolve();
  },
  voiceNoteDismiss: () => {
    backend.sent.push("dismiss");
    return Promise.resolve();
  },
  voiceNoteHold: (held: boolean) => {
    backend.sent.push(`hold:${held}`);
    return Promise.resolve();
  },
  voiceNoteOpenSettings: () => {
    backend.sent.push("settings");
    return Promise.resolve();
  },
}));

import backendEn from "../i18n/locales/en/backend.json";
import { elapsed, noteWorkspaces, SETTINGS_CODES, VoiceNoteWindow } from "./VoiceNoteWindow";
import type { WorkspaceSummary } from "../lib/types";

const acme = { id: "acme", name: "Acme" };

const onThisPc = { name: "Parakeet", uploads: false };
const failed = (code: string, retry = false, meeting = false) => ({ phase: "error", error: { code, params: {}, message: "" }, retry, meeting });

const summary = (id: string, name: string, extra: Partial<WorkspaceSummary> = {}) =>
  ({ id, name, color: null, icon: null, archived: false, pinned: false, is_default: false, sort: 0, ...extra }) as WorkspaceSummary;

beforeEach(() => {
  backend.status = { phase: "idle" };
  backend.sent = [];
  backend.workspaces = [];
  backend.sizes = [];
  backend.saved = {};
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
  backend.status = { phase: "listening", workspace: acme, engine: onThisPc, started_at: Date.now() };
  render(<VoiceNoteWindow />);
  expect(await screen.findByText("Listening…")).toBeTruthy();
  expect(screen.getByText("Note for Acme")).toBeTruthy();
});

it("while listening, Save saves and Cancel drops the note", async () => {
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme, engine: onThisPc, started_at: Date.now() }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(backend.sent).toEqual(["save", "cancel"]);
});

it("says where the note was saved, and only Cancel is offered while it is saved", async () => {
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "saving", workspace: acme, engine: onThisPc }));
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
  await act(async () => backend.onStatus(failed("voiceNote.noMicrophone")));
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
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme, engine: onThisPc, started_at: Date.now() }));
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
  await act(async () => backend.onStatus({ phase: "listening", workspace: { id: "globex", name: "Globex" }, engine: onThisPc, started_at: Date.now() }));
  expect(screen.getByRole("button", { name: "Workspace for the note: Globex" })).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("Note for Globex");
});

it("picking the workspace the note already goes to sends nothing; Escape and a click outside close the list", async () => {
  backend.workspaces = [summary("acme", "Acme"), summary("globex", "Globex")];
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme, engine: onThisPc, started_at: Date.now() }));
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
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme, engine: onThisPc, started_at: Date.now() }));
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
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme, engine: onThisPc, started_at: Date.now() }));
  expect(screen.getByText("Note for Acme")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Workspace for the note/ })).toBeNull();

  backend.workspaces = [summary("acme", "Acme"), summary("globex", "Globex")];
  await act(async () => backend.onStatus({ phase: "saving", workspace: acme, engine: onThisPc }));
  expect(screen.getByText("Note for Acme")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Workspace for the note/ })).toBeNull();
});

it("a kept note offers Retry and Discard, and Retry hears it with the settings saved now", async () => {
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus(failed("voiceNote.noLocalModel", true)));
  // The whole message, and that the recording is not lost.
  expect(screen.getByRole("status").textContent).toContain("Download a model or choose an engine in Settings > STT Providers.");
  expect(screen.getByText("The recording is kept until you retry or discard it.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Close" })).toBeNull();

  backend.saved = { voiceNoteEngine: { id: "groq", model: "whisper" }, sttLanguage: "de-DE" };
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await act(async () => {});
  const groq = { id: "groq", model: "whisper" };
  expect(backend.sent).toEqual([`retry:${JSON.stringify({ engine: groq, meeting_engine: null, language: "de-DE" })}`]);

  backend.sent = [];
  // Back to "Same as your meetings": their own side's engine and language go with it.
  backend.saved = { voiceNoteEngine: null, sttLanguage: "de-DE", meetingAudioConfig: { you: { language: "fr-FR", stt_provider: "deepgram" } } };
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await act(async () => {});
  const deepgram = { id: "deepgram", model: null };
  expect(backend.sent).toEqual([`retry:${JSON.stringify({ engine: null, meeting_engine: deepgram, language: "fr-FR" })}`]);

  backend.sent = [];
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(backend.sent).toEqual(["cancel"]);
});

it("offers Settings only for errors another engine fixes; other errors have Close and are held while hovered", async () => {
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus(failed("voiceNote.engineGone")));
  fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
  await act(async () => backend.onStatus(failed("voiceNote.noMicrophone")));
  expect(screen.queryByRole("button", { name: "Open settings" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  const card = screen.getByRole("status").closest(".rounded-2xl") as HTMLElement;
  fireEvent.mouseEnter(card);
  fireEvent.mouseLeave(card);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(backend.sent).toEqual(["settings", "hold:true", "hold:false", "dismiss"]);
});

it("the window grows to the error card, and goes back for the retry", async () => {
  const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(150);
  try {
    render(<VoiceNoteWindow />);
    await act(async () => backend.onStatus(failed("voiceNote.noLocalModel", true)));
    await act(async () => {});
    expect(backend.sizes[backend.sizes.length - 1]).toBe(158);
    // The same error again (a retry that fails at once) is sized again.
    const before = backend.sizes.length;
    await act(async () => backend.onStatus(failed("voiceNote.duringMeeting", true)));
    await act(async () => {});
    expect(backend.sizes.length).toBeGreaterThan(before);
    await act(async () => backend.onStatus({ phase: "saving", workspace: acme, engine: onThisPc }));
    await act(async () => {});
    expect(backend.sizes[backend.sizes.length - 1]).toBe(64);
  } finally {
    height.mockRestore();
  }
});

it("shows how long the note has been recorded", async () => {
  vi.useFakeTimers({ now: 1_000_000 });
  try {
    render(<VoiceNoteWindow />);
    await act(async () => backend.onStatus({ phase: "listening", workspace: acme, engine: onThisPc, started_at: 1_000_000 - 65_000 }));
    expect(screen.getByText("1:05")).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(2000));
    expect(screen.getByText("1:07")).toBeTruthy();
    // Outside the live region: a screen reader isn't told every second.
    expect(screen.getByRole("status").textContent).not.toContain("1:07");
  } finally {
    vi.useRealTimers();
  }
  expect(elapsed(-500)).toBe("0:00");
  expect(elapsed(600_000)).toBe("10:00");
});

it("names the service while the audio is bound for one, and only then", async () => {
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme, engine: onThisPc, started_at: Date.now() }));
  expect(screen.queryByText("Parakeet")).toBeNull();
  const deepgram = { name: "Deepgram", uploads: true };
  await act(async () => backend.onStatus({ phase: "listening", workspace: acme, engine: deepgram, started_at: Date.now() }));
  expect(screen.getByText("Deepgram")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("Audio is sent to Deepgram");
  await act(async () => backend.onStatus({ phase: "saving", workspace: acme, engine: deepgram }));
  expect(screen.getByText("Deepgram")).toBeTruthy();
});

it("during a meeting a kept note can be hidden or discarded, not retried", async () => {
  render(<VoiceNoteWindow />);
  await act(async () => backend.onStatus(failed("voiceNote.noLocalModel", true, true)));
  expect(screen.getByText("The recording is kept. You can retry it after the meeting.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Open settings" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Hide" }));
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(backend.sent).toEqual(["hide", "cancel"]);
});

it("says a broken model in plain words, without the paths", async () => {
  render(<VoiceNoteWindow />);
  const error = { code: "import.modelStartFailed", params: { reason: "Model discovery failed in C:/models/x" }, message: "" };
  await act(async () => backend.onStatus({ phase: "error", error, retry: true, meeting: false }));
  expect(screen.getByRole("status").textContent).toContain(
    "The speech model couldn't start. Download it again or choose another engine in Settings > STT Providers.",
  );
  expect(screen.getByRole("status").textContent).not.toContain("C:/models");
  expect(screen.getByRole("button", { name: "Open settings" })).toBeTruthy();
});

it("offers Settings for codes the backend really sends, and not for what Settings can't fix", () => {
  const catalog = backendEn as unknown as Record<string, Record<string, unknown>>;
  for (const code of SETTINGS_CODES) {
    const [group, name] = code.split(".");
    expect(catalog[group]?.[name], code).toBeTruthy();
  }
  for (const code of [
    "voiceNote.noMicrophone", "voiceNote.duringMeeting", "voiceNote.noWorkspace", "voiceNote.noCard", "voiceNote.stopped",
    "import.serviceDown", "import.serviceNoAnswer", "import.serviceLimiting", "import.unreachableConnect", "import.tempFailed",
  ]) {
    expect(SETTINGS_CODES.has(code), code).toBe(false);
  }
});
