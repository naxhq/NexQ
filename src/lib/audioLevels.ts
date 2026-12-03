// The live levels in Settings > Audio & Devices, and which devices and apps are actually in use.
// Pure functions, so every rule has a test (audioLevels.test.ts).

import type { AudioApp, AudioDeviceList, PartyAudioConfig, ThemAudioSource, ThemSourceStatus } from "./types";

/** "in" for a microphone, "out" for an output (speakers, headphones). */
export type DeviceKind = "in" | "out";

/** A device row's key: the kind and the id, because an input and an output can share a name. */
export const deviceKey = (kind: DeviceKind, id: string): string => `${kind}:${id}`;

/** The key an app's level is stored under, next to the devices' levels. */
export const appLevelKey = (exe: string): string => `app:${exe.toLowerCase()}`;

/** The bar's fill (0 to 1): amplified, then a square root, so ordinary speech fills most of it. */
export function meterFill(level: number): number {
  const amplified = Math.min(Math.max(Number.isFinite(level) ? level : 0, 0) * 2.5, 1);
  return Math.sqrt(amplified);
}

/** Whether a level is more than the noise floor. */
export const isSound = (level: number): boolean => level > 0.005;

/**
 * The device a saved id stands for. "default" is the system default of that kind: the level
 * events and the rows are keyed by the real device, never by "default".
 */
export function resolveDeviceId(id: string, kind: DeviceKind, devices: AudioDeviceList): string | null {
  if (id && id !== "default") return id;
  const list = kind === "in" ? devices.inputs : devices.outputs;
  return list.find((d) => d.is_default)?.id ?? list[0]?.id ?? null;
}

/** The device row a side is on, as a key; null when the saved device is not in the list. */
export function sideDeviceKey(party: Pick<PartyAudioConfig, "device_id" | "is_input_device">, devices: AudioDeviceList): string | null {
  const kind: DeviceKind = party.is_input_device ? "in" : "out";
  const id = resolveDeviceId(party.device_id, kind, devices);
  return id === null ? null : deviceKey(kind, id);
}

/** Whether `id` of `kind` is the device a side is on already (a saved "default" counts as the real default). */
export function isSideDevice(
  party: Pick<PartyAudioConfig, "device_id" | "is_input_device">,
  kind: DeviceKind,
  id: string,
  devices: AudioDeviceList,
): boolean {
  return party.is_input_device === (kind === "in") && resolveDeviceId(party.device_id, kind, devices) === id;
}

/**
 * In auto mode, whether Them is on the output (all sound) rather than on an app: the backend fell back to
 * all sound, or no call app is known yet. The meter (themLevel) and the lit row (activeSources) share this.
 */
function autoOnDevice(status: ThemSourceStatus | null, apps: AudioApp[]): boolean {
  if (status && status.mode === "call_app_auto") {
    if (status.state === "all") return true;
    if (status.exe) return false;
  }
  return !apps.some((a) => a.call_app);
}

/** What the Levels list highlights: the one device each side is really using. */
export interface ActiveSources {
  /** The device row You is on. */
  you: string | null;
  /** The device row Them is on: a microphone, or the output when it listens to the PC's sound. null for one app. */
  themDevice: string | null;
  /** The app Them is on (an executable), or null. In auto mode it is the call app being followed, once there is one. */
  themApp: string | null;
}

/**
 * Which devices and apps are in use. The bug this replaces: Them on one app still highlighted the
 * output it listened to before, so two devices lit up beside a You microphone. An output only counts
 * for Them while Them listens to the PC's sound; with one app it is just the echo reference.
 */
