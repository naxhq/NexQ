// The summary written by itself when a meeting ends (setting "Write a summary after each meeting").
import type { Meeting } from "./types";
import { assistSegments } from "./assistSegments";
import { effectiveSegments, effectiveText } from "./transcriptText";
import { isCliAgent } from "./cliAgents";

/** A model is set up: a chosen model, or a subscription CLI (which has its own default). */
export function hasConfiguredLlm(cfg: { llmProvider: string | null | undefined; llmModel: string | null | undefined }): boolean {
  return !!cfg.llmModel || isCliAgent(cfg.llmProvider);
}

/** A meeting shorter than this is not worth a summary of its own. */
export const MIN_AUTO_SUMMARY_SECONDS = 120;
/** Nor is one with fewer spoken lines than this. */
export const MIN_AUTO_SUMMARY_LINES = 4;

export interface AutoSummaryInput {
  /** The setting. */
  autoSummary: boolean;
  hasLlm: boolean;
  /** Final transcript segments with text. */
  spokenSegments: number;
  /** The meeting already has a summary (a rerun must not overwrite it). */
  hasSummary: boolean;
  /** The meeting is kept out of AI: it is never sent to a model on its own. */
  aiPrivate?: boolean;
  /** How long the meeting ran, when known. */
  durationSeconds?: number | null;
}

/**
 * Whether a meeting that just ended gets its summary written now. Never for a meeting kept out of AI,
 * never for a very short one (under two minutes, or with only a few lines): those can still be
 * summarized by hand.
 */
export function shouldAutoSummarize(i: AutoSummaryInput): boolean {
  if (!i.autoSummary || !i.hasLlm || i.hasSummary || i.aiPrivate) return false;
  if (i.spokenSegments < MIN_AUTO_SUMMARY_LINES) return false;
  if (typeof i.durationSeconds === "number" && i.durationSeconds < MIN_AUTO_SUMMARY_SECONDS) return false;
  return true;
}

export function spokenSegmentCount(meeting: Pick<Meeting, "transcript">): number {
  return effectiveSegments(meeting.transcript).filter((s) => s.is_final && effectiveText(s).trim().length > 0).length;
}

/** Longest a background summary may take before it is given up (the meeting stays without one). */
export const SUMMARY_TIMEOUT_MS = 5 * 60_000;

/** The reason recorded for a summary the person stopped: a normal stop, not a failure. */
export const SUMMARY_STOPPED = "stopped";

/** The request of each summary being written without a view, so it can be stopped from the Summary tab. */
const running = new Map<string, string>();
/** Why the last summary of a meeting failed (read once by whoever shows it). */
const failures = new Map<string, string>();

/** Stops the summary being written for this meeting without a view (what is written so far is dropped). */
export function cancelBackgroundSummary(meetingId: string): void {
  const requestId = running.get(meetingId);
  if (!requestId) return;
  void import("./ipc").then(({ cancelGeneration }) => cancelGeneration(requestId)).catch(() => {});
}

/** The short reason the last background summary of this meeting failed, once; null when there is none. */
export function takeSummaryFailure(meetingId: string): string | null {
  const reason = failures.get(meetingId) ?? null;
  failures.delete(meetingId);
  return reason;
}

/**
 * Generates the summary of a finished meeting with the same request the Summary
 * tab makes, without any view: tokens are gathered from the stream events of its
 * own request id. Resolves to the text, or null when it failed, was stopped or
 * timed out (logged, never shown).
 */
export async function generateSummaryText(meeting: Meeting, timeoutMs = SUMMARY_TIMEOUT_MS): Promise<string | null> {
  const { onStreamToken, onStreamEnd, onStreamError } = await import("./events");
  const { generateAssist, cancelGeneration } = await import("./ipc");
  const requestId = crypto.randomUUID();
  running.set(meeting.id, requestId);
  failures.delete(meeting.id);
  let content = "";
  const cleanups: (() => void)[] = [];
  return new Promise<string | null>((resolve) => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: string | null) => {
      if (finished) return;
      finished = true;
      if (running.get(meeting.id) === requestId) running.delete(meeting.id);
      if (timer) clearTimeout(timer);
      cleanups.forEach((fn) => fn());
      resolve(value);
    };
    timer = setTimeout(() => {
      console.warn("[autoSummary] gave up waiting for the summary of", meeting.id);
      failures.set(meeting.id, "timeout");
      cancelGeneration(requestId).catch(() => {});
      finish(null);
    }, timeoutMs);
    (async () => {
      cleanups.push(await onStreamToken((e) => { if (e.request_id === requestId) content += e.token; }));
      cleanups.push(await onStreamEnd((e) => {
        if (e.request_id !== requestId) return;
        // A stopped stream is a normal stop: its partial text is not kept.
        if (e.cancelled) failures.set(meeting.id, SUMMARY_STOPPED);
        else if (!content.trim()) failures.set(meeting.id, "empty");
        finish(e.cancelled ? null : content.trim() || null);
      }));
      cleanups.push(await onStreamError((e) => {
        if (e.request_id !== requestId) return;
        console.warn("[autoSummary] summary failed:", e.message);
        failures.set(meeting.id, e.message);
        finish(null);
      }));
      const segments = assistSegments(meeting.transcript.filter((s) => s.is_final), false, meeting.speakers);
      // The summary prompt of the scenario this meeting was held with.
      const { summaryPromptForMeeting } = await import("../stores/scenarioStore");
      await generateAssist("MeetingSummary", undefined, {
        requestId,
        transcriptSegments: segments,
        pastMeetingId: meeting.id,
        background: true,
        summaryPrompt: summaryPromptForMeeting(meeting.ai_scenario),
      });
    })().catch((err) => {
      console.warn("[autoSummary] could not start:", err);
      failures.set(meeting.id, err instanceof Error ? err.message : String(err));
      finish(null);
    });
  });
}
