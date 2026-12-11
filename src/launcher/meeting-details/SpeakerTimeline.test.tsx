import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SpeakerTimeline } from "./SpeakerTimeline";
import { useAudioPlayerStore } from "../../stores/audioPlayerStore";
import type { SpeakerIdentity, TranscriptSegment } from "../../lib/types";

const START = 1_700_000_000_000;
const DURATION = 100_000;
const speakers = [
  { id: "them", display_name: "Them", source: "auto", stats: { segment_count: 0, word_count: 0, talk_time_ms: 0, last_spoke_ms: 0 } },
] as unknown as SpeakerIdentity[];
const seg = (id: string, timestamp_ms: number): TranscriptSegment => ({
  id, text: `words of ${id}`, speaker: "Them", speaker_id: "them", timestamp_ms, is_final: true, confidence: 1,
});

afterEach(() => { cleanup(); useAudioPlayerStore.setState({ isPlaying: false, meetingStartMs: 0, recordingOffsetMs: 0, currentTimeMs: 0 }); });

function blocks(stamps: number[]) {
  const segments = stamps.map((t, i) => seg(`s${i}`, t));
  const { container } = render(
    <SpeakerTimeline segments={segments} speakers={speakers} meetingStartMs={START} meetingDurationMs={DURATION} />
  );
  return Array.from(container.querySelectorAll<HTMLElement>("[style*='left']"))
    .map((el) => ({ el, left: parseFloat(el.style.left) }))
    .filter((b) => !Number.isNaN(b.left));
}

describe("SpeakerTimeline positions", () => {
  it("places blocks along the track for relative stamps (whisper-1)", () => {
    const lefts = blocks([0, 20_000, 60_000]).map((b) => Math.round(b.left));
    expect(lefts).toEqual([0, 20, 60]);
  });

  it("places the same blocks for epoch stamps", () => {
    const lefts = blocks([START, START + 20_000, START + 60_000]).map((b) => Math.round(b.left));
    expect(lefts).toEqual([0, 20, 60]);
  });

  it("hover shows the elapsed time for relative and epoch stamps", () => {
    for (const offset of [0, START]) {
      const found = blocks([offset + 5000, offset + 60_000]);
      fireEvent.mouseEnter(found[1].el);
      fireEvent.mouseMove(found[1].el);
      expect(screen.getAllByText("1:00").length).toBeGreaterThan(0);
      cleanup();
    }
  });

  it("clicking a block seeks to the right audio time for both stamp kinds", () => {
    for (const offset of [0, START]) {
      useAudioPlayerStore.setState({ isPlaying: true, meetingStartMs: START, recordingOffsetMs: 0, currentTimeMs: 0, audioElement: null });
      const found = blocks([offset + 5000, offset + 60_000]);
      fireEvent.click(found[1].el);
      expect(useAudioPlayerStore.getState().currentTimeMs).toBe(60_000);
      cleanup();
    }
  });
});
