import type { ReactNode } from "react";
import { useT } from "../i18n";
import { useShortcutLabel, useShortcutParts } from "../hooks/useShortcutLabel";
import { defaultKeyFor, shortcutDef, shortcutLabelOf, type ShortcutId } from "../lib/shortcuts";
import { Button, Kbd, SettingRow } from "../ui";
import { hotkeyRowId, openSettingsTab } from "./settingsNav";

/**
 * The place a shortcut used to be edited (General): its name and key, and a link that opens Hotkeys at
 * that row. There is one editor, on the Hotkeys page.
 */
export function ShortcutLinkRow({ id, note, label }: { id: ShortcutId; note?: ReactNode; label?: string }) {
  const t = useT("settings");
  const tApp = useT("app");
  const name = tApp(`hotkeys.names.${id}`);
  const parts = useShortcutParts(id);
  const shown = useShortcutLabel(id);
  const defaultText = shortcutLabelOf(shortcutDef(id).kind, defaultKeyFor(id));
  // An action without a key (it lost a clash) reads "Not set".
  const keys = shown || t("hotkeys.notSet");
  return (
    <SettingRow
      label={label ?? name}
      description={note ? <span className="text-warning">{note}</span> : undefined}
      help={{ body: t(`hotkeys.actions.${id}.help`, { keys: shown || defaultText, default: defaultText }), defaultValue: defaultText }}
    >
      <span className="inline-flex items-center gap-3">
        <span className="inline-flex gap-1" aria-label={keys} role="img">
          {shown ? (
            parts.map((part, i) => (
              <Kbd key={`${part}-${i}`} className="h-6 min-w-6 px-1.5">
                {part}
              </Kbd>
            ))
          ) : (
            <span className="px-1 text-sm text-muted-foreground">{keys}</span>
          )}
        </span>
        <Button size="sm" variant="quiet" aria-label={t("hotkeys.link.aria", { action: name, keys })} onClick={() => openSettingsTab("hotkeys", hotkeyRowId(id))}>
          {t("hotkeys.link.change")}
        </Button>
      </span>
    </SettingRow>
  );
}
