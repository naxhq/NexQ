import type { ContextReport } from "../../lib/types";
import { EMPTY_SESSION, NO_CHATS, useWorkspaceChatStore, type ChatSession } from "../../stores/workspaceChatStore";
import type { WaveSubject } from "./ContextCard";

const isWriting = (session: ChatSession) => {
  const s = session.turn?.status;
  return s === "waiting" || s === "streaming" || s === "stopping";
};

/**
 * The report an open chat shows right now, and what it is: the answer being written, else the estimate for the
 * next one, else what the last answer saw. The strip over the box and the card in the library panel both read
 * it from here, so they always say the same thing.
 */
export function pickChatReport(session: ChatSession): { report: ContextReport | null; subject: WaveSubject } {
  if (isWriting(session) && session.turn?.report) return { report: session.turn.report, subject: "live" };
  if (session.preview) return { report: session.preview, subject: "estimate" };
  for (let i = session.messages.length - 1; i >= 0; i--) {
    if (session.messages[i].role === "assistant") {
      const last = session.messages[i].context;
      if (last) return { report: last, subject: "answer" };
      break;
    }
  }
  return { report: null, subject: "estimate" };
}

/** The open chat of a workspace, straight from the store (the library panel has no chat props of its own). */
export function useOpenChat(workspaceId: string) {
  const chatId = useWorkspaceChatStore((s) => s.activeChat[workspaceId] ?? null);
  const chats = useWorkspaceChatStore((s) => s.chats[workspaceId]) ?? NO_CHATS;
  const session = useWorkspaceChatStore((s) => (chatId ? s.sessions[chatId] : undefined)) ?? EMPTY_SESSION;
  const chat = chats.find((c) => c.id === chatId) ?? null;
  return { chatId, chat, session };
}
