#!/usr/bin/env node
// i18n-check: keeps the translation catalogs honest.
//
//   node scripts/i18n-check.mjs                    check catalogs, report raw literals (exit 1 on catalog errors)
//   node scripts/i18n-check.mjs --strict-literals  also exit 1 when any raw literal, logic string or sentence-like prose is left (the string-freeze gate)
//   node scripts/i18n-check.mjs --list             print every raw literal, not just the counts per folder
//   node scripts/i18n-check.mjs --list-prose        print each sentence-like English string (it is part of --strict-literals)
//   node scripts/i18n-check.mjs --json out.json    write the report as JSON
//
// Catalogs (src/i18n/locales/<lang>/<namespace>.json, English is the source):
//   - a finished language has every key of English (100%), and nothing English does not have.
//     A preview language (language.json "preview": true) may have fewer: its missing keys are only
//     listed as a warning, and the app shows them in English. Everything else is checked for every language.
//   - every language folder has a valid language.json (code, name, englishName, preview, dir)
//   - placeholders ({{name}}) and tags (<0>..</0>) match English exactly
//   - plural keys (key_one, key_other, ...) have the forms that language needs (Intl.PluralRules)
//   - t("ns:key") calls in the code name keys that exist in English
//   - the other way round: every English key is used by some code. A key nothing reads (left behind
//     when UI was deleted) fails the check. When you remove UI, remove its keys from every catalog.
//     Used means: a string in src/ (or, for backend and tray, in src-tauri/src) is the key or "ns:key",
//     a template or concatenation can build it (`speakers.method.${m}` or "audio.errors." + code covers
//     that whole branch), a plural family has its base used, or `t(key, { context })` reads key_context.
//     Keys the scan cannot see (built from data at run time) go in the allowlist under "unusedKeys",
//     each { key: "ns:key" or "ns:branch.*", reason }.
// Raw literals: text typed straight into a screen (JSX text, aria-label="...", placeholder="...")
// instead of going through t(). Brand names and code are allowed (scripts/i18n-allowlist.json).
// Logic strings: English typed into non-JSX code that a person still reads. showToast("..."), the
// native dialogs (confirm/ask/message/save/open), `error:`/`message:` fields in a store's set(),
// plainError(e, "..."), module constants like NOTES_UNREADABLE = "...", and string defaults of
// label/text/title props in src/ui. Text the backend matches on or that goes into an exported file
// or an LLM prompt stays English and is listed under "logic" in the allowlist, each with a reason.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const LOCALES = path.join(SRC, "i18n", "locales");
const SOURCE_LANG = "en";
const LANGUAGE_FILE = "language.json";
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

