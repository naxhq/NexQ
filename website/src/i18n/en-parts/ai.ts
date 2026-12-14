// "Your AI, your call" (#ai). Facts the section also shows (provider names, model names Haiku and Sonnet, counts) come from data/site.ts
// and the component. Where a source note exists it is in the header comment of components/YourAI.astro.
export const ai = {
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
    'ORT Streaming': 'includes Nemotron',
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
