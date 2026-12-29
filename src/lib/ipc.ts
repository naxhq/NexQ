// ============================================================================
// NexQ IPC — Typed invoke() wrappers for all Tauri commands
// Each sub-PRD fills its section. Stubs return placeholder data.
// ============================================================================

import { invoke } from "./invoke";
import { codedText } from "./sourcesText";
import type {
  AutomaticModel, BriefHistoryOnly, BriefSettings, BriefSheet, BriefState, NotetakerState, ChatCapabilities, DbIntegrityFinding, DbProblem, RetryOpenResult, ItemPref, ChatItemPrefValue, ChatMeetingPref, DeleteWorkspaceMode, ContextReport, ContextBudget, ContextDepth, IndexStatus, LibraryItem, MeetingScope, NoteText,
  MemoryAutoRun, MemoryItem, MemorySettings, NoteDoc, NoteEdit, NotetakerSettings, PointProgress, PointSaid,
  TalkingPoint, TalkingPointPatch, WorkspaceChat, WorkspaceChatPatch, WorkspaceDetail, WorkspaceInput, WorkspaceItemKind, CloneWorkspaceInput, CloneSelection, WorkspaceContents,
  WorkspaceMeetingPage, WorkspaceMessage, WorkspacePatch, WorkspaceSummary, ExportFolderInfo, VocabularyUsage, KeytermMove, RetentionConfig, RetentionTotals,
  ImportProviderOption, JobView, MediaInfo, StartImportRequest,
  TranscriptVersion, TranscriptVersionLine, TranscriptLineEdit, TranscriptEditStatus, RetranscribeInfo, StartRetranscribeRequest, SpeakersInfo,
  StatsReport, StatsLine, StatsPeriod,
} from "./types";
import type {
  McpAppId, McpChange, McpStatus,
  StoreRecovery,
  DetectedMeeting,
  IslandPill,
  VoiceNoteEngine,
  ImportProviderChoice,
  VoiceNoteRetry,
  VoiceNoteStatus,
  VoiceNoteTarget,
  MeetingDetectionConfig,
  MeetingDetectionSupport,
  ProxyConfig,
  ProxyTestResult,
  AudioApp,
  PerAppSupport,
  ThemAudioSource,
  ThemSourceStatus,
  MeetingPromptInfo,
  CalendarStatus,
  NextCalendarEvent,
  StealthSupport,
  PortalShortcuts,
  WantedShortcut,
  SpeakerModelStatus,
  PersonChoice,
  PersonInfo,
  PersonMeeting,
  PersonResolution,
  RecognizeApplied,
  RecognizeReview,
  ReviewDecision,
  RenameOutcome,
  SpeakerPeople,
  LogInfo,
  AllActionConfigs,
  AudioDeviceList,
  AudioSessionInfo,
  ContextResource,
  DeepgramConfig,
  GenerateAssistOptions,
  GroqConfig,
  IpolicyStatus,
  LocalSTTEngineInfo,
  ImportedModel,
  SpeedCheckResult,
  Meeting,
  MeetingSummary,
  ModelInfo,
  OpenRouterModel,
  OllamaEmbeddingStatus,
  PartyAudioConfig,
  RagConfig,
  RagIndexStatus,
  RagSearchResult,
  RecordingInfo,
  TokenBudget,
  TranslationResult,
  TranslationLanguage,
  TranslationConnectionStatus,
  OpusMtModelStatus,
  TrayState,
  UpdateInfo,
  AgentSessionStatus,
  ClaudeCliConfig,
  ClaudeCliStatus,
  ClaudeModelInfo,
  CliAgentKind,
  CliAgentStatus,
  MeetingChatMessage,
  ClaudeCodeMcpServer,
  McpServer,
  McpServerForm,
  NotesFolderInfo,
  PersonalSourcesConfig, SourcesRepairResult,
  SourceToggles,
  AssistSources,
} from "./types";

// == IPC: Audio (Sub-PRD 3) ==

export async function listAudioDevices(): Promise<AudioDeviceList> {
  const result = await invoke<string>("list_audio_devices");
  return JSON.parse(result);
}

export async function startCapture(
  micDeviceId: string,
  systemDeviceId: string
): Promise<void> {
  return invoke("start_capture", {
    micDeviceId,
    systemDeviceId,
  });
}

/** Consumes one pending Start Meeting click from the tray. */
export async function takeTrayStart(): Promise<boolean> {
  return invoke("take_tray_start");
}

/** `keepRecording`: a device change mid-meeting; the recording continues after the restart. */
export async function stopCapture(keepRecording = false): Promise<void> {
  return invoke("stop_capture", { keepRecording });
}

export async function getAudioLevel(): Promise<string> {
  return invoke("get_audio_level");
}

export async function testAudioDevice(deviceId: string): Promise<boolean> {
  return invoke("test_audio_device", { deviceId });
}

/** Check the selected AI in the background when a meeting starts (also loads a local model). `skipped`: no AI set up. */
export async function checkMeetingAi(): Promise<"ready" | "skipped"> {
  return invoke("check_meeting_ai");
}

export async function startAudioTest(
  deviceId: string,
  isInput: boolean
): Promise<void> {
  return invoke("start_audio_test", { deviceId, isInput });
}

export async function stopAudioTest(): Promise<boolean> {
  return invoke("stop_audio_test");
}

export async function ensureIpolicyOverride(): Promise<IpolicyStatus> {
  const result = await invoke<string>("ensure_ipolicy_override");
  return JSON.parse(result);
}

/** Peak level (0–1) for one audio endpoint, from IAudioMeterInformation. */
export interface DevicePeakLevel {
  device_id: string;
  level: number;
}

/**
 * Return peak audio levels for ALL active audio endpoints simultaneously.
 * Uses Win32 IAudioMeterInformation — no capture streams opened.
 * Typically completes in 1–3 ms regardless of device count.
 */
export async function getAudioPeakLevels(): Promise<DevicePeakLevel[]> {
  return invoke("get_audio_peak_levels");
}

export async function setRecordingEnabled(enabled: boolean): Promise<void> {
  return invoke("set_recording_enabled", { enabled });
}

/** Start the Live Monitor background thread (pushes `device_levels` events at ~60 fps). */
export async function startDeviceMonitor(): Promise<void> {
  return invoke("start_device_monitor");
}

/** Stop the Live Monitor background thread. */
export async function stopDeviceMonitor(): Promise<void> {
  return invoke("stop_device_monitor");
}

export async function getAudioSessions(): Promise<AudioSessionInfo[]> {
  const result = await invoke<string>("get_audio_sessions");
  return JSON.parse(result);
}

export async function startCapturePerParty(
  youConfig: PartyAudioConfig,
  themConfig: PartyAudioConfig,
  options: { skipYouStt?: boolean } = {}
): Promise<void> {
  return invoke("start_capture_per_party", {
    youConfig: JSON.stringify(youConfig),
    themConfig: JSON.stringify(themConfig),
    skipYouStt: options.skipYouStt ?? false,
  });
}

/**
 * Change one side's transcription language by restarting only that side's speech-to-text;
 * the other side, the audio and the recording keep running. `config` is the side's whole
 * config with the new language. Resolves true when it was done, false when the caller has
 * to do a full `startCapturePerParty` (no capture, no Rust provider on that side).
 * Rejects with the Auto-detect refusal when the side can't detect the language.
 */
export async function setPartyLanguage(
  party: "you" | "them",
  config: PartyAudioConfig,
  options: { skipYouStt?: boolean } = {}
): Promise<boolean> {
  return invoke<boolean>("set_party_language", {
    party,
    config: JSON.stringify(config),
    skipYouStt: options.skipYouStt ?? false,
  });
}

/** Whether this PC can capture one app instead of all system audio (Windows 11), and why not. */
export async function getPerAppSupport(): Promise<PerAppSupport> {
  return invoke("get_per_app_support");
}

/** Running call apps and apps playing audio now, with icons (NexQ left out). */
export async function listAudioApps(): Promise<AudioApp[]> {
  return invoke("list_audio_apps");
}

/**
 * Choose what "Them" listens to. `meetingOnly`: for the running meeting only
 * (the overlay's switcher); otherwise it is the saved setting. While a meeting
 * runs only "Them"'s capture is replaced: transcription and recording go on.
 */
export async function setThemAudioSource(source: ThemAudioSource, meetingOnly = false): Promise<void> {
  return invoke("set_them_audio_source", { source, meetingOnly });
}

/** Push the saved source at load; leaves a choice made for the running meeting alone. */
export async function syncThemAudioSource(source: ThemAudioSource): Promise<void> {
  return invoke("sync_them_audio_source", { source });
}

/** The latest status of "Them"'s source, for a window that opened after it was sent. */
export async function getThemSourceStatus(): Promise<ThemSourceStatus | null> {
  return invoke("get_them_source_status");
}

/** Mute or unmute a specific audio source's STT feed. Audio levels + recording continue. */
export async function setSourceMuted(source: "you" | "them", muted: boolean): Promise<void> {
  return invoke("set_source_muted", { source, muted });
}

/** Echo cancellation for "You" (the speakers' sound removed from the mic). */
export async function setEchoCancellation(enabled: boolean): Promise<void> {
  return invoke("set_echo_cancellation", { enabled });
}

/** "Tell speakers apart on this PC": read by the backend when a meeting starts. */
export async function setLocalDiarization(enabled: boolean): Promise<void> {
  return invoke("set_local_diarization", { enabled });
}

// == Speaker memory ("Recognize people I've named") ==
// Voice signatures never cross this boundary: the screens get names, colors, counts and match scores.

/** Turns speaker memory on or off for meetings from now on. Off keeps what is remembered. */
export async function setSpeakerMemory(enabled: boolean): Promise<void> {
  return invoke("set_speaker_memory", { enabled });
}

export async function listPeople(): Promise<PersonInfo[]> {
  return invoke<PersonInfo[]>("list_people");
}

export async function listPersonMeetings(personId: string): Promise<PersonMeeting[]> {
  return invoke<PersonMeeting[]>("list_person_meetings", { personId });
}

export async function renamePerson(personId: string, name: string): Promise<boolean> {
  return invoke<boolean>("rename_person", { personId, name });
}

/** Moves everything of `from` (voice signatures, meetings) into `into` and removes `from`. */
export async function mergePeople(from: string, into: string): Promise<boolean> {
  return invoke<boolean>("merge_people", { from, into });
}

/** Removes a person and their voice signatures; the names already in meetings stay. */
export async function forgetPerson(personId: string): Promise<boolean> {
  return invoke<boolean>("forget_person", { personId });
}

/** Takes back what saving the "Who spoke in this meeting?" review did (`undoId` comes from `applyRecognizeReview`). `false`: nothing was left to take back. */
export async function undoRecognizePeople(meetingId: string, undoId: string): Promise<boolean> {
  return invoke<boolean>("undo_recognize_people", { meetingId, undoId });
}

/** What the review "Who spoke in this meeting?" shows for a meeting after a "Recognize people" run (read from the database, no audio). */
export async function getRecognizeReview(meetingId: string): Promise<RecognizeReview> {
  return invoke<RecognizeReview>("get_recognize_review", { meetingId });
}

