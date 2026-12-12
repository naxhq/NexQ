import { describe, expect, it } from "vitest";
import { MIN_SIDE, bigEnough, dragRect, sizeLabelPosition } from "./pickerMath";

const view = { width: 1000, height: 600 };

describe("dragRect", () => {
  it("is the same rectangle whichever way the drag went", () => {
    const forward = dragRect({ x: 100, y: 50 }, { x: 300, y: 250 }, view);
    expect(forward).toEqual({ x: 100, y: 50, width: 200, height: 200 });
    expect(dragRect({ x: 300, y: 250 }, { x: 100, y: 50 }, view)).toEqual(forward);
    expect(dragRect({ x: 300, y: 50 }, { x: 100, y: 250 }, view)).toEqual(forward);
  });

  it("stays inside the monitor", () => {
    expect(dragRect({ x: -40, y: -10 }, { x: 1200, y: 900 }, view)).toEqual({ x: 0, y: 0, width: 1000, height: 600 });
  });
});

describe("bigEnough", () => {
  it("ignores anything under 8 x 8", () => {
    expect(MIN_SIDE).toBe(8);
    expect(bigEnough({ x: 0, y: 0, width: 8, height: 8 })).toBe(true);
    expect(bigEnough({ x: 0, y: 0, width: 7.9, height: 80 })).toBe(false);
    expect(bigEnough({ x: 0, y: 0, width: 80, height: 7 })).toBe(false);
    expect(bigEnough({ x: 0, y: 0, width: 0, height: 0 })).toBe(false);
  });
});

describe("sizeLabelPosition", () => {
  it("sits under the bottom right corner", () => {
    const pos = sizeLabelPosition({ x: 100, y: 100, width: 300, height: 100 }, view);
    expect(pos).toEqual({ left: 400 - 96, top: 208 });
  });

  it("moves inside the rectangle at the bottom of the screen, and stays on screen at the right edge", () => {
    const low = sizeLabelPosition({ x: 100, y: 300, width: 300, height: 300 }, view);
    expect(low.top).toBe(600 - 24 - 8);
    const right = sizeLabelPosition({ x: 900, y: 100, width: 100, height: 100 }, view);
    expect(right.left + 96).toBeLessThanOrEqual(1000);
  });
});
