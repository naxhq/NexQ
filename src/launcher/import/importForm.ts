// The rules of "Add a meeting from a recording" that need no screen: which files
// count as media, where a drop goes, what the dialog accepts, and the words of a job row.
import type { ImportProviderChoice, ImportProviderOption, JobView, MediaInfo } from "../../lib/types";
import { supportedPaths } from "../../workspace/addMaterial";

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
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "Length unknown";
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, "0")} s`;
  return `${s} s`;
}

export function formatSize(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1_000_000) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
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
  if (!form.info) errors.file = "Choose a recording first.";
  const iso = fromLocalInput(form.when);
  if (!iso) errors.when = "Enter the date and time of the recording.";
  else if (new Date(iso).getTime() > now.getTime() + 24 * 3600 * 1000) errors.when = "The date is in the future.";
  if (form.title.trim().length > MAX_TITLE) errors.title = `The title is longer than ${MAX_TITLE} characters.`;
  if (!form.workspaceId) errors.workspace = "Pick a workspace.";
  if (!form.language) errors.language = "Pick the language of the recording.";
  if (!form.provider) errors.provider = "Pick how to transcribe it.";
  else if (!form.provider.available) errors.provider = form.provider.unavailable_reason ?? "That option is not available.";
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
      const phase = job.phase ?? "Working";
      const shown = phase === "Transcribing in the cloud" ? "Transcribing" : phase;
      return `${shown}… ${percent}%`;
    }
    case "queued":
      return job.waiting ?? "Waiting to start";
    case "failed":
      return job.error ?? "It did not work.";
    case "interrupted":
      return "Interrupted";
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
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