/** Saves the review: one decision per speaker that changes (the rest are left out or `skip`). Returns what it did and the id for Undo. */
export async function applyRecognizeReview(meetingId: string, decisions: ReviewDecision[]): Promise<RecognizeApplied> {
  return invoke<RecognizeApplied>("apply_recognize_review", { meetingId, decisions });
}

export async function forgetEveryone(): Promise<void> {
  return invoke("forget_everyone");
}

export async function getMeetingPeople(meetingId: string): Promise<SpeakerPeople[]> {
  return invoke<SpeakerPeople[]>("get_meeting_people", { meetingId });
}

/** What renaming a speaker would do with people: who else has that name, and whether it links by itself. */
export async function resolvePersonForName(meetingId: string, speakerId: string, name: string): Promise<PersonResolution> {
  return invoke<PersonResolution>("resolve_person_for_name", { meetingId, speakerId, name });
}

/** Renames a speaker and teaches speaker memory the way the person chose. */
export async function renameSpeakerAs(meetingId: string, speakerId: string, newName: string, choice: PersonChoice): Promise<RenameOutcome> {
  return invoke<RenameOutcome>("rename_speaker_as", { meetingId, speakerId, newName, choice });
}

/**
 * Tells the backend which live lines the user gave to a person by hand (`byHand` true), or took back
 * (false), so the after-meeting voice pass leaves them as the user set them. Segment ids.
 */
export async function setLinesByHand(ids: string[], byHand: boolean): Promise<void> {
  return invoke("set_lines_by_hand", { ids, byHand });
}

/**
 * Tells the backend all lines of the person tagged `fromTag` now belong to the person tagged `intoTag`
 * ("S2", "X1"), including what they say later; `null` takes that back. Only the window where the user acted calls it.
 */
export async function setSpeakerJoined(fromTag: string, intoTag: string | null): Promise<void> {
  return invoke("set_speaker_joined", { fromTag, intoTag });
}

/**
 * Waits for the after-meeting speaker pass of a meeting (a few seconds at most, at once when there is
 * nothing to do). `true` when saved speakers or lines changed, so a screen showing the meeting reloads it.
 */
export async function finishMeetingSpeakers(meetingId: string): Promise<boolean> {
  return invoke<boolean>("finish_meeting_speakers", { meetingId });
}

/** The user typed a name for a live speaker (`them:S2`, `speaker_1`): no match touches it from now on. */
export async function liveSpeakerNamed(speakerId: string, name: string): Promise<void> {
  return invoke("live_speaker_named", { speakerId, name });
}

/** "John?" accepted on a live speaker. The person is linked, and the voice taught, when the meeting is saved. */
export async function liveSpeakerConfirm(speakerId: string, personId: string): Promise<void> {
  return invoke("live_speaker_confirm", { speakerId, personId });
}

/** "John?" rejected on a live speaker: it is not offered again for this voice. */
export async function liveSpeakerReject(speakerId: string, personId: string): Promise<void> {
  return invoke("live_speaker_reject", { speakerId, personId });
}

/** The speaker model "Tell speakers apart on this PC" uses, and whether it is on this PC. */
export async function getSpeakerModelStatus(): Promise<SpeakerModelStatus> {
  return invoke<SpeakerModelStatus>("get_speaker_model_status");
}

/** Get current mute status for both sources. */
export async function getMuteStatus(): Promise<{ you: boolean; them: boolean }> {
  const result = await invoke<string>("get_mute_status");
  return JSON.parse(result);
}

// == IPC: STT (Sub-PRD 4) ==

export async function setSTTProvider(provider: string): Promise<void> {
  return invoke("set_stt_provider", { provider });
}

export async function setSTTLanguage(language: string): Promise<void> {
  return invoke("set_stt_language", { language });
}

export async function testSTTConnection(provider: string): Promise<boolean> {
  return invoke("test_stt_connection", { provider });
}

/** Test Google service account credentials before saving them. */
export async function testGoogleLiveConnection(credentials: string): Promise<boolean> {
  return invoke("test_google_live_connection", { credentials });
}

/** Test Azure MAI Streaming credentials before saving them to the credential store. */
export async function testAzureMaiConnection(key: string, region: string): Promise<boolean> {
  return invoke("test_azure_mai_connection", { key, region });
}

export async function getAvailableSTTProviders(): Promise<string[]> {
  const result = await invoke<string>("get_available_stt_providers");
  return JSON.parse(result);
}

// == IPC: LLM (Sub-PRD 5) ==

export async function setLLMProvider(provider: string): Promise<void> {
  return invoke("set_llm_provider", { provider });
}

export async function listModels(provider: string): Promise<ModelInfo[]> {
  const result = await invoke<string>("list_models", { provider });
  return JSON.parse(result);
}

export async function setActiveModel(
  provider: string,
  modelId: string
): Promise<void> {
  return invoke("set_active_model", { provider, modelId });
}

export async function testLLMConnection(provider: string): Promise<boolean> {
  return invoke("test_llm_connection", { provider });
}

export async function getLLMProviders(): Promise<string[]> {
  const result = await invoke<string>("get_llm_providers");
  return JSON.parse(result);
}

export async function listOpenRouterModels(
  forceRefresh: boolean
): Promise<OpenRouterModel[]> {
  const result = await invoke<string>("list_openrouter_models", {
    forceRefresh,
  });
  return JSON.parse(result);
}

// == IPC: Intelligence (Sub-PRD 6) ==

export async function generateAssist(
  mode: string,
  customQuestion?: string,
  opts: GenerateAssistOptions = {}
): Promise<void> {
  const requestId = opts.requestId ?? crypto.randomUUID();

  // Universal transcript: unless the caller supplies segments (past meetings),
  // snapshot the live transcript from the frontend store (the single source of
  // truth — every STT engine feeds into it). Interim text is labeled and is
  // never promoted to a final segment in the store.
  // The backend applies the per-action transcript window setting.
  let segments = opts.transcriptSegments;
  if (!segments) {
    const { useTranscriptStore } = await import("../stores/transcriptStore");
    const { useSpeakerStore } = await import("../stores/speakerStore");
    const { assistSpeakerLabel } = await import("./speakerLabels");
    // A diarized line goes by its person's name ("Erin" / "Speaker 2").
    const { speakers } = useSpeakerStore.getState();
    const nameOf = (key: string) => speakers[key]?.display_name;
    segments = useTranscriptStore.getState().segments
      .map((s) => {
        const pending = s.pending_text?.trim();
        const text = pending || s.text;
        const interim = !s.is_final || !!pending;
        const label = assistSpeakerLabel(s, nameOf);
        // The Claude session path keys on this suffix (routing::INTERIM_SUFFIX).
        const speaker = interim ? `${label === "User" ? "You" : label} (interim)` : label;
        return { id: s.id, text, speaker, timestamp_ms: s.timestamp_ms };
      })
      .filter((s) => s.text.trim().length > 0);
  }

  // Who asked (a live Assist answer to a question the panel tracked): the name as it is now.
  // Not for picked lines: their asker is whoever said them, not the open card.
  const picked = (opts.selectedSegmentIds?.length ?? 0) > 0;
  let askedBy = opts.pastMeetingId || picked ? undefined : opts.askedBy;
  if (askedBy === undefined && !opts.pastMeetingId && !picked && mode === "Assist") {
    const { useQuestionStore } = await import("../stores/questionStore");
    const { useSpeakerStore } = await import("../stores/speakerStore");
    const { askedByForRequest } = await import("./questionAsker");
    askedBy = askedByForRequest(
      mode,
      customQuestion,
      useQuestionStore.getState().questions,
      useSpeakerStore.getState().speakers,
    );
  }

  return invoke("generate_assist", {
    mode,
    customQuestion,
    transcriptSegments: JSON.stringify(segments),
    requestId,
    ...(opts.pastMeetingId ? { pastMeetingId: opts.pastMeetingId } : {}),
    // No `sources`: an automatic answer, which never uses personal sources.
    ...(opts.sources ? { sources: opts.sources } : {}),
    // No scope (or `default`): the backend keeps the action's own window.
    ...(opts.scope && opts.scope.kind !== "default" ? { scope: opts.scope } : {}),
    ...(opts.images && opts.images.length > 0 ? { images: opts.images } : {}),
    ...(opts.selectedSegmentIds && opts.selectedSegmentIds.length > 0 ? { selectedSegmentIds: opts.selectedSegmentIds } : {}),
    ...(opts.background ? { background: true } : {}),
    ...(mode === "MeetingSummary" && opts.summaryPrompt?.trim() ? { summaryPrompt: opts.summaryPrompt } : {}),
    ...(opts.confirmPrivate ? { confirmPrivate: true } : {}),
    ...(askedBy ? { askedBy } : {}),
  });
}

/** Stops the answer being generated; with `requestId`, only if that one is still running. */
export async function cancelGeneration(requestId?: string): Promise<void> {
  return invoke("cancel_generation", requestId ? { requestId } : {});
}

export async function setAutoTrigger(enabled: boolean): Promise<void> {
  return invoke("set_auto_trigger", { enabled });
}

export async function setContextWindowSeconds(seconds: number): Promise<void> {
  return invoke("set_context_window_seconds", { seconds });
}

export async function pushTranscript(
  text: string,
  speaker: string,
  timestampMs: number,
  isFinal: boolean,
  speakerTag?: string
): Promise<void> {
  return invoke("push_transcript", { text, speaker, timestampMs, isFinal, ...(speakerTag ? { speakerTag } : {}) });
}

// == IPC: Action Configs ==

export async function updateActionConfigs(configs: AllActionConfigs): Promise<void> {
  return invoke("update_action_configs", { configsJson: JSON.stringify(configs) });
}

export async function getActionConfigs(): Promise<AllActionConfigs> {
  const result = await invoke<string>("get_action_configs");
  return JSON.parse(result);
}

// == IPC: Context (Sub-PRD 7) ==

export async function loadContextFile(
  filePath: string,
  /** The workspace the file joins with the library (omitted = it joins none on its own). */
  workspaceId?: string
): Promise<ContextResource> {
  const result = await invoke<string>("load_context_file", { filePath, ...(workspaceId ? { workspaceId } : {}) });
  return JSON.parse(result);
}

export async function removeContextFile(resourceId: string): Promise<void> {
  return invoke("remove_context_file", { resourceId });
}

export async function listContextResources(): Promise<ContextResource[]> {
  const result = await invoke<string>("list_context_resources");
  return JSON.parse(result);
}

export async function setCustomInstructions(
  instructions: string
): Promise<void> {
  return invoke("set_custom_instructions", { instructions });
}

export async function getTokenBudget(): Promise<TokenBudget> {
  const result = await invoke<string>("get_token_budget");
  return JSON.parse(result);
}

// == IPC: Credentials (Sub-PRD 1) ==

export async function storeApiKey(
  provider: string,
  key: string
): Promise<void> {
  return invoke("store_api_key", { provider, key });
}

export async function getApiKey(provider: string): Promise<string | null> {
  return invoke("get_api_key", { provider });
}

export async function deleteApiKey(provider: string): Promise<void> {
  return invoke("delete_api_key", { provider });
}

