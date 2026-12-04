import { create } from "zustand";
import type { MenuItemSpec } from "./Menu";

/** One open app context menu: where it opens, what it holds, and what gets focus back when it closes. */
export interface ContextMenuRequest {
  x: number;
  y: number;
  /** Accessible name of the menu. */
  label: string;
  items: MenuItemSpec[];
  /** Focus returns here on close (the row or field the menu was opened on). */
  returnTo?: HTMLElement | null;
}

interface ContextMenuState {
  open: ContextMenuRequest | null;
  show: (request: ContextMenuRequest) => void;
  hide: () => void;
}

export const useContextMenuStore = create<ContextMenuState>((set) => ({
  open: null,
  show: (request) => set({ open: request }),
  hide: () => set({ open: null }),
}));

/** Open the app's own context menu. Nothing opens when there are no items. */
export function openContextMenu(request: ContextMenuRequest): void {
  if (request.items.length === 0) return;
  useContextMenuStore.getState().show(request);
}

export function closeContextMenu(): void {
  useContextMenuStore.getState().hide();
}

/**
 * Where a context menu opens for a `contextmenu` event: at the pointer, or, for the Menu key and
 * Shift+F10 (the browser sends 0,0 then), under the focused element.
 */
export function pointOf(e: { clientX: number; clientY: number; target: EventTarget | null }): { x: number; y: number } {
  if (e.clientX === 0 && e.clientY === 0 && e.target instanceof Element) {
    const r = e.target.getBoundingClientRect();
    return { x: r.left + Math.min(24, r.width / 2), y: r.bottom - Math.min(8, r.height / 2) };
  }
  return { x: e.clientX, y: e.clientY };
}
