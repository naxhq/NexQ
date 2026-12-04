// What the launcher does by itself once a meeting has ended (recorded here, or a recording
// added as a meeting: lib/jobs.ts calls the same runPostMeeting when its job is done), in order:
// the summary ("Write a summary after each meeting"), the final AI title ("AI titles"), then the
// automatic export. It lives outside any view, so it keeps going while the user
// moves around. A step that is off or has nothing to work on is skipped quietly,
// and so is a failed title. A summary or an export that fails says so once, in a
// quiet notice, because the user expects the result. The meeting is remembered
// as pending until all of it has run, so a restart carries on (postMeetingPending).
import type { AutoExportConfig, Meeting } from "./types";
import { autoExportReady } from "./autoExportConfig";
import { hasConfiguredLlm, shouldAutoSummarize, spokenSegmentCount, generateSummaryText, takeSummaryFailure, SUMMARY_STOPPED } from "./autoSummary";
import { useSummaryStatusStore } from "../stores/summaryStatusStore";
import { finalTitleInput } from "./meetingTitles";
import { publishSummarySaved } from "./meetingUpdates";
import i18n from "../i18n";

/** A short wait after the windows report, so the last writes are on disk. */
export const SETTLE_MS = 300;
/**
 * How long the automatic summary and final title wait after a meeting ends, so the person can switch on
 * "Keep out of AI" first (it is available only after the end). Matches `AUTO_AI_GRACE` in the Rust live runtime
 * (the automatic memory suggestions). The private flag is read again when the wait is over, and the backend
 * refuses a private meeting again when each request starts.
 */
export const AUTO_AI_GRACE_MS = 30_000;
/** The final title is not worth waiting longer for than this. */
export const TITLE_TIMEOUT_MS = 60_000;

export interface PostMeetingSettings {
  autoSummary: boolean;
  aiTitles: boolean;
  autoExport: AutoExportConfig;
  llmProvider: string;
  llmModel: string;
}

/** What a notice offers to do. */
export type NoticeAction = "choose_folder" | "retry_summary";

export interface PostMeetingNotice {
  message: string;
  actionLabel?: string;
  action?: NoticeAction;
  /** The meeting the notice is about (the summary to retry). */
  meetingId?: string;
}

export interface PostMeetingDeps {
  settings: () => PostMeetingSettings;
  getMeeting: (id: string) => Promise<Meeting>;
  generateSummary: (meeting: Meeting) => Promise<string | null>;
  saveSummary: (id: string, summary: string) => Promise<void>;
  suggestTitle: (id: string, kind: "summary" | "transcript", text: string, currentTitle: string) => Promise<string | null>;
  /** Writes the files; throws when a format could not be written. */
  exportMeeting: (meeting: Meeting, config: AutoExportConfig) => Promise<string[]>;
  /** The meeting list and open views show what was saved. */
  refresh: () => void;
  /** The summary is saved: an open view of the meeting shows it (and a manual export includes it). */
  summarySaved: (id: string, summary: string) => void;
  startPastSession: (id: string) => void;
  /** Close the meeting's Claude session unless the user has it open. */
  endPastSession: (id: string) => void;
  sleep: (ms: number) => Promise<void>;
  /** The clock, in milliseconds (tests set it). */
  now?: () => number;
  /** A quiet notice (a toast) about a step that failed. */
  notify: (notice: PostMeetingNotice) => void;
  /** Remember that the meeting's after-meeting work is not finished (survives a restart). */
  markPending: (id: string) => Promise<void>;
  clearPending: (id: string) => Promise<void>;
  /** Meetings that ended but did not finish, from an earlier run. */
  pendingIds: () => Promise<string[]>;
  /** Remember that the meeting's automatic export is written (survives a restart). */
  markExported: (id: string) => Promise<void>;
  /** Pending meetings whose export is already written. */
  exportedIds: () => Promise<string[]>;
  /** The meeting is still running (it must not be treated as ended). */
  isMeetingActive: (id: string) => boolean;
}

