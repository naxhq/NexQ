import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { Tooltip } from "./Tooltip";

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  /** Accessible name when `label` is only an icon. */
  ariaLabel?: string;
  /** Hover and focus help for this choice, for a label too short to explain itself. */
  tip?: ReactNode;
}

export interface SegmentedProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  /** Accessible name of the group. */
  label: string;
  className?: string;
  /**
   * One line that spans the width of its box: the choices share it equally and shorten their text
   * instead of wrapping (a card with three short choices, in any language).
   */
  fill?: boolean;
}

/**
 * A few mutually exclusive choices (Lean / Balanced / Deep). A radio group:
 * one Tab stop, arrows move and choose, Home and End jump.
 */
export function Segmented<T extends string = string>({ value, onChange, options, label, className, fill = false }: SegmentedProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const at = Math.max(
    options.findIndex((o) => o.value === value),
    0,
  );

  const go = (to: number, dir: 1 | -1) => {
    const n = options.length;
    for (let k = 0; k < n; k++) {
      const i = ((to + k * dir) % n + n) % n;
      if (!options[i].disabled) {
        onChange(options[i].value);
        refs.current[i]?.focus();
        return;
      }
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      go(at + 1, 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      go(at - 1, -1);
    } else if (e.key === "Home") {
      e.preventDefault();
      go(0, 1);
    } else if (e.key === "End") {
      e.preventDefault();
      go(options.length - 1, -1);
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
      // Wraps onto a second row (and may shrink in a flex row) rather than run out of its box: longer words in another language.
      className={cn(
        "gap-0.5 rounded-lg border border-border bg-[hsl(var(--ui-field))] p-0.5",
        fill ? "flex w-full flex-nowrap" : "inline-flex max-w-full flex-wrap",
        className,
      )}
    >
      {options.map((o, i) => {
        const on = o.value === value;
        const button = (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.ariaLabel}
            disabled={o.disabled}
            tabIndex={i === at ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              "ui-body ui-r-md inline-flex whitespace-nowrap h-7 items-center justify-center rounded-md px-3 outline-none ui-focus transition-colors duration-150 disabled:opacity-45",
              fill && "min-w-0 flex-auto gap-1 px-1",
              on ? "ui-raised font-medium text-foreground" : "text-muted-foreground hover:bg-[hsl(var(--ui-field-hover))] hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
        return o.tip ? (
          <Tooltip key={o.value} content={o.tip}>
            {button}
          </Tooltip>
        ) : (
          button
        );
      })}
    </div>
  );
}
