import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LineSpeakerChangedEvent, TranscriptSegment } from "./types";

const events = vi.hoisted(() => ({ emitted: [] as unknown[] }));
vi.mock("./events", () => ({
  emitLineSpeakerChanged: async (e: unknown) => {
    events.emitted.push(e);
  },
  onLineSpeakerChanged: async () => () => {},
}));

const ipc = vi.hoisted(() => ({ setLinesByHand: vi.fn(async (_ids: string[], _byHand: boolean) => {}) }));
vi.mock("./ipc", () => ipc);

import { useTranscriptStore } from "../stores/transcriptStore";
import { useSpeakerStore } from "../stores/speakerStore";
import { countedWords } from "./countedWords";
import { markSegmentSaved, resetSavedSegments, segmentForSave, segmentsToSave } from "./transcriptPersistence";
import { processSpeaker } from "../hooks/useTranscript";
import { assistSegments } from "./assistSegments";
import {
  applyLineSpeakerEvent,
  findPersonByName,
  giveLinesToPerson,
  lineKindOf,
  movedIds,
  newManualPerson,
  peopleForKind,
  speakersToSave,
  undoLinesSpeaker,
} from "./lineSpeaker";

const online = (id: string, text: string, tag: string | undefined, is_final = true): TranscriptSegment => ({
  id, text, speaker: "Them", speaker_id: "them", ...(tag ? { speaker_tag: tag } : {}), timestamp_ms: 1000, is_final, confidence: 1,
});
const room = (id: string, text: string, who: string, tag: string): TranscriptSegment => ({
  id, text, speaker: "Them", speaker_id: who, speaker_tag: tag, timestamp_ms: 1000, is_final: true, confidence: 1,
});
const transcript = () => useTranscriptStore.getState();
const speakers = () => useSpeakerStore.getState();
const line = (id: string) => transcript().segments.find((s) => s.id === id)!;

beforeEach(() => {
  transcript().clearSegments();
  speakers().reset();
  speakers().initForOnline();
  speakers().ensureRemoteSpeaker("S1");
  speakers().ensureRemoteSpeaker("S2");
  countedWords.clear();
  resetSavedSegments();
  events.emitted.length = 0;
  ipc.setLinesByHand.mockClear();
  ipc.setLinesByHand.mockImplementation(async () => {});
});

