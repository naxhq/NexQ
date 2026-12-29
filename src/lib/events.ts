// ============================================================================
// NexQ Events — Typed listen() wrappers for all IPC events
// ============================================================================

import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useMeetingStore } from "../stores/meetingStore";
import type { SpeechOwner } from "./types";
import { NOTES_UPDATE_EVENT } from "./hotkeys";
import { localizedActivity } from "./sourcesText";
import type {
  BriefSettings, BriefSheetEvent, MemorySettings, BriefState, NotetakerSettings, MemoryChangedEvent, NotetakerDocEvent, NotetakerState,
  WorkspaceChatActivityEvent, WorkspaceChatApprovalEvent, WorkspaceChatApprovalClosedEvent, WorkspaceChatApprovalRefusedEvent, WorkspaceChatContextEvent, WorkspaceChatEndEvent,
  WorkspaceChatErrorEvent, WorkspaceChatStartEvent, WorkspaceChatStepEvent, WorkspaceChatTokenEvent, WorkspaceIndexProgressEvent,
  WorkspacesChangedEvent,
  DbIntegrityFinding,
  RetentionTotals,
  SpeakerPersonMatchedEvent,
  LineSpeakerChangedEvent,
  VoiceNoteStatus,
} from "./types";
import type {
  PortalShortcuts,
  AIScenario,
  RecordingLayout,
  DetectedMeeting,
  IslandPill,
  MeetingPromptInfo,
  AgentSessionStatus,
  AgentFallbackEvent,
  AudioCaptureStatus,
  AudioLevelEvent,
  BatchTranslationProgress,
  ModelDownloadProgress,
  OllamaPullProgressEvent,
  QuestionDetectedEvent,
  RagIndexProgressEvent,
  StreamActivityEvent,
  StreamEndEvent,
  StreamErrorEvent,
  StreamSourcesEvent,
  StreamStartEvent,
  StreamThinkingEvent,
  StreamTokenEvent,
  TranscriptIndexedEvent,
  TranscriptUpdateEvent,
  TranslationResult,
  UpdateDownloadProgress,
  UpdateInfo,
  UpdateDownloadFailed,
  UpdaterPrefsChangedEvent,
  WindowMeetingEndedEvent,
  MeetingTitleChangedEvent,
  OverlayMeetingReadyEvent,
  JobView,
  SpeakersFound,
  ThemSourceStatus,
} from "./types";

// == TRANSCRIPT EVENTS ==

/** The desktop portal's hold on the global shortcuts changed (a bind, or a key edited in the system settings). */
export function onPortalShortcutsChanged(handler: (status: PortalShortcuts) => void): Promise<UnlistenFn> {
  return listen<PortalShortcuts>("portal_shortcuts_changed", (e) => handler(e.payload));
}

// This gate precedes every consumer, including turn signals that can trigger
// tools without a transcript row. Never attribute an unowned payload to the UI.
type PendingSpeech = (owner: string, deliver: () => void) => void;

function listenSpeech<T extends SpeechOwner>(name: string, handler: (event: T) => void, pending?: PendingSpeech) {
  function deliver(payload: T) {
    const { activeMeeting, speechCapture } = useMeetingStore.getState();
    if (!activeMeeting || activeMeeting.id !== payload.meeting_id) return;
    const generation = payload.capture_id;
    if (generation !== undefined) {
      if (!Number.isSafeInteger(generation) || generation < 1) return;
      const previous = speechCapture?.meetingId === activeMeeting.id ? speechCapture.generation : 0;
      if (generation < previous) return;
      if (generation > previous) {
        useMeetingStore.setState({ speechCapture: { meetingId: activeMeeting.id, generation } });
      }
    }
    handler(payload);
  }
  return listen<T>(name, ({ payload }) => {
    if (!payload?.meeting_id) return;
    if (payload.meeting_id === useMeetingStore.getState().activeMeeting?.id) deliver(payload);
    else pending?.(payload.meeting_id, () => deliver(payload));
  });
}

export function onTranscriptUpdate(
  handler: (event: TranscriptUpdateEvent) => void, pending?: PendingSpeech,
): Promise<UnlistenFn> {
  return listenSpeech("transcript_update", handler, pending);
}

export function onTranscriptFinal(
  handler: (event: TranscriptUpdateEvent) => void, pending?: PendingSpeech,
): Promise<UnlistenFn> {
  return listenSpeech("transcript_final", handler, pending);
}

