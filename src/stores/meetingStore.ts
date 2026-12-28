import { create } from "zustand";
import type { AppView, Meeting, MeetingSummary, AudioMode, AIScenario, WindowMeetingEndedEvent } from "../lib/types";
import { shouldPersistOverlayData } from "../lib/windows";
import { defaultRoomMic, liveAudioConfig, skipYouStt } from "../lib/audioMode";
import {
  startMeeting as ipcStartMeeting,
  endMeeting as ipcEndMeeting,
  listMeetings as ipcListMeetings,
  saveMeetingAiInteractions,
  startCapture,
  startCapturePerParty,
  stopCapture,
} from "../lib/ipc";
import { useConfigStore } from "./configStore";
import { useTranscriptStore } from "./transcriptStore";
import { initMeetingSpeakers, resetMeetingScopedStores } from "./resetMeeting";
import { showToast, useToastStore } from "./toastStore";
import { useSttSetupStore } from "./sttSetupStore";
import { SttSetupBlockedError, sttSetupIssues } from "../lib/sttSetup";
import { pickScenario } from "../workspace/scenarioOrder";
import { getScenarioById } from "../lib/scenarios";
import { defaultWorkspaceOf, useWorkspaceStore, workspaceById, isUnfiledHome } from "./workspaceStore";
import { backendTextNow, isBackendCode } from "../lib/backendMessage";

/** Where a started meeting is filed and what else it may use (spec section 12). */
export interface StartMeetingOptions {
  /** The home workspace; omitted = the default workspace (shortcut, tray, detection). */
  workspaceId?: string;
  /** Workspaces used in this meeting too ("Also use"). */
  borrowed?: string[];
  /** In person: the microphone that records the room (omitted: `defaultRoomMic`). */
  roomMic?: string;
}

/** Tauri event: the running in-person meeting's room microphone changed, for every window. */
export const ROOM_MIC_EVENT = "nexq:room_mic";

interface MeetingState {
  // View state
  currentView: AppView;
  previousView: AppView | null;
  settingsOpen: boolean;
  /** Tab the settings panel opens on next (cleared when it opens). */
  settingsTab: string | null;

  // Active meeting
  activeMeeting: Meeting | null;
  speechCapture: { meetingId: string; generation: number } | null;
  isRecording: boolean;
  meetingStartTime: number | null;
  elapsedMs: number;

  // Meeting history
  recentMeetings: MeetingSummary[];

  // Persistence tracking
  lastPersistedIndex: number;

  // Timer interval ID
  _timerInterval: ReturnType<typeof setInterval> | null;

  // Crash recovery
  unfinishedMeeting: MeetingSummary | null;

  /** Workspaces borrowed by the running meeting (its home is `activeMeeting.workspace_id`). */
  activeBorrowed: string[];
  setActiveBorrowed: (ids: string[]) => void;

  // Active meeting mode / scenario
  audioMode: AudioMode;
  aiScenario: AIScenario;
  /** The scenario's name when the meeting started: a custom scenario deleted while it runs keeps its chip. */
  aiScenarioName: string | null;
  /**
   * In person: the microphone that records the room for this meeting, whatever Them listens to in
   * online calls (see `liveAudioConfig`). Never saved to the config. Null online and between meetings.
   */
  roomMic: string | null;

  // Stealth mode (overlay hidden while recording)
  overlayHidden: boolean;

  // Launcher only: id of the meeting the overlay window acknowledged
  // (nexq:overlay_meeting_ready). Decides which window persists overlay data.
  overlayMeetingId: string | null;
  setOverlayMeetingId: (id: string | null) => void;

  // Launcher detail view (past meeting selected for viewing)
  selectedMeetingId: string | null;
  /** A moment of the selected meeting to open on (from a citation); `nonce` makes asking twice work. */
  selectedMeetingMoment: { ms: number; nonce: number } | null;
  /** Open a past meeting, on the Transcript at `ms` (0 included) when given. */
  openMeetingAt: (id: string, ms?: number | null) => void;

