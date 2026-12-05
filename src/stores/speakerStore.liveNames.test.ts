import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LivePersonRef, SpeakerPersonMatchedEvent } from "../lib/types";

const ipc = vi.hoisted(() => ({
  liveSpeakerNamed: vi.fn(async (..._a: unknown[]) => {}),
  liveSpeakerConfirm: vi.fn(async (..._a: unknown[]) => {}),
  liveSpeakerReject: vi.fn(async (..._a: unknown[]) => {}),
}));
vi.mock("../lib/ipc", () => ({
  liveSpeakerNamed: (...a: unknown[]) => ipc.liveSpeakerNamed(...a),
  liveSpeakerConfirm: (...a: unknown[]) => ipc.liveSpeakerConfirm(...a),
  liveSpeakerReject: (...a: unknown[]) => ipc.liveSpeakerReject(...a),
}));

import { useSpeakerStore } from "./speakerStore";
import { useConfigStore } from "./configStore";

const alice: LivePersonRef = { id: "p-alice", name: "Alice", color: "#112233", is_self: false };
const bob: LivePersonRef = { id: "p-bob", name: "Bob", color: "#445566", is_self: false };
const me: LivePersonRef = { id: "you", name: "You", color: "#778899", is_self: true };

const match = (band: SpeakerPersonMatchedEvent["band"], person: LivePersonRef | null, speaker_id = "them:S2"): SpeakerPersonMatchedEvent => ({
  speaker_id,
  band,
  person,
  score: person ? 0.8 : null,
});
const speaker = (id = "them:S2") => useSpeakerStore.getState().speakers[id];
const store = () => useSpeakerStore.getState();

const initial = useConfigStore.getState();
const recognize = (recognizePeople: boolean) => useConfigStore.setState({ speakers: { enabled: true, localOnly: false, recognizePeople } });

beforeEach(() => {
  store().reset();
  recognize(true);
  for (const fn of Object.values(ipc)) fn.mockClear();
});
afterEach(() => {
  store().reset();
  useConfigStore.setState({ speakers: initial.speakers });
});

describe("a live match names the speaker, as a match", () => {
  it("shows the person's name and color, and remembers what it replaced", () => {
    store().ensureRemoteSpeaker("S2");
    const before = speaker();
    store().applyMatch(match("high", alice));
    expect(speaker().display_name).toBe("Alice");
    expect(speaker().color).toBe("#112233");
    expect(speaker().live_match).toMatchObject({ band: "high", id: "p-alice", placeholder: before.display_name, placeholder_color: before.color });
    expect(speaker().typed).toBeUndefined();
  });

  it("creates the remote speaker when the match comes before any line", () => {
    store().applyMatch(match("high", alice, "them:S3"));
    expect(speaker("them:S3").display_name).toBe("Alice");
  });

  it("changes to another person with the same placeholder, and never loses what the speaker was called", () => {
    store().ensureRemoteSpeaker("S2");
    const before = speaker();
    store().applyMatch(match("high", alice));
    store().applyMatch(match("high", bob));
    expect(speaker().display_name).toBe("Bob");
    expect(speaker().live_match?.placeholder).toBe(before.display_name);
  });

  it("answers the question card of that speaker by itself", () => {
    store().ensureRemoteSpeaker("S2");
    useSpeakerStore.setState({ pendingNaming: "them:S2" });
    store().applyMatch(match("high", alice));
    expect(store().pendingNaming).toBeNull();
  });

  it("tells a match with your own voice apart", () => {
    store().addSpeaker("speaker_1");
    store().applyMatch(match("high", me, "speaker_1"));
    expect(speaker("speaker_1")?.live_match?.is_self).toBe(true);
  });
});

