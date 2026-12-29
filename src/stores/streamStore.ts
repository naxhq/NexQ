import { create } from "zustand";
import type { AIResponse, IntelligenceMode, LiveTurnOrigin, SelectionAbout, SourceActivity, SourceChip, SourceToggles, StreamSource } from "../lib/types";
import { dedupeChips } from "../lib/sourceChips";
import { stripThinkTags } from "../lib/utils";
import { NO_USER_REQUESTS, type LastUserRequests } from "../lib/contextScope";
import { MeetingTurns, type ResponseTab } from "./meetingTurns";
export { RESPONSE_HISTORY_CAP } from "./meetingTurns";

/**
 * Where the current request is:
 * - `sending`: the user acted, no `llm_stream_start` yet
 * - `waiting`: started, no tokens yet
 * - `thinking`: the model is reasoning (backend thinking event, or <think> tokens)
 * - `writing`: visible words are arriving
 * - `idle`: nothing in flight
 */
export type StreamPhase = "idle" | "sending" | "waiting" | "thinking" | "writing";

/** What the start event told us about the current request. */
export interface StreamMeta {
  model: string;
  provider: string;
  /** The user's transcript scope ("Last 5 min"), null for the action default. */
  scopeLabel: string | null;
  /** Transcript lines sent: new lines on the Claude session path, lines in the window otherwise. */
  newLines: number | null;
  /** The Claude session that answers; null on the stateless path. */
  sessionKey: string | null;
}

/** Optional start-event details for `startStream`. */
export interface StreamStartDetails extends Partial<Omit<StreamMeta, "model" | "provider">> {
  requestId?: string | null;
}

interface StreamState {
  turns: MeetingTurns;
  responseTab: ResponseTab;
  setResponseTab: (tab: ResponseTab) => void;
  requestOrigin: LiveTurnOrigin | null;
  // Current stream
  isStreaming: boolean;
  currentContent: string;
  _rawContent: string; // unfiltered content (includes <think> tags)
  currentMode: IntelligenceMode | null;
  currentModel: string;
  currentProvider: string;
  currentSources: StreamSource[];
  /** What the answer is doing with your sources, oldest first. */
  currentActivity: SourceActivity[];
  /** Notes and tools the answer used so far, one chip each. */
  currentChips: SourceChip[];
  /** Quiet lines about sources that were not used, or only partly. */
  currentNotices: string[];
  error: string | null;
  latencyMs: number | null;

  // Progress of the current request
  phase: StreamPhase;
  /** Epoch ms the user acted (or the stream started, when not user-invoked). */
  requestStartedAt: number | null;
  /** Epoch ms the first visible words arrived. */
  firstTokenAt: number | null;
  streamMeta: StreamMeta | null;
  /** Request id of the user action awaiting its start event. */
  pendingRequestId: string | null;
  /** Request id of the answer streaming now (null when idle or unknown). */
  streamRequestId: string | null;
  /** The pills the user asked this request with (null for an answer that may not use sources). */
  requestSources: SourceToggles | null;
  /** The transcript lines the user picked for this request (null when none). */
  requestAbout: SelectionAbout | null;

  /** Id of the history entry shown as "Current" (null while streaming / none). */
  currentId: string | null;
  /** Views of the same in-memory turns, kept for existing selectors. */
  responseHistory: AIResponse[];
  pinnedResponses: AIResponse[];

  /** Start times of the previous user requests in this meeting (for "since last …" scopes). */
  lastUserRequest: LastUserRequests;

  // Actions
  setStreaming: (streaming: boolean) => void;
  appendToken: (token: string) => void;
  /** A user action was invoked: show "Sending…" until its start event. No-op while streaming. */
  setPending: (mode: IntelligenceMode | string, requestId: string, sources?: SourceToggles, about?: SelectionAbout, context?: Pick<LiveTurnOrigin, "question" | "scope">) => void;
  /** The pending action failed before starting (only clears that request). */
  clearPending: (requestId: string) => void;
  /** Whether `requestId` is the request being sent or streamed now. */
  isRunning: (requestId: string) => boolean;
  /** When `requestId` ends, drop it: not kept in History, not left on screen. */
  discardRequest: (requestId: string) => void;
  setPhase: (phase: StreamPhase) => void;
  startStream: (mode: IntelligenceMode, model: string, provider: string, details?: StreamStartDetails) => void;
  setSources: (sources: StreamSource[]) => void;
  /**
   * A line about the sources of request `requestId`. It can arrive before that
   * request's `llm_stream_start`: it waits by request id until the stream starts.
   */
  addActivity: (requestId: string | null, activity: SourceActivity) => void;
  endStream: (latencyMs: number) => void;
  setError: (error: string | null) => void;
  clearCurrent: () => void;
  pinResponse: (id: string) => void;
  unpinResponse: (id: string) => void;
  recordUserRequest: (mode: string, at: number) => void;
  /** Meeting start: forget the previous meeting's answers, pins and request times. */
  resetForMeeting: (meetingId?: string) => void;
}