describe("telling the backend which lines are by hand", () => {
  it("true when lines are given to a person, false on undo and when a line is given back its detected person", () => {
    transcript().appendSegment(online("a", "one", "S1"));
    transcript().appendSegment(online("b", "two", "S1"));
    giveLinesToPerson(["a", "b"], { speaker_id: "them", speaker_tag: "S2" });
    expect(ipc.setLinesByHand.mock.calls).toEqual([[["a", "b"], true]]);
    ipc.setLinesByHand.mockClear();
    undoLinesSpeaker(["a"]);
    expect(ipc.setLinesByHand.mock.calls).toEqual([[["a"], false]]);
    ipc.setLinesByHand.mockClear();
    giveLinesToPerson(["b"], { speaker_id: "them", speaker_tag: "S1" });
    expect(ipc.setLinesByHand.mock.calls).toEqual([[["b"], false]]);
  });

  it("a line that has not arrived yet counts as by hand", () => {
    giveLinesToPerson(["later"], { speaker_id: "them", speaker_tag: "S2" });
    expect(ipc.setLinesByHand.mock.calls).toEqual([[["later"], true]]);
  });

  it("does not call for lines undo has nothing to take back, nor for the other window's event", () => {
    transcript().appendSegment(online("a", "one", "S1"));
    undoLinesSpeaker(["a"]);
    applyLineSpeakerEvent({ origin: "other-window", ids: ["a"], to: { speaker_id: "them", speaker_tag: "S2" } });
    applyLineSpeakerEvent({ origin: "other-window", ids: ["a"], to: null });
    expect(ipc.setLinesByHand).not.toHaveBeenCalled();
  });

  it("a failing call changes nothing here", async () => {
    ipc.setLinesByHand.mockRejectedValue(new Error("not there"));
    transcript().appendSegment(online("a", "one", "S1"));
    expect(() => giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S2" })).not.toThrow();
    await Promise.resolve();
    expect(line("a").speaker_tag).toBe("S2");
  });
});

describe("a line given to another person (online)", () => {
  it("moves only that line, to the person's id and tag", () => {
    transcript().appendSegment(online("a", "one", "S1"));
    transcript().appendSegment(online("b", "two", "S1"));
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S2" });
    expect(line("a").speaker_tag).toBe("S2");
    expect(line("b").speaker_tag).toBe("S1");
  });

  it("survives the line growing: a longer final under the same id keeps the person", () => {
    transcript().appendSegment(online("a", "We ship", "S1"));
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S2" });
    transcript().updateInterimSegment(online("a", "We ship on Friday", "S1"));
    expect(line("a").text).toBe("We ship on Friday");
    expect(line("a").speaker_tag).toBe("S2");
    // An interim extending the final changes nothing about the person either.
    transcript().updateInterimSegment(online("a", "We ship on Friday, ok", "S1", false));
    expect(line("a").speaker_tag).toBe("S2");
    expect(line("a").pending_text).toBe("We ship on Friday, ok");
  });

  it("applies to a line that has not arrived yet", () => {
    giveLinesToPerson(["later"], { speaker_id: "them", speaker_tag: "S2" });
    transcript().appendSegment(online("later", "hi", "S1"));
    expect(line("later").speaker_tag).toBe("S2");
  });

  it("undo puts the detected speaker back, even when the detector changed its mind meanwhile", () => {
    transcript().appendSegment(online("a", "We ship", "S1"));
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S2" });
    expect(movedIds(["a", "b"])).toEqual(["a"]);
    transcript().updateInterimSegment(online("a", "We ship on Friday", "S3"));
    undoLinesSpeaker(["a"]);
    expect(line("a").speaker_tag).toBe("S3");
    expect(movedIds(["a"])).toEqual([]);
  });

  it("giving a line back its detected person removes the correction", () => {
    transcript().appendSegment(online("a", "hi", "S1"));
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S2" });
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S1" });
    expect(movedIds(["a"])).toEqual([]);
    expect(line("a").speaker_tag).toBe("S1");
  });

  it("is cleared with the transcript", () => {
    transcript().appendSegment(online("a", "hi", "S1"));
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S2" });
    transcript().clearSegments();
    transcript().appendSegment(online("a", "hi", "S1"));
    expect(line("a").speaker_tag).toBe("S1");
  });

  it("gives an untagged line of the other side a person (the tag is added), and undo takes it away", () => {
    transcript().appendSegment(online("a", "hi", undefined));
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S2" });
    expect(line("a").speaker_tag).toBe("S2");
    undoLinesSpeaker(["a"]);
    expect("speaker_tag" in line("a")).toBe(false);
  });

  it("changes every line of a bubble given to it", () => {
    transcript().appendSegment(online("a", "one", "S1"));
    transcript().appendSegment(online("b", "two", "S1"));
    giveLinesToPerson(["a", "b"], { speaker_id: "them", speaker_tag: "S2" });
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S2", "S2"]);
    undoLinesSpeaker(["a"]);
    expect(transcript().segments.map((s) => s.speaker_tag)).toEqual(["S1", "S2"]);
  });
});

describe("what gets saved", () => {
  it("is the corrected speaker, and a line saved before is saved again, once", () => {
    transcript().appendSegment(online("a", "We ship", "S1"));
    const first = segmentsToSave(transcript().segments, 0);
    first.toSave.forEach(markSegmentSaved);
    expect(first.toSave).toHaveLength(1);
    expect(segmentsToSave(transcript().segments, 1).toSave).toHaveLength(0);

    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S2" });
    const again = segmentsToSave(transcript().segments, 1);
    expect(again.toSave).toHaveLength(1);
    const sent = JSON.parse(segmentForSave(again.toSave[0]));
    expect(sent).toMatchObject({ id: "a", speaker_id: "them", speaker_tag: "S2" });
    again.toSave.forEach(markSegmentSaved);
    expect(segmentsToSave(transcript().segments, 1).toSave).toHaveLength(0);
  });

  it("an in-person correction (speaker id) is saved again too, and nothing frontend-only is sent", () => {
    speakers().reset();
    speakers().addSpeaker("speaker_0");
    speakers().addSpeaker("speaker_1");
    transcript().appendSegment(room("a", "Budget", "speaker_0", "S1"));
    segmentsToSave(transcript().segments, 0).toSave.forEach(markSegmentSaved);
    giveLinesToPerson(["a"], { speaker_id: "speaker_1", speaker_tag: "S2" });
    const { toSave } = segmentsToSave(transcript().segments, 1);
    expect(toSave).toHaveLength(1);
    const sent = JSON.parse(segmentForSave(toSave[0]));
    expect(sent.speaker_id).toBe("speaker_1");
    expect(sent.speaker_tag).toBe("S2");
    expect(Object.keys(sent).sort()).toEqual(["confidence", "id", "is_final", "speaker", "speaker_id", "speaker_tag", "text", "timestamp_ms"]);
  });

  it("a person nobody has a line of is not saved with the meeting", () => {
    transcript().appendSegment(online("a", "hi", "S1"));
    const made = newManualPerson("remote", "Dana");
    giveLinesToPerson(["a"], made.to, made.person);
    const all = [...speakers().getRemoteSpeakers()];
    expect(speakersToSave(all, transcript().segments).map((s) => s.id)).toContain("them:X1");
    undoLinesSpeaker(["a"]);
    expect(speakersToSave(all, transcript().segments).map((s) => s.id)).not.toContain("them:X1");
    expect(speakersToSave(all, transcript().segments).map((s) => s.id)).toContain("them:S1");
  });
});

describe("a typed name", () => {
  const shown = (p: { name: string }) => p.name;

  it("matches an existing person's shown name, ignoring case and edge spaces", () => {
    speakers().renameSpeaker("them:S2", "Erin Kay");
    const people = peopleForKind("remote", speakers().speakers, transcript().segments);
    expect(findPersonByName("  erin kay ", people, shown)?.key).toBe("them:S2");
    expect(findPersonByName("Erin", people, shown)).toBeNull();
    expect(findPersonByName("   ", people, shown)).toBeNull();
  });

  it("makes a new person with a tag no detector hands out, named as typed, with a colour of its own", () => {
    transcript().appendSegment(online("a", "hi", "S1"));
    const made = newManualPerson("remote", "Dana");
    expect(made.to).toEqual({ speaker_id: "them", speaker_tag: "X1" });
    expect(made.person).toMatchObject({ id: "them:X1", name: "Dana", source: "remote_tag" });
    expect(Object.values(speakers().speakers).map((s) => s.color)).not.toContain(made.person.color);
    giveLinesToPerson(["a"], made.to, made.person);
    expect(speakers().speakers["them:X1"]).toMatchObject({ display_name: "Dana", source: "remote_tag", typed: true });
    expect(speakers().getRemoteSpeakers().map((s) => s.id)).toContain("them:X1");
    // The next one is X2, never a reused tag.
    expect(newManualPerson("remote", "Sam").to.speaker_tag).toBe("X2");
    // The tag fails the S<digits> and speaker_<n> parses of the backend.
    expect(/^S\d+$/.test(made.to.speaker_tag!)).toBe(false);
  });

  it("an in-person new person gets its own id and the same tag", () => {
    const made = newManualPerson("person", "Dana");
    expect(made.to).toEqual({ speaker_id: "manual_X1", speaker_tag: "X1" });
    expect(/^speaker_\d+$/.test(made.to.speaker_id)).toBe(false);
    giveLinesToPerson(["a"], made.to, made.person);
    expect(speakers().getAllSpeakers().map((s) => s.id)).toContain("manual_X1");
    expect(speakers().pendingNaming).toBeNull();
  });
});

describe("kinds of line", () => {
  it("only the other people can be changed", () => {
    expect(lineKindOf({ speaker: "User", speaker_id: "you" })).toBeNull();
    expect(lineKindOf({ speaker: "Them", speaker_id: "__pending" })).toBeNull();
    expect(lineKindOf({ speaker: "Them", speaker_id: "room" })).toBeNull();
    expect(lineKindOf({ speaker: "Them", speaker_id: "them" })).toBe("remote");
    expect(lineKindOf({ speaker: "Them", speaker_id: "speaker_1" })).toBe("person");
  });

  it("lists the remote voices, or the diarized people, of the meeting", () => {
    expect(peopleForKind("remote", speakers().speakers, []).map((p) => p.key)).toEqual(["them:S1", "them:S2"]);
    speakers().addSpeaker("speaker_0");
    speakers().addSpeaker("speaker_1");
    const people = peopleForKind("person", speakers().speakers, []);
    expect(people.map((p) => [p.key, p.to.speaker_tag])).toEqual([["speaker_0", "S1"], ["speaker_1", "S2"]]);
  });
});

describe("speaker stats", () => {
  beforeEach(() => {
    speakers().reset();
    speakers().addSpeaker("speaker_0");
    speakers().addSpeaker("speaker_1");
  });

  it("moves the line's words and the line, once, and later growth counts for the new person", () => {
    processSpeaker(room("a", "one two three", "speaker_0", "S1"), true);
    expect(speakers().speakers["speaker_0"].stats).toMatchObject({ segment_count: 1, word_count: 3 });
    transcript().appendSegment(room("a", "one two three", "speaker_0", "S1"));
    giveLinesToPerson(["a"], { speaker_id: "speaker_1", speaker_tag: "S2" });
    expect(speakers().speakers["speaker_0"].stats).toMatchObject({ segment_count: 0, word_count: 0 });
    expect(speakers().speakers["speaker_1"].stats).toMatchObject({ segment_count: 1, word_count: 3 });
    // The line grows: the detector still says speaker_0, the words go to speaker_1.
    // The segment carries the detected pair (the store applies the correction); only the stats follow the person.
    const grown = processSpeaker(room("a", "one two three four five", "speaker_0", "S1"), true)!;
    expect(grown).toMatchObject({ speaker_id: "speaker_0", speaker_tag: "S1" });
    expect(speakers().speakers["speaker_1"].stats).toMatchObject({ segment_count: 1, word_count: 5 });
    expect(speakers().speakers["speaker_0"].stats).toMatchObject({ segment_count: 0, word_count: 0 });
    // Undo moves them back.
    undoLinesSpeaker(["a"]);
    expect(speakers().speakers["speaker_0"].stats).toMatchObject({ segment_count: 1, word_count: 5 });
    expect(speakers().speakers["speaker_1"].stats).toMatchObject({ segment_count: 0, word_count: 0 });
  });
});

describe("in person: a corrected line that grows, then Undo", () => {
  beforeEach(() => {
    speakers().reset();
    speakers().addSpeaker("speaker_0");
    speakers().addSpeaker("speaker_1");
  });

  it("keeps the detected pair as `detected`, counts for the corrected person, and Undo restores the detected pair", () => {
    // The line arrives through the same path as the live events: processSpeaker, then the store.
    const arrive = (text: string) => transcript().updateInterimSegment(processSpeaker(room("a", text, "speaker_0", "S1"), true)!);
    arrive("one two three");
    giveLinesToPerson(["a"], { speaker_id: "speaker_1", speaker_tag: "S2" });
    expect(line("a")).toMatchObject({ speaker_id: "speaker_1", speaker_tag: "S2" });

    arrive("one two three four five");
    // While corrected the line shows the corrected speaker...
    expect(line("a")).toMatchObject({ text: "one two three four five", speaker_id: "speaker_1", speaker_tag: "S2" });
    // ...the store knows the detected pair as it was said, not a mix of the two...
    expect(transcript().speakerOverrides.a).toEqual({
      to: { speaker_id: "speaker_1", speaker_tag: "S2" },
      detected: { speaker_id: "speaker_0", speaker_tag: "S1" },
    });
    // ...and the stats follow the corrected person.
    expect(speakers().speakers.speaker_1.stats).toMatchObject({ segment_count: 1, word_count: 5 });
    expect(speakers().speakers.speaker_0.stats).toMatchObject({ segment_count: 0, word_count: 0 });

    undoLinesSpeaker(["a"]);
    expect(line("a")).toMatchObject({ speaker_id: "speaker_0", speaker_tag: "S1" });
    expect(speakers().speakers.speaker_0.stats).toMatchObject({ segment_count: 1, word_count: 5 });
    expect(speakers().speakers.speaker_1.stats).toMatchObject({ segment_count: 0, word_count: 0 });
  });

  it("a line given before it arrived takes what the pipeline says as `detected` when it does", () => {
    giveLinesToPerson(["a"], { speaker_id: "speaker_1", speaker_tag: "S2" });
    expect(transcript().speakerOverrides.a.detected).toEqual({ speaker_id: "speaker_1", speaker_tag: "S2" });
    transcript().updateInterimSegment(processSpeaker(room("a", "hello there", "speaker_0", "S1"), true)!);
    expect(line("a")).toMatchObject({ speaker_id: "speaker_1", speaker_tag: "S2" });
    expect(transcript().speakerOverrides.a.detected).toEqual({ speaker_id: "speaker_0", speaker_tag: "S1" });
    undoLinesSpeaker(["a"]);
    expect(line("a")).toMatchObject({ speaker_id: "speaker_0", speaker_tag: "S1" });
  });
});

describe("the other window", () => {
  it("announces the change, with the new person", () => {
    transcript().appendSegment(online("a", "hi", "S1"));
    const made = newManualPerson("remote", "Dana");
    giveLinesToPerson(["a"], made.to, made.person);
    undoLinesSpeaker(["a"]);
    expect(events.emitted).toMatchObject([
      { ids: ["a"], to: { speaker_id: "them", speaker_tag: "X1" }, person: { id: "them:X1", name: "Dana" } },
      { ids: ["a"], to: null },
    ]);
  });

  it("applies a change it hears, with the person, and takes it back; it ignores its own echo", () => {
    transcript().appendSegment(online("a", "hi", "S1"));
    const made = newManualPerson("remote", "Dana");
    giveLinesToPerson(["a"], made.to, made.person);
    const own = events.emitted[0] as LineSpeakerChangedEvent;
    // Another window: the same state, as it was before.
    transcript().clearSegments();
    speakers().reset();
    speakers().initForOnline();
    transcript().appendSegment(online("a", "hi", "S1"));
    applyLineSpeakerEvent({ ...own, origin: "other-window" });
    expect(line("a").speaker_tag).toBe("X1");
    expect(speakers().speakers["them:X1"].display_name).toBe("Dana");
    applyLineSpeakerEvent({ origin: "other-window", ids: ["a"], to: null });
    expect(line("a").speaker_tag).toBe("S1");
    // Its own echo does nothing.
    applyLineSpeakerEvent(own);
    expect(line("a").speaker_tag).toBe("S1");
  });
});

describe("the live AI context", () => {
  it("reads the corrected person's name", () => {
    transcript().appendSegment(online("a", "Ship on Friday", "S1"));
    speakers().renameSpeaker("them:S2", "Erin");
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S2" });
    const out = assistSegments(transcript().segments, false, Object.values(speakers().speakers));
    expect(out[0].speaker).toBe("Erin");
  });
});
