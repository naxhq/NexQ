import { useState, useCallback, useEffect } from "react";
import { useConfigStore } from "../stores/configStore";
import { Switch } from "../ui/Switch";
import { showToast } from "../stores/toastStore";
import type { HotkeyConfig } from "../lib/types";
import {
  DEFAULT_HOTKEYS,
  HOTKEY_ACTIONS,
  OVERLAY_SINGLE_KEYS,
  hotkeyConflict,
  hotkeyFromEvent,
  hotkeysAsTaken,
} from "../lib/hotkeys";
import { formatShortcut, OVERLAY_MOUSE_SHORTCUT, screenCaptureSupported } from "../lib/shortcutLabel";
import { RotateCcw } from "lucide-react";
import { useT } from "../i18n";
import { Button, SettingRow, Tooltip } from "../ui";
import { SettingsSection } from "./SettingsSection";
import { ShortcutButton } from "./ShortcutButton";

const MODIFIER_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/;

/** The words for an in-app action: its catalog text, or the name the code gives it. */
function useActionName() {
  const t = useT("settings");
  return (id: string, fallback: string) => t(`hotkeys.names.${id}`, { defaultValue: fallback });
}

export function HotkeySettings() {
  const t = useT("settings");
  const name = useActionName();
  const hotkeys = useConfigStore((s) => s.hotkeys);
  const setHotkeys = useConfigStore((s) => s.setHotkeys);
  const assistShortcut = useConfigStore((s) => s.assistShortcut);
  const captureShortcut = useConfigStore((s) => s.captureShortcut);
  const stealthShortcut = useConfigStore((s) => s.stealthShortcut);
  const overlayMouseShortcut = useConfigStore((s) => s.overlayMouseShortcut);
  const setOverlayMouseShortcut = useConfigStore((s) => s.setOverlayMouseShortcut);
  const globalShortcutsOff = useConfigStore((s) => s.globalShortcutsOff);
  const setGlobalShortcutOn = useConfigStore((s) => s.setGlobalShortcutOn);
  // No capture shortcut where capturing isn't supported: don't list it or treat its key as taken.
  const captureSupported = screenCaptureSupported();

  const [editingKey, setEditingKey] = useState<keyof HotkeyConfig | null>(null);

  const actionLabel = useCallback(
    (id: string) => name(id, HOTKEY_ACTIONS.find((a) => a.id === id)?.label ?? id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );

  // When a row is clicked for rebinding, listen for the next key combo
  useEffect(() => {
    if (!editingKey) return;
    const label = actionLabel(editingKey);

    const handler = (e: KeyboardEvent) => {
      // Tab can't be a hotkey and must keep moving focus: stop recording, leave the key alone.
      if (e.code === "Tab") {
        setEditingKey(null);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return; // a held key (e.g. the Enter that opened this) is not a choice
      if (e.code === "Escape") {
        setEditingKey(null);
        return;
      }
      if (MODIFIER_CODES.test(e.code)) return; // keep waiting for the real key

      const combo = hotkeyFromEvent(e);
      if (!combo) {
        showToast(t("hotkeys.badKey"), "error");
        return;
      }
      const taken = hotkeyConflict(combo, editingKey, hotkeys, {
        [assistShortcut]: t("hotkeys.names.assistAnyApp"),
        ...(captureSupported ? { [captureShortcut]: t("hotkeys.names.capture") } : {}),
        [stealthShortcut]: t("hotkeys.names.stealth"),
        [overlayMouseShortcut]: t("hotkeys.other.overlayMouse"),
      });
      if (taken) {
        // Keep listening: the current binding stays as it is.
        showToast(t("hotkeys.alreadyUsed", { keys: combo, action: taken }), "error");
        return;
      }
      setHotkeys({ ...hotkeys, [editingKey]: combo });
      setEditingKey(null);
      showToast(t("hotkeys.nowIs", { action: label, keys: combo }), "success");
    };

    window.addEventListener("keydown", handler, { capture: true });
    return () => window.removeEventListener("keydown", handler, { capture: true });
  }, [editingKey, hotkeys, setHotkeys, assistShortcut, captureShortcut, captureSupported, stealthShortcut, overlayMouseShortcut, t, actionLabel]);

  const handleResetDefaults = useCallback(() => {
    setHotkeys(DEFAULT_HOTKEYS);
    setOverlayMouseShortcut(OVERLAY_MOUSE_SHORTCUT);
    setEditingKey(null);
    showToast(t("hotkeys.resetDone"), "info");
  }, [setHotkeys, setOverlayMouseShortcut, t]);

  // `global`: a system-wide key NexQ takes from every app, so it has a switch to give it back.
  const fixed: ReadonlyArray<{ id: string; keys: string; action: string; help: string; global?: string }> = [
    { id: "assistAnyApp", keys: formatShortcut(assistShortcut), action: t("hotkeys.other.assistAnyApp"), help: t("hotkeys.other.assistAnyAppHelp") },
    ...(captureSupported
      ? [{ id: "capture", keys: formatShortcut(captureShortcut), action: t("hotkeys.other.capture"), help: t("hotkeys.other.captureHelp") }]
      : []),
    { id: "stealth", keys: formatShortcut(stealthShortcut), action: t("hotkeys.other.stealth"), help: t("hotkeys.other.stealthHelp") },
    { id: "startEnd", keys: formatShortcut("CmdOrCtrl+M"), action: t("hotkeys.other.startEnd"), help: t("hotkeys.other.startEndHelp", { keys: formatShortcut("CmdOrCtrl+M") }), global: "CmdOrCtrl+M" },
    { id: "switchView", keys: formatShortcut("CmdOrCtrl+B"), action: t("hotkeys.other.switchView"), help: t("hotkeys.other.switchViewHelp", { keys: formatShortcut("CmdOrCtrl+B") }), global: "CmdOrCtrl+B" },
    { id: "settings", keys: formatShortcut("CmdOrCtrl+,"), action: t("hotkeys.other.settings"), help: t("hotkeys.other.settingsHelp", { keys: formatShortcut("CmdOrCtrl+,") }), global: "CmdOrCtrl+," },
    { id: "overlayMouse", keys: formatShortcut(overlayMouseShortcut), action: t("hotkeys.other.overlayMouse"), help: t("hotkeys.other.overlayMouseHelp"), global: OVERLAY_MOUSE_SHORTCUT },
    ...OVERLAY_SINGLE_KEYS.map((k) => ({
      id: k.id,
      keys: k.key,
      action: t("hotkeys.other.where", { action: name(k.id, k.label), where: t(`hotkeys.where.${k.id}`, { defaultValue: k.where }) }),
      help: t(`hotkeys.other.${k.id}Help`, { defaultValue: "" }),
    })),
  ];

  return (
    <div className="space-y-6">
      <SettingsSection
        title={t("hotkeys.title")}
        description={t("hotkeys.description")}
        action={
          <Tooltip content={t("hotkeys.reset.help")}>
            <Button size="sm" onClick={handleResetDefaults} aria-label={t("hotkeys.reset.aria")}>
              <RotateCcw className="h-3 w-3" aria-hidden />
              {t("hotkeys.reset.label")}
            </Button>
          </Tooltip>
        }
      >
        {/* Announces the recording state to screen readers (the region exists before its text changes). */}
        <p role="status" aria-live="polite" className="sr-only">
          {editingKey ? t("hotkeys.pressFor", { action: actionLabel(editingKey) }) : ""}
        </p>

        {HOTKEY_ACTIONS.map(({ id: action }) => {
          const isEditing = editingKey === action;
          const binding = hotkeys[action] || DEFAULT_HOTKEYS[action];
          const label = actionLabel(action);
          return (
            <SettingRow
              key={action}
              label={label}
              description={t(`hotkeys.actions.${action}.description`)}
              help={{ body: t(`hotkeys.actions.${action}.help`), defaultValue: DEFAULT_HOTKEYS[action] }}
            >
              <span className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingKey(action)}
                  aria-label={t("hotkeys.changeFor", { action: label, keys: binding })}
                  className="ui-focus cursor-pointer rounded-lg"
                >
                  {isEditing ? (
                    <span className="block animate-pulse rounded-lg bg-primary/20 px-2.5 py-1 font-mono text-primary">{t("hotkeys.pressKey")}</span>
                  ) : (
                    <kbd className="block rounded-lg bg-secondary/60 px-2 py-1 font-mono text-xs text-foreground">{binding}</kbd>
                  )}
                </button>
                {isEditing && (
                  <Button size="sm" variant="ghost" onClick={() => setEditingKey(null)}>
                    {t("hotkeys.cancel")}
                  </Button>
                )}
              </span>
            </SettingRow>
          );
        })}
      </SettingsSection>

      <SettingsSection title={t("hotkeys.other.title")} description={t("hotkeys.other.description")}>
        {fixed.map(({ id, keys, action, help, global }) => {
          const on = !global || !globalShortcutsOff.includes(global);
          return (
            <SettingRow
              key={id}
              label={action}
              help={{ body: help || t("hotkeys.other.fixedHelp") }}
              // A key that is off is struck through: it no longer belongs to NexQ.
              className={on ? undefined : "[&_label]:text-muted-foreground [&_label]:line-through"}
            >
              <span className="inline-flex items-center gap-3">
                {id === "overlayMouse" ? (
                  <ShortcutButton value={overlayMouseShortcut} defaultValue={OVERLAY_MOUSE_SHORTCUT}
                    onChange={setOverlayMouseShortcut} allowFunctionKeys
                    others={{
                      ...hotkeysAsTaken(hotkeys),
                      [assistShortcut]: t("hotkeys.names.assistAnyApp"),
                      [stealthShortcut]: t("hotkeys.names.stealth"),
                      ...(captureSupported ? { [captureShortcut]: t("hotkeys.names.capture") } : {}),
                    }}
                  />
                ) : (
                  <kbd className={`rounded-lg bg-secondary/60 px-2 py-1 font-mono text-xs ${on ? "text-foreground" : "text-muted-foreground line-through"}`}>{keys}</kbd>
                )}
                {global && (
                  <Tooltip content={help}>
                    <span className="inline-flex">
                      <Switch checked={on} onChange={(v) => setGlobalShortcutOn(global, v)} aria-label={t("hotkeys.other.switchAria", { keys })} />
                    </span>
                  </Tooltip>
                )}
              </span>
            </SettingRow>
          );
        })}
      </SettingsSection>

      <p className="ui-meta text-muted-foreground/70">{t("hotkeys.footer")}</p>
    </div>
  );
}
