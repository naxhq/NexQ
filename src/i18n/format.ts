import i18n from "i18next";
import { useMemo } from "react";
import { useLanguage } from "./useT";
import { SOURCE_LANGUAGE, intlLocale } from "./languages";

// Numbers, dates, lists and durations in the UI language. Never build these by hand
// ("1,234", "May 3", "a, b and c"): other languages order and punctuate them differently.

type When = Date | number | string;

const toDate = (when: When): Date => (when instanceof Date ? when : new Date(when));

function locale(lang?: string): string {
  return intlLocale(lang ?? i18n.language ?? SOURCE_LANGUAGE);
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions, lang?: string): string {
  return new Intl.NumberFormat(locale(lang), options).format(value);
}

/** 0.253 -> "25.3%" (one decimal at most, none for whole numbers). */
export function formatPercent(fraction: number, lang?: string): string {
  return new Intl.NumberFormat(locale(lang), { style: "percent", maximumFractionDigits: 1 }).format(fraction);
}

export function formatDate(when: When, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }, lang?: string): string {
  return new Intl.DateTimeFormat(locale(lang), options).format(toDate(when));
}

export function formatTime(when: When, lang?: string): string {
  return new Intl.DateTimeFormat(locale(lang), { timeStyle: "short" }).format(toDate(when));
}

export function formatDateTime(when: When, lang?: string): string {
  return new Intl.DateTimeFormat(locale(lang), { dateStyle: "medium", timeStyle: "short" }).format(toDate(when));
}

const RELATIVE_STEPS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "3 days ago", "in 2 hours", "now": the largest whole unit between `when` and `now`. */
export function formatRelative(when: When, now: When = Date.now(), lang?: string): string {
  const seconds = Math.round((toDate(when).getTime() - toDate(now).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale(lang), { numeric: "auto" });
  const abs = Math.abs(seconds);
  for (const [unit, size] of RELATIVE_STEPS) {
    if (abs >= size) return rtf.format(Math.trunc(seconds / size), unit);
  }
  return rtf.format(0, "second");
}

/** ["a", "b", "c"] -> "a, b, and c" (or the language's own way). */
export function formatList(items: readonly string[], type: "conjunction" | "disjunction" = "conjunction", lang?: string): string {
  return new Intl.ListFormat(locale(lang), { style: "long", type }).format(items);
}

/** ["a", "b", "c"] -> "a, b, c": a plain list with no "and" (or the language's own way). */
export function formatListPlain(items: readonly string[], lang?: string): string {
  return new Intl.ListFormat(locale(lang), { style: "long", type: "unit" }).format(items);
}

/** 3725 seconds -> "1 hr 2 min" (the two largest non-zero units; under a minute it is seconds). */
export function formatDuration(totalSeconds: number, lang?: string): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const parts: Array<[Intl.NumberFormatOptions["unit"], number]> = [
    ["hour", Math.floor(s / 3600)],
    ["minute", Math.floor((s % 3600) / 60)],
    ["second", s % 60],
  ];
  const shown = parts.filter(([, n]) => n > 0).slice(0, 2);
  if (shown.length === 0) shown.push(["second", 0]);
  const nf = (unit: string, n: number) =>
    new Intl.NumberFormat(locale(lang), { style: "unit", unit, unitDisplay: "short" }).format(n);
  return new Intl.ListFormat(locale(lang), { style: "narrow", type: "unit" }).format(
    shown.map(([unit, n]) => nf(unit as string, n)),
  );
}

/** The same helpers bound to the current language; the component re-renders when it changes. */
export function useFormat() {
  const lang = useLanguage();
  return useMemo(
    () => ({
      lang,
      number: (v: number, o?: Intl.NumberFormatOptions) => formatNumber(v, o, lang),
      percent: (v: number) => formatPercent(v, lang),
      date: (w: When, o?: Intl.DateTimeFormatOptions) => formatDate(w, o, lang),
      time: (w: When) => formatTime(w, lang),
      dateTime: (w: When) => formatDateTime(w, lang),
      relative: (w: When, now?: When) => formatRelative(w, now, lang),
      list: (items: readonly string[], type?: "conjunction" | "disjunction") => formatList(items, type, lang),
      plainList: (items: readonly string[]) => formatListPlain(items, lang),
      duration: (s: number) => formatDuration(s, lang),
    }),
    [lang],
  );
}
