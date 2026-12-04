// A backend message that points at a settings tab ("Settings, STT Providers") must use the name that tab
// has on screen in each language, not a new wording. The English text names the tab as the English UI
// does; every translation must contain the label its own settings.json gives that tab.
import { describe, expect, it } from "vitest";

const backend = import.meta.glob("./locales/*/backend.json", { eager: true, import: "default" }) as Record<string, Record<string, unknown>>;
const settings = import.meta.glob("./locales/*/settings.json", { eager: true, import: "default" }) as Record<string, { nav: { tabs: Record<string, string> } }>;

const languageOf = (path: string): string => path.split("/")[2];
const byLanguage = <T>(files: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(files).map(([p, v]) => [languageOf(p), v]));
const backendOf = byLanguage(backend);
const tabsOf = (lang: string): Record<string, string> => byLanguage(settings)[lang].nav.tabs;

function flatten(o: Record<string, unknown>, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === "object") Object.assign(out, flatten(v as Record<string, unknown>, `${prefix}${k}.`));
    else out[`${prefix}${k}`] = String(v);
  }
  return out;
}

const languages = Object.keys(backendOf).filter((l) => l !== "en" && !l.startsWith("en-"));

describe("backend messages that name a settings tab", () => {
  const english = flatten(backendOf.en);
  const enTabs = tabsOf("en");
  // Tabs the messages point at: the tab label the English text names after "Settings, " (Audio & Devices anywhere).
  const pointers: Array<{ key: string; tab: string }> = [];
  for (const [key, text] of Object.entries(english)) {
    for (const [tab, label] of Object.entries(enTabs)) {
      if (text.includes(`Settings, ${label}`) || (tab === "meeting_audio" && text.includes(label))) pointers.push({ key, tab });
    }
  }

  it("has the pointers this test is about", () => {
    expect(pointers.length).toBeGreaterThan(20);
    expect(new Set(pointers.map((p) => p.tab))).toEqual(new Set(["llm", "stt", "translation", "meeting_audio", "general"]));
  });

  for (const lang of languages) {
    it(`${lang} names those tabs as its own Settings screen does`, () => {
      const text = flatten(backendOf[lang]);
      const tabs = tabsOf(lang);
      const wrong = pointers
        .filter(({ key, tab }) => text[key] !== undefined && !text[key].includes(tabs[tab]))
        .map((p) => `${p.key} should name "${tabs[p.tab]}"`);
      expect(wrong).toEqual([]);
    });
  }
});

// The button the "file it" messages name is the one the chip shows when a meeting is filed nowhere: in each
// language the text is `{{place}}`, which the window fills from this key (`UserError::place`).
describe("the button named in the workspace messages", () => {
  const workspaceFiles = import.meta.glob("./locales/*/workspace.json", { eager: true, import: "default" }) as Record<string, { chip: { noWorkspace: string } }>;
  it("has a visible label in every language", () => {
    for (const [path, file] of Object.entries(workspaceFiles)) {
      expect(file.chip.noWorkspace, languageOf(path)).toBeTruthy();
    }
  });
});
