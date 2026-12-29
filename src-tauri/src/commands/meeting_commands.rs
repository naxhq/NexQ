use std::collections::HashMap;
use crate::user_error::UserError;
use std::sync::atomic::Ordering;

use tauri::{command, AppHandle, Manager, State};

use crate::commands::meeting_chat_commands::chat_history_preload;
use crate::db::meeting_chat::{self, MeetingChatMessage};
use crate::db::meetings::{
    self, MeetingActionItem, MeetingBookmark, MeetingSpeaker, MeetingTopicSection,
    MeetingUpdate, TranscriptSegment,
};
use crate::llm::cli_agent::command::SourcesLaunch;
use crate::llm::cli_agent::context::{build_preload_messages, Seg, SentLine};
use crate::llm::cli_agent::manager::{tier_for, SessionInit, SessionKey, SessionScope, Tier};
use crate::llm::cli_agent::protocol::AgentErrorKind;
use crate::llm::cli_agent::routing::{self, SessionRecord, PRELOAD_MESSAGE_CHARS};
use crate::sources::launch::build_sources_launch;
use crate::state::{AppState, LiveMeeting};
use crate::workspace::runtime;
use crate::workspace::EffectiveScope;

/// Global custom instructions (AI Actions settings).
fn custom_instructions(state: &AppState) -> String {
    state
        .intelligence
        .as_ref()
        .and_then(|i| i.lock().ok())
        .map(|engine| engine.get_action_configs().custom_instructions.clone())
        .unwrap_or_default()
}

/// The launch of a with-sources session from the saved sources and secrets,
/// cut down to what `scope` may use and what the pills left on (`folders`: the
/// Library's searched folders, `servers`: the Tools): `Ok(None)` when nothing
/// usable is enabled, `Err` when something was enabled but every source was
/// left out.
pub(crate) fn current_sources_launch(
    state: &AppState,
    scope: &EffectiveScope,
    folders: bool,
    servers: bool,
) -> Result<Option<SourcesLaunch>, UserError> {
    let saved = state
        .personal_sources
        .read()
        .map_err(|_| UserError::new("sources.readFailed"))?
        .clone();
    let cfg = crate::workspace::assist::session_sources(&saved, scope, folders, servers);
    build_sources_launch(&cfg, &crate::commands::sources_commands::saved_secret)
}

/// `record` as a with-sources session starts it: the sources launch, and the
/// system prompt followed by what each source is. `key` says what is left out
/// (a session with the Library off has no folders, one with Tools off no servers).
fn with_sources_record(
    state: &AppState,
    mut record: SessionRecord,
    scope: &EffectiveScope,
    key: &SessionKey,
) -> Result<SessionRecord, UserError> {
    let launch = current_sources_launch(state, scope, !key.no_library, !key.no_tools)?
        .ok_or_else(|| UserError::new("sources.noneEnabled"))?;
    record.system_prompt = format!("{}\n\n{}", record.system_prompt, launch.system_prompt_addition);
    record.sources = Some(launch);
    Ok(record)
}

/// What the scope holds of the Library and Tools right now (for deciding
/// whether a with-sources session has anything to start with).
pub(crate) fn held_sources(state: &AppState, scope: &EffectiveScope) -> crate::workspace::assist::Held {
    let saved = state.personal_sources.read().map(|c| c.clone()).unwrap_or_default();
    let resources = state
        .context
        .as_ref()
        .map(|c| crate::context::lock_library(c))
        .map(|c| c.list_resources())
        .unwrap_or_default();
    crate::workspace::assist::held(scope, &saved, &resources)
}

/// What a live-meeting Claude session starts with: the scenario prompt,
/// speaker context and custom instructions as its system prompt, and the
/// documents as preload unless local retrieval is selected or they exceed the cap. A
/// Deep session (Recap) also gets the transcript so far (`finals`). With
/// `with_sources` it is the with-sources session's record (see
/// [`with_sources_record`]); that fails when no source is usable.
pub(crate) fn live_session_record(
    state: &AppState,
    tier: Tier,
    finals: &[Seg],
    with_sources: bool,
) -> Result<SessionRecord, String> {
    live_session_record_flags(state, tier, finals, with_sources, false, false)
}

/// [`live_session_record`] for the session `key` names (its pills' locks).
pub(crate) fn live_session_record_for(state: &AppState, key: &SessionKey, finals: &[Seg]) -> Result<SessionRecord, String> {
    live_session_record_flags(state, key.tier, finals, key.with_sources, key.no_library, key.no_tools)
}

/// `no_library`: the session holds no documents, notes or folders (the
/// Library pill was off); `no_tools`: a with-sources session without its servers.
/// The workspace's instructions and context talking points are always in.
pub(crate) fn live_session_record_flags(
    state: &AppState,
    tier: Tier,
    finals: &[Seg],
    with_sources: bool,
    no_library: bool,
    no_tools: bool,
) -> Result<SessionRecord, String> {
    // Stamp first: the generation and sources epoch this record is built under.
    // If the scope restarts while it is built, the record is refused at insert.
    let live_id = state.live_meeting.lock().ok().and_then(|m| m.as_ref().map(|m| m.id.clone()));
    let key = SessionKey {
        scope: SessionScope::Live(live_id.clone().unwrap_or_default()),
        tier,
        with_sources,
        no_library,
        no_tools,
    };
    let stamp = live_id.as_ref().map(|_| record_stamp(state, &key)).unwrap_or_default();
    let (scenario_prompt, speaker_context) = state
        .active_scenario
        .read()
        .map(|s| (s.system_prompt.clone(), s.speaker_context.clone()))
        .unwrap_or_default();
    // The running meeting's own scope: its workspace, what it borrows, and
    // General when its workspace includes it.
    let scoped = match live_id.as_deref() {
        Some(id) => runtime::for_meeting(state, id),
        None => runtime::for_default(state),
    };
    // Choose once per session, before assembling potentially large document bodies.
    // The existing per-turn search applies the meeting's workspace and transcript filters.
    let local_search = !no_library
        && state.cli_settings.active() == crate::llm::cli_agent::CliAgentKind::Codex
        && match &state.rag {
            Some(rag) => rag.lock().map_err(|e| e.to_string())?.config().enabled,
            None => false,
        };
    let (head, documents, document_rules) = state
        .context
        .as_ref()
        .map(|c| crate::context::lock_library(c))
        .map(|c| {
            let (head, documents) = c.assembled_parts_for(&scoped, !no_library && !local_search);
            (head, documents, c.document_rules_for(&scoped))
        })
        .unwrap_or_default();
    // Excerpts from local search can arrive in any turn (documents added later, the meeting's own
    // transcript): every live session says once, with the same words, that fenced blocks are data.
    let document_rules = if document_rules.is_empty() { crate::context::excerpt_rules(&scoped.scope) } else { document_rules };
    let (mut preload, rag_mode) = routing::session_preload(&head, &documents, local_search);
    let mut sent = HashMap::new();
    if tier == Tier::Deep {
        preload.extend(build_preload_messages(finals, None, PRELOAD_MESSAGE_CHARS, true));
        sent = finals.iter().map(|s| (s.id.clone(), SentLine::held(&s.text))).collect();
    }
    let record = SessionRecord {
        // The spelling reference (custom vocabulary) closes the prompt and stays the same for the whole session.
        system_prompt: crate::vocabulary::with_spelling_reference(
            routing::live_system_prompt(
                &scenario_prompt,
                &speaker_context,
                &runtime::instructions_with_workspace(&custom_instructions(state), &scoped.scope),
                &document_rules,
            ),
            &crate::vocabulary::for_meeting(state, live_id.as_deref()),
        ),
        preload,
        sent,
        rag_mode,
        generation: stamp.0,
        sources_epoch: stamp.1,
        ..SessionRecord::default()
    };
    if with_sources {
        with_sources_record(state, record, &scoped.scope, &key).map_err(|e| e.message)
    } else {
        Ok(record)
    }
}

