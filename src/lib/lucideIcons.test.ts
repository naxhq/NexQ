import { describe, expect, it } from "vitest";
import * as lucide from "lucide-react";

// Every icon the app imports from lucide-react must exist in the installed version.
// A renamed or removed icon (lucide 1.x dropped brand icons such as Github) otherwise
// compiles under a loose bundler and renders as `undefined`, which crashes React.
const sources = import.meta.glob<string>(["/src/**/*.ts", "/src/**/*.tsx", "!/src/**/*.test.*"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const IMPORT_RE = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']lucide-react["']/g;

function usedIcons(): Map<string, string[]> {
  const used = new Map<string, string[]>();
  for (const [file, text] of Object.entries(sources)) {
    for (const match of text.matchAll(IMPORT_RE)) {
      if (/^import\s+type\b/.test(match[0])) continue;
      for (const raw of match[1].split(",")) {
        const spec = raw.trim();
        if (!spec || spec.startsWith("type ")) continue;
        const name = spec.split(/\s+as\s+/)[0].trim();
        if (/^Lucide[A-Z]/.test(name) && !(name in lucide)) continue; // LucideIcon / LucideProps types
        used.set(name, [...(used.get(name) ?? []), file]);
      }
    }
  }
  return used;
}

describe("lucide-react icons", () => {
  it("finds the icons the app uses", () => {
    expect(usedIcons().size).toBeGreaterThan(50);
  });

  it("resolves every imported icon to a component", () => {
    const missing: string[] = [];
    for (const [name, files] of usedIcons()) {
      const icon = (lucide as Record<string, unknown>)[name];
      if (icon === undefined || icon === null) missing.push(`${name} (${files[0]})`);
    }
    expect(missing).toEqual([]);
  });
});
