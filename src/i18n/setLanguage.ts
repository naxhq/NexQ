// STUB. The i18n base (src/i18n, W0-A) replaces this file with the real `setLanguage`, which switches
// the language of every mounted screen without a restart. configStore calls it on load and when the
// language changes; until then it only remembers the choice.
let current = "en";

export function setLanguage(language: string): void {
  current = language;
}

export function currentLanguage(): string {
  return current;
}
