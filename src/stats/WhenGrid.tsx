// When you meet: weekdays across, start hours down from 7:00 to 21:00, with an Early row above
// (before 7:00) and a Late row below (21:00 and after). Each cell is focusable (arrow keys move,
// Home and End jump along the row, Page Up and Down four rows) and says what it holds when focused.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../i18n";
import type { StatsWhenCell } from "../lib/types";
import { useElementWidth } from "../workspace/layout";
import { heatLevel, LEVEL_FILL } from "./charts";
import { formatHours, HOUR_ROWS, meetingsText, rowOfHour, weekdayName, type HourRow, type T } from "./format";

const DAYS = 7;
const MIN_LABEL_W = 44;
const TOP = 18;
const CELL_H = 18;
const GAP = 2;
const CELL_MIN_W = 24;
const CELL_MAX_W = 64;

interface Cell {
  meetings: number;
  seconds: number;
}

export function gridOf(cells: StatsWhenCell[]): Map<string, Cell> {
  const grid = new Map<string, Cell>();
  for (const c of cells) {
    const key = `${rowOfHour(c.hour)}:${c.weekday}`;
    const e = grid.get(key) ?? { meetings: 0, seconds: 0 };
    e.meetings += c.meetings;
    e.seconds += c.seconds;
    grid.set(key, e);
  }
  return grid;
}

/** Room for the row labels at 10px: wide letters (CJK) count full, the rest about 5.6px. The labels come from the language, so the gutter follows them. */
function labelWidth(labels: string[]): number {
  const widest = Math.max(0, ...labels.map((l) => [...l].reduce((w, ch) => w + ((ch.codePointAt(0) ?? 0) >= 0x2e80 ? 10 : 5.6), 0)));
  return Math.max(MIN_LABEL_W, Math.ceil(widest) + 10);
}

const rowName = (row: HourRow, t: T) => (row === "early" ? t("when.early") : row === "late" ? t("when.late") : t("when.hourLabel", { hour: row }));
const rowSpan = (row: HourRow, t: T) =>
  row === "early" ? t("when.spanEarly") : row === "late" ? t("when.spanLate") : t("when.spanHour", { from: row, to: row + 1 });

export function whenDescription(cells: StatsWhenCell[], t: T): string {
  const total = cells.reduce((n, c) => n + c.meetings, 0);
  if (total === 0) return t("when.summaryNone");
  const busiest = [...gridOf(cells).entries()].sort((a, b) => b[1].meetings - a[1].meetings || a[0].localeCompare(b[0]))[0];
  const [row, day] = busiest[0].split(":");
  const r: HourRow = row === "early" || row === "late" ? row : Number(row);
  return t("when.summary", { meetings: meetingsText(total, t), day: weekdayName(Number(day), "long"), span: rowSpan(r, t) });
}

interface Pos {
  r: number;
  d: number;
}

