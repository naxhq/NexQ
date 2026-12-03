// No `title=` tooltips anywhere in the app's screens: use Tooltip or HelpTip (drawn in the window,
// so hide-from-screen-share covers them). Strict: one hit anywhere under src fails the build.

import { describe, expect, it } from "vitest";
import { findTitleAttributes } from "./titleAttr";

const SOURCES = import.meta.glob(["/src/**/*.tsx", "!/src/**/*.test.tsx"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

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

  it("has none in any folder of src", () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(100); // the glob really found the app
    const left = Object.entries(SOURCES).flatMap(([file, text]) =>
      findTitleAttributes(text).map((hit) => `${file.slice(5)}:${hit.line} <${hit.tag}>`),
    );
    expect(left).toEqual([]);
  });
});
