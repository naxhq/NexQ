import { PSEUDO_LOCALE, formatDate, getLanguage } from "../i18n";

/** English keeps the day-first order these screens always had ("15 Nov"); other languages use their own. */
function dateLocale(): string {
  const lang = getLanguage();
  return lang === "en" || lang === PSEUDO_LOCALE ? "en-GB" : lang;
}

/** "15 Nov", or "15 Nov 2025" with the year. */
export function formatDayMonth(d: Date, withYear: boolean): string {
  return formatDate(d, { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) }, dateLocale());
}

/** "09:40": the clock time in the person's language (a 12 hour clock where that is the habit). */
export function formatClock(d: Date): string {
  return formatDate(d, { hour: "2-digit", minute: "2-digit" });
}
