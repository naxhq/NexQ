import { describe, expect, it } from "vitest";
import {
  ALL_SYSTEM_AUDIO,
  CALL_APP_AUTO,
  appNameFromExe,
  chipDescription,
  chipLabel,
  listenToOf,
  noAudioNotice,
  nowLine,
  perAppReason,
  planListenTo,
  normalizeThemAudioSource,
  sourceEquals,
  sourceLabel,
  statusNote,
} from "./themSource";
import type { PartyAudioConfig, ThemSourceStatus } from "./types";

const status = (over: Partial<ThemSourceStatus>): ThemSourceStatus => ({
  mode: "app",
  state: "capturing",
  app_name: "Zoom",
  exe: "zoom.exe",
  note: null,
  meeting_only: false,
  ...over,
});

describe("normalizeThemAudioSource", () => {
  it("a config saved before the setting, or anything unknown, is all system audio", () => {
    for (const raw of [undefined, null, {}, "zoom", 7, { mode: "from_the_future" }, { mode: "app" }, { mode: "app", exe: "  " }]) {
      expect(normalizeThemAudioSource(raw)).toEqual(ALL_SYSTEM_AUDIO);
    }
  });

  it("keeps the call app mode and an app by lowercase exe name", () => {
    expect(normalizeThemAudioSource({ mode: "call_app_auto" })).toEqual(CALL_APP_AUTO);
    expect(normalizeThemAudioSource({ mode: "app", exe: " Zoom.EXE ", name: "Zoom" })).toEqual({
      mode: "app",
      exe: "zoom.exe",
      name: "Zoom",
    });
    expect(normalizeThemAudioSource({ mode: "app", exe: "chrome.exe", name: 3 })).toEqual({
      mode: "app",
      exe: "chrome.exe",
      name: null,
    });
  });
});

describe("labels", () => {
  it("names a source", () => {
    expect(sourceLabel(ALL_SYSTEM_AUDIO)).toBe("All sound from this PC");
    expect(sourceLabel(CALL_APP_AUTO)).toBe("Call app, found automatically");
    expect(sourceLabel({ mode: "app", exe: "zoom.exe", name: "Zoom" })).toBe("Zoom");
    expect(sourceLabel({ mode: "app", exe: "obs64.exe" })).toBe("Obs64");
    expect(appNameFromExe("C:\\Apps\\vlc.exe")).toBe("Vlc");
  });

  it("compares apps by exe name, not by the name shown", () => {
    expect(sourceEquals({ mode: "app", exe: "zoom.exe", name: "Zoom" }, { mode: "app", exe: "zoom.exe" })).toBe(true);
    expect(sourceEquals({ mode: "app", exe: "zoom.exe" }, { mode: "app", exe: "teams.exe" })).toBe(false);
    expect(sourceEquals(ALL_SYSTEM_AUDIO, CALL_APP_AUTO)).toBe(false);
  });

  it("the chip says what Them listens to, never pretending to follow an app when it hears everything", () => {
    expect(chipLabel(null, ALL_SYSTEM_AUDIO)).toBe("All sound");
    expect(chipLabel(null, CALL_APP_AUTO)).toBe("Call app");
    expect(chipLabel(null, { mode: "app", exe: "zoom.exe", name: "Zoom" })).toBe("Zoom only");
    expect(chipLabel(status({}), ALL_SYSTEM_AUDIO)).toBe("Zoom only");
    expect(chipLabel(status({}), ALL_SYSTEM_AUDIO, true)).toBe("Microphone");
    const noCall = status({ mode: "call_app_auto", state: "all", app_name: null, exe: null, note: "No call detected" });
    expect(chipLabel(noCall, CALL_APP_AUTO)).toBe("All sound");
    expect(chipDescription(noCall, CALL_APP_AUTO)).toContain("No call detected");
    expect(chipDescription(status({ state: "no_audio" }), ALL_SYSTEM_AUDIO)).toBe("No audio from Zoom");
    expect(chipDescription(status({ mode: "call_app_auto" }), ALL_SYSTEM_AUDIO)).toBe(
      "Call app, found automatically: Listening to Zoom only",
    );
  });
});


const them = (over: Partial<PartyAudioConfig> = {}): PartyAudioConfig => ({
  role: "Them",
  device_id: "default",
  is_input_device: false,
  stt_provider: "parakeet_tdt",
  ...over,
});
const ZOOM = { mode: "app", exe: "zoom.exe", name: "Zoom" } as const;

describe("what Them is on", () => {
  it("a microphone wins, whatever app is saved; otherwise any per-app mode is one app", () => {
    expect(listenToOf(them(), ALL_SYSTEM_AUDIO)).toBe("pc");
    expect(listenToOf(them(), CALL_APP_AUTO)).toBe("app");
    expect(listenToOf(them(), ZOOM)).toBe("app");
    expect(listenToOf(them({ is_input_device: true }), ZOOM)).toBe("mic");
    expect(listenToOf(them({ is_input_device: true }), ALL_SYSTEM_AUDIO)).toBe("mic");
  });
});