export async function hasApiKey(provider: string): Promise<boolean> {
  return invoke("has_api_key", { provider });
}

// == IPC: Meetings (Sub-PRD 1/8) ==

export async function startMeeting(
  title?: string,
  workspaceId?: string,
): Promise<Meeting> {
  const result = await invoke<string>("start_meeting", { title, ...(workspaceId ? { workspaceId } : {}) });
  return JSON.parse(result);
}

export async function endMeeting(meetingId: string): Promise<void> {
  return invoke("end_meeting", { meetingId });
}

export async function listMeetings(
  limit?: number,
  offset?: number
): Promise<MeetingSummary[]> {
  const result = await invoke<string>("list_meetings", { limit, offset });
  return JSON.parse(result);
}

export async function getMeeting(meetingId: string): Promise<Meeting> {
  const result = await invoke<string>("get_meeting", { meetingId });
  return JSON.parse(result);
}

export async function deleteMeeting(meetingId: string): Promise<void> {
  return invoke("delete_meeting", { meetingId });
}

/** What a run with these settings would remove right now (a dry run, changes nothing). */
export async function previewRetention(settings: RetentionConfig): Promise<RetentionTotals> {
  return invoke<RetentionTotals>("preview_retention", { settings });
}

/**
 * "Keep out of AI": a private meeting is never sent to any model (chats, summaries, suggestions, the brief, other AI apps).
 * Prefer `setMeetingAiPrivate` in `lib/meetingPrivacy`, which also updates the screens.
 */
export async function setMeetingAiPrivateIpc(meetingId: string, privateMeeting: boolean): Promise<void> {
  return invoke("set_meeting_ai_private", { meetingId, private: privateMeeting });
}

/** Pins a meeting ("Keep"): the retention settings never remove or trim it. */
export async function setMeetingKeep(meetingId: string, keep: boolean): Promise<void> {
  return invoke("set_meeting_keep", { meetingId, keep });
}

export async function searchMeetings(query: string): Promise<MeetingSummary[]> {
  const result = await invoke<string>("search_meetings", { query });
  return JSON.parse(result);
}

export async function appendTranscriptSegment(
  meetingId: string,
  segment: string
): Promise<void> {
  return invoke("append_transcript_segment", { meetingId, segment });
}

export async function saveMeetingAiInteractions(
  meetingId: string,
  aiInteractionsJson: string
): Promise<void> {
  return invoke("save_meeting_ai_interactions", { meetingId, aiInteractionsJson });
}

export async function renameMeeting(meetingId: string, newTitle: string): Promise<void> {
  return invoke("rename_meeting", { meetingId, newTitle });
}

/**
 * Asks the user's model for a title. `kind` says what `text` is (a "summary" or the
 * "transcript"). Stored only while the title is not one the user typed; every window
 * hears `meeting_title_changed`. Returns the new title, or null when nothing changed.
 */
export async function suggestMeetingTitle(
  meetingId: string,
  kind: "summary" | "transcript",
  text: string,
  currentTitle?: string,
): Promise<string | null> {
  return invoke("suggest_meeting_title", { meetingId, kind, text, currentTitle });
}

/** The export folder the backend keeps, and whether an old unverified one is waiting to be picked again. */
export async function getExportFolder(): Promise<ExportFolderInfo> {
  return invoke("get_export_folder");
}

/** Opens the native folder picker; the backend checks and keeps the folder. Null when cancelled. */
export async function pickExportFolder(): Promise<string | null> {
  return invoke("pick_export_folder");
}

/** Forgets the export folder: nothing is written until one is picked again. */
export async function clearExportFolder(): Promise<void> {
  return invoke("clear_export_folder");
}

/**
 * Writes an automatic export into the folder the backend keeps (chosen with pickExportFolder; Rust
 * reads it itself and refuses otherwise); a taken name gets " (2)". Returns the path.
 */
export async function writeExportFile(stem: string, extension: string, content: string): Promise<string> {
  return invoke("write_export_file", { stem, extension, content });
}

export async function updateMeetingSummary(meetingId: string, summary: string): Promise<void> {
  return invoke("update_meeting_summary", { meetingId, summary });
}

// == IPC: In-Person Meeting Mode ==

export async function saveMeetingSpeakers(meetingId: string, speakersJson: string): Promise<void> {
  return invoke("save_meeting_speakers", { meetingId, speakersJson });
}

export async function saveMeetingBookmarks(meetingId: string, bookmarksJson: string): Promise<void> {
  return invoke("save_meeting_bookmarks", { meetingId, bookmarksJson });
}

export async function addMeetingBookmark(bookmarkJson: string): Promise<void> {
  await invoke("add_meeting_bookmark", { bookmarkJson });
}

export async function updateMeetingBookmark(bookmarkId: string, note: string | null): Promise<void> {
  await invoke("update_meeting_bookmark", { bookmarkId, note });
}

export async function deleteMeetingBookmark(bookmarkId: string): Promise<void> {
  await invoke("delete_meeting_bookmark", { bookmarkId });
}

export async function saveMeetingActionItems(meetingId: string, itemsJson: string): Promise<void> {
  return invoke("save_meeting_action_items", { meetingId, itemsJson });
}

export async function updateActionItem(itemId: string, completed: boolean): Promise<void> {
  await invoke("update_action_item", { itemId, completed });
}

export async function deleteActionItem(itemId: string): Promise<void> {
  await invoke("delete_action_item", { itemId });
}

export async function saveMeetingTopicSections(meetingId: string, sectionsJson: string): Promise<void> {
  return invoke("save_meeting_topic_sections", { meetingId, sectionsJson });
}

export async function renameSpeaker(meetingId: string, speakerId: string, newName: string): Promise<void> {
  return invoke("rename_speaker", { meetingId, speakerId, newName });
}

export async function updateMeetingMode(meetingId: string, audioMode: string, aiScenario: string): Promise<void> {
  return invoke("update_meeting_mode", { meetingId, audioMode, aiScenario });
}

// == IPC: Scenario-Aware Intelligence ==

/**
 * `standardTeamMeeting`: the unedited built-in Team Meeting. Its prompt is still stored (a Claude session uses it),
 * but a stateless answer does not put it above the action's prompt.
 */
export async function setActiveScenario(systemPrompt: string, standardTeamMeeting = false): Promise<void> {
  return invoke("set_active_scenario", { systemPrompt, standardTeamMeeting });
}

export async function updateSpeakerContext(speakerContext: string): Promise<void> {
  return invoke("update_speaker_context", { speakerContext });
}

// == IPC: Whisper Dual-Pass Config ==

export async function updateWhisperDualPassConfig(
  shortChunkSecs: number,
  longChunkSecs: number,
  pauseSecs: number
): Promise<void> {
  return invoke("update_whisper_dual_pass_config", {
    shortChunkSecs,
    longChunkSecs,
    pauseSecs,
  });
}

// == IPC: Local STT Models ==

export async function listLocalSTTEngines(): Promise<LocalSTTEngineInfo[]> {
  const result = await invoke<string>("list_local_stt_engines");
  const raw = JSON.parse(result);
  // Flatten the nested Rust structure for frontend convenience
  return raw.map((eng: any) => ({
    engine: eng.engine,
    name: eng.name,
    description: eng.description,
    models: eng.models.map((m: any) => ({
      id: m.definition.model_id,
      engine: m.definition.engine,
      name: m.definition.display_name,
      size_bytes: m.definition.size_bytes,
      accuracy_rating: m.definition.accuracy_rating,
      speed_rating: m.definition.speed_rating,
      is_streaming: m.definition.is_streaming,
      is_downloaded: m.is_downloaded,
      info: m.definition.info ?? undefined,
      custom: m.definition.custom ?? false,
      can_check_speed: m.definition.can_check_speed ?? true,
    })),
  }));
}

export async function downloadLocalSTTModel(
  engine: string,
  modelId: string
): Promise<void> {
  return invoke("download_local_stt_model", { engine, modelId });
}

export async function cancelModelDownload(
  engine: string,
  modelId: string
): Promise<void> {
  return invoke("cancel_model_download", { engine, modelId });
}

export async function deleteLocalSTTModel(
  engine: string,
  modelId: string
): Promise<void> {
  return invoke("delete_local_stt_model", { engine, modelId });
}

/** Adds a model from the user's own file (a whisper.cpp .bin, or an ONNX model folder). */
export async function importCustomSTTModel(path: string): Promise<ImportedModel> {
  return invoke<ImportedModel>("import_custom_stt_model", { path });
}

/** Runs a downloaded model over the bundled clip; refused during a meeting. */
export async function checkLocalModelSpeed(
  engine: string,
  modelId: string
): Promise<SpeedCheckResult> {
  return invoke<SpeedCheckResult>("check_local_model_speed", { engine, modelId });
}

/** Minutes of idleness after which models kept in memory between meetings are freed (0 = never). */
export async function setModelIdleMinutes(minutes: number): Promise<void> {
  return invoke("set_model_idle_minutes", { minutes });
}

/** Start on Login: registers (or removes) NexQ's start at Windows sign-in for this user. */
export async function setLoginItem(enabled: boolean): Promise<void> {
  return invoke("set_login_item", { enabled });
}

let launchedHiddenAnswer: Promise<boolean> | null = null;
/** True when this run was started by the login item: the launcher stays hidden in the tray. Asked once. */
export function launchedHidden(): Promise<boolean> {
  launchedHiddenAnswer ??= invoke<boolean>("launched_hidden").catch(() => false);
  return launchedHiddenAnswer;
}

// == IPC: Deepgram Config ==

export async function updateDeepgramConfig(config: DeepgramConfig): Promise<void> {
  return invoke("update_deepgram_config", { configJson: JSON.stringify(config) });
}

// == IPC: Groq Config ==

export async function updateGroqConfig(config: GroqConfig): Promise<void> {
  return invoke("update_groq_config", { configJson: JSON.stringify(config) });
}

// == IPC: Vocabulary (names and terms speech recognition and the AI should get right) ==

/** A list in order: the global one (no workspace id) or one workspace's. */
export async function getVocabulary(workspaceId?: string | null): Promise<string[]> {
  return invoke<string[]>("get_vocabulary", { workspaceId: workspaceId ?? null });
}

/** Saves a list; the backend cleans it again and returns what it stored. Applies to the next meeting. */
export async function setVocabulary(terms: string[], workspaceId?: string | null): Promise<string[]> {
  return invoke<string[]>("set_vocabulary", { workspaceId: workspaceId ?? null, terms });
}

/**
 * 3.4.0, once: moves the saved Deepgram keyterms to the top of the global list. The backend reads and
 * replaces the list in one transaction and rejects when it cannot read it (never an empty list written
 * over the person's terms).
 */
export async function moveKeytermsToVocabulary(keyterms: string[]): Promise<KeytermMove> {
  return invoke<KeytermMove>("move_keyterms_to_vocabulary", { keyterms });
}

/** What each provider takes of the terms a meeting in this workspace (none = the default one) would use. */
export async function getVocabularyUsage(workspaceId?: string | null): Promise<VocabularyUsage> {
  return invoke<VocabularyUsage>("get_vocabulary_usage", { workspaceId: workspaceId ?? null });
}

