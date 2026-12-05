import { beforeEach, describe, expect, it } from "vitest";
import { askedByForRequest, askerKeyOf, resolveAsker } from "./questionAsker";
import { useSpeakerStore } from "../stores/speakerStore";

const speakers = () => useSpeakerStore.getState().speakers;

beforeEach(() => {
  useSpeakerStore.getState().reset();
});

describe("askerKeyOf", () => {
  it("is the remote tag of an online line, the diarized person of a room line, else the side", () => {
    expect(askerKeyOf({ speaker: "Them", speaker_id: "them", speaker_tag: "S2" })).toBe("them:S2");
    expect(askerKeyOf({ speaker: "Them", speaker_id: "speaker_1", speaker_tag: "S2" })).toBe("speaker_1");
    expect(askerKeyOf({ speaker: "Them", speaker_id: "room" })).toBe("room");
    expect(askerKeyOf({ speaker: "Them" })).toBe("them");
  });

  it("is nothing for your own line or a speaker that is not known yet", () => {
    expect(askerKeyOf({ speaker: "User", speaker_id: "you" })).toBeNull();
    expect(askerKeyOf({ speaker: "Them", speaker_id: "__pending" })).toBeNull();
  });
});

describe("resolveAsker", () => {
  it("says nothing for one unnamed voice on the other side (no 'Them asked' on every card)", () => {
    useSpeakerStore.getState().initForOnline();
    expect(resolveAsker("them", speakers())).toBeNull();
    useSpeakerStore.getState().ensureRemoteSpeaker("S1");
    expect(resolveAsker("them:S1", speakers())).toBeNull();
    useSpeakerStore.getState().initForInPerson(false);
    expect(resolveAsker("room", speakers())).toBeNull();
  });

  it("names an unnamed person only when two or more people speak on that side", () => {
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().ensureRemoteSpeaker("S1");
    useSpeakerStore.getState().ensureRemoteSpeaker("S2");
    expect(resolveAsker("them:S2", speakers())).toMatchObject({ name: "Speaker 2", named: false });
    useSpeakerStore.getState().initForInPerson(true);
    useSpeakerStore.getState().addSpeaker("speaker_0");
    expect(resolveAsker("speaker_0", speakers())).toBeNull();
    useSpeakerStore.getState().addSpeaker("speaker_1");
    expect(resolveAsker("speaker_1", speakers())).toMatchObject({ name: "Speaker 2", named: false });
  });

  it("always names a person who has a name, with their color", () => {
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().ensureRemoteSpeaker("S1");
    useSpeakerStore.getState().renameSpeaker("them:S1", "Alice");
    const asker = resolveAsker("them:S1", speakers());
    expect(asker).toMatchObject({ key: "them:S1", name: "Alice", named: true });
    expect(asker?.color).toBeTruthy();
  });

  it("a renamed 'Them' counts as a name (the one interviewer)", () => {
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().renameSpeaker("them", "Dana");
    expect(resolveAsker("them", speakers())).toMatchObject({ name: "Dana", named: true });
  });

  it("follows a name given after the question was asked", () => {
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().ensureRemoteSpeaker("S1");
    useSpeakerStore.getState().ensureRemoteSpeaker("S2");
    const key = "them:S2";
    expect(resolveAsker(key, speakers())?.name).toBe("Speaker 2");
    useSpeakerStore.getState().renameSpeaker(key, "Bob");
    expect(resolveAsker(key, speakers())?.name).toBe("Bob");
  });

  it("is nothing for a speaker the store no longer has, or no key", () => {
    useSpeakerStore.getState().initForOnline();
    expect(resolveAsker("them:S9", speakers())).toBeNull();
    expect(resolveAsker(null, speakers())).toBeNull();
    expect(resolveAsker(undefined, speakers())).toBeNull();
  });
});

describe("askedByForRequest", () => {
  const q = (text: string, speakerKey: string | null, extra: object = {}) => ({ text, speakerKey, assisted: false, ...extra });

  function twoPeople() {
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().ensureRemoteSpeaker("S1");
    useSpeakerStore.getState().ensureRemoteSpeaker("S2");
    useSpeakerStore.getState().renameSpeaker("them:S1", "Alice");
  }

  it("is the name of whoever asked the question being answered, matched by its words", () => {
    twoPeople();
    const questions = [q("What about the budget?", "them:S1"), q("Who owns QA?", "them:S2")];
    expect(askedByForRequest("Assist", "what about the budget", questions, speakers())).toBe("Alice");
    expect(askedByForRequest("Assist", "Who owns QA?", questions, speakers())).toBe("Speaker 2");
  });

  it("is the open card for an Assist with no question, and nothing for an answered or held card", () => {
    twoPeople();
    expect(askedByForRequest("Assist", undefined, [q("What about the budget?", "them:S1")], speakers())).toBe("Alice");
    expect(askedByForRequest("Assist", undefined, [q("What about the budget?", "them:S1", { assisted: true })], speakers())).toBeUndefined();
    expect(askedByForRequest("Assist", undefined, [q("What about the budget?", "them:S1", { heldBack: true })], speakers())).toBeUndefined();
  });

  it("is nothing for a typed question, another action, an unnamed single speaker, or an unknown asker", () => {
    twoPeople();
    const questions = [q("What about the budget?", "them:S1")];
    expect(askedByForRequest("Assist", "Something I typed", questions, speakers())).toBeUndefined();
    expect(askedByForRequest("AskQuestion", "What about the budget?", questions, speakers())).toBeUndefined();
    expect(askedByForRequest("Assist", "What about the budget?", [q("What about the budget?", null)], speakers())).toBeUndefined();
    useSpeakerStore.getState().initForOnline();
    expect(askedByForRequest("Assist", "What about the budget?", [q("What about the budget?", "them")], speakers())).toBeUndefined();
  });
});
