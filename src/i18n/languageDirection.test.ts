// A language whose language.json says "dir": "rtl" turns the window's text direction on, and
// switching back to a left-to-right language turns it off. The layout is not mirrored yet.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./languages", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./languages")>();
  const isKnownLanguage = (code: string) => code === "ar" || actual.isKnownLanguage(code);
  return { ...actual, isKnownLanguage, languageDirection: (code: string) => (code === "ar" ? "rtl" : actual.languageDirection(code)) };
});

import { loadAllNamespaces, setLanguage } from "./index";

afterEach(async () => {
  await setLanguage("en");
});

describe("setLanguage and text direction", () => {
  it("sets dir=rtl for a right-to-left language and back to ltr for the rest", async () => {
    await loadAllNamespaces();
    await setLanguage("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("ar");
    await setLanguage("ja");
    expect(document.documentElement.dir).toBe("ltr");
    expect(document.documentElement.lang).toBe("ja");
    await setLanguage("en-XA");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("falls back to English text for a language with no catalog files at all", async () => {
    await loadAllNamespaces();
    await setLanguage("ar");
    const { default: i18n } = await import("./index");
    expect(i18n.t("common:cancel")).toBe("Cancel");
  });
});
