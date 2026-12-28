// The English copy of the landing page: the reference every other language is checked against
// (scripts/check-i18n.mjs) and the type every other language file must satisfy (types.ts).
// A new language is a new file here, src/i18n/<code>.ts, with the same shape: website/I18N.md.
// Words that are facts (versions, provider names, hotkeys, URLs, counts) are not here: they stay in data/site.ts
// and are filled in with {name} placeholders. Markup: see rich() in index.ts.

// ─── meta ───
const meta = {
  title: 'NexQ: Open-Source AI Meeting Assistant for Windows, Mac and Linux',
  /** At most 160 characters (90 for Japanese and Chinese), checked at build time. */
  description:
    'Free, open-source meeting assistant with a workspace for every client or class. Hears both sides of a call and answers from your notes. No bot joins.',
  /** Alt text of the social card (og:image). */
  ogAlt: 'NexQ social card: the headline "Hears both sides. Answers from your notes." between an orange sound wave above and a green one below.',
};

// ─── nav ───
// The navbar. "Docs", "Guides" and "Download" come from HEADER_LABELS in data/docs-locales.mjs, so the
// site and the docs header always use the same words.
const nav = {
  call: 'The call',
  workspaces: 'Workspaces',
  ai: 'Your AI',
  after: 'After the call',
  privacy: 'Privacy',
  /** aria-label of the logo link. */
  home: 'NexQ home',
  /** aria-label of the main navigation. */
  main: 'Main',
  /** aria-label of the phone menu button. */
  menu: 'Menu',
};

// ─── common ───
// Words used by more than one section. Section-specific words live in the section's own file.
// "Docs", "Guides" and "Download" in the header come from HEADER_LABELS (data/docs-locales.mjs).
const common = {
  starOnGitHub: 'Star on GitHub',
  /** Read by screen readers after the star count: "12k stars". */
  stars: 'stars',
  /** The phone-width download button label (hero, final call to action). */
  getItShort: 'Get it for Windows, Mac or Linux',
  skipToContent: 'Skip to content',
  /** aria-label of a release waveform (the picture of one version). {version} is e.g. 3.9.0. */
  waveform: 'Release waveform for v{version}',
};

// ─── footer ───
const footer = {
  /** Heading read by screen readers only. */
  title: 'Site footer',
  tagline: 'Open-source AI meeting assistant for Windows, Mac and Linux.',
  /** aria-label of the project links. */
  projectLinks: 'Project links',
  /** aria-label of the guides links. */
  guidesNav: 'Guides',
  links: {
    userGuide: 'User guide on GitHub',
    changelog: 'Changelog',
    releases: 'Releases',
    github: 'GitHub',
    license: 'License MIT',
    contributing: 'Contributing',
    issues: 'Issues',
  },
  /** {year} is the current year. */
  copyright: '© {year} Vahid Alizadeh and contributors',
};

// ─── langPicker ───
// The language picker in the navbar and in the docs header. Language names are written in their own
// language and live in data/docs-locales.mjs (LOCALES), not here.
const langPicker = {
  /** The button's accessible name, and the list's label. */
  label: 'Language',
};

// ─── banner ───
// The suggestion shown on an English page to a visitor whose browser prefers another language, in THAT language
// (each language's file holds its own sentence: "Diese Seite gibt es auch auf Deutsch."). The English values
// below are never shown; they are the reference the other languages are checked against. Write the sentence
// without a placeholder, in the natural grammar of the language.
const banner = {
  /** One sentence: this page also exists in this language. */
  message: 'This page is also available in English.',
  /** The link text that opens it. */
  open: 'Open it in English',
  /** aria-label of the dismiss (x) button. */
  dismiss: 'Dismiss',
  /** aria-label of the banner. */
  label: 'Language suggestion',
};

// ─── docs ───
// Notices on translated docs pages (src/docs/PageTitle.astro). The docs themselves are
// docs/user-guide/i18n/<code>/*.md; the sidebar group names are in data/docs-nav.mjs.
const docs = {
  /** The quiet line under the title of a translated page. */
  translatedNotice: 'Translated from English with AI help. English is the reference.',
  /** Link text to the same page in English. */
  readEnglish: 'Read the English page',
  /** Link text to GitHub's "new issue" form. */
  reportProblem: 'Report a problem',
  /** Shown when the English page changed after the translation was made. */
  outdatedNotice: 'The English page changed since this translation.',
};

// ─── faq ───
// The FAQ section and its FAQPage structured data (Layout.astro) read this one list, so they always agree.
// Plain text only (the JSON-LD answer is the same string). Provenance comments say which doc each answer comes from.
const faq = {
  title: 'Questions people ask first.',
  /** {docs} is the docs home. */
  lede: 'Anything else? The <a:docs>docs</a> go deeper.',
  items: [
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
    // Forget; Deepgram Nova names the lines and the voice model only matches them), "Speakers in a past meeting".
    {
      q: 'Can NexQ tell who is speaking, and remember people?',
      a: 'Yes, with two switches in Settings, Speakers & People, both off until you turn them on. Tell speakers apart names the people on the other side as Speaker 1, Speaker 2 and so on: Deepgram Nova does it online, and for most other engines a 28 MB voice model does it on your PC. Recognize people I’ve named goes one step further. Rename a speaker once and NexQ keeps a voice signature for that person, so in a later meeting it can name them, or suggest a name with a question mark, such as John?, for you to confirm or reject. A name you typed is never changed. If you type a name that two people share, NexQ asks which one you mean, for example Same Jack as in Weekly sync?. A voice signature is a list of numbers, not a recording, and it cannot be played. It is stored on your PC only. It is never sent to Deepgram or an AI model, and exports, search, chat and the MCP server never include it. Settings, Speakers & People, People lets you rename, merge or forget one person, or forget everyone. With Deepgram as your engine, Deepgram still receives the audio to write the transcript, and the voice model on your PC only matches its speakers to your people. Recognize people needs the voice model, so it is not available with Web Speech or Windows Speech. Matching is a guess, and a different room or microphone can mean fewer matches.',
    },
    // docs/user-guide/audio-setup.md "Speakers in a past meeting"; import-recordings.md "Who transcribes it"; transcript-versions.md.
    {
      q: 'Can I get speakers in a meeting I already have?',
      a: 'Yes, if NexQ still has its recording. With Recognize people I’ve named on, open the meeting’s Speakers tab and press Recognize people. If the meeting has no speakers yet, NexQ listens to the saved recording on your PC with the voice model, tells the voices apart and saves the result as a new transcript version named Speakers found on this PC. It then compares each voice with the people you named, and a review, Who spoke in this meeting?, shows who it thinks is who. Nothing is saved until you press Save names, and Undo takes it back afterwards. The words stay the same, your own lines and any speaker you renamed are not touched, and the earlier version stays under Versions in case you want it back. Nothing leaves your PC. It works for a meeting recorded without speakers, an imported recording, or one you transcribed again with an engine that does not tell speakers apart. If Tell speakers apart is on and the voice model is downloaded, the speakers also start by themselves after an import or Transcribe again when the transcript has no speakers.',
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
      a: 'Windows 10 and 11 (x64), with a per-user installer that needs no admin rights. macOS 12.3 or later on Apple Silicon and Linux (x86_64) are available as betas. Intel Macs are not supported yet. Contributions are welcome. NexQ can notice a call and offer to start on Windows, on macOS 14 or later and on Linux.',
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
      a: 'You need Ubuntu 24.04 or later, Debian 13 or later, Fedora 40 or later, or another system with glibc 2.39 or newer. On the release page pick the AppImage, the .deb or the .rpm. For the AppImage, run chmod +x on it and start it. Only the AppImage updates itself; a .deb or .rpm updates when you install the newer package. NexQ needs PipeWire for the other side of the call and a keyring such as GNOME Keyring or KWallet for your API keys. Reading text from the screen needs Tesseract, which the .deb and .rpm recommend. On GNOME, a call in a browser tab is noticed in Firefox, and in other browsers only when they run under XWayland. Listening to one app only is not on Linux yet. Hide from screen share works on KDE Plasma 6.6 or later (Wayland); on other desktops, share a single window instead.',
    },
    {
      q: 'What happens to my meetings when I update to 3.0?',
      a: 'NexQ upgrades its database the first time it starts and keeps a copy of the old one for 14 days. Your meetings, documents, folders and tools all go into General, and nothing is deleted. If the upgrade can’t finish, nothing is changed, NexQ keeps working with everything in General, and it tries again the next time it starts.',
    },
    {
      q: 'How do updates work?',
      a: 'NexQ checks GitHub Releases in the background and downloads new versions quietly. When one is ready, a pill shows what’s new with an Install button, or it installs the next time you quit. It never installs during a meeting. You can turn automatic updates off or skip a version in Settings, About.',
    },
  ],
};

