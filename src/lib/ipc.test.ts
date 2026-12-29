import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

import { generateAssist, startCapturePerParty, testAzureMaiConnection } from "./ipc";
import type { PartyAudioConfig } from "./types";
import { useTranscriptStore } from "../stores/transcriptStore";

describe("generateAssist", () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockResolvedValue(undefined);
  });

  it("sends a fresh request id and the live transcript by default", async () => {
    useTranscriptStore.setState({
      segments: [
        { id: "a", text: "hello", speaker: "Them", timestamp_ms: 1, is_final: true },
        { id: "b", text: "partial", speaker: "Them", timestamp_ms: 2, is_final: false },
      ],
    } as never);

    await generateAssist("Assist");
    await generateAssist("Assist");

    const first = invoke.mock.calls[0][1];
    const second = invoke.mock.calls[1][1];
    expect(invoke.mock.calls[0][0]).toBe("generate_assist");
    expect(typeof first.requestId).toBe("string");
    expect(first.requestId).not.toBe(second.requestId);
    expect(JSON.parse(first.transcriptSegments)).toEqual([
      { id: "a", text: "hello", speaker: "Them", timestamp_ms: 1 },
      { id: "b", text: "partial", speaker: "Them (interim)", timestamp_ms: 2 },
    ]);
  });

  it("sends the source pills only when the caller has them (no pills = automatic = no sources)", async () => {
    useTranscriptStore.setState({ segments: [] } as never);
    await generateAssist("Assist");
    expect("sources" in invoke.mock.calls[0][1]).toBe(false);
    await generateAssist("Assist", "Who is Dana?", { sources: { library: true, tools: false } });
    expect(invoke.mock.calls[1][1].sources).toEqual({ library: true, tools: false });
  });

  it("marks an automatic summary as background, and leaves every other request without the flag", async () => {
    useTranscriptStore.setState({ segments: [] } as never);
    await generateAssist("MeetingSummary", undefined, { pastMeetingId: "m1", background: true });
    await generateAssist("MeetingSummary", undefined, { pastMeetingId: "m1" });
    expect(invoke.mock.calls[0][1].background).toBe(true);
    expect("background" in invoke.mock.calls[1][1]).toBe(false);
  });

  it("names the picked transcript lines by id and sends no text of them in the question", async () => {
    useTranscriptStore.setState({ segments: [{ id: "a", text: "hello", speaker: "Them", timestamp_ms: 1, is_final: true }] } as never);
    await generateAssist("Assist", undefined, { selectedSegmentIds: ["a"] });
    expect(invoke.mock.calls[0][1].selectedSegmentIds).toEqual(["a"]);
    expect(invoke.mock.calls[0][1].customQuestion).toBeUndefined();
    await generateAssist("Assist");
    await generateAssist("Assist", undefined, { selectedSegmentIds: [] });
    expect("selectedSegmentIds" in invoke.mock.calls[1][1]).toBe(false);
    expect("selectedSegmentIds" in invoke.mock.calls[2][1]).toBe(false);
  });

  it("sends the latest interim extension without changing stored finals", async () => {
    const segment = { id: "a", text: "hello", pending_text: "hello world", speaker: "User", timestamp_ms: 1, is_final: true };
    useTranscriptStore.setState({ segments: [segment] } as never);
    await generateAssist("Assist");
    expect(JSON.parse(invoke.mock.calls[0][1].transcriptSegments)).toEqual([
      { id: "a", text: "hello world", speaker: "You (interim)", timestamp_ms: 1 },
    ]);
    expect(useTranscriptStore.getState().segments[0]).toEqual(segment);
  });

  it("sends who asked a tracked question, by the name the speaker has now", async () => {
    const { useSpeakerStore } = await import("../stores/speakerStore");
    const { useQuestionStore } = await import("../stores/questionStore");
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().ensureRemoteSpeaker("S1");
    useSpeakerStore.getState().ensureRemoteSpeaker("S2");
    useTranscriptStore.setState({ segments: [] } as never);
    useQuestionStore.getState().clear();
    useQuestionStore.getState().addQuestion(
      { text: "What about the budget?", confidence: 1, timestamp_ms: 1, source: "Them", speakerKey: "them:S1" }, "l1");

    await generateAssist("Assist", "What about the budget?");
    expect(invoke.mock.calls[0][1].askedBy).toBe("Speaker 1");
    // named after the question was heard: the next request carries the name
    useSpeakerStore.getState().renameSpeaker("them:S1", "Alice");
    await generateAssist("Assist", "What about the budget?");
    expect(invoke.mock.calls[1][1].askedBy).toBe("Alice");
    // not for a typed question, another action, a past meeting, an Assist with no question
    // (the backend answers its own detected question, which may not be the open card's) or picked lines
    await generateAssist("Assist", "Something typed");
    await generateAssist("AskQuestion", "What about the budget?");
    await generateAssist("Assist", "What about the budget?", { pastMeetingId: "m1" });
    await generateAssist("Assist");
    await generateAssist("Assist", undefined, { selectedSegmentIds: ["l1"] });
    await generateAssist("Assist", "What about the budget?", { selectedSegmentIds: ["l1"] });
    for (const n of [2, 3, 4, 5, 6, 7]) expect("askedBy" in invoke.mock.calls[n][1]).toBe(false);
    useQuestionStore.getState().clear();
  });

  it("sends nothing for the one unnamed voice of a 1:1 call", async () => {
    const { useSpeakerStore } = await import("../stores/speakerStore");
    const { useQuestionStore } = await import("../stores/questionStore");
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().ensureRemoteSpeaker("S1");
    useTranscriptStore.setState({ segments: [] } as never);
    useQuestionStore.getState().clear();
    useQuestionStore.getState().addQuestion(
      { text: "What about the budget?", confidence: 1, timestamp_ms: 1, source: "Them", speakerKey: "them:S1" }, "l1");
    await generateAssist("Assist", "What about the budget?");
    expect("askedBy" in invoke.mock.calls[0][1]).toBe(false);
    useQuestionStore.getState().clear();
  });

  it("labels diarized remote lines with their person's name for the AI", async () => {
    const { useSpeakerStore } = await import("../stores/speakerStore");
    useSpeakerStore.getState().initForOnline();
    useSpeakerStore.getState().ensureRemoteSpeaker("S1");
    useSpeakerStore.getState().ensureRemoteSpeaker("S2");
    useSpeakerStore.getState().renameSpeaker("them:S1", "Erin");
    useTranscriptStore.setState({
      segments: [
        { id: "a", text: "We ship", speaker: "Them", speaker_id: "them", speaker_tag: "S1", timestamp_ms: 1, is_final: true },
        { id: "b", text: "Agreed", speaker: "Them", speaker_id: "them", speaker_tag: "S2", timestamp_ms: 2, is_final: true },
        { id: "c", text: "Great", speaker: "User", speaker_id: "you", timestamp_ms: 3, is_final: true },
        { id: "d", text: "Plain", speaker: "Them", speaker_id: "them", timestamp_ms: 4, is_final: true },
      ],
    } as never);

    await generateAssist("Assist");

    const sent = JSON.parse(invoke.mock.calls[0][1].transcriptSegments);
    expect(sent.map((s: { speaker: string }) => s.speaker)).toEqual(["Erin", "Speaker 2", "User", "Them"]);
  });

  it("uses the caller's request id and transcript segments", async () => {
    const segments = [{ id: "s1", text: "past", speaker: "You", timestamp_ms: 5 }];

    await generateAssist("BookmarkSuggestions", "Find moments", {
      requestId: "req-42",
      transcriptSegments: segments,
    });

    expect(invoke).toHaveBeenCalledWith("generate_assist", {
      mode: "BookmarkSuggestions",
      customQuestion: "Find moments",
      transcriptSegments: JSON.stringify(segments),
      requestId: "req-42",
    });
  });

  it("sends a picked scope, and nothing for the default", async () => {
    const scope = { kind: "minutes" as const, since_ms: 100, minutes: 5, label: "Last 5 min" };
    await generateAssist("Recap", undefined, { requestId: "r", scope });
    expect(invoke.mock.calls[0][1].scope).toEqual(scope);

    await generateAssist("Recap", undefined, { scope: { kind: "default", since_ms: null, label: "" } });
    await generateAssist("Recap", undefined, { scope: null });
    expect("scope" in invoke.mock.calls[1][1]).toBe(false);
    expect("scope" in invoke.mock.calls[2][1]).toBe(false);
  });
});

