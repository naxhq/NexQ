import type { NotesFolder } from "./types";
import { providerLabel } from "../models/labels";

/**
 * "Keep out of AI": a private meeting is never sent anywhere on its own. When the person starts something
 * that would send it out, the window asks first and names where it goes. These are the pieces of that ask.
 */
export type PrivateSendKind = "ai" | "translate" | "speech" | "export";

export interface PrivateSend {
  kind: PrivateSendKind;
  /** The AI model or cloud service that gets the text or the recording (the library folder for an export). */
  service: string;
}

/** The AI the person chose, named for the dialog. */
export function aiSend(llmProvider: string): PrivateSend {
  return { kind: "ai", service: providerLabel(llmProvider) };
}

const TRANSLATION_NAMES: Record<string, string> = {
  microsoft: "Microsoft Translator",
  google: "Google Translate",
  deepl: "DeepL",
};

/**
 * Where a translation sends the text, or `null` when it stays on this PC (the offline models, or an AI that runs
 * here). Same rule as `translation_sends_out` in the backend: a custom endpoint counts as sending it out.
 */
export function translationSend(provider: string, llmProvider: string): PrivateSend | null {
  if (provider === "opus-mt") return null;
  if (provider === "llm") {
    return llmProvider === "ollama" || llmProvider === "lm_studio" ? null : { kind: "translate", service: providerLabel(llmProvider) };
  }
  return { kind: "translate", service: TRANSLATION_NAMES[provider] ?? providerLabel(provider) };
}

const slashes = (path: string) => path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** The library folder the file lands in (the folder itself or any folder under it), among those the AI chats read. */
export function libraryFolderOf(filePath: string, folders: readonly NotesFolder[]): NotesFolder | null {
  const file = slashes(filePath);
  for (const folder of folders) {
    if (!folder.enabled || !folder.path) continue;
    const root = slashes(folder.path);
    if (root && (file === root || file.startsWith(`${root}/`))) return folder;
  }
  return null;
}
