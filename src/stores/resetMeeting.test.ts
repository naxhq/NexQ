// The overlay window keeps its own stores between meetings; a new meeting must
// start from nothing there (it used to show every earlier meeting's transcript).

import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, onKeyChange: async () => () => {} }),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));

import { initMeetingSpeakers, resetMeetingScopedStores } from "./resetMeeting";
import { useTranscriptStore } from "./transcriptStore";
import { useSpeakerStore } from "./speakerStore";
import { useStreamStore } from "./streamStore";
import { useConfigStore } from "./configStore";

describe("resetMeetingScopedStores", () => {
  it("clears the previous meeting's transcript, speakers and answers", async () => {
    useTranscriptStore.getState().appendSegment({
      id: "them_1_acc_1",
      text: "Last meeting's line",
      speaker: "Them",
      speaker_id: "them",
      timestamp_ms: 1_000,
      is_final: true,
      confidence: 0.9,
    });
    useSpeakerStore.getState().addSpeaker("speaker_16");
    useStreamStore.setState({ currentContent: "old answer" });

    await resetMeetingScopedStores();
    initMeetingSpeakers("online");

    expect(useTranscriptStore.getState().segments).toEqual([]);
    expect(useStreamStore.getState().currentContent).toBe("");
    expect(useStreamStore.getState().responseHistory).toEqual([]);
    expect(useSpeakerStore.getState().speakerOrder).toEqual(["you", "them"]);
  });
});

describe("initMeetingSpeakers in person", () => {
  const room = (stt_provider: string, model: string) => {
    const config = useConfigStore.getState();
    useConfigStore.setState({
      speakers: { enabled: true, localOnly: false, recognizePeople: false },
      sttProvider: stt_provider as never,
      meetingAudioConfig: undefined as never,
      deepgramConfig: { ...config.deepgramConfig, model },
    });
  };

  it("tells speakers apart with Deepgram Nova", () => {
    room("deepgram", "nova-3");
    expect(initMeetingSpeakers("in_person")).toBe(true);
  });

  it("uses a single Room with Deepgram Flux, which can't tell speakers apart", () => {
    room("deepgram", "flux-general-en");
    expect(initMeetingSpeakers("in_person")).toBe(false);
  });
});

describe("initMeetingSpeakers in person with local speaker detection", () => {
  const room = (local: boolean, ready: boolean, stt_provider: string) => {
    const config = useConfigStore.getState();
    useConfigStore.setState({
      speakers: { enabled: local, localOnly: false, recognizePeople: false },
      speakerModelReady: ready,
      sttProvider: stt_provider as never,
      meetingAudioConfig: undefined as never,
      deepgramConfig: { ...config.deepgramConfig, model: "nova-3" },
    });
  };

  it("tells speakers apart on the PC when the setting is on and the model is there", () => {
    room(true, true, "whisper_cpp");
    expect(initMeetingSpeakers("in_person")).toBe(true);
  });

  it("stays a single Room when the setting is off or the model is missing", () => {
    room(false, true, "whisper_cpp");
    expect(initMeetingSpeakers("in_person")).toBe(false);
    room(true, false, "whisper_cpp");
    expect(initMeetingSpeakers("in_person")).toBe(false);
  });

  it("cannot reach Web Speech, which runs in the browser engine", () => {
    room(true, true, "web_speech");
    expect(initMeetingSpeakers("in_person")).toBe(false);
  });
});

describe("initMeetingSpeakers in person follows the Room engine, not the You engine", () => {
  const audio = (you: string, them: string) =>
    ({
      you: { role: "You", device_id: "default", is_input_device: true, stt_provider: you },
      them: { role: "Them", device_id: "default", is_input_device: true, stt_provider: them },
      recording_enabled: false,
      preset_name: null,
    }) as never;
  const set = (over: Record<string, unknown>) => {
    const config = useConfigStore.getState();
    useConfigStore.setState({
      speakers: { enabled: true, localOnly: false, recognizePeople: false },
      speakerModelReady: false,
      deepgramConfig: { ...config.deepgramConfig, model: "nova-3" },
      ...over,
    });
  };

  it("a Deepgram You engine does not name the room's speakers when the Room runs on Parakeet without the voice model", () => {
    set({ meetingAudioConfig: audio("deepgram", "parakeet_tdt") });
    expect(initMeetingSpeakers("in_person")).toBe(false);
  });

  it("a Parakeet room is told apart on this PC when the voice model is there, whatever You uses", () => {
    set({ meetingAudioConfig: audio("web_speech", "parakeet_tdt"), speakerModelReady: true });
    expect(initMeetingSpeakers("in_person")).toBe(true);
  });

  it("a Deepgram Nova room is told apart by Deepgram, a Web Speech You engine changes nothing", () => {
    set({ meetingAudioConfig: audio("web_speech", "deepgram") });
    expect(initMeetingSpeakers("in_person")).toBe(true);
  });

  it("Only on this PC keeps the Deepgram room local, so it needs the voice model", () => {
    set({ meetingAudioConfig: audio("web_speech", "deepgram"), speakers: { enabled: true, localOnly: true, recognizePeople: false } });
    expect(initMeetingSpeakers("in_person")).toBe(false);
  });
});
