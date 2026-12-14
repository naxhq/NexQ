/**
 * The docs sidebar and the order of the pages. One list feeds the Starlight sidebar
 * (astro.config.mjs), the sync script's `sidebar.order` and llms.txt, so a new doc is added in
 * exactly one place. A doc in docs/user-guide that is not listed here fails the sync, so a new
 * page is never silently missing from the sidebar.
 *
 * Group labels are English here. `translations` is keyed by BCP-47 lang tag.
 */
export const DOC_GROUPS = [
  {
    label: 'Start here',
    translations: {
      de: 'Erste Schritte',
      es: 'Primeros pasos',
      fr: 'Pour commencer',
      ja: 'はじめに',
      'pt-BR': 'Primeiros passos',
      ru: 'Начало работы',
      'zh-CN': '入门',
    },
    slugs: ['getting-started', 'audio-setup', 'ai-providers', 'claude-subscription', 'keyboard-shortcuts'],
  },
  {
    label: 'In a meeting',
    translations: {
      de: 'Im Meeting',
      es: 'En una reunión',
      fr: 'Pendant une réunion',
      ja: '会議中',
      'pt-BR': 'Durante a reunião',
      ru: 'Во время встречи',
      'zh-CN': '会议中',
    },
    slugs: [
      'meeting-detection',
      'meeting-layout',
      'interview-copilot',
      'lecture-assistant',
      'live-notes-and-brief',
      'talking-points',
      'calendar',
    ],
  },
  {
    label: 'After the call',
    translations: {
      de: 'Nach dem Gespräch',
      es: 'Después de la llamada',
      fr: "Après l'appel",
      ja: '通話のあと',
      'pt-BR': 'Depois da chamada',
      ru: 'После звонка',
      'zh-CN': '通话之后',
    },
    slugs: ['edit-transcripts', 'transcript-versions', 'import-recordings', 'stats'],
  },
  {
    label: 'Knowledge and AI',
    translations: {
      de: 'Wissen und KI',
      es: 'Conocimiento e IA',
      fr: 'Connaissances et IA',
      ja: 'ナレッジとAI',
      'pt-BR': 'Conhecimento e IA',
      ru: 'Знания и ИИ',
      'zh-CN': '知识与 AI',
    },
    slugs: ['workspaces', 'library', 'workspace-chat', 'memory', 'rag-context', 'vocabulary', 'other-ai-apps'],
  },
  {
    label: 'Settings and help',
    translations: {
      de: 'Einstellungen und Hilfe',
      es: 'Ajustes y ayuda',
      fr: 'Réglages et aide',
      ja: '設定とヘルプ',
      'pt-BR': 'Configurações e ajuda',
      ru: 'Настройки и помощь',
      'zh-CN': '设置与帮助',
    },
    slugs: ['configuration', 'troubleshooting'],
  },
];

export const OVERVIEW = {
  label: 'Overview',
  translations: {
    de: 'Übersicht',
    es: 'Resumen',
    fr: "Vue d'ensemble",
    ja: '概要',
    'pt-BR': 'Visão geral',
    ru: 'Обзор',
    'zh-CN': '概览',
  },
};

export const GUIDES_GROUP = {
  label: 'Guides',
  translations: {
    de: 'Anleitungen',
    es: 'Guías',
    fr: 'Guides',
    ja: 'ガイド',
    'pt-BR': 'Guias',
    ru: 'Руководства',
    'zh-CN': '指南',
  },
};

/** Every doc slug in sidebar order (the docs home is `index`, first). */
export const DOC_ORDER = ['index', ...DOC_GROUPS.flatMap((g) => g.slugs)];