// == IPC: Add a meeting from a recording, and jobs ==

/** The native file picker for an audio or video file; null when cancelled. */
export async function pickMediaFile(): Promise<string | null> {
  return invoke<string | null>("pick_media_file");
}

/** Length, format and recording date of a file, read without decoding it. */
export async function probeMediaFile(path: string): Promise<MediaInfo> {
  return invoke<MediaInfo>("probe_media_file", { path });
}

/** The providers that can take a file, with the default marked. */
export async function listImportProviders(language: string, preferredId?: string | null, preferredModel?: string | null): Promise<ImportProviderOption[]> {
  return invoke<ImportProviderOption[]>("list_import_providers", { language, preferredId: preferredId ?? null, preferredModel: preferredModel ?? null });
}

/** Queues the file; the meeting appears when the job is done. */
export async function startImport(request: StartImportRequest): Promise<JobView> {
  return invoke<JobView>("start_import", { request });
}

/** Jobs that are not finished: waiting, running, failed or interrupted. */
export async function listJobs(): Promise<JobView[]> {
  return invoke<JobView[]>("list_jobs");
}

/**
 * Imports that finished while no window was listening, once each (the backend clears its mark as it
 * hands them over): the launcher runs their summary, title and export.
 */
export async function takeFinishedJobs(): Promise<JobView[]> {
  return invoke<JobView[]>("take_finished_jobs");
}

export async function cancelJob(jobId: string): Promise<boolean> {
  return invoke<boolean>("cancel_job", { jobId });
}

export async function retryJob(jobId: string): Promise<boolean> {
  return invoke<boolean>("retry_job", { jobId });
}

/** Removes a failed, interrupted or cancelled job from the list. */
export async function dismissJob(jobId: string): Promise<boolean> {
  return invoke<boolean>("dismiss_job", { jobId });
}

// == IPC: Transcript versions and edits ==

/** The transcripts a meeting has, newest first; the one in use is marked. */
export async function listTranscriptVersions(meetingId: string): Promise<TranscriptVersion[]> {
  return invoke<TranscriptVersion[]>("list_transcript_versions", { meetingId });
}

/** The lines of one version as they read (edits applied), for the compare view. */
export async function getTranscriptVersionLines(meetingId: string, versionId: string): Promise<TranscriptVersionLine[]> {
  return invoke<TranscriptVersionLine[]>("get_transcript_version_lines", { meetingId, versionId });
}

/** Makes a version the one the meeting uses. Search and the AI read it from now on. */
export async function setActiveTranscriptVersion(meetingId: string, versionId: string): Promise<TranscriptVersion[]> {
  return invoke<TranscriptVersion[]>("set_active_transcript_version", { meetingId, versionId });
}

/** Deletes a version that is not in use, with its lines and edits. */
export async function deleteTranscriptVersion(meetingId: string, versionId: string): Promise<TranscriptVersion[]> {
  return invoke<TranscriptVersion[]>("delete_transcript_version", { meetingId, versionId });
}

export async function getTranscriptEditStatus(meetingId: string): Promise<TranscriptEditStatus> {
  return invoke<TranscriptEditStatus>("get_transcript_edit_status", { meetingId });
}

/** Edits a line (text, speaker, or hides it); `null` puts the original back. The original is never changed. */
export async function setTranscriptLineEdit(meetingId: string, segmentId: string, edit: TranscriptLineEdit | null): Promise<TranscriptEditStatus> {
  return invoke<TranscriptEditStatus>("set_transcript_line_edit", { meetingId, segmentId, edit });
}

/** Several lines in one step, all or none. */
export async function setTranscriptLineEdits(meetingId: string, edits: { segment_id: string; edit: TranscriptLineEdit | null }[]): Promise<TranscriptEditStatus> {
  return invoke<TranscriptEditStatus>("set_transcript_line_edits", { meetingId, edits });
}

/** Puts every original line back. */
export async function restoreTranscriptEdits(meetingId: string): Promise<TranscriptEditStatus> {
  return invoke<TranscriptEditStatus>("restore_transcript_edits", { meetingId });
}

/** Search and the AI read the meeting's transcript again (asked once the user has stopped editing). */
export async function reindexMeetingTranscript(meetingId: string): Promise<void> {
  return invoke<void>("reindex_meeting_transcript", { meetingId });
}

/** Whether "Transcribe again" is possible for a meeting, and why not when it is not. */
/** Whether "Recognize people" can run for a past meeting, and why not. */
export async function getRecognizeInfo(meetingId: string): Promise<SpeakersInfo> {
  return invoke<SpeakersInfo>("get_recognize_info", { meetingId });
}

/**
 * Queues "Recognize people" for a past meeting: one job that tells the voices apart when the meeting has no
 * speakers yet, reads each voice and matches it with the people you named. When it ends, the review is ready.
 */
export async function startRecognizePeople(meetingId: string): Promise<JobView> {
  return invoke<JobView>("start_recognize_people", { meetingId });
}

export async function getRetranscribeInfo(meetingId: string): Promise<RetranscribeInfo> {
  return invoke<RetranscribeInfo>("get_retranscribe_info", { meetingId });
}

/** Queues the transcript to be made again from the recording; a new version appears when it is done. */
export async function startRetranscribe(request: StartRetranscribeRequest): Promise<JobView> {
  return invoke<JobView>("start_retranscribe", { request });
}

// == IPC: Pause Threshold ==

export async function setPauseThreshold(ms: number): Promise<void> {
  return invoke("set_pause_threshold", { ms });
}

export async function getPauseThreshold(): Promise<number> {
  return invoke("get_pause_threshold");
}

// == IPC: Deepgram Cost Estimation ==

export async function estimateDeepgramCost(durationMinutes: number): Promise<{
  cost_usd: number;
  streams: number;
  rate_per_min: number;
}> {
  const result = await invoke<string>("estimate_deepgram_cost", { durationMinutes });
  return JSON.parse(result);
}

// == IPC: RAG (Context Intelligence) ==

export async function rebuildRagIndex(): Promise<void> {
  return invoke("rebuild_rag_index");
}

export async function rebuildFileIndex(resourceId: string): Promise<void> {
  return invoke("rebuild_file_index", { resourceId });
}

export async function clearRagIndex(): Promise<void> {
  return invoke("clear_rag_index");
}

export async function getRagStatus(): Promise<RagIndexStatus> {
  const result = await invoke<string>("get_rag_status");
  return JSON.parse(result);
}

export async function testRagSearch(query: string): Promise<RagSearchResult[]> {
  const result = await invoke<string>("test_rag_search", { query });
  return JSON.parse(result);
}

export async function getRagConfig(): Promise<RagConfig> {
  const result = await invoke<string>("get_rag_config");
  return JSON.parse(result);
}

export async function updateRagConfig(config: RagConfig): Promise<void> {
  return invoke("update_rag_config", { configJson: JSON.stringify(config) });
}

export async function testOllamaEmbeddingConnection(): Promise<OllamaEmbeddingStatus> {
  const result = await invoke<string>("test_ollama_embedding_connection");
  return JSON.parse(result);
}

export async function pullEmbeddingModel(model: string): Promise<void> {
  return invoke("pull_embedding_model", { model });
}

export async function testRagAnswer(
  query: string,
  llmProvider?: string,
  llmModel?: string,
  requestId?: string
): Promise<void> {
  return invoke("test_rag_answer", { query, llmProvider, llmModel, requestId });
}

export async function removeFileRagIndex(resourceId: string): Promise<void> {
  return invoke("remove_file_rag_index", { resourceId });
}

// == IPC: Settings (Sub-PRD 1) ==

export async function getConfig(key: string): Promise<string | null> {
  return invoke("get_config", { key });
}

export async function setConfig(key: string, value: string): Promise<void> {
  return invoke("set_config", { key, value });
}

// == IPC: Recording (Sub-PRD 5) ==

export async function getRecordingInfo(meetingId: string): Promise<RecordingInfo | null> {
  return invoke<RecordingInfo | null>("get_recording_info", { meetingId });
}

export async function getRecordingFileUrl(meetingId: string): Promise<string> {
  return invoke<string>("get_recording_file_url", { meetingId });
}

export async function deleteRecording(meetingId: string): Promise<void> {
  return invoke("delete_recording", { meetingId });
}

// == IPC: Translation ==

export async function setTranslationProvider(provider: string, region?: string): Promise<void> {
  return invoke("set_translation_provider", { provider, region });
}

export async function translateText(text: string, targetLang: string, sourceLang?: string): Promise<TranslationResult> {
  return invoke<TranslationResult>("translate_text", { text, targetLang, sourceLang });
}

export async function translateSegments(segmentIds: string[], texts: string[], meetingId: string, targetLang: string, sourceLang?: string, confirmPrivate?: boolean): Promise<void> {
  return invoke("translate_segments", { segmentIds, texts, meetingId, targetLang, sourceLang, ...(confirmPrivate ? { confirmPrivate: true } : {}) });
}

export async function translateBatch(meetingId: string, targetLang: string): Promise<{ total: number; alreadyDone: number; newlyTranslated: number }> {
  return invoke("translate_batch", { meetingId, targetLang });
}

export async function detectLanguage(text: string): Promise<{ lang: string; confidence: number }> {
  return invoke("detect_language", { text });
}

export async function testTranslationConnection(provider: string): Promise<TranslationConnectionStatus> {
  return invoke<TranslationConnectionStatus>("test_translation_connection", { provider });
}

export async function getTranslationLanguages(): Promise<TranslationLanguage[]> {
  return invoke<TranslationLanguage[]>("get_translation_languages");
}

export async function getMeetingTranslations(meetingId: string, targetLang: string): Promise<TranslationResult[]> {
  return invoke<TranslationResult[]>("get_meeting_translations", { meetingId, targetLang });
}

export async function getAllMeetingTranslations(meetingId: string): Promise<TranslationResult[]> {
  return invoke<TranslationResult[]>("get_all_meeting_translations", { meetingId });
}

export async function exportTranslatedTranscript(meetingId: string, targetLang: string, format: string): Promise<string> {
  return invoke<string>("export_translated_transcript", { meetingId, targetLang, format });
}

export async function setTranslationLanguages(targetLang: string, sourceLang?: string): Promise<void> {
  return invoke("set_translation_languages", { targetLang, sourceLang });
}

// == IPC: OPUS-MT Models ==

export async function listOpusMtModels(): Promise<OpusMtModelStatus[]> {
  const result = await invoke<string>("list_opus_mt_models");
  return JSON.parse(result);
}

export async function downloadOpusMtModel(modelId: string): Promise<void> {
  return invoke("download_opus_mt_model", { modelId });
}

export async function cancelOpusMtDownload(modelId: string): Promise<void> {
  return invoke("cancel_opus_mt_download", { modelId });
}

export async function deleteOpusMtModel(modelId: string): Promise<void> {
  return invoke("delete_opus_mt_model", { modelId });
}

export async function activateOpusMtModel(modelId: string): Promise<void> {
  return invoke("activate_opus_mt_model", { modelId });
}

// == IPC: Tray ==

