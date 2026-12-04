// Hand-rolled SVG charts for the Stats view. Colors are theme tokens (the speaker palette for You
// and Them, primary for time, success and warning for follow-through), so both themes work.
// Each chart has a text alternative: an accessible name that says what it shows, and a table for screen readers.

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { StatsDay, StatsWeek } from "../lib/types";
import { useT } from "../i18n";
import { useElementWidth } from "../workspace/layout";
import { addDays, dayText, formatHours, meetingsText, monthName, parseDay, shortDay, weekdayName, type T } from "./format";

export const YOU = "hsl(var(--speaker-user))";
export const THEM = "hsl(var(--speaker-interviewer))";
export const TIME = "hsl(var(--primary))";

/** Content for screen readers only. */
export function SrTable({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([a, ...rest]) => (
          <tr key={a}>
            <th scope="row">{a}</th>
            {rest.map((cell, i) => (
              <td key={i}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------- sparkline

export function weeksDescription(weeks: StatsWeek[], t: T): string {
  const total = weeks.reduce((n, w) => n + w.seconds, 0);
  const busiest = weeks.reduce<StatsWeek | null>((b, w) => (!b || w.seconds > b.seconds ? w : b), null);
  if (!busiest || total === 0) return t("sparkline.none");
  return t("sparkline.summary", { total: formatHours(total, t), week: shortDay(busiest.week_start), busiest: formatHours(busiest.seconds, t) });
}

/**
 * Time in meetings per week. `decorative` leaves the text alternative out, for a place where a
 * sentence next to it already says the same (the home card).
 */
export function Sparkline({ weeks, width = 168, height = 44, decorative = false }: { weeks: StatsWeek[]; width?: number; height?: number; decorative?: boolean }) {
  const t = useT("stats");
  const max = Math.max(...weeks.map((w) => w.seconds), 1);
  const pad = 3;
  const step = weeks.length > 1 ? (width - pad * 2) / (weeks.length - 1) : 0;
  const pts = weeks.map((w, i) => [pad + i * step, height - pad - (w.seconds / max) * (height - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = pts.length ? `${line} L${pts[pts.length - 1][0].toFixed(1)} ${height - pad} L${pts[0][0].toFixed(1)} ${height - pad} Z` : "";
  const last = pts[pts.length - 1];
  return (
    <>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        {...(decorative ? { "aria-hidden": true as const } : { role: "img", "aria-label": weeksDescription(weeks, t) })}
        className="shrink-0"
      >
        <path d={area} fill={TIME} opacity={0.14} />
        <path d={line} fill="none" stroke={TIME} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
        {last && <circle cx={last[0]} cy={last[1]} r={2.75} fill={TIME} />}
      </svg>
      {!decorative && (
        <SrTable
          caption={t("sparkline.caption")}
          head={[t("sparkline.weekHead"), t("sparkline.timeHead")]}
          rows={weeks.map((w) => [shortDay(w.week_start), t("sparkline.row", { time: formatHours(w.seconds, t), meetings: meetingsText(w.meetings, t) })])}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------- heatmap

const CELL_MIN = 8;
const CELL_MAX = 16;
const GAP = 2;
const LABEL_W = 26;
const TOP = 16;
const ROWS = 7;
const LABELLED_ROWS = [0, 2, 4]; // Monday, Wednesday, Friday

/** Five steps of one hue by share of the busiest day; level 0 is a day with no meetings. */
export function heatLevel(seconds: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (seconds <= 0 || max <= 0) return 0;
  const r = seconds / max;
  return r <= 0.25 ? 1 : r <= 0.5 ? 2 : r <= 0.75 ? 3 : 4;
}
export const LEVEL_FILL = ["hsl(var(--muted))", "hsl(var(--primary) / 0.28)", "hsl(var(--primary) / 0.5)", "hsl(var(--primary) / 0.75)", "hsl(var(--primary))"];

interface Pos {
  w: number;
  d: number;
}

export function Heatmap({ from, today, days }: { from: string; today: string; days: StatsDay[] }) {
  const t = useT("stats");
  const box = useRef<HTMLDivElement>(null);
  const width = useElementWidth(box);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const max = useMemo(() => Math.max(0, ...days.map((d) => d.seconds)), [days]);
  const weeks = useMemo(() => {
    const n = Math.round((parseDay(today).getTime() - parseDay(from).getTime()) / 86400000);
    return Math.floor(n / 7) + 1;
  }, [from, today]);
  const cell = Math.max(CELL_MIN, Math.min(CELL_MAX, Math.floor((width - LABEL_W) / weeks) - GAP));
  const pitch = cell + GAP;
  const W = LABEL_W + weeks * pitch;
  const H = TOP + ROWS * pitch;

  const dateAt = (p: Pos) => addDays(from, p.w * 7 + p.d);
  const exists = (p: Pos) => p.w >= 0 && p.w < weeks && p.d >= 0 && p.d < ROWS && dateAt(p) <= today;
  const last: Pos = useMemo(() => {
    const n = Math.round((parseDay(today).getTime() - parseDay(from).getTime()) / 86400000);
    return { w: Math.floor(n / 7), d: n % 7 };
  }, [from, today]);

  const [focus, setFocus] = useState<Pos>(last);
  const [active, setActive] = useState<Pos | null>(null);
  const refs = useRef<Map<string, SVGRectElement>>(new Map());
  const key = (p: Pos) => `${p.w}:${p.d}`;

  const move = (p: Pos) => {
    // stay on the grid: a column can end early (this week), so clamp the day
    let next = { w: Math.max(0, Math.min(weeks - 1, p.w)), d: Math.max(0, Math.min(ROWS - 1, p.d)) };
    while (!exists(next) && next.d > 0) next = { ...next, d: next.d - 1 };
    if (!exists(next)) next = last;
    setFocus(next);
    setActive(next);
    refs.current.get(key(next))?.focus();
  };

  const onKey = (e: KeyboardEvent<SVGGElement>) => {
    const p = focus;
    const to: Record<string, Pos> = {
      ArrowLeft: { w: p.w - 1, d: p.d },
      ArrowRight: { w: p.w + 1, d: p.d },
      ArrowUp: { w: p.w, d: p.d - 1 },
      ArrowDown: { w: p.w, d: p.d + 1 },
      PageUp: { w: p.w - 4, d: p.d },
      PageDown: { w: p.w + 4, d: p.d },
      Home: { w: 0, d: p.d },
      End: { w: weeks - 1, d: p.d },
    };
    const next = to[e.key];
    if (!next) return;
    e.preventDefault();
    move(next);
  };

  const monthMarks: Array<{ w: number; label: string }> = [];
  let prevMonth = "";
  for (let w = 0; w < weeks; w++) {
    const name = monthName(addDays(from, w * 7));
    if (name !== prevMonth) {
      if (monthMarks.length === 0 || w - monthMarks[monthMarks.length - 1].w >= 3) monthMarks.push({ w, label: name });
      prevMonth = name;
    }
  }

  const total = days.reduce((n, d) => n + d.meetings, 0);
  const summary = total === 0 ? t("year.summaryNone") : t("year.summary", { meetings: meetingsText(total, t), days: t("count.days", { count: days.length }) });
  const tip = active && exists(active) ? active : null;
  const tipDay = tip ? dateAt(tip) : null;
  const tipText = tipDay ? dayText(tipDay, byDate.get(tipDay)?.meetings ?? 0, byDate.get(tipDay)?.seconds ?? 0, t) : "";

  return (
    <div ref={box} className="relative overflow-x-auto pb-1">
      <div className="relative" style={{ width: W }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-label={summary} role="grid" aria-rowcount={ROWS} aria-colcount={weeks}>
          {monthMarks.map((m) => (
            <text key={m.w} x={LABEL_W + m.w * pitch} y={10} fontSize={10} fill="hsl(var(--muted-foreground))" aria-hidden="true">
              {m.label}
            </text>
          ))}
          {LABELLED_ROWS.map((d) => (
            <text key={d} x={0} y={TOP + d * pitch + cell - 1} fontSize={10} fill="hsl(var(--muted-foreground))" aria-hidden="true">
              {weekdayName(d)}
            </text>
          ))}
          <g onKeyDown={onKey}>
            {Array.from({ length: ROWS }, (_, d) => (
              <g key={d} role="row" aria-rowindex={d + 1}>
                {Array.from({ length: weeks }, (_, w) => {
                  const p = { w, d };
                  if (!exists(p)) return null;
                  const date = dateAt(p);
                  const rec = byDate.get(date);
                  const level = heatLevel(rec?.seconds ?? 0, max);
                  const isFocus = focus.w === w && focus.d === d;
                  return (
                    <rect
                      key={w}
                      ref={(el) => {
                        if (el) refs.current.set(key(p), el);
                        else refs.current.delete(key(p));
                      }}
                      role="gridcell"
                      aria-colindex={w + 1}
                      aria-label={dayText(date, rec?.meetings ?? 0, rec?.seconds ?? 0, t)}
                      tabIndex={isFocus ? 0 : -1}
                      data-level={level}
                      x={LABEL_W + w * pitch}
                      y={TOP + d * pitch}
                      width={cell}
                      height={cell}
                      rx={2}
                      fill={LEVEL_FILL[level]}
                      className="focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                      onFocus={() => {
                        setFocus(p);
                        setActive(p);
                      }}
                      onBlur={() => setActive(null)}
                      onMouseEnter={() => setActive(p)}
                      onMouseLeave={() => setActive(null)}
                    />
                  );
                })}
              </g>
            ))}
          </g>
        </svg>
        {tip && (
          <div
            aria-hidden="true"
            className="ui-meta pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-popover-foreground shadow-md"
            style={{ left: Math.min(Math.max(LABEL_W + tip.w * pitch + cell / 2, 80), W - 80), top: Math.max(0, TOP + tip.d * pitch - 30) }}
            data-testid="heatmap-tip"
          >
            {tipText}
          </div>
        )}
      </div>
      <div className="ui-meta mt-2 flex items-center gap-1.5 text-muted-foreground" aria-hidden="true">
        <span>{t("year.less")}</span>
        {LEVEL_FILL.map((f, i) => (
          <svg key={i} width={10} height={10}>
            <rect width={10} height={10} rx={2} fill={f} />
          </svg>
        ))}
        <span>{t("year.more")}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- talk balance and follow-through

/** Two shares of one whole, as a single bar; the words say what the colors mean. */
export function SplitBar({
  a,
  b,
  colorA,
  colorB,
  label,
}: {
  a: number;
  b: number;
  colorA: string;
  colorB: string;
  /** The text alternative: what the two shares are. */
  label: string;
}) {
  const total = a + b;
  const wa = total > 0 ? (a / total) * 100 : 0;
  const gap = a > 0 && b > 0 ? 0.8 : 0;
  return (
    <svg width="100%" height={10} viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label={label} className="block overflow-hidden rounded-full">
      <rect x={0} y={0} width={100} height={10} fill="hsl(var(--muted))" />
      {a > 0 && <rect x={0} y={0} width={Math.max(0, wa - gap / 2)} height={10} fill={colorA} />}
      {b > 0 && <rect x={wa + gap / 2} y={0} width={Math.max(0, 100 - wa - gap / 2)} height={10} fill={colorB} />}
    </svg>
  );
}
export const SIDE_COLORS = { you: YOU, them: THEM, done: "hsl(var(--success))", open: "hsl(var(--warning))" };
