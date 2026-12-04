#!/usr/bin/env node
// i18n:new, scaffold a new UI language.
//
//   npm run i18n:new <code> [--name "Native name"] [--english "English name"] [--dir rtl]
//
// Creates src/i18n/locales/<code>/ with
//   - language.json (the one place the app, the picker and the checks learn about the language; preview: true)
//   - one file per English namespace (tray.json, the tray menu and native dialog text, is one of them), each just `{}`: i18next shows English for every key a language
//     does not have yet, so a language can be translated a namespace at a time
// and adds the language to the term base (src/i18n/termbase.json) with the English wording as the
// starting point, so the term base tests pass until the terms are translated.
// docs/contributing-translations.md is the step-by-step guide.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STYLE_TODO } from "./i18n-status.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO = path.resolve(HERE, "..");
const SOURCE_LANG = "en";
const PSEUDO = "en-XA";
// BCP 47, the simple shape the app uses: language, optional script, optional region (de, pt-BR, zh-Hant-TW).
const CODE_RE = /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?$/;

const capitalize = (s, locale) => (s ? s.charAt(0).toLocaleUpperCase(locale) + s.slice(1) : s);

/** The language's own name and its English name from the platform's data, or null when it does not know the code. */
export function defaultNames(code) {
  try {
    const native = new Intl.DisplayNames([code], { type: "language" }).of(code);
    const english = new Intl.DisplayNames(["en"], { type: "language" }).of(code);
    if (!native || !english || native === code || english === code) return null;
    return { name: capitalize(native, code), englishName: english };
  } catch {
    return null;
  }
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Write JSON the way the repo's files look (two spaces), keeping the line endings the file had. */
function writeJson(file, data, eol = "\n") {
  writeFileSync(file, (JSON.stringify(data, null, 2) + "\n").replace(/\n/g, eol));
}

function termbaseStyle(name, englishName) {
  const todo = (what) => `${STYLE_TODO} ${what}`;
  return {
    name,
    register: todo(`how formal ${englishName} text is (you, the polite form, buttons as verbs or nouns).`),
    casing: todo("how titles, labels and buttons are capitalised."),
    punctuation: todo("quotation marks, spaces before units, and other marks that differ from English."),
    length: todo("how much longer than English the text may run, and what to shorten first."),
    sides: todo('the labels for the two sides of a meeting and how running text refers to them (see "You and Them").'),
  };
}

/** Add a language column to the term base: the English wording stays until a translator replaces it. */
function addToTermbase(file, code, name, englishName) {
  const raw = readFileSync(file, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const tb = JSON.parse(raw);
  if (tb.languages.includes(code)) return false;
  tb.languages.push(code);
  // Every term starts as the English word and is marked "todo" for this language: i18n:status counts the
  // marked ones. A translator replaces the wording and takes the language out of the term's "todo" list.
  for (const term of tb.terms) {
    term.tr[code] = term.en;
    term.todo = [...(term.todo ?? []), code];
  }
  const you = tb.terms.find((t) => t.id === "you");
  const them = tb.terms.find((t) => t.id === "them");
  if (tb.decisions?.youThem && you && them) tb.decisions.youThem[code] = `${you.tr[code]} / ${them.tr[code]}`;
  tb.style[code] = termbaseStyle(name, englishName);
  writeJson(file, tb, eol);
  return true;
}

/**
 * Create the folder for a new language. Returns what it made; throws an Error with a message a person
 * can act on (bad code, folder exists, no names). `repo` is the repo root (tests pass a temp copy).
 */
export function scaffoldLanguage({ code, name, englishName, dir = "ltr", repo = DEFAULT_REPO }) {
  if (!code) throw new Error("Give the language code, for example: npm run i18n:new it");
  if (code === SOURCE_LANG || code === PSEUDO) throw new Error(`"${code}" is reserved (English is the source text, ${PSEUDO} is the test pseudo-language).`);
  if (!CODE_RE.test(code)) throw new Error(`"${code}" is not a language code like de, pt-BR or zh-Hant-TW (lower-case language, optional script, upper-case region).`);
  if (dir !== "ltr" && dir !== "rtl") throw new Error(`--dir must be ltr or rtl, not "${dir}".`);
  const locales = path.join(repo, "src", "i18n", "locales");
  const target = path.join(locales, code);
  // A folder that differs only in case would be two folders on Windows and macOS but one on Linux.
  const clash = readdirSync(locales).find((n) => n.toLowerCase() === code.toLowerCase());
  if (clash) throw new Error(`src/i18n/locales/${clash} already exists.`);
  const guess = defaultNames(code);
  const nativeName = name ?? guess?.name;
  const english = englishName ?? guess?.englishName;
  if (!nativeName || !english) {
    throw new Error(`Cannot guess the names for "${code}". Pass them: npm run i18n:new ${code} --name "<the language's own name>" --english "<name in English>"`);
  }

  const enDir = path.join(locales, SOURCE_LANG);
  const namespaces = readdirSync(enDir)
    .filter((f) => f.endsWith(".json") && f !== "language.json")
    .map((f) => f.replace(/\.json$/, ""))
    .sort();
  mkdirSync(target, { recursive: true });
  writeJson(path.join(target, "language.json"), { code, name: nativeName, englishName: english, preview: true, dir });
  for (const ns of namespaces) writeFileSync(path.join(target, `${ns}.json`), "{}\n");

  const termbaseFile = path.join(repo, "src", "i18n", "termbase.json");
  const termbase = existsSync(termbaseFile) ? addToTermbase(termbaseFile, code, nativeName, english) : false;
  return { code, name: nativeName, englishName: english, folder: target, namespaces, termbase };
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      out[key] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    } else out._.push(a);
  }
  return out;
}

export function main(argv = process.argv.slice(2), log = console.log) {
  const args = parseArgs(argv);
  try {
    const r = scaffoldLanguage({
      code: args._[0],
      name: typeof args.name === "string" ? args.name : undefined,
      englishName: typeof args.english === "string" ? args.english : undefined,
      dir: typeof args.dir === "string" ? args.dir : "ltr",
      repo: typeof args.repo === "string" ? path.resolve(args.repo) : DEFAULT_REPO,
    });
    log(`Created src/i18n/locales/${r.code}/ for ${r.name} (${r.englishName}): language.json and ${r.namespaces.length} empty catalogs.`);
    if (r.termbase) log(`Added ${r.code} to src/i18n/termbase.json with the English wording, every term marked "todo". Replace each one, take ${r.code} out of the term's "todo" list, and fill in the style notes (npm run i18n:status ${r.code} counts what is left).`);
    log("");
    log("Next:");
    log(`  1. npm run i18n:status ${r.code}                  see what is left (everything, at first)`);
    log(`  2. npm run i18n:missing ${r.code} <ns>       print the English of one catalog, ready to translate`);
    log(`  3. Put the translated keys in src/i18n/locales/${r.code}/<ns>.json, then run npm run i18n:check and npm test`);
    log("Full guide: docs/contributing-translations.md");
    return 0;
  } catch (e) {
    console.error(`i18n:new: ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