// ─── finalCta ───
const finalCta = {
  title: 'Walk into your next call prepared.',
  lede: 'Free, open source, and no bot joins your call. Windows, Mac and Linux.',
  download: 'Download NexQ',
  /** After the version: v3.9.0 · MIT license. */
  license: 'MIT license',
};

// ─── hero ───
// The top of the page: headline, download buttons, and the pinned "sample call" bar.
const hero = {
  /** `<br>` splits the headline in two lines. */
  title: 'Hears both sides.<br>Answers from your notes.',
  sub: 'An open-source meeting assistant for your computer. It transcribes both sides of a call live, and one key answers the question that was just asked. Each client, class or project gets a workspace for its meetings, files and notes. No bot joins. Use local models, any API, or your Claude or ChatGPT plan.',
  downloadWin: 'Download for Windows',
  downloadMac: 'Download for Mac',
  downloadLinux: 'Download for Linux',
  watchDemo: 'Watch the demo',
  /** The link goes to the releases page. */
  platforms: 'Windows 10 and 11, macOS on Apple Silicon (beta), Linux x86_64 (beta). <a:releases>Other builds</a>',
  proof: {
    ariaLabel: 'At a glance',
    /** {n} is the number of speech engines, counted from the engine list. */
    engines: '<b>{n}</b> speech engines',
    /** {n} is the number of AI providers. */
    providers: '<b>{n}</b> AI providers',
    bots: '<b>0</b> bots in your call',
    license: '<b>MIT</b> licensed',
  },
  /** The bar under the pinned overlay. {version} is the release the waveform stands for. */
  waveLabel: 'Audio of the sample call, the release waveform for v{version}. Orange is them and green is you.',
  sampleConversation: 'Sample conversation',
  pause: 'Pause the sample',
  assist: 'Assist',
  /** What the page tells you (and screen readers) as the demo moves. {question} and {text} come from the sample. */
  live: {
    wait: 'Listening to the call',
    hold: 'Question caught. Click Assist or press Space.',
    holdTouch: 'Question caught. Tap Assist.',
    run: 'Answering',
    done: 'Try another action, or keys 1 to 5 in the overlay.',
    doneTouch: 'Try another action in the overlay.',
    questionDetected: 'Question detected: {question}',
    answerSpoken: '{label} answer: {text}',
  },
};

// ─── call ───
// "Scroll through one call": the five moments (beats) of the sample call.
// `hint` is the caption under the pinned overlay while the beat is on screen. Facts keep the product names as written.
const call = {
  title: 'Scroll through one call.',
  lede: 'Follow one sample call and see what NexQ does at each moment of it.',
  a: {
    hint: 'Each side has its own language',
    title: 'Each side in its own language.',
    lede: 'Each side is transcribed on its own, so you can speak English while they speak Spanish and switch either language from the overlay.',
    fact1: 'Live translation shows under each line, from DeepL, Google, Microsoft, your own AI or offline OPUS-MT.',
    /** {engines} is a list of speech engines that detect the language: "A, B, C and D". */
    fact2: 'Some speech engines detect the language for you, such as {engines}.',
    also: '<b>Also:</b> echo cancellation keeps the other side out of your microphone, you can rename speakers, and NexQ’s own screens come in eight languages.',
  },
  b: {
    hint: 'A question becomes a card',
    title: 'The question, caught.',
    lede: 'A question from the other side becomes a card, and one click on it gets you an answer.',
    fact1: 'A question without a question mark is caught in English, German, Spanish, French, Brazilian Portuguese and Russian, by each side’s language. Chinese and Japanese too.',
    fact2: 'Auto-Answer is off by default and needs Question Detection.',
    fact3: 'With it on, NexQ answers after 1.5 seconds of quiet, or as soon as Cartesia or Deepgram Flux hear the speaker finish.',
  },
  c: {
    hint: 'One key for each action',
    title: 'One key.',
    /** {assist} is the Assist key, {first} and {last} the first and last number key, {actions} the actions they pick ("A, B, C or D"). */
    lede: '<kbd>{assist}</kbd> answers, and keys <kbd>{first}</kbd> to <kbd>{last}</kbd> pick {actions} while the overlay has focus.',
    /** {keys} is where the key combination goes. */
    fact1: '{keys} asks from any app, without switching windows.',
    fact2: 'The scope picker sets what the answer looks at: the last few minutes, since your last answer, or the whole call.',
    fact3: '{keys} lets you drag over the part of the screen you want and puts it into Ask, and you can paste images into Ask too. Both need your Claude subscription. Read screen text does the same with the text alone and works with any AI.',
  },
  d: {
    hint: 'Knowledge and Tools, in the answer',
    title: 'What it knows.',
    lede: 'An answer can use the documents, notes and folders of the meeting’s workspace, and on your Claude or ChatGPT plan it can also call your tools.',
    /** {version} is the release that brought workspaces. */
    badge: 'New in {version} · Scoped to a workspace',
    fact1: 'Documents you load are indexed locally with vector and keyword search, and work with any AI. Gemini can also cache them.',
    fact2: 'A notes folder, such as an Obsidian vault, is read only and kept up to date by NexQ. Tools are connectors to your apps (MCP servers), like a calendar, and tools that look like they change something (add, send, edit, delete) start off.',
    fact3: 'The Knowledge and Tools pills decide what an answer you ask for may use. Knowledge starts on and Tools start off. A lookup can add a few seconds, and automatic answers never use them.',
  },
  e: {
    hint: 'Hidden from the share, still on your screen',
    title: 'Gone from the share.',
    lede: 'Turn on Hide from screen share and the overlay stays on your screen but is left out of what you share, record or screenshot.',
    /** The switch's label: the app's own setting name. */
    toggle: 'Hide from screen share',
    statusOn: 'On. The overlay stays on your screen and is left out of what they see.',
    statusOff: 'Off. The overlay is in the share, so they see it too.',
    noJs: 'With Hide from screen share on, the overlay is in the first screen and not in the second.',
    fact1: '{keys} switches it. NexQ also leaves the taskbar on Windows (Alt+Tab still finds it) and the Dock and Cmd+Tab on macOS.',
    fact2: 'On Windows 10 version 2004 or later it works with the usual screen-share tools. On macOS 14 and later, some recorders built on ScreenCaptureKit can still capture it, so run a test share first.',
    fact3: 'It keeps your screen private, so check that using NexQ is allowed in your call.',
  },
};

