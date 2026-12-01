import { useEffect, useState } from "react";
import { getMeetingStats, getStatsLine } from "../lib/ipc";
import type { StatsLine, StatsPeriod, StatsReport } from "../lib/types";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { isStatsLine } from "./format";

const isReport = (x: unknown): x is StatsReport => {
  const r = x as StatsReport | null;
  return !!r && typeof r === "object" && Array.isArray(r.weeks) && Array.isArray(r.days) && typeof r.meetings === "number" && !!r.talk && !!r.follow && !!r.recordings;
};

export interface StatsState {
  report: StatsReport | null;
  loading: boolean;
  error: string | null;
}

/** The report of one scope and period. Asked again when meetings or workspaces change; an older answer never replaces a newer one. */
export function useStats(scope: string, period: StatsPeriod): StatsState {
  const revision = useWorkspaceStore((s) => s.revision);
  const [state, setState] = useState<StatsState>({ report: null, loading: true, error: null });
  useEffect(() => {
    let current = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    getMeetingStats(scope, period)
      .then((r) => {
        if (!current) return;
        if (!isReport(r)) setState({ report: null, loading: false, error: "The stats could not be read." });
        else setState({ report: r, loading: false, error: null });
      })
      .catch((e) => current && setState({ report: null, loading: false, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      current = false;
    };
  }, [scope, period, revision]);
  return state;
}

/** The quiet line of the home: null while loading, on a failure, or for anything that is not a line. */
export function useStatsLine(scope: string): StatsLine | null {
  const revision = useWorkspaceStore((s) => s.revision);
  const [line, setLine] = useState<StatsLine | null>(null);
  useEffect(() => {
    let current = true;
    setLine(null);
    getStatsLine(scope)
      .then((l) => current && setLine(isStatsLine(l) ? l : null))
      .catch(() => current && setLine(null));
    return () => {
      current = false;
    };
  }, [scope, revision]);
  return line;
}
