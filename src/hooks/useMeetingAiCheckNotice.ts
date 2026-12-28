import { useEffect } from "react";
import { onMeetingAiCheck } from "../lib/events";
import { clearMeetingAiCheck, showMeetingAiCheck } from "../lib/meetingAiCheck";
import { useMeetingStore } from "../stores/meetingStore";
import { useStreamStore } from "../stores/streamStore";

/**
 * The notice of the background AI check (see `lib/meetingAiCheck.ts`), in every window. It goes away
 * when the AI answers a real request later, and when the meeting ends.
 */
export function useMeetingAiCheckNotice(): void {
  useEffect(() => {
    let alive = true;
    const unlisteners: Array<() => void> = [];
    const add = (pending: Promise<() => void>) => {
      pending.then((unlisten) => (alive ? unlisteners.push(unlisten) : unlisten())).catch(() => {});
    };
    add(onMeetingAiCheck((event) => {
      const state = useMeetingStore.getState();
      if (!alive || event.meetingId !== state.activeMeeting?.id) return;
      showMeetingAiCheck(event, () => useMeetingStore.getState().openSettings("llm"));
    }));
    unlisteners.push(useStreamStore.subscribe((state, previous) => {
      if (state.currentId && state.currentId !== previous.currentId) clearMeetingAiCheck();
    }));
    // A window acknowledgement for an older meeting cannot dismiss the
    // current warning. Only a real change of local owner clears it.
    unlisteners.push(useMeetingStore.subscribe((state, previous) => {
      if (state.activeMeeting?.id !== previous.activeMeeting?.id) clearMeetingAiCheck();
    }));
    return () => {
      alive = false;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);
}