/** The panel and every action, including global shortcuts, refer to the same answer by id. */
export function displayedAnswer(state: StreamState): AIResponse | null {
  const id = state.responseTab === "current" ? state.currentId : state.responseTab.replace(/^(resp|pinned)-/, "");
  if (!id || (state.responseTab === "current" && state.error)) return null;
  return state.responseHistory.find((r) => r.id === id) ?? state.pinnedResponses.find((r) => r.id === id) ?? null;
}

const IDLE_PROGRESS = {
  requestOrigin: null,
  phase: "idle" as StreamPhase,
  requestStartedAt: null,
  firstTokenAt: null,
  streamMeta: null,
  pendingRequestId: null,
  streamRequestId: null,
  requestSources: null,
  requestAbout: null,
};

type ActivityState = Pick<StreamState, "currentActivity" | "currentChips" | "currentNotices">;
const NO_ACTIVITY: ActivityState = { currentActivity: [], currentChips: [], currentNotices: [] };

/** `state` with `activity` taken in: a notice is a quiet line, anything else an activity line (and its chip). */
function withActivity(state: ActivityState, activity: SourceActivity): ActivityState {
  if (activity.kind === "notice") {
    const { currentActivity, currentChips, currentNotices } = state;
    if (currentNotices.includes(activity.label)) return { currentActivity, currentChips, currentNotices };
    return { currentActivity, currentChips, currentNotices: [...currentNotices, activity.label] };
  }
  return {
    // A chip-only activity adds no line: its line was shown when the call started.
    currentActivity: activity.chip_only ? state.currentActivity : [...state.currentActivity, activity],
    currentChips: activity.chip ? dedupeChips([...state.currentChips, activity.chip]) : state.currentChips,
    currentNotices: state.currentNotices,
  };
}

