import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { AUTO_STT_LANGUAGE, STT_LANGUAGES, sttLanguageName, sttLanguageOptions } from "./sttLanguages";
import { languageLabel, languageShortLabel } from "./sideLanguage";

// The saved value is a code ("es-ES", "auto") and never changes; the name shown follows the UI language.
describe("transcription language names", () => {
  afterEach(async () => {
    await setLanguage("en");
  });

  it("are Intl.DisplayNames in the UI language, for the same saved codes", async () => {
    expect(sttLanguageName("es-ES")).toBe("Spanish");
    expect(sttLanguageName("zh-CN")).toBe("Simplified Chinese");
    await setLanguage("de");
    expect(sttLanguageName("es-ES")).toBe("Spanisch");
    expect(sttLanguageName("pt-BR")).toBe("Portugiesisch (Brasilien)");
    await setLanguage("ja");
    expect(sttLanguageName("ja-JP")).toBe("日本語");
    expect(sttLanguageName("fr-FR")).toBe("フランス語");
  });

  it("show Auto-detect and its short form from the catalog, not as English", async () => {
    expect(sttLanguageName(AUTO_STT_LANGUAGE)).toBe("Auto-detect");
    expect(languageShortLabel(AUTO_STT_LANGUAGE)).toBe("Auto");
    await setLanguage("de");
    expect(sttLanguageName(AUTO_STT_LANGUAGE)).toBe("Automatisch erkennen");
    expect(languageLabel(AUTO_STT_LANGUAGE)).toBe("Automatisch erkennen");
    await setLanguage("ja");
    expect(sttLanguageName(AUTO_STT_LANGUAGE)).toBe("自動検出");
    expect(languageShortLabel(AUTO_STT_LANGUAGE)).toBe("自動");
  });

  it("list every saved value once, in the same order, whatever the language", async () => {
    const values = STT_LANGUAGES.map((l) => l.value);
    expect(sttLanguageOptions("en").map((o) => o.value)).toEqual(values);
    expect(sttLanguageOptions("ja").map((o) => o.value)).toEqual(values);
    await setLanguage("de");
    const german = sttLanguageOptions("de");
    expect(german[0]).toEqual({ value: "auto", label: "Automatisch erkennen" });
    expect(new Set(german.map((o) => o.label)).size).toBe(values.length);
  });

  it("show a code the list does not have as it is, and the short chip stays the code", () => {
    expect(sttLanguageName("xx-XX")).toBe("xx-XX");
    expect(languageShortLabel("pt-BR")).toBe("PT-BR");
  });
});