  // Actions
  setCurrentView: (view: AppView) => void;
  setSettingsOpen: (open: boolean) => void;
  /** Open settings (modal over the meeting, else the settings view) at `tab`. */
  openSettings: (tab?: string) => void;
  setActiveMeeting: (meeting: Meeting | null) => void;
  setIsRecording: (recording: boolean) => void;
  setMeetingStartTime: (time: number | null) => void;
  setElapsedMs: (ms: number) => void;
  setRecentMeetings: (meetings: MeetingSummary[]) => void;
  setLastPersistedIndex: (index: number) => void;
  setUnfinishedMeeting: (meeting: MeetingSummary | null) => void;
  setAudioMode: (mode: AudioMode) => void;
  /** Records the room with another microphone in the running in-person meeting, in every window. */
  setRoomMic: (deviceId: string) => void;
  setAiScenario: (scenario: AIScenario) => void;
  setOverlayHidden: (hidden: boolean) => void;
  toggleOverlayHidden: () => void;
  setSelectedMeetingId: (id: string | null) => void;

  /** True from the start of startMeetingFlow until it settles; activeMeeting is only set after async setup. */
  meetingStarting: boolean;

  // Async flows
  startMeetingFlow: (title?: string, audioMode?: AudioMode, scenario?: AIScenario, options?: StartMeetingOptions) => Promise<void>;
  /** `everyWindow`: every window runs it (tray Stop); each says so when it reports. */
  endMeetingFlow: (opts?: { everyWindow?: boolean }) => Promise<void>;
  loadRecentMeetings: () => Promise<void>;
  /** A meeting got a new title (the AI's; a rename saves its own): show it where it is listed. */
  applyMeetingTitle: (id: string, title: string) => void;
  /** Shows the "Keep out of AI" switch of a meeting as it now is (after the backend saved it). */
  applyMeetingAiPrivate: (id: string, value: boolean) => void;
  /** The switch as the user last set it in this run, for an opened meeting whose copy is older. */
  aiPrivateNow: Record<string, boolean>;

  // Timer management
  startTimer: () => void;
  stopTimer: () => void;
}

// Overlapping starts keep the flag up until the last one settles.
let startingFlows = 0;

/**
 * What a window keeps of a meeting that is over, back to what it was before any: the normal end and the launcher's
 * "the meeting window ended it" share it. A quick start (Ctrl+M, tray) falls back to the mode in the store, so a
 * field left behind (an in-person room, its microphone, the scenario) would be the next meeting's.
 */
export function endedMeetingState() {
  return {
    activeMeeting: null,
    speechCapture: null,
    activeBorrowed: [] as string[],
    isRecording: false,
    meetingStartTime: null,
    elapsedMs: 0,
    lastPersistedIndex: 0,
    audioMode: "online" as AudioMode,
    roomMic: null,
    aiScenario: "team_meeting" as AIScenario,
    aiScenarioName: null,
    overlayMeetingId: null,
  };
}