export function WhenGrid({ cells }: { cells: StatsWhenCell[] }) {
  const t = useT("stats");
  const box = useRef<HTMLDivElement>(null);
  const width = useElementWidth(box);
  const grid = useMemo(() => gridOf(cells), [cells]);
  const max = useMemo(() => Math.max(0, ...[...grid.values()].map((c) => c.meetings)), [grid]);
  const LABEL_W = useMemo(() => labelWidth(HOUR_ROWS.map((row) => rowName(row, t))), [t]);
  const cellW = Math.max(CELL_MIN_W, Math.min(CELL_MAX_W, Math.floor((width - LABEL_W) / DAYS) - GAP));
  const W = LABEL_W + DAYS * (cellW + GAP);
  const H = TOP + HOUR_ROWS.length * (CELL_H + GAP);

  const start = useMemo<Pos>(() => {
    let best: Pos = { r: 1, d: 0 };
    let most = 0;
    HOUR_ROWS.forEach((row, r) => {
      for (let d = 0; d < DAYS; d++) {
        const n = grid.get(`${row}:${d}`)?.meetings ?? 0;
        if (n > most) {
          most = n;
          best = { r, d };
        }
      }
    });
    return best;
  }, [grid]);
  const [focus, setFocus] = useState<Pos>(start);
  // the busiest cell is where Tab lands, until the person moves; a new report may have another busiest
  useEffect(() => setFocus(start), [start]);
  const [active, setActive] = useState<Pos | null>(null);
  const refs = useRef<Map<string, SVGRectElement>>(new Map());
  const key = (p: Pos) => `${p.r}:${p.d}`;
  const clamp = (p: Pos): Pos => ({ r: Math.max(0, Math.min(HOUR_ROWS.length - 1, p.r)), d: Math.max(0, Math.min(DAYS - 1, p.d)) });

  const move = (p: Pos) => {
    const next = clamp(p);
    setFocus(next);
    setActive(next);
    refs.current.get(key(next))?.focus();
  };
  const onKey = (e: KeyboardEvent<SVGGElement>) => {
    const p = focus;
    const to: Record<string, Pos> = {
      ArrowLeft: { r: p.r, d: p.d - 1 },
      ArrowRight: { r: p.r, d: p.d + 1 },
      ArrowUp: { r: p.r - 1, d: p.d },
      ArrowDown: { r: p.r + 1, d: p.d },
      PageUp: { r: p.r - 4, d: p.d },
      PageDown: { r: p.r + 4, d: p.d },
      Home: { r: p.r, d: 0 },
      End: { r: p.r, d: DAYS - 1 },
    };
    const next = to[e.key];
    if (!next) return;
    e.preventDefault();
    move(next);
  };

  const textOf = (p: Pos) => {
    const row = HOUR_ROWS[p.r];
    const cell = grid.get(`${row}:${p.d}`);
    const where = t("when.where", { day: weekdayName(p.d, "long"), span: rowSpan(row, t) });
    return cell ? t("when.cell", { where, meetings: meetingsText(cell.meetings, t), time: formatHours(cell.seconds, t) }) : t("when.cellNone", { where });
  };
  const tip = active;

  return (
    <div ref={box} className="relative">
      <div className="relative overflow-x-auto pb-1">
        <div className="relative" style={{ width: W }}>
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="grid" aria-label={whenDescription(cells, t)} aria-rowcount={HOUR_ROWS.length} aria-colcount={DAYS}>
            {Array.from({ length: DAYS }, (_, d) => (
              <text key={d} x={LABEL_W + d * (cellW + GAP) + cellW / 2} y={11} fontSize={10} textAnchor="middle" fill="hsl(var(--muted-foreground))" aria-hidden="true">
                {weekdayName(d)}
              </text>
            ))}
            {HOUR_ROWS.map((row, r) => (
              <text key={String(row)} x={LABEL_W - 6} y={TOP + r * (CELL_H + GAP) + CELL_H - 5} fontSize={10} textAnchor="end" fill="hsl(var(--muted-foreground))" aria-hidden="true">
                {rowName(row, t)}
              </text>
            ))}
            <g onKeyDown={onKey}>
              {HOUR_ROWS.map((row, r) => (
                <g key={String(row)} role="row" aria-rowindex={r + 1}>
                  {Array.from({ length: DAYS }, (_, d) => {
                    const p = { r, d };
                    const cell = grid.get(`${row}:${d}`);
                    const level = heatLevel(cell?.meetings ?? 0, max);
                    return (
                      <rect
                        key={d}
                        ref={(el) => {
                          if (el) refs.current.set(key(p), el);
                          else refs.current.delete(key(p));
                        }}
                        role="gridcell"
                        aria-colindex={d + 1}
                        aria-label={textOf(p)}
                        tabIndex={focus.r === r && focus.d === d ? 0 : -1}
                        data-level={level}
                        x={LABEL_W + d * (cellW + GAP)}
                        y={TOP + r * (CELL_H + GAP)}
                        width={cellW}
                        height={CELL_H}
                        rx={3}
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
              data-testid="when-tip"
              className="ui-meta pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-popover-foreground shadow-md"
              style={{ left: Math.min(Math.max(LABEL_W + tip.d * (cellW + GAP) + cellW / 2, 110), W - 110), top: Math.max(0, TOP + tip.r * (CELL_H + GAP) - 30) }}
            >
              {textOf(tip)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
