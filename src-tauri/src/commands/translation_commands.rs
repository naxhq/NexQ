// src-tauri/src/commands/translation_commands.rs
use tauri::{command, AppHandle, Emitter};
use crate::state::AppState;
use crate::translation::{
    TranslationProviderType, TranslationResult, ConnectionStatus, Language,
    DetectedLanguage,
};
use tauri::Manager;

#[command]
pub async fn set_translation_provider(
    app: AppHandle,
    provider: String,
    region: Option<String>,
) -> Result<(), String> {
    let state = app.state::<AppState>();

    // Load credentials from CredentialManager into the router
    if let Some(ref cred_arc) = state.credentials {
        if let Ok(cred) = cred_arc.lock() {
            let trans_arc = state.translation.as_ref()
                .ok_or("Translation router not initialized")?;
            let mut router = trans_arc.lock()
                .map_err(|_| "Translation lock poisoned".to_string())?;

            if let Ok(Some(key)) = cred.get_key("translation_microsoft") {
                router.set_microsoft_credentials(key, region.clone());
            }
            if let Ok(Some(key)) = cred.get_key("translation_google") {
                router.set_google_credentials(key);
            }
            if let Ok(Some(key)) = cred.get_key("translation_deepl") {
                router.set_deepl_credentials(key);
            }
        }
    }

    let provider_type = match provider.as_str() {
        "microsoft" => TranslationProviderType::Microsoft,
        "google" => TranslationProviderType::Google,
        "deepl" => TranslationProviderType::Deepl,
        "opus-mt" => TranslationProviderType::OpusMt,
        "llm" => TranslationProviderType::Llm,
        other => return Err(format!("Unknown translation provider: {}", other)),
    };

    let trans_arc = state.translation.as_ref()
        .ok_or("Translation router not initialized")?;
    let mut router = trans_arc.lock()
        .map_err(|_| "Translation lock poisoned".to_string())?;

    router.set_provider(provider_type)
        .map_err(|e| e.to_string())
}

/// Update the backend's default target/source language for translation.
/// Called by the frontend whenever the user changes language settings.
#[command]
pub async fn set_translation_languages(
    app: AppHandle,
    target_lang: String,
    source_lang: Option<String>,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    let trans_arc = state.translation.as_ref()
        .ok_or("Translation router not initialized")?;
    let mut router = trans_arc.lock()
        .map_err(|_| "Translation lock poisoned".to_string())?;

    router.set_default_target_lang(target_lang.clone());
    router.set_default_source_lang(source_lang.clone());
    log::info!("Translation languages updated: target={}, source={:?}", target_lang, source_lang);
    Ok(())
}

#[command]
pub async fn translate_text(
    app: AppHandle,
    text: String,
    target_lang: String,
    source_lang: Option<String>,
) -> Result<TranslationResult, String> {
    let state = app.state::<AppState>();
    let trans_arc = state.translation.as_ref()
        .ok_or("Translation router not initialized")?;

    let target = target_lang;
    let source = source_lang.filter(|s| !s.is_empty() && s != "auto");

    // Check cache first, then clone Arc<dyn Provider> BEFORE dropping lock
    let (cached_result, provider_arc, provider_name) = {
        let router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
        if let Some(cached) = router.cache().get(&text, &target) {
            (Some(cached.to_string()), None, router.active_provider_name())
        } else {
            let p = router.get_provider().map_err(|e| e.to_string())?;
            let name = p.provider_name().to_string();
            (None, Some(p), name)
        }
        // Lock dropped here — safe to .await below
    };

    if let Some(cached) = cached_result {
        return Ok(TranslationResult {
            segment_id: None,
            original_text: text,
            translated_text: cached,
            source_lang: source.as_deref().unwrap_or("auto").to_string(),
            target_lang: target,
            provider: provider_name,
        });
    }

    // Translate — no lock held, using Arc clone
    let provider = provider_arc.unwrap();

    // Handle LLM provider specially — construct a translation prompt
    // and route through LLMRouter instead of the marker trait
    let is_llm = {
        let router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
        router.active_type() == Some(&crate::translation::TranslationProviderType::Llm)
    };

    let translated = if is_llm {
        // LLM translation: use existing LLMRouter with a translation prompt
        translate_via_llm(&app, &text, source.as_deref(), &target).await?
    } else {
        // Split long text if needed (>5000 chars for cloud providers)
        let chunks = crate::translation::TranslationRouter::split_long_text(&text, 5000);
        let mut parts = Vec::new();
        for chunk in &chunks {
            // Retry once on failure
            match provider.translate(chunk, source.as_deref(), &target).await {
                Ok(t) => parts.push(t),
                Err(_first_err) => {
                    tokio::time::sleep(std::time::Duration::from_secs(1)).await;
                    match provider.translate(chunk, source.as_deref(), &target).await {
                        Ok(t) => parts.push(t),
                        Err(e) => {
                            // Track consecutive failures
                            let mut router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
                            let count = router.record_failure();
                            if count >= 3 {
                                let _ = app.emit("translation_error", serde_json::json!({
                                    "error": "Translation paused — connection issue",
                                    "consecutive_failures": count,
                                }));
                            }
                            return Err(e.to_string());
                        }
                    }
                }
            }
        }
        // Reset failure counter on success
        {
            let mut router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
            router.reset_failures();
        }
        parts.join("")
    };

    // Cache the result
    {
        let mut router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
        router.cache_mut().insert(&text, &target, translated.clone());
    }

    Ok(TranslationResult {
        segment_id: None,
        original_text: text,
        translated_text: translated,
        source_lang: source.as_deref().unwrap_or("auto").to_string(),
        target_lang: target,
        provider: provider_name,
    })
}

