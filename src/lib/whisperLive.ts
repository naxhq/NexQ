import i18n from "../i18n";

/**
 * How well a whisper.cpp model keeps up with a live meeting on a typical PC.
 * Measured: the shipped build uses plain CPU instructions, so only the smallest
 * models decode as fast as people speak. Parakeet is far faster for live use.
 */
export const whisperLiveNote = (): string => i18n.t("audio:whisper.liveNote");

const TOO_SLOW = ["small", "medium", "large-v3-turbo", "distil-large-v3"];

/** The honest reason a whisper.cpp model is Files only on most PCs, or null when it can keep up. */
export const whisperTooSlowReason = (): string => i18n.t("audio:whisper.tooSlow");

/**
 * A whisper.cpp model that does not keep up with a live meeting on most PCs. It stays
 * selectable (a fast PC may manage it, and "Check speed on this PC" says), but the lists call
 * it Files only on most PCs, with the reason, instead of Live.
 */
export function whisperTooSlowForLive(modelId: string): boolean {
  return modelId === "base" || TOO_SLOW.includes(modelId);
}

/** A short live-use label for a whisper.cpp model id ("tiny", "small", ...), or null when none applies. */
export function whisperLiveLabel(modelId: string): string | null {
  if (modelId === "tiny") return i18n.t("audio:whisper.tinyLabel");
  if (whisperTooSlowForLive(modelId)) return whisperTooSlowReason();
  return null;
}
