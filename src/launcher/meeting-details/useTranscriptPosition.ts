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
  const pendingFrame = useRef<number | null>(null);
  const hasRows = list.options.count > 0;

  const remember = useCallback(() => {
    const el = list.scrollElement;
    // A scroll event from the virtualizer can precede our correction frame.
    // Keep the original anchor throughout that resize, including rapid drags.
    if (!el || !visible || pendingFrame.current !== null) return;
    const top = el.scrollTop;
    lastTop.current = top;
    const items = list.getVirtualItems();
    if (top > 0 && !items.length) return; // just-shown tab, awaiting measurement
    const row = readingRow(items, top, el.clientHeight, preferredIndex);
    if (top === 0 && row?.index !== preferredIndex) {
      saved.current = null;
      return;
    }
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
    const cancelPending = () => {
      if (pendingFrame.current !== null) cancelAnimationFrame(pendingFrame.current);
      pendingFrame.current = null;
    };
    const observer = new ResizeObserver(() => {
      if (!el.clientWidth || el.clientWidth === width) return;
      width = el.clientWidth;
      cancelPending();
      const anchor = saved.current;
      if (!anchor) return;
      // Let the virtualizer remeasure and compensate for rows above the pane
      // first. Only correct the drift left over, within the new scroll range.
      pendingFrame.current = requestAnimationFrame(() => {
        pendingFrame.current = null;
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
      cancelPending();
    };
  }, [list, visible, hasRows, remember]);

  // Ignore the scroll event caused by our own write. A subsequent resize
  // should still use the same passage even if the pane's height changed.
  return useCallback(() => {
    if (list.scrollElement?.scrollTop !== lastTop.current) remember();
  }, [list, remember]);
}
