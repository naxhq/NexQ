#!/usr/bin/env node
// i18n-check: keeps the translation catalogs honest.
//
//   node scripts/i18n-check.mjs                    check catalogs, report raw literals (exit 1 on catalog errors)
//   node scripts/i18n-check.mjs --strict-literals  also exit 1 when any raw literal is left (the string-freeze gate)
//   node scripts/i18n-check.mjs --list             print every raw literal, not just the counts per folder
//   node scripts/i18n-check.mjs --json out.json    write the report as JSON
//
// Catalogs (src/i18n/locales/<lang>/<namespace>.json, English is the source):
//   - every language has every key of English (100%), and nothing English does not have
//   - placeholders ({{name}}) and tags (<0>..</0>) match English exactly
//   - plural keys (key_one, key_other, ...) have the forms that language needs (Intl.PluralRules)
//   - t("ns:key") calls in the code name keys that exist in English
// Raw literals: text typed straight into a screen (JSX text, aria-label="...", placeholder="...")
// instead of going through t(). Brand names and code are allowed (scripts/i18n-allowlist.json).

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const LOCALES = path.join(SRC, "i18n", "locales");
const SOURCE_LANG = "en";
const PLURAL_SUFFIXES = ["zero", "one", "two", "few", "many", "other"];

// ---------------------------------------------------------------- catalogs

/** { "a": { "b": "x" } } -> Map("a.b" -> "x") */
export function flatten(tree, prefix = "", out = new Map()) {
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flatten(v, key, out);
    else out.set(key, String(v));
  }
  return out;
}

/** The placeholders and tags in a string, sorted, for comparing two translations of one text. */
export function tokensOf(text) {
  const found = text.match(/\{\{[^}]*\}\}|<\/?\d+>|<\/?[a-z][a-z0-9]*\s*\/?>/gi) ?? [];
  return found.map((t) => t.replace(/\s+/g, "")).sort();
}

function pluralBase(key) {
  const m = key.match(/^(.*)_(zero|one|two|few|many|other)$/);
  return m ? { base: m[1], form: m[2] } : null;
}

/** Plural forms a language needs for cardinal numbers. */
export function pluralForms(lang) {
  try {
    return new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
  } catch {
    return ["one", "other"];
  }
}

/**
 * Compare one language's namespace with English. Returns a list of problems:
 * { kind: "missing" | "extra" | "empty" | "placeholders" | "plural", ns, key, detail }
 */
