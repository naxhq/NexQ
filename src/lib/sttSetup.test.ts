import { describe, expect, it } from "vitest";
import { sttSetupBlockMessage, SttSetupBlockedError, modelReady, sttSetupBlockText, sttSetupIssues } from "./sttSetup";
import type { LocalSTTEngineInfo, MeetingAudioConfig, PartyAudioConfig, STTProviderType } from "./types";

const engine = (id: string, downloaded: boolean): LocalSTTEngineInfo => ({
  engine: id,
  name: id,
  description: "",
  models: [
    { id: "binary-x", engine: id, name: "runtime", size_bytes: 1, accuracy_rating: 1, speed_rating: 1, is_streaming: true, is_downloaded: true },
    { id: "m", engine: id, name: "m", size_bytes: 1, accuracy_rating: 1, speed_rating: 1, is_streaming: true, is_downloaded: downloaded },
  ],
});
const party = (role: "You" | "Them", provider: STTProviderType, input: boolean): PartyAudioConfig => ({
  role,
  device_id: "default",
  is_input_device: input,
  stt_provider: provider,
});
const cfg = (you: STTProviderType, them: STTProviderType, themInput = false): MeetingAudioConfig => ({
  you: party("You", you, true),
  them: party("Them", them, themInput),
  recording_enabled: false,
  preset_name: null,
});

describe("sttSetupIssues", () => {
  it("raises nothing while the downloaded models are not known yet", () => {
    expect(sttSetupIssues(cfg("whisper_cpp", "whisper_cpp"), null)).toEqual({});
    expect(sttSetupIssues(cfg("whisper_cpp", "whisper_cpp"), [])).toEqual({});
  });

  it("marks a side on a local engine with no downloaded model, and only that side", () => {
    const engines = [engine("whisper_cpp", false), engine("parakeet_tdt", true)];
    const issues = sttSetupIssues(cfg("parakeet_tdt", "whisper_cpp"), engines);
    expect(issues.you).toBeUndefined();
    expect(issues.them).toMatchObject({ side: "them", reason: "model" });
  });

  it("does not count the runtime binary as a model", () => {
    expect(modelReady([engine("whisper_cpp", false)], "whisper_cpp")).toBe(false);
    expect(modelReady([engine("whisper_cpp", true)], "whisper_cpp")).toBe(true);
    expect(modelReady([engine("parakeet_tdt", true)], "whisper_cpp")).toBe(false);
  });

  it("is happy with whisper_cpp on both sides once a model is downloaded", () => {
    expect(sttSetupIssues(cfg("whisper_cpp", "whisper_cpp"), [engine("whisper_cpp", true)])).toEqual({});
  });

  it("never marks a cloud engine, with or without models", () => {
    for (const p of ["deepgram", "groq_whisper", "whisper_api", "azure_speech", "azure_mai_streaming", "cartesia"] as const) {
      expect(sttSetupIssues(cfg(p, p), [engine("whisper_cpp", false)])).toEqual({});
    }
  });

  it("marks Windows Speech or Web Speech on the other side's audio", () => {
    expect(sttSetupIssues(cfg("deepgram", "windows_native", false), null).them?.reason).toBe("microphone_only");
    expect(sttSetupIssues(cfg("deepgram", "web_speech", false), null).them?.reason).toBe("microphone_only");
    expect(sttSetupIssues(cfg("deepgram", "windows_native", true), null)).toEqual({});
  });

  it("keeps You and marks Them when both sides use a shared microphone engine", () => {
    const issues = sttSetupIssues(cfg("web_speech", "windows_native", true), null);
    expect(issues.you).toBeUndefined();
    expect(issues.them?.reason).toBe("shared_microphone");
  });

  it("checks only the room in an in-person meeting", () => {
    const issues = sttSetupIssues(cfg("whisper_cpp", "parakeet_tdt", true), [engine("whisper_cpp", false), engine("parakeet_tdt", true)], "in_person");
    expect(issues).toEqual({});
    expect(sttSetupIssues(cfg("web_speech", "windows_native", true), null, "in_person")).toEqual({});
  });

  it("names the sides in the refusal", () => {
    const issues = sttSetupIssues(cfg("whisper_cpp", "whisper_cpp"), [engine("whisper_cpp", false)]);
    expect(sttSetupBlockText(issues)).toBe(`You and Them: ${sttSetupBlockMessage()}`);
    expect(new SttSetupBlockedError(issues).message).toBe(`You and Them: ${sttSetupBlockMessage()}`);
    expect(sttSetupBlockText({ them: issues.them }, "in_person")).toBe(`Room: ${sttSetupBlockMessage()}`);
  });
});


it("blocks a meeting when GigaAM is missing and allows it once installed", () => {
  const config = cfg("gigaam", "gigaam");
  expect(sttSetupIssues(config, [engine("gigaam", false)])).toMatchObject({ you: { reason: "model" }, them: { reason: "model" } });
  const giga = engine("gigaam", true);
  giga.models[1].id = "gigaam-v4-stream-int8";
  expect(sttSetupIssues(config, [giga])).toEqual({});
  giga.models[1].id = "gigaam-v4-stream-fp16-cuda";
  expect(sttSetupIssues(config, [giga])).toMatchObject({ you: { reason: "model" }, them: { reason: "model" } });
});

it("requires the selected GigaAM variant on each side", () => {
  const config = cfg("gigaam", "gigaam");
  config.you.local_model_id = "gigaam-v4-stream-fp16-cuda";
  config.them.local_model_id = "gigaam-v4-stream-int8";
  const giga = engine("gigaam", true);
  giga.models[1].id = config.them.local_model_id;
  expect(sttSetupIssues(config, [giga])).toEqual({ you: expect.objectContaining({ reason: "model" }) });
  giga.models.push({ ...giga.models[1], id: config.you.local_model_id });
  expect(sttSetupIssues(config, [giga])).toEqual({});
  giga.models[1].is_downloaded = false;
  expect(sttSetupIssues(config, [giga])).toEqual({ them: expect.objectContaining({ reason: "model" }) });
});
