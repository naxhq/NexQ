import { describe, expect, it } from "vitest";
import { BAR_COUNT, BAR_MAX, BAR_MIN, RESTING, barHeight, barOpacity, createLevelTracker } from "./waveform";

/** Feed `levels` 30 times a second and give the last height. */
function feed(levels: number[]): number[] {
  const t = createLevelTracker();
  return levels.map((l) => t.next(l, 1 / 30));
}

describe("the sound strip", () => {
  it("stays flat in silence and room noise", () => {
    const out = feed(Array(90).fill(0.003));
    expect(Math.max(...out.slice(30))).toBeLessThan(0.15);
  });

  it("fills the strip for a quiet headset once it has heard a bit", () => {
    // a quiet headset: room noise at 0.002, speech peaking at 0.02
    const speech = Array.from({ length: 120 }, (_, i) => (i % 6 < 3 ? 0.02 : 0.002));
    const out = feed(speech);
    expect(Math.max(...out.slice(60))).toBeGreaterThan(0.85);
  });

  it("a loud sound doesn't flatten everything after it for good", () => {
    const loud = [...Array(10).fill(0.4), ...Array(300).fill(0.03)];
    const out = feed(loud);
    expect(out[15]).toBeLessThan(0.5); // right after: the peak remembers the loud part
    expect(out[out.length - 1]).toBeGreaterThan(0.7); // ten seconds on: forgotten
  });

  it("never gives a value outside 0..1, whatever it gets", () => {
    const t = createLevelTracker();
    for (const v of [NaN, -1, 0, 5, Infinity, 0.5]) {
      const h = t.next(v, 1 / 30);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
    }
  });

  it("maps a level to a bar between its shortest and tallest", () => {
    expect(barHeight(0)).toBe(BAR_MIN);
    expect(barHeight(1)).toBe(BAR_MAX);
    expect(barHeight(9)).toBe(BAR_MAX);
    expect(barOpacity(0)).toBeCloseTo(0.42);
    expect(RESTING).toHaveLength(BAR_COUNT);
  });
});