export function compareCatalog(lang, ns, source, target) {
  const problems = [];
  const en = flatten(source);
  const tr = flatten(target);
  const isSource = lang === SOURCE_LANG;
  const need = pluralForms(lang);

  // Plural families: which bases exist in English, and the forms this language needs.
  const bases = new Set();
  for (const key of en.keys()) {
    const p = pluralBase(key);
    if (p) bases.add(p.base);
  }
  for (const base of bases) {
    const have = PLURAL_SUFFIXES.filter((f) => tr.has(`${base}_${f}`));
    const missing = need.filter((f) => !have.includes(f));
    if (isSource && !have.includes("other")) problems.push({ kind: "plural", ns, key: base, detail: "needs _other" });
    else if (!isSource && have.length && missing.length) {
      problems.push({ kind: "plural", ns, key: base, detail: `${lang} needs ${missing.map((f) => `_${f}`).join(", ")}` });
    }
  }

  if (!isSource) {
    for (const [key, text] of en) {
      const p = pluralBase(key);
      // Plural keys are checked by family above (languages have other forms than English's one/other).
      if (p && bases.has(p.base)) continue;
      if (!tr.has(key)) problems.push({ kind: "missing", ns, key, detail: "" });
      else if (!tr.get(key).trim()) problems.push({ kind: "empty", ns, key, detail: "" });
      else if (tokensOf(text).join("|") !== tokensOf(tr.get(key)).join("|")) {
        problems.push({ kind: "placeholders", ns, key, detail: `${tokensOf(text).join(" ")} vs ${tokensOf(tr.get(key)).join(" ")}` });
      }
    }
    for (const base of bases) {
      for (const f of need) {
        const key = `${base}_${f}`;
        if (!tr.has(key)) {
          if (!problems.some((x) => x.kind === "plural" && x.key === base)) problems.push({ kind: "missing", ns, key, detail: "plural form" });
        } else {
          const enRef = en.get(`${base}_other`) ?? "";
          if (tokensOf(enRef).join("|") !== tokensOf(tr.get(key)).join("|")) {
            problems.push({ kind: "placeholders", ns, key, detail: `${tokensOf(enRef).join(" ")} vs ${tokensOf(tr.get(key)).join(" ")}` });
          }
        }
      }
    }
    for (const key of tr.keys()) {
      const p = pluralBase(key);
      if (p && bases.has(p.base)) continue;
      if (!en.has(key)) problems.push({ kind: "extra", ns, key, detail: "" });
    }
  }
  return problems;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Every language folder: { lang, namespaces: { ns: tree } }. English first. */
export function loadCatalogs(dir = LOCALES) {
  const langs = readdirSync(dir).filter((n) => statSync(path.join(dir, n)).isDirectory());
  langs.sort((a, b) => (a === SOURCE_LANG ? -1 : b === SOURCE_LANG ? 1 : a.localeCompare(b)));
  return langs.map((lang) => {
    const namespaces = {};
    for (const f of readdirSync(path.join(dir, lang))) {
      if (f.endsWith(".json")) namespaces[f.replace(/\.json$/, "")] = readJson(path.join(dir, lang, f));
    }
    return { lang, namespaces };
  });
}

export function checkCatalogs(catalogs) {
  const source = catalogs.find((c) => c.lang === SOURCE_LANG);
  if (!source) return { problems: [{ lang: SOURCE_LANG, kind: "missing", ns: "*", key: "", detail: "no English catalog" }], coverage: {} };
  const problems = [];
  const coverage = {};
  for (const cat of catalogs) {
    let have = 0;
    let total = 0;
    for (const [ns, tree] of Object.entries(source.namespaces)) {
      const target = cat.namespaces[ns] ?? {};
      if (!cat.namespaces[ns] && cat.lang !== SOURCE_LANG && flatten(tree).size > 0) {
        problems.push({ lang: cat.lang, kind: "missing", ns, key: "*", detail: "whole namespace" });
      }
      for (const p of compareCatalog(cat.lang, ns, tree, target)) problems.push({ lang: cat.lang, ...p });
      const keys = [...flatten(tree).keys()];
      total += keys.length;
      have += keys.filter((k) => flatten(target).has(k) || (pluralBase(k) && [...flatten(target).keys()].some((t) => t.startsWith(pluralBase(k).base + "_")))).length;
    }
    for (const ns of Object.keys(cat.namespaces)) {
      if (!source.namespaces[ns]) problems.push({ lang: cat.lang, kind: "extra", ns, key: "*", detail: "namespace not in English" });
    }
    coverage[cat.lang] = total ? Math.round((have / total) * 1000) / 10 : 100;
  }
  return { problems, coverage };
}

// ---------------------------------------------------------------- code scan

export function walk(dir = SRC, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (["node_modules", "locales", "contracts", "demo", "test"].includes(name)) continue;
      walk(full, out);
    } else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !/^gallery/.test(name) && !name.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

const rel = (f) => path.relative(SRC, f).replace(/\\/g, "/");

/** Blank out comments (keeping line numbers) so they are not read as text. */
export function stripComments(src) {
  let out = "";
  let i = 0;
  let quote = null;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (quote) {
      out += c;
      if (c === "\\") out += src[++i] ?? "";
      else if (c === quote) quote = null;
      i++;
    } else if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && n === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
    } else {
      if (c === '"' || c === "'" || c === "`") quote = c;
      out += c;
      i++;
    }
  }
  return out;
}

const TEXT_ATTRS = new Set(["aria-label", "aria-description", "aria-roledescription", "placeholder", "alt", "title", "label", "description", "hint"]);

/** Skip a {...} container starting at `i` (at "{"), string-aware. Returns the index after its "}". */
function skipBraces(src, i) {
  let depth = 0;
  let quote = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i + 1;
  }
  return src.length;
}

const lineOf = (src, index) => src.slice(0, index).split("\n").length;

