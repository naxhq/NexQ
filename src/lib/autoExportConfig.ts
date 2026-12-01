import type { AutoExportConfig, AutoExportFormat } from "./types";

const FORMATS: AutoExportFormat[] = ["markdown", "srt", "vtt", "json"];

/** Off until the user turns it on and picks a folder; Markdown is the default format. */
export const DEFAULT_AUTO_EXPORT: AutoExportConfig = { enabled: false, folder: "", formats: ["markdown"] };

/**
 * A saved auto-export setting as a complete one. A config saved by an older version
 * (no key), a partial or a damaged value falls back to the defaults field by field.
 * The folder is never read from a saved value (the backend keeps it): it is always "".
 */
export function normalizeAutoExport(value: unknown): AutoExportConfig {
  if (!value || typeof value !== "object") return { ...DEFAULT_AUTO_EXPORT, formats: [...DEFAULT_AUTO_EXPORT.formats] };
  const v = value as Partial<AutoExportConfig>;
  const formats = Array.isArray(v.formats) ? FORMATS.filter((f) => v.formats!.includes(f)) : [...DEFAULT_AUTO_EXPORT.formats];
  return {
    enabled: v.enabled === true,
    folder: "",
    formats,
  };
}

/** The part of the setting that is saved in config.json: never the folder. */
export function savedAutoExport(config: AutoExportConfig): Omit<AutoExportConfig, "folder"> {
  return { enabled: config.enabled, formats: [...config.formats] };
}

/** Whether the automatic export has everything it needs to write a file. */
export function autoExportReady(config: AutoExportConfig): boolean {
  return config.enabled && config.folder.trim().length > 0 && config.formats.length > 0;
}
