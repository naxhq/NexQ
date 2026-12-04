// @ts-ignore node typings are not part of the app's tsconfig
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { stripComments, walk } from "../../scripts/i18n-check.mjs";

/**
 * A word that goes into a sentence ({{noun}}, {{what}}...) is part of the sentence's grammar, so it has to come
 * from the catalog: an English literal (or a lowercased translated word) in that spot shows up as
 * "Pesquisar notes" or "撤销 delete" in another language. This test fails on that shape of call.
 */
const WORD_PARAM = /\b(noun|what|thing)\s*:\s*(?:(["'`])([^"'`$]*[A-Za-z][^"'`$]*)\2|[^,}\n]*\.toLowerCase\()/g;
const JSX_NOUN = /\bnoun=(["'])([^"']*[A-Za-z][^"']*)\1/g;
const T_CALL_OPTIONS = /\bt\(\s*(["'`])[^"'`]*\1\s*,\s*\{([^{}]*)\}/g;

/** Finds `<PanelList noun="notes" />` and, inside a t("key", { ... }) call, `what: "delete"` or `what: x.toLowerCase()`. */
export function findEnglishWordParams(source: string): string[] {
  const hits: string[] = [];
  const text = stripComments(source);
  for (const m of text.matchAll(JSX_NOUN)) hits.push(`noun = "${m[2]}"`);
  for (const call of text.matchAll(T_CALL_OPTIONS)) {
    for (const m of call[2].matchAll(WORD_PARAM)) hits.push(m[3] !== undefined ? `${m[1]} = "${m[3]}"` : `${m[1]} = x.toLowerCase()`);
  }
  return hits;
}

describe("words passed into translated sentences", () => {
  it("are never English literals in the code", () => {
    const found: string[] = [];
    for (const file of walk()) {
      for (const hit of findEnglishWordParams(readFileSync(file, "utf8"))) found.push(`${file}: ${hit}`);
    }
    expect(found).toEqual([]);
  }, 30000);

  it("sees the shapes it is meant to catch", () => {
    expect(findEnglishWordParams('<PanelList noun="notes" />')).toEqual(['noun = "notes"']);
    expect(findEnglishWordParams('t("undo.other", { what: "delete" })')).toEqual(['what = "delete"']);
    expect(findEnglishWordParams('t("notes.undo", { what: label.toLowerCase() })')).toEqual(["what = x.toLowerCase()"]);
    expect(findEnglishWordParams('<PanelList noun={t("section.noun")} />')).toEqual([]);
    expect(findEnglishWordParams('t("x", { noun: t("section.noun") })')).toEqual([]);
    expect(findEnglishWordParams("t(\"x\", { what: `${a}` })")).toEqual([]);
  });
});
