import { useEffect, useState } from "react";
import { getMeetingStats, getStatsLine } from "../lib/ipc";
import type { StatsLine, StatsPeriod, StatsReport } from "../lib/types";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { isStatsLine } from "./format";

const isReport = (x: unknown): x is StatsReport => {
  const r = x as StatsReport | null;
  return !!r && typeof r === "object" && Array.isArray(r.weeks) && Array.isArray(r.days) && typeof r.meetings === "number" && !!r.talk && !!r.follow && !!r.recordings;
};

/**
 * A report as the 3.3.0 backend sent it has none of the 3.4.0 figures; they are filled in empty, so
 * the view never reads a missing one.
 */
export function withDefaults(r: StatsReport): StatsReport {
  return {
    ...r,
    them_pace: Array.isArray(r.them_pace) ? r.them_pace : [],
    them_pace_wpm: r.them_pace_wpm ?? null,
    talk_weeks: Array.isArray(r.talk_weeks) ? r.talk_weeks : [],
    turns: r.turns ?? { you_turns: 0, them_turns: 0, you_avg_seconds: null, them_avg_seconds: null, longest_you: null },
    when: Array.isArray(r.when) ? r.when : [],
    length: r.length ?? { avg_seconds: null, median_seconds: null, longest_seconds: null, longest_meeting_id: null, buckets: { under_15: 0, from_15_to_30: 0, from_30_to_60: 0, over_60: 0 } },
    kinds: r.kinds ?? { online: 0, in_person: 0, imported: 0 },
  };
}

export interface StatsState {
  report: StatsReport | null;
  loading: boolean;
  /** True when the answer could not be read or the request failed; the view says it in words. */
  failed: boolean;
  error: string | null;
}

/** The report of one scope and period. Asked again when meetings or workspaces change; an older answer never replaces a newer one. */
export function useStats(scope: string, period: StatsPeriod): StatsState {
  const revision = useWorkspaceStore((s) => s.revision);
  const [state, setState] = useState<StatsState>({ report: null, loading: true, failed: false, error: null });
  useEffect(() => {
    let current = true;
    setState((s) => ({ ...s, loading: true, failed: false, error: null }));
    getMeetingStats(scope, period)
      .then((r) => {
        if (!current) return;
        if (!isReport(r)) setState({ report: null, loading: false, failed: true, error: null });
        else setState({ report: withDefaults(r), loading: false, failed: false, error: null });
      })
      .catch((e) => current && setState({ report: null, loading: false, failed: true, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      current = false;
    };
  }, [scope, period, revision]);
  return state;
}

/** The home card's numbers: null while loading, on a failure, or for anything that is not a line. */
export function useStatsLine(scope: string): StatsLine | null {
  const revision = useWorkspaceStore((s) => s.revision);
  const [line, setLine] = useState<StatsLine | null>(null);
  useEffect(() => {
    let current = true;
    setLine(null);
    getStatsLine(scope)
      .then((l) => current && setLine(isStatsLine(l) ? { ...l, weeks: Array.isArray(l.weeks) ? l.weeks : [] } : null))
      .catch(() => current && setLine(null));
    return () => {
      current = false;
    };
  }, [scope, revision]);
  return line;
}
