import { useEffect, useMemo, useState } from "react";
import { getContextBudget } from "../lib/ipc";
import type { ContextReport } from "../lib/types";
import { useMemoryStore } from "../memory/memoryStore";
import { useTalkingPointsStore } from "../stores/talkingPointsStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { ESTIMATE_BUDGET, ESTIMATE_WINDOW, contextReportFor, libraryContext } from "./contextEstimate";

/** What a new chat would be drawn against: asked once, then kept (the model rarely changes in a session). */
let budgetAsked: Promise<{ budget: number; window: number } | null> | null = null;
export function resetContextBudgetForTests() {
  budgetAsked = null;
}

function useDefaultBudget() {
  const [budget, setBudget] = useState<{ budget: number; window: number }>({ budget: ESTIMATE_BUDGET, window: ESTIMATE_WINDOW });
  useEffect(() => {
    let live = true;
    budgetAsked ??= getContextBudget("balanced").then((b) => (b && b.budget > 0 && b.window > 0 ? { budget: b.budget, window: b.window } : null), () => null);
    void budgetAsked.then((b) => {
      if (live && b) setBudget(b);
    });
    return () => {
      live = false;
    };
  }, []);
  return budget;
}

/**
 * The report the context graphic draws, in every state: the chat's own (`report`) when there is one,
 * otherwise an estimate made from the library alone. Either way it carries the same layers (see
 * `libraryContext`), so the graphic has one structure before and after the first question.
 */
export function useContextReport(workspaceId: string, report: ContextReport | null, meetingsOn = true): ContextReport {
  const detail = useWorkspaceStore((s) => s.details[workspaceId]);
  const meetings = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === workspaceId)?.meeting_count ?? 0);
  const memory = useMemoryStore((s) => s.byWorkspace[workspaceId]);
  const points = useTalkingPointsStore((s) => s.byWorkspace[workspaceId]);
  const fallback = useDefaultBudget();
  useEffect(() => {
    if (!memory) void useMemoryStore.getState().load(workspaceId);
    if (!points) void useTalkingPointsStore.getState().load(workspaceId);
  }, [workspaceId, memory, points]);
  return useMemo(() => {
    const lib = libraryContext({ instructions: detail?.instructions ?? "", items: detail?.items ?? [], memory, points, meetings, meetingsOn }, report?.budget ?? fallback.budget);
    return contextReportFor(report, lib, fallback);
  }, [detail, memory, points, meetings, meetingsOn, report, fallback]);
}
