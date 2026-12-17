import { describe, expect, it } from "vitest";
import { canGiveLine, countOfPerson, idsOfPerson, peopleOfMeeting, personKeyOf, planMove } from "./pastLineSpeaker";
import type { TranscriptSegment } from "./types";

const seg = (id: string, extra: Partial<TranscriptSegment> = {}): TranscriptSegment => ({
  id,
  text: id,
  speaker: "Them",
  speaker_id: "them",
  timestamp_ms: 0,
  is_final: true,
  confidence: 1,
  ...extra,
});

describe("who a saved line belongs to", () => {
  it("is the tagged person on the other side, the diarized person in a room, and nobody for an untagged line", () => {
    expect(personKeyOf(seg("a", { speaker_tag: "S3" }))).toBe("them:S3");
    expect(personKeyOf(seg("a", { speaker_id: "speaker_1", speaker_tag: "S2" }))).toBe("speaker_1");
    expect(personKeyOf(seg("a"))).toBeNull();
    expect(personKeyOf(seg("a", { speaker_tag: "S3", edited_speaker_key: "them:S9" }))).toBe("them:S9");
    expect(personKeyOf(seg("a", { speaker_tag: "S3", edited_speaker_key: "them:S9" }), true)).toBe("them:S3");
  });

  it("treats a line a one-track transcript found no speaker for as a line without a speaker", () => {
    const unknown = seg("u", { speaker: "Unknown", speaker_id: "unknown" });
    expect(personKeyOf(unknown)).toBeNull();
    expect(peopleOfMeeting([unknown, seg("a", { speaker_tag: "S1" })], []).map((p) => p.key)).toEqual(["them:S1"]);
    expect(countOfPerson([unknown, seg("b")], null)).toBe(2);
  });

  it("is not offered for your own lines, the room or lines still waiting", () => {
    expect(canGiveLine(seg("a", { speaker: "User", speaker_id: "you" }))).toBe(false);
    expect(canGiveLine(seg("a", { speaker_id: "room" }))).toBe(false);
    expect(canGiveLine(seg("a", { speaker_id: "__pending" }))).toBe(false);
    expect(canGiveLine(seg("a"))).toBe(true);
    expect(canGiveLine(seg("a", { speaker_id: "speaker_0" }))).toBe(true);
  });
});

describe("planning a move", () => {
  const lines = [seg("y", { speaker: "User", speaker_id: "you" }), seg("a", { speaker_tag: "S1" }), seg("b", { speaker_tag: "S1", hidden: true }), seg("c"), seg("d", { speaker_tag: "S2" })];

  it("selects every line of a person, hidden ones too, and counts the visible ones", () => {
    expect(idsOfPerson(lines, "them:S1")).toEqual(["a", "b"]);
    expect(countOfPerson(lines, "them:S1")).toBe(1);
    expect(idsOfPerson(lines, null)).toEqual(["c"]);
  });

  it("never takes your own lines, and skips lines that already are the person's", () => {
    const plan = planMove(lines, ["y", "a", "d"], "them:S2");
    expect(plan.map((c) => c.segment_id)).toEqual(["a"]);
    expect(plan[0].edit).toEqual({ edited_text: null, hidden: false, edited_speaker: null, edited_speaker_key: "them:S2" });
  });

  it("keeps a removed line removed", () => {
    expect(planMove(lines, ["b"], "them:S2")[0].edit).toMatchObject({ hidden: true, edited_speaker_key: "them:S2" });
  });
});

describe("the people of a meeting", () => {
  it("are those with lines on the other side, named from the saved speakers, else by default", () => {
    const lines = [seg("a", { speaker_tag: "S1" }), seg("b", { speaker_tag: "S2" }), seg("c", { speaker_tag: "S2", edited_speaker_key: "them:S1" }), seg("d")];
    const people = peopleOfMeeting(lines, [{ id: "them:S2", display_name: "Erin", source: "remote_tag", color: "#abcdef", stats: { segment_count: 0, word_count: 0, talk_time_ms: 0, last_spoke_ms: 0 } }]);
    expect(people.map((p) => [p.key, p.name, p.count])).toEqual([["them:S1", "Speaker 1", 2], ["them:S2", "Erin", 1]]);
  });

  it("leave out a person who has no lines left", () => {
    const lines = [seg("a", { speaker_tag: "S1", edited_speaker_key: "them:S2" }), seg("b", { speaker_tag: "S2" })];
    expect(peopleOfMeeting(lines, []).map((p) => p.key)).toEqual(["them:S2"]);
  });
});
