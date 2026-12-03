import { describe, expect, it } from "vitest";
import { releaseBlockers, statusReport } from "../../scripts/i18n-status.mjs";
import releaseScript from "../../scripts/release.js?raw";
import {
  checkCatalogs,
  compareCatalog,
  findLogicStrings,
  findMissingKeyUses,
  findRawLiterals,
  isAllowed,
  loadAllowlist,
  loadCatalogs,
  isSkippedFile,
  scanLiterals,
  scanLogicStrings,
  tokensOf,
  walk,
} from "../../scripts/i18n-check.mjs";

describe("the real catalogs", () => {
  it("have no problems, and every t('ns:key') in the code names an English key", () => {
    const catalogs = loadCatalogs();
    const { problems } = checkCatalogs(catalogs);
    expect(problems).toEqual([]);
    expect(findMissingKeyUses(walk(), catalogs)).toEqual([]);
  }, 30000);
});

describe("the real code", () => {
  it("has no English typed into JSX text, aria-label, placeholder and the other text attributes", () => {
    expect(scanLiterals(walk())).toEqual([]);
  }, 30000);

  it("says why every file or folder the scans skip is skipped", () => {
    const { files = [] } = loadAllowlist();
    expect(files.length).toBeGreaterThan(0);
    for (const entry of files) {
      expect(typeof entry, JSON.stringify(entry)).toBe("object");
      const { path, reason } = entry as { path: string; reason: string };
      expect(path, JSON.stringify(entry)).toBeTruthy();
      expect(reason?.length ?? 0, JSON.stringify(entry)).toBeGreaterThan(20);
    }
    // Demo mode is skipped by an entry with a reason, not by a hidden rule in the walker.
    expect(isSkippedFile("demo/DemoPicker.tsx", loadAllowlist())).toBe(true);
    expect(walk().some((f) => /[\\/]demo[\\/]/.test(f))).toBe(true);
  });

  it("has no English typed into toasts, dialogs, store errors, constants or ui defaults", () => {
    expect(scanLogicStrings(walk())).toEqual([]);
  }, 30000);

  it("has no sentence-like English left in code, except what the allowlist keeps for a reason", () => {
    expect(scanLogicStrings(walk(), undefined, { prose: true })).toEqual([]);
  }, 30000);

  it("writes no em or en dash in any English catalog value", () => {
    const en = loadCatalogs().find((c) => c.lang === "en");
    const dashes: string[] = [];
    const walkTree = (node: unknown, path: string) => {
      if (typeof node === "string") {
        if (/[\u2013\u2014]/.test(node)) dashes.push(`${path}: ${node}`);
      } else if (node && typeof node === "object") {
        for (const [k, v] of Object.entries(node)) walkTree(v, `${path}.${k}`);
      }
    };
    for (const [ns, tree] of Object.entries(en?.namespaces ?? {})) walkTree(tree, ns);
    expect(dashes).toEqual([]);
  });

  it("explains every English string the allowlist keeps", () => {
    const { logic = [] } = loadAllowlist();
    expect(logic.length).toBeGreaterThan(0);
    for (const entry of logic) {
      expect(entry.file, JSON.stringify(entry)).toBeTruthy();
      expect(entry.reason?.length ?? 0, JSON.stringify(entry)).toBeGreaterThan(20);
    }
  });
});

describe("catalog comparison", () => {
  const en = { a: "Hello {{name}}", b: { c: "Save" }, n_one: "{{count}} file", n_other: "{{count}} files" };

  it("reports missing, empty, extra keys and changed placeholders", () => {
    const de = { a: "Hallo {{nom}}", b: { c: "" }, extra: "x", n_one: "{{count}} Datei", n_other: "{{count}} Dateien" };
    const kinds = compareCatalog("de", "settings", en, de).map((p) => `${p.kind}:${p.key}`).sort();
    expect(kinds).toEqual(["empty:b.c", "extra:extra", "placeholders:a"]);
    expect(compareCatalog("de", "settings", en, {}).map((p) => p.kind)).toContain("missing");
  });

  it("asks each language for the plural forms it needs", () => {
    const pl = { a: "Cześć {{name}}", b: { c: "Zapisz" }, n_one: "{{count}} plik", n_other: "{{count}} plików" };
    const problems = compareCatalog("pl", "settings", en, pl);
    expect(problems.map((p) => p.kind)).toEqual(["plural"]);
    expect(problems[0].detail).toMatch(/_few.*_many|_many.*_few/);
    // Japanese has one form, so _other alone is complete.
    const ja = { a: "こんにちは {{name}}", b: { c: "保存" }, n_other: "{{count}} 個のファイル" };
    expect(compareCatalog("ja", "settings", en, ja)).toEqual([]);
  });

  it("compares placeholders and tags in any order", () => {
    expect(tokensOf("<0>{{b}}</0> and {{a}}")).toEqual(tokensOf("{{a}} y <0>{{b}}</0>"));
  });
});

describe("raw literal scan", () => {
  const allow = loadAllowlist();
  const texts = (src: string) =>
    findRawLiterals(src)
      .filter((h) => !isAllowed(h.text.replace(/\s+/g, " ").trim(), allow))
      .map((h) => `${h.kind}: ${h.text.trim()}`);

  it("finds JSX text, text attributes and strings in conditions", () => {
    const src = `
      export function A({ on }: { on: boolean }) {
        return (
          <div>
            <button aria-label="Close panel" className="btn">Save changes</button>
            <p>{t("a.b")}</p>
            <span>{on ? "Enabled" : "Disabled"}</span>
          </div>
        );
      }`;
    expect(texts(src)).toEqual([
      "attr aria-label: Close panel",
      "text: Save changes",
      "expression: Enabled",
      "expression: Disabled",
    ]);
  });

  it("ignores t() calls, class names, brand names, numbers, generics and code after the JSX", () => {
    const src = `
      const [x, setX] = useState<string>("");
      export function A() {
        return (
          <div className="a b">
            <b>Deepgram</b> <i>{count}</i> <Kbd>Ctrl</Kbd> 42
            <span aria-label={t("k")}>{t("other")}</span>
          </div>
        );
      }
      // <p>a comment is not text</p>
      export default A;`;
    expect(texts(src)).toEqual([]);
  });
});

describe("the release gate", () => {
  const row = (lang: string, preview: boolean, done: number, total = 100) => ({ lang, name: lang, preview, total, done, percent: Math.round((done / total) * 1000) / 10, byNamespace: {}, termbase: null });

  it("blocks a release when a shipped language or one of the six is missing a single key", () => {
    // 6999 of 7000 rounds to 100.0 percent, which must still stop the release.
    const blockers = releaseBlockers([row("de", true, 6999, 7000), row("xx", false, 99), row("ja", true, 100), row("pl", true, 50), row("fr", false, 100)]);
    expect(blockers.map((b) => b.lang)).toEqual(["de", "xx"]);
  });

  it("lets another preview language through, and the real catalogs pass", () => {
    expect(releaseBlockers([row("pl", true, 10)])).toEqual([]);
    expect(releaseBlockers(statusReport(loadCatalogs()))).toEqual([]);
  });

  it("is what scripts/release.js checks before it bumps anything", () => {
    const source = releaseScript;
    expect(source).toMatch(/releaseBlockers\(statusReport\(loadCatalogs\(\)\)\)/);
    expect(source.indexOf("releaseBlockers(")).toBeLessThan(source.indexOf('"describe"'));
  });
});