export function activeSources(
  config: { you: PartyAudioConfig; them: PartyAudioConfig },
  source: ThemAudioSource,
  status: ThemSourceStatus | null,
  devices: AudioDeviceList,
  apps: AudioApp[] = [],
): ActiveSources {
  const you = sideDeviceKey(config.you, devices);
  if (config.them.is_input_device) return { you, themDevice: sideDeviceKey(config.them, devices), themApp: null };
  if (source.mode === "all") return { you, themDevice: sideDeviceKey(config.them, devices), themApp: null };
  if (source.mode === "app") return { you, themDevice: null, themApp: source.exe.toLowerCase() };
  // Auto: the app being followed, once the backend has found one.
  const followed = status && status.mode === "call_app_auto" && status.state !== "all" ? status.exe : null;
  if (followed) return { you, themDevice: null, themApp: followed.toLowerCase() };
  // No call app found: Them hears all sound, and the meter reads the output, so that row is the lit one.
  return { you, themDevice: autoOnDevice(status, apps) ? sideDeviceKey(config.them, devices) : null, themApp: null };
}

/** The readings the meters draw from: devices by name, apps under "app:<exe>". */
export type Levels = Record<string, number>;

/** The level of one device (by its real id). */
export function deviceLevel(levels: Levels, kind: DeviceKind, id: string | null, devices: AudioDeviceList): number {
  const real = id === null ? null : resolveDeviceId(id, kind, devices);
  return real === null ? 0 : (levels[real] ?? 0);
}

/**
 * The level of "Them" for its meter: the microphone or the output it is on, or, for one app, that
 * app's own meter (so the bar moves for the app even when it plays on another output, and before
 * and during a meeting alike). In auto mode it follows the app being followed; with none yet, it
 * shows the loudest known call app, and when the source fell back to all sound, the output.
 */
export function themLevel(args: {
  them: PartyAudioConfig;
  source: ThemAudioSource;
  status: ThemSourceStatus | null;
  devices: AudioDeviceList;
  levels: Levels;
  apps: AudioApp[];
}): number {
  const { them, source, status, devices, levels, apps } = args;
  const onDevice = () => deviceLevel(levels, them.is_input_device ? "in" : "out", them.device_id, devices);
  if (them.is_input_device || source.mode === "all") return onDevice();
  if (source.mode === "app") return levels[appLevelKey(source.exe)] ?? 0;
  if (status && status.mode === "call_app_auto" && status.state !== "all" && status.exe) {
    return levels[appLevelKey(status.exe)] ?? 0;
  }
  if (autoOnDevice(status, apps)) return onDevice();
  return Math.max(...apps.filter((a) => a.call_app).map((a) => levels[appLevelKey(a.exe)] ?? 0));
}

/** The level of "You": the microphone (or output) it is on. */
export function youLevel(you: PartyAudioConfig, devices: AudioDeviceList, levels: Levels): number {
  return deviceLevel(levels, you.is_input_device ? "in" : "out", you.device_id, devices);
}

/** One device-level event applied to the readings, with a slow-falling peak per device. */
export function applyDeviceLevels(
  prev: { levels: Levels; peaks: Levels },
  readings: Array<{ device_id: string; level: number }>,
): { levels: Levels; peaks: Levels } {
  const levels = { ...prev.levels };
  const peaks = { ...prev.peaks };
  for (const { device_id, level } of readings) {
    levels[device_id] = level;
    const cur = peaks[device_id] ?? 0;
    peaks[device_id] = level > cur ? level : cur * 0.95;
  }
  return { levels, peaks };
}

/** One app-level event applied: apps the event no longer lists drop to silence. */
export function applyAppLevels(
  prev: { levels: Levels; peaks: Levels },
  readings: Array<{ exe: string; level: number }>,
): { levels: Levels; peaks: Levels } {
  const levels = { ...prev.levels };
  const peaks = { ...prev.peaks };
  const seen = new Set<string>();
  for (const { exe, level } of readings) {
    const key = appLevelKey(exe);
    seen.add(key);
    levels[key] = level;
    const cur = peaks[key] ?? 0;
    peaks[key] = level > cur ? level : cur * 0.95;
  }
  for (const key of Object.keys(levels)) {
    if (key.startsWith("app:") && !seen.has(key)) {
      levels[key] = 0;
      peaks[key] = (peaks[key] ?? 0) * 0.95;
    }
  }
  return { levels, peaks };
}
