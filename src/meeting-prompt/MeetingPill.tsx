import { useEffect, useRef, useState } from "react";
import { Trans } from "react-i18next";
import { UNDO_WINDOW_MS } from "../lib/detectedMeeting";
import { useT } from "../i18n";

/** Height of the pill, and of its window with the padding around it. */
export const PILL_WINDOW_HEIGHT = 72;
/** How long "Meeting started" stays (hovering or focusing it holds it). */
export const STARTED_PILL_MS = 4000;
/** The pointer or the keyboard holds the pill for this long at most, then it carries on and closes. */
export const HOLD_CAP_MS = 15_000;

export type PillPhase = "starting" | "started" | "ending";

interface Props {
  phase: PillPhase;
  appName: string;
  /** `ending`: time left until the meeting ends. */
  endsInMs?: number;
  /** `started`: how long the meeting has been running when the pill appears (0: it just began). */
  meetingAgeMs?: number;
  /** Undo: end the meeting just started and delete it. Offered in the meeting's first minute only. */
  onUndo?: () => void;
  /** After that minute the pill offers End, which keeps the meeting. */
  onEndNow?: () => void;
  onOpen?: () => void;
  onKeepGoing?: () => void;
  /** The pill's time is up (or Escape): close it. */
  onDone: () => void;
}

const ghost =
  "cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground outline-none transition-colors duration-150 hover:bg-white/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60";
const solid =
  "cursor-pointer rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground shadow-sm shadow-primary/30 outline-none transition-all duration-150 hover:brightness-110 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring/60";

/**
 * What the meeting-prompt window turns into once a meeting has started from a
 * detected call, and again when that call ends: a small pill that says what
 * happened and offers the one or two things worth doing about it. Announced
 * politely (role=status) and never in the way: the window is not activated.
 */
export function MeetingPill({ phase, appName, endsInMs = 0, meetingAgeMs = 0, onUndo, onOpen, onKeepGoing, onEndNow, onDone }: Props) {
  const t = useT("launcher");
  const [held, setHeld] = useState(false);

  // "Meeting started": goes away on its own. The pointer or the keyboard holds it, for
  // HOLD_CAP_MS at most: a pointer left on it must not keep it (and its Undo) up for good.
  const [left, setLeft] = useState(STARTED_PILL_MS);
  const heldMs = useRef(0);
  useEffect(() => {
    if (phase !== "started") return;
    const step = 100;
    const id = window.setInterval(() => {
      if (held && heldMs.current < HOLD_CAP_MS) {
        heldMs.current += step;
        return;
      }
      setLeft((l) => Math.max(0, l - step));
    }, step);
    return () => window.clearInterval(id);
  }, [held, phase]);

  // Undo deletes the meeting: only in its first minute. After that the pill offers End.
  const [canUndo, setCanUndo] = useState(() => meetingAgeMs < UNDO_WINDOW_MS);
  useEffect(() => {
    if (phase !== "started" || !canUndo) return;
    const id = window.setTimeout(() => setCanUndo(false), Math.max(0, UNDO_WINDOW_MS - meetingAgeMs));
    return () => window.clearTimeout(id);
  }, [canUndo, meetingAgeMs, phase]);
  useEffect(() => {
    if (phase === "started" && left === 0) onDone();
  }, [left, onDone, phase]);

  // "Call ended": counts down to the deadline the backend gave.
  const deadline = useRef(Date.now() + endsInMs);
  useEffect(() => {
    deadline.current = Date.now() + endsInMs;
  }, [endsInMs]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== "ending") return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [phase]);
  const secondsLeft = Math.max(0, Math.ceil((deadline.current - now) / 1000));

  useEffect(() => {
    if (phase !== "started") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone, phase]);

  const ending = phase === "ending";
  const announcement =
    phase === "starting"
      ? t("pill.announceStarting", { app: appName })
      : ending
        ? t("pill.announceEnding", { app: appName, count: secondsLeft })
        : t("pill.announceStarted", { app: appName });
  const total = ending ? 30_000 : STARTED_PILL_MS;
  const fraction = ending ? Math.min(1, Math.max(0, (deadline.current - now) / total)) : left / total;

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="dark island-pill-in relative flex h-14 max-w-full items-center gap-3 overflow-hidden rounded-full border border-white/10 bg-[hsl(228_22%_9%/0.96)] pl-4 pr-2 text-foreground shadow-[0_10px_30px_-8px_rgba(0,0,0,0.6)] backdrop-blur-xl"
    >
      <span className="sr-only">{announcement}</span>
      <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
        {phase === "started" && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden" />
        )}
        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${ending ? "bg-warning" : "bg-success"}`} />
      </span>

      <p className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap text-[13px] font-semibold" aria-hidden="true">
        <span>{phase === "starting" ? t("pill.starting") : ending ? t("pill.callEnded") : t("pill.started")}</span>
        <span className="font-medium text-muted-foreground/70">
          {ending ? (
            <Trans i18nKey="pill.endingIn" ns="launcher" values={{ seconds: secondsLeft }} components={{ n: <span className="tabular-nums" /> }} />
          ) : (
            t("pill.app", { app: appName })
          )}
        </span>
      </p>

      {phase === "started" && (
        <div className="ml-1 flex shrink-0 items-center gap-1">
          {canUndo ? (
            <button type="button" onClick={onUndo} className={ghost}>
              {t("pill.undo")}
            </button>
          ) : (
            <button type="button" onClick={onEndNow} className={`${ghost} hover:text-destructive`}>
              {t("pill.end")}
            </button>
          )}
          <button type="button" onClick={onOpen} className={solid}>
            {t("pill.open")}
          </button>
        </div>
      )}
      {ending && (
        <div className="ml-1 flex shrink-0 items-center gap-1">
          <button type="button" onClick={onEndNow} className={`${ghost} hover:text-destructive`}>
            {t("pill.endNow")}
          </button>
          <button type="button" onClick={onKeepGoing} className={solid}>
            {t("pill.keepGoing")}
          </button>
        </div>
      )}
      {phase === "starting" && <span className="w-2 shrink-0" aria-hidden="true" />}

      {phase !== "starting" && (
        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/5" aria-hidden="true">
          <div
            className={`h-full transition-[width] duration-200 ease-linear ${ending ? "bg-warning/60" : "bg-primary/50"}`}
            style={{ width: `${fraction * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