// == LLM STREAM EVENTS ==

export function onStreamStart(
  handler: (event: StreamStartEvent) => void
): Promise<UnlistenFn> {
  return listen<StreamStartEvent>("llm_stream_start", (e) =>
    handler(e.payload)
  );
}

export function onStreamToken(
  handler: (event: StreamTokenEvent) => void
): Promise<UnlistenFn> {
  return listen<StreamTokenEvent>("llm_stream_token", (e) =>
    handler(e.payload)
  );
}

export function onStreamEnd(
  handler: (event: StreamEndEvent) => void
): Promise<UnlistenFn> {
  return listen<StreamEndEvent>("llm_stream_end", (e) => handler(e.payload));
}

/** The model started thinking before its first words (once per request). */
export function onStreamThinking(
  handler: (event: StreamThinkingEvent) => void
): Promise<UnlistenFn> {
  return listen<StreamThinkingEvent>("llm_stream_thinking", (e) =>
    handler(e.payload)
  );
}

/** A line about the sources an answer is using, or why they were not (`llm_stream_activity`). */
export function onStreamActivity(
  handler: (event: StreamActivityEvent) => void
): Promise<UnlistenFn> {
  return listen<StreamActivityEvent>("llm_stream_activity", (e) =>
    handler({ ...e.payload, activity: localizedActivity(e.payload.activity) })
  );
}

export function onStreamSources(
  handler: (event: StreamSourcesEvent) => void
): Promise<UnlistenFn> {
  return listen<StreamSourcesEvent>("llm_stream_sources", (e) =>
    handler(e.payload)
  );
}

export function onStreamError(
  handler: (event: StreamErrorEvent) => void
): Promise<UnlistenFn> {
  return listen<StreamErrorEvent>("llm_stream_error", (e) =>
    handler(e.payload)
  );
}

// == QUESTION DETECTION EVENTS ==

export function onQuestionDetected(
  handler: (event: QuestionDetectedEvent) => void
): Promise<UnlistenFn> {
  return listenSpeech("question_detected", handler);
}

// == AUDIO EVENTS ==

export function onAudioLevel(
  handler: (event: AudioLevelEvent) => void
): Promise<UnlistenFn> {
  return listen<AudioLevelEvent>("audio_level", (e) => handler(e.payload));
}

export function onAudioDeviceChange(
  handler: () => void
): Promise<UnlistenFn> {
  return listen("audio_device_change", () => handler());
}

// == MEETING EVENTS ==

export function onMeetingStarted(
  handler: (meetingId: string) => void
): Promise<UnlistenFn> {
  return listen<string>("meeting_started", (e) => handler(e.payload));
}

export function onMeetingEnded(
  handler: (meetingId: string) => void
): Promise<UnlistenFn> {
  return listen<string>("meeting_ended", (e) => handler(e.payload));
}

/** The list and the open meeting share title changes, including manual renames. */
export function emitMeetingTitleChanged(event: MeetingTitleChangedEvent): Promise<void> {
  return emit("meeting_title_changed", event);
}

export function onMeetingTitleChanged(
  handler: (event: MeetingTitleChangedEvent) => void
): Promise<UnlistenFn> {
  return listen<MeetingTitleChangedEvent>("meeting_title_changed", (e) => handler(e.payload));
}

/** A meeting's list of transcript versions changed (a new one was made, or speakers were merged in every version). */
export function onTranscriptVersionsChanged(handler: (event: { meeting_id?: string }) => void): Promise<UnlistenFn> {
  return listen<{ meeting_id?: string }>("transcript_versions_changed", (e) => handler(e.payload ?? {}));
}

/**
 * A meeting's speakers changed behind the screen's back: speaker memory named or suggested a person after
 * the meeting, a person was renamed, merged or forgotten. `meeting_id` is empty when no single meeting is meant.
 */
export function onMeetingSpeakersUpdated(
  handler: (event: { meeting_id?: string }) => void
): Promise<UnlistenFn> {
  return listen<{ meeting_id?: string }>("meeting_speakers_updated", (e) => handler(e.payload ?? {}));
}

/** People were renamed, merged or forgotten (speaker memory). */
export function onPeopleChanged(handler: () => void): Promise<UnlistenFn> {
  return listen("people_changed", () => handler());
}

