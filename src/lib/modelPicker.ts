// Sorting and filtering of the local model list, what a live picker may offer, and the saved
// preferences for both. Pure functions: the list component only renders what they return.

import type {
  LocalSTTModelInfo,
  ModelAvailability,
  ModelIdleMinutes,
  ModelPickerPrefs,
  ModelSortKey,
  PublishedWer,
} from "./types";
import { whisperTooSlowForLive } from "./whisperLive";
import i18n, { formatNumber } from "../i18n";

export const SORT_KEYS: ModelSortKey[] = ["recommended", "accuracy", "speed", "size", "name"];

/** What the sort choice is called (words are in the "models" catalog: picker.sort.<key>). */
export const sortLabel = (key: ModelSortKey): string => i18n.t(`models:picker.sort.${key}`);

export const DEFAULT_PICKER_PREFS: ModelPickerPrefs = {
  sort: "recommended",
  language: "any",
  availability: "all",
  downloadedOnly: false,
};

/** A saved preference with every field valid; anything missing or unknown is the default. */
export function normalizePickerPrefs(saved: unknown): ModelPickerPrefs {
  const raw = (saved && typeof saved === "object" ? saved : {}) as Partial<Record<keyof ModelPickerPrefs, unknown>>;
  const sort = SORT_KEYS.find((key) => key === raw.sort) ?? DEFAULT_PICKER_PREFS.sort;
  const availability: ModelAvailability =
    raw.availability === "live" || raw.availability === "files" ? raw.availability : "all";
  const language =
    typeof raw.language === "string" && /^(any|multilingual|[a-z]{2,3})$/.test(raw.language)
      ? raw.language
      : DEFAULT_PICKER_PREFS.language;
  return { sort, availability, language, downloadedOnly: raw.downloadedOnly === true };
}

/** True when the preferences are the untouched defaults (the list shows everything, as before). */
export function isDefaultPrefs(prefs: ModelPickerPrefs): boolean {
  return (
    prefs.sort === DEFAULT_PICKER_PREFS.sort &&
    prefs.language === "any" &&
    prefs.availability === "all" &&
    !prefs.downloadedOnly
  );
}

/** The saved "free unused models after" setting: 5, 10 or 30 minutes, or 0 for never. A config from before the setting existed means 10. */
export const DEFAULT_MODEL_IDLE_MINUTES: ModelIdleMinutes = 10;
export const MODEL_IDLE_MINUTES: ModelIdleMinutes[] = [5, 10, 30, 0];

/** What an idle choice is called (words are in the "models" catalog: picker.idle.*). */
export const idleLabel = (minutes: ModelIdleMinutes): string =>
  i18n.t(`models:picker.idle.${minutes === 0 ? "never" : `minutes${minutes}`}`);

export function normalizeIdleMinutes(saved: unknown): ModelIdleMinutes {
  return saved === 0 || saved === 5 || saved === 10 || saved === 30 ? saved : DEFAULT_MODEL_IDLE_MINUTES;
}

// -- what a model can do --

/** Streams text while the person talks. Models without details (older entries) count as live. */
export function isLive(model: LocalSTTModelInfo): boolean {
  return model.info?.live ?? true;
}

/** Languages of a model, or null when they are not known (a model the user added). */
export function knownLanguages(model: LocalSTTModelInfo): string[] | null {
  if (!model.info) return null;
  if (model.info.languages_known === false) return null;
  // An empty list is the English-only models; a model without details says nothing.
  return model.info.languages.length === 0 ? ["en"] : model.info.languages;
}

export function isMultilingual(model: LocalSTTModelInfo): boolean {
  const languages = knownLanguages(model);
  return languages !== null && languages.length > 1;
}

export function supportsLanguage(model: LocalSTTModelInfo, language: string): boolean {
  if (language === "any") return true;
  const languages = knownLanguages(model);
  if (language === "multilingual") return isMultilingual(model);
  return languages !== null && languages.includes(language);
}

/**
 * Whether the model keeps up with a live meeting on a typical PC: it streams, and (for
 * whisper.cpp, which decodes on the CPU) it is small enough. A model that does not is "Files
 * only" in the lists; one that cannot stream at all is also disabled in a live picker
 * (`liveDisabledReason`), while a slow whisper model stays selectable.
 */
export function keepsUpLive(model: LocalSTTModelInfo): boolean {
  return isLive(model) && !(model.engine === "whisper_cpp" && whisperTooSlowForLive(model.id));
}

/** The reason a live picker cannot offer the model, or null when it can. */
export function liveDisabledReason(model: LocalSTTModelInfo): string | null {
  return isLive(model) ? null : i18n.t("models:picker.filesOnlyReason");
}

// -- published accuracy --