/// The generation and sources epoch a record for `key` starts to be built under.
fn record_stamp(state: &AppState, key: &SessionKey) -> (u64, u64) {
    (state.agent_sessions.generation_for(key), state.meeting_sessions.sources_epoch(&key.scope))
}

/// What the AI gets about a past meeting: its summary, its final
/// transcript (speaker names, times relative to the start, segment ids) and
/// its saved "Ask this meeting" chat.
pub(crate) struct PastMeetingContext {
    pub summary: Option<String>,
    pub transcript: Vec<Seg>,
    pub chat: Vec<MeetingChatMessage>,
}

pub(crate) fn past_meeting_context(state: &AppState, meeting_id: &str) -> Result<PastMeetingContext, UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;
    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;
    let meeting = meetings::get_meeting(db.connection(), meeting_id)
        .map_err(UserError::db_read)?;
    let names: HashMap<String, String> = meetings::list_meeting_speakers(db.connection(), meeting_id)
        .unwrap_or_default()
        .into_iter()
        .map(|s| (s.speaker_id, s.display_name))
        .collect();
    let chat = meeting_chat::list_chat_messages(db.connection(), meeting_id).unwrap_or_else(|e| {
        log::warn!("Failed to load the chat of meeting {meeting_id}: {e}");
        Vec::new()
    });
    drop(db);

    let start_ms = chrono::DateTime::parse_from_rfc3339(&meeting.start_time)
        .map(|t| t.timestamp_millis())
        .unwrap_or(0);
    Ok(PastMeetingContext {
        transcript: past_transcript(&meeting.transcript, &names, start_ms),
        summary: meeting.summary,
        chat,
    })
}

/// What a past-meeting Claude session starts with: the meeting's summary (if
/// any), its final transcript with segment ids, speaker names and `[mm:ss]`
/// times (bookmark suggestions cite the ids), then the questions already
/// asked about it with their answers, so follow-ups work.
pub(crate) fn past_session_record(
    state: &AppState,
    meeting_id: &str,
    with_sources: bool,
) -> Result<SessionRecord, String> {
    past_session_record_flags(state, meeting_id, with_sources, false, false)
}

/// [`past_session_record`] for the session `key` names (its pills' locks).
pub(crate) fn past_session_record_for(state: &AppState, meeting_id: &str, key: &SessionKey) -> Result<SessionRecord, String> {
    past_session_record_flags(state, meeting_id, key.with_sources, key.no_library, key.no_tools)
}

pub(crate) fn past_session_record_flags(
    state: &AppState,
    meeting_id: &str,
    with_sources: bool,
    no_library: bool,
    no_tools: bool,
) -> Result<SessionRecord, String> {
    let key = SessionKey {
        scope: SessionScope::Past(meeting_id.to_string()),
        tier: Tier::Deep,
        with_sources,
        no_library,
        no_tools,
    };
    let stamp = record_stamp(state, &key);
    let context = past_meeting_context(state, meeting_id)?;
    let mut preload = build_preload_messages(
        &context.transcript,
        context.summary.as_deref(),
        PRELOAD_MESSAGE_CHARS,
        true,
    );
    preload.extend(chat_history_preload(&context.chat));
    // The past meeting's own scope, not whatever is running now.
    let scoped = runtime::for_meeting(state, meeting_id);
    let record = SessionRecord {
        system_prompt: crate::vocabulary::with_spelling_reference(
            routing::past_system_prompt(&runtime::instructions_with_workspace(&custom_instructions(state), &scoped.scope)),
            &crate::vocabulary::for_meeting(state, Some(meeting_id)),
        ),
        preload,
        generation: stamp.0,
        sources_epoch: stamp.1,
        ..SessionRecord::default()
    };
    if with_sources {
        with_sources_record(state, record, &scoped.scope, &key).map_err(|e| e.message)
    } else {
        Ok(record)
    }
}

/// Final segments of a stored transcript (JSON array of segments), labelled
/// with the meeting's speaker names where known.
fn past_transcript(transcript: &serde_json::Value, names: &HashMap<String, String>, start_ms: i64) -> Vec<Seg> {
    let Some(items) = transcript.as_array() else {
        return Vec::new();
    };
    items
        .iter()
        .filter(|item| item.get("is_final").and_then(|v| v.as_bool()).unwrap_or(true))
        .filter_map(|item| {
            let text = crate::db::transcript::effective_text_of(item)?.trim();
            if text.is_empty() {
                return None;
            }
            // Who the line reads as: the person it was given to, else its own (the same rule as every reader).
            let (speaker, speaker_id, tag) = crate::db::transcript::identity_of(item);
            let (speaker, speaker_id, tag) = (speaker.as_str(), speaker_id.as_deref(), tag.as_deref());
            // A diarized remote line ("Them" + tag "S1") is labelled with the
            // tag's name ("Erin", else "Speaker 1"); its speaker_id ("them")
            // would only say "Them". In-person lines keep their speaker_id name.
            let named = tag
                .and_then(|t| names.get(&meetings::remote_speaker_id(t)))
                .or_else(|| {
                    speaker_id
                        .filter(|id| tag.is_none() || *id != "them")
                        .and_then(|id| names.get(id))
                })
                .or_else(|| if tag.is_none() { names.get(speaker) } else { None });
            // A line given to a person of the meeting goes by that person's saved name, whatever the key looks like.
            let given = item
                .get("edited_speaker_key")
                .and_then(|v| v.as_str())
                .filter(|k| !k.is_empty())
                .and_then(|k| names.get(k).cloned());
            let label = match (given.as_ref().or(named), tag) {
                (Some(name), _) => name.clone(),
                (None, Some(t)) => meetings::default_remote_speaker_name(t),
                (None, None) => routing::speaker_label(speaker).to_string(),
            };
            let timestamp_ms = item.get("timestamp_ms").and_then(|v| v.as_i64()).unwrap_or(0);
            let id = item
                .get("id")
                .and_then(|v| v.as_str())
                .filter(|id| !id.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| routing::fallback_segment_id(timestamp_ms, speaker, text));
            Some(Seg {
                id,
                text: text.to_string(),
                speaker: label,
                timestamp_ms: routing::relative_ms(timestamp_ms, start_ms),
            })
        })
        .collect()
}

/// In the background: build `key`'s record with `build` on a blocking
/// thread (documents, token count, DB reads stay off the command's path),
/// record it unless a request already did, and start the session. Work for
/// a scope closed meanwhile (meeting ended / view left) is discarded, and a
/// session that finished starting after the close is closed again. A
/// definite outage found at start (not installed / not logged in) marks
/// Claude unavailable so requests go straight to the fallback.
pub(crate) fn start_session_in_background(
    app: &AppHandle,
    key: SessionKey,
    build: impl Fn(&AppState) -> Result<SessionRecord, String> + Send + Sync + 'static,
) {
    start_session_attempt(app, key, std::sync::Arc::new(build), true);
}

