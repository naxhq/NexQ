import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, ClipboardCheck, Mic, MicOff, TriangleAlert, X } from "lucide-react";
import { getVoiceStatus, setVoicePillHitArea, voiceCancel, voiceToggle } from "../lib/ipc";
import { onVoicePillPointerEntered, onVoicePillPointerLeft, onVoiceStatus } from "../lib/events";
import { backendTextNow } from "../lib/backendMessage";
import { isLinuxPlatform, isMacPlatform } from "../lib/shortcutLabel";
import { cn } from "../lib/utils";
import type { VoiceStatus } from "../lib/types";
import { useT } from "../i18n";
import { TruncatedText } from "../ui/TruncatedText";
import { useVoiceStore } from "../stores/voiceStore";
import { SoundStrip, demoLevels } from "./SoundStrip";
import { playCue } from "./cues";
import { openSettingsInLauncher } from "./openSettings";
import { useVoiceKeyLabel } from "./useVoiceKeyLabel";

/** The pill's height, and its gap to the edges of its window it sits against (the room is for the shadow). */
const PILL_H = 40;
const PILL_EDGE = 12;
/** Extra room around the drawn pill that still takes clicks (the shadow's edge, a hand that is a pixel off). */
const HIT_SLACK = 3;

/** The pill only shows dictation; a voice question has its own window. */
function dictationOnly(status: VoiceStatus): VoiceStatus {
  return status.phase !== "idle" && status.mode !== "dictate" ? { phase: "idle" } : status;
}

/**
 * The dictation pill. Its window never changes size or takes the focus: the pill inside grows from a round
 * mark into a capsule (the sound strip while listening, a short notice after), and tells the backend which
 * part of the window it covers so clicks elsewhere reach the app below.
 */
