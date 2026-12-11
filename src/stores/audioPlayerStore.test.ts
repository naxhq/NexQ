import { beforeEach, describe, expect, it } from "vitest";
import { useAudioPlayerStore } from "./audioPlayerStore";

const START = 1_700_000_000_000;

describe("seekToTimestamp", () => {
  beforeEach(() => {
    useAudioPlayerStore.setState({ isPlaying: true, meetingStartMs: START, recordingOffsetMs: 0, currentTimeMs: 0, audioElement: null });
  });

  it("seeks to the elapsed time for epoch stamps", () => {
    useAudioPlayerStore.getState().seekToTimestamp(START + 12_000);
    expect(useAudioPlayerStore.getState().currentTimeMs).toBe(12_000);
  });

  it("seeks to the elapsed time for relative stamps (whisper-1)", () => {
    useAudioPlayerStore.getState().seekToTimestamp(12_000);
    expect(useAudioPlayerStore.getState().currentTimeMs).toBe(12_000);
  });

  it("subtracts the recording offset for both kinds", () => {
    useAudioPlayerStore.setState({ recordingOffsetMs: 2_000 });
    useAudioPlayerStore.getState().seekToTimestamp(START + 12_000);
    expect(useAudioPlayerStore.getState().currentTimeMs).toBe(10_000);
    useAudioPlayerStore.getState().seekToTimestamp(12_000);
    expect(useAudioPlayerStore.getState().currentTimeMs).toBe(10_000);
  });

  it("does nothing while not playing", () => {
    useAudioPlayerStore.setState({ isPlaying: false });
    useAudioPlayerStore.getState().seekToTimestamp(12_000);
    expect(useAudioPlayerStore.getState().currentTimeMs).toBe(0);
  });
});