export async function setTrayState(state: TrayState): Promise<void> {
  return invoke("set_tray_state", { state });
}

export async function setMeetingStartTime(started: boolean): Promise<void> {
  return invoke("set_meeting_start_time", { started });
}

export async function rebuildTrayMenu(meetingActive: boolean): Promise<void> {
  return invoke("rebuild_tray_menu", { meetingActive });
}

/** Stealth mode: keep every NexQ window out of screen sharing, recordings and screenshots. */
export async function setStealthMode(enabled: boolean): Promise<void> {
  return invoke("set_stealth_mode", { enabled });
}

/** Keep NexQ on top: put the meeting window and the dashboard above other apps, or not (see lib/keepOnTop.ts). */
export async function setKeepOnTop(mode: "meeting" | "all" | "off"): Promise<void> {
  return invoke("set_keep_on_top", { mode });
}

/** macOS: the meeting window is about to show, or was hidden (see lib/windows.ts noteMeetingWindow). */
export async function setMeetingWindowShown(shown: boolean): Promise<void> {
  return invoke("set_meeting_window_shown", { shown });
}

/** Meeting detection: apply the user's settings in the backend detector. */
export async function setMeetingDetectionConfig(config: MeetingDetectionConfig): Promise<void> {
  return invoke("set_meeting_detection_config", { config });
}

/** Meeting detection: whether it works on this computer, and in browser tabs. */
export async function getMeetingDetectionSupport(): Promise<MeetingDetectionSupport> {
  return invoke<MeetingDetectionSupport>("get_meeting_detection_support");
}

/** macOS: ask for Accessibility, so calls in browser tabs can be recognized. */
export async function requestMeetingDetectionPermission(): Promise<void> {
  return invoke("request_meeting_detection_permission");
}

/** Network: put the proxy setting in force for the next connection. Rejects a manual address that is not valid. */
export async function setProxyConfig(config: ProxyConfig): Promise<void> {
  return invoke("set_proxy_config", { config });
}

/** Network: save the proxy password in the OS credential store (empty removes it). */
export async function setProxyPassword(password: string): Promise<void> {
  return invoke("set_proxy_password", { password });
}

/** Network: whether a proxy password is saved. The password itself is never returned. */
export async function hasProxyPassword(): Promise<boolean> {
  return invoke<boolean>("has_proxy_password");
}

/** Network: one request to a well-known HTTPS host through the setting in force. */
export async function testProxyConnection(): Promise<ProxyTestResult> {
  return invoke<ProxyTestResult>("test_proxy_connection");
}

/** Calendar: the links added and when each was last read. A link is never returned, only its masked form. */
export async function getCalendarStatus(): Promise<CalendarStatus> {
  return invoke<CalendarStatus>("get_calendar_status");
}

/** Calendar: add a calendar from its secret link. The link is read first; a wrong one is refused with a sentence. */
export async function addCalendarFeed(url: string): Promise<CalendarStatus> {
  return invoke<CalendarStatus>("add_calendar_feed", { url });
}

/** Calendar: forget a calendar and its link. */
export async function removeCalendarFeed(slot: number): Promise<CalendarStatus> {
  return invoke<CalendarStatus>("remove_calendar_feed", { slot });
}

/** Calendar: read every calendar now. */
export async function refreshCalendar(): Promise<CalendarStatus> {
  return invoke<CalendarStatus>("refresh_calendar");
}

/** Calendar: the event running now or the first one in the next 24 hours. */
export async function getNextCalendarEvent(): Promise<NextCalendarEvent | null> {
  return invoke<NextCalendarEvent | null>("get_next_calendar_event");
}

/** Calendar: open an event's join link in the default browser. */
export async function openCalendarJoin(eventId: string): Promise<void> {
  return invoke("open_calendar_join", { eventId });
}

/** The call the meeting prompt is about, if one is in progress. */
export async function getDetectedMeeting(): Promise<MeetingPromptInfo | null> {
  return invoke<MeetingPromptInfo | null>("get_detected_meeting");
}

/** Close the meeting prompt (dismissed, timed out, or the pill's time is up). */
export async function dismissMeetingPrompt(): Promise<void> {
  return invoke("dismiss_meeting_prompt");
}

/** The pill the meeting-prompt window should show ("Meeting started", "Call ended"), if it is one. */
export async function getMeetingIsland(): Promise<IslandPill | null> {
  return invoke<IslandPill | null>("get_meeting_island");
}

// == IPC: Voice note ==

/** The voice note key: start a note in `target`'s workspace, or save the one being recorded. */
export async function voiceNoteToggle(target: VoiceNoteTarget): Promise<void> {
  return invoke("voice_note_toggle", { target });
}
/** Stop listening and save the note. */
export async function voiceNoteSave(): Promise<void> {
  return invoke("voice_note_save");
}
/** Transcribe and save a note that failed again; `null`: heard as when it was recorded. */
export async function voiceNoteRetry(settings: VoiceNoteRetry | null): Promise<void> {
  return invoke("voice_note_retry", { settings });
}
/** Put a kept note's card away; the audio stays. */
export async function voiceNoteHide(): Promise<void> {
  return invoke("voice_note_hide");
}
/** Close a notice. A note recorded, saved or kept after a failure is left alone. */
export async function voiceNoteDismiss(): Promise<void> {
  return invoke("voice_note_dismiss");
}
/** The pointer is on the card: its notice doesn't close meanwhile. */
export async function voiceNoteHold(held: boolean): Promise<void> {
  return invoke("voice_note_hold", { held });
}
/** Open Settings on the speech engines, in the launcher. */
export async function voiceNoteOpenSettings(): Promise<void> {
  return invoke("voice_note_open_settings");
}
/** Drop the note being recorded, transcribed or kept after a failure: nothing is saved. */
export async function voiceNoteCancel(): Promise<void> {
  return invoke("voice_note_cancel");
}
/** The card's workspace picker: the note being recorded goes to this workspace instead. */
export async function voiceNoteSetWorkspace(workspaceId: string): Promise<void> {
  return invoke("voice_note_set_workspace", { workspaceId });
}
/** The engine "Same as your meetings" uses right now; rejects when nothing can transcribe. */
export async function voiceNoteDefaultEngine(meetingEngine: ImportProviderChoice | null, language: string): Promise<VoiceNoteEngine> {
  return invoke<VoiceNoteEngine>("voice_note_default_engine", { meetingEngine, language });
}
export async function getVoiceNoteStatus(): Promise<VoiceNoteStatus> {
  return invoke<VoiceNoteStatus>("get_voice_note_status");
}

/** Start was pressed on the offer: the window stays as a pill while the meeting starts. */
export async function meetingPromptAccepted(): Promise<void> {
  return invoke("meeting_prompt_accepted");
}

/** A meeting started from a detected call: follow the call (to end with it) and show the pill. */
export async function detectedMeetingStarted(meetingId: string, detected: DetectedMeeting): Promise<void> {
  return invoke("detected_meeting_started", { meetingId, detected });
}

/** "Keep going": do not end this meeting when its call ends. */
export async function keepMeetingGoing(): Promise<void> {
  return invoke("keep_meeting_going");
}

/** "End now" on the "Call ended" countdown: ends the meeting through every window. */
export async function endDetectedMeetingNow(): Promise<void> {
  return invoke("end_detected_meeting_now");
}

/**
 * Opens the area picker on every monitor and resolves with the PNG of the area
 * the user drags (at most 1568 px on the long edge), or `null` when they cancel
 * (Esc, right click, no answer in 60 s) or the meeting ends. Held in memory only:
 * nothing is saved. Rejects with a sentence to show (asked outside the overlay
 * or a meeting, black or protected screen, capture failure). `pickerHint` is the
 * picker's one line of instructions, in the user's language.
 */
export async function captureScreenUnderCursor(pickerHint: string): Promise<ArrayBuffer | null> {
  const png = await invoke<ArrayBuffer>("capture_screen_under_cursor", { pickerHint });
  return png.byteLength > 0 ? png : null;
}

/** Same picker, then the text in the area it returns (read on this PC); `null` when the user cancels. */
export async function readScreenText(pickerHint: string): Promise<string | null> {
  return invoke<string | null>("read_screen_text", { pickerHint });
}

/** Closes the area picker if one is open (the Ask box closed, the meeting ended). Nothing is captured. */
export async function cancelScreenPicker(): Promise<void> {
  return invoke("screen_picker_cancel");
}

export async function getStealthSupport(): Promise<StealthSupport> {
  return invoke<StealthSupport>("get_stealth_support");
}

/** Whether the desktop portal holds NexQ's global shortcuts (Wayland), and their triggers. */
export async function getPortalShortcuts(): Promise<PortalShortcuts> {
  return invoke<PortalShortcuts>("get_portal_shortcuts");
}

/** Binds `shortcuts` through the desktop portal (an empty list releases every key). */
export async function bindPortalShortcuts(shortcuts: WantedShortcut[]): Promise<PortalShortcuts> {
  return invoke<PortalShortcuts>("bind_portal_shortcuts", { shortcuts });
}

/** Diagnostics: where the app log lives and whether verbose logging is on. */
export async function getLogInfo(): Promise<LogInfo> {
  return invoke<LogInfo>("get_log_info");
}

export async function setVerboseLogging(enabled: boolean): Promise<void> {
  return invoke("set_verbose_logging", { enabled });
}

export async function openLogFolder(): Promise<void> {
  return invoke("open_log_folder");
}

/** The last `maxLines` lines of the app log (API keys already removed). */
export async function getRecentLogs(maxLines?: number): Promise<string> {
  return invoke<string>("get_recent_logs", { maxLines });
}

// == IPC: Gemini Context Cache ==

export interface GeminiCacheInfo {
  name: string;
  model: string;
  expire_time: string;
  total_token_count: number;
}

export async function createGeminiContextCache(
  model: string,
  ttlSecs: number,
  systemPrompt?: string
): Promise<GeminiCacheInfo> {
  const result = await invoke<string>("create_gemini_context_cache", {
    model,
    ttlSecs,
    systemPrompt,
  });
  return JSON.parse(result);
}

export async function deleteGeminiContextCache(): Promise<void> {
  return invoke("delete_gemini_context_cache");
}

export async function getGeminiCacheStatus(): Promise<GeminiCacheInfo | null> {
  const result = await invoke<string | null>("get_gemini_cache_status");
  if (!result) return null;
  return JSON.parse(result);
}

// == IPC: Updater ==

export async function checkForUpdate(): Promise<UpdateInfo | null> {
  return invoke<UpdateInfo | null>("check_for_update");
}

/** True for a .deb or .rpm install on Linux, which updates by installing the newer package. */
export async function isPackageInstall(): Promise<boolean> {
  return invoke<boolean>("is_package_install");
}

/** Download the update in the background; Rust keeps the bytes until install. */
export async function downloadUpdate(): Promise<UpdateInfo> {
  return invoke<UpdateInfo>("download_update");
}

/** Install the downloaded update. The app exits and relaunches on the new version. */
export async function installUpdateNow(): Promise<void> {
  // The app restarts: save where the windows are first.
  await import("../hooks/useWindowPlacement").then((m) => m.flushWindowPlacement()).catch(() => {});
  return invoke("install_update_now");
}

