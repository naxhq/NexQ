import autoDetectCases from '../../../src/lib/autoDetectCases.json';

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
/** Link to a user-guide page, e.g. doc('keyboard-shortcuts'). */
export const doc = (name: string) => `${REPO}/blob/main/docs/user-guide/${name}.md`;

export const SITE_TITLE = 'NexQ: Open-Source AI Meeting Assistant for Windows, Mac and Linux';
// Keep at or under 160 characters (checked at build time in Layout.astro).
export const SITE_DESCRIPTION =
  'Free, open-source meeting assistant with a workspace for every client or class. Hears both sides of a call and answers from your notes. No bot joins.';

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

/** Navbar anchors (max 5). Download is the button, GitHub is a text link. */
export const NAV: { label: string; href: string }[] = [
  { label: 'The call', href: `#${SECTION.call}` },
  { label: 'Workspaces', href: `#${SECTION.workspaces}` },
  { label: 'Your AI', href: `#${SECTION.ai}` },
  { label: 'After the call', href: `#${SECTION.after}` },
  { label: 'Privacy', href: `#${SECTION.privacy}` },
  // A page of its own (the docs), not a section: Navbar.astro puts the base path in front.
  { label: 'Docs', href: 'docs/' },
];

/** Where something runs. */
type SttWhere = 'device' | 'cloud' | 'cloud-nokey';
type LlmWhere = 'local' | 'cloud' | 'plan';

interface SttProvider {
  name: string;
  /** device: runs on your PC, no key. cloud: needs your key. cloud-nokey: runs in the cloud, no key. */
  where: SttWhere;
  note?: string;
}

// The 13 speech engines, in the order the app's STT settings group them.
export const STT_PROVIDERS: SttProvider[] = [
  // docs/user-guide/ai-providers.md STT table (Parakeet TDT row): Orukeet is a second model under Parakeet TDT (25 European languages, CC BY-SA 4.0), so no entry of its own.
  { name: 'Parakeet', where: 'device', note: 'Includes Orukeet, a multilingual model for 25 European languages.' },
  { name: 'Sherpa-ONNX', where: 'device' },
  // docs/user-guide/ai-providers.md STT table ("Nemotron streaming (under ORT Streaming)"): a model of this provider, so no entry of its own.
  { name: 'ORT Streaming', where: 'device', note: 'Includes Nemotron streaming, English or 28 languages.' },
  { name: 'Whisper.cpp', where: 'device', note: 'Transcribes recordings only, not live calls.' },
  // docs/user-guide/ai-providers.md "GigaAM Streaming (Russian and English)": GigaAM v4, a local model per side, 250 MB download.
  { name: 'GigaAM', where: 'device', note: 'Streaming Russian and English.' },
  { name: 'Windows Speech', where: 'cloud-nokey', note: 'No key, but the audio goes to Microsoft’s online speech service. Windows only, and only your side (the microphone).' },
  { name: 'Web Speech', where: 'cloud-nokey', note: 'No key, but the audio goes to a cloud service. Your side (the microphone) only.' },
  { name: 'Deepgram', where: 'cloud' },
  { name: 'Groq Whisper', where: 'cloud' },
  { name: 'Whisper API', where: 'cloud', note: 'OpenAI, or your own OpenAI-compatible server (for example faster-whisper on your machine).' },
  { name: 'Azure Speech', where: 'cloud' },
  { name: 'Azure MAI Streaming', where: 'cloud', note: 'Live transcription with Microsoft MAI-Transcribe-2-Streaming (public preview).' },
  { name: 'Cartesia', where: 'cloud' },
];

interface LlmProvider {
  name: string;
  /** local: on your PC. cloud: your own API key. plan: your Claude or ChatGPT subscription, no key. */
  where: LlmWhere;
  note?: string;
}

