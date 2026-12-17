// "All lines of Speaker 2 are really Alice": a join moves every line of one person to another, including the
// lines that arrive later, and Undo takes it back. These tests cover the store, lineSpeaker.ts and what the
// other lists, the backend and the other window see.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LineSpeakerChangedEvent, TranscriptSegment } from "./types";

const events = vi.hoisted(() => ({ emitted: [] as unknown[] }));
vi.mock("./events", () => ({
  emitLineSpeakerChanged: async (e: unknown) => {
    events.emitted.push(e);
  },
  onLineSpeakerChanged: async () => () => {},
}));

const ipc = vi.hoisted(() => ({
  setLinesByHand: vi.fn(async (_ids: string[], _byHand: boolean) => {}),
  setSpeakerJoined: vi.fn(async (_from: string, _into: string | null) => {}),
}));
vi.mock("./ipc", () => ipc);

import { joinChain, joinKey, resolveJoined, useTranscriptStore, type SpeakerJoin } from "../stores/transcriptStore";
import { useSpeakerStore } from "../stores/speakerStore";
import { countedWords } from "./countedWords";
import { markSegmentSaved, resetSavedSegments, segmentsToSave } from "./transcriptPersistence";
import { processSpeaker } from "../hooks/useTranscript";
import { resolveAsker } from "./questionAsker";
import {
  applyLineSpeakerEvent,
  findPersonByName,
  freezeJoins,
  giveLinesToPerson,
  joinPerson,
  peopleForKind,
  speakersToSave,
  tellJoinedFinal,
  undoJoinPerson,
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
const tags = () => transcript().segments.map((s) => s.speaker_tag);
const person = (key: string, kind: "remote" | "person" = "remote") =>
  peopleForKind(kind, speakers().speakers, transcript().segments).find((p) => p.key === key)!;

beforeEach(() => {
  transcript().clearSegments();
  speakers().reset();
  speakers().initForOnline();
  speakers().ensureRemoteSpeaker("S1");
  speakers().ensureRemoteSpeaker("S2");
  speakers().ensureRemoteSpeaker("S3");
  countedWords.clear();
  resetSavedSegments();
  events.emitted.length = 0;
  ipc.setLinesByHand.mockReset();
  ipc.setLinesByHand.mockImplementation(async () => {});
  ipc.setSpeakerJoined.mockReset();
  ipc.setSpeakerJoined.mockImplementation(async () => {});
});

describe("join: every line of a person goes to another", () => {
  beforeEach(() => {
    transcript().appendSegment(online("a", "one", "S2"));
    transcript().appendSegment(online("b", "two", "S3"));
    transcript().appendSegment(online("c", "three", "S2"));
  });

  it("moves all shown lines of the person, and only them", () => {
    joinPerson("them:S2", person("them:S1"));
    expect(tags()).toEqual(["S1", "S3", "S1"]);
  });

  it("later finals and interims of the person get the target, a line that grows keeps it", () => {
    joinPerson("them:S2", person("them:S1"));
    transcript().updateInterimSegment(online("d", "new", "S2", false));
    expect(line("d").speaker_tag).toBe("S1");
    transcript().updateInterimSegment(online("d", "new words", "S2"));
    expect(line("d")).toMatchObject({ text: "new words", speaker_tag: "S1" });
    // The line grows after it was final.
    transcript().updateInterimSegment(online("a", "one two three", "S2"));
    expect(line("a")).toMatchObject({ text: "one two three", speaker_tag: "S1" });
    transcript().updateInterimSegment(online("a", "one two three four", "S2", false));
    expect(line("a").speaker_tag).toBe("S1");
    expect(transcript().joinedDetected.a).toEqual({ speaker_id: "them", speaker_tag: "S2" });
  });

  it("Undo gives every line back, the later ones too, and names stay", () => {
    speakers().renameSpeaker("them:S2", "Erin");
    joinPerson("them:S2", person("them:S1"));
    transcript().updateInterimSegment(online("d", "new", "S2"));
    undoJoinPerson("them:S2");
    expect(tags()).toEqual(["S2", "S3", "S2", "S2"]);
    expect(speakers().speakers["them:S2"].display_name).toBe("Erin");
    expect(speakers().speakers["them:S2"].joined_into).toBeUndefined();
    expect(transcript().speakerJoins).toEqual({});
    expect(transcript().joinedDetected).toEqual({});
  });

  it("a line given by hand to the joined person moves with the join and comes back with Undo", () => {
    giveLinesToPerson(["b"], { speaker_id: "them", speaker_tag: "S2" });
    expect(line("b").speaker_tag).toBe("S2");
    joinPerson("them:S2", person("them:S1"));
    expect(tags()).toEqual(["S1", "S1", "S1"]);
    undoJoinPerson("them:S2");
    expect(tags()).toEqual(["S2", "S2", "S2"]);
    // It is still a line of its own correction: undo gives S3 back.
    undoLinesSpeaker(["b"]);
    expect(line("b").speaker_tag).toBe("S3");
  });

  it("a joined line moved elsewhere by hand stays there; undoing that returns it to the join's target", () => {
    joinPerson("them:S2", person("them:S1"));
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S3" });
    expect(tags()).toEqual(["S3", "S3", "S1"]);
    expect(transcript().speakerOverrides.a.detected).toEqual({ speaker_id: "them", speaker_tag: "S2" });
    undoLinesSpeaker(["a"]);
    expect(line("a").speaker_tag).toBe("S1");
    expect(transcript().joinedDetected.a).toEqual({ speaker_id: "them", speaker_tag: "S2" });
    // Giving a joined line the person it is shown as anyway is no correction.
    giveLinesToPerson(["c"], { speaker_id: "them", speaker_tag: "S3" });
    giveLinesToPerson(["c"], { speaker_id: "them", speaker_tag: "S1" });
    expect(transcript().speakerOverrides.c).toBeUndefined();
    expect(line("c").speaker_tag).toBe("S1");
  });

  it("a line moved elsewhere by hand is not moved back by Undo of the join", () => {
    joinPerson("them:S2", person("them:S1"));
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S3" });
    undoJoinPerson("them:S2");
    expect(tags()).toEqual(["S3", "S3", "S2"]);
  });

  it("is cleared with the transcript", () => {
    joinPerson("them:S2", person("them:S1"));
    transcript().clearSegments();
    expect(transcript().speakerJoins).toEqual({});
    transcript().appendSegment(online("a", "one", "S2"));
    expect(line("a").speaker_tag).toBe("S2");
  });
});

describe("chains and loops", () => {
  it("follow one join after the other and stop where they come round", () => {
    const a = { speaker_id: "them", speaker_tag: "S1" };
    const b = { speaker_id: "them", speaker_tag: "S2" };
    const c = { speaker_id: "them", speaker_tag: "S3" };
    const joins: Record<string, SpeakerJoin> = { [joinKey(a)]: { from: a, to: b }, [joinKey(b)]: { from: b, to: c } };
    expect(resolveJoined(a, joins)).toEqual(c);
    expect(joinChain(a, joins).map((j) => j.to.speaker_tag)).toEqual(["S2", "S3"]);
    const loop: Record<string, SpeakerJoin> = { [joinKey(a)]: { from: a, to: b }, [joinKey(b)]: { from: b, to: a } };
    expect(() => resolveJoined(a, loop)).not.toThrow();
    expect(joinChain(a, loop)).toHaveLength(2);
  });

  it("the store refuses a join that would go round in a circle, or a person into itself", () => {
    const a = { speaker_id: "them", speaker_tag: "S1" };
    const b = { speaker_id: "them", speaker_tag: "S2" };
    transcript().joinSpeaker(a, b);
    transcript().joinSpeaker(b, a);
    transcript().joinSpeaker(a, a);
    expect(Object.keys(transcript().speakerJoins)).toEqual([joinKey(a)]);
  });

  it("two joins in a row: lines follow to the last person; Undo of the line's last join stops at the one before", () => {
    transcript().appendSegment(online("a", "one", "S3"));
    joinPerson("them:S3", person("them:S2"));
    joinPerson("them:S2", person("them:S1"));
    expect(line("a").speaker_tag).toBe("S1");
    undoJoinPerson("them:S2");
    expect(line("a").speaker_tag).toBe("S2");
    undoJoinPerson("them:S3");
    expect(line("a").speaker_tag).toBe("S3");
  });
});

describe("the person joined away is hidden, not deleted", () => {
  beforeEach(() => {
    transcript().appendSegment(online("a", "one", "S2"));
    speakers().renameSpeaker("them:S2", "Erin");
    joinPerson("them:S2", person("them:S1"));
  });

  it("stays with its name and colour, but no list shows it", () => {
    const hidden = speakers().speakers["them:S2"];
    expect(hidden).toMatchObject({ display_name: "Erin", joined_into: "them:S1" });
    expect(hidden.color).toBeTruthy();
    expect(speakers().getRemoteSpeakers().map((s) => s.id)).not.toContain("them:S2");
    expect(speakers().getAllSpeakers().map((s) => s.id)).not.toContain("them:S2");
    expect(peopleForKind("remote", speakers().speakers, transcript().segments).map((p) => p.key)).toEqual(["them:S1", "them:S3"]);
    const shown = (p: { name: string }) => p.name;
    expect(findPersonByName("Erin", peopleForKind("remote", speakers().speakers, []), shown)).toBeNull();
  });

  it("is not saved with the meeting, and is again after Undo", () => {
    const all = () => [...speakers().getAllSpeakers(), ...speakers().getRemoteSpeakers()];
    expect(speakersToSave(all(), transcript().segments).map((s) => s.id)).not.toContain("them:S2");
    undoJoinPerson("them:S2");
    expect(speakersToSave(all(), transcript().segments).map((s) => s.id)).toContain("them:S2");
  });

  it("is not counted as a person, and its question card shows the target", () => {
    const all = speakers().speakers;
    expect(resolveAsker("them:S2", all)).toMatchObject({ key: "them:S1" });
    // Speaker 1 and Speaker 3 are two people: an unnamed one is named; with the joined one not counted it is still two.
    expect(resolveAsker("them:S1", all)?.named).toBe(false);
    const alone = { ...all, "them:S3": { ...all["them:S3"], joined_into: "them:S1" } };
    expect(resolveAsker("them:S1", alone)).toBeNull();
  });

  it("the naming card is not asked about it", () => {
    speakers().reset();
    speakers().addSpeaker("speaker_0");
    speakers().addSpeaker("speaker_1");
    expect(speakers().pendingNaming).toBe("speaker_1");
    transcript().appendSegment(room("x", "hi", "speaker_1", "S2"));
    joinPerson("speaker_1", person("speaker_0", "person"));
    expect(speakers().pendingNaming).toBeNull();
    expect(speakers().getAllSpeakers().map((s) => s.id)).toEqual(["speaker_0"]);
  });
});

describe("what gets saved", () => {
  it("a line saved before is saved again with the new speaker, once, and again after Undo", () => {
    transcript().appendSegment(online("a", "one", "S2"));
    segmentsToSave(transcript().segments, 0).toSave.forEach(markSegmentSaved);
    joinPerson("them:S2", person("them:S1"));
    const again = segmentsToSave(transcript().segments, 1).toSave;
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ id: "a", speaker_id: "them", speaker_tag: "S1" });
    again.forEach(markSegmentSaved);
    expect(segmentsToSave(transcript().segments, 1).toSave).toHaveLength(0);
    undoJoinPerson("them:S2");
    expect(segmentsToSave(transcript().segments, 1).toSave).toMatchObject([{ speaker_tag: "S2" }]);
  });
});

