import { describe, expect, it } from "vitest";

/**
 * Text that is cut with an ellipsis must show its full text on hover, and only when it is cut. That is
 * what `TruncatedText` (src/ui/TruncatedText.tsx) does, so a screen never writes `truncate`, `line-clamp-N`
 * or `text-ellipsis` itself: it uses the component. This guard fails on a new one.
 *
 * The same goes for a stylesheet: `text-overflow: ellipsis` and `-webkit-line-clamp` cut text without a tip, so
 * a rule in the app's own CSS never uses them; the text is drawn by `TruncatedText` instead.
 *
 * A line may stay when the box is not text a person reads as a label (an input scrolls its value) or the
 * full text is in view next to it. Each exception below names the line and says why.
 */
const CUT = /\btruncate\b|\bline-clamp-\d\b|\btext-ellipsis\b|text-overflow:\s*ellipsis|-webkit-line-clamp/;

const ALLOWED: Array<{ file: string; contains: string; why: string }> = [
  { file: "ui/TruncatedText.tsx", contains: "truncate", why: "the component itself" },
  { file: "meeting-prompt/MeetingPrompt.tsx", contains: "placeholder:font-medium", why: "a text input: its value scrolls and is edited in place" },
  { file: "sources/NotesFolderCard.tsx", contains: "bg-transparent text-sm font-medium", why: "a text input: its value scrolls and is edited in place" },
  { file: "workspace/chat/Composer.tsx", contains: "[&_p]:truncate", why: "short panes show one line of fixed notes; the same notes show in full whenever there is room" },
  { file: "talking-points/talkingPoints.css", contains: ".tp-preview p", why: "an aria-hidden sample of a text style: made-up words, and the style's name and description show in full beside it" },
];

// Every source file of the app as text: components and stylesheets (the test files themselves are left out).
const modules = import.meta.glob(["../**/*.tsx", "../**/*.css", "!../**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("trimmed text shows its full text on hover", () => {
  const found: Array<{ file: string; line: number; text: string }> = [];
  for (const [key, source] of Object.entries(modules)) {
    // Keys are relative to this folder: "./X.tsx" is in ui/, "../y/X.tsx" is in src/y/.
    const file = key.startsWith("./") ? `ui/${key.slice(2)}` : key.replace(/^\.\.\//, "");
    source.split(/\r?\n/).forEach((text: string, i: number) => {
      if (CUT.test(text)) found.push({ file, line: i + 1, text });
    });
  }

  it("reads the sources", () => {
    expect(Object.keys(modules).length).toBeGreaterThan(200);
  });

  it("reads the stylesheets too", () => {
    expect(Object.keys(modules).filter((k) => k.endsWith(".css")).length).toBeGreaterThan(2);
  });

  it("recognises a cut written in a stylesheet", () => {
    expect(CUT.test(".x { overflow: hidden; text-overflow: ellipsis; }")).toBe(true);
    expect(CUT.test(".x { display: -webkit-box; -webkit-line-clamp: 2; }")).toBe(true);
    expect(CUT.test(".x { text-overflow: clip; }")).toBe(false);
  });

  it("has no truncate, line-clamp or text-ellipsis outside TruncatedText, except the listed lines", () => {
    const loose = found.filter((f) => !ALLOWED.some((a) => a.file === f.file && f.text.includes(a.contains)));
    expect(loose.map((f) => `${f.file}:${f.line}  ${f.text.trim().slice(0, 120)}`)).toEqual([]);
  });

  it("lists no exception that is gone", () => {
    const stale = ALLOWED.filter((a) => !found.some((f) => f.file === a.file && f.text.includes(a.contains)));
    expect(stale.map((a) => `${a.file}: ${a.contains}`)).toEqual([]);
  });

  it("gives every exception a reason", () => {
    expect(ALLOWED.filter((a) => a.why.trim().length < 12)).toEqual([]);
  });
});