/// One try of [`start_session_in_background`]. The generation is read before
/// the record is built: if the scope restarts in between, the session is not
/// started from that record and (once) the record is built again.
// A one-off shape; a named alias would not make it clearer.
#[allow(clippy::type_complexity)]
fn start_session_attempt(
    app: &AppHandle,
    key: SessionKey,
    build: std::sync::Arc<dyn Fn(&AppState) -> Result<SessionRecord, String> + Send + Sync>,
    retry: bool,
) {
    let (epoch, generation) = {
        let state = app.state::<AppState>();
        (state.meeting_sessions.epoch(&key.scope), state.agent_sessions.generation_for(&key))
    };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let label = routing::session_key_label(&key);
        let built = {
            let app = app.clone();
            let build = build.clone();
            tokio::task::spawn_blocking(move || build(&app.state::<AppState>())).await
        };
        let state = app.state::<AppState>();
        let record = match built {
            Ok(Ok(record)) => record,
            Ok(Err(e)) => {
                log::warn!("Claude session {label} not prepared: {e}");
                if key.with_sources {
                    note_sources_failure(&app, &key, &e);
                }
                return;
            }
            Err(e) => {
                log::warn!("Claude session {label} not prepared: {e}");
                return;
            }
        };
        if !state.meeting_sessions.insert_checked(key.clone(), record, epoch, Some(generation)) {
            // Closed while the record was built: nothing to start. Restarted
            // while it was built (same epoch): build it again, once.
            if retry && state.meeting_sessions.epoch(&key.scope) == epoch {
                start_session_attempt(&app, key, build, false);
            }
            return;
        }
        let Some(record) = state.meeting_sessions.get(&key) else {
            return;
        };
        if record.stateless_only {
            return;
        }
        let init = SessionInit {
            system_prompt: record.system_prompt,
            preload: record.preload,
            sources: record.sources,
        };
        match state.agent_sessions.ensure_at(&key, init, None, Some(generation)).await {
            Ok(handle) => {
                if key.with_sources {
                    state.sources_cooldown.clear_key(&key);
                }
                // Closed (and not reopened) while it was starting: close exactly
                // this session (never a newer one that took the key); live
                // sessions are never reaped.
                let closed = state.meeting_sessions.epoch(&key.scope) != epoch
                    && !state.meeting_sessions.contains(&key);
                if closed {
                    if let Some(handle) = state.agent_sessions.retire_handle_if_idle(&key, &handle) {
                        handle.close().await;
                    }
                }
            }
            Err(e) if crate::llm::cli_agent::manager::is_scope_changed(&e) => {
                // Restarted while it started: that record is gone. Build a new one, once.
                log::info!("Claude session {label} was restarted while it started");
                // The record this attempt stored is from before the restart: gone.
                state.meeting_sessions.remove_if_generation(&key, generation);
                if retry {
                    start_session_attempt(&app, key, build, false);
                }
            }
            Err(e) => {
                log::warn!("Claude session {label} did not start: {e}");
                if key.with_sources && crate::commands::intelligence_commands::is_sources_start_failure(&e) {
                    note_sources_failure(&app, &key, &e.to_string());
                }
                if let Some(kind @ (AgentErrorKind::NotInstalled | AgentErrorKind::Outdated | AgentErrorKind::NotLoggedIn)) =
                    routing::unavailable_kind(&e)
                {
                    state.claude_health.mark_unavailable(kind);
                }
            }
        }
    });
}

/// A with-sources session failed to start: answers that ask for sources use
/// the plain session for [`routing::SOURCES_COOLDOWN`], then one background
/// retry runs (unless the failure was cleared or replaced meanwhile).
pub(crate) fn note_sources_failure(app: &AppHandle, key: &SessionKey, reason: &str) {
    let state = app.state::<AppState>();
    let generation = state.sources_cooldown.fail(key, reason, std::time::Instant::now());
    let wait = state.sources_cooldown.duration();
    // The retry starts the same session key (its start clears that key's failure).
    let retry_key = key.clone();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(wait).await;
        let state = app.state::<AppState>();
        if !state.sources_cooldown.begin_retry(&retry_key, generation) {
            return;
        }
        retry_sources_key(&app, retry_key);
    });
}

/// Start the with-sources session `key` again in the background (the result
/// clears or renews the cooldown).
fn retry_sources_key(app: &AppHandle, key: SessionKey) {
    let state = app.state::<AppState>();
    state.meeting_sessions.clear_sources(&key.scope);
    match key.scope.clone() {
        SessionScope::Live(_) => {
            start_session_in_background(app, key.clone(), move |state| live_session_record_for(state, &key, &[]))
        }
        SessionScope::Past(id) => {
            start_session_in_background(app, key.clone(), move |state| past_session_record_for(state, &id, &key))
        }
        SessionScope::Utility | SessionScope::Workspace(_) | SessionScope::Notes(_) | SessionScope::Brief(_) => {}
    }
}

/// The user asked to try the sources again (from the error state): forget the
/// failure and restart the with-sources sessions now.
#[command]
pub fn retry_sources_session(app: AppHandle) -> Result<(), UserError> {
    restart_sources_sessions(&app);
    Ok(())
}

/// The sources changed: forget and close every with-sources session (their
/// records are rebuilt from the new settings on the next request), and start
/// the running meeting's Fast one again when sources are still enabled. All in
/// the background; plain sessions are untouched.
pub(crate) fn restart_sources_sessions(app: &AppHandle) {
    let state = app.state::<AppState>();
    // A new try: sources or secrets changed, or the user asked.
    state.sources_cooldown.clear();
    let mut scopes = state.meeting_sessions.scopes_with_sources();
    for status in state.agent_sessions.snapshot().into_iter().filter(|s| s.with_sources) {
        let scope = match (status.scope.as_str(), status.meeting_id) {
            ("live", Some(id)) => SessionScope::Live(id),
            ("past", Some(id)) => SessionScope::Past(id),
            _ => continue,
        };
        if !scopes.contains(&scope) {
            scopes.push(scope);
        }
    }
    for scope in &scopes {
        state.meeting_sessions.clear_sources(scope);
    }
    let live = state.live_meeting.lock().ok().and_then(|m| m.as_ref().map(|m| m.id.clone()));
    let rewarm = live.filter(|id| {
        let held = held_sources(&state, &runtime::for_meeting(&state, id).scope);
        routing::cli_agent_is_active(&state) && (held.folders || held.servers)
    });
    let sessions = state.agent_sessions.clone();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        for scope in &scopes {
            sessions.close_sources(scope).await;
        }
        if let Some(id) = rewarm {
            let key = SessionKey::sources(SessionScope::Live(id), Tier::Fast);
            start_session_in_background(&app, key, |state| live_session_record(state, Tier::Fast, &[], true));
        }
    });
}

/// The scope of a meeting changed (a borrowed workspace added or removed, a
/// new home, or its material or instructions edited): forget and close its
/// sessions, which hold the old documents and sources, and warm the running
/// meeting's Fast ones again with the new scope. Like a sources restart:
/// in the background, requests in flight finish or restart on their own, and
/// other meetings' sessions are untouched.
pub(crate) fn restart_meeting_sessions(app: &AppHandle, meeting_id: &str) {
    let state = app.state::<AppState>();
    state.sources_cooldown.clear();
    let live_scope = SessionScope::Live(meeting_id.to_string());
    let past_scope = SessionScope::Past(meeting_id.to_string());
    // Its notes and brief sessions were started with context from the same
    // scope: they start again too (a run builds its own context each time).
    let aux_scopes = [SessionScope::Notes(meeting_id.to_string()), SessionScope::Brief(meeting_id.to_string())];
    // The brief drops its sheet and looks the new scope up now.
    if let Some(rt) = crate::live_runtime::global() {
        rt.scope_changed(meeting_id);
        // Its sessions start again: they get the brief and memory again.
        rt.forget_sessions(meeting_id);
    }
    let is_live = live_meeting_is(&state, meeting_id);
    state.meeting_sessions.remove_scope(&live_scope);
    state.meeting_sessions.remove_scope(&past_scope);
    // The old sessions leave their keys at once; a request that comes next
    // starts a new session under the new record and never queues behind the
    // old ones, which only finish the turn they are in and close.
    state.agent_sessions.detach_scope(&live_scope);
    state.agent_sessions.detach_scope(&past_scope);
    for scope in &aux_scopes {
        state.agent_sessions.detach_scope(scope);
    }
    let rewarm = is_live && routing::cli_agent_is_active(&state);
    let with_sources = rewarm && {
        let held = held_sources(&state, &runtime::for_meeting(&state, meeting_id).scope);
        held.folders || held.servers
    };
    let sessions = state.agent_sessions.clone();
    let app = app.clone();
    let id = meeting_id.to_string();
    if rewarm {
        let key = SessionKey::plain(SessionScope::Live(id.clone()), Tier::Fast);
        start_session_in_background(&app, key, |state| live_session_record(state, Tier::Fast, &[], false));
        if with_sources {
            let key = SessionKey::sources(SessionScope::Live(id), Tier::Fast);
            start_session_in_background(&app, key, |state| live_session_record(state, Tier::Fast, &[], true));
        }
    }
    tauri::async_runtime::spawn(async move {
        let bound = crate::llm::cli_agent::manager::DRAIN_TIMEOUT;
        sessions.close_retired_graceful(&live_scope, bound).await;
        sessions.close_retired_graceful(&past_scope, bound).await;
        for scope in &aux_scopes {
            sessions.close_retired_graceful(scope, bound).await;
        }
    });
}

