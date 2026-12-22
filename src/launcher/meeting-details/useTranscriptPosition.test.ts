import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTranscriptPosition } from "./useTranscriptPosition";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function reader(preferred: number | null = null) {
  vi.useFakeTimers();
  let resize: () => void;
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resize = callback; }
    observe() {}
    disconnect() {}
  });

  // One clipped row and two visible row starts, at 20px and 110px.
  const el = document.createElement("div");
  let width = 750;
  Object.defineProperties(el, {
    clientWidth: { get: () => width },
    clientHeight: { value: 200 },
  });
  const items = [0, 100, 190, 310].map((start, index) => ({ index, key: "s" + index, start, end: start + 90 }));
  const elementsCache = new Map(items.map(item => [item.key, {
    isConnected: true,
    getBoundingClientRect: () => ({ top: item.start - el.scrollTop }),
  }]));
  const list = { scrollElement: el, options: { count: items.length }, getVirtualItems: () => items, elementsCache };
  const hook = renderHook(({ visible }) => useTranscriptPosition(
    list as unknown as Parameters<typeof useTranscriptPosition>[0], visible, preferred,
  ), { initialProps: { visible: true } });
  el.scrollTop = 80;
  hook.result.current();
  return { el, items, elementsCache, hook, resizeTo: (w: number) => { width = w; resize(); } };
}

describe("transcript reading position", () => {
  it("keeps the central row in place after the virtualizer makes its own adjustment", () => {
    const { el, items, hook, resizeTo } = reader();
    resizeTo(540);
    items[2].start += 96;
    el.scrollTop += 48;
    hook.result.current(); // the virtualizer's scroll precedes the correction frame
    resizeTo(520);
    vi.advanceTimersToNextFrame();
    expect(items[2].start - el.scrollTop).toBe(110);
    resizeTo(750);
    items[2].start -= 96;
    vi.advanceTimersToNextFrame();
    expect(el.scrollTop).toBe(80);
  });

  it("prefers a visible selection or search hit over the middle row", () => {
    const { el, items, resizeTo } = reader(1);
    items[1].start += 24;
    items[2].start += 72;
    resizeTo(540);
    vi.advanceTimersToNextFrame();
    expect(items[1].start - el.scrollTop).toBe(20);
  });

  it("ignores height-only changes and rows that have disappeared", () => {
    const { el, items, elementsCache, resizeTo } = reader();
    items[2].start += 48;
    resizeTo(750);
    vi.advanceTimersToNextFrame();
    expect(el.scrollTop).toBe(80);
    resizeTo(540);
    elementsCache.delete("s2");
    vi.advanceTimersToNextFrame();
    expect(el.scrollTop).toBe(80);
  });

  it("cancels a pending correction on tab change and restores the last scroll position", () => {
    const { el, items, hook, resizeTo } = reader();
    resizeTo(540);
    items[2].start += 48;
    hook.rerender({ visible: false });
    el.scrollTop = 0;
    act(() => vi.advanceTimersToNextFrame());
    expect(el.scrollTop).toBe(0);
    const rows = items.splice(0); // the virtualizer hasn't measured the visible tab yet
    hook.rerender({ visible: true });
    expect(el.scrollTop).toBe(80);
    items.push(...rows);
    resizeTo(520);
    vi.advanceTimersToNextFrame();
    expect(items[2].start - el.scrollTop).toBe(110);
  });
});
