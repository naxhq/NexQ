import { useEffect, useRef } from "react";
import { onVoiceLevel } from "../lib/events";
import { cn } from "../lib/utils";
import { BAR_COUNT, BAR_MS, BAR_PITCH, BAR_WIDTH, RESTING, barHeight, barOpacity, createLevelTracker } from "./waveform";

/** The strip's width: the bars and the gaps between them. */
export const STRIP_WIDTH = BAR_COUNT * BAR_PITCH - (BAR_PITCH - BAR_WIDTH);

const EDGE_FADE = "linear-gradient(to right, transparent 0, black 8px, black calc(100% - 6px), transparent 100%)";

function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

type LevelSource = (handler: (rms: number) => void) => Promise<() => void>;

/** Made-up speech for the dev preview: syllables in bursts, short pauses between words. */
export const demoLevels: LevelSource = async (handler) => {
  let t = 0;
  const id = window.setInterval(() => {
    t += 1;
    const word = Math.sin(t / 3.1) > -0.35 ? 1 : 0.08;
    handler((0.008 + Math.abs(Math.sin(t * 0.9) * Math.sin(t * 0.23)) * 0.05) * word);
  }, 33);
  return () => window.clearInterval(id);
};

interface Props {
  /** Where the levels come from (the backend's events; the dev preview passes `demoLevels`). */
  source?: LevelSource;
  /** Listening: the strip follows the microphone. Otherwise it rests in its fixed shape. */
  live: boolean;
  /** The take is being worked on: the resting shape, dimmed, with a light passing over it. */
  working?: boolean;
  className?: string;
}

/**
 * The moving sound strip. Each frame writes the bars' heights and the strip's offset straight to the DOM
 * (no React render per frame, and only what changed); the strip slides with a GPU transform. The bars
 * ease in JavaScript, not with a CSS transition: no transition events, nothing for the page to track.
 */
export function SoundStrip({ live, working = false, className, source = onVoiceLevel }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const bars = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    // What each bar shows (px and opacity): written to the DOM only when it changes.
    const shownHeight: number[] = [];
    const shownOpacity: string[] = [];
    const write = (i: number, height: number, opacity: string) => {
      const bar = bars.current[i];
      if (!bar) return;
      const px = Math.round(height * 4) / 4;
      if (shownHeight[i] !== px) {
        shownHeight[i] = px;
        bar.style.height = `${px}px`;
      }
      if (shownOpacity[i] !== opacity) {
        shownOpacity[i] = opacity;
        bar.style.opacity = opacity;
      }
    };
    if (!live) {
      [...RESTING, 0].forEach((level, i) => write(i, barHeight(level), "0.32"));
      if (trackRef.current) trackRef.current.style.transform = "translate3d(0,0,0)";
      return;
    }
    const still = reducedMotion();
    const tracker = createLevelTracker();
    // Index 0 is the leftmost bar; the last one waits off the right edge. `heights` eases toward
    // `levels` (a new bar rises in, the others keep their height as the tape moves).
    const levels: number[] = Array(BAR_COUNT + 1).fill(0);
    const heights: number[] = levels.map((l) => barHeight(l));
    let pending = 0;
    let lastLevel = performance.now();
    let lastFrame = performance.now();
    let offset = 0;
    let frame = 0;
    let gone = false;
    let stop: (() => void) | undefined;
    let lastTransform = "";
    source((rms) => {
      const now = performance.now();
      pending = Math.max(pending, tracker.next(rms, (now - lastLevel) / 1000));
      lastLevel = now;
    })
      .then((fn) => (gone ? fn() : (stop = fn)))
      .catch(() => {});
    const tick = (now: number) => {
      // A hidden window gets no frames: after a long gap the tape starts again from where it is.
      const dt = Math.min(Math.max(now - lastFrame, 0), 100);
      lastFrame = now;
      offset += (dt * BAR_PITCH) / BAR_MS;
      while (offset >= BAR_PITCH) {
        offset -= BAR_PITCH;
        levels.shift();
        levels.push(pending);
        heights.shift();
        heights.push(barHeight(0));
        pending = 0;
      }
      // The newest bars rise to their level in about 60 ms.
      const ease = still ? 1 : 1 - Math.exp(-dt / 30);
      for (let i = 0; i < levels.length; i++) {
        const target = barHeight(levels[i]);
        heights[i] += (target - heights[i]) * ease;
        write(i, heights[i], String(barOpacity(levels[i])));
      }
      const transform = `translate3d(${still ? 0 : -offset.toFixed(2)}px,0,0)`;
      if (transform !== lastTransform && trackRef.current) {
        lastTransform = transform;
        trackRef.current.style.transform = transform;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      stop?.();
    };
  }, [live, source]);

  return (
    <div
      aria-hidden="true"
      className={cn("relative h-[22px] shrink-0 overflow-hidden", working && "voice-strip-working", className)}
      // Its own layout and paint: a bar's new height doesn't make the page around it lay out again.
      style={{ width: STRIP_WIDTH, maskImage: EDGE_FADE, WebkitMaskImage: EDGE_FADE, contain: "strict" }}
    >
      <div ref={trackRef} className="absolute inset-y-0 left-0 flex items-center" style={{ gap: BAR_PITCH - BAR_WIDTH }}>
        {Array.from({ length: BAR_COUNT + 1 }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              bars.current[i] = el;
            }}
            className="block shrink-0 rounded-full bg-current"
            style={{ width: BAR_WIDTH, height: barHeight(RESTING[i] ?? 0) }}
          />
        ))}
      </div>
    </div>
  );
}