// == MODEL DOWNLOAD EVENTS ==

export function onModelDownloadProgress(
  handler: (event: ModelDownloadProgress) => void
): Promise<UnlistenFn> {
  return listen<ModelDownloadProgress>("model_download_progress", (e) =>
    handler(e.payload)
  );
}

// == RAG EVENTS ==

export function onRagIndexProgress(
  handler: (event: RagIndexProgressEvent) => void
): Promise<UnlistenFn> {
  return listen<RagIndexProgressEvent>("rag_index_progress", (e) =>
    handler(e.payload)
  );
}

export function onOllamaPullProgress(
  handler: (event: OllamaPullProgressEvent) => void
): Promise<UnlistenFn> {
  return listen<OllamaPullProgressEvent>("ollama_pull_progress", (e) =>
    handler(e.payload)
  );
}

export function onTranscriptIndexed(
  handler: (event: TranscriptIndexedEvent) => void
): Promise<UnlistenFn> {
  return listen<TranscriptIndexedEvent>("transcript_indexed", (e) =>
    handler(e.payload)
  );
}

// == STT STATUS EVENTS ==

export interface STTConnectionStatusEvent {
  provider: string;
  party: string;
  status: string; // "connecting", "connected", "error", "disconnected", "reconnecting", "paused" (muted)
  message?: string;
  /** The code of `message` in the "backend" catalog and its values (see backendMessage.ts), when NexQ worded it. */
  code?: string;
  params?: Record<string, unknown>;
}

export interface STTDebugEvent {
  level: string; // "info", "warn", "error"
  source: string;
  message: string;
  timestamp_ms: number;
  /** When set, the frontend updates the last entry with this key in-place. */
  replace_key?: string;
}

export function onSTTConnectionStatus(
  handler: (event: STTConnectionStatusEvent) => void
): Promise<UnlistenFn> {
  return listen<STTConnectionStatusEvent>("stt_connection_status", (e) =>
    handler(e.payload)
  );
}

/** A stream started without the person's vocabulary because Deepgram refused it. */
export function onSTTVocabularyDropped(handler: (e: { provider: string; party: string }) => void): Promise<UnlistenFn> {
  return listen<{ provider: string; party: string }>("stt_vocabulary_dropped", (e) => handler(e.payload));
}

export function onSTTDebug(
  handler: (event: STTDebugEvent) => void
): Promise<UnlistenFn> {
  return listen<STTDebugEvent>("stt_debug", (e) => handler(e.payload));
}

// == TOPIC DETECTION EVENTS ==

export function onTopicDetected(
  handler: (payload: import("./types").TopicSection) => void
): Promise<UnlistenFn> {
  return listen<import("./types").TopicSection>("topic_detected", (event) =>
    handler(event.payload)
  );
}

export function onTopicRemoved(
  handler: (payload: { meeting_id?: string; id: string }) => void
): Promise<UnlistenFn> {
  return listen<{ meeting_id?: string; id: string }>("topic_removed", (event) =>
    handler(event.payload)
  );
}

// == SPEAKER DETECTION EVENTS ==

export interface SpeakerDetectedEvent {
  speaker_id: string;
  meeting_id: string;
}

export function onSpeakerDetected(
  handler: (payload: SpeakerDetectedEvent) => void
): Promise<UnlistenFn> {
  return listen<SpeakerDetectedEvent>("speaker_detected", (event) =>
    handler(event.payload)
  );
}

/**
 * Speaker memory matched a live speaker with a person (`high`: name it, `mid`: "John?") or ended the match
 * (`none`). Only a meeting that is running sends it, and only with "Recognize people I've named" on.
 */
export function onSpeakerPersonMatched(
  handler: (payload: SpeakerPersonMatchedEvent) => void
): Promise<UnlistenFn> {
  return listen<SpeakerPersonMatchedEvent>("speaker_person_matched", (event) =>
    handler(event.payload)
  );
}

// == RECORDING EVENTS ==

export interface RecordingReadyEvent {
  meeting_id: string;
  recording_path: string;
  recording_size: number;
  waveform_path: string;
  recording_layout?: RecordingLayout;
}

export function onRecordingReady(
  handler: (event: RecordingReadyEvent) => void
): Promise<UnlistenFn> {
  return listen<RecordingReadyEvent>("recording_ready", (e) => handler(e.payload));
}

