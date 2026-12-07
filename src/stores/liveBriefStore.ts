import { create } from "zustand";
import type { BriefSettings, BriefSheet, BriefState } from "../lib/types";
import {
  briefContinue,
  briefDismissMoved,
  briefPause,
  briefResume,
  briefRefresh,
  briefStart,
  briefStop,
  getBriefSettings,
  getBriefState,
  getMeetingBrief,
  getWorkspace,
  setBriefSettings,
  updateWorkspace,
} from "../lib/ipc";
import { onBriefSettingsChanged, onBriefSheet, onBriefState } from "../lib/events";
import { useMeetingStore } from "./meetingStore";
import { plainError } from "../lib/plainError";
import i18n from "../i18n";

export const DEFAULT_BRIEF_SETTINGS: BriefSettings = {
  provider: null,
  model: null,
  effort: null,
  /** 0 until the backend says: it owns the default. */
  cap: 0,
};

/** A sheet from the engine with every list present, or null when it is not one. */
export function cleanSheet(x: unknown): BriefSheet | null {
  const s = x as Partial<BriefSheet> | null | undefined;
  if (!s || typeof s.now !== "string") return null;
  return {
    now: s.now,
    takeaway: typeof s.takeaway === "string" ? s.takeaway : "",
    topic_id: Number.isFinite(s.topic_id) ? Number(s.topic_id) : 0,
    facts: Array.isArray(s.facts) ? s.facts : [],
    earlier: Array.isArray(s.earlier) ? s.earlier : [],
    generated_at: Number(s.generated_at) || Date.now(),
  };
}

/** Most topics that are over the panel keeps (the backend keeps the same number: a one-hour meeting fits). */
export const MAX_PAST_TOPICS = 30;

/** The topics that are over, newest first, each a clean sheet; anything that is not a sheet is left out. */
export function cleanHistory(x: unknown): BriefSheet[] {
  if (!Array.isArray(x)) return [];
  return x
    .map(cleanSheet)
    .filter((s): s is BriefSheet => s !== null)
    .slice(0, MAX_PAST_TOPICS);
}

/** `generated_at` may be seconds or milliseconds; always return milliseconds. */
export function sheetTimeMs(sheet: BriefSheet): number {
  return sheet.generated_at < 1e11 ? sheet.generated_at * 1000 : sheet.generated_at;
}

/** The live meeting: the only one a run command may touch. */
export function liveMeetingId(): string | null {
  return useMeetingStore.getState().activeMeeting?.id ?? null;
}

interface LiveBriefState {
  meetingId: string | null;
  sheet: BriefSheet | null;
  /** The topics of this meeting that are over, newest first. Kept here (not in the panel) so they survive the panel being closed and opened. */
  history: BriefSheet[];
  /** Topic ids the person pinned: they stay on top and open. Only for this meeting. */
  pinned: number[];
  /** A topic change hid the old sheet and the new one is not here yet. */
  hidden: boolean;
  /** When `hidden` became true (ms epoch), so the panel can stop saying "finding" after a while. */
  hiddenSince: number | null;
  run: BriefState | null;
  /** When the next model call is due (ms epoch), from `next_in_ms` at the moment it arrived. */
  deadline: number | null;
  settings: BriefSettings | null;
  /** The meeting's home workspace, and whether the brief is on there (null = not known yet). */
  workspaceId: string | null;
  workspaceEnabled: boolean | null;
  error: string | null;
  /** A refusal that is not a failure ("nothing new yet"), in the backend words. */
  notice: string | null;

  attach: (meetingId: string, workspaceId?: string | null) => Promise<() => void>;
  watchSettings: () => Promise<() => void>;
  loadSettings: () => Promise<void>;
  reset: () => void;
  turnOn: () => Promise<void>;
  turnOff: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  tryAgain: () => Promise<void>;
  start: () => Promise<void>;
  refresh: () => Promise<void>;
  keepGoing: () => Promise<void>;
  dismissMoved: (meetingId: string) => Promise<void>;
  patchSettings: (patch: Partial<BriefSettings>) => Promise<void>;
  clearError: () => void;
  togglePin: (topicId: number) => void;
}

const briefUnreadable = (): string => i18n.t("app:liveBriefStore.unreadable");

/** A backend sentence stays; a JavaScript error becomes a plain sentence. */
function describeError(e: unknown): string {
  return plainError(e, briefUnreadable());
}