export const useStreamStore = create<StreamState>((set, get) => ({
  isStreaming: false,
  currentContent: "",
  _rawContent: "",
  currentMode: null,
  currentModel: "",
  currentProvider: "",
  currentSources: [],
  ...NO_ACTIVITY,
  error: null,
  latencyMs: null,
  ...IDLE_PROGRESS,
  currentId: null,
  turns: new MeetingTurns(),
  responseHistory: [],
  pinnedResponses: [],
  responseTab: "current",
  setResponseTab: (tab) => set(get().turns.view(tab)),
  lastUserRequest: NO_USER_REQUESTS,

  setStreaming: (streaming) => set({ isStreaming: streaming }),

  appendToken: (token) =>
    set((state) => {
      if (!state.isStreaming) return state;
      const raw = state._rawContent + token;
      const content = stripThinkTags(raw);
      const progress: Partial<StreamState> = {};
      if (state.firstTokenAt === null && content.trim().length > 0) {
        progress.firstTokenAt = Date.now();
        progress.phase = "writing";
      } else if (state.firstTokenAt === null && raw.trim().length > 0) {
        // Only <think> content so far.
        progress.phase = "thinking";
      }
      return { _rawContent: raw, currentContent: content, ...progress };
    }),

  setPending: (mode, requestId, sources, about, context) => {
    // A second press while one is running or still sending is refused by the
    // backend; it must not take over the first request's progress.
    if (get().isStreaming || get().phase === "sending") return;
    set({
      phase: "sending",
      pendingRequestId: requestId,
      requestSources: sources ?? null,
      requestAbout: about ? { ...about, segmentIds: [...about.segmentIds] } : null,
      requestOrigin: {
        meetingId: get().turns.meetingId,
        question: context?.question,
        scope: context?.scope ? { ...context.scope } : context?.scope,
        parentId: displayedAnswer(get())?.id,
        sources: sources ? { ...sources } : undefined,
      },
      requestStartedAt: Date.now(),
      firstTokenAt: null,
      streamMeta: null,
      currentMode: mode as IntelligenceMode,
      currentContent: "",
      _rawContent: "",
      currentSources: [],
      ...NO_ACTIVITY,
      currentId: null,
      error: null,
    });
  },

  clearPending: (requestId) => {
    if (get().pendingRequestId !== requestId) return;
    set({ ...IDLE_PROGRESS, currentMode: get().isStreaming ? get().currentMode : null });
  },

  isRunning: (requestId) => {
    const state = get();
    return state.pendingRequestId === requestId || (state.isStreaming && state.streamRequestId === requestId);
  },

  discardRequest: (requestId) => {
    get().turns.discard(requestId);
  },

  setPhase: (phase) => set({ phase }),

  startStream: (mode, model, provider, details = {}) => {
    const state = get();
    const fromClick =
      state.pendingRequestId !== null &&
      state.requestStartedAt !== null &&
      (details.requestId == null || details.requestId === state.pendingRequestId);
    // Lines about the sources that came before the start belong to this stream.
    const early = details.requestId ? state.turns.takeActivity(details.requestId) : [];
    let activity: ActivityState = NO_ACTIVITY;
    for (const a of early) activity = withActivity(activity, a);
    set({
      isStreaming: true,
      currentContent: "",
      _rawContent: "",
      currentMode: mode,
      currentModel: model,
      currentProvider: provider,
      currentSources: [],
      ...activity,
      error: null,
      latencyMs: null,
      phase: "waiting",
      requestStartedAt: fromClick ? state.requestStartedAt : Date.now(),
      firstTokenAt: null,
      pendingRequestId: null,
      streamRequestId: details.requestId ?? (fromClick ? state.pendingRequestId : null),
      requestOrigin: fromClick ? state.requestOrigin : { meetingId: state.turns.meetingId },
      requestAbout: fromClick ? state.requestAbout : null,
      requestSources: fromClick ? state.requestSources : null,
      currentId: null,
      streamMeta: {
        model,
        provider,
        scopeLabel: details.scopeLabel ?? null,
        newLines: details.newLines ?? null,
        sessionKey: details.sessionKey ?? null,
      },
    });
  },

  setSources: (sources) => set({ currentSources: sources }),

  addActivity: (requestId, activity) => {
    if (!requestId) return;
    const state = get();
    if (state.isStreaming && state.streamRequestId === requestId) {
      set(withActivity(state, activity));
      return;
    }
    state.turns.holdActivity(requestId, activity);
  },

  endStream: (latencyMs) => {
    const state = get();
    if (!state.isStreaming) return;
    // Strip <think> tags from the final stored content
    const content = stripThinkTags(state._rawContent);
    const now = Date.now();
    const started = state.requestStartedAt;
    const response: AIResponse = {
      id: state.streamRequestId ?? crypto.randomUUID(),
      requestId: state.streamRequestId ?? undefined,
      origin: state.requestOrigin ?? undefined,
      content,
      mode: state.currentMode!,
      timestamp: now,
      pinned: false,
      model: state.currentModel,
      provider: state.currentProvider,
      latency_ms: latencyMs,
      sources: state.currentSources.length > 0 ? state.currentSources : undefined,
      source_chips: state.currentChips.length > 0 ? dedupeChips(state.currentChips) : undefined,
      source_notices: state.currentNotices.length > 0 ? state.currentNotices : undefined,
      total_ms: started !== null ? now - started : latencyMs,
      first_token_ms: started !== null && state.firstTokenAt !== null ? state.firstTokenAt - started : undefined,
      scope_label: state.streamMeta?.scopeLabel ?? null,
      ...(state.requestAbout ? { about: state.requestAbout } : {}),
    };
    const keep = state.turns.complete(response);
    set({
      isStreaming: false,
      currentContent: keep ? content : "",
      _rawContent: "",
      latencyMs,
      ...IDLE_PROGRESS,
      currentId: keep ? response.id : null,
      ...state.turns.view(state.responseTab),
    });
  },

  setError: (error) => set({ error, isStreaming: false, ...IDLE_PROGRESS }),
  clearCurrent: () =>
    set({
      currentContent: "",
      _rawContent: "",
      currentMode: null,
      currentModel: "",
      currentProvider: "",
      currentSources: [],
      ...NO_ACTIVITY,
      error: null,
      latencyMs: null,
      currentId: null,
      responseTab: "current",
      ...IDLE_PROGRESS,
    }),

  pinResponse: (id) => {
    const { turns, responseTab } = get();
    turns.pin(id, true);
    set(turns.view(responseTab));
  },

  unpinResponse: (id) => {
    const { turns, responseTab } = get();
    turns.pin(id, false);
    set(turns.view(responseTab));
  },

  recordUserRequest: (mode, at) =>
    set((state) => ({
      lastUserRequest: {
        anyAt: at,
        byMode: { ...state.lastUserRequest.byMode, [mode]: at },
      },
    })),

  resetForMeeting: (meetingId) => {
    const turns = new MeetingTurns(meetingId);
    set({
      turns, ...turns.view("current"), ...IDLE_PROGRESS, ...NO_ACTIVITY,
      currentId: null, currentContent: "", _rawContent: "", isStreaming: false,
      currentMode: null, currentModel: "", currentProvider: "", currentSources: [],
      error: null, latencyMs: null, lastUserRequest: NO_USER_REQUESTS,
    });
  },
}));
