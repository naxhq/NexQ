import { describe, expect, it } from "vitest";
import { WHISPER_LIVE_NOTE, whisperLiveLabel } from "./whisperLive";

describe("whisperLiveLabel", () => {
  it("keeps tiny as live on fast PCs", () => {
    expect(whisperLiveLabel("tiny")).toBe("May keep up on fast PCs");
  });

  it("marks the big models as too slow for live", () => {
    for (const id of ["small", "medium", "large-v3-turbo", "distil-large-v3"]) {
      expect(whisperLiveLabel(id)).toBe("Too slow for live on most PCs");
    }
  });

  it("warns about base and says nothing for unknown ids", () => {
    expect(whisperLiveLabel("base")).toBe("Too slow for live on most PCs");
    expect(whisperLiveLabel("something-else")).toBeNull();
  });

  it("has the honest provider note", () => {
    expect(WHISPER_LIVE_NOTE).toBe("Can lag behind on most PCs. Parakeet is faster for live.");
  });
});