// ─── overlay ───
// Everything the overlay recreation says: the sample conversation, the answers, and the words of the app's own screens.
// The sample conversation is invented (the page labels it "Sample conversation"): translate it freely, keeping the story
// (Dana leads hiring for design, a design-system trade-off, a slow dashboard, a second round with the CTO).
// The words that mirror the APP (ui, modes, scope, services, phases, aria) must equal that language's app catalog strings in
// src/i18n/locales/<code>/*.json (the overlay's own screens: src/overlay/*.tsx).
const overlay = {
  // ── The sample conversation ──
  /** The overlay's title (the meeting's name). Also the title of the past meeting in "After the call". */
  title: 'Design interview with Dana',
  convo: {
    /** The opening (00:00 to 00:38). The last line is the question the overlay catches. */
    hero1: 'Thanks for joining. I’m Dana, I lead hiring for the design team.',
    hero2: 'Great to meet you, Dana. Happy to be here.',
    heroQuestion: 'What was the toughest trade-off on your last project?',
    /** Beat a (02:10): the other side speaks Spanish (keep these two lines Spanish, they are the sample's foreign language), you speak your language. tr1/tr2 are the live translations shown under them, in your language. */
    a1: 'Perfecto. ¿Sigo en español? Me siento más cómoda.',
    a1Tr: 'Perfect. Shall I go on in Spanish? I feel more comfortable.',
    a2: 'Of course. I’ll keep my side in English.',
    a3: 'Cuéntame cómo trabajas con ingeniería.',
    a3Tr: 'Tell me how you work with engineering.',
    /** Beat b and c (04:40, 05:35). */
    b1: 'Good. Performance matters a lot on our product.',
    b2: 'I treat speed as a design problem too.',
    bQuestion: 'How would you make a slow dashboard with fifty charts feel fast?',
    cReply: 'Show something useful first. Load the summary at once, then stream the charts as they arrive.',
    /** Beat d and e (08:10, 09:05). */
    d1: 'We loved the portfolio.',
    d2: 'Thank you, I enjoyed talking it through.',
    dQuestion: 'Can you do a second round with our CTO next week?',
    eReply: 'Yes. Tuesday after 2 pm or Thursday morning both work.',
  },
  /** Answers. `**bold**` becomes a bold word. */
  answers: {
    Assist: 'Pick one decision and say why. **We shipped the design system before the redesign.** It cost two weeks, then every screen took days, not weeks. Close with what you would change.',
    WhatToSay: 'Say it in two sentences. **“We shipped the design system first. It slowed us by two weeks and saved us months.”**',
    Shorten: '**Two weeks slower, months faster.** We built the system first.',
    FollowUp: 'Ask Dana: **“How does the team weigh speed against consistency today?”**',
    Recap: '**So far:** Dana leads hiring for design. You introduced yourself. She asked for your toughest trade-off.',
    /** Beat c: a finished answer, mode Short. */
    shortDone: '**Show something useful first.** Load the summary at once, then stream the charts as they arrive.',
    /** Beat d: an answer that used notes and a tool. */
    notesDone: '**Yes.** Tuesday after 2 pm or Thursday morning both work. Dana’s notes say you wanted to ask about the team roadmap, so save that for round two.',
  },
  /** What the answer did with the sources (src-tauri/src/sources/activity.rs L85-111). */
  activity: {
    searching: "Searching notes for 'Dana'",
    reading: 'Reading Dana.md',
    calendar: 'Calendar: free_slots',
  },
  /** The source chips under that answer. */
  chips: { notes: 'Dana.md', tool: 'Calendar: free_slots' },

  // ── The app's words (match the app catalog) ──
  /** The action buttons: `label` is what the button shows, `name` the full action for screen readers. */
  modes: {
    Assist: { name: 'Assist', label: 'Assist' },
    WhatToSay: { name: 'What to say', label: 'Say' },
    Shorten: { name: 'Shorten', label: 'Short' },
    FollowUp: { name: 'Follow-up', label: 'F/U' },
    Recap: { name: 'Recap', label: 'Recap' },
    AskQuestion: { name: 'Ask', label: 'Ask' },
  },
  ui: {
    badge: 'ONLINE',
    /** The scenario chip (src/lib/scenarios.ts). */
    scenario: 'Interview',
    rec: 'REC',
    translate: 'Translate',
    end: 'End',
    transcript: 'Transcript',
    you: 'You',
    them: 'Them',
    /** Read aloud before a line's live translation. */
    translation: 'Translation:',
    assist: 'Assist',
    /** Read aloud after "Assist" on the question card. */
    assistThisQuestion: 'this question',
    answered: 'Answered',
    knowledge: 'Knowledge',
    tools: 'Tools',
    idleQuestion: 'Listening for questions from the other party',
    /** The Ask box (AskImages.tsx: the Claude subscription can take a pasted screenshot). */
    askPlaceholder: 'Ask or paste a screenshot',
    askLabel: 'Ask a question (sample, does not send)',
    /** The empty answer panel: "Press [Space] for AI assistance". On a touch screen it becomes a tap hint. */
    emptyPre: 'Press',
    emptyKey: 'Space',
    emptyPost: 'for AI assistance',
    emptyTap: 'Tap Assist for AI assistance',
    /** The transcript scope chip, and the picker's rows. */
    scopeDefault: 'Action default',
    scopeChosen: 'Last 5 min',
    scopeHeading: 'Focus the next answers on',
    scopeOptions: {
      actionDefault: { label: 'Action default', note: 'Claude decides from the whole meeting' },
      sinceAnswer: { label: 'Since last answer', note: 'New talk since any answer' },
      last5: { label: 'Last 5 min' },
      whole: { label: 'Whole meeting', note: 'Everything said so far' },
    },
    /** The language chip while the speech engine restarts (SideLanguagePicker.tsx). */
    restarting: 'Restarting…',
  },
  /** Language chips in the footer bar: the language codes of the sample call (you, and the other side in beat a). */
  langs: { you: 'EN', them: 'ES' },
  /** The footer bar: the AI service and the speech engine of each side. */
  services: { you: 'YOU', them: 'THEM' },
  /** The line under the progress row: model and provider, then what was sent. */
  sent: { fast: 'Haiku · Claude', deep: 'Sonnet · Claude', lines: '3 new transcript lines sent' },
  /** The answer's progress text. */
  phases: {
    sending: 'Sending…',
    waiting: 'Waiting for the first words…',
    thinking: 'Thinking…',
    writing: 'Writing…',
  },
  /** "1.4 s": the app's duration format. {n} is the number of seconds. */
  seconds: '{n} s',
  /** "1.4 s · first words 0.7 s" (AIResponsePanel.tsx). */
  timing: '{total} · first words {first}',

  // ── Accessible names ──
  aria: {
    group: 'Sample conversation, a rebuilt NexQ overlay',
    transcript: 'Transcript',
    questions: 'Detected questions',
    answer: 'AI answer',
    sourcesNext: 'Personal sources for your next answer',
    sourcesThis: 'Personal sources for this answer',
    services: 'Services',
    /** Read as the overlay's description while the first moment is on. */
    keys: 'Space answers, keys 1 to 5 pick the other actions.',
    stillQuestion: 'A detected question',
    stillActions: 'Actions and transcript scope',
    stillAnswer: 'An answer that used notes and a tool',
    activity: 'What the answer did with your sources',
    sourcesUsed: 'Sources used',
    /** A mode button when its label and name are the same: "Assist, key Space". */
    modeKey: '{name}, key {key}',
    /** ... and when they differ: "Say, What to say, key 1". */
    modeKeyLong: '{label}, {name}, key {key}',
  },

  // ── The "Hide from screen share" demo ──
  slide: {
    title: 'Design system case study',
    item1: 'Audited 140 screens',
    item2: 'Tokens before pages',
    item3: 'Shipped in six weeks',
  },
  panes: { yours: 'Your screen', theirs: 'What they see' },
};