export function pluralBase(key) {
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

/** The language.json of one folder, or null when it is missing or not JSON. */
function readLanguageInfo(file) {
  try {
    return readJson(file);
  } catch {
    return null;
  }
}

/** Every language folder: { lang, namespaces: { ns: tree }, info }. English first. `info` is its language.json (not a catalog). */
export function loadCatalogs(dir = LOCALES) {
  const langs = readdirSync(dir).filter((n) => statSync(path.join(dir, n)).isDirectory());
  langs.sort((a, b) => (a === SOURCE_LANG ? -1 : b === SOURCE_LANG ? 1 : a.localeCompare(b)));
  return langs.map((lang) => {
    const namespaces = {};
    for (const f of readdirSync(path.join(dir, lang))) {
      if (f.endsWith(".json") && f !== LANGUAGE_FILE) namespaces[f.replace(/\.json$/, "")] = readJson(path.join(dir, lang, f));
    }
    return { lang, namespaces, info: readLanguageInfo(path.join(dir, lang, LANGUAGE_FILE)) };
  });
}

/** Problems with one language.json: { kind: "language", detail }. */
export function checkLanguageInfo(lang, info) {
  const bad = (detail) => ({ lang, kind: "language", ns: LANGUAGE_FILE.replace(/\.json$/, ""), key: "", detail });
  if (!info || typeof info !== "object") return [bad("language.json is missing or is not valid JSON")];
  const out = [];
  if (info.code !== lang) out.push(bad(`"code" must be "${lang}" (the folder name), not ${JSON.stringify(info.code)}`));
  for (const key of ["name", "englishName"]) {
    if (typeof info[key] !== "string" || !info[key].trim()) out.push(bad(`"${key}" must be a non-empty string`));
  }
  if (typeof info.preview !== "boolean") out.push(bad('"preview" must be true or false'));
  if (info.dir !== "ltr" && info.dir !== "rtl") out.push(bad('"dir" must be "ltr" or "rtl"'));
  return out;
}

/** The English text a translator needs for a missing key (plural forms English lacks use its _other). */
function sourceTextFor(en, key) {
  if (en.has(key)) return en.get(key);
  const p = pluralBase(key);
  return p ? (en.get(`${p.base}_other`) ?? en.get(`${p.base}_one`) ?? "") : "";
}

/**
 * What one language still has to translate: { total, missing: [{ ns, key, en }] }. `total` counts the
 * English keys (a plural family is one). An empty value counts as not translated, like in the app.
 */
export function languageProgress(source, target) {
  let total = 0;
  const missing = [];
  for (const [ns, tree] of Object.entries(source.namespaces)) {
    const en = flatten(tree);
    const bases = new Set([...en.keys()].map((k) => pluralBase(k)?.base).filter(Boolean));
    total += [...en.keys()].filter((k) => !pluralBase(k) || !bases.has(pluralBase(k).base) || k.endsWith("_other")).length;
    if (target.lang === SOURCE_LANG) continue;
    for (const p of compareCatalog(target.lang, ns, tree, target.namespaces[ns] ?? {})) {
      if (p.kind === "missing" || p.kind === "empty") missing.push({ ns, key: p.key, en: sourceTextFor(en, p.key) });
    }
  }
  return { total, missing };
}

/**
 * Check every language against English. `problems` fail the build. `warnings` are keys a preview
 * language has not translated yet (they show in English), so they never fail it. Placeholder, tag,
 * plural-form and extra-key problems always fail, preview or not.
 */
export function checkCatalogs(catalogs) {
  const source = catalogs.find((c) => c.lang === SOURCE_LANG);
  if (!source) return { problems: [{ lang: SOURCE_LANG, kind: "missing", ns: "*", key: "", detail: "no English catalog" }], warnings: [], coverage: {} };
  const problems = [];
  const warnings = [];
  const coverage = {};
  for (const cat of catalogs) {
    if ("info" in cat) problems.push(...checkLanguageInfo(cat.lang, cat.info));
    const lenient = cat.lang !== SOURCE_LANG && cat.info?.preview === true;
    for (const [ns, tree] of Object.entries(source.namespaces)) {
      const target = cat.namespaces[ns] ?? {};
      const found = [];
      if (!cat.namespaces[ns] && cat.lang !== SOURCE_LANG && flatten(tree).size > 0) {
        found.push({ lang: cat.lang, kind: "missing", ns, key: "*", detail: "whole namespace" });
      }
      for (const p of compareCatalog(cat.lang, ns, tree, target)) found.push({ lang: cat.lang, ...p });
      for (const p of found) {
        if (!lenient || (p.kind !== "missing" && p.kind !== "empty")) problems.push(p);
        else if (p.key !== "*") warnings.push(p); // the "whole namespace" line would only count its keys twice
      }
    }
    for (const ns of Object.keys(cat.namespaces)) {
      if (!source.namespaces[ns]) problems.push({ lang: cat.lang, kind: "extra", ns, key: "*", detail: "namespace not in English" });
    }
    const { total, missing } = languageProgress(source, cat);
    coverage[cat.lang] = total ? Math.round(((total - new Set(missing.map((m) => `${m.ns}:${pluralFamily(m.key)}`)).size) / total) * 1000) / 10 : 100;
  }
  return { problems, warnings, coverage };
}

/** The key with a plural suffix taken off, so the forms of one family count once. */
function pluralFamily(key) {
  return pluralBase(key)?.base ?? key;
}

// ---------------------------------------------------------------- code scan

export function walk(dir = SRC, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (["node_modules", "locales", "contracts", "test"].includes(name)) continue;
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

/** True when the allowlist leaves a whole file or folder out of the scans ("files" entries are { path, reason }). */
export function isSkippedFile(name, allow) {
  return (allow.files ?? []).some((f) => {
    const path = typeof f === "string" ? f : f.path;
    return name === path || name.startsWith(path);
  });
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
    if (isSkippedFile(name, allow)) continue;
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

// ---------------------------------------------------------------- logic strings

/** Index after the string/template literal that starts at `i` (a template's ${...} may nest literals). */
function skipLiteral(src, i) {
  const q = src[i];
  for (i++; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") i++;
    else if (q === "`" && c === "$" && src[i + 1] === "{") i = skipBalanced(src, i + 1) - 1;
    else if (c === q) return i + 1;
  }
  return src.length;
}

/** Index after the (...), [...] or {...} group that starts at `i`, string-aware. */
function skipBalanced(src, i) {
  let depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") i = skipLiteral(src, i) - 1;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if ((c === ")" || c === "]" || c === "}") && --depth === 0) return i + 1;
  }
  return src.length;
}

