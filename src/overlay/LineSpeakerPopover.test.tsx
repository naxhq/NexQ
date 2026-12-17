import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TranscriptSegment } from "../lib/types";

const tauri = vi.hoisted(() => ({ emitted: [] as { event: string; payload: unknown }[] }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async () => () => {},
  emit: async (event: string, payload: unknown) => {
    tauri.emitted.push({ event, payload });
  },
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
const ipc = vi.hoisted(() => ({
  liveSpeakerNamed: vi.fn(async (..._a: unknown[]) => {}),
  setLinesByHand: vi.fn(async (..._a: unknown[]) => {}),
  setSpeakerJoined: vi.fn(async (..._a: unknown[]) => {}),
}));
vi.mock("../lib/ipc", () => ({
  liveSpeakerNamed: (...a: unknown[]) => ipc.liveSpeakerNamed(...a),
  setLinesByHand: (...a: unknown[]) => ipc.setLinesByHand(...a),
  setSpeakerJoined: (...a: unknown[]) => ipc.setSpeakerJoined(...a),
}));

import { TranscriptLine } from "./TranscriptLine";
import { useSpeakerStore } from "../stores/speakerStore";
import { useTranscriptStore } from "../stores/transcriptStore";

const online = (id: string, text: string, tag: string | undefined): TranscriptSegment => ({
  id, text, speaker: "Them", speaker_id: "them", ...(tag ? { speaker_tag: tag } : {}), timestamp_ms: 1000, is_final: true, confidence: 1,
});
const speakers = () => useSpeakerStore.getState();
const transcript = () => useTranscriptStore.getState();

/** The transcript as the panel shows it: a line per stored segment. */
function Lines() {
  const segments = useTranscriptStore((s) => s.segments);
  return (
    <>
      {segments.map((s) => (
        <TranscriptLine key={s.id} segment={s} />
      ))}
    </>
  );
}

const labelOf = (name: string) => screen.getAllByRole("button", { name: new RegExp(`^${name}$`) })[0];

beforeEach(() => {
  transcript().clearSegments();
  speakers().reset();
  speakers().initForOnline();
  speakers().ensureRemoteSpeaker("S1");
  speakers().ensureRemoteSpeaker("S2");
  transcript().appendSegment(online("a", "We ship on Friday", "S1"));
  transcript().appendSegment(online("b", "Sounds good", "S1"));
  tauri.emitted.length = 0;
  ipc.liveSpeakerNamed.mockClear();
  ipc.setLinesByHand.mockClear();
  ipc.setSpeakerJoined.mockClear();
});
afterEach(cleanup);

describe("while it is open", () => {
  it("the live transcript is told to stop scrolling, and to go on when it closes; the backend hears the line is by hand", async () => {
    render(<Lines />);
    expect(transcript().speakerPopoverOpen).toBe(false);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    expect(transcript().speakerPopoverOpen).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    // The person has lines, so it asks what to move first.
    expect(transcript().speakerPopoverOpen).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Only this line" }));
    expect(transcript().speakerPopoverOpen).toBe(false);
    expect(ipc.setLinesByHand).toHaveBeenCalledWith(["a"], true);
  });
});

describe("the speaker label opens a popover", () => {
  it("lists the other people, the name box starts on the current name, selected", async () => {
    render(<Lines />);
    await userEvent.click(labelOf("Speaker 1"));
    const box = screen.getByRole("dialog", { name: "Change speaker" });
    expect(within(box).getByText("Move to:")).toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Speaker 2" })).toBeInTheDocument();
    expect(within(box).queryByRole("button", { name: "Speaker 1" })).toBeNull();
    const input = within(box).getByRole("textbox", { name: "Name" }) as HTMLInputElement;
    expect(input.value).toBe("Speaker 1");
    expect(input).toHaveFocus();
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("Speaker 1".length);
    expect(within(box).queryByRole("button", { name: /^Undo/ })).toBeNull();
  });

  it("a click on a person asks first, nothing moves until the answer; Only this line moves just this line, and closes", async () => {
    render(<Lines />);
    const first = screen.getAllByRole("button", { name: "Speaker 1" })[0];
    await userEvent.click(first);
    await userEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S1", "S1"]);
    await userEvent.click(screen.getByRole("button", { name: "Only this line" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S2", "S1"]);
    expect(speakers().speakers["them:S1"].display_name).toBe("Speaker 1");
  });

  it("tells the other window", async () => {
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    await userEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Only this line" }));
    expect(tauri.emitted).toMatchObject([
      { event: "nexq:line_speaker_changed", payload: { ids: ["a"], to: { speaker_id: "them", speaker_tag: "S2" } } },
    ]);
  });

  it("Enter in the name box renames the person everywhere, as before", async () => {
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    await userEvent.keyboard("Erin{Enter}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(speakers().speakers["them:S1"].display_name).toBe("Erin");
    expect(screen.getAllByRole("button", { name: "Erin" })).toHaveLength(2);
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S1", "S1"]);
  });

  it("Rename everywhere says it changes all lines, and does the same", async () => {
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    expect(screen.getByText("Rename everywhere changes all lines of Speaker 1.")).toBeInTheDocument();
    await userEvent.keyboard("Erin");
    await userEvent.click(screen.getByRole("button", { name: "Rename everywhere" }));
    expect(speakers().speakers["them:S1"].display_name).toBe("Erin");
  });

  it("Only this line gives the typed name to this line, matching a person's name without case", async () => {
    speakers().renameSpeaker("them:S2", "Erin Kay");
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    await userEvent.keyboard("  erin KAY ");
    await userEvent.click(screen.getByRole("button", { name: "Only this line" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S2", "S1"]);
    expect(Object.keys(speakers().speakers).filter((k) => k.startsWith("them:"))).toEqual(["them:S1", "them:S2"]);
    expect(speakers().speakers["them:S1"].display_name).toBe("Speaker 1");
  });

  it("Only this line with a new name makes a new person for it", async () => {
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    await userEvent.keyboard("Dana");
    await userEvent.click(screen.getByRole("button", { name: "Only this line" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["X1", "S1"]);
    expect(speakers().speakers["them:X1"]).toMatchObject({ display_name: "Dana", source: "remote_tag" });
    expect(screen.getByRole("button", { name: "Dana" })).toBeInTheDocument();
    // The backend is not told a voice was named: it has none for this person.
    expect(ipc.liveSpeakerNamed).not.toHaveBeenCalled();
  });

  it("Undo shows only for a line moved by hand, names the person it goes back to, and puts them back", async () => {
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    await userEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Only this line" }));
    // The moved line now says Speaker 2.
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 2" })[0]);
    await userEvent.click(screen.getByRole("button", { name: "Undo (back to Speaker 1)" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S1", "S1"]);
    expect(screen.queryByRole("dialog")).toBeNull();
    // Not moved by hand: no Undo.
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[1]);
    expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
  });

  it("Escape and a click outside close it, Escape gives focus back to the label", async () => {
    render(
      <>
        <Lines />
        <p>elsewhere</p>
      </>,
    );
    const label = screen.getAllByRole("button", { name: "Speaker 1" })[0];
    await userEvent.click(label);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(label).toHaveFocus();
    await userEvent.click(label);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByText("elsewhere"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S1", "S1"]);
  });

  it("the right-click menu has Change speaker, which opens the same popover", async () => {
    render(<Lines />);
    await userEvent.pointer({ keys: "[MouseRight]", target: screen.getByText("We ship on Friday") });
    await userEvent.click(screen.getByRole("button", { name: /Change speaker/ }));
    expect(screen.getByRole("dialog", { name: "Change speaker" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Speaker 2" })).toBeInTheDocument();
  });
});

describe("moving all lines of a person", () => {
  const open = async () => {
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    await userEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
  };
  /** The same when the person picked also has lines of their own: the popover's button, not a line's label. */
  const open2 = async (from: string, to: string) => {
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: from })[0]);
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: to }));
  };

  it("picking a person turns the popover into the question, with the focus on it", async () => {
    await open();
    const box = screen.getByRole("dialog", { name: "Change speaker" });
    expect(within(box).getByText("Move to Speaker 2:")).toBeInTheDocument();
    expect(within(box).getByText(/^Move to /)).toHaveFocus();
    expect(within(box).getByRole("button", { name: "All lines of Speaker 1" })).toBeInTheDocument();
    expect(within(box).getByText("Includes what Speaker 1 says later. You can undo it.")).toBeInTheDocument();
    // Only one "Only this line": the question replaces the name box and its buttons.
    expect(within(box).getAllByRole("button", { name: "Only this line" })).toHaveLength(1);
    expect(within(box).queryByRole("textbox")).toBeNull();
  });

  it("Back returns to the list with the picked person focused; Escape closes", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("textbox", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Speaker 2" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S1", "S1"]);
  });

  it("the keyboard answers it: Tab to Only this line, Tab to All lines, Enter", async () => {
    await open();
    await userEvent.keyboard("{Tab}{Tab}{Enter}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S2", "S2"]);
  });

  it("All lines moves every line of the person, tells the backend, and hides the person", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "All lines of Speaker 1" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S2", "S2"]);
    expect(ipc.setLinesByHand).toHaveBeenCalledWith(["a", "b"], true);
    expect(ipc.setSpeakerJoined).toHaveBeenCalledWith("S1", "S2");
    expect(speakers().speakers["them:S1"].joined_into).toBe("them:S2");
    expect(speakers().getRemoteSpeakers().map((s) => s.id)).toEqual(["them:S2"]);
    expect(tauri.emitted).toMatchObject([{ event: "nexq:line_speaker_changed", payload: { join: { from: { speaker_tag: "S1" }, to: { speaker_tag: "S2" } } } }]);
  });

  it("a line shown through the move offers Undo for all lines, which brings every line and the person back", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "All lines of Speaker 1" }));
    // A later line of Speaker 1 goes to Speaker 2 too.
    act(() => transcript().updateInterimSegment(online("c", "Later", "S1")));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S2", "S2", "S2"]);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 2" })[0]);
    expect(screen.queryByRole("button", { name: /^Undo \(/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Undo for all lines (back to Speaker 1)" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S1", "S1", "S1"]);
    expect(speakers().speakers["them:S1"].joined_into).toBeUndefined();
    expect(ipc.setSpeakerJoined).toHaveBeenLastCalledWith("S1", null);
    expect(ipc.setLinesByHand).toHaveBeenLastCalledWith(["a", "b", "c"], false);
  });

  it("a line with its own correction keeps the one-line Undo", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "All lines of Speaker 1" }));
    speakers().ensureRemoteSpeaker("S3");
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 2" })[0]);
    await userEvent.click(screen.getByRole("button", { name: "Speaker 3" }));
    await userEvent.click(screen.getByRole("button", { name: "Only this line" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S3", "S2"]);
    await userEvent.click(screen.getByRole("button", { name: "Speaker 3" }));
    expect(screen.queryByRole("button", { name: /^Undo for all/ })).toBeNull();
    // Undo puts the line back where the join sends it, not on the person hidden by it.
    await userEvent.click(screen.getByRole("button", { name: "Undo (back to Speaker 2)" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S2", "S2"]);
  });

  it("Undo for all lines is also on the own lines of the person the others went to", async () => {
    act(() => transcript().updateInterimSegment(online("own", "My own line", "S2")));
    await open2("Speaker 1", "Speaker 2");
    await userEvent.click(screen.getByRole("button", { name: "All lines of Speaker 1" }));
    const labels = screen.getAllByRole("button", { name: "Speaker 2" });
    await userEvent.click(labels[labels.length - 1]);
    await userEvent.click(screen.getByRole("button", { name: "Undo for all lines (back to Speaker 1)" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S1", "S1", "S2"]);
  });

  it("all lines of a person made by hand can be moved and brought back to that person", async () => {
    speakers().ensureRemoteSpeaker("S2");
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    await userEvent.keyboard("Dana");
    await userEvent.click(screen.getByRole("button", { name: "Only this line" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["X1", "S1"]);
    await userEvent.click(screen.getByRole("button", { name: "Dana" }));
    await userEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    await userEvent.click(screen.getByRole("button", { name: "All lines of Dana" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S2", "S1"]);
    await userEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    // Both are true for this line: it was given to Dana by hand, and all of Dana's lines were moved.
    expect(screen.getByRole("button", { name: "Undo (back to Speaker 1)" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo for all lines (back to Dana)" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["X1", "S1"]);
    expect(speakers().speakers["them:X1"].joined_into).toBeUndefined();
  });

  it("a name that is already in the meeting: Rename everywhere moves all lines there, and the note says so as you type", async () => {
    speakers().renameSpeaker("them:S2", "Erin Kay");
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    expect(screen.getByText("Rename everywhere changes all lines of Speaker 1.")).toBeInTheDocument();
    await userEvent.keyboard("erin kay");
    expect(screen.getByText("Erin Kay is already in this meeting. All lines of Speaker 1 move to Erin Kay.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Rename everywhere" }));
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S2", "S2"]);
    expect(speakers().speakers["them:S1"]).toMatchObject({ display_name: "Speaker 1", joined_into: "them:S2" });
    expect(ipc.setSpeakerJoined).toHaveBeenCalledWith("S1", "S2");
    expect(Object.values(speakers().speakers).filter((s) => !s.joined_into && s.display_name === "Erin Kay")).toHaveLength(1);
  });

  it("a name nobody has still just renames the person", async () => {
    render(<Lines />);
    await userEvent.click(screen.getAllByRole("button", { name: "Speaker 1" })[0]);
    await userEvent.keyboard("Dana");
    expect(screen.queryByText(/is already in this meeting/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Rename everywhere" }));
    expect(speakers().speakers["them:S1"].display_name).toBe("Dana");
    expect(speakers().speakers["them:S1"].joined_into).toBeUndefined();
  });
});

describe("lines that are not about another person", () => {
  it("an untagged line of the other side can be given to a person, but not renamed everywhere", async () => {
    transcript().clearSegments();
    transcript().appendSegment(online("u", "Hello there", undefined));
    render(<Lines />);
    await userEvent.click(screen.getByRole("button", { name: "Them" }));
    const box = screen.getByRole("dialog");
    expect(within(box).queryByRole("button", { name: "Rename everywhere" })).toBeNull();
    await userEvent.click(within(box).getByRole("button", { name: "Speaker 2" }));
    expect(transcript().segments[0].speaker_tag).toBe("S2");
  });

  it.each([
    ["you", "User" as const, "You"],
    ["room", "Them" as const, "Room"],
  ])("a %s line has no popover", async (id, speaker, shown) => {
    transcript().clearSegments();
    // The speakers a meeting starts with: online "you" and "them", and a room's "room".
    speakers().initForOnline();
    useSpeakerStore.setState((s) => ({ speakers: { ...s.speakers, room: { id: "room", display_name: "Room", source: "room", stats: { segment_count: 0, word_count: 0, talk_time_ms: 0, last_spoke_ms: 0 } } } }));
    transcript().appendSegment({ id: "x", text: "hi", speaker, speaker_id: id, timestamp_ms: 1, is_final: true, confidence: 1 });
    render(<Lines />);
    expect(screen.queryByRole("button", { name: shown })).toBeNull();
    expect(screen.getByText(shown)).toBeInTheDocument();
  });

  it("an in-person speaker is changed with the person's id and tag", async () => {
    transcript().clearSegments();
    speakers().reset();
    speakers().addSpeaker("speaker_0");
    speakers().addSpeaker("speaker_1");
    transcript().appendSegment({ id: "r", text: "Budget", speaker: "Them", speaker_id: "speaker_0", speaker_tag: "S1", timestamp_ms: 1, is_final: true, confidence: 1 });
    render(<Lines />);
    await userEvent.click(screen.getByRole("button", { name: "Speaker 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Speaker 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Only this line" }));
    expect(transcript().segments[0]).toMatchObject({ speaker_id: "speaker_1", speaker_tag: "S2" });
  });
});