// ─── after ───
// "Everything is still there afterwards": the past-meeting view. The app words (tab names, Summary, Actions, AI Log, "Ask about this
// meeting…") must equal that language's app catalog strings. The meeting is the same made-up interview as the demo above.
const after = {
  /** {duration} is the length of the meeting ("47:12"). */
  eyebrow: 'after {duration}',
  title: 'Everything is still there afterwards.',
  lede1: 'The interview with Dana ends at {duration}, and the work is not over. NexQ keeps the recording, with a transcript that follows it, and the notes you would otherwise write by hand.',
  /** Two links: workspace chat and memory (the guides). */
  lede2: 'Since 3.0 the meeting also has a Notes tab for the live notes you took, and its workspace remembers it. Ask across all of the workspace’s meetings with <a:chat>workspace chat</a>, and keep <a:memory>memory</a> that links back to the moment it came from.',
  lede3: 'NexQ also names the meeting from what was said, and you can rename it. A title you type is never changed. When the meeting ends it can save a copy to a folder you pick, as Markdown, SRT, WebVTT or JSON.',
  lede4: 'A recording from your phone or another app can become a meeting too: drop the file on NexQ and it gets a transcript, a summary and search. Transcribe a meeting again with another engine and every version is kept, so you can compare two word by word. Edit a line and the original stays beside it, with a mark on the line and a button to put it back. The Stats view adds up your hours, who talked, how fast each side speaks and how many action items got done, counted on your computer.',
  lede5: 'With an AI model set up, NexQ starts writing one summary for a meeting 30 seconds after it ends, which leaves time to keep that meeting out of AI first. Very short meetings, and meetings kept out of AI, get none, and you can turn the automatic summary off. With Tell speakers apart on, each voice on the other side shows as its own speaker in the Speakers tab.',
  lede6: 'A meeting you already have can get its speakers too. With Recognize people I’ve named switched on, press Recognize people on its Speakers tab: NexQ listens to the saved recording on your computer, tells the voices apart and saves the result as a new version, so the first transcript stays, then shows you who it thinks is who and saves nothing until you press Save names. The speakers also start by themselves after an import when Tell speakers apart is on, the voice model is downloaded and the transcript has no speakers. NexQ can also name a speaker it has heard before, or suggest a name, such as John?, for you to confirm. Memory suggestions can start from the meeting list’s right-click menu, and when an automatic run adds nothing, the Memory section says why.',

  /** The window. */
  windowLabel: 'Sample past meeting, Design interview with Dana, 47 minutes 12 seconds. The same made-up interview as the demo above.',
  /** "2h ago" as the app writes it, then {duration} (the length) and {n} (the number of transcript segments). */
  meta: '2h ago · {duration} · {n} segments',
  tabsLabel: 'Meeting views',
  tabs: {
    transcript: 'Transcript',
    summary: 'Summary',
    ask: 'Ask',
    ai: 'AI Log',
    actions: 'Actions',
    bookmarks: 'Bookmarks',
  },
  transcriptLabel: 'Transcript lines. Up and down arrows move between them.',
  /** The accessible name of a transcript line: "8:30 Dana: text". */
  lineLabel: '{time} {who}: {text}',
  who: { you: 'You', dana: 'Dana' },
  /** Transcript lines that are not on screen in the demo above (the first is You at 0:49, then the end of the call). */
  lines: {
    design: 'We shipped the design system before the redesign. It cost two weeks up front, and every screen after that took days.',
    wrapUp: 'That’s all from me. Any questions before we wrap up?',
    roadmap: 'Yes, about the team roadmap. Can we cover it in the second round?',
    invite: 'Of course. I’ll send the invite for the CTO round tomorrow.',
  },
  topics: {
    intro: 'Intro and trade-offs',
    engineering: 'Working with engineering',
    dashboard: 'Dashboard speed',
    secondRound: 'Second round',
  },
  bookmarks: {
    tradeoff: 'Toughest trade-off: the design system first',
    dashboard: 'A slow dashboard with fifty charts',
    secondRound: 'Second round with the CTO next week',
  },
  actions: {
    offer: 'Offer Dana Tuesday after 2 pm or Thursday morning',
    roadmap: 'Ask about the team roadmap in the second round',
    invite: 'Send the invite for the CTO round',
    /** Read aloud after a ticked action. */
    done: '(done)',
    /** The button that jumps to a moment: "Jump to 8:13". */
    jump: 'Jump to {time}',
  },
  summary: {
    p1: 'Design interview with Dana, who leads hiring for the design team. You talked through the toughest trade-off on your last project, how you work with engineering and how to make a slow dashboard feel fast. Dana asked for a second round with the CTO next week.',
    keyPoints: 'Key points',
    k1: 'Toughest trade-off: the design system came before the redesign. Two weeks slower, then days per screen.',
    k2: 'You pair with engineers from day one.',
    k3: 'A slow dashboard: show something useful first, then stream the charts.',
    k4: 'Second round with the CTO next week: Tuesday after 2 pm or Thursday morning.',
    k5: 'Your roadmap questions wait for that round.',
  },
  ask: {
    question: 'What did Dana say about the second round?',
    answer: 'She asked whether you can do a second round with the CTO next week.',
    a1: 'You offered Tuesday after 2 pm or Thursday morning.',
    a2: 'She will send the invite for the CTO round tomorrow.',
    a3: 'You asked to cover the team roadmap in that round.',
    placeholder: 'Ask about this meeting…',
  },
  log: {
    summaryLabel: 'Summary',
    summaryTitle: 'Meeting summary',
    actionsLabel: 'Actions',
    actionsTitle: 'Action items',
    askGroup: 'Ask this meeting',
    askLabel: 'Ask meeting',
    askTitle: 'What did Dana say about the second round?',
  },
  /** The player bar. */
  play: 'Play',
  pause: 'Pause',
  position: 'Playback position',
  /** The slider's value: "8:30 of 47:12". */
  positionValue: '{now} of {total}',
  caption: 'The same made-up interview as the demo above. There is no sound here: the playhead runs fast so you can watch the transcript follow it. Green lines mark topic changes, amber dots mark bookmarks.',
  /** The list beside the window: each item opens the tab it is about. */
  features: {
    transcript: { title: 'A recording that follows the transcript', text: 'Click a line to jump to that moment. Drag the waveform and the transcript scrolls with you. New recordings keep You and Them on separate tracks, and play as one mix.' },
    summary: { title: 'Summary', text: 'Written for you a moment after the meeting ends, once an AI provider is set up. You can also generate one yourself.' },
    actions: { title: 'Action items', text: 'Pulled out of the conversation with who they belong to. Tick them off.' },
    bookmarks: { title: 'Bookmarks and topic sections', text: 'Mark a moment yourself or let the AI suggest them. The green lines on the waveform are where the subject changed.' },
    ask: { title: 'Ask a past meeting', text: 'Chat with the meeting. Questions and answers are saved with it.' },
    ai: { title: 'AI Call Log', text: 'Every prompt and the answer it got, with timing, tokens and the model behind it. Summaries and action items are logged too, not only the answers you asked for.' },
  },
};