export function VoicePill({ demo }: { demo?: { status: VoiceStatus; hover?: boolean } } = {}) {
  const t = useT("voice");
  const [status, setStatus] = useState<VoiceStatus>(demo?.status ?? { phase: "idle" });
  const [hover, setHover] = useState(!!demo?.hover);
  const sounds = useVoiceStore((s) => s.settings.sounds) && !demo;
  const savedKey = useVoiceKeyLabel("dictate");
  const keyLabel = demo ? "Ctrl+Alt+Shift+D" : savedKey;
  // The window sits where the person chose (the backend places it); the pill sits against the same edges in it.
  const position = useVoiceStore((s) => s.settings.pill_position) ?? "bottom_center";
  const [vertical, horizontal] = position.split("_") as ["top" | "bottom", "left" | "center" | "right"];
  const lastMoveRef = useRef<{ x: number; y: number } | null>(null);
  const leftAtRef = useRef(0);

  useEffect(() => {
    if (demo) return;
    void useVoiceStore.getState().load();
    let gone = false;
    let stop: (() => void) | undefined;
    const clearHover = () => {
      leftAtRef.current = performance.now();
      setHover(false);
    };
    getVoiceStatus()
      .then((s) => !gone && setStatus(dictationOnly(s)))
      .catch(() => {});
    onVoiceStatus((s) => setStatus(dictationOnly(s)))
      .then((fn) => (gone ? fn() : (stop = fn)))
      .catch(() => {});
    // A quick move off the pill can leave the page believing the pointer is still on it.
    let stopLeft: (() => void) | undefined;
    onVoicePillPointerLeft(clearHover)
      .then((fn) => (gone ? fn() : (stopLeft = fn)))
      .catch(() => {});
    // On macOS the pill never takes the focus, so its page gets no pointer moves: the window says
    // when the pointer comes on.
    let stopEntered: (() => void) | undefined;
    onVoicePillPointerEntered(() => {
      lastMoveRef.current = null;
      setHover(true);
    })
      .then((fn) => (gone ? fn() : (stopEntered = fn)))
      .catch(() => {});
    window.addEventListener("blur", clearHover);
    document.addEventListener("mouseleave", clearHover);
    return () => {
      gone = true;
      stop?.();
      stopLeft?.();
      stopEntered?.();
      window.removeEventListener("blur", clearHover);
      document.removeEventListener("mouseleave", clearHover);
    };
  }, []);

  // The start and stop sounds.
  const previous = useRef(status.phase);
  useEffect(() => {
    const was = previous.current;
    previous.current = status.phase;
    if (!sounds || was === status.phase) return;
    if (status.phase === "listening") playCue("start");
    else if (was === "listening") playCue("stop");
  }, [sounds, status.phase]);

  const phase = status.phase;
  const listening = phase === "listening";
  const working = phase === "transcribing";

  const onPill = useCallback(() => {
    if (phase === "idle" || phase === "listening") voiceToggle("dictate").catch(() => {});
    else if (phase === "error" || (phase === "done" && status.block && status.block !== "failed")) openSettingsInLauncher("voice").catch(() => {});
  }, [phase, status]);

  // Width: the content's own, animated (the window stays the same size).
  const contentRef = useRef<HTMLSpanElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(PILL_H);
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(PILL_H, Math.ceil(el.getBoundingClientRect().width)));
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  // The clickable part follows the pill (once its width has settled, and while it moves or shrinks).
  useEffect(() => {
    const el = pillRef.current;
    if (!el) return;
    let raf = 0;
    let lastKey = "";
    // The pill and the cancel button beside it (placed outside the pill's own box, so it stays centred).
    const report = () => {
      const rects = [el, ...Array.from(el.children)].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
      if (rects.length === 0) return; // not laid out yet (a hidden window)
      const left = Math.min(...rects.map((r) => r.left));
      const top = Math.min(...rects.map((r) => r.top));
      const right = Math.max(...rects.map((r) => r.right));
      const bottom = Math.max(...rects.map((r) => r.bottom));
      const area = {
        x: Math.floor(left - HIT_SLACK),
        y: Math.floor(top - HIT_SLACK),
        width: Math.ceil(right - left + HIT_SLACK * 2),
        height: Math.ceil(bottom - top + HIT_SLACK * 2),
      };
      const key = `${area.x},${area.y},${area.width},${area.height}`;
      if (key === lastKey) return;
      lastKey = key;
      setVoicePillHitArea(area).catch(() => {});
    };
    const schedule = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        raf = 0;
        report();
      });
    };
    report();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    ro?.observe(el);
    const btn = buttonRef.current;
    if (btn) ro?.observe(btn);
    // The 220ms width transition runs on `<button className="voice-pill">`, not the outer wrapper.
    const onEnd = (e: TransitionEvent) => {
      if ((e.target === buttonRef.current && e.propertyName === "width") || e.target === el) {
        report();
        schedule();
      }
    };
    el.addEventListener("transitionend", onEnd);
    const settleId = window.setTimeout(report, 260);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(settleId);
      ro?.disconnect();
      el.removeEventListener("transitionend", onEnd);
    };
    // `position` & `phase`: re-report when the corner changes or a notice replaces the pill.
  }, [width, listening, working, position, phase]);

  const pasteKeys = isMacPlatform() ? "⌘V" : "Ctrl+V";
  let content: ReactNode;
  let label: string;
  if (listening) {
    label = keyLabel ? t("pill.listening", { keys: keyLabel }) : t("pill.listeningClick");
    content = (
      <>
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-50 motion-reduce:hidden" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
        </span>
        <SoundStrip live source={demo ? demoLevels : undefined} className="text-foreground/90" />
      </>
    );
  } else if (working) {
    label = t("pill.transcribing");
    content = <SoundStrip live={false} working className="text-foreground" />;
  } else if (phase === "done") {
    const pasted = status.delivered === "typed";
    label = pasted
      ? t("pill.pasted")
      : status.block === "accessibility"
        ? t("pill.allowAccessibility")
        : status.block === "waylandDenied" || status.block === "waylandNoWay"
          ? t("pill.setUpPasting")
          : status.block
            ? t("pill.pressToPaste", { keys: pasteKeys })
            : t("pill.copied");
    content = (
      <>
        {pasted ? <Check className="h-4 w-4 shrink-0 text-success" strokeWidth={2.5} aria-hidden="true" /> : <ClipboardCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
        <span className="whitespace-nowrap text-[13px] font-medium">{label}</span>
      </>
    );
  } else if (phase === "nothing") {
    label = t("pill.nothing");
    content = (
      <>
        <MicOff className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="whitespace-nowrap text-[13px] font-medium text-muted-foreground">{label}</span>
      </>
    );
  } else if (phase === "error") {
    label = backendTextNow(status.error);
    content = (
      <>
        <TriangleAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <TruncatedText text={label} bare className="max-w-[280px] text-[13px] font-medium" />
      </>
    );
  } else {
    label = keyLabel ? t("pill.start", { keys: keyLabel }) : t("pill.dictate");
    content = (
      <>
        <Mic className={cn("h-4 w-4 shrink-0 transition-colors duration-150", hover ? "text-foreground" : "text-muted-foreground")} aria-hidden="true" />
        {hover && (
          <span className="voice-fade-in flex items-center gap-2 whitespace-nowrap pr-1 text-[13px] font-medium">
            {t("pill.dictate")}
            {keyLabel && <kbd className="rounded-md border border-white/10 bg-white/5 px-1.5 py-px font-sans text-[11px] font-medium text-muted-foreground">{keyLabel}</kbd>}
          </span>
        )}
      </>
    );
  }

  const roomy = phase !== "idle" || hover;
  const clickable = phase === "idle" || listening || phase === "error" || (phase === "done" && !!status.block && status.block !== "failed");

  return (
    <div className="dark pointer-events-none fixed inset-0 select-none">
      <div role="status" aria-live="polite" className="sr-only">
        {label}
      </div>
      <div
        ref={pillRef}
        className={cn("pointer-events-auto absolute flex items-center", horizontal === "center" && "left-1/2 -translate-x-1/2")}
        style={{
          height: PILL_H,
          [vertical]: PILL_EDGE,
          ...(horizontal === "left" ? { left: PILL_EDGE } : horizontal === "right" ? { right: PILL_EDGE } : {}),
        }}
        onMouseEnter={() => {
          lastMoveRef.current = null;
          setHover(true);
        }}
        // Back on the pill after a leave the page didn't see: no enter comes, but moves do.
        // Ignore a single queued duplicate move at the exact pre-leave coordinates right after backend leave.
        onMouseMove={(e) => {
          const prev = lastMoveRef.current;
          if (prev && prev.x === e.clientX && prev.y === e.clientY && performance.now() - leftAtRef.current < 120) {
            return;
          }
          lastMoveRef.current = { x: e.clientX, y: e.clientY };
          setHover(true);
        }}
        onMouseLeave={() => {
          lastMoveRef.current = null;
          setHover(false);
        }}
      >
        <button
          ref={buttonRef}
          type="button"
          aria-label={label}
          onClick={onPill}
          disabled={!clickable}
          className={cn(
            "voice-pill relative flex h-10 items-center justify-center overflow-hidden rounded-full border text-foreground outline-none",
            "bg-[hsl(228_22%_9%/0.94)] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.04)]",
            !isLinuxPlatform() && "backdrop-blur-xl",
            "focus-visible:ring-2 focus-visible:ring-ring/60",
            listening ? "border-success/25" : "border-white/10",
            phase === "idle" && "hover:border-white/20 hover:bg-[hsl(228_20%_12%/0.96)]",
            clickable ? "cursor-pointer" : "cursor-default",
            phase !== "idle" && phase !== "listening" && phase !== "transcribing" && "voice-fade-in",
          )}
          style={{ width }}
        >
          <span ref={contentRef} className={cn("flex w-max items-center gap-2.5", roomy ? "px-3.5" : "px-3")}>
            {content}
          </span>
        </button>
        {(listening || working) && (
          <button
            type="button"
            aria-label={t("pill.cancel")}
            onClick={() => voiceCancel().catch(() => {})}
            className={cn(
              // Beside the pill, on the side away from the screen's edge.
              horizontal === "right" ? "right-full mr-1.5" : "left-full ml-1.5",
              "voice-fade-in absolute top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-[hsl(228_22%_9%/0.94)] text-muted-foreground shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6)] outline-none transition-colors duration-150",
              !isLinuxPlatform() && "backdrop-blur-xl",
              "hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60",
            )}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Dev only: `?view=voice-pill&demo=<state>` previews one state in a browser, over a plain backdrop. */
const DEMO_STATES: Record<string, { status: VoiceStatus; hover?: boolean }> = {
  idle: { status: { phase: "idle" } },
  hover: { status: { phase: "idle" }, hover: true },
  listening: { status: { phase: "listening", mode: "dictate" } },
  transcribing: { status: { phase: "transcribing", mode: "dictate" } },
  pasted: { status: { phase: "done", mode: "dictate", delivered: "typed", block: null, words: 12 } },
  copied: { status: { phase: "done", mode: "dictate", delivered: "copied", block: "waylandDenied", words: 12 } },
  nothing: { status: { phase: "nothing", mode: "dictate" } },
};

function demoState(): { status: VoiceStatus; hover?: boolean } | undefined {
  if (!import.meta.env.DEV) return undefined;
  const name = new URLSearchParams(window.location.search).get("demo");
  return name ? (DEMO_STATES[name] ?? DEMO_STATES.listening) : undefined;
}

/** The pill window's root: transparent, always dark (it floats over any app, light or dark). */
export function VoicePillWindow() {
  const demo = demoState();
  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.documentElement.style.background = demo ? "hsl(220 14% 84%)" : "transparent";
    document.body.style.background = "transparent";
  }, [demo]);
  return <VoicePill demo={demo} />;
}
