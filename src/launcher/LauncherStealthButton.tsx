import { ScreenShare, ScreenShareOff } from "lucide-react";
import { useConfigStore } from "../stores/configStore";
import { toggleStealthMode } from "../hooks/useGlobalShortcut";
import { isLinuxPlatform } from "../lib/shortcutLabel";
import { shortcutLabelOf } from "../lib/shortcuts";
import { useKeyboardLayout } from "../lib/keyboardLayout";
import { useStealthSupported } from "../lib/stealthSupport";
import { useT } from "../i18n";
import { Tooltip } from "../ui";
import { KeyActionTip } from "./KeyActionTip";

/**
 * Stealth ("Hide from screen share") toggle for the launcher header.
 *
 * Mirrors the overlay header's stealth button so the setting can be turned
 * off from the dashboard after a meeting ends — the overlay's button is gone
 * by then, and stealth also strips both windows from the taskbar, so a
 * visible off-switch here is the reliable way back.
 */
export function LauncherStealthButton() {
  const t = useT("launcher");
  const stealthMode = useConfigStore((s) => s.stealthMode);
  const stealthShortcut = useConfigStore((s) => s.stealthShortcut);
  useKeyboardLayout();
  const shortcut = shortcutLabelOf("global", stealthShortcut);
  const supported = useStealthSupported();

  // Nothing to turn on where hiding from screen share doesn't work (most Linux desktops).
  if (!supported) return null;

  return (
    <Tooltip content={<KeyActionTip name={t("stealth.name")} shortcut={shortcut} effect={t(isLinuxPlatform() ? "help.stealthLinux" : "help.stealth")} />}>
      <button
        onClick={() => { toggleStealthMode().catch(() => {}); }}
        className={`rounded-lg p-2 transition-all duration-150 active:scale-90 cursor-pointer ${
          stealthMode
            ? "bg-primary/10 text-primary hover:bg-primary/20"
            : "text-muted-foreground/50 hover:bg-secondary hover:text-foreground"
        }`}
        aria-label={
          shortcut
            ? t(stealthMode ? "stealth.hidden" : "stealth.visible", { shortcut })
            : t(stealthMode ? "stealth.hiddenNoKey" : "stealth.visibleNoKey")
        }
        aria-pressed={stealthMode}
      >
        {stealthMode
          ? <ScreenShareOff className="h-4 w-4" aria-hidden="true" />
          : <ScreenShare className="h-4 w-4" aria-hidden="true" />}
      </button>
    </Tooltip>
  );
}
