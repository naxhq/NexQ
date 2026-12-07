import { useEffect, useState, type ReactNode } from "react";
import { getCurrentWindow, type Window } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { useT } from "../i18n";
import { isMacPlatform } from "../lib/shortcutLabel";
import { cn } from "../lib/utils";
import { Tooltip } from "../ui";
import { KeyActionTip } from "../launcher/KeyActionTip";

/** Room the macOS traffic lights (drawn by the system over the bar) take at the left edge. */
const MAC_LIGHTS_PAD = "pl-[78px]";

/** One caption button: the full height of the bar, flush to the corner, square like the system's own. */
const CAPTION =
  "flex h-full w-[46px] cursor-default items-center justify-center text-muted-foreground outline-none transition-colors hover:bg-secondary hover:text-foreground ui-focus [--ui-r:0px] focus-visible:![outline-offset:-3px]";

/** Runs a window call; a missing window (a test, a plain browser) or a failed call does nothing. */
function withWindow(fn: (win: Window) => Promise<unknown>): void {
  try {
    fn(getCurrentWindow()).catch(() => {});
  } catch {
    /* no Tauri window here */
  }
}

/** Whether the window is maximized, kept in step with resizes (a maximize by double-click, the keyboard or a snap too). */
function useMaximized(enabled: boolean): boolean {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let unlisten: (() => void) | undefined;
    try {
      const win = getCurrentWindow();
      const sync = () => {
        win.isMaximized().then((m) => { if (alive) setMaximized(m); }).catch(() => {});
      };
      sync();
      win.onResized(sync).then((un) => {
        if (alive) unlisten = un;
        else un();
      }).catch(() => {});
    } catch {
      /* no Tauri window here */
    }
    return () => {
      alive = false;
      unlisten?.();
    };
  }, [enabled]);
  return maximized;
}

/**
 * The launcher's own title bar: logo and name on the left, the screen's own controls (`center`, `actions`)
 * after them, and on Windows and Linux the minimize / maximize / close buttons in the corner.
 *
 * It replaces the native bar (tauri.conf.json: no decorations). Everything that is not a control drags the
 * window and a double-click maximizes it (Tauri's injected script does both for `data-tauri-drag-region`;
 * "deep" lets a click on any plain child count, while buttons and other controls never drag).
 * On macOS the system keeps its traffic lights (titleBarStyle Overlay in tauri.macos.conf.json), so the
 * bar only leaves room for them. Closing goes through the window's close request, which hides NexQ to the tray.
 */
export function TitleBar({
  center,
  actions,
  mac = isMacPlatform(),
}: {
  /** Between the name and the actions (the "return to meeting" pill). */
  center?: ReactNode;
  /** Right of the middle, before the caption buttons. */
  actions?: ReactNode;
  mac?: boolean;
}) {
  const t = useT("common");
  const maximized = useMaximized(!mac);

  return (
    <header
      data-tauri-drag-region="deep"
      className="flex h-10 shrink-0 select-none items-stretch border-b border-border bg-background"
    >
      <div className={cn("flex min-w-0 flex-1 basis-0 items-center gap-2.5 pl-4", mac && MAC_LIGHTS_PAD)}>
        <img src="/nexq-icon.png" alt="NexQ" draggable={false} className="h-6 w-6 rounded-md" />
        <span className="text-sm font-bold tracking-tight text-foreground">NexQ</span>
      </div>

      {center && <div className="flex min-w-0 items-center px-2">{center}</div>}

      <div className="flex min-w-0 flex-1 basis-0 items-stretch justify-end">
        {actions && <div className="flex items-center gap-1 px-2">{actions}</div>}

        {!mac && (
          <div className="flex items-stretch">
            <Tooltip content={t("titleBar.minimize")}>
              <button type="button" onClick={() => withWindow((w) => w.minimize())} className={CAPTION} aria-label={t("titleBar.minimize")}>
                <Minus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </Tooltip>
            <Tooltip content={maximized ? t("titleBar.restore") : t("titleBar.maximize")}>
              <button
                type="button"
                onClick={() => withWindow((w) => (maximized ? w.unmaximize() : w.maximize()))}
                className={CAPTION}
                aria-label={maximized ? t("titleBar.restore") : t("titleBar.maximize")}
              >
                {maximized
                  ? <Copy className="h-3 w-3 -scale-x-100" strokeWidth={1.5} aria-hidden="true" />
                  : <Square className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />}
              </button>
            </Tooltip>
            <Tooltip content={<KeyActionTip name={t("titleBar.close")} effect={t("titleBar.closeEffect")} />}>
              <button
                type="button"
                onClick={() => withWindow((w) => w.close())}
                className={cn(CAPTION, "hover:bg-destructive hover:text-destructive-foreground")}
                aria-label={t("titleBar.close")}
              >
                <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </Tooltip>
          </div>
        )}
      </div>
    </header>
  );
}
