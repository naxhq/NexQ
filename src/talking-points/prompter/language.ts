import i18n from "../../i18n";

/**
 * Which language the user speaks, and how far the local matching can be trusted in
 * it. Said plainly in the settings and the panel: nothing for English and French,
 * a caution for the languages the matcher handles less well.
 */
export type NoteLang = "en" | "fr" | "es" | "pt" | "de" | "ar" | "ja" | "zh" | "ko" | "other";

/** The language's name as it reads inside a sentence, in the current language. */
export function languageName(lang: NoteLang): string {
  switch (lang) {
    case "en":
      return i18n.t("talkingPoints:language.names.en");
    case "fr":
      return i18n.t("talkingPoints:language.names.fr");
    case "es":
      return i18n.t("talkingPoints:language.names.es");
    case "pt":
      return i18n.t("talkingPoints:language.names.pt");
    case "de":
      return i18n.t("talkingPoints:language.names.de");
    case "ar":
      return i18n.t("talkingPoints:language.names.ar");
    case "ja":
      return i18n.t("talkingPoints:language.names.ja");
    case "zh":
      return i18n.t("talkingPoints:language.names.zh");
    case "ko":
      return i18n.t("talkingPoints:language.names.ko");
    default:
      return i18n.t("talkingPoints:language.names.other");
  }
}

const STOP: Partial<Record<NoteLang, string[]>> = {
  en: ["the", "and", "of", "to", "is", "that", "with", "for", "we", "you"],
  fr: ["le", "la", "les", "des", "est", "et", "un", "une", "pour", "que", "nous", "vous"],
  es: ["el", "los", "las", "de", "que", "y", "en", "una", "es", "por", "con", "para", "nosotros"],
  pt: ["os", "as", "de", "que", "em", "um", "uma", "para", "com", "não", "nós", "você"],
  de: ["der", "die", "das", "und", "ist", "nicht", "ein", "eine", "mit", "wir", "sie", "für"],
};

/** The language of a speech-language setting such as "ja-JP" or "fr"; null for auto or unknown. */
export function languageFromCode(code: string | null | undefined): NoteLang | null {
  const c = (code ?? "").trim().toLowerCase();
  if (!c || c === "auto") return null;
  const p = c.split(/[-_]/)[0];
  if (p === "en" || p === "fr" || p === "es" || p === "pt" || p === "de" || p === "ar" || p === "ja" || p === "ko") return p;
  if (p === "zh" || p === "yue" || p === "cmn") return "zh";
  return "other";
}

/** From the script (Japanese kana, Hangul, Han, Arabic) and, for Latin text, common words. */
export function detectLanguage(text: string): NoteLang | null {
  const sample = text.slice(0, 4000);
  if (/[぀-ヿ]/.test(sample)) return "ja";
  if (/[가-힯]/.test(sample)) return "ko";
  if (/[一-鿿]/.test(sample)) return "zh";
  if (/[؀-ۿ]/.test(sample)) return "ar";
  const words = sample.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (words.length < 6) return null;
  let best: NoteLang | null = null;
  let bestN = 2; // at least three hits
  for (const [lang, list] of Object.entries(STOP) as Array<[NoteLang, string[]]>) {
    const set = new Set(list);
    const n = words.reduce((k, w) => k + (set.has(w) ? 1 : 0), 0);
    if (n > bestN) {
      best = lang;
      bestN = n;
    }
  }
  return best;
}

/** The meeting language of the You side wins; a note's own script and words are the fallback. */
export function resolveLanguage(code: string | null | undefined, noteText: string): NoteLang | null {
  return languageFromCode(code) ?? detectLanguage(noteText);
}

/** One plain sentence, or null when nothing needs saying. */
export function languageNote(lang: NoteLang | null): string | null {
  if (!lang || lang === "en" || lang === "fr" || lang === "other") return null;
  const name = languageName(lang);
  if (lang === "ja" || lang === "zh" || lang === "ko") return i18n.t("talkingPoints:language.rephrased", { name });
  return i18n.t("talkingPoints:language.missed", { name });
}
