import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
}));

const ipc = vi.hoisted(() => ({ renameSpeaker: vi.fn() }));
vi.mock("../../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/ipc")>()),
  renameSpeaker: (...args: unknown[]) => ipc.renameSpeaker(...args),
}));

import i18n from "../../i18n";
import { SpeakersTab } from "./SpeakersTab";
import { useToastStore } from "../../stores/toastStore";
import type { Meeting, SpeakerIdentity, TranscriptSegment } from "../../lib/types";

const T0 = 1_700_000_000_000;
const seg = (over: Partial<TranscriptSegment>): TranscriptSegment => ({
  id: "s1",
  text: "Hello there",
  speaker: "Them",
  timestamp_ms: T0,
  is_final: true,
  confidence: 0.9,
  ...over,
});
const person = (id: string, display_name: string, source: SpeakerIdentity["source"]): SpeakerIdentity => ({
  id,
  display_name,
  source,
  stats: { segment_count: 0, word_count: 0, talk_time_ms: 0, last_spoke_ms: 0 },
});

// A past meeting: a diarized speaker "0" (saved as "Speaker 1") next to the two built-in sides.
const meeting = {
  id: "past-1",
  title: "Sync",
  start_time: new Date(T0).toISOString(),
  end_time: new Date(T0 + 60_000).toISOString(),
  duration_seconds: 60,
  transcript: [
    seg({ id: "1", speaker: "User", speaker_id: "you", text: "one two three" }),
    seg({ id: "2", speaker: "Them", speaker_id: "0", text: "seven eight", timestamp_ms: T0 + 10_000 }),
  ],
  speakers: [person("you", "You", "fixed"), person("them", "Them", "fixed"), person("0", "Speaker 1", "diarization")],
} as unknown as Meeting;

async function renameTo(name: string) {
  await userEvent.click(screen.getByRole("button", { name: "Rename Speaker 1" }));
  const input = screen.getByDisplayValue("Speaker 1");
  await userEvent.clear(input);
  await userEvent.type(input, `${name}{Enter}`);
}

beforeEach(() => {
  ipc.renameSpeaker.mockReset();
  useToastStore.setState({ toasts: [] });
});
afterEach(cleanup);

describe("SpeakersTab rename", () => {
  it("saves the name for this meeting and speaker, then shows it and tells the parent", async () => {
    ipc.renameSpeaker.mockResolvedValue(undefined);
    const onSpeakerRenamed = vi.fn();
    render(<SpeakersTab meeting={meeting} onSpeakerRenamed={onSpeakerRenamed} />);

    await renameTo("Erin");

    await waitFor(() => expect(screen.getByRole("button", { name: "Rename Erin" })).toBeInTheDocument());
    expect(ipc.renameSpeaker).toHaveBeenCalledTimes(1);
    expect(ipc.renameSpeaker).toHaveBeenCalledWith("past-1", "0", "Erin");
    expect(onSpeakerRenamed).toHaveBeenCalledWith("0", "Erin");
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("keeps the old name and shows an error toast when saving fails", async () => {
    ipc.renameSpeaker.mockRejectedValue(new Error("db locked"));
    const onSpeakerRenamed = vi.fn();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<SpeakersTab meeting={meeting} onSpeakerRenamed={onSpeakerRenamed} />);

    await renameTo("Erin");

    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    const toast = useToastStore.getState().toasts[0];
    expect(toast.type).toBe("error");
    expect(toast.message).toBe(i18n.t("meeting:container.speakerSaveFailed"));
    expect(screen.getByRole("button", { name: "Rename Speaker 1" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rename Erin" })).toBeNull();
    expect(onSpeakerRenamed).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("does not save anything while the demo plays, but still shows the name", async () => {
    render(<SpeakersTab meeting={meeting} persist={false} />);
    await renameTo("Erin");
    await waitFor(() => expect(screen.getByRole("button", { name: "Rename Erin" })).toBeInTheDocument());
    expect(ipc.renameSpeaker).not.toHaveBeenCalled();
  });
});

describe("SpeakersTab with remote voices", () => {
  // An online call: two voices told apart on the other side (S1 already named, S2 not), plus one untagged line.
  const online = {
    id: "past-2",
    title: "Call",
    start_time: new Date(T0).toISOString(),
    end_time: new Date(T0 + 60_000).toISOString(),
    duration_seconds: 60,
    transcript: [
      seg({ id: "1", speaker: "User", speaker_id: "you", text: "one two" }),
      seg({ id: "2", speaker: "Them", speaker_id: "them", speaker_tag: "S1", text: "three four five", timestamp_ms: T0 + 5_000 }),
      seg({ id: "3", speaker: "Them", speaker_id: "them", speaker_tag: "S1", text: "six", timestamp_ms: T0 + 10_000 }),
      seg({ id: "4", speaker: "Them", speaker_id: "them", speaker_tag: "S2", text: "seven eight", timestamp_ms: T0 + 15_000 }),
      seg({ id: "5", speaker: "Them", speaker_id: "them", text: "nine", timestamp_ms: T0 + 20_000 }),
    ],
    speakers: [person("you", "You", "fixed"), person("them", "Them", "fixed"), person("them:S1", "Erin", "remote_tag")],
  } as unknown as Meeting;

  it("lists each tagged voice as its own row, keeps You and the untagged Them, and counts their lines", () => {
    render(<SpeakersTab meeting={online} />);
    expect(screen.getByText("4 Speakers")).toBeInTheDocument();
    // Named S1 shows its name, unnamed S2 shows the default; both can be renamed, the built-in sides cannot.
    expect(screen.getByRole("button", { name: "Rename Erin" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rename Speaker 2" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Rename You/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Rename Them/ })).toBeNull();
    expect(screen.getAllByText("2 segments").length).toBe(1); // Erin: lines 2 and 3
    expect(screen.getAllByText("1 segment").length).toBe(3); // You, Speaker 2 and the untagged Them
  });

  it("drops the untagged Them row when every line of that side is tagged", () => {
    const tagged = { ...online, transcript: online.transcript.filter((s) => s.id !== "5") } as Meeting;
    render(<SpeakersTab meeting={tagged} />);
    expect(screen.getByText("3 Speakers")).toBeInTheDocument();
  });

  it("saves a tagged voice under its them:<tag> id", async () => {
    ipc.renameSpeaker.mockResolvedValue(undefined);
    const onSpeakerRenamed = vi.fn();
    render(<SpeakersTab meeting={online} onSpeakerRenamed={onSpeakerRenamed} />);

    await userEvent.click(screen.getByRole("button", { name: "Rename Speaker 2" }));
    const input = screen.getByDisplayValue("Speaker 2");
    await userEvent.clear(input);
    await userEvent.type(input, "Mia{Enter}");

    await waitFor(() => expect(screen.getByRole("button", { name: "Rename Mia" })).toBeInTheDocument());
    expect(ipc.renameSpeaker).toHaveBeenCalledWith("past-2", "them:S2", "Mia");
    expect(onSpeakerRenamed).toHaveBeenCalledWith("them:S2", "Mia");
  });
});
