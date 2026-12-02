// What "Them" listens to: all system audio, the call app NexQ sees, or one app.
// The saved setting, its labels, and the wording of the "no audio" notice.

import type { PerAppSupport, ThemAudioSource, ThemSourceStatus } from "./types";

export const ALL_SYSTEM_AUDIO: ThemAudioSource = { mode: "all" };
export const CALL_APP_AUTO: ThemAudioSource = { mode: "call_app_auto" };

/** Shown next to the disabled options when the backend gave no reason. */
export const NEEDS_WINDOWS_11 = "Needs Windows 11";

/** What a PC without per-app capture reports until the backend answers. */
export const PER_APP_UNKNOWN: PerAppSupport = { supported: false, reason: null };

/**
 * The saved source, whatever is in the store: a config saved before this
 * setting, or one with something unknown, captures all system audio.
 */
export function normalizeThemAudioSource(raw: unknown): ThemAudioSource {
  if (raw && typeof raw === "object") {
    const value = raw as { mode?: unknown; exe?: unknown; name?: unknown };
    if (value.mode === "call_app_auto") return CALL_APP_AUTO;
    if (value.mode === "app" && typeof value.exe === "string" && value.exe.trim() !== "") {
      const name = typeof value.name === "string" && value.name.trim() !== "" ? value.name : null;
      return { mode: "app", exe: value.exe.trim().toLowerCase(), name };
    }
  }
  return ALL_SYSTEM_AUDIO;
}

/** "zoom.exe" -> "Zoom": the file name without ".exe", first letter capitalized. */
export function appNameFromExe(exe: string): string {
  const file = exe.split(/[\\/]/).pop() ?? exe;
  const stem = file.replace(/\.exe$/i, "");
  return stem.charAt(0).toUpperCase() + stem.slice(1);
}

/** The name to show for a chosen app. */
export function appLabel(source: Extract<ThemAudioSource, { mode: "app" }>): string {
  return source.name?.trim() ? source.name : appNameFromExe(source.exe);
}

export function sourceEquals(a: ThemAudioSource, b: ThemAudioSource): boolean {
  if (a.mode !== b.mode) return false;
  return a.mode !== "app" || (b.mode === "app" && a.exe === b.exe);
}

/** Full name of a source, for lists and tooltips. */
export function sourceLabel(source: ThemAudioSource): string {
  switch (source.mode) {
    case "all":
      return "All system audio";
    case "call_app_auto":
      return "Call app (auto)";
    case "app":
      return appLabel(source);
  }
}

/** The app name a status is about, when it is about one. */
function statusApp(status: ThemSourceStatus): string {
  return status.app_name?.trim() || (status.exe ? appNameFromExe(status.exe) : "the app");
}

/**
 * Short text for the chip on the Them control: what "Them" listens to right
 * now. A per-app mode that captures everything says so ("All audio"), never
 * pretending to follow an app.
 */
export function chipLabel(status: ThemSourceStatus | null, saved: ThemAudioSource): string {
  if (!status) return saved.mode === "app" ? appLabel(saved) : saved.mode === "call_app_auto" ? "Call app" : "All audio";
  if (status.state === "all") return "All audio";
  return statusApp(status);
}

/** Where the chip's tooltip and screen-reader text explain it. */
export function chipDescription(status: ThemSourceStatus | null, saved: ThemAudioSource): string {
  if (!status) return `Listening to: ${sourceLabel(saved)}`;
  if (status.state === "all") {
    return status.note ? `Listening to all system audio. ${status.note}` : "Listening to all system audio";
  }
  const app = statusApp(status);
  const prefix = status.mode === "call_app_auto" ? "Call app (auto): " : "";
  switch (status.state) {
    case "no_audio":
      return `${prefix}No audio from ${app}`;
    case "closed":
      return `${prefix}${app} isn't running`;
    default:
      return `${prefix}Listening to ${app} only`;
  }
}

export interface SourceNotice {
  /** "No audio from Zoom". */
  text: string;
  /** Why, when it is not just silence. */
  detail: string | null;
}

/**
 * The notice for an app that is quiet or closed; null while all is well. It
 * never offers anything by itself: the button beside it switches to all system
 * audio for this meeting.
 */
export function noAudioNotice(status: ThemSourceStatus | null): SourceNotice | null {
  if (!status || (status.state !== "no_audio" && status.state !== "closed")) return null;
  const app = statusApp(status);
  return { text: `No audio from ${app}`, detail: status.state === "closed" ? `${app} isn't running` : null };
}
