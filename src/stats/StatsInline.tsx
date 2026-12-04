import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Tooltip } from "../ui";
import { useT } from "../i18n";
import { cn } from "../lib/utils";
import { useConfigStore } from "../stores/configStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { Sparkline } from "./charts";
import { formatHours, statsCardText } from "./format";
import { useStatsLine } from "./useStats";

/**
 * The stats entry of the workspace home, on the one quiet line under the wave: `count` (the
 * workspace's meetings, passed in so the number is said once), the hours of this month, a small
 * sparkline of the last weeks, and a "Stats" link that opens the Stats view for this workspace.
 * Without meetings this month (or while the line loads, or if it cannot be read) only the count
 * and the link show.
 */
export function StatsInline({ workspaceId, count, className }: { workspaceId: string; count: ReactNode; className?: string }) {
  const t = useT("stats");
  const line = useStatsLine(workspaceId);
  const setView = useWorkspaceStore((s) => s.setView);
  const setStatsScope = useConfigStore((s) => s.setStatsScope);
  const month = !!line && line.any;
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5", className)}>
      {count}
      {month && (
        <>
          <span aria-hidden="true" className="ui-meta text-muted-foreground/60">
            ·
          </span>
          <span className="ui-meta whitespace-nowrap tabular-nums text-muted-foreground">{t("inline.hoursThisMonth", { hours: formatHours(line.seconds, t) })}</span>
        </>
      )}
      <Tooltip content={t("card.help")}>
        <button
          type="button"
          onClick={() => {
            setStatsScope(workspaceId);
            setView("stats");
          }}
          aria-label={month ? t("card.open", { text: statsCardText(line, t) }) : t("inline.open")}
          className="group ui-meta -my-0.5 ml-0.5 inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground ui-focus ui-r-md"
        >
          {month && line.weeks.length > 0 && (
            <span aria-hidden="true" className="hidden sm:block">
              <Sparkline weeks={line.weeks} width={64} height={16} decorative />
            </span>
          )}
          <span aria-hidden="true" className="inline-flex items-center gap-0.5">
            {t("card.link")}
            <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
          </span>
        </button>
      </Tooltip>
    </div>
  );
}
