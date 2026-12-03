import { useEffect, useState } from "react";
import { FileWarning, X } from "lucide-react";
import { takeStoreRecovery } from "../lib/ipc";
import type { StoreRecovery } from "../lib/types";
import i18n, { useT } from "../i18n";
import { Tooltip } from "../ui";

// What each settings file holds, in the user's words.
const FILE_HOLDS_KEY: Record<string, string> = {
  "config.json": "app:storeRecovery.holds.settings",
  "nexq-settings.json": "app:storeRecovery.holds.updatePreferences",
  "translation-config.json": "app:storeRecovery.holds.translationSettings",
};

/** The notice's text for the files that could not be read at start. */
export function recoveryText(items: StoreRecovery[]): { title: string; lines: string[] } | null {
  if (items.length === 0) return null;
  const lines = items.map((i) => {
    const holdsKey = FILE_HOLDS_KEY[i.file];
    const what = holdsKey ? i18n.t(holdsKey) : i.file;
    return i.restored ? i18n.t("app:storeRecovery.restored", { what }) : i18n.t("app:storeRecovery.reset", { what });
  });
  const kept = items.flatMap((i) => (i.kept_as ? [i.kept_as] : []));
  if (kept.length) lines.push(i18n.t("app:storeRecovery.kept", { files: kept.join(", ") }));
  return { title: items.every((i) => i.restored) ? i18n.t("app:storeRecovery.titleRestored") : i18n.t("app:storeRecovery.titleReset"), lines };
}

// The backend gives the list out once, so it is asked for once per window.
let found: Promise<StoreRecovery[]> | null = null;
const findings = () => (found ??= takeStoreRecovery().then((f) => (Array.isArray(f) ? f : []), () => []));

/** Stays until closed: it is about the user's own settings, and shown once. */
export function StoreRecoveryNotice() {
  useT("app"); // the text below is built outside React, so this keeps it in step with the language
  const [items, setItems] = useState<StoreRecovery[]>([]);

  useEffect(() => {
    let gone = false;
    void findings().then((f) => !gone && setItems(f));
    return () => {
      gone = true;
    };
  }, []);

  const text = recoveryText(items);
  if (!text) return null;
  return (
    <div>
      <div
        role="status"
        aria-live="polite"
        className="flex w-full items-start gap-3 rounded-xl border border-border/20 bg-card px-4 py-3 shadow-lg"
      >
        <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground/90">{text.title}</p>
          {text.lines.map((l) => (
            <p key={l} className="mt-1 break-words text-xs text-muted-foreground">
              {l}
            </p>
          ))}
        </div>
        <Tooltip content={i18n.t("app:common.close")}>
          <button
            onClick={() => {
              found = Promise.resolve([]);
              setItems([]);
            }}
            aria-label={i18n.t("app:common.close")}
            className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-2"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
