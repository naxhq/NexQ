// Which devices and apps are in use, and which level "Them" shows. The two bugs behind this file:
//  - Them on one app, You on a microphone, still highlighted the output Them used before (two devices lit).
//  - Them on one app never moved its meter: only the output's level was read, so an app playing on another
//    output (or a "default" output, which no level is keyed by) showed nothing.
import { describe, expect, it } from "vitest";
import {
  activeSources,
  appLevelKey,
  applyAppLevels,
  applyDeviceLevels,
  deviceKey,
  isSideDevice,
  meterFill,
  resolveDeviceId,
  sideDeviceKey,
  themLevel,
  youLevel,
} from "./audioLevels";
import type { AudioApp, AudioDeviceList, PartyAudioConfig, ThemSourceStatus } from "./types";

const devices: AudioDeviceList = {
  inputs: [
    { id: "Array Mic", name: "Array Mic", is_input: true, is_default: true },
    { id: "USB Mic", name: "USB Mic", is_input: true, is_default: false },
  ],
  outputs: [
    { id: "Speakers", name: "Speakers", is_input: false, is_default: true },
    { id: "Headset", name: "Headset", is_input: false, is_default: false },
  ],
};

const you = (device_id = "default", is_input_device = true): PartyAudioConfig => ({ role: "You", device_id, is_input_device, stt_provider: "deepgram" });
const them = (device_id = "default", is_input_device = false): PartyAudioConfig => ({ role: "Them", device_id, is_input_device, stt_provider: "deepgram" });
const app = (exe: string, over: Partial<AudioApp> = {}): AudioApp => ({ exe, name: exe, call_app: false, playing: false, icon: null, ...over });
const status = (over: Partial<ThemSourceStatus>): ThemSourceStatus => ({ mode: "app", state: "capturing", app_name: null, exe: null, note: null, meeting_only: false, ...over });

describe("which device a saved id is", () => {
  it("reads default as the system default of that kind, and keeps a real id", () => {
    expect(resolveDeviceId("default", "in", devices)).toBe("Array Mic");
    expect(resolveDeviceId("default", "out", devices)).toBe("Speakers");
    expect(resolveDeviceId("USB Mic", "in", devices)).toBe("USB Mic");
    expect(resolveDeviceId("", "out", devices)).toBe("Speakers");
    expect(resolveDeviceId("default", "in", { inputs: [], outputs: [] })).toBeNull();
  });

  it("keys a side by kind and id, so an input and an output with one name stay apart", () => {
    expect(sideDeviceKey(you("default", true), devices)).toBe(deviceKey("in", "Array Mic"));
    expect(sideDeviceKey(them("Headset", false), devices)).toBe(deviceKey("out", "Headset"));
  });
});

describe("what the Levels list highlights (bug: two devices lit with Them on one app)", () => {
  it("Them on one app lights no device for Them: only the You microphone and the app", () => {
    const active = activeSources({ you: you("USB Mic"), them: them("Headset") }, { mode: "app", exe: "Chrome.exe", name: "Chrome" }, null, devices);
    expect(active).toEqual({ you: "in:USB Mic", themDevice: null, themApp: "chrome.exe" });
  });

  it("Them on the PC's sound lights its output; the default resolves to the real device", () => {
    const active = activeSources({ you: you("default"), them: them("default") }, { mode: "all" }, null, devices);
    expect(active).toEqual({ you: "in:Array Mic", themDevice: "out:Speakers", themApp: null });
  });

  it("Them on a microphone lights that microphone, whatever app was saved before", () => {
    const active = activeSources({ you: you("USB Mic"), them: them("Array Mic", true) }, { mode: "app", exe: "zoom.exe" }, null, devices);
    expect(active).toEqual({ you: "in:USB Mic", themDevice: "in:Array Mic", themApp: null });
  });

  it("the same device can be both You and Them", () => {
    const active = activeSources({ you: you("USB Mic"), them: them("USB Mic", true) }, { mode: "all" }, null, devices);
    expect(active.you).toBe("in:USB Mic");
    expect(active.themDevice).toBe("in:USB Mic");
  });

  it("the call app, found automatically, lights nothing until a call app is found", () => {
    const config = { you: you(), them: them() };
    expect(activeSources(config, { mode: "call_app_auto" }, null, devices).themApp).toBeNull();
    expect(activeSources(config, { mode: "call_app_auto" }, status({ mode: "call_app_auto", state: "all" }), devices).themApp).toBeNull();
    const found = status({ mode: "call_app_auto", state: "capturing", exe: "Teams.exe" });
    expect(activeSources(config, { mode: "call_app_auto" }, found, devices)).toEqual({ you: "in:Array Mic", themDevice: null, themApp: "teams.exe" });
  });

  it("auto with no call app found lights the output the Them meter reads, and an app once one is followed", () => {
    const config = { you: you(), them: them("default") };
    const auto = { mode: "call_app_auto" } as const;
    const output = { you: "in:Array Mic", themDevice: "out:Speakers", themApp: null };
    // the backend fell back to all sound
    expect(activeSources(config, auto, status({ mode: "call_app_auto", state: "all" }), devices)).toEqual(output);
    // no status yet and no call app running: the meter reads the output (themLevel), so that row lights
    expect(activeSources(config, auto, null, devices, [app("chrome.exe")])).toEqual(output);
    expect(themLevel({ devices, levels: { Speakers: 0.3 }, apps: [app("chrome.exe")], status: null, them: them("default"), source: auto })).toBe(0.3);
    // a call app is running but not followed yet: the meter reads that app, so no device lights
    expect(activeSources(config, auto, null, devices, [app("zoom.exe", { call_app: true })])).toEqual({ you: "in:Array Mic", themDevice: null, themApp: null });
    // following one app: only the app
    const found = status({ mode: "call_app_auto", state: "capturing", exe: "Teams.exe" });
    expect(activeSources(config, auto, found, devices, [])).toEqual({ you: "in:Array Mic", themDevice: null, themApp: "teams.exe" });
  });

  it("a side is on a device when the kind and the real id match, a saved default included", () => {
    expect(isSideDevice(you("default"), "in", "Array Mic", devices)).toBe(true);
    expect(isSideDevice(you("default"), "in", "USB Mic", devices)).toBe(false);
    expect(isSideDevice(you("default"), "out", "Array Mic", devices)).toBe(false);
    expect(isSideDevice(them("default"), "out", "Speakers", devices)).toBe(true);
    expect(isSideDevice(them("Headset"), "out", "Speakers", devices)).toBe(false);
  });

  it("a saved device that is not listed matches no row, and with no devices at all nothing is lit", () => {
    // Its key names a device no row has (it is unplugged), so no row can light.
    expect(sideDeviceKey(you("Unplugged"), devices)).toBe("in:Unplugged");
    const none: AudioDeviceList = { inputs: [], outputs: [] };
    const active = activeSources({ you: you("default"), them: them("default") }, { mode: "all" }, null, none);
    expect(active).toEqual({ you: null, themDevice: null, themApp: null });
  });
});

