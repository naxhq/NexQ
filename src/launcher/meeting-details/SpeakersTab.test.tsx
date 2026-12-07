import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
}));

const ipc = vi.hoisted(() => ({
  renameSpeaker: vi.fn(),
  resolvePersonForName: vi.fn(),
  renameSpeakerAs: vi.fn(),
  getMeetingPeople: vi.fn(),
  confirmSpeakerSuggestion: vi.fn(),
  rejectSpeakerSuggestion: vi.fn(),
  getRecognizeInfo: vi.fn(),
  startRecognizePeople: vi.fn(),
  found: undefined as ((found: unknown) => void) | undefined,
  updated: undefined as ((e: { meeting_id?: string }) => void) | undefined,
}));
vi.mock("../../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/ipc")>()),
  renameSpeaker: (...args: unknown[]) => ipc.renameSpeaker(...args),
  resolvePersonForName: (...args: unknown[]) => ipc.resolvePersonForName(...args),
  renameSpeakerAs: (...args: unknown[]) => ipc.renameSpeakerAs(...args),
  getMeetingPeople: (...args: unknown[]) => ipc.getMeetingPeople(...args),
  confirmSpeakerSuggestion: (...args: unknown[]) => ipc.confirmSpeakerSuggestion(...args),
  rejectSpeakerSuggestion: (...args: unknown[]) => ipc.rejectSpeakerSuggestion(...args),
  getRecognizeInfo: (...args: unknown[]) => ipc.getRecognizeInfo(...args),
  startRecognizePeople: (...args: unknown[]) => ipc.startRecognizePeople(...args),
}));
vi.mock("../../lib/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/events")>()),
  onSpeakersFound: (fn: (found: unknown) => void) => {
    ipc.found = fn;
    return Promise.resolve(() => {});
  },
  onMeetingSpeakersUpdated: (fn: (e: { meeting_id?: string }) => void) => {
    ipc.updated = fn;
    return Promise.resolve(() => {});
  },
}));

import i18n from "../../i18n";
import { SpeakersTab } from "./SpeakersTab";
import { useToastStore } from "../../stores/toastStore";
import { useJobStore } from "../../stores/jobStore";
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
  // Speaker memory is off unless a test turns it on: nothing to resolve, nobody known.
  ipc.resolvePersonForName.mockReset().mockRejectedValue(new Error("off"));
  ipc.renameSpeakerAs.mockReset().mockResolvedValue({ person_id: "p1", created: false, needs_choice: false });
  ipc.getMeetingPeople.mockReset().mockResolvedValue([]);
  ipc.confirmSpeakerSuggestion.mockReset().mockResolvedValue(undefined);
  ipc.rejectSpeakerSuggestion.mockReset().mockResolvedValue(undefined);
  ipc.getRecognizeInfo.mockReset().mockResolvedValue({ available: true, reason: null, mode: "recognize", running_job: null });
  ipc.startRecognizePeople.mockReset().mockResolvedValue({ id: "j1", kind: "speakers", meeting_id: "past-1", status: "queued", progress: 0, recognize: true });
  ipc.found = undefined;
  ipc.updated = undefined;
  useJobStore.setState({ jobs: {}, loaded: true });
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

// ── Speaker memory: people, "John?" and "Same Jack as in ...?" ──────────────────────────────

const jack = (over: Record<string, unknown> = {}) => ({
  person_id: "p-jack",
  name: "Jack",
  color: "#22c55e",
  similarity: 0.7,
  last_meeting_title: "Weekly sync",
  last_meeting_date: "2026-03-04T10:00:00Z",
  meetings: 2,
  ...over,
});

