import { beforeEach, describe, expect, it, vi } from "vitest";

const writeExportFile = vi.hoisted(() => vi.fn(async (stem: string, ext: string, _c?: string) => `/out/${stem}.${ext}`));
vi.mock("./ipc", () => ({ writeExportFile }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn() }));
vi.mock("@tauri-apps/plugin-fs", () => ({ writeTextFile: vi.fn() }));
vi.mock("../stores/toastStore", () => ({ showToast: vi.fn() }));

import {
  autoExportMeeting,
  autoExportStem,
  chosenAutoFormats,
  exportToSRT,
  exportToVTT,
  msToVttTime,
} from "./export";
import type { Meeting, SpeakerIdentity, TranscriptSegment } from "./types";

const seg = (id: string, speaker: TranscriptSegment["speaker"], text: string, timestamp_ms: number, extra: Partial<TranscriptSegment> = {}): TranscriptSegment => ({
  id,
  speaker,
  text,
  timestamp_ms,
  is_final: true,
  confidence: 1,
  ...extra,
});

describe("WebVTT export", () => {
  it("starts with the WEBVTT header and uses HH:MM:SS.mmm times", () => {
    const vtt = exportToVTT([seg("a", "User", "Hello", 1000), seg("b", "Them", "Hi there", 4500)], 0);
    const lines = vtt.split("\n");
    expect(lines[0]).toBe("WEBVTT");
    expect(lines[1]).toBe("");
    expect(lines[2]).toBe("1");
    expect(lines[3]).toBe("00:00:01.000 --> 00:00:04.500");
    expect(lines[4]).toBe("You: Hello");
    expect(lines).toContain("00:00:04.500 --> 00:00:07.500"); // the last cue lasts 3 s
    expect(lines).toContain("Them: Hi there");
  });

  it("formats hours and milliseconds, with a dot (SRT keeps its comma)", () => {
    expect(msToVttTime(3_723_004)).toBe("01:02:03.004");
    expect(msToVttTime(0)).toBe("00:00:00.000");
    const srt = exportToSRT([seg("a", "User", "x", 1234)], 0);
    expect(srt).toContain("00:00:01,234 --> 00:00:04,234");
  });

  it("labels lines with renamed speakers, like SRT", () => {
    const speakers = [{ id: "them:S1", display_name: "Erin" }] as SpeakerIdentity[];
    const segments = [seg("a", "Them", "Morning", 0, { speaker_tag: "S1" }), seg("b", "Them", "Next", 2000, { speaker_tag: "S2" })];
    const vtt = exportToVTT(segments, 0, speakers);
    expect(vtt).toContain("Erin: Morning");
    expect(vtt).toContain("Speaker 2: Next");
    expect(exportToSRT(segments, 0, speakers)).toContain("Erin: Morning");
  });

  it("escapes markup and keeps blank lines out of a cue", () => {
    const vtt = exportToVTT([seg("a", "User", "a < b & c --> d\n\nsecond", 0)], 0);
    expect(vtt).toContain("You: a &lt; b &amp; c --&gt; d\nsecond");
    // header, then one cue: no blank line inside it
    const parts = vtt.split("\n\n");
    expect(parts).toHaveLength(2);
    expect(parts[1].trim().split("\n")).toHaveLength(4);
  });

  it("is only the header for an empty transcript", () => {
    expect(exportToVTT([], 0)).toBe("WEBVTT\n");
  });
});

describe("automatic export", () => {
  const meeting = (title: string): Meeting => ({
    id: "m1",
    title,
    start_time: new Date(2026, 10, 30, 14, 5, 9).toISOString(),
    end_time: null,
    duration_seconds: 60,
    transcript: [seg("a", "User", "Hello", 1000)],
    ai_interactions: [],
    summary: "A summary",
    config_snapshot: null,
  });

  beforeEach(() => writeExportFile.mockClear());

  it("names the file with the local start date and time, then the title", () => {
    expect(autoExportStem(meeting("Budget review"))).toBe("2026-11-30 1405 Budget review");
  });

  it("makes the title safe for Windows", () => {
    const stem = autoExportStem(meeting('Q4: plan/budget? "final"... '));
    expect(stem).toBe("2026-11-30 1405 Q4 planbudget final");
    expect(stem).not.toMatch(/[<>:"/\\|?*]/);
    expect(autoExportStem(meeting("***"))).toBe("2026-11-30 1405 meeting");
    expect(autoExportStem(meeting("x".repeat(400))).length).toBeLessThanOrEqual(120);
  });

  it("keeps the chosen formats in a fixed order, without unknown or repeated ones", () => {
    expect(chosenAutoFormats(["json", "markdown", "bogus", "json", "vtt"])).toEqual(["markdown", "vtt", "json"]);
    expect(chosenAutoFormats(undefined)).toEqual([]);
  });

  it("writes one file per chosen format into the folder", async () => {
    const written = await autoExportMeeting(meeting("Budget review"), { enabled: true, folder: "C:\\Exports", formats: ["markdown", "srt", "vtt", "json"] });
    expect(writeExportFile.mock.calls.map((c) => c[1])).toEqual(["md", "srt", "vtt", "json"]);
    expect(writeExportFile.mock.calls.every((c) => c[0] === "2026-11-30 1405 Budget review")).toBe(true);
    expect(written).toHaveLength(4);
    expect(writeExportFile.mock.calls[2][2]).toMatch(/^WEBVTT/);
    expect(writeExportFile.mock.calls[0][2]).toContain("# Budget review");
  });

  it("does nothing when off or without a folder, and one failing format does not stop the rest", async () => {
    expect(await autoExportMeeting(meeting("A"), { enabled: false, folder: "C:\\x", formats: ["markdown"] })).toEqual([]);
    expect(await autoExportMeeting(meeting("A"), { enabled: true, folder: "  ", formats: ["markdown"] })).toEqual([]);
    expect(writeExportFile).not.toHaveBeenCalled();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    writeExportFile.mockRejectedValueOnce(new Error("disk full"));
    const written = await autoExportMeeting(meeting("A"), { enabled: true, folder: "C:\\x", formats: ["markdown", "vtt"] });
    expect(written).toHaveLength(1);
  });

  it("tells which format failed and why", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const err = new Error("disk full");
    writeExportFile.mockRejectedValueOnce(err);
    const failures: [string, unknown][] = [];
    await autoExportMeeting(meeting("A"), { enabled: true, folder: "C:/x", formats: ["markdown", "vtt"] }, (format, e) => failures.push([format, e]));
    expect(failures).toEqual([["markdown", err]]);
  });
});
