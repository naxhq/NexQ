import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {} }),
}));

import { useMeetingStore } from "./meetingStore";
import { useSpeakerStore } from "./speakerStore";
import type { LivePersonRef, Meeting } from "../lib/types";

const calls = new Map<string, Record<string, unknown>>();
const alice: LivePersonRef = { id: "p-alice", name: "Alice", color: "#112233", is_self: false };

beforeAll(() => {
  mockWindows("launcher");
  mockIPC((cmd, args) => {
    calls.set(cmd, args as Record<string, unknown>);
    return [];
  });
});
beforeEach(() => {
  calls.clear();
  useSpeakerStore.getState().reset();
  useMeetingStore.setState({ activeMeeting: { id: "m1", title: "Standup" } as Meeting, isRecording: true });
  useSpeakerStore.getState().ensureRemoteSpeaker("S2");
});
afterEach(() => {
  useMeetingStore.getState().stopTimer();
  useMeetingStore.setState({ activeMeeting: null, currentView: "launcher", isRecording: false });
  useSpeakerStore.getState().reset();
});

async function savedSpeakers(): Promise<Array<{ speaker_id: string; display_name: string; color: string | null }>> {
  await useMeetingStore.getState().endMeetingFlow();
  const json = calls.get("save_meeting_speakers")?.speakersJson as string | undefined;
  expect(json).toBeDefined();
  return JSON.parse(json as string);
}

describe("saving the speakers of a meeting that had live matches", () => {
  it("saves a matched name as the name it replaced, so the match is not mistaken for a typed name", async () => {
    const before = useSpeakerStore.getState().speakers["them:S2"];
    useSpeakerStore.getState().applyMatch({ speaker_id: "them:S2", band: "high", person: alice, score: 0.8 });
    const saved = await savedSpeakers();
    const row = saved.find((s) => s.speaker_id === "them:S2");
    expect(row?.display_name).toBe(before.display_name);
    expect(row?.color).toBe(before.color);
  });

  it("saves a name you typed over a match as typed", async () => {
    useSpeakerStore.getState().applyMatch({ speaker_id: "them:S2", band: "high", person: alice, score: 0.8 });
    useSpeakerStore.getState().renameSpeaker("them:S2", "Alicia");
    const saved = await savedSpeakers();
    expect(saved.find((s) => s.speaker_id === "them:S2")?.display_name).toBe("Alicia");
  });

  it("saves a name you accepted from Alice? as it is", async () => {
    useSpeakerStore.getState().applyMatch({ speaker_id: "them:S2", band: "mid", person: alice, score: 0.6 });
    useSpeakerStore.getState().confirmSuggestion("them:S2");
    const saved = await savedSpeakers();
    expect(saved.find((s) => s.speaker_id === "them:S2")?.display_name).toBe("Alice");
  });

  it("saves an unanswered Alice? under the speaker's own name", async () => {
    const before = useSpeakerStore.getState().speakers["them:S2"];
    useSpeakerStore.getState().applyMatch({ speaker_id: "them:S2", band: "mid", person: alice, score: 0.6 });
    const saved = await savedSpeakers();
    expect(saved.find((s) => s.speaker_id === "them:S2")?.display_name).toBe(before.display_name);
  });
});
