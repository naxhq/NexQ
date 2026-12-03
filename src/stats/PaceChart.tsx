// Pace for You and Them on one chart. Two lines in the speaker palette, told apart by shape as well
// as by color (round points for You, square for Them) and named at their ends, so color is never
// the only cue. The text alternative is a sentence plus a table by week.

import { useMemo, useRef } from "react";
import type { StatsPacePoint } from "../lib/types";
import { useT } from "../i18n";
import { useElementWidth } from "../workspace/layout";
import { SrTable, THEM, YOU } from "./charts";
import { shortDay, type T } from "./format";

interface Row {
  week: string;
  you?: number;
  them?: number;
}

/** One row per week that either side has a pace for, oldest first. */
export function paceRows(you: StatsPacePoint[], them: StatsPacePoint[]): Row[] {
  const weeks = new Map<string, Row>();
  for (const p of you) weeks.set(p.week_start, { week: p.week_start, you: p.wpm });
  for (const p of them) weeks.set(p.week_start, { ...(weeks.get(p.week_start) ?? { week: p.week_start }), them: p.wpm });
  return [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week));
}

/** "You 142 · Them 128 words per minute"; one side alone is named alone. Null when neither has a pace. */
export function paceHeadline(youWpm: number | null, themWpm: number | null, t: T): string | null {
  if (youWpm !== null && themWpm !== null) return t("pace.headlineBoth", { you: youWpm, them: themWpm });
  if (youWpm !== null) return t("pace.headlineYou", { you: youWpm });
  if (themWpm !== null) return t("pace.headlineThem", { them: themWpm });
  return null;
}

export function paceDescription(rows: Row[], t: T): string {
  if (rows.length === 0) return t("pace.chartNone");
  const first = rows[0];
  const last = rows[rows.length - 1];
  const side = (r: Row) =>
    [r.you !== undefined ? t("pace.sideYou", { wpm: r.you }) : null, r.them !== undefined ? t("pace.sideThem", { wpm: r.them }) : null].filter(Boolean).join(", ");
  if (rows.length === 1) return t("pace.chartOne", { week: shortDay(first.week), sides: side(first) });
  return t("pace.chartMany", { from: shortDay(first.week), start: side(first), to: shortDay(last.week), end: side(last) });
}

const H = 112;
const PAD_X = 10;
const PAD_TOP = 14;
const PAD_BOTTOM = 18;

export function PaceChart({ you, them }: { you: StatsPacePoint[]; them: StatsPacePoint[] }) {
  const t = useT("stats");
  const box = useRef<HTMLDivElement>(null);
  const measured = useElementWidth(box);
  const rows = useMemo(() => paceRows(you, them), [you, them]);
  const W = Math.max(240, Math.min(measured, 720));
  const values = rows.flatMap((r) => [r.you, r.them]).filter((v): v is number => v !== undefined);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const floor = Math.max(0, Math.floor((lo - 10) / 10) * 10);
  const ceil = Math.ceil((hi + 10) / 10) * 10;
  const x = (i: number) => (rows.length === 1 ? W / 2 : PAD_X + (i * (W - PAD_X * 2)) / (rows.length - 1));
  const y = (wpm: number) => PAD_TOP + (1 - (wpm - floor) / Math.max(1, ceil - floor)) * (H - PAD_TOP - PAD_BOTTOM);
  const line = (pick: (r: Row) => number | undefined) =>
    rows
      .map((r, i) => [i, pick(r)] as const)
      .filter((p): p is readonly [number, number] => p[1] !== undefined)
      .map(([i, v], k) => `${k ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(" ");
  const lastOf = (pick: (r: Row) => number | undefined) => {
    for (let i = rows.length - 1; i >= 0; i--) {
      const v = pick(rows[i]);
      if (v !== undefined) return { i, v };
    }
    return null;
  };
  const youEnd = lastOf((r) => r.you);
  const themEnd = lastOf((r) => r.them);
  // the two end labels never sit on top of each other: the higher value goes above its point
  const labelY = (mine: number, other: number | undefined) => y(mine) + (other !== undefined && mine < other ? 14 : -7);

  return (
    <div ref={box} className="w-full">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={paceDescription(rows, t)}>
        <line x1={PAD_X} x2={W - PAD_X} y1={H - PAD_BOTTOM} y2={H - PAD_BOTTOM} stroke="hsl(var(--border))" />
        {you.length > 0 && <path d={line((r) => r.you)} fill="none" stroke={YOU} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {them.length > 0 && <path d={line((r) => r.them)} fill="none" stroke={THEM} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray="5 3" />}
        {rows.map((r, i) =>
          r.you !== undefined ? <circle key={`y${r.week}`} cx={x(i)} cy={y(r.you)} r={i === youEnd?.i ? 3.5 : 2.5} fill={YOU} /> : null,
        )}
        {rows.map((r, i) =>
          r.them !== undefined ? (
            <rect key={`t${r.week}`} x={x(i) - (i === themEnd?.i ? 3.25 : 2.25)} y={y(r.them) - (i === themEnd?.i ? 3.25 : 2.25)} width={i === themEnd?.i ? 6.5 : 4.5} height={i === themEnd?.i ? 6.5 : 4.5} fill={THEM} />
          ) : null,
        )}
        <text x={PAD_X} y={H - 4} fontSize={10} fill="hsl(var(--muted-foreground))" aria-hidden="true">
          {shortDay(rows[0].week)}
        </text>
        {rows.length > 1 && (
          <text x={W - PAD_X} y={H - 4} fontSize={10} textAnchor="end" fill="hsl(var(--muted-foreground))" aria-hidden="true">
            {shortDay(rows[rows.length - 1].week)}
          </text>
        )}
        {youEnd && (
          <text x={Math.min(W - PAD_X, x(youEnd.i) + 4)} y={labelY(youEnd.v, themEnd?.i === youEnd.i ? themEnd.v : undefined)} fontSize={11} fontWeight={600} textAnchor="end" fill="hsl(var(--foreground))" aria-hidden="true">
            {youEnd.v}
          </text>
        )}
        {themEnd && (
          <text x={Math.min(W - PAD_X, x(themEnd.i) + 4)} y={labelY(themEnd.v, youEnd?.i === themEnd.i ? youEnd.v : undefined)} fontSize={11} fontWeight={600} textAnchor="end" fill="hsl(var(--foreground))" aria-hidden="true">
            {themEnd.v}
          </text>
        )}
      </svg>
      <p className="ui-meta mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <svg width={16} height={8}>
            <line x1={0} x2={16} y1={4} y2={4} stroke={YOU} strokeWidth={2} />
            <circle cx={8} cy={4} r={2.5} fill={YOU} />
          </svg>
          {t("side.you")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width={16} height={8}>
            <line x1={0} x2={16} y1={4} y2={4} stroke={THEM} strokeWidth={2} strokeDasharray="4 2" />
            <rect x={5.5} y={1.5} width={5} height={5} fill={THEM} />
          </svg>
          {t("side.them")}
        </span>
      </p>
      <SrTable
        caption={t("pace.tableCaption")}
        head={[t("table.weekHead"), t("pace.youHead"), t("pace.themHead")]}
        rows={rows.map((r) => [shortDay(r.week), r.you !== undefined ? String(r.you) : t("table.none"), r.them !== undefined ? String(r.them) : t("table.none")])}
      />
    </div>
  );
}
