import { useEffect, useState } from "react";
import { getNextCalendarEvent } from "../lib/ipc";
import { onCalendarUpdated } from "../lib/events";
import type { NextCalendarEvent } from "../lib/types";

const RECHECK_MS = 30_000;

/**
 * The event running now or the next one within a day, from the calendars added in Settings.
 * Null when there is none (or no calendar). Checked again when the calendars are read and
 * every 30 seconds, so a finished event gives way to the next.
 */
export function useNextCalendarEvent(enabled: boolean = true): NextCalendarEvent | null {
  const [next, setNext] = useState<NextCalendarEvent | null>(null);

  useEffect(() => {
    if (!enabled) {
      setNext(null);
      return;
    }
    let gone = false;
    const load = () => {
      getNextCalendarEvent()
        .then((e) => !gone && setNext(e && typeof e.title === "string" ? e : null))
        .catch(() => !gone && setNext(null));
    };
    load();
    const timer = setInterval(load, RECHECK_MS);
    let off: (() => void) | undefined;
    onCalendarUpdated(load)
      .then((u) => (gone ? u() : (off = u)))
      .catch(() => {});
    return () => {
      gone = true;
      clearInterval(timer);
      off?.();
    };
  }, [enabled]);

  return next;
}