/// The material of these chats' workspace changed: their sessions leave at once
/// (the next run starts one from its fresh context) and close after the turn
/// they are in.
pub(crate) fn restart_chat_sessions(app: &AppHandle, chat_ids: Vec<String>) {
    if chat_ids.is_empty() {
        return;
    }
    let state = app.state::<AppState>();
    let scopes: Vec<SessionScope> = chat_ids.into_iter().map(SessionScope::Workspace).collect();
    for scope in &scopes {
        state.agent_sessions.detach_scope(scope);
    }
    let sessions = state.agent_sessions.clone();
    tauri::async_runtime::spawn(async move {
        for scope in &scopes {
            sessions.close_retired_graceful(scope, crate::llm::cli_agent::manager::DRAIN_TIMEOUT).await;
        }
    });
}

/// The saved transcript of a meeting changed (a line edited, given to another person, a version switched):
/// the Claude session of its past view holds the old one, so it leaves its key at once and the next request
/// starts a new one from the transcript as it reads now. A turn in flight finishes on the old session, which
/// closes after it: nothing streaming is cut. Its stored record is stale by generation and is built again.
pub(crate) fn past_transcript_changed(state: &AppState, meeting_id: &str) {
    let scope = SessionScope::Past(meeting_id.to_string());
    if state.agent_sessions.detach_scope(&scope) == 0 {
        return;
    }
    let sessions = state.agent_sessions.clone();
    tauri::async_runtime::spawn(async move {
        sessions.close_retired_graceful(&scope, crate::llm::cli_agent::manager::DRAIN_TIMEOUT).await;
    });
}

fn live_meeting_is(state: &AppState, meeting_id: &str) -> bool {
    state.live_meeting.lock().ok().is_some_and(|m| m.as_ref().is_some_and(|m| m.id == meeting_id))
}

/// A meeting that no longer exists: every session of it ends and nothing
/// starts again (no rewarm), and its notes and brief stop.
pub(crate) fn drop_meeting_sessions(app: &AppHandle, meeting_id: &str) {
    let state = app.state::<AppState>();
    if let Some(rt) = crate::live_runtime::global() {
        rt.meeting_deleted(meeting_id);
    }
    state.restarts.forget(&format!("meeting:{meeting_id}"));
    let scopes = [
        SessionScope::Live(meeting_id.to_string()),
        SessionScope::Past(meeting_id.to_string()),
        SessionScope::Notes(meeting_id.to_string()),
        SessionScope::Brief(meeting_id.to_string()),
    ];
    for scope in &scopes {
        state.meeting_sessions.remove_scope(scope);
        state.agent_sessions.detach_scope(scope);
    }
    let sessions = state.agent_sessions.clone();
    tauri::async_runtime::spawn(async move {
        for scope in &scopes {
            sessions.close_retired_graceful(scope, crate::llm::cli_agent::manager::DRAIN_TIMEOUT).await;
        }
    });
}

/// Forget and close every session of `scope` without blocking the caller
/// (closing waits for a session that is still starting).
fn close_scope_in_background(state: &AppState, scope: SessionScope) {
    state.meeting_sessions.remove_scope(&scope);
    let sessions = state.agent_sessions.clone();
    tauri::async_runtime::spawn(async move { sessions.close_scope(&scope).await });
}

/// Start the Claude session of a past meeting opened in the meeting view
/// (Deep tier; summary + transcript preloaded). Does nothing unless the
/// Claude CLI is the active provider. Returns at once; the session starts in
/// the background.
#[command]
pub async fn start_past_meeting_session(
    meeting_id: String,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), String> {
    let Some(kind) = routing::active_cli_kind(&state) else {
        return Ok(());
    };
    // the session preloads the summary and the transcript: never for a meeting kept out of AI
    if crate::ai_privacy::state_is_private(&state, &meeting_id) {
        return Ok(());
    }
    let scope = SessionScope::Past(meeting_id.clone());
    let cfg = state.cli_settings.config(kind);
    let key = SessionKey::plain(scope.clone(), tier_for("MeetingSummary", &scope, &cfg));
    start_session_in_background(&app, key, move |state| past_session_record(state, &meeting_id, false));
    Ok(())
}

/// Close the Claude session of a past meeting (the meeting view was left).
#[command]
pub async fn close_past_meeting_session(
    meeting_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    close_scope_in_background(&state, SessionScope::Past(meeting_id.clone()));
    if let Some(ai) = state.ai_runs.clone() {
        tauri::async_runtime::spawn(async move { ai.close_meeting(&meeting_id).await });
    }
    Ok(())
}

#[command]
pub async fn save_meeting_ai_interactions(
    meeting_id: String,
    ai_interactions_json: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let ai_interactions: serde_json::Value = serde_json::from_str(&ai_interactions_json)
        .map_err(UserError::internal)?;

    let update = MeetingUpdate {
        title: None,
        end_time: None,
        duration_seconds: None,
        transcript: None,
        ai_interactions: Some(ai_interactions),
        summary: None,
        config_snapshot: None,
        recording_path: None,
        recording_size: None,
        waveform_path: None,
        recording_offset_ms: None,
    };

    meetings::update_meeting(db.connection(), &meeting_id, &update)
        .map_err(UserError::db_write)
}

#[command]
pub async fn start_meeting(
    title: Option<String>,
    workspace_id: Option<String>,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<String, UserError> {
    // Before anything starts (audio, recording): no database, no meeting, and a
    // sentence that says why. The page calls this before it opens the microphone.
    let db = state.database.as_ref().ok_or_else(|| match &state.db_problem {
        Some(problem) => UserError::new("meeting.cannotStartFileProblem").with("reason", problem.message.as_str()),
        None => UserError::new("meeting.cannotStartFileClosed"),
    })?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let title = title.unwrap_or_else(|| {
        format!(
            "Meeting {}",
            chrono::Local::now().format("%Y-%m-%d %H:%M")
        )
    });

    // A requested workspace that is unknown or archived falls back to the default one, and
    // the response says so (`workspace_notice`): a meeting always starts when the database
    // is open. The meeting and its home are created in one transaction: no orphan row.
    let (mut meeting, workspace_notice) = create_meeting_filed(db.connection(), &title, workspace_id.as_deref(), crate::workspace::available())?;
    // every title a meeting starts with is a placeholder (a default or a detected call's name)
    crate::meeting_title::mark_title_source(db.connection(), &meeting.id, crate::meeting_title::AUTO);
    // a calendar event that is on now (or about to start) names the meeting and lists its attendees
    if let Some(event_title) = crate::calendar::apply_on_start(db.connection(), &meeting.id) {
        meeting.title = event_title;
    }
    state.meeting_active.store(true, Ordering::SeqCst);

    // Clear per-meeting state so the new meeting starts fresh.
    // The intelligence buffer and last detected question persist across
    // meetings otherwise, leaking the previous meeting's transcript into
    // the first AI call of the new meeting.
    drop(db); // release DB lock before acquiring other locks
    // A voice note still being recorded is saved now. Off this thread: saving it takes the
    // database, and a start holding the note's lock may be opening the microphone.
    let note_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || crate::voice_note::meeting_started(&note_app));
    if let Some(intel_arc) = state.intelligence.as_ref() {
        if let Ok(mut engine) = intel_arc.lock() {
            engine.clear_session();
        }
    }
    if let Some(rag_arc) = state.rag.as_ref() {
        if let Ok(mut rag_mgr) = rag_arc.lock() {
            if let Some(indexer) = rag_mgr.transcript_indexer_mut() {
                indexer.set_owner(Some(meeting.id.clone()));
                indexer.reset();
            }
        }
    }

    // Live Claude session: start the Fast session now so the first request
    // finds it warm (the frontend pushes the scenario before this call).
    let start_ms = chrono::DateTime::parse_from_rfc3339(&meeting.start_time)
        .map(|t| t.timestamp_millis())
        .unwrap_or_else(|_| chrono::Utc::now().timestamp_millis());
    if let Ok(mut live) = state.live_meeting.lock() {
        *live = Some(LiveMeeting {
            id: meeting.id.clone(),
            start_ms,
        });
    }
    // Notes and brief start by themselves where the user turned them on for every meeting.
    if let Some(rt) = crate::live_runtime::global() {
        rt.on_meeting_start(&meeting.id);
    }
    if routing::cli_agent_is_active(&state) {
        let key = SessionKey::plain(SessionScope::Live(meeting.id.clone()), Tier::Fast);
        start_session_in_background(&app, key, |state| {
            live_session_record(state, Tier::Fast, &[], false)
        });
        // The with-sources Fast session warms beside it, so the first answer
        // with a pill on finds it ready. Deep ones start on first use.
        let scope = runtime::for_meeting(&state, &meeting.id).scope;
        let held = held_sources(&state, &scope);
        let has_sources = held.folders || held.servers;
        if has_sources {
            let key = SessionKey::sources(SessionScope::Live(meeting.id.clone()), Tier::Fast);
            start_session_in_background(&app, key, |state| {
                live_session_record(state, Tier::Fast, &[], true)
            });
        }
    }

    meeting_response(&meeting, workspace_notice)
}

