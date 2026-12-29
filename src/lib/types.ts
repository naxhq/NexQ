// ============================================================================
// NexQ TypeScript Types — Single source of truth
// All types mirror Rust structs. Other sub-PRDs IMPORT from here only.
// ============================================================================

import type { Notice } from "./codedText";

// == AUDIO TYPES ==

export type AudioSource = "Mic" | "System" | "SystemReference" | "Room";

// == MEETING MODE TYPES ==

export type AudioMode = "online" | "in_person";
export type AIScenario = "team_meeting" | "lecture" | "interview" | "webinar" | "oral_exam" | "custom" | `custom_${string}`;
/** "remote_tag": a person on the other side of an online call (id `them:S1`). */
export type SpeakerSource = "fixed" | "diarization" | "room" | "remote_tag";

export interface AudioDevice {
  id: string;
  name: string;
  is_input: boolean;
  is_default: boolean;
}

export interface AudioDeviceList {
  inputs: AudioDevice[];
  outputs: AudioDevice[];
}

export interface AudioLevel {
  source: AudioSource;
  level: number;
  peak: number;
}

export interface IpolicyStatus {
  active: boolean;
  was_drifted: boolean;
  current_device?: string;
}

// == TRANSCRIPT TYPES ==

export interface TranscriptSegment {
  id: string;
  text: string;
  speaker: Speaker;
  speaker_id?: string;
  /**
   * Diarization tag of the line's speaker ("S1", "S2"...). On a remote-party
   * line of an online meeting, `speaker` stays "Them" and the tag tells the
   * people on the other side apart (named via `them:<tag>` speakers).
   */
  speaker_tag?: string;
  timestamp_ms: number;
  is_final: boolean;
  confidence: number;
  /**
   * Saved meetings only: the line as edited. `text` is the original and never changes; what a line
   * reads as is `edited_text ?? text` (see `transcriptText.ts`). Absent when not edited.
   */
  edited_text?: string | null;
  edited_at?: string | null;
  /** The line is left out of everything that reads the transcript (exports, summaries, search). */
  hidden?: boolean;
  /** A speaker label replacing `speaker` (and its tag). */
  edited_speaker?: string | null;
  /**
   * Saved meetings: the line was given to this person of the meeting (their speaker key, as in `meeting_speakers`:
   * `them:S8`, `speaker_1`). `speaker_id` and `speaker_tag` stay as saved; read the line with `lineIdentity`.
   */
  edited_speaker_key?: string | null;
  /**
   * Frontend only (never saved): while interim words extend a final line,
   * this is the displayed text. AI requests may snapshot it as interim;
   * `text` keeps the finalized words for persistence.
   */
  pending_text?: string;
  /**
   * Live events only (never saved): the STT provider's own turn detection
   * (Cartesia, Deepgram Flux). "eager_end": the speaker has probably
   * finished; "resumed": they kept talking after that; "end": they finished.
   * Absent for providers without turn detection.
   */
  turn?: TurnSignal;
}

/** Mirrors `TurnSignal` in src-tauri/src/stt/provider.rs. */
export type TurnSignal = "eager_end" | "resumed" | "end";

export type Speaker = "User" | "Interviewer" | "Them" | "Unknown";

// == MEETING TYPES ==

export interface Meeting {
  id: string;
  title: string;
  start_time: string; // ISO 8601
  end_time: string | null;
  duration_seconds: number | null;
  transcript: TranscriptSegment[];
  ai_interactions: AIInteraction[];
  summary: string | null;
  config_snapshot: MeetingConfig | null;
  audio_mode?: AudioMode;
  ai_scenario?: AIScenario;
  /** Home workspace of the meeting ("general" when absent). */
  workspace_id?: string;
  /** Only in the answer of `start_meeting`, when the meeting was filed somewhere other than asked. */
  workspace_notice?: string;
  /** The code of `workspace_notice` in the "backend" catalog and its values. */
  workspace_notice_code?: string;
  workspace_notice_params?: Record<string, unknown>;
  speakers?: SpeakerIdentity[];
  bookmarks?: MeetingBookmark[];
  topic_sections?: TopicSection[];
  action_items?: ActionItem[];
  noise_preset?: string;
  /** How the recording keeps You and Them. Only present when the meeting has a recording. */
  recording_layout?: RecordingLayout;
  /** Pinned with "Keep": retention never removes or trims it. Sent only when true. */
  keep_forever?: boolean;
  /** Kept out of AI: never sent to any model (chats, summaries, suggestions, other AI apps). Sent only when true. */
  ai_private?: boolean;
  /** Set when retention deleted the transcript ("Transcript removed after 1 month"). */
  transcript_removed_note?: string;
  /** Set when retention moved the recording to the trash ("Recording removed after 1 week"). */
  recording_removed_note?: string;
}

// == RETENTION ==

/** How long something is kept. Mirrors `Period` in src-tauri/src/retention/mod.rs. */
export type RetentionPeriod = "forever" | "1y" | "3m" | "1m" | "1w" | "1d";

/** `retention` in config.json (and the argument of `preview_retention`). Mirrors `RetentionSettings`. */
export interface RetentionConfig {
  audio: RetentionPeriod;
  transcripts: RetentionPeriod;
  /** When a transcript expires, delete the whole meeting instead. */
  deleteMeeting: boolean;
}

/** What a run removes, or would remove now. Mirrors `Totals` in src-tauri/src/retention/mod.rs. */
export interface RetentionTotals {
  audio_meetings: number;
  audio_files: number;
  audio_bytes: number;
  transcript_meetings: number;
  transcript_segments: number;
  transcript_bytes: number;
  deleted_meetings: number;
  deleted_bytes: number;
  failed: number;
  /** Meetings a run changed (a preview sends none). Absent in a run from an older build. */
  meeting_ids?: string[];
  /** The part of `meeting_ids` that no longer exists. */
  deleted_meeting_ids?: string[];
}

/**
 * How a recording keeps the two sides. `mixed`: one mono track (every meeting
 * recorded before the split). `split`: You on channel 0, Them on channel 1.
 */
export type RecordingLayout = "mixed" | "split";

export interface RecordingInfo {
  path: string;
  size_bytes: number;
  duration_ms: number;
  waveform_path: string;
  offset_ms: number;
  waveform_data?: WaveformData | null;
  layout: RecordingLayout;
}

export interface WaveformData {
  sample_rate: number;
  duration_ms: number;
  peaks: [number, number][];
}

export interface MeetingConfig {
  stt_provider: string;
  llm_provider: string;
  llm_model: string;
  recording_enabled: boolean;
}

export interface MeetingSummary {
  id: string;
  title: string;
  start_time: string;
  end_time: string | null;
  duration_seconds: number | null;
  segment_count: number;
  has_summary: boolean;
  audio_mode?: AudioMode;
  ai_scenario?: AIScenario;
  /** Home workspace ("general" when absent). */
  workspace_id?: string;
  speaker_count?: number;
  /** Pinned with "Keep" (sent only when true). */
  keep_forever?: boolean;
  /** Kept out of AI: never sent to any model (sent only when true). */
  ai_private?: boolean;
}

// == SPEAKER TYPES ==

export interface SpeakerIdentity {
  id: string;
  display_name: string;
  source: SpeakerSource;
  color?: string;
  stats: SpeakerStats;
  /** Set by speaker memory when the speaker is a person you named before. */
  person_id?: string;
  suggested_person_id?: string;
  /**
   * Overlay only, never saved: speaker memory matched this speaker with a person while the meeting runs.
   * The name and color shown are the person's; `placeholder` is what the speaker was called before.
   */
  live_match?: LiveMatch;
  /** Overlay only: "John?", a fair match that waits for a yes or a no. */
  live_suggestion?: LivePersonRef;
  /** Overlay only: the user named this speaker, so no match touches it. */
  typed?: boolean;
  /**
   * Frontend only, never saved: all lines of this speaker were moved to the person with this speaker-store
   * id ("Actually this is Alice"). A speaker joined away is hidden from every list but kept, so Undo brings it back.
   */
  joined_into?: string;
}

/** A person speaker memory matched with a live speaker. */
export interface LivePersonRef {
  id: string;
  name: string;
  color: string;
  /** The user's own voice ("You"). */
  is_self: boolean;
}

export interface LiveMatch extends LivePersonRef {
  /** `high`: matched by voice. `confirmed`: the user said yes to "John?". */
  band: "high" | "confirmed";
  placeholder: string;
  placeholder_color?: string;
}

/** `speaker_person_matched`: a live speaker was matched with a person, offered one, or the offer ended. */
export interface SpeakerPersonMatchedEvent {
  speaker_id: string;
  band: "high" | "mid" | "none";
  person: LivePersonRef | null;
  score: number | null;
}

export interface SpeakerStats {
  segment_count: number;
  word_count: number;
  talk_time_ms: number;
  last_spoke_ms: number;
}

// == MEETING FEATURE TYPES ==

export interface MeetingBookmark {
  id: string;
  timestamp_ms: number;
  segment_id?: string;   // Optional anchor to a specific transcript segment
  note?: string;
  created_at: string;
}

export interface TopicSection {
  /** Stable for a chapter: a rename arrives again with the same id and replaces the section. */
  id: string;
  title: string;
  start_ms: number;
  end_ms?: number;
  /** Set by live events (the live notes' Topic blocks); a late event of an ended meeting is ignored. */
  meeting_id?: string;
}

export interface ActionItem {
  id: string;
  text: string;
  assignee_speaker_id?: string;
  timestamp_ms: number;
  completed: boolean;
}

// == SCENARIO TYPES ==

export interface ScenarioTemplate {
  id: string;
  name: string;
  description: string;
  system_prompt: string;
  summary_prompt: string;
  is_custom: boolean;
}

export interface NoisePreset {
  id: string;
  name: string;
  vad_sensitivity: number;
  noise_gate_db: number;
  description: string;
}

// == AI/LLM TYPES ==

export interface AIInteraction {
  id: string;
  meeting_id: string;
  mode: IntelligenceMode;
  question_context: string;
  response: string;
  model: string;
  provider: string;
  latency_ms: number;
  timestamp: string;
}

/** Mirrors Rust `MeetingChatMessage`: one saved "Ask this meeting" message. */
export interface MeetingChatMessage {
  id: string;
  meeting_id: string;
  role: "user" | "assistant";
  content: string;
  /** The model that answered (assistant rows). */
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  /** Unix milliseconds. */
  created_at: number;
}

export type IntelligenceMode =
  | "Assist"
  | "WhatToSay"
  | "Shorten"
  | "FollowUp"
  | "Recap"
  | "AskQuestion"
  | "MeetingSummary"
  | "ActionItemsExtraction"
  | "BookmarkSuggestions"
  | "MeetingAsk";

export interface StreamSource {
  title: string;
  url: string;
}

export interface AIResponse {
  id: string;
  content: string;
  mode: IntelligenceMode;
  timestamp: number;
  pinned: boolean;
  model: string;
  provider: string;
  latency_ms: number;
  sources?: StreamSource[];
  /** Click → last token, measured in the UI (ms). */
  total_ms?: number;
  /** Click → first visible words (ms). */
  first_token_ms?: number;
  /** The transcript scope the answer was asked with, when not the default. */
  scope_label?: string | null;
  /** The transcript lines the answer was asked about, when the user picked some. */
  about?: SelectionAbout;
  /** Notes and tools the answer used, shown as chips at its end (see `SourceChip`). */
  source_chips?: SourceChip[];
  /** Why sources were not used, or only partly, shown with the answer. */
  source_notices?: string[];
}

export interface ModelInfo {
  id: string;
  name: string;
  provider: string;
  context_window: number | null;
}

// == OPENROUTER ENRICHED MODEL ==

export interface OpenRouterModelPricing {
  prompt: number;              // USD per 1M tokens
  completion: number;
  image?: number;
  cache_read?: number;
  cache_write?: number;
}

export interface OpenRouterModel {
  id: string;
  name: string;
  provider_name: string;
  description: string;
  created: number;
  context_length: number | null;
  max_completion_tokens: number | null;
  pricing: OpenRouterModelPricing;
  is_free: boolean;
  modality: string;
  input_modalities: string[];
  output_modalities: string[];
  tokenizer: string;
  supports_tools: boolean;
  supports_reasoning: boolean;
  supports_web_search: boolean;
}

export interface CompletionStats {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  latency_ms: number;
}

// == LLM PROVIDER TYPES ==

export type LLMProviderType =
  | "ollama"
  | "lm_studio"
  | "openai"
  | "anthropic"
  | "groq"
  | "gemini"
  | "openrouter"
  | "custom"
  | "claude_cli"
  | "antigravity_cli"
  | "codex_cli"
  | "opencode_cli";

/**
 * How much a provider's model thinks before answering. "auto" sends nothing
 * (the provider's own default); the others map to each API's own parameter.
 */
export type ThinkingSetting = "auto" | "off" | "low" | "high";

/** Auth mode for a user-supplied (custom) LLM endpoint. */
export type CustomLlmAuthType = "none" | "bearer" | "api_key";

export interface LLMProviderConfig {
  type: LLMProviderType;
  name: string;
  base_url: string;
  requires_api_key: boolean;
  is_local: boolean;
}

// == CLI AGENT TYPES: Claude, Antigravity, Codex, OpenCode ==

/** The CLI agent providers; serialised as the provider id (Rust `CliAgentKind`). */
export type CliAgentKind = "claude_cli" | "antigravity_cli" | "codex_cli" | "opencode_cli";