export function onRecordingError(
  handler: (event: string) => void
): Promise<UnlistenFn> {
  return listen<string>("recording_error", (e) => handler(e.payload));
}

// == Events: Translation ==

export function onTranslationResult(handler: (result: TranslationResult) => void): Promise<UnlistenFn> {
  return listen<TranslationResult>("translation_result", (e) => handler(e.payload));
}

/** The `translation_error` event: `error` and `message` are the English text, `code` and `params` say it in the user's language (see backendMessage.ts). */
export interface TranslationErrorEvent {
  segment_id?: string;
  error: string;
  message?: string;
  code?: string;
  params?: Record<string, unknown>;
}

export function onTranslationError(handler: (error: TranslationErrorEvent) => void): Promise<UnlistenFn> {
  return listen<TranslationErrorEvent>("translation_error", (e) => handler(e.payload));
}

export function onBatchTranslationProgress(handler: (progress: BatchTranslationProgress) => void): Promise<UnlistenFn> {
  return listen<BatchTranslationProgress>("batch_translation_progress", (e) => handler(e.payload));
}

// == UPDATER EVENTS ==

export function onUpdateDownloadProgress(
  handler: (event: UpdateDownloadProgress) => void
): Promise<UnlistenFn> {
  return listen<UpdateDownloadProgress>("update_download_progress", (e) =>
    handler(e.payload)
  );
}

export function onUpdateDownloaded(
  handler: (info: UpdateInfo) => void
): Promise<UnlistenFn> {
  return listen<UpdateInfo>("update_downloaded", (e) => handler(e.payload));
}

export function onUpdateDownloadFailed(
  handler: (event: UpdateDownloadFailed) => void
): Promise<UnlistenFn> {
  return listen<UpdateDownloadFailed>("update_download_failed", (e) =>
    handler(e.payload)
  );
}

/** Frontend-to-frontend: keep updater preferences in sync across windows. */
export function emitUpdaterPrefsChanged(prefs: UpdaterPrefsChangedEvent): Promise<void> {
  return emit("updater_prefs_changed", prefs);
}

export function onUpdaterPrefsChanged(
  handler: (prefs: UpdaterPrefsChangedEvent) => void
): Promise<UnlistenFn> {
  return listen<UpdaterPrefsChangedEvent>("updater_prefs_changed", (e) =>
    handler(e.payload)
  );
}

// == JOBS ==

/** A job started, moved on, finished or was removed (every window hears it). */
export function onJobProgress(handler: (job: JobView) => void): Promise<UnlistenFn> {
  return listen<JobView>("job_progress", (e) => handler(e.payload));
}

/** "Find speakers" ended with a result for a meeting (every window hears it). */
export function onSpeakersFound(handler: (found: SpeakersFound) => void): Promise<UnlistenFn> {
  return listen<SpeakersFound>("speakers_found", (e) => handler(e.payload));
}

// == MEETING WINDOW SYNC ==

export function onWindowMeetingEnded(
  handler: (event: WindowMeetingEndedEvent) => void
): Promise<UnlistenFn> {
  return listen<WindowMeetingEndedEvent>("nexq:meeting_ended", (e) => handler(e.payload));
}

/** A window gave transcript lines to another person (or took it back): the other window keeps its own transcript and saves it. */
export function emitLineSpeakerChanged(event: LineSpeakerChangedEvent): Promise<void> {
  return emit("nexq:line_speaker_changed", event);
}

export function onLineSpeakerChanged(
  handler: (event: LineSpeakerChangedEvent) => void
): Promise<UnlistenFn> {
  return listen<LineSpeakerChangedEvent>("nexq:line_speaker_changed", (e) => handler(e.payload));
}

/** Overlay -> launcher: the overlay has the meeting and will persist its data. */
export function emitOverlayMeetingReady(meetingId: string): Promise<void> {
  const payload: OverlayMeetingReadyEvent = { meetingId };
  return emit("nexq:overlay_meeting_ready", payload);
}

export function onOverlayMeetingReady(
  handler: (event: OverlayMeetingReadyEvent) => void
): Promise<UnlistenFn> {
  return listen<OverlayMeetingReadyEvent>("nexq:overlay_meeting_ready", (e) =>
    handler(e.payload)
  );
}