/// Whether a translation hands the text to another service. Only the offline models and an AI on this PC
/// (Ollama, LM Studio) keep it here; a custom endpoint, a CLI agent and every cloud service count as sending it out.
pub(crate) fn translation_sends_out(kind: Option<&TranslationProviderType>, llm: Option<&crate::llm::ProviderType>) -> bool {
    use crate::llm::ProviderType;
    match kind {
        Some(TranslationProviderType::OpusMt) => false,
        Some(TranslationProviderType::Llm) => !matches!(llm, Some(ProviderType::Ollama | ProviderType::LmStudio)),
        _ => true,
    }
}

/// A private meeting is translated by a service outside this PC only after the person said yes in the window
/// (`confirmed`); a call without it (live translation, a script) is refused.
fn refuses_private_in(conn: &rusqlite::Connection, kind: Option<&TranslationProviderType>, llm: Option<&crate::llm::ProviderType>, confirmed: bool, meeting_id: &str) -> bool {
    translation_sends_out(kind, llm) && crate::ai_privacy::refuses_unconfirmed(conn, confirmed, meeting_id)
}

/// The check `translate_segments` and `translate_batch` make before any text leaves: the active translation
/// provider and AI are read from the app state, and a private meeting without the person's yes is refused.
pub(crate) fn private_translation_gate(state: &AppState, confirmed: bool, meeting_id: &str) -> Result<(), String> {
    if confirmed {
        return Ok(());
    }
    let kind = state.translation.as_ref().and_then(|t| t.lock().ok().and_then(|r| r.active_type().cloned()));
    let llm = state.llm.as_ref().and_then(|l| l.lock().ok().and_then(|r| r.active_provider_type().cloned()));
    let Some(db) = state.database.as_ref() else { return Ok(()) };
    let Ok(guard) = db.lock() else { return Ok(()) };
    if refuses_private_in(guard.connection(), kind.as_ref(), llm.as_ref(), confirmed, meeting_id) {
        return Err(crate::ai_privacy::NEEDS_OK.to_string());
    }
    Ok(())
}

