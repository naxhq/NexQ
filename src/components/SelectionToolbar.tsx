import { useState, useEffect, useCallback, useRef } from "react";
import { useTranslationStore } from "../stores/translationStore";
import { translateText } from "../lib/ipc";
import type { TranslationResult } from "../lib/types";
import { Languages, Copy } from "lucide-react";
import { TranslationPopup } from "./TranslationPopup";
import { ConfirmDialog, Tooltip } from "../ui";
import { useT } from "../i18n";
import { useConfigStore } from "../stores/configStore";
import { translationSend } from "../lib/privateSend";

/** Text inside a meeting kept out of AI carries this mark (see the meeting page), so a selection can tell. */
const PRIVATE_MARK = "[data-ai-private]";

export function SelectionToolbar() {
  const t = useT("app");
  const enabled = useTranslationStore((s) => s.selectionToolbarEnabled);
  const targetLang = useTranslationStore((s) => s.targetLang);
  const sourceLang = useTranslationStore((s) => s.sourceLang);
  const provider = useTranslationStore((s) => s.provider);
  const llmProvider = useConfigStore((s) => s.llmProvider);

  const [selectedText, setSelectedText] = useState("");
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [translationResult, setTranslationResult] = useState<TranslationResult | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  // The selection is from a meeting kept out of AI: a translation that leaves this PC asks first.
  const [fromPrivate, setFromPrivate] = useState(false);
  const [asking, setAsking] = useState(false);
  const askingRef = useRef(false);
  askingRef.current = asking;

  // Handle text selection
  const handleMouseUp = useCallback(() => {
    if (!enabled) return;
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    if (!text || text.length < 2) {
      // Don't dismiss immediately — let click-outside handle it
      return;
    }
    const range = sel?.getRangeAt(0);
    if (!range) return;
    const rect = range.getBoundingClientRect();
    setSelectedText(text);
    const node = range.commonAncestorContainer;
    const host = node instanceof Element ? node : node.parentElement;
    setFromPrivate(!!host?.closest(PRIVATE_MARK));
    setPosition({
      top: rect.top + window.scrollY - 40,
      left: rect.left + window.scrollX + rect.width / 2,
    });
    setTranslationResult(null);
  }, [enabled]);

  // Dismiss on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (askingRef.current) return;
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setPosition(null);
        setTranslationResult(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !askingRef.current) {
        setPosition(null);
        setTranslationResult(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  useEffect(() => {
    document.addEventListener("mouseup", handleMouseUp);
    return () => document.removeEventListener("mouseup", handleMouseUp);
  }, [handleMouseUp]);

  const send = translationSend(provider, llmProvider);
  const handleTranslate = async () => {
    if (!selectedText) return;
    const lang = targetLang || "en";
    setIsTranslating(true);
    try {
      const result = await translateText(
        selectedText,
        lang,
        sourceLang === "auto" ? undefined : sourceLang
      );
      setTranslationResult(result);
    } catch (err) {
      console.error("[SelectionToolbar] Translation failed:", err);
    } finally {
      setIsTranslating(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(selectedText);
    setPosition(null);
  };

  const translateClicked = () => {
    if (fromPrivate && send) setAsking(true);
    else void handleTranslate();
  };

  if (!position || !enabled) return null;

  return (
    <div
      ref={toolbarRef}
      className="fixed z-[9999]"
      style={{ top: position.top, left: position.left, transform: "translateX(-50%)" }}
    >
      {/* Mini toolbar */}
      <div className="flex gap-0.5 rounded-lg border border-border/40 bg-popover p-1 shadow-xl">
        <Tooltip content={t("selectionToolbar.translateHelp")}>
          <button
            onClick={translateClicked}
            disabled={isTranslating}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors disabled:opacity-50"
          >
            <Languages className="h-3 w-3" />
            {isTranslating ? "..." : t("selectionToolbar.translate")}
          </button>
        </Tooltip>
        <Tooltip content={t("selectionToolbar.copy")}>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent transition-colors"
            aria-label={t("selectionToolbar.copy")}
          >
            <Copy className="h-3 w-3" />
          </button>
        </Tooltip>
      </div>

      <ConfirmDialog
        open={asking}
        title={t("meeting:container.privateAsk.translate.title")}
        body={t("meeting:container.privateAsk.translate.body", { service: send?.service ?? "" })}
        confirmLabel={t("meeting:container.privateAsk.translate.confirm")}
        cancelLabel={t("meeting:container.privateAsk.cancel")}
        onConfirm={() => {
          setAsking(false);
          void handleTranslate();
        }}
        onCancel={() => setAsking(false)}
      />

      {/* Translation popup */}
      {translationResult && (
        <TranslationPopup
          result={translationResult}
          onClose={() => setTranslationResult(null)}
        />
      )}
    </div>
  );
}
