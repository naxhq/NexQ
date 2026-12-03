import type { Catalog } from "./i18n-check.mjs";
export interface LanguageStatus {
  lang: string;
  name: string;
  preview: boolean;
  total: number;
  done: number;
  percent: number;
  byNamespace: Record<string, { total: number; missing: number }>;
}
export function statusReport(catalogs: Catalog[]): LanguageStatus[];
export function missingTree(catalogs: Catalog[], lang: string, ns?: string): Record<string, unknown>;
export function formatStatus(report: LanguageStatus[], onlyLang?: string): string;
export function main(argv?: string[], log?: (line: string) => void, dir?: string): number;
