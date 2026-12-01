// The summary written by itself when a meeting ends (setting "Auto-Summary").
import type { Meeting } from "./types";
import { assistSegments } from "./assistSegments";
import { effectiveSegments, effectiveText } from "./transcriptText";
import { isCliAgent } from "./cliAgents";

/** A model is set up: a chosen model, or a subscription CLI (which has its own default). */
export function hasConfiguredLlm(cfg: { llmProvider: string | null | undefined; llmModel: string | null | undefined }): boolean {
  return !!cfg.llmModel || isCliAgent(cfg.llmProvider);
}

export interface AutoSummaryInput {
  /** The setting. */
  autoSummary: boolean;
  hasLlm: boolean;
  /** Final transcript segments with text. */
  spokenSegments: number;
  /** The meeting already has a summary (a rerun must not overwrite it). */
  hasSummary: boolean;
}

/** Whether a meeting that just ended gets its summary written now. */
export function shouldAutoSummarize(i: AutoSummaryInput): boolean {
  return i.autoSummary && i.hasLlm && i.spokenSegments > 0 && !i.hasSummary;
}

export function spokenSegmentCount(meeting: Pick<Meeting, "transcript">): number {
  return effectiveSegments(meeting.transcript).filter((s) => s.is_final && effectiveText(s).trim().length > 0).length;
}

/** Longest a background summary may take before it is given up (the meeting stays without one). */
export const SUMMARY_TIMEOUT_MS = 5 * 60_000;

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
  let content = "";
  const cleanups: (() => void)[] = [];
  return new Promise<string | null>((resolve) => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: string | null) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      cleanups.forEach((fn) => fn());
      resolve(value);
    };
    timer = setTimeout(() => {
      console.warn("[autoSummary] gave up waiting for the summary of", meeting.id);
      cancelGeneration(requestId).catch(() => {});
      finish(null);
    }, timeoutMs);
    (async () => {
      cleanups.push(await onStreamToken((e) => { if (e.request_id === requestId) content += e.token; }));
      cleanups.push(await onStreamEnd((e) => {
        if (e.request_id !== requestId) return;
        // A stopped stream is a normal stop: its partial text is not kept.
        finish(e.cancelled ? null : content.trim() || null);
      }));
      cleanups.push(await onStreamError((e) => {
        if (e.request_id !== requestId) return;
        console.warn("[autoSummary] summary failed:", e.message);
        finish(null);
      }));
      const segments = assistSegments(meeting.transcript.filter((s) => s.is_final), false, meeting.speakers);
      await generateAssist("MeetingSummary", undefined, { requestId, transcriptSegments: segments, pastMeetingId: meeting.id, background: true });
    })().catch((err) => {
      console.warn("[autoSummary] could not start:", err);
      finish(null);
    });
  });
}
