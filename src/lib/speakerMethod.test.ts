import { describe, expect, it } from "vitest";
import { chooseSpeakerMethod, methodNamesSpeakers, type SpeakerMethodInput } from "./speakerMethod";

const base: SpeakerMethodInput = { enabled: true, localOnly: false, provider: "deepgram", deepgramModel: "nova-3", modelReady: true };
const pick = (over: Partial<SpeakerMethodInput>) => chooseSpeakerMethod({ ...base, ...over });

describe("who tells the speakers apart", () => {
  it("nobody when speakers are off, whatever else is set", () => {
    expect(pick({ enabled: false }).kind).toBe("off");
    expect(pick({ enabled: false, provider: "parakeet_tdt", modelReady: false }).kind).toBe("off");
  });

  it("Deepgram Nova does it itself on Best available", () => {
    expect(pick({}).kind).toBe("provider");
    expect(pick({ deepgramModel: "nova-2" }).kind).toBe("provider");
    expect(pick({ deepgramModel: undefined }).kind).toBe("provider"); // the default model is Nova-3
    // It does not need the voice model, so a missing one changes nothing.
    expect(pick({ modelReady: false }).kind).toBe("provider");
  });

  it("Deepgram Flux does not tell voices apart, so this PC does", () => {
    expect(pick({ deepgramModel: "flux-general-en" }).kind).toBe("this_pc");
    expect(pick({ deepgramModel: "flux-general-multi", modelReady: false }).kind).toBe("needs_model");
  });

  it("local engines and the other online engines are told apart by this PC", () => {
    for (const provider of ["parakeet_tdt", "sherpa_onnx", "ort_streaming", "whisper_cpp", "groq_whisper", "whisper_api", "azure_speech", "azure_mai_streaming", "cartesia", "openai_live"] as const) {
      expect(pick({ provider }).kind, provider).toBe("this_pc");
    }
  });

  it("Only on this PC keeps Deepgram out of it", () => {
    expect(pick({ localOnly: true }).kind).toBe("this_pc");
    expect(pick({ localOnly: true, modelReady: false }).kind).toBe("needs_model");
  });

  it("a missing voice model is named, never replaced by an online service", () => {
    expect(pick({ provider: "parakeet_tdt", modelReady: false })).toEqual({ kind: "needs_model" });
    expect(pick({ provider: "groq_whisper", modelReady: false })).toEqual({ kind: "needs_model" });
  });

  it("an engine that listens outside NexQ cannot be told apart by anyone", () => {
    expect(pick({ provider: "web_speech" })).toEqual({ kind: "unavailable", reason: "engine_out_of_reach" });
    expect(pick({ provider: "windows_native", localOnly: true })).toEqual({ kind: "unavailable", reason: "engine_out_of_reach" });
  });

  it("with the voice model switched off only the engine's own method remains", () => {
    expect(pick({ localAvailable: false }).kind).toBe("provider");
    expect(pick({ localAvailable: false, provider: "parakeet_tdt" })).toEqual({ kind: "unavailable", reason: "local_off" });
    expect(pick({ localAvailable: false, localOnly: true })).toEqual({ kind: "unavailable", reason: "local_off" });
  });

  it("only a method that works gives the meeting named speakers", () => {
    expect(methodNamesSpeakers({ kind: "provider" })).toBe(true);
    expect(methodNamesSpeakers({ kind: "this_pc" })).toBe(true);
    expect(methodNamesSpeakers({ kind: "off" })).toBe(false);
    expect(methodNamesSpeakers({ kind: "needs_model" })).toBe(false);
    expect(methodNamesSpeakers({ kind: "unavailable", reason: "local_off" })).toBe(false);
  });
});