describe("the backend", () => {
  beforeEach(() => {
    transcript().appendSegment(online("a", "one", "S2"));
    transcript().appendSegment(online("b", "two", "S3"));
    transcript().appendSegment(online("c", "three", "S2"));
  });

  it("is told the join with the tags, and the lines that moved are by hand", () => {
    joinPerson("them:S2", person("them:S1"));
    expect(ipc.setSpeakerJoined.mock.calls).toEqual([["S2", "S1"]]);
    expect(ipc.setLinesByHand.mock.calls).toEqual([[["a", "c"], true]]);
  });

  it("is told a later final that a join moved, once, only from the window that made the join", () => {
    joinPerson("them:S2", person("them:S1"));
    ipc.setLinesByHand.mockClear();
    transcript().updateInterimSegment(online("d", "new", "S2"));
    tellJoinedFinal("d");
    tellJoinedFinal("d");
    expect(ipc.setLinesByHand.mock.calls).toEqual([[["d"], true]]);
    // A line of someone else, or one with its own correction, is not told.
    transcript().updateInterimSegment(online("e", "x", "S3"));
    tellJoinedFinal("e");
    giveLinesToPerson(["d"], { speaker_id: "them", speaker_tag: "S3" });
    ipc.setLinesByHand.mockClear();
    tellJoinedFinal("d");
    expect(ipc.setLinesByHand).not.toHaveBeenCalled();
    // The other window made the join: it does not tell.
    events.emitted.length = 0;
  });

  it("Undo tells the lines with no correction of their own are not by hand any more, and the join is taken back", () => {
    joinPerson("them:S2", person("them:S1"));
    giveLinesToPerson(["a"], { speaker_id: "them", speaker_tag: "S3" });
    ipc.setLinesByHand.mockClear();
    undoJoinPerson("them:S2");
    expect(ipc.setSpeakerJoined).toHaveBeenLastCalledWith("S2", null);
    expect(ipc.setLinesByHand.mock.calls).toEqual([[["c"], false]]);
  });

  it("a failing call changes nothing here", async () => {
    ipc.setSpeakerJoined.mockRejectedValue(new Error("not there"));
    ipc.setLinesByHand.mockRejectedValue(new Error("not there"));
    expect(() => joinPerson("them:S2", person("them:S1"))).not.toThrow();
    await Promise.resolve();
    expect(tags()).toEqual(["S1", "S3", "S1"]);
  });
});

