import type { Catalog } from "./i18n-check.mjs";
export interface TermbaseLike {
  terms?: Array<{ todo?: string[] }>;
  style?: Record<string, unknown>;
}
export interface TermbaseProgress {
  total: number;
  todoTerms: number;
  todoStyle: number;
}
export interface LanguageStatus {
  lang: string;
  name: string;
  preview: boolean;
  total: number;
  done: number;
  percent: number;
  byNamespace: Record<string, { total: number; missing: number }>;
  /** Term base work left for the language, or null when no term base was given. */
  termbase: TermbaseProgress | null;
}
export const STYLE_TODO: string;
export const REQUIRED_LANGUAGES: string[];
export function releaseBlockers(report: LanguageStatus[]): LanguageStatus[];
export function termbaseProgress(termbase: TermbaseLike, lang: string): TermbaseProgress;
export function statusReport(catalogs: Catalog[], termbase?: TermbaseLike | null): LanguageStatus[];
export function missingTree(catalogs: Catalog[], lang: string, ns?: string): Record<string, unknown>;
export function formatStatus(report: LanguageStatus[], onlyLang?: string): string;
export function main(argv?: string[], log?: (line: string) => void, dir?: string): number;
