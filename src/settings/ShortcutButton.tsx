import { useCallback, useEffect, useState } from "react";
import { showToast } from "../stores/toastStore";
import { useT } from "../i18n";
import { acceleratorFromEvent, formatShortcut, normalizeAccelerator, reservedShortcutAction } from "../lib/shortcutLabel";

interface ShortcutButtonProps {
  value: string;
  defaultValue: string;
  onChange: (accelerator: string) => void;
  /** Other user shortcuts this one must not take, with the action each belongs to. */
  others?: Record<string, string>;
  allowFunctionKeys?: boolean;
}

/**
 * A rebindable global shortcut: click, then the next Ctrl/Cmd/Alt combination
 * becomes the shortcut; Esc cancels. Always used inside a SettingRow, which gives it its help.
 */
export function ShortcutButton({ value, defaultValue, onChange, others = {}, allowFunctionKeys = false }: ShortcutButtonProps) {
  const t = useT("settings");
  const [recording, setRecording] = useState(false);

  /** The action that already uses `accel`, if any (a built-in shortcut or another binding). */
  const takenBy = useCallback(
    (accel: string) =>
      (allowFunctionKeys && accel === defaultValue ? null : reservedShortcutAction(accel)) ??
      Object.entries(others).find(([other]) => normalizeAccelerator(other) === normalizeAccelerator(accel))?.[1],
    [allowFunctionKeys, defaultValue, others],
  );

  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecording(false);
        return;
      }
      const accel = acceleratorFromEvent(e) ?? (allowFunctionKeys && /^F(?:[1-9]|1\d|2[0-4])$/.test(e.code)
        ? `${e.shiftKey ? "Shift+" : ""}${e.code}` : null);
      if (!accel) return;
      const taken = takenBy(accel);
      if (taken) {
        // Keep listening: the current binding (and the other action) stay as they are.
        showToast(t("shortcut.alreadyUsed", { keys: formatShortcut(accel), action: taken }), "error");
        return;
      }
      onChange(accel);
      setRecording(false);
      showToast(t("shortcut.set", { keys: formatShortcut(accel) }), "success");
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [recording, onChange, takenBy, t, allowFunctionKeys]);

  return (
    <div className="flex items-center gap-2">
      {value !== defaultValue && !recording && (
        <button
          type="button"
          onClick={() => {
            // Same rule as recording: the default may be in use by another action by now.
            const taken = takenBy(defaultValue);
            if (taken) {
              showToast(t("shortcut.alreadyUsed", { keys: formatShortcut(defaultValue), action: taken }), "error");
              return;
            }
            onChange(defaultValue);
          }}
          className="ui-focus cursor-pointer rounded-md px-2 py-1 text-meta text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {t("shortcut.reset")}
        </button>
      )}
      <button
        type="button"
        onClick={() => setRecording((r) => !r)}
        aria-label={recording ? t("shortcut.recordingLabel") : t("shortcut.changeLabel", { keys: formatShortcut(value) })}
        className={`ui-focus cursor-pointer rounded-lg px-2.5 py-1 font-mono text-xs transition-colors duration-150 ${
          recording ? "bg-primary/15 text-primary ring-1 ring-primary/30" : "bg-secondary/60 text-foreground hover:bg-secondary"
        }`}
      >
        {recording ? t("shortcut.pressKeys") : formatShortcut(value)}
      </button>
    </div>
  );
}