const isRunState = (s: unknown): s is BriefState => !!s && typeof s === "object" && typeof (s as BriefState).meeting_id === "string" && typeof (s as BriefState).status === "string";

const okSettings = (x: unknown): BriefSettings | null => (x && typeof x === "object" ? (x as BriefSettings) : null);

export const useLiveBriefStore = create<LiveBriefState>((set, get) => {
  const guard = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      set({ error: describeError(e) });
    }
  };
  /** On the live meeting; with none, say so instead of doing nothing. */
  const onLive = (fn: (id: string) => Promise<void>) => () => {
    const id = liveMeetingId();
    if (!id) {
      set({ error: i18n.t("app:liveBriefStore.noMeeting") });
      return Promise.resolve();
    }
    return guard(() => fn(id));
  };
  const applyState = (s: BriefState) => {
    if (!isRunState(s)) {
      set({ error: briefUnreadable() });
      return;
    }
    // A refusal the person was told ("nothing heard yet") is over once the brief is working again.
    const working = s.status === "running" || s.status === "on" || s.status === "waiting";
    // Topic ids count from 1 in every run, and a stopped run drops its topics: a pin made before a Stop must not
    // land on an unrelated topic of the next run, which would open pinned.
    const wasOff = get().run?.status === "off";
    const forget = s.status === "off" ? { pinned: [] as number[] } : wasOff ? { pinned: [] as number[], history: [] as BriefSheet[] } : {};
    set({ run: s, deadline: typeof s.next_in_ms === "number" ? Date.now() + s.next_in_ms : null, ...(working ? { notice: null } : {}), ...forget });
  };

  const rereadWorkspace = async (): Promise<boolean | null> => {
    const ws = get().workspaceId;
    if (!ws) return null;
    try {
      const w = await getWorkspace(ws);
      const on = !!w?.brief_enabled;
      if (get().workspaceId === ws) set({ workspaceEnabled: on });
      return on;
    } catch {
      return null;
    }
  };

  return {
    meetingId: null,
    sheet: null,
    history: [],
    pinned: [],
    hidden: false,
    hiddenSince: null,
    run: null,
    deadline: null,
    settings: null,
    workspaceId: null,
    workspaceEnabled: null,
    error: null,
    notice: null,

    attach: async (meetingId, workspaceId = null) => {
      if (get().meetingId !== meetingId) {
        set({ meetingId, sheet: null, history: [], pinned: [], hidden: false, hiddenSince: null, run: null, error: null, notice: null });
      }
      set({ workspaceId, workspaceEnabled: null });
      void rereadWorkspace();
      let alive = true;
      // Set once an event of the brief itself came in: from then on events win over what is read below.
      let heard = false;
      const [offState, offSheet] = await Promise.all([
        onBriefState((e) => {
          if (!alive) return;
          if (!isRunState(e)) applyState(e);
          else if (e.meeting_id === get().meetingId) applyState(e);
        }),
        onBriefSheet((e) => {
          if (!alive || !e || e.meeting_id !== get().meetingId) return;
          heard = true;
          const next = cleanSheet(e.sheet);
          // Every event carries the topics that are over; an older backend sent none.
          const history = cleanHistory(e.history);
          if (next) set({ sheet: next, history, hidden: false, hiddenSince: null });
          else {
            // The backend says whether a topic change hid the sheet; an older one only sent "no sheet".
            set((s) => {
              const hidden = typeof e.hidden === "boolean" ? e.hidden : s.sheet !== null || s.hidden;
              return { sheet: null, history, hidden, hiddenSince: hidden ? (s.hidden && s.hiddenSince ? s.hiddenSince : Date.now()) : null };
            });
          }
        }),
      ]);
      void getBriefState(meetingId)
        .then((s) => alive && get().meetingId === meetingId && applyState(s))
        .catch((e) => alive && set({ error: describeError(e) }));
      try {
        const [sheet, settings] = await Promise.all([getMeetingBrief(meetingId), getBriefSettings()]);
        if (alive && get().meetingId === meetingId) {
          // A window opened late gets the topics that are over with the sheet; events that came first win.
          // While a topic change hides the sheet it comes without one ("hidden"), with only the topics that are over.
          const past = cleanHistory((sheet as { history?: unknown } | null)?.history);
          const hiddenNow = !cleanSheet(sheet) && (sheet as { hidden?: unknown } | null)?.hidden === true;
          set((cur) => {
            if (!heard) {
              // This window was closed for a while (or is new): what the backend holds now is the truth, not what
              // it remembered, and a pin only stays for a topic that is still there.
              const fresh = cleanSheet(sheet);
              const ids = new Set([...past, ...(fresh ? [fresh] : [])].map((t) => t.topic_id));
              return {
                sheet: fresh,
                history: past,
                pinned: cur.pinned.filter((id) => ids.has(id)),
                hidden: hiddenNow,
                hiddenSince: hiddenNow ? (cur.hidden && cur.hiddenSince ? cur.hiddenSince : Date.now()) : null,
                settings: okSettings(settings) ?? cur.settings,
              };
            }
            return {
              sheet: cur.sheet ?? cleanSheet(sheet),
              history: cur.history.length > 0 ? cur.history : past,
              ...(hiddenNow && !cur.sheet && !cur.hidden ? { hidden: true, hiddenSince: Date.now() } : {}),
              settings: okSettings(settings) ?? cur.settings,
            };
          });
        }
      } catch (e) {
        if (alive) set({ error: describeError(e) });
      }
      return () => {
        alive = false;
        offState();
        offSheet();
      };
    },
    watchSettings: async () => {
      const off = await onBriefSettingsChanged((s) => {
        const next = okSettings(s);
        if (next) set({ settings: next });
      });
      await get().loadSettings();
      return off;
    },
    loadSettings: async () => {
      try {
        const s = okSettings(await getBriefSettings());
        if (s) set({ settings: s });
      } catch (e) {
        set({ error: describeError(e) });
      }
    },
    reset: () => set({ meetingId: null, sheet: null, history: [], pinned: [], hidden: false, hiddenSince: null, run: null, deadline: null, workspaceId: null, workspaceEnabled: null, error: null, notice: null }),

    turnOn: async () => {
      const ws = get().workspaceId;
      set({ error: null });
      try {
        if (ws) await updateWorkspace(ws, { brief_enabled: true });
        set({ workspaceEnabled: true });
        const live = liveMeetingId();
        if (live) await briefStart(live);
      } catch (e) {
        set({ error: describeError(e) });
        await rereadWorkspace();
      }
    },
    turnOff: async () => {
      // Try to stop and to persist, whichever fails; then show what is true.
      const ws = get().workspaceId;
      const live = liveMeetingId();
      const results = await Promise.allSettled([
        live ? briefStop(live) : Promise.resolve(),
        ws ? updateWorkspace(ws, { brief_enabled: false }) : Promise.resolve(),
      ]);
      const truth = await rereadWorkspace();
      const failed = results.some((r) => r.status === "rejected");
      if (truth === null && ws) set({ workspaceEnabled: null, error: i18n.t("app:liveBriefStore.offUnconfirmed") });
      else if (failed || truth) set({ error: i18n.t("app:liveBriefStore.mayStillRun") });
    },
    pause: onLive((id) => briefPause(id)),
    resume: onLive(async (id) => {
      set({ error: null, notice: null });
      await briefResume(id);
    }),
    start: onLive(async (id) => {
      set({ error: null, notice: null });
      await briefStart(id);
    }),
    tryAgain: onLive(async (id) => {
      set({ error: null, notice: null });
      await briefStart(id);
    }),
    refresh: async () => {
      const id = liveMeetingId();
      if (!id) {
        set({ error: i18n.t("app:liveBriefStore.noMeeting") });
        return;
      }
      // A stopped or paused brief says why in its own banner; this only answers what the backend refuses.
      set({ error: null, notice: null });
      try {
        await briefRefresh(id);
      } catch (e) {
        set({ notice: describeError(e) });
      }
    },
    keepGoing: onLive((id) => briefContinue(id)),
    dismissMoved: async (meetingId) => {
      try {
        await briefDismissMoved(meetingId);
      } catch (e) {
        set({ error: describeError(e) });
      }
    },
    patchSettings: async (patch) => {
      const before = get().settings;
      if (before) set({ settings: { ...before, ...patch } });
      try {
        const merged = okSettings(await setBriefSettings(patch));
        if (merged) set({ settings: merged });
      } catch (e) {
        set({ error: describeError(e) });
        void get().loadSettings();
      }
    },
    clearError: () => set({ error: null, notice: null }),
    togglePin: (topicId) => set((s) => ({ pinned: s.pinned.includes(topicId) ? s.pinned.filter((id) => id !== topicId) : [...s.pinned, topicId] })),
  };
});
