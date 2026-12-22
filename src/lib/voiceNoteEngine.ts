// Which speech engine a voice note asks for (src-tauri/src/voice_note settles it). No store here:
// the note window reads the settings file itself.

import type { ImportProviderChoice, PartyAudioConfig } from "./types";

/** "Best model on this PC", as the setting saves it; nothing saved means "Same as your meetings". */
export const BEST_LOCAL_ENGINE = "best_local";

/** The engine of the person's own side in a meeting, with its model if it has one. */
export function meetingEngine(
  you: PartyAudioConfig | null | undefined,
  sttProvider: string | null | undefined,
  activeModels: Record<string, string> | null | undefined,
): ImportProviderChoice | null {
  const id = you?.stt_provider || sttProvider;
  if (!id) return null;
  return { id, model: (you?.stt_provider === id ? you.local_model_id : undefined) || activeModels?.[id] || null };
}
