import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Text that is cut with an ellipsis must show its full text on hover, and only when it is cut. That is
 * what `TruncatedText` (src/ui/TruncatedText.tsx) does, so a screen never writes `truncate`, `line-clamp-N`
 * or `text-ellipsis` itself: it uses the component. This guard fails on a new one.
 *
 * A line may stay when the full text is already in view next to it or the box is not text a person reads
 * as a label (an input scrolls its value). Each exception below names the line and says why.
 */
const SRC = path.resolve(import.meta.dirname, "..");
const CUT = /\btruncate\b|\bline-clamp-\d\b|\btext-ellipsis\b/;

const ALLOWED: Array<{ file: string; contains: string; why: string }> = [
  { file: "ui/TruncatedText.tsx", contains: "truncate", why: "the component itself" },
  { file: "meeting-prompt/MeetingPrompt.tsx", contains: "placeholder:font-medium", why: "a text input: its value scrolls and is edited in place" },
  { file: "sources/NotesFolderCard.tsx", contains: "bg-transparent text-sm font-medium", why: "a text input: its value scrolls and is edited in place" },
  { file: "workspace/chat/Composer.tsx", contains: "[&_p]:truncate", why: "short panes show one line of fixed notes; the same notes show in full whenever there is room" },
];

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (full.endsWith(".tsx") && !/\.test\.tsx$/.test(full)) out.push(full);
  }
  return out;
}

describe("trimmed text shows its full text on hover", () => {
  const found: Array<{ file: string; line: number; text: string }> = [];
  for (const full of sourceFiles(SRC)) {
    const file = path.relative(SRC, full).replace(/\\/g, "/");
    readFileSync(full, "utf8")
      .split(/\r?\n/)
      .forEach((text, i) => {
        if (CUT.test(text)) found.push({ file, line: i + 1, text });
      });
  }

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
