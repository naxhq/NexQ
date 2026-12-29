import { act, cleanup, renderHook } from "@testing-library/react";
import { emit } from "@tauri-apps/api/event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setPartyLanguage, startCapturePerParty, stopCapture } from "../lib/ipc";
import type { MeetingAudioConfig } from "../lib/types";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { BackendError } from "../lib/backendMessage";
import { setLanguage } from "../i18n";
import { useAudioConfigSync } from "./useAudioConfigSync";

const listeners = vi.hoisted(() => new Map<string, (e: { payload: unknown }) => void>());
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  startCapturePerParty: vi.fn(),
  setPartyLanguage: vi.fn(),
  stopCapture: vi.fn(),
}));
vi.mock("@tauri-apps/api/event", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tauri-apps/api/event")>()),
  emit: vi.fn(async () => {}),
  listen: vi.fn(async (name: string, handler: (e: { payload: unknown }) => void) => {
    listeners.set(name, handler);
    return () => listeners.delete(name);
  }),
}));

// What Rust sends back for a refused swap: a code and the side (the text is only its English fallback).
const REFUSAL = new BackendError({
  code: "stt.autoDetect.refused",
  params: { name: "Azure Speech", side: "You" },
  message: "Auto-detect doesn't work with Azure Speech, used for You. Choose Deepgram Nova-3 for that side, or pick a language.",
});

const config: MeetingAudioConfig = {
  you: { role: "You", device_id: "default", is_input_device: true, stt_provider: "deepgram" },
  them: { role: "Them", device_id: "default", is_input_device: false, stt_provider: "deepgram" },
  recording_enabled: true,
  preset_name: null,
};
const changed: MeetingAudioConfig = {
  ...config,
  you: { ...config.you, stt_provider: "azure_speech" },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(setPartyLanguage).mockResolvedValue(true);
  vi.useFakeTimers();
  useMeetingStore.setState({ activeMeeting: { id: "live" } as import("../lib/types").Meeting, isRecording: true, audioMode: "online" });
  useConfigStore.setState({ meetingAudioConfig: config });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useMeetingStore.setState({ activeMeeting: null, isRecording: false });
  useConfigStore.setState({ meetingAudioConfig: null });
});

async function change(next: MeetingAudioConfig) {
  act(() => useConfigStore.setState({ meetingAudioConfig: next }));
  await act(() => vi.advanceTimersByTimeAsync(300));
}

it("tells the user about a refused switch and keeps the running capture's config", async () => {
  vi.mocked(startCapturePerParty).mockRejectedValueOnce(REFUSAL);
  renderHook(() => useAudioConfigSync());

  await change(changed);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
  expect(startCapturePerParty).toHaveBeenCalledWith(changed.you, changed.them, { meetingId: "live", skipYouStt: false });
  expect(stopCapture).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledWith(
    "capture_warning",
    "Auto-detect doesn't work with Azure Speech, used for You. Your meeting keeps its current setup.",
  );

  // Back to what is still running: nothing to restart.
  await change(config);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
});

it("can switch again after a refusal", async () => {
  vi.mocked(startCapturePerParty).mockRejectedValueOnce(REFUSAL).mockResolvedValue(undefined);
  renderHook(() => useAudioConfigSync());

  await change(changed);
  const other: MeetingAudioConfig = { ...config, you: { ...config.you, stt_provider: "groq_whisper" } };
  await change(other);
  expect(startCapturePerParty).toHaveBeenCalledTimes(2);
  expect(startCapturePerParty).toHaveBeenLastCalledWith(other.you, other.them, { meetingId: "live", skipYouStt: false });
});

it("applies a change made while a swap is running once that swap ends", async () => {
  let finishFirst!: () => void;
  vi.mocked(startCapturePerParty)
    .mockImplementationOnce(() => new Promise<void>((resolve) => { finishFirst = resolve; }))
    .mockResolvedValue(undefined);
  renderHook(() => useAudioConfigSync());

  await change(changed);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);

  const later: MeetingAudioConfig = { ...config, you: { ...config.you, stt_provider: "groq_whisper" } };
  await change(later);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1); // first swap still running

  await act(async () => finishFirst());
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(startCapturePerParty).toHaveBeenCalledTimes(2);
  expect(startCapturePerParty).toHaveBeenLastCalledWith(later.you, later.them, { meetingId: "live", skipYouStt: false });
});

