import { useId, type MutableRefObject } from "react";
import { Check } from "lucide-react";
import { cn } from "../lib/utils";
import type { MenuItemSpec } from "./Menu";
import { TruncatedText } from "./TruncatedText";
import { Tooltip } from "./Tooltip";

/**
 * The rows of a menu, drawn once for `Menu` (a button's menu) and `ContextMenu` (right-click).
 * A `section` is a small heading before its item; it is not a row, so the roving focus
 * (which only knows `items`) never lands on it.
 */
export function MenuRows({
  items,
  active,
  setActive,
  choose,
  itemRefs,
  faded = false,
}: {
  items: MenuItemSpec[];
  active: number;
  setActive: (i: number) => void;
  choose: (i: number) => void;
  itemRefs: MutableRefObject<Array<HTMLDivElement | null>>;
  /** A disabled row is dimmed (context menu) rather than only muted. */
  faded?: boolean;
}) {
  const base = useId();
  return (
    <>
      {items.map((it, i) => {
        const Icon = it.icon;
        // A disabled row can't be reached with the keys, so its reason is also given as its description.
        const reason = it.disabled && typeof it.help === "string" ? `${base}-${it.id}` : undefined;
        const row = (
          <div
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={it.checked}
            aria-disabled={it.disabled || undefined}
            aria-describedby={reason}
            tabIndex={i === active ? 0 : -1}
            onMouseMove={() => !it.disabled && setActive(i)}
            onClick={() => choose(i)}
            className={cn(
              "ui-body flex cursor-default select-none items-center gap-2 rounded-lg px-2.5 py-1.5 outline-none ui-focus",
              i === active && !(faded && it.disabled) && "bg-accent",
              it.danger && "text-destructive",
              it.disabled && "text-muted-foreground",
              it.disabled && faded && "opacity-60",
            )}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              {it.checked ? (
                <Check className="h-3.5 w-3.5" aria-hidden />
              ) : (
                Icon && <Icon className={cn("h-3.5 w-3.5", it.tone === "ai" && !it.disabled && "text-violet-400")} aria-hidden />
              )}
            </span>
            <TruncatedText text={it.label} className="min-w-0 flex-1" />
            {it.hint && <span className="ui-meta shrink-0 text-muted-foreground">{it.hint}</span>}
          </div>
        );
        return (
          <div key={it.id} role="none">
            {it.separatorBefore && <div role="separator" className="my-1 h-px bg-border" />}
            {it.section && (
              <div
                role="presentation"
                data-menu-section
                className={cn(
                  "ui-meta px-2.5 pb-0.5 pt-1.5 font-semibold uppercase tracking-wide text-muted-foreground",
                  i > 0 && !it.separatorBefore && "mt-1 border-t border-border/60 pt-2",
                )}
              >
                {it.section}
              </div>
            )}
            {it.help ? <Tooltip content={it.help}>{row}</Tooltip> : row}
            {reason && (
              <span id={reason} className="sr-only">
                {it.help}
              </span>
            )}
          </div>
        );
      })}
    </>
  );
}
