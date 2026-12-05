import { useEffect } from "react";
import { handleOpenRequest, type OpenRequest } from "../workspace/openRequest";
import { useMeetingStore } from "../stores/meetingStore";

/** The event a brief source or a chat answer raises to ask the launcher to show something. */
export const OPEN_REQUEST_EVENT = "nexq:workspace_open";

/**
 * The launcher window answers "open this meeting, document or file" for as long as it lives.
 * The request can come from this window (a chat answer) or from the meeting window (a brief
 * source), and the launcher may be showing Settings then: that view is left for the launcher
 * so the target is not opened out of sight.
 */
export function useWorkspaceOpenRequests(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const open = (d: OpenRequest | undefined) => {
      const meeting = useMeetingStore.getState();
      if (meeting.currentView === "settings") meeting.setCurrentView("launcher");
      void handleOpenRequest(d);
    };
    const local = (e: Event) => open((e as CustomEvent<OpenRequest>).detail);
    window.addEventListener(OPEN_REQUEST_EVENT, local);
    let off: (() => void) | undefined;
    let gone = false;
    void import("@tauri-apps/api/event")
      .then(({ listen }) => listen<OpenRequest>(OPEN_REQUEST_EVENT, (e) => open(e.payload)))
      .then((u) => (gone ? u() : (off = u)))
      .catch(() => {});
    return () => {
      gone = true;
      off?.();
      window.removeEventListener(OPEN_REQUEST_EVENT, local);
    };
  }, [enabled]);
}