/**
 * Mirrors Rust `ClaudeAuthStatus`: the account of a CLI agent. For Claude the
 * output of `claude auth status`; for Codex `auth_method` is "chatgpt" or
 * "api_key" and `subscription_type` the ChatGPT plan; Antigravity reports
 * "google" with no email or plan; OpenCode reports "opencode" (a provider is
 * signed in) with no email or plan.
 */
export interface ClaudeAuthStatus {
  logged_in: boolean;
  auth_method: string;
  subscription_type: string | null;
  email: string | null;
  /** How the login is billed: only a claude.ai login with a plan uses the subscription. */
  login: ClaudeLogin;
}

/** Mirrors Rust `ClaudeLogin`. */
export type ClaudeLogin = "logged_out" | "subscription" | "api_billed";

/** Mirrors Rust `ClaudeCliStatus` (`claude_cli_status` command). */
export interface ClaudeCliStatus {
  installed: boolean;
  binary_path: string | null;
  /** null when not installed or the `--version` probe failed. */
  version: string | null;
  /** null when not installed or the `auth status` probe failed. */
  auth: ClaudeAuthStatus | null;
  /** Not installed, but an npm install (`claude.cmd`) was found: NexQ needs the native installer. */
  npm_only: boolean;
  /**
   * Claude: the oldest Claude Code NexQ can launch ("2.1.259"), set only when it
   * is installed, its version is known and older than that. OpenCode: the release
   * line NexQ is tested with ("1.19.x"), set when another release is installed.
   * null otherwise, and always for Codex and Antigravity.
   */
  required_version: string | null;
  /** OpenCode: the release line NexQ is tested with ("1.19.x"), always; the only place the pin is written. */
  tested_release?: string | null;
}

/**
 * Mirrors Rust `CliAgentStatus` (`cli_agent_status` command): what a CLI agent's
 * installation and login look like. `ClaudeCliStatus` is its Claude shape.
 */
export interface CliAgentStatus extends ClaudeCliStatus {
  kind: CliAgentKind;
}

/**
 * Mirrors Rust `ClaudeCliConfig` (`set_claude_cli_config` / `set_cli_agent_config`):
 * the model settings of one CLI agent. Antigravity ignores the efforts (they are part
 * of its model ids) and both thinking flags; Codex ignores the thinking flags, takes
 * efforts up to "ultra" where its model offers them, and an empty model means "the
 * first one the CLI lists".
 */
export interface ClaudeCliConfig {
  fast_model: string;
  /** "low" | "medium" | "high" | "xhigh" | "max" ("ultra" too for Codex) */
  fast_effort: string;
  deep_model: string;
  deep_effort: string;
  /** Extended thinking on the Fast tier (and utility calls). Off = fastest replies. */
  fast_thinking: boolean;
  /** Extended thinking on the Deep tier. */
  deep_thinking: boolean;
  /** Provider id used when Claude is unavailable; null = no fallback. */
  fallback_provider: string | null;
  /** Model used on the fallback provider; null = its first listed model. */
  fallback_model: string | null;
}

/**
 * Mirrors Rust `ClaudeModelInfo`: one model a CLI agent offers (`claude_cli_models`,
 * `cli_agent_models`). Shared by all three CLI agents: Antigravity lists one entry per
 * model id with no effort; Codex lists its own efforts and `default_effort`.
 */
export interface ClaudeModelInfo {
  /** What `--model` takes: an alias ("sonnet") or a pinned id ("claude-opus-4-8"). */
  value: string;
  /** The model id the value resolves to today. */
  resolved_model: string;
  display_name: string;
  description: string;
  supports_effort: boolean;
  /** Accepted efforts, lowest first; empty without effort support. */
  effort_levels: string[];
  /** The effort the model uses when none is asked for (Codex reports one); absent otherwise. */
  default_effort?: string;
  /**
   * Whether the model reads images, when the agent says so (OpenCode reports it per model).
   * Absent: the agent does not say, so an image is sent anyway.
   */
  takes_images?: boolean;
}

/** Mirrors Rust `AgentFallbackPayload` (payload of `agent_fallback`). */
export interface AgentFallbackEvent {
  /** Short reason, e.g. "not logged in", "usage limit reached". */
  reason: string;
  /** Display name of the provider now answering, e.g. "Ollama"; empty when a
   *  usage limit was hit and no fallback provider is configured. */
  provider: string;
}

/** Mirrors Rust `SessionUsage`: cumulative estimate for one session scope. */
export interface SessionUsage {
  /** Uncached prompt tokens. */
  input_tokens: number;
  /** Prompt tokens read from the prompt cache. */
  cache_read_tokens: number;
  /** Prompt tokens written to the prompt cache. */
  cache_write_tokens: number;
  /** Output tokens, thinking included. */
  output_tokens: number;
  /** The part of `output_tokens` spent thinking. */
  thinking_tokens: number;
  cost_usd: number;
  /** Answered requests. */
  requests: number;
  /** Sum of every request's wall time (ms). */
  total_latency_ms: number;
  /** Sum of every request's time to its first words (ms). */
  total_first_token_ms: number;
  last_latency_ms: number;
  /** When the last answered request started (ms since epoch); 0 = none yet. */
  last_request_at_ms: number;
}

/** Mirrors Rust `AgentSessionStatus` (payload of `agent_session_status`). */
export interface AgentSessionStatus {
  scope: "live" | "past" | "utility";
  meeting_id: string | null;
  tier: "fast" | "deep";
  state: "starting" | "ready" | "busy" | "error" | "closed";
  model: string;
  /** Readable reason for `error`. */
  detail: string | null;
  /**
   * Classified cause of `detail`: "rate_limited" | "not_logged_in" |
   * "not_installed" | "outdated" | "context_overflow" | "crashed" | "no_model" | "other".
   * Set with `detail`.
   */
  error_kind: string | null;
  /** The with-sources session (notes folders, MCP tools), not the plain one. */
  with_sources: boolean;
  /**
   * For a running with-sources session that came up without something: the
   * servers that did not start and the sources left out ("Mira didn't start,
   * so its tools aren't available"). `null` when all is in.
   */
  sources_notice: string | null;
  /** The code and values of `sources_notice` (a key of the backend catalog), so it shows in the user's language. */
  sources_notice_code?: string | null;
  sources_notice_params?: Record<string, unknown> | null;
  /** Cumulative usage of the whole scope (all tiers). */
  usage: SessionUsage;
}

// == DEEPGRAM CONFIG ==

export interface DeepgramConfig {
  /**
   * Model: "nova-3" | "nova-2" | "nova" | "enhanced" | "base" | "whisper-large" | etc.,
   * or a Flux model ("flux-general-en", "flux-general-multi") with turn detection.
   */
  model: string;
  smart_format: boolean;
  interim_results: boolean;
  /** Endpointing silence threshold in ms (10–5000). null = disabled. */
  endpointing: number | null;
  punctuate: boolean;
  /**
   * Tell remote speakers apart (diarization; only on the remote party / room audio, never the You mic).
   * Derived from `SpeakersSetting` (lib/speakers.ts) and set only through it: on when speakers are on
   * and not "only on this PC".
   */
  diarize: boolean;
  profanity_filter: boolean;
  numerals: boolean;
  dictation: boolean;
  vad_events: boolean;
  keyterms: string[];
}

/**
 * Telling the people on the other side apart (Settings > Speakers & People). Names voices on
 * Them / the Room as Speaker 1, 2, ...; You is always You. Off by default.
 */
export interface SpeakersSetting {
  enabled: boolean;
  /** "Only on this PC": never ask an online service (Deepgram gets diarize=false). Default is "Best available". */
  localOnly: boolean;
  /**
   * "Recognize people I've named" (3.5.0): keeps a voice signature on this PC for each person you name, so
   * the same voice is named again in later meetings. Off by default; a config saved before it reads as off.
   */
  recognizePeople: boolean;
}

// == SPEAKER MEMORY (people you have named) ==

/** One row of Settings > People. */
export interface PersonInfo {
  id: string;
  name: string;
  color: string;
  /** The user's own voice: listed first, learned from the microphone of online meetings, kept until "Forget everyone". */
  is_self: boolean;
  /** 2, 3... for people who share a name with an earlier person; null for the first. */
  suffix: number | null;
  meetings: number;
  /** Start time of the last meeting the person was in. */
  last_heard: string | null;
  positive_prints: number;
  seconds: number;
  /** 0-100: how reliably NexQ recognizes this voice (samples, seconds of speech and how well the samples agree). */
  confidence: number;
  /** The numbers behind `confidence`: voice samples, effective seconds of speech (each sample counts at most 60 s), and agreement 0-100 (null with fewer than 2 samples). */
  confidence_parts: { samples: number; seconds: number; agreement: number | null };
  /** When the person was added (the "Newest" sort); null for people from before it was recorded. */
  created_at: string | null;
}

export interface PersonMeeting {
  meeting_id: string;
  title: string;
  start_time: string;
  duration_ms: number | null;
  /** The speaker's name in that meeting ("Speaker 2", "Lucia"). */
  speaker_label: string | null;
  /** How long that speaker talked in that meeting. */
  talk_ms: number | null;
  /** A voice sample of this person comes from this meeting. */
  voice_learned: boolean;
}

export interface PersonRef {
  id: string;
  name: string;
  color: string;
  /** The user's own voice ("You"). */
  is_self: boolean;
}

/** A person a speaker's name might mean ("Same Jack as in ...?"). */
export interface PersonCandidate {
  person_id: string;
  name: string;
  color: string;
  /** How alike the voices are, 0 to 1; null when either has no voice signature. */
  similarity: number | null;
  last_meeting_title: string | null;
  last_meeting_date: string | null;
  meetings: number;
}

/** What a meeting's speaker is, as far as speaker memory knows. */
export interface SpeakerPeople {
  speaker_id: string;
  person: PersonRef | null;
  /** "John?": a possible person (a middling voice match). */
  suggested: PersonRef | null;
  match_score: number | null;
  /** Named with a name several people share: pick one. */
  pending: PersonCandidate[];
}

export interface PersonResolution {
  enabled: boolean;
  has_print: boolean;
  /** The name could be a person's (not "Speaker 2", not "You"): without a voice signature "Find this voice" is offered. */
  can_learn?: boolean;
  candidates: PersonCandidate[];
  auto_link: string | null;
  /** The speaker was renamed away from this name: naming it again links the person back with no question. */
  restores?: boolean;
}

/** How a rename teaches speaker memory. */
export type PersonChoice =
  | { kind: "auto" | "new" | "skip" }
  | { kind: "person"; person_id: string };

export interface RenameOutcome {
  person_id: string | null;
  created: boolean;
  needs_choice: boolean;
}

// == GROQ CONFIG ==

export interface GroqConfig {
  /** Model ID: "whisper-large-v3" | "whisper-large-v3-turbo" */
  model: string;
  /** ISO 639-1 language code. Empty = auto-detect. */
  language: string;
  /** Sampling temperature (0.0–1.0). 0 = deterministic. */
  temperature: number;
  /** Response format: "json" | "verbose_json" | "text" */
  response_format: string;
  /** Timestamp granularities: ["segment"] | ["word"] | ["segment","word"] */
  timestamp_granularities: string[];
  /** Optional prompt to guide style/spelling (up to 224 tokens). */
  prompt: string;
  /** Batch segment duration in seconds (how much audio to accumulate). */
  segment_duration_secs: number;
}

// == STT PROVIDER TYPES ==

export type STTProviderType =
  | "whisper_cpp"
  | "deepgram"
  | "whisper_api"
  | "azure_speech"
  | "azure_mai_streaming"
  | "groq_whisper"
  | "cartesia"
  | "web_speech"
  | "gigaam"
  | "sherpa_onnx"
  | "ort_streaming"
  | "windows_native"
  | "parakeet_tdt";

// == LOCAL STT ENGINE TYPES ==

export type LocalSTTEngine = "gigaam" | "whisper_cpp" | "sherpa_onnx" | "ort_streaming" | "parakeet_tdt" | "moonshine";

export interface LocalSTTModelInfo {
  id: string;
  engine: string;
  name: string;
  size_bytes: number;
  accuracy_rating: number;
  speed_rating: number;
  is_streaming: boolean;
  is_downloaded: boolean;
  /** Licence, memory and languages; absent for models that predate the picker details. */
  info?: LocalSTTModelDetails;
  /** Added by the user from their own file: can be removed, nothing published about it. */
  custom?: boolean;
  /** "Check speed on this PC" can run it (false for SenseVoice, which runs in a separate program). */
  can_check_speed?: boolean;
}

/** One published error rate. Mirrors `PublishedWer` in model_registry.rs. */
export interface PublishedWer {
  /** "WER" or "CER". */
  metric: string;
  /** Dataset and split as the source names them. */
  dataset: string;
  percent: number;
  /** Decoding detail the number depends on; may be empty. */
  note: string;
  /** Name of the page or paper that states it. */
  source: string;
  source_url: string;
}

/** Mirrors `ModelInfo` in src-tauri/src/stt/local_engines/model_registry.rs. */
export interface LocalSTTModelDetails {
  license: string;
  license_url: string;
  /** Memory one running copy needs, in MB; each side of a meeting runs its own. */
  ram_mb: number;
  /** Streams text while the person talks: usable in a live meeting. */
  live: boolean;
  /** Two-letter language codes it transcribes; empty means English only (unless `languages_known` is false). */
  languages: string[];
  /** Where `ram_mb` comes from (measured, published, or estimated). */
  ram_source?: string;
  /** False for a model the user added: its languages are not known ("Unknown"). Absent means known. */
  languages_known?: boolean;
  /** Published error rates; empty when nothing was published for this model. */
  benchmarks?: PublishedWer[];
}