#[command]
pub async fn translate_segments(
    app: AppHandle,
    segment_ids: Vec<String>,
    texts: Vec<String>,
    meeting_id: String,
    target_lang: Option<String>,
    source_lang: Option<String>,
    confirm_private: Option<bool>,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    let target = target_lang.ok_or("target_lang is required")?;
    let source = source_lang.as_deref();

    let trans_arc = state.translation.as_ref()
        .ok_or("Translation router not initialized")?;

    // Clone provider Arc out of lock scope — safe to .await
    let (provider_arc, provider_name, is_llm) = {
        let router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
        let p = router.get_provider().map_err(|e| e.to_string())?;
        let name = p.provider_name().to_string();
        let is_llm = router.active_type() == Some(&TranslationProviderType::Llm);
        (p, name, is_llm)
    };
    private_translation_gate(&state, confirm_private == Some(true), &meeting_id)?;

    for (seg_id, text) in segment_ids.iter().zip(texts.iter()) {
        let translated = if is_llm {
            translate_via_llm(&app, text, source, &target).await?
        } else {
            provider_arc.translate(text, source, &target).await
                .map_err(|e| e.to_string())?
        };

        // Save to DB
        if let Some(ref db_arc) = state.database {
            if let Ok(db) = db_arc.lock() {
                let _ = crate::db::translation::save_translation(
                    db.connection(),
                    seg_id,
                    &meeting_id,
                    source.unwrap_or("auto"),
                    &target,
                    text,
                    &translated,
                    &provider_name,
                );
            }
        }

        // Emit result event
        let result = TranslationResult {
            segment_id: Some(seg_id.clone()),
            original_text: text.clone(),
            translated_text: translated,
            source_lang: source.as_deref().unwrap_or("auto").to_string(),
            target_lang: target.clone(),
            provider: provider_name.clone(),
        };
        let _ = app.emit("translation_result", &result);
    }

    Ok(())
}

#[command]
pub async fn translate_batch(
    app: AppHandle,
    meeting_id: String,
    target_lang: Option<String>,
    confirm_private: Option<bool>,
) -> Result<serde_json::Value, String> {
    let state = app.state::<AppState>();
    let target = target_lang.ok_or("target_lang is required")?;
    private_translation_gate(&state, confirm_private == Some(true), &meeting_id)?;

    // Count total segments and load only untranslated ones (skip already-translated to save API calls)
    let (total, already_done, untranslated): (usize, usize, Vec<(String, String)>) = {
        let db_arc = state.database.as_ref().ok_or("DB not initialized")?;
        let db = db_arc.lock().map_err(|_| "DB lock poisoned")?;

        let total = db.connection().query_row(
            &format!(
                "SELECT COUNT(*) FROM transcript_segments ts WHERE ts.meeting_id = ?1 AND ts.is_final = 1 AND {}",
                crate::db::transcript::visible_sql_for(db.connection(), "ts"),
            ),
            [&meeting_id],
            |row| row.get::<_, i64>(0),
        ).map_err(|e| e.to_string())? as usize;

        let already_done = crate::db::translation::count_meeting_translations(
            db.connection(), &meeting_id, &target,
        ).map_err(|e| e.to_string())?;

        let mut stmt = db.connection().prepare(&format!(
            "SELECT ts.id, {text} FROM transcript_segments ts
             WHERE ts.meeting_id = ?1 AND ts.is_final = 1 AND {visible}
               AND ts.id NOT IN (
                 SELECT segment_id FROM transcript_translations
                 WHERE meeting_id = ?1 AND target_lang = ?2
               )
             ORDER BY ts.timestamp_ms",
            text = crate::db::transcript::text_sql_for(db.connection(), "ts"),
            visible = crate::db::transcript::visible_sql_for(db.connection(), "ts"),
        )).map_err(|e| e.to_string())?;
        let rows = stmt.query_map([&meeting_id, &target], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        }).map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

        (total, already_done, rows)
    };

    // Nothing to translate — emit completed and return
    if untranslated.is_empty() {
        let _ = app.emit("batch_translation_progress", serde_json::json!({
            "meetingId": meeting_id,
            "completed": total,
            "total": total,
            "targetLang": target,
        }));
        return Ok(serde_json::json!({
            "total": total,
            "alreadyDone": already_done,
            "newlyTranslated": 0,
        }));
    }

    // Emit initial progress so UI shows the starting point (e.g. 10/24)
    if already_done > 0 {
        let _ = app.emit("batch_translation_progress", serde_json::json!({
            "meetingId": meeting_id,
            "completed": already_done,
            "total": total,
            "targetLang": target,
        }));
    }

    let (provider_arc, provider_name, is_llm) = {
        let trans_arc = state.translation.as_ref()
            .ok_or("Translation router not initialized")?;
        let router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
        let p = router.get_provider().map_err(|e| e.to_string())?;
        let is_llm = router.active_type() == Some(&TranslationProviderType::Llm);
        (p, router.active_provider_name(), is_llm)
    };

    // Translate only untranslated segments in chunks of 10
    let mut completed = already_done;
    for chunk in untranslated.chunks(10) {
        let texts: Vec<String> = chunk.iter().map(|(_, t)| t.clone()).collect();

        let translations = if is_llm {
            let mut results = Vec::with_capacity(texts.len());
            for text in &texts {
                results.push(translate_via_llm(&app, text, None, &target).await?);
            }
            results
        } else {
            provider_arc.translate_batch(&texts, None, &target).await
                .map_err(|e| e.to_string())?
        };

        // Save each translation
        for ((seg_id, orig_text), translated) in chunk.iter().zip(translations.iter()) {
            if let Some(ref db_arc) = state.database {
                if let Ok(db) = db_arc.lock() {
                    let _ = crate::db::translation::save_translation(
                        db.connection(), seg_id, &meeting_id,
                        "auto", &target, orig_text, translated, &provider_name,
                    );
                }
            }

            let result = TranslationResult {
                segment_id: Some(seg_id.clone()),
                original_text: orig_text.clone(),
                translated_text: translated.clone(),
                source_lang: "auto".to_string(),
                target_lang: target.clone(),
                provider: provider_name.clone(),
            };
            let _ = app.emit("translation_result", &result);
        }

        // Emit progress
        completed += chunk.len();
        let _ = app.emit("batch_translation_progress", serde_json::json!({
            "meetingId": meeting_id,
            "completed": completed.min(total),
            "total": total,
            "targetLang": target,
        }));
    }

    let newly_translated = completed - already_done;
    Ok(serde_json::json!({
        "total": total,
        "alreadyDone": already_done,
        "newlyTranslated": newly_translated,
    }))
}

