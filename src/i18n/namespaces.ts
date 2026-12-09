// One namespace per area of the app. A new area is one line here plus
// src/i18n/locales/en/<name>.json (the file is empty at first: `{}`).
// Strings that belong to no single area go in "common"; help copy for terms used on
// several screens goes in "help" (see src/help/glossary.ts).
export const NAMESPACES = [
  "common",
  "help",
  "settings",
  "settings-llm",
  "settings-ai",
  "settings-context",
  "settings-sources",
  "settings-translation",
  "launcher",
  "overlay",
  "workspace",
  "wizard",
  "meeting",
  "stats",
  "calendar",
  "audio",
  "app",
  "calllog",
  "chat",
  "chatContext",
  "context",
  "liveBrief",
  "liveNotes",
  "meetingTranscript",
  "talkingPoints",
  "models",
  "vocabulary",
  "connect",
  "settings-stt",
  "images",
  "settings-cli",
  "backend",
  "voice",
] as const;

export type Namespace = (typeof NAMESPACES)[number];

export const DEFAULT_NAMESPACE: Namespace = "common";