// ─── hotkeys ───
// What each shortcut does, by the ids in data/site.ts HOTKEYS. The keys themselves are not translated.
// Verified against docs/user-guide/keyboard-shortcuts.md. The action names match the overlay buttons (overlay.modes).
const hotkeys = {
  /** Between the two keys of a pair: "Ctrl or ⌘" (Windows or Mac). */
  or: 'or',
  meeting: { action: 'Start or end a meeting' },
  overlay: { action: 'Switch between overlay and dashboard' },
  assistAny: { action: 'Assist from any app', note: 'Answers without switching to NexQ.' },
  hide: { action: 'Hide from screen share' },
  capture: { action: 'Capture the screen into Ask', note: 'Claude subscription only.' },
  assist: { action: 'Assist' },
  whatToSay: { action: 'What to say' },
  shorten: { action: 'Shorten' },
  followUp: { action: 'Follow-up' },
  recap: { action: 'Recap' },
  ask: { action: 'Ask' },
};

// ─── workspaces ───
// Components/Workspaces.astro. Facts and sources: see the comment at the top of that component.
// Markup: <strong>, and links as <a:name> (the URL comes from the component).
const workspaces = {
  eyebrow: 'before 00:00',
  title: 'A workspace for every client.',
  lede: 'Keep the meetings, files and notes of one client, class or project together, and apart from everything else. NexQ now opens on your workspaces, and a call starts in the one you pick, or in your default.',
  frame: {
    alt: 'A NexQ workspace called Acme renewal. On the left, the list of workspaces and its 22 meetings. In the middle, a chat with an answer and sources. On the right, the Library, instructions, talking points and memory.',
    caption: 'A workspace in NexQ 3.0, with invented demo data.',
  },
  lead: {
    facts: [
      'Each workspace has its own <strong>meetings, chats, Library, instructions, talking points, memory and vocabulary</strong>. Every workspace gets its own waveform mark, and each meeting is a bar: taller is longer.',
      'A meeting or a chat reads only its own workspace. It also reads General, or another workspace, only when you choose. <strong>Keep separate</strong> shuts a workspace off in both directions.',
      'Updating from 2.x? Your meetings and files go into General, and NexQ keeps a copy of your old database for 14 days.',
    ],
    link: 'How workspaces work',
  },
  chat: {
    title: 'Ask the whole workspace.',
    intro: 'Ask across a workspace’s meetings, documents and folders. Every answer cites its sources, and a click opens the meeting at the moment it came from.',
    facts: [
      'The context view shows what the next answer will see, even before you ask, and what it only searched.',
      'A model that can call tools looks further itself, with read-only tools, and every step it takes is shown. A Claude or ChatGPT plan reads your meetings and folders itself. Other models get extra search words first.',
      'Lean, Balanced and Deep set how much material goes in. The room follows the model’s window and never takes more than 60 percent of it.',
      'A tool that could change something asks first: <strong>Allow once</strong> or <strong>Deny</strong>. There is no “always allow”.',
    ],
    link: 'Workspace chat and the context view',
    alt: 'Workspace chat with the context view open: a bar for each item the next answer will see, grouped as instructions and memory, meetings, documents, folders and conversation.',
  },
  talking: {
    title: 'Notes that follow your voice.',
    intro: 'Write talking points once, then read them in the meeting window. Choose <strong>Manual</strong>, <strong>Auto</strong>, or <strong>My voice</strong>, which scrolls to where you are as you speak.',
    facts: [
      'It listens only to your side, on your PC, and makes no AI request to do it.',
      'Lines you have said are ticked off. <strong>Go to</strong> offers the point you seem to be on, and you click it.',
      'It is only as good as your speech engine’s transcript. It compares words, not meaning, so keep Manual one click away.',
    ],
    link: 'Talking points and My voice',
    alt: 'The meeting window in the Presenter layout. Talking points in My voice mode are ticked as they are said, beside the assistant with its Knowledge and Tools pills.',
  },
  notes: {
    title: 'Notes and a brief, while you talk.',
    intro: '<strong>Live notes</strong> keep a tidy page of topics, decisions, tasks and questions. The <strong>brief</strong> keeps a short sheet of what the workspace already knows about the topic, with a source for each fact.',
    facts: [
      'Both are off until you turn them on, and each runs on a model of its own, with a limit per meeting.',
      'The brief goes into your live answers while it is fresh. Recap and Follow-Up also carry a short outline of the notes.',
      'You can edit any note line. NexQ never overwrites a line you edited or pinned.',
    ],
    link: 'Live notes and the brief',
    altNotes: 'The meeting window in the Notes layout: the transcript above the assistant, and live notes on the right with topics, a decision, a task and a question.',
    altBrief: 'The Brief panel: the topic being discussed and three facts from the workspace, each with a chip for the document or meeting it came from.',
  },
  memory: {
    title: 'Memory, and a Library the call can use.',
    intro: '<strong>Memory</strong> holds people, decisions, open items, facts and preferences. NexQ can suggest them after a meeting, each with a link to the moment it came from, and nothing is kept until you save it.',
    facts: [
      'The <strong>Library</strong> holds documents, notes, folders and tools. A folder is read and kept up to date on its own.',
      'In a meeting, the <strong>Knowledge</strong> and <strong>Tools</strong> pills decide what an answer may use of the workspace. Knowledge starts on, Tools start off, and a pill that is off keeps everything of its kind out.',
      'Searching and indexing happen on your PC. Only what an answer uses goes to the model you chose.',
    ],
    linkMemory: 'Memory',
    linkLibrary: 'The Library, Knowledge and Tools',
    altLibrary: 'The Library of a workspace: a pinned contract, a note, a questionnaire, a notes folder indexed with 540 files, and a connected tool.',
    altMemory: 'The Memory section of a workspace: a person, a decision, an open item, a fact and a preference, with Suggest after meetings turned on.',
  },
  more: 'More in the user guide: <a:layout>arranging the meeting window</a>, and <a:workspaces>everything a workspace can do</a>.',
};

// ─── madeFor ───
// Components/MadeFor.astro. Facts and sources: see the comment at the top of that component.
// Markup: <kbd> (rendered with the .kbd style), and links as <a:name> (the URL comes from the component).
const madeFor = {
  title: 'Made for the calls you have.',
  lede: 'Pick a scenario before the call. It shapes the AI’s live answers and the summary written after the meeting.',
  // The scenario names, by id (ids live in data/site.ts SCENARIOS). Names and purpose: src/lib/scenarios.ts.
  scenarios: {
    interview: 'Interview',
    meeting: 'Team meeting',
    lecture: 'Lecture',
    webinar: 'Webinar',
    custom: 'Your own',
  },
  // One line per scenario: what NexQ does there.
  details: {
    interview: 'Helps you answer each question, using the resume and notes you loaded, and notes the follow-ups. The summary lists every question with its answer.',
    meeting: 'Tracks decisions, action items and open questions, and who said what, so you can leave with the list.',
    lecture: 'Pulls out key concepts, definitions, examples and the questions asked, then writes study notes to review later.',
    webinar: 'Keeps the presentation’s main points and the audience Q&A while you watch, and ends with the takeaways.',
    custom: 'Write your own instructions for the AI’s live answers and for the summary, then pick the scenario for any meeting. New in 2.32.',
  },
  readGuide: 'Read the guide',
  /** Read by screen readers after "Read the guide": "Read the guide for Interview". */
  readGuideFor: 'for {name}',
  detect: {
    label: 'Call detection',
    title: 'Zoom, Teams, Meet, Webex and more offer to start NexQ',
    p1: 'When a call app starts using your microphone, a small prompt asks if you want to begin. <kbd>Enter</kbd> starts, <kbd>Esc</kbd> dismisses. For each app you can instead let NexQ start without asking, or never ask. A “Meeting started” pill has an Undo for the first minute, and when the call ends the meeting ends too, after a 30 second countdown you can cancel.',
    p2: 'NexQ checks every 3 seconds by default, and never listens to audio before a meeting starts: it only reads which app has the microphone open, and the titles of that app’s windows. GoTo, RingCentral, Whereby and Jitsi are detected too. Slack huddles, Discord, WhatsApp, Gather and Element can be switched on. It works on Windows, on macOS 14 or later and on Linux, where what it can notice in a browser depends on your desktop.',
    p3: 'Add a calendar link from Google Calendar or Outlook, and a meeting you start near an event takes its title. The home screen shows your next meeting with a Join button. NexQ only reads the calendar, and you sign in to nothing.',
    linkDetection: 'How call detection works',
    linkCalendar: 'Add your calendar',
  },
};

