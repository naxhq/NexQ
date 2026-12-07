import { describe, expect, it } from "vitest";
import {
  DIFFERENT_PERSON,
  NEW_PERSON,
  buildDecisions,
  initialRows,
  isDefaultLabel,
  isUnanswered,
  mergeTarget,
  peopleNamed,
  reviewCounts,
  sameNameMatches,
  sameNameQuestion,
  speakersByTalk,
  type RowStates,
} from "./recognizeReview";
import type { PersonInfo, RecognizeReview, ReviewSpeaker } from "./types";

const person = (id: string, name: string, over: Partial<PersonInfo> = {}): PersonInfo =>
  ({ id, name, color: "#4a6cf7", is_self: false, suffix: null, meetings: 1, last_heard: null, positive_prints: 1, seconds: 60, ...over }) as PersonInfo;

const PEOPLE = [person("p-you", "You", { is_self: true }), person("p-lucia", "Lucia Dettori"), person("p-marcus", "Marcus Reed"), person("p-tom", "Tom Okafor"), person("p-elena", "Elena Petrova")];

const cand = (id: string, name: string, pct: number) => ({ person_id: id, name, label: name, color: "#111", score: 0.8, pct });

function speaker(over: Partial<ReviewSpeaker> & { speaker_id: string }): ReviewSpeaker {
  return { label: "Speaker 1", color: "#4a6cf7", talk_ms: 60_000, person_id: null, status: "none", reason: null, candidates: [], name_matches: [], clip: null, ...over };
}

const review = (speakers: ReviewSpeaker[], same_voice: RecognizeReview["same_voice"] = []): RecognizeReview => ({ meeting_id: "m1", speakers, same_voice });

describe("what a row starts as", () => {
  it("preselects the best candidate of a clear match and of a close call", () => {
    const r = review([
      speaker({ speaker_id: "them:S1", status: "clear", candidates: [cand("p-marcus", "Marcus Reed", 94)] }),
      speaker({ speaker_id: "them:S2", status: "close", candidates: [cand("p-elena", "Elena Petrova", 84), cand("p-tom", "Tom Okafor", 81)] }),
    ]);
    const rows = initialRows(r, PEOPLE);
    expect(rows["them:S1"]).toMatchObject({ include: true, pick: "p-marcus" });
    expect(rows["them:S2"]).toMatchObject({ include: true, pick: "p-elena" });
  });

  it("starts a new voice with the label in the name field, unchecked while the label is a number", () => {
    const rows = initialRows(review([speaker({ speaker_id: "them:S6", label: "Speaker 6" })]), PEOPLE);
    expect(rows["them:S6"]).toMatchObject({ include: false, pick: NEW_PERSON, name: "Speaker 6" });
  });

  it("checks a new voice that has a real name", () => {
    const rows = initialRows(review([speaker({ speaker_id: "them:S6", label: "Ingrid" })]), PEOPLE);
    expect(rows["them:S6"]).toMatchObject({ include: true, name: "Ingrid" });
  });

  it("leaves a named voice that may be a person NexQ knows unchecked until the question is answered", () => {
    const lucia = speaker({ speaker_id: "them:S5", label: "Lucia", name_matches: [{ person_id: "p-lucia", label: "Lucia Dettori", pct: 60 }] });
    const rows = initialRows(review([lucia]), PEOPLE);
    expect(rows["them:S5"].include).toBe(false);
  });

  it("starts confirmed, You and no-voice rows unchecked: they change nothing", () => {
    const r = review([
      speaker({ speaker_id: "them:S3", status: "confirmed", person_id: "p-marcus", candidates: [cand("p-marcus", "Marcus Reed", 96)] }),
      speaker({ speaker_id: "you", status: "you", person_id: "p-you" }),
      speaker({ speaker_id: "them:S9", status: "no_voice" }),
    ]);
    expect(Object.values(initialRows(r, PEOPLE)).every((row) => !row.include)).toBe(true);
    expect(buildDecisions(r, initialRows(r, PEOPLE), PEOPLE)).toEqual([]);
  });
});

describe("numbered names", () => {
  it("knows a number is not a name, in any language", () => {
    for (const label of ["Speaker 3", "Sprecher 12", "Intervenant 2", "Говорящий 4", ""]) expect(isDefaultLabel({ speaker_id: "them:S3", label })).toBe(true);
    expect(isDefaultLabel({ speaker_id: "them:S3", label: "Lucia" })).toBe(false);
    expect(isDefaultLabel({ speaker_id: "them:S3", label: "Lucia Dettori" })).toBe(false);
  });
});

