import { useLayoutEffect, useRef, useState } from "react";
import { Tooltip } from "../ui";

/**
 * A settings nav label that never wraps: one line, cut with an ellipsis when the words are longer than
 * the sidebar (a long translation), and then the full words show in a tooltip.
 */
export function NavLabel({ label }: { label: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setClipped(el.scrollWidth > el.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [label]);

  return (
    <Tooltip content={label} disabled={!clipped}>
      <span ref={ref} className="min-w-0 flex-1 truncate text-left">
        {label}
      </span>
    </Tooltip>
  );
}