/// Creates the meeting in the workspace asked for. With no workspace asked for it goes to the
/// default one (General when that fails too, and with no home at all as the last resort). A
/// workspace that was asked for and cannot be used never turns into another one: the meeting
/// starts filed nowhere, and the sentence says so.
pub(crate) fn create_meeting_filed(
    conn: &rusqlite::Connection,
    title: &str,
    requested: Option<&str>,
    workspaces: bool,
) -> Result<(meetings::Meeting, Option<UserError>), UserError> {
    use crate::workspace::meetings as ws_meetings;
    use crate::workspace::store::StartHome;
    if !workspaces {
        return ws_meetings::create_meeting_in(conn, title, None).map(|m| (m, None));
    }
    let asked = requested.filter(|id| !id.is_empty()).is_some();
    let (home, notice) = crate::workspace::store::home_for_start(conn, requested);
    let home = match home {
        StartHome::Unfiled => return ws_meetings::create_meeting_unfiled(conn, title).map(|m| (m, notice)),
        StartHome::Home(h) => h,
    };
    match ws_meetings::create_meeting_in(conn, title, Some(&home)) {
        Ok(m) => Ok((m, notice)),
        Err(first) => {
            log::warn!("The meeting could not be filed in {home}: {first}");
            if asked {
                let note = UserError::new("workspace.startUnusable").place("No workspace", "workspace:chip.noWorkspace");
                return ws_meetings::create_meeting_unfiled(conn, title).map(|m| (m, Some(note))).map_err(|_| first);
            }
            let general = crate::workspace::types::GENERAL_ID;
            let last_resorts: &[Option<&str>] = if home == general { &[None] } else { &[Some(general), None] };
            for next in last_resorts {
                if let Ok(m) = ws_meetings::create_meeting_in(conn, title, *next) {
                    return Ok((m, None));
                }
            }
            Err(first)
        }
    }
}

/// The JSON `start_meeting` answers with: the meeting, plus `workspace_notice` only when it
/// was filed somewhere other than asked.
pub(crate) fn meeting_response(meeting: &meetings::Meeting, notice: Option<UserError>) -> Result<String, UserError> {
    let mut value = serde_json::to_value(meeting).map_err(UserError::internal)?;
    if let (Some(text), Some(obj)) = (notice, value.as_object_mut()) {
        // The English sentence stays as `workspace_notice`; the code and values let the window say it in its own language.
        obj.insert("workspace_notice".to_string(), serde_json::Value::String(text.message.clone()));
        if !text.code.is_empty() {
            obj.insert("workspace_notice_code".to_string(), serde_json::Value::String(text.code.clone()));
            obj.insert("workspace_notice_params".to_string(), serde_json::Value::Object(text.params.clone()));
        }
    }
    serde_json::to_string(&value).map_err(UserError::internal)
}

#[command]
pub async fn end_meeting(
    meeting_id: String,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), UserError> {
    state.meeting_active.store(false, Ordering::SeqCst);
    // A voice note kept after a failure can be retried again: its card comes back.
    let note_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || crate::voice_note::show_kept(&note_app));
    // An open screen area picker belongs to the meeting that just ended.
    state.screen_picker.cancel();
    if let Ok(mut live) = state.live_meeting.lock() {
        if live.as_ref().map(|m| m.id == meeting_id).unwrap_or(true) {
            *live = None;
        }
    }
    close_scope_in_background(&state, SessionScope::Live(meeting_id.clone()));
    // The live transcript chunks belong to the meeting that just ended: no later
    // request may search them, and they are not kept.
    if let Some(rag_arc) = state.rag.as_ref() {
        if let Ok(mut rag_mgr) = rag_arc.lock() {
            if let Some(indexer) = rag_mgr.transcript_indexer_mut() {
                if indexer.owner() == Some(meeting_id.as_str()) {
                    indexer.set_owner(None);
                }
            }
        }
    }
    if let Some(db) = state.database.as_ref() {
        if let Ok(db) = db.lock() {
            let _ = crate::workspace::purge::purge_transcript_chunks(db.connection(), &meeting_id);
        }
    }
    if let Ok(mut warned) = state.material_warned.lock() {
        warned.remove(&meeting_id);
    }
    state.restarts.forget(&format!("meeting:{meeting_id}"));
    // Notes and brief: a bounded final pass in the background (never delays the end),
    // then their sessions end after the turn they are in.
    if let Some(rt) = crate::live_runtime::global() {
        rt.on_meeting_end(&meeting_id);
    } else if let Some(ai) = state.ai_runs.clone() {
        let id = meeting_id.clone();
        tauri::async_runtime::spawn(async move { ai.close_meeting(&id).await });
    }
    crate::workspace_chat::runtime::meeting_ended(&state.workspace_chat, &meeting_id);

    let db_arc = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?
        .clone();

    let (meeting_start_time, end_time, duration_seconds) = {
        let db = db_arc
            .lock()
            .map_err(|_| UserError::busy())?;

        // Get the meeting to calculate duration + extract start_time for offset calc
        let meeting = meetings::get_meeting(db.connection(), &meeting_id)
            .map_err(UserError::db_read)?;

        let end_time = chrono::Utc::now().to_rfc3339();

        // Calculate duration
        let duration_seconds = chrono::DateTime::parse_from_rfc3339(&end_time)
            .ok()
            .and_then(|end| {
                chrono::DateTime::parse_from_rfc3339(&meeting.start_time)
                    .ok()
                    .map(|start| (end - start).num_seconds())
            });

        let update = MeetingUpdate {
            title: None,
            end_time: Some(end_time.clone()),
            duration_seconds,
            transcript: None,
            ai_interactions: None,
            summary: None,
            config_snapshot: None,
            recording_path: None,
            recording_size: None,
            waveform_path: None,
            recording_offset_ms: None,
        };

        meetings::update_meeting(db.connection(), &meeting_id, &update)
            .map_err(UserError::db_write)?;

        (meeting.start_time, end_time, duration_seconds)
    };

    // Local speaker detection: a second look at who is who, once the windows have saved the meeting.
    crate::diarize::session::meeting_ended(&app, &meeting_id);

    // ── Post-meeting recording pipeline ───────────────────────────────────────
    // Take the pending recording info stored by stop_capture (if any).
    // This is populated when recording_enabled was true for this meeting.
    let pending = {
        let mut lock = state
            .pending_recording
            .lock()
            .map_err(|_| UserError::busy())?;
        lock.take()
    };

    if let Some(recording) = pending {
        // Calculate offset: how many ms into the meeting did recording start?
        // meeting_start_epoch_ms is parsed from the ISO 8601 start_time.
        let recording_offset_ms: i64 = chrono::DateTime::parse_from_rfc3339(&meeting_start_time)
            .ok()
            .map(|start| {
                let start_ms = start.timestamp_millis();
                recording.start_time_ms as i64 - start_ms
            })
            .unwrap_or(0)
            .max(0); // clamp to 0 if recording started before the meeting (shouldn't happen)

        log::info!(
            "Spawning post-meeting pipeline for meeting {} (offset={}ms)",
            meeting_id,
            recording_offset_ms
        );

        // Spawn the pipeline — don't await, return the IPC response immediately.
        // Counted so an update restart can wait for it (install_update_now).
        let jobs = state.recording_jobs.clone();
        jobs.fetch_add(1, Ordering::SeqCst);
        tokio::spawn(async move {
            crate::audio::process_recording(
                recording.wav_path,
                meeting_id,
                recording_offset_ms,
                db_arc,
                app,
            )
            .await;
            jobs.fetch_sub(1, Ordering::SeqCst);
        });
    } else {
        log::info!(
            "Meeting {} ended with no pending recording (recording not enabled or already consumed)",
            meeting_id
        );
    }

    let _ = (end_time, duration_seconds); // suppress unused warnings
    Ok(())
}

