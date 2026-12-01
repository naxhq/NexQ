// What the launcher does by itself once a meeting has ended, in order:
// the summary ("Auto-Summary"), the final AI title ("AI titles"), then the
// automatic export. It lives outside any view, so it keeps going while the user
// moves around, and each step that is off, has nothing to work on or fails is
// skipped quietly (a warning in the log, never a toast).
import type { AutoExportConfig, Meeting } from "./types";
import { autoExportReady } from "./autoExportConfig";
import { hasConfiguredLlm, shouldAutoSummarize, spokenSegmentCount, generateSummaryText } from "./autoSummary";
import { finalTitleInput } from "./meetingTitles";

/** Wait before reading the meeting: the other window may still be saving its part. */
export const SETTLE_MS = 1500;
/** The final title is not worth waiting longer for than this. */
export const TITLE_TIMEOUT_MS = 60_000;

export interface PostMeetingSettings {
  autoSummary: boolean;
  aiTitles: boolean;
  autoExport: AutoExportConfig;
  llmProvider: string;
  llmModel: string;
}

export interface PostMeetingDeps {
  settings: () => PostMeetingSettings;
  getMeeting: (id: string) => Promise<Meeting>;
  generateSummary: (meeting: Meeting) => Promise<string | null>;
  saveSummary: (id: string, summary: string) => Promise<void>;
  suggestTitle: (id: string, kind: "summary" | "transcript", text: string, currentTitle: string) => Promise<string | null>;
  exportMeeting: (meeting: Meeting, config: AutoExportConfig) => Promise<string[]>;
  /** The meeting list and open views show what was saved. */
  refresh: () => void;
  startPastSession: (id: string) => void;
  /** Close the meeting's Claude session unless the user has it open. */
  endPastSession: (id: string) => void;
  sleep: (ms: number) => Promise<void>;
}

const started = new Set<string>();

/** Never run the after-meeting steps for this meeting (it is being deleted: Undo on "Meeting started"). */
export function discardPostMeeting(meetingId: string): void {
  started.add(meetingId);
}

/** Forget which meetings were handled (tests). */
export function resetPostMeeting(): void {
  started.clear();
}

async function quietly<T>(what: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (err) {
    console.warn(`[postMeeting] ${what} failed:`, err);
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

/** Runs the after-meeting steps once per meeting (a second call for the same meeting does nothing). */
export async function runPostMeeting(meetingId: string, deps: PostMeetingDeps): Promise<void> {
  if (!meetingId || started.has(meetingId)) return;
  started.add(meetingId);

  await deps.sleep(SETTLE_MS);
  let meeting = await quietly("loading the meeting", () => deps.getMeeting(meetingId));
  if (!meeting) return;
  const settings = deps.settings();
  const hasLlm = hasConfiguredLlm(settings);

  // 1. summary
  if (shouldAutoSummarize({
    autoSummary: settings.autoSummary,
    hasLlm,
    spokenSegments: spokenSegmentCount(meeting),
    hasSummary: !!meeting.summary?.trim(),
  })) {
    const current = meeting;
    deps.startPastSession(meetingId);
    const summary = await quietly("summary", () => deps.generateSummary(current));
    if (summary) {
      const saved = await quietly("saving the summary", async () => {
        await deps.saveSummary(meetingId, summary);
        return true;
      });
      if (saved) {
        meeting = { ...meeting, summary };
        deps.refresh();
      }
    }
    deps.endPastSession(meetingId);
  }

  // 2. final title: from the summary when there is one, else from the transcript
  if (settings.aiTitles && hasLlm) {
    const input = finalTitleInput(meeting);
    if (input) {
      const current = meeting;
      const title = await quietly("title", () => withTimeout(deps.suggestTitle(meetingId, input.kind, input.text, current.title), TITLE_TIMEOUT_MS));
      if (title) {
        meeting = { ...meeting, title };
        deps.refresh();
      }
    }
  }

  // 3. export, with what is stored now (title, summary and speaker names)
  if (autoExportReady(settings.autoExport)) {
    const fallback = meeting;
    const fresh = (await quietly("reloading the meeting", () => deps.getMeeting(meetingId))) ?? fallback;
    await quietly("export", () => deps.exportMeeting(fresh, settings.autoExport));
  }
}

/** The real dependencies (stores, commands, the clock). */
export async function realPostMeetingDeps(): Promise<PostMeetingDeps> {
  const [{ useConfigStore }, { useMeetingStore }, ipc, { autoExportMeeting }] = await Promise.all([
    import("../stores/configStore"),
    import("../stores/meetingStore"),
    import("./ipc"),
    import("./export"),
  ]);
  return {
    settings: () => {
      const c = useConfigStore.getState();
      return { autoSummary: c.autoSummary, aiTitles: c.aiTitles, autoExport: c.autoExport, llmProvider: c.llmProvider, llmModel: c.llmModel };
    },
    getMeeting: (id) => ipc.getMeeting(id),
    generateSummary: (m) => generateSummaryText(m),
    saveSummary: (id, summary) => ipc.updateMeetingSummary(id, summary),
    suggestTitle: (id, kind, text, currentTitle) => ipc.suggestMeetingTitle(id, kind, text, currentTitle),
    exportMeeting: autoExportMeeting,
    refresh: () => { void useMeetingStore.getState().loadRecentMeetings(); },
    startPastSession: (id) => { ipc.startPastMeetingSession(id).catch(() => {}); },
    endPastSession: (id) => {
      if (useMeetingStore.getState().selectedMeetingId !== id) ipc.closePastMeetingSession(id).catch(() => {});
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
}