/** Text and attributes typed straight into JSX. Returns [{ line, kind, text }]. */
export function findRawLiterals(source) {
  const src = stripComments(source);
  const found = [];
  let depth = 0; // open elements around the scan position
  const open =/<(\/?)([A-Za-z][A-Za-z0-9.]*)?(?=[\s/>])/g;
  let m;
  while ((m = open.exec(src))) {
    const before = src[m.index - 1] ?? "";
    const closing = m[1] === "/";
    if (!closing && /[\w$\])]/.test(before)) continue; // useState<string>, a<b: not JSX
    if (!m[2] && !closing && src[m.index + 1] !== ">") continue;
    let i = m.index + m[0].length;
    // Attributes (opening tags only).
    let selfClosing = false;
    let ok = false;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === "{") {
        i = skipBraces(src, i) - 1;
        continue;
      }
      if (c === '"' || c === "'") {
        const end = src.indexOf(c, i + 1);
        if (end < 0) break;
        const attr = src.slice(Math.max(0, i - 40), i).match(/([\w-]+)\s*=\s*$/);
        if (!closing && attr && TEXT_ATTRS.has(attr[1])) found.push({ line: lineOf(src, i), kind: `attr ${attr[1]}`, text: src.slice(i + 1, end) });
        i = end;
        continue;
      }
      if (c === ">") {
        selfClosing = src[i - 1] === "/" && !closing; // a closing fragment is </>, not self-closing
        ok = true;
        break;
      }
      if (i - m.index > 6000) break;
    }
    if (!ok) continue;
    open.lastIndex = Math.max(open.lastIndex, i + 1);
    if (selfClosing) continue;
    // Text after the outermost closing tag is code (`); }`), not a child of anything.
    depth = closing ? Math.max(0, depth - 1) : depth + 1;
    if (depth === 0) continue;
    // Children text up to the next tag; {expressions} are skipped, but their direct strings are read.
    let j = i + 1;
    let text = "";
    const textStart = j;
    while (j < src.length && src[j] !== "<") {
      if (src[j] === "{") {
        if (text.trim()) found.push({ line: lineOf(src, textStart), kind: "text", text });
        text = "";
        const end = skipBraces(src, j);
        const inner = src.slice(j + 1, end - 1);
        for (const s of inner.matchAll(/(?:^|[?:]|&&|\|\||\?\?)\s*(["'])((?:\\.|(?!\1).)+)\1(?=\s*(?:$|[:?)}]|&&|\|\||\?\?))/g)) {
          found.push({ line: lineOf(src, j), kind: "expression", text: s[2] });
        }
        j = end;
        continue;
      }
      text += src[j++];
    }
    if (text.trim()) found.push({ line: lineOf(src, textStart), kind: "text", text });
  }
  return found;
}

export function loadAllowlist(file = path.join(ROOT, "scripts", "i18n-allowlist.json")) {
  if (!existsSync(file)) return { words: [], patterns: [], files: [] };
  return readJson(file);
}

/** True when the text is only brand names, units, numbers or code (nothing to translate). */
export function isAllowed(text, allow) {
  let t = text.replace(/&[a-z]+;|&#\d+;/gi, " ");
  for (const w of allow.words ?? []) {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu"), " ");
  }
  t = t.replace(/\p{N}+/gu, " ");
  if (!/\p{L}{2,}/u.test(t)) return true;
  const trimmed = text.trim();
  return (allow.patterns ?? []).some((p) => new RegExp(p, "u").test(trimmed));
}

/** A string that is a CSS class list, an id or a code word rather than something a person reads. */
function looksLikeCode(text) {
  if (/\p{Lu}/u.test(text)) return /^[A-Za-z]+(?:[A-Z][a-z]+)+$/.test(text) && !/\s/.test(text) && /^\p{Ll}/u.test(text); // someCamelCase
  if (!/\s/.test(text)) return true; // one lowercase word: an id, a state name, a unit
  return /[a-z]+[-/:[][\w/[\].%-]+/.test(text); // bg-muted text-foreground/80 hover:bg-accent
}

export function scanLiterals(files, allow = loadAllowlist()) {
  const hits = [];
  for (const file of files) {
    const name = rel(file);
    if (!file.endsWith(".tsx")) continue;
    if ((allow.files ?? []).some((f) => name === f || name.startsWith(f))) continue;
    for (const h of findRawLiterals(readFileSync(file, "utf8"))) {
      const text = h.text.replace(/[{}]/g, " ").replace(/\s+/g, " ").trim();
      if (!text || isAllowed(text, allow)) continue;
      if (h.kind === "expression" && looksLikeCode(text)) continue;
      // Code that slipped in when a "<" was not JSX: statements, closing brackets, ternary pieces.
      if (h.kind === "text" && (/=>|\);|;$|\bfunction\b|\breturn\b|\bexport\b|\bsatisfies\b|\) :|: \(|^[)\]},:]/.test(text) || /[)]\s*$/.test(text) && /\(/.test(text) === false)) continue;
      hits.push({ file: name, line: h.line, kind: h.kind, text });
    }
  }
  return hits;
}

