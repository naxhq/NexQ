import { useEffect } from "react";
import { onRetentionRunComplete } from "../lib/events";
import { runMessage } from "../lib/retentionConfig";
import { showToast } from "../stores/toastStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useWorkspaceStore } from "../stores/workspaceStore";

/** Says, once and quietly, what a retention run removed. Renders nothing. */
export function RetentionNotice() {
  useEffect(() => {
    let gone = false;
    let unlisten: (() => void) | undefined;
    onRetentionRunComplete((totals) => {
      const message = runMessage(totals);
      if (message) showToast(message, "info");
      // The lists were read before the run: the recent meetings and every workspace's
      // meetings (their rows, flags and counts) are read again.
      void useMeetingStore.getState().loadRecentMeetings();
      void useWorkspaceStore.getState().refresh();
    }).then(
      (fn) => {
        if (gone) fn();
        else unlisten = fn;
      },
      () => {},
    );
    return () => {
      gone = true;
      unlisten?.();
    };
  }, []);
  return null;
}
