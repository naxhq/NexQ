export function defaultNames(code: string): { name: string; englishName: string } | null;
export function scaffoldLanguage(opts: { code?: string; name?: string; englishName?: string; dir?: string; repo?: string }): {
  code: string;
  name: string;
  englishName: string;
  folder: string;
  namespaces: string[];
  termbase: boolean;
};
export function main(argv?: string[], log?: (line: string) => void): number;