#[command]
pub async fn detect_language(
    app: AppHandle,
    text: String,
) -> Result<DetectedLanguage, String> {
    let state = app.state::<AppState>();
    let trans_arc = state.translation.as_ref()
        .ok_or("Translation router not initialized")?;
    let provider_arc = {
        let router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
        router.get_provider().map_err(|e| e.to_string())?
        // lock dropped here
    };
    provider_arc.detect_language(&text).await.map_err(|e| e.to_string())
}

#[command]
pub async fn test_translation_connection(
    app: AppHandle,
    _provider: String,
) -> Result<ConnectionStatus, String> {
    let state = app.state::<AppState>();
    let trans_arc = state.translation.as_ref()
        .ok_or("Translation router not initialized")?;
    let provider_arc = {
        let router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
        router.get_provider().map_err(|e| e.to_string())?
        // lock dropped here
    };
    provider_arc.test_connection().await.map_err(|e| e.to_string())
}

#[command]
pub async fn get_translation_languages(
    app: AppHandle,
) -> Result<Vec<Language>, String> {
    let state = app.state::<AppState>();
    let trans_arc = state.translation.as_ref()
        .ok_or("Translation router not initialized")?;
    let provider_arc = {
        let router = trans_arc.lock().map_err(|_| "Lock poisoned")?;
        router.get_provider().map_err(|e| e.to_string())?
        // lock dropped here
    };
    provider_arc.supported_languages().await.map_err(|e| e.to_string())
}

#[command]
pub async fn get_meeting_translations(
    app: AppHandle,
    meeting_id: String,
    target_lang: String,
) -> Result<Vec<TranslationResult>, String> {
    let state = app.state::<AppState>();
    let db_arc = state.database.as_ref().ok_or("DB not initialized")?;
    let db = db_arc.lock().map_err(|_| "DB lock poisoned")?;

    let rows = crate::db::translation::get_meeting_translations(
        db.connection(), &meeting_id, &target_lang
    ).map_err(|e| e.to_string())?;

    Ok(rows.into_iter().map(|r| TranslationResult {
        segment_id: Some(r.segment_id),
        original_text: r.original_text,
        translated_text: r.translated_text,
        source_lang: r.source_lang,
        target_lang: r.target_lang,
        provider: r.provider,
    }).collect())
}

#[command]
pub async fn get_all_meeting_translations(
    app: AppHandle,
    meeting_id: String,
) -> Result<Vec<TranslationResult>, String> {
    let state = app.state::<AppState>();
    let db_arc = state.database.as_ref().ok_or("DB not initialized")?;
    let db = db_arc.lock().map_err(|_| "DB lock poisoned")?;

    let rows = crate::db::translation::get_all_meeting_translations(
        db.connection(), &meeting_id
    ).map_err(|e| e.to_string())?;

    Ok(rows.into_iter().map(|r| TranslationResult {
        segment_id: Some(r.segment_id),
        original_text: r.original_text,
        translated_text: r.translated_text,
        source_lang: r.source_lang,
        target_lang: r.target_lang,
        provider: r.provider,
    }).collect())
}

