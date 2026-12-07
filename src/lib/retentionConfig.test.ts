import { describe, expect, it } from "vitest";
import { DEFAULT_RETENTION, describeTotals, formatBytes, normalizeRetention, removesMore, runMessage, trashName } from "./retentionConfig";
import type { RetentionConfig, RetentionTotals } from "./types";

const none: RetentionTotals = {
  audio_meetings: 0,
  audio_files: 0,
  audio_bytes: 0,
  transcript_meetings: 0,
  transcript_segments: 0,
  transcript_bytes: 0,
  deleted_meetings: 0,
  deleted_bytes: 0,
  failed: 0,
};
const cfg = (c: Partial<RetentionConfig>): RetentionConfig => ({ ...DEFAULT_RETENTION, ...c });

describe("retention config", () => {
  it("keeps everything by default, for a config saved before the setting existed and for a damaged value", () => {
    expect(DEFAULT_RETENTION).toEqual({ audio: "forever", transcripts: "forever", deleteMeeting: false });
    for (const saved of [undefined, null, "1m", 7, [], {}, { audio: "2y", transcripts: 5, deleteMeeting: "yes" }]) {
      expect(normalizeRetention(saved)).toEqual(DEFAULT_RETENTION);
    }
    // field by field
    expect(normalizeRetention({ audio: "1w" })).toEqual({ audio: "1w", transcripts: "forever", deleteMeeting: false });
    expect(normalizeRetention({ transcripts: "3m", deleteMeeting: true })).toEqual({ audio: "forever", transcripts: "3m", deleteMeeting: true });
    // "constructor" is not a period
    expect(normalizeRetention({ audio: "constructor" }).audio).toBe("forever");
  });

  it("asks only when a change can remove more than the saved one does", () => {
    const base = cfg({ audio: "1m", transcripts: "3m" });
    expect(removesMore(base, cfg({ audio: "1w", transcripts: "3m" }))).toBe(true); // shorter audio
    expect(removesMore(base, cfg({ audio: "1m", transcripts: "1m" }))).toBe(true); // shorter transcripts
    expect(removesMore(cfg({}), cfg({ audio: "1y" }))).toBe(true); // forever -> 1 year is shortening
    expect(removesMore(base, cfg({ audio: "3m", transcripts: "1y" }))).toBe(false); // longer
    expect(removesMore(base, cfg({ audio: "forever", transcripts: "forever" }))).toBe(false); // to forever
    expect(removesMore(base, base)).toBe(false);
    // the checkbox: on while transcripts expire is a change; off, or while forever, is not
    expect(removesMore(base, { ...base, deleteMeeting: true })).toBe(true);
    expect(removesMore({ ...base, deleteMeeting: true }, base)).toBe(false);
    expect(removesMore(cfg({}), cfg({ deleteMeeting: true }))).toBe(false);
  });

  it("says what will go, in the words of the system trash", () => {
    expect(describeTotals(none)).toEqual([]);
    const lines = describeTotals(
      { ...none, audio_meetings: 12, audio_bytes: 1.5 * 1024 ** 3, transcript_meetings: 1, transcript_segments: 3200, deleted_meetings: 2, deleted_bytes: 5 * 1024 ** 2 },
      "Recycle Bin",
    );
    expect(lines).toEqual([
      "12 recordings (1.5 GB) will go to the Recycle Bin.",
      "1 transcript (3,200 lines) will be deleted. The meetings stay with their summary, notes and action items.",
      "2 meetings will be deleted with their transcripts and recordings (5 MB). Recordings go to the Recycle Bin.",
    ]);
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(20 * 1024)).toBe("20 KB");
  });

  it("the notice after a run is one line, and nothing when nothing was removed", () => {
    expect(runMessage(none)).toBeNull();
    expect(runMessage({ ...none, audio_meetings: 1, transcript_meetings: 4 }, "Trash")).toBe("1 recording moved to the Trash, 4 transcripts deleted, as set in Settings.");
  });
});

describe("trashName", () => {
  it("names the trash of the platform it runs on", () => {
    expect(trashName("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Recycle Bin");
    expect(trashName("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)")).toBe("Trash");
    expect(trashName("Mozilla/5.0 (X11; Linux x86_64)")).toBe("Trash");
  });
});
