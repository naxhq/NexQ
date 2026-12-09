// The sound strip of the dictation pill and the question window: a row of thin bars that moves to the
// left, one new bar on the right every BAR_MS, its height the loudest level heard since the last one.
//
// The backend sends the raw loudness (RMS, 0..1). Speech is quiet in absolute terms (a headset gives
// 0.005 to 0.05), so the strip follows the person's own range: a noise floor that settles under the
// quiet parts and a peak that remembers the loud ones and slowly forgets them. That way a quiet
// microphone still fills the strip and silence stays flat.

/** Bars on screen (plus one more off the right edge while it slides in). */
export const BAR_COUNT = 19;
/** Width of a bar and the gap after it (px). */
export const BAR_WIDTH = 2;
export const BAR_PITCH = 4;
/** Shortest and tallest bar (px). */
export const BAR_MIN = 2;
export const BAR_MAX = 20;
/** One new bar this often: the strip moves at BAR_PITCH / BAR_MS px per ms. */
export const BAR_MS = 120;

/** The resting shape the strip shows before there is sound (and with reduced motion). */
export const RESTING = [0.08, 0.18, 0.36, 0.6, 0.28, 0.14, 0.42, 0.74, 0.5, 0.24, 0.88, 1, 0.64, 0.32, 0.74, 0.54, 0.28, 0.18, 0.08];

const FLOOR_MIN = 0.0018;
const FLOOR_MAX = 0.007;
/** The floor drops fast (a quiet moment) and rises slowly (it must not climb onto speech). */
const FLOOR_DOWN_S = 0.18;
const FLOOR_UP_S = 2.2;
const PEAK_DECAY_S = 2.4;
const PEAK_MIN = 0.012;
// Low enough that a quiet headset fills the strip within its first second of speech.
const PEAK_START = 0.03;
const CURVE = 0.68;

export interface LevelTracker {
  /** The height (0..1) for a raw level, `dt` seconds after the previous one. */
  next(rms: number, dt: number): number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** How far to move towards a target in `dt` seconds with time constant `tau`. */
const toward = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

export function createLevelTracker(): LevelTracker {
  let floor = FLOOR_MIN * 2;
  let peak = PEAK_START;
  return {
    next(rms, dt) {
      const level = Number.isFinite(rms) ? Math.max(0, rms) : 0;
      const step = Math.max(0, dt);
      floor += (level - floor) * toward(step, level < floor ? FLOOR_DOWN_S : FLOOR_UP_S);
      floor = clamp(floor, FLOOR_MIN, FLOOR_MAX);
      peak = level > peak ? level : Math.max(PEAK_MIN, peak + (PEAK_MIN - peak) * toward(step, PEAK_DECAY_S));
      const span = Math.max(peak - floor, 1e-4);
      return clamp((level - floor) / span, 0, 1) ** CURVE;
    },
  };
}

/** A bar's height in px for a level 0..1. */
export function barHeight(level: number): number {
  return Math.round(BAR_MIN + clamp(level, 0, 1) * (BAR_MAX - BAR_MIN));
}

/** A bar's opacity: quiet bars fade back, loud ones stand out. */
export function barOpacity(level: number): number {
  return 0.42 + clamp(level, 0, 1) * 0.5;
}
