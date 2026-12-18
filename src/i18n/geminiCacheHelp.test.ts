import { describe, expect, it } from "vitest";
import en from "./locales/en/settings-context.json";
import de from "./locales/de/settings-context.json";
import es from "./locales/es/settings-context.json";
import fr from "./locales/fr/settings-context.json";
import ja from "./locales/ja/settings-context.json";
import ptBR from "./locales/pt-BR/settings-context.json";
import ru from "./locales/ru/settings-context.json";
import zhCN from "./locales/zh-CN/settings-context.json";

// Gemini refuses tools next to a context cache, so an answer with web search on does not use the cache: the help
// must not promise the cache for every answer.
const WEB_SEARCH: Record<string, RegExp> = {
  en: /web search/i,
  de: /websuche/i,
  es: /búsqueda web/i,
  fr: /recherche web/i,
  ja: /ウェブ検索/,
  "pt-BR": /pesquisa na web/i,
  ru: /веб-поиск/i,
  "zh-CN": /网页搜索|联网搜索/,
};
const catalogs = { en, de, es, fr, ja, "pt-BR": ptBR, ru, "zh-CN": zhCN } as unknown as Record<string, any>;

describe("the Gemini Context Cache's help", () => {
  for (const [locale, cat] of Object.entries(catalogs)) {
    it(`${locale} says an answer with web search on does not use the cache`, () => {
      const texts = [cat.strategy.geminiCache.description, cat.gemini.description, cat.gemini.create.description];
      for (const text of texts) expect(text, `${locale}: ${text}`).toMatch(WEB_SEARCH[locale]);
    });
  }
});
