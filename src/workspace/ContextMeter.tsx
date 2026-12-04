import { useEffect, useState } from "react";
import { ContextWave, contextLayerLabel, type ContextSelection } from "../voiceprint";
import { listWorkspaceChats, previewChatContext } from "../lib/ipc";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { useWorkspaceChatStore } from "../stores/workspaceChatStore";
import { useT } from "../i18n";
import { noticeText } from "../lib/codedText";
import type { ContextReport } from "../lib/types";
import { hintClass } from "./styles";
import { IndexingNote } from "./IndexingNote";
import { contextModeOf, useContextReport } from "./useContextReport";

/**
 * What an answer in this workspace would see, as the context wave: always drawn, with the same layers
 * whether or not there has been a chat (see `libraryContext`). Before a chat it is the library's own
 * estimate; with one it is the newest chat's estimate, which the open chat's box keeps current.
 */
export function ContextMeter({ workspaceId }: { workspaceId: string }) {
  const t = useT("workspace");
  const revision = useWorkspaceStore((s) => s.revision);
  const [state, setState] = useState<{ report: ContextReport | null; meetingsOn: boolean; error: string | null }>({ report: null, meetingsOn: true, error: null });
  const [selection, setSelection] = useState<ContextSelection | null>(null);
  // The open chat's own estimate (the one over the composer, with the question being typed) is the
  // number to show, so the rail, the panel and the box say the same thing.
  const shared = useWorkspaceChatStore((s) => {
    const open = s.activeChat[workspaceId];
    return open ? s.sessions[open]?.preview ?? null : null;
  });

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const chats = await listWorkspaceChats(workspaceId);
        if (!chats.length) {
          if (live) setState({ report: null, meetingsOn: true, error: null });
          return;
        }
        const report = await previewChatContext(chats[0].id);
        if (live) setState({ report, meetingsOn: chats[0].include_meetings !== false, error: null });
      } catch (e) {
        if (live) setState({ report: null, meetingsOn: true, error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      live = false;
    };
  }, [workspaceId, revision]);

  useEffect(() => setSelection(null), [workspaceId]);

  const report = useContextReport(workspaceId, shared ?? state.report, state.meetingsOn);
  // The same words as the box over the composer: the report names how the model finds its material (a subscription agent gets a list, not summaries).
  const mode = contextModeOf(report);
  return (
    <section aria-label={t("contextMeter.label")} className="space-y-2">
      <h3 className="ui-section text-foreground">{t("contextMeter.title")}</h3>
      <IndexingNote workspaceId={workspaceId} />
      {state.error && <p className={`${hintClass} text-destructive`}>{t("contextMeter.error", { error: state.error })}</p>}
      <ContextWave bars={report.bars} window={report.window} budget={report.budget} used={report.used} estimate={report.estimate} layers={report.layers} strategy={report.strategy} mode={mode} privateMeetings={report.private_meetings} onSelect={setSelection} height={52} />
      {report.notices.map(noticeText).map((n) => (
        <p key={n} className={hintClass}>
          {n}
        </p>
      ))}
      {selection && (
        <p className={`${hintClass} text-foreground`} aria-live="polite">
          {selection.layer === "meetings" && report.strategy !== "full" ? t("contextMeter.summariesSent", { context: mode }) : contextLayerLabel(selection.layer, report.strategy, mode)}: {selection.bars.map((b) => b.title).join(", ")}
        </p>
      )}
    </section>
  );
}
