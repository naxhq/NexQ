// Test support: which i18n namespaces does a screen's code need? Walks the static imports of an
// entry file (a lazy loader's module) and collects every namespace the code names, either with
// useT("ns") / useT(["a", "b"]) or with a "ns:key" string (i18n.t("ns:key"), t("ns:key")).
// Dynamic imports (lazy children, import.meta.glob) are followed too, because the screen that
// loads them has to have their text ready as well. It reads the source text with simple patterns
// on purpose: it only has to be right about this codebase's conventions, and a test fails if a
// new pattern slips past it (see namespaceLoading.test.ts).
// @ts-ignore node typings are not part of the app's tsconfig
import fs from "node:fs";
// @ts-ignore node typings are not part of the app's tsconfig
import path from "node:path";
import { NAMESPACES } from "../i18n/namespaces";

const SRC = path.resolve("src");

function resolveSpecifier(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

function stripComments(text: string): string {
  // Strings are matched first so "a/**/b" or "https://x" inside one is not mistaken for a comment.
  return text.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (_all, str: string | undefined) => str ?? "",
  );
}

function listFiles(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listFiles(p, out);
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.|\.d\.ts$/.test(e.name)) out.push(p);
  }
  return out;
}

/** Files matched by an `import.meta.glob("../memory/**\/MemorySection.tsx")` style pattern (only the two forms the app uses). */
function globFiles(from: string, pattern: string): string[] {
  const abs = path.resolve(path.dirname(from), pattern).replace(/\\/g, "/");
  if (!abs.includes("*") || !abs.startsWith(SRC.replace(/\\/g, "/"))) return [];
  const re = new RegExp(
    "^" +
      abs.replace(/\*\*\/|\*|[.+^${}()|[\]]/g, (token: string) => {
        if (token === "**/") return "(?:.*/)?";
        if (token === "*") return "[^/]*";
        return `\\${token}`;
      }) +
      "$",
  );
  return listFiles(SRC).filter((f) => re.test(f.replace(/\\/g, "/")));
}

export interface NamespaceUse {
  /** namespace -> files (relative to src) that name it */
  byNamespace: Map<string, Set<string>>;
  files: number;
}

const KNOWN = new Set<string>(NAMESPACES);

export function namespacesNeededBy(entry: string, opts: { followDynamic?: boolean } = {}): NamespaceUse {
  const followDynamic = opts.followDynamic ?? true;
  const seen = new Set<string>();
  const byNamespace = new Map<string, Set<string>>();
  const queue = [path.join(SRC, entry)];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = stripComments(fs.readFileSync(file, "utf8"));
    const rel = path.relative(SRC, file).replace(/\\/g, "/");
    const add = (ns: string) => {
      if (!KNOWN.has(ns)) return;
      if (!byNamespace.has(ns)) byNamespace.set(ns, new Set());
      byNamespace.get(ns)!.add(rel);
    };
    for (const m of text.matchAll(/\buseT\(\s*(\[[^\]]*\]|"[^"]*"|'[^']*')?\s*\)/g)) {
      if (!m[1]) add("common");
      else for (const s of m[1].matchAll(/["']([^"']+)["']/g)) add(s[1]);
    }
    for (const m of text.matchAll(/["'`]([A-Za-z][\w-]*):[A-Za-z]/g)) add(m[1]);
    // i18n.t(key, { ns: "x" }) and getFixedT(lang, "x") outside components.
    for (const m of text.matchAll(/\bns:\s*["']([\w-]+)["']/g)) add(m[1]);
    for (const m of text.matchAll(/\bgetFixedT\(\s*[^,()]+,\s*["']([\w-]+)["']/g)) add(m[1]);
    const specs: string[] = [];
    for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*["']([^"']+)["']/g)) specs.push(m[1]);
    for (const m of text.matchAll(/(?:^|\n)\s*import\s*["']([^"']+)["']/g)) specs.push(m[1]);
    if (followDynamic) {
      // `import("x")` as a value; `import("x").Type` is a type position and loads nothing.
      for (const m of text.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)(?!\s*\.)/g)) specs.push(m[1]);
      for (const m of text.matchAll(/import\.meta\.glob(?:<[^(]*>)?\(\s*["']([^"']+)["']/g)) {
        for (const g of globFiles(file, m[1])) queue.push(g);
      }
    }
    for (const spec of specs) {
      const r = resolveSpecifier(file, spec);
      if (r && !/\.json$/.test(r)) queue.push(r);
    }
  }
  return { byNamespace, files: seen.size };
}
