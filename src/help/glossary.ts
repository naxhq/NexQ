// The one list of terms NexQ explains. Each id has English copy in
// src/i18n/locales/en/help.json (`term`, `body`), translated in the same file of each
// language. This file holds what is not text: the ids and where "Learn more" goes.
//
// Add a term:
//   1. Add its id to GLOSSARY below (with a docs link if one helps).
//   2. Add `"<id>": { "term": "...", "body": "..." }` to locales/en/help.json.
//      Body: what it is, the trade-off, 2 sentences at most, plain words.
//   3. Use it: <Term id="<id>">word</Term>, or <HelpTip term="<id>" label="..." />, or
//      help={{ term: "<id>" }} on a SettingRow.
// Help that belongs to one control stays in that page's namespace, not here.

import { NEXQ_REPO_URL } from "../lib/links";

const DOCS = `${NEXQ_REPO_URL}/blob/main/docs/user-guide`;

export interface GlossaryEntry {
  /** "Learn more" target (opens in the browser). */
  link?: string;
}

export const GLOSSARY = {
  wer: {},
  cer: {},
  speed: {},
  liveVsFiles: { link: `${DOCS}/import-recordings.md` },
  partialFinal: {},
  latency: {},
  vad: {},
  tellingSpeakersApart: { link: `${DOCS}/audio-setup.md` },
  keyterm: { link: `${DOCS}/vocabulary.md` },
  vocabulary: { link: `${DOCS}/vocabulary.md` },
  soundFromThisPc: { link: `${DOCS}/audio-setup.md` },
  echoCancellation: { link: `${DOCS}/audio-setup.md#echo-cancellation` },
  int8: {},
  memoryPerSide: {},
  onPcVsOnline: {},
  stt: {},
  llm: { link: `${DOCS}/ai-providers.md` },
  rag: { link: `${DOCS}/rag-context.md` },
  embeddings: { link: `${DOCS}/rag-context.md` },
  mcp: { link: `${DOCS}/other-ai-apps.md` },
  cliAgent: { link: `${DOCS}/ai-providers.md` },
  workspace: { link: `${DOCS}/workspaces.md` },
  transcriptVersion: { link: `${DOCS}/transcript-versions.md` },
  editedLines: { link: `${DOCS}/edit-transcripts.md` },
  retention: { link: `${DOCS}/configuration.md#keeping-recordings-and-transcripts` },
  proxy: { link: `${DOCS}/configuration.md#network-and-proxy` },
  icsFeed: { link: `${DOCS}/calendar.md` },
  hideFromScreenShare: {},
  splitRecording: {},
  librispeechFleurs: {},
  tokens: {},
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryId = keyof typeof GLOSSARY;

export const GLOSSARY_IDS = Object.keys(GLOSSARY) as GlossaryId[];

export function isGlossaryId(id: string): id is GlossaryId {
  return Object.prototype.hasOwnProperty.call(GLOSSARY, id);
}

/** The link of a term, if it has one. */
export function glossaryLink(id: GlossaryId): string | undefined {
  return (GLOSSARY[id] as GlossaryEntry).link;
}

/** Catalog keys of a term (namespace "help"). */
export function glossaryKeys(id: GlossaryId): { term: string; body: string } {
  return { term: `${id}.term`, body: `${id}.body` };
}