/** What "Check speed on this PC" found. Mirrors `SpeedCheck` in stt/local_engines/validate.rs. */
export interface SpeedCheckResult {
  engine: string;
  model_id: string;
  /** Decoding time over audio time (below 1 is faster than real time). */
  rtf: number;
  audio_secs: number;
  decode_secs: number;
  load_secs: number;
  live_capable: boolean;
  verdict: "keeps_up_live" | "too_slow_for_live" | "files_only";
}

/** A model the user added. Mirrors `ImportedModel` in commands/model_commands.rs. */
export interface ImportedModel {
  engine: string;
  model_id: string;
  name: string;
  live: boolean;
  kind: string;
}

export type ModelSortKey = "recommended" | "accuracy" | "speed" | "size" | "name";
export type ModelAvailability = "all" | "live" | "files";

/** How the local model list is sorted and filtered; remembered between visits. */
export interface ModelPickerPrefs {
  sort: ModelSortKey;
  /** "any", "multilingual", or a language code such as "es". */
  language: string;
  availability: ModelAvailability;
  downloadedOnly: boolean;
}

/** Minutes of idleness after which unused models are freed; 0 means never. */
export type ModelIdleMinutes = 0 | 5 | 10 | 30;

export interface LocalSTTEngineInfo {
  engine: string;
  name: string;
  description: string;
  models: LocalSTTModelInfo[];
}

export interface WhisperDualPassConfig {
  shortChunkSecs: number;
  longChunkSecs: number;
  pauseSecs: number;
}

/** The speaker model behind "Tell speakers apart on this PC" (mirrors SpeakerModelStatus in Rust). */
export interface SpeakerModelStatus {
  engine: string;
  model_id: string;
  display_name: string;
  size_bytes: number;
  downloaded: boolean;
}

export interface ModelDownloadProgress {
  engine: string;
  model_id: string;
  downloaded_bytes: number;
  total_bytes: number;
  percent: number;
  status: "downloading" | "verifying" | "extracting" | "complete" | "error" | "cancelled";
  /** Why a download failed (status "error"): the English text, its code in backend.json and the values. */
  message?: string;
  code?: string;
  params?: Record<string, unknown>;
}

export interface STTProviderConfig {
  type: STTProviderType;
  name: string;
  requires_api_key: boolean;
  is_local: boolean;
}

// == TWO-PARTY AUDIO MODEL ==

export type PartyRole = "You" | "Them";

export interface PartyAudioConfig {
  role: PartyRole;
  device_id: string;
  is_input_device: boolean;
  stt_provider: STTProviderType;
  local_model_id?: string;
  /** GigaAM streaming chunk duration for this audio source; defaults to 160 ms. */
  gigaam_context_ms?: 160 | 320 | 640;
  /**
   * Transcription language for this side only (an STT_LANGUAGES value, "auto"
   * included). Absent means the shared transcription language, as in configs
   * saved before this setting.
   */
  language?: string;
}

export interface MeetingAudioConfig {
  you: PartyAudioConfig;
  them: PartyAudioConfig;
  recording_enabled: boolean;
  preset_name: string | null;
  audio_mode?: AudioMode;
  noise_preset?: string;
}

/** Which side of a meeting a capture belongs to (`audio_capture_status`). */
export type CaptureSide = "you" | "them";

/** Rust `CaptureState`: reconnecting, back (maybe on another device), or gone for now (it keeps trying). */
export type CaptureState = "recovering" | "recovered" | "lost";

/**
 * A capture side lost its device mid-meeting and reconnects on its own
 * (Rust `CaptureStatus`, event `audio_capture_status`). `message` is empty
 * when there is nothing to tell the user.
 */
export interface AudioCaptureStatus {
  side: CaptureSide;
  state: CaptureState;
  device: string;
  message: string;
  /** The code of `message` in the "backend" catalog and its values (see backendMessage.ts); absent for a message with none. */
  code?: string;
  params?: Record<string, unknown>;
}

/**
 * Which audio "Them" listens to (Rust `ThemAudioSource`). `app` is one app by
 * executable name (never a process id); `name` is only what the picker showed.
 * A config saved before this setting is `{ mode: "all" }`.
 */
export type ThemAudioSource =
  | { mode: "all" }
  | { mode: "call_app_auto" }
  | { mode: "app"; exe: string; name?: string | null };

/** Whether this PC can capture one app (Rust `PerAppSupport`). `reason` explains when it can't. */
export interface PerAppSupport {
  supported: boolean;
  reason: string | null;
  /** The code of `reason` in the backend catalog: the window shows it in its own language. */
  reason_code?: string | null;
}

/** A row of the app picker (Rust `AudioApp`): a running call app or an app playing audio. */
export interface AudioApp {
  exe: string;
  name: string;
  call_app: boolean;
  playing: boolean;
  /** PNG data URI of the app's icon, when Windows gave one. */
  icon: string | null;
}

/**
 * How "Them"'s source is doing (Rust `ThemSourceStatus`, event `them_source_status`).
 * `all`: everything is captured (`note` says why when a per-app mode fell back).
 * `capturing`: the app is. `no_audio`: it runs but is silent. `closed`: it isn't running.
 */
export interface ThemSourceStatus {
  mode: "all" | "call_app_auto" | "app";
  state: "all" | "capturing" | "no_audio" | "closed";
  app_name: string | null;
  exe: string | null;
  note: string | null;
  /** The code and values of `note` in the backend catalog: the window shows it in its own language. */
  note_code?: string | null;
  note_params?: Record<string, unknown> | null;
  /** The source was chosen for this meeting only (the quick switcher). */
  meeting_only: boolean;
}

export interface AudioSessionInfo {
  pid: number;
  process_name: string;
  display_name: string;
  device_name: string;
  is_active: boolean;
}

// == CONTEXT TYPES ==

export interface ContextResource {
  id: string;
  name: string;
  file_type: ContextFileType;
  file_path: string;
  size_bytes: number;
  token_count: number;
  preview: string;
  loaded_at: string;
  chunk_count?: number;
  index_status?: string;
  last_indexed_at?: string;
  /** `missing` = the file is gone (the row is kept); `loading` = text is still being read. */
  status?: "ready" | "loading" | "missing";
}

export type ContextFileType = "pdf" | "txt" | "md" | "docx" | "xlsx" | "note";

/** `get_workspace_note`: a note as the edit dialog shows it (mirrors `NoteText` in Rust). */
export interface NoteText {
  title: string;
  text: string;
}

export interface TokenBudget {
  total: number;
  limit: number;
  segments: TokenBudgetSegment[];
}

export interface TokenBudgetSegment {
  label: string;
  tokens: number;
  color: string;
  category: "resume" | "jd" | "notes" | "transcript" | "system" | "headroom";
}

// == QUESTION DETECTION ==

export interface DetectedQuestion {
  text: string;
  confidence: number;
  timestamp_ms: number;
  source: Speaker;
  /** The event only: diarization tag ("S2") of the person who asked, when their line had one. */
  speaker_tag?: string;
  /**
   * Frontend only: speaker-store key of the person who asked (`them:S2`, `speaker_0`). A key, never a name:
   * the name is looked up when the card is drawn and when an answer is asked for (see `questionAsker.ts`).
   */
  speakerKey?: string | null;
}

// == CONFIG TYPES ==

export type ThemeMode = "dark" | "light" | "system";

export interface AppConfig {
  theme: ThemeMode;
  stt_provider: STTProviderType;
  llm_provider: LLMProviderType;
  llm_model: string;
  mic_device_id: string | null;
  system_device_id: string | null;
  recording_enabled: boolean;
  auto_trigger: boolean;
  auto_summary: boolean;
  context_window_seconds: number;
  start_on_login: boolean;
  data_directory: string;
  first_run_completed: boolean;
  hotkeys: HotkeyConfig;
}

/** In-meeting action keys (the global shortcuts are separate settings). */
export interface HotkeyConfig {
  mode_assist: string;
  mode_say: string;
  mode_shorten: string;
  mode_followup: string;
  mode_recap: string;
  mode_ask: string;
}

// == APP STATE TYPES ==

export type AppView = "launcher" | "overlay" | "wizard" | "settings";

export interface StreamState {
  isStreaming: boolean;
  currentContent: string;
  currentMode: IntelligenceMode | null;
  error: string | null;
  latency_ms: number | null;
}

// == IPC EVENT PAYLOAD TYPES ==

export interface SpeechOwner {
  meeting_id: string;
  /** Native generation. Web Speech has its own recognizer lifetime. */
  capture_id?: number;
}

export interface TranscriptUpdateEvent extends SpeechOwner {
  segment: TranscriptSegment;
}

// Every llm_stream_* payload carries the request_id of the generation it
// belongs to, so listeners only react to their own stream.

export interface StreamIdentity {
  request_id: string | null;
  /** Set only for a live generation. Past-meeting jobs have their own consumers. */
  meeting_id?: string | null;
}

export interface StreamTokenEvent extends StreamIdentity {
  token: string;
}

export interface StreamStartEvent extends StreamIdentity {
  mode: IntelligenceMode;
  model: string;
  provider: string;
  system_prompt: string;
  user_prompt: string;
  include_transcript: boolean;
  include_rag: boolean;
  include_instructions: boolean;
  include_question: boolean;
  // Enriched metadata
  temperature: number;
  rag_query: string | null;
  rag_chunks: RagChunkInfo[];
  rag_chunks_filtered: number;
  rag_total_candidates: number;
  transcript_window_seconds: number;
  transcript_segments_count: number;
  transcript_segments_total: number;
  /** The Claude session that answered ("live:<meeting>:fast"...); null on the stateless path. */
  session_key: string | null;
  /** The transcript scope the user picked ("Last 5 min"...); null for the action's default. */
  scope_label: string | null;
}

export interface StreamEndEvent extends StreamIdentity {
  total_tokens: number;
  latency_ms: number;
  /** True when the user stopped the stream; a normal stop, not an error. */
  cancelled: boolean;
  /** The request's actual token usage, when the provider reported it. */
  usage?: StreamUsage | null;
}

/** Mirrors Rust `StreamUsage`: actual token usage of one request. */
export interface StreamUsage {
  /** Uncached prompt tokens (all prompt tokens for providers without a cache). */
  input_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  /** Output tokens, thinking included. */
  output_tokens: number;
  thinking_tokens: number;
  /** This request's cost estimate, when known. */
  cost_usd: number | null;
  /** From the request's start until its first words (ms), when measured. */
  first_token_ms: number | null;
}

/** Payload of `llm_stream_thinking`: the model is thinking before it answers (once per request). */
export type StreamThinkingEvent = StreamIdentity;

export interface StreamErrorEvent extends StreamIdentity {
  message: string;
}

export interface StreamSourcesEvent extends StreamIdentity {
  sources: StreamSource[];
}

/** Transcript segment sent with generate_assist. */
export interface AssistTranscriptSegment {
  /**
   * Stable segment id. A Claude session sends each segment once by id, and
   * bookmark suggestions cite it. Missing only for legacy callers.
   */
  id?: string;
  text: string;
  speaker: string;
  timestamp_ms: number;
}

export interface GenerateAssistOptions {
  /** Captured at the live action, before assembling its transcript. */
  liveMeetingId?: string;
  /** Identifies the stream; defaults to crypto.randomUUID(). */
  requestId?: string;
  /** Segments to use instead of the live transcript store. */
  transcriptSegments?: AssistTranscriptSegment[];
  /** Past meeting this generation belongs to: routes it to that meeting's Claude session. */
  pastMeetingId?: string;
  /** Transcript scope picked by the user; omitted (or `default`) keeps the action's own window. */
  scope?: ResolvedScope | null;
  /** Images pasted into Ask; only Claude (subscription) and OpenCode can carry them (OpenCode drops them for a text-only model). */
  images?: ImageAttachment[];
  /**
   * The Knowledge / Tools pills as they are when the user asks. Leave it out for an
   * automatic answer (Auto-Answer, summaries, action items, bookmark
   * suggestions): those never use sources.
   */
  sources?: SourceToggles;
  /**
   * Transcript lines the user picked ("ask about these"), by segment id. The
   * backend looks them up in the transcript snapshot and sends them fenced as
   * quoted data; `customQuestion` is then only what the user typed about them.
   */
  selectedSegmentIds?: string[];
  /**
   * An automatic summary of a finished meeting: runs beside the user's own
   * questions instead of taking the one answer slot (a question asked meanwhile is
   * not refused). Honoured only for `MeetingSummary` with `pastMeetingId`.
   */
  background?: boolean;
  /**
   * The summary prompt of the scenario the meeting was held with. Honoured only for `MeetingSummary`: the
   * backend writes the summary as it describes (plain headings, the transcript's language), and ignores it when
   * blank. Leave it out for the standard summary.
   */
  summaryPrompt?: string;
  /**
   * The person said yes in the window that asked about a meeting kept out of AI. The backend refuses a request
   * about a private `pastMeetingId` without it (and refuses it in the background even with it).
   */
  confirmPrivate?: boolean;
  /**
   * The person who asked the question being answered, as the speaker store names them now. Leave it out
   * and a live Assist answer looks the asker up from the question panel (`askedByForRequest`). Never
   * sent for a past meeting.
   */
  askedBy?: string;
}

/** What a meeting action (summary, action items, bookmarks) is run with after the window asked about a private meeting. */
export interface PrivateRunOptions {
  confirmPrivate?: boolean;
}