it("restarts the whole capture when Rust can't restart a side's language on its own", async () => {
  vi.mocked(startCapturePerParty).mockResolvedValue(undefined);
  vi.mocked(setPartyLanguage).mockResolvedValue(false);
  renderHook(() => useAudioConfigSync());

  // The older config (no language) is what the meeting started with: no swap.
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(startCapturePerParty).not.toHaveBeenCalled();

  const spanishThem: MeetingAudioConfig = { ...config, them: { ...config.them, language: "es-ES" } };
  await change(spanishThem);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
  expect(startCapturePerParty).toHaveBeenLastCalledWith(
    config.you,
    { ...config.them, language: "es-ES" },
    { meetingId: "live", skipYouStt: false },
  );
  expect(vi.mocked(startCapturePerParty).mock.calls[0][0]).not.toHaveProperty("language");

  // Another language on the same side swaps again; the same config doesn't.
  await change({ ...spanishThem, them: { ...spanishThem.them, language: "auto" } });
  expect(startCapturePerParty).toHaveBeenCalledTimes(2);
  await change({ ...spanishThem, them: { ...spanishThem.them, language: "auto" } });
  expect(startCapturePerParty).toHaveBeenCalledTimes(2);
});

it("retries a failure that may have stopped the capture, and says so", async () => {
  vi.mocked(startCapturePerParty).mockRejectedValueOnce("Audio device busy").mockResolvedValue(undefined);
  renderHook(() => useAudioConfigSync());

  await change(changed);
  expect(emit).toHaveBeenCalledWith("capture_warning", "Couldn't switch speech-to-text: Audio device busy");

  await change(config);
  expect(startCapturePerParty).toHaveBeenCalledTimes(2);
  expect(startCapturePerParty).toHaveBeenLastCalledWith(config.you, config.them, { meetingId: "live", skipYouStt: false });
});

const spanishThem: MeetingAudioConfig = { ...config, them: { ...config.them, language: "es-ES" } };

it("restarts only one side's speech-to-text for a language-only change", async () => {
  renderHook(() => useAudioConfigSync());

  await change(spanishThem);
  expect(setPartyLanguage).toHaveBeenCalledTimes(1);
  expect(setPartyLanguage).toHaveBeenCalledWith("them", spanishThem.them, { skipYouStt: false });
  expect(startCapturePerParty).not.toHaveBeenCalled();

  // The other side next: that is one side again, from the config now running.
  const spanishBoth: MeetingAudioConfig = { ...spanishThem, you: { ...spanishThem.you, language: "fr-FR" } };
  await change(spanishBoth);
  expect(setPartyLanguage).toHaveBeenCalledTimes(2);
  expect(setPartyLanguage).toHaveBeenLastCalledWith("you", spanishBoth.you, { skipYouStt: false });
  expect(startCapturePerParty).not.toHaveBeenCalled();

  // What runs now is the new config: going back to it later is no change.
  await change(spanishBoth);
  expect(setPartyLanguage).toHaveBeenCalledTimes(2);
});

it("tells Rust the room is an in-person meeting's other side", async () => {
  useMeetingStore.setState({ audioMode: "in_person" });
  renderHook(() => useAudioConfigSync());

  await change(spanishThem);
  expect(setPartyLanguage).toHaveBeenCalledWith("them", spanishThem.them, { skipYouStt: true });
});

it("restarts the whole capture when a side's provider changes along with a language", async () => {
  vi.mocked(startCapturePerParty).mockResolvedValue(undefined);
  renderHook(() => useAudioConfigSync());

  const both: MeetingAudioConfig = {
    ...config,
    them: { ...config.them, language: "es-ES", stt_provider: "groq_whisper" },
  };
  await change(both);
  expect(setPartyLanguage).not.toHaveBeenCalled();
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
});

it("restarts the whole capture when both sides' languages change at once", async () => {
  vi.mocked(startCapturePerParty).mockResolvedValue(undefined);
  renderHook(() => useAudioConfigSync());

  await change({
    ...config,
    you: { ...config.you, language: "fr-FR" },
    them: { ...config.them, language: "es-ES" },
  });
  expect(setPartyLanguage).not.toHaveBeenCalled();
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
});

it("restarts the whole capture when the replacement provider can't start", async () => {
  vi.mocked(startCapturePerParty).mockResolvedValue(undefined);
  vi.mocked(setPartyLanguage).mockRejectedValueOnce("Failed to start STT: no connection");
  renderHook(() => useAudioConfigSync());

  await change(spanishThem);
  expect(setPartyLanguage).toHaveBeenCalledTimes(1);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
  expect(startCapturePerParty).toHaveBeenLastCalledWith(spanishThem.you, spanishThem.them, { meetingId: "live", skipYouStt: false });
  expect(emit).not.toHaveBeenCalled();
  // The full restart brought the new language up: it is what runs now.
  await change(spanishThem);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
});

