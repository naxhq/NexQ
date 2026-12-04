#!/usr/bin/env node
// i18n:status, how far each language is.
//
//   npm run i18n:status               every language: percent done, and the catalogs that still have gaps
//   npm run i18n:status de            one language
//   npm run i18n:missing de settings  the English of the keys de still lacks in settings.json, as JSON a
//                                     translator fills in (same shape as the catalog, so it can be pasted in)
//   npm run i18n:missing de           the same for every catalog, one object per catalog
//
// A key counts as done when the language has a non-empty value for it. A plural key counts once, and a
// language needs the plural forms of its own grammar (Japanese one, Polish four). English is the source and is always 100%.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalogs, languageProgress } from "./i18n-check.mjs";

const SOURCE_LANG = "en";
/** How a scaffolded style note starts until a translator writes the real one (see i18n-new.mjs). */
export const STYLE_TODO = "Fill in before the language leaves preview:";

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * How much of the term base (src/i18n/termbase.json) a language still has to do: terms marked "todo"
 * for it (the English wording i18n:new put there) and style notes that still start with STYLE_TODO.
 */
export function termbaseProgress(termbase, lang) {
  const terms = termbase.terms ?? [];
  const style = termbase.style?.[lang] ?? {};
  return {
    total: terms.length,
    todoTerms: terms.filter((t) => Array.isArray(t.todo) && t.todo.includes(lang)).length,
    todoStyle: Object.values(style).filter((v) => typeof v === "string" && v.startsWith(STYLE_TODO)).length,
  };
}

/** Per language: { lang, name, preview, total, done, percent, byNamespace: { ns: { total, missing } }, termbase }. Not English. */
export function statusReport(catalogs, termbase = null) {
  const source = catalogs.find((c) => c.lang === SOURCE_LANG);
  if (!source) throw new Error("There is no English catalog (src/i18n/locales/en).");
  return catalogs
    .filter((c) => c.lang !== SOURCE_LANG)
    .map((cat) => {
      const { total, missing } = languageProgress(source, cat);
      const byNamespace = {};
      for (const ns of Object.keys(source.namespaces)) {
        const one = languageProgress({ namespaces: { [ns]: source.namespaces[ns] } }, cat);
        byNamespace[ns] = { total: one.total, missing: familyCount(one.missing) };
      }
      const missingUnits = familyCount(missing);
      return {
        lang: cat.lang,
        name: cat.info?.englishName ?? cat.lang,
        preview: cat.info?.preview !== false,
        total,
        done: total - missingUnits,
        percent: total ? round1(((total - missingUnits) / total) * 100) : 100,
        byNamespace,
        termbase: termbase ? termbaseProgress(termbase, cat.lang) : null,
      };
    });
}

/** The languages 3.x ships as Preview. A release needs every one of them complete, preview flag or not. A new language joins this list (and SHIPPED_COMPLETE in src-tauri/src/tray/catalog.rs) when it is meant to ship complete. */
export const REQUIRED_LANGUAGES = ["de", "es", "fr", "pt-BR", "zh-CN", "ja", "ru"];

/**
 * The languages that stop a release: any language that is no longer a preview, and the ones above,
 * when it still lacks a key (done < total; a rounded percent would hide a single missing key).
 */
export function releaseBlockers(report) {
  return report.filter((r) => (!r.preview || REQUIRED_LANGUAGES.includes(r.lang)) && r.done < r.total);
}

/** Plural forms of one family (key_one, key_few, ...) are one thing to translate. */
function familyCount(missing) {
  return new Set(missing.map((m) => `${m.ns}:${m.key.replace(/_(zero|one|two|few|many|other)$/, "")}`)).size;
}

/** The missing keys of one language as a nested object of English text, per namespace: { ns: { a: { b: "English" } } }. */
export function missingTree(catalogs, lang, ns) {
  const source = catalogs.find((c) => c.lang === SOURCE_LANG);
  const cat = catalogs.find((c) => c.lang === lang);
  if (!cat || lang === SOURCE_LANG) throw new Error(`No language "${lang}" to translate. Known: ${catalogs.filter((c) => c.lang !== SOURCE_LANG).map((c) => c.lang).join(", ") || "none"}.`);
  if (ns && !(ns in source.namespaces)) throw new Error(`No catalog "${ns}" in English. Catalogs: ${Object.keys(source.namespaces).join(", ")}.`);
  const names = ns ? [ns] : Object.keys(source.namespaces);
  const out = {};
  for (const name of names) {
    const { missing } = languageProgress({ namespaces: { [name]: source.namespaces[name] } }, cat);
    const tree = {};
    for (const m of missing) setDeep(tree, m.key, m.en);
    if (Object.keys(tree).length) out[name] = tree;
  }
  return ns ? (out[ns] ?? {}) : out;
}

function setDeep(tree, dotted, value) {
  const parts = dotted.split(".");
  let node = tree;
  for (const part of parts.slice(0, -1)) node = node[part] = node[part] ?? {};
  node[parts[parts.length - 1]] = value;
}

/** The text `npm run i18n:status` prints. */
export function formatStatus(report, onlyLang) {
  const rows = onlyLang ? report.filter((r) => r.lang === onlyLang) : report;
  if (!rows.length) {
    return `No language "${onlyLang}". Known: ${report.map((r) => r.lang).join(", ") || "none"}.`;
  }
  const lines = [];
  for (const r of rows) {
    lines.push(`${r.lang.padEnd(8)} ${r.name}${r.preview ? " (preview)" : ""}`);
    lines.push(`  ${r.percent}% done, ${r.done} of ${r.total} English keys`);
    const gaps = Object.entries(r.byNamespace).filter(([, v]) => v.missing > 0);
    if (!gaps.length) lines.push("  nothing missing");
    for (const [ns, v] of gaps) lines.push(`  ${ns.padEnd(22)} ${String(v.missing).padStart(5)} missing of ${v.total}`);
    if (r.termbase) {
      const { todoTerms, todoStyle, total } = r.termbase;
      lines.push(
        todoTerms || todoStyle
          ? `  term base: ${todoTerms} of ${total} terms still English, ${todoStyle} style notes to fill in`
          : "  term base: done",
      );
    }
    lines.push("");
  }
  if (onlyLang) lines.push(`Print the English of one catalog to translate: npm run i18n:missing ${onlyLang} <catalog>`);
  return lines.join("\n").trimEnd();
}

/** The term base next to the locales folder (src/i18n/termbase.json), or null when there is none. */
function readTermbase(dir) {
  const locales = dir ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "i18n", "locales");
  const file = path.join(locales, "..", "termbase.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

export function main(argv = process.argv.slice(2), log = console.log, dir) {
  try {
    const catalogs = dir ? loadCatalogs(dir) : loadCatalogs();
    if (argv[0] === "--missing") {
      const [, lang, ns] = argv;
      if (!lang) throw new Error("Usage: npm run i18n:missing <code> [catalog]");
      log(JSON.stringify(missingTree(catalogs, lang, ns), null, 2));
      return 0;
    }
    const lang = argv.find((a) => !a.startsWith("--"));
    const report = statusReport(catalogs, readTermbase(dir));
    const text = formatStatus(report, lang);
    log(text);
    return lang && !report.some((r) => r.lang === lang) ? 1 : 0;
  } catch (e) {
    console.error(`i18n:status: ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