/** What a request was about, when the user picked transcript lines for it. */
export interface SelectionAbout {
  /** The picked lines (segment ids). */
  segmentIds: string[];
  /** How many bubbles that is in the transcript, as the user counted them. */
  count: number;
}

/** One image sent with a question. Mirrors Rust `cli_agent::protocol::ImageAttachment`. */
export interface ImageAttachment {
  /** `image/png`, `image/jpeg`, `image/gif` or `image/webp`. */
  media_type: string;
  /** Base64 of the file, without a `data:` prefix. */
  data: string;
}

// == CONTEXT SCOPE (which part of the meeting a user action focuses on) ==

/** Mirrors Rust `context_scope::ScopeKind`. */
export type ContextScopeKind = "default" | "since_last_any" | "since_last_same" | "minutes" | "all";

/** The scope selected in the overlay picker (persisted in configStore). */
export interface ContextScopeSetting {
  kind: ContextScopeKind;
  /** Minutes for `minutes` (1–120); kept while another kind is selected. */
  minutes: number;
}

/** A scope resolved at request time. Mirrors Rust `context_scope::ResolvedScope`. */
export interface ResolvedScope {
  kind: ContextScopeKind;
  /** Epoch ms of the first segment to focus on (`since_*`, `minutes`). */
  since_ms: number | null;
  minutes?: number;
  label: string;
}

export type QuestionDetectedEvent = DetectedQuestion & SpeechOwner;

export interface AudioLevelEvent {
  source: AudioSource;
  level: number;
  peak: number;
}

// == AI CALL LOG TYPES ==

export type LogEntryStatus =
  | "sending"
  | "streaming"
  | "complete"
  | "error"
  | "cancelled";

export type LogFilterKind = IntelligenceMode | "all" | "errors";

export interface LogEntry {
  id: string;
  timestamp: number;
  mode: IntelligenceMode;
  provider: string;
  model: string;
  status: LogEntryStatus;
  // Lifecycle timestamps
  startedAt: number;
  firstTokenAt: number | null;
  completedAt: number | null;
  // Token accounting
  totalTokens: number | null;
  latencyMs: number | null;
  /** Actual usage from the stream end, when the provider reported it. */
  usage?: StreamUsage | null;
  /** The Claude session that answered ("live:<meeting>:fast"...); null on the stateless path. */
  sessionKey?: string | null;
  /** The transcript scope the user picked ("Last 5 min"...); null for the action default. */
  scopeLabel?: string | null;
  /** Nothing has arrived for a long time; late tokens or the end still revive the entry. */
  stalled?: boolean;
  // Content
  responseContent: string;
  responseContentClean: string;
  // Actual prompt data (from backend stream start event)
  actualSystemPrompt: string;
  actualUserPrompt: string;
  // Context source flags (from backend)
  includeTranscript: boolean;
  includeRag: boolean;
  includeInstructions: boolean;
  includeQuestion: boolean;
  // Enriched metadata (from StreamStartEvent)
  temperature: number | null;
  ragQuery: string | null;
  ragChunks: RagChunkInfo[];
  ragChunksFiltered: number;
  ragTotalCandidates: number;
  transcriptWindowSeconds: number | null;
  transcriptSegmentsCount: number | null;
  transcriptSegmentsTotal: number | null;
  // Legacy fields (kept for backward compat, empty for new entries)
  snapshotTranscript: string;
  snapshotContext: string;
  reconstructedSystemPrompt: string;
  // Error
  errorMessage: string | null;
}

// == RAG / CONTEXT INTELLIGENCE TYPES ==

export type ContextStrategy = "stuffing" | "local_rag" | "gemini_cache";

export interface RagConfig {
  enabled: boolean;
  embedding_model: string;
  ollama_url: string;
  batch_size: number;
  chunk_size: number;
  chunk_overlap: number;
  splitting_strategy: string;
  top_k: number;
  search_mode: string;
  similarity_threshold: number;
  semantic_weight: number;
  include_transcript: boolean;
  embedding_dimensions: number;
}

export interface RagIndexStatus {
  total_files: number;
  indexed_files: number;
  total_chunks: number;
  total_tokens: number;
  last_indexed_at: string | null;
}

export interface RagSearchResult {
  chunk_id: string;
  text: string;
  score: number;
  normalized_score: number;
  source_file: string;
  chunk_index: number;
  source_type: string;
}

export interface RagChunkInfo {
  source: string;
  chunk_index: number;
  text: string;
  normalized_score: number;
  raw_score: number;
}

export interface OllamaEmbeddingStatus {
  connected: boolean;
  models: string[];
}

export interface RagIndexProgressEvent {
  file_id?: string;
  file_name?: string;
  chunks_done?: number;
  chunks_total?: number;
  files_done?: number;
  files_total?: number;
  status: string;
}

export interface OllamaPullProgressEvent {
  status: string;
  total: number;
  completed: number;
}

export interface TranscriptIndexedEvent {
  chunks_added: number;
}

// == AI ACTION CONFIG TYPES ==

export interface ActionConfig {
  id: string;
  name: string;
  mode: string;
  visible: boolean;
  systemPrompt: string;
  isDefaultPrompt: boolean;

  includeTranscript: boolean;
  includeRagChunks: boolean;
  includeCustomInstructions: boolean;
  includeDetectedQuestion: boolean;
  webSearch: boolean;

  transcriptWindowSeconds: number | null; // null = use global default
  ragTopK: number | null;
  temperature: number | null;

  isBuiltIn: boolean;
}

export interface GlobalDefaults {
  transcriptWindowSeconds: number;
  temperature: number;
  questionDetection: boolean;
  autoTrigger: boolean;
}

export interface InstructionPresets {
  tone: string | null;
  format: string | null;
  length: string | null;
  opinion: string | null;
}

export interface AllActionConfigs {
  globalDefaults: GlobalDefaults;
  customInstructions: string;
  instructionPresets: InstructionPresets;
  actions: Record<string, ActionConfig>;
}

// == STT CONNECTION STATUS ==

export interface STTConnectionStatusEvent {
  provider: string;
  party: string;
  status: "connecting" | "connected" | "error" | "disconnected" | "reconnecting";
  message?: string;
}

// == Translation ==

export type TranslationProviderType = "microsoft" | "google" | "deepl" | "opus-mt" | "llm";

export type TranslationDisplayMode = "inline" | "hover";

export interface TranslationResult {
  segment_id?: string;
  original_text: string;
  translated_text: string;
  source_lang: string;
  target_lang: string;
  provider: string;
}

export interface TranslationLanguage {
  code: string;
  name: string;
  native_name?: string;
}

export interface TranslationConnectionStatus {
  connected: boolean;
  language_count: number;
  response_ms: number;
  error?: string;
  /** The code of `error` in the "backend" catalog and its values, so the line reads in the user's language. */
  error_code?: string | null;
  error_params?: Record<string, unknown> | null;
}

export interface BatchTranslationProgress {
  meetingId: string;
  completed: number;
  total: number;
  targetLang: string;
}

export interface TranslationConfig {
  provider: TranslationProviderType;
  targetLang: string;
  sourceLang: string;
  displayMode: TranslationDisplayMode;
  autoTranslateEnabled: boolean;
  selectionToolbarEnabled: boolean;
  cacheEnabled: boolean;
}

// == OPUS-MT Models ==

export interface OpusMtModelDefinition {
  model_id: string;
  display_name: string;
  source_lang: string;
  source_name: string;
  target_lang: string;
  target_name: string;
  size_bytes: number;
  encoder_url: string;
  decoder_url: string;
  tokenizer_url: string;
  config_url: string;
  quality_rating: number;
  target_prefix: string;
}

export interface OpusMtModelStatus {
  definition: OpusMtModelDefinition;
  is_downloaded: boolean;
  is_active: boolean;
}

// == TRAY TYPES ==

export type TrayState = "idle" | "recording" | "muted" | "stealth" | "ai_processing" | "indexing";

/** What NexQ does when an app starts a call (mirrors `AppPolicy` in meeting_detect/rules.rs). */
export type AppPolicy = "ask" | "auto" | "off";

/** Whether meeting detection works here (mirrors `DetectionSupport` in meeting_detect/mod.rs). */
export interface MeetingDetectionSupport {
  available: boolean;
  /** Why not: "no_pipewire" (Linux), "macos_too_old" (before macOS 14). */
  reason: "no_pipewire" | "macos_too_old" | null;
  /** Calls in a browser tab can be recognized. */
  browser_tabs: boolean;
  /** Why not in browser tabs: "macos_permission", "wayland". */
  browser_note: "macos_permission" | "wayland" | null;
}

/**
 * Meeting detection settings (mirrors `MeetingDetectionConfig` in meeting_detect/rules.rs).
 * Settings saved by v3.1.0 had one boolean per app (`zoom: true`); `normalizeMeetingDetection`
 * turns them into `app_policies` (true = ask, false = off).
 */
export interface MeetingDetectionConfig {
  enabled: boolean;
  /** App id (`MEETING_APPS`) -> what to do. */
  app_policies: Record<string, AppPolicy>;
  /** End a meeting started from a detected call when the call ends. */
  end_when_call_ends: boolean;
  /** Seconds before an unanswered prompt goes away (0 = until the call ends). */
  auto_dismiss_secs: number;
  /** AI scenario for meetings started from the prompt. */
  default_scenario: AIScenario;
  /** Seconds between checks (1–60, default 3). */
  check_interval_secs: number;
}

/** How NexQ reaches the network (mirrors `ProxyMode` in net/config.rs). */
export type ProxyMode = "system" | "none" | "manual";

/**
 * Proxy setting for every outgoing connection (mirrors `ProxyConfig` in
 * net/config.rs). The password is not here: it is kept in the OS credential
 * store by `setProxyPassword`.
 */
export interface ProxyConfig {
  mode: ProxyMode;
  /** `http://host:port`, `https://...`, `socks5://...` or `host:port`. */
  url: string;
  username: string;
  /** Hosts that skip the proxy, separated by commas or spaces. */
  bypass: string;
}

/** What "Test connection" found (mirrors `ProxyTestResult`). */
export interface ProxyTestResult {
  ok: boolean;
  /** `direct`, or the proxy as `host:port`. */
  via: string;
  status: number | null;
  latency_ms: number;
  error: string | null;
  /** The code of `error` in the backend catalog (with its values), so it shows in the user's language. */
  error_code?: string | null;
  error_params?: Record<string, unknown> | null;
}

/** One calendar link, without its secret (mirrors `FeedStatus` in calendar/mod.rs). */
export interface CalendarFeedStatus {
  slot: number;
  /** The host and the end of the link: `calendar.google.com/…a1b2`. */
  masked: string;
  /** When it was last read (RFC 3339), or null before the first read. */
  last_updated: string | null;
  /** What went wrong at the last read; the old events stay. */
  error: string | null;
  /** The code of `error` in the "backend" catalog and its values, so the line reads in the user's language. */
  error_code?: string | null;
  error_params?: Record<string, unknown> | null;
  events: number;
}

/** The calendars added (mirrors `CalendarStatus`). */
export interface CalendarStatus {
  feeds: CalendarFeedStatus[];
  max_feeds: number;
}

/** The event running now or the next one (mirrors `NextEvent`). Its link is opened by the backend, by `id`. */
export interface NextCalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  in_progress: boolean;
  has_join: boolean;
  /** "zoom" | "teams" | "google_meet" | "webex" | ... , or null for a plain link. */
  join_app: string | null;
  join_app_name: string | null;
}

/** A call in progress in another app (mirrors `DetectedMeeting`). */
export interface DetectedMeeting {
  /** An app id of `MEETING_APPS`: "zoom", "teams", "google_meet", "goto"... */
  app: string;
  app_name: string;
  title: string | null;
  /** The executable that holds the call ("zoom.exe", or the browser the tab is in). */
  exe?: string | null;
}

/** Payload of `meeting_detected` / `get_detected_meeting` (mirrors `MeetingPromptInfo`). */
export interface MeetingPromptInfo {
  meeting: DetectedMeeting;
  auto_dismiss_secs: number;
  default_scenario: AIScenario;
}

/** The pill the meeting-prompt window turns into (mirrors `IslandPill` in meeting_detect/mod.rs). */
export interface IslandPill {
  /** `started`: "Meeting started"; `ending`: "Call ended", with a countdown. */
  phase: "started" | "ending";
  meeting_id: string;
  app: string;
  app_name: string;
  title: string | null;
  /** Milliseconds left of the countdown (`ending` only). */
  ends_in_ms: number | null;
}

/** Mirrors `LogInfo` in log_commands.rs. */
export interface LogInfo {
  /** Folder holding nexq.log and its rotated copies. */
  dir: string;
  /** Full path of the current log file. */
  file: string;
  verbose: boolean;
}

/** Mirrors `StealthSupport` in stealth_commands.rs. */
export interface StealthSupport {
  supported: boolean;
  /** Caveat to show next to the toggle, if any. */
  note: string | null;
  /** The code of `note` in the backend catalog, so it shows in the user's language. */
  note_code?: string | null;
}

/** Mirrors `PortalState` in portal_shortcuts.rs. "off": the X11 plugin holds the global keys;
 *  "pending": Wayland, not bound yet; "active": the desktop portal holds them. */
export type PortalState = "off" | "pending" | "active";

/** Mirrors `BoundShortcut` in portal_shortcuts.rs. */
export interface BoundShortcut {
  id: string;
  /** As the desktop describes it ("Ctrl+M" on KDE, "Press <Control>m" on GNOME); empty without a key. */
  trigger: string;
}

