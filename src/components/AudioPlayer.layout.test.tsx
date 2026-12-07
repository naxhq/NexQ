import { cleanup, render, waitFor } from "@testing-library/react";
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
  // jsdom's user agent says "linux" on every host; these recordings are Windows paths.
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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

describe("on Linux", () => {
  // WebKitGTK can't play media from asset://, so the player reads the file and plays a Blob URL.
  it("plays the recording from a Blob URL read through the asset protocol, and frees it", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64)");
    const fetched: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      fetched.push(url);
      return new Response(new Uint8Array([79, 103, 103, 83]), { status: 200 });
    });
    const revoked: string[] = [];
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:nexq/rec-1");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((u) => { revoked.push(u); });

    const { container, unmount } = render(<AudioPlayer {...props} recordingPath="/home/a/.local/share/com.nexq.app/recordings/a.ogg" layout="mixed" />);
    const audio = container.querySelector("audio")!;
    await waitFor(() => expect(audio.getAttribute("src")).toBe("blob:nexq/rec-1"));
    expect(audio.preload).toBe("auto");
    expect(fetched).toEqual(["asset:///home/a/.local/share/com.nexq.app/recordings/a.ogg"]);
    // the volume graph is still connected once the file is in
    expect(sources).toBe(1);
    expect(useAudioPlayerStore.getState().gainNode).toBe(created[1]);

    unmount();
    expect(revoked).toEqual(["blob:nexq/rec-1"]);
  });

  it("logs a recording that can't be read, with the reason", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64)");
    vi.stubGlobal("fetch", async () => new Response("", { status: 403 }));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container, findByRole } = render(<AudioPlayer {...props} layout="mixed" />);
    await waitFor(() => expect(errors).toHaveBeenCalledWith("Failed to load audio file: HTTP 403"));
    expect(container.querySelector("audio")!.getAttribute("src")).toBeNull();
    // and says so in the player, in place of the waveform
    expect((await findByRole("alert")).textContent).toBe("This recording could not be loaded.");
  });

  it("does not read a recording too large for memory, and says why", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64)");
    const fetched = vi.fn(async () => new Response(""));
    vi.stubGlobal("fetch", fetched);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { findByRole } = render(<AudioPlayer {...props} recordingSize={900 * 1024 * 1024} layout="mixed" />);
    expect((await findByRole("alert")).textContent).toBe("This recording is too large to play here (900.0 MB). Use Download to open it in another app.");
    expect(fetched).not.toHaveBeenCalled();
  });
});
