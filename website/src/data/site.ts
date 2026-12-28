import autoDetectCases from '../../../src/lib/autoDetectCases.json';
import { en } from '../i18n/en';

// Single source of truth for links and facts shown on the site.
// Facts here are taken from CHANGELOG.md, README.md, docs/user-guide/ and the app source.
// Do not add numbers, quotes or claims that are not in those sources.
// The version number and the release list are NOT here: see releases.ts (built from the repo).

export const REPO = 'https://github.com/naxhq/NexQ';
export const RELEASES_LATEST = `${REPO}/releases/latest`;
export const RELEASES_URL = `${REPO}/releases`;
export const CHANGELOG = `${REPO}/blob/main/CHANGELOG.md`;
export const CONTRIBUTING = `${REPO}/blob/main/CONTRIBUTING.md`;
export const LICENSE = `${REPO}/blob/main/LICENSE`;
export const ISSUES = `${REPO}/issues`;
export const DOCS = `${REPO}/tree/main/docs/user-guide`;
/** Link to a user-guide page on this site (the English docs), e.g. doc('keyboard-shortcuts') is /docs/keyboard-shortcuts/. */
export const doc = (name: string) => `/docs/${name}/`;

// The English title and description (llms.txt, the default for pages without their own). Each language's own are in its dictionary (meta.*).
export const SITE_TITLE = en.meta.title;
export const SITE_DESCRIPTION = en.meta.description;

/** Section ids, in page order. Components use these for `id=` and nav links. */
export const SECTION = {
  hero: 'hero',
  call: 'call',
  workspaces: 'workspaces',
  ai: 'ai',
  after: 'after',
  demo: 'demo',
  madeFor: 'made-for',
  privacy: 'privacy',
  releases: 'releases',
  download: 'download',
  compare: 'compare',
  faq: 'faq',
} as const;

/** Navbar entries (max 5 sections, then the docs). Their words are in the dictionary: nav.<id>. Download is the button, GitHub is a text link. */
export const NAV: { id: 'call' | 'workspaces' | 'ai' | 'after' | 'privacy' | 'docs'; href: string }[] = [
  { id: 'call', href: `#${SECTION.call}` },
  { id: 'workspaces', href: `#${SECTION.workspaces}` },
  { id: 'ai', href: `#${SECTION.ai}` },
  { id: 'after', href: `#${SECTION.after}` },
  { id: 'privacy', href: `#${SECTION.privacy}` },
  // A page of its own (the docs), not a section: Navbar.astro points it at the docs of the page's language.
  { id: 'docs', href: 'docs/' },
];

/** Where something runs. */
type SttWhere = 'device' | 'cloud' | 'cloud-nokey';
type LlmWhere = 'local' | 'cloud' | 'plan';

interface SttProvider {
  name: string;
  /** device: runs on your PC, no key. cloud: needs your key. cloud-nokey: runs in the cloud, no key. */
  where: SttWhere;

}

// The 13 speech engines, in the order the app's STT settings group them.
export const STT_PROVIDERS: SttProvider[] = [
  // docs/user-guide/ai-providers.md STT table (Parakeet TDT row): Orukeet is a second model under Parakeet TDT (25 European languages, CC BY-SA 4.0), so no entry of its own.
  { name: 'Parakeet', where: 'device' },
  { name: 'Sherpa-ONNX', where: 'device' },
  // docs/user-guide/ai-providers.md STT table ("Nemotron streaming (under ORT Streaming)"): a model of this provider, so no entry of its own.
  { name: 'ORT Streaming', where: 'device' },
  { name: 'Whisper.cpp', where: 'device' },
  // docs/user-guide/ai-providers.md "GigaAM Streaming (Russian and English)": GigaAM v4, a local model per side, 250 MB download.
  { name: 'GigaAM', where: 'device' },
  { name: 'Windows Speech', where: 'cloud-nokey' },
  { name: 'Web Speech', where: 'cloud-nokey' },
  { name: 'Deepgram', where: 'cloud' },
  { name: 'Groq Whisper', where: 'cloud' },
  { name: 'Whisper API', where: 'cloud' },
  { name: 'Azure Speech', where: 'cloud' },
  { name: 'Azure MAI Streaming', where: 'cloud' },
  { name: 'Cartesia', where: 'cloud' },
];

interface LlmProvider {
  name: string;
  /** local: on your PC. cloud: your own API key. plan: your Claude or ChatGPT subscription, no key. */
  where: LlmWhere;

}

export const LLM_PROVIDERS: LlmProvider[] = [
  { name: 'Ollama', where: 'local' },
  { name: 'LM Studio', where: 'local' },
  { name: 'OpenAI', where: 'cloud' },
  { name: 'Anthropic', where: 'cloud' },
  { name: 'Google Gemini', where: 'cloud' },
  { name: 'Groq', where: 'cloud' },
  { name: 'OpenRouter', where: 'cloud' },
  { name: 'Custom endpoint', where: 'cloud' },
  { name: 'Claude subscription', where: 'plan' },
  // docs/user-guide/ai-providers.md L115-116, L129; CHANGELOG.md 2.44.0
  // Antigravity (Google AI plan) is in the app but left out here: antigravity.google/terms and /docs/faq don't allow other apps (read 24 Nov 2026).
  { name: 'Codex subscription', where: 'plan' },
  // docs/user-guide/ai-providers.md "Use OpenCode" (L117, L132-137); CHANGELOG.md 3.2.1. No free or Zen models, sessions kept in memory only.
  { name: 'OpenCode', where: 'plan' },
];