/** Mirrors `PortalShortcuts` in portal_shortcuts.rs: the `portal_shortcuts_changed` payload. */
export interface PortalShortcuts {
  state: PortalState;
  shortcuts: BoundShortcut[];
}

/** Mirrors `WantedShortcut` in portal_shortcuts.rs. */
export interface WantedShortcut {
  id: string;
  /** What it does, in the person's language: the desktop's dialog shows it. */
  description: string;
  /** The suggested key, in the XDG shortcuts format (`CTRL+m`). */
  preferred_trigger: string;
}

/** Mirrors `PortalShortcutPressed` in portal_shortcuts.rs. */
export interface PortalShortcutPressed {
  id: string;
}

export interface RecentMeeting {
  id: string;
  title: string;
  startTime: string;
  duration: number;
}

// == UPDATER TYPES ==

export interface UpdateInfo {
  version: string;
  body: string | null;
  date: string | null;
  /** Installed from a .deb or .rpm: it updates by installing the newer package, so the update is only announced. */
  package_install: boolean;
}

export interface UpdateDownloadProgress {
  chunk_length: number;
  content_length: number | null;
}

export interface UpdateDownloadFailed {
  message: string;
  code?: string;
  params?: Record<string, unknown>;
}

/** Frontend-only event: updater preferences changed in some window. */
export interface UpdaterPrefsChangedEvent {
  autoUpdate: boolean;
  skippedVersion: string | null;
}

/** Frontend-only event: the overlay window took over the active meeting. */
export interface OverlayMeetingReadyEvent {
  meetingId: string;
}

/**
 * Frontend-only event (`nexq:line_speaker_changed`, never sent to Rust): one window gave transcript lines to
 * another person by hand, or took that back. The other window keeps its own transcript and saves it too,
 * so it must hold the same speakers before it writes anything.
 */
export interface LineSpeakerChangedEvent {
  /** The window that made the change (it ignores its own echo). */
  origin: string;
  /** The segment ids of the lines (a bubble can hold several). */
  ids: string[];
  /** The speaker the lines were given, or null: the detected speaker is put back. */
  to: { speaker_id: string; speaker_tag?: string } | null;
  /** A person made for these lines, for a window that does not know it yet. */
  person?: { id: string; name: string; color: string; source: "remote_tag" | "diarization" };
  /**
   * All lines of one person were moved to another ("All lines of Speaker 2"), or that was taken back
   * (`undone`). The other window holds the same join. `ids` is empty and `to` null for it.
   */
  join?: {
    from: { speaker_id: string; speaker_tag?: string };
    to: { speaker_id: string; speaker_tag?: string };
    undone?: boolean;
  };
  /** The engine on the Them side changed how voices are told apart: joins stop catching new lines. */
  freeze?: boolean;
}

/** Frontend-only event: a window finished `endMeetingFlow`. */
export interface WindowMeetingEndedEvent {
  window: string;
  /** The meeting that ended (absent for a demo). */
  meetingId?: string;
  /**
   * The meeting was ended in every window (tray Stop, update restart): the
   * overlay reports too, and what follows waits for both.
   */
  everyWindow?: boolean;
}

/** Mirrors `TitleChanged` in `src-tauri/src/meeting_title.rs` (event `meeting_title_changed`). */
export interface MeetingTitleChangedEvent {
  meeting_id: string;
  title: string;
}

/** A file format of the automatic export. */
export type AutoExportFormat = "markdown" | "srt" | "vtt" | "json";

/**
 * Automatic export after each meeting (off by default). Only `enabled` and `formats` are saved in
 * config.json. `folder` is a display copy of the folder the backend keeps ("" = none chosen yet):
 * it is never saved, and Rust never reads a folder from here.
 */
export interface AutoExportConfig {
  enabled: boolean;
  folder: string;
  formats: AutoExportFormat[];
}

/** What `get_export_folder` returns (mirrors `ExportFolderInfo` in meeting_commands.rs). */
export interface ExportFolderInfo {
  /** The folder the backend keeps, if one is chosen. */
  folder: string | null;
}

// == PERSONAL SOURCES (notes folders + MCP servers) ==
// Mirror `src-tauri/src/sources/config.rs` and `commands/sources_commands.rs`
// field for field. Secret values never live in these: a secret env var or
// header has no value here and sits in Windows Credential Manager.

/**
 * What one answer may use of its meeting's workspace: the two overlay pills, Knowledge (named
 * `library` here: documents, notes and folders of the workspace's Library) and Tools (its MCP
 * servers). A pill that is off is a lock. Mirrors Rust `sources::config::SourceToggles`; the old
 * name of `library` was `notes`.
 */
export interface SourceToggles {
  library: boolean;
  tools: boolean;
}

/** A folder of the meeting's Library; `used` unless it is switched off in Settings. Mirrors Rust `AssistFolder`. */
export interface AssistFolder {
  label: string;
  used: boolean;
}

/** A tool server of the meeting's workspace. Mirrors Rust `AssistServer`. */
export interface AssistServer {
  label: string;
  allowed_tools: number;
  total_tools: number;
  /** Switched on, signed in and with an allowed tool. */
  usable: boolean;
}

/** What the Knowledge and Tools pills cover for one meeting's workspace. Mirrors Rust `AssistSources`. */
export interface AssistSources {
  workspace_id: string;
  documents: number;
  notes: number;
  folders: AssistFolder[];
  servers: AssistServer[];
}

export interface NotesFolder {
  id: string;
  label: string;
  path: string;
  enabled: boolean;
}

export type McpTransport =
  | { type: "stdio"; command: string; args: string[] }
  | { type: "http"; url: string; header_names: string[] };

export interface EnvVar {
  name: string;
  /** `null` exactly when `secret`. */
  value: string | null;
  secret: boolean;
}

export interface McpTool {
  /** The server's own tool name, e.g. `kb_search`. */
  name: string;
  /** `mcp__<key>__<name>`. */
  full_name: string;
  allowed: boolean;
  /** The server marks the tool read-only (it may then run without asking). */
  read_only_hint?: boolean;
  /** The server marks the tool as one that can destroy or overwrite things. */
  destructive_hint?: boolean;
}

export interface McpCheckStatus {
  ok: boolean;
  tool_count: number;
  /** Why the check failed, in English. */
  error: string | null;
  /** The code of `error` in the backend catalog, and its values; a status saved by an older version has none. */
  error_code?: string | null;
  error_params?: Record<string, unknown> | null;
  /** What a look at the server alone found, shown after the reason (also a code). */
  cause_code?: string | null;
  cause_params?: Record<string, unknown> | null;
  checked_at_ms: number;
}

export interface McpServer {
  id: string;
  /** Fixed at creation: the server's name in the generated mcp-config. */
  key: string;
  label: string;
  transport: McpTransport;
  enabled: boolean;
  env: EnvVar[];
  tools: McpTool[];
  last_check: McpCheckStatus | null;
  needs_sign_in: boolean;
}

export interface PersonalSourcesConfig {
  notes_folders: NotesFolder[];
  mcp_servers: McpServer[];
  /** The one-time note about tool permissions was shown. */
  mcp_notice_seen: boolean;
}

/** What `repair_personal_sources` did with servers and folders that were saved twice. */
export interface SourcesRepairResult {
  config: PersonalSourcesConfig;
  merged_servers: number;
  merged_folders: number;
}

export interface NotesFolderInfo {
  exists: boolean;
  md_count: number;
  /** The walk stopped at its entry limit: `md_count` is a lower bound. */
  truncated: boolean;
  /** Why this folder can't be a notes folder (a whole drive, NexQ's private files, the user's home). */
  problem: string | null;
  /** The code of `problem`, already turned into `problem` in the user's language by `inspectNotesFolder`. */
  problem_code?: string | null;
}

/** One name/value row of the server form (an env var or an HTTP header). */
export interface FormPair {
  name: string;
  /** A secret left blank on an existing server keeps its saved value. */
  value: string;
}

export interface McpServerForm {
  /** `null` for a new server. */
  id: string | null;
  /** The existing server's key; `null` for a new server. */
  key: string | null;
  label: string;
  /** For HTTP only the `url` is read: header names come from `headers`. */
  transport: McpTransport;
  env: FormPair[];
  headers: FormPair[];
}

/** A server in Claude Code's own config, for the import picker. */
export interface ClaudeCodeMcpServer {
  name: string;
  /** `node s.js`, or the URL. */
  summary: string;
  /** `"stdio"` | `"http"`; `"unsupported"` when it can't be imported. */
  transport: string;
  /** An OAuth server Claude Code signs in to itself: imported off. */
  needs_sign_in: boolean;
  /** Why it can't be imported at all (SSE, a malformed entry). */
  unsupported: string | null;
  /** The code and values of `unsupported`; `listClaudeCodeMcpServers` already turns them into `unsupported`. */
  unsupported_code?: string | null;
  unsupported_params?: Record<string, unknown> | null;
}

/** Mirrors Rust `sources::activity::SourceKind`. */
export type SourceKind = "notes" | "tool" | "notice";

/** A source an answer used, shown as a chip at its end. */
export interface SourceChip {
  kind: SourceKind;
  label: string;
  /** The full path of a note, so the chip can open it (`openSourceFile`). */
  path: string | null;
}

/** One line about the sources while an answer streams, with the chip it leaves. */
export interface SourceActivity {
  kind: SourceKind;
  label: string;
  chip: SourceChip | null;
  /** Only the chip is new: the tool call it belongs to ended well. No line of its own. */
  chip_only?: boolean;
  /** The code and values of `label` (a key of the backend catalog); `label` is then the English text. */
  code?: string | null;
  params?: Record<string, unknown> | null;
}

/**
 * `llm_stream_activity`: an activity line of the answer `request_id`. It can
 * arrive before that answer's `llm_stream_start` (a notice that the sources
 * could not be used), so hold it by request id.
 */
export interface StreamActivityEvent extends StreamIdentity {
  activity: SourceActivity;
}

// ============================================================================
// Workspaces (mirrors Rust `workspace/types.rs`; spec 2026-11-24-workspaces-design.md)
// Timestamps are Unix epoch milliseconds unless a field says otherwise.
// ============================================================================

/** What a workspace points at in the library. */
export type WorkspaceItemKind = "document" | "folder" | "server";

/** Library row health: `missing` = file gone (row is kept), `off` = switched off globally in Settings. */
export type LibraryStatus = "ready" | "indexing" | "missing" | "off" | "error";

/** A workspace in the rail: counts and last activity included. */
export interface WorkspaceSummary {
  id: string;
  name: string;
  /** Optional emoji or icon key; the voiceprint is the real mark. */
  icon: string | null;
  /** One of the `WORKSPACE_HUES` ids (src/ui/hues), null = neutral. */
  color: string | null;
  description: string;
  include_general: boolean;
  keep_separate: boolean;
  default_scenario: AIScenario | null;
  /** The workspace new meetings start in (exactly one). */
  is_default: boolean;
  pinned: boolean;
  archived: boolean;
  sort: number;
  meeting_count: number;
  chat_count: number;
  item_count: number;
  /** Newest meeting, chat or edit; null when empty. */
  last_activity: number | null;
  created_at: number;
  updated_at: number;
}

/** One library entry as a workspace sees it (name, health and size resolved). */
export interface WorkspaceItem {
  workspace_id: string;
  kind: WorkspaceItemKind;
  ref_id: string;
  /** User label override; null = use `name`. */
  label: string | null;
  /** Resolved display name (file name, folder path, server name). */
  name: string;
  pinned: boolean;
  status: LibraryStatus;
  /** Why it is missing/off/errored, for the row's second line. A document's is its file type: `note` for text written in the app. */
  detail: string | null;
  tokens: number | null;
  added_at: number;
}

/** A workspace with everything its settings and Library panel need. */
export interface WorkspaceDetail extends WorkspaceSummary {
  /** Added to the AI instructions after the custom instructions. */
  instructions: string;
  /** "Suggest after meetings" for memory (off by default). */
  suggest_memory: boolean;
  /** The live brief runs in this workspace's meetings (off by default). */
  brief_enabled?: boolean;
  items: WorkspaceItem[];
}

export interface WorkspaceInput {
  /** Client-made UUID so the mark shown while creating is the real one (the backend makes one when absent). */
  id?: string;
  name: string;
  icon?: string | null;
  color?: string | null;
  description?: string;
  instructions?: string;
  /** New workspaces start with false. */
  include_general?: boolean;
  keep_separate?: boolean;
  default_scenario?: AIScenario | null;
}

export type WorkspacePatch = Partial<WorkspaceInput> & {
  pinned?: boolean;
  suggest_memory?: boolean;
  brief_enabled?: boolean;
};

/** What "Start from" takes besides the form: the form values and the two hidden settings of the source (`CloneInput` in Rust). */
export interface CloneWorkspaceInput extends WorkspaceInput {
  suggest_memory?: boolean;
  brief_enabled?: boolean;
}

/** A library item named by what it points to (`ItemRef` in Rust). */
export interface LibraryItemRef {
  kind: WorkspaceItemKind;
  ref_id: string;
}

/** What comes along when a workspace starts from another one (`CloneSelection` in Rust). Only saved memory ever copies. */
export interface CloneSelection {
  library: LibraryItemRef[];
  talking_point_ids: string[];
  memory_ids: string[];
  vocabulary: boolean;
}

/** One library item of a workspace in the "Bring over" list (`ContentsItem` in Rust). */
export interface WorkspaceContentsItem {
  kind: WorkspaceItemKind;
  ref_id: string;
  name: string;
  detail: string | null;
  label: string | null;
}

