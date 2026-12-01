import { ChevronRight } from "lucide-react";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { statsLineText } from "./format";
import { useStatsLine } from "./useStats";

/**
 * The quiet line on the home: this month in one sentence. It opens the Stats view and stays out of
 * the way: nothing for a workspace with no meetings, nothing while it loads or if it cannot be read.
 */
export function StatsLine({ workspaceId }: { workspaceId: string }) {
  const line = useStatsLine(workspaceId);
  const setView = useWorkspaceStore((s) => s.setView);
  if (!line || !line.any) return null;
  const text = statsLineText(line);
  return (
    <button
      type="button"
      onClick={() => setView("stats")}
      aria-label={`${text}. Open stats`}
      className="ui-meta group inline-flex max-w-full items-center gap-1 rounded text-muted-foreground outline-none transition-colors hover:text-foreground ui-focus ui-focus-sm"
    >
      <span className="truncate">{text}</span>
      <ChevronRight className="h-3 w-3 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
    </button>
  );
}
