import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { Portal, anchorOf, placeBox, useMeasured, type Anchor } from "./portal";

/** Wait before a hover bubble opens, for every kind of help (keyboard focus opens it at once). */
export const TOOLTIP_DELAY_MS = 300;

/** The widest a bubble gets. Short text shrinks to fit; long text wraps at this width, never in a narrow column. */
export const BUBBLE_MAX_WIDTH = "20rem";

/**
 * The one look of every hover bubble (help, key actions, graph readouts, status cards): width, padding,
 * text size, radius, border, shadow. Only `TooltipBubble` and the status hover card draw it.
 * `w-max` sizes the box to its text before the window edge is considered, so a bubble that sits near the
 * right edge is shifted left by `placeBox` and never squeezed into a narrow tall column.
 */
export const BUBBLE_SURFACE =
  "ui-fade-in ui-meta w-max max-w-[min(20rem,calc(100vw_-_1rem))] [overflow-wrap:anywhere] rounded-lg border border-border bg-popover px-2.5 py-1.5 text-popover-foreground shadow-[0_8px_24px_-10px_rgba(0,0,0,0.5)]";

/** The z-index of every bubble: above dialogs and popovers (60). */
export const BUBBLE_Z = 90;

/** The bold first line of a bubble. */
export function BubbleTitle({ children }: { children: ReactNode }) {
  return <p className="font-semibold text-foreground">{children}</p>;
}

/** A paragraph of a bubble; `muted` is the quieter second paragraph (the detail, the default value). */
export function BubbleText({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return <p className={muted ? "mt-1 text-muted-foreground" : "mt-0.5"}>{children}</p>;
}

/**
 * The floating bubble itself, for components that keep one hover state for many
 * anchors (a wave of 300 bars). Not a `title` attribute: those are drawn by the
 * OS and can escape hide-from-screen-share. Placed above its anchor (below only when
 * there is no room), shifted sideways to stay inside the window.
 */
export function TooltipBubble({
  anchor,
  id,
  children,
  interactive = false,
  onPointerEnter,
  onPointerLeave,
}: {
  anchor: Anchor | null;
  id?: string;
  children: ReactNode;
  /** The pointer can move onto the bubble and it stays open (WCAG 1.4.13 "hoverable"); links inside work. */
  interactive?: boolean;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
}) {
  const { setEl, size } = useMeasured<HTMLDivElement>(children);
  if (!anchor) return null;
  const pos = placeBox(anchor, size, { align: "center", gap: 8, prefer: "above" });
  return (
    <Portal>
      <div
        ref={setEl}
        id={id}
        role="tooltip"
        onPointerEnter={interactive ? onPointerEnter : undefined}
        onPointerLeave={interactive ? onPointerLeave : undefined}
        data-bubble=""
        data-side={pos.placement === "above" ? "top" : "bottom"}
        style={{ position: "fixed", left: pos.left, top: pos.top, zIndex: BUBBLE_Z, pointerEvents: interactive ? "auto" : "none" }}
        className={BUBBLE_SURFACE}
      >
        {children}
      </div>
    </Portal>
  );
}

export interface TooltipProps {
  content: ReactNode;
  /** The one element it describes; it keeps its own handlers. */
  children: ReactElement<Record<string, unknown>>;
  /** Wait before showing on hover (focus shows at once). */
  delay?: number;
  /** Never show (touch devices, where a hover tip has no meaning). */
  disabled?: boolean;
}

/** How long the bubble waits after the pointer leaves, so the pointer can cross the gap onto it. */
export const TOOLTIP_GRACE_MS = 120;

/**
 * Hover and keyboard-focus tooltip. Escape hides it. The pointer can move onto the bubble
 * without it closing (WCAG 1.4.13); it closes when the pointer leaves both.
 */
export function Tooltip({ content, children, delay = TOOLTIP_DELAY_MS, disabled = false }: TooltipProps) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const id = useId();
  const trigger = useRef<Element | null>(null);

  const show = useCallback((el: Element, wait: number) => {
    window.clearTimeout(timer.current);
    trigger.current = el;
    const open = () => setAnchor(anchorOf(el));
    if (wait <= 0) open();
    else timer.current = window.setTimeout(open, wait);
  }, []);
  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setAnchor(null);
  }, []);
  // Leaving the trigger or the bubble: close after a short grace, unless the pointer arrives at the other one.
  const hideSoon = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAnchor(null), TOOLTIP_GRACE_MS);
  }, []);
  const keep = useCallback(() => window.clearTimeout(timer.current), []);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Esc hides the bubble. Inside a dialog it is taken in the capture phase, so the dialog stays open;
  // elsewhere it also reaches the page (one Esc still returns focus to a list row, for example).
  useEffect(() => {
    if (!anchor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (trigger.current?.closest('[aria-modal="true"]')) e.stopPropagation();
      hide();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [anchor, hide]);

  if (disabled) return children;

  const own = children.props as {
    onMouseEnter?: (e: MouseEvent) => void;
    onMouseLeave?: (e: MouseEvent) => void;
    onFocus?: (e: FocusEvent) => void;
    onBlur?: (e: FocusEvent) => void;
    onPointerDown?: (e: MouseEvent) => void;
    "aria-describedby"?: string;
  };

  return (
    <>
      {cloneElement(children, {
        // A description the control already has (a disabled item's reason) stays; the bubble adds itself while it is open.
        "aria-describedby": [own["aria-describedby"], anchor ? id : undefined].filter(Boolean).join(" ") || undefined,
        // Marks "this control has a hover tip" for the help-coverage tests.
        "data-has-tooltip": "",
        onMouseEnter: (e: MouseEvent) => {
          own.onMouseEnter?.(e);
          show(e.currentTarget, delay);
        },
        onMouseLeave: (e: MouseEvent) => {
          own.onMouseLeave?.(e);
          hideSoon();
        },
        onFocus: (e: FocusEvent) => {
          own.onFocus?.(e);
          // Focus that comes from a press is not a request for help; keyboard focus is.
          if (e.currentTarget.matches?.(":focus-visible") !== false) show(e.currentTarget, 0);
        },
        onBlur: (e: FocusEvent) => {
          own.onBlur?.(e);
          hide();
        },
        onPointerDown: (e: MouseEvent) => {
          own.onPointerDown?.(e);
          hide();
        },
      })}
      {anchor && (
        <TooltipBubble anchor={anchor} id={id} interactive onPointerEnter={keep} onPointerLeave={hideSoon}>
          {content}
        </TooltipBubble>
      )}
    </>
  );
}
