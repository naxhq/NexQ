// Adding a language is adding a folder (docs/contributing-translations.md). These tests keep that true:
// the app finds languages from the language.json files, the checks go easy on a language that is still
// in preview, and the scaffold and status scripts do what the guide says.
// @ts-ignore node typings are not part of the app's tsconfig
import fs from "node:fs";
// @ts-ignore node typings are not part of the app's tsconfig
import os from "node:os";
// @ts-ignore node typings are not part of the app's tsconfig
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LANGUAGES, SOURCE_LANGUAGE, isKnownLanguage, languageDirection, sortLanguages, type LanguageInfo } from "./languages";
import { UI_LANGUAGES, normalizeUiLanguage, resolveUiLanguage } from "../lib/uiLanguage";
import { checkCatalogs, checkLanguageInfo, loadCatalogs, type Catalog } from "../../scripts/i18n-check.mjs";
import { defaultNames, main as newMain, scaffoldLanguage } from "../../scripts/i18n-new.mjs";
import { formatStatus, main as statusMain, missingTree, statusReport } from "../../scripts/i18n-status.mjs";

const REPO = path.resolve(".");
const LOCALES = path.join(REPO, "src", "i18n", "locales");
const folders = (dir: string): string[] => fs.readdirSync(dir).filter((n: string) => fs.statSync(path.join(dir, n)).isDirectory());

