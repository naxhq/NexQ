import { useCallback, useRef, useState } from "react";
import { X } from "lucide-react";
import type { ImageAttachment } from "../lib/types";
import {
  MAX_IMAGES,
  clipboardHasText,
  imageFilesFrom,
  imageProblem,
  prepareImage,
  canAttachImages,
  imageNote,
  imageRefusal,
  needsPngOrJpeg,
  previewSrc,
} from "../lib/imageAttachments";
import { showToast } from "../stores/toastStore";
import { useConfigStore } from "../stores/configStore";
import i18n, { useT } from "../i18n";
import { Tooltip } from "../ui";

/**
 * The Ask box placeholder. Short enough to show whole in the overlay's Ask box
 * (about 24 characters); it mentions screenshots only where they can be pasted.
 */
export function askPlaceholder(canAttach: boolean): string {
  return canAttach ? i18n.t("images:ask.attachPlaceholder") : i18n.t("images:ask.placeholder");
}

/**
 * Images pasted (Ctrl+V) into an Ask box. A paste that carries text, or no
 * image, is left alone, so plain text pastes as usual. With a provider that
 * can't carry images (see `providerReadsImages`) a pasted image is refused with
 * a hint instead of being attached and failing on send.
 */
export function useAskImages() {
  const t = useT("images");
  const [images, setImages] = useState<ImageAttachment[]>([]);
  // A request with these images is on its way: they aren't shown meanwhile.
  const [sending, setSending] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const canAttach = useConfigStore((s) => canAttachImages(s));
  // Selected as plain strings: an object built per call would never compare equal.
  const noteText = useConfigStore((s) => imageNote(s)?.text ?? "");
  const noteTone = useConfigStore((s) => imageNote(s)?.tone ?? "info");
  // Slots taken so far, including images still being prepared. A slot is reserved
  // before the (async) work starts, so a quick second paste sees it.
  const count = useRef(0);

  /**
   * Attaches image files: from a paste, or the screen-capture shortcut. The
   * provider check, the 3-image limit, the type and size checks and the
   * downscaling are the same for both. Returns whether at least one file was
   * accepted; otherwise a toast already says why.
   */
  const attach = useCallback((files: File[]): boolean => {
    if (files.length === 0) return false;
    const refusal = imageRefusal(useConfigStore.getState());
    if (refusal) {
      showToast(refusal, "warning");
      return false;
    }
    const accepted: File[] = [];
    for (const file of files) {
      const problem = imageProblem(file, count.current);
      if (problem) {
        showToast(problem, "error");
        break;
      }
      count.current += 1;
      accepted.push(file);
    }
    if (accepted.length === 0) return false;
    void (async () => {
      const onlyPngOrJpeg = needsPngOrJpeg(useConfigStore.getState().llmProvider);
      const prepared = await Promise.allSettled(accepted.map((file) => prepareImage(file, onlyPngOrJpeg)));
      const added: ImageAttachment[] = [];
      for (const result of prepared) {
        if (result.status === "fulfilled") {
          added.push(result.value);
        } else {
          count.current -= 1;
          showToast(result.reason instanceof Error ? result.reason.message : t("ask.readFailed"), "error");
        }
      }
      if (added.length > 0) {
        setImages((prev) => [...prev, ...added]);
        setAnnouncement(t("ask.attached", { count: count.current, max: MAX_IMAGES }));
      }
    })();
    return true;
  }, [t]);

  const onPaste = useCallback(
    (e: React.ClipboardEvent) => {
      // Text wins: a copy from Excel, Word or a web page also carries a picture.
      if (clipboardHasText(e.clipboardData)) return;
      const files = imageFilesFrom(e.clipboardData);
      if (files.length === 0) return;
      e.preventDefault();
      attach(files);
    },
    [attach],
  );

  const remove = useCallback((index: number) => {
    // One slot back; images still being prepared keep theirs.
    count.current = Math.max(0, count.current - 1);
    setImages((prev) => prev.filter((_, i) => i !== index));
    setAnnouncement(t("ask.removed"));
  }, [t]);

  /**
   * Drops the images that were just sent (by identity) and frees their slots;
   * one attached while the request was on its way stays.
   */
  const removeSent = useCallback((sent: ImageAttachment[]) => {
    if (sent.length === 0) return;
    count.current = Math.max(0, count.current - sent.length);
    setImages((prev) => prev.filter((image) => !sent.includes(image)));
    setAnnouncement("");
  }, []);

  const clear = useCallback(() => {
    count.current = 0;
    setImages([]);
    setAnnouncement("");
  }, []);

  return { images, sending, setSending, canAttach, note: noteText ? { text: noteText, tone: noteTone } : null, announcement, onPaste, attach, remove, removeSent, clear };
}

/**
 * The pasted images as small previews, each with a remove button, and a polite
 * announcement for screen readers when one is attached or removed.
 */
export function AskImageChips({
  images,
  onRemove,
  announcement = "",
  note = null,
}: {
  images: ImageAttachment[];
  onRemove: (index: number) => void;
  announcement?: string;
  note?: { text: string; tone: "warning" | "info" } | null;
}) {
  const t = useT("images");
  return (
    <>
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
      {images.length > 0 && note && (
        <p className={`text-meta ${note.tone === "warning" ? "text-warning" : "text-muted-foreground"}`}>{note.text}</p>
      )}
      {images.length > 0 && (
        <div role="group" className="flex flex-wrap items-center gap-1.5" aria-label={t("ask.group")}>
          {images.map((image, i) => (
            <div key={i} className="relative h-8 w-12 overflow-hidden rounded-md border border-border/30 bg-black/20">
              <img src={previewSrc(image)} alt={t("ask.imageN", { n: i + 1 })} className="h-full w-full object-cover" />
              <Tooltip content={t("ask.remove", { n: i + 1 })}>
                <button
                  type="button"
                  onClick={() => onRemove(i)}
                  className="absolute right-0 top-0 flex h-6 w-6 items-start justify-end rounded-bl-md p-0.5 text-white/80 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                  aria-label={t("ask.remove", { n: i + 1 })}
                >
                  <X className="h-3 w-3 rounded-bl-md bg-black/60 p-px hover:bg-black/80" aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
