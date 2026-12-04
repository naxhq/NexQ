import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { sampleDoc } from "../../live-notes/fixtures";
import finished from "../../contracts/fixtures/notetaker_state_finished.json";

const h = vi.hoisted(() => ({ state: null as unknown, update: vi.fn(), keep: vi.fn(), save: vi.fn() }));
vi.mock("../../lib/ipc", () => ({
  getNotetakerState: async () => h.state,
  getMeetingNotes: async () => structuredClone(sampleDoc),
  getNotetakerSettings: async () => ({ enabled: false, scope: "meeting", provider: "openai", model: null, effort: null, update_mode: "automatic", detail: "standard", language: "meeting", cap: 120000, colors: true }),
  notetakerUpdateNow: (...a: unknown[]) => h.update(...a),
  notetakerContinue: (...a: unknown[]) => h.keep(...a),
}));
vi.mock("../../lib/events", () => ({
  onNotetakerDoc: async () => () => {},
  onNotetakerState: async () => () => {},
}));
vi.mock("../../lib/export", () => ({ saveExportFile: (...a: unknown[]) => h.save(...a) }));

import { NotesTab } from "./NotesTab";
import { useLiveNotesStore } from "../../stores/liveNotesStore";

beforeEach(() => {
  h.update.mockReset().mockResolvedValue(undefined);
  h.keep.mockReset().mockResolvedValue(undefined);
  h.save.mockReset().mockResolvedValue(true);
  h.state = { ...finished, status: "finished", can: ["update", "keep_going"] };
  useLiveNotesStore.getState().reset();
});
afterEach(() => cleanup());

describe("the Notes tab of a meeting kept out of AI", () => {
  it("asks before Update notes sends the transcript to the notes model, and sends the yes with it", async () => {
    const askFirst = vi.fn<(run: () => void, send?: unknown) => () => void>((run) => run);
    render(<NotesTab meetingId="m1" title="Sync" aiPrivate askFirst={askFirst} />);
    await userEvent.click(await screen.findByRole("button", { name: "Update notes" }));
    expect(askFirst).toHaveBeenCalledTimes(1);
    expect(askFirst.mock.calls[0][1]).toMatchObject({ kind: "ai", service: "OpenAI" });
    expect(h.update).not.toHaveBeenCalled();
    // the window said yes
    (askFirst.mock.results[0].value as () => void)();
    await waitFor(() => expect(h.update).toHaveBeenCalledWith("m1", true));
  });

  it("asks before Keep going too, and sends nothing on a no", async () => {
    const askFirst = vi.fn<(run: () => void, send?: unknown) => void>();
    render(<NotesTab meetingId="m1" title="Sync" aiPrivate askFirst={askFirst} />);
    await userEvent.click(await screen.findByRole("button", { name: "Keep going" }));
    expect(askFirst).toHaveBeenCalledTimes(1);
    expect(h.keep).not.toHaveBeenCalled();
    const run = askFirst.mock.calls[0][0] as () => void;
    run();
    await waitFor(() => expect(h.keep).toHaveBeenCalledWith("m1", true));
  });

  it("sends no yes for a meeting that is not private", async () => {
    const askFirst = vi.fn((run: () => void) => run());
    render(<NotesTab meetingId="m1" title="Sync" askFirst={askFirst} />);
    await userEvent.click(await screen.findByRole("button", { name: "Update notes" }));
    await waitFor(() => expect(h.update).toHaveBeenCalledWith("m1", false));
  });

  it("saves the notes as a file the way an export does: it says the meeting is private", async () => {
    render(<NotesTab meetingId="m1" title="Sync" aiPrivate askFirst={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Save as file" }));
    expect(h.save).toHaveBeenCalledWith(expect.objectContaining({ aiPrivate: true, extension: "md" }));
  });
});