describe("decisions", () => {
  const clear = speaker({ speaker_id: "them:S1", status: "clear", candidates: [cand("p-marcus", "Marcus Reed", 94)] });
  const close = speaker({ speaker_id: "them:S2", label: "Speaker 2", status: "close", candidates: [cand("p-elena", "Elena Petrova", 84), cand("p-tom", "Tom Okafor", 81)] });
  const fresh = speaker({ speaker_id: "them:S6", label: "Speaker 6" });

  it("a clear match becomes 'person' with the proposed person", () => {
    const r = review([clear]);
    expect(buildDecisions(r, initialRows(r, PEOPLE), PEOPLE)).toEqual([{ speaker_id: "them:S1", action: "person", person_id: "p-marcus" }]);
  });

  it("choosing the other of two close candidates, or someone else, sends that person", () => {
    const r = review([close]);
    const rows: RowStates = { ...initialRows(r, PEOPLE) };
    rows["them:S2"] = { ...rows["them:S2"], pick: "p-tom" };
    expect(buildDecisions(r, rows, PEOPLE)).toEqual([{ speaker_id: "them:S2", action: "person", person_id: "p-tom" }]);
    rows["them:S2"] = { ...rows["them:S2"], pick: "p-marcus" };
    expect(buildDecisions(r, rows, PEOPLE)).toEqual([{ speaker_id: "them:S2", action: "person", person_id: "p-marcus" }]);
  });

  it("choosing New person on a clear match sends 'new' with the typed name", () => {
    const r = review([clear]);
    const rows = initialRows(r, PEOPLE);
    rows["them:S1"] = { ...rows["them:S1"], pick: NEW_PERSON, name: "  Marco Rossi " };
    expect(buildDecisions(r, rows, PEOPLE)).toEqual([{ speaker_id: "them:S1", action: "new", name: "Marco Rossi" }]);
  });

  it("a new voice with a name nobody has sends 'new'; an empty name or an unchecked row sends nothing", () => {
    const r = review([fresh]);
    const rows = initialRows(r, PEOPLE);
    expect(buildDecisions(r, rows, PEOPLE)).toEqual([]);
    rows["them:S6"] = { ...rows["them:S6"], include: true, name: "Ingrid Larsen" };
    expect(buildDecisions(r, rows, PEOPLE)).toEqual([{ speaker_id: "them:S6", action: "new", name: "Ingrid Larsen" }]);
    rows["them:S6"] = { ...rows["them:S6"], name: "   " };
    expect(buildDecisions(r, rows, PEOPLE)).toEqual([]);
  });

  it("one decision per changed row, in the order of the review", () => {
    const r = review([clear, close, fresh]);
    const rows = initialRows(r, PEOPLE);
    rows["them:S6"] = { ...rows["them:S6"], include: true, name: "Ingrid" };
    expect(buildDecisions(r, rows, PEOPLE).map((d) => d.speaker_id)).toEqual(["them:S1", "them:S2", "them:S6"]);
  });

  it("a speaker already linked to the chosen person has nothing to change", () => {
    const linked = speaker({ speaker_id: "them:S1", status: "clear", person_id: "p-marcus", candidates: [cand("p-marcus", "Marcus Reed", 94)] });
    const r = review([linked]);
    expect(buildDecisions(r, initialRows(r, PEOPLE), PEOPLE)).toEqual([]);
  });
});