export async function getPendingUpdate(): Promise<UpdateInfo | null> {
  return invoke<UpdateInfo | null>("get_pending_update");
}

/** True while a quit is deferred (waiting for the last recording to save). */
export async function isQuitPending(): Promise<boolean> {
  return invoke<boolean>("is_quit_pending");
}

// == IPC: Claude CLI (subscription) ==

/** Detect `claude.exe`, its version and login state (no model call). */
export async function claudeCliStatus(): Promise<ClaudeCliStatus> {
  return invoke<ClaudeCliStatus>("claude_cli_status");
}

/**
 * The models the Claude CLI offers (no model call). Cached by the backend;
 * `refresh` asks the CLI again.
 */
export async function claudeCliModels(refresh = false): Promise<ClaudeModelInfo[]> {
  return invoke<ClaudeModelInfo[]>("claude_cli_models", { refresh });
}

/** Give the backend the saved model catalog until (or unless) a probe answers. */
export async function seedClaudeCliModels(models: ClaudeModelInfo[]): Promise<boolean> {
  return invoke<boolean>("seed_claude_cli_models", { models });
}

/** Replace the Fast/Deep model settings; applies to sessions started afterwards. */
export async function setClaudeCliConfig(config: ClaudeCliConfig): Promise<void> {
  return invoke("set_claude_cli_config", { config });
}

// == IPC: CLI agents (Claude / Antigravity / Codex subscription providers) ==
// `kind` is the provider id: "claude_cli", "antigravity_cli", "codex_cli" or "opencode_cli".

/**
 * Detect the CLI, its version and login state (no model call). For Antigravity
 * the login check also lists its models (the backend catalog is filled).
 */
/**
 * What a CLI agent is and whether it is logged in. `refresh` asks the backend to look again instead of
 * answering from what it saw a moment ago: pass it for an explicit "check again" (Settings, the wizard,
 * after a login or install), not when merely opening a picker.
 */
export async function cliAgentStatus(kind: CliAgentKind, refresh = false): Promise<CliAgentStatus> {
  return invoke<CliAgentStatus>("cli_agent_status", refresh ? { kind, refresh: true } : { kind });
}

/** The models the CLI offers (no model call). Cached by the backend; `refresh` asks the CLI again. */
export async function cliAgentModels(kind: CliAgentKind, refresh = false): Promise<ClaudeModelInfo[]> {
  return invoke<ClaudeModelInfo[]>("cli_agent_models", { kind, refresh });
}

/** Give the backend the saved model catalog of `kind` until (or unless) a probe answers. */
export async function seedCliAgentModels(kind: CliAgentKind, models: ClaudeModelInfo[]): Promise<boolean> {
  return invoke<boolean>("seed_cli_agent_models", { kind, models });
}

/** Replace the Fast/Deep model settings of `kind`; applies to sessions started afterwards. */
export async function setCliAgentConfig(kind: CliAgentKind, config: ClaudeCliConfig): Promise<void> {
  return invoke("set_cli_agent_config", { kind, config });
}

/** Open a visible terminal running the CLI's login (`claude`, `codex login`, `agy`). */
export async function openCliLoginTerminal(kind: CliAgentKind): Promise<void> {
  return invoke("open_cli_login_terminal", { kind });
}

/** Status of every open CLI agent session. */
export async function getAgentSessions(): Promise<AgentSessionStatus[]> {
  return invoke<AgentSessionStatus[]>("get_agent_sessions");
}

/** Open a visible terminal running `claude` so the user can log in. */
export async function openClaudeLoginTerminal(): Promise<void> {
  return invoke("open_claude_login_terminal");
}

/** Start the Claude session of a past meeting (no-op unless Claude CLI is active). */
export async function startPastMeetingSession(meetingId: string): Promise<void> {
  return invoke("start_past_meeting_session", { meetingId });
}

/** Close the Claude session of a past meeting (meeting view left). */
export async function closePastMeetingSession(meetingId: string): Promise<void> {
  return invoke("close_past_meeting_session", { meetingId });
}

// == IPC: Personal sources (notes folders + MCP servers) ==

/** Whether a folder exists, how many notes it holds, and why it can't be a notes folder (`problem`). */
export async function inspectNotesFolder(path: string): Promise<NotesFolderInfo> {
  const info = await invoke<NotesFolderInfo>("inspect_notes_folder", { path });
  return info?.problem_code ? { ...info, problem: codedText(info.problem_code, null, info.problem ?? "") } : info;
}

/**
 * Add the servers in pasted `mcpServers` JSON. Secret values are stored in
 * Credential Manager and are not in the returned servers. New keys avoid the
 * keys the backend has saved (see `setPersonalSources`).
 */
export async function importMcpServersJson(json: string): Promise<McpServer[]> {
  return invoke<McpServer[]>("import_mcp_servers_json", { json });
}

/**
 * Save the add/edit server form; secrets go to Credential Manager, the result
 * holds names only. An edit (`form.id`) must name a server the backend has
 * saved (`setPersonalSources`): its key comes from there, `form.key` is
 * ignored. If the edit changes the command, arguments, URL or plain
 * environment, stored secrets are not kept: it rejects with "Enter the secrets
 * again: ..." until every secret is typed in the form.
 */
export async function saveMcpServerForm(form: McpServerForm): Promise<McpServer> {
  return invoke<McpServer>("save_mcp_server_form", { form });
}

/** The user-scope MCP servers in Claude Code's config (read only when called). */
export async function listClaudeCodeMcpServers(): Promise<ClaudeCodeMcpServer[]> {
  const servers = await invoke<ClaudeCodeMcpServer[]>("list_claude_code_mcp_servers");
  return servers?.map((s) => (s.unsupported_code ? { ...s, unsupported: codedText(s.unsupported_code, s.unsupported_params, s.unsupported ?? "") } : s));
}

/** Copy the named Claude Code servers into NexQ (OAuth ones come back off, `needs_sign_in`). */
export async function importClaudeCodeMcpServers(names: string[]): Promise<McpServer[]> {
  return invoke<McpServer[]>("import_claude_code_mcp_servers", { names });
}

/**
 * Start a server like a session would and list its tools (up to 60 s). The
 * backend runs the server it has saved under `serverId` (call
 * `setPersonalSources` first when it was just added) with its stored secrets.
 * To check an unsaved or edited form instead, pass `draft`: it runs with the
 * secrets typed in it, and stored secrets only if the draft starts the same
 * thing as the saved server. A failing server does not reject: the result's
 * `last_check` has `ok: false` and the `error`.
 */
export async function checkMcpServer(serverId: string | null, draft: McpServerForm | null = null): Promise<McpServer> {
  return invoke<McpServer>("check_mcp_server", { serverId, draft });
}

/**
 * Which environment variable names hold a secret (so their values are hidden
 * and kept in Credential Manager). The backend decides; there is no copy of
 * the rule here.
 */
export async function classifySecretNames(names: string[]): Promise<boolean[]> {
  return invoke<boolean[]>("classify_secret_names", { names });
}

/** The webview dropped servers the backend handed it without saving them: free their keys. */
export async function discardPendingMcpServers(ids: string[]): Promise<void> {
  return invoke("discard_pending_mcp_servers", { ids });
}

/** Forget the saved secrets of a saved server that is being removed (call before saving the removal). */
export async function deleteMcpSecrets(serverId: string): Promise<void> {
  return invoke("delete_mcp_secrets", { serverId });
}

/**
 * Give the backend the sources the user set up. Call it at startup and after
 * every change: it is the saved config the other commands look servers up in
 * (keys, checks, secrets), and it restarts the with-sources Claude session
 * when something that goes into it changed. Removing a server here forgets
 * its saved secrets. Rejects on an invalid or duplicate server key.
 */
/** The items the user just added, filed in a workspace: exactly these ids, never inferred. */
export interface SourcesFiling {
  workspace_id: string;
  items: Array<{ kind: "folder" | "server"; ref_id: string }>;
}

/** `loaded` is true only once the sources store has read its config from disk: an earlier push could wipe what the backend holds. */
export async function setPersonalSources(config: PersonalSourcesConfig, filing?: SourcesFiling, loaded?: boolean): Promise<void> {
  return invoke("set_personal_sources", { config, ...(filing ? { filing } : {}), ...(loaded ? { loaded: true } : {}) });
}

/**
 * Once, after the first `setPersonalSources` of the session: the backend merges
 * the servers and folders it holds twice (the same thing in two workspaces) into
 * one, in the workspaces' links too. It sends nothing and takes nothing from the
 * webview: it works from what the backend already holds, so a webview can't
 * make it move or delete anything. The result's config is the one to keep.
 */
export async function repairPersonalSources(): Promise<SourcesRepairResult> {
  return invoke<SourcesRepairResult>("repair_personal_sources");
}

/** After a folder or server was removed from the saved sources: it leaves every workspace. */
export async function removeLibraryItem(kind: WorkspaceItemKind, refId: string): Promise<void> {
  return invoke("remove_library_item", { kind, refId });
}

/** Mirrors Rust `WorkspacesStatus`: false when the upgrade failed and the app runs on General alone. */
export interface WorkspacesStatus {
  available: boolean;
  error: string | null;
  /** Set when the meetings file itself did not open: nothing was changed. */
  db?: DbProblem | null;
}
export async function getWorkspacesStatus(): Promise<WorkspacesStatus> {
  return invoke<WorkspacesStatus>("get_workspaces_status");
}

// == IPC: the meetings file did not open ==
// All of these refuse when it opened normally. None deletes a file: the damaged
// ones are kept as nexq.db.damaged-<time>*. After a restore or a new start, call restartApp.

/** Restore one of `db.backups` by name (never a path). */
export async function restoreDatabaseCopy(name: string): Promise<void> {
  return invoke("restore_database_copy", { name });
}
/** Put the unreadable file aside and start with an empty one on restart (only for `kind: "unreadable"`). */
export async function startWithNewDatabase(): Promise<void> {
  return invoke("start_with_new_database");
}
export async function openDataFolder(): Promise<void> {
  return invoke("open_data_folder");
}
/** Refused while a meeting is active or a recording is saving. */
export async function restartApp(): Promise<void> {
  return invoke("restart_app");
}
/** Damage found by the daily background check of the open file, or null. */
export async function getDbIntegrity(): Promise<DbIntegrityFinding | null> {
  return invoke<DbIntegrityFinding | null>("get_db_integrity");
}
/** Locked file: look again. `needs_restart` means it opens now but only a restart can use it. */
export async function retryOpenDatabase(): Promise<RetryOpenResult> {
  return invoke<RetryOpenResult>("retry_open_database");
}

/**
 * Try the with-sources Claude session again now (from its error state). After
 * a failed start, answers with a pill on use the plain session for about 2
 * minutes (their notice says when the next try is), then one retry runs on its
 * own. This forgets the failure and restarts the session at once.
 */
export async function retrySourcesSession(): Promise<void> {
  return invoke("retry_sources_session");
}

/** Open a note with the default app; only a file inside an enabled notes folder. */
export async function openSourceFile(path: string): Promise<void> {
  return invoke("open_source_file", { path });
}

// == IPC: Ask this meeting ==

