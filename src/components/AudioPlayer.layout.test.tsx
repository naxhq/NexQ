import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tauri-apps/api/core")>()),
  convertFileSrc: (p: string) => `asset://${p}`,
}));

import { AudioPlayer } from "./AudioPlayer";
import { useAudioPlayerStore } from "../stores/audioPlayerStore";

interface FakeGain {
  gain: { value: number };
  channelCount?: number;
  connect: ReturnType<typeof vi.fn>;
}

const created: FakeGain[] = [];
let sources = 0;

beforeEach(() => {
  created.length = 0;
  sources = 0;
  vi.stubGlobal("AudioContext", class {
    state = "running";
    destination = {};
    createGain() {
      const g: FakeGain = { gain: { value: 1 }, connect: vi.fn() };
      created.push(g);
      return g;
    }
    createMediaElementSource() {
      sources += 1;
      return { connect: vi.fn() };
    }
    resume() {}
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  HTMLMediaElement.prototype.pause = () => {};
  HTMLMediaElement.prototype.load = () => {};
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const props = {
  meetingId: "m1",
  meetingStartMs: 0,
  recordingPath: "C:/rec/a.ogg",
  recordingSize: 1000,
  recordingOffsetMs: 0,
  durationMs: 60_000,
  waveformData: null,
};

describe("the player's downmix gain", () => {
  it("follows the layout when the same player gets another recording", () => {
    const { rerender } = render(<AudioPlayer {...props} layout="split" />);
    const [downmix, volume] = created;
    expect(downmix.gain.value).toBe(2);
    expect(useAudioPlayerStore.getState().gainNode).toBe(volume);

    rerender(<AudioPlayer {...props} recordingPath="C:/rec/b.wav" layout="mixed" />);
    expect(downmix.gain.value).toBe(1);
    // one source per audio element, and the volume control still has its node
    expect(sources).toBe(1);
    expect(useAudioPlayerStore.getState().gainNode).toBe(volume);

    rerender(<AudioPlayer {...props} recordingPath="C:/rec/c.ogg" layout="split" />);
    expect(downmix.gain.value).toBe(2);
  });

  it("is set again when only the layout changes", () => {
    const { rerender } = render(<AudioPlayer {...props} layout="mixed" />);
    const [downmix] = created;
    expect(downmix.gain.value).toBe(1);
    rerender(<AudioPlayer {...props} layout="split" />);
    expect(downmix.gain.value).toBe(2);
  });
});
