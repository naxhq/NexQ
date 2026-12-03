import { createElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ElementType, type HTMLAttributes } from "react";
import { cn } from "../lib/utils";
import { Tooltip } from "./Tooltip";

export interface TruncateTipProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  /** The full text. It is shown in the box, cut with an ellipsis when it does not fit, and in a hover tip then. */
  text: string;
  /** The element to draw (a span by default). */
  as?: ElementType;
  /** Lines to keep before cutting (1 by default). */
  lines?: 1 | 2 | 3;
}

/**
 * Text that is cut with an ellipsis when its box is too small (a long title, a name, a translated label),
 * with the full text in a hover tip, and only when something is cut. Give it the box's width the usual
 * way (`min-w-0 flex-1`, `max-w-*`): it never sets one.
 */
export function TruncateTip({ text, as = "span", lines = 1, className, ...rest }: TruncateTipProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [cut, setCut] = useState(false);

  const measure = useCallback(() => {
    const el = ref.current;
    if (el) setCut(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
  }, []);
  useLayoutEffect(measure, [text, lines, measure]);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
    // The tip wraps the element differently once something is cut, which remounts it: observe the new one.
  }, [measure, cut]);

  const clamp = lines === 1 ? "truncate" : lines === 2 ? "line-clamp-2" : "line-clamp-3";
  return (
    <Tooltip content={text} disabled={!cut}>
      {createElement(as, { ...rest, ref, className: cn(clamp, className) }, text)}
    </Tooltip>
  );
}
