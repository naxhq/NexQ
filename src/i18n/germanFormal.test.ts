import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The German screens address the person as "Sie" everywhere. A text written with "du", "dein" or "von dir"
// reads as a different voice in the middle of a sentence, so none may slip in.
const DIR = join(__dirname, "locales", "de");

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
    for (const file of readdirSync(DIR).filter((f) => f.endsWith(".json"))) {
      const found: Array<[string, string]> = [];
      strings(JSON.parse(readFileSync(join(DIR, file), "utf8")), "", found);
      for (const [key, text] of found) {
        if (INFORMAL.test(text.replace(/\{\{[^}]*\}\}/g, ""))) hits.push(`${file}: ${key}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