describe("the level Them shows (bug: the meter did not move on one app)", () => {
  const levels = { Speakers: 0.05, Headset: 0.5, "Array Mic": 0.3, "USB Mic": 0.4, [appLevelKey("chrome.exe")]: 0.7, [appLevelKey("zoom.exe")]: 0.2 };
  const base = { devices, levels, apps: [app("zoom.exe", { call_app: true }), app("chrome.exe")], status: null as ThemSourceStatus | null };

  it("one app: the app's own meter, not the output's", () => {
    const level = themLevel({ ...base, them: them("default"), source: { mode: "app", exe: "chrome.exe", name: "Chrome" } });
    expect(level).toBe(0.7);
    // an app that makes no sound is silent even while the output is loud
    expect(themLevel({ ...base, them: them("Headset"), source: { mode: "app", exe: "spotify.exe", name: null } })).toBe(0);
  });

  it("one app: the exe is matched in any letter case, as the app list and the saved source differ", () => {
    expect(themLevel({ ...base, them: them(), source: { mode: "app", exe: "Chrome.EXE", name: null } })).toBe(0.7);
  });

  it("the PC's sound is the output's level, and the default output is the real default device", () => {
    expect(themLevel({ ...base, them: them("default"), source: { mode: "all" } })).toBe(0.05);
    expect(themLevel({ ...base, them: them("Headset"), source: { mode: "all" } })).toBe(0.5);
  });

  it("a microphone is that microphone's level, whatever source was saved", () => {
    expect(themLevel({ ...base, them: them("USB Mic", true), source: { mode: "app", exe: "chrome.exe", name: null } })).toBe(0.4);
  });

  it("auto: follows the app in the meeting, else the loudest call app, else the output", () => {
    const auto = { mode: "call_app_auto" } as const;
    const following = status({ mode: "call_app_auto", state: "capturing", exe: "chrome.exe" });
    expect(themLevel({ ...base, them: them(), source: auto, status: following })).toBe(0.7);
    expect(themLevel({ ...base, them: them(), source: auto })).toBe(0.2); // Zoom is the only call app
    expect(themLevel({ ...base, them: them(), source: auto, apps: [app("chrome.exe")] })).toBe(0.05);
    // it fell back to all sound: the output
    expect(themLevel({ ...base, them: them(), source: auto, status: status({ mode: "call_app_auto", state: "all" }) })).toBe(0.05);
  });

  it("You is its own device, default included", () => {
    expect(youLevel(you("default"), devices, levels)).toBe(0.3);
    expect(youLevel(you("USB Mic"), devices, levels)).toBe(0.4);
    expect(youLevel(you("Headset", false), devices, levels)).toBe(0.5);
  });
});

describe("the meter feed", () => {
  it("shows silence as an empty bar and ordinary speech as most of it", () => {
    expect(meterFill(0)).toBe(0);
    expect(meterFill(Number.NaN)).toBe(0);
    expect(meterFill(-1)).toBe(0);
    expect(meterFill(0.1)).toBeCloseTo(Math.sqrt(0.25));
    expect(meterFill(5)).toBe(1);
  });

  it("an app the event no longer lists drops to silence, devices are untouched", () => {
    let state = applyDeviceLevels({ levels: {}, peaks: {} }, [{ device_id: "Speakers", level: 0.4 }]);
    state = applyAppLevels(state, [
      { exe: "Chrome.exe", level: 0.6 },
      { exe: "zoom.exe", level: 0.1 },
    ]);
    expect(state.levels[appLevelKey("chrome.exe")]).toBe(0.6);
    state = applyAppLevels(state, [{ exe: "zoom.exe", level: 0.2 }]);
    expect(state.levels[appLevelKey("chrome.exe")]).toBe(0);
    expect(state.levels[appLevelKey("zoom.exe")]).toBe(0.2);
    expect(state.levels.Speakers).toBe(0.4);
  });

  it("a peak jumps up at once and falls slowly", () => {
    let state = applyDeviceLevels({ levels: {}, peaks: {} }, [{ device_id: "Speakers", level: 0.8 }]);
    expect(state.peaks.Speakers).toBe(0.8);
    state = applyDeviceLevels(state, [{ device_id: "Speakers", level: 0.1 }]);
    expect(state.peaks.Speakers).toBeCloseTo(0.76);
  });
});
