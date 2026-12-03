import { describe, expect, it } from "vitest";
import { FUSE_WITH_DEEPGRAM, localDiarizationWanted } from "./speakers";

const on = { enabled: true, localOnly: false };

describe("localDiarizationWanted: when the backend runs the voice model on this PC", () => {
  it("never fuses with Deepgram in 3.4.0", () => {
    expect(FUSE_WITH_DEEPGRAM).toBe(false);
  });

  it("is off whenever speakers are off", () => {
    expect(localDiarizationWanted({ enabled: false, localOnly: false }, "parakeet_tdt", undefined)).toBe(false);
    expect(localDiarizationWanted({ enabled: false, localOnly: true }, "deepgram", "nova-3")).toBe(false);
  });

  it("leaves it to Deepgram Nova on Best available", () => {
    expect(localDiarizationWanted(on, "deepgram", "nova-3")).toBe(false);
    expect(localDiarizationWanted(on, "deepgram", undefined)).toBe(false);
  });

  it("runs on this PC for Flux and every other engine", () => {
    expect(localDiarizationWanted(on, "deepgram", "flux-general-en")).toBe(true);
    for (const engine of ["parakeet_tdt", "sherpa_onnx", "ort_streaming", "whisper_cpp", "groq_whisper", "whisper_api", "azure_speech", "cartesia", "web_speech"]) {
      expect(localDiarizationWanted(on, engine, "nova-3"), engine).toBe(true);
    }
  });

  it("Only on this PC always runs it, even beside Deepgram Nova", () => {
    expect(localDiarizationWanted({ enabled: true, localOnly: true }, "deepgram", "nova-3")).toBe(true);
  });
});