/** A talking point: its title, or the start of its text (`ContentsPoint` in Rust). */
export interface WorkspaceContentsPoint {
  id: string;
  text: string;
}

/** A saved memory entry (`ContentsMemory` in Rust). */
export interface WorkspaceContentsMemory {
  id: string;
  kind: string;
  title: string;
  text: string;
}

/** What a workspace holds that a new one can start with (`WorkspaceContents` in Rust). */
export interface WorkspaceContents {
  library: WorkspaceContentsItem[];
  talking_points: WorkspaceContentsPoint[];
  memory: WorkspaceContentsMemory[];
  vocabulary_count: number;
}

/** Deleting a workspace: move its meetings, chats and talking points to General, or delete them. */
export type DeleteWorkspaceMode = "move" | "delete";

/** A document, folder or MCP server, once, with the workspaces that use it. */
export interface LibraryItem {
  kind: WorkspaceItemKind;
  ref_id: string;
  name: string;
  status: LibraryStatus;
  detail: string | null;
  tokens: number | null;
  workspace_ids: string[];
  /** In no workspace (never added anywhere on its own). */
  unfiled: boolean;
}

/** Where a meeting's material comes from. `effective` is computed by Rust `scope_for` only. */
export interface MeetingScope {
  meeting_id: string;
  home: string;
  borrowed: string[];
  /** Workspaces whose material is used: home + borrowed + General when allowed. */
  effective: string[];
}

export interface WorkspaceMeetingPage {
  meetings: MeetingSummary[];
  total: number;
}

/** `workspaces_changed` */
export interface WorkspacesChangedEvent {
  workspace_id?: string | null;
}

// -- Search and index --------------------------------------------------------

export type PassageKind = "transcript" | "document" | "folder" | "talking_point";

export interface Passage {
  id: number;
  kind: PassageKind;
  ref_id: string;
  sub_ref: string | null;
  title: string;
  /** ms since the meeting started (see lib/time.ts). */
  start_ms: number | null;
  end_ms: number | null;
  text: string;
  tokens: number;
  occurred_at: number | null;
  /** Fused rank, higher is better. */
  score: number;
  /** 0..1, how well it matches the query (newer backends). */
  relevance?: number;
  /** A short excerpt around the match. */
  snippet?: string;
  /** [start, end) pairs in `snippet`, in UTF-16 offsets. */
  match_ranges?: Array<[number, number]>;
}

export interface SkippedFile {
  path: string;
  /** "Over 2 MB.", "Looks like a secret." ... (English; `reason_code` and `reason_params` say it in the user's language). */
  reason: string;
  reason_code?: string;
  reason_params?: Record<string, unknown>;
  /** The Library folder it belongs to, when the backend says so (else matched by path). */
  folder_id?: string | null;
}

/** What the index holds of one Library folder. Mirrors Rust `FolderIndexInfo`. */
export interface FolderIndexInfo {
  folder_id: string;
  /** Files indexed (not the ones skipped or that failed). */
  files: number;
  /** When the folder was last brought up to date; null when nothing is indexed. */
  indexed_at: number | null;
}

export interface IndexStatus {
  workspace_id: string;
  state: "idle" | "indexing" | "paused";
  done: number;
  total: number;
  passages: number;
  skipped: SkippedFile[];
  last_indexed_at: number | null;
  /** Each folder of the workspace: its indexed files and when it was last updated; absent from older backends. */
  folders?: FolderIndexInfo[];
}

/** `workspace_index_progress` */
export interface WorkspaceIndexProgressEvent {
  workspace_id: string;
  done: number;
  total: number;
  current: string | null;
  skipped: number;
}

// -- Context ladder ------------------------------------------------------------

/** The five layers of what an answer saw, in drawing order. */
/** "tools" never has a bar: connected tools are used when a question needs them, so they only show as a searched layer. */
export type ContextLayer = "instructions" | "meetings" | "documents" | "folders" | "conversation" | "tools";

/** One item of the context: bar width is `tokens`, height is `relevance`. */
export interface ContextBar {
  id: string;
  /** What the item is: meeting, meeting_list (the agent's list of meetings), document, folder, talking_point, memory, instructions, conversation. Absent from reports saved by older versions. */
  kind?: string;
  /** The item's id (a meeting, document, folder, talking point or memory id). */
  ref_id?: string;
  /** For a file of a folder: its path inside the folder. */
  sub_ref?: string | null;
  layer: ContextLayer;
  title: string;
  tokens: number;
  /** 0..1 */
  relevance: number;
  pinned: boolean;
  /** false = found but cut by the budget. */
  included: boolean;
  /** Meeting summaries only: why this one is sent. "recent" = one of the 10 newest, "matched" = the question's words are in its transcript. */
  why?: "recent" | "matched";
}

export type ContextDepth = "lean" | "balanced" | "deep";

/** What was (or would be) sent for a question. Stored with every answer. */
/** What a new chat would be drawn against (`get_context_budget`): the same rule as `ContextReport.budget`. */
export interface ContextBudget {
  depth: ContextDepth;
  budget: number;
  window: number;
}

export interface ContextReport {
  strategy: "full" | "ladder";
  depth: ContextDepth;
  /**
   * Token budget used for this report. A paid API model: 8k, 24k or 80k by depth; a subscription
   * or local model: 16k, 30% of the window (up to 64k) or 60% (up to 150k). Never above 60% of the window.
   */
  budget: number;
  /** The model's real context window in tokens. */
  window: number;
  used: number;
  bars: ContextBar[];
  /** Items left out (not drawn individually when small). */
  omitted: number;
  /** "Earlier messages condensed", window under 8k, pinned cut ... (a bare string in a report saved by an older version). */
  notices: Notice[];
  /** true = estimate before sending, false = what was sent. */
  estimate: boolean;
  /**
   * Per layer, what is in scope against what the bars send: `available` tokens, and whether part of
   * it is `searched` for each question (so the bars depend on the question). Absent in reports saved
   * by older versions.
   */
  layers?: ContextLayerInfo[];
  /** The budget of every depth for this chat's model (absent in reports saved by older versions). */
  depth_budgets?: DepthBudgets | null;
  /** Meetings kept out of AI: never in this context, listed so the graphic can say so. */
  private_meetings?: PrivateMeeting[];
  /** What the answer did to look further: searches, files it opened, tool calls. Absent when it did none. */
  steps?: ChatStep[];
  /**
   * How the answer finds its material: "agent" (a subscription agent opens the meetings and folders
   * itself), "tools" (the model asks for more while it answers), "rewrite" (search words were added to
   * the question) or "plain" (everything fits, or the question's own words are searched). Absent from
   * older reports and from the library's own estimate.
   */
  mode?: ContextMode;
}

/** How an answer finds its material (see `ContextReport.mode`). */
export type ContextMode = "agent" | "tools" | "rewrite" | "plain";

/** One thing an answer did while it worked (see `ContextReport.steps`). */
export interface ChatStep {
  /** Stable for the answer: a step first "running" is later sent again as "done" or "failed". */
  id: string;
  /**
   * search, list, transcript, file, summary, extract (a meeting with no summary), rewrite (search terms made), or tool (a call to a
   * connected tool; its `target` is "Server: tool").
   */
  kind: "search" | "list" | "transcript" | "file" | "summary" | "rewrite" | "tool" | string;
  /** What it was about: the words searched, a meeting's or file's name, a tool. May be empty. */
  target: string;
  /** How many results, meetings or terms; absent when it has no count. */
  count?: number | null;
  /** Tokens the step added to what the answer rests on. */
  tokens: number;
  /** "limit": refused because the answer reached a limit (its room, or too many calls at once). */
  status: "running" | "done" | "failed" | "limit";
}

/** A meeting marked "Keep out of AI". */
export interface PrivateMeeting {
  id: string;
  title: string;
}

/** What one layer holds in scope (`ContextReport.layers`). Documents include notes and talking points. */
export interface ContextLayerInfo {
  layer: ContextLayer;
  /** Tokens of everything of the layer that is in scope and indexed. */
  available: number;
  /** How many sources that is (for a folder: its files). */
  sources: number;
  /** Part of it is found by searching the question. */
  searched: boolean;
}

export interface DepthBudgets {
  lean: number;
  balanced: number;
  deep: number;
}

// -- Workspace chat ----------------------------------------------------------------

export interface WorkspaceChat {
  id: string;
  workspace_id: string;
  title: string;
  provider: string | null;
  model: string | null;
  effort: string | null;
  depth: ContextDepth;
  include_meetings: boolean;
  /** Messages up to this id are condensed (shows "Earlier messages condensed"). */
  condensed_upto: number | null;
  /** Saved messages (0 = an empty chat). Absent from older backends. */
  message_count?: number;
  created_at: number;
  updated_at: number;
}

/** One meeting's switch for a chat (`list_chat_meeting_prefs`): false = left out of this chat. */
export interface ChatMeetingPref {
  meeting_id: string;
  included: boolean;
}

/** Per chat: pin an item so it is always sent, exclude it, or go back to the default (`set_chat_item_pref`). */
export type ChatItemPrefValue = "pin" | "exclude" | "default";

export type WorkspaceChatPatch = Partial<
  Pick<WorkspaceChat, "title" | "provider" | "model" | "effort" | "depth" | "include_meetings">
>;

/** `[S1]` in the answer text points at one of these. */
export interface WorkspaceCitation {
  /** "S1" without brackets. */
  tag: string;
  kind: PassageKind;
  ref_id: string;
  sub_ref: string | null;
  title: string;
  start_ms: number | null;
  /** Text of the passage; for a source that is gone (empty `ref_id`), why in plain words. */
  snippet: string;
}

export interface WorkspaceMessage {
  id: number;
  chat_id: string;
  role: "user" | "assistant";
  content: string;
  model: string | null;
  citations: WorkspaceCitation[];
  context: ContextReport | null;
  input_tokens: number;
  output_tokens: number;
  created_at: number;
}

/** Common to every `workspace_chat_*` event. */
interface WorkspaceChatEventBase {
  chat_id: string;
  request_id: string;
}
export interface WorkspaceChatStartEvent extends WorkspaceChatEventBase {
  model: string | null;
}
export interface WorkspaceChatTokenEvent extends WorkspaceChatEventBase {
  token: string;
}
export interface WorkspaceChatActivityEvent extends WorkspaceChatEventBase {
  activity: SourceActivity;
}
export interface WorkspaceChatContextEvent extends WorkspaceChatEventBase {
  report: ContextReport;
}
/** `workspace_chat_step`: one step of the answer, sent as it starts and again when it ends. */
export interface WorkspaceChatStepEvent extends WorkspaceChatEventBase {
  step: ChatStep;
}
export interface WorkspaceChatEndEvent extends WorkspaceChatEventBase {
  message: WorkspaceMessage;
  cancelled: boolean;
}
/** Why an answer failed, as the backend names it. Absent from older backends. */
export type WorkspaceChatErrorKind = "no_key" | "rate_limited" | "unavailable" | "too_long" | "preempted" | "access_changed" | "other" | "internal";

export interface WorkspaceChatErrorEvent extends WorkspaceChatEventBase {
  error: string;
  /** When `error` is a message NexQ wrote: its code and values, to show it in the user's language (see `backendTextNow`). */
  code?: string;
  params?: Record<string, unknown>;
  error_kind?: WorkspaceChatErrorKind;
  /** With `access_changed`: "deleted" (a meeting or file was deleted) or "moved" (taken out of this chat). */
  error_detail?: "deleted" | "moved";
}

/** `workspace_chat_approval_refused`: a tool was not run and no question was asked (for example it can't be answered safely). */
export interface WorkspaceChatApprovalRefusedEvent {
  chat_id: string;
  request_id?: string | null;
  /** The server and tool that were not run. */
  server: string;
  tool: string;
  reason: string;
}

/** A pin or exclusion saved for a chat (`list_chat_item_prefs`). */
export interface ItemPref {
  /** The first two parts of a context bar id: `<kind>:<ref>`. */
  kind: string;
  ref_id: string;
  pref: ChatItemPrefValue;
  /** The item's name; empty when it is gone. Absent from older backends. */
  title?: string;
}

/** `get_chat_capabilities`: what this chat's model can do right now, and what is off and why. */
export interface ChatCapabilities {
  /** This CLI can ask the user before it runs a tool. It does NOT say whether the chat can run: Codex, Antigravity, API and local models are false and chat normally. */
  can_ask: boolean;
  tools_off: Array<{ tool: string; reason: string }>;
  notes: Notice[];
}

/** `workspace_chat_approval`: a tool that is not read-only asks first (auto-denied after 60 s). */
export interface WorkspaceChatApprovalEvent extends WorkspaceChatEventBase {
  approval_id: string;
  server: string;
  tool: string;
  /** Pretty JSON, secrets redacted, cut at 4000 characters. */
  args: unknown;
  /** The arguments were cut: not everything is shown. */
  truncated?: boolean;
  /** Secrets were replaced in `args`: what is shown is not exactly what runs. */
  redacted?: boolean;
}

/** `workspace_chat_approval_closed`: the question is over (answered elsewhere, timed out, cancelled). */
export interface WorkspaceChatApprovalClosedEvent {
  chat_id: string;
  approval_id: string;
  reason: "answered" | "timed_out" | "cancelled" | string;
}

// -- Live notes ---------------------------------------------------------------------

export type NoteBlockType = "topic" | "summary" | "bullet" | "decision" | "task" | "question";

