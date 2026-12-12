/** A drag shorter than this (CSS pixels, either side) is ignored. Rust applies the same rule. */
export const MIN_SIDE = 8;

export interface Point {
  x: number;
  y: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface PickRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** The rectangle between two points, whichever way it was dragged, kept inside the viewport. */
export function dragRect(a: Point, b: Point, viewport: Viewport): PickRect {
  const x0 = clamp(Math.min(a.x, b.x), 0, viewport.width);
  const x1 = clamp(Math.max(a.x, b.x), 0, viewport.width);
  const y0 = clamp(Math.min(a.y, b.y), 0, viewport.height);
  const y1 = clamp(Math.max(a.y, b.y), 0, viewport.height);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function bigEnough(rect: PickRect): boolean {
  return rect.width >= MIN_SIDE && rect.height >= MIN_SIDE;
}

/** Where the size label goes: under the rectangle's bottom right corner, or inside it when that would leave the screen. */
export function sizeLabelPosition(rect: PickRect, viewport: Viewport, label = { width: 96, height: 24 }): { left: number; top: number } {
  const gap = 8;
  const left = clamp(rect.x + rect.width - label.width, gap, Math.max(gap, viewport.width - label.width - gap));
  const below = rect.y + rect.height + gap;
  const top = below + label.height <= viewport.height ? below : Math.max(gap, rect.y + rect.height - label.height - gap);
  return { left, top };
}
