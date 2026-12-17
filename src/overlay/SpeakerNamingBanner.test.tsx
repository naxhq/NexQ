import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TranscriptSegment } from "../lib/types";

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {}, emit: async () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
const ipc = vi.hoisted(() => ({
  setLinesByHand: vi.fn(async (..._a: unknown[]) => {}),
  setSpeakerJoined: vi.fn(async (..._a: unknown[]) => {}),
  liveSpeakerNamed: vi.fn(async (..._a: unknown[]) => {}),
}));
vi.mock("../lib/ipc", () => ({
  setLinesByHand: (...a: unknown[]) => ipc.setLinesByHand(...a),
  setSpeakerJoined: (...a: unknown[]) => ipc.setSpeakerJoined(...a),
  liveSpeakerNamed: (...a: unknown[]) => ipc.liveSpeakerNamed(...a),
}));

import { SpeakerNamingBanner } from "./SpeakerNamingBanner";
import { processSpeaker } from "../hooks/useTranscript";
import { useSpeakerStore } from "../stores/speakerStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import { countedWords } from "../lib/countedWords";

const room = (id: string, text: string, who: string, tag: string): TranscriptSegment => ({
  id, text, speaker: "Them", speaker_id: who, speaker_tag: tag, timestamp_ms: 1000, is_final: true, confidence: 1,
});
const arrive = (s: TranscriptSegment) => useTranscriptStore.getState().updateInterimSegment(processSpeaker(s, true)!);

beforeEach(() => {
  useTranscriptStore.getState().clearSegments();
  useSpeakerStore.getState().reset();
  countedWords.clear();
  useSpeakerStore.getState().addSpeaker("speaker_0");
  arrive(room("a", "first words", "speaker_0", "S1"));
  // A second voice is detected: the card asks who it is.
  arrive(room("b", "second voice", "speaker_1", "S2"));
});
afterEach(cleanup);

describe("Actually this is...", () => {
  it("moves all lines of the new speaker to the person, and what it says later too", async () => {
    render(<SpeakerNamingBanner />);
    expect(useSpeakerStore.getState().pendingNaming).toBe("speaker_1");
    await userEvent.click(screen.getByRole("button", { name: "Speaker 1" }));
    const transcript = useTranscriptStore.getState();
    expect(transcript.segments.map((s) => [s.speaker_id, s.speaker_tag])).toEqual([["speaker_0", "S1"], ["speaker_0", "S1"]]);
    expect(useSpeakerStore.getState().pendingNaming).toBeNull();
    expect(ipc.setSpeakerJoined).toHaveBeenCalledWith("S2", "S1");
    // The voice speaks again: the line comes back as Speaker 1, counted for Speaker 1, and nobody is asked about it.
    act(() => arrive(room("c", "more of it", "speaker_1", "S2")));
    expect(useTranscriptStore.getState().segments[2]).toMatchObject({ speaker_id: "speaker_0", speaker_tag: "S1" });
    expect(useSpeakerStore.getState().speakers.speaker_0.stats).toMatchObject({ segment_count: 3, word_count: 7 });
    expect(useSpeakerStore.getState().pendingNaming).toBeNull();
    // Hidden, not deleted, and not counted.
    expect(useSpeakerStore.getState().speakers.speaker_1.joined_into).toBe("speaker_0");
    expect(useSpeakerStore.getState().getAllSpeakers().map((s) => s.id)).toEqual(["speaker_0"]);
  });
});
