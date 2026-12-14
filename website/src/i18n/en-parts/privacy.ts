// #privacy. Each row's lead word (k), headline (h) and paragraph (p); the link rows add the link text.
// The claims and their sources are listed at the top of components/Privacy.astro.
export const privacy = {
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
      p: 'Tell speakers apart is off until you turn it on. Deepgram Nova can name the people on the other side itself. For every other engine except Web Speech and Windows Speech, a 28 MB voice model (CAM++) does it on your PC, and telling voices apart sends nothing anywhere. Only on this PC never asks an online service to tell speakers apart. Find speakers does the same for a meeting you already have, from its saved recording, on your PC. The speech engine you chose is separate: an online engine still gets the audio to write the transcript.',
    },
    people: {
      k: 'people',
      h: 'Voices you name stay on your PC.',
      p: 'Recognize people I’ve named is off until you turn it on. With it on, NexQ keeps a voice signature for each person you name, so a later meeting can name them or suggest a name for you to confirm. A voice signature is a list of numbers, not a recording, and it cannot be played. It is stored on your PC and is never sent to Deepgram, to an AI model or to anyone else, and exports, search, chat and the MCP server never include it. The safety copies of NexQ’s database on your PC hold the signatures too. To forget someone, use Settings, Audio & Devices, People: Forget removes one person and their signatures, and Forget everyone removes them all. Deleting a meeting deletes the signatures it holds, but what a person learned from it stays with that person until you forget them. With Deepgram as your engine, Deepgram still gets the audio to write the transcript, and the voice model on your PC only matches its speakers to your people.',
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