/** Ask every window to end the meeting (same path as the tray's Stop). */
export function emitStopMeeting(): Promise<void> {
  return emit("tray_stop_meeting");
}

// == CLAUDE CLI EVENTS ==

/** A Claude session changed state (starting / ready / busy / error / closed). */
export function onAgentSessionStatus(
  handler: (status: AgentSessionStatus) => void
): Promise<UnlistenFn> {
  return listen<AgentSessionStatus>("agent_session_status", (e) => handler(e.payload));
}

/** Claude became unavailable; requests now go to the fallback provider (once per outage). */
export function onAgentFallback(
  handler: (event: AgentFallbackEvent) => void
): Promise<UnlistenFn> {
  return listen<AgentFallbackEvent>("agent_fallback", (e) => handler(e.payload));
}

// Tray events are handled via raw listen() calls in App.tsx

/**
 * What `capture_warning` carries: plain text a window made itself (already in the UI language), or a
 * message of the backend (`code`, `params` and the English text). `backendTextNow` shows either.
 */
export type CaptureWarning = string | { message: string; code?: string; params?: Record<string, unknown> };

/** Audio capture started without a side, or with a stand-in device: tell the user. */
export function onCaptureWarning(handler: (warning: CaptureWarning) => void): Promise<UnlistenFn> {
  return listen<CaptureWarning>("capture_warning", (e) => handler(e.payload));
}

/**
 * What the background check of the AI found, for every window: the launcher runs it, the overlay is the
 * window on screen. `ready` clears an earlier notice, `slow` is a local model still loading, `failed`
 * carries the AI's own error (`reason`, already in the UI language).
 */
export interface MeetingAiCheckEvent {
  meetingId: string;
  status: "ready" | "slow" | "failed";
  reason?: string;
}

export function emitMeetingAiCheck(event: MeetingAiCheckEvent): Promise<void> {
  return emit("nexq:meeting_ai_check", event);
}

export function onMeetingAiCheck(handler: (event: MeetingAiCheckEvent) => void): Promise<UnlistenFn> {
  return listen<MeetingAiCheckEvent>("nexq:meeting_ai_check", (e) => handler(e.payload));
}

/** The app "Them" listens to is quiet or closed, or everything is captured again. */
export function onThemSourceStatus(handler: (status: ThemSourceStatus) => void): Promise<UnlistenFn> {
  return listen<ThemSourceStatus>("them_source_status", (e) => handler(e.payload));
}

/** A capture side is reconnecting its device, got it back, or gave up. */
export function onAudioCaptureStatus(handler: (status: AudioCaptureStatus) => void): Promise<UnlistenFn> {
  return listen<AudioCaptureStatus>("audio_capture_status", (e) => handler(e.payload));
}

/** Every capture side has stopped (End, or a device change restarting capture): drop what was shown about reconnecting. */
export function onAudioCaptureStopped(handler: () => void): Promise<UnlistenFn> {
  return listen("audio_capture_stopped", () => handler());
}

/** The calendars were read, added or removed: the status and the next event may have changed. */
export function onCalendarUpdated(handler: () => void): Promise<UnlistenFn> {
  return listen("calendar_updated", () => handler());
}

/** Another app started a call (the meeting prompt shows it). */
export function onMeetingDetected(handler: (info: MeetingPromptInfo) => void): Promise<UnlistenFn> {
  return listen<MeetingPromptInfo>("meeting_detected", (e) => handler(e.payload));
}

/** The detected call ended. */
export function onDetectedMeetingEnded(handler: () => void): Promise<UnlistenFn> {
  return listen("detected_meeting_ended", () => handler());
}

/** An app set to "Start automatically" started a call: the launcher starts the meeting. */
export function onMeetingAutostart(handler: (info: MeetingPromptInfo) => void): Promise<UnlistenFn> {
  return listen<MeetingPromptInfo>("meeting_autostart", (e) => handler(e.payload));
}

/** The pill of the meeting-prompt window changed ("Meeting started", "Call ended" with its countdown). */
export function onMeetingIsland(handler: (pill: IslandPill) => void): Promise<UnlistenFn> {
  return listen<IslandPill | null>("meeting_island", (e) => {
    if (e.payload) handler(e.payload);
  });
}

/** What the voice note window shows (`voice_note::Status`). */
export function onVoiceNoteStatus(handler: (status: VoiceNoteStatus) => void): Promise<UnlistenFn> {
  return listen<VoiceNoteStatus>("voice_note_status", (e) => handler(e.payload));
}