export const LLM_PROVIDERS: LlmProvider[] = [
  { name: 'Ollama', where: 'local' },
  { name: 'LM Studio', where: 'local' },
  { name: 'OpenAI', where: 'cloud' },
  { name: 'Anthropic', where: 'cloud' },
  { name: 'Google Gemini', where: 'cloud' },
  { name: 'Groq', where: 'cloud' },
  { name: 'OpenRouter', where: 'cloud' },
  { name: 'Custom endpoint', where: 'cloud', note: 'Any OpenAI-compatible server.' },
  { name: 'Claude subscription', where: 'plan', note: 'Your Claude Pro or Max plan, no API key.' },
  // docs/user-guide/ai-providers.md L115-116, L129; CHANGELOG.md 2.44.0
  // Antigravity (Google AI plan) is in the app but left out here: antigravity.google/terms and /docs/faq don't allow other apps (read 24 Nov 2026).
  { name: 'Codex subscription', where: 'plan', note: 'OpenAI models through your ChatGPT plan, no API key.' },
  // docs/user-guide/ai-providers.md "Use OpenCode" (L117, L132-137); CHANGELOG.md 3.2.1. No free or Zen models, sessions kept in memory only.
  { name: 'OpenCode', where: 'plan', note: 'Beta, Windows only. Uses the provider accounts or keys you already gave OpenCode, with the models you pick. It keeps nothing of your meeting.' },
];

// Live translation (src-tauri/src/translation/).
export const TRANSLATION_PROVIDERS: { name: string; where: 'cloud' | 'device' | 'your-ai'; note?: string }[] = [
  { name: 'DeepL', where: 'cloud' },
  { name: 'Google Translate', where: 'cloud' },
  { name: 'Microsoft Translator', where: 'cloud' },
  { name: 'Your AI provider', where: 'your-ai', note: 'Uses whichever AI provider you already set up.' },
  { name: 'OPUS-MT', where: 'device', note: 'Offline models you download once.' },
];

/** The headline numbers, counted from the lists above so they cannot drift (the README says 13 and 10). */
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
// The notes: "Assist from any app" answers without switching to NexQ; "Capture the screen into Ask" is Windows only, Claude subscription only.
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

/**
 * Optional hand-written one-liners for the release timeline, keyed by full version
 * ("2.41.0"). A release without one shows its first changelog line. Keep each one plain
 * and true to that release's CHANGELOG entry.
 */
export const RELEASE_ONELINERS: Record<string, string> = {
  // CHANGELOG.md 3.9.0: area picker for screen text and screenshots (#266), workspaces from another, background AI check (#268).
  '3.9.0': 'Pick a part of the screen to read or attach, start a workspace from another one, and a heads-up when the AI isn’t answering.',
  // 3.5.0, written before the release (releases.ts skips it until CHANGELOG.md has 3.5.0). docs/user-guide/audio-setup.md ("Recognize people", "Find speakers in a past meeting"),
  // interview-copilot.md (question detection), docs/contributing-question-detection.md.
  '3.5.0': 'NexQ can remember the people you name, find speakers in past meetings, and catch questions in six languages.',
  // CHANGELOG.md 3.4.0 and docs/user-guide/configuration.md (Language), workspace-chat.md, audio-setup.md (Speakers), calendar.md.
  '3.4.0': 'NexQ in eight languages, chat that looks things up itself, speakers told apart on your PC, and your calendar.',
  // CHANGELOG.md 3.3.0 (PR #200). 3.2.1 and 3.2.2 only fixed things, so they get no line: the timeline lists releases with new features.
  '3.3.0': 'Add meetings from recordings, keep every transcript version, and NexQ starts and ends meetings with your calls.',
  // CHANGELOG.md 3.2.0: AI titles, auto-summary that runs, custom vocabulary, proxy support, the MCP server for other AI apps.
  // OpenCode as a CLI agent is in that entry too but is switched off in the 3.2.0 build (src/lib/cliAgents.ts:53), so it is left out.
  '3.2.0': 'Titles and summaries written for you, custom vocabulary, proxy support, and other AI apps can read your meetings.',
  '3.1.0': 'Pick transcript lines and ask about just those.',
  '3.0.0': 'Workspaces, chat across your meetings, talking points, live notes and memory.',
  '2.45.0': 'Clear help when Claude Code is too old, and safer CLI lookup.',
  '2.44.0': 'Your ChatGPT plan, through Codex.',
  '2.43.0': 'Point Whisper API at your own speech server.',
  '2.42.0': 'Azure MAI Streaming joins the speech engines.',
  '2.41.0': 'Notes and tools for your Claude answers.',
  '2.40.0': 'Choose how much each AI provider thinks.',
  '2.39.0': 'Switch each side’s transcription language from the overlay.',
  '2.38.0': 'Each side in its own language, auto-detect, and screenshots in Ask.',
  '2.37.0': 'Click the tray icon to bring NexQ back.',
  '2.36.0': 'Echo cancellation, and stealth also leaves the taskbar.',
  '2.35.0': 'NexQ’s own installer, and a what’s new before you update.',
  '2.34.0': 'Auto-Answer replies as soon as Cartesia or Deepgram Flux hear the speaker finish.',
  '2.33.0': 'Auto-Answer is off by default, and Cartesia isn’t billed while a side is muted.',
  '2.32.0': 'Question detection and Auto-Answer are now separate.',
  '2.31.0': 'Cartesia ink-2 joins the speech engines. Chinese and Japanese questions are detected too.',
  '2.30.0': 'Vietnamese transcription.',
  '2.29.0': 'Assist from any app with one shortcut.',
  '2.28.0': 'A warning when audio comes in but the engine returns nothing.',
  '2.27.0': 'A rotating log file, and Diagnostics in Settings, About.',
  '2.26.0': 'On Windows, NexQ notices Zoom, Teams, Meet and Webex calls and offers to start.',
  '2.25.0': 'macOS arrives, and NexQ can hide from screen sharing.',
  '2.24.0': 'A thinking setting for Claude, accurate usage, a transcript scope picker.',
  '2.23.0': 'Claude models read from the CLI, with effort set per model.',
  '2.22.0': 'Your Claude subscription as a provider, and quiet background updates.',
};