#[command]
pub async fn list_meetings(
    limit: Option<u32>,
    offset: Option<u32>,
    state: State<'_, AppState>,
) -> Result<String, UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let limit = limit.unwrap_or(50);
    let offset = offset.unwrap_or(0);

    let summaries = meetings::list_meetings(db.connection(), limit, offset)
        .map_err(UserError::db_read)?;

    serde_json::to_string(&summaries).map_err(UserError::internal)
}

#[command]
pub async fn get_meeting(
    meeting_id: String,
    state: State<'_, AppState>,
) -> Result<String, UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let meeting = meetings::get_meeting(db.connection(), &meeting_id)
        .map_err(UserError::db_read)?;

    serde_json::to_string(&meeting).map_err(UserError::internal)
}

#[command]
pub async fn delete_meeting(
    meeting_id: String,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), UserError> {
    use crate::commands::workspace_commands::{change_and_restart, delete_touch};
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    // Its notes and brief stop first and save nothing (a save never recreates a row anyway).
    if let Some(rt) = crate::live_runtime::global() {
        rt.meeting_deleted(&meeting_id);
    }
    // Everything about the meeting goes in one step: rows of every table
    // (cached translations, notes, brief, search passages, borrowed ...). Its
    // sessions end and the chats of its workspace stop using it (a change of
    // access like any other).
    let files = change_and_restart::<_, UserError>(&state, &app, |conn| delete_touch(conn, &meeting_id), || {
        let db = db
            .lock()
            .map_err(|_| UserError::busy())?;
        let tx = db
            .connection()
            .unchecked_transaction()
            .map_err(UserError::db_write)?;
        let files = crate::workspace::purge::purge_meeting(&tx, &meeting_id)?;
        tx.commit().map_err(UserError::db_write)?;
        Ok(files)
    })?;
    // Then the recording and waveform, only if they are in NexQ's recordings folder.
    if let Some(dir) = crate::workspace::purge::recordings_dir() {
        crate::workspace::purge::delete_files_inside(&dir, &files);
    }
    crate::workspace_chat::runtime::meeting_deleted(&state.workspace_chat, &meeting_id);
    close_scope_in_background(&state, SessionScope::Past(meeting_id));
    Ok(())
}

#[command]
pub async fn search_meetings(
    query: String,
    state: State<'_, AppState>,
) -> Result<String, UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let results = meetings::search_meetings(db.connection(), &query)
        .map_err(UserError::db_read)?;

    serde_json::to_string(&results).map_err(UserError::internal)
}

#[command]
pub async fn rename_meeting(
    meeting_id: String,
    new_title: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let update = MeetingUpdate {
        title: Some(new_title),
        end_time: None,
        duration_seconds: None,
        transcript: None,
        ai_interactions: None,
        summary: None,
        config_snapshot: None,
        recording_path: None,
        recording_size: None,
        waveform_path: None,
        recording_offset_ms: None,
    };

    meetings::update_meeting(db.connection(), &meeting_id, &update)
        .map_err(UserError::db_write)?;
    // the user's own title: the AI never replaces it
    crate::meeting_title::mark_title_source(db.connection(), &meeting_id, crate::meeting_title::USER);
    Ok(())
}

/// Asks the user's model for a title and stores it unless the user renamed the
/// meeting. `kind` is "summary" or "transcript" (what `text` is). Returns the
/// new title, or None when nothing changed (no model, renamed, unusable answer).
#[command]
pub async fn suggest_meeting_title(
    meeting_id: String,
    kind: String,
    text: String,
    current_title: Option<String>,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<Option<String>, UserError> {
    crate::meeting_title::suggest(&app, &state, &meeting_id, &kind, &text, current_title.as_deref().unwrap_or("")).await
}

/// The folders an export may never go into: system locations and NexQ's own data.
fn export_protected(app: &AppHandle) -> Vec<std::path::PathBuf> {
    let app_dirs: Vec<std::path::PathBuf> = [
        app.path().app_data_dir(),
        app.path().app_config_dir(),
        app.path().app_local_data_dir(),
    ]
    .into_iter()
    .filter_map(Result::ok)
    .collect();
    crate::export_file::protected_folders(&app_dirs)
}

/// What the settings show about the automatic-export folder.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportFolderInfo {
    /// The folder kept by the backend, if one is chosen.
    pub folder: Option<String>,
}

/// The export folder kept by the backend.
#[command]
pub async fn get_export_folder() -> Result<ExportFolderInfo, UserError> {
    let folder = crate::export_file::load_folder(&crate::export_file::CredentialFolderStore).ok().map(|p| p.to_string_lossy().to_string());
    Ok(ExportFolderInfo { folder })
}

/// Opens the native folder picker and keeps the chosen folder in the credential store. The
/// webview can't name a folder itself. Refuses system and NexQ data folders, hidden
/// (dot) folders and network or device paths. Returns the folder, or null when cancelled.
#[command]
pub async fn pick_export_folder(app: AppHandle) -> Result<Option<String>, UserError> {
    use tauri_plugin_dialog::DialogExt;
    let protected = export_protected(&app);
    let dialog_app = app.clone();
    // The picker is the operating system's own window: its title follows the app's language.
    let title = crate::tray::catalog::text(crate::tray::catalog::Msg::DialogExportFolder);
    let picked = tokio::task::spawn_blocking(move || {
        dialog_app.dialog().file().set_title(title).blocking_pick_folder()
    })
    .await
    .map_err(|e| UserError::because("export.pickerFailed", e))?;
    let Some(picked) = picked else { return Ok(None) };
    let picked = picked.into_path().map_err(|e| UserError::because("export.pickedUnusable", e))?;
    let folder = crate::export_file::choose_folder(&picked, &protected)?;
    crate::export_file::save_folder(&crate::export_file::CredentialFolderStore, &folder)?;
    Ok(Some(folder.to_string_lossy().to_string()))
}

/// Forgets the export folder: nothing is written until one is picked again.
#[command]
pub async fn clear_export_folder() -> Result<(), UserError> {
    Ok(crate::export_file::clear_folder(&crate::export_file::CredentialFolderStore)?)
}

/// Writes an automatic export into the folder the backend keeps (`pick_export_folder`),
/// never into one the caller names and never one read from `config.json`. Refuses when no
/// folder is chosen, a system or NexQ data folder, a hidden (dot) folder, a network or
/// device path, an extension other than md/srt/vtt/json and a content over 20 MB. The
/// name is made safe and a file that exists is never overwritten (" (2)", " (3)").
/// Returns the path.
#[command]
pub async fn write_export_file(
    stem: String,
    extension: String,
    content: String,
    app: AppHandle,
) -> Result<String, UserError> {
    let protected = export_protected(&app);
    let folder = crate::export_file::load_folder(&crate::export_file::CredentialFolderStore)?;
    crate::export_file::write_export(&folder, &protected, &stem, &extension, &content)
        .map(|p| p.to_string_lossy().to_string())
}

