import { describe, expect, it } from "vitest";
import raw from "./termbase.json?raw";
import { SOURCE_LANGUAGE } from "./languages";

// The term base (src/i18n/termbase.json) is the one list translators and reviewers use to keep
// product words the same everywhere. These tests keep the file well formed. See docs/translation.md.

interface Term {
  id: string;
  en: string;
  pos: string;
  meaning: string;
  tr: Record<string, string>;
  note?: string;
  /** Languages whose wording is still the English placeholder i18n:new put there. */
  todo?: string[];
}

interface Termbase {
  version: number;
  languages: string[];
  decisions: { youThem: Record<string, string> };
  doNotTranslate: {
    brands: string[];
    acronyms: string[];
    keyNames: string[];
    placeholders: { rule: string; examples: string[] };
  };
  style: Record<string, Record<string, string> | string[]>;
  terms: Term[];
}

const termbase = JSON.parse(raw) as Termbase;
// The languages are the folders of src/i18n/locales (each has a language.json), the same list the app
// uses. Adding a language adds a column here: run npm run i18n:new, which adds it to the term base too.
const languageFiles = import.meta.glob("./locales/*/language.json", { eager: true, import: "default" }) as Record<
  string,
  { code: string; name: string }
>;
const SHIPPED = Object.values(languageFiles).filter((l) => l.code !== SOURCE_LANGUAGE);
const LANGS = SHIPPED.map((l) => l.code);
const KEEP = "keep";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// \b does not work next to every symbol, so use look-arounds on letters and digits.
const wordRegex = (word: string, flags = "") =>
  new RegExp(`(?<![A-Za-z0-9])${escape(word)}(?![A-Za-z0-9])`, flags);
const placeholdersOf = (s: string) => (s.match(/\{\{[^}]+\}\}|<\/?[a-z]+>/g) ?? []).sort();

