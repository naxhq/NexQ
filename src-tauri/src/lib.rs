pub mod ai_privacy;
pub mod ai_runs;
pub mod app_paths;
#[cfg(target_os = "linux")]
mod appimage;
#[cfg(target_os = "linux")]
mod linux_capture;
#[cfg(target_os = "linux")]
mod portal_shortcuts;
pub mod audio;
pub mod calendar;
pub mod store_guard;
pub mod commands;
#[cfg(test)]
mod contract;
pub mod context;
pub mod credentials;
pub mod db;
pub mod diarize;
mod dock_icon;
pub mod import;
pub mod intelligence;
pub mod jobs;
pub mod retranscribe;
pub mod logging;
pub mod rag;
pub mod sources;
pub mod live_brief;
pub mod live_common;
pub mod live_eval;
pub mod live_notes;
pub mod live_runtime;
pub mod prompt_data;
pub mod llm;
pub mod meeting_detect;
pub mod meeting_title;
pub mod retention;
pub mod export_file;
mod folder_move;
pub mod idle_unload;
pub mod login_item;
pub mod net;
pub mod nav_guard;
pub mod mcp_install;
pub mod mcp_rpc;
pub mod meetings_mcp;
pub mod notes_mcp;
pub mod ort_runtime;
pub mod state;
pub mod stats;
pub mod text_kit;
pub mod stt;
pub mod translation;
pub mod user_error;
pub mod vocabulary;
pub mod voice_note;
pub mod tray;
pub mod workspace;
pub mod workspace_chat;
pub mod workspace_search;
pub mod workspace_memory;

use state::AppState;
use std::sync::{Arc, Mutex};
use tauri::{
    tray::{MouseButton, MouseButtonState, TrayIconEvent},
    Emitter, Manager,
};

// == MODULE COMMANDS: audio ==
use commands::audio_commands;
// == MODULE COMMANDS: stt ==
use commands::stt_commands;
use commands::them_source_commands;
use commands::vocabulary_commands;
use commands::import_commands;
use commands::transcript_commands;
// == MODULE COMMANDS: llm ==
use commands::llm_commands;
use commands::log_commands;
use commands::mcp_commands;
// == MODULE COMMANDS: intelligence ==
use commands::intelligence_commands;
// == MODULE COMMANDS: context ==
use commands::context_commands;
// == MODULE COMMANDS: credentials ==
use commands::credential_commands;
// == MODULE COMMANDS: meetings ==
use commands::meeting_commands;
use commands::meeting_chat_commands;
// == MODULE COMMANDS: settings ==
use commands::settings_commands;
// == MODULE COMMANDS: network ==
use commands::calendar_commands;
use commands::network_commands;
// == MODULE COMMANDS: personal sources ==
use commands::sources_commands;
// == MODULE COMMANDS: models ==
use commands::diarization_commands;
use commands::speaker_memory_commands;
use commands::speakers_job_commands;
use commands::model_commands;
// == MODULE COMMANDS: screen capture ==
use commands::screen_capture_commands;
use commands::screen_picker_commands;
// == MODULE COMMANDS: stealth ==
use commands::stealth_commands;
use commands::global_shortcut_commands;
// == MODULE COMMANDS: keep on top ==
use commands::keep_on_top_commands;
// == MODULE COMMANDS: gemini cache ==
use commands::gemini_cache_commands;
// == MODULE COMMANDS: rag ==
use commands::rag_commands;
// == MODULE COMMANDS: recording ==
use commands::recording_commands;
// == MODULE COMMANDS: retention ==
use commands::retention_commands;
// == MODULE COMMANDS: stats ==
use commands::stats_commands;
// == MODULE COMMANDS: translation ==
use commands::translation_commands;
// == MODULE COMMANDS: translation models ==
use commands::translation_model_commands;
// == MODULE COMMANDS: tray ==
use commands::tray_commands;
// == MODULE COMMANDS: updater ==
use commands::updater_commands;
// == MODULE COMMANDS: claude cli ==
use commands::claude_cli_commands;
use commands::cli_agent_commands;
// == MODULE COMMANDS: database recovery ==
use commands::db_recovery_commands;
// == MODULE COMMANDS: workspaces ==
use commands::workspace_chat_commands;
use commands::live_commands;
use commands::workspace_commands;

/// A tray start remains pending until the launcher consumes it.
static TRAY_START: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
#[tauri::command]
fn take_tray_start() -> bool {
    TRAY_START.swap(false, std::sync::atomic::Ordering::SeqCst)
}

#[cfg(test)]
mod tray_start_tests {
    #[test]
    fn a_tray_click_is_consumed_once() {
        super::TRAY_START.store(true, std::sync::atomic::Ordering::SeqCst);
        assert!(super::take_tray_start());
        assert!(!super::take_tray_start());
    }
}

/// Show the launcher window and hide the overlay window.
pub(crate) fn show_launcher(app: &tauri::AppHandle) {
    dock_icon::meeting_window_shown(app, false);
    if let Some(launcher) = app.get_webview_window("launcher") {
        let _ = launcher.show();
        let _ = launcher.unminimize();
        let _ = launcher.set_focus();
    }
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.hide();
    }
}

/// Launching NexQ again while it runs: bring up the overlay during a meeting
/// (hiding it would hide the meeting), else the launcher.
fn show_for_second_launch(app: &tauri::AppHandle) {
    let meeting_active = app
        .try_state::<AppState>()
        .map(|s| s.meeting_active.load(std::sync::atomic::Ordering::SeqCst))
        .unwrap_or(false);
    if !meeting_active {
        show_launcher(app);
        return;
    }
    dock_icon::meeting_window_shown(app, true);
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.show();
        let _ = overlay.unminimize();
        let _ = overlay.set_focus();
    }
}

/// Hide all windows (minimize to tray).
fn hide_all(app: &tauri::AppHandle) {
    dock_icon::meeting_window_shown(app, false);
    if let Some(launcher) = app.get_webview_window("launcher") {
        let _ = launcher.hide();
    }
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.hide();
    }
}