describe("SpeakersTab speaker memory", () => {
  it("a rename with speaker memory off is the plain rename (and asks nothing)", async () => {
    ipc.renameSpeaker.mockResolvedValue(undefined);
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Erin");
    await waitFor(() => expect(ipc.renameSpeaker).toHaveBeenCalledWith("past-1", "0", "Erin"));
    expect(ipc.renameSpeakerAs).not.toHaveBeenCalled();
    expect(screen.queryByTestId("person-prompt")).toBeNull();
  });

  it("a name nobody has is saved at once, then asks 'Remember Erin's voice?' and learns nothing yet", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, can_learn: true, candidates: [], auto_link: null });
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Erin");
    await waitFor(() => expect(ipc.renameSpeakerAs).toHaveBeenCalledWith("past-1", "0", "Erin", { kind: "skip" }));
    const prompt = await screen.findByTestId("learn-prompt-remember");
    expect(within(prompt).getByText("Remember Erin's voice?")).toBeInTheDocument();
    expect(ipc.renameSpeakerAs).toHaveBeenCalledTimes(1);
    expect(ipc.renameSpeaker).not.toHaveBeenCalled();
    expect(screen.queryByTestId("person-prompt")).toBeNull();
  });

  it("Remember makes the person and links the speaker", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, can_learn: true, candidates: [], auto_link: null });
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Erin");
    await userEvent.click(within(await screen.findByTestId("learn-prompt-remember")).getByRole("button", { name: "Remember" }));
    await waitFor(() => expect(ipc.renameSpeakerAs).toHaveBeenLastCalledWith("past-1", "0", "Erin", { kind: "new" }));
    await waitFor(() => expect(screen.queryByTestId("learn-prompt-remember")).toBeNull());
  });

  it("Not now keeps the name and learns nothing", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, can_learn: true, candidates: [], auto_link: null });
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Erin");
    await userEvent.click(within(await screen.findByTestId("learn-prompt-remember")).getByRole("button", { name: "Not now" }));
    expect(screen.queryByTestId("learn-prompt-remember")).toBeNull();
    expect(ipc.renameSpeakerAs).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Rename Erin" })).toBeInTheDocument();
  });

  it("the name of a person NexQ knows asks 'Update Jack's voice with this meeting?' and Update adds the voice", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, can_learn: true, candidates: [jack()], auto_link: "p-jack" });
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Jack");
    const prompt = await screen.findByTestId("learn-prompt-update");
    expect(within(prompt).getByText("Update Jack's voice with this meeting?")).toBeInTheDocument();
    expect(ipc.renameSpeakerAs).toHaveBeenCalledWith("past-1", "0", "Jack", { kind: "skip" });
    await userEvent.click(within(prompt).getByRole("button", { name: "Update" }));
    await waitFor(() => expect(ipc.renameSpeakerAs).toHaveBeenLastCalledWith("past-1", "0", "Jack", { kind: "person", person_id: "p-jack" }));
  });

  it("a speaker with no voice in this meeting offers 'Find this voice', which runs Recognize people and then asks again", async () => {
    ipc.resolvePersonForName.mockResolvedValueOnce({ enabled: true, has_print: false, can_learn: true, candidates: [], auto_link: null });
    ipc.renameSpeaker.mockResolvedValue(undefined);
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Erin");
    const prompt = await screen.findByTestId("learn-prompt-find");
    expect(within(prompt).getByText("NexQ has no voice for this speaker in this meeting yet.")).toBeInTheDocument();
    await waitFor(() => expect(ipc.getRecognizeInfo).toHaveBeenCalledWith("past-1"));
    await userEvent.click(within(prompt).getByRole("button", { name: "Find this voice" }));
    expect(ipc.startRecognizePeople).toHaveBeenCalledWith("past-1");
    await screen.findByTestId("learn-prompt-progress");
    // The job ended and the speaker now has a voice: the question changes.
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, can_learn: true, candidates: [], auto_link: null });
    await waitFor(() => expect(ipc.found).toBeDefined());
    await act(async () => ipc.found?.({ meeting_id: "past-1", recognize: true, kind: "voices", recognized: 0, suggested: 0 }));
    expect(await screen.findByTestId("learn-prompt-remember")).toBeInTheDocument();
  });

  it("asks nothing more when Recognize people already learned the speaker it was looking for", async () => {
    ipc.resolvePersonForName.mockResolvedValueOnce({ enabled: true, has_print: false, can_learn: true, candidates: [], auto_link: null });
    ipc.renameSpeaker.mockResolvedValue(undefined);
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Erin");
    await userEvent.click(within(await screen.findByTestId("learn-prompt-find")).getByRole("button", { name: "Find this voice" }));
    await screen.findByTestId("learn-prompt-progress");
    // The run made Erin a person and linked this speaker to her: "Update Erin's voice?" would be asked about what was just learned.
    ipc.getMeetingPeople.mockResolvedValue([{ speaker_id: "0", person: { id: "p9", name: "Erin", color: "#fff", is_self: false }, suggested: null, match_score: null, pending: [] }]);
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, can_learn: true, candidates: [], auto_link: "p9" });
    await waitFor(() => expect(ipc.found).toBeDefined());
    await act(async () => ipc.found?.({ meeting_id: "past-1", recognize: true, kind: "voices", recognized: 0, suggested: 0 }));
    await waitFor(() => expect(screen.queryByTestId("learn-prompt-find")).toBeNull());
    expect(screen.queryByTestId("learn-prompt-update")).toBeNull();
    expect(screen.queryByTestId("learn-prompt-remember")).toBeNull();
  });

  it("a 'Find this voice' nobody waits on follows a run started elsewhere: it changes when the voice is found", async () => {
    ipc.resolvePersonForName.mockResolvedValueOnce({ enabled: true, has_print: false, can_learn: true, candidates: [], auto_link: null });
    ipc.renameSpeaker.mockResolvedValue(undefined);
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Erin");
    await screen.findByTestId("learn-prompt-find");
    // The run was started from the panel above (not from this question), and it ends with a voice but no link.
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, can_learn: true, candidates: [], auto_link: null });
    await waitFor(() => expect(ipc.found).toBeDefined());
    await act(async () => ipc.found?.({ meeting_id: "past-1", recognize: true, kind: "voices", recognized: 0, suggested: 0 }));
    expect(await screen.findByTestId("learn-prompt-remember")).toBeInTheDocument();
    expect(screen.queryByTestId("learn-prompt-find")).toBeNull();
  });

  it("reads the people again when a run of this meeting ends and when it is undone", async () => {
    render(<SpeakersTab meeting={meeting} />);
    await waitFor(() => expect(ipc.getMeetingPeople).toHaveBeenCalled());
    await waitFor(() => expect(ipc.found).toBeDefined());
    await waitFor(() => expect(ipc.updated).toBeDefined());
    const calls = () => ipc.getMeetingPeople.mock.calls.length;
    const loaded = calls();
    await act(async () => ipc.found?.({ meeting_id: "other", recognize: true, kind: "voices" }));
    expect(calls()).toBe(loaded);
    await act(async () => ipc.found?.({ meeting_id: "past-1", recognize: true, kind: "voices" }));
    await waitFor(() => expect(calls()).toBe(loaded + 1));
    // Undo tells every window that the meeting's speakers changed.
    await act(async () => ipc.updated?.({ meeting_id: "past-1" }));
    await waitFor(() => expect(calls()).toBe(loaded + 2));
    await act(async () => ipc.updated?.({ meeting_id: "other" }));
    expect(calls()).toBe(loaded + 2);
  });

  it("says so when the voice still cannot be found, and the button is off when Recognize people cannot run", async () => {
    ipc.getRecognizeInfo.mockResolvedValue({ available: false, reason: "This meeting has no recording, so its speakers can not be found.", reason_code: "speakers.noRecording", mode: "recognize", running_job: null });
    ipc.resolvePersonForName.mockResolvedValueOnce({ enabled: true, has_print: false, can_learn: true, candidates: [], auto_link: null });
    ipc.renameSpeaker.mockResolvedValue(undefined);
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Erin");
    const prompt = await screen.findByTestId("learn-prompt-find");
    await waitFor(() => expect(within(prompt).getByRole("button", { name: "Find this voice" })).toHaveAttribute("aria-disabled", "true"));
    await userEvent.click(within(prompt).getByRole("button", { name: "Find this voice" }));
    expect(ipc.startRecognizePeople).not.toHaveBeenCalled();
  });

  it("a placeholder name or You asks nothing and is the plain rename", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: false, can_learn: false, candidates: [], auto_link: null });
    ipc.renameSpeaker.mockResolvedValue(undefined);
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Speaker 4");
    await waitFor(() => expect(ipc.renameSpeaker).toHaveBeenCalledWith("past-1", "0", "Speaker 4"));
    expect(screen.queryByTestId("learn-prompt-find")).toBeNull();
    expect(ipc.renameSpeakerAs).not.toHaveBeenCalled();
  });

  it("with speaker memory off nothing is asked, even for a speaker with a voice", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: false, has_print: false, can_learn: false, candidates: [], auto_link: null });
    ipc.renameSpeaker.mockResolvedValue(undefined);
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Erin");
    await waitFor(() => expect(ipc.renameSpeaker).toHaveBeenCalledWith("past-1", "0", "Erin"));
    expect(ipc.renameSpeakerAs).not.toHaveBeenCalled();
    expect(ipc.getRecognizeInfo).not.toHaveBeenCalled();
    expect(screen.queryByTestId("learn-prompt-remember")).toBeNull();
    expect(screen.queryByTestId("learn-prompt-find")).toBeNull();
  });

  it("a name one person has asks 'Same Jack as in Weekly sync?' before saving anything", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, candidates: [jack()], auto_link: null });
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Jack");
    const prompt = await screen.findByTestId("person-prompt");
    expect(within(prompt).getByText("Same Jack as in Weekly sync?")).toBeInTheDocument();
    expect(ipc.renameSpeaker).not.toHaveBeenCalled();
    expect(ipc.renameSpeakerAs).not.toHaveBeenCalled();
  });

  it("choosing the person links the speaker to them", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, candidates: [jack()], auto_link: null });
    const onSpeakerRenamed = vi.fn();
    render(<SpeakersTab meeting={meeting} onSpeakerRenamed={onSpeakerRenamed} />);
    await renameTo("Jack");
    await userEvent.click(within(await screen.findByTestId("person-prompt")).getByRole("button", { name: /Jack/ }));
    await waitFor(() => expect(ipc.renameSpeakerAs).toHaveBeenCalledWith("past-1", "0", "Jack", { kind: "person", person_id: "p-jack" }));
    expect(onSpeakerRenamed).toHaveBeenCalledWith("0", "Jack");
    await waitFor(() => expect(screen.queryByTestId("person-prompt")).toBeNull());
  });

  it("'New person' makes a different Jack", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, candidates: [jack()], auto_link: null });
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Jack");
    await userEvent.click(within(await screen.findByTestId("person-prompt")).getByRole("button", { name: "New person" }));
    await waitFor(() => expect(ipc.renameSpeakerAs).toHaveBeenCalledWith("past-1", "0", "Jack", { kind: "new" }));
  });

  it("closing the question cancels the rename", async () => {
    ipc.resolvePersonForName.mockResolvedValue({ enabled: true, has_print: true, candidates: [jack()], auto_link: null });
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Jack");
    await userEvent.click(within(await screen.findByTestId("person-prompt")).getByRole("button", { name: "Cancel the rename" }));
    expect(screen.queryByTestId("person-prompt")).toBeNull();
    expect(ipc.renameSpeaker).not.toHaveBeenCalled();
    expect(ipc.renameSpeakerAs).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Rename Speaker 1" })).toBeInTheDocument();
  });

  it("two people with the name ask 'Which Jack?' with a button for each", async () => {
    ipc.resolvePersonForName.mockResolvedValue({
      enabled: true,
      has_print: true,
      candidates: [jack(), jack({ person_id: "p-jack2", color: "#a855f7", last_meeting_title: "Planning" })],
      auto_link: null,
    });
    render(<SpeakersTab meeting={meeting} />);
    await renameTo("Jack");
    const prompt = await screen.findByTestId("person-prompt");
    expect(within(prompt).getByText("Which Jack?")).toBeInTheDocument();
    expect(within(prompt).getAllByRole("button", { name: /^Jack/ })).toHaveLength(2);
  });

  it("a name the overlay saved that several people share asks which one, once the meeting is open", async () => {
    ipc.getMeetingPeople.mockResolvedValue([{ speaker_id: "0", person: null, suggested: null, match_score: null, pending: [jack(), jack({ person_id: "p2" })] }]);
    render(<SpeakersTab meeting={meeting} />);
    expect(await screen.findByText("Which Speaker 1?")).toBeInTheDocument();
  });

  it("shows 'John?' with yes and no; yes links and names the speaker", async () => {
    ipc.getMeetingPeople.mockResolvedValue([
      { speaker_id: "0", person: null, suggested: { id: "p-john", name: "John", color: "#f59e0b" }, match_score: 0.62, pending: [] },
    ]);
    const onSpeakerRenamed = vi.fn();
    render(<SpeakersTab meeting={meeting} onSpeakerRenamed={onSpeakerRenamed} />);
    expect(await screen.findByText("John?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Yes, it's John" }));
    await waitFor(() => expect(ipc.confirmSpeakerSuggestion).toHaveBeenCalledWith("past-1", "0"));
    expect(onSpeakerRenamed).toHaveBeenCalledWith("0", "John");
  });

  it("no on 'John?' teaches that this is not John and keeps the name", async () => {
    let rejected = false;
    ipc.rejectSpeakerSuggestion.mockImplementation(async () => {
      rejected = true;
    });
    ipc.getMeetingPeople.mockImplementation(async () =>
      rejected ? [] : [{ speaker_id: "0", person: null, suggested: { id: "p-john", name: "John", color: "#f59e0b" }, match_score: 0.62, pending: [] }],
    );
    render(<SpeakersTab meeting={meeting} />);
    await userEvent.click(await screen.findByRole("button", { name: "No, it's not John" }));
    await waitFor(() => expect(ipc.rejectSpeakerSuggestion).toHaveBeenCalledWith("past-1", "0"));
    await waitFor(() => expect(screen.queryByText("John?")).toBeNull());
    expect(screen.getByRole("button", { name: "Rename Speaker 1" })).toBeInTheDocument();
  });

  it("a recognized speaker uses the person's color and says how it was named", async () => {
    ipc.getMeetingPeople.mockResolvedValue([
      { speaker_id: "0", person: { id: "p-john", name: "John", color: "#f59e0b" }, suggested: null, match_score: 0.81, pending: [] },
    ]);
    const { container } = render(<SpeakersTab meeting={meeting} />);
    await screen.findByTestId("speaker-recognized");
    const dots = Array.from(container.querySelectorAll<HTMLElement>("div.rounded-full")).map((d) => d.style.backgroundColor);
    expect(dots).toContain("rgb(245, 158, 11)");
  });

  it("nothing is asked or fetched while the demo plays", async () => {
    render(<SpeakersTab meeting={meeting} persist={false} />);
    await renameTo("Jack");
    await waitFor(() => expect(screen.getByRole("button", { name: "Rename Jack" })).toBeInTheDocument());
    expect(ipc.resolvePersonForName).not.toHaveBeenCalled();
    expect(ipc.getMeetingPeople).not.toHaveBeenCalled();
  });
});
