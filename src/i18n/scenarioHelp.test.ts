import { describe, expect, it } from "vitest";
import enS from "./locales/en/settings.json";
import deS from "./locales/de/settings.json";
import esS from "./locales/es/settings.json";
import frS from "./locales/fr/settings.json";
import jaS from "./locales/ja/settings.json";
import ptS from "./locales/pt-BR/settings.json";
import ruS from "./locales/ru/settings.json";
import zhS from "./locales/zh-CN/settings.json";
import enC from "./locales/en/settings-context.json";
import deC from "./locales/de/settings-context.json";
import esC from "./locales/es/settings-context.json";
import frC from "./locales/fr/settings-context.json";
import jaC from "./locales/ja/settings-context.json";
import ptC from "./locales/pt-BR/settings-context.json";
import ruC from "./locales/ru/settings-context.json";
import zhC from "./locales/zh-CN/settings-context.json";

const settings = { en: enS, de: deS, es: esS, fr: frS, ja: jaS, "pt-BR": ptS, ru: ruS, "zh-CN": zhS } as unknown as Record<string, any>;
const context = { en: enC, de: deC, es: esC, fr: frC, ja: jaC, "pt-BR": ptC, ru: ruC, "zh-CN": zhC } as unknown as Record<string, any>;

describe("the scenario help says what is true", () => {
  it("the Active Scenario is the default of the next meeting, and a running meeting keeps its own", () => {
    const help: string = settings.en.scenarios.active.help;
    expect(help).toContain("next meeting starts with this scenario");
    expect(help).toContain("a running meeting keeps its own");
  });

  it("a prompt's edit applies from the next meeting (System Prompt) and to the next summary (Summary Prompt)", () => {
    const help: string = settings.en.scenarios.prompts.editHelp;
    expect(help).not.toContain("next answer");
    expect(help).toContain("from the next meeting");
    expect(help).toContain("next summary");
  });

  it("no catalog promises to rename a custom scenario later (there is no rename)", () => {
    expect(settings.en.scenarios.form.cloneHelp).toContain("cannot be changed later");
    for (const [locale, cat] of Object.entries(settings)) {
      expect(cat.scenarios.form.cloneHelp, locale).not.toMatch(/umbenennen|cambiarlo más tarde|renommer|名前を変更|renomeá|изменить, отредактировав|重命名/);
    }
  });
});

describe("the Gemini Context Cache's help names what an answer with web search gets", () => {
  for (const [locale, cat] of Object.entries(context)) {
    it(`${locale}: the documents as plain text, 32,000 characters (6,000 for short answers)`, () => {
      const text: string = cat.gemini.description;
      expect(text, locale).toMatch(/32\D?000/);
      expect(text, locale).toMatch(/6\D?000/);
      expect(text, locale).not.toMatch(/—/);
    });
  }
});

describe("the Gemini Context Cache's help is one story for an answer with web search on", () => {
  it("says it gets the documents as plain text, what the cache would have held, not the local search", () => {
    const text: string = context.en.gemini.description;
    expect(text).toContain("what the cache would have held");
    expect(text).toContain("plain text");
    expect(text).toContain("32,000");
    expect(text).not.toContain("local search");
    expect(text).not.toContain("nothing is indexed");

    // the two short lines do not promise the cache for it
    expect(context.en.strategy.geminiCache.description).toContain("cannot use the cache");
    expect(context.en.gemini.create.description).toContain("cannot use the cache");
  });
});
