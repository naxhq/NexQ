import { describe, expect, it } from "vitest";
import en from "./locales/en/settings-ai.json";
import de from "./locales/de/settings-ai.json";
import es from "./locales/es/settings-ai.json";
import fr from "./locales/fr/settings-ai.json";
import ja from "./locales/ja/settings-ai.json";
import ptBR from "./locales/pt-BR/settings-ai.json";
import ru from "./locales/ru/settings-ai.json";
import zhCN from "./locales/zh-CN/settings-ai.json";

// The "add my take" preset asks for a section "worded in the same language as your answer" (#306): the model chooses
// the heading, so the help must not promise a literal one.
const HEADINGS = ["My Take", "Meine Einschätzung“", "Mi opinión", "Mon avis »", "AIの見解", "Minha opinião", "Мнение ИИ", "我的看法”部分"];

const catalogs = { en, de, es, fr, ja, "pt-BR": ptBR, ru, "zh-CN": zhCN } as unknown as Record<string, Record<string, any>>;

function walk(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string") out.push(node);
  else if (node && typeof node === "object") Object.values(node).forEach((v) => walk(v, out));
  return out;
}

describe("the opinion preset's help", () => {
  for (const [locale, cat] of Object.entries(catalogs)) {
    it(`${locale} does not promise a literal heading`, () => {
      const texts = walk(cat);
      for (const heading of HEADINGS) {
        // the preset's own button label may keep its words; only the help sentences are checked
        const hits = texts.filter((t) => t.includes(heading) && /(AI|IA|KI|ИИ|AI自身|AI 自己)/.test(t) && t.length > 40);
        expect(hits, `${locale}: ${heading}`).toEqual([]);
      }
    });
  }
});
