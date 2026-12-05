import { useEffect, useMemo, useRef, useState } from "react";
import { listWorkspaceChats, previewChatContext } from "../lib/ipc";
import { useWorkspaceStore, CONTEXT_CARD_REQUEST_MS } from "../stores/workspaceStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useT } from "../i18n";
import { cn } from "../lib/utils";
import type { ContextReport } from "../lib/types";
import { hintClass } from "./styles";
import { IndexingNote } from "./IndexingNote";
import { useContextReport } from "./useContextReport";
import { ContextCard } from "./chat/ContextCard";
import { pickChatReport, useOpenChat } from "./chat/chatReport";
import { capabilityOf, modeOfCapability, useSelection } from "./chat/models";
import type { ChatOpeners } from "./chat/open";
import { handleOpenRequest } from "./openRequest";

/** How long the card stays highlighted after the strip over the chat box pointed to it. */
const FLASH_MS = 1400;

/** Documents, folder files and talking points open in the library; a meeting opens in the launcher. */
const OPENERS: ChatOpeners = {
  onOpenMeeting: (id, atMs) => useMeetingStore.getState().openMeetingAt(id, atMs ?? null),
  onOpenItem: (kind, refId, subRef) => void handleOpenRequest({ kind, ref_id: refId, sub_ref: subRef }),
};

/**
 * What an answer in this workspace would see: the one full context card. It follows the open chat (the
 * answer being written, the estimate for the next one, or what the last answer saw), with the same numbers
 * as the strip over the question box; before any chat it is the library's own estimate. The strip's meter
 * brings it into view and highlights it for a moment.
 */
export function ContextMeter({ workspaceId }: { workspaceId: string }) {
  const t = useT("workspace");
  const revision = useWorkspaceStore((s) => s.revision);
  const request = useWorkspaceStore((s) => s.contextCardRequest);
  const [state, setState] = useState<{ report: ContextReport | null; meetingsOn: boolean; error: string | null }>({ report: null, meetingsOn: true, error: null });
  const [flash, setFlash] = useState(false);
  const card = useRef<HTMLElement | null>(null);
  const seen = useRef(0);
  // The open chat's own report (the one the strip shows) is the number to show, so the strip and this card say the same thing.
  const { chatId, chat, session } = useOpenChat(workspaceId);
  const picked = useMemo(() => pickChatReport(session), [session]);
  const selection = useSelection(chat);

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

  // The strip asked for this card (on mount too: the sheet mounts the panel after it opens).
  useEffect(() => {
    if (!request || request === seen.current) return;
    seen.current = request;
    if (Date.now() - request > CONTEXT_CARD_REQUEST_MS) return;
    const el = card.current;
    if (!el) return;
    const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView?.({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
    setFlash(true);
    const timer = window.setTimeout(() => setFlash(false), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [request]);

  const report = useContextReport(workspaceId, picked.report ?? state.report, chat ? chat.include_meetings !== false : state.meetingsOn);
  const subject = picked.report ? picked.subject : "estimate";
  return (
    <section
      ref={card}
      tabIndex={-1}
      aria-label={t("contextMeter.label")}
      data-context-card
      data-highlighted={flash || undefined}
      className={cn("-m-2 space-y-2 rounded-lg p-2 outline-none", flash && "ui-context-flash")}
    >
      <h3 className="ui-section text-foreground">{t("contextMeter.title")}</h3>
      <IndexingNote workspaceId={workspaceId} />
      {state.error && <p className={`${hintClass} text-destructive`}>{t("contextMeter.error", { error: state.error })}</p>}
      <ContextCard
        report={report}
        subject={subject}
        estimating={session.previewing}
        failed={session.previewFailed}
        workspaceId={workspaceId}
        chatId={chatId}
        excluded={session.excluded}
        itemPrefs={session.itemPrefs}
        openers={OPENERS}
        mode={modeOfCapability(capabilityOf(selection.provider))}
      />
    </section>
  );
}