/// Helper: translate text using the configured LLM provider
/// instead of a dedicated translation API.
///
/// Runs a silent stream: tokens are collected through a private sink and
/// never emitted as `llm_stream_*` events, so translation neither picks up
/// other streams' tokens nor leaks its own into the overlay or AI Log.
async fn translate_via_llm(
    app: &AppHandle,
    text: &str,
    source: Option<&str>,
    target: &str,
) -> Result<String, String> {
    let state = app.state::<AppState>();
    let llm_arc = state.llm.as_ref().ok_or("LLM router not initialized")?;

    let src_label = source.unwrap_or("the detected language");
    let prompt = format!(
        "Translate the following text from {} to {}. \
         Return ONLY the translation, no explanations or commentary.\n\n{}",
        src_label, target, text
    );

    let messages = vec![crate::llm::provider::LLMMessage {
        role: "user".to_string(),
        content: prompt,
    }];

    let provider_arc = {
        let router = llm_arc.lock().map_err(|_| "LLM lock poisoned")?;
        router.get_provider().map_err(|e| format!("LLM not configured: {}", e))?
    };

    let model = {
        let router = llm_arc.lock().map_err(|_| "LLM lock poisoned")?;
        router.active_model().to_string()
    };

    // Collect this request's tokens through a private sink
    let buffer = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
    let buffer_clone = buffer.clone();
    let sink: crate::llm::provider::TokenSink = std::sync::Arc::new(move |token: &str| {
        if let Ok(mut buf) = buffer_clone.lock() {
            buf.push_str(token);
        }
    });

    let params = crate::llm::provider::GenerationParams {
        request_id: Some(uuid::Uuid::new_v4().to_string()),
        silent: true,
        ..Default::default()
    };
    let provider = provider_arc.lock().await;
    let result = provider.stream_completion(
        messages, &model, params, app.clone(), Some(sink)
    ).await;

    // Check for errors
    result.map_err(|e| format!("LLM translation failed: {}", e))?;

    // Extract collected text
    let collected = buffer.lock()
        .map_err(|_| "Buffer lock poisoned".to_string())?
        .clone();

    if collected.is_empty() {
        return Err("LLM returned empty translation".to_string());
    }

    Ok(collected)
}

