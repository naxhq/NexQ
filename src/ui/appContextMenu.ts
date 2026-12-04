import i18n from "../i18n";
import { formatShortcut } from "../lib/shortcutLabel";
import type { MenuItemSpec } from "./Menu";
import { openContextMenu, pointOf } from "./contextMenuStore";

/**
 * No window of the app shows the WebView's own menu (Back, Refresh, Save as, Print, Inspect). A right-click
 * or the Menu key is caught once, here, for the whole document:
 *   - a part of the screen that handled it itself (the transcript, the dock tabs, a meeting row) went first
 *     and called preventDefault, so it is left alone;
 *   - a text field gets Cut, Copy, Paste and Select all;
 *   - selected text anywhere gets Copy;
 *   - anything else gets no menu at all.
 */

const TEXT_INPUT_TYPES = new Set(["text", "search", "email", "url", "tel", "number", "password", ""]);

/** A box the person types into: a text input, a textarea, or an editable region (the notes editor). */
export function editableOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const input = target.closest("input,textarea");
  if (input instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(input.type) ? input : null;
  if (input instanceof HTMLTextAreaElement) return input;
  const rich = target.closest<HTMLElement>('[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"],[role="textbox"]');
  return rich && (rich.isContentEditable || rich.getAttribute("role") === "textbox") ? rich : null;
}

function isTextField(el: HTMLElement): el is HTMLInputElement | HTMLTextAreaElement {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
}

function selectedTextIn(el: HTMLElement): string {
  if (isTextField(el)) {
    const { selectionStart: a, selectionEnd: b } = el;
    return a !== null && b !== null && a !== b ? el.value.slice(a, b) : "";
  }
  return window.getSelection()?.toString() ?? "";
}

function insertText(el: HTMLElement, text: string): void {
  el.focus();
  // execCommand fires the same input events typing does, so controlled inputs and the editor see it.
  if (document.execCommand?.("insertText", false, text)) return;
  if (isTextField(el)) {
    el.setRangeText(text, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    document.execCommand?.("copy");
  }
}

/** Cut, Copy, Paste and Select all for one field, with the shortcut shown and what cannot apply greyed out. */
export function editMenuItems(el: HTMLElement): MenuItemSpec[] {
  const t = (k: string) => i18n.t(`common:contextMenu.${k}`);
  const secret = el instanceof HTMLInputElement && el.type === "password";
  const readOnly = isTextField(el) ? el.readOnly || el.disabled : !el.isContentEditable;
  const selected = selectedTextIn(el);
  const hasText = isTextField(el) ? el.value.length > 0 : (el.textContent ?? "").length > 0;
  const range = !isTextField(el) && window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0).cloneRange() : null;
  const back = () => {
    el.focus();
    if (range) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  };
  return [
    {
      id: "cut",
      label: t("cut"),
      hint: formatShortcut("CmdOrCtrl+X"),
      disabled: readOnly || secret || selected === "",
      onSelect: () => {
        back();
        void copyText(selected).then(() => {
          back();
          if (!document.execCommand?.("delete") && isTextField(el)) {
            el.setRangeText("", el.selectionStart ?? 0, el.selectionEnd ?? 0, "end");
            el.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
      },
    },
    {
      id: "copy",
      label: t("copy"),
      hint: formatShortcut("CmdOrCtrl+C"),
      disabled: secret || selected === "",
      onSelect: () => void copyText(selected),
    },
    {
      id: "paste",
      label: t("paste"),
      hint: formatShortcut("CmdOrCtrl+V"),
      disabled: readOnly,
      onSelect: () => {
        back();
        navigator.clipboard
          ?.readText()
          .then((text) => text && insertText(el, text))
          .catch(() => undefined);
      },
    },
    {
      id: "selectAll",
      label: t("selectAll"),
      hint: formatShortcut("CmdOrCtrl+A"),
      separatorBefore: true,
      disabled: !hasText,
      onSelect: () => {
        el.focus();
        if (isTextField(el)) el.select();
        else document.execCommand?.("selectAll");
      },
    },
  ];
}

/** Copy for text selected outside a field. */
export function selectionMenuItems(text: string): MenuItemSpec[] {
  return [
    {
      id: "copy",
      label: i18n.t("common:contextMenu.copy"),
      hint: formatShortcut("CmdOrCtrl+C"),
      onSelect: () => void copyText(text),
    },
  ];
}

/** What the document-wide handler does with one `contextmenu` event. Exported for tests. */
export function handleContextMenuEvent(e: MouseEvent): void {
  // A screen that has its own menu handled it first.
  if (e.defaultPrevented) return;
  e.preventDefault();
  const at = pointOf(e);
  const field = editableOf(e.target);
  if (field) {
    openContextMenu({ ...at, label: i18n.t("common:contextMenu.label"), items: editMenuItems(field), returnTo: field });
    return;
  }
  const picked = window.getSelection()?.toString() ?? "";
  if (picked.trim() !== "") {
    const returnTo = e.target instanceof HTMLElement ? e.target : null;
    openContextMenu({ ...at, label: i18n.t("common:contextMenu.label"), items: selectionMenuItems(picked), returnTo });
  }
}

/** Install once per window. Returns the cleanup (tests). */
export function installAppContextMenu(target: Document = document): () => void {
  target.addEventListener("contextmenu", handleContextMenuEvent);
  return () => target.removeEventListener("contextmenu", handleContextMenuEvent);
}