describe("stats in person", () => {
  beforeEach(() => {
    speakers().reset();
    speakers().addSpeaker("speaker_0");
    speakers().addSpeaker("speaker_1");
  });
  const arrive = (id: string, text: string, who: string, tag: string) =>
    transcript().updateInterimSegment(processSpeaker(room(id, text, who, tag), true)!);
  const stats = (id: string) => speakers().speakers[id].stats;

  it("move to the target and back, and later lines count for the target", () => {
    arrive("a", "one two three", "speaker_0", "S1");
    arrive("b", "four five", "speaker_1", "S2");
    joinPerson("speaker_0", person("speaker_1", "person"));
    expect(stats("speaker_0")).toMatchObject({ segment_count: 0, word_count: 0 });
    expect(stats("speaker_1")).toMatchObject({ segment_count: 2, word_count: 5 });
    arrive("c", "six seven eight nine", "speaker_0", "S1");
    expect(line("c")).toMatchObject({ speaker_id: "speaker_1", speaker_tag: "S2" });
    expect(stats("speaker_1")).toMatchObject({ segment_count: 3, word_count: 9 });
    // A joined line that grows counts its new words for the target.
    arrive("a", "one two three more", "speaker_0", "S1");
    expect(stats("speaker_1")).toMatchObject({ segment_count: 3, word_count: 10 });
    undoJoinPerson("speaker_0");
    expect(stats("speaker_0")).toMatchObject({ segment_count: 2, word_count: 8 });
    expect(stats("speaker_1")).toMatchObject({ segment_count: 1, word_count: 2 });
    expect(speakers().speakers.speaker_0.joined_into).toBeUndefined();
  });

  it("a line given by hand to the joined person moves its stats with the join", () => {
    speakers().addSpeaker("speaker_2");
    arrive("a", "one two", "speaker_2", "S3");
    giveLinesToPerson(["a"], { speaker_id: "speaker_0", speaker_tag: "S1" });
    expect(stats("speaker_0")).toMatchObject({ segment_count: 1, word_count: 2 });
    joinPerson("speaker_0", person("speaker_1", "person"));
    expect(stats("speaker_1")).toMatchObject({ segment_count: 1, word_count: 2 });
    expect(stats("speaker_0")).toMatchObject({ segment_count: 0, word_count: 0 });
    undoJoinPerson("speaker_0");
    expect(stats("speaker_0")).toMatchObject({ segment_count: 1, word_count: 2 });
  });
});

