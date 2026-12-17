import { describe, expect, it } from "vitest";
import {
  keyParts,
  lineIdentity,
  assistSpeakerLabel,
  defaultRemoteSpeakerName,
  effectiveSpeakerKey,
  remoteKeyOf,
  remoteSpeakerColor,
  withSpeakerName,
} from "./speakerLabels";

describe("remote speaker labels", () => {
  it("names tags Speaker N and gives each person one stable color", () => {
    expect(defaultRemoteSpeakerName("S1")).toBe("Speaker 1");
    expect(defaultRemoteSpeakerName("S12")).toBe("Speaker 12");
    expect(remoteSpeakerColor("S1")).toBe(remoteSpeakerColor("S1"));
    expect(remoteSpeakerColor("S1")).not.toBe(remoteSpeakerColor("S2"));
  });

  it("keys only tagged lines from the other side of an online call", () => {
    expect(remoteKeyOf({ speaker: "Them", speaker_id: "them", speaker_tag: "S2" })).toBe("them:S2");
    expect(remoteKeyOf({ speaker: "Them", speaker_tag: "S2" })).toBe("them:S2");
    expect(remoteKeyOf({ speaker: "Them", speaker_id: "them" })).toBeNull();
    // In-person: the diarized speaker_id names the person itself.
    expect(remoteKeyOf({ speaker: "Them", speaker_id: "speaker_1", speaker_tag: "S2" })).toBeNull();
    expect(remoteKeyOf({ speaker: "User", speaker_tag: "S1" })).toBeNull();
  });

  it("labels AI context lines by person and keeps You/Them for the rest", () => {
    const names: Record<string, string> = { "them:S1": "Erin", speaker_0: "Dana" };
    const nameOf = (key: string) => names[key];
    expect(assistSpeakerLabel({ speaker: "Them", speaker_id: "them", speaker_tag: "S1" }, nameOf)).toBe("Erin");
    expect(assistSpeakerLabel({ speaker: "Them", speaker_id: "them", speaker_tag: "S3" }, nameOf)).toBe("Speaker 3");
    expect(assistSpeakerLabel({ speaker: "Them", speaker_id: "speaker_0", speaker_tag: "S1" }, nameOf)).toBe("Dana");
    expect(assistSpeakerLabel({ speaker: "Them", speaker_id: "them" }, nameOf)).toBe("Them");
    expect(assistSpeakerLabel({ speaker: "User", speaker_id: "you" }, nameOf)).toBe("User");
  });

  it("names a remote speaker in a meeting's speaker list", () => {
    const added = withSpeakerName(undefined, "them:S2", "Erin");
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ id: "them:S2", display_name: "Erin", source: "remote_tag", color: remoteSpeakerColor("S2") });
    const renamed = withSpeakerName(added, "them:S2", "Erin K");
    expect(renamed).toHaveLength(1);
    expect(renamed[0].display_name).toBe("Erin K");
  });
});

describe("effectiveSpeakerKey", () => {
  it("groups a tagged remote voice by its them:<tag> key and everything else by speaker id or side", () => {
    expect(effectiveSpeakerKey({ speaker: "Them", speaker_id: "them", speaker_tag: "S2" })).toBe("them:S2");
    expect(effectiveSpeakerKey({ speaker: "Them", speaker_id: "them" })).toBe("them");
    expect(effectiveSpeakerKey({ speaker: "Them", speaker_id: "0", speaker_tag: "S1" })).toBe("0"); // in person: the id names the person
    expect(effectiveSpeakerKey({ speaker: "User", speaker_id: "you", speaker_tag: "S1" })).toBe("you");
    expect(effectiveSpeakerKey({ speaker: "User" })).toBe("you");
    expect(effectiveSpeakerKey({ speaker: "Them" })).toBe("them");
    expect(effectiveSpeakerKey({ speaker: "Room" })).toBe("Room");
  });
});

describe("a line given to another person of a saved meeting", () => {
  const line = { speaker: "Them", speaker_id: "them", speaker_tag: "S1" };

  it("reads a key like the backend does", () => {
    expect(keyParts("them:S8")).toEqual({ speaker_id: "them", speaker_tag: "S8" });
    expect(keyParts("speaker_1")).toEqual({ speaker_id: "speaker_1", speaker_tag: "S2" });
    expect(keyParts("manual_ab")).toEqual({ speaker_id: "manual_ab", speaker_tag: "ab" });
  });

  it("reads as the person it was given to, and as it was saved when asked", () => {
    const moved = { ...line, edited_speaker_key: "them:S8" };
    expect(lineIdentity(moved)).toEqual({ speaker: "Them", speaker_id: "them", speaker_tag: "S8" });
    expect(lineIdentity(moved, true)).toEqual({ speaker: "Them", speaker_id: "them", speaker_tag: "S1" });
    expect(remoteKeyOf(moved)).toBe("them:S8");
    expect(remoteKeyOf(moved, true)).toBe("them:S1");
    expect(effectiveSpeakerKey(moved)).toBe("them:S8");
    expect(effectiveSpeakerKey({ speaker: "Them" , edited_speaker_key: "them:S8" })).toBe("them:S8");
    expect(effectiveSpeakerKey({ speaker: "Them", speaker_id: "them", edited_speaker_key: "speaker_1" })).toBe("speaker_1");
  });

  it("a side set by hand drops the person, and a key wins over it", () => {
    expect(lineIdentity({ ...line, edited_speaker: "Them" })).toEqual({ speaker: "Them" });
    expect(lineIdentity({ ...line, edited_speaker: "Them", edited_speaker_key: "them:S2" })).toEqual({ speaker: "Them", speaker_id: "them", speaker_tag: "S2" });
  });

  it("labels the AI context by the person it was given to", () => {
    const nameOf = (key: string) => (key === "them:S8" ? "Erin" : undefined);
    expect(assistSpeakerLabel({ ...line, edited_speaker_key: "them:S8" }, nameOf)).toBe("Erin");
    expect(assistSpeakerLabel({ ...line, edited_speaker_key: "them:S9" }, nameOf)).toBe("Speaker 9");
  });
});