/// Reads the text of documents that were saved before the text was kept, one
/// by one off the main thread. The text is saved so the next start reads
/// nothing; a file that can't be read leaves its row, shown as missing.
fn read_documents_in_background(
    docs: Vec<context::ContextResource>,
    db_arc: Arc<Mutex<db::DatabaseManager>>,
    ctx_arc: Arc<Mutex<context::ContextManager>>,
) {
    for doc in docs {
        let read = context::extract_text(&doc.file_type, &doc.file_path);
        match read {
            Ok(text) => {
                let tokens = context::token_counter::count_tokens(&text) as i64;
                if let Ok(db) = db_arc.lock() {
                    let _ = workspace::documents::store_text(db.connection(), &doc.id, &text, tokens);
                }
                { let mut ctx = crate::context::lock_library(&ctx_arc);
                    ctx.finish_extraction(&doc.id, text);
                }
            }
            Err(e) => {
                log::warn!("Context document {} can't be read, marking it missing: {}", doc.name, e);
                if let Ok(db) = db_arc.lock() {
                    let _ = workspace::documents::mark_missing(db.connection(), &doc.id, &e.message);
                }
                { let mut ctx = crate::context::lock_library(&ctx_arc);
                    ctx.mark_missing(&doc.id);
                }
            }
        }
    }
}