// ─── compare ───
// Components/Compare.astro. src: README.md "How NexQ compares". Competitor cells: each vendor's own pages, read on 24 Nov 2026.
// Vendor names (Otter.ai, Granola, Krisp) and the NexQ counts are facts and are passed in as {a} {b} {c} {nexq} {stt} {llm}.
const compare = {
  title: 'Your calls shouldn’t be a subscription.',
  lede: '{a}, {b} and {c} each come with their own engine. NexQ lets you pick your speech and AI providers, and run all of it on your own computer.',
  regionLabel: 'Comparison of {nexq} with {a}, {b} and {c}',
  caption: 'Checked Nov 2026',
  featureHeader: 'Feature',
  yes: 'Yes',
  no: 'No',
  note: 'Competitor details are from each vendor’s own pages on 24 November 2026 and change over time, so check each vendor’s own page. “Fully local option” for NexQ means choosing an on-device speech engine and a local model.',
  // Row labels, in table order.
  rows: {
    price: 'Price',
    openSource: 'Open source',
    noBot: 'Works without a meeting bot',
    local: 'Fully local option',
    providers: 'Speech engines / AI providers',
    localLlm: 'Local LLM',
    documents: 'Your own documents as context',
  },
  // Cells that are words, not Yes/No. Which cell of which row uses which is set in the component.
  cells: {
    free: 'Free',
    freePlan: 'Free plan, then paid',
    freeTrial: 'Free trial, then paid',
    desktopApp: 'Desktop app',
    paidPlan: 'Paid plan',
    fixed: 'Fixed',
    aiFromList: 'AI from a list',
    connectors: 'Connectors',
    inChat: 'In chat',
  },
};

// ─── demo ───
// Components/Demo.astro and scripts/demo-video.ts (the script reads the labels from data attributes).
const demo = {
  title: 'See the real app in a call.',
  // {version} is the app version the video was recorded on.
  lede: "This is NexQ's built-in demo mode on v{version}, playing a scripted interview. The answer is slowed down so you can read it, and the recording has no sound.",
  /** The play button. */
  play: 'Play the demo video (no sound)',
  /** The player once it is playing. */
  videoLabel: 'NexQ demo mode, a scripted conversation. No sound.',
};

// ─── ai ───
// "Your AI, your call" (#ai). Facts the section also shows (provider names, model names Haiku and Sonnet, counts) come from data/site.ts
// and the component. Where a source note exists it is in the header comment of components/YourAI.astro.
const ai = {
  title: 'Your AI, your call.',
  lede: 'NexQ does not pick a speech engine or a model for you, and it never sits between you and your provider. You decide where your words go.',
  counts: {
    stt: '{n} speech engines',
    llm: '{n} AI providers',
    translation: '{n} translation providers',
  },

  /** The dial that switches between the three panels. */
  dialLabel: 'Where your words go',
  /** Heading of one panel. {position} is that position's `labelInline`. */
  panelTitle: 'Where your words go: {position}',
  /** aria-label of the data path figure. {position} is `labelInline`, {verdict} the position's verdict. */
  flowLabel: 'Data path, {position}: {verdict}',
  /** "7 of 13" next to a list title: how many of the engines or providers belong in this position. */
  rowCount: '{n} of {total}',

  positions: {
    local: {
      label: 'All on this computer',
      /** The label inside a sentence (lowercase in English). */
      labelInline: 'all on this computer',
      tag: 'Stays here',
      verdict: 'Your audio and words stay on this computer.',
      detail:
        'Download the models once, and it all works offline. The model list shows each one’s license, languages and published accuracy, and can time a model on your PC.',
      speechNode: { title: 'Speech engine', sub: 'on this computer' },
      aiNode: { title: 'AI model', sub: 'on this computer' },
    },
    keys: {
      label: 'Your cloud keys',
      labelInline: 'your cloud keys',
      tag: 'You bring the keys',
      verdict: 'Each provider gets only what you send it, and bills you directly.',
      detail:
        'Audio goes to your speech provider, transcript text to your AI provider. Mix freely: an on-device speech engine with a cloud AI keeps your audio at home. Keys sit in the system vault.',
      speechNode: { title: 'Speech engine', sub: 'leaves: your speech provider' },
      aiNode: { title: 'AI provider', sub: 'leaves: your AI provider' },
    },
    plan: {
      label: 'Your AI plan',
      labelInline: 'your ai plan',
      tag: 'No key in NexQ',
      verdict: 'Text goes to your provider through its own tool, under your account.',
      detail:
        'Claude, ChatGPT, or the providers you use in OpenCode. You still pick any speech engine, so keep it on-device if the audio should stay home. You sign in inside each provider’s own tool.',
      speechNode: { title: 'Speech engine', sub: 'your pick, here or cloud' },
      aiNode: { title: 'Your plan', sub: 'leaves: the provider, via its own CLI' },
    },
  },

  /** The data path figure. */
  flow: {
    microphone: 'Your microphone',
    theirAudio: 'Their audio',
    audio: 'audio',
    text: 'text',
    answer: 'answer',
    youTitle: 'You',
    youSub: 'the overlay, on this computer',
  },

  rows: {
    speech: 'Speech',
    ai: 'AI',
    translation: 'Translation',
  },
  /** The speech row of "Your AI plan": any engine will do. */
  anySpeech: { name: 'Any speech engine', note: 'on this computer or in the cloud' },

  /** Short notes shown next to a provider's name in the lists, keyed by the provider's exact name (the long ones are providers.notes). */
  shortNotes: {
    Parakeet: 'includes Orukeet',
    GigaAM: 'Russian and English',
    'ORT Streaming': 'includes Nemotron and Cohere Transcribe',
    'Whisper.cpp': 'recordings only',
    'Windows Speech': 'no key, but online, Windows, your mic only',
    'Web Speech': 'no key, but cloud, your mic only',
    'Whisper API': 'OpenAI or your own server',
    'Azure MAI Streaming': 'public preview',
    'Custom endpoint': 'any OpenAI-compatible server',
    'OPUS-MT': 'offline models, downloaded once',
    'Your AI provider': 'whichever you set up',
    'Claude subscription': 'Pro or Max, no API key',
    'Codex subscription': 'ChatGPT plan, no API key',
    OpenCode: 'your OpenCode accounts, Windows, beta',
  },

  /** Claude subscription spotlight. Facts: docs/user-guide/claude-subscription.md (see the component header). */
  claude: {
    label: 'Your Claude plan, up close',
    title: 'Already pay for Claude? Use that.',
    intro: 'Pro or Max, through the official Claude Code command-line tool on your PC. No API key.',
    beta: 'Beta',
    /** The big figure, as drawn (hidden from screen readers) and as read aloud. */
    statShort: '<1 s',
    statSpoken: 'Less than 1 second',
    statLabel: 'usually, to the first words, with thinking off (the Fast default)',
    guideLink: 'Claude subscription guide',
    providersLink: 'Choosing providers',
    tableCaption: 'Fast and Deep tier defaults for the Claude subscription',
    tiers: {
      fast: 'Fast',
      deep: 'Deep',
      usedFor: 'Used for',
      model: 'Model',
      effort: 'Effort',
      thinking: 'Thinking',
      fastFor: 'Live answers: Assist, What to say, Shorten, Follow-up, Ask',
      deepFor: 'Recaps, summaries, action items, Ask this meeting',
      fastEffort: 'Low',
      deepEffort: 'Medium',
      fastThinking: 'Off',
      deepThinking: 'On',
    },
    /** {models} is the list of model names, as written. */
    tiersNote: 'Defaults. Each tier takes any model ({models}) and a higher effort, at the cost of slower answers.',
    spec: {
      signIn: { label: 'Sign-in', text: 'In Claude’s own tool. NexQ never sees your credentials.' },
      sessions: { label: 'Sessions', text: 'Warm for each meeting. After the first request, NexQ sends only the transcript that is new.' },
      thinking: { label: 'Thinking', text: 'A switch per tier here. Every other provider gets its own Auto, Off, Low or High.' },
      numbers: { label: 'Numbers', text: 'Real tokens, cost and time for each request, as Claude reports them. An estimate, since your plan covers the cost.' },
      reach: { label: 'Reach', text: 'Tools off, in an empty private folder. The exceptions are the notes folders and tools you add.' },
      fallback: { label: 'Fallback', text: 'If Claude is unavailable, NexQ answers with the provider you chose, and switches back when Claude recovers.' },
    },
  },

  /** "Other AI apps": the MCP server that comes with NexQ (docs/user-guide/other-ai-apps.md). */
  apps: {
    label: 'Other AI apps',
    title: 'Ask Claude Desktop about your meetings.',
    intro:
      'Claude Desktop, Claude Code, Cursor, Codex and OpenCode can search your meetings and read summaries and transcripts, through a small MCP server that comes with NexQ. “What did we decide about pricing last week?”',
    link: 'Use NexQ in other AI apps',
    spec: {
      off: { label: 'Off', text: 'Until you switch it on in Settings. Switching it off cuts access at once.' },
      readOnly: { label: 'Read-only', text: 'The other app can list, search and read your meetings. It can’t change, add or delete anything.' },
      closed: { label: 'Closed', text: 'It reads your saved meetings, so NexQ doesn’t have to be running.' },
      workspaces: { label: 'Workspaces', text: 'All of them, or only the ones you pick. The others don’t show up, not even in search.' },
      setup: { label: 'Setup', text: 'NexQ adds itself to the app’s settings after you confirm, and saves a dated copy of the file first.' },
      reach: { label: 'Reach', text: 'What the app reads becomes part of your chat with it, and goes to that app’s own AI service. NexQ sends nothing itself.' },
    },
  },
};