describe("a name you typed is never touched", () => {
  it("keeps the typed name against a high match and a suggestion", () => {
    store().ensureRemoteSpeaker("S2");
    store().renameSpeaker("them:S2", "Dana");
    store().applyMatch(match("high", alice));
    store().applyMatch(match("mid", bob));
    expect(speaker().display_name).toBe("Dana");
    expect(speaker().live_match).toBeUndefined();
    expect(speaker().live_suggestion).toBeUndefined();
  });

  it("tells the backend, so it stops matching that voice", () => {
    store().ensureRemoteSpeaker("S2");
    store().renameSpeaker("them:S2", "Dana");
    return vi.waitFor(() => expect(ipc.liveSpeakerNamed).toHaveBeenCalledWith("them:S2", "Dana"));
  });

  it("typing over a match makes the typed name win and gives back the speaker's own color", () => {
    store().ensureRemoteSpeaker("S2");
    const before = speaker();
    store().applyMatch(match("high", alice));
    store().renameSpeaker("them:S2", "Alicia");
    expect(speaker().display_name).toBe("Alicia");
    expect(speaker().live_match).toBeUndefined();
    expect(speaker().typed).toBe(true);
    expect(speaker().color).toBe(before.color);
  });

  it("tells the backend nothing while Recognize people is off", async () => {
    recognize(false);
    store().ensureRemoteSpeaker("S2");
    store().renameSpeaker("them:S2", "Dana");
    expect(speaker().display_name).toBe("Dana");
    // the call is made after a lazy import: give it every chance to happen
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ipc.liveSpeakerNamed).not.toHaveBeenCalled();
  });

  it("does not tell the backend about a speaker that does not exist", () => {
    store().renameSpeaker("them:S9", "Nobody");
    expect(ipc.liveSpeakerNamed).not.toHaveBeenCalled();
  });
});

describe("Alice? waits for a yes or a no", () => {
  beforeEach(() => {
    store().ensureRemoteSpeaker("S2");
  });

  it("a fair match changes no name", () => {
    const before = speaker().display_name;
    store().applyMatch(match("mid", alice));
    expect(speaker().display_name).toBe(before);
    expect(speaker().live_suggestion).toEqual(alice);
    expect(speaker().live_match).toBeUndefined();
  });

  it("a fair match never replaces a name already matched", () => {
    store().applyMatch(match("high", alice));
    store().applyMatch(match("mid", bob));
    expect(speaker().display_name).toBe("Alice");
    expect(speaker().live_suggestion).toBeUndefined();
  });

  it("a high match replaces the question", () => {
    store().applyMatch(match("mid", alice));
    store().applyMatch(match("high", alice));
    expect(speaker().live_suggestion).toBeUndefined();
    expect(speaker().display_name).toBe("Alice");
  });

  it("yes names the speaker and tells the backend which person", async () => {
    store().applyMatch(match("mid", alice));
    store().confirmSuggestion("them:S2");
    expect(speaker().display_name).toBe("Alice");
    expect(speaker().live_match?.band).toBe("confirmed");
    expect(speaker().live_suggestion).toBeUndefined();
    await vi.waitFor(() => expect(ipc.liveSpeakerConfirm).toHaveBeenCalledWith("them:S2", "p-alice"));
  });

  it("a confirmed name is never changed by a later match", () => {
    store().applyMatch(match("mid", alice));
    store().confirmSuggestion("them:S2");
    store().applyMatch(match("high", bob));
    store().applyMatch(match("none", null));
    expect(speaker().display_name).toBe("Alice");
  });

  it("no clears the question and tells the backend which person", async () => {
    const before = speaker().display_name;
    store().applyMatch(match("mid", alice));
    store().rejectSuggestion("them:S2");
    expect(speaker().live_suggestion).toBeUndefined();
    expect(speaker().display_name).toBe(before);
    await vi.waitFor(() => expect(ipc.liveSpeakerReject).toHaveBeenCalledWith("them:S2", "p-alice"));
  });

  it("yes and no with nothing asked do nothing", () => {
    store().confirmSuggestion("them:S2");
    store().rejectSuggestion("them:S2");
    expect(ipc.liveSpeakerConfirm).not.toHaveBeenCalled();
    expect(ipc.liveSpeakerReject).not.toHaveBeenCalled();
  });

  it("the end of an offer clears the question but keeps a name that is shown", () => {
    store().applyMatch(match("mid", alice));
    store().applyMatch(match("none", null));
    expect(speaker().live_suggestion).toBeUndefined();
    store().applyMatch(match("high", alice));
    store().applyMatch(match("none", null));
    expect(speaker().display_name).toBe("Alice");
  });
});
