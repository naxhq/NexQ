// Your share of the words, week by week for the last 12 weeks. One column per week: the filled part
// is your share, the dashed line is half. A week with no words has no fill and a small mark.

import { useT } from "../i18n";
import type { StatsTalkWeek } from "../lib/types";
import { SrTable, YOU } from "./charts";
import { sharePercent, shortDay, type T } from "./format";

export interface WeekShare {
  week: string;
  /** Your share of the words that week, whole percent; null when nobody said anything. */
  share: number | null;
}

export const weekShares = (weeks: StatsTalkWeek[]): WeekShare[] => weeks.map((w) => ({ week: w.week_start, share: sharePercent(w.you_words, w.them_words) }));

export function talkWeeksDescription(shares: WeekShare[], t: T): string {
  const known = shares.filter((s): s is WeekShare & { share: number } => s.share !== null);
  if (known.length === 0) return t("talk.weeksNone");
  const last = known[known.length - 1];
  const values = known.map((s) => s.share);
  return t("talk.weeksSummary", { low: Math.min(...values), high: Math.max(...values), last: last.share, week: shortDay(last.week) });
}

const W = 360;
const H = 52;
const GAP = 4;

export function TalkWeeks({ weeks }: { weeks: StatsTalkWeek[] }) {
  const t = useT("stats");
  const shares = weekShares(weeks);
  const barW = (W - GAP * (shares.length - 1)) / Math.max(1, shares.length);
  return (
    <div>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={talkWeeksDescription(shares, t)} className="block max-w-full">
        {shares.map((s, i) => {
          const x = i * (barW + GAP);
          const fill = s.share === null ? 0 : (s.share / 100) * H;
          return (
            <g key={s.week}>
              <rect x={x} y={0} width={barW} height={H} rx={2} fill="hsl(var(--muted))" />
              {s.share !== null && <rect x={x} y={H - fill} width={barW} height={fill} rx={2} fill={YOU} />}
              {s.share === null && <rect x={x + barW / 2 - 2} y={H / 2 - 0.75} width={4} height={1.5} fill="hsl(var(--muted-foreground))" opacity={0.6} />}
            </g>
          );
        })}
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="hsl(var(--foreground))" strokeOpacity={0.55} strokeDasharray="3 3" strokeWidth={1} />
      </svg>
      <p className="ui-meta mt-1 flex justify-between text-muted-foreground" style={{ width: W, maxWidth: "100%" }} aria-hidden="true">
        <span>{shortDay(shares[0].week)}</span>
        <span>{t("talk.halfMark")}</span>
        <span>{shortDay(shares[shares.length - 1].week)}</span>
      </p>
      <SrTable
        caption={t("talk.weeksCaption")}
        head={[t("table.weekHead"), t("talk.shareHead")]}
        rows={shares.map((s) => [shortDay(s.week), s.share === null ? t("table.none") : `${s.share}%`])}
      />
    </div>
  );
}