/** The loudness of the voice note being recorded, 0..1, about 30 times a second. */
export function onVoiceNoteLevel(handler: (level: number) => void): Promise<UnlistenFn> {
  return listen<number>("voice_note_level", (e) => handler(e.payload));
}

/** The pill is over (the call came back, Keep going, End now): the window closes. */
export function onMeetingIslandClosed(handler: () => void): Promise<UnlistenFn> {
  return listen("meeting_island_closed", () => handler());
}

/** Prompt -> launcher: start a NexQ meeting for the detected call. */
export interface StartDetectedMeetingEvent {
  title: string;
  scenario: AIScenario;
  /** The workspace to file it in; omitted = the default workspace. */
  workspace_id?: string;
  /** The call it starts from: the meeting then ends with it (when the setting is on). */
  detected?: DetectedMeeting;
}

/** Pill -> launcher: Undo, end the meeting just started and delete it. */
export interface UndoDetectedMeetingEvent {
  meetingId: string;
}

export function emitUndoDetectedMeeting(payload: UndoDetectedMeetingEvent): Promise<void> {
  return emit("nexq:undo_detected_meeting", payload);
}

export function onUndoDetectedMeeting(handler: (e: UndoDetectedMeetingEvent) => void): Promise<UnlistenFn> {
  return listen<UndoDetectedMeetingEvent>("nexq:undo_detected_meeting", (e) => handler(e.payload));
}

/** Pill -> launcher: Open, bring the meeting window forward. */
export function emitOpenDetectedMeeting(): Promise<void> {
  return emit("nexq:open_detected_meeting");
}

export function onOpenDetectedMeeting(handler: () => void): Promise<UnlistenFn> {
  return listen("nexq:open_detected_meeting", () => handler());
}

export function emitStartDetectedMeeting(payload: StartDetectedMeetingEvent): Promise<void> {
  return emit("nexq:start_detected_meeting", payload);
}

export function onStartDetectedMeeting(handler: (e: StartDetectedMeetingEvent) => void): Promise<UnlistenFn> {
  return listen<StartDetectedMeetingEvent>("nexq:start_detected_meeting", (e) => handler(e.payload));
}

/** Stealth mode was switched from the tray (the backend already applied it). */
export function onStealthModeChanged(handler: (enabled: boolean) => void): Promise<UnlistenFn> {
  return listen<boolean>("stealth_mode_changed", (e) => handler(e.payload));
}

/** Window -> window: this window showed the pending `agent_fallback` notice. */
export function emitAgentFallbackShown(): Promise<void> {
  return emit("nexq:agent_fallback_shown");
}

export function onAgentFallbackShown(handler: () => void): Promise<UnlistenFn> {
  return listen("nexq:agent_fallback_shown", () => handler());
}

// == WORKSPACE EVENTS (spec section 9) ==

