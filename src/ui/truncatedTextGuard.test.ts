import { describe, expect, it } from "vitest";

/**
 * Text that is cut with an ellipsis must show its full text on hover, and only when it is cut. That is
 * what `TruncatedText` (src/ui/TruncatedText.tsx) does, so a screen never writes `truncate`, `line-clamp-N`
 * or `text-ellipsis` itself: it uses the component. This guard fails on a new one.
 *
 * A line may stay when the box is not text a person reads as a label (an input scrolls its value) or the
 * full text is in view next to it. Each exception below names the line and says why.
 */
const CUT = /\btruncate\b|\bline-clamp-\d\b|\btext-ellipsis\b/;

const ALLOWED: Array<{ file: string; contains: string; why: string }> = [
  { file: "ui/TruncatedText.tsx", contains: "truncate", why: "the component itself" },
  { file: "meeting-prompt/MeetingPrompt.tsx", contains: "placeholder:font-medium", why: "a text input: its value scrolls and is edited in place" },
  { file: "sources/NotesFolderCard.tsx", contains: "bg-transparent text-sm font-medium", why: "a text input: its value scrolls and is edited in place" },
  { file: "voiceprint/ContextWave.tsx", contains: "min-w-0 truncate rounded-sm", why: "a short count (\"2 meetings kept out of AI\") whose hover lists the full names of the meetings" },
  { file: "workspace/chat/Composer.tsx", contains: "[&_p]:truncate", why: "short panes show one line of fixed notes; the same notes show in full whenever there is room" },
];

// Every source file of the app as text (the test files themselves are left out).
const modules = import.meta.glob(["../**/*.tsx", "!../**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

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
