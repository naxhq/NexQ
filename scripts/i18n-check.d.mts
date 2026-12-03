export interface Problem {
  kind: "missing" | "extra" | "empty" | "placeholders" | "plural";
  ns: string;
  key: string;
  detail: string;
}
export interface LangProblem extends Problem {
  lang: string;
}
export interface Catalog {
  lang: string;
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
  files?: string[];
  /** English that stays on purpose: the file, a piece of the text, and why. */
  logic?: Array<{ file: string; match?: string; kind?: string; reason: string }>;
}
export function flatten(tree: Record<string, unknown>): Map<string, string>;
export function tokensOf(text: string): string[];
export function pluralForms(lang: string): string[];
export function compareCatalog(lang: string, ns: string, source: Record<string, unknown>, target: Record<string, unknown>): Problem[];
export function loadCatalogs(dir?: string): Catalog[];
export function checkCatalogs(catalogs: Catalog[]): { problems: LangProblem[]; coverage: Record<string, number> };
export function stripComments(src: string): string;
export function findRawLiterals(source: string): RawLiteral[];
export function loadAllowlist(file?: string): Allowlist;
export function isAllowed(text: string, allow: Allowlist): boolean;
export function scanLiterals(files: string[], allow?: Allowlist): Array<{ file: string; line: number; kind: string; text: string }>;
export function findLogicStrings(source: string, opts?: { file?: string }): RawLiteral[];
export function isLogicHit(hit: { kind: string; text: string }, allow?: Allowlist): boolean;
export function scanLogicStrings(files: string[], allow?: Allowlist, options?: { prose?: boolean }): Array<{ file: string; line: number; kind: string; text: string }>;
export function findMissingKeyUses(files: string[], catalogs: Catalog[]): Array<{ file: string; line: number; key: string }>;
export function main(argv?: string[]): number;
export function walk(dir?: string, out?: string[]): string[];
