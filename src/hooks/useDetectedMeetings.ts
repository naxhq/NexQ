import { useEffect } from "react";
import { deleteMeeting, detectedMeetingStarted, dismissMeetingPrompt } from "../lib/ipc";
import { onMeetingAutostart, onOpenDetectedMeeting, onStartDetectedMeeting, onUndoDetectedMeeting } from "../lib/events";
import type { StartDetectedMeetingEvent } from "../lib/events";
import { autoStartRequest, tooLateToUndo, undoDetectedMeeting } from "../lib/detectedMeeting";
import { discardPostMeeting } from "../lib/postMeeting";
import { consumeQuietStart, showMeetingOverlay, startNextMeetingQuietly } from "../lib/windows";
import { showToast } from "../stores/toastStore";
import { useMeetingStore } from "../stores/meetingStore";
import { defaultWorkspaceOf, useWorkspaceStore } from "../stores/workspaceStore";
import { endMeetingFromThisWindow } from "./useUpdater";

/** How long a start waits for the meeting before it to finish ending (a new call took over from it). */
const FREE_WAIT_MS = 10_000;

async function untilNoMeeting(): Promise<boolean> {
  const started = Date.now();
  while (useMeetingStore.getState().activeMeeting) {
    if (Date.now() - started > FREE_WAIT_MS) return false;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return true;
}

/**
 * LAUNCHER window: the meetings that start from a call another app has
 * started. Start on the offer card and "Start automatically" both come here;
 * once the meeting runs, the detector is told (it follows the call to end the
 * meeting with it, and shows the "Meeting started" pill). Undo and Open come
 * from that pill. The launcher keeps running while hidden, so all of this
 * works with only the overlay on screen.
 */
export function useDetectedMeetings(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const unlisteners: Array<() => void> = [];
    let gone = false;
    const keep = (fn: () => void) => (gone ? fn() : unlisteners.push(fn));

    const begin = async (request: StartDetectedMeetingEvent, quietly: boolean) => {
      if (!(await untilNoMeeting())) {
        dismissMeetingPrompt().catch(() => {});
        return;
      }
      if (quietly) startNextMeetingQuietly();
      try {
        const options = request.workspace_id ? { workspaceId: request.workspace_id } : undefined;
        await useMeetingStore.getState().startMeetingFlow(request.title, "online", request.scenario, options);
        const id = useMeetingStore.getState().activeMeeting?.id;
        if (id && request.detected) await detectedMeetingStarted(id, request.detected);
      } catch (err) {
        console.error("[detectedMeetings] Starting the detected meeting failed:", err);
        if (quietly) consumeQuietStart();
        dismissMeetingPrompt().catch(() => {});
      }
    };

    onStartDetectedMeeting((request) => void begin(request, false)).then(keep).catch(() => {});
    onMeetingAutostart((info) => {
      const home = defaultWorkspaceOf(useWorkspaceStore.getState().workspaces);
      void begin(autoStartRequest(info, home), true);
    }).then(keep).catch(() => {});
    onUndoDetectedMeeting(({ meetingId }) => {
      const meetingClock = {
        activeMeetingId: () => useMeetingStore.getState().activeMeeting?.id ?? null,
        startedAtMs: () => {
          const ms = Date.parse(useMeetingStore.getState().activeMeeting?.start_time ?? "");
          return Number.isNaN(ms) ? null : ms;
        },
      };
      undoDetectedMeeting(meetingId, {
        ...meetingClock,
        discard: discardPostMeeting,
        endMeeting: endMeetingFromThisWindow,
        deleteMeeting,
        refresh: () => void useMeetingStore.getState().loadRecentMeetings(),
      }).then((undone) => {
        if (!undone && tooLateToUndo(meetingId, meetingClock)) {
          showToast("Too late to undo. You can end the meeting instead.", "info");
        }
      }).catch((err) => {
        console.error("[detectedMeetings] Undo failed:", err);
        showToast(err instanceof Error ? err.message : "Couldn't undo the meeting", "error");
      });
    }).then(keep).catch(() => {});
    onOpenDetectedMeeting(() => void showMeetingOverlay().catch(() => {})).then(keep).catch(() => {});

    return () => {
      gone = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [enabled]);
}
