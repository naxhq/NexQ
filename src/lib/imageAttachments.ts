// Images pasted into the Ask box (Ctrl+V): validated, shrunk, turned into
// base64 and sent with the question. Mirrors Rust
// `llm::images::ImageAttachment`.

import i18n from "../i18n";
import type { ClaudeModelInfo, ImageAttachment, ImageSupport } from "./types";

const say = (key: string, options?: Record<string, unknown>): string => i18n.t(key, { ns: "images", ...options });

// The backend checks the same limits (`validate_images` in
// src-tauri/src/llm/images.rs): keep the two in step.

/** Image types the Claude API accepts. */
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export const MAX_IMAGES = 3;
/** Longest base64 body for one image: the API's 5 MB limit (Rust `MAX_IMAGE_BASE64_LEN`). */
export const MAX_IMAGE_BASE64_LEN = 5_242_880;
/** The long edge Claude sees (larger images are shrunk by the API anyway). */
export const MAX_IMAGE_EDGE = 1568;
/** An image this small, within the edge limit, is sent as pasted. */
export const SEND_AS_IS_BYTES = 1_500_000;
/** Largest file we try to decode: a sanity limit, before any downscaling. */
export const MAX_INPUT_BYTES = 25 * 1024 * 1024;
/** "That image is too large": said in the window's language when it is asked for. */
export const imageTooLarge = (): string => say("tooLarge");

/**
 * Whether NexQ can send images to the LLM provider at all. Pasting an image and the
 * screen-capture shortcut both depend on this. All but Claude also depend on their model, see
 * `imageVision`. Rust: `supports_images` and `stateless_takes_images`.
 */
export function providerReadsImages(provider: string): boolean {
  return ["claude_cli", "opencode_cli", "gemini", "ollama", "custom"].includes(provider);
}

/**
 * Whether the provider gets only PNG and JPEG: a GIF (its first frame) or WebP goes out as a PNG.
 * A WebP crashes the model in Ollama 0.19, and Google's pages disagree on whether Gemini takes
 * GIF. The CLI agents get the file as pasted.
 */
export function needsPngOrJpeg(provider: string): boolean {
  return provider !== "claude_cli" && provider !== "opencode_cli";
}

/** What the chosen model does with an image: reads it, cannot, or nobody says (OpenCode drops it for a text-only model). */
export type ImageVision = ImageSupport;

/** The part of the saved settings that decides it (the config store satisfies this). */
export interface ImageProviderState {
  llmProvider: string;
  llmModel?: string;
  customLlmBaseUrl?: string;
  modelImageSupport?: Record<string, ImageSupport>;
  cliAgentConfigs?: Partial<Record<string, { fast_model?: string }>>;
  cliAgentModels?: Partial<Record<string, ClaudeModelInfo[]>>;
}

/** The key of the chosen model in `modelImageSupport`, or `null` when its server isn't asked. */
export function imageSupportKey(state: ImageProviderState): string | null {
  const { llmProvider, llmModel, customLlmBaseUrl } = state;
  if (!llmModel || (llmProvider !== "ollama" && llmProvider !== "custom")) return null;
  return JSON.stringify([llmProvider, llmProvider === "custom" ? (customLlmBaseUrl ?? "") : "", llmModel]);
}

/**
 * Claude reads images. OpenCode runs many models: the one that answers a live question is the
 * Fast model, and its catalog says (`takes_images`) whether it sees images. No answer: unknown.
 * Google's model list doesn't say, but the Gemini models that answer text read images; the same key
 * also lists others (Gemma), some of them text only. Ollama and a custom server are asked
 * (`watchImageSupport`).
 */
export function imageVision(state: ImageProviderState): ImageVision {
  if (state.llmProvider === "claude_cli") return "reads";
  if (state.llmProvider === "gemini") return state.llmModel?.startsWith("gemini-") ? "reads" : "unknown";
  if (state.llmProvider === "ollama" || state.llmProvider === "custom") {
    const key = imageSupportKey(state);
    return (key && state.modelImageSupport?.[key]) || "unknown";
  }
  if (state.llmProvider !== "opencode_cli") return "blind";
  const fast = state.cliAgentConfigs?.opencode_cli?.fast_model;
  const takes = state.cliAgentModels?.opencode_cli?.find((m) => m.value === fast)?.takes_images;
  return takes === true ? "reads" : takes === false ? "blind" : "unknown";
}

