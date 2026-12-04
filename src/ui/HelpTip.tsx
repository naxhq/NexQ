import { Info } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { open as openExternal } from "@tauri-apps/plugin-shell";
import { cn } from "../lib/utils";
import { glossaryKeys, glossaryLink, type GlossaryId } from "../help/glossary";
import { useT } from "../i18n";
import { anchorOf, type Anchor } from "./portal";
import { BubbleText, BubbleTitle, TOOLTIP_DELAY_MS, TOOLTIP_GRACE_MS, TooltipBubble } from "./Tooltip";

/** Wait before a hover preview opens (keyboard focus opens at once): the same as every other tooltip. */
export const HELP_HOVER_DELAY_MS = TOOLTIP_DELAY_MS;

/** What a help bubble says: a glossary term, or the text of one control. */
export type HelpContent = {
  /** Bold first line. Defaults to the glossary term, or to the label. */
  title?: string;
  /** Shown as "Default: <value>" (already translated, e.g. "Off"). */
  defaultValue?: string;
  /** "Learn more" opens this address in the browser. A glossary term brings its own. */
  learnMore?: string;
} & ({ term: GlossaryId; body?: ReactNode } | { term?: undefined; body: ReactNode });

export interface HelpTipProps {
  /** What the help is about ("sound from this PC"). The button's name is "About <label>". */
  label: string;
  className?: string;
  /** A glossary term (its text and link), and/or text of its own: `body` or children win over the glossary. */
  term?: GlossaryId;
  body?: ReactNode;
  children?: ReactNode;
  title?: string;
  defaultValue?: string;
  learnMore?: string;
}

// Only one bubble is open at a time: whoever opens last closes the rest.
const claims = new Set<(id: string) => void>();
function claim(id: string) {
  claims.forEach((fn) => fn(id));
}

function focusIsVisible(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return true; // an engine without the selector: treat focus as keyboard focus
  }
}

const TABBABLE =
  'a[href],button,input:not([type="hidden"]),select,textarea,summary,[contenteditable="true"],[tabindex]';

/** The next control after `from` in document order that Tab would reach, skipping the bubble itself. */
function nextTabbableAfter(from: HTMLElement, skip: Element | null): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (el) =>
      el.tabIndex >= 0 &&
      !(el as HTMLButtonElement).disabled &&
      !el.closest("[hidden],[inert]") &&
      !(skip && skip.contains(el)),
  );
  const at = all.indexOf(from);
  return at >= 0 ? (all[at + 1] ?? null) : null;
}

/**
 * The one help component. A small "i" after a label. Hover for a moment or Tab to it to read it; Esc
 * closes it. On a touch screen (no hover) a tap shows it and a second tap or a press outside closes it.
 * A mouse click does nothing: hover is the only way. The pointer can move onto the bubble. It is drawn
 * by `TooltipBubble` (the one bubble of the app) inside the window (never a `title`), so
 * hide-from-screen-share covers it. Settings use `SettingRow` and inline words use `Term`; both render this.
 */
