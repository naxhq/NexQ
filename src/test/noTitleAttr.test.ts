// No `title=` tooltips in the app's screens: use Tooltip or HelpTip (drawn in the window).
// REPORT MODE for now: this prints the count per folder and fails only when
//   NEXQ_STRICT_TITLE=1 npm test
// W6 flips it to strict once every folder is clean (see the 3.4.0 plan).

import { describe, expect, it } from "vitest";
import { findTitleAttributes } from "./titleAttr";

const FOLDERS = ["settings", "overlay", "components", "launcher", "workspace"];
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const STRICT = env?.NEXQ_STRICT_TITLE === "1";

const SOURCES = import.meta.glob(
  ["/src/{settings,overlay,components,launcher,workspace}/**/*.tsx", "!/src/**/*.test.tsx"],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

describe("title attributes", () => {
  it("finds them on plain elements only", () => {
    const src = [
      '<button title="Go">x</button>',
      '<Dialog title="Hello">x</Dialog>',
      '<div className={cn("a", { b: x })} title={`n ${n}`}>',
      "<span>{a < b ? 1 : 2}</span>",
      "<svg><title>Icon</title></svg>",
    ].join("\n");
    expect(findTitleAttributes(src)).toEqual([
      { line: 1, tag: "button" },
      { line: 3, tag: "div" },
    ]);
  });

  it(STRICT ? "has none in settings, overlay, components, launcher and workspace" : "reports how many are left (report mode)", () => {
    const perFolder: Record<string, string[]> = Object.fromEntries(FOLDERS.map((f) => [f, []]));
    for (const [file, text] of Object.entries(SOURCES)) {
      const folder = file.split("/")[2];
      for (const hit of findTitleAttributes(text)) perFolder[folder].push(`${file.slice(5)}:${hit.line} <${hit.tag}>`);
    }
    const total = Object.values(perFolder).reduce((n, list) => n + list.length, 0);
    console.info(`title= attributes left: ${total} (${FOLDERS.map((f) => `${f} ${perFolder[f].length}`).join(", ")})`);
    if (STRICT) expect(Object.values(perFolder).flat()).toEqual([]);
    else expect(total).toBeGreaterThanOrEqual(0);
  });

  // Phase 1 of localization cleaned every folder except settings: these stay at zero.
  it("has none outside settings (overlay, components, launcher, workspace and the feature folders)", () => {
    const clean = import.meta.glob(
      [
        "/src/{overlay,components,launcher,workspace,live-notes,live-brief,talking-points,calllog,context,memory,voiceprint,meeting-prompt,models}/**/*.tsx",
        "!/src/**/*.test.tsx",
      ],
      { query: "?raw", import: "default", eager: true },
    ) as Record<string, string>;
    const left = Object.entries(clean).flatMap(([file, text]) =>
      findTitleAttributes(text).map((hit) => `${file.slice(5)}:${hit.line} <${hit.tag}>`),
    );
    expect(left).toEqual([]);
  });
});