/** Fire the AI check for a meeting that just started. Never throws, and never runs in the overlay window. */
async function checkAiInBackground(meetingId: string, isOpen: () => boolean): Promise<void> {
  try {
    const { getCurrentWebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    if (getCurrentWebviewWindow().label === "overlay") return;
  } catch { /* no window API (tests, browser dev): this is the one window */ }
  try {
    const { runMeetingAiCheck } = await import("../lib/meetingAiCheck");
    await runMeetingAiCheck(meetingId, isOpen);
  } catch { /* a check that cannot run says nothing */ }
}

export const useMeetingStore = create<MeetingState>((set, get) => ({
  currentView: "launcher",
  previousView: null,
  settingsOpen: false,
  settingsTab: null,
  activeMeeting: null,
  speechCapture: null,
  isRecording: false,
  meetingStartTime: null,
  elapsedMs: 0,
  recentMeetings: [],
  lastPersistedIndex: 0,
  unfinishedMeeting: null,
  _timerInterval: null,
  audioMode: "online",
  roomMic: null,
  aiScenario: "team_meeting",
  aiScenarioName: null,
  activeBorrowed: [],
  setActiveBorrowed: (ids) => set({ activeBorrowed: ids }),
  overlayHidden: false,
  overlayMeetingId: null,
  selectedMeetingId: null,
  selectedMeetingMoment: null,
  openMeetingAt: (id, ms) =>
    set({ selectedMeetingId: id, selectedMeetingMoment: typeof ms === "number" && ms >= 0 ? { ms, nonce: Date.now() + Math.random() } : null }),
  meetingStarting: false,

  setOverlayMeetingId: (id) => set({ overlayMeetingId: id }),

  setCurrentView: (view) => {
    const current = get().currentView;
    // When navigating to settings, remember where we came from
    // Guard: don't overwrite previousView if we're already on settings
    if (view === "settings" && current !== "settings") {
      set({ currentView: view, previousView: current });
    } else if (view === "settings" && current === "settings") {
      // Already on settings — don't overwrite previousView
    } else {
      set({ currentView: view, previousView: null });
    }
  },
  setSettingsOpen: (open) => set({ settingsOpen: open }),
  openSettings: (tab) => {
    set({ settingsTab: tab ?? null });
    if (get().currentView === "overlay") set({ settingsOpen: true });
    else get().setCurrentView("settings");
  },
  setActiveMeeting: (meeting) => set((s) => ({
    activeMeeting: meeting,
    speechCapture: meeting && s.activeMeeting?.id === meeting.id ? s.speechCapture : null,
  })),
  setIsRecording: (recording) => set({ isRecording: recording }),
  setMeetingStartTime: (time) => set({ meetingStartTime: time }),
  setElapsedMs: (ms) => set({ elapsedMs: ms }),
  setRecentMeetings: (meetings) => set({ recentMeetings: meetings }),
  setLastPersistedIndex: (index) => set({ lastPersistedIndex: index }),
  setUnfinishedMeeting: (meeting) => set({ unfinishedMeeting: meeting }),
  setAudioMode: (mode) => set({ audioMode: mode }),
  setRoomMic: (deviceId) => {
    if (get().roomMic === deviceId) return;
    set({ roomMic: deviceId });
    import("@tauri-apps/api/event").then(({ emit }) => emit(ROOM_MIC_EVENT, deviceId)).catch(() => {});
  },
  setAiScenario: (scenario) => set({ aiScenario: scenario }),
  setOverlayHidden: (hidden) => set({ overlayHidden: hidden }),
  toggleOverlayHidden: () => {
    const next = !useMeetingStore.getState().overlayHidden;
    set({ overlayHidden: next });
  },
  setSelectedMeetingId: (id) => set({ selectedMeetingId: id, selectedMeetingMoment: null }),

  startMeetingFlow: async (title?: string, audioMode?: AudioMode, scenario?: AIScenario, options?: StartMeetingOptions) => {
    startingFlows += 1;
    set({ meetingStarting: true });
    try {
      // A real meeting replaces any running demo: leave the demo first so its
      // snapshot is restored now, not over the real meeting on Exit Demo later.
      try {
        const { useDemoStore } = await import("../demo/demoStore");
        if (useDemoStore.getState().isDemoActive) {
          const { exitDemo } = await import("../demo/demoEngine");
          exitDemo();
        }
      } catch { /* non-critical */ }
      try {
        // Resolve mode and scenario (fall back to current state if not provided)
        const resolvedMode: AudioMode = audioMode ?? get().audioMode;

        // A side whose saved engine cannot run (no model downloaded, two sides on one microphone engine)
        // keeps the engine the user chose: the meeting does not start on it, and says what to do. It is
        // never started on another engine, least of all an online one.
        const savedAudio = useConfigStore.getState().meetingAudioConfig;
        // In person, the room microphone: the one picked in the setup dialog, else the default
        // (never what Them hears in online calls). The checks and the capture use it.
        const roomMic = skipYouStt(resolvedMode) && savedAudio ? (options?.roomMic ?? defaultRoomMic(savedAudio)) : null;
        if (savedAudio) {
          const engines = await useSttSetupStore.getState().refresh();
          const issues = sttSetupIssues(liveAudioConfig(savedAudio, resolvedMode, roomMic), engines, resolvedMode);
          if (Object.keys(issues).length > 0) {
            const blocked = new SttSetupBlockedError(issues, resolvedMode);
            const { default: i18n } = await import("../i18n");
            useToastStore.getState().setStickyToast("stt-needs-setup", blocked.message, "warning", {
              label: i18n.t("app:meeting.openSttSettings"),
              onClick: () => get().openSettings("stt"),
            });
            throw blocked;
          }
          useToastStore.getState().dismissByKey("stt-needs-setup");
        }
        // The scenarios as they are now: a custom one can come from another window's list, or be gone by now, and
        // the Active Scenario of Settings may have been changed there. Read before the pick below.
        const { useScenarioStore, scenarioTemplateById } = await import("./scenarioStore");
        try {
          await useScenarioStore.getState().loadScenarioConfig();
        } catch { /* non-critical */ }
        // What the person picked for this meeting beats the workspace's scenario, which beats the start window's
        // remembered one, which beats the Active Scenario of Settings (then Team Meeting).
        const workspaces = useWorkspaceStore.getState().workspaces;
        const asked = options?.workspaceId ? workspaceById(workspaces, options.workspaceId) : defaultWorkspaceOf(workspaces);
        // A workspace asked for that is archived or gone is never swapped for another: the backend starts
        // the meeting filed nowhere (no workspace material) and says so. Its scenario and borrows do not apply.
        const home = asked && !asked.archived ? asked : undefined;
        if (options?.workspaceId && !home) options = { ...options, borrowed: [] };
        const resolvedScenario: AIScenario = useScenarioStore.getState().resolveScenario(
          pickScenario({
            explicit: scenario,
            workspaceDefault: home?.default_scenario,
            remembered: useConfigStore.getState().rememberedMeetingSetup?.scenario,
            startAs: useScenarioStore.getState().activeScenarioId,
          }),
        );

        let scenarioName: string | null = null;
        // 0. Push the meeting's scenario prompt to the Rust backend for scenario-aware intelligence.
        // Before start_meeting: a Claude CLI live session starts there with the scenario prompt as its system
        // prompt. The meeting's scenario is looked up by its own id: starting never changes (or saves) the
        // Active Scenario of Settings, so one Interview start is not the default of every later start.
        try {
          const { customScenarios, scenarioOverrides } = useScenarioStore.getState();
          const template = scenarioTemplateById(resolvedScenario, customScenarios, scenarioOverrides);
          scenarioName = template.name;
          const { setActiveScenario } = await import("../lib/ipc");
          // The unedited built-in Team Meeting changes no answer: its prompt is not put above the action's own.
          const standard = resolvedScenario === "team_meeting" && template.system_prompt.trim() === getScenarioById("team_meeting")?.system_prompt.trim();
          await setActiveScenario(template.system_prompt, standard);
        } catch { /* non-critical */ }

        // 0b. Flush ALL meeting-scoped state up-front, before the speaker store is
        // initialized below, so nothing from the previous meeting leaks in.
        // The overlay window does the same when it receives nexq:meeting_started.
        try {
          await resetMeetingScopedStores();
        } catch (e) {
          console.warn("[meetingStore] Failed to reset meeting-scoped stores:", e);
        }

        // 1. Create meeting record in SQLite
        const meeting = await ipcStartMeeting(title, options?.workspaceId);

        // 1-. A request the backend could not honour: the meeting runs filed nowhere, and the person is told how to file it.
        if (options?.workspaceId && meeting.workspace_notice) {
          showToast(
            meeting.workspace_notice_code
              ? backendTextNow({ code: meeting.workspace_notice_code, params: meeting.workspace_notice_params, message: meeting.workspace_notice })
              : meeting.workspace_notice,
            "warning",
          );
        }

        // 1a. "Also use": the borrowed workspaces. A refusal (keep separate) never blocks the meeting.
        let borrowed: string[] = [];
        // A meeting filed nowhere borrows nothing until it is filed (the backend refuses it).
        if (options?.borrowed && options.borrowed.length > 0 && !isUnfiledHome(meeting.workspace_id)) {
          try {
            const { setMeetingScope } = await import("../lib/ipc");
            const scope = await setMeetingScope(meeting.id, options.borrowed);
            borrowed = scope.borrowed;
          } catch (err) {
            const { default: i18n } = await import("../i18n");
            showToast(i18n.t("app:meeting.extraWorkspacesFailed", { error: err instanceof Error ? err.message : String(err) }), "warning");
          }
        }

        // 1b. Store mode/scenario (and the room microphone) in state and persist to DB
        set({ audioMode: resolvedMode, aiScenario: resolvedScenario, aiScenarioName: scenarioName, roomMic });
        try {
          const { updateMeetingMode } = await import("../lib/ipc");
          await updateMeetingMode(meeting.id, resolvedMode, resolvedScenario);
        } catch { /* non-critical */ }

        // 1c. Initialize speaker store for the resolved mode
        try {
          const hasSpeakers = initMeetingSpeakers(resolvedMode);
          // Speakers are on but this engine can't tell voices apart: say why the room is one speaker.
          // With speakers off a single Room is what the person chose, so there is nothing to explain.
          if (resolvedMode !== "online" && !hasSpeakers && useConfigStore.getState().speakers.enabled) {
            const { showToast } = await import("../stores/toastStore");
            const { default: i18n } = await import("../i18n");
            showToast(i18n.t("speakers.inPersonNone", { ns: "audio" }), "info");
          }
        } catch { /* non-critical */ }

        // 2. Sync recording toggle to backend before capture starts
        const config = useConfigStore.getState();
        try {
          const { setRecordingEnabled } = await import("../lib/ipc");
          await setRecordingEnabled(config.recordingEnabled);
        } catch { /* non-critical */ }

        // 3. Start audio capture — use per-party config if available, else legacy
        try {
          if (config.meetingAudioConfig) {
            const live = liveAudioConfig(config.meetingAudioConfig, resolvedMode, roomMic);
            await startCapturePerParty(
              live.you,
              live.them,
              { meetingId: meeting.id, skipYouStt: skipYouStt(resolvedMode) }
            );
            // In-person mode: mute "you" source — room mic captures everyone,
            // separate mic capture is redundant and creates duplicate "You" transcripts.
            if (resolvedMode === "in_person") {
              try {
                const { setSourceMuted } = await import("../lib/ipc");
                await setSourceMuted("you", true);
                // Also set the UI mute state
                (await import("./configStore")).useConfigStore.setState({ mutedYou: true });
              } catch { /* non-critical */ }
            }
          } else {
            // Legacy fallback: use old mic + system device IDs
            const micId = config.micDeviceId || "default";
            const sysId = config.systemDeviceId || "default";
            await startCapture(micId, sysId, meeting.id);
          }
        } catch (err) {
          console.warn("[meetingStore] Audio capture failed to start:", err);
          // Every window shows it (the overlay is the one on screen).
          const { default: i18n } = await import("../i18n");
          const message = i18n.t("app:meeting.captureFailed", { error: err instanceof Error ? err.message : String(err) });
          import("@tauri-apps/api/event").then(({ emit }) => emit("capture_warning", message)).catch(() => {});
          // Continue anyway — meeting is created, user can still use AI features
        }

        // 4. Set meeting state
        const now = Date.now();
        (await import("../lib/transcriptPersistence")).resetSavedSegments();
        set({
          activeMeeting: meeting,
          speechCapture: null,
          activeBorrowed: borrowed,
          isRecording: true,
          meetingStartTime: now,
          elapsedMs: 0,
          lastPersistedIndex: 0,
          // Reset lingering per-view state from the previous meeting
          selectedMeetingId: null,
          unfinishedMeeting: null,
          settingsOpen: false,
        });

        // 5. Start timer
        get().startTimer();

        // 6. Switch to overlay view
        set({ currentView: "overlay" });

        // 7. Notify overlay Tauri window to initialize meeting UI
        import("@tauri-apps/api/event").then(({ emit }) => {
          emit("nexq:meeting_started", {
            meeting,
            audioMode: resolvedMode,
            aiScenario: resolvedScenario,
            aiScenarioName: scenarioName,
            roomMic,
            workspaceId: meeting.workspace_id ?? options?.workspaceId ?? defaultWorkspaceOf(workspaces).id,
            borrowed,
          }).catch(() => {});
        });

        // 8. Check the AI in the background (it also loads a local model, so the first answer is fast).
        // Never awaited: it must not delay the meeting. Once, in the window that started it.
        void checkAiInBackground(meeting.id, () => get().activeMeeting?.id === meeting.id);
      } catch (err) {
        console.error("[meetingStore] Failed to start meeting:", err);
        throw err;
      }
    } finally {
      startingFlows -= 1;
      if (startingFlows === 0) set({ meetingStarting: false });
    }
  },

  endMeetingFlow: async (opts) => {
    // A demo's meeting is fake: never stop capture or save it. Ending it just leaves the demo.
    try {
      const { useDemoStore } = await import("../demo/demoStore");
      if (useDemoStore.getState().isDemoActive) {
        const { exitDemo } = await import("../demo/demoEngine");
        exitDemo();
        // Same notice a real end sends: the updater waits for it from each window.
        try {
          const [{ emit }, { getCurrentWebviewWindow }] = await Promise.all([
            import("@tauri-apps/api/event"),
            import("@tauri-apps/api/webviewWindow"),
          ]);
          const payload: WindowMeetingEndedEvent = { window: getCurrentWebviewWindow().label };
          emit("nexq:meeting_ended", payload).catch(() => {});
        } catch { /* not running in Tauri */ }
        return;
      }
    } catch { /* non-critical */ }
    const state = get();
    const meeting = state.activeMeeting;

    // 1. Stop timer
    state.stopTimer();

    // 2. Stop audio capture
    try {
      await stopCapture();
    } catch (err) {
      if (isBackendCode(err, "stt.maiDrainStopped") || isBackendCode(err, "stt.maiDrainTimeout")) {
        // Do not snapshot the transcript while a final may still reach the
        // launcher. Keep the meeting open so End can retry the drain.
        const { default: i18n } = await import("../i18n");
        throw new Error(i18n.t("app:meeting.drainFailed"));
      }
      console.warn("[meetingStore] Audio capture failed to stop:", err);
    }

    // 2b. Reset mute state — unmute both sources for next meeting
    const configStore = (await import("./configStore")).useConfigStore;
    const { mutedYou, mutedThem } = configStore.getState();
    if (mutedYou) configStore.getState().toggleMuteYou();
    if (mutedThem) configStore.getState().toggleMuteThem();

    // 3. Flush all remaining transcript segments to DB before ending
    // (and lines that grew since they were saved)
    if (meeting) {
      const segments = useTranscriptStore.getState().segments;
      const lastIdx = get().lastPersistedIndex;
      const { segmentsToSave, segmentForSave, markSegmentSaved } = await import("../lib/transcriptPersistence");
      const { toSave: unpersisted } = segmentsToSave(segments, lastIdx, { all: true });

      const { appendTranscriptSegment } = await import("../lib/ipc");
      const { saveSegmentsWithRetry, unsavedTranscriptError } = await import("../lib/endMeetingSave");
      const failed = await saveSegmentsWithRetry(
        unpersisted,
        (seg) => appendTranscriptSegment(meeting.id, segmentForSave(seg)),
        markSegmentSaved
      );
      // Keep the meeting and its transcript: End can be pressed again.
      if (failed > 0) throw unsavedTranscriptError(failed);
    }

    // 4. Persist AI call log entries as AI interactions before ending
    if (meeting) {
      try {
        const { useCallLogStore } = await import("./callLogStore");
        const entries = useCallLogStore.getState().entries;
        if (entries.length > 0) {
          const interactions = entries
            .filter((e) => e.status === "complete")
            .map((e) => ({
              id: e.id,
              meeting_id: meeting.id,
              mode: e.mode,
              question_context: e.actualUserPrompt || "",
              response: e.responseContentClean || e.responseContent,
              model: e.model,
              provider: e.provider,
              latency_ms: e.latencyMs ?? 0,
              timestamp: new Date(e.timestamp).toISOString(),
            }));
          if (interactions.length > 0) {
            await saveMeetingAiInteractions(
              meeting.id,
              JSON.stringify(interactions)
            );
          }
        }
      } catch (err) {
        console.error("[meetingStore] Failed to persist AI interactions:", err);
      }
    }

    // 5. End meeting record in DB. Stop an AI answer still streaming first:
    // ending the meeting closes its Claude session.
    if (meeting) {
      try {
        const { cancelGeneration } = await import("../lib/ipc");
        await cancelGeneration();
      } catch { /* nothing in flight */ }
      try {
        await ipcEndMeeting(meeting.id);
      } catch (err) {
        console.error("[meetingStore] Failed to end meeting:", err);
        const { default: i18n } = await import("../i18n");
        throw new Error(i18n.t("app:meeting.closeFailed"));
      }
    }

    // 6. Clear call log and close sidebar
    try {
      const { useCallLogStore } = await import("./callLogStore");
      useCallLogStore.getState().clearAll();
      useCallLogStore.getState().setOpen(false);
    } catch {
      // Non-critical
    }

    // 7. Clear AI response history and dev log for fresh next meeting
    try {
      const { useStreamStore } = await import("./streamStore");
      useStreamStore.getState().clearCurrent();
      useStreamStore.setState({ responseHistory: [], pinnedResponses: [] });
    } catch {
      // Non-critical
    }
    try {
      const { useDevLogStore } = await import("./devLogStore");
      useDevLogStore.getState().clear();
    } catch {
      // Non-critical
    }

    // 7b. Persist overlay-edited stores — from exactly one window
    let windowLabel = "";
    try {
      const { getCurrentWebviewWindow } = await import("@tauri-apps/api/webviewWindow");
      windowLabel = getCurrentWebviewWindow().label;
    } catch { /* not running in Tauri */ }
    const overlayActive = !!meeting && state.overlayMeetingId === meeting.id;
    if (meeting && shouldPersistOverlayData(windowLabel, overlayActive)) {
      try {
        const { useSpeakerStore } = await import("./speakerStore");
        // Remote speaker tags too, so their names (e.g. "Erin") persist.
        const speakerState = useSpeakerStore.getState();
        const { speakersToSave } = await import("../lib/lineSpeaker");
        // A person made for single lines that no line has any more is left out.
        const speakers = speakersToSave(
          [...speakerState.getAllSpeakers(), ...speakerState.getRemoteSpeakers()],
          useTranscriptStore.getState().segments,
        );
        if (speakers.length > 0) {
          const { saveMeetingSpeakers } = await import("../lib/ipc");
          const transformed = speakers.map((s) => {
            // A name that came from a voice match (not typed, not accepted) is saved as the placeholder it replaced:
            // the match is stored by the backend, which knows the person. A typed or accepted name is saved as it is.
            const matchOnly = s.live_match?.band === "high" && s.display_name === s.live_match.name;
            return {
              id: crypto.randomUUID(),
              meeting_id: meeting.id,
              speaker_id: s.id,
              display_name: matchOnly && s.live_match ? s.live_match.placeholder : s.display_name,
              source: s.source,
              color: (matchOnly && s.live_match ? s.live_match.placeholder_color : s.color) ?? null,
              segment_count: s.stats.segment_count,
              word_count: s.stats.word_count,
              talk_time_ms: s.stats.talk_time_ms,
            };
          });
          await saveMeetingSpeakers(meeting.id, JSON.stringify(transformed));
          console.log(`[meetingStore] Persisted ${speakers.length} speaker(s) for ${meeting.id}`);
        }
      } catch (err) {
        console.error("[meetingStore] Failed to persist speakers:", err);
      }

      try {
        const { useBookmarkStore } = await import("./bookmarkStore");
        const bookmarks = useBookmarkStore.getState().bookmarks;
        if (bookmarks.length > 0) {
          const { saveMeetingBookmarks } = await import("../lib/ipc");
          const transformed = bookmarks.map((b) => ({ ...b, meeting_id: meeting.id }));
          await saveMeetingBookmarks(meeting.id, JSON.stringify(transformed));
          console.log(`[meetingStore] Persisted ${bookmarks.length} bookmark(s) for ${meeting.id}`);
        }
      } catch (err) {
        console.error("[meetingStore] Failed to persist bookmarks:", err);
      }

      try {
        const { useActionItemStore } = await import("./actionItemStore");
        const items = useActionItemStore.getState().items;
        if (items.length > 0) {
          const { saveMeetingActionItems } = await import("../lib/ipc");
          const transformed = items.map((item) => ({ ...item, meeting_id: meeting.id }));
          await saveMeetingActionItems(meeting.id, JSON.stringify(transformed));
          console.log(`[meetingStore] Persisted ${items.length} action item(s) for ${meeting.id}`);
        }
      } catch (err) {
        console.error("[meetingStore] Failed to persist action items:", err);
      }

      try {
        const { useTopicSectionStore } = await import("./topicSectionStore");
        // Chapters of the live notes (they carry the meeting id) are saved by the backend when the
        // notes finish, final pass included; saving the live copy here could overwrite that with less.
        const sections = useTopicSectionStore.getState().sections.filter((sec) => !sec.meeting_id);
        if (sections.length > 0) {
          const { saveMeetingTopicSections } = await import("../lib/ipc");
          const transformed = sections.map((s) => ({ ...s, meeting_id: meeting.id }));
          await saveMeetingTopicSections(meeting.id, JSON.stringify(transformed));
          console.log(`[meetingStore] Persisted ${sections.length} topic section(s) for ${meeting.id}`);
        }
      } catch (err) {
        console.error("[meetingStore] Failed to persist topic sections:", err);
      }
    }

    // A meeting started while this one was still being saved (a tray Stop, then a start) owns the screen and the
    // stores now: its end resets nothing of the new one.
    const startedAnother = () => {
      const current = get().activeMeeting;
      return !!meeting && !!current && current.id !== meeting.id;
    };

    // 7c. Reset new feature stores
    if (!startedAnother()) {
      try {
        const { useSpeakerStore } = await import("./speakerStore");
        useSpeakerStore.getState().reset();
      } catch { /* non-critical */ }
      try {
        const { useBookmarkStore } = await import("./bookmarkStore");
        useBookmarkStore.getState().clearBookmarks();
      } catch { /* non-critical */ }
      try {
        const { useActionItemStore } = await import("./actionItemStore");
        useActionItemStore.getState().clearItems();
      } catch { /* non-critical */ }
      try {
        const { useTopicSectionStore } = await import("./topicSectionStore");
        useTopicSectionStore.getState().clearSections();
      } catch { /* non-critical */ }
      try {
        const { useTranslationStore } = await import("./translationStore");
        useTranslationStore.getState().clearTranslations();
      } catch { /* non-critical */ }

    }

    // 8. Clear active state
    if (!startedAnother()) set(endedMeetingState());

    // 9. Reload recent meetings
    await get().loadRecentMeetings();

    // 10. Switch to launcher
    if (!startedAnother()) set({ currentView: "launcher", previousView: null });

    // Notify the other window that this window finished ending the meeting
    // (the updater waits for both windows before restarting)
    import("@tauri-apps/api/event").then(({ emit }) => {
      const payload: WindowMeetingEndedEvent = { window: windowLabel, meetingId: meeting?.id, ...(opts?.everyWindow ? { everyWindow: true } : {}) };
      emit("nexq:meeting_ended", payload).catch(() => {});
    }).catch(() => {});
  },

  applyMeetingTitle: (id, title) => {
    set((s) => ({
      activeMeeting: s.activeMeeting?.id === id ? { ...s.activeMeeting, title } : s.activeMeeting,
      recentMeetings: s.recentMeetings.map((m) => (m.id === id ? { ...m, title } : m)),
    }));
  },

  aiPrivateNow: {},

  applyMeetingAiPrivate: (id, value) => {
    set((s) => ({
      aiPrivateNow: { ...s.aiPrivateNow, [id]: value },
      activeMeeting: s.activeMeeting?.id === id ? { ...s.activeMeeting, ai_private: value || undefined } : s.activeMeeting,
      recentMeetings: s.recentMeetings.map((m) => (m.id === id ? { ...m, ai_private: value || undefined } : m)),
    }));
  },

  loadRecentMeetings: async () => {
    try {
      const meetings = await ipcListMeetings(50, 0);
      set({ recentMeetings: meetings });
    } catch (err) {
      console.error("[meetingStore] Failed to load meetings:", err);
    }
  },

  startTimer: () => {
    const state = get();
    // Clear existing interval if any
    if (state._timerInterval) {
      clearInterval(state._timerInterval);
    }

    const startTime = Date.now();
    const interval = setInterval(() => {
      set({ elapsedMs: Date.now() - startTime });
    }, 1000);

    set({ _timerInterval: interval });
  },

  stopTimer: () => {
    const state = get();
    if (state._timerInterval) {
      clearInterval(state._timerInterval);
      set({ _timerInterval: null });
    }
  },
}));

/**
 * Meeting id that routes a meeting-view AI request (summary, action items,
 * bookmark suggestions) to that past meeting's Claude session. Undefined for
 * the running meeting, which uses the live session.
 */
export function pastMeetingIdFor(meeting: { id: string } | null): string | undefined {
  if (!meeting) return undefined;
  return useMeetingStore.getState().activeMeeting?.id === meeting.id ? undefined : meeting.id;
}