/**
 * Ask a question about a past meeting. The answer streams through the
 * `llm_stream_*` events tagged with `requestId` — subscribe before calling.
 * Resolves once the answer is saved (stop with `cancelGeneration`).
 */
export async function askMeeting(
  meetingId: string,
  question: string,
  requestId: string,
  sources?: SourceToggles,
  /** The person said yes to sending a meeting kept out of AI (the window asked first). */
  confirmPrivate?: boolean,
): Promise<void> {
  return invoke("ask_meeting", {
    meetingId,
    question,
    requestId,
    ...(sources ? { sources } : {}),
    ...(confirmPrivate ? { confirmPrivate: true } : {}),
  });
}

/** The meeting's saved "Ask this meeting" chat, oldest first. */
export async function listMeetingChat(meetingId: string): Promise<MeetingChatMessage[]> {
  return invoke<MeetingChatMessage[]>("list_meeting_chat", { meetingId });
}

// == IPC: Workspaces (spec section 9). Rust params are snake_case, Tauri takes camelCase ==

export async function listWorkspaces(): Promise<WorkspaceSummary[]> {
  return invoke<WorkspaceSummary[]>("list_workspaces");
}
export async function getWorkspace(id: string): Promise<WorkspaceDetail> {
  return invoke<WorkspaceDetail>("get_workspace", { id });
}
export async function createWorkspace(input: WorkspaceInput): Promise<WorkspaceDetail> {
  return invoke<WorkspaceDetail>("create_workspace", { input });
}
export async function updateWorkspace(id: string, patch: WorkspacePatch): Promise<WorkspaceDetail> {
  return invoke<WorkspaceDetail>("update_workspace", { id, patch });
}
/**
 * Starts a workspace from another one: the form's values for the new workspace, and only what `selection` names
 * from the source (library items linked, talking points, saved memory and vocabulary copied). Meetings, chats,
 * borrowing and "make default" never come along. One transaction.
 */
export async function cloneWorkspace(sourceId: string, input: CloneWorkspaceInput, selection: CloneSelection): Promise<WorkspaceDetail> {
  return invoke<WorkspaceDetail>("clone_workspace", { sourceId, input, selection });
}
/** What a workspace holds that a new one can start with (saved memory only). */
export async function getWorkspaceContents(id: string): Promise<WorkspaceContents> {
  return invoke<WorkspaceContents>("get_workspace_contents", { id });
}
export async function archiveWorkspace(id: string, archived: boolean): Promise<void> {
  return invoke("archive_workspace", { id, archived });
}
export async function deleteWorkspace(id: string, mode: DeleteWorkspaceMode): Promise<void> {
  return invoke("delete_workspace", { id, mode });
}
export async function setDefaultWorkspace(id: string): Promise<void> {
  return invoke("set_default_workspace", { id });
}
export async function reorderWorkspaces(ids: string[]): Promise<void> {
  return invoke("reorder_workspaces", { ids });
}
export async function addWorkspaceItem(
  id: string,
  kind: WorkspaceItemKind,
  refId: string,
  label?: string,
): Promise<void> {
  return invoke("add_workspace_item", { id, kind, refId, label });
}
export async function updateWorkspaceItem(
  id: string,
  kind: WorkspaceItemKind,
  refId: string,
  patch: { label?: string | null; pinned?: boolean },
): Promise<void> {
  return invoke("update_workspace_item", { id, kind, refId, patch });
}
export async function removeWorkspaceItem(id: string, kind: WorkspaceItemKind, refId: string): Promise<void> {
  return invoke("remove_workspace_item", { id, kind, refId });
}
/**
 * What the assistant's Knowledge and Tools pills cover for a meeting: its own workspace's Library
 * and tools. `meetingId` names a past meeting; omitted, it is the running meeting.
 */
export async function getAssistSources(meetingId?: string | null): Promise<AssistSources> {
  return invoke<AssistSources>("get_assist_sources", { meetingId: meetingId ?? null });
}
export async function listLibrary(): Promise<LibraryItem[]> {
  return invoke<LibraryItem[]>("list_library");
}
/** The display path of a file inside a Library folder, checked by the backend (rejects when it is outside the folder or gone). */
export async function getLibraryFilePath(folderId: string, subPath: string): Promise<string> {
  return invoke<string>("get_library_file_path", { folderId, subPath });
}
/** Shows that file in the file manager. The backend decides what may be revealed. */
export async function revealLibraryFile(folderId: string, subPath: string): Promise<void> {
  return invoke("reveal_library_file", { folderId, subPath });
}

/** Deletes every meeting of a workspace in one call; what went and what did not. */
export async function deleteWorkspaceMeetings(id: string): Promise<{ deleted: number; failed: Array<{ id: string; reason: string; code?: string; params?: Record<string, unknown> }> }> {
  return invoke("delete_workspace_meetings", { id });
}
export async function moveMeeting(meetingId: string, workspaceId: string): Promise<void> {
  return invoke("move_meeting", { meetingId, workspaceId });
}
export async function listWorkspaceMeetings(
  id: string,
  query: string | null,
  limit: number,
  offset: number,
): Promise<WorkspaceMeetingPage> {
  return invoke<WorkspaceMeetingPage>("list_workspace_meetings", { id, query, limit, offset });
}
/** Meetings filed in no workspace; `listWorkspaceMeetings("unfiled", ...)` lists them. */
export async function countUnfiledMeetings(): Promise<number> {
  return invoke<number>("count_unfiled_meetings");
}
export async function getMeetingScope(meetingId: string): Promise<MeetingScope> {
  return invoke<MeetingScope>("get_meeting_scope", { meetingId });
}
/** Refuses keep-separate combinations with a clear message (the promise rejects with it). */
export async function setMeetingScope(meetingId: string, borrowed: string[]): Promise<MeetingScope> {
  return invoke<MeetingScope>("set_meeting_scope", { meetingId, borrowed });
}
/** Saves pasted text as a note in the workspace (named by its title, editable later); resolves to the note's id. */
export async function addWorkspaceText(id: string, title: string, markdown: string): Promise<string> {
  return invoke<string>("add_workspace_text", { id, title, markdown });
}
/** The title and text of a note, for the edit dialog. */
export async function getWorkspaceNote(refId: string): Promise<NoteText> {
  return invoke<NoteText>("get_workspace_note", { refId });
}
/** Saves an edited note. Every workspace that uses it sees the new text. */
export async function updateWorkspaceNote(refId: string, title: string, markdown: string): Promise<void> {
  return invoke("update_workspace_note", { refId, title, markdown });
}

// == IPC: Workspace search and index ==

export async function getIndexStatus(id: string): Promise<IndexStatus> {
  return invoke<IndexStatus>("get_index_status", { id });
}
export async function rescanWorkspace(id: string): Promise<void> {
  return invoke("rescan_workspace", { id });
}

// == IPC: Workspace chat ==

export async function listWorkspaceChats(workspaceId: string): Promise<WorkspaceChat[]> {
  return invoke<WorkspaceChat[]>("list_workspace_chats", { workspaceId });
}
export async function createWorkspaceChat(workspaceId: string): Promise<WorkspaceChat> {
  return invoke<WorkspaceChat>("create_workspace_chat", { workspaceId });
}
export async function updateWorkspaceChat(id: string, patch: WorkspaceChatPatch): Promise<WorkspaceChat> {
  return invoke<WorkspaceChat>("update_workspace_chat", { id, patch });
}
export async function deleteWorkspaceChat(id: string): Promise<void> {
  return invoke("delete_workspace_chat", { id });
}
export async function listWorkspaceMessages(chatId: string): Promise<WorkspaceMessage[]> {
  return invoke<WorkspaceMessage[]>("list_workspace_messages", { chatId });
}
/** `chatId` null = the workspace default for new chats. */
export async function setChatMeetingIncluded(
  workspaceId: string,
  chatId: string | null,
  meetingId: string,
  included: boolean,
): Promise<void> {
  return invoke("set_chat_meeting_included", { workspaceId, chatId, meetingId, included });
}
/** Which meetings this chat leaves out (the saved truth; the pane also keeps a local mirror). */
export async function listChatMeetingPrefs(workspaceId: string, chatId: string): Promise<ChatMeetingPref[]> {
  return invoke<ChatMeetingPref[]>("list_chat_meeting_prefs", { workspaceId, chatId });
}
/** `kind` and `refId` are the two first parts of a `ContextBar.id` ("<kind>:<ref>[:<sub>]"). */
export async function setChatItemPref(chatId: string, kind: string, refId: string, pref: ChatItemPrefValue): Promise<void> {
  return invoke("set_chat_item_pref", { chatId, kind, refId, pref });
}
/** Pins and exclusions saved for this chat, so the context panel shows them after a reload. */
export async function listChatItemPrefs(chatId: string): Promise<ItemPref[]> {
  return invoke<ItemPref[]>("list_chat_item_prefs", { chatId });
}
/** The budget and window a new chat would use, before any chat exists (the default model's own). */
export async function getContextBudget(depth?: ContextDepth): Promise<ContextBudget> {
  return invoke<ContextBudget>("get_context_budget", { depth });
}
/** What this chat's model can use now; `tools_off` says which tools are off and why. */
export async function getChatCapabilities(chatId: string): Promise<ChatCapabilities> {
  return invoke<ChatCapabilities>("get_chat_capabilities", { chatId });
}
/**
 * What the first question of a workspace with no chat yet would carry: all its meetings, an empty question,
 * the default model's window. The same report a chat's preview gives, with the real meeting cards (`why` says why).
 */
export async function previewWorkspaceContext(workspaceId: string, depth?: ContextDepth): Promise<ContextReport> {
  return invoke<ContextReport>("preview_workspace_context", { workspaceId, depth });
}
/** The estimate shown before sending. */
export async function previewChatContext(chatId: string, question?: string): Promise<ContextReport> {
  return invoke<ContextReport>("preview_chat_context", { chatId, question });
}
/**
 * Returns as soon as the request is accepted, not when the answer is saved: the answer comes as
 * `workspace_chat_*` events carrying `requestId` (end, error, cancelled). `deeper` re-asks with
 * the deep budget ("Search deeper").
 */
export async function askWorkspace(
  chatId: string,
  question: string,
  requestId: string,
  deeper = false,
): Promise<void> {
  return invoke("ask_workspace", { chatId, question, requestId, deeper });
}
export async function cancelWorkspaceRequest(requestId: string): Promise<void> {
  return invoke("cancel_workspace_request", { requestId });
}
/** Saves `text` (what the person reviewed) as a document; the backend refuses text that cleaning would change. */
export async function saveAnswerToLibrary(messageId: number, title: string, text: string): Promise<string> {
  return invoke<string>("save_answer_to_library", { messageId, title, text });
}
/**
 * Adds `text` (what the person reviewed) to the workspace's instructions. The backend refuses it if
 * something the answer used has left the workspace, or if cleaning the text would change it.
 */
export async function addAnswerToInstructions(messageId: number, text: string): Promise<void> {
  return invoke("add_answer_to_instructions", { messageId, text });
}
export async function answerWorkspaceApproval(approvalId: string, allow: boolean): Promise<void> {
  return invoke("answer_workspace_approval", { approvalId, allow });
}

