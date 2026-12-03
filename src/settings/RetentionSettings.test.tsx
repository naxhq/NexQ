import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RetentionTotals } from "../lib/types";

const TOTALS: RetentionTotals = {
  audio_meetings: 3,
  audio_files: 6,
  audio_bytes: 40 * 1024 * 1024,
  transcript_meetings: 2,
  transcript_segments: 450,
  transcript_bytes: 9000,
  deleted_meetings: 0,
  deleted_bytes: 0,
  failed: 0,
};

const ipc = vi.hoisted(() => ({ previewRetention: vi.fn(async (_c: unknown): Promise<unknown> => null) }));
vi.mock("../lib/ipc", async (orig) => ({ ...(await orig<typeof import("../lib/ipc")>()), ...ipc }));

const saved = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({
    get: async (key: string) => saved.get(key),
    set: async (key: string, value: unknown) => void saved.set(key, value),
    onKeyChange: async () => () => {},
  }),
}));

import { RetentionSettings } from "./RetentionSettings";
import { useConfigStore } from "../stores/configStore";
import { DEFAULT_RETENTION } from "../lib/retentionConfig";

async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(screen.getByRole("option", { name: new RegExp(`^${option}`) }));
}

beforeEach(() => {
  saved.clear();
  ipc.previewRetention.mockReset();
  ipc.previewRetention.mockResolvedValue(TOTALS);
  useConfigStore.setState({ retention: { ...DEFAULT_RETENTION } });
});
afterEach(() => cleanup());

describe("RetentionSettings", () => {
  it("starts on Forever for both and the checkbox is off and unavailable", () => {
    render(<RetentionSettings />);
    expect(screen.getByRole("combobox", { name: "Keep audio recordings" })).toHaveTextContent("Forever");
    expect(screen.getByRole("combobox", { name: "Keep transcripts" })).toHaveTextContent("Forever");
    const box = screen.getByRole("switch", { name: /Delete the whole meeting instead/ });
    expect(box).toHaveAttribute("aria-checked", "false");
    expect(box).toBeDisabled();
  });

  it("shortening asks first, with the exact counts, and saves only after Save and remove", async () => {
    const user = userEvent.setup();
    render(<RetentionSettings />);
    await choose(user, "Keep audio recordings", "1 month");

    const dialog = await screen.findByRole("alertdialog");
    expect(ipc.previewRetention).toHaveBeenCalledWith({ audio: "1m", transcripts: "forever", deleteMeeting: false });
    expect(within(dialog).getByText(/3 recordings \(40 MB\) will go to the/)).toBeInTheDocument();
    expect(within(dialog).getByText(/2 transcripts \(450 lines\) will be deleted/)).toBeInTheDocument();
    // nothing is saved while the question is open
    expect(useConfigStore.getState().retention.audio).toBe("forever");
    expect(saved.has("retention")).toBe(false);

    await user.click(within(dialog).getByRole("button", { name: "Save and remove" }));
    expect(useConfigStore.getState().retention).toEqual({ audio: "1m", transcripts: "forever", deleteMeeting: false });
    await waitFor(() => expect(saved.get("retention")).toEqual({ audio: "1m", transcripts: "forever", deleteMeeting: false }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Cancel keeps the saved period", async () => {
    const user = userEvent.setup();
    render(<RetentionSettings />);
    await choose(user, "Keep transcripts", "1 week");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(useConfigStore.getState().retention).toEqual(DEFAULT_RETENTION);
    expect(screen.getByRole("combobox", { name: "Keep transcripts" })).toHaveTextContent("Forever");
    expect(saved.has("retention")).toBe(false);
  });

  it("says so when nothing is old enough yet, and still asks", async () => {
    ipc.previewRetention.mockResolvedValue({ ...TOTALS, audio_meetings: 0, transcript_meetings: 0 });
    const user = userEvent.setup();
    render(<RetentionSettings />);
    await choose(user, "Keep audio recordings", "1 year");
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/Nothing is that old yet/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(useConfigStore.getState().retention.audio).toBe("1y");
  });

  it("lengthening, or going back to Forever, saves at once without a question or a count", async () => {
    useConfigStore.setState({ retention: { audio: "1w", transcripts: "1m", deleteMeeting: false } });
    const user = userEvent.setup();
    render(<RetentionSettings />);
    await choose(user, "Keep audio recordings", "3 months");
    expect(useConfigStore.getState().retention.audio).toBe("3m");
    await choose(user, "Keep transcripts", "Forever");
    expect(useConfigStore.getState().retention.transcripts).toBe("forever");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(ipc.previewRetention).not.toHaveBeenCalled();
    await waitFor(() => expect(saved.get("retention")).toEqual({ audio: "3m", transcripts: "forever", deleteMeeting: false }));
  });

  it("the whole-meeting checkbox is a shortening too: it asks, and turning it off does not", async () => {
    useConfigStore.setState({ retention: { audio: "forever", transcripts: "1m", deleteMeeting: false } });
    ipc.previewRetention.mockResolvedValue({ ...TOTALS, audio_meetings: 0, transcript_meetings: 0, deleted_meetings: 5, deleted_bytes: 3 * 1024 ** 3 });
    const user = userEvent.setup();
    render(<RetentionSettings />);
    const box = screen.getByRole("switch", { name: /Delete the whole meeting instead/ });
    expect(box).toBeEnabled();
    await user.click(box);
    const dialog = await screen.findByRole("alertdialog");
    expect(ipc.previewRetention).toHaveBeenCalledWith({ audio: "forever", transcripts: "1m", deleteMeeting: true });
    expect(within(dialog).getByText(/5 meetings will be deleted with their transcripts and recordings \(3.0 GB\)/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save and remove" }));
    expect(useConfigStore.getState().retention.deleteMeeting).toBe(true);

    ipc.previewRetention.mockClear();
    fireEvent.click(screen.getByRole("switch", { name: /Delete the whole meeting instead/ }));
    expect(useConfigStore.getState().retention.deleteMeeting).toBe(false);
    expect(ipc.previewRetention).not.toHaveBeenCalled();
  });

  it("when the count cannot be made nothing is saved", async () => {
    ipc.previewRetention.mockRejectedValue("database is locked");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = userEvent.setup();
    render(<RetentionSettings />);
    await choose(user, "Keep audio recordings", "1 day");
    await waitFor(() => expect(ipc.previewRetention).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Keep audio recordings" })).toBeEnabled());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(useConfigStore.getState().retention).toEqual(DEFAULT_RETENTION);
  });
});
