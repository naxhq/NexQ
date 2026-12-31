// Custom vocabulary: the rules a list follows (the same as src-tauri/src/vocabulary.rs, which
// cleans again on save) and the CSV import and export.

/** Longest term, in characters. */
export const MAX_TERM_CHARS = 100;
/** Most terms in one list (global or one workspace's). */
export const MAX_TERMS_PER_LIST = 1000;
/** Deepgram takes up to this many keyterms (Nova-3 and Flux). */
export const DEEPGRAM_MAX_KEYTERMS = 100;
/** OpenAI Live is sent up to this many keywords. */
export const OPENAI_MAX_KEYWORDS = 100;
/** Whisper's prompt window (Groq, OpenAI-compatible endpoints, whisper.cpp). */
export const WHISPER_PROMPT_TOKENS = 224;

export type TermProblem = "empty" | "too_long" | "unreadable";

/** The term as stored: trimmed, inner whitespace folded to one space; or why it is refused. */
export function cleanTerm(raw: string): { term: string } | { problem: TermProblem } {
  const text = raw.replace(/^\uFEFF+/, "");
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000E-\u001F\u007F-\u009F]/.test(text)) return { problem: "unreadable" };
  const term = text.split(/\s+/).filter(Boolean).join(" ");
  if (!term) return { problem: "empty" };
  if (Array.from(term).length > MAX_TERM_CHARS) return { problem: "too_long" };
  return { term };
}

/** Two terms are the same word when they differ only in case. */
export const termKey = (term: string): string => term.toLowerCase();

export interface ImportPreview {
  /** What would be added, in file order. */
  terms: string[];
  added: number;
  duplicates: number;
  invalid: number;
  /** Terms that fit the file but not the list (it holds up to MAX_TERMS_PER_LIST). */
  overLimit: number;
}

/** Cleans `raw` against `existing`: invalid and repeated (case-insensitive) terms are counted, not added. */
export function previewTerms(raw: string[], existing: string[]): ImportPreview {
  const seen = new Set(existing.map(termKey));
  const out: ImportPreview = { terms: [], added: 0, duplicates: 0, invalid: 0, overLimit: 0 };
  let room = Math.max(0, MAX_TERMS_PER_LIST - existing.length);
  for (const item of raw) {
    const cleaned = cleanTerm(item);
    if ("problem" in cleaned) {
      out.invalid += 1;
      continue;
    }
    const key = termKey(cleaned.term);
    if (seen.has(key)) {
      out.duplicates += 1;
      continue;
    }
    if (room === 0) {
      out.overLimit += 1;
      continue;
    }
    seen.add(key);
    room -= 1;
    out.terms.push(cleaned.term);
  }
  out.added = out.terms.length;
  return out;
}

/**
 * The rows of a CSV text (RFC 4180: quoted fields, "" for a quote, commas and line breaks inside
 * quotes, CRLF or LF). A UTF-8 byte order mark is ignored. Blank lines are skipped.
 */
export function parseCsvRows(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let fieldWasQuoted = false;
  const endField = () => {
    row.push(fieldWasQuoted ? field : field.trim());
    field = "";
    fieldWasQuoted = false;
  };
  const endRow = () => {
    endField();
    // a line with nothing in it (not even a quoted empty field) is no row
    if (!(row.length === 1 && row[0] === "" && !rowHadQuotes)) rows.push(row);
    row = [];
    rowHadQuotes = false;
  };
  let rowHadQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field.trim() === "") {
      quoted = true;
      fieldWasQuoted = true;
      rowHadQuotes = true;
      field = "";
    } else if (c === ",") endField();
    else if (c === "\n") endRow();
    else if (c === "\r") {
      if (src[i + 1] === "\n") i++;
      endRow();
    } else field += c;
  }
  if (field !== "" || row.length > 0 || fieldWasQuoted) endRow();
  return rows;
}

/**
 * The terms in a CSV: one `term` column. A first row that says `term` (or `terms`) is the header
 * and is not a term; with several columns the one called `term` is read, else the first.
 */
export function parseTermsCsv(text: string): string[] {
  const rows = parseCsvRows(text);
  if (rows.length === 0) return [];
  let column = 0;
  let start = 0;
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const named = header.findIndex((h) => h === "term" || h === "terms");
  if (named >= 0) {
    column = named;
    start = 1;
  }
  return rows.slice(start).map((r) => r[column] ?? "");
}

/** The preview of importing a CSV text into a list that already holds `existing`. */
export function previewCsv(text: string, existing: string[]): ImportPreview {
  return previewTerms(parseTermsCsv(text), existing);
}

const needsQuotes = (value: string) => /[",\r\n]/.test(value) || value !== value.trim();

/** A CSV of the list: a `term` header, one term per line, UTF-8 with a byte order mark (Excel opens it right). */
export function termsToCsv(terms: string[]): string {
  const lines = ["term", ...terms.map((t) => (needsQuotes(t) ? `"${t.replace(/"/g, '""')}"` : t))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** Several lines pasted into the add box: each non-empty line is a term. */
export function splitPasted(text: string): string[] {
  return text.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);
}
