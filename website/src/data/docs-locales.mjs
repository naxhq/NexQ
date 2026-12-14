/**
 * The site's languages (the app's 8 catalogs). Shared by astro.config.mjs (Starlight, sitemap),
 * the docs sync script, the route middleware and the build checks, so the list lives in one place.
 *
 *   key    URL prefix and folder name under docs/user-guide/i18n/ ('root' = English, no prefix)
 *   code   the app's locale code (src/i18n/locales/<code>)
 *   lang   BCP-47 tag for <html lang> and hreflang
 */
export const LOCALES = [
  { key: 'root', code: 'en', lang: 'en', label: 'English' },
  { key: 'de', code: 'de', lang: 'de', label: 'Deutsch' },
  { key: 'es', code: 'es', lang: 'es', label: 'Español' },
  { key: 'fr', code: 'fr', lang: 'fr', label: 'Français' },
  { key: 'ja', code: 'ja', lang: 'ja', label: '日本語' },
  { key: 'pt-br', code: 'pt-br', lang: 'pt-BR', label: 'Português (Brasil)' },
  { key: 'ru', code: 'ru', lang: 'ru', label: 'Русский' },
  { key: 'zh-cn', code: 'zh-cn', lang: 'zh-CN', label: '简体中文' },
];

/** The locales other than English, as URL prefixes and i18n folder names. */
export const OTHER_LOCALES = LOCALES.filter((l) => l.key !== 'root').map((l) => l.key);

/** Starlight's `locales` option. */
export const STARLIGHT_LOCALES = Object.fromEntries(
  LOCALES.map((l) => [l.key, { label: l.label, lang: l.lang }]),
);

/** @astrojs/sitemap `i18n.locales`: URL prefix to hreflang. English has no prefix. */
export const SITEMAP_LOCALES = Object.fromEntries(
  LOCALES.map((l) => [l.key === 'root' ? 'en' : l.key, l.lang]),
);

/** Where a translated doc's `<lang>` maps back from a URL prefix. */
export const langOf = (key) => LOCALES.find((l) => l.key === key)?.lang ?? 'en';

/** CJK pages have no spaces, so their meta descriptions are shorter (about 90 characters). */
export const isCjk = (key) => key === 'ja' || key === 'zh-cn';
export const descriptionLimit = (key) => (isCjk(key) ? 90 : 160);

/**
 * Words in the docs header, by lang tag. "Guides" reuses the sidebar group name. The landing page
 * translation should use the same words for its own navbar so the two headers match.
 */
export const HEADER_LABELS = {
  en: { docs: 'Docs', download: 'Download', menu: 'More' },
  de: { docs: 'Doku', download: 'Herunterladen', menu: 'Mehr' },
  es: { docs: 'Documentación', download: 'Descargar', menu: 'Más' },
  fr: { docs: 'Documentation', download: 'Télécharger', menu: 'Plus' },
  ja: { docs: 'ドキュメント', download: 'ダウンロード', menu: 'その他' },
  'pt-BR': { docs: 'Documentação', download: 'Baixar', menu: 'Mais' },
  ru: { docs: 'Документация', download: 'Скачать', menu: 'Ещё' },
  'zh-CN': { docs: '文档', download: '下载', menu: '更多' },
};
