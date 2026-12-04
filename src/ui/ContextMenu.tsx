import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Check } from "lucide-react";
import { cn } from "../lib/utils";
import { Portal, placeBox, useDismiss, useMeasured } from "./portal";
import { closeContextMenu, useContextMenuStore } from "./contextMenuStore";
import { Tooltip } from "./Tooltip";

/**
 * The app's own context menu, drawn with the look of `Menu`: Up, Down, Home, End and typing move,
 * Enter or Space chooses, Escape closes and gives focus back. One host per window; anything opens it
 * with `openContextMenu`. It never shows the WebView's menu.
 */
export function ContextMenuHost() {
  const request = useContextMenuStore((s) => s.open);
  if (!request) return null;
  return <OpenMenu key={`${request.x}:${request.y}:${request.label}`} request={request} />;
}

function OpenMenu({ request }: { request: NonNullable<ReturnType<typeof useContextMenuStore.getState>["open"]> }) {
  const { items, label, x, y, returnTo } = request;
  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const typed = useRef({ text: "", at: 0 });
  const menuId = useId();
  const { setEl, size } = useMeasured<HTMLDivElement>(items);
  const enabled = useCallback(() => items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0), [items]);
  const [active, setActive] = useState(() => enabled()[0] ?? 0);

  const close = useCallback(
    (restore: boolean) => {
      closeContextMenu();
      if (restore) returnTo?.focus?.({ preventScroll: true });
    },
    [returnTo],
  );

  useDismiss(true, [listRef], () => close(false));

  useEffect(() => {
    itemRefs.current[active]?.focus({ preventScroll: true });
  }, [active]);

  // A window that changes under an open menu (resize, scroll, another right-click) closes it.
  useEffect(() => {
    const away = () => close(false);
    window.addEventListener("resize", away);
    window.addEventListener("blur", away);
    document.addEventListener("scroll", away, true);
    document.addEventListener("contextmenu", away, true);
    return () => {
      window.removeEventListener("resize", away);
      window.removeEventListener("blur", away);
      document.removeEventListener("scroll", away, true);
      document.removeEventListener("contextmenu", away, true);
    };
  }, [close]);

  const move = (delta: number) => {
    const ok = enabled();
    if (ok.length === 0) return;
    const at = ok.indexOf(active);
    setActive(ok[(at + delta + ok.length) % ok.length]);
  };

  const choose = (i: number) => {
    const it = items[i];
    if (!it || it.disabled) return;
    close(true);
    it.onSelect();
  };

  const onKey = (e: ReactKeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        move(1);
        return;
      case "ArrowUp":
        e.preventDefault();
        move(-1);
        return;
      case "Home":
        e.preventDefault();
        setActive(enabled()[0] ?? 0);
        return;
      case "End":
        e.preventDefault();
        setActive(enabled().slice(-1)[0] ?? 0);
        return;
      case "Enter":
      case " ":
        e.preventDefault();
        choose(active);
        return;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        close(true);
        return;
      case "Tab":
        e.preventDefault();
        close(true);
        return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      const t = typed.current;
      t.text = now - t.at > 600 ? e.key.toLowerCase() : t.text + e.key.toLowerCase();
      t.at = now;
      const hit = enabled().find((i) => items[i].label.toLowerCase().startsWith(t.text));
      if (hit !== undefined) setActive(hit);
    }
  };

  const pos = placeBox({ left: x, top: y, right: x, bottom: y, width: 0, height: 0 }, size, { align: "start", gap: 0 });

  return (
    <Portal>
      <div
        ref={(el) => {
          listRef.current = el;
          setEl(el);
        }}
        id={menuId}
        role="menu"
        aria-label={label}
        onKeyDown={onKey}
        // Keep the selection and focus of the field the menu was opened on until an item is chosen.
        onMouseDown={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
        style={{ position: "fixed", left: pos.left, top: pos.top, zIndex: 80, ...("maxHeight" in pos ? { maxHeight: pos.maxHeight, maxWidth: pos.maxWidth, overflowY: "auto" as const } : {}) }}
        className="ui-pop-in min-w-[11rem] max-w-[20rem] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-[0_12px_32px_-12px_rgba(0,0,0,0.55)]"
      >
        {items.map((it, i) => {
          const row = (
            <div
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
              aria-checked={it.checked}
              aria-disabled={it.disabled || undefined}
              tabIndex={i === active ? 0 : -1}
              onMouseMove={() => !it.disabled && setActive(i)}
              onClick={() => choose(i)}
              className={cn(
                "ui-body flex cursor-default select-none items-center gap-2 rounded-lg px-2.5 py-1.5 outline-none ui-focus",
                i === active && !it.disabled && "bg-accent",
                it.danger && "text-destructive",
                it.disabled && "text-muted-foreground opacity-60",
              )}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center">{it.checked && <Check className="h-3.5 w-3.5" aria-hidden />}</span>
              <span className="min-w-0 flex-1">{it.label}</span>
              {it.hint && <span className="ui-meta shrink-0 text-muted-foreground">{it.hint}</span>}
            </div>
          );
          return (
            <div key={it.id} role="none">
              {it.separatorBefore && <div role="separator" className="my-1 h-px bg-border" />}
              {it.help ? <Tooltip content={it.help}>{row}</Tooltip> : row}
            </div>
          );
        })}
      </div>
    </Portal>
  );
}
