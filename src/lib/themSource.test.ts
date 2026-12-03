import { describe, expect, it } from "vitest";
import {
  ALL_SYSTEM_AUDIO,
  CALL_APP_AUTO,
  appNameFromExe,
  chipDescription,
  chipLabel,
  noAudioNotice,
  normalizeThemAudioSource,
  sourceEquals,
  sourceLabel,
} from "./themSource";
import type { ThemSourceStatus } from "./types";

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
    expect(sourceLabel(ALL_SYSTEM_AUDIO)).toBe("All system audio");
    expect(sourceLabel(CALL_APP_AUTO)).toBe("Call app (auto)");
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
    expect(chipLabel(null, ALL_SYSTEM_AUDIO)).toBe("All audio");
    expect(chipLabel(null, CALL_APP_AUTO)).toBe("Call app");
    expect(chipLabel(null, { mode: "app", exe: "zoom.exe", name: "Zoom" })).toBe("Zoom");
    expect(chipLabel(status({}), ALL_SYSTEM_AUDIO)).toBe("Zoom");
    const noCall = status({ mode: "call_app_auto", state: "all", app_name: null, exe: null, note: "No call detected" });
    expect(chipLabel(noCall, CALL_APP_AUTO)).toBe("All audio");
    expect(chipDescription(noCall, CALL_APP_AUTO)).toContain("No call detected");
    expect(chipDescription(status({ state: "no_audio" }), ALL_SYSTEM_AUDIO)).toBe("No audio from Zoom");
    expect(chipDescription(status({ mode: "call_app_auto" }), ALL_SYSTEM_AUDIO)).toBe("Call app (auto): Listening to Zoom only");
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