// t("ns:key") calls (and t("key") in a file with exactly one useT("ns")) must name keys English has.
export function findMissingKeyUses(files, catalogs) {
  const en = catalogs.find((c) => c.lang === SOURCE_LANG);
  const have = new Set();
  for (const [ns, tree] of Object.entries(en?.namespaces ?? {})) for (const k of flatten(tree).keys()) have.add(`${ns}:${k}`);
  const exists = (full) => {
    if (have.has(full)) return true;
    const [ns, key] = full.split(":");
    return ["zero", "one", "two", "few", "many", "other"].some((f) => have.has(`${ns}:${key}_${f}`));
  };
  const missing = [];
  for (const file of files) {
    const src = stripComments(readFileSync(file, "utf8"));
    const uses = [...src.matchAll(/useT\(\s*["']([a-z]+)["']\s*\)/g)].map((x) => x[1]);
    const only = uses.length === 1 ? uses[0] : null;
    for (const m of src.matchAll(/(?<![\w.])t\(\s*(["'`])([A-Za-z0-9_.:-]+)\1/g)) {
      const raw = m[2];
      const full = raw.includes(":") ? raw : only ? `${only}:${raw}` : null;
      if (full && !exists(full)) missing.push({ file: rel(file), line: lineOf(src, m.index), key: full });
    }
  }
  return missing;
}

// ---------------------------------------------------------------- main

function summarize(hits) {
  const byFolder = {};
  for (const h of hits) {
    const folder = h.file.includes("/") ? h.file.split("/")[0] : "(src root)";
    byFolder[folder] = (byFolder[folder] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(byFolder).sort((a, b) => b[1] - a[1]));
}

export function main(argv = process.argv.slice(2)) {
  const strictLiterals = argv.includes("--strict-literals");
  const list = argv.includes("--list");
  const jsonIdx = argv.indexOf("--json");
  const catalogs = loadCatalogs();
  const files = walk(SRC);
  const { problems, coverage } = checkCatalogs(catalogs);
  const uses = findMissingKeyUses(files, catalogs);
  const hits = scanLiterals(files);

  console.log("Catalogs");
  for (const [lang, pct] of Object.entries(coverage)) console.log(`  ${lang.padEnd(6)} ${pct}% of English keys`);
  for (const p of problems) console.log(`  ${p.lang} ${p.ns}:${p.key} ${p.kind}${p.detail ? ` (${p.detail})` : ""}`);
  for (const u of uses) console.log(`  ${u.file}:${u.line} uses a key English does not have: ${u.key}`);
  if (!problems.length && !uses.length) console.log("  no problems");

  const folders = summarize(hits);
  console.log(`\nRaw literals: ${hits.length}${hits.length ? ` in ${Object.keys(folders).length} folders` : ""}`);
  for (const [folder, n] of Object.entries(folders)) console.log(`  ${folder.padEnd(16)} ${n}`);
  if (list) for (const h of hits) console.log(`  ${h.file}:${h.line} [${h.kind}] ${h.text.slice(0, 90)}`);
  else if (hits.length) console.log("  (run with --list to see each one)");

  if (jsonIdx >= 0 && argv[jsonIdx + 1]) {
    writeFileSync(argv[jsonIdx + 1], JSON.stringify({ coverage, problems, missingKeyUses: uses, rawLiterals: hits, byFolder: folders }, null, 2));
  }
  const failed = problems.length > 0 || uses.length > 0 || (strictLiterals && hits.length > 0);
  return failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
