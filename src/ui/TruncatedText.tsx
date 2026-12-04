import {
  createElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ElementType,
  type HTMLAttributes,
  type MutableRefObject,
  type ReactNode,
  type Ref,
} from "react";
import { clsx } from "clsx";
import { Tooltip } from "./Tooltip";

export interface TruncatedTextProps
  extends Omit<HTMLAttributes<HTMLElement>, "children">,
    Pick<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "disabled">,
    Pick<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "target" | "rel"> {
  /** Styled content to draw instead of the plain text (a bold name inside a sentence); `text` is still what the tip says. */
  children?: ReactNode;
  /** Help that always shows on hover; the full text is added above it when the text is cut. */
  tip?: ReactNode;
  /** The drawn element, for a caller that needs to focus it. */
  innerRef?: Ref<HTMLElement>;
  /** The full text. It is shown in the box, cut with an ellipsis when it does not fit, and in a hover tip then. */
  text: string;
  /** The element to draw (a span by default). */
  as?: ElementType;
  /** Lines to keep before cutting (1 by default). */
  lines?: 1 | 2 | 3;
  /** Called with whether the text is cut now (and when that changes), for a caller that shows the full text in its own tip. */
  onCutChange?: (cut: boolean) => void;
  /** Draws no tip of its own: the caller's tip (around the whole row, so keyboard focus gets it too) shows the text, using `onCutChange`. */
  bare?: boolean;
}

/**
 * Text that is cut with an ellipsis when its box is too small (a long title, a name, a translated label),
 * with the full text in a hover tip, and only when something is cut. Give it the box's width the usual
 * way (`min-w-0 flex-1`, `max-w-*`): it never sets one. The classes are joined as they are, not merged
 * (tailwind-merge would drop the app's own `text-meta` size next to a text colour).
 */
export function TruncatedText({ text, as = "span", lines = 1, className, children, innerRef, tip, onCutChange, bare = false, ...rest }: TruncatedTextProps) {
  const ref = useRef<HTMLElement | null>(null);
  const setRef = useCallback(
    (el: HTMLElement | null) => {
      ref.current = el;
      if (typeof innerRef === "function") innerRef(el);
      else if (innerRef) (innerRef as MutableRefObject<HTMLElement | null>).current = el;
    },
    [innerRef],
  );
  const [cut, setCut] = useState(false);
  const onCutChangeRef = useRef(onCutChange);
  onCutChangeRef.current = onCutChange;
  useEffect(() => {
    onCutChangeRef.current?.(cut);
  }, [cut]);

  const measure = useCallback(() => {
    const el = ref.current;
    if (el) setCut(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
  }, []);
  useLayoutEffect(measure, [text, lines, children, measure]);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
    // The tip wraps the element differently once something is cut, which remounts it: observe the new one.
  }, [measure, cut]);

  const clamp = lines === 1 ? "truncate" : lines === 2 ? "line-clamp-2" : "line-clamp-3";
  if (bare) return createElement(as, { ...rest, ref: setRef, className: clsx(clamp, className) }, children ?? text);
  return (
    <Tooltip content={tip ? (cut ? <><span className="block">{text}</span><span className="mt-1 block text-muted-foreground">{tip}</span></> : tip) : text} disabled={!cut && !tip}>
      {createElement(as, { ...rest, ref: setRef, className: clsx(clamp, className) }, children ?? text)}
    </Tooltip>
  );
}
