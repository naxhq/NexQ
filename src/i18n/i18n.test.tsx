import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import i18n, {
  NAMESPACES,
  formatDuration,
  formatList,
  formatNumber,
  formatPercent,
  formatRelative,
  getLanguage,
  pseudoize,
  setLanguage,
  useT,
} from "./index";
import { pseudoizeTree } from "./pseudo";

afterEach(async () => {
  cleanup();
  await setLanguage("en");
});

describe("pseudo-locale", () => {
  it("accents letters, pads by 40% and keeps placeholders and tags", () => {
    const out = pseudoize("Hello {{name}}, <0>click</0> now");
    expect(out.startsWith("[Ĥéļļö {{name}}, <0>")).toBe(true);
    expect(out).toContain("{{name}}");
    expect(out).toContain("<0>");
    expect(out).toContain("</0>");
    const plain = "Hello , click now".length;
    const pad = (out.match(/~/g) ?? []).length;
    expect(pad).toBe(Math.ceil(plain * 0.4));
  });

  it("breaks a long pad into short runs so it wraps like words instead of overflowing a narrow box", () => {
    const out = pseudoize("A fairly long label that needs a long pad");
    const runs = out.slice(out.indexOf(" ~") + 1, -1).split("​");
    expect(runs.length).toBeGreaterThan(1);
    for (const run of runs) expect(run).toMatch(/^~{1,6}$/);
  });

  it("walks nested catalogs and keeps plural key names", () => {
    expect(pseudoizeTree({ a: { b_one: "one", b_other: "many" }, n: 3 })).toEqual({
      a: { b_one: "[öñé ~~]", b_other: "[ɱáñý ~~]" },
      n: 3,
    });
  });
});

describe("setLanguage", () => {
  function Probe() {
    const t = useT("common");
    return <p>{t("help.about", { label: "echo" })}</p>;
  }

  it("starts in English with every namespace registered", () => {
    expect(getLanguage()).toBe("en");
    for (const ns of NAMESPACES) expect(i18n.hasResourceBundle("en", ns)).toBe(true);
    expect(i18n.t("common:help.about", { label: "echo" })).toBe("About echo");
  });

  it("switches the pseudo-locale on and off, re-rendering mounted components", async () => {
    render(<Probe />);
    expect(screen.getByText("About echo")).toBeInTheDocument();
    await act(() => setLanguage("en-XA"));
    expect(screen.getByText(/^\[Áƀöûţ echo/)).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
    await act(() => setLanguage("en"));
    expect(screen.getByText("About echo")).toBeInTheDocument();
  });

  it("an unknown or empty code means English", async () => {
    await setLanguage("xx");
    expect(getLanguage()).toBe("en");
    await setLanguage(null);
    expect(getLanguage()).toBe("en");
  });

  it("a key a language does not have yet shows the English text", async () => {
    await setLanguage("de");
    expect(getLanguage()).toBe("de");
    expect(document.documentElement.lang).toBe("de");
    i18n.addResource("en", "common", "test.onlyInEnglish", "Only in English");
    expect(i18n.t("common:test.onlyInEnglish")).toBe("Only in English");
    expect(i18n.t("common:help.learnMore")).not.toBe("Learn more");
    await setLanguage("en");
  });
});

describe("format helpers", () => {
  it("format numbers, percents and lists in the given language", () => {
    expect(formatNumber(1234.5, undefined, "en")).toBe("1,234.5");
    expect(formatNumber(1234.5, undefined, "de")).toBe("1.234,5");
    expect(formatPercent(0.253, "en")).toBe("25.3%");
    expect(formatList(["a", "b", "c"], "conjunction", "en")).toBe("a, b, and c");
  });

  it("format numbers, percents and lists the Russian way", () => {
    expect(formatNumber(1234.5, undefined, "ru")).toBe("1 234,5");
    expect(formatPercent(0.253, "ru")).toBe("25,3 %");
    expect(formatList(["a", "b", "c"], "conjunction", "ru")).toBe("a, b и c");
  });

  it("describe a relative time and a duration", () => {
    const now = new Date("2026-12-02T12:00:00Z");
    expect(formatRelative(new Date("2026-11-29T12:00:00Z"), now, "en")).toBe("3 days ago");
    expect(formatRelative(now, now, "en")).toBe("now");
    expect(formatDuration(3725, "en")).toMatch(/1\s?hr.*2\s?min/);
    expect(formatDuration(0, "en")).toMatch(/0\s?sec/);
  });
});
