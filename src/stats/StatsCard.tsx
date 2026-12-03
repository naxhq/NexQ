import { ChevronRight } from "lucide-react";
import { Tooltip } from "../ui";
import { useT } from "../i18n";
import { cn } from "../lib/utils";
import { useConfigStore } from "../stores/configStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { Sparkline } from "./charts";
import { formatHours, meetingsText, statsCardText } from "./format";
import { useStatsLine } from "./useStats";

/**
 * "This month" on the home: meetings, hours, open action items and the last 12 weeks, in one card
 * that is one button. It opens the Stats view for this workspace. Nothing for a workspace with no
 * meetings, nothing while it loads or if it cannot be read.
 */
export function StatsCard({ workspaceId, className }: { workspaceId: string; className?: string }) {
  const t = useT("stats");
  const line = useStatsLine(workspaceId);
  const setView = useWorkspaceStore((s) => s.setView);
  const setStatsScope = useConfigStore((s) => s.setStatsScope);
  if (!line || !line.any) return null;
  const text = statsCardText(line, t);
  return (
    <Tooltip content={t("card.help")}>
      <button
        type="button"
        onClick={() => {
          setStatsScope(workspaceId);
          setView("stats");
        }}
        aria-label={t("card.open", { text })}
        className={cn("group flex w-full max-w-xl items-center gap-x-5 rounded-xl border border-border bg-card/60 px-4 py-2.5 text-left outline-none transition-colors hover:border-foreground/25 hover:bg-card ui-focus ui-r-lg", className)}
      >
        <span className="min-w-0 flex-1" aria-hidden="true">
          <span className="ui-meta block text-muted-foreground">{t("card.title")}</span>
          <span className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
            <span className="ui-body font-semibold tabular-nums text-foreground">{meetingsText(line.meetings, t)}</span>
            <span className="ui-body font-semibold tabular-nums text-foreground">{formatHours(line.seconds, t)}</span>
            {line.open_items > 0 && <span className="ui-body tabular-nums text-muted-foreground">{t("count.openItems", { count: line.open_items, formatted: line.open_items })}</span>}
          </span>
        </span>
        {line.weeks.length > 0 && (
          <span className="hidden shrink-0 sm:block">
            <Sparkline weeks={line.weeks} width={104} height={30} decorative />
          </span>
        )}
        <span aria-hidden="true" className="ui-meta inline-flex shrink-0 items-center gap-0.5 font-medium text-muted-foreground transition-colors group-hover:text-foreground">
          {t("card.see")}
          <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
        </span>
      </button>
    </Tooltip>
  );
}