describe("startCapturePerParty", () => {
  const you: PartyAudioConfig = { role: "You", device_id: "Mic", is_input_device: true, stt_provider: "cartesia" };
  const them: PartyAudioConfig = { role: "Them", device_id: "Room mic", is_input_device: true, stt_provider: "cartesia" };

  beforeEach(() => {
    invoke.mockReset();
    invoke.mockResolvedValue(undefined);
  });

  it("asks the backend to skip the You transcriber when told to", async () => {
    await startCapturePerParty(you, them, { meetingId: "live", skipYouStt: true });
    expect(invoke).toHaveBeenCalledWith("start_capture_per_party", {
      youConfig: JSON.stringify(you),
      themConfig: JSON.stringify(them),
      meetingId: "live",
      skipYouStt: true,
    });
  });

  it("starts both transcribers by default", async () => {
    await startCapturePerParty(you, them, { meetingId: "live" });
    expect(invoke.mock.calls[0][1].skipYouStt).toBe(false);
  });
});

describe("testAzureMaiConnection", () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockResolvedValue(true);
  });

  it("uses the dedicated command with key and region in camel case", async () => {
    await expect(testAzureMaiConnection("speech-key", "swedencentral")).resolves.toBe(true);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("test_azure_mai_connection", {
      key: "speech-key",
      region: "swedencentral",
    });
  });
});