it("falls back to the whole capture when the one-side restart fails, or does nothing", async () => {
  vi.mocked(startCapturePerParty).mockResolvedValue(undefined);
  vi.mocked(setPartyLanguage).mockRejectedValueOnce("Audio state lock poisoned").mockResolvedValueOnce(false);
  renderHook(() => useAudioConfigSync());

  await change(spanishThem);
  expect(setPartyLanguage).toHaveBeenCalledTimes(1);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
  expect(startCapturePerParty).toHaveBeenLastCalledWith(spanishThem.you, spanishThem.them, { meetingId: "live", skipYouStt: false });
  expect(emit).not.toHaveBeenCalled();

  // Rust answered false (nothing it could restart): the whole capture again.
  await change({ ...spanishThem, you: { ...spanishThem.you, language: "fr-FR" } });
  expect(setPartyLanguage).toHaveBeenCalledTimes(2);
  expect(startCapturePerParty).toHaveBeenCalledTimes(2);
});

it("keeps the running config when Rust refuses Auto-detect for the side", async () => {
  vi.mocked(setPartyLanguage).mockRejectedValueOnce(REFUSAL);
  // The side the refusal names runs on Azure Speech, which can't detect the language.
  const onAzure = { ...config, you: { ...config.you, stt_provider: "azure_speech" as const } };
  useConfigStore.setState({ meetingAudioConfig: onAzure });
  renderHook(() => useAudioConfigSync());

  await change({ ...onAzure, you: { ...onAzure.you, language: "auto" } });
  expect(setPartyLanguage).toHaveBeenCalledTimes(1);
  expect(startCapturePerParty).not.toHaveBeenCalled(); // a full swap would only be refused again
  expect(emit).toHaveBeenCalledWith(
    "capture_warning",
    "Auto-detect doesn't work with Azure Speech, used for You. Your meeting keeps its current setup.",
  );

  // Back to what is still running: nothing to restart.
  await change(onAzure);
  expect(setPartyLanguage).toHaveBeenCalledTimes(1);
  expect(startCapturePerParty).not.toHaveBeenCalled();
});

it("restarts the whole capture after a failed swap, since what runs is unknown", async () => {
  vi.mocked(startCapturePerParty).mockRejectedValueOnce("Audio device busy").mockResolvedValue(undefined);
  renderHook(() => useAudioConfigSync());

  await change(changed);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);

  await change(spanishThem);
  expect(setPartyLanguage).not.toHaveBeenCalled();
  expect(startCapturePerParty).toHaveBeenCalledTimes(2);
});

// Rust's refusal is English; the toast is built again from the catalog, once, in the UI language.
it.each([
  ["de", "Die automatische Erkennung funktioniert nicht mit Azure Speech (verwendet für „Ich“). Ihr Meeting behält die aktuelle Einrichtung."],
  ["ja", "Azure Speechでは自動検出を使用できません（自分用）。会議は現在の設定のまま続行します。"],
])("words a refused switch in %s, without the English text Rust sent", async (language, expected) => {
  await setLanguage(language);
  try {
    vi.mocked(startCapturePerParty).mockRejectedValueOnce(REFUSAL);
    renderHook(() => useAudioConfigSync());

    await change(changed);
    expect(emit).toHaveBeenCalledWith("capture_warning", expected);
    expect(vi.mocked(emit).mock.calls.flat().join(" ")).not.toContain("Auto-detect doesn't work");
  } finally {
    await setLanguage("en");
  }
});

it("words a refusal for both sides, in the order Rust gave them, each with its own provider", async () => {
  await setLanguage("de");
  try {
    const both: MeetingAudioConfig = {
      ...changed,
      them: { ...changed.them, stt_provider: "web_speech" },
    };
    const rust = new BackendError({
      code: "stt.autoDetect.refusedBoth",
      params: { side: "You", otherSide: "Them" },
      message: "Auto-detect doesn't work with the speech-to-text providers chosen for You and Them.",
    });
    vi.mocked(startCapturePerParty).mockRejectedValueOnce(rust);
    renderHook(() => useAudioConfigSync());

    await change(both);
    expect(emit).toHaveBeenCalledWith(
      "capture_warning",
      "Die automatische Erkennung funktioniert nicht mit Azure Speech (verwendet für „Ich“). Die automatische Erkennung funktioniert nicht mit Web Speech (verwendet für „Andere“). Ihr Meeting behält die aktuelle Einrichtung.",
    );
  } finally {
    await setLanguage("en");
  }
});

// Joins ("All lines of Speaker 2 are Alice") hold while the speaker numbers do. A Them side told apart another way
// (the engine's own way, or this PC's voice model) numbers people again, so the joins freeze after the swap.
import { useTranscriptStore } from "../stores/transcriptStore";