// == IPC: Live notes ==

export async function getMeetingNotes(meetingId: string): Promise<NoteDoc | null> {
  return invoke<NoteDoc | null>("get_meeting_notes", { meetingId });
}
export async function saveMeetingNotesEdit(meetingId: string, edit: NoteEdit): Promise<NoteDoc> {
  return invoke<NoteDoc>("save_meeting_notes_edit", { meetingId, edit });
}
export async function notetakerStart(meetingId: string): Promise<void> {
  return invoke("notetaker_start", { meetingId });
}
export async function notetakerStop(meetingId: string): Promise<void> {
  return invoke("notetaker_stop", { meetingId });
}
export async function notetakerUpdateNow(meetingId: string, confirmPrivate?: boolean): Promise<void> {
  // The yes is sent only after the window asked about a meeting kept out of AI.
  return invoke("notetaker_update_now", { meetingId, ...(confirmPrivate ? { confirmPrivate: true } : {}) });
}
/** "Keep going": adds the same amount to the cap. */
/** Pause the automatic runs (the meeting goes on). Rejects with the reason when it cannot. */
export async function notetakerPause(meetingId: string): Promise<void> {
  return invoke("notetaker_pause", { meetingId });
}
export async function notetakerResume(meetingId: string): Promise<void> {
  return invoke("notetaker_resume", { meetingId });
}
export async function briefPause(meetingId: string): Promise<void> {
  return invoke("brief_pause", { meetingId });
}
export async function briefResume(meetingId: string): Promise<void> {
  return invoke("brief_resume", { meetingId });
}
/** What "Automatic" is for a provider (or the active one when null), to say before turning on. */
export async function getAutomaticModel(provider: string | null = null): Promise<AutomaticModel | null> {
  return invoke<AutomaticModel | null>("get_automatic_model", { provider });
}
/** The person has seen "now uses an online provider": it will not be said again. */
export async function notetakerDismissMoved(meetingId: string): Promise<void> {
  return invoke("notetaker_dismiss_moved", { meetingId });
}
export async function briefDismissMoved(meetingId: string): Promise<void> {
  return invoke("brief_dismiss_moved", { meetingId });
}
export async function notetakerContinue(meetingId: string, confirmPrivate?: boolean): Promise<void> {
  return invoke("notetaker_continue", { meetingId, ...(confirmPrivate ? { confirmPrivate: true } : {}) });
}
/** The run's true state now (a reopened window reads this, then follows the events). */
export async function getNotetakerState(meetingId: string): Promise<NotetakerState> {
  return invoke<NotetakerState>("get_notetaker_state", { meetingId });
}
export async function getBriefState(meetingId: string): Promise<BriefState> {
  return invoke<BriefState>("get_brief_state", { meetingId });
}
export async function getNotetakerSettings(): Promise<NotetakerSettings> {
  return invoke<NotetakerSettings>("get_notetaker_settings");
}
/** A patch: only the fields present change. Returns the merged settings. */
export async function setNotetakerSettings(patch: Partial<NotetakerSettings>): Promise<NotetakerSettings> {
  return invoke<NotetakerSettings>("set_notetaker_settings", { patch });
}

// == IPC: Brief ==

export async function getMeetingBrief(meetingId: string): Promise<BriefSheet | BriefHistoryOnly | null> {
  return invoke<BriefSheet | BriefHistoryOnly | null>("get_meeting_brief", { meetingId });
}
export async function briefStart(meetingId: string): Promise<void> {
  return invoke("brief_start", { meetingId });
}
export async function briefStop(meetingId: string): Promise<void> {
  return invoke("brief_stop", { meetingId });
}
export async function briefRefresh(meetingId: string): Promise<void> {
  return invoke("brief_refresh", { meetingId });
}
export async function briefContinue(meetingId: string): Promise<void> {
  return invoke("brief_continue", { meetingId });
}
export async function getBriefSettings(): Promise<BriefSettings> {
  return invoke<BriefSettings>("get_brief_settings");
}
/** A patch: only the fields present change. Returns the merged settings. */
export async function setBriefSettings(patch: Partial<BriefSettings>): Promise<BriefSettings> {
  return invoke<BriefSettings>("set_brief_settings", { patch });
}

// == IPC: Workspace memory ==

export async function getMemorySettings(): Promise<MemorySettings> {
  return invoke<MemorySettings>("get_memory_settings");
}
/** A patch: only the fields present change. Returns the merged settings. */
export async function setMemorySettings(patch: Partial<MemorySettings>): Promise<MemorySettings> {
  return invoke<MemorySettings>("set_memory_settings", { patch });
}

/** The last automatic suggestion run of this workspace that added nothing (failed, skipped, found nothing new), or null (a later one added suggestions, or it was dismissed). */
export async function getMemoryAutoRun(workspaceId: string): Promise<MemoryAutoRun | null> {
  const f = await invoke<MemoryAutoRun | null>("get_memory_auto_run", { workspaceId });
  return f && typeof f.reason === "string" && f.reason ? f : null;
}
export async function dismissMemoryAutoRun(workspaceId: string): Promise<void> {
  await invoke<void>("dismiss_memory_auto_run", { workspaceId });
}

export async function listMemory(workspaceId: string): Promise<MemoryItem[]> {
  return invoke<MemoryItem[]>("list_memory", { workspaceId });
}
/** A new item under a new id; `status` is "saved" when absent (the person typed it). */
export interface MemoryCreate {
  workspace_id: string;
  /** Nothing in the transcript matched it ("Couldn't match this to the transcript"). */
  unsupported?: boolean;
  kind: MemoryItem["kind"];
  title: string;
  text: string;
  source_meeting?: string | null;
  source_ms?: number | null;
  status?: MemoryItem["status"];
}
export async function createMemory(input: MemoryCreate): Promise<MemoryItem> {
  return invoke<MemoryItem>("create_memory", { input });
}
/** Changes an item that exists; a forgotten id rejects with "not_found". */
export async function updateMemory(
  id: string,
  patch: Partial<Pick<MemoryItem, "kind" | "title" | "text" | "status">>,
): Promise<MemoryItem> {
  return invoke<MemoryItem>("update_memory", { id, patch });
}
export async function deleteMemory(id: string): Promise<void> {
  return invoke("delete_memory", { id });
}
/** One AI call proposing up to 8 items (status "suggested"); nothing is saved until resolved. */
export async function suggestMemory(workspaceId: string, meetingId: string, confirmPrivate?: boolean): Promise<MemoryItem[]> {
  return invoke<MemoryItem[]>("suggest_memory", { workspaceId, meetingId, ...(confirmPrivate ? { confirmPrivate: true } : {}) });
}
export async function resolveMemory(
  id: string,
  action: "save" | "dismiss",
  patch?: Partial<Pick<MemoryItem, "kind" | "title" | "text">>,
): Promise<void> {
  return invoke("resolve_memory", { id, action, patch });
}

// == IPC: Talking points ==

export async function listTalkingPoints(workspaceId: string): Promise<TalkingPoint[]> {
  return invoke<TalkingPoint[]>("list_talking_points", { workspaceId });
}
/** Everything a new note starts with, in one call (nothing is ever on for a moment and then turned off). */
export interface TalkingPointContent {
  doc_json: string;
  markdown: string;
  plain_text: string;
  in_context: boolean;
}
/** Creates a note in one atomic call, with the AI-context flag explicit. */
export async function createTalkingPoint(workspaceId: string, title: string, content: TalkingPointContent): Promise<TalkingPoint> {
  return invoke<TalkingPoint>("create_talking_point", { workspaceId, title, content });
}
/**
 * Changes only the fields given. With `expectedUpdatedAt` the backend refuses ("conflict")
 * when the note changed since; a note deleted elsewhere is refused with "not_found".
 */
export async function patchTalkingPoint(
  id: string,
  patch: TalkingPointPatch,
  expectedUpdatedAt?: number,
): Promise<TalkingPoint> {
  return invoke<TalkingPoint>("patch_talking_point", { id, patch, expectedUpdatedAt });
}
export async function deleteTalkingPoint(id: string): Promise<void> {
  return invoke("delete_talking_point", { id });
}
export async function copyTalkingPoint(id: string, workspaceId: string): Promise<TalkingPoint> {
  return invoke<TalkingPoint>("copy_talking_point", { id, workspaceId });
}
export async function reorderTalkingPoints(workspaceId: string, ids: string[]): Promise<void> {
  return invoke("reorder_talking_points", { workspaceId, ids });
}
export async function getPointProgress(meetingId: string, pointId: string): Promise<PointProgress | null> {
  return invoke<PointProgress | null>("get_point_progress", { meetingId, pointId });
}
export async function savePointProgress(meetingId: string, pointId: string, said: PointSaid[]): Promise<void> {
  return invoke("save_point_progress", { meetingId, pointId, said });
}
/** The "only this meeting" copy of a note's document (TipTap JSON text), or null. */
export async function getMeetingPointEdit(meetingId: string, pointId: string): Promise<string | null> {
  return invoke<string | null>("get_meeting_point_edit", { meetingId, pointId });
}
/** `doc` null removes the meeting-only copy. */
export async function saveMeetingPointEdit(
  meetingId: string,
  pointId: string,
  doc: string | null,
): Promise<void> {
  return invoke("save_meeting_point_edit", { meetingId, pointId, doc });
}

/** Settings files that were unreadable at start. Returned once. */
export function takeStoreRecovery(): Promise<StoreRecovery[]> {
  return invoke<StoreRecovery[]>("take_store_recovery");
}

// == IPC: Use NexQ in other AI apps ==

/** The switch, the workspace limit and what each app has now. */
export function getMcpStatus(): Promise<McpStatus> {
  return invoke<McpStatus>("get_mcp_status");
}
/** Let other AI apps read the meetings (`workspaceIds` empty: all workspaces). */
export function setMcpAccess(enabled: boolean, workspaceIds: string[]): Promise<void> {
  return invoke("set_mcp_access", { enabled, workspaceIds });
}
/** Add NexQ's meetings server to one app's configuration (merged, backed up first). */
export function installMcpApp(app: McpAppId): Promise<McpChange> {
  return invoke<McpChange>("install_mcp_app", { app });
}
/** Take NexQ's meetings server out of one app's configuration. */
export function removeMcpApp(app: McpAppId): Promise<McpChange> {
  return invoke<McpChange>("remove_mcp_app", { app });
}

// == MEETING STATS ==

/** The Stats view: `scope` is "all" or a workspace id; the period is the calendar month, quarter or year up to today. */
export async function getMeetingStats(scope: string, period: StatsPeriod): Promise<StatsReport> {
  return invoke<StatsReport>("get_meeting_stats", { scope, period });
}

/** The quiet line on the home: this month's meetings, hours and open action items. */
export async function getStatsLine(scope: string): Promise<StatsLine> {
  return invoke<StatsLine>("get_stats_line", { scope });
}

/** Tell the Rust side the UI language (tray menu and tooltip text). Returns the code now in effect. */
export async function setUiLanguage(language: string): Promise<string> {
  return invoke<string>("set_ui_language", { language });
}
