import { describe, expect, it } from "vitest";
import { DEFAULT_AUTO_EXPORT, autoExportReady, normalizeAutoExport, savedAutoExport } from "./autoExportConfig";

describe("auto-export setting", () => {
  it("is off by default, with Markdown chosen and no folder", () => {
    expect(DEFAULT_AUTO_EXPORT).toEqual({ enabled: false, folder: "", formats: ["markdown"] });
  });

  it("a config saved before the setting existed (nothing) gives the defaults", () => {
    expect(normalizeAutoExport(undefined)).toEqual(DEFAULT_AUTO_EXPORT);
    expect(normalizeAutoExport(null)).toEqual(DEFAULT_AUTO_EXPORT);
    expect(normalizeAutoExport("junk")).toEqual(DEFAULT_AUTO_EXPORT);
  });

  it("fills what a partial or damaged value misses and drops unknown formats", () => {
    expect(normalizeAutoExport({ enabled: true })).toEqual({ enabled: true, folder: "", formats: ["markdown"] });
    expect(normalizeAutoExport({ enabled: "yes", folder: 5, formats: ["json", "pdf", "vtt"] })).toEqual({ enabled: false, folder: "", formats: ["vtt", "json"] });
    expect(normalizeAutoExport({ formats: "srt" }).formats).toEqual(["markdown"]);
  });

  it("never takes the folder from a saved value, and never saves it", () => {
    expect(normalizeAutoExport({ enabled: true, folder: "C:/x", formats: ["srt"] })).toEqual({ enabled: true, folder: "", formats: ["srt"] });
    expect(savedAutoExport({ enabled: true, folder: "C:/x", formats: ["srt"] })).toEqual({ enabled: true, formats: ["srt"] });
    expect("folder" in savedAutoExport({ enabled: false, folder: "", formats: [] })).toBe(false);
  });

  it("is ready only with the switch on, a folder and at least one format", () => {
    expect(autoExportReady({ enabled: true, folder: "C:\\x", formats: ["srt"] })).toBe(true);
    expect(autoExportReady({ enabled: false, folder: "C:\\x", formats: ["srt"] })).toBe(false);
    expect(autoExportReady({ enabled: true, folder: " ", formats: ["srt"] })).toBe(false);
    expect(autoExportReady({ enabled: true, folder: "C:\\x", formats: [] })).toBe(false);
  });
});