describe("the other window", () => {
  const reset = () => {
    transcript().clearSegments();
    speakers().reset();
    speakers().initForOnline();
    speakers().ensureRemoteSpeaker("S1");
    speakers().ensureRemoteSpeaker("S2");
    transcript().appendSegment(online("a", "one", "S2"));
  };

  it("announces the join and its Undo", () => {
    reset();
    joinPerson("them:S2", person("them:S1"));
    undoJoinPerson("them:S2");
    expect(events.emitted).toMatchObject([
      { ids: [], to: null, join: { from: { speaker_id: "them", speaker_tag: "S2" }, to: { speaker_id: "them", speaker_tag: "S1" } } },
      { join: { undone: true } },
    ]);
  });

  it("applies a join it hears (lines, hidden person, no echo, no backend call), and its Undo", () => {
    reset();
    joinPerson("them:S2", person("them:S1"));
    const own = events.emitted[0] as LineSpeakerChangedEvent;
    // This test plays both windows: the one that made the join forgets it, the other only hears of it.
    undoJoinPerson("them:S2");
    reset();
    ipc.setLinesByHand.mockClear();
    ipc.setSpeakerJoined.mockClear();
    events.emitted.length = 0;
    applyLineSpeakerEvent({ ...own, origin: "other-window" });
    expect(line("a").speaker_tag).toBe("S1");
    expect(speakers().speakers["them:S2"].joined_into).toBe("them:S1");
    // A later line goes to the target here too, and this window does not tell the backend.
    transcript().updateInterimSegment(online("b", "x", "S2"));
    tellJoinedFinal("b");
    expect(line("b").speaker_tag).toBe("S1");
    expect(ipc.setLinesByHand).not.toHaveBeenCalled();
    expect(ipc.setSpeakerJoined).not.toHaveBeenCalled();
    expect(events.emitted).toEqual([]);
    applyLineSpeakerEvent({ origin: "other-window", ids: [], to: null, join: { ...own.join!, undone: true } });
    expect(tags()).toEqual(["S2", "S2"]);
    expect(speakers().speakers["them:S2"].joined_into).toBeUndefined();
    // Its own echo does nothing.
    applyLineSpeakerEvent(own);
    expect(tags()).toEqual(["S2", "S2"]);
  });

  it("counts by itself: in person the stats move in this window too", () => {
    speakers().reset();
    speakers().addSpeaker("speaker_0");
    speakers().addSpeaker("speaker_1");
    transcript().updateInterimSegment(processSpeaker(room("a", "one two", "speaker_0", "S1"), true)!);
    applyLineSpeakerEvent({
      origin: "other-window",
      ids: [],
      to: null,
      join: { from: { speaker_id: "speaker_0", speaker_tag: "S1" }, to: { speaker_id: "speaker_1", speaker_tag: "S2" } },
    });
    expect(speakers().speakers.speaker_1.stats).toMatchObject({ segment_count: 1, word_count: 2 });
    expect(speakers().speakers.speaker_0.stats).toMatchObject({ segment_count: 0, word_count: 0 });
  });

  it("a join heard before the person's first line here: the person is hidden when it shows up", () => {
    reset();
    transcript().clearSegments();
    speakers().reset();
    speakers().initForOnline();
    speakers().ensureRemoteSpeaker("S1");
    applyLineSpeakerEvent({
      origin: "other-window",
      ids: [],
      to: null,
      join: { from: { speaker_id: "them", speaker_tag: "S2" }, to: { speaker_id: "them", speaker_tag: "S1" } },
    });
    const enriched = processSpeaker(online("z", "hi", "S2"), false)!;
    transcript().updateInterimSegment(enriched);
    expect(line("z").speaker_tag).toBe("S1");
    expect(speakers().speakers["them:S2"].joined_into).toBe("them:S1");
    expect(speakers().getRemoteSpeakers().map((s) => s.id)).toEqual(["them:S1"]);
  });
});

