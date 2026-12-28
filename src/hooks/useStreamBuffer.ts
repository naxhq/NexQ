// Sub-PRD 6: Subscribe to llm_token/stream_start/stream_end events
// Batch at 60fps via requestAnimationFrame

import { useEffect } from "react";
import { liveStreamFor } from "../lib/liveStream";
import { useMeetingStore } from "../stores/meetingStore";
import { useStreamStore } from "../stores/streamStore";
import {
  onStreamStart,
  onStreamToken,
  onStreamEnd,
  onStreamSources,
  onStreamActivity,
  onStreamError,
  onStreamThinking,
} from "../lib/events";
import type { IntelligenceMode } from "../lib/types";

/** Generations for a past meeting stream into that meeting's view, never the live buffer. */
export const PAST_MEETING_MODES: ReadonlySet<string> = new Set([
  "MeetingSummary",
  "ActionItemsExtraction",
  "BookmarkSuggestions",
  "MeetingAsk",
]);

/**
 * Hook that subscribes to LLM streaming events from the Tauri backend
 * and updates the streamStore. Batches token updates at 60fps using
 * requestAnimationFrame for smooth rendering.
 */
export function useStreamBuffer() {
  const appendToken = useStreamStore((s) => s.appendToken);
  const startStream = useStreamStore((s) => s.startStream);
  const endStream = useStreamStore((s) => s.endStream);
  const setSources = useStreamStore((s) => s.setSources);
  const setError = useStreamStore((s) => s.setError);
  const recordUserRequest = useStreamStore((s) => s.recordUserRequest);

  const meetingId = useMeetingStore((s) => s.activeMeeting?.id);
  useEffect(() => {
    if (!meetingId) return;
    const stream = liveStreamFor(meetingId);
    let tokenBuffer = "";
    let rafId: number | null = null;
    let activeRequestId: string | null = null;
    const unlisteners: Array<Promise<() => void>> = [];

    // Flush buffered tokens to the store at ~60fps
    const flushTokens = () => {
      if (tokenBuffer.length > 0 && stream.current() && activeRequestId === useStreamStore.getState().streamRequestId) {
        appendToken(tokenBuffer);
        tokenBuffer = "";
      }
      rafId = null;
    };

    // Schedule a flush if not already scheduled
    const scheduleFlush = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(flushTokens);
      }
    };

    const isActive = (requestId: string | null) =>
      activeRequestId !== null && requestId === activeRequestId;

    // Subscribe to stream start
    unlisteners.push(
      onStreamStart((event) => {
        if (PAST_MEETING_MODES.has(event.mode) || !stream.accepts(event) || isActive(event.request_id)) return;
        activeRequestId = event.request_id;
        tokenBuffer = "";
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        // Remember when this request was made (the click, when this window
        // saw it), for the "since last answer" scopes.
        const store = useStreamStore.getState();
        const clickedAt =
          store.pendingRequestId !== null && store.pendingRequestId === event.request_id
            ? store.requestStartedAt
            : null;
        recordUserRequest(event.mode, clickedAt ?? Date.now());
        startStream(
          event.mode as IntelligenceMode,
          event.model,
          event.provider,
          {
            requestId: event.request_id,
            scopeLabel: event.scope_label ?? null,
            newLines: event.transcript_segments_count ?? null,
            sessionKey: event.session_key ?? null,
          }
        );
      })
    );

    // Subscribe to stream tokens — batch at 60fps
    unlisteners.push(
      onStreamToken((event) => {
        if (!stream.accepts(event) || !isActive(event.request_id)) return;
        tokenBuffer += event.token;
        scheduleFlush();
      })
    );

    // Subscribe to stream end
    unlisteners.push(
      onStreamEnd((event) => {
        if (!stream.finish(event) || !isActive(event.request_id)) return;
        activeRequestId = null;
        // Flush any remaining buffered tokens immediately
        if (tokenBuffer.length > 0) {
          appendToken(tokenBuffer);
          tokenBuffer = "";
        }
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        endStream(event.latency_ms);
      })
    );

    // The model is reasoning before it answers (Claude extended thinking).
    unlisteners.push(
      onStreamThinking((event) => {
        if (!stream.accepts(event) || !isActive(event.request_id)) return;
        const store = useStreamStore.getState();
        if (store.firstTokenAt === null) store.setPhase("thinking");
      })
    );

    // Subscribe to grounding sources (emitted before stream end, when web search is enabled)
    unlisteners.push(
      onStreamSources((event) => {
        if (!stream.accepts(event) || !isActive(event.request_id)) return;
        setSources(event.sources);
      })
    );

    // What the answer does with your sources. It can come before the start
    // event (a notice that sources were not used): the store holds it by request id.
    unlisteners.push(
      onStreamActivity((event) => {
        if (!stream.accepts(event)) return;
        useStreamStore.getState().addActivity(event.request_id, event.activity);
      })
    );

    // Subscribe to stream errors
    unlisteners.push(
      onStreamError((event) => {
        if (!stream.finish(event) || !isActive(event.request_id)) return;
        activeRequestId = null;
        tokenBuffer = "";
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        setError(event.message);
      })
    );

    // Cleanup on unmount
    return () => {
      stream.dispose();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      unlisteners.forEach((p) => p.then((unlisten) => unlisten()));
    };
  }, [meetingId, appendToken, startStream, endStream, setSources, setError, recordUserRequest]);
}
