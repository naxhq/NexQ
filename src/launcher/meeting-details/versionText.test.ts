import { describe, expect, it } from "vitest";
import type { TranscriptVersion } from "../../lib/types";
import { versionOrigin } from "./versionText";

const version = (over: Partial<TranscriptVersion>): TranscriptVersion => ({
  id: "v1",
  meeting_id: "m1",
  label: "Transcribed again",
  source: "retranscribe",
  provider: null,
  model: null,
  language: "en",
  created_at: "2026-02-10T10:00:00Z",
  status: "ready",
  is_active: false,
  line_count: 3,
  word_count: 12,
  edited_count: 0,
  ...over,
});

describe("versionOrigin", () => {
  it("says a transcript made by Find speakers got its speakers from the recording, not its words", () => {
    expect(versionOrigin(version({ provider: "speaker_model", model: "exact" }))).toBe("Speakers found from the recording");
  });

  it("still says a transcript made again with an engine was transcribed again", () => {
    expect(versionOrigin(version({ provider: "whisper_cpp" }))).toBe("Transcribed again with whisper.cpp");
  });
});
