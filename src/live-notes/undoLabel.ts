import type { TFunction } from "i18next";

/**
 * The words on the button that takes back the last change to the notes. The store keeps a short English
 * tag for each change ("Edit", "Pin"...) only to know which one it was; the words the person reads come
 * from the catalog, one whole sentence per change, so every language orders them its own way.
 */
export function undoText(t: TFunction, tag: string | undefined): string {
  switch (tag?.toLowerCase()) {
    case "edit": return t("undo.edit");
    case "add": return t("undo.add");
    case "delete": return t("undo.delete");
    case "pin": return t("undo.pin");
    case "unpin": return t("undo.unpin");
    default: return t("undo.change");
  }
}