/** Whether an image may be attached now: the provider carries images and its model is not known to be blind. */
export function canAttachImages(state: ImageProviderState): boolean {
  return providerReadsImages(state.llmProvider) && imageVision(state) !== "blind";
}

/** Why an image is refused, or `null` when it can be attached. */
export function imageRefusal(state: ImageProviderState): string | null {
  if (!providerReadsImages(state.llmProvider)) return say("needProvider");
  if (imageVision(state) === "blind") return say("blind");
  return null;
}

/** The note under attached images: a model that cannot see them, or may not (OpenCode then drops them). */
export function imageNote(state: ImageProviderState): { tone: "warning" | "info"; text: string } | null {
  const vision = imageVision(state);
  if (!providerReadsImages(state.llmProvider) || vision === "reads") return null;
  if (vision === "blind") return { tone: "warning", text: say("blind") };
  return { tone: "info", text: say(state.llmProvider === "opencode_cli" ? "drops" : "mayNotRead") };
}

/** Why `file` can't be attached, or `null` when it can. */
export function imageProblem(file: { type: string; size: number }, already: number): string | null {
  if (already >= MAX_IMAGES) return say("tooMany", { count: MAX_IMAGES });
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) return say("wrongType");
  if (file.size > MAX_INPUT_BYTES) return imageTooLarge();
  return null;
}

/** `width` x `height` scaled down (never up) so the long edge is at most `max`. */
export function fitWithin(width: number, height: number, max = MAX_IMAGE_EDGE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Length of the base64 text for `bytes` bytes. */
export function base64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4;
}

/** Draws the decoded image at `width` x `height` and encodes it; null when the browser can't. */
function encode(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  type: "image/png" | "image/jpeg",
  quality?: number,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  if (type === "image/jpeg") {
    // JPEG has no transparency: paint white under it.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * A pasted image ready to send: as pasted when it is small, else shrunk to a
 * long edge of 1568 px and re-encoded (PNG for PNG, GIF and WebP; JPEG at 0.9
 * for JPEG, and for a PNG still too big), so one image stays well under the
 * API's 5 MB / 8000 px limits. With `onlyPngOrJpeg` a small GIF or WebP is re-encoded too.
 * Throws an `Error` with a message to show.
 */
export async function prepareImage(file: File, onlyPngOrJpeg = false): Promise<ImageAttachment> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(say("ask.readFailed"));
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const resized = width !== bitmap.width || height !== bitmap.height;
    const asPasted = !onlyPngOrJpeg || file.type === "image/png" || file.type === "image/jpeg";
    if (asPasted && !resized && file.size <= SEND_AS_IS_BYTES) return await readImage(file);

    const primary = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
    let blob = await encode(bitmap, width, height, primary, primary === "image/jpeg" ? 0.9 : undefined);
    let type: string = primary;
    if (blob && base64Length(blob.size) > MAX_IMAGE_BASE64_LEN && primary === "image/png") {
      blob = await encode(bitmap, width, height, "image/jpeg", 0.9);
      type = "image/jpeg";
    }
    if (!blob) throw new Error(say("ask.readFailed"));
    if (base64Length(blob.size) > MAX_IMAGE_BASE64_LEN) throw new Error(imageTooLarge());
    return await readImage(new File([blob], "image", { type }));
  } finally {
    bitmap.close?.();
  }
}

/**
 * Whether the clipboard carries text. Copies from Excel, Word or a web page
 * bring a rendered picture along with their text; that is a text paste, not a
 * screenshot, so the picture must not be attached.
 */
export function clipboardHasText(data: DataTransfer | null): boolean {
  if (!data) return false;
  try {
    return data.getData("text/plain").trim().length > 0;
  } catch {
    return false;
  }
}

/** The image files on a clipboard (a screenshot arrives as one `image/png` item). */
export function imageFilesFrom(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files: File[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  return files;
}

/** Reads `file` as a base64 attachment (no `data:` prefix). */
export function readImage(file: File): Promise<ImageAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error(say("ask.readFailed")));
    reader.onload = () => {
      const url = String(reader.result ?? "");
      const comma = url.indexOf(",");
      if (comma < 0) {
        reject(new Error(say("ask.readFailed")));
        return;
      }
      resolve({ media_type: file.type, data: url.slice(comma + 1) });
    };
    reader.readAsDataURL(file);
  });
}

/** The `src` that shows an attachment in an `<img>`. */
export function previewSrc(image: ImageAttachment): string {
  return `data:${image.media_type};base64,${image.data}`;
}
