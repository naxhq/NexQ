import { useEffect } from "react";
import { onMeetingAiCheck, onStreamEnd, onWindowMeetingEnded } from "../lib/events";
import { clearMeetingAiCheck, showMeetingAiCheck } from "../lib/meetingAiCheck";
import { useMeetingStore } from "../stores/meetingStore";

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
    add(onMeetingAiCheck((event) => showMeetingAiCheck(event, () => useMeetingStore.getState().openSettings("llm"))));
    add(onStreamEnd((event) => { if (!event.cancelled) clearMeetingAiCheck(); }));
    add(onWindowMeetingEnded(clearMeetingAiCheck));
    return () => {
      alive = false;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);
}