// ─── providers ───
// What each provider is, in one sentence, keyed by the provider's exact name in src/data/site.ts (names are not translated).
// Only providers with something to say have a note. The Your AI section shows the short versions (ai.shortNotes).
const providers = {
  notes: {
    stt: {
    'Parakeet': 'Includes Orukeet, a multilingual model for 25 European languages.',
    'ORT Streaming': 'Includes Nemotron streaming, English or 28 languages, and Cohere Transcribe 2 Nano, 14 languages.',
    'Whisper.cpp': 'Transcribes recordings only, not live calls.',
    'GigaAM': 'Streaming Russian and English.',
    'Windows Speech': 'No key, but the audio goes to Microsoft’s online speech service. Windows only, and only your side (the microphone).',
    'Web Speech': 'No key, but the audio goes to a cloud service. Your side (the microphone) only.',
    'Whisper API': 'OpenAI, or your own OpenAI-compatible server (for example faster-whisper on your machine).',
    'Azure MAI Streaming': 'Live transcription with Microsoft MAI-Transcribe-2-Streaming (public preview).',
    },
    llm: {
    'Custom endpoint': 'Any OpenAI-compatible server.',
    'Claude subscription': 'Your Claude Pro or Max plan, no API key.',
    'Codex subscription': 'OpenAI models through your ChatGPT plan, no API key.',
    'OpenCode': 'Beta, Windows only. Uses the provider accounts or keys you already gave OpenCode, with the models you pick. It keeps nothing of your meeting.',
    },
    translation: {
    'Your AI provider': 'Uses whichever AI provider you already set up.',
    'OPUS-MT': 'Offline models you download once.',
    },
  },
};

// ─── privacy ───
// #privacy. Each row's lead word (k), headline (h) and paragraph (p); the link rows add the link text.
// The claims and their sources are listed at the top of components/Privacy.astro.
const privacy = {
  title: 'You choose what leaves your computer.',
  lede: 'Your calls are yours, and the code is open, so you can check that instead of taking our word for it.',
  note: 'Please tell the other people on the call that you are transcribing it. Many places require it.',
  rows: {
    capture: {
      k: 'capture',
      h: 'No bot in your call.',
      p: 'NexQ captures audio on your own device, from your microphone and your system audio. Nobody is added to the meeting, so it works with any meeting app. On Windows 11 the other side can come from one app instead of everything your PC plays.',
    },
    choice: {
      k: 'choice',
      h: 'You decide where your words go.',
      p: 'A new install starts on your computer: Parakeet for both sides, and nothing goes to an online service unless you click it. Pick an online engine such as Deepgram and your audio goes to that provider. Keep both sides on an on-device engine and answer with Ollama or LM Studio, and your audio and words stay on your computer. A recording you add is sent away only if you pick a cloud engine for it.',
      link: 'How to keep it local',
    },
    speakers: {
      k: 'speakers',
      h: 'Speakers told apart on your PC.',
      p: 'Tell speakers apart is off until you turn it on. Deepgram Nova can name the people on the other side itself. For every other engine except Web Speech and Windows Speech, a 28 MB voice model (CAM++) does it on your PC, and telling voices apart sends nothing anywhere. Only on this PC never asks an online service to tell speakers apart. For a meeting you already have, the same happens from its saved recording, on your PC. The speech engine you chose is separate: an online engine still gets the audio to write the transcript.',
    },
    people: {
      k: 'people',
      h: 'Voices you name stay on your PC.',
      p: 'Recognize people I’ve named is off until you turn it on. With it on, NexQ keeps a voice signature for each person you name, so a later meeting can name them or suggest a name for you to confirm. A voice signature is a list of numbers, not a recording, and it cannot be played. It is stored on your PC and is never sent to Deepgram, to an AI model or to anyone else, and exports, search, chat and the MCP server never include it. The safety copies of NexQ’s database on your PC hold the signatures too. To forget someone, use Settings, Speakers & People, People: Forget removes one person and their signatures, and Forget everyone removes them all. Deleting a meeting deletes the signatures it holds, but what a person learned from it stays with that person until you forget them. With Deepgram as your engine, Deepgram still gets the audio to write the transcript, and the voice model on your PC only matches its speakers to your people.',
    },
    private: {
      k: 'private',
      h: 'Keep a meeting out of AI.',
      p: 'Switch it on for any meeting and that meeting is never sent to an AI model on its own. If you start something that needs AI, NexQ asks first. Workspace chats and automatic summaries never use it. You can switch it on once the meeting has ended, so the automatic summary, title and memory suggestions wait 30 seconds before they read it.',
    },
    storage: {
      k: 'storage',
      h: 'Stored on your machine.',
      p: 'Meetings, transcripts, recordings, models, memory and the search index live in a local database and folder on your computer. There is no NexQ cloud and no account. You choose how long recordings and transcripts are kept, from a day to forever, and nothing is removed unless you pick a period.',
    },
    network: {
      k: 'network',
      h: 'Works behind your proxy.',
      p: 'On a network that needs a proxy, NexQ can use the one from your system or the one you type in. It covers the AI, speech and translation services, the update download and the subscription tools NexQ starts. Ollama and LM Studio on your own computer never go through it. Web Speech and Azure MAI Streaming follow only the Windows proxy setting, whatever you pick in NexQ.',
    },
    workspaces: {
      k: 'workspaces',
      h: 'Workspaces keep material apart.',
      p: 'A meeting or a chat reads only its own workspace, and General or another workspace only when you choose. Keep separate shuts a workspace off in both directions. Searching and indexing happen on your computer, and only what an answer uses goes to the model you picked. Live notes and the brief are off until you turn them on, and they send the transcript to the model you pick for them.',
      link: 'How workspaces keep things apart',
    },
    keys: {
      k: 'keys',
      h: 'Keys in the system vault.',
      p: 'API keys, and the secrets for your personal sources, go to Windows Credential Manager, the macOS Keychain or the Linux Secret Service. They are never written to NexQ’s settings file.',
    },
    updates: {
      k: 'updates',
      h: 'Signed updates, checked models.',
      p: 'Every update is verified with an Ed25519 signature before it installs. Updates download quietly, install when you quit, and never start during a meeting. Each built-in speech model you download is checked against a SHA-256 checksum, and a damaged file is deleted.',
    },
    code: {
      k: 'code',
      h: 'Open source, MIT.',
      p: 'Read the code, check every claim on this page, or build it yourself. No account and no usage caps.',
      link: 'The code on GitHub',
    },
    tracking: {
      k: 'tracking',
      h: 'No tracking.',
      p: 'NexQ has no telemetry or analytics. Besides the providers you set up and the models you choose to download, it only contacts GitHub, to check for updates and show their release notes. This website has no analytics either.',
    },
  },
};