describe("the same-name question", () => {
  const lucia = speaker({ speaker_id: "them:S5", label: "Lucia", name_matches: [{ person_id: "p-lucia", label: "Lucia Dettori", pct: 60 }] });

  it("finds people the typed name could be: the backend's matches for the label, and the list for a typed name", () => {
    expect(sameNameMatches(lucia, "Lucia", PEOPLE)).toEqual([{ person_id: "p-lucia", name: "Lucia Dettori" }]);
    expect(sameNameMatches(lucia, "marcus reed", PEOPLE)).toEqual([{ person_id: "p-marcus", name: "Marcus Reed" }]);
    expect(sameNameMatches(lucia, "Marcus", PEOPLE)).toEqual([{ person_id: "p-marcus", name: "Marcus Reed" }]);
    expect(sameNameMatches(lucia, "Ingrid", PEOPLE)).toEqual([]);
    expect(peopleNamed("You", PEOPLE)).toEqual([]);
  });

  it("asks when a new person's name matches, and not otherwise", () => {
    const r = review([lucia]);
    const rows = initialRows(r, PEOPLE);
    expect(sameNameQuestion(lucia, rows["them:S5"], PEOPLE)).toHaveLength(1);
    expect(sameNameQuestion(lucia, { ...rows["them:S5"], name: "Ingrid" }, PEOPLE)).toBeNull();
  });

  it("'Same person' sends the existing person; 'Different person' sends a new one, even with the same name", () => {
    const r = review([lucia]);
    const rows = initialRows(r, PEOPLE);
    rows["them:S5"] = { ...rows["them:S5"], include: true, same: "p-lucia" };
    expect(buildDecisions(r, rows, PEOPLE)).toEqual([{ speaker_id: "them:S5", action: "person", person_id: "p-lucia" }]);
    rows["them:S5"] = { ...rows["them:S5"], same: DIFFERENT_PERSON };
    expect(buildDecisions(r, rows, PEOPLE)).toEqual([{ speaker_id: "them:S5", action: "new", name: "Lucia" }]);
  });

  it("a checked row whose question is unanswered waits; answering or unchecking releases it", () => {
    const r = review([lucia]);
    const rows = initialRows(r, PEOPLE);
    expect(isUnanswered(lucia, rows["them:S5"], PEOPLE)).toBe(false);
    expect(isUnanswered(lucia, { ...rows["them:S5"], include: true }, PEOPLE)).toBe(true);
    expect(isUnanswered(lucia, { ...rows["them:S5"], include: true, same: "p-lucia" }, PEOPLE)).toBe(false);
    expect(isUnanswered(lucia, { ...rows["them:S5"], include: true, same: DIFFERENT_PERSON }, PEOPLE)).toBe(false);
  });
});

describe("two voices that sound alike", () => {
  const a = speaker({ speaker_id: "them:S7", label: "Speaker 7", status: "clear", talk_ms: 300_000, candidates: [cand("p-tom", "Tom Okafor", 79)] });
  const b = speaker({ speaker_id: "them:S8", label: "Speaker 8", status: "clear", talk_ms: 120_000, candidates: [cand("p-tom", "Tom Okafor", 77)] });
  const r = review([a, b], [{ a: "them:S7", b: "them:S8", score: 0.83 }]);

  it("offers the merge on the quieter speaker, into the one with more talk time", () => {
    expect(mergeTarget(r, b)?.speaker_id).toBe("them:S7");
    expect(mergeTarget(r, a)).toBeNull();
  });

  it("a merged row sends only 'merge_speaker', not also a person", () => {
    const rows = initialRows(r, PEOPLE);
    rows["them:S8"] = { ...rows["them:S8"], mergeInto: "them:S7" };
    expect(buildDecisions(r, rows, PEOPLE)).toEqual([
      { speaker_id: "them:S7", action: "person", person_id: "p-tom" },
      { speaker_id: "them:S8", action: "merge_speaker", into_speaker_id: "them:S7" },
    ]);
  });

  it("never offers a merge with You", () => {
    const you = speaker({ speaker_id: "you", status: "you", talk_ms: 900_000 });
    expect(mergeTarget(review([you, b], [{ a: "you", b: "them:S8", score: 0.8 }]), b)).toBeNull();
  });
});

describe("counts and order", () => {
  it("counts recognized, new and close rows and orders speakers by talk time", () => {
    const r = review([
      speaker({ speaker_id: "a", status: "clear", talk_ms: 10 }),
      speaker({ speaker_id: "b", status: "confirmed", talk_ms: 30 }),
      speaker({ speaker_id: "c", status: "none", talk_ms: 20 }),
      speaker({ speaker_id: "d", status: "close", talk_ms: 5 }),
      speaker({ speaker_id: "you", status: "you", talk_ms: 40 }),
      speaker({ speaker_id: "e", status: "no_voice", talk_ms: 1 }),
    ]);
    expect(reviewCounts(r)).toEqual({ speakers: 6, recognized: 3, fresh: 1, check: 1 });
    expect(speakersByTalk(r).map((s) => s.speaker_id)).toEqual(["you", "b", "c", "a", "d", "e"]);
  });
});
