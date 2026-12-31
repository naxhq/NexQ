import { describe, expect, it } from "vitest";
import { DEFAULT_SPEAKERS, FUSE_WITH_DEEPGRAM, localDiarizationWanted, migrateSpeakers, readSpeakers, speakerMemoryWanted } from "./speakers";

const on = { enabled: true, localOnly: false, recognizePeople: false };

describe("localDiarizationWanted: when the backend runs the voice model on this PC", () => {
  it("never fuses with Deepgram in 3.4.0", () => {
    expect(FUSE_WITH_DEEPGRAM).toBe(false);
  });

  it("is off whenever speakers are off", () => {
    expect(localDiarizationWanted({ enabled: false, localOnly: false, recognizePeople: false }, "parakeet_tdt", undefined)).toBe(false);
    expect(localDiarizationWanted({ enabled: false, localOnly: true, recognizePeople: false }, "deepgram", "nova-3")).toBe(false);
  });

  it("leaves it to Deepgram Nova on Best available", () => {
    expect(localDiarizationWanted(on, "deepgram", "nova-3")).toBe(false);
    expect(localDiarizationWanted(on, "deepgram", undefined)).toBe(false);
  });

  it("runs on this PC for Flux and every other engine", () => {
    expect(localDiarizationWanted(on, "deepgram", "flux-general-en")).toBe(true);
    for (const engine of ["parakeet_tdt", "sherpa_onnx", "ort_streaming", "whisper_cpp", "groq_whisper", "whisper_api", "azure_speech", "cartesia", "openai_live", "web_speech"]) {
      expect(localDiarizationWanted(on, engine, "nova-3"), engine).toBe(true);
    }
  });

  it("Only on this PC always runs it, even beside Deepgram Nova", () => {
    expect(localDiarizationWanted({ enabled: true, localOnly: true, recognizePeople: false }, "deepgram", "nova-3")).toBe(true);
  });
});

describe("Recognize people I've named", () => {
  it("is off by default and for every config saved before it existed", () => {
    expect(DEFAULT_SPEAKERS.recognizePeople).toBe(false);
    expect(readSpeakers({ enabled: true, localOnly: false })).toEqual({ enabled: true, localOnly: false, recognizePeople: false });
    expect(readSpeakers({ enabled: true, localOnly: false, recognizePeople: "yes" })).toMatchObject({ recognizePeople: false });
    expect(readSpeakers({ enabled: true, localOnly: false, recognizePeople: true })).toMatchObject({ recognizePeople: true });
    expect(migrateSpeakers({ diarize: true }, null).recognizePeople).toBe(false);
  });

  it("never runs while speakers are off", () => {
    expect(speakerMemoryWanted({ enabled: true, localOnly: false, recognizePeople: true })).toBe(true);
    expect(speakerMemoryWanted({ enabled: false, localOnly: false, recognizePeople: true })).toBe(false);
    expect(speakerMemoryWanted({ enabled: true, localOnly: false, recognizePeople: false })).toBe(false);
  });

  it("does not change who runs the voice model", () => {
    const withMemory = { enabled: true, localOnly: false, recognizePeople: true };
    for (const [engine, model] of [["deepgram", "nova-3"], ["deepgram", "flux-general-en"], ["parakeet_tdt", "nova-3"]] as const) {
      expect(localDiarizationWanted(withMemory, engine, model)).toBe(localDiarizationWanted(on, engine, model));
    }
  });
});
