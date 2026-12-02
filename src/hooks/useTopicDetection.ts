// Hook: chapters from the live notes. The backend sends `topic_detected` when the notes
// add or rename a Topic block and `topic_removed` when one is deleted; both go to the
// topicSectionStore. There is no chapter without live notes, so nothing arrives and the
// overlay shows nothing.

import { useEffect } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { onTopicDetected, onTopicRemoved } from "../lib/events";
import { useTopicSectionStore } from "../stores/topicSectionStore";
import { useMeetingStore } from "../stores/meetingStore";

/** A live event belongs to the running meeting; one that names another (the final pass of a meeting that already ended) is dropped. */
export function isForRunningMeeting(meetingId: string | undefined): boolean {
  if (!meetingId) return true;
  return useMeetingStore.getState().activeMeeting?.id === meetingId;
}

export function useTopicDetection() {
  useEffect(() => {
    const unlisteners: UnlistenFn[] = [];
    let mounted = true;

    const keep = (p: Promise<UnlistenFn>) =>
      p.then((fn) => {
        if (mounted) unlisteners.push(fn);
        else fn();
      });

    void keep(
      onTopicDetected((topic) => {
        if (!mounted || !isForRunningMeeting(topic.meeting_id)) return;
        useTopicSectionStore.getState().addSection(topic);
      }),
    );
    void keep(
      onTopicRemoved(({ meeting_id, id }) => {
        if (!mounted || !isForRunningMeeting(meeting_id)) return;
        useTopicSectionStore.getState().removeSection(id);
      }),
    );

    return () => {
      mounted = false;
      unlisteners.forEach((fn) => fn());
    };
  }, []);
}