function joinedTranscript() {
  const store = useTranscriptStore.getState();
  store.clearSegments();
  store.appendSegment({ id: "a", text: "hi", speaker: "Them", speaker_id: "them", speaker_tag: "S2", timestamp_ms: 1, is_final: true, confidence: 1 });
  store.joinSpeaker({ speaker_id: "them", speaker_tag: "S2" }, { speaker_id: "them", speaker_tag: "S1" });
}

function speakersOn() {
  useConfigStore.setState({
    speakers: { ...useConfigStore.getState().speakers, enabled: true, localOnly: false },
    speakerModelReady: true,
  });
}

it("freezes the joins when the Them side changes how voices are told apart", async () => {
  vi.mocked(startCapturePerParty).mockResolvedValue(undefined);
  speakersOn();
  renderHook(() => useAudioConfigSync());
  joinedTranscript();
  expect(Object.keys(useTranscriptStore.getState().speakerJoins)).toHaveLength(1);

  // Deepgram tells people apart itself; Groq Whisper has this PC do it.
  await change({ ...config, them: { ...config.them, stt_provider: "groq_whisper" } });
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
  const state = useTranscriptStore.getState();
  expect(state.speakerJoins).toEqual({});
  expect(state.segments[0].speaker_tag).toBe("S1");
  expect(state.speakerOverrides.a.to.speaker_tag).toBe("S1");
});

it("freezes the joins when Deepgram's Them side is connected again: it numbers people from the start", async () => {
  vi.mocked(startCapturePerParty).mockResolvedValue(undefined);
  speakersOn();
  renderHook(() => useAudioConfigSync());
  joinedTranscript();
  await change({ ...config, them: { ...config.them, language: "es-ES" } });
  expect(useTranscriptStore.getState().speakerJoins).toEqual({});
  expect(useTranscriptStore.getState().segments[0].speaker_tag).toBe("S1");
});

it("keeps the joins when this PC tells people apart and goes on doing so", async () => {
  vi.mocked(startCapturePerParty).mockResolvedValue(undefined);
  speakersOn();
  useConfigStore.setState({ speakers: { ...useConfigStore.getState().speakers, localOnly: true } });
  renderHook(() => useAudioConfigSync());
  joinedTranscript();
  await change(changed);
  expect(startCapturePerParty).toHaveBeenCalledTimes(1);
  expect(Object.keys(useTranscriptStore.getState().speakerJoins)).toHaveLength(1);
});

const status = (party: string, value: string) =>
  act(() => listeners.get("stt_connection_status")!({ payload: { provider: "deepgram", party, status: value } }));
const joinCount = () => Object.keys(useTranscriptStore.getState().speakerJoins).length;

it("freezes the joins when Deepgram's Them side reconnects by itself, not when You does", async () => {
  speakersOn();
  renderHook(() => useAudioConfigSync());
  joinedTranscript();
  status("You", "reconnecting");
  status("You", "connected");
  status("Them", "connected"); // the first connection of the meeting
  expect(joinCount()).toBe(1);
  // Lines of the old connection can still arrive until the new one is there.
  status("Them", "reconnecting");
  expect(joinCount()).toBe(1);
  status("Them", "connected");
  expect(joinCount()).toBe(0);
  expect(useTranscriptStore.getState().segments[0].speaker_tag).toBe("S1");
});

it("keeps the joins over a reconnect when this PC tells people apart", async () => {
  speakersOn();
  useConfigStore.setState({ speakers: { ...useConfigStore.getState().speakers, localOnly: true } });
  renderHook(() => useAudioConfigSync());
  joinedTranscript();
  status("Them", "reconnecting");
  status("Them", "connected");
  expect(joinCount()).toBe(1);
});

it("keeps the joins when only the You side's language changes", async () => {
  speakersOn();
  renderHook(() => useAudioConfigSync());
  joinedTranscript();
  await change({ ...config, you: { ...config.you, language: "es-ES" } });
  expect(setPartyLanguage).toHaveBeenCalledTimes(1);
  expect(startCapturePerParty).not.toHaveBeenCalled();
  expect(joinCount()).toBe(1);
});

it("keeps the joins when the swap fails", async () => {
  vi.mocked(startCapturePerParty).mockRejectedValueOnce(REFUSAL);
  speakersOn();
  renderHook(() => useAudioConfigSync());
  joinedTranscript();
  await change({ ...config, them: { ...config.them, stt_provider: "groq_whisper" } });
  expect(Object.keys(useTranscriptStore.getState().speakerJoins)).toHaveLength(1);
});
