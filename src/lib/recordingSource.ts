import { convertFileSrc } from "@tauri-apps/api/core";
import { isLinuxPlatform } from "./shortcutLabel";

/** Where the player loads a recording from, and how to let it go. */
export interface RecordingSource {
  url: string;
  /**
   * The `<audio>` preload for it. "metadata" for the streamed asset URL (range requests).
   * "auto" for a Blob: it's in memory already, and with "metadata" WebKitGTK stalls after a
   * pause or a seek (play resumes at the same time and never moves).
   */
  preload: "metadata" | "auto";
  /** Frees what the URL holds (a Blob URL's memory); safe to call more than once. */
  release: () => void;
}

/**
 * The URL the player's `<audio>` element loads a recording from.
 *
 * Windows and macOS: the asset protocol URL, so a long recording is streamed with range
 * requests and never loaded into JS.
 *
 * Linux: WebKitGTK doesn't play media from a custom URI scheme. Its media stack reads the
 * first bytes of `asset://` to sniff the type, then gives up with MEDIA_ERR_SRC_NOT_SUPPORTED,
 * so the player showed and never played. `fetch` over the same protocol works (and keeps its
 * scope check), so the file is read once and played from a Blob URL. Recordings are Opus, a
 * few MB per hour.
 */
export function recordingSource(
  path: string,
  linux: boolean = isLinuxPlatform(),
  load: (url: string) => Promise<Response> = (url) => fetch(url),
): RecordingSource | Promise<RecordingSource> {
  const assetUrl = convertFileSrc(path);
  // Synchronous where nothing has to be read, so the player sets up exactly as before.
  if (!linux) return { url: assetUrl, preload: "metadata", release: () => {} };
  return blobSource(assetUrl, path, load);
}

async function blobSource(assetUrl: string, path: string, load: (url: string) => Promise<Response>): Promise<RecordingSource> {
  const response = await load(assetUrl);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = path.toLowerCase().endsWith(".wav") ? "audio/wav" : "audio/ogg";
  // slice() re-types the body without copying it into a second buffer (a long WAV is large).
  const body = await response.blob();
  const blob = body.slice(0, body.size, type);
  const url = URL.createObjectURL(blob);
  let released = false;
  return {
    url,
    preload: "auto",
    release: () => {
      if (released) return;
      released = true;
      URL.revokeObjectURL(url);
    },
  };
}
