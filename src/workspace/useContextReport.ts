import { useEffect, useMemo, useState } from "react";
import { getContextBudget, previewWorkspaceContext } from "../lib/ipc";
import type { ContextMode, ContextReport } from "../lib/types";
import { useMemoryStore } from "../memory/memoryStore";
import { useTalkingPointsStore } from "../stores/talkingPointsStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { ESTIMATE_BUDGET, ESTIMATE_WINDOW, contextReportFor, libraryContext } from "./contextEstimate";

/**
 * How the model of a report finds its material. Every place that draws a report names its legend and help from this,
 * so the box over the composer and the Context panel say the same words for the same report.
 */
export function contextModeOf(report: ContextReport | null | undefined, fallback?: ContextMode): ContextMode {
  return report?.mode ?? fallback ?? "rewrite";
}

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
 * What the first question of a workspace with no chat would carry, from the backend: the same report a chat
 * gives, made by the same rules from the real summaries and sizes (`preview_workspace_context`: all the meetings,
 * an empty question, the default model). Asked again whenever the library, the meetings or the notes change.
 * Null while it loads, when there is a chat (its own report is used), or when it cannot be had.
 */
function useWorkspacePreview(workspaceId: string, wanted: boolean, changed: unknown[]): ContextReport | null {
  const revision = useWorkspaceStore((s) => s.revision);
  const [got, setGot] = useState<{ workspaceId: string; report: ContextReport } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    previewWorkspaceContext(workspaceId, "balanced").then(
      (report) => {
        if (!live) return;
        // an unusable answer is no answer: the library's own estimate stays
        setGot(report && Array.isArray(report.bars) && report.budget > 0 ? { workspaceId, report } : null);
      },
      () => {
        if (live) setGot(null);
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, wanted, revision, ...changed]);
  return wanted && got?.workspaceId === workspaceId ? got.report : null;
}

/**
 * The report the context graphic draws, in every state: the chat's own (`report`) when there is one,
 * otherwise what the backend says the first question would carry (`previewWorkspaceContext`), and only while
 * that loads or fails an estimate made from the library alone. Either way it carries the same layers (see
 * `libraryContext`), so the graphic has one structure before and after the first question.
 */
export function useContextReport(workspaceId: string, report: ContextReport | null, meetingsOn = true): ContextReport {
  const detail = useWorkspaceStore((s) => s.details[workspaceId]);
  const meetings = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === workspaceId)?.meeting_count ?? 0);
  const memory = useMemoryStore((s) => s.byWorkspace[workspaceId]);
  const points = useTalkingPointsStore((s) => s.byWorkspace[workspaceId]);
  const fallback = useDefaultBudget();
  const preview = useWorkspacePreview(workspaceId, report === null && meetingsOn, [detail, meetings, memory, points, fallback.budget]);
  useEffect(() => {
    if (!memory) void useMemoryStore.getState().load(workspaceId);
    if (!points) void useTalkingPointsStore.getState().load(workspaceId);
  }, [workspaceId, memory, points]);
  return useMemo(() => {
    const own = report ?? preview;
    const lib = libraryContext({ instructions: detail?.instructions ?? "", items: detail?.items ?? [], memory, points, meetings, meetingsOn }, own?.budget ?? fallback.budget);
    return contextReportFor(own, lib, fallback);
  }, [detail, memory, points, meetings, meetingsOn, report, preview, fallback]);
}
