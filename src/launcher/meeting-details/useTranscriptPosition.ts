import { useCallback, useLayoutEffect, useRef } from "react";
import type { VirtualItem, Virtualizer } from "@tanstack/react-virtual";

type TranscriptList = Virtualizer<HTMLDivElement, Element>;

/** Prefer the selected line or search hit. Otherwise keep a line near the middle
 * of the visible text, away from either edge where rows can be clipped. */
function readingRow(items: VirtualItem[], top: number, height: number, preferred: number | null) {
  const middle = top + height / 2;
  let nearest: VirtualItem | undefined;
  for (const item of items) {
    if (item.start < top || item.start >= top + height) continue;
    if (item.index === preferred) return item;
    if (!nearest || Math.abs(item.start - middle) < Math.abs(nearest.start - middle)) nearest = item;
  }
  // One tall row can fill the entire pane.
  return nearest ?? items.find((item) => item.end > top);
}

/** Scoped to one meeting by the keyed reader. Keep the segment's screen offset
 * across line wrapping without measuring the DOM on every scroll. */
export function useTranscriptPosition(list: TranscriptList, visible: boolean, preferredIndex: number | null) {
  const saved = useRef<{ key: VirtualItem["key"]; offset: number } | null>(null);
  const lastTop = useRef(0);
  const hasRows = list.options.count > 0;

  const remember = useCallback(() => {
    const el = list.scrollElement;
    if (!el || !visible) return;
    const top = el.scrollTop;
    lastTop.current = top;
    const row = top > 0 ? readingRow(list.getVirtualItems(), top, el.clientHeight, preferredIndex) : null;
    saved.current = row ? { key: row.key, offset: row.start - top } : null;
  }, [list, preferredIndex, visible]);

  useLayoutEffect(() => {
    const el = list.scrollElement;
    if (!el || !visible || !hasRows) return;
    // Some webviews reset scrollTop when a tab is hidden without firing scroll.
    if (el.scrollTop !== lastTop.current) el.scrollTop = lastTop.current;
  }, [list, visible, hasRows]);

  useLayoutEffect(() => {
    const el = list.scrollElement;
    if (!el || !visible || !hasRows || typeof ResizeObserver === "undefined") return;
    remember();
    let width = el.clientWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (!el.clientWidth || el.clientWidth === width) return;
      width = el.clientWidth;
      cancelAnimationFrame(frame);
      const anchor = saved.current;
      if (!anchor) return;
      // Let the virtualizer remeasure and compensate for rows above the pane
      // first. Only correct the drift left over, within the new scroll range.
      frame = requestAnimationFrame(() => {
        const row = list.elementsCache.get(anchor.key);
        if (!row?.isConnected) return;
        const offset = row.getBoundingClientRect().top - el.getBoundingClientRect().top;
        el.scrollTop += offset - anchor.offset;
        lastTop.current = el.scrollTop;
      });
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [list, visible, hasRows, remember]);

  return remember;
}