describe("one action sets the device and the app together", () => {
  it("picking an app while Them was on a microphone moves Them to an output in the same step (the bug)", () => {
    const next = planListenTo(them({ is_input_device: true, device_id: "Room mic" }), ALL_SYSTEM_AUDIO, "app", { app: ZOOM });
    expect(next.them).toMatchObject({ is_input_device: false, device_id: "default" });
    expect(next.source).toEqual(ZOOM);
    expect(listenToOf(next.them, next.source)).toBe("app");
  });

  it("One app keeps the output as the echo reference, and starts on the call app when none was saved", () => {
    const next = planListenTo(them({ device_id: "Headset" }), ALL_SYSTEM_AUDIO, "app");
    expect(next.them).toMatchObject({ is_input_device: false, device_id: "Headset" });
    expect(next.source).toEqual(CALL_APP_AUTO);
    // Coming back to One app later reuses the saved app.
    expect(planListenTo(them(), ZOOM, "app").source).toEqual(ZOOM);
  });

  it("Sound from this PC means all sound, on an output", () => {
    const next = planListenTo(them({ is_input_device: true, device_id: "Room mic" }), ZOOM, "pc");
    expect(next.them).toMatchObject({ is_input_device: false, device_id: "default" });
    expect(next.source).toEqual(ALL_SYSTEM_AUDIO);
    expect(planListenTo(them({ device_id: "Headset" }), ZOOM, "pc", { output: "Speakers" }).them.device_id).toBe("Speakers");
  });

  it("A microphone keeps the saved app for when the person comes back", () => {
    const next = planListenTo(them({ device_id: "Headset" }), ZOOM, "mic", { mic: "Room mic" });
    expect(next.them).toMatchObject({ is_input_device: true, device_id: "Room mic" });
    expect(next.source).toEqual(ZOOM);
    expect(planListenTo(them({ is_input_device: true, device_id: "Room mic" }), ZOOM, "mic").them.device_id).toBe("Room mic");
  });

  it("never touches the engine or the language of the side", () => {
    const side = them({ stt_provider: "deepgram", language: "es-ES", local_model_id: "m" });
    const next = planListenTo(side, ALL_SYSTEM_AUDIO, "app", { app: ZOOM });
    expect(next.them).toMatchObject({ stt_provider: "deepgram", language: "es-ES", local_model_id: "m" });
  });
});

describe("the Now line", () => {
  it("says what Them hears this second, in the same words as the setting", () => {
    expect(nowLine(status({}), ALL_SYSTEM_AUDIO, false)).toBe("Now: Zoom only");
    expect(nowLine(status({ mode: "all", state: "all", app_name: null, exe: null }), ALL_SYSTEM_AUDIO, false)).toBe("Now: all sound from this PC");
    expect(nowLine(status({ mode: "call_app_auto", state: "all", app_name: null, exe: null }), CALL_APP_AUTO, false)).toBe(
      "Now: all sound, no call found",
    );
    expect(nowLine(status({ state: "no_audio" }), ZOOM, false)).toBe("Now: Zoom only, but it is quiet");
    expect(nowLine(status({ state: "closed" }), ZOOM, false)).toBe("Now: Zoom isn't running");
    expect(nowLine(null, ZOOM, false)).toBe("Now: Zoom only");
    expect(nowLine(null, ALL_SYSTEM_AUDIO, true)).toBe("Now: a microphone");
  });
});

describe("noAudioNotice", () => {
  it("says no audio from the app when it is silent or closed, and nothing otherwise", () => {
    expect(noAudioNotice(null)).toBeNull();
    expect(noAudioNotice(status({ state: "capturing" }))).toBeNull();
    expect(noAudioNotice(status({ mode: "all", state: "all", app_name: null, exe: null }))).toBeNull();
    expect(noAudioNotice(status({ state: "no_audio" }))).toEqual({ text: "No audio from Zoom", detail: null });
    expect(noAudioNotice(status({ state: "closed" }))).toEqual({ text: "No audio from Zoom", detail: "Zoom isn't running" });
  });

  it("names an app by its exe when the status has no name", () => {
    expect(noAudioNotice(status({ state: "no_audio", app_name: null, exe: "teams.exe" }))?.text).toBe("No audio from Teams");
  });
});

describe("the note of a status and the reason a PC can't capture one app", () => {
  it("come from the backend's code, and a plain English note shows as it is", () => {
    const base = { mode: "call_app_auto" as const, state: "all" as const, app_name: null, exe: null };
    expect(statusNote(status({ ...base, note: null }))).toBeNull();
    expect(statusNote(status({ ...base, note: "No call detected" }))).toBe("No call detected");
    expect(
      statusNote(status({ ...base, note: "Webex isn't running.", note_code: "audio.themNoteAppNotRunning", note_params: { app: "Webex" } })),
    ).toBe("Webex isn't running here, so all system audio is captured.");
    expect(perAppReason(null)).toBeNull();
    expect(perAppReason({ supported: true, reason: null })).toBeNull();
    expect(perAppReason({ supported: false, reason: "Needs Windows 11" })).toBe("Needs Windows 11");
    expect(perAppReason({ supported: false, reason: "x", reason_code: "audio.perAppNeedsWindows11" })).toBe("Needs Windows 11.");
  });
});