/** The arguments of the call whose "(" is at `open`, split at top-level commas: [{ text, start }]. */
function callArgs(src, open) {
  const end = skipBalanced(src, open) - 1;
  const args = [];
  let start = open + 1;
  for (let i = open + 1; i < end; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") i = skipLiteral(src, i) - 1;
    else if (c === "(" || c === "[" || c === "{") i = skipBalanced(src, i) - 1;
    else if (c === ",") {
      args.push({ text: src.slice(start, i), start });
      start = i + 1;
    }
  }
  if (src.slice(start, end).trim()) args.push({ text: src.slice(start, end), start });
  return args;
}

/**
 * The string literals an expression can show, skipping what t()/i18n.t() already translate and
 * literals that are only compared. Template literals come back with each ${...} as "{}".
 */
function expressionLiterals(text, base, src) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === "`") {
      const end = skipLiteral(text, i);
      const raw = text.slice(i + 1, end - 1);
      const before = text.slice(Math.max(0, i - 12), i);
      if (!/(?:===?|!==?|\bin|\.includes\(|\.startsWith\(|\.endsWith\()\s*$/.test(before)) {
        let value = raw;
        if (c === "`") {
          value = "";
          for (let j = 0; j < raw.length; j++) {
            if (raw[j] === "$" && raw[j + 1] === "{") {
              value += "{}";
              j = skipBalanced(raw, j + 1) - 1;
            } else value += raw[j];
          }
        }
        out.push({ line: lineOf(src, base + i), text: value });
      }
      i = end - 1;
    } else if (/[A-Za-z_$]/.test(c) && !/[\w$]/.test(text[i - 1] ?? "")) {
      const id = text.slice(i).match(/^[\w$.]+/)[0];
      i += id.length - 1;
      // t("...") / i18n.t("...") are translated already: skip their arguments.
      if (/^(?:i18n\.)?t$/.test(id) && text[i + 1] === "(") i = skipBalanced(text, i + 1) - 1;
    }
  }
  return out;
}

/** Calls whose string arguments are never shown: translated text, logs, and backend command names. */
const QUIET_CALL = /^(?:(?:i18n\.)?t|console\.\w+|logToFile|invoke|log\w*|expect|describe|it|test)$/;

/**
 * Sentence-like string literals in code (not JSX text, not attributes): a capital letter first,
 * at least three words. Skips arguments of t(), console.*, logToFile and invoke.
 */
function proseLiterals(src) {
  const out = [];
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") {
      // A quote opens a string only after code punctuation: ' in JSX text ("Don't") follows a letter.
      const before = src.slice(0, i).trimEnd();
      const prev = before.slice(-1);
      const attr = prev === "=" && src[i - 1] === "="; // title="x": a JSX attribute (the raw scan owns those)
      if (!/[=:(,[?|&+{]|\breturn$|\bcase$/.test(prev) && !/(?:\breturn|\bthrow)$/.test(before) || attr) {
        if (c !== "`") continue;
      }
      const end = skipLiteral(src, i);
      let text = src.slice(i + 1, end - 1);
      if (c === "`") text = text.replace(/\$\{[^}]*\}/g, "{}");
      // A template that starts with a placeholder ("${n} lines could not be saved.") has no capital to
      // look for: it counts when what is left around the placeholders is still three or more words.
      const startsWithPlaceholder = c === "`" && /^\{\}/.test(text) && (text.replace(/\{\}/g, " ").match(/\p{L}{2,}/gu) ?? []).length >= 3;
      if ((/^\p{Lu}/u.test(text) || startsWithPlaceholder) && /\S+\s+\S+\s+\S+/u.test(text) && text.length >= 12 && !/[<>]|=>|^\p{Lu}+_\p{Lu}/u.test(text)) {
        out.push({ line: lineOf(src, i), text });
      }
      i = end - 1;
    } else if (/[A-Za-z_$]/.test(c) && !/[\w$]/.test(src[i - 1] ?? "")) {
      const id = src.slice(i).match(/^[\w$.]+/)[0];
      i += id.length - 1;
      if (QUIET_CALL.test(id) && src[i + 1] === "(") i = skipBalanced(src, i + 1) - 1;
    }
  }
  return out;
}

const TEXT_FIELD =/(?<![\w$.])(error|errorMessage|lastError|message|notice|warning|fallback|detail)\s*:\s*(?=[^\s])/g;
// A name shown to a person in an option table or a toast action: { value: "x", label: "Study Notes" }, { label: "Settings", onClick }.
const LABEL_FIELD = /(?<![\w$.])(label|\w+Label)\s*:\s*(?=["'`])/g;
// A plural made by hand: `${n} line${n === 1 ? "" : "s"}`, n === 1 ? "line" : "lines". The catalog's plural keys (key_one, key_other) are the way.
const HAND_PLURAL = /(?:[=!]==?|>)\s*1\s*\?\s*(["'`])([A-Za-z ]*)\1\s*:\s*(["'`])([A-Za-z ]*)\3/g;
const IRREGULAR_PLURALS = [["is", "are"], ["has", "have"], ["was", "were"], ["this", "these"], ["does", "do"]];

/** True when two words are the singular and plural of one word: "" and "s", "line" and "lines", "is" and "are". */
export function isPluralPair(a, b) {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  const one = (s, p) => (s === "" && /^(s|es)$/.test(p)) || p === `${s}s` || p === `${s}es` || (s.endsWith("y") && p === `${s.slice(0, -1)}ies`) || IRREGULAR_PLURALS.some(([i, j]) => i === s && j === p);
  return one(x, y) || one(y, x);
}
const PROSE_FIELD = /(?<![\w$.])(actionLabel|actionError|message|notice|warning|errorMessage|\w+Error|error|hint|statusText|detail|reason|summary)\s*:\s*(?=["'`])/g;
const UI_DEFAULT = /(?<![\w$.])(\w*Label|\w*Text|title|placeholder|description|hint|message|label|alt)\s+=\s+(?=["'`])|(?<![\w$.])(\w*Label|\w*Text|title|placeholder|description|hint|label)\s*(?:\?\?|\|\|)\s*(?=["'`])/g;
const DIALOG_CALL = /(?<![\w$.])(?:window\.)?(confirm|ask|message|alert|save|open)\(/g;

/** English typed into non-JSX code. Returns [{ line, kind, text }]. */
export function findLogicStrings(source, { file = "" } = {}) {
  const src = stripComments(source);
  const found = [];
  const seen = new Set(); // one text on one line is one hit, whichever rule saw it first
  const add = (lits, kind) => {
    for (const l of lits) {
      if (seen.has(`${l.line}\n${l.text}`)) continue;
      seen.add(`${l.line}\n${l.text}`);
      found.push({ line: l.line, kind, text: l.text });
    }
  };

  // showToast("...") and toast(...): the first argument is the message.
  for (const m of src.matchAll(/(?<![\w$])(?:[\w$]+\.)?(showToast|toast)(?:\.(?:error|success|info|warning))?\(/g)) {
    if (/\bfunction\s*$/.test(src.slice(Math.max(0, m.index - 12), m.index))) continue;
    const first = callArgs(src, m.index + m[0].length - 1)[0];
    if (first) add(expressionLiterals(first.text, first.start, src), "toast");
  }

  // Native dialogs from @tauri-apps/plugin-dialog: text, title, okLabel, cancelLabel, file filter names.
  if (/@tauri-apps\/plugin-dialog/.test(src)) {
    for (const m of src.matchAll(DIALOG_CALL)) {
      for (const a of callArgs(src, m.index + m[0].length - 1)) {
        if (m[1] === "save" || m[1] === "open") {
          // Only the dialog's visible text: title and filter names, not extensions or paths.
          for (const f of a.text.matchAll(/(?<![\w$.])(title|name)\s*:\s*(?=["'`])/g)) {
            const at = f.index + f[0].length;
            add(expressionLiterals(a.text.slice(at, skipLiteral(a.text, at)), a.start + at, src), "dialog");
          }
        } else add(expressionLiterals(a.text, a.start, src), "dialog");
      }
    }
  }

  // plainError(e, "fallback")
  for (const m of src.matchAll(/(?<![\w$.])plainError\(/g)) {
    for (const a of callArgs(src, m.index + m[0].length - 1).slice(1)) add(expressionLiterals(a.text, a.start, src), "fallback");
  }

  // set({ error: "...", message: "..." }) in a store
  for (const m of src.matchAll(/(?<![\w$])set\(|\.setState\(|(?<![\w$])setState\(/g)) {
    const open = m.index + m[0].length - 1;
    const body = src.slice(open, skipBalanced(src, open));
    for (const f of body.matchAll(TEXT_FIELD)) {
      const at = f.index + f[0].length;
      // The value runs to the next top-level comma or the closing brace.
      let end = at;
      for (; end < body.length; end++) {
        const c = body[end];
        if (c === '"' || c === "'" || c === "`") end = skipLiteral(body, end) - 1;
        else if (c === "(" || c === "[" || c === "{") end = skipBalanced(body, end) - 1;
        else if (c === "," || c === "}" || c === ")") break;
      }
      add(expressionLiterals(body.slice(at, end), open + at, src), "state");
    }
  }

  // Anywhere: { message: "A sentence.", actionLabel: "Try again" } and setError("A sentence.").
  // Only text that reads like English (starts with a capital, has a space) to stay clear of ids.
  const sentence = (l) => /^\p{Lu}/u.test(l.text.trim()) && /\p{L}\s+\p{L}/u.test(l.text.trim());
  for (const f of src.matchAll(PROSE_FIELD)) {
    const at = f.index + f[0].length;
    add(expressionLiterals(src.slice(at, skipLiteral(src, at)), at, src).filter(sentence), "field " + f[1]);
  }
  for (const m of src.matchAll(/(?<![\w$.])set(?:Error|Notice|Message|Warning|Problem|Status)\w*\(/g)) {
    const first = callArgs(src, m.index + m[0].length - 1)[0];
    if (first) add(expressionLiterals(first.text, first.start, src).filter(sentence), "state");
  }

  // { value: "x", label: "Study Notes" } and { label: "Settings", onClick }: a name typed into a table or a toast action.
  // Any word counts (a one-word "Custom" is English too); brands, ids and numbers are filtered like every other hit.
  for (const f of src.matchAll(LABEL_FIELD)) {
    const at = f.index + f[0].length;
    add(expressionLiterals(src.slice(at, skipLiteral(src, at)), at, src), "label " + f[1]);
  }

  // `${n} line${n === 1 ? "" : "s"}`: English plural rules do not fit other languages.
  for (const m of src.matchAll(HAND_PLURAL)) {
    if (!isPluralPair(m[2], m[4])) continue;
    add([{ line: lineOf(src, m.index), text: `Hand-made plural in text: ${m[0]}` }], "plural");
  }

  // const SOME_NOTICE = "A sentence.";  (a module constant that is shown later)
  for (const m of src.matchAll(/^(?:export\s+)?const\s+([A-Z][A-Z0-9_]{2,})\s*(?::\s*string\s*)?=\s*(?=["'`])/gm)) {
    const at = m.index + m[0].length;
    const lits = expressionLiterals(src.slice(at, skipLiteral(src, at)), at, src);
    // A sentence has spaces and starts with a capital; a one-word constant is an id, a lowercase one is CSS or a selector.
    add(lits.filter((l) => sentence(l) && (l.text.match(/\p{L}{2,}/gu) ?? []).length >= 2 && !/[[\]=<>]/.test(l.text)), "constant " + m[1]);
  }

  // Any other sentence typed into code (a returned message, a table of descriptions, a thrown Error
  // that a catch shows): starts with a capital and has at least three words. Listed apart from the
  // gate, as candidates, because it also sees prompts, fixtures and labels that are not UI text.
  add(proseLiterals(src), "prose");

  // Default values of label/text/title props in the shared UI: ({ cancelLabel = "Cancel" }) =>
  if (/^ui\//.test(file)) {
    for (const m of src.matchAll(UI_DEFAULT)) {
      const at = m.index + m[0].length;
      add(expressionLiterals(src.slice(at, skipLiteral(src, at)), at, src), "default " + (m[1] ?? m[2]));
    }
  }
  return found;
}

/** The text of a logic hit as a person reads it: placeholders and extra spaces gone. */
const logicText = (h) => h.text.replace(/[{}]/g, " ").replace(/\s+/g, " ").trim();

/** True when a hit is English a person reads: not a brand, a number, an id or a code word. */
export function isLogicHit(h, allow = loadAllowlist()) {
  const text = logicText(h);
  if (!text || isAllowed(text, allow)) return false;
  return /^(?:default|constant)/.test(h.kind) || !looksLikeCode(text);
}

/**
 * Logic strings left in the files after the allowlist ("logic" entries need a reason).
 * `prose: true` lists the "prose" candidates instead (sentence-like English anywhere in code, a
 * wider net than the gate: it also sees descriptions, labels and thrown messages).
 */
export function scanLogicStrings(files, allow = loadAllowlist(), { prose = false } = {}) {
  const hits = [];
  for (const file of files) {
    const name = rel(file);
    if (isSkippedFile(name, allow)) continue;
    const entries = (allow.logic ?? []).filter((e) => name === e.file || name.startsWith(e.file));
    for (const h of findLogicStrings(readFileSync(file, "utf8"), { file: name })) {
      if ((h.kind === "prose") !== prose) continue;
      if (!isLogicHit(h, allow)) continue;
      if (entries.some((e) => (!e.kind || h.kind.startsWith(e.kind)) && (!e.match || [].concat(e.match).some((m) => h.text.includes(m))))) continue;
      hits.push({ file: name, line: h.line, kind: h.kind, text: logicText(h) });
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
    // t("key"), and i18n.t("ns:key") from code outside components (which always names its namespace).
    for (const m of src.matchAll(/(?<![\w.])t\(\s*(["'`])([A-Za-z0-9_.:-]+)\1|(?<![\w$])i18n\.t\(\s*(["'`])([A-Za-z0-9_.:-]+:[A-Za-z0-9_.:-]+)\3/g)) {
      if (m[4]) {
        if (!exists(m[4])) missing.push({ file: rel(file), line: lineOf(src, m.index), key: m[4] });
        continue;
      }
      const raw = m[2];
      const full = raw.includes(":") ? raw : only ? `${only}:${raw}` : null;
      if (full && !exists(full)) missing.push({ file: rel(file), line: lineOf(src, m.index), key: full });
    }
  }
  return missing;
}

// ---------------------------------------------------------------- unused keys

const RUST_SRC = path.join(ROOT, "src-tauri", "src");
/** A piece of a dynamic key that stands for "anything" in a pattern. */
const WILDCARD = "\u0000";

/** Is the "/" at `i` the start of a regex literal (after an operator or a keyword) rather than a division? */
function isRegexStart(text, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(text[j])) j--;
  if (j < 0) return true;
  if (/[(,=:[!&|?;~^]/.test(text[j])) return true; // not } > < ): those end a JSX tag or an expression, then "/" divides or closes
  return /(?:^|[^\w$])(?:return|typeof|case|in|of|void|throw|else)$/.test(text.slice(Math.max(0, j - 7), j + 1));
}

/**
 * Every string a TypeScript/JavaScript source can hand to t(): plain literals ("a.b", 'a.b') and the static parts
 * of template literals (`a.b.${x}` is the pattern "a.b.*"). Comments are skipped; a ' or " that is not closed on
 * its line (an apostrophe in JSX text) is dropped. Returns { literals: string[], patterns: string[] } where a
 * pattern holds WILDCARD where the text is not known.
 */
export function extractTsStrings(src) {
  const literals = [];
  const patterns = [];
  const lex = (text) => {
    let i = 0;
    while (i < text.length) {
      const c = text[i];
      const n = text[i + 1];
      if (c === "/" && n === "/") {
        while (i < text.length && text[i] !== "\n") i++;
      } else if (c === "/" && n === "*") {
        i += 2;
        while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
        i += 2;
      } else if (c === "/" && isRegexStart(text, i)) {
        // A regex literal can hold quotes and backticks (/`[^`]*`/): skip it whole.
        let j = i + 1;
        let inClass = false;
        while (j < text.length && text[j] !== "\n" && (inClass || text[j] !== "/")) {
          if (text[j] === "\\") j++;
          else if (text[j] === "[") inClass = true;
          else if (text[j] === "]") inClass = false;
          j++;
        }
        i = j + 1;
      } else if (c === "'" && /[\p{L}\p{N}]/u.test(text[i - 1] ?? "")) {
        i++; // the apostrophe of "Don't" in JSX text, not the start of a string
      } else if (c === '"' || c === "'") {
        let j = i + 1;
        let value = "";
        while (j < text.length && text[j] !== c && text[j] !== "\n") {
          if (text[j] === "\\") j++;
          value += text[j] ?? "";
          j++;
        }
        if (text[j] === c) literals.push(value);
        i = text[j] === "\n" ? j : j + 1;
      } else if (c === "`") {
        let j = i + 1;
        let value = "";
        let dynamic = false;
        while (j < text.length && text[j] !== "`") {
          if (text[j] === "\\") {
            value += text[j + 1] ?? "";
            j += 2;
          } else if (text[j] === "$" && text[j + 1] === "{") {
            const end = skipBraces(text, j + 1);
            lex(text.slice(j + 2, end - 1));
            value += WILDCARD;
            dynamic = true;
            j = end;
          } else {
            value += text[j++];
          }
        }
        (dynamic ? patterns : literals).push(value);
        i = j + 1;
      } else {
        i++;
      }
    }
  };
  lex(src);
  return { literals, patterns };
}

/** The same for Rust: "..." and r#"..."# strings, comments skipped; `{}` and `{name}` in a format string are wildcards. */
export function extractRustStrings(src) {
  const literals = [];
  const patterns = [];
  let i = 0;
  const add = (value) => {
    if (/\{[A-Za-z0-9_:.#?]*\}/.test(value.replace(/\{\{|\}\}/g, ""))) patterns.push(value.replace(/\{\{|\}\}/g, "").replace(/\{[A-Za-z0-9_:.#?]*\}/g, WILDCARD));
    else literals.push(value);
  };
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (c === "/" && n === "*") {
      let depth = 1;
      i += 2;
      while (i < src.length && depth > 0) {
        if (src[i] === "/" && src[i + 1] === "*") (depth++, (i += 2));
        else if (src[i] === "*" && src[i + 1] === "/") (depth--, (i += 2));
        else i++;
      }
    } else if (c === "r" && !/[\w]/.test(src[i - 1] ?? "") && /^r#*"/.test(src.slice(i, i + 12))) {
      const hashes = src.slice(i + 1).match(/^#*/)[0];
      const start = i + 1 + hashes.length + 1;
      const end = src.indexOf(`"${hashes}`, start);
      if (end < 0) break;
      add(src.slice(start, end));
      i = end + 1 + hashes.length;
    } else if (c === '"') {
      let j = i + 1;
      let value = "";
      while (j < src.length && src[j] !== '"') {
        if (src[j] === "\\") {
          value += src[j + 1] === "n" ? "\n" : (src[j + 1] ?? "");
          j += 2;
        } else value += src[j++];
      }
      add(value);
      i = j + 1;
    } else if (c === "'") {
      // A char literal ('"', '\n') must not open a string; a lifetime ('a) is just skipped.
      if (n === "\\") i = src.indexOf("'", i + 2) + 1 || i + 1;
      else if (src[i + 2] === "'") i += 3;
      else i++;
    } else {
      i++;
    }
  }
  return { literals, patterns };
}

/** All source files under `dir` with one of the extensions, tests and the catalogs left out (keys used by a test alone are not used by the app). */
function sourceFiles(dir, exts, skipDirs = []) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!["node_modules", "locales", "target", ...skipDirs].includes(name)) out.push(...sourceFiles(full, exts, skipDirs));
    } else if (exts.some((e) => name.endsWith(e)) && !/\.(test|spec)\.[jt]sx?$/.test(name) && name !== "tests.rs" && !/_tests?\.rs$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

/**
 * What the code can ask the catalogs for: `{ ts, rust }`, each `{ literals: Set, patterns: RegExp[] }`. Rust only
 * counts for the namespaces its code reads by key (backend, tray); TypeScript counts for every namespace.
 */
export function usageOf(sources) {
  const build = (items) => {
    const literals = new Set();
    const patterns = [];
    for (const it of items) {
      for (const l of it.literals) literals.add(l);
      for (const p of it.patterns) {
        // A pattern must start with a branch of the catalog ("speakers.method.${m}", "app:${k}") or end with a
        // dotted leaf ("${base}.body"); "${a}ms", "${n}x" and "${a}:${b}" say nothing about a key.
        const parts = p.split(WILDCARD);
        const head = parts[0];
        const tail = parts[parts.length - 1];
        const fromBranch = /^[A-Za-z][\w-]*[.:][\w.:-]*$/.test(head) && !/^[a-z][\w-]*:$/.test(head); // "app:${x}" alone is every key of a namespace
        const toLeaf = head === "" && /^\.[A-Za-z][\w.]{2,}$/.test(tail);
        if (!fromBranch && !toLeaf) continue;
        const re = new RegExp(`^${p.split(WILDCARD).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "s");
        patterns.push({ re, text: p.split(WILDCARD).join("*") });
      }
    }
    // A text that ends in a separator is the start of a key built with + (`"audio.errors." + code`).
    for (const l of literals) {
      if (/^[A-Za-z][\w.:-]*[.:_]$/.test(l) && l.length >= 4 && !/^[a-z][\w-]*:$/.test(l)) {
        patterns.push({ re: new RegExp(`^${l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.+$`, "s"), text: `${l}*` });
      }
    }
    return { literals, patterns };
  };
  return {
    ts: build(sources.filter((s) => s.kind === "ts").map((s) => extractTsStrings(s.text))),
    rust: build(sources.filter((s) => s.kind === "rust").map((s) => extractRustStrings(s.text))),
  };
}

/** The namespaces whose keys the Rust side reads by code. */
const RUST_NAMESPACES = new Set(["backend", "tray"]);

/** Does an allowlist entry ("ns:key", or "ns:prefix.*" for a whole branch) cover this key? */
function unusedAllowed(allow, ns, key) {
  return (allow.unusedKeys ?? []).some((e) => {
    const k = e.key ?? "";
    return k.endsWith("*") ? `${ns}:${key}`.startsWith(k.slice(0, -1)) : k === `${ns}:${key}`;
  });
}

/**
 * English keys no code reads: `[{ ns, key }]` (a plural family is one key, without its suffix). A key counts as
 * used when a string in the code is the key (or "ns:key"), or when a dynamic key built from a template or a
 * `"prefix." + x` can be it. The scan is deliberately generous: only a key nothing can reach is reported.
 */
export function findUnusedKeys(catalogs, usage, allow = { unusedKeys: [] }) {
  const en = catalogs.find((c) => c.lang === SOURCE_LANG);
  const unused = [];
  for (const [ns, tree] of Object.entries(en?.namespaces ?? {})) {
    const seen = new Set();
    const sides = RUST_NAMESPACES.has(ns) ? [usage.ts, usage.rust] : [usage.ts];
    for (const full of flatten(tree).keys()) {
      const key = pluralBase(full)?.base ?? full;
      if (seen.has(key)) continue;
      seen.add(key);
      // `t("a.b", { context: "agent" })` reads "a.b_agent": the key counts as used when its text before the suffix is.
      const withoutContext = key.replace(/_[A-Za-z][A-Za-z0-9]*$/, "");
      const names = [key, `${ns}:${key}`, ...(withoutContext !== key ? [withoutContext, `${ns}:${withoutContext}`] : [])];
      const hit = sides.some((u) => names.some((n) => u.literals.has(n) || u.patterns.some((p) => p.re.test(n))));
      if (!hit && !unusedAllowed(allow, ns, key)) unused.push({ ns, key });
    }
  }
  return unused;
}

/** [`findUnusedKeys`] over the real code: src/ (TypeScript) and src-tauri/src (Rust). */
export function scanUnusedKeys(catalogs, allow = loadAllowlist()) {
  const sources = [
    ...sourceFiles(SRC, [".ts", ".tsx", ".mts", ".js", ".jsx"]).filter((f) => !f.endsWith(".d.ts")).map((f) => ({ kind: "ts", text: readFileSync(f, "utf8") })),
    ...sourceFiles(RUST_SRC, [".rs"]).map((f) => ({ kind: "rust", text: readFileSync(f, "utf8") })),
  ];
  return findUnusedKeys(catalogs, usageOf(sources), allow);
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
  const { problems, warnings, coverage } = checkCatalogs(catalogs);
  const uses = findMissingKeyUses(files, catalogs);
  const unused = scanUnusedKeys(catalogs);
  const hits = scanLiterals(files);
  const logic = scanLogicStrings(files);

  console.log("Catalogs");
  for (const [lang, pct] of Object.entries(coverage)) console.log(`  ${lang.padEnd(6)} ${pct}% of English keys`);
  for (const p of problems) console.log(`  ${p.lang} ${p.ns}:${p.key} ${p.kind}${p.detail ? ` (${p.detail})` : ""}`);
  const notYet = {};
  for (const w of warnings) notYet[w.lang] = (notYet[w.lang] ?? 0) + 1;
  for (const [lang, n] of Object.entries(notYet)) {
    console.log(`  ${lang}: ${n} not translated yet, shown in English (preview language; npm run i18n:status ${lang})`);
  }
  if (list) for (const w of warnings) console.log(`  ${w.lang} ${w.ns}:${w.key} not translated yet`);
  for (const u of uses) console.log(`  ${u.file}:${u.line} uses a key English does not have: ${u.key}`);
  for (const u of unused) console.log(`  ${u.ns}:${u.key} is in the English catalog but no code uses it (remove it from every language, or allowlist it under "unusedKeys" with a reason)`);
  if (!problems.length && !uses.length && !unused.length) console.log("  no problems");

  const folders = summarize(hits);
  console.log(`\nRaw literals: ${hits.length}${hits.length ? ` in ${Object.keys(folders).length} folders` : ""}`);
  for (const [folder, n] of Object.entries(folders)) console.log(`  ${folder.padEnd(16)} ${n}`);
  if (list) for (const h of hits) console.log(`  ${h.file}:${h.line} [${h.kind}] ${h.text.slice(0, 90)}`);
  else if (hits.length) console.log("  (run with --list to see each one)");

  const logicFolders = summarize(logic);
  console.log(`\nLogic strings (toasts, dialogs, store errors, constants, prop defaults): ${logic.length}${logic.length ? ` in ${Object.keys(logicFolders).length} folders` : ""}`);
  for (const [folder, n] of Object.entries(logicFolders)) console.log(`  ${folder.padEnd(16)} ${n}`);
  if (list) for (const h of logic) console.log(`  ${h.file}:${h.line} [${h.kind}] ${h.text.slice(0, 90)}`);
  else if (logic.length) console.log("  (run with --list to see each one)");

  const prose = scanLogicStrings(files, undefined, { prose: true });
  const proseFolders = summarize(prose);
  console.log(`\nSentence-like English elsewhere in code (part of the --strict-literals gate; allowlist a sentence only with a reason): ${prose.length}`);
  for (const [folder, n] of Object.entries(proseFolders)) console.log(`  ${folder.padEnd(16)} ${n}`);
  if (argv.includes("--list-prose")) for (const h of prose) console.log(`  ${h.file}:${h.line} ${h.text.slice(0, 90)}`);
  else if (prose.length) console.log("  (run with --list-prose to see each one)");

  if (jsonIdx >= 0 && argv[jsonIdx + 1]) {
    writeFileSync(
      argv[jsonIdx + 1],
      JSON.stringify({ coverage, problems, warnings, missingKeyUses: uses, unusedKeys: unused, rawLiterals: hits, byFolder: folders, logicStrings: logic, logicByFolder: logicFolders, proseCandidates: prose }, null, 2),
    );
  }
  const failed = problems.length > 0 || uses.length > 0 || unused.length > 0 || (strictLiterals && (hits.length > 0 || logic.length > 0 || prose.length > 0));
  return failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
