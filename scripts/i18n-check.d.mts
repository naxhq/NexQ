export interface Problem {
  kind: "missing" | "extra" | "empty" | "placeholders" | "plural" | "language";
  ns: string;
  key: string;
  detail: string;
}
export interface LangProblem extends Problem {
  lang: string;
}
export interface LanguageFile {
  code: string;
  name: string;
  englishName: string;
  preview: boolean;
  dir: "ltr" | "rtl";
}
export interface Catalog {
  lang: string;
  /** The folder's language.json (null when missing). Absent in hand-built catalogs. */
  info?: LanguageFile | null;
  namespaces: Record<string, Record<string, unknown>>;
}
export interface RawLiteral {
  line: number;
  kind: string;
  text: string;
}
export interface Allowlist {
  words?: string[];
  patterns?: string[];
  /** Files and folders left out of every scan, each with the reason (a bare path is the old form). */
  files?: Array<string | { path: string; reason: string }>;
  /** English that stays on purpose: the file, a piece of the text, and why. */
  logic?: Array<{ file: string; match?: string | string[]; kind?: string; reason: string }>;
  /** English keys the scan for unused keys cannot see being used (built from data at run time): "ns:key" or "ns:branch.*", and why. */
  unusedKeys?: Array<{ key: string; reason: string }>;
}
/** The strings a source can hand to t(): plain literals, and patterns where a template or format string leaves part open (the open part is a NUL character). */
export interface ExtractedStrings {
  literals: string[];
  patterns: string[];
}
export interface UsageSide {
  literals: Set<string>;
  patterns: Array<{ re: RegExp; text: string }>;
}
export function flatten(tree: Record<string, unknown>): Map<string, string>;
export function tokensOf(text: string): string[];
export function pluralForms(lang: string): string[];
export function compareCatalog(lang: string, ns: string, source: Record<string, unknown>, target: Record<string, unknown>): Problem[];
export function loadCatalogs(dir?: string): Catalog[];
export function checkCatalogs(catalogs: Catalog[]): { problems: LangProblem[]; warnings: LangProblem[]; coverage: Record<string, number> };
export function checkLanguageInfo(lang: string, info: unknown): LangProblem[];
export function pluralBase(key: string): { base: string; form: string } | null;
export function languageProgress(source: { namespaces: Record<string, Record<string, unknown>> }, target: Catalog): { total: number; missing: Array<{ ns: string; key: string; en: string }> };
export function stripComments(src: string): string;
export function findRawLiterals(source: string): RawLiteral[];
export function loadAllowlist(file?: string): Allowlist;
export function isSkippedFile(name: string, allow: Allowlist): boolean;
export function isPluralPair(a: string, b: string): boolean;
export function isAllowed(text: string, allow: Allowlist): boolean;
export function scanLiterals(files: string[], allow?: Allowlist): Array<{ file: string; line: number; kind: string; text: string }>;
export function findLogicStrings(source: string, opts?: { file?: string }): RawLiteral[];
export function isLogicHit(hit: { kind: string; text: string }, allow?: Allowlist): boolean;
export function scanLogicStrings(files: string[], allow?: Allowlist, options?: { prose?: boolean }): Array<{ file: string; line: number; kind: string; text: string }>;
export function findMissingKeyUses(files: string[], catalogs: Catalog[]): Array<{ file: string; line: number; key: string }>;
export function extractTsStrings(src: string): ExtractedStrings;
export function extractRustStrings(src: string): ExtractedStrings;
export function usageOf(sources: Array<{ kind: "ts" | "rust"; text: string }>): { ts: UsageSide; rust: UsageSide };
export function findUnusedKeys(catalogs: Catalog[], usage: { ts: UsageSide; rust: UsageSide }, allow?: Allowlist): Array<{ ns: string; key: string }>;
export function scanUnusedKeys(catalogs: Catalog[], allow?: Allowlist): Array<{ ns: string; key: string }>;
export function main(argv?: string[]): number;
export function walk(dir?: string, out?: string[]): string[];