/** Stable id for the life of the meeting (talking-point "said it" and edits rely on it). */
export interface NoteBlock {
  id: string;
  type: NoteBlockType;
  /** Parent topic id, null for topics. */
  parent: string | null;
  /** Text with inline entities `{{p:Name}} {{l:Place}} {{o:Org}} {{d:Date}} {{n:Number}}`. */
  text: string;
  /** Meeting time the block belongs to: ms SINCE THE MEETING STARTED (see lib/time.ts). */
  t: number | null;
  /** The user edited it; the AI never changes or removes it. */
  edited: boolean;
  pinned: boolean;
}

export interface NoteDoc {
  version: number;
  blocks: NoteBlock[];
}

/** What a helper (notes, brief) is doing. */
export type NotetakerStatus = "off" | "waiting" | "on" | "running" | "paused" | "capped" | "error" | "finished";

/** What the person may do now; the panel's buttons come from this, never from token counts. */
export type RunAction = "update" | "pause" | "resume" | "keep_going" | "try_again" | "start";

/** The stretch of the call the notes do not cover (meeting time, ms), when a run ended early. */
export interface NotCovered {
  from_ms: number;
  to_ms: number;
}

/** Why a run ended (a meeting that is over), from the backend. */
export type EndedKind = "covered" | "limit" | "error" | "plan_limit" | "paused" | "manual" | "out_of_time" | "stopped" | "interrupted" | "other_meeting" | "nothing_to_note";
export interface RunEnded {
  kind: EndedKind;
  detail: string | null;
  /** With `detail`, when it is a sentence NexQ wrote (not a provider's text). */
  detail_code?: string;
  detail_params?: Record<string, unknown>;
}

/** The notes or brief moved to another provider (an online one) while the meeting ran. */
export interface MovedOnline {
  from: string;
  to: string;
}

/** Which model a run will use (the cheapest tier when nothing was chosen). */
export interface RunModel {
  provider: string;
  model: string;
  label: string;
}

/** What "Automatic" means for a provider: the cheapest good-enough model. `label` is what to show. */
export interface AutomaticModel {
  provider: string;
  /** Empty: the provider's own fast tier (subscriptions). */
  model: string;
  effort: string | null;
  label: string;
}

export interface NotetakerSettings {
  enabled: boolean;
  /** "This meeting" or "Every meeting" when turning on. */
  scope: "meeting" | "every";
  provider: string | null;
  model: string | null;
  effort: string | null;
  update_mode: "automatic" | "manual";
  detail: "brief" | "standard" | "detailed";
  /** "meeting" follows the meeting language. */
  language: string;
  /** Tokens per meeting (default 120000). */
  cap: number;
  colors: boolean;
}

/** `notetaker_state` */
export interface NotetakerState {
  meeting_id: string;
  status: NotetakerStatus;
  tokens_used: number;
  cap: number;
  next_in_ms: number | null;
  /** All tokens the run has seen. */
  total_tokens: number;
  /** Why it paused or stopped (plan limit ...); the final pass adds "Not covered: mm:ss to mm:ss". */
  reason: string | null;
  /** With `reason`, when it is a sentence NexQ wrote (a provider's own text has none): read it with `codedField`. */
  reason_code?: string;
  reason_params?: Record<string, unknown>;
  error_kind: string | null;
  can: RunAction[];
  model: RunModel | null;
  /** What the notes miss: shown with "Update notes" in the ended panel and the Notes tab. */
  not_covered: NotCovered | null;
  /** Why it ended, once the meeting is over. */
  ended: RunEnded | null;
  moved_online: MovedOnline | null;
}

/** `notetaker_doc` */
export interface NotetakerDocEvent {
  meeting_id: string;
  version: number;
  doc: NoteDoc;
}

/** A user edit of the saved notes (ids are the block ids). */
export type NoteEdit =
  | { op: "update"; id: string; text?: string; type?: NoteBlockType; pinned?: boolean }
  | { op: "add"; id: string; type: NoteBlockType; parent: string | null; text: string; after?: string | null }
  | { op: "delete"; id: string };

// -- Brief ---------------------------------------------------------------------------

export interface BriefFact {
  text: string;
  /** Title of the cited passage (chip label). */
  source: string;
  passage_id?: number | null;
  /** Where the fact comes from, to open it directly. */
  sources?: BriefSource[];
}

export interface BriefSource {
  kind: PassageKind;
  ref_id: string;
  sub_ref: string | null;
  title: string;
  start_ms: number | null;
}

/** A topic card: what is being discussed, the one line to remember about it, and a few facts from the workspace. */
export interface BriefSheet {
  /** The topic's name. */
  now: string;
  /** The one line to remember about the topic; empty when the model gave none that held up. */
  takeaway?: string;
  /** Which topic this is (1, 2, 3... for the meeting). A refresh of the same topic keeps it. Absent or 0 on a sheet saved before topics had ids. */
  topic_id?: number;
  facts: BriefFact[];
  earlier: string[];
  generated_at: number;
  /** Only on what `get_meeting_brief` returns: the topics of this meeting that are over, newest first. */
  history?: BriefSheet[];
}

/** What `get_meeting_brief` returns while a topic change hides the sheet and the next one is still being looked for: no sheet, only the topics that are over. */
export interface BriefHistoryOnly {
  now: null;
  hidden: boolean;
  history: BriefSheet[];
}

export type BriefStatus = NotetakerStatus;

export interface BriefState {
  meeting_id: string;
  status: BriefStatus;
  tokens_used: number;
  cap: number;
  next_in_ms: number | null;
  total_tokens: number;
  reason: string | null;
  reason_code?: string;
  reason_params?: Record<string, unknown>;
  error_kind: string | null;
  can: RunAction[];
  model: RunModel | null;
  /** Always null for a brief (it has no transcript to cover); the backend sends the same shape for both. */
  not_covered: NotCovered | null;
  ended: RunEnded | null;
  moved_online: MovedOnline | null;
}

/** Which model writes the brief. Whether it runs is the workspace's own switch (`brief_enabled`). */
export interface BriefSettings {
  provider: string | null;
  model: string | null;
  effort: string | null;
  cap: number;
}

/** `brief_sheet`: `sheet` is null when a topic change hid the old one (`hidden`) or the scope changed. */
export interface BriefSheetEvent {
  meeting_id: string;
  /** True while a topic change has hidden the old sheet and no new one is here yet. */
  hidden?: boolean;
  sheet: BriefSheet | null;
  /** The topics of this meeting that are over, newest first (at most 12). */
  history?: BriefSheet[];
}

// -- Memory ------------------------------------------------------------------------------

export type MemoryKind = "person" | "decision" | "open_item" | "fact" | "preference";
export type MemoryStatus = "suggested" | "saved" | "dismissed";

/** Which AI proposes memory after a meeting; nothing set = the cheapest model automatically. */
export interface MemorySettings {
  provider: string | null;
  model: string | null;
  effort: string | null;
}

/**
 * How the last automatic memory suggestion run of a workspace that added nothing ended (`get_memory_auto_run`):
 * it failed, it was skipped for a reason the person can act on, or it read the meeting and found nothing new.
 */
export interface MemoryAutoRun {
  meeting_id: string;
  /** A note saved by an older version has none: it is a failure. */
  kind?: "failed" | "skipped" | "nothing_new";
  reason: string;
  /** With `reason`, when it is a sentence NexQ wrote: read it with `codedField`. */
  reason_code?: string;
  reason_params?: Record<string, unknown>;
  /** RFC 3339. */
  at: string;
}

export interface MemoryItem {
  /** A suggestion the transcript does not support: shown as "Couldn't match this to the transcript". */
  unsupported?: boolean;
  id: string;
  workspace_id: string;
  kind: MemoryKind;
  title: string;
  text: string;
  source_meeting: string | null;
  source_ms: number | null;
  status: MemoryStatus;
  created_at: number;
  updated_at: number;
}

/** `memory_changed` */
export interface MemoryChangedEvent {
  workspace_id: string;
}

// -- Talking points ---------------------------------------------------------------------------

export interface TalkingPoint {
  id: string;
  workspace_id: string;
  title: string;
  /** TipTap document as JSON text. */
  doc_json: string;
  markdown: string;
  plain_text: string;
  /** "Use as AI context". */
  in_context: boolean;
  sort: number;
  created_at: number;
  updated_at: number;
}

/** Fields of a note to change; absent fields stay as they are. */
export type TalkingPointPatch = Partial<Pick<TalkingPoint, "title" | "doc_json" | "markdown" | "plain_text" | "in_context">>;

/** One block (by stable id) the user has said or ticked. */
export interface PointSaid {
  block_id: string;
  /** "voice" = detected, "manual" = the user's own choice (wins over voice). */
  by: "voice" | "manual";
  ticked: boolean;
}

/** "Said it" state of one note in one meeting. */
export interface PointProgress {
  meeting_id: string;
  point_id: string;
  said: PointSaid[];
}

/** A settings file that could not be read at start and what was done. */
export interface StoreRecovery {
  file: string;
  kept_as: string | null;
  restored: boolean;
}

// ============================================================================
// The database did not open (mirrors Rust `db::health`; `db` of `get_workspaces_status`)
// ============================================================================

/** `retry_open_database`: `ok` the file can be opened; `needs_restart` the running app cannot take it in without a restart. */
export interface RetryOpenResult {
  ok: boolean;
  needs_restart: boolean;
}
export type DbProblemKind = "unreadable" | "newer" | "upgrade_failed" | "locked";

/** A copy of the database NexQ opened read-only and checked before offering it. */
export interface DbBackup {
  /** A file name in NexQ's data folder (never a path). */
  name: string;
  /** Epoch ms. */
  created_at: number;
  bytes: number;
  /** null when the copy can't say. */
  meetings: number | null;
}

/** Damage the daily background check found in the open meetings file (`get_db_integrity`, event `db_integrity_problem`). */
export interface DbIntegrityFinding {
  message: string;
  /** The first lines SQLite reported. */
  details: string[];
  /** Epoch ms of the check. */
  checked_at: number;
  /** The data folder, where the file and its copies are. */
  folder: string;
  copies: DbBackup[];
}

export interface DbProblem {
  kind: DbProblemKind;
  message: string;
  /** The code and values of `message` in backend.json (absent for text the backend only has in English). */
  message_code?: string;
  message_params?: Record<string, unknown>;
  /** Where the file is. */
  path: string;
  backups: DbBackup[];
}

// == Vocabulary (src-tauri/src/vocabulary.rs: Usage) ==

/** What the one-time move of the Deepgram keyterms did (Rust `KeytermMove`, command `move_keyterms_to_vocabulary`). */
export interface KeytermMove {
  /** The whole global list afterwards: the keyterms first, then the terms it already had. */
  terms: string[];
  /** How many keyterms are now in the list (the ones that were already there count). */
  moved: number;
  /** Keyterms that could not be stored, in their order (list full, empty, too long, unreadable). */
  overflow: string[];
}

/** What each provider takes of the terms a meeting would use. */
export interface VocabularyUsage {
  /** Terms in the merged list (workspace first, then global). */
  total: number;
  /** Deepgram keyterms taken, of at most 100. */
  deepgram: number;
  /** False when the chosen Deepgram model has no keyterms (only Nova-3 and Flux do). */
  deepgram_model_supported: boolean;
  /** Terms in the Whisper prompt (Groq, OpenAI-compatible, whisper.cpp). */
  whisper: number;
  /** Terms in the AI's spelling reference. */
  ai: number;
}

// == MCP: other AI apps reading the meetings (mirrors commands/mcp_commands.rs and mcp_install) ==

export type McpAppId = "claude_desktop" | "claude_code" | "cursor" | "codex" | "opencode";

/** "different": an entry named nexq is there but starts another nexq.exe. */
export type McpEntryState = "not_installed" | "installed" | "different";

export interface McpAppStatus {
  id: McpAppId;
  name: string;
  /** The file that would change. */
  path: string;
  file_exists: boolean;
  state: McpEntryState;
  /** "cli": the app's own command is used; "file": the file is edited. */
  method: "cli" | "file";
  /** Why the file can't be changed (not valid JSON or TOML), if so. */
  problem: string | null;
  /** The code of `problem` in the backend catalog, and its values. */
  problem_code?: string | null;
  problem_params?: Record<string, unknown> | null;
  /**
   * What kind of problem `problem` is, so nothing matches on its text: "unparseable" (the file can't be
   * read or isn't valid) or "store_unknown" (the Store build of Claude Desktop, live config folder not found).
   * Null exactly when `problem` is null.
   */
  problem_kind: McpProblemKind | null;
  /** The app is running now (asked of Claude Desktop only); the confirm step then says to quit it first. */
  app_running?: boolean;
}

export type McpProblemKind = "unparseable" | "store_unknown";

export interface McpStatus {
  enabled: boolean;
  /** Workspaces other apps may read; empty means all. */
  workspace_ids: string[];
  exe_path: string;
  /** The JSON to copy into an app that is not listed. */
  config_json: string;
  apps: McpAppStatus[];
}

export interface McpChange {
  changed: boolean;
  path: string;
  backup: string | null;
  method: "cli" | "file";
}

// == ADD A MEETING FROM A RECORDING, AND JOBS ==

export type JobKind = "import" | "retranscribe" | "speakers";
export type JobStatus = "queued" | "running" | "done" | "failed" | "interrupted" | "cancelled";

