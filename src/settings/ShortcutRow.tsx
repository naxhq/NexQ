import type { ReactNode } from "react";
import { Lock, RotateCcw } from "lucide-react";
import { useT } from "../i18n";
import { cn } from "../lib/utils";
import { useKeyboardLayout } from "../lib/keyboardLayout";
import { shortcutLabelOf, shortcutParts, type ShortcutDef } from "../lib/shortcuts";
import { Button, HelpTip, IconButton, Kbd, Switch, Tooltip } from "../ui";
import { TruncatedText } from "../ui/TruncatedText";
import { hotkeyRowId } from "./settingsNav";

export interface ShortcutRowProps {
  def: ShortcutDef;
  /** The action's name, one short description and the longer help (the row's one hover help). */
  name: string;
  description: string;
  help: ReactNode;
  /** A line under the description (for example why the key does nothing right now). */
  note?: ReactNode;
  scopeLabel: string;
  /** The key now, and the key it has out of the box. */
  value: string;
  defaultValue: string;
  recording: boolean;
  /** System-wide keys: whether the key is held by NexQ (the switch gives it back to other apps). */
  on: boolean;
  onRecord: () => void;
  onCancel: () => void;
  onReset: () => void;
  onSwitch: (on: boolean) => void;
}

/**
 * One shortcut of Settings > Hotkeys: name, one line of description, where it works (a text chip), the key
 * as key caps (click to record a new one), a reset when it differs from the default and, for a key that
 * works in every app, the switch that gives it back. One hover help for the whole row; the key button
 * has none, only its name for assistive tech.
 */
export function ShortcutRow({
  def,
  name,
  description,
  help,
  note,
  scopeLabel,
  value,
  defaultValue,
  recording,
  on,
  onRecord,
  onCancel,
  onReset,
  onSwitch,
}: ShortcutRowProps) {
  const t = useT("settings");
  useKeyboardLayout(); // the caps read as the keyboard prints them
  const locked = def.kind === "fixed";
  const isGlobal = def.kind === "global";
  const changed = !locked && value !== defaultValue;
  const unset = !value && !locked;
  const keysText = unset ? t("hotkeys.notSet") : shortcutLabelOf(def.kind, value);
  const defaultText = shortcutLabelOf(def.kind, defaultValue);
  const struck = isGlobal && !on;

  return (
    <div
      id={hotkeyRowId(def.id)}
      role="group"
      aria-label={name}
      data-help-row=""
      data-flash-on-anchor=""
      className="group/row flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
    >
      <div className="min-w-[12rem] flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <TruncatedText text={name} className={cn("ui-body min-w-0 text-foreground", struck && "text-muted-foreground line-through")} />
          <span className="ui-meta shrink-0 rounded-full border border-border/40 bg-muted/40 px-1.5 py-px text-muted-foreground">{scopeLabel}</span>
          {!locked && <HelpTip label={name} body={help} defaultValue={defaultText} className="-ml-0.5" />}
        </div>
        <p className="ui-meta text-muted-foreground">{description}</p>
        {note && <p className="ui-meta mt-0.5 text-warning">{note}</p>}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {recording ? (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {t("hotkeys.cancel")}
          </Button>
        ) : (
          changed && (
            <Tooltip content={t("hotkeys.reset.row", { action: name, keys: defaultText })}>
              <IconButton aria-label={t("hotkeys.reset.row", { action: name, keys: defaultText })} onClick={onReset}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              </IconButton>
            </Tooltip>
          )
        )}

        {locked ? (
          <Tooltip content={t("hotkeys.locked")}>
            <span className="inline-flex items-center gap-1.5" tabIndex={0} aria-label={t("hotkeys.lockedAria", { action: name, keys: keysText })}>
              <span className="inline-flex gap-1">
                {shortcutParts(def.kind, value).map((part) => (
                  <Kbd key={part} className="h-6 min-w-6 px-1.5">
                    {part}
                  </Kbd>
                ))}
              </span>
              <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            </span>
          </Tooltip>
        ) : (
          <button
            type="button"
            onClick={onRecord}
            aria-label={t("hotkeys.changeFor", { action: name, keys: keysText })}
            className={cn(
              "ui-focus ui-r-md inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-1.5 transition-colors duration-150 hover:bg-accent",
              recording && "bg-primary/15 ring-1 ring-primary/30",
            )}
          >
            {recording ? (
              <span className="animate-pulse px-1 text-sm text-primary">{t("hotkeys.pressKey")}</span>
            ) : unset ? (
              <span className="px-1 text-sm text-muted-foreground">{keysText}</span>
            ) : (
              shortcutParts(def.kind, value).map((part, i) => (
                <Kbd key={`${part}-${i}`} className={cn("h-6 min-w-6 px-1.5", struck && "line-through opacity-60")}>
                  {part}
                </Kbd>
              ))
            )}
          </button>
        )}

        {/* The slot is there on every row so the key caps line up in a group. */}
        <span className="inline-flex w-8 shrink-0 justify-end">
          {isGlobal && <Switch checked={on} onChange={onSwitch} aria-label={t("hotkeys.switchAria", { action: name })} />}
        </span>
      </div>
    </div>
  );
}