export const FAQ: { q: string; a: string }[] = [
  {
    q: 'Is NexQ really free?',
    a: 'Yes. NexQ is open source under the MIT license, with no subscription and no feature limits. If you pick a cloud provider such as OpenAI or Deepgram, that provider bills you directly. Local engines and models cost nothing.',
  },
  {
    q: 'Does a bot join my meeting?',
    a: 'No. NexQ runs on your computer and listens to your microphone and your system audio, so it works with Zoom, Teams, Google Meet or any other app without adding a participant. Follow the recording and consent rules that apply to you.',
  },
  {
    q: 'What is a workspace?',
    a: 'A named place for the meetings, chats and files of one client, class or project. Each workspace has its own Library of documents, notes, folders and tools, plus its own instructions, talking points and memory. A meeting or a chat reads only its own workspace, and General or another workspace only if you choose. Keep separate cuts a workspace off in both directions. You start with one workspace, called General.',
  },
  // docs/user-guide/getting-started.md "The first-run setup" (local first, Parakeet for both sides), audio-setup.md "Speakers" (the voice model runs on this PC).
  {
    q: 'Does my audio leave my computer?',
    a: 'Not with the settings a new install starts with: both sides are set to Parakeet, which runs on your computer once you download its model. If you pick an online engine such as Deepgram or Web Speech, your audio goes to that service. With an on-device speech engine such as Parakeet and a local model through Ollama or LM Studio, audio, transcripts and answers stay on your machine. A cloud provider receives what you send it, and Web Speech and Windows Speech send your microphone audio online even though they need no key. Live notes, the brief and memory suggestions send the transcript to the model you pick for them, and so do Auto-Summary and AI titles (both can be switched off in Settings, General). Searching your files and meetings for the workspace chat happens on your computer. Meetings are stored in a local database on your computer, and API keys sit in the system credential store (Windows Credential Manager, or Keychain on a Mac). Recordings and transcripts stay until you remove them or pick a period to keep them, from a year down to a day. If your network needs a proxy, NexQ can use it.',
  },
  // docs/user-guide/configuration.md "Keeping recordings and transcripts" (L100-126).
  {
    q: 'How long does NexQ keep my recordings?',
    a: 'Forever, unless you choose otherwise. In Settings, General, recordings and transcripts each have their own period: 1 year, 3 months, 1 month, 1 week or 1 day. An old recording goes to the Recycle Bin, so you can restore it. An old transcript is deleted, and the meeting keeps its title, summary and notes. The Keep button on a meeting protects it from all of this. Before NexQ saves a shorter period it counts what would go and asks you to confirm.',
  },
  // docs/user-guide/configuration.md "Network and proxy" (L19-42).
  {
    q: 'Can I use NexQ behind a company proxy?',
    a: 'Yes. Under Settings, General, Network, choose System (the default, which follows your Windows proxy and the HTTPS_PROXY variables), No proxy, or Manual with an http, https or socks5 address. It covers the AI, speech and translation services, the update download and the subscription tools NexQ starts, and Test connection shows whether it works. Ollama and LM Studio on your own computer never use it. Web Speech, Azure MAI Streaming and the update notes follow the Windows proxy setting only, and proxy auto-config scripts (PAC, WPAD) are not supported.',
  },
  // docs/user-guide/vocabulary.md "Add terms", "Which providers use it", "Not supported", "Import and export a CSV".
  {
    q: 'Can I teach NexQ the names and terms I use?',
    a: 'Yes. Add names, products and jargon under Settings, Meeting, Vocabulary, for every meeting or for one workspace, or import a CSV. The list goes to Deepgram (Nova-3 and Flux), Groq Whisper, Whisper API and local Whisper, and to the AI that writes your answers and summaries, so a name can be spelled right in a summary even when the transcript misheard it. Azure Speech, Azure MAI Streaming, Cartesia, Web Speech, Windows Speech and the on-device streaming models such as Parakeet and Sherpa can’t use it. A list helps recognition but doesn’t force it, and a change applies from your next meeting. A line at the top, Used now, says what each side does with it.',
  },
  // docs/user-guide/other-ai-apps.md "What to know first", "Choose which workspaces they can read", "What the other app can do".
  {
    q: 'Can Claude Desktop or Cursor read my meetings?',
    a: 'Yes, if you switch it on. A small MCP server that comes with NexQ lets Claude Desktop, Claude Code, Cursor, Codex and OpenCode search your meetings and read summaries and transcripts. It is off until you turn it on in Settings, it only reads, and you can limit it to the workspaces you pick. It works when NexQ is closed. What the app reads becomes part of your chat with it, so it goes to that app’s own AI service.',
  },
  // docs/user-guide/import-recordings.md ("Add a recording", "What it reads", "Who transcribes it", "Privacy"), transcript-versions.md.
  {
    q: 'Can I add a recording I made elsewhere?',
    a: 'Yes. Choose Add recording in a workspace’s meetings list, or drop an audio or video file on the NexQ window. It becomes a past meeting with a transcript, a summary and search, and it runs in the background while you work. Pick an engine on your PC or a cloud one: with an engine on your PC the recording never leaves it, and a cloud engine receives the whole file. The longest recording is 6 hours. Later you can transcribe it again with another engine, keep every version and compare two of them word by word.',
  },
  // docs/user-guide/audio-setup.md "Speakers" (Tell speakers apart, off by default), "Recognize people" (Recognize people I've named, off by default; what is stored, and where;
  // Forget; Deepgram Nova names the lines and the voice model only matches them), "Find speakers in a past meeting".
  {
    q: 'Can NexQ tell who is speaking, and remember people?',
    a: 'Yes, with two switches in Settings, Audio & Devices, both off until you turn them on. Tell speakers apart names the people on the other side as Speaker 1, Speaker 2 and so on: Deepgram Nova does it online, and for most other engines a 28 MB voice model does it on your PC. Recognize people I’ve named goes one step further. Rename a speaker once and NexQ keeps a voice signature for that person, so in a later meeting it can name them, or suggest a name with a question mark, such as John?, for you to confirm or reject. A name you typed is never changed. If you type a name that two people share, NexQ asks which one you mean, for example Same Jack as in Weekly sync?. A voice signature is a list of numbers, not a recording, and it cannot be played. It is stored on your PC only. It is never sent to Deepgram or an AI model, and exports, search, chat and the MCP server never include it. Settings, Audio & Devices, People lets you rename, merge or forget one person, or forget everyone. With Deepgram as your engine, Deepgram still receives the audio to write the transcript, and the voice model on your PC only matches its speakers to your people. Recognize people needs the voice model, so it is not available with Web Speech or Windows Speech. Matching is a guess, and a different room or microphone can mean fewer matches.',
  },
  // docs/user-guide/audio-setup.md "Find speakers in a past meeting"; import-recordings.md "Who transcribes it"; transcript-versions.md.
  {
    q: 'Can I get speakers in a meeting I already have?',
    a: 'Yes, if NexQ still has its recording. Open the meeting’s Speakers tab and press Find speakers. NexQ listens to the saved recording on your PC with the voice model, tells the voices apart and saves the result as a new transcript version named Speakers found on this PC. The words stay the same, your own lines and any speaker you renamed are not touched, and the earlier version stays under Versions in case you want it back. Nothing leaves your PC. It works for a meeting recorded without speakers, an imported recording, or one you transcribed again with an engine that does not tell speakers apart. If Tell speakers apart is on and the voice model is downloaded, it starts by itself after an import or Transcribe again when the transcript has no speakers.',
  },
  // docs/user-guide/interview-copilot.md (question detection), docs/contributing-question-detection.md; src-tauri/resources/question-packs (en stable, the other five preview).
  {
    q: 'Does NexQ catch questions in languages other than English?',
    a: 'Yes. Without a question mark, NexQ reads question words and openers in English, German, Spanish, French, Brazilian Portuguese and Russian, and each side uses the words of its own transcription language. Chinese and Japanese questions are caught as well. The five new word lists are marked preview until native speakers have checked them, so expect an odd miss. Anyone can add a language: the contributor guide explains how, and no Rust code is needed.',
  },
  // docs/user-guide/audio-setup.md "Listen to: what \"Them\" hears" and "One app" (3.4.0: one Listen to row; 3.3.0: the feature).
  {
    q: 'Can NexQ listen to just one app?',
    a: 'On Windows 11 (build 20348 or later), yes. In Settings, Audio & Devices, the Them card has one Listen to row: PC sound, One app or Mic. With One app you pick the call app NexQ finds on its own or any app on the list, so music and notification sounds stay out of the transcript. A browser is captured as a whole, every tab of it. Your microphone is not affected, and macOS does not have this yet.',
  },
  // docs/user-guide/configuration.md "Language" (L18); Russian from CHANGELOG.md 3.4.0 and src/i18n/locales/ru/language.json (Preview), not yet in the guide.
  {
    q: 'Is NexQ available in my language?',
    a: 'NexQ’s own screens come in English, German, Spanish, French, Brazilian Portuguese, Simplified Chinese, Japanese and Russian. Everything except English is marked Preview: the translation was made by machine and a native speaker has not reviewed it yet, so some wording may be off. Pick one in Settings, General, Language. It switches at once, needs no restart and never touches a running meeting. License and privacy text stays in English. The language you speak in a meeting is a separate setting for each side.',
  },
  // docs/user-guide/calendar.md ("What it does", "Add a calendar", "Privacy").
  {
    q: 'Can NexQ read my calendar?',
    a: 'Yes, from a secret calendar link (ICS) that you paste, so you sign in to nothing. When you start a meeting near an event, the meeting takes the event’s title and remembers who was invited. The home screen shows your next meeting with a Join button for Zoom, Teams, Google Meet, Webex, GoTo, Whereby and Jitsi links. You can add up to 5 calendars. NexQ only reads: it sends no reminders and writes nothing to your calendar. The link is kept out of your settings files and logs, and the only thing sent is the request for the calendar file, to the address you pasted.',
  },
  // docs/user-guide/keyboard-shortcuts.md "Hotkey Configuration" (L9); src/hooks/useGlobalShortcut.ts.
  {
    q: 'Can I give Ctrl+M or Ctrl+B back to another app?',
    a: 'Yes. NexQ uses Ctrl+M (Cmd+M on a Mac) to start or end a meeting, Ctrl+B to switch between the overlay and the dashboard, and Ctrl+, for Settings, from any app. Those keys can’t be changed, but each has a switch that turns it off, so other apps get the key back.',
  },
  {
    q: 'Can I ask questions across all my meetings?',
    a: 'Yes, inside one workspace. Workspace chat searches that workspace’s meetings, documents and folders on your computer, sends the best matches to the model you chose, and cites each source. Click a source to open the meeting at that moment. It never reads another workspace’s meetings.',
  },
  {
    q: 'Do live notes and the brief cost anything?',
    a: 'Both are off until you turn them on. Each runs on a model of its own, with a limit per meeting (120k tokens by default). With an API provider that costs what your provider charges, with a Claude or ChatGPT plan it uses your plan, and with Ollama or LM Studio it runs on your computer.',
  },
  {
    q: 'Can other people see NexQ when I share my screen?',
    a: 'With Hide from screen share on, the overlay stays on your screen and is kept out of screen shares, recordings and screenshots. On Windows 10 version 2004 or later this works with the usual tools. On macOS 14 and later, some recorders that use ScreenCaptureKit can still capture NexQ, so try a test share first. Please check that using NexQ is allowed in your call.',
  },
  {
    q: 'Which platforms are supported?',
    a: 'Windows 10 and 11 (x64), with a per-user installer that needs no admin rights. macOS on Apple Silicon and Linux (x86_64) are available as betas. Intel Macs are not supported yet. Contributions are welcome. Detecting calls so NexQ can offer to start is Windows only for now.',
  },
  {
    q: 'Do I need an API key?',
    a: 'No. Web Speech and the on-device engines need no key, and Ollama or LM Studio can write the answers locally. If you already pay for Claude or ChatGPT, NexQ can use that plan through the provider’s own command-line tool (Claude Code or Codex), also without an API key.',
  },
  // docs/user-guide/ai-providers.md L134 (Codex on macOS: PATH, ~/.local/bin, /opt/homebrew/bin, /usr/local/bin).
  {
    q: 'Can I use my ChatGPT plan?',
    a: 'Yes, in beta. Install Codex, sign in once from Settings, then pick Fast and Deep models there. NexQ reads its current model list every time it starts. On a Mac, NexQ looks for Codex on your PATH and in the usual install folders, so it finds it even when you open NexQ from Finder or the Dock. It runs without commands, file writes or web search, and can reach only the notes folders and tools you add, so the same Personal sources work with your Claude and ChatGPT plans. For Gemini, add a Google AI Studio API key. Screenshots and pasted images still need Claude.',
  },
  {
    q: 'How does the Claude subscription option work?',
    a: 'NexQ starts the official claude command-line tool on your PC, with its tools turned off, in an empty private folder. You sign in inside Claude’s own tool, so NexQ never sees your credentials. The only things it can reach are the notes folders and tools you add under Personal sources, and you choose per answer whether to use them. What it reads in your notes and tools goes to Anthropic, like the transcript does. Usage counts toward your plan. NexQ shows the numbers Claude reports as an estimate, and switches to a fallback provider you choose if Claude is unavailable.',
  },
  {
    q: 'Why does Windows show a SmartScreen warning?',
    a: 'NexQ is not code-signed yet, which is common for open-source apps. Click “More info”, then “Run anyway”. You can also build it from source, since all the code is on GitHub. Updates are signed with an Ed25519 key and checked before they install.',
  },
  {
    q: 'Why does my Mac say NexQ can’t be opened?',
    a: 'The macOS beta is not notarized, so Gatekeeper blocks the first launch. After you drag NexQ into Applications, run xattr -cr /Applications/NexQ.app once, then open it.',
  },
  {
    q: 'How do I install the Linux beta?',
    a: 'You need Ubuntu 24.04 or later, Debian 13 or later, Fedora 40 or later, or another system with glibc 2.39 or newer. On the release page pick the AppImage, the .deb or the .rpm. For the AppImage, run chmod +x on it and start it. Only the AppImage updates itself; a .deb or .rpm updates when you install the newer package. NexQ needs PipeWire for the other side of the call and a keyring such as GNOME Keyring or KWallet for your API keys. Meeting detection, Hide from screen share and capturing the screen into Ask are not on Linux yet.',
  },
  {
    q: 'What happens to my meetings when I update to 3.0?',
    a: 'NexQ upgrades its database the first time it starts and keeps a copy of the old one for 14 days. Your meetings, documents, folders and tools all go into General, and nothing is deleted. If the upgrade can’t finish, nothing is changed, NexQ keeps working with everything in General, and it tries again the next time it starts.',
  },
  {
    q: 'How do updates work?',
    a: 'NexQ checks GitHub Releases in the background and downloads new versions quietly. When one is ready, a pill shows what’s new with an Install button, or it installs the next time you quit. It never installs during a meeting. You can turn automatic updates off or skip a version in Settings, About.',
  },
];
