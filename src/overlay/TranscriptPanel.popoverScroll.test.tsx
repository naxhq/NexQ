import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TranscriptPanel } from "./TranscriptPanel";
import { useTranscriptStore } from "../stores/transcriptStore";
import { useMeetingStore } from "../stores/meetingStore";
import type { Meeting, TranscriptSegment } from "../lib/types";

vi.mock("../hooks/useAudioLevel", () => ({ useAudioLevel: () => ({ micLevel: 0, systemLevel: 0 }) }));
vi.mock("./NoTranscriptBanner", () => ({ NoTranscriptBanner: () => null }));
vi.mock("./SpeakerNamingBanner", () => ({ SpeakerNamingBanner: () => null }));

const segment = (id: string): TranscriptSegment => ({
  id, text: `Line ${id}`, speaker: "Them", speaker_id: "them", timestamp_ms: 1000, is_final: true, confidence: 1,
});

let height = 1000;
beforeEach(() => {
  height = 1000;
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => height });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 200 });
  // Each animation frame runs at once, at the end of the animation.
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    cb(performance.now() + 10_000);
    return 1;
  });
  useTranscriptStore.getState().clearSegments();
  useTranscriptStore.setState({ autoScroll: true, searchQuery: "", speakerPopoverOpen: false, segments: [segment("a")] });
  useMeetingStore.setState({ activeMeeting: { id: "m" } as Meeting, isRecording: false });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollHeight;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
});

describe("auto-scroll while the speaker popover is open", () => {
  it("follows new lines normally", () => {
    const { container } = render(<TranscriptPanel />);
    const scroller = container.querySelector("[data-scroll-container]") as HTMLElement;
    expect(scroller.scrollTop).toBe(800);
  });

  it("pauses while it is open, and catches up to the newest line when it closes", () => {
    const { container } = render(<TranscriptPanel />);
    const scroller = container.querySelector("[data-scroll-container]") as HTMLElement;
    act(() => useTranscriptStore.getState().setSpeakerPopoverOpen(true));
    scroller.scrollTop = 300;
    height = 1400;
    act(() => useTranscriptStore.getState().appendSegment(segment("b")));
    expect(scroller.scrollTop).toBe(300);
    // A scroll event the stopped animation left behind does not turn auto-scroll off.
    act(() => {
      scroller.dispatchEvent(new Event("scroll"));
    });
    expect(useTranscriptStore.getState().autoScroll).toBe(true);
    act(() => useTranscriptStore.getState().setSpeakerPopoverOpen(false));
    expect(scroller.scrollTop).toBe(1200);
  });
});