/** One short line from whatever a failed step threw. */
export function failureReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const line = raw.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
  if (!line) return i18n.t("app:postMeeting.unknownError");
  return line.length > 140 ? `${line.slice(0, 137)}...` : line;
}

export function exportFailedNotice(title: string, folder: string, reason: string): PostMeetingNotice {
  return {
    message: i18n.t("app:postMeeting.exportFailed", { title, folder, reason }),
    actionLabel: i18n.t("app:postMeeting.chooseFolder"),
    action: "choose_folder",
  };
}

export function summaryFailedNotice(meetingId: string): PostMeetingNotice {
  return { message: i18n.t("app:postMeeting.summaryFailed"), actionLabel: i18n.t("app:postMeeting.tryAgain"), action: "retry_summary", meetingId };
}

const started = new Set<string>();
/** The meetings whose run has ended (their marker is cleared). */
const finished = new Set<string>();

/** Meetings whose after-meeting steps are held back because they are being deleted (Undo on "Meeting started"). */
const discarded = new Set<string>();
/** Held-back meetings whose steps were asked for while they were held back: `restorePostMeeting` runs them. */
const skipped = new Set<string>();

/**
 * Hold back the after-meeting steps for this meeting (it is being deleted: Undo on "Meeting started").
 * Not final: when the meeting is kept after all, `restorePostMeeting` lifts it.
 */
export function discardPostMeeting(meetingId: string): void {
  if (!started.has(meetingId)) discarded.add(meetingId);
}

/**
 * The meeting is kept after all (the Undo did not delete it): its steps run as usual from now on, and
 * when they were asked for while held back they run now.
 */
export async function restorePostMeeting(meetingId: string, makeDeps: () => Promise<PostMeetingDeps> = realPostMeetingDeps): Promise<void> {
  discarded.delete(meetingId);
  if (!skipped.delete(meetingId)) return;
  await runPostMeeting(meetingId, await makeDeps());
}

