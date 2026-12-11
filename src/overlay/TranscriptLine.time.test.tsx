import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TranscriptLine } from "./TranscriptLine";
import { useMeetingStore } from "../stores/meetingStore";
import type { TranscriptSegment } from "../lib/types";

const START = 1_700_000_000_000;
const seg = (timestamp_ms: number): TranscriptSegment => ({
  id: "x", text: "hello there", speaker: "Them", speaker_id: "them", timestamp_ms, is_final: true, confidence: 1,
});

beforeEach(() => useMeetingStore.setState({ meetingStartTime: START }));
afterEach(cleanup);

describe("TranscriptLine elapsed time", () => {
  it.each([
    ["relative", 0, "0:00"],
    ["relative", 5000, "0:05"],
    ["relative", 12000, "0:12"],
    ["epoch", START, "0:00"],
    ["epoch", START + 5000, "0:05"],
    ["epoch", START + 12000, "0:12"],
    ["epoch, an hour in", START + 3_725_000, "1:02:05"],
  ])("%s stamp %i shows %s", (_kind, ts, label) => {
    render(<TranscriptLine segment={seg(ts as number)} />);
    expect(screen.getByText(label as string)).toBeTruthy();
  });

  it("shows time from the stamp itself when the meeting has no start time", () => {
    useMeetingStore.setState({ meetingStartTime: null });
    render(<TranscriptLine segment={seg(7000)} />);
    expect(screen.getByText("0:07")).toBeTruthy();
  });
});