/** The number the Accuracy sort uses: the lowest published error rate on a "clean" dataset, else the lowest of any. */
export function headlineWer(model: LocalSTTModelInfo): number | null {
  const all: PublishedWer[] = model.info?.benchmarks ?? [];
  if (all.length === 0) return null;
  const clean = all.filter((b) => /clean/i.test(b.dataset));
  const pool = clean.length > 0 ? clean : all;
  return Math.min(...pool.map((b) => b.percent));
}

// -- sorting --

/** Live models first, then accuracy twice as heavy as speed; models without ratings last. */
function recommendedScore(model: LocalSTTModelInfo): number {
  return (keepsUpLive(model) ? 100 : 0) + model.accuracy_rating * 2 + model.speed_rating;
}

const byName = (a: LocalSTTModelInfo, b: LocalSTTModelInfo) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });

/** A new list in the order asked for; ties keep the order the list came in. */
export function sortModels(models: LocalSTTModelInfo[], sort: ModelSortKey): LocalSTTModelInfo[] {
  const indexed = models.map((model, index) => ({ model, index }));
  const compare = (a: LocalSTTModelInfo, b: LocalSTTModelInfo): number => {
    switch (sort) {
      case "recommended":
        return recommendedScore(b) - recommendedScore(a);
      case "accuracy": {
        if (b.accuracy_rating !== a.accuracy_rating) return b.accuracy_rating - a.accuracy_rating;
        const wa = headlineWer(a);
        const wb = headlineWer(b);
        if (wa !== null && wb !== null && wa !== wb) return wa - wb;
        if ((wa === null) !== (wb === null)) return wa === null ? 1 : -1;
        return 0;
      }
      case "speed": {
        if (b.speed_rating !== a.speed_rating) return b.speed_rating - a.speed_rating;
        return (a.info?.ram_mb ?? Infinity) - (b.info?.ram_mb ?? Infinity) || 0;
      }
      case "size":
        return a.size_bytes - b.size_bytes;
      case "name":
        return byName(a, b);
    }
  };
  return indexed
    .sort((x, y) => compare(x.model, y.model) || x.index - y.index)
    .map((entry) => entry.model);
}

// -- filtering --

export function filterModels(models: LocalSTTModelInfo[], prefs: ModelPickerPrefs): LocalSTTModelInfo[] {
  return models.filter((model) => {
    if (prefs.downloadedOnly && !model.is_downloaded) return false;
    if (prefs.availability === "live" && !keepsUpLive(model)) return false;
    if (prefs.availability === "files" && keepsUpLive(model)) return false;
    return supportsLanguage(model, prefs.language);
  });
}

/** What the list shows: filtered, then sorted. */
export function arrangeModels(models: LocalSTTModelInfo[], prefs: ModelPickerPrefs): LocalSTTModelInfo[] {
  return sortModels(filterModels(models, prefs), prefs.sort);
}

/** Language codes any listed model transcribes, for the language filter (most common first is not needed: the page names and sorts them). */
export function languageCodes(models: LocalSTTModelInfo[]): string[] {
  const codes = new Set<string>();
  for (const model of models) {
    for (const code of knownLanguages(model) ?? []) codes.add(code);
  }
  return [...codes];
}

// -- the speed check, in words --

export interface SpeedWords {
  /** The headline: "Keeps up live", "Too slow for live here", "Files only". */
  headline: string;
  /** The measured detail: "0.15× real time: 3.8 s for 23.6 s of audio". */
  detail: string;
  tone: "good" | "bad" | "neutral";
}

/** How the page says a speed check came out. `rtf` is decoding time over audio time. */
export function describeSpeed(result: {
  verdict: "keeps_up_live" | "too_slow_for_live" | "files_only";
  rtf: number;
  audio_secs: number;
  decode_secs: number;
}): SpeedWords {
  const digits = (n: number, places: number) => formatNumber(n, { minimumFractionDigits: places, maximumFractionDigits: places });
  const rtf = digits(result.rtf, 2);
  const measured = i18n.t("models:picker.speedResult.measured", { decode: digits(result.decode_secs, 1), audio: digits(result.audio_secs, 1) });
  const rtfDetail = i18n.t("models:picker.speedResult.rtf", { rtf, measured });
  switch (result.verdict) {
    case "keeps_up_live":
      return { headline: i18n.t("models:picker.speedResult.keepsUp"), detail: rtfDetail, tone: "good" };
    case "too_slow_for_live":
      return { headline: i18n.t("models:picker.speedResult.tooSlow"), detail: rtfDetail, tone: "bad" };
    case "files_only": {
      const faster = result.rtf > 0 ? 1 / result.rtf : 0;
      const detail =
        result.rtf <= 1
          ? i18n.t("models:picker.speedResult.filesFaster", { factor: digits(faster, 1), rtf })
          : i18n.t("models:picker.speedResult.filesSlower", { factor: digits(result.rtf, 1), rtf });
      return { headline: i18n.t("models:picker.speedResult.filesOnly"), detail, tone: "neutral" };
    }
  }
}