// Live translation (src-tauri/src/translation/).
export const TRANSLATION_PROVIDERS: { name: string; where: 'cloud' | 'device' | 'your-ai' }[] = [
  { name: 'DeepL', where: 'cloud' },
  { name: 'Google Translate', where: 'cloud' },
  { name: 'Microsoft Translator', where: 'cloud' },
  { name: 'Your AI provider', where: 'your-ai' },
  { name: 'OPUS-MT', where: 'device' },
];

/** The headline numbers, counted from the lists above so they cannot drift (the README says 13 and 11). */
export const COUNTS = {
  stt: STT_PROVIDERS.length,
  llm: LLM_PROVIDERS.length,
  translation: TRANSLATION_PROVIDERS.length,
};

/**
 * Speech engines that offer language auto-detect. The display names are ours; each one is tied to the provider
 * (and model, where only one model qualifies) in src/lib/autoDetectCases.json, the table the app and its tests
 * read. The checks below run when the site builds, so a name that stops being supported, or a supported provider
 * missing from this list, fails the build instead of shipping a wrong claim.
 */
const AUTO_DETECT: { name: string; provider: string; model?: string }[] = [
  { name: 'Deepgram Nova-3', provider: 'deepgram', model: 'nova-3' },
  { name: 'Deepgram Flux Multilingual', provider: 'deepgram', model: 'flux-general-multi' },
  { name: 'Parakeet v3', provider: 'parakeet_tdt', model: 'parakeet-tdt-0.6b-v3-int8' },
  { name: 'multilingual Whisper models', provider: 'whisper_cpp' },
  { name: 'Whisper API', provider: 'whisper_api' },
  { name: 'Groq', provider: 'groq_whisper' },
  { name: 'Cartesia', provider: 'cartesia' },
  { name: 'Azure MAI Streaming', provider: 'azure_mai_streaming' },
  // Added to autoDetectCases.json in 3.3.0 (docs/user-guide/ai-providers.md: Nemotron 3.5 ASR Streaming covers 28 languages).
  { name: 'Nemotron 3.5 ASR Streaming', provider: 'ort_streaming', model: 'nemotron-3.5-asr-streaming-0.6b-560ms' },
  { name: 'Cohere Transcribe 2 Nano', provider: 'ort_streaming', model: 'cohere-transcribe-2.0-nano' },
];
for (const e of AUTO_DETECT) {
  const ok = autoDetectCases.cases.some((c) => c.supported && c.provider === e.provider && (e.model === undefined || c.model === e.model));
  if (!ok) throw new Error(`site.ts: "${e.name}" is not a supported auto-detect case in src/lib/autoDetectCases.json`);
}
for (const p of new Set(autoDetectCases.cases.filter((c) => c.supported).map((c) => c.provider))) {
  if (!AUTO_DETECT.some((e) => e.provider === p)) throw new Error(`site.ts: auto-detect provider "${p}" (src/lib/autoDetectCases.json) has no entry in AUTO_DETECT`);
}
export const AUTO_DETECT_ENGINES: string[] = AUTO_DETECT.map((e) => e.name);

export interface Hotkey {
  /** Stable name. The words for it (action, note) are in the dictionary: t.hotkeys[id]. */
  id: 'meeting' | 'overlay' | 'assistAny' | 'hide' | 'capture' | 'assist' | 'whatToSay' | 'shorten' | 'followUp' | 'recap' | 'ask';
  /** Keys in order, for one <kbd> each. "Mod" means Ctrl on Windows and Cmd on Mac. */
  keys: string[];
  /** global: works from any app. app: only while a NexQ window is focused in a meeting. */
  scope: 'global' | 'app';
}

// Verified against docs/user-guide/keyboard-shortcuts.md, src/hooks/useGlobalShortcut.ts and the
// defaults in src/stores/configStore.ts (all CmdOrCtrl, so "Mod" below).
// The notes: "Assist from any app" answers without switching to NexQ; "Capture the screen into Ask" is Claude subscription only.
export const HOTKEYS: Hotkey[] = [
  { id: 'meeting', keys: ['Mod', 'M'], scope: 'global' },
  { id: 'overlay', keys: ['Mod', 'B'], scope: 'global' },
  { id: 'assistAny', keys: ['Mod', 'Shift', 'Space'], scope: 'global' },
  { id: 'hide', keys: ['Mod', 'Shift', 'H'], scope: 'global' },
  { id: 'capture', keys: ['Mod', 'Shift', 'S'], scope: 'global' },
  { id: 'assist', keys: ['Space'], scope: 'app' },
  { id: 'whatToSay', keys: ['1'], scope: 'app' },
  { id: 'shorten', keys: ['2'], scope: 'app' },
  { id: 'followUp', keys: ['3'], scope: 'app' },
  { id: 'recap', keys: ['4'], scope: 'app' },
  { id: 'ask', keys: ['5'], scope: 'app' },
];

/** The scenarios of the "Made for" section. Their names are in the dictionary: madeFor.scenarios.<id>. */
export const SCENARIOS = [{ id: 'interview' }, { id: 'meeting' }, { id: 'lecture' }, { id: 'webinar' }, { id: 'custom' }] as const;
