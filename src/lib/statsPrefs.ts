// Stats: the scope and period the person last looked at are remembered.
import type { StatsPeriod } from "./types";

export const STATS_PERIODS: readonly StatsPeriod[] = ["month", "quarter", "year"];
export const DEFAULT_STATS_PERIOD: StatsPeriod = "month";
/** "all" or a workspace id. */
export const DEFAULT_STATS_SCOPE = "all";

export function normalizeStatsPeriod(value: unknown): StatsPeriod {
  return typeof value === "string" && (STATS_PERIODS as readonly string[]).includes(value) ? (value as StatsPeriod) : DEFAULT_STATS_PERIOD;
}

/** A saved scope is "all" or a workspace id; whether that workspace still exists is for the view to check. */
export function normalizeStatsScope(value: unknown): string {
  return typeof value === "string" && value.trim() !== "" ? value : DEFAULT_STATS_SCOPE;
}
