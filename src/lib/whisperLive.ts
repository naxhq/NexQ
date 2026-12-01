/**
 * How well a whisper.cpp model keeps up with a live meeting on a typical PC.
 * Measured: the shipped build uses plain CPU instructions, so only the smallest
 * models decode as fast as people speak. Parakeet is far faster for live use.
 */
export const WHISPER_LIVE_NOTE = "Can lag behind on most PCs. Parakeet is faster for live.";

const TOO_SLOW = ["small", "medium", "large-v3-turbo", "distil-large-v3"];

/** A short live-use label for a whisper.cpp model id ("tiny", "small", ...), or null when none applies. */
export function whisperLiveLabel(modelId: string): string | null {
  if (modelId === "tiny") return "May keep up on fast PCs";
  if (modelId === "base") return "Too slow for live on most PCs";
  if (TOO_SLOW.includes(modelId)) return "Too slow for live on most PCs";
  return null;
}