#[command]
pub async fn update_meeting_summary(
    meeting_id: String,
    summary: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let update = MeetingUpdate {
        title: None,
        end_time: None,
        duration_seconds: None,
        transcript: None,
        ai_interactions: None,
        summary: Some(summary),
        config_snapshot: None,
        recording_path: None,
        recording_size: None,
        waveform_path: None,
        recording_offset_ms: None,
    };

    meetings::update_meeting(db.connection(), &meeting_id, &update)
        .map_err(UserError::db_write)
}

#[command]
pub async fn append_transcript_segment(
    meeting_id: String,
    segment: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    // Parse the frontend segment (which may lack meeting_id and created_at)
    let partial: serde_json::Value = serde_json::from_str(&segment)
        .map_err(UserError::internal)?;

    let full_segment = TranscriptSegment {
        id: partial["id"].as_str().unwrap_or("unknown").to_string(),
        meeting_id: meeting_id.clone(),
        text: partial["text"].as_str().unwrap_or("").to_string(),
        speaker: partial["speaker"].as_str().unwrap_or("Unknown").to_string(),
        speaker_id: partial["speaker_id"].as_str().map(|s| s.to_string()),
        speaker_tag: partial["speaker_tag"].as_str().map(|s| s.to_string()),
        timestamp_ms: partial["timestamp_ms"].as_i64().unwrap_or(0),
        is_final: partial["is_final"].as_bool().unwrap_or(true),
        confidence: partial["confidence"].as_f64().unwrap_or(0.0),
        created_at: chrono::Utc::now().to_rfc3339(),
        ..Default::default()
    };

    meetings::append_transcript_segment(db.connection(), &meeting_id, &full_segment)
        .map_err(UserError::db_write)
}

// ── In-person meeting mode commands ─────────────────────────────────────────

#[command]
pub async fn save_meeting_speakers(
    meeting_id: String,
    speakers_json: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let speakers: Vec<MeetingSpeaker> = serde_json::from_str(&speakers_json)
        .map_err(UserError::internal)?;

    let memory_on = state.speaker_memory.load(std::sync::atomic::Ordering::Relaxed);
    meetings::save_meeting_speakers_learning(db.connection(), &meeting_id, &speakers, memory_on)
        .map_err(UserError::db_write)?;

    // Speaker memory: names typed in the overlay become people now that the rows are saved
    // (the pass after the meeting may have run before this save, or may run after it).
    if memory_on {
        match crate::diarize::memory::after_speakers_saved(db.connection(), &meeting_id) {
            Ok(true) => {
                let _ = tauri::Emitter::emit(&app, "meeting_speakers_updated", serde_json::json!({ "meeting_id": meeting_id }));
            }
            Ok(false) => {}
            Err(e) => log::warn!("Speaker memory: could not link the saved speakers of {meeting_id}: {e}"),
        }
    }
    drop(db);
    // The search index writes the meeting's passages with these names: read the meeting again.
    crate::workspace_chat::runtime::meeting_ended(&state.workspace_chat, &meeting_id);
    Ok(())
}

#[command]
pub async fn save_meeting_bookmarks(
    meeting_id: String,
    bookmarks_json: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let bookmarks: Vec<MeetingBookmark> = serde_json::from_str(&bookmarks_json)
        .map_err(UserError::internal)?;

    meetings::save_meeting_bookmarks(db.connection(), &meeting_id, &bookmarks)
        .map_err(UserError::db_write)
}

#[command]
pub async fn add_meeting_bookmark(
    bookmark_json: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let bookmark: MeetingBookmark = serde_json::from_str(&bookmark_json)
        .map_err(UserError::internal)?;

    meetings::add_meeting_bookmark(db.connection(), &bookmark)
        .map_err(UserError::db_write)
}

#[command]
pub async fn update_meeting_bookmark(
    bookmark_id: String,
    note: Option<String>,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    meetings::update_meeting_bookmark_note(db.connection(), &bookmark_id, note.as_deref())
        .map_err(UserError::db_write)
}

#[command]
pub async fn delete_meeting_bookmark(
    bookmark_id: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    meetings::delete_meeting_bookmark(db.connection(), &bookmark_id)
        .map_err(UserError::db_write)
}

#[command]
pub async fn save_meeting_action_items(
    meeting_id: String,
    items_json: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let items: Vec<MeetingActionItem> = serde_json::from_str(&items_json)
        .map_err(UserError::internal)?;

    meetings::save_meeting_action_items(db.connection(), &meeting_id, &items)
        .map_err(UserError::db_write)
}

#[command]
pub async fn update_action_item(
    item_id: String,
    completed: bool,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    meetings::update_action_item_completed(db.connection(), &item_id, completed)
        .map_err(UserError::db_write)
}

#[command]
pub async fn delete_action_item(
    item_id: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    meetings::delete_action_item(db.connection(), &item_id)
        .map_err(UserError::db_write)
}

#[command]
pub async fn save_meeting_topic_sections(
    meeting_id: String,
    sections_json: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    let sections: Vec<MeetingTopicSection> = serde_json::from_str(&sections_json)
        .map_err(UserError::internal)?;

    meetings::save_meeting_topic_sections(db.connection(), &meeting_id, &sections)
        .map_err(UserError::db_write)
}

#[command]
pub async fn update_meeting_mode(
    meeting_id: String,
    audio_mode: String,
    ai_scenario: String,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    db.connection()
        .execute(
            "UPDATE meetings SET audio_mode = ?1, ai_scenario = ?2 WHERE id = ?3",
            rusqlite::params![audio_mode, ai_scenario, meeting_id],
        )
        .map_err(UserError::db_write)?;

    Ok(())
}