/** Forget which meetings were handled (tests). */
export function resetPostMeeting(): void {
  started.clear();
  finished.clear();
  discarded.clear();
  skipped.clear();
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

/**
 * Writes the summary of a meeting and saves it. Null when it did not work
 * (the notice has been shown).
 */
async function writeSummary(meeting: Meeting, deps: PostMeetingDeps): Promise<string | null> {
  const status = useSummaryStatusStore.getState();
  status.begin(meeting.id);
  deps.startPastSession(meeting.id);
  let summary: string | null = null;
  let saved = false;
  let reason: string | null = null;
  try {
    summary = await deps.generateSummary(meeting);
    reason = takeSummaryFailure(meeting.id);
    if (summary) {
      await deps.saveSummary(meeting.id, summary);
      saved = true;
    }
  } catch (err) {
    console.warn("[postMeeting] summary failed:", err);
    reason = err instanceof Error ? err.message : String(err);
  } finally {
    deps.endPastSession(meeting.id);
  }
  if (!saved || !summary) {
    // A summary the person stopped is a normal stop: no failure, no notice.
    if (reason === SUMMARY_STOPPED) {
      status.finish(meeting.id);
      return null;
    }
    status.fail(meeting.id, failureReason(reason ?? ""));
    deps.notify(summaryFailedNotice(meeting.id));
    return null;
  }
  status.finish(meeting.id);
  deps.summarySaved(meeting.id, summary);
  deps.refresh();
  return summary;
}

/** "Try again" on the failed-summary notice: the summary step alone. */
export async function retrySummary(meetingId: string, deps: PostMeetingDeps): Promise<void> {
  const meeting = await quietly("loading the meeting", () => deps.getMeeting(meetingId));
  if (!meeting) return;
  await writeSummary(meeting, deps);
}

/**
 * "Summarize" for one meeting, from its row's menu: the same summary the Summary tab's button makes,
 * written without opening the meeting. A meeting kept out of AI is never summarized this way (its own
 * Summary tab asks first). Resolves to the text, or null when nothing was saved.
 */
export async function summarizeMeeting(meetingId: string, makeDeps: () => Promise<PostMeetingDeps> = realPostMeetingDeps): Promise<string | null> {
  const deps = await makeDeps();
  const meeting = await quietly("loading the meeting", () => deps.getMeeting(meetingId));
  if (!meeting || meeting.ai_private || meeting.summary?.trim() || spokenSegmentCount(meeting) === 0) return null;
  return writeSummary(meeting, deps);
}

export interface RunOptions {
  /** Started again after a restart: only for a meeting that did end, and no wait. */
  resumed?: boolean;
  /** The export was written before the restart: do not write it again. */
  exported?: boolean;
}

/** Runs the after-meeting steps once per meeting (a second call for the same meeting does nothing). */
export async function runPostMeeting(meetingId: string, deps: PostMeetingDeps, opts: RunOptions = {}): Promise<void> {
  if (!meetingId) return;
  if (discarded.has(meetingId)) {
    skipped.add(meetingId);
    return;
  }
  if (started.has(meetingId)) {
    // A late report of a meeting that is done may have written its marker again:
    // without this the next launch would repeat the title and the export.
    if (finished.has(meetingId)) await deps.clearPending(meetingId).catch(() => {});
    return;
  }
  started.add(meetingId);
  try {
    await deps.markPending(meetingId);
    await runSteps(meetingId, deps, opts);
  } finally {
    await deps.clearPending(meetingId).catch(() => {});
    finished.add(meetingId);
  }
}

/** What is left of the wait after the end of a meeting (all of it when the end time cannot be read). */
export function graceLeftMs(meeting: Meeting, now: number): number {
  const ended = meeting.end_time ? Date.parse(meeting.end_time) : NaN;
  if (Number.isNaN(ended)) return AUTO_AI_GRACE_MS;
  return Math.min(AUTO_AI_GRACE_MS, Math.max(0, AUTO_AI_GRACE_MS - (now - ended)));
}

async function runSteps(meetingId: string, deps: PostMeetingDeps, opts: RunOptions): Promise<void> {
  if (!opts.resumed) await deps.sleep(SETTLE_MS);
  let meeting = await quietly("loading the meeting", () => deps.getMeeting(meetingId));
  if (!meeting) return;
  if (opts.resumed && !meeting.end_time) return; // never ended: nothing to finish
  let settings = deps.settings();
  // A meeting can be kept out of AI only after it ends: the automatic AI steps hold back for a while, then
  // read the meeting and the settings again, so a switch (or a setting) changed in the meantime is honored.
  // A run resumed after a restart waits only for what is left of the wait, counted from the end of the meeting.
  const wait = opts.resumed ? graceLeftMs(meeting, deps.now?.() ?? Date.now()) : AUTO_AI_GRACE_MS;
  if (wait > 0 && !meeting.ai_private && (settings.autoSummary || settings.aiTitles) && hasConfiguredLlm(settings)) {
    await deps.sleep(wait);
    const fresh = await quietly("loading the meeting", () => deps.getMeeting(meetingId));
    if (!fresh) return;
    meeting = fresh;
    settings = deps.settings();
  }
  const hasLlm = hasConfiguredLlm(settings);

  // 1. summary (never for a meeting kept out of AI, nor a very short one)
  if (shouldAutoSummarize({
    autoSummary: settings.autoSummary,
    hasLlm,
    spokenSegments: spokenSegmentCount(meeting),
    hasSummary: !!meeting.summary?.trim(),
    aiPrivate: !!meeting.ai_private,
    durationSeconds: meeting.duration_seconds,
  })) {
    const summary = await writeSummary(meeting, deps);
    if (summary) meeting = { ...meeting, summary };
  }

  // 2. final title: from the summary when there is one, else from the transcript
  if (settings.aiTitles && hasLlm && !meeting.ai_private) {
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
  if (!opts.exported && autoExportReady(settings.autoExport)) {
    const fallback = meeting;
    const fresh = (await quietly("reloading the meeting", () => deps.getMeeting(meetingId))) ?? fallback;
    try {
      await deps.exportMeeting(fresh, settings.autoExport);
      await deps.markExported(meetingId).catch(() => {});
    } catch (err) {
      console.warn("[postMeeting] export failed:", err);
      deps.notify(exportFailedNotice(fresh.title, settings.autoExport.folder.trim(), failureReason(err)));
    }
  }
}

/** After a restart: finish the meetings that ended but did not get all their steps. */
export async function resumePendingPostMeetings(deps: PostMeetingDeps): Promise<void> {
  const ids = await deps.pendingIds();
  const exported = new Set(await deps.exportedIds().catch(() => []));
  for (const id of ids) {
    if (deps.isMeetingActive(id)) continue;
    await runPostMeeting(id, deps, { resumed: true, exported: exported.has(id) });
  }
}

/** The real dependencies (stores, commands, the clock). */
export async function realPostMeetingDeps(): Promise<PostMeetingDeps> {
  const [{ useConfigStore }, { useMeetingStore }, ipc, { autoExportMeeting }, { showToast }, pending] = await Promise.all([
    import("../stores/configStore"),
    import("../stores/meetingStore"),
    import("./ipc"),
    import("./export"),
    import("../stores/toastStore"),
    import("./postMeetingPending"),
  ]);
  const deps: PostMeetingDeps = {
    settings: () => {
      const c = useConfigStore.getState();
      return { autoSummary: c.autoSummary, aiTitles: c.aiTitles, autoExport: c.autoExport, llmProvider: c.llmProvider, llmModel: c.llmModel };
    },
    getMeeting: (id) => ipc.getMeeting(id),
    generateSummary: (m) => generateSummaryText(m),
    saveSummary: (id, summary) => ipc.updateMeetingSummary(id, summary),
    suggestTitle: (id, kind, text, currentTitle) => ipc.suggestMeetingTitle(id, kind, text, currentTitle),
    exportMeeting: async (meeting, config) => {
      // A meeting kept out of AI is not filed on its own into a library folder the AI chats read.
      const { meetingAiPrivateNow } = await import("./meetingPrivacy");
      const { libraryFolderOf } = await import("./privateSend");
      const { useSourcesStore } = await import("../stores/sourcesStore");
      if (meetingAiPrivateNow(meeting) && libraryFolderOf(config.folder, useSourcesStore.getState().config.notes_folders)) {
        throw new Error(i18n.t("app:export.privateSkipped"));
      }
      const failures: unknown[] = [];
      const written = await autoExportMeeting(meeting, config, (_format, err) => failures.push(err));
      // One notice for the whole export, with the first reason.
      if (failures.length > 0) throw failures[0];
      return written;
    },
    refresh: () => { void useMeetingStore.getState().loadRecentMeetings(); },
    summarySaved: (id, summary) => publishSummarySaved(id, summary),
    startPastSession: (id) => { ipc.startPastMeetingSession(id).catch(() => {}); },
    endPastSession: (id) => {
      if (useMeetingStore.getState().selectedMeetingId !== id) ipc.closePastMeetingSession(id).catch(() => {});
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    notify: (n) => {
      const meetingId = n.meetingId;
      const action =
        n.action === "choose_folder"
          ? { label: n.actionLabel ?? "Choose folder", onClick: () => useMeetingStore.getState().openSettings("general") }
          : n.action === "retry_summary" && meetingId
            ? { label: n.actionLabel ?? "Try again", onClick: () => { void retrySummary(meetingId, deps); } }
            : undefined;
      showToast(n.message, "warning", action);
    },
    markPending: pending.markPostMeetingPending,
    clearPending: pending.clearPostMeetingPending,
    pendingIds: pending.pendingPostMeetingIds,
    markExported: pending.markPostMeetingExported,
    exportedIds: pending.exportedPostMeetingIds,
    isMeetingActive: (id) => useMeetingStore.getState().activeMeeting?.id === id,
  };
  return deps;
}
