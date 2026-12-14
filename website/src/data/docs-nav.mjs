/**
 * The docs sidebar and the order of the pages. One list feeds the Starlight sidebar
 * (astro.config.mjs), the sync script's `sidebar.order` and llms.txt, so a new doc is added in
 * exactly one place. A doc in docs/user-guide that is not listed here fails the sync, so a new
 * page is never silently missing from the sidebar.
 *
 * Group labels are English here. `translations` is keyed by BCP-47 lang tag. A group name must differ from every page
 * label in the same language (a group "Erste Schritte" over a page "Erste Schritte" reads as a duplicate): when a
 * translation of getting-started is renamed in its `sidebar.label`, check the group here (scripts/check-dist.mjs does).
 */
import { HEADER_LABELS } from './docs-locales.mjs';

export const DOC_GROUPS = [
  {
    label: 'Start here',
    translations: {
      de: 'Loslegen',
      es: 'Para empezar',
      fr: 'Pour commencer',
      ja: '使い始める',
      'pt-BR': 'Para começar',
      ru: 'С чего начать',
      'zh-CN': '快速上手',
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

/** The sidebar group for the guides. Its words are the header's `guides` word (HEADER_LABELS), so they never differ. */
export const GUIDES_GROUP = {
  label: HEADER_LABELS.en.guides,
  translations: Object.fromEntries(Object.entries(HEADER_LABELS).filter(([lang]) => lang !== 'en').map(([lang, w]) => [lang, w.guides])),
};

/**
 * Short names for the sidebar, in English (the page titles are long: "How to Use NexQ as Your Interview Copilot").
 * A translation gives its own in its frontmatter as `sidebarLabel` (website/I18N.md); without one the sidebar shows
 * the translated title. A doc without an entry here shows its page title.
 */
export const DOC_LABELS = {
  'getting-started': 'Getting started',
  'audio-setup': 'Audio setup',
  'ai-providers': 'AI providers',
  'claude-subscription': 'Claude subscription',
  'keyboard-shortcuts': 'Keyboard shortcuts',
  'meeting-detection': 'Meeting detection',
  'meeting-layout': 'Meeting layout',
  'interview-copilot': 'Interview copilot',
  'lecture-assistant': 'Lecture assistant',
  'live-notes-and-brief': 'Live notes and brief',
  'talking-points': 'Talking points',
  calendar: 'Calendar',
  'edit-transcripts': 'Edit transcripts',
  'transcript-versions': 'Transcript versions',
  'import-recordings': 'Add a recording',
  stats: 'Stats',
  workspaces: 'Workspaces',
  library: 'Library',
  'workspace-chat': 'Workspace chat',
  memory: 'Memory',
  'rag-context': 'Context Intelligence',
  vocabulary: 'Vocabulary',
  'other-ai-apps': 'Connect AI apps',
  configuration: 'Configuration',
  troubleshooting: 'Troubleshooting',
};

/** Every doc slug in sidebar order (the docs home is `index`, first). */
export const DOC_ORDER = ['index', ...DOC_GROUPS.flatMap((g) => g.slugs)];
