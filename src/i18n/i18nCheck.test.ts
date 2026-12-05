import { describe, expect, it } from "vitest";
import { releaseBlockers, statusReport } from "../../scripts/i18n-status.mjs";
import releaseScript from "../../scripts/release.js?raw";
import {
  checkCatalogs,
  compareCatalog,
  findLogicStrings,
  findMissingKeyUses,
  findRawLiterals,
  findUnusedKeys,
  isAllowed,
  loadAllowlist,
  loadCatalogs,
  isSkippedFile,
  scanLiterals,
  scanLogicStrings,
  scanUnusedKeys,
  tokensOf,
  usageOf,
  walk,
} from "../../scripts/i18n-check.mjs";

describe("the real catalogs", () => {
  it("have no problems, and every t('ns:key') in the code names an English key", () => {
    const catalogs = loadCatalogs();
    const { problems } = checkCatalogs(catalogs);
    expect(problems).toEqual([]);
    expect(findMissingKeyUses(walk(), catalogs)).toEqual([]);
  }, 30000);

  it("have no English key that no code uses (when you remove UI, remove its keys from every catalog)", () => {
    expect(scanUnusedKeys(loadCatalogs())).toEqual([]);
  }, 30000);

  it("explains every key the allowlist keeps although the scan finds no use for it", () => {
    for (const entry of loadAllowlist().unusedKeys ?? []) {
      expect(entry.key, JSON.stringify(entry)).toMatch(/^[A-Za-z-]+:[\w.]+\*?$/);
      expect(entry.reason?.length ?? 0, JSON.stringify(entry)).toBeGreaterThan(20);
    }
  });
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

describe("unused key scan", () => {
  const catalog = (namespaces: Record<string, Record<string, unknown>>) => [{ lang: "en", namespaces }];
  const unused = (ts: string, namespaces: Record<string, Record<string, unknown>>, rust = "", allow = {}) =>
    findUnusedKeys(catalog(namespaces), usageOf([{ kind: "ts", text: ts }, { kind: "rust", text: rust }]), allow).map((k) => `${k.ns}:${k.key}`);

  it("counts a key as used when a string in the code is the key, with or without its namespace", () => {
    const ns = { settings: { a: { b: "B", c: "C", d: "D" }, gone: "G" }, common: { on: "On" } };
    expect(unused(`t("a.b"); i18n.t("settings:a.c"); <Trans i18nKey="a.d" />; const k = { labelKey: "common:on" };`, ns)).toEqual(["settings:gone"]);
  });

  it("counts the whole branch a template or a concatenation can build", () => {
    const ns = { settings: { method: { fast: "F", slow: "S" }, errors: { x: "X", y: "Y" }, body: { a: "A" }, other: "O" } };
    const src = "t(`method.${m}`); t(\"errors.\" + code); const body = (k: string) => t(`${k}.a`);";
    // `${k}.a` is too short to say anything: a leading wildcard needs a dotted leaf of three letters or more.
    expect(unused(src, ns)).toEqual(["settings:body.a", "settings:other"]);
    expect(unused("t(`${k}.body`); t(`x.${a}.${b}`)", { settings: { q: { body: "B" }, other: "O" } })).toEqual(["settings:other"]);
  });

  it("never lets a pattern with nothing fixed, or only a namespace, cover everything", () => {
    const ns = { app: { a: "A" }, settings: { b: "B" } };
    expect(unused("const v = `app:${exe}`; const w = `${a}:${b}`; const x = `${n}ms`; startsWith(\"app:\");", ns)).toEqual(["app:a", "settings:b"]);
  });

  it("counts a plural family by its base and a context key by the key before the suffix", () => {
    const ns = { chat: { files_one: "1 file", files_other: "{{count}} files", ladder_agent: "A", ladder_tools: "T", lost_agent: "L" } };
    expect(unused('t("files", { count }); t("strategy.ladder"); t("ladder", { context })', ns)).toEqual(["chat:lost_agent"]);
  });

  it("reads past regex literals with quotes and backticks and apostrophes in JSX text", () => {
    const src = [
      "const CODE = /(```[\\s\\S]*?(?:```|$)|`[^`\\n]*`)/g;",
      "const Q = /[\"']x/;",
      "export const A = () => <p>Don't panic<b>{t(\"a.b\")}</b></p>;",
      "const half = total / 2; const s = i18n.t(\"a.c\"); // it's a comment with \"a.gone\"",
    ].join("\n");
    expect(unused(src, { settings: { a: { b: "B", c: "C", gone: "G" } } })).toEqual(["settings:a.gone"]);
  });

  it("reads the Rust side for backend and tray only", () => {
    const ns = { backend: { ai: { cancelled: "C", lost: "L" }, jobs: { phase: { run: "R" } } }, tray: { quit: "Q", lost: "L" }, settings: { quit: "Q" } };
    const rust = 'UserError::new("ai.cancelled"); format!("jobs.phase.{name}"); // "ai.lost"\nMsg::Quit => "quit",';
    // Rust does not count for the other namespaces: settings:quit is a TypeScript key.
    expect(unused("", ns, rust)).toEqual(["backend:ai.lost", "tray:lost", "settings:quit"]);
  });

  it("leaves out what the allowlist keeps, one key or a branch", () => {
    const ns = { settings: { a: { x: "X", y: "Y" }, b: "B", c: "C" } };
    const allow = { unusedKeys: [{ key: "settings:a.*", reason: "built from data" }, { key: "settings:b", reason: "built from data" }] };
    expect(unused("", ns, "", allow)).toEqual(["settings:c"]);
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