// ─── releases ───
// #releases. Release timeline copy. oneLiners: hand-written one-liner per version ("2.41.0"). A release without one shows its
// first changelog line. Keep each one plain and true to that release's CHANGELOG entry. A language may translate only some
// versions: a missing one falls back to the English line (data/releases.ts oneLinerOf). A key for a version that is not
// in CHANGELOG.md yet is allowed (written before the release); one for a version that never had features fails the build.
const releases = {
  title: 'Every release has its own voice.',
  lede: 'NexQ draws a waveform from each version number. The installer and the update dialog show the same one, so you can tell a release by its shape.',
  // src: CLAUDE.md "Updater" (silent background download, what's-new dialog, install on quit, never mid-meeting); CHANGELOG.md 2.35.0 "show what's new before installing"
  updates: 'Updates download quietly in the background. NexQ shows what is new before you install, installs when you quit, and never in the middle of a meeting.',
  count: '{n} releases, newest first',
  newer: 'Newer release',
  older: 'Older release',
  tablist: 'NexQ releases',
  current: 'Current',
  showAll: 'Show all {n} releases',
  showFewer: 'Show fewer releases',
  waveLabel: 'Release waveform for {version}',
  newIn: 'New in v{version}, {date}',
  more: 'and {n} more.',
  fullChangelog: 'Full changelog',
  oneLiners: {
    // CHANGELOG.md 3.10.0: voice notes (#319), screen capture and call detection on macOS and Linux (#316, #317), the list beside a past meeting (#318).
    '3.10.0': 'Speak a note into any workspace, and screen capture and call detection come to Mac and Linux.',
    // CHANGELOG.md 3.9.1: more keys in the shortcut recorder, live notes language (#299).
    '3.9.1': 'Live notes keep to the meeting’s language, and shortcuts take symbol, arrow and page keys.',
    // CHANGELOG.md 3.9.0: area picker for screen text and screenshots (#266), workspaces from another, background AI check (#268).
    '3.9.0': 'Pick a part of the screen to read or attach, start a workspace from another one, and get a heads-up when the AI isn’t answering.',
    // 3.5.0, written before the release (releases.ts skips it until CHANGELOG.md has 3.5.0). docs/user-guide/audio-setup.md ("Recognize people", "Speakers in a past meeting"),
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
  } as Record<string, string>,
};

// ─── download ───
// #download. File names (x64-setup.exe, .dmg, .AppImage), the commands and the OS names are facts and stay in the component.
// Markup in a string: <code> for a file name, <strong> for a button the visitor clicks.
const download = {
  title: 'Download NexQ',
  lede: 'Free and open source. Pick your system, run the installer, and start your next call with it open.',
  /** After the lede, when GitHub reports a count: "12k installer downloads so far." */
  installerDownloads: '{count} installer downloads so far.',
  yourSystem: 'Your system',
  beta: 'Beta',
  windows: {
    // src: README.md "Quick start" (the x64-setup.exe installer, SmartScreen, not code-signed); docs/user-guide/getting-started.md L16-27 (per-user NSIS installer, no admin rights, More info then Run anyway)
    spec: 'Windows 10 and 11, x64',
    pick: 'On the release page, pick the file that ends in <code>x64-setup.exe</code>. It is a per-user installer, so no admin rights are needed.',
    smartscreen: 'Windows may show a SmartScreen warning, because the installer is not code-signed yet. Choose <strong>More info</strong>, then <strong>Run anyway</strong>.',
    button: 'Download for Windows',
  },
  mac: {
    // src: README.md "Quick start" (Apple Silicon beta, the .dmg on the releases page, not notarized so Gatekeeper blocks it, xattr -cr, mic access); site FAQ "Which platforms are supported?"
    spec: 'macOS 12.3 or later on Apple Silicon. Intel Macs are not supported yet.',
    pick: 'On the release page, pick the file that ends in <code>.dmg</code>.',
    gatekeeper: 'The beta is not notarized, so Gatekeeper blocks the first launch. After you drag NexQ into Applications, clear the quarantine flag once:',
    microphone: 'Allow microphone access when macOS asks.',
    button: 'Download for Mac',
  },
  linux: {
    // src: README.md "Quick start" (Linux x86_64 beta: glibc 2.39 or newer, AppImage, .deb, .rpm, only the AppImage updates itself, PipeWire and a Secret Service); docs/user-guide/getting-started.md "Linux (beta)"
    spec: 'x86_64. Ubuntu 24.04+, Debian 13+, Fedora 40+ (glibc 2.39 or newer).',
    pick: 'On the release page, pick the <code>.AppImage</code>, the <code>.deb</code> (Debian, Ubuntu) or the <code>.rpm</code> (Fedora, openSUSE).',
    appimageRun: 'For the AppImage, make it executable and start it:',
    appimageUpdates: 'Only the AppImage updates itself. A .deb or .rpm updates when you install the newer package.',
    needs: 'NexQ needs PipeWire for the other side of the call and a keyring (GNOME Keyring or KWallet) for your API keys. Reading text from the screen needs Tesseract. Not on Linux yet: listening to one app only. Hide from screen share works on KDE Plasma 6.6 or later (Wayland).',
    button: 'Download for Linux',
  },
  // src: src/components/UpdateDialog.tsx L16-33 (the release wave doubles as the progress bar), scripts/nsis-release-info.mjs L60 (the installer draws releaseWave(version, 72))
  waveLine: 'Your installer shows this wave.',
  waveNote: 'It fills as NexQ installs, and the update dialog draws the same one.',
  otherBuilds: 'Other builds and checksums',
  buildFromSource: 'Build from source',
};

export const en = {
  meta,
  nav,
  common,
  footer,
  langPicker,
  banner,
  docs,
  faq,
  finalCta,
  hero,
  call,
  overlay,
  after,
  hotkeys,
  workspaces,
  madeFor,
  compare,
  demo,
  ai,
  providers,
  privacy,
  releases,
  download,
};
export default en;
