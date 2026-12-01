// Hand-rolled SVG charts for the Stats view. Colors are theme tokens (the speaker palette for You
// and Them, primary for time, success and warning for follow-through), so both themes work.
// Each chart has a text alternative: an accessible name that says what it shows, and a table for screen readers.

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { StatsDay, StatsPacePoint, StatsWeek } from "../lib/types";
import { useElementWidth } from "../workspace/layout";
import { addDays, dayText, formatHours, monthName, parseDay, shortDay } from "./format";

const YOU = "hsl(var(--speaker-user))";
const THEM = "hsl(var(--speaker-interviewer))";
const TIME = "hsl(var(--primary))";

/** Content for screen readers only. */
function SrTable({ caption, head, rows }: { caption: string; head: [string, string]; rows: Array<[string, string]> }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{head[0]}</th>
          <th scope="col">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([a, b]) => (
          <tr key={a}>
            <th scope="row">{a}</th>
            <td>{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------- sparkline

export function weeksDescription(weeks: StatsWeek[]): string {
  const total = weeks.reduce((n, w) => n + w.seconds, 0);
  const busiest = weeks.reduce<StatsWeek | null>((b, w) => (!b || w.seconds > b.seconds ? w : b), null);
  if (!busiest || total === 0) return "Hours in meetings per week over the last 12 weeks: no meetings.";
  return `Hours in meetings per week over the last 12 weeks: ${formatHours(total)} in all. The busiest week began ${shortDay(busiest.week_start)} with ${formatHours(busiest.seconds)}.`;
}

export function Sparkline({ weeks, width = 168, height = 44 }: { weeks: StatsWeek[]; width?: number; height?: number }) {
  const max = Math.max(...weeks.map((w) => w.seconds), 1);
  const pad = 3;
  const step = weeks.length > 1 ? (width - pad * 2) / (weeks.length - 1) : 0;
  const pts = weeks.map((w, i) => [pad + i * step, height - pad - (w.seconds / max) * (height - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = pts.length ? `${line} L${pts[pts.length - 1][0].toFixed(1)} ${height - pad} L${pts[0][0].toFixed(1)} ${height - pad} Z` : "";
  const last = pts[pts.length - 1];
  return (
    <>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={weeksDescription(weeks)} className="shrink-0">
        <path d={area} fill={TIME} opacity={0.14} />
        <path d={line} fill="none" stroke={TIME} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
        {last && <circle cx={last[0]} cy={last[1]} r={2.75} fill={TIME} />}
      </svg>
      <SrTable
        caption="Hours in meetings, by week"
        head={["Week beginning", "Time in meetings"]}
        rows={weeks.map((w) => [shortDay(w.week_start), `${formatHours(w.seconds)}, ${w.meetings} ${w.meetings === 1 ? "meeting" : "meetings"}`])}
      />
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
const WEEKDAY_LABELS: Record<number, string> = { 0: "Mon", 2: "Wed", 4: "Fri" };

/** Five steps of one hue by share of the busiest day; level 0 is a day with no meetings. */
export function heatLevel(seconds: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (seconds <= 0 || max <= 0) return 0;
  const r = seconds / max;
  return r <= 0.25 ? 1 : r <= 0.5 ? 2 : r <= 0.75 ? 3 : 4;
}
const LEVEL_FILL = ["hsl(var(--muted))", "hsl(var(--primary) / 0.28)", "hsl(var(--primary) / 0.5)", "hsl(var(--primary) / 0.75)", "hsl(var(--primary))"];

interface Pos {
  w: number;
  d: number;
}

export function Heatmap({ from, today, days }: { from: string; today: string; days: StatsDay[] }) {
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
  const summary = total === 0 ? "Meeting time per day over the last year: no meetings." : `Meeting time per day over the last year: ${total} ${total === 1 ? "meeting" : "meetings"} on ${days.length} ${days.length === 1 ? "day" : "days"}. Move between days with the arrow keys.`;
  const tip = active && exists(active) ? active : null;
  const tipDay = tip ? dateAt(tip) : null;
  const tipText = tipDay ? dayText(tipDay, byDate.get(tipDay)?.meetings ?? 0, byDate.get(tipDay)?.seconds ?? 0) : "";

  return (
    <div ref={box} className="relative overflow-x-auto pb-1">
      <div className="relative" style={{ width: W }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-label={summary} role="grid" aria-rowcount={ROWS} aria-colcount={weeks}>
          {monthMarks.map((m) => (
            <text key={m.w} x={LABEL_W + m.w * pitch} y={10} fontSize={10} fill="hsl(var(--muted-foreground))" aria-hidden="true">
              {m.label}
            </text>
          ))}
          {Object.entries(WEEKDAY_LABELS).map(([d, label]) => (
            <text key={d} x={0} y={TOP + Number(d) * pitch + cell - 1} fontSize={10} fill="hsl(var(--muted-foreground))" aria-hidden="true">
              {label}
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
                      aria-label={dayText(date, rec?.meetings ?? 0, rec?.seconds ?? 0)}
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
        <span>Less</span>
        {LEVEL_FILL.map((f, i) => (
          <svg key={i} width={10} height={10}>
            <rect width={10} height={10} rx={2} fill={f} />
          </svg>
        ))}
        <span>More</span>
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

// ---------------------------------------------------------------- pace

export function paceDescription(points: StatsPacePoint[]): string {
  if (points.length === 0) return "Your speaking pace: not enough of your speech yet.";
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length === 1) return `Your speaking pace: about ${last.wpm} words per minute, in the week of ${shortDay(last.week_start)}.`;
  return `Your speaking pace over time: from about ${first.wpm} words per minute in the week of ${shortDay(first.week_start)} to about ${last.wpm} in the week of ${shortDay(last.week_start)}.`;
}

export function PaceChart({ points }: { points: StatsPacePoint[] }) {
  const box = useRef<HTMLDivElement>(null);
  const measured = useElementWidth(box);
  const W = Math.max(220, Math.min(measured, 640));
  const H = 96;
  const padX = 8;
  const padTop = 10;
  const padBottom = 18;
  const lo = Math.min(...points.map((p) => p.wpm));
  const hi = Math.max(...points.map((p) => p.wpm));
  const floor = Math.max(0, Math.floor((lo - 10) / 10) * 10);
  const ceil = Math.ceil((hi + 10) / 10) * 10;
  const x = (i: number) => (points.length === 1 ? W / 2 : padX + (i * (W - padX * 2)) / (points.length - 1));
  const y = (wpm: number) => padTop + (1 - (wpm - floor) / Math.max(1, ceil - floor)) * (H - padTop - padBottom);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.wpm).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <div ref={box} className="w-full">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={paceDescription(points)}>
        <line x1={padX} x2={W - padX} y1={H - padBottom} y2={H - padBottom} stroke="hsl(var(--border))" />
        <path d={path} fill="none" stroke={YOU} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={p.week_start} cx={x(i)} cy={y(p.wpm)} r={i === points.length - 1 ? 3.5 : 2.25} fill={YOU} />
        ))}
        <text x={padX} y={H - 4} fontSize={10} fill="hsl(var(--muted-foreground))" aria-hidden="true">
          {shortDay(points[0].week_start)}
        </text>
        {points.length > 1 && (
          <text x={W - padX} y={H - 4} fontSize={10} textAnchor="end" fill="hsl(var(--muted-foreground))" aria-hidden="true">
            {shortDay(last.week_start)}
          </text>
        )}
        <text x={Math.min(W - padX, x(points.length - 1) + 8)} y={y(last.wpm) - 6} fontSize={11} fontWeight={600} textAnchor="end" fill="hsl(var(--foreground))" aria-hidden="true">
          {last.wpm}
        </text>
      </svg>
      <SrTable
        caption="Your speaking pace, by week"
        head={["Week beginning", "Words per minute"]}
        rows={points.map((p) => [shortDay(p.week_start), `${p.wpm} (from ${p.words} of your words)`])}
      />
    </div>
  );
}