export function onWorkspacesChanged(handler: (e: WorkspacesChangedEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspacesChangedEvent>("workspaces_changed", (e) => handler(e.payload ?? {}));
}
export function onDbIntegrityProblem(handler: (e: DbIntegrityFinding) => void): Promise<UnlistenFn> {
  return listen<DbIntegrityFinding>("db_integrity_problem", (e) => handler(e.payload));
}
/** A retention run removed something (the one quiet notice). */
export function onRetentionRunComplete(handler: (e: RetentionTotals) => void): Promise<UnlistenFn> {
  return listen<RetentionTotals>("retention_run_complete", (e) => handler(e.payload));
}
export function onWorkspaceIndexProgress(handler: (e: WorkspaceIndexProgressEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceIndexProgressEvent>("workspace_index_progress", (e) => handler(e.payload));
}

export function onWorkspaceChatStart(handler: (e: WorkspaceChatStartEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatStartEvent>("workspace_chat_start", (e) => handler(e.payload));
}
export function onWorkspaceChatToken(handler: (e: WorkspaceChatTokenEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatTokenEvent>("workspace_chat_token", (e) => handler(e.payload));
}
export function onWorkspaceChatActivity(handler: (e: WorkspaceChatActivityEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatActivityEvent>("workspace_chat_activity", (e) => handler({ ...e.payload, activity: localizedActivity(e.payload.activity) }));
}
export function onWorkspaceChatContext(handler: (e: WorkspaceChatContextEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatContextEvent>("workspace_chat_context", (e) => handler(e.payload));
}
export function onWorkspaceChatStep(handler: (e: WorkspaceChatStepEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatStepEvent>("workspace_chat_step", (e) => handler(e.payload));
}
export function onWorkspaceChatEnd(handler: (e: WorkspaceChatEndEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatEndEvent>("workspace_chat_end", (e) => handler(e.payload));
}
export function onWorkspaceChatError(handler: (e: WorkspaceChatErrorEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatErrorEvent>("workspace_chat_error", (e) => handler(e.payload));
}
/** A tool that is not read-only asks for a click (answer with `answerWorkspaceApproval`). */
export function onWorkspaceChatApproval(handler: (e: WorkspaceChatApprovalEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatApprovalEvent>("workspace_chat_approval", (e) => handler(e.payload));
}
/** A tool was refused without asking (nothing to click). */
export function onWorkspaceChatApprovalRefused(handler: (e: WorkspaceChatApprovalRefusedEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatApprovalRefusedEvent>("workspace_chat_approval_refused", (e) => handler(e.payload));
}
/** The approval question ended without a click here (answered elsewhere, timeout, cancelled). */
export function onWorkspaceChatApprovalClosed(handler: (e: WorkspaceChatApprovalClosedEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceChatApprovalClosedEvent>("workspace_chat_approval_closed", (e) => handler(e.payload));
}

export function onNotetakerState(handler: (e: NotetakerState) => void): Promise<UnlistenFn> {
  return listen<NotetakerState>("notetaker_state", (e) => handler(e.payload));
}
export function onNotetakerDoc(handler: (e: NotetakerDocEvent) => void): Promise<UnlistenFn> {
  return listen<NotetakerDocEvent>("notetaker_doc", (e) => handler(e.payload));
}
export function onBriefState(handler: (e: BriefState) => void): Promise<UnlistenFn> {
  return listen<BriefState>("brief_state", (e) => handler(e.payload));
}
/** `workspace_material_unavailable`: a file or tool could not be used for this meeting. */
export interface WorkspaceMaterialUnavailableEvent {
  meeting_id: string | null;
  message: string;
  /** The code and values of `message`: `backendTextNow(event)` says it in the user's language. */
  code?: string;
  params?: Record<string, unknown>;
}
export function onWorkspaceMaterialUnavailable(handler: (e: WorkspaceMaterialUnavailableEvent) => void): Promise<UnlistenFn> {
  return listen<WorkspaceMaterialUnavailableEvent>("workspace_material_unavailable", (e) => handler(e.payload));
}
export function onNotetakerSettingsChanged(handler: (e: NotetakerSettings) => void): Promise<UnlistenFn> {
  return listen<NotetakerSettings>("notetaker_settings_changed", (e) => handler(e.payload));
}
export function onBriefSettingsChanged(handler: (e: BriefSettings) => void): Promise<UnlistenFn> {
  return listen<BriefSettings>("brief_settings_changed", (e) => handler(e.payload));
}
/** `automatic_model_updated`: a provider's model list landed, so "Automatic" may name a different model. */
export function onAutomaticModelUpdated(handler: (e: { provider: string }) => void): Promise<UnlistenFn> {
  return listen<{ provider: string }>("automatic_model_updated", (e) => handler(e.payload));
}
export function onBriefSheet(handler: (e: BriefSheetEvent) => void): Promise<UnlistenFn> {
  return listen<BriefSheetEvent>("brief_sheet", (e) => handler(e.payload));
}
export function onMemorySettingsChanged(handler: (e: MemorySettings) => void): Promise<UnlistenFn> {
  return listen<MemorySettings>("memory_settings_changed", (e) => handler(e.payload));
}
export function onMemoryChanged(handler: (e: MemoryChangedEvent) => void): Promise<UnlistenFn> {
  return listen<MemoryChangedEvent>("memory_changed", (e) => handler(e.payload));
}

/** In-window DOM event the `N` key raises: "update notes now" (the notes panel listens). */
export { NOTES_UPDATE_EVENT };
export function onNotesUpdateRequested(handler: () => void): () => void {
  window.addEventListener(NOTES_UPDATE_EVENT, handler);
  return () => window.removeEventListener(NOTES_UPDATE_EVENT, handler);
}
