/**
 * The site's languages (the app's 8 catalogs). Shared by astro.config.mjs (Starlight, sitemap),
 * the docs sync script, the route middleware and the build checks, so the list lives in one place.
 *
 *   key    URL prefix and folder name under docs/user-guide/i18n/ ('root' = English, no prefix)
 *   code   the app's locale code (src/i18n/locales/<code>)
 *   lang   BCP-47 tag for <html lang> and hreflang
 *   label  the language written in itself (the picker)
 *   og     og:locale
 */
export const LOCALES = [
  { key: 'root', code: 'en', lang: 'en', label: 'English', og: 'en_US' },
  { key: 'de', code: 'de', lang: 'de', label: 'Deutsch', og: 'de_DE' },
  { key: 'es', code: 'es', lang: 'es', label: 'Español', og: 'es_ES' },
  { key: 'fr', code: 'fr', lang: 'fr', label: 'Français', og: 'fr_FR' },
  { key: 'ja', code: 'ja', lang: 'ja', label: '日本語', og: 'ja_JP' },
  { key: 'pt-br', code: 'pt-br', lang: 'pt-BR', label: 'Português (Brasil)', og: 'pt_BR' },
  { key: 'ru', code: 'ru', lang: 'ru', label: 'Русский', og: 'ru_RU' },
  { key: 'zh-cn', code: 'zh-cn', lang: 'zh-CN', label: '简体中文', og: 'zh_CN' },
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
 * Words in the site header and the docs header, by lang tag: the ONE source for both (the landing navbar and the
 * docs header read this). `guides` is also the sidebar group name (GUIDES_GROUP in docs-nav.mjs reads it).
 */
export const HEADER_LABELS = {
  en: { docs: 'Docs', guides: 'Guides', download: 'Download', menu: 'More' },
  de: { docs: 'Doku', guides: 'Anleitungen', download: 'Herunterladen', menu: 'Mehr' },
  es: { docs: 'Documentación', guides: 'Guías', download: 'Descargar', menu: 'Más' },
  fr: { docs: 'Documentation', guides: 'Guides', download: 'Télécharger', menu: 'Plus' },
  ja: { docs: 'ドキュメント', guides: 'ガイド', download: 'ダウンロード', menu: 'その他' },
  'pt-BR': { docs: 'Documentação', guides: 'Guias', download: 'Baixar', menu: 'Mais' },
  ru: { docs: 'Документация', guides: 'Руководства', download: 'Скачать', menu: 'Ещё' },
  'zh-CN': { docs: '文档', guides: '指南', download: '下载', menu: '更多' },
};

/** The header words for a lang tag (English when unknown). */
export const headerLabels = (lang) => HEADER_LABELS[lang] ?? HEADER_LABELS.en;
