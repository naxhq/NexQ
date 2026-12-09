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
 * (no React render per frame); the strip slides with a GPU transform.
 */
export function SoundStrip({ live, working = false, className, source = onVoiceLevel }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const bars = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    const paint = (levels: readonly number[], dim = false) => {
      levels.forEach((level, i) => {
        const bar = bars.current[i];
        if (!bar) return;
        bar.style.height = `${barHeight(level)}px`;
        bar.style.opacity = String(dim ? 0.32 : barOpacity(level));
      });
    };
    if (!live) {
      paint([...RESTING, 0], true);
      if (trackRef.current) trackRef.current.style.transform = "translate3d(0,0,0)";
      return;
    }
    const still = reducedMotion();
    const tracker = createLevelTracker();
    // Index 0 is the leftmost bar; the last one waits off the right edge.
    const levels: number[] = Array(BAR_COUNT + 1).fill(0);
    let pending = 0;
    let lastLevel = performance.now();
    let lastFrame = performance.now();
    let offset = 0;
    let frame = 0;
    let gone = false;
    let stop: (() => void) | undefined;
    source((rms) => {
      const now = performance.now();
      pending = Math.max(pending, tracker.next(rms, (now - lastLevel) / 1000));
      lastLevel = now;
    })
      .then((fn) => (gone ? fn() : (stop = fn)))
      .catch(() => {});
    const tick = (now: number) => {
      offset += ((now - lastFrame) * BAR_PITCH) / BAR_MS;
      lastFrame = now;
      while (offset >= BAR_PITCH) {
        offset -= BAR_PITCH;
        levels.shift();
        levels.push(pending);
        pending = 0;
      }
      paint(levels);
      if (trackRef.current) trackRef.current.style.transform = `translate3d(${still ? 0 : -offset.toFixed(2)}px,0,0)`;
      frame = requestAnimationFrame(tick);
    };
    paint(levels);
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
      style={{ width: STRIP_WIDTH, maskImage: EDGE_FADE, WebkitMaskImage: EDGE_FADE }}
    >
      <div ref={trackRef} className="absolute inset-y-0 left-0 flex items-center" style={{ gap: BAR_PITCH - BAR_WIDTH }}>
        {Array.from({ length: BAR_COUNT + 1 }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              bars.current[i] = el;
            }}
            className="block shrink-0 rounded-full bg-current transition-[height] duration-75 ease-out motion-reduce:transition-none"
            style={{ width: BAR_WIDTH, height: barHeight(RESTING[i] ?? 0) }}
          />
        ))}
      </div>
    </div>
  );
}
