/**
 * When each guide was first published and last changed (YYYY-MM-DD), for the Article data and the visible
 * "Updated" line in layouts/Guide.astro. Taken from `git log` of src/pages/guides/<slug>.astro. The deploy checks
 * out a single commit, so the dates cannot be read from git at build time: change `modified` here when you change
 * a guide's text, and add a line for every new guide. A guide with no line here shows no date.
 */
export const GUIDE_DATES: Record<string, { published: string; modified: string }> = {
  'workspaces-for-clients-and-projects': { published: '2026-11-26', modified: '2026-12-12' },
  'workspace-chat-with-sources': { published: '2026-11-26', modified: '2026-12-03' },
  'talking-points-that-follow-your-voice': { published: '2026-11-26', modified: '2026-11-26' },
  'live-notes-and-meeting-brief': { published: '2026-11-26', modified: '2026-11-26' },
  'meeting-memory': { published: '2026-11-26', modified: '2026-12-05' },
  'library-knowledge-and-tools': { published: '2026-11-26', modified: '2026-11-26' },
  'transcribe-both-sides-of-a-call': { published: '2026-11-24', modified: '2026-12-19' },
  'local-call-transcription-windows': { published: '2026-11-24', modified: '2026-12-17' },
  'transcribe-calls-on-a-mac': { published: '2026-11-24', modified: '2026-12-24' },
  'ollama-lm-studio-meeting-assistant': { published: '2026-11-24', modified: '2026-12-12' },
  'own-whisper-server': { published: '2026-11-24', modified: '2026-12-14' },
  'live-call-translation': { published: '2026-11-24', modified: '2026-11-26' },
  'open-source-otter-granola-alternative': { published: '2026-11-24', modified: '2026-12-24' },
  'meeting-transcription-linux': { published: '2026-12-19', modified: '2026-12-24' },
  'meeting-assistant-with-claude-or-chatgpt-plan': { published: '2026-12-19', modified: '2026-12-19' },
  'meetily-vs-nexq': { published: '2026-12-19', modified: '2026-12-24' },
  'meeting-notes-without-a-bot': { published: '2026-12-19', modified: '2026-12-24' },
  'open-source-cluely-alternative': { published: '2026-12-19', modified: '2026-12-19' },
  'private-notes-while-presenting': { published: '2026-12-19', modified: '2026-12-19' },
  'open-source-granola-alternative': { published: '2026-12-19', modified: '2026-12-24' },
  'transcribe-teams-zoom-meet-without-a-bot': { published: '2026-12-19', modified: '2026-12-24' },
  'mcp-server-for-meeting-transcripts': { published: '2026-12-20', modified: '2026-12-20' },
  'live-captions-for-any-call': { published: '2026-12-20', modified: '2026-12-20' },
  'speaker-labels-in-meeting-transcripts': { published: '2026-12-20', modified: '2026-12-20' },
  'export-meeting-transcripts-to-markdown': { published: '2026-12-20', modified: '2026-12-20' },
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-12-19" as "19 December 2026". */
export const longDate = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
