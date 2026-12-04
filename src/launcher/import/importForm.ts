// The rules of "Add a meeting from a recording" that need no screen: which files
// count as media, where a drop goes, what the dialog accepts, and the words of a job row.
import type { ImportProviderChoice, ImportProviderOption, JobView, MediaInfo } from "../../lib/types";
import { supportedPaths } from "../../workspace/addMaterial";
import i18n, { formatList, formatNumber, formatPercent } from "../../i18n";
import { backendTextNow } from "../../lib/backendMessage";

const tl = (key: string, options?: Record<string, unknown>) => String(i18n.t(`launcher:${key}` as never, options as never));

/** A language code ("ja") as a name in the UI language ("Japanese", "Japanisch"). */
function languageNameOf(code: string): string {
  try {
    return new Intl.DisplayNames([i18n.language || "en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * A text the backend sends as English plus, when it has one, a code of backend.json and its values: in the language
 * of the window, or the English text when there is no code. The backend names a language in English and gives its
 * code too (`languageCode`, `coversCode`); the window names it from the code.
 */
export function codedText(text: string | null | undefined, code?: string | null, params?: Record<string, unknown> | null): string {
  if (!code) return text ?? "";
  const values: Record<string, unknown> = { ...(params ?? {}) };
  for (const [name, codeName] of [["language", "languageCode"], ["covers", "coversCode"]] as const) {
    const named = values[codeName];
    if (typeof named === "string" && named !== "") values[name] = languageNameOf(named);
  }
  return backendTextNow({ code, params: values, message: text ?? "" });
}

/** What a provider offers, in the language of the window ("Stays on this PC. 150 MB on disk."). */
export function providerDetail(option: ImportProviderOption): string {
  return codedText(option.detail, option.detail_code, option.detail_params);
}

/** Why a provider can not be used now, in the language of the window (null when it can). */
export function providerReason(option: ImportProviderOption): string | null {
  return option.unavailable_reason == null ? null : codedText(option.unavailable_reason, option.unavailable_code, option.unavailable_params);
}

/** Audio and video extensions. Mirrors `MEDIA_EXTENSIONS` in src-tauri/src/import/decode.rs. */
export const MEDIA_EXTENSIONS = [
  "wav", "wave", "mp3", "m4a", "m4b", "aac", "alac", "flac", "ogg", "oga", "opus", "weba", "webm", "mkv", "mka", "mp4", "m4v", "mov", "caf",
  "wma", "amr", "3gp",
] as const;

function extensionOf(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function isMediaPath(path: string): boolean {
  return (MEDIA_EXTENSIONS as readonly string[]).includes(extensionOf(path));
}

export interface DropRouting {
  /** Audio and video: they open "Add a meeting from a recording". */
  media: string[];
  /** PDF, text, Markdown and Word files: the library of the open workspace, as before. */
  documents: string[];
  /** Anything else. */
  other: string[];
}

/** Where each dropped path goes. A drop of both kinds is split: nothing is lost. */
export function routeDrop(paths: string[]): DropRouting {
  const media = paths.filter(isMediaPath);
  const rest = paths.filter((p) => !isMediaPath(p));
  const { ok, skipped } = supportedPaths(rest);
  return { media, documents: ok, other: skipped };
}

/** What the full-window overlay says while files are dragged over the window (null: no overlay of ours). */
export function dropOverlayFor(paths: string[]): "meeting" | "documents" | null {
  if (paths.length === 0) return null;
  return routeDrop(paths).media.length > 0 ? "meeting" : "documents";
}

/** 1 h 02 min, 12 min 05 s, 45 s. */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return tl("import.form.lengthUnknown");
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return tl("import.form.hoursMinutes", { h, m: String(m).padStart(2, "0") });
  if (m > 0) return tl("import.form.minutesSeconds", { m, s: String(s).padStart(2, "0") });
  return tl("import.form.seconds", { s });
}

export function formatSize(bytes: number): string {
  if (bytes >= 1_000_000_000) return tl("import.form.gb", { n: formatNumber(bytes / 1e9, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }) });
  if (bytes >= 1_000_000) return tl("import.form.mb", { n: formatNumber(Math.round(bytes / 1e6), { useGrouping: false }) });
  return tl("import.form.kb", { n: formatNumber(Math.max(1, Math.round(bytes / 1000)), { useGrouping: false }) });
}

const pad = (n: number) => String(n).padStart(2, "0");

/** An instant (RFC 3339) as the value of a `datetime-local` field, in the local time zone. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The value of a `datetime-local` field (local time) as an RFC 3339 instant, or null when it is not a date. */
export function fromLocalInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export interface ImportForm {
  info: MediaInfo | null;
  /** The value of the date field. */
  when: string;
  title: string;
  workspaceId: string;
  language: string;
  provider: ImportProviderOption | null;
}

export type ImportErrors = Partial<Record<"file" | "when" | "title" | "workspace" | "language" | "provider", string>>;

export const MAX_TITLE = 200;

/** What is wrong with the form, field by field (empty: it can be started). */
export function validateImport(form: ImportForm, now: Date = new Date()): ImportErrors {
  const errors: ImportErrors = {};
  if (!form.info) errors.file = tl("import.errors.file");
  const iso = fromLocalInput(form.when);
  if (!iso) errors.when = tl("import.errors.when");
  else if (new Date(iso).getTime() > now.getTime() + 24 * 3600 * 1000) errors.when = tl("import.errors.future");
  if (form.title.trim().length > MAX_TITLE) errors.title = tl("import.errors.title", { max: MAX_TITLE });
  if (!form.workspaceId) errors.workspace = tl("import.errors.workspace");
  if (!form.language) errors.language = tl("import.errors.language");
  if (!form.provider) errors.provider = tl("import.errors.provider");
  else if (!form.provider.available) errors.provider = providerReason(form.provider) ?? tl("import.errors.unavailable");
  return errors;
}

export function hasErrors(errors: ImportErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** The key a provider option is picked by. */
export function optionKey(o: Pick<ImportProviderOption, "id" | "model">): string {
  return `${o.id}|${o.model ?? ""}`;
}

/**
 * The option to start on: the last one used when it can still be used, else the one the
 * app marks as the default, else the first one that is available (null when none is).
 */
export function chooseProvider(options: ImportProviderOption[], saved: ImportProviderChoice | null): ImportProviderOption | null {
  const usable = options.filter((o) => o.available);
  const last = saved ? usable.find((o) => o.id === saved.id && (o.model ?? null) === (saved.model ?? null)) : undefined;
  return last ?? usable.find((o) => o.is_default) ?? usable[0] ?? null;
}

/** "Transcribing… 42%" for a running job, the reason it waits, or the reason it failed. */
export function jobStatusText(job: JobView): string {
  const percent = Math.round(Math.min(1, Math.max(0, job.progress)) * 100);
  switch (job.status) {
    case "running": {
      const phase = job.phase ? codedText(job.phase, job.phase_code) : tl("import.job.working");
      return tl("import.job.progress", { phase, percent: formatPercent(percent / 100) });
    }
    case "queued":
      return job.waiting ? codedText(job.waiting, job.waiting_code) : tl("import.job.waiting");
    case "failed":
      return job.error ? codedText(job.error, job.error_code, job.error_params) : tl("import.job.failed");
    case "interrupted":
      return tl("import.job.interrupted");
    default:
      return "";
  }
}

/** A job is shown in the list while it is not done or cancelled. */
export function isOpenJob(job: JobView): boolean {
  return job.status === "queued" || job.status === "running" || job.status === "failed" || job.status === "interrupted";
}

/** The name of a provider without its model: "Deepgram (nova-3)" is "Deepgram". */
export function providerName(option: ImportProviderOption): string {
  return option.label.split(" (")[0];
}

/** "Deepgram", "Deepgram and Groq": every cloud service that gets the audio, each named once. */
export function uploadTargets(options: Array<ImportProviderOption | null | undefined>): string {
  const names: string[] = [];
  for (const o of options) {
    if (o?.uploads && !names.includes(providerName(o))) names.push(providerName(o));
  }
  return names.length <= 1 ? (names[0] ?? "") : formatList(names);
}