#[command]
pub async fn rename_speaker(
    meeting_id: String,
    speaker_id: String,
    new_name: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), UserError> {
    let db = state
        .database
        .as_ref()
        .ok_or_else(UserError::db_not_ready)?;

    let db = db
        .lock()
        .map_err(|_| UserError::busy())?;

    // With speaker memory off this is the plain rename. With it on, the voice teaches a person when
    // that is unambiguous (the Speakers tab asks first when it is not: `rename_speaker_as`).
    let memory = state.speaker_memory.load(std::sync::atomic::Ordering::Relaxed);
    let outcome = crate::diarize::memory::rename_and_learn(db.connection(), memory, &meeting_id, &speaker_id, &new_name, &crate::diarize::memory::Choice::Auto)
        .map_err(UserError::db_write)?;
    drop(db);
    // A person was linked (or linked again): the people shown for this meeting follow.
    if outcome.person_id.is_some() {
        let _ = tauri::Emitter::emit(&app, "meeting_speakers_updated", serde_json::json!({ "meeting_id": meeting_id }));
        let _ = tauri::Emitter::emit(&app, crate::commands::speaker_memory_commands::PEOPLE_EVENT, serde_json::json!({}));
    }
    // The search index writes the meeting's passages with the speakers' names: read the meeting again.
    crate::workspace_chat::runtime::meeting_ended(&state.workspace_chat, &meeting_id);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn live_codex_uses_scoped_search_only_with_library_and_local_rag() {
        use crate::llm::cli_agent::CliAgentKind;
        use crate::rag::{config::RagConfig, RagManager};
        use std::sync::{Arc, Mutex};

        let mut state = AppState::new();
        state.cli_settings.set_active(CliAgentKind::Codex);
        assert!(!live_session_record(&state, Tier::Fast, &[], false).unwrap().rag_mode);
        let config = RagConfig { enabled: true, ..Default::default() };
        let rag = Arc::new(Mutex::new(RagManager::new(config)));
        state.rag = Some(rag.clone());
        for tier in [Tier::Fast, Tier::Deep] {
            // Even a session that starts empty can retrieve a document indexed later.
            assert!(live_session_record(&state, tier, &[], false).unwrap().rag_mode);
            assert!(!live_session_record_flags(&state, tier, &[], false, true, false).unwrap().rag_mode);
        }
        state.cli_settings.set_active(CliAgentKind::Claude);
        assert!(!live_session_record(&state, Tier::Fast, &[], false).unwrap().rag_mode);
        state.cli_settings.set_active(CliAgentKind::Codex);
        rag.lock().unwrap().update_config(RagConfig { enabled: false, ..Default::default() });
        assert!(!live_session_record(&state, Tier::Fast, &[], false).unwrap().rag_mode);
    }

    #[test]
    fn when_filing_in_the_asked_workspace_fails_the_meeting_starts_unfiled_never_in_general() {
        use crate::workspace::test_support::{memory_db, new_ws};
        let conn = memory_db();
        let ws = new_ws(&conn, "Sales", false, false);
        // Filing in any workspace fails; an unfiled home still works.
        conn.execute_batch(
            "CREATE TRIGGER refuse_filing BEFORE UPDATE OF workspace_id ON meetings
             WHEN NEW.workspace_id NOT LIKE 'unfiled:%' BEGIN SELECT RAISE(ABORT, 'no'); END;",
        )
        .unwrap();
        let (m, notice) = create_meeting_filed(&conn, "A", Some(&ws), true).unwrap();
        assert!(crate::workspace::types::is_unfiled(&m.workspace_id), "not General: {}", m.workspace_id);
        assert!(notice.unwrap().message.contains("not filed in a workspace"));
    }

    #[test]
    fn past_transcript_labels_remote_speaker_tags() {
        let transcript = serde_json::json!([
            {"id": "a", "text": "Hi", "speaker": "User", "speaker_id": "you", "timestamp_ms": 1_000, "is_final": true},
            {"id": "b", "text": "Hello", "speaker": "Them", "speaker_id": "them", "speaker_tag": "S1", "timestamp_ms": 2_000, "is_final": true},
            {"id": "c", "text": "Yes", "speaker": "Them", "speaker_id": "them", "speaker_tag": "S2", "timestamp_ms": 3_000, "is_final": true},
            {"id": "d", "text": "Plain", "speaker": "Them", "speaker_id": "them", "timestamp_ms": 4_000, "is_final": true},
            {"id": "e", "text": "Room", "speaker": "Them", "speaker_id": "speaker_0", "speaker_tag": "S1", "timestamp_ms": 5_000, "is_final": true}
        ]);
        let names: HashMap<String, String> = [
            ("them:S1", "Erin"),
            ("them", "Them"),
            ("speaker_0", "Dana"),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
        let labels: Vec<String> = past_transcript(&transcript, &names, 0).into_iter().map(|s| s.speaker).collect();
        assert_eq!(labels, vec!["You", "Erin", "Speaker 2", "Them", "Erin"]);
        // In-person line without a remote name keeps its speaker_id name.
        let names: HashMap<String, String> = [("speaker_0".to_string(), "Dana".to_string())].into_iter().collect();
        let labels: Vec<String> = past_transcript(&transcript, &names, 0).into_iter().map(|s| s.speaker).collect();
        assert_eq!(labels, vec!["You", "Speaker 1", "Speaker 2", "Them", "Dana"]);
    }

    #[test]
    fn past_transcript_names_a_line_by_the_person_it_was_given_to() {
        let transcript = serde_json::json!([
            {"id": "a", "text": "Hello", "speaker": "Them", "speaker_id": "them", "speaker_tag": "S1", "timestamp_ms": 1_000, "is_final": true, "edited_speaker_key": "them:S2"},
            {"id": "b", "text": "No speaker", "speaker": "Them", "speaker_id": "them", "timestamp_ms": 2_000, "is_final": true, "edited_speaker_key": "them:S1"},
            {"id": "c", "text": "Room", "speaker": "Them", "speaker_id": "them", "timestamp_ms": 3_000, "is_final": true, "edited_speaker_key": "speaker_0"},
            {"id": "d", "text": "By hand", "speaker": "Them", "speaker_id": "them", "speaker_tag": "S1", "timestamp_ms": 4_000, "is_final": true, "edited_speaker": "Interviewer"}
        ]);
        let names: HashMap<String, String> = [("them:S1", "Erin"), ("them:S2", "Quinn"), ("speaker_0", "Dana")].into_iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        let labels: Vec<String> = past_transcript(&transcript, &names, 0).into_iter().map(|s| s.speaker).collect();
        assert_eq!(labels, vec!["Quinn", "Erin", "Dana", "Interviewer"]);
    }

    #[test]
    fn a_meeting_asked_for_an_unusable_workspace_starts_unfiled_with_an_empty_scope_and_says_so() {
        use crate::workspace::scope::{scope_for, ScopeOwner};
        use crate::workspace::test_support::{memory_db, new_ws};
        let conn = memory_db();
        let ok = new_ws(&conn, "Sales", false, false);
        let (m, notice) = create_meeting_filed(&conn, "A", Some(&ok), true).unwrap();
        assert_eq!((m.workspace_id.as_str(), notice), (ok.as_str(), None));
        for (title, asked) in [("B", "gone".to_string()), ("C", ok.clone())] {
            if title == "C" {
                crate::workspace::store::archive_workspace(&conn, &ok, true).unwrap();
            }
            let (m, notice) = create_meeting_filed(&conn, title, Some(&asked), true).unwrap();
            assert!(crate::workspace::types::is_unfiled(&m.workspace_id), "{title}: {}", m.workspace_id);
            let notice = notice.unwrap();
            assert!(notice.message.contains("not filed in a workspace") && notice.message.contains("button to file it"), "{notice}");
            let scope = scope_for(&conn, ScopeOwner::Meeting(&m.id)).unwrap();
            assert!(scope.material_workspaces.is_empty() && scope.document_ids.is_empty() && scope.folder_ids.is_empty());
            assert!(scope.talking_point_ids.is_empty() && scope.instructions.is_empty() && !scope.unrestricted);
            // The island's picker: an ordinary move gives it a home and its material.
            crate::workspace::meetings::move_meeting_atomic(&conn, &m.id, "general").unwrap();
            assert_eq!(crate::workspace::store::home_of(&conn, &m.id).unwrap().as_deref(), Some("general"));
            assert!(scope_for(&conn, ScopeOwner::Meeting(&m.id)).unwrap().material_workspaces.contains(&"general".to_string()));
        }
        // No id: the default workspace, no sentence.
        let (m, notice) = create_meeting_filed(&conn, "D", None, true).unwrap();
        assert_eq!((m.workspace_id.as_str(), notice), ("general", None));
        // Where the response carries the field, and only then.
        let json: serde_json::Value = serde_json::from_str(&meeting_response(&m, Some("x".into())).unwrap()).unwrap();
        assert_eq!(json["workspace_notice"], "x");
        let json: serde_json::Value = serde_json::from_str(&meeting_response(&m, None).unwrap()).unwrap();
        assert!(json.get("workspace_notice").is_none());
    }

    #[test]
    fn two_unfiled_meetings_do_not_share_a_home_and_cannot_borrow_until_filed() {
        use crate::workspace::test_support::memory_db;
        let conn = memory_db();
        let (a, _) = create_meeting_filed(&conn, "A", Some("gone"), true).unwrap();
        let (b, _) = create_meeting_filed(&conn, "B", Some("gone"), true).unwrap();
        assert_ne!(a.workspace_id, b.workspace_id);
        let err = crate::workspace::meetings::set_meeting_scope(&conn, &a.id, &["general".to_string()]).unwrap_err();
        assert!(err.is("workspace.meetingNeedsHome"));
        assert!(crate::workspace::meetings::set_meeting_scope(&conn, &a.id, &[]).is_ok());
        assert!(crate::workspace::access::live_parts(&conn, &a.id).is_some(), "a live meeting without a home can still run its notes");
    }

    #[test]
    fn a_meeting_still_starts_when_workspaces_are_off() {
        let conn = rusqlite::Connection::open_in_memory().unwrap();
        crate::db::migrations::run(&conn).unwrap();
        // Workspaces are off for this run: the meeting is created without a home.
        assert!(create_meeting_filed(&conn, "F", Some("x"), false).is_ok());
    }
}
