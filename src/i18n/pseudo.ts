// Pseudo-locale en-XA: English with accents and 40% more length. It shows strings that were
// never moved into a catalog (they stay plain) and layouts that cannot grow (they clip).

export const PSEUDO_LOCALE = "en-XA";

const ACCENTS: Record<string, string> = {
  a: "á", b: "ƀ", c: "ç", d: "ð", e: "é", f: "ƒ", g: "ĝ", h: "ĥ", i: "í", j: "ĵ", k: "ķ", l: "ļ", m: "ɱ",
  n: "ñ", o: "ö", p: "þ", q: "ǫ", r: "ŕ", s: "š", t: "ţ", u: "û", v: "ṽ", w: "ŵ", x: "ẋ", y: "ý", z: "ž",
  A: "Á", B: "Ɓ", C: "Ç", D: "Ð", E: "É", F: "Ƒ", G: "Ĝ", H: "Ĥ", I: "Í", J: "Ĵ", K: "Ķ", L: "Ļ", M: "Ṁ",
  N: "Ñ", O: "Ö", P: "Þ", Q: "Ǫ", R: "Ŕ", S: "Š", T: "Ţ", U: "Û", V: "Ṽ", W: "Ŵ", X: "Ẋ", Y: "Ý", Z: "Ž",
};

// Parts that must come through untouched: {{placeholders}}, <0>tags</0>, $t(nested) and &entities;.
const KEEP = /(\{\{[^}]*\}\}|<\/?[^<>]+>|\$t\([^)]*\)|&[a-z]+;)/g;

/** English text as the pseudo-locale shows it. Placeholders and tags are kept as they are. */
export function pseudoize(text: string): string {
  if (!text) return text;
  const parts = text.split(KEEP);
  const body = parts
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/[A-Za-z]/g, (c) => ACCENTS[c] ?? c)))
    .join("");
  // Length of the text people read: the parts between placeholders and tags.
  const visible = parts.reduce((n, part, i) => (i % 2 === 1 ? n : n + part.length), 0);
  // A zero-width space every 6 tildes lets the padding wrap like words do; one unbreakable run would
  // overflow a narrow box that real (longer) text would simply wrap inside.
  const pad = (("~".repeat(Math.ceil(visible * 0.4)).match(/.{1,6}/g) ?? []) as string[]).join("​");
  return `[${body}${pad ? ` ${pad}` : ""}]`;
}

/** The same for a whole namespace (nested objects; plural keys keep their names). */
export function pseudoizeTree(node: unknown): unknown {
  if (typeof node === "string") return pseudoize(node);
  if (Array.isArray(node)) return node.map(pseudoizeTree);
  if (node && typeof node === "object") {
    return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, pseudoizeTree(v)]));
  }
  return node;
}