/** Mirrors `JobView` in src-tauri/src/jobs/engine.rs (also the payload of the `job_progress` event). */
export interface JobView {
  id: string;
  kind: JobKind;
  /** The meeting the job made (an import has none until it is done). */
  meeting_id: string | null;
  status: JobStatus;
  /** 0 to 1. */
  progress: number;
  provider: string | null;
  /** Why it failed, in English. `error_code` and `error_params` name the same text in backend.json. */
  error: string | null;
  error_code?: string | null;
  error_params?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  /** What is happening now ("Reading the file", "Transcribing"), in English; `phase_code` names it in backend.json. */
  phase: string | null;
  phase_code?: string | null;
  /** Why a queued job has not started ("Waiting for your meeting to end"); `waiting_code` names it in backend.json. */
  waiting: string | null;
  waiting_code?: string | null;
  /** The title given, else the file's name (empty when there is neither: the window says "Recording"). */
  title: string;
  /** It runs on this PC; a cloud job sends the audio to its provider. */
  local: boolean;
  workspace_id: string | null;
  /** A "Recognize people" job (a `speakers` job that matches the voices with people). */
  recognize?: boolean;
  /** Where a "Recognize people" job is: separating voices, reading each speaker's voice (`done` of `total`), or matching. */
  step?: JobStep | null;
}

/** The part of a "Recognize people" run that is under way (`JobView.step`). */
export interface JobStep {
  code: "separate" | "read" | "match";
  /** `read`: the speakers read so far. */
  done?: number;
  /** `read`: the speakers to read. */
  total?: number;
}

/** Mirrors `MediaInfo` in src-tauri/src/import/decode.rs. */
export interface MediaInfo {
  path: string;
  file_name: string;
  size_bytes: number;
  duration_ms: number | null;
  format: string;
  codec: string;
  sample_rate: number | null;
  channels: number | null;
  has_video: boolean;
  /** RFC 3339, UTC. */
  recorded_at: string;
  recorded_at_source: "metadata" | "file";
}

/** Mirrors `ImportProviderOption` in src-tauri/src/import/providers.rs. */
export interface ImportProviderOption {
  id: string;
  model: string | null;
  label: string;
  detail: string;
  local: boolean;
  /** The audio is sent to this provider's servers. */
  uploads: boolean;
  diarizes: boolean;
  available: boolean;
  unavailable_reason: string | null;
  is_default: boolean;
  /** The codes and values of `detail` and `unavailable_reason` in backend.json, so the window shows them in its language. */
  detail_code?: string;
  detail_params?: Record<string, unknown>;
  unavailable_code?: string | null;
  unavailable_params?: Record<string, unknown> | null;
}

/** The provider last used to add a meeting from a recording (saved in the settings). */
export interface ImportProviderChoice {
  id: string;
  model: string | null;
}

/** Mirrors `StartImportRequest` in src-tauri/src/commands/import_commands.rs. */
export interface StartImportRequest {
  path: string;
  title: string | null;
  /** RFC 3339. */
  start_time: string;
  workspace_id: string | null;
  language: string;
  provider: string;
  model: string | null;
}

// == TRANSCRIPT VERSIONS AND EDITS ==

/** Mirrors `Version` in src-tauri/src/db/transcript_versions.rs. */
export interface TranscriptVersion {
  id: string;
  meeting_id: string;
  label: string;
  source: "live" | "import" | "retranscribe";
  provider: string | null;
  model: string | null;
  language: string | null;
  /** RFC 3339. */
  created_at: string;
  status: "ready" | "failed";
  is_active: boolean;
  /** Lines that count (final, not hidden, not empty). */
  line_count: number;
  word_count: number;
  /** Lines with an edit or hidden. */
  edited_count: number;
}

/** Mirrors `VersionLine` in src-tauri/src/db/transcript_versions.rs: a line as it reads, edits applied. */
export interface TranscriptVersionLine {
  id: string;
  speaker: string;
  speaker_id: string | null;
  speaker_tag: string | null;
  text: string;
  timestamp_ms: number;
}

/** Mirrors `LineEdit` in src-tauri/src/db/transcript_edits.rs. Nothing set is no edit. */
export interface TranscriptLineEdit {
  edited_text?: string | null;
  hidden?: boolean;
  edited_speaker?: string | null;
  /** The person of the meeting the line was given to (see `TranscriptSegment.edited_speaker_key`). */
  edited_speaker_key?: string | null;
}

/** Mirrors `EditStatus` in src-tauri/src/db/transcript_edits.rs. */
export interface TranscriptEditStatus {
  active_version_id: string | null;
  edited_count: number;
  hidden_count: number;
  changed_at: string | null;
  summary_at: string | null;
  /** There is a summary and an edit came after it. */
  summary_stale: boolean;
}

/** Mirrors `RetranscribeInfo` in src-tauri/src/commands/transcript_commands.rs. */
export interface RetranscribeInfo {
  available: boolean;
  reason: string | null;
  reason_code?: string | null;
  reason_params?: Record<string, unknown> | null;
  /** "split" (You and Them separately) or "mixed" (one track; speakers are matched by time). */
  layout: string;
  running_job: string | null;
}

/** Mirrors `SpeakersInfo` in src-tauri/src/commands/speakers_job_commands.rs. */
export interface SpeakersInfo {
  available: boolean;
  reason: string | null;
  reason_code?: string | null;
  reason_params?: Record<string, unknown> | null;
  /** Always "recognize". */
  mode: "recognize";
  running_job: string | null;
}

/** The payload of the `speakers_found` event (`Outcome` in src-tauri/src/diarize/past.rs). */
export interface SpeakersFound {
  meeting_id: string;
  title: string;
  kind: "new_version" | "voices" | "single_speaker" | "nothing_to_change";
  speakers: number;
  lines: number;
  version_id: string | null;
  /** The new transcript is the one in use. */
  active: boolean;
  /** The job was "Recognize people". */
  recognize?: boolean;
  /** Recognize people: the review of who spoke is ready to be read (`getRecognizeReview`). */
  review_ready?: boolean;
}

/** One person the voice of a speaker sounds like. */
export interface ReviewCandidate {
  person_id: string;
  name: string;
  label: string;
  color: string;
  score: number;
  /** 0 to 100, the number the person sees. */
  pct: number;
}

/** One speaker of the review "Who spoke in this meeting?" (`ReviewSpeaker` in the speaker commands). */
export interface ReviewSpeaker {
  /** `them:S3`, `you`. */
  speaker_id: string;
  /** The speaker's name in this meeting now. */
  label: string;
  color: string;
  talk_ms: number;
  /** The person this speaker is linked to now. */
  person_id: string | null;
  status: "confirmed" | "clear" | "close" | "none" | "you" | "no_voice";
  /** Why a speaker has no voice to compare (`no_voice`): too little clean speech, voices disagree, no recording. */
  reason: { code: string; params: Record<string, unknown> } | null;
  /** The people this voice sounds like, best first (at most two are shown). */
  candidates: ReviewCandidate[];
  /** People whose name matches this speaker's label (the same first name, or the whole name). */
  name_matches: Array<{ person_id: string; label: string; pct: number | null }>;
  /** A short clean sample of this voice in the recording, for the play button. */
  clip: { start_ms: number; end_ms: number } | null;
}

/** What `getRecognizeReview` returns: everything the review shows (read from the database, fast). */
export interface RecognizeReview {
  meeting_id: string;
  /** By talk time, most first: the other people and, when the microphone was heard, "you". */
  speakers: ReviewSpeaker[];
  /** Pairs of speakers that sound like one person. */
  same_voice: Array<{ a: string; b: string; score: number }>;
}

/** The answer for one speaker, as `applyRecognizeReview` takes it. */
export type ReviewDecision = { speaker_id: string } & (
  /** Link the speaker to this person, rename it to the person's name and teach the person this meeting's voice. */
  | { action: "person"; person_id: string }
  /** Make a person of this name (even if the name exists: the person said it is someone else), link and teach. */
  | { action: "new"; name: string }
  /** Move this speaker's lines to another speaker of this meeting and combine their voices. */
  | { action: "merge_speaker"; into_speaker_id: string }
  | { action: "skip" }
);

/** What saving the review did; `undo_id` takes it back. */
export interface RecognizeApplied {
  undo_id: string;
  renamed: number;
  created: number;
  learned: number;
  merged: number;
}

/** Mirrors `StartRetranscribeRequest` in src-tauri/src/commands/transcript_commands.rs. */
export interface StartRetranscribeRequest {
  meeting_id: string;
  language: string;
  you_provider: string;
  you_model?: string | null;
  them_provider: string;
  them_model?: string | null;
  /** The person said yes in the window: the meeting is kept out of AI and its recording goes to a cloud service. */
  confirm_private?: boolean;
}

// == MEETING STATS ==
// Mirrors `src-tauri/src/stats/mod.rs`.

export type StatsPeriod = "month" | "quarter" | "year";

export interface StatsWeek {
  /** The Monday of the week, "YYYY-MM-DD". */
  week_start: string;
  seconds: number;
  meetings: number;
}

export interface StatsDay {
  date: string;
  seconds: number;
  meetings: number;
}

export interface StatsPacePoint {
  week_start: string;
  wpm: number;
  /** Your words behind the point. */
  words: number;
}

export interface StatsReport {
  /** "all" or a workspace id. */
  scope: string;
  period: StatsPeriod;
  period_start: string;
  today: string;
  meetings: number;
  seconds: number;
  /** The last 12 weeks, oldest first, whatever the period is. */
  weeks: StatsWeek[];
  /** The Monday the heatmap begins on; `days` lists only days that had meetings. */
  heatmap_from: string;
  days: StatsDay[];
  talk: { you_words: number; them_words: number; other_words: number };
  pace: StatsPacePoint[];
  pace_wpm: number | null;
  follow: { done: number; open: number };
  /** All recordings of the scope, whatever the period. */
  recordings: { count: number; bytes: number };

  // ---- 3.4.0 additions: empty until the stats pass fills them in (the backend always sends them).
  /** The other side's pace (Them), by the same estimator as `pace`, which is yours. */
  them_pace: StatsPacePoint[];
  them_pace_wpm: number | null;
  /** Words per side in each of the last 12 weeks, oldest first, the weeks of `weeks`. */
  talk_weeks: StatsTalkWeek[];
  turns: StatsTurns;
  /** When meetings start: weekday by hour, only the cells that had meetings. */
  when: StatsWhenCell[];
  length: StatsLength;
  kinds: StatsKinds;
}

export interface StatsTalkWeek {
  week_start: string;
  you_words: number;
  them_words: number;
}

/** A turn is one run of lines by the same side; lengths are in seconds. */
export interface StatsTurns {
  you_turns: number;
  them_turns: number;
  you_avg_seconds: number | null;
  them_avg_seconds: number | null;
  /** Your longest uninterrupted stretch and the meeting it was in. */
  longest_you: { meeting_id: string; seconds: number } | null;
}

export interface StatsWhenCell {
  /** 0 is Monday, 6 is Sunday. */
  weekday: number;
  /** The start hour, 0 to 23, in the person's time zone. */
  hour: number;
  meetings: number;
  seconds: number;
}

export interface StatsLength {
  avg_seconds: number | null;
  median_seconds: number | null;
  longest_seconds: number | null;
  longest_meeting_id: string | null;
  /** Meetings by length in minutes. */
  buckets: { under_15: number; from_15_to_30: number; from_30_to_60: number; over_60: number };
}

export interface StatsKinds {
  online: number;
  in_person: number;
  imported: number;
}

/** The quiet line on the launcher home: this month. */
export interface StatsLine {
  meetings: number;
  seconds: number;
  open_items: number;
  /** The scope has any meeting at all. */
  any: boolean;
  /** The last 12 weeks, oldest first, for the sparkline of the home card. */
  weeks: StatsWeek[];
}

// == Voice note (src-tauri/src/voice_note) ==

/** Where a voice note goes and how it is heard (mirrors `NoteTarget`). */
export interface VoiceNoteTarget {
  workspace_id: string;
  /** The input device; empty: the system's default. */
  microphone: string;
  /** "en-US", "auto", ... */
  language: string;
  /** The engine chosen for voice notes ("best_local" or a file engine); null: the same as meetings. */
  engine: ImportProviderChoice | null;
  /** The engine of the person's own side in a meeting. */
  meeting_engine: ImportProviderChoice | null;
}

/** The engine of a voice note as the card and Settings name it (mirrors `voice_note::NoteEngine`). */
export interface VoiceNoteEngine {
  /** The service, or the model on this PC. */
  name: string;
  /** The audio is sent away to be transcribed. */
  uploads: boolean;
}

/** The workspace a voice note goes to, as stored (`workspaceDisplayName` names it). */
export interface VoiceNoteWorkspace {
  id: string;
  name: string;
}

/** What the voice note window shows (mirrors `voice_note::Status`). */
export type VoiceNoteStatus =
  | { phase: "idle" }
  | { phase: "listening"; workspace: VoiceNoteWorkspace; started_at: number; engine: VoiceNoteEngine }
  | { phase: "saving"; workspace: VoiceNoteWorkspace; engine: VoiceNoteEngine }
  | { phase: "saved"; workspace: VoiceNoteWorkspace }
  | { phase: "nothing" }
  | {
      phase: "error";
      error: import("./backendMessage").BackendMessage;
      /** The take's audio is kept. */
      retry: boolean;
      /** A meeting is running: a kept note can be hidden until it ends. */
      meeting: boolean;
    };

/** How a kept voice note is heard on a retry (mirrors `voice_note::RetryWith`). */
export interface VoiceNoteRetry {
  engine: ImportProviderChoice | null;
  meeting_engine: ImportProviderChoice | null;
  language: string;
}