/// Set once the app state is managed (end of the state's construction in setup).
static STATE_READY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Commands the page sends before the state exists wait for it instead of
/// failing with "state not managed": the window shows at once, and the call
/// runs when setup has managed the state (at most a minute; after that it runs
/// and fails as it always did).
fn startup_gate<R: tauri::Runtime>(
    handler: impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static,
) -> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
    let handler = std::sync::Arc::new(handler);
    move |invoke| {
        if STATE_READY.load(std::sync::atomic::Ordering::SeqCst) {
            return handler(invoke);
        }
        let handler = handler.clone();
        tauri::async_runtime::spawn(async move {
            let started = std::time::Instant::now();
            while !STATE_READY.load(std::sync::atomic::Ordering::SeqCst) && started.elapsed() < std::time::Duration::from_secs(60) {
                tokio::time::sleep(std::time::Duration::from_millis(5)).await;
            }
            handler(invoke);
        });
        true
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Relaunched by the installer of an update installed on quit: the user
    // quit NexQ, so exit before anything (single-instance hand-off, windows,
    // tray) happens.
    if updater_commands::is_post_update_quit(std::env::args_os()) {
        return;
    }

    // Started by the login item (`--autostart`): nothing shows by itself.
    login_item::note_launch(std::env::args_os());

    // App log: stderr plus a rotating file (opened in setup, once the log
    // folder is known). Without a logger every log statement is a no-op.
    logging::init();

    // In an AppImage, nothing NexQ starts (an update's relaunch above all) keeps the image it
    // runs from alive.
    #[cfg(target_os = "linux")]
    appimage::keep_runtime_descriptors_to_self();

    // Where this build keeps its files comes from its own identifier, and the
    // settings files are checked before the store plugin can load (and replace)
    // one that can't be read.
    let context = tauri::generate_context!();
    let identifier = context.config().identifier.clone();
    let data_dir = app_paths::data_dir_for(&identifier);
    app_paths::init(data_dir.clone(), &identifier);
    // On Wayland, global shortcuts go through the desktop portal (bound by the launcher).
    #[cfg(target_os = "linux")]
    portal_shortcuts::init();
    // macOS: read the login shell's PATH (where `claude` is found) off the main thread.
    llm::cli_agent::shell_path::warm_up();
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let store_findings = store_guard::guard(&data_dir, now_ms);
    store_guard::refresh_backups(&data_dir, std::time::SystemTime::now());

    tauri::Builder::default()
        .manage(stt::azure_mai_streaming::MaiBridge::default())
        // Must be first: a second launch forwards to this process and exits,
        // preventing duplicate tray icons.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // The login item starting a second copy shows nothing.
            if login_item::is_autostart_launch(&argv) {
                return;
            }
            show_for_second_launch(app);
        }))
        // Both windows stay on the app's own pages; links open in the browser.
        .plugin(nav_guard::plugin())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::default().build())
        // Windows opened later (e.g. the dev log) follow stealth mode too.
        .on_page_load(|webview, _payload| {
            stealth_commands::apply_to_new_window(&webview.window());
        })
        .setup(move |app| {
            let setup_started = std::time::Instant::now();
            log_commands::start(app.handle());
            // The proxy setting, before any connection is made.
            network_commands::init(app.handle());
            // The saved UI language, so the tray and Rust-made window titles and dialogs start in it.
            {
                use tauri_plugin_store::StoreExt;
                let saved = app.handle().store("config.json").ok().and_then(|store| store.get("uiLanguage"));
                tray::catalog::seed_language(saved.as_ref());
            }
            // Private mcp-config files a crashed run left behind hold secrets.
            let stale = sources::private_files::cleanup_leftovers(&sources::private_files::private_dir());
            if stale > 0 {
                log::info!("Removed {stale} leftover private session file(s)");
            }
            // Chat transcript folders of a run that did not close cleanly.
            let stale = llm::cli_agent::transcripts::TranscriptRoot::cleanup_leftovers(
                llm::cli_agent::transcripts::global().root(),
            );
            if stale > 0 {
                log::info!("Removed {stale} leftover chat transcript folder(s)");
            }
            let mut app_state = AppState::new();
            app_state.store_findings = std::sync::Mutex::new(store_findings.clone());

            // -- Initialize DatabaseManager --
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("Failed to resolve app data directory");
            match db::open_or_problem(app_data_dir.clone()) {
                Ok(db_mgr) => {
                    // Recordings and documents an older version kept outside the
                    // data folder (macOS, Linux) move in, before anything reads one.
                    folder_move::run_once(db_mgr.connection(), &app_paths::legacy_moves());
                    app_state.readers = Some(Arc::new(db::readers::ReaderPool::new(db_mgr.path().to_path_buf())));
                    app_state.database = Some(Arc::new(Mutex::new(db_mgr)));
                    log::info!("Database initialized successfully");
                }
                Err(problem) => {
                    // Nothing was created or changed: the UI shows why and the copies to restore.
                    log::error!("The database did not open ({:?}): {}", problem.kind, problem.message);
                    app_state.db_problem = Some(problem);
                }
            }

            // -- Initialize ModelManager --
            let models_dir = app_data_dir.join("models");
            let model_mgr = stt::local_engines::ModelManager::new(models_dir);
            app_state.model_manager = Some(Arc::new(Mutex::new(model_mgr)));
            log::info!("Model manager initialized");

            // -- Initialize CredentialManager --
            let cred_mgr = credentials::CredentialManager::new();
            app_state.credentials = Some(Arc::new(Mutex::new(cred_mgr)));
            log::info!("Credential manager initialized");

            // -- Initialize ContextManager --
            let ctx_mgr = context::ContextManager::new();
            app_state.context = Some(Arc::new(Mutex::new(ctx_mgr)));
            log::info!("Context manager initialized");

            // -- Initialize RagManager --
            let rag_config = rag::config::RagConfig::load_or_default(
                &app_paths::data_dir().join(rag::config::RAG_CONFIG_FILE),
            );
            let rag_mgr = rag::RagManager::new(rag_config);
            app_state.rag = Some(Arc::new(Mutex::new(rag_mgr)));
            log::info!("RAG manager initialized");

            // -- Restore persisted context resources from DB --
            // Load stored metadata first (while holding DB lock), then restore into
            // ContextManager (different lock), then clean up any stale DB entries.
            // Documents come back from the text saved in the database, so startup
            // reads no file. A document with no saved text (from before this) is
            // read once in the background; one that can't be read stays, as
            // "missing".
            if let (Some(db_arc), Some(ctx_arc)) = (&app_state.database, &app_state.context) {
                let (stored, saved) = match db_arc.lock() {
                    Ok(db_guard) => (
                        db::context::list_context_resources(db_guard.connection()).unwrap_or_default(),
                        workspace::documents::saved_texts(db_guard.connection()).unwrap_or_default(),
                    ),
                    Err(_) => (Vec::new(), Default::default()),
                };
                let mut to_read: Vec<context::ContextResource> = Vec::new();
                { let mut ctx = crate::context::lock_library(ctx_arc);
                    for db_res in stored {
                        let res = context::ContextResource {
                            id: db_res.id,
                            name: db_res.name,
                            file_type: db_res.file_type,
                            file_path: db_res.file_path,
                            size_bytes: db_res.size_bytes as u64,
                            token_count: db_res.token_count as usize,
                            preview: db_res.preview,
                            loaded_at: db_res.loaded_at,
                            status: context::STATUS_READY.to_string(),
                        };
                        match saved.get(&res.id) {
                            Some(t) if t.status == "ready" => ctx.restore_resource(res, Some(t.text.clone())),
                            Some(_) => {
                                let id = res.id.clone();
                                ctx.restore_resource(res, None);
                                ctx.mark_missing(&id);
                            }
                            None => {
                                to_read.push(res.clone());
                                ctx.restore_resource(res, None);
                            }
                        }
                    }
                    log::info!("Restored {} context resource(s) from DB", ctx.list_resources().len());
                }
                if !to_read.is_empty() {
                    let (db_arc, ctx_arc) = (db_arc.clone(), ctx_arc.clone());
                    std::thread::spawn(move || read_documents_in_background(to_read, db_arc, ctx_arc));
                }
            }

            // -- Initialize STTRouter --
            let mut stt_router = stt::STTRouter::new();
            stt_router.set_app_handle(app.handle().clone());
            app_state.stt = Some(Arc::new(Mutex::new(stt_router)));
            log::info!("STT router initialized");

            // -- Initialize LLMRouter with auto-detected provider --
            let mut llm_router = llm::LLMRouter::new();

            // Try to auto-detect Ollama as default provider (no API key needed)
            let ollama_config = llm::ProviderConfig {
                provider_type: "ollama".to_string(),
                api_key: None,
                base_url: None,
                auth_type: None,
                auth_value: None,
                auth_header: None,
                thinking: Default::default(),
                extra_request_json: None,
            };
            match llm_router.set_provider(ollama_config) {
                Ok(()) => {
                    log::info!("LLM router: Ollama set as default provider");
                }
                Err(e) => {
                    log::warn!("LLM router: Failed to set Ollama as default: {}", e);
                }
            }

            app_state.llm = Some(Arc::new(Mutex::new(llm_router)));
            log::info!("LLM router initialized");

            // -- Initialize IntelligenceEngine --
            let intel_engine = intelligence::IntelligenceEngine::new();
            app_state.intelligence = Some(Arc::new(Mutex::new(intel_engine)));
            log::info!("Intelligence engine initialized");

            // -- Initialize TranslationRouter --
            let opus_mt_dir = app_data_dir.join("models").join("opus_mt");
            let mut translation_router = translation::TranslationRouter::new();
            translation_router.set_opus_mt_models_dir(opus_mt_dir.clone());
            app_state.translation = Some(Arc::new(Mutex::new(translation_router)));
            log::info!("Translation router initialized");

            // -- Initialize OPUS-MT ModelManager --
            let opus_mt_mgr = translation::opus_mt_manager::OpusMtManager::new(opus_mt_dir);
            // Sync the active model ID to the translation router
            if let Some(active_id) = opus_mt_mgr.active_model_id() {
                if let Some(tr) = &app_state.translation {
                    if let Ok(mut router) = tr.lock() {
                        router.set_opus_mt_active_model(Some(active_id.to_string()));
                    }
                }
            }
            app_state.opus_mt_manager = Some(Arc::new(Mutex::new(opus_mt_mgr)));
            log::info!("OPUS-MT model manager initialized");

            // -- CLI agent session manager (Claude / Antigravity / Codex; sessions start lazily) --
            app_state.agent_sessions = Arc::new(llm::cli_agent::manager::AgentSessionManager::new(
                Arc::new(llm::cli_agent::spawner::CliSpawner),
                Arc::new(llm::cli_agent::manager::TauriStatusSink(app.handle().clone())),
                app_state.cli_settings.clone(),
            ));
            // Workspace chats ask the user before a tool runs (events + command).
            llm::cli_agent::approval::WorkspaceApprovals::global().install_app(app.handle().clone());
            tauri::async_runtime::spawn(llm::cli_agent::manager::run_idle_reaper(
                app_state.agent_sessions.clone(),
            ));
            // The AI run service shares that manager (and closes a chat's transcript folder with its session).
            app_state.ai_runs = Some(Arc::new(ai_runs::AiRuns::new(
                app.handle().clone(),
                app_state.agent_sessions.clone(),
                app_state.credentials.clone(),
            )));
            // A chat's tool questions and activity lines carry the id of the answer being written.
            if let Some(runs) = &app_state.ai_runs {
                use tauri::Emitter;
                let hub = app_state.workspace_chat.clone();
                let steps_hub = app_state.workspace_chat.clone();
                let handle = app.handle().clone();
                ai_runs::chat_events::wire(
                    runs,
                    &llm::cli_agent::approval::WorkspaceApprovals::global(),
                    Arc::new(move |chat| hub.request_of(chat)),
                    Arc::new(move |event, payload| {
                        let _ = handle.emit(event, payload);
                    }),
                    Arc::new(move |chat, step| steps_hub.record_step(chat, step)),
                );
            }
            // Re-probe an unavailable CLI agent every 60 s (no model call).
            tauri::async_runtime::spawn(llm::cli_agent::routing::run_health_probe(
                app.handle().clone(),
            ));

            let _ = app_state.app_handle.set(app.handle().clone());
            if let Some(rt) = live_runtime::app::build(app.handle(), &app_state) {
                live_runtime::init(rt.clone());
                // Automatic memory suggestions that were waiting out their 30 s when NexQ last closed carry on.
                tauri::async_runtime::spawn(async move { rt.resume_memory_runs() });
            }
            // Models that stay loaded between meetings are freed when idle.
            commands::model_commands::init_idle_unload(app.handle(), &app_state);
            app.manage(app_state);
            // A voice note kept when NexQ last closed, before a command can start another.
            let kept_note = voice_note::restore_kept();
            // Commands that arrived while the state was being built run now.
            STATE_READY.store(true, std::sync::atomic::Ordering::SeqCst);
            if !store_findings.is_empty() {
                use tauri::Emitter;
                let _ = app.emit("store_recovered", &store_findings);
            }
            // A good copy of the settings files, at most every ten minutes.
            let backup_dir = data_dir.clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    tokio::time::sleep(store_guard::BACKUP_EVERY).await;
                    let dir = backup_dir.clone();
                    let _ = tokio::task::spawn_blocking(move || store_guard::refresh_backups(&dir, std::time::SystemTime::now())).await;
                }
            });
            workspace_chat::runtime::attach(app.handle());
            // Recordings added as meetings, and other work on saved audio, run one at a time in the background.
            jobs::runner::attach(app.handle());
            // A quiet read-only check of the meetings file, once a day, never during a meeting.
            if app.state::<AppState>().database.is_some() {
                let busy_app = app.handle().clone();
                let announce = app.handle().clone();
                db::integrity::spawn(
                    data_dir.clone(),
                    move || {
                        let state = busy_app.state::<AppState>();
                        state.meeting_active.load(std::sync::atomic::Ordering::SeqCst)
                            || state.recording_jobs.load(std::sync::atomic::Ordering::SeqCst) > 0
                    },
                    move |finding| {
                        use tauri::Emitter;
                        let _ = announce.emit("db_integrity_problem", finding);
                    },
                );
            }

            // Recordings and transcripts kept as long as the user chose (nothing is removed by default).
            if app.state::<AppState>().database.is_some() {
                retention::scheduler::spawn(app.handle().clone());
            }

            // -- Auto-detect first Ollama model in background --
            let auto_detect_app = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                // Give Ollama a moment to be ready
                tokio::time::sleep(std::time::Duration::from_secs(2)).await;

                let state = auto_detect_app.state::<AppState>();
                if let Some(ref llm_arc) = state.llm {
                    // Get the provider arc while holding the std lock briefly
                    let (provider_arc, needs_model) = {
                        match llm_arc.lock() {
                            Ok(router) => {
                                let needs = router.active_model().is_empty();
                                let provider = router.get_provider().ok();
                                (provider, needs)
                            }
                            Err(_) => return,
                        }
                    };

                    if needs_model {
                        if let Some(provider_arc) = provider_arc {
                            let provider = provider_arc.lock().await;
                            match provider.list_models().await {
                                Ok(models) if !models.is_empty() => {
                                    let first_model = models[0].id.clone();
                                    let model_count = models.len();
                                    drop(provider); // release tokio lock before std lock

                                    if let Ok(mut router) = llm_arc.lock() {
                                        router.set_active_model(first_model.clone());
                                        log::info!(
                                            "Auto-detected Ollama model: {} (from {} available)",
                                            first_model,
                                            model_count
                                        );
                                    }
                                }
                                Ok(_) => {
                                    log::warn!("Ollama running but no models found");
                                }
                                Err(e) => {
                                    log::warn!("Ollama not reachable for auto-detect: {}", e);
                                }
                            }
                        }
                    }
                }
            });

            // -- Initialize TrayManager (non-fatal — app works without enhanced tray) --
            match tray::IconSet::new(include_bytes!("../icons/icon.png")) {
                Ok(icon_set) => {
                    let manager = tray::TrayManager::new(icon_set);
                    let state = app.state::<AppState>();
                    *state.tray_manager.lock().unwrap() = Some(manager);

                    // Build initial idle menu (best-effort)
                    if let Ok(menu) = tray::menu::build_idle_menu(app.handle()) {
                        if let Some(tray_icon) = app.tray_by_id("main") {
                            let _ = tray_icon.set_menu(Some(menu));
                        }
                    }
                    log::info!("TrayManager initialized successfully");
                }
                Err(e) => {
                    log::error!("Failed to initialize TrayManager: {}. Tray will use defaults.", e);
                }
            }

            // -- Handle tray menu item clicks --
            let app_handle = app.handle().clone();
            app.on_menu_event(move |_app, event| {
                let id = event.id().as_ref();
                // A deferred quit is waiting on a recording; don't start new work.
                if updater_commands::quit_pending() && id != "quit" {
                    log::info!("Ignoring tray action '{}' while quit is pending", id);
                    return;
                }
                match id {
                    "start_meeting" => {
                        TRAY_START.store(true, std::sync::atomic::Ordering::SeqCst);
                        // The launcher starts the meeting and swaps the windows once it runs. Swapping them here, before
                        // it knew the start would succeed, left an empty overlay on screen when it failed.
                        let _ = _app.emit("tray_start_meeting", ());
                    }
                    "stop_meeting" => {
                        let _ = _app.emit("tray_stop_meeting", ());
                    }
                    "toggle_mic" => {
                        let _ = _app.emit("tray_toggle_mic", ());
                    }
                    "toggle_system" => {
                        let _ = _app.emit("tray_toggle_system", ());
                    }
                    "toggle_stealth" => {
                        let _ = _app.emit("tray_toggle_stealth", ());
                    }
                    "toggle_screen_share_stealth" => {
                        let app = app_handle.clone();
                        tauri::async_runtime::spawn(async move {
                            let enabled = !stealth_commands::stealth_enabled();
                            match stealth_commands::set_stealth_mode(app.clone(), enabled).await {
                                Ok(()) => {
                                    let _ = app.emit("stealth_mode_changed", enabled);
                                }
                                Err(e) => log::warn!("Tray stealth toggle failed: {e}"),
                            }
                        });
                    }
                    "open_dashboard" => {
                        show_launcher(&app_handle);
                    }
                    "show_overlay" => {
                        // The overlay window switches to the meeting view, then
                        // shows itself (showing it first flashed an empty window).
                        let _ = _app.emit("tray_show_overlay", ());
                    }
                    "copy_ai_answer" => {
                        let _ = _app.emit("tray_copy", "ai_answer");
                    }
                    "copy_action_items" => {
                        let _ = _app.emit("tray_copy", "action_items");
                    }
                    "copy_summary" => {
                        let _ = _app.emit("tray_copy", "summary");
                    }
                    "copy_transcript" => {
                        let _ = _app.emit("tray_copy", "transcript");
                    }
                    "bring_windows" => {
                        // The launcher window moves both windows to the screen the mouse is on.
                        let _ = _app.emit("tray_bring_windows", ());
                        show_for_second_launch(&app_handle);
                    }
                    "settings" => {
                        let _ = _app.emit("tray_open_settings", ());
                        show_launcher(&app_handle);
                    }
                    "quit" => {
                        _app.exit(0);
                    }
                    _ => {
                        // Check for recent meeting clicks (id format: "recent_{id}")
                        if let Some(meeting_id) = id.strip_prefix("recent_") {
                            let _ = _app.emit("tray_open_meeting", meeting_id.to_string());
                            show_launcher(&app_handle);
                        }
                    }
                }
            });

            // -- Handle tray icon click events --
            //   Left click (Windows) or double-click: bring NexQ back (the
            //   meeting overlay during a meeting, else the dashboard)
            //   Middle click: mute toggle
            //   Right-click: context menu (handled by Tauri's menu system)
            // Windows fires Click on every mouse-up, both ups of a double-click
            // included, so the left click only ever shows (see handle_left_click).
            let tray_app = app.handle().clone();
            if let Some(tray_icon) = app.tray_by_id("main") {
                // Windows: the menu is for right-click. The `menuOnLeftClick`
                // config key stopped working in Tauri 2.2, so a left click opened
                // the menu and swallowed the double-click. macOS keeps the menu
                // on click, as menu-bar icons do there.
                #[cfg(windows)]
                let _ = tray_icon.set_show_menu_on_left_click(false);
                tray_icon.on_tray_icon_event(move |_tray, event| match event {
                    TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } => {
                        tray::click::handle_left_click(&tray_app);
                    }
                    #[cfg(windows)]
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } => {
                        tray::click::handle_left_click(&tray_app);
                    }
                    // Press and release both arrive as Click: act once, on release
                    // (acting on both muted and unmuted in one click).
                    TrayIconEvent::Click {
                        button: MouseButton::Middle,
                        button_state: MouseButtonState::Up,
                        ..
                    } => {
                        tray::click::handle_middle_click(&tray_app);
                    }
                    _ => {}
                });
            }

            // -- Start on Login: the login item follows the saved setting (and this exe's path) --
            login_item::sync_at_startup(app.handle());

            // -- Meeting detection (idle until the frontend pushes its settings) --
            meeting_detect::start(app.handle());

            // -- Calendar links (idle while none is added) --
            calendar::start(app.handle());

            // -- Stealth mode saved on: hide windows from capture before the webviews load --
            stealth_commands::restore_on_startup(app.handle());

            // -- The card of a kept voice note (a window: made off this thread, after stealth).
            //    Started at sign-in, NexQ opens no window by itself: the card comes with the launcher. --
            let kept_card_waits = std::sync::atomic::AtomicBool::new(kept_note && login_item::is_launched_hidden());
            if kept_note && !login_item::is_launched_hidden() {
                let note_app = app.handle().clone();
                tauri::async_runtime::spawn_blocking(move || voice_note::show_kept(&note_app));
            }

            // -- Intercept launcher window close: hide instead of quit --
            if let Some(launcher) = app.get_webview_window("launcher") {
                let close_app = app.handle().clone();
                launcher.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        hide_all(&close_app);
                    }
                    if matches!(event, tauri::WindowEvent::Focused(true)) && kept_card_waits.swap(false, std::sync::atomic::Ordering::SeqCst) {
                        let note_app = close_app.clone();
                        tauri::async_runtime::spawn_blocking(move || voice_note::show_kept(&note_app));
                    }
                });
            }

            // -- The launcher starts hidden and the frontend shows it once its saved place is back (no jump from
            //    the default size). If that never happens (a slow or failed load), show it after a few seconds. --
            {
                let safety_app = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(4000));
                    let overlay_up = safety_app
                        .get_webview_window("overlay")
                        .and_then(|o| o.is_visible().ok())
                        .unwrap_or(false);
                    if let Some(launcher) = safety_app.get_webview_window("launcher") {
                        if !overlay_up && !login_item::is_launched_hidden() && !launcher.is_visible().unwrap_or(true) {
                            let _ = launcher.show();
                        }
                    }
                });
            }

            // -- Live blur-behind on the overlay (real desktop passthrough), only while shown --
            #[cfg(target_os = "windows")]
            if let Some(overlay) = app.get_webview_window("overlay") {
                stealth_commands::blur_behind_while_visible(&overlay.as_ref().window());
            }

            // -- macOS: the overlay floats over full-screen apps (their own Space) too --
            #[cfg(target_os = "macos")]
            if let Some(overlay) = app.get_webview_window("overlay") {
                stealth_commands::float_over_full_screen(&overlay.as_ref().window());
            }

            log::info!("NexQ initialized successfully (setup took {} ms)", setup_started.elapsed().as_millis());
            Ok(())
        })
        .invoke_handler(startup_gate(tauri::generate_handler![
            // == COMMANDS: audio ==
            audio_commands::list_audio_devices,
            audio_commands::start_capture,
            audio_commands::stop_capture,
            audio_commands::get_audio_level,
            audio_commands::test_audio_device,
            audio_commands::start_audio_test,
            audio_commands::stop_audio_test,
            audio_commands::set_recording_enabled,
            audio_commands::get_audio_sessions,
            audio_commands::get_audio_peak_levels,
            audio_commands::start_capture_per_party,
            audio_commands::set_party_language,
            audio_commands::start_device_monitor,
            audio_commands::stop_device_monitor,
            audio_commands::set_source_muted,
            audio_commands::get_mute_status,
            audio_commands::set_echo_cancellation,
            them_source_commands::get_per_app_support,
            them_source_commands::list_audio_apps,
            them_source_commands::set_them_audio_source,
            them_source_commands::sync_them_audio_source,
            them_source_commands::get_them_source_status,
            diarization_commands::set_local_diarization,
            diarization_commands::get_speaker_model_status,
            speaker_memory_commands::set_speaker_memory,
            speaker_memory_commands::live_speaker_named,
            speaker_memory_commands::set_lines_by_hand,
            speaker_memory_commands::set_speaker_joined,
            speaker_memory_commands::finish_meeting_speakers,
            speaker_memory_commands::live_speaker_confirm,
            speaker_memory_commands::live_speaker_reject,
            speakers_job_commands::get_recognize_info,
            speakers_job_commands::start_recognize_people,
            speaker_memory_commands::list_people,
            speaker_memory_commands::list_person_meetings,
            speaker_memory_commands::rename_person,
            speaker_memory_commands::merge_people,
            speaker_memory_commands::forget_person,
            speaker_memory_commands::get_recognize_review,
            speaker_memory_commands::apply_recognize_review,
            speaker_memory_commands::undo_recognize_people,
            speaker_memory_commands::forget_everyone,
            speaker_memory_commands::get_meeting_people,
            speaker_memory_commands::resolve_person_for_name,
            speaker_memory_commands::rename_speaker_as,
            speaker_memory_commands::confirm_speaker_suggestion,
            speaker_memory_commands::reject_speaker_suggestion,
            audio_commands::ensure_ipolicy_override,
            // == COMMANDS: stt ==
            stt_commands::set_stt_provider,
            stt::azure_mai_streaming::azure_mai_register,
            stt::azure_mai_streaming::azure_mai_read,
            stt::azure_mai_streaming::azure_mai_event,
            stt::azure_mai_streaming::azure_mai_token,
            stt::azure_mai_streaming::test_azure_mai_connection,
            stt_commands::set_stt_language,
            stt_commands::test_stt_connection,
            take_tray_start,
            stt_commands::test_google_live_connection,
            stt_commands::get_available_stt_providers,
            stt_commands::update_whisper_dual_pass_config,
            stt_commands::estimate_deepgram_cost,
            stt_commands::update_deepgram_config,
            stt_commands::update_groq_config,
            vocabulary_commands::get_vocabulary,
            vocabulary_commands::set_vocabulary,
            vocabulary_commands::move_keyterms_to_vocabulary,
            vocabulary_commands::get_vocabulary_usage,
            import_commands::pick_media_file,
            import_commands::probe_media_file,
            import_commands::list_import_providers,
            import_commands::start_import,
            import_commands::list_jobs,
            import_commands::take_finished_jobs,
            import_commands::cancel_job,
            import_commands::retry_job,
            import_commands::dismiss_job,
            transcript_commands::list_transcript_versions,
            transcript_commands::get_transcript_version_lines,
            transcript_commands::set_active_transcript_version,
            transcript_commands::delete_transcript_version,
            transcript_commands::get_transcript_edit_status,
            transcript_commands::set_transcript_line_edit,
            transcript_commands::set_transcript_line_edits,
            transcript_commands::restore_transcript_edits,
            transcript_commands::reindex_meeting_transcript,
            transcript_commands::get_retranscribe_info,
            transcript_commands::start_retranscribe,
            stt_commands::set_pause_threshold,
            stt_commands::get_pause_threshold,
            // == COMMANDS: llm ==
            llm_commands::set_llm_provider,
            llm_commands::list_models,
            llm_commands::set_active_model,
            llm_commands::test_llm_connection,
            llm_commands::check_meeting_ai,
            llm_commands::get_llm_providers,
            llm_commands::list_openrouter_models,
            // == COMMANDS: intelligence ==
            intelligence_commands::generate_assist,
            intelligence_commands::cancel_generation,
            intelligence_commands::set_auto_trigger,
            intelligence_commands::set_context_window_seconds,
            intelligence_commands::push_transcript,
            intelligence_commands::update_action_configs,
            intelligence_commands::get_action_configs,
            intelligence_commands::set_active_scenario,
            intelligence_commands::update_speaker_context,
            // == COMMANDS: context ==
            context_commands::load_context_file,
            context_commands::remove_context_file,
            context_commands::list_context_resources,
            context_commands::set_custom_instructions,
            context_commands::get_token_budget,
            // == COMMANDS: credentials ==
            credential_commands::store_api_key,
            credential_commands::get_api_key,
            credential_commands::delete_api_key,
            credential_commands::has_api_key,
            // == COMMANDS: meetings ==
            meeting_commands::start_meeting,
            meeting_commands::end_meeting,
            meeting_commands::retry_sources_session,
            meeting_commands::list_meetings,
            meeting_commands::get_meeting,
            meeting_commands::delete_meeting,
            retention_commands::preview_retention,
            retention_commands::set_meeting_keep,
            stats_commands::get_meeting_stats,
            stats_commands::get_stats_line,
            meeting_commands::search_meetings,
            meeting_commands::append_transcript_segment,
            meeting_commands::save_meeting_ai_interactions,
            meeting_commands::rename_meeting,
            meeting_commands::suggest_meeting_title,
            meeting_commands::write_export_file,
            meeting_commands::get_export_folder,
            meeting_commands::pick_export_folder,
            meeting_commands::clear_export_folder,
            meeting_commands::update_meeting_summary,
            meeting_commands::save_meeting_speakers,
            meeting_commands::save_meeting_bookmarks,
            meeting_commands::add_meeting_bookmark,
            meeting_commands::update_meeting_bookmark,
            meeting_commands::delete_meeting_bookmark,
            meeting_commands::save_meeting_action_items,
            meeting_commands::update_action_item,
            meeting_commands::delete_action_item,
            meeting_commands::save_meeting_topic_sections,
            meeting_commands::rename_speaker,
            meeting_commands::update_meeting_mode,
            meeting_commands::start_past_meeting_session,
            meeting_commands::close_past_meeting_session,
            meeting_chat_commands::ask_meeting,
            meeting_chat_commands::list_meeting_chat,
            // == COMMANDS: settings ==
            settings_commands::get_config,
            settings_commands::set_config,
            // == COMMANDS: network ==
            calendar_commands::get_calendar_status,
            calendar_commands::add_calendar_feed,
            calendar_commands::remove_calendar_feed,
            calendar_commands::refresh_calendar,
            calendar_commands::get_next_calendar_event,
            calendar_commands::open_calendar_join,
            network_commands::set_proxy_config,
            network_commands::set_proxy_password,
            network_commands::has_proxy_password,
            network_commands::test_proxy_connection,
            // == COMMANDS: models ==
            model_commands::list_local_stt_engines,
            model_commands::download_local_stt_model,
            model_commands::cancel_model_download,
            model_commands::delete_local_stt_model,
            model_commands::import_custom_stt_model,
            model_commands::check_local_model_speed,
            model_commands::set_model_idle_minutes,
            // == COMMANDS: start on login ==
            login_item::set_login_item,
            login_item::launched_hidden,
            // == COMMANDS: screen capture ==
            screen_capture_commands::capture_screen_under_cursor,
            screen_capture_commands::read_screen_text,
            screen_picker_commands::screen_picker_cancel,
            screen_picker_commands::screen_picker_info,
            screen_picker_commands::screen_picker_frame,
            screen_picker_commands::screen_picker_ready,
            screen_picker_commands::screen_picker_submit,
            screen_picker_commands::screen_picker_whole,
            // == COMMANDS: stealth ==
            stealth_commands::set_stealth_mode,
            stealth_commands::get_stealth_support,
            global_shortcut_commands::get_portal_shortcuts,
            global_shortcut_commands::bind_portal_shortcuts,
            global_shortcut_commands::hold_global_shortcut,
            // == COMMANDS: voice note ==
            commands::voice_note_commands::voice_note_toggle,
            commands::voice_note_commands::voice_note_save,
            commands::voice_note_commands::voice_note_retry,
            commands::voice_note_commands::voice_note_dismiss,
            commands::voice_note_commands::voice_note_hide,
            commands::voice_note_commands::voice_note_hold,
            commands::voice_note_commands::voice_note_open_settings,
            commands::voice_note_commands::voice_note_default_engine,
            commands::voice_note_commands::voice_note_cancel,
            commands::voice_note_commands::voice_note_set_workspace,
            commands::voice_note_commands::get_voice_note_status,
            // == COMMANDS: keep on top ==
            keep_on_top_commands::set_keep_on_top,
            keep_on_top_commands::set_meeting_window_shown,
            log_commands::get_log_info,
            log_commands::set_verbose_logging,
            log_commands::open_log_folder,
            log_commands::get_recent_logs,
            log_commands::write_frontend_log,
            // == COMMANDS: meeting detection ==
            meeting_detect::set_meeting_detection_config,
            meeting_detect::get_meeting_detection_support,
            meeting_detect::request_meeting_detection_permission,
            meeting_detect::get_detected_meeting,
            meeting_detect::dismiss_meeting_prompt,
            meeting_detect::get_meeting_island,
            meeting_detect::meeting_prompt_accepted,
            meeting_detect::detected_meeting_started,
            meeting_detect::keep_meeting_going,
            meeting_detect::end_detected_meeting_now,
            // == COMMANDS: tray ==
            tray_commands::set_tray_state,
            tray_commands::set_tray_tooltip,
            tray_commands::set_meeting_start_time,
            tray_commands::rebuild_tray_menu,
            tray_commands::set_ui_language,
            // == COMMANDS: gemini cache ==
            gemini_cache_commands::create_gemini_context_cache,
            gemini_cache_commands::delete_gemini_context_cache,
            gemini_cache_commands::get_gemini_cache_status,
            // == COMMANDS: rag ==
            rag_commands::rebuild_rag_index,
            rag_commands::rebuild_file_index,
            rag_commands::clear_rag_index,
            rag_commands::get_rag_status,
            rag_commands::test_rag_search,
            rag_commands::get_rag_config,
            rag_commands::update_rag_config,
            rag_commands::test_ollama_embedding_connection,
            rag_commands::pull_embedding_model,
            rag_commands::test_rag_answer,
            rag_commands::remove_file_rag_index,
            // == COMMANDS: recording ==
            recording_commands::get_recording_info,
            recording_commands::get_recording_file_url,
            recording_commands::delete_recording,
            // == COMMANDS: translation ==
            translation_commands::set_translation_provider,
            translation_commands::translate_text,
            translation_commands::translate_segments,
            translation_commands::translate_batch,
            translation_commands::detect_language,
            translation_commands::test_translation_connection,
            translation_commands::get_translation_languages,
            translation_commands::get_meeting_translations,
            translation_commands::get_all_meeting_translations,
            translation_commands::export_translated_transcript,
            translation_commands::set_translation_languages,
            // == COMMANDS: translation models ==
            translation_model_commands::list_opus_mt_models,
            translation_model_commands::download_opus_mt_model,
            translation_model_commands::cancel_opus_mt_download,
            translation_model_commands::delete_opus_mt_model,
            translation_model_commands::activate_opus_mt_model,
            // == COMMANDS: updater ==
            updater_commands::check_for_update,
            updater_commands::is_package_install,
            updater_commands::download_update,
            updater_commands::install_update_now,
            updater_commands::get_pending_update,
            updater_commands::is_quit_pending,
            // == COMMANDS: claude cli ==
            claude_cli_commands::claude_cli_status,
            claude_cli_commands::set_claude_cli_config,
            claude_cli_commands::claude_cli_models,
            claude_cli_commands::seed_claude_cli_models,
            claude_cli_commands::get_agent_sessions,
            claude_cli_commands::answer_workspace_approval,
            // == COMMANDS: cli agents (Claude / Antigravity / Codex) ==
            cli_agent_commands::cli_agent_status,
            cli_agent_commands::cli_agent_models,
            cli_agent_commands::seed_cli_agent_models,
            cli_agent_commands::set_cli_agent_config,
            cli_agent_commands::open_cli_login_terminal,
            sources_commands::inspect_notes_folder,
            sources_commands::import_mcp_servers_json,
            sources_commands::save_mcp_server_form,
            sources_commands::list_claude_code_mcp_servers,
            sources_commands::import_claude_code_mcp_servers,
            sources_commands::check_mcp_server,
            sources_commands::classify_secret_names,
            sources_commands::discard_pending_mcp_servers,
            sources_commands::delete_mcp_secrets,
            sources_commands::open_source_file,
            workspace_commands::get_workspaces_status,
            db_recovery_commands::restore_database_copy,
            db_recovery_commands::start_with_new_database,
            db_recovery_commands::open_data_folder,
            db_recovery_commands::restart_app,
            db_recovery_commands::retry_open_database,
            db_recovery_commands::get_db_integrity,
            live_commands::notetaker_start,
            live_commands::notetaker_stop,
            live_commands::notetaker_update_now,
            live_commands::notetaker_continue,
            live_commands::get_notetaker_settings,
            live_commands::set_notetaker_settings,
            live_commands::get_meeting_notes,
            live_commands::save_meeting_notes_edit,
            live_commands::get_meeting_brief,
            live_commands::brief_start,
            live_commands::brief_stop,
            live_commands::brief_refresh,
            live_commands::brief_continue,
            live_commands::get_brief_settings,
            live_commands::set_brief_settings,
            live_commands::get_memory_settings,
            live_commands::notetaker_pause,
            live_commands::notetaker_resume,
            live_commands::get_notetaker_state,
            live_commands::get_brief_state,
            live_commands::get_automatic_model,
            live_commands::brief_pause,
            live_commands::notetaker_dismiss_moved,
            live_commands::brief_dismiss_moved,
            live_commands::brief_resume,
            live_commands::set_memory_settings,
            live_commands::suggest_memory,
            live_commands::get_memory_auto_run,
            live_commands::dismiss_memory_auto_run,
            workspace_commands::list_workspaces,
            workspace_commands::get_workspace,
            workspace_commands::create_workspace,
            workspace_commands::update_workspace,
            workspace_commands::clone_workspace,
            workspace_commands::get_workspace_contents,
            workspace_commands::archive_workspace,
            workspace_commands::delete_workspace,
            workspace_commands::delete_workspace_meetings,
            workspace_commands::set_default_workspace,
            workspace_commands::reorder_workspaces,
            workspace_commands::add_workspace_item,
            workspace_commands::update_workspace_item,
            workspace_commands::remove_workspace_item,
            workspace_commands::list_library,
            workspace_commands::get_assist_sources,
            workspace_commands::get_library_file_path,
            workspace_commands::reveal_library_file,
            workspace_commands::remove_library_item,
            workspace_commands::add_workspace_text,
            workspace_commands::get_workspace_note,
            workspace_commands::update_workspace_note,
            workspace_commands::move_meeting,
            workspace_commands::list_workspace_meetings,
            workspace_commands::count_unfiled_meetings,
            workspace_commands::get_meeting_scope,
            workspace_commands::set_meeting_scope,
            workspace_commands::list_talking_points,
            workspace_commands::create_talking_point,
            workspace_commands::patch_talking_point,
            workspace_commands::delete_talking_point,
            workspace_commands::copy_talking_point,
            workspace_commands::reorder_talking_points,
            workspace_commands::get_point_progress,
            workspace_commands::save_point_progress,
            workspace_commands::get_meeting_point_edit,
            workspace_commands::save_meeting_point_edit,
            workspace_commands::list_memory,
            workspace_commands::create_memory,
            workspace_commands::update_memory,
            workspace_commands::set_meeting_ai_private,
            workspace_chat_commands::get_index_status,
            workspace_chat_commands::rescan_workspace,
            workspace_chat_commands::list_workspace_chats,
            workspace_chat_commands::create_workspace_chat,
            workspace_chat_commands::update_workspace_chat,
            workspace_chat_commands::delete_workspace_chat,
            workspace_chat_commands::list_workspace_messages,
            workspace_chat_commands::set_chat_meeting_included,
            workspace_chat_commands::list_chat_meeting_prefs,
            workspace_chat_commands::set_chat_item_pref,
            workspace_chat_commands::list_chat_item_prefs,
            workspace_chat_commands::preview_chat_context,
            workspace_chat_commands::get_context_budget,
            workspace_chat_commands::preview_workspace_context,
            workspace_chat_commands::get_chat_capabilities,
            workspace_chat_commands::ask_workspace,
            workspace_chat_commands::cancel_workspace_request,
            workspace_chat_commands::save_answer_to_library,
            workspace_chat_commands::add_answer_to_instructions,
            workspace_commands::delete_memory,
            workspace_commands::resolve_memory,
            sources_commands::set_personal_sources,
            sources_commands::repair_personal_sources,
            claude_cli_commands::open_claude_login_terminal,
            settings_commands::take_store_recovery,
            mcp_commands::get_mcp_status,
            mcp_commands::set_mcp_access,
            mcp_commands::install_mcp_app,
            mcp_commands::remove_mcp_app,
        ]))
        .build(context)
        .expect("error while building NexQ")
        .run(|app, event| {
            // How NexQ ends up quitting, for bug reports (a window closing,
            // an exit request, or the OS terminating the app).
            if let tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::Destroyed, .. } = &event {
                log::info!("Window '{label}' closed");
            }
            // Tray Quit (`app.exit(0)`) and any other exit request: install a
            // downloaded update first (exits inside the call on success), or
            // defer the quit while the last recording is still saving.
            if let tauri::RunEvent::ExitRequested { code, api, .. } = &event {
                let meeting_active = app.state::<AppState>().meeting_active.load(std::sync::atomic::Ordering::SeqCst);
                log::info!("Exit requested (code {code:?}, meeting active: {meeting_active})");
                // First: a restart skips the step below, and an install on quit exits inside it.
                voice_note::keep_for_quit();
                if *code != Some(tauri::RESTART_EXIT_CODE) {
                    updater_commands::on_exit_requested(app, api);
                }
            }
            // Close Claude CLI sessions (each gets 2 s, in parallel). If the
            // process exits elsewhere (e.g. inside an update install), the
            // children still see stdin EOF and exit on their own.
            if let tauri::RunEvent::Exit = &event {
                let meeting_active = app.state::<AppState>().meeting_active.load(std::sync::atomic::Ordering::SeqCst);
                log::info!("NexQ is exiting (meeting active: {meeting_active})");
                // For an exit that asked nothing first (the OS ending the app).
                voice_note::keep_for_quit();
                // Running notes and briefs are saved as interrupted (resumable).
                if let Some(rt) = live_runtime::global() {
                    tauri::async_runtime::block_on(rt.shutdown(std::time::Duration::from_secs(2)));
                }
                let sessions = app.state::<AppState>().agent_sessions.clone();
                llm::cli_agent::approval::WorkspaceApprovals::global().shut_down();
                tauri::async_runtime::block_on(sessions.close_all());
                // In an AppImage, WebKit's helper processes still map libraries from the FUSE
                // mount. Close the windows and let those helpers end before main returns and
                // the mount goes away, or they crash with SIGBUS.
                #[cfg(target_os = "linux")]
                if std::env::var_os("APPIMAGE").is_some() {
                    for (_, w) in app.webview_windows() {
                        let _ = w.destroy();
                    }
                    appimage::wait_for_webkit_children_before_exit();
                }
                logging::flush(std::time::Duration::from_millis(500));
            }
        });
}
