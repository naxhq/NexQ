import { useEffect } from "react";
import { useMeetingStore } from "../stores/meetingStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import { useConfigStore } from "../stores/configStore";
import { useDemoStore } from "../demo/demoStore";
import { suggestMeetingTitle } from "../lib/ipc";
import { hasConfiguredLlm } from "../lib/autoSummary";
import { countSpeechWords, nextLiveTitleStep, stageAfter, titleTranscript, type LiveTitleStage } from "../lib/meetingTitles";

const CHECK_MS = 15_000;

/**
 * LAUNCHER window, during a meeting: a provisional AI title once about 3 minutes
 * of talk exist, refreshed once at 10 minutes. The backend keeps any title the
 * user typed; the new title reaches every window as `meeting_title_changed`.
 */
export function useLiveMeetingTitle() {
  const meetingId = useMeetingStore((s) => s.activeMeeting?.id);

  useEffect(() => {
    if (!meetingId) return;
    let stage: LiveTitleStage = 0;
    let busy = false;
    // The title the meeting started with: a detected call's name stays context for the model.
    let startTitle: string | null = null;

    const tick = async () => {
      if (busy || useDemoStore.getState().isDemoActive) return;
      const config = useConfigStore.getState();
      const meeting = useMeetingStore.getState().activeMeeting;
      if (!meeting || meeting.id !== meetingId) return;
      startTitle ??= meeting.title;
      const text = titleTranscript(useTranscriptStore.getState().segments);
      const step = nextLiveTitleStep({
        enabled: config.aiTitles,
        hasLlm: hasConfiguredLlm(config),
        elapsedMs: useMeetingStore.getState().elapsedMs,
        words: countSpeechWords(text),
        stage,
      });
      if (!step) return;
      busy = true;
      stage = stageAfter(step); // asked once, whatever the answer
      try {
        await suggestMeetingTitle(meetingId, "transcript", text, startTitle);
      } catch (err) {
        console.warn("[liveTitle] no title:", err);
      } finally {
        busy = false;
      }
    };

    const timer = setInterval(() => void tick(), CHECK_MS);
    return () => clearInterval(timer);
  }, [meetingId]);
}