const made: string[] = [];
afterEach(() => {
  while (made.length) fs.rmSync(made.pop()!, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** A throwaway copy of the English catalogs and the term base, laid out like the repo. */
function tempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nexq-lang-"));
  made.push(dir);
  fs.cpSync(path.join(LOCALES, "en"), path.join(dir, "src", "i18n", "locales", "en"), { recursive: true });
  fs.copyFileSync(path.join(REPO, "src", "i18n", "termbase.json"), path.join(dir, "src", "i18n", "termbase.json"));
  return dir;
}

const info = (over: Partial<LanguageInfo> = {}) => ({ code: "xx", name: "Xish", englishName: "Xish", preview: true, dir: "ltr", ...over });
const cat = (lang: string, namespaces: Record<string, Record<string, unknown>>, over: Record<string, unknown> = {}): Catalog =>
  ({ lang, namespaces, info: info({ code: lang }), ...over }) as Catalog;

describe("languages come from the language.json files", () => {
  it("lists every folder of src/i18n/locales, English first and the rest by English name", () => {
    const onDisk = folders(LOCALES);
    expect([...LANGUAGES.map((l) => l.code)].sort()).toEqual([...onDisk].sort());
    expect(LANGUAGES[0].code).toBe(SOURCE_LANGUAGE);
    const rest = LANGUAGES.slice(1).map((l) => l.englishName);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("has a complete language.json in every folder, named after the folder", () => {
    for (const code of folders(LOCALES)) {
      const raw = JSON.parse(fs.readFileSync(path.join(LOCALES, code, "language.json"), "utf8"));
      expect(checkLanguageInfo(code, raw), code).toEqual([]);
      expect(raw.code).toBe(code);
    }
  });

  it("marks English as the finished source and every other shipped language as a preview", () => {
    expect(LANGUAGES.find((l) => l.code === "en")).toMatchObject({ name: "English", preview: false, dir: "ltr" });
    expect(LANGUAGES.find((l) => l.code === "ja")).toMatchObject({ name: "日本語", englishName: "Japanese", preview: true });
  });

  it("is the only list: the saved-setting check and isKnownLanguage follow it", () => {
    expect([...UI_LANGUAGES]).toEqual(LANGUAGES.map((l) => l.code));
    for (const l of LANGUAGES) {
      expect(isKnownLanguage(l.code)).toBe(true);
      expect(normalizeUiLanguage(l.code)).toBe(l.code);
    }
    expect(isKnownLanguage("en-XA")).toBe(true);
    expect(isKnownLanguage("xx")).toBe(false);
    expect(normalizeUiLanguage("xx")).toBe("en");
    expect(normalizeUiLanguage(undefined)).toBe("en");
  });

  it("sorts English first whatever the input order", () => {
    const mk = (code: string, englishName: string): LanguageInfo => ({ code, name: englishName, englishName, preview: true, dir: "ltr" });
    const sorted = sortLanguages([mk("pt-BR", "Portuguese"), mk("en", "English"), mk("de", "German"), mk("ar", "Arabic")]);
    expect(sorted.map((l) => l.code)).toEqual(["en", "ar", "de", "pt-BR"]);
  });

  it("preserves the saved recognition-language mode and explicit interface languages", () => {
    expect(normalizeUiLanguage("auto")).toBe("auto");
    expect(resolveUiLanguage("auto", "ru-RU")).toBe("ru");
    expect(resolveUiLanguage("auto", "en-US")).toBe("en");
    expect(resolveUiLanguage("de", "ru-RU")).toBe("de");
  });

  it("reads left to right unless a language says rtl", () => {
    expect(languageDirection("en")).toBe("ltr");
    expect(languageDirection("en-XA")).toBe("ltr");
    expect(languageDirection("nope")).toBe("ltr");
  });
});

describe("the checks and a language that is still in preview", () => {
  const en = { a: { x: "One", y: "Two {{n}}" }, b: { z: "Three" } };

  it("only warns about keys a preview language has not translated", () => {
    const { problems, warnings, coverage } = checkCatalogs([cat("en", en, { info: info({ code: "en", preview: false }) }), cat("xx", { a: { x: "Un" } })]);
    expect(problems).toEqual([]);
    expect(warnings.map((w) => `${w.ns}:${w.key}`).sort()).toEqual(["a:y", "b:z"]);
    expect(coverage.xx).toBeCloseTo(33.3, 1);
  });

  it("treats an empty value like a missing one", () => {
    const { problems, warnings } = checkCatalogs([cat("en", en, { info: info({ code: "en", preview: false }) }), cat("xx", { a: { x: "", y: "Deux {{n}}" }, b: { z: "Trois" } })]);
    expect(problems).toEqual([]);
    expect(warnings.map((w) => w.kind)).toEqual(["empty"]);
  });

  it("still fails on a changed placeholder, an extra key or an extra catalog", () => {
    const { problems } = checkCatalogs([
      cat("en", en, { info: info({ code: "en", preview: false }) }),
      cat("xx", { a: { x: "Un", y: "Deux {{m}}", extra: "?" }, other: { k: "v" } }),
    ]);
    const kinds = problems.map((p) => `${p.kind}:${p.ns}:${p.key}`).sort();
    expect(kinds).toEqual(["extra:a:extra", "extra:other:*", "placeholders:a:y"]);
  });

  it("fails on missing plural forms the language needs once it has started the family", () => {
    const enPlural = { n_one: "{{count}} file", n_other: "{{count}} files" };
    const partial = checkCatalogs([cat("en", { s: enPlural }, { info: info({ code: "en", preview: false }) }), cat("pl", { s: { n_one: "{{count}} plik", n_other: "{{count}} plików" } })]);
    expect(partial.problems.map((p) => p.kind)).toEqual(["plural"]);
    // A family the language has not started at all is just not translated yet.
    const none = checkCatalogs([cat("en", { s: enPlural }, { info: info({ code: "en", preview: false }) }), cat("pl", { s: {} })]);
    expect(none.problems).toEqual([]);
    expect(none.warnings.length).toBeGreaterThan(0);
  });

  it("is strict for a language that is not a preview", () => {
    const { problems, warnings } = checkCatalogs([cat("en", en, { info: info({ code: "en", preview: false }) }), cat("xx", { a: { x: "Un" } }, { info: info({ code: "xx", preview: false }) })]);
    expect(warnings).toEqual([]);
    expect(problems.map((p) => p.kind)).toContain("missing");
  });

  it("checks language.json itself", () => {
    const bad = (i: unknown) => checkLanguageInfo("xx", i).map((p) => p.detail);
    expect(bad(null)[0]).toMatch(/missing/);
    expect(bad(info({ code: "yy" }))[0]).toMatch(/folder name/);
    expect(bad(info({ name: "" }))[0]).toMatch(/"name"/);
    expect(bad(info({ englishName: "  " }))[0]).toMatch(/"englishName"/);
    expect(bad({ ...info(), preview: "yes" })[0]).toMatch(/preview/);
    expect(bad({ ...info(), dir: "up" })[0]).toMatch(/dir/);
    expect(bad(info({ dir: "rtl" }))).toEqual([]);
    const { problems } = checkCatalogs([cat("en", en, { info: info({ code: "en", preview: false }) }), cat("xx", {}, { info: null })]);
    expect(problems.map((p) => p.kind)).toContain("language");
  });
});

describe("npm run i18n:new", () => {
  it("scaffolds a language: language.json, one empty catalog per English catalog, a term base column", () => {
    const repo = tempRepo();
    const r = scaffoldLanguage({ code: "it", name: "Italiano", englishName: "Italian", repo });
    const dir = path.join(repo, "src", "i18n", "locales", "it");
    expect(JSON.parse(fs.readFileSync(path.join(dir, "language.json"), "utf8"))).toEqual({ code: "it", name: "Italiano", englishName: "Italian", preview: true, dir: "ltr" });
    const english = fs.readdirSync(path.join(LOCALES, "en")).filter((f: string) => f !== "language.json").sort();
    expect(fs.readdirSync(dir).filter((f: string) => f !== "language.json").sort()).toEqual(english);
    expect(r.namespaces.length).toBe(english.length);
    for (const f of english) expect(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), f).toEqual({});
    expect(r.termbase).toBe(true);
  });

  it("leaves the checks green: a fresh language is all warnings, no problems", () => {
    const repo = tempRepo();
    scaffoldLanguage({ code: "it", name: "Italiano", englishName: "Italian", repo });
    const catalogs = loadCatalogs(path.join(repo, "src", "i18n", "locales"));
    expect(catalogs.map((c: Catalog) => c.lang)).toEqual(["en", "it"]);
    const { problems, warnings, coverage } = checkCatalogs(catalogs);
    expect(problems).toEqual([]);
    expect(warnings.length).toBeGreaterThan(1000);
    expect(coverage.it).toBe(0);
  });

  it("adds the term base column the term base tests ask for", () => {
    const repo = tempRepo();
    scaffoldLanguage({ code: "it", name: "Italiano", englishName: "Italian", repo });
    const tb = JSON.parse(fs.readFileSync(path.join(repo, "src", "i18n", "termbase.json"), "utf8"));
    expect(tb.languages).toContain("it");
    for (const t of tb.terms) expect(Object.keys(t.tr).sort(), t.id).toEqual([...tb.languages].sort());
    const you = tb.terms.find((t: { id: string }) => t.id === "you");
    const them = tb.terms.find((t: { id: string }) => t.id === "them");
    expect(tb.decisions.youThem.it).toBe(`${you.tr.it} / ${them.tr.it}`);
    expect(tb.style.it.name).toBe("Italiano");
    for (const key of ["register", "casing", "punctuation", "length", "sides"]) expect(tb.style.it[key].trim(), key).not.toBe("");
    // Every pre-filled term is marked todo for the new language, and only for it.
    for (const t of tb.terms) expect(t.todo, t.id).toEqual(["it"]);
    // Scaffolding the same language twice does not add it twice.
    expect(() => scaffoldLanguage({ code: "it", name: "Italiano", englishName: "Italian", repo })).toThrow(/already exists/);
  });

  it("keeps the term base's line endings", () => {
    const repo = tempRepo();
    const file = path.join(repo, "src", "i18n", "termbase.json");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/\n/g, "\r\n"));
    scaffoldLanguage({ code: "it", name: "Italiano", englishName: "Italian", repo });
    const after = fs.readFileSync(file, "utf8");
    expect(after.includes("\r\n")).toBe(true);
    expect(after.replace(/\r\n/g, "").includes("\n")).toBe(false);
  });

  it("refuses codes that would break things", () => {
    const repo = tempRepo();
    expect(() => scaffoldLanguage({ code: undefined, repo })).toThrow(/language code/);
    expect(() => scaffoldLanguage({ code: "en", repo })).toThrow(/reserved/);
    expect(() => scaffoldLanguage({ code: "en-XA", repo })).toThrow(/reserved/);
    expect(() => scaffoldLanguage({ code: "Italian", repo })).toThrow(/not a language code/);
    expect(() => scaffoldLanguage({ code: "pt-br", name: "x", englishName: "y", repo })).toThrow(/not a language code/);
    expect(() => scaffoldLanguage({ code: "it", name: "x", englishName: "y", dir: "up", repo })).toThrow(/--dir/);
    expect(fs.existsSync(path.join(repo, "src", "i18n", "locales", "it"))).toBe(false);
  });

  it("refuses a folder that exists", () => {
    const repo = tempRepo();
    fs.mkdirSync(path.join(repo, "src", "i18n", "locales", "pt-BR"));
    expect(() => scaffoldLanguage({ code: "pt-BR", name: "x", englishName: "y", repo })).toThrow(/already exists/);
  });

  it("guesses the names from the platform, and asks for them when it cannot", () => {
    expect(defaultNames("it")).toEqual({ name: "Italiano", englishName: "Italian" });
    expect(defaultNames("zz")).toBeNull();
    const repo = tempRepo();
    expect(() => scaffoldLanguage({ code: "zz", repo })).toThrow(/--name/);
    const r = scaffoldLanguage({ code: "fi", repo });
    expect(r).toMatchObject({ name: "Suomi", englishName: "Finnish" });
  });

  it("can mark a right-to-left language", () => {
    const repo = tempRepo();
    scaffoldLanguage({ code: "ar", dir: "rtl", repo });
    const raw = JSON.parse(fs.readFileSync(path.join(repo, "src", "i18n", "locales", "ar", "language.json"), "utf8"));
    expect(raw).toMatchObject({ code: "ar", dir: "rtl", preview: true });
  });

  it("prints the next steps from the command line, and exits 1 on a bad code", () => {
    const repo = tempRepo();
    const lines: string[] = [];
    expect(newMain(["it", "--name", "Italiano", "--english", "Italian", "--repo", repo], (l: string) => lines.push(l))).toBe(0);
    const text = lines.join("\n");
    expect(text).toContain("src/i18n/locales/it/");
    expect(text).toContain("npm run i18n:status it");
    expect(text).toContain("docs/contributing-translations.md");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(newMain(["it", "--repo", repo], () => {})).toBe(1);
    expect(err).toHaveBeenCalled();
  });
});

describe("tray.json, the tray menu and native dialog text", () => {
  const en = JSON.parse(fs.readFileSync(path.join(LOCALES, "en", "tray.json"), "utf8")) as Record<string, string>;
  const rust = fs.readFileSync(path.join(REPO, "src-tauri", "src", "tray", "catalog.rs"), "utf8");
  const msgKeys = [...rust.matchAll(/Msg::\w+ => "(\w+)",/g)].map((m) => m[1]);

  it("has English text for every Msg in catalog.rs, and nothing else", () => {
    expect(msgKeys.length).toBeGreaterThan(20);
    expect(Object.keys(en).sort()).toEqual([...msgKeys].sort());
  });

  it("is not a catalog the window loads", async () => {
    const { CORE_NAMESPACES, LAZY_NAMESPACES } = await import("./index");
    expect([...CORE_NAMESPACES, ...LAZY_NAMESPACES]).not.toContain("tray");
    expect([...CORE_NAMESPACES, ...LAZY_NAMESPACES]).not.toContain("language");
  });

  it("is checked like any catalog: placeholders must match, gaps in a preview language only warn", () => {
    const withInfo = (lang: string, preview: boolean, tray: Record<string, string>): Catalog => cat(lang, { tray }, { info: info({ code: lang, preview }) });
    const source = withInfo("en", false, { tipRecording: "NexQ: {{elapsed}} elapsed", quit: "Quit NexQ" });
    const ok = checkCatalogs([source, withInfo("xx", true, { tipRecording: "NexQ · {{elapsed}}" })]);
    expect(ok.problems).toEqual([]);
    expect(ok.warnings.map((w) => w.key)).toEqual(["quit"]);
    const bad = checkCatalogs([source, withInfo("xx", true, { tipRecording: "NexQ · {elapsed}" })]);
    expect(bad.problems.map((p) => p.kind)).toEqual(["placeholders"]);
  });

  it("is in every shipped language", () => {
    for (const l of LANGUAGES) {
      const tray = JSON.parse(fs.readFileSync(path.join(LOCALES, l.code, "tray.json"), "utf8")) as Record<string, string>;
      expect(Object.keys(tray).every((k) => msgKeys.includes(k)), l.code).toBe(true);
      expect(JSON.stringify(tray)).not.toMatch(/[–—]/);
    }
  });
});

describe("npm run i18n:status", () => {
  /** English with a plural family, a nested key and two catalogs; German has done half of one. */
  function fixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "nexq-status-"));
    made.push(root);
    const write = (lang: string, ns: string, data: unknown) => {
      fs.mkdirSync(path.join(root, lang), { recursive: true });
      fs.writeFileSync(path.join(root, lang, `${ns}.json`), JSON.stringify(data));
    };
    write("en", "alpha", { title: "Title", group: { a: "A", b: "B {{n}}" }, files_one: "{{count}} file", files_other: "{{count}} files" });
    write("en", "beta", { x: "X", y: "Y" });
    for (const [lang, name] of [["en", "English"], ["de", "German"], ["ja", "Japanese"]]) write(lang, "language", { code: lang, name, englishName: name, preview: lang !== "en", dir: "ltr" });
    write("de", "alpha", { title: "Titel", group: { a: "A" } });
    write("de", "beta", {});
    write("ja", "alpha", { title: "題", group: { a: "A", b: "B {{n}}" }, files_other: "{{count}} 件" });
    write("ja", "beta", { x: "X", y: "Y" });
    return root;
  }

  it("reports percent done and the gaps per catalog", () => {
    const report = statusReport(loadCatalogs(fixture()));
    const de = report.find((r: { lang: string }) => r.lang === "de")!;
    // alpha has 4 things to translate (title, group.a, group.b, the files plural), beta has 2.
    expect(de.total).toBe(6);
    expect(de.done).toBe(2);
    expect(de.percent).toBe(33.3);
    expect(de.byNamespace.alpha).toEqual({ total: 4, missing: 2 });
    expect(de.byNamespace.beta).toEqual({ total: 2, missing: 2 });
    expect(de.preview).toBe(true);
    // Japanese needs only the _other plural form, so it is complete.
    expect(report.find((r: { lang: string }) => r.lang === "ja")!.percent).toBe(100);
    expect(report.some((r: { lang: string }) => r.lang === "en")).toBe(false);
  });

  it("prints a readable summary, for all languages or one", () => {
    const report = statusReport(loadCatalogs(fixture()));
    const all = formatStatus(report);
    expect(all).toContain("German (preview)");
    expect(all).toContain("33.3% done, 2 of 6 English keys");
    expect(all).toMatch(/alpha\s+2 missing of 4/);
    expect(all).toContain("nothing missing");
    const one = formatStatus(report, "ja");
    expect(one).not.toContain("German");
    expect(one).toContain("npm run i18n:missing ja <catalog>");
    expect(formatStatus(report, "zz")).toMatch(/No language "zz"\. Known: de, ja/);
  });

  it("prints the missing keys as JSON in the catalog's own shape, with the English text", () => {
    const catalogs = loadCatalogs(fixture());
    expect(missingTree(catalogs, "de", "alpha")).toEqual({ group: { b: "B {{n}}" }, files_one: "{{count}} file", files_other: "{{count}} files" });
    expect(missingTree(catalogs, "ja", "alpha")).toEqual({});
    expect(missingTree(catalogs, "de")).toEqual({ alpha: expect.any(Object), beta: { x: "X", y: "Y" } });
    expect(() => missingTree(catalogs, "de", "nope")).toThrow(/No catalog "nope"/);
    expect(() => missingTree(catalogs, "zz")).toThrow(/No language "zz"/);
    expect(() => missingTree(catalogs, "en")).toThrow(/No language "en"/);
  });

  it("runs from the command line shape: status, one language, --missing", () => {
    const root = fixture();
    const out: string[] = [];
    const log = (l: string) => out.push(l);
    expect(statusMain([], log, root)).toBe(0);
    expect(statusMain(["de"], log, root)).toBe(0);
    expect(statusMain(["--missing", "de", "beta"], log, root)).toBe(0);
    expect(JSON.parse(out[out.length - 1])).toEqual({ x: "X", y: "Y" });
    expect(statusMain(["zz"], log, root)).toBe(1);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(statusMain(["--missing"], log, root)).toBe(1);
  });

  it("counts the term base entries that are still English, and the style notes still to write", () => {
    const repo = tempRepo();
    scaffoldLanguage({ code: "it", name: "Italiano", englishName: "Italian", repo });
    const locales = path.join(repo, "src", "i18n", "locales");
    const out: string[] = [];
    expect(statusMain(["it"], (l: string) => out.push(l), locales)).toBe(0);
    const tbFile = path.join(repo, "src", "i18n", "termbase.json");
    const tb = JSON.parse(fs.readFileSync(tbFile, "utf8"));
    expect(out.join("\n")).toContain(`term base: ${tb.terms.length} of ${tb.terms.length} terms still English, 5 style notes to fill in`);
    // The shipped languages have none left.
    const real = statusReport(loadCatalogs(), JSON.parse(fs.readFileSync(path.join(REPO, "src", "i18n", "termbase.json"), "utf8")));
    for (const r of real) expect(r.termbase, r.lang).toMatchObject({ todoTerms: 0, todoStyle: 0 });
    // A translator replaces a term, takes the language off its todo list, and writes the notes.
    tb.terms[0].tr.it = "Tradotto";
    tb.terms[0].todo = [];
    for (const k of Object.keys(tb.style.it)) if (k !== "name") tb.style.it[k] = "Scritto a mano.";
    fs.writeFileSync(tbFile, JSON.stringify(tb, null, 2));
    const after = statusReport(loadCatalogs(locales), tb).find((r: { lang: string }) => r.lang === "it")!;
    expect(after.termbase).toEqual({ total: tb.terms.length, todoTerms: tb.terms.length - 1, todoStyle: 0 });
    // Without a term base the line is left out.
    expect(formatStatus(statusReport(loadCatalogs(locales)))).not.toContain("term base");
  });

  it("works on the real catalogs", () => {
    const report = statusReport(loadCatalogs());
    expect(report.map((r: { lang: string }) => r.lang).sort()).toEqual(LANGUAGES.filter((l) => l.code !== "en").map((l) => l.code).sort());
    for (const r of report) {
      expect(r.percent).toBeGreaterThan(90);
      expect(r.percent).toBeLessThanOrEqual(100);
    }
  });
});

describe("the contributor guide", () => {
  const guide = fs.readFileSync(path.join(REPO, "docs", "contributing-translations.md"), "utf8");
  const scripts = JSON.parse(fs.readFileSync(path.join(REPO, "package.json"), "utf8")).scripts as Record<string, string>;

  it("uses no em or en dashes", () => {
    expect(guide).not.toMatch(/[–—]/);
  });

  it("only names npm scripts that exist", () => {
    const named = [...guide.matchAll(/npm run ([a-z0-9:-]+)/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(3);
    for (const n of named) expect(scripts[n], `npm run ${n}`).toBeTruthy();
  });

  it("is linked from the README and CONTRIBUTING.md, and its own links resolve", () => {
    expect(fs.readFileSync(path.join(REPO, "README.md"), "utf8")).toContain("docs/contributing-translations.md");
    expect(fs.readFileSync(path.join(REPO, "CONTRIBUTING.md"), "utf8")).toContain("docs/contributing-translations.md");
    for (const m of guide.matchAll(/\]\((?!https?:)([^)#]+)(#[^)]*)?\)/g)) {
      expect(fs.existsSync(path.join(REPO, "docs", m[1])), m[1]).toBe(true);
    }
  });
});