export function HelpTip({ label, className, title, defaultValue, learnMore, term, body: ownBody, children }: HelpTipProps) {
  const t = useT("common");
  const tHelp = useT("help");
  const id = useId();
  const bubbleId = `${id}-b`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const graceTimer = useRef<number | undefined>(undefined);
  const lastPointer = useRef<string>("mouse");

  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [tapped, setTapped] = useState(false); // touch only: a tap shows the bubble
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [inLink, setInLink] = useState(false); // keyboard focus is on "Learn more" inside the bubble
  const open = hover || focus || tapped || inLink;

  const heading = title ?? (term ? tHelp(glossaryKeys(term).term) : label);
  const body = ownBody ?? children ?? (term ? tHelp(glossaryKeys(term).body) : null);
  const href = learnMore ?? (term ? glossaryLink(term) : undefined);

  const closeAll = useCallback(() => {
    window.clearTimeout(hoverTimer.current);
    window.clearTimeout(graceTimer.current);
    setHover(false);
    setFocus(false);
    setTapped(false);
    setInLink(false);
  }, []);

  // One open at a time.
  useEffect(() => {
    const fn = (other: string) => {
      if (other !== id) closeAll();
    };
    claims.add(fn);
    return () => {
      claims.delete(fn);
    };
  }, [id, closeAll]);
  useEffect(() => {
    if (open) claim(id);
  }, [open, id]);

  useEffect(
    () => () => {
      window.clearTimeout(hoverTimer.current);
      window.clearTimeout(graceTimer.current);
    },
    [],
  );

  // Place the bubble beside the button; keep it there if the window changes while it is open.
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) {
      setAnchor(null);
      return;
    }
    const place = () => buttonRef.current && setAnchor(anchorOf(buttonRef.current));
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  // Esc and a press outside close it. Esc is taken here so a dialog around the help stays open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      const inBubble = document.getElementById(bubbleId)?.contains(document.activeElement);
      closeAll();
      if (inBubble) buttonRef.current?.focus({ preventScroll: true });
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (buttonRef.current?.contains(target)) return;
      if (document.getElementById(bubbleId)?.contains(target)) return;
      closeAll();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [open, bubbleId, closeAll]);

  const leaveSoon = () => {
    window.clearTimeout(hoverTimer.current);
    window.clearTimeout(graceTimer.current);
    graceTimer.current = window.setTimeout(() => setHover(false), TOOLTIP_GRACE_MS);
  };
  const stay = () => window.clearTimeout(graceTimer.current);

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    // Tab from the button goes into the bubble when it has a link (the bubble sits outside the tab order).
    if (e.key === "Tab" && !e.shiftKey && open && linkRef.current) {
      e.preventDefault();
      linkRef.current.focus();
    }
  };
  const onLinkKeyDown = (e: KeyboardEvent<HTMLAnchorElement>) => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const button = buttonRef.current;
    if (e.shiftKey) {
      button?.focus({ preventScroll: true });
      return;
    }
    // Tab on: leave the bubble for the next control after the "i" in page order and close the bubble
    // (the "i" itself must not take focus back: it would reopen the bubble and Tab would loop).
    const next = button ? nextTabbableAfter(button, document.getElementById(bubbleId)) : null;
    if (next) next.focus();
    else button?.focus({ preventScroll: true });
    closeAll();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-helptip=""
        aria-label={t("help.about", { label })}
        aria-describedby={open ? bubbleId : undefined}
        onPointerDown={(e) => {
          lastPointer.current = e.pointerType;
        }}
        onPointerEnter={(e) => {
          if (e.pointerType === "touch") return;
          window.clearTimeout(graceTimer.current);
          window.clearTimeout(hoverTimer.current);
          hoverTimer.current = window.setTimeout(() => setHover(true), HELP_HOVER_DELAY_MS);
        }}
        onPointerLeave={leaveSoon}
        onFocus={(e) => {
          if (focusIsVisible(e.currentTarget)) setFocus(true);
        }}
        onBlur={() => setFocus(false)}
        onKeyDown={onTriggerKeyDown}
        onClick={(e) => {
          // Only a tap on a touch screen opens it (there is no hover there). Enter and Space already
          // show it through focus, and a mouse click never toggles anything.
          if (e.detail === 0 || lastPointer.current !== "touch") return;
          window.clearTimeout(hoverTimer.current);
          if (tapped) closeAll();
          else setTapped(true);
        }}
        className={cn(
          "ui-focus ui-r-md inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md align-middle text-muted-foreground outline-none transition-[opacity,color] duration-150",
          "opacity-40 hover:text-foreground hover:opacity-100 focus-visible:opacity-100 group-focus-within/row:opacity-100 group-hover/row:opacity-100",
          open && "text-foreground opacity-100",
          className,
        )}
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open && anchor && (
        <TooltipBubble anchor={anchor} id={bubbleId} interactive onPointerEnter={stay} onPointerLeave={leaveSoon}>
          <BubbleTitle>{heading}</BubbleTitle>
          {body && <div className="mt-0.5">{body}</div>}
          {defaultValue && <BubbleText muted>{t("help.default", { value: defaultValue })}</BubbleText>}
          {href && (
            <a
              ref={linkRef}
              href={href}
              rel="noreferrer noopener"
              aria-label={t("help.learnMoreAbout", { label })}
              onKeyDown={onLinkKeyDown}
              onFocus={() => setInLink(true)}
              onBlur={() => setInLink(false)}
              onClick={(e) => {
                e.preventDefault();
                void openExternal(href).catch(() => {});
              }}
              className="ui-focus mt-1 inline-block rounded-sm text-primary underline decoration-dotted underline-offset-2 outline-none hover:text-foreground"
            >
              {t("help.learnMore")}
            </a>
          )}
        </TooltipBubble>
      )}
    </>
  );
}
