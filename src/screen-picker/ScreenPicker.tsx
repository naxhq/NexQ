import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { bigEnough, dragRect, sizeLabelPosition, type PickRect, type Point } from "./pickerMath";

/** The frozen picture of the monitor, as the backend sends it. */
export interface PickerFrame {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

/** What the backend needs to cut the area out of the original frame: the rectangle and the page size, in CSS pixels. */
export interface PickerSelection extends PickRect {
  viewportWidth: number;
  viewportHeight: number;
}

interface Props {
  /** The one line of instructions, already in the user's language. */
  hint: string;
  /** The monitor's picture. Without it the window stays dark (tests, or while loading). */
  frame?: PickerFrame | null;
  /** Called once the picture is on screen. */
  onDrawn?: () => void;
  /** A rectangle was dropped. Resolves false when the backend found it too small. */
  onSelect: (selection: PickerSelection) => unknown;
  /** Enter: the whole screen. */
  onWhole: () => void;
  /** Esc or a right click. */
  onCancel: () => void;
}

const SCRIM = "rgba(0, 0, 0, 0.5)";

/**
 * A shown window that runs no animation frames anyway: the picture counts as drawn after this long. A window
 * that isn't shown yet (how the picker starts) doesn't wait at all, see FrameCanvas.
 */
export const DRAWN_FALLBACK_MS = 100;

const rootStyle: CSSProperties = { position: "fixed", inset: 0, overflow: "hidden", cursor: "crosshair", background: "#08080a" };
const fill: CSSProperties = { position: "absolute", inset: 0 };

function FrameCanvas({ frame, onDrawn }: { frame: PickerFrame; onDrawn?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    canvas.width = frame.width;
    canvas.height = frame.height;
    context.putImageData(new ImageData(frame.rgba as Uint8ClampedArray<ArrayBuffer>, frame.width, frame.height), 0, 0);
    // Two frames on: the picture has really been painted. A window that isn't
    // shown yet runs no animation frames (WebKit on Linux and macOS), and the
    // window is only shown once drawn: there the picture, in the canvas already,
    // counts as drawn at once (on the next task), with no wait for frames that
    // never come.
    let done = false;
    const drawn = () => {
      if (done) return;
      done = true;
      onDrawn?.();
    };
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(drawn);
    });
    const fallback = setTimeout(drawn, document.visibilityState === "hidden" ? 0 : DRAWN_FALLBACK_MS);
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      clearTimeout(fallback);
    };
    // The picture is drawn once per frame; the callback is not a reason to draw again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame]);
  return <canvas ref={ref} style={{ ...fill, width: "100%", height: "100%" }} />;
}

/**
 * The area picker: the frozen monitor, dimmed. Drag a rectangle (it shows undimmed
 * with its size), let go to take it; Enter takes the whole screen, Esc or a right
 * click cancels. A drag under 8 x 8 pixels is ignored and the picker stays open.
 */
export function ScreenPicker({ hint, frame, onDrawn, onSelect, onWhole, onCancel }: Props) {
  const [rect, setRect] = useState<PickRect | null>(null);
  const [dragging, setDragging] = useState(false);
  const start = useRef<Point | null>(null);
  const finished = useRef(false);
  const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (!finished.current) {
          finished.current = true;
          onWhole();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, onWhole]);

  // The listeners go on in the mouse-down handler itself, so a very quick press and release is never missed.
  const stopListening = useRef<(() => void) | null>(null);
  useEffect(() => () => stopListening.current?.(), []);

  const drop = async (event: MouseEvent) => {
    const from = start.current;
    start.current = null;
    stopListening.current?.();
    setDragging(false);
    if (!from || event.button !== 0) {
      setRect(null);
      return;
    }
    const view = viewport();
    const area = dragRect(from, { x: event.clientX, y: event.clientY }, view);
    if (!bigEnough(area)) {
      setRect(null);
      return;
    }
    setRect(area);
    finished.current = true;
    try {
      const taken = await onSelect({ ...area, viewportWidth: view.width, viewportHeight: view.height });
      // The backend refused it (too small): the picker stays open.
      if (taken === false) {
        finished.current = false;
        setRect(null);
      }
    } catch {
      finished.current = false;
      setRect(null);
    }
  };

  const onMouseDown = (event: React.MouseEvent) => {
    if (event.button !== 0 || finished.current) return;
    stopListening.current?.();
    start.current = { x: event.clientX, y: event.clientY };
    setRect({ x: event.clientX, y: event.clientY, width: 0, height: 0 });
    setDragging(true);
    const move = (e: MouseEvent) => {
      if (start.current) setRect(dragRect(start.current, { x: e.clientX, y: e.clientY }, viewport()));
    };
    const up = (e: MouseEvent) => void drop(e);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    stopListening.current = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      stopListening.current = null;
    };
  };

  const ratio = window.devicePixelRatio || 1;
  const label = rect && rect.width > 0 && rect.height > 0 ? sizeLabelPosition(rect, viewport()) : null;
  return (
    <div
      data-testid="screen-picker"
      role="application"
      aria-label={hint}
      style={rootStyle}
      onMouseDown={onMouseDown}
      onContextMenu={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      {frame && <FrameCanvas frame={frame} onDrawn={onDrawn} />}
      {rect && rect.width > 0 && rect.height > 0 ? (
        <div
          data-testid="selection"
          style={{
            position: "absolute",
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
            boxSizing: "border-box",
            border: "1px solid rgba(255, 255, 255, 0.92)",
            boxShadow: `0 0 0 100vmax ${SCRIM}`,
            pointerEvents: "none",
          }}
        />
      ) : (
        <div style={{ ...fill, background: SCRIM, pointerEvents: "none" }} />
      )}
      {rect && label && (
        <div
          data-testid="size-label"
          style={{
            position: "absolute",
            ...label,
            padding: "3px 8px",
            borderRadius: 6,
            background: "rgba(12, 12, 16, 0.88)",
            color: "#f4f4f6",
            font: "600 12px/16px 'Segoe UI', system-ui, sans-serif",
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
            pointerEvents: "none",
          }}
        >
          {Math.round(rect.width * ratio)} × {Math.round(rect.height * ratio)}
        </div>
      )}
      <div
        role="status"
        style={{
          position: "absolute",
          top: 24,
          left: "50%",
          transform: "translateX(-50%)",
          maxWidth: "80vw",
          padding: "8px 16px",
          borderRadius: 999,
          background: "rgba(12, 12, 16, 0.9)",
          border: "1px solid rgba(255, 255, 255, 0.14)",
          color: "#f4f4f6",
          font: "500 14px/20px 'Segoe UI', system-ui, sans-serif",
          textAlign: "center",
          opacity: dragging ? 0 : 1,
          transition: "opacity 120ms ease-out",
          pointerEvents: "none",
        }}
      >
        {hint}
      </div>
    </div>
  );
}
