import { useEffect } from "react";
import { deleteMeeting, detectedMeetingStarted, dismissMeetingPrompt } from "../lib/ipc";
import { onMeetingAutostart, onOpenDetectedMeeting, onStartDetectedMeeting, onUndoDetectedMeeting } from "../lib/events";
import type { StartDetectedMeetingEvent } from "../lib/events";
import { autoStartRequest, tooLateToUndo, undoDetectedMeeting } from "../lib/detectedMeeting";
import { discardPostMeeting, restorePostMeeting } from "../lib/postMeeting";
import { consumeQuietStart, showMeetingOverlay, startNextMeetingQuietly } from "../lib/windows";
import { showToast } from "../stores/toastStore";
import { useMeetingStore } from "../stores/meetingStore";
import { defaultWorkspaceOf, useWorkspaceStore } from "../stores/workspaceStore";
import { endMeetingFromThisWindow } from "./useUpdater";
import i18n from "../i18n";

/** How long a start waits for the meeting before it to finish ending (a new call took over from it). */
const FREE_WAIT_MS = 10_000;

/** A meeting is running, or one is still being set up (activeMeeting is only set at the end of that). */
function meetingBusy(): boolean {
  const state = useMeetingStore.getState();
  return !!state.activeMeeting || state.meetingStarting;
}

async function untilNoMeeting(): Promise<boolean> {
  const started = Date.now();
  while (meetingBusy()) {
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
      // Look again after every wait, and start with no await in between: a second request that waited
      // together with this one then sees the first one's start (meetingStarting) and waits on.
      do {
        if (!(await untilNoMeeting())) {
          dismissMeetingPrompt().catch(() => {});
          return;
        }
      } while (meetingBusy());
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
        restore: (id) => void restorePostMeeting(id).catch((err) => console.warn("[detectedMeetings] Could not run the after-meeting steps:", err)),
        endMeeting: endMeetingFromThisWindow,
        deleteMeeting,
        refresh: () => void useMeetingStore.getState().loadRecentMeetings(),
      }).then((undone) => {
        if (!undone && tooLateToUndo(meetingId, meetingClock)) {
          showToast(i18n.t("app:detected.tooLateToUndo"), "info");
        }
      }).catch((err) => {
        console.error("[detectedMeetings] Undo failed:", err);
        showToast(err instanceof Error ? err.message : i18n.t("app:detected.undoFailed"), "error");
      });
    }).then(keep).catch(() => {});
    onOpenDetectedMeeting(() => void showMeetingOverlay().catch(() => {})).then(keep).catch(() => {});

    return () => {
      gone = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [enabled]);
}