describe("the numbering restarts: freeze", () => {
  beforeEach(() => {
    transcript().appendSegment(online("a", "one", "S2"));
    transcript().appendSegment(online("b", "two", "S3"));
    giveLinesToPerson(["b"], { speaker_id: "them", speaker_tag: "S2" });
    joinPerson("them:S2", person("them:S1"));
    events.emitted.length = 0;
  });

  it("lines already joined keep who they show, as corrections; the joins are gone", () => {
    freezeJoins();
    expect(ipc.setSpeakerJoined).toHaveBeenLastCalledWith("S2", null);
    expect(tags()).toEqual(["S1", "S1"]);
    expect(transcript().speakerJoins).toEqual({});
    expect(transcript().joinedDetected).toEqual({});
    expect(transcript().speakerOverrides.a).toEqual({ to: { speaker_id: "them", speaker_tag: "S1" }, detected: { speaker_id: "them", speaker_tag: "S2" } });
    expect(transcript().speakerOverrides.b.to).toEqual({ speaker_id: "them", speaker_tag: "S1" });
    expect(events.emitted).toMatchObject([{ freeze: true }]);
  });

  it("a new line of the old number is a new person: no join catches it, and the hidden person shows again", () => {
    freezeJoins();
    expect(speakers().speakers["them:S2"].joined_into).toBe("them:S1");
    transcript().updateInterimSegment(processSpeaker(online("n", "new", "S2"), false)!);
    expect(line("n").speaker_tag).toBe("S2");
    expect(speakers().speakers["them:S2"].joined_into).toBeUndefined();
    expect(speakers().getRemoteSpeakers().map((s) => s.id)).toContain("them:S2");
    // The frozen lines stay with Speaker 1.
    expect(tags()).toEqual(["S1", "S1", "S2"]);
    // And the backend is not told about the new line.
    ipc.setLinesByHand.mockClear();
    tellJoinedFinal("n");
    expect(ipc.setLinesByHand).not.toHaveBeenCalled();
  });

  it("does nothing, and tells nobody, when nothing is joined", () => {
    undoJoinPerson("them:S2");
    events.emitted.length = 0;
    freezeJoins();
    expect(events.emitted).toEqual([]);
  });

  it("the other window freezes on the event", () => {
    const joinEvent = { origin: "other", ids: [], to: null, join: { from: { speaker_id: "them", speaker_tag: "S2" }, to: { speaker_id: "them", speaker_tag: "S1" } } } satisfies LineSpeakerChangedEvent;
    // Same state, as the other window holds it, then the freeze arrives.
    transcript().clearSegments();
    speakers().reset();
    speakers().initForOnline();
    speakers().ensureRemoteSpeaker("S1");
    speakers().ensureRemoteSpeaker("S2");
    transcript().appendSegment(online("a", "one", "S2"));
    applyLineSpeakerEvent(joinEvent);
    applyLineSpeakerEvent({ origin: "other", ids: [], to: null, freeze: true });
    expect(line("a").speaker_tag).toBe("S1");
    expect(transcript().speakerJoins).toEqual({});
    expect(transcript().speakerOverrides.a.to.speaker_tag).toBe("S1");
  });
});
