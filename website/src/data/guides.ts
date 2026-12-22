/**
 * The guides: plain how-to pages that answer one question each, so people who search for it find it.
 * Each slug has a page in src/pages/guides/. The footer, the guides index and "More guides" read this list.
 * Facts follow the same rule as site.ts: README.md, docs/user-guide/ or the app source.
 */
export interface Guide {
  slug: string;
  /** Short name for links. */
  label: string;
  /** Page heading, and the <title> before " | NexQ". */
  title: string;
  /** Meta description, 160 characters at most (checked in Layout.astro). */
  description: string;
}

export const GUIDES: Guide[] = [
  {
    slug: 'workspaces-for-clients-and-projects',
    label: 'Workspaces for clients, classes and projects',
    title: 'Workspaces: Keep Each Client, Class or Project Apart',
    description:
      'Give each client, class or project its own meetings, files, notes and memory, and keep them apart. How to make one, what is shared, and what an update does.',
  },
  {
    slug: 'workspace-chat-with-sources',
    label: 'Ask across your meetings (workspace chat)',
    title: 'Ask Across Your Meetings and Files, With Sources',
    description:
      'Ask a question across a workspace’s meetings, documents and folders and get an answer with sources. The context view, the depth setting and what leaves your PC.',
  },
  {
    slug: 'talking-points-that-follow-your-voice',
    label: 'Talking points that follow your voice',
    title: 'Talking Points That Follow Your Voice During a Call',
    description:
      'Read your notes in the meeting window and let them scroll as you speak. Manual, Auto and My voice, ticking off what you said, and the honest limits.',
  },
  {
    slug: 'live-notes-and-meeting-brief',
    label: 'Live notes and the meeting brief',
    title: 'Live Meeting Notes and a Brief From Your Own Files',
    description:
      'Turn on live notes, and a brief that surfaces what your workspace already knows about the topic. Settings, limits, cost and what is sent to the model.',
  },
  {
    slug: 'meeting-memory',
    label: 'Memory for a workspace',
    title: 'Meeting Memory: Facts Your Assistant Keeps, You Approve',
    description:
      'Keep people, decisions, open items and preferences in a workspace. NexQ suggests them after a meeting with a link to the moment, and you save what is right.',
  },
  {
    slug: 'library-knowledge-and-tools',
    label: 'Library: documents, folders and tools',
    title: 'The Library: Documents, Notes, Folders and Tools for Your AI',
    description:
      'Add documents, notes, folders and tools to a workspace, and choose per answer what the AI may use with the Knowledge and Tools pills. Setup and privacy.',
  },
  {
    slug: 'transcribe-both-sides-of-a-call',
    label: 'Transcribe both sides of a call',
    title: 'Transcribe Both Sides of a Call: Mic and System Audio',
    description:
      'Record and transcribe your voice and the other side as two streams, with no bot. Windows, Mac and Linux. Works with Zoom, Teams and Meet. Free and open source.',
  },
  {
    slug: 'local-call-transcription-windows',
    label: 'Transcribe calls locally on Windows',
    title: 'Transcribe Zoom and Teams Calls Offline on Windows',
    description:
      'Free, open-source call transcription on your own PC with Parakeet or Sherpa-ONNX. No bot, no account. What to download, what to set, and what still goes online.',
  },
  {
    slug: 'transcribe-calls-on-a-mac',
    label: 'Transcribe calls on a Mac',
    title: 'Transcribe Calls on a Mac Without a Bot or Audio Driver',
    description:
      'Transcribe Zoom, Teams or Meet calls on an Apple Silicon Mac, both sides, with a local speech engine. Setup, permissions and what the beta lacks.',
  },
  {
    slug: 'meeting-transcription-linux',
    label: 'Meeting transcription on Linux',
    title: 'Meeting Transcription on Linux: Local, Both Sides, Free',
    description:
      'Transcribe both sides of Zoom, Teams or Meet calls on Linux with local Parakeet, no bot. AppImage, deb or rpm, PipeWire, and what the beta still lacks.',
  },
  {
    slug: 'ollama-lm-studio-meeting-assistant',
    label: 'Meeting assistant with Ollama or LM Studio',
    title: 'Ollama Meeting Assistant: Live Answers From a Local Model',
    description:
      'Free, open-source meeting assistant that runs on Ollama or LM Studio. It hears both sides of a call and answers from your notes. Setup, model sizes and limits.',
  },
  {
    slug: 'own-whisper-server',
    label: 'Use your own Whisper server',
    title: 'Live Transcription With faster-whisper or whisper.cpp',
    description:
      'Transcribe both sides of a call live through your own faster-whisper (Speaches), whisper.cpp or OpenAI-compatible server. Windows, Mac and Linux.',
  },
  {
    slug: 'live-call-translation',
    label: 'Translate a call live',
    title: 'Translate a Call Live, Offline or With Your Own Key',
    description:
      'See a translation under each line of a call as it happens. Offline between English and 11 languages with OPUS-MT, or with DeepL, Google or an LLM.',
  },
  {
    slug: 'open-source-otter-granola-alternative',
    label: 'Open-source alternatives to Otter and Granola',
    title: 'Open-Source Alternatives to Otter and Granola',
    description:
      'NexQ, Meetily and anarlog next to Otter and Granola: where the audio goes, whether a bot joins, and which one fits you. Checked November 2026.',
  },
  {
    slug: 'meeting-assistant-with-claude-or-chatgpt-plan',
    label: 'Use your Claude or ChatGPT plan in a call',
    title: 'Meeting Assistant With Your Claude or ChatGPT Plan, No API Key',
    description:
      'Use the Claude or ChatGPT subscription you already pay for as the AI in a live meeting assistant, with no API key. Setup for Claude and Codex, limits, privacy.',
  },
  {
    slug: 'meetily-vs-nexq',
    label: 'Meetily vs NexQ',
    title: 'Meetily vs NexQ: Open-Source Meeting Assistants Compared',
    description:
      'Meetily and NexQ side by side: license, platforms, local speech, AI models and live answers, and when Meetily is the better pick. Checked December 2026.',
  },
  {
    slug: 'meeting-notes-without-a-bot',
    label: 'Meeting notes without a bot',
    title: 'Meeting Notes Without a Bot: A Fireflies or Otter Alternative',
    description:
      'Get a transcript and notes without a bot joining the call: how capture on your own computer works, local or cloud choices, honest limits. Checked December 2026.',
  },
  {
    slug: 'open-source-cluely-alternative',
    label: 'Open-source Cluely alternative',
    title: 'An Open-Source Cluely Alternative: Free, and Honest About Limits',
    description:
      'NexQ is a free, MIT-licensed assistant for meetings, sales calls and interview practice. How it differs from Cluely, and why it never claims to be undetectable.',
  },
  {
    slug: 'private-notes-while-presenting',
    label: 'Private notes while presenting',
    title: 'Private Presenter Notes That Stay Out of Your Screen Share',
    description:
      'Read your notes in the meeting window while you present, let them follow your voice, and hide them from the share. Setup, a test share, and platform limits.',
  },
  {
    slug: 'open-source-granola-alternative',
    label: 'Open-source Granola alternative',
    title: 'An Open-Source Granola Alternative for Windows, Mac and Linux',
    description:
      'NexQ and Granola compared: price, where the audio goes, your own AI model, Linux, and when Granola is the better pick. Checked December 2026.',
  },
  {
    slug: 'transcribe-teams-zoom-meet-without-a-bot',
    label: 'Transcribe Teams, Zoom or Meet without a bot',
    title: 'Transcribe a Teams, Zoom or Meet Call Without a Bot',
    description:
      'Transcribe Teams, Zoom or Google Meet calls without a bot, on Windows, Mac or Linux: the same steps for each app, notes for each, and what differs by system.',
  },
  {
    slug: 'mcp-server-for-meeting-transcripts',
    label: 'Ask your meetings from Claude or Cursor (MCP)',
    title: 'MCP Server for Meeting Transcripts: Ask Claude or Cursor',
    description:
      'Let Claude Desktop, Claude Code, Cursor or Codex search and read your NexQ meetings through a local, read-only MCP server. Four tools, setup and what is shared.',
  },
  {
    slug: 'live-captions-for-any-call',
    label: 'Live captions for any call',
    title: 'Live Captions for Any Call on Windows, Mac or Linux',
    description:
      'Live captions for Zoom, Teams, Meet or any video, both sides, with speech recognised on your PC. For hard of hearing and non-native speakers. Honest limits.',
  },
  {
    slug: 'speaker-labels-in-meeting-transcripts',
    label: 'Speaker labels in meeting transcripts',
    title: 'Who Said What: Speaker Labels in Local Meeting Transcripts',
    description:
      'Tell the people on a call apart as Speaker 1, 2 and 3 on your own PC, fix a line, and remember names between meetings. What it gets wrong, what stays private.',
  },
  {
    slug: 'export-meeting-transcripts-to-markdown',
    label: 'Export meetings to Markdown, SRT or JSON',
    title: 'Export Meeting Transcripts to Markdown, SRT, VTT or JSON',
    description:
      'Save a meeting as Markdown, SRT, WebVTT or JSON, by hand or into a folder after every meeting, and use the files in Obsidian. What each holds, and the limits.',
  },
];

export const guideBySlug = (slug: string): Guide => {
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) throw new Error(`guides.ts: no guide with slug "${slug}"`);
  return g;
};
