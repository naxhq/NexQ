import { describe, expect, it } from "vitest";

// The German screens address the person as "Sie" everywhere. A text written with "du", "dein" or "von dir"
// reads as a different voice in the middle of a sentence, so none may slip in.
// Read through Vite, so the test needs no Node typings.
const FILES = import.meta.glob("./locales/de/*.json", { eager: true, import: "default" }) as Record<string, unknown>;

function strings(value: unknown, path: string, out: Array<[string, string]>) {
  if (typeof value === "string") out.push([path, value]);
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) strings(v, path ? `${path}.${k}` : k, out);
  }
}

// "{{dir}}" is a placeholder, so placeholders are removed before the words are looked for.
const INFORMAL = /\b(du|dir|dich|dein|deine|deinen|deinem|deiner|deines|benennst|kannst|bist)\b/i;

describe("German texts", () => {
  it("never use the informal du form", () => {
    const hits: string[] = [];
    expect(Object.keys(FILES).length).toBeGreaterThan(5);
    for (const [file, content] of Object.entries(FILES)) {
      const found: Array<[string, string]> = [];
      strings(content, "", found);
      for (const [key, text] of found) {
        if (INFORMAL.test(text.replace(/\{\{[^}]*\}\}/g, ""))) hits.push(`${file}: ${key}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
