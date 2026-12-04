// What "Them" listens to: sound from this PC, one app, or a microphone.
// The saved setting, the words for it, and the one action that changes it.

import i18n from "../i18n";
import { backendTextNow } from "./backendMessage";
import type { PartyAudioConfig, PerAppSupport, ThemAudioSource, ThemSourceStatus } from "./types";

/** Text in this area's catalog (src/i18n/locales/en/audio.json). */
const tr = (key: string, options?: Record<string, unknown>): string => i18n.t(key, { ns: "audio", ...options }) as string;

export const ALL_SYSTEM_AUDIO: ThemAudioSource = { mode: "all" };
export const CALL_APP_AUTO: ThemAudioSource = { mode: "call_app_auto" };

/** Shown next to the disabled options when the backend gave no reason. */
export const needsWindows11 = (): string => tr("listen.needsWindows11Short");

/** The note of a status ("No call detected, ...") in the UI language: by its code when the backend sent one. */
export function statusNote(status: ThemSourceStatus): string | null {
  if (!status.note) return null;
  if (!status.note_code) return status.note;
  return backendTextNow({ code: status.note_code, params: status.note_params ?? {}, message: status.note });
}

/** Why one app can't be captured on this PC, in the UI language (null when it can, or no reason came). */
export function perAppReason(support: PerAppSupport | null): string | null {
  if (!support?.reason) return null;
  if (!support.reason_code) return support.reason;
  return backendTextNow({ code: support.reason_code, params: {}, message: support.reason });
}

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
      return tr("listen.allSound");
    case "call_app_auto":
      return tr("listen.callAppAuto");
    case "app":
      return appLabel(source);
  }
}

/** The app name a status is about, when it is about one. */
function statusApp(status: ThemSourceStatus): string {
  return status.app_name?.trim() || (status.exe ? appNameFromExe(status.exe) : tr("listen.theApp"));
}

/** What "Them" is on: the PC's sound, one app, or a microphone. */
export type ListenTo = "pc" | "app" | "mic";

/** The segment a saved setup shows: a microphone wins, else one app for any per-app mode, else the PC's sound. */
export function listenToOf(them: Pick<PartyAudioConfig, "is_input_device">, source: ThemAudioSource): ListenTo {
  if (them.is_input_device) return "mic";
  return source.mode === "all" ? "pc" : "app";
}

export interface ListenChoice {
  /** The microphone to use for "mic" (its id, or "default"). */
  mic?: string;
  /** The output device to use for "pc" (its id, or "default"). */
  output?: string;
  /** The app to use for "app". */
  app?: ThemAudioSource;
}

/**
 * The one action behind every change in "Listen to": the Them side's device and the source,
 * together, so they can never disagree (the bug where an app was picked while Them stayed on
 * a microphone). "pc" and "app" put Them on an output; the output also stays the echo reference
 * when one app is followed. "mic" keeps the saved source for when the person comes back.
 */
export function planListenTo(
  them: PartyAudioConfig,
  saved: ThemAudioSource,
  to: ListenTo,
  choice: ListenChoice = {},
): { them: PartyAudioConfig; source: ThemAudioSource } {
  if (to === "mic") {
    const device = choice.mic ?? (them.is_input_device ? them.device_id : "default");
    return { them: { ...them, device_id: device, is_input_device: true }, source: saved };
  }
  const output = choice.output ?? (them.is_input_device ? "default" : them.device_id);
  const onOutput: PartyAudioConfig = { ...them, device_id: output, is_input_device: false };
  if (to === "pc") return { them: onOutput, source: ALL_SYSTEM_AUDIO };
  const app = choice.app ?? (saved.mode === "all" ? CALL_APP_AUTO : saved);
  return { them: onOutput, source: app };
}

/**
 * Short text for the chip on the Them control: what "Them" listens to right
 * now. A per-app mode that captures everything says so ("All sound"), never
 * pretending to follow an app.
 */
export function chipLabel(status: ThemSourceStatus | null, saved: ThemAudioSource, mic = false): string {
  if (mic) return tr("listen.chipMic");
  if (!status) {
    if (saved.mode === "app") return tr("listen.only", { app: appLabel(saved) });
    return saved.mode === "call_app_auto" ? tr("listen.chipCallApp") : tr("listen.chipAll");
  }
  if (status.state === "all") return tr("listen.chipAll");
  return tr("listen.only", { app: statusApp(status) });
}

/** Where the chip's tooltip and screen-reader text explain it. */
export function chipDescription(status: ThemSourceStatus | null, saved: ThemAudioSource, mic = false): string {
  if (mic) return tr("listen.descMic");
  if (!status) return tr("listen.descSaved", { source: sourceLabel(saved) });
  if (status.state === "all") {
    const note = statusNote(status);
    return note ? tr("listen.descAllNote", { note }) : tr("listen.descAll");
  }
  const app = statusApp(status);
  const prefix = status.mode === "call_app_auto" ? tr("listen.descAutoPrefix") : "";
  switch (status.state) {
    case "no_audio":
      return prefix + tr("listen.descQuiet", { app });
    case "closed":
      return prefix + tr("listen.descClosed", { app });
    default:
      return prefix + tr("listen.descOnly", { app });
  }
}

/**
 * The "Now:" line in a meeting: what Them is hearing this second, in the same words as the setting.
 * A per-app mode that found no call says so, rather than naming an app.
 */
export function nowLine(status: ThemSourceStatus | null, saved: ThemAudioSource, mic: boolean): string {
  if (mic) return tr("listen.nowMic");
  if (!status) return tr("listen.nowSaved", { source: nowSavedWords(saved) });
  if (status.state === "all") {
    return status.mode === "call_app_auto" ? tr("listen.nowNoCall") : tr("listen.nowAll");
  }
  const app = statusApp(status);
  if (status.state === "closed") return tr("listen.nowClosed", { app });
  if (status.state === "no_audio") return tr("listen.nowQuiet", { app });
  return tr("listen.nowOnly", { app });
}

function nowSavedWords(saved: ThemAudioSource): string {
  if (saved.mode === "app") return tr("listen.only", { app: appLabel(saved) });
  return saved.mode === "call_app_auto" ? tr("listen.nowWaitingCall") : tr("listen.nowAllWords");
}

export interface SourceNotice {
  /** "No audio from Zoom". */
  text: string;
  /** Why, when it is not just silence. */
  detail: string | null;
}

/**
 * The notice for an app that is quiet or closed; null while all is well. It
 * never offers anything by itself: the button beside it switches to all sound
 * from this PC for this meeting.
 */
export function noAudioNotice(status: ThemSourceStatus | null): SourceNotice | null {
  if (!status || (status.state !== "no_audio" && status.state !== "closed")) return null;
  const app = statusApp(status);
  return {
    text: tr("listen.noAudioFrom", { app }),
    detail: status.state === "closed" ? tr("listen.notRunning", { app }) : null,
  };
}