#[command]
pub async fn export_translated_transcript(
    app: AppHandle,
    meeting_id: String,
    target_lang: String,
    format: String,
) -> Result<String, String> {
    let state = app.state::<AppState>();
    let db_arc = state.database.as_ref().ok_or("DB not initialized")?;
    let db = db_arc.lock().map_err(|_| "DB lock poisoned")?;

    // Load segments
    let mut seg_stmt = db.connection().prepare(&format!(
        "SELECT ts.id, {text}, ts.speaker, ts.timestamp_ms FROM transcript_segments ts
         WHERE ts.meeting_id = ?1 AND ts.is_final = 1 AND {visible} ORDER BY ts.timestamp_ms",
        text = crate::db::transcript::text_sql_for(db.connection(), "ts"),
        visible = crate::db::transcript::visible_sql_for(db.connection(), "ts"),
    )).map_err(|e| e.to_string())?;

    let segments: Vec<(String, String, String, i64)> = seg_stmt
        .query_map([&meeting_id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    // Load translations
    let translations = crate::db::translation::get_meeting_translations(
        db.connection(), &meeting_id, &target_lang
    ).map_err(|e| e.to_string())?;

    let trans_map: std::collections::HashMap<String, String> = translations
        .into_iter()
        .map(|t| (t.segment_id, t.translated_text))
        .collect();

    let mut output = String::new();

    match format.as_str() {
        "translated_txt" => {
            for (seg_id, _orig, speaker, _ts) in &segments {
                let translated = trans_map.get(seg_id).cloned().unwrap_or_else(|| "[not translated]".into());
                output.push_str(&format!("{}: {}\n", speaker, translated));
            }
        }
        "bilingual_txt" => {
            for (seg_id, orig, speaker, _ts) in &segments {
                let translated = trans_map.get(seg_id).cloned().unwrap_or_else(|| "[not translated]".into());
                output.push_str(&format!("{}: {}\n", speaker, orig));
                output.push_str(&format!("  → {}\n\n", translated));
            }
        }
        "bilingual_md" => {
            output.push_str("# Translated Transcript\n\n");
            for (seg_id, orig, speaker, ts) in &segments {
                let minutes = ts / 60000;
                let seconds = (ts % 60000) / 1000;
                let translated = trans_map.get(seg_id).cloned().unwrap_or_else(|| "[not translated]".into());
                output.push_str(&format!("**{}** _{:02}:{:02}_\n", speaker, minutes, seconds));
                output.push_str(&format!("> {}\n", orig));
                output.push_str(&format!("> _{}_\n\n", translated));
            }
        }
        _ => return Err(format!("Unknown export format: {}", format)),
    }

    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::llm::ProviderType;

    #[test]
    fn only_the_offline_models_and_a_local_ai_keep_the_text_on_this_pc() {
        assert!(!translation_sends_out(Some(&TranslationProviderType::OpusMt), None));
        assert!(!translation_sends_out(Some(&TranslationProviderType::Llm), Some(&ProviderType::Ollama)));
        assert!(!translation_sends_out(Some(&TranslationProviderType::Llm), Some(&ProviderType::LmStudio)));
        assert!(translation_sends_out(Some(&TranslationProviderType::Llm), Some(&ProviderType::Openai)));
        assert!(translation_sends_out(Some(&TranslationProviderType::Llm), Some(&ProviderType::ClaudeCli)));
        assert!(translation_sends_out(Some(&TranslationProviderType::Llm), Some(&ProviderType::Custom)));
        assert!(translation_sends_out(Some(&TranslationProviderType::Llm), None));
        for cloud in [TranslationProviderType::Microsoft, TranslationProviderType::Google, TranslationProviderType::Deepl] {
            assert!(translation_sends_out(Some(&cloud), Some(&ProviderType::Ollama)), "{cloud}");
        }
    }

    fn state_translating_with(kind: TranslationProviderType) -> AppState {
        let mut state = crate::ai_privacy::test_state_with_meetings();
        let mut router = crate::translation::TranslationRouter::new();
        router.set_google_credentials("key".into());
        router.set_provider(kind).unwrap();
        state.translation = Some(std::sync::Arc::new(std::sync::Mutex::new(router)));
        state
    }

    /// `translate_segments` and `translate_batch` both start with this gate, before any text leaves.
    #[test]
    fn translate_segments_and_translate_batch_refuse_a_private_meeting_without_confirm_private() {
        let cloud = state_translating_with(TranslationProviderType::Google);
        assert_eq!(private_translation_gate(&cloud, false, "secret"), Err(crate::ai_privacy::NEEDS_OK.to_string()));
        assert_eq!(private_translation_gate(&cloud, true, "secret"), Ok(()), "the window asked and the person said yes");
        assert_eq!(private_translation_gate(&cloud, false, "open"), Ok(()), "a meeting that is not private");
        // an offline model keeps the text on this PC
        let offline = state_translating_with(TranslationProviderType::OpusMt);
        assert_eq!(private_translation_gate(&offline, false, "secret"), Ok(()));
    }

    #[test]
    fn a_private_meeting_goes_to_a_translation_service_only_with_the_ok_of_the_person() {
        let conn = crate::workspace::test_support::memory_db();
        conn.execute("INSERT INTO meetings (id, title, start_time) VALUES ('secret', 'S', '2026-01-01T10:00:00Z')", []).unwrap();
        crate::ai_privacy::set_private(&conn, "secret", true).unwrap();
        let refused = |kind: TranslationProviderType, llm: Option<ProviderType>, confirmed: bool| refuses_private_in(&conn, Some(&kind), llm.as_ref(), confirmed, "secret");
        assert!(refused(TranslationProviderType::Google, None, false), "a cloud translation without the OK (live translation, a script) is refused");
        assert!(refused(TranslationProviderType::Llm, Some(ProviderType::Openai), false));
        assert!(!refused(TranslationProviderType::Google, None, true), "the window asked and the person said yes");
        assert!(!refused(TranslationProviderType::OpusMt, None, false), "an offline model never needs it");
        assert!(!refused(TranslationProviderType::Llm, Some(ProviderType::Ollama), false), "an AI on this PC never needs it");
        assert!(!refuses_private_in(&conn, Some(&TranslationProviderType::Google), None, false, "someone-else"), "a meeting that is not private never needs it");
    }
}
