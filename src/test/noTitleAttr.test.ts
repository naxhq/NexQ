// No `title=` tooltips in the app's screens: use Tooltip or HelpTip (drawn in the window).
// REPORT MODE for now: this prints the count per folder and fails only when
//   NEXQ_STRICT_TITLE=1 npm test
// W6 flips it to strict once every folder is clean (see docs in the 3.4.0 plan).

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findTitleAttributes } from "./titleAttr";

const SRC = path.resolve(import.meta.dirname, "..");
const FOLDERS = ["settings", "overlay", "components", "launcher", "workspace"];
const STRICT = process.env.NEXQ_STRICT_TITLE === "1";

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) out.push(full);
  }
  return out;
}

describe("title attributes", () => {
  it("finds them on plain elements only", () => {
    const src = [
      '<button title="Go">x</button>',
      '<Dialog title="Hello">x</Dialog>',
      '<div className={cn("a", { b: x })} title={`n ${n}`}>',
      "<span>{a < b ? 1 : 2}</span>",
      '<svg><title>Icon</title></svg>',
    ].join("\n");
    expect(findTitleAttributes(src)).toEqual([
      { line: 1, tag: "button" },
      { line: 3, tag: "div" },
    ]);
  });

  it(STRICT ? "has none in settings, overlay, components, launcher and workspace" : "reports how many are left (report mode)", () => {
    const perFolder: Record<string, string[]> = {};
    for (const folder of FOLDERS) {
      perFolder[folder] = [];
      for (const file of sourceFiles(path.join(SRC, folder))) {
        for (const hit of findTitleAttributes(readFileSync(file, "utf8"))) {
          perFolder[folder].push(`${path.relative(SRC, file).replace(/\\/g, "/")}:${hit.line} <${hit.tag}>`);
        }
      }
    }
    const total = Object.values(perFolder).reduce((n, list) => n + list.length, 0);
    console.info(
      `title= attributes left: ${total} (${FOLDERS.map((f) => `${f} ${perFolder[f].length}`).join(", ")})`,
    );
    if (STRICT) expect(Object.values(perFolder).flat()).toEqual([]);
    else expect(total).toBeGreaterThanOrEqual(0);
  });
});