describe("termbase.json", () => {
  it("parses and lists exactly the shipped non-English languages (the language.json folders)", () => {
    expect(termbase.version).toBe(1);
    expect([...termbase.languages].sort()).toEqual([...LANGS].sort());
    expect(termbase.terms.length).toBeGreaterThanOrEqual(100);
  });

  it("has unique ids and a complete entry for every term", () => {
    const ids = termbase.terms.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of termbase.terms) {
      expect(t.id, "id").toMatch(/^[a-z][a-z0-9_]*$/);
      expect(t.en.trim(), `${t.id}.en`).not.toBe("");
      expect(t.meaning.trim(), `${t.id}.meaning`).not.toBe("");
      expect(t.pos.trim(), `${t.id}.pos`).not.toBe("");
    }
  });

  it("gives every term a translation in every shipped language (one per language.json), and no other language", () => {
    for (const t of termbase.terms) {
      expect(Object.keys(t.tr).sort(), t.id).toEqual([...LANGS].sort());
      for (const lang of LANGS) {
        const v = t.tr[lang];
        expect(typeof v, `${t.id}.${lang}`).toBe("string");
        expect(v.trim(), `${t.id}.${lang}`).not.toBe("");
        expect(v, `${t.id}.${lang} has stray spaces`).toBe(v.trim());
      }
    }
  });

  it("spells keep in lower case and nothing else like it", () => {
    for (const t of termbase.terms) {
      for (const lang of LANGS) {
        const v = t.tr[lang];
        if (v.toLowerCase() === KEEP) expect(v, `${t.id}.${lang}`).toBe(KEEP);
      }
    }
  });

  it("keeps placeholders and tags exactly as in English", () => {
    for (const t of termbase.terms) {
      for (const lang of LANGS) {
        const v = t.tr[lang];
        if (v === KEEP) continue;
        expect(placeholdersOf(v), `${t.id}.${lang}`).toEqual(placeholdersOf(t.en));
      }
    }
  });

  it("marks only real languages as todo", () => {
    for (const t of termbase.terms) {
      for (const lang of t.todo ?? []) expect(LANGS, `${t.id} todo`).toContain(lang);
      expect(new Set(t.todo ?? []).size, `${t.id} todo repeats a language`).toBe((t.todo ?? []).length);
    }
  });

  it("uses no em or en dashes anywhere", () => {
    expect(raw).not.toMatch(/[–—]/);
  });

  describe("do-not-translate list", () => {
    const dnt = termbase.doNotTranslate;
    const names = [...dnt.brands, ...dnt.acronyms, ...dnt.keyNames];

    it("is filled and has no duplicates", () => {
      expect(names).toEqual(expect.arrayContaining(["NexQ", "Deepgram", "Parakeet", "Whisper", "OpenCode", "Claude Desktop", "Claude Code", "Ollama", "ICS", "MCP"]));
      expect(new Set(names).size).toBe(names.length);
      expect(dnt.placeholders.rule.length).toBeGreaterThan(0);
    });

    it("appears unchanged in every translation of a term that contains it", () => {
      for (const t of termbase.terms) {
        for (const name of names) {
          if (!wordRegex(name).test(t.en)) continue;
          for (const lang of LANGS) {
            const v = t.tr[lang];
            if (v === KEEP) continue;
            expect(v, `${t.id}.${lang} must contain "${name}" as written`).toMatch(wordRegex(name));
          }
        }
      }
    });

    it("is never written in another case or script in a translation", () => {
      // Brands and acronyms only: key names such as Tab or Space are also ordinary words.
      const strict = [...dnt.brands, ...dnt.acronyms];
      for (const t of termbase.terms) {
        for (const lang of LANGS) {
          const v = t.tr[lang];
          if (v === KEEP) continue;
          for (const name of strict) {
            for (const m of v.matchAll(wordRegex(name, "gi"))) {
              expect(m[0], `${t.id}.${lang} writes "${m[0]}" instead of "${name}"`).toBe(name);
            }
          }
        }
      }
    });

    it("is not itself a term whose translation changes it", () => {
      for (const t of termbase.terms) {
        if (!names.includes(t.en)) continue;
        for (const lang of LANGS) expect([KEEP, t.en], `${t.id}.${lang}`).toContain(t.tr[lang]);
      }
    });
  });

  describe("style", () => {
    it("has the shared rules and a block for every language", () => {
      expect(Array.isArray(termbase.style._all)).toBe(true);
      for (const lang of LANGS) {
        const s = termbase.style[lang] as Record<string, string>;
        expect(s, lang).toBeTruthy();
        for (const key of ["name", "register", "casing", "punctuation", "length", "sides"]) {
          expect(typeof s[key], `${lang}.${key}`).toBe("string");
          expect(s[key].trim(), `${lang}.${key}`).not.toBe("");
        }
      }
    });

    it("matches the language names the picker shows", () => {
      for (const l of SHIPPED) {
        expect((termbase.style[l.code] as Record<string, string>).name).toBe(l.name);
      }
    });
  });

  describe("CJK punctuation and spacing", () => {
    const cjk = "\\u3040-\\u30ff\\u3400-\\u9fff";
    const values = (lang: string) =>
      termbase.terms.filter((t) => t.tr[lang] !== KEEP).map((t) => [t.id, t.tr[lang]] as const);

    it("uses full-width parentheses in zh-CN and ja", () => {
      for (const lang of ["zh-CN", "ja"]) {
        for (const [id, v] of values(lang)) expect(v, `${id}.${lang}`).not.toMatch(/[()]/);
      }
      expect(termbase.terms.find((t) => t.id === "stt")!.tr.ja).toBe("音声認識（STT）");
      expect(termbase.terms.find((t) => t.id === "stt")!.tr["zh-CN"]).toBe("语音转文字（STT）");
    });

    it("puts no space between Latin letters or digits and Japanese, or before （", () => {
      const spaced = new RegExp(`[A-Za-z0-9] +[${cjk}]|[${cjk}] +[A-Za-z0-9]|\\s+（`);
      for (const [id, v] of values("ja")) {
        // The Windows term タスク バー keeps its own space between two Japanese words.
        expect(v, `${id}.ja`).not.toMatch(spaced);
      }
    });

    it("keeps a space between Latin letters and Chinese, but none before （", () => {
      for (const [id, v] of values("zh-CN")) {
        expect(v, `${id}.zh-CN`).not.toMatch(/\s+（/);
        expect(v, `${id}.zh-CN`).not.toMatch(new RegExp(`[A-Za-z][${cjk}]|[${cjk}][A-Za-z]`));
      }
    });
  });

  describe("speakers, loudspeakers and AI actions", () => {
    const get = (id: string) => termbase.terms.find((t) => t.id === id)!;

    it("keeps voices and loudspeakers apart in every language", () => {
      for (const lang of LANGS) {
        expect(get("speaker").tr[lang], lang).not.toBe(get("loudspeakers").tr[lang]);
      }
    });

    it("has an entry for every built-in AI action name", () => {
      for (const id of ["action_assist", "action_say", "action_shorten", "action_followup", "recap", "action_ask"]) {
        expect(get(id), id).toBeTruthy();
      }
    });

    it("has the other-side wording for running text", () => {
      expect(get("other_side").tr.de).toBe("die andere Seite");
    });
  });

  describe("You and Them", () => {
    it("records one decision per language, and it matches the entries", () => {
      const { youThem } = termbase.decisions;
      const you = termbase.terms.find((t) => t.id === "you")!;
      const them = termbase.terms.find((t) => t.id === "them")!;
      for (const lang of LANGS) {
        expect(youThem[lang], lang).toBe(`${you.tr[lang]} / ${them.tr[lang]}`);
      }
    });

    it("avoids the polite pronouns the style guide rules out", () => {
      const you = termbase.terms.find((t) => t.id === "you")!;
      expect(you.tr["zh-CN"]).not.toContain("您");
      expect(you.tr.ja).not.toContain("あなた");
      expect(you.tr.de).not.toBe("Sie");
    });
  });
});
