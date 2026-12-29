use std::sync::atomic::{AtomicBool, Ordering};
use crate::user_error::UserError;
use std::sync::Arc;

use tauri::{command, AppHandle, Emitter, Manager};
use tokio::sync::mpsc;

use crate::audio::capture_supervisor::{CaptureCounters, CaptureStatus, StatusSink};
use crate::audio::device_manager;
use crate::audio::recording_mixer::{wall_clock_ms, CaptureTimes, MixSide, RecordingMixer};
use crate::audio::session_monitor;
use crate::audio::vad::{calculate_peak, calculate_rms, VoiceActivityDetector};
use crate::audio::side_swap::{self, Side, SideSwapMsg, SwapSignal, Tagged};
use crate::audio::{AudioCaptureManager, AudioLevel, AudioSource};
use crate::stt::provider::STTProvider;
use crate::stt::segment_accumulator::AccumulatorOutput;
use crate::state::AppState;

/// The `segment` of a `transcript_update` / `transcript_final` payload for an
/// accumulator output, under `id` and labelled `speaker`. A diarized line
/// also carries `speaker_tag` ("S1") and, for in-person mode, the matching
/// `speaker_id` ("speaker_0").
/// Counts a party's STT results for the log (no text): the first one, and a
/// summary when the meeting's stream ends. "Audio flowing, no transcript"
/// shows up as a missing "first transcript" line.
struct TranscriptTally {
    party: &'static str,
    provider: String,
    results: u64,
    finals: u64,
}

impl TranscriptTally {
    fn new(party: &'static str, provider: &str) -> Self {
        Self { party, provider: provider.to_string(), results: 0, finals: 0 }
    }

    fn record(&mut self, is_final: bool) {
        self.results += 1;
        if is_final {
            self.finals += 1;
        }
        if self.results == 1 {
            log::info!("First '{}' transcript result from {}", self.party, self.provider);
        }
    }
}

impl Drop for TranscriptTally {
    fn drop(&mut self) {
        if self.results == 0 {
            log::warn!("'{}' STT ({}) ended without producing any transcript", self.party, self.provider);
        } else {
            log::info!(
                "'{}' STT ({}) ended: {} results, {} final",
                self.party, self.provider, self.results, self.finals
            );
        }
    }
}

// Above the slowest provider stop plus transcript draining, with slack.
const CAPTURE_DRAIN_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(crate::stt::google_live::STOPPED.as_secs() + 14);
const TRANSCRIPT_DRAIN_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(12);

/// Wait for the last words of a capture that installed a drain (`CaptureDrain`). With MAI, on
/// timeout or a worker failure, preserve the receiver and fail the stop/restart instead
/// of allowing post-stop transcript events to race persistence. `goes_on`: the meeting
/// continues with another capture, so only lines that are `required` hold it up.
async fn wait_for_capture_drain(state: &AppState, goes_on: bool) -> Result<(), UserError> {
    wait_for_drains(&state.capture_drain, |d| !goes_on || d.required).await
}

async fn wait_for_drains(
    drains: &tokio::sync::Mutex<Vec<crate::state::CaptureDrain>>,
    include: impl Fn(&crate::state::CaptureDrain) -> bool,
) -> Result<(), UserError> {
    // Hold the list while waiting so another stop cannot bypass the barrier.
    let mut drains = drains.lock().await;
    let deadline = tokio::time::Instant::now() + CAPTURE_DRAIN_TIMEOUT;
    let mut stopped = false;
    while let Some(index) = drains.iter().position(&include) {
        match tokio::time::timeout_at(deadline, &mut drains[index].done).await {
            Ok(result) => {
                let drain = drains.remove(index);
                stopped |= drain.required && result.is_err();
            }
            Err(_) if drains[index].required => return Err(UserError::new("stt.maiDrainTimeout")),
            Err(_) => {
                drains.remove(index);
                log::warn!("The last words of the capture were not transcribed in time");
            }
        }
    }
    if stopped { Err(UserError::new("stt.maiDrainStopped")) } else { Ok(()) }
}

async fn store_capture_drain(state: &AppState, drain: crate::state::CaptureDrain) -> Result<(), UserError> {
    let mut drains = state.capture_drain.lock().await;
    drains.retain_mut(|d| matches!(d.done.try_recv(), Err(tokio::sync::oneshot::error::TryRecvError::Empty)));
    drains.push(drain);
    Ok(())
}

/// Drains both kinds at once; only MAI's lines decide whether that worked (`CaptureDrain`).
async fn drain_both(
    mai: Vec<tokio::task::JoinHandle<()>>,
    slow: Vec<tokio::task::JoinHandle<()>>,
) -> bool {
    let (mai_drained, slow_drained) = tokio::join!(drain_transcript_tasks(mai), drain_transcript_tasks(slow));
    if !slow_drained {
        log::warn!("The last words of a side were not transcribed in time");
    }
    mai_drained
}

async fn drain_transcript_tasks(
    mut tasks: Vec<tokio::task::JoinHandle<()>>,
) -> bool {
    let mut completed = vec![false; tasks.len()];
    let drained = tokio::time::timeout(TRANSCRIPT_DRAIN_TIMEOUT, async {
        for (index, task) in tasks.iter_mut().enumerate() {
            if (&mut *task).await.is_err() {
                completed[index] = true;
                return false;
            }
            completed[index] = true;
        }
        true
    })
    .await
    .unwrap_or(false);

    if !drained {
        for (index, task) in tasks.iter().enumerate() {
            if !completed[index] {
                task.abort();
            }
        }
        // Do not close the drain oneshot until aborted transcript tasks can no
        // longer emit a late result.
        for (index, task) in tasks.iter_mut().enumerate() {
            if !completed[index] {
                let _ = (&mut *task).await;
            }
        }
    }
    drained
}

fn accumulator_segment_json(id: &str, speaker: &str, output: &AccumulatorOutput) -> serde_json::Value {
    let mut seg = serde_json::json!({
        "id": id,
        "text": output.text,
        "speaker": speaker,
        "timestamp_ms": output.timestamp_ms,
        "is_final": output.is_final,
        "confidence": output.confidence
    });
    if let Some(ref tag) = output.speaker_tag {
        seg["speaker_tag"] = serde_json::json!(tag);
        if let Some(speaker_id) = crate::stt::provider::diarized_speaker_id(tag) {
            seg["speaker_id"] = serde_json::json!(speaker_id);
        }
    }
    if let Some(ref context) = output.question_context { seg["question_context"] = serde_json::json!(context); }
    with_turn(seg, output.turn)
}

/// A line straight from a provider that segments on its own (Web Speech,
/// whisper.cpp), without the accumulator.
fn result_segment_json(id: &str, speaker: &str, result: &crate::stt::provider::TranscriptResult) -> serde_json::Value {
    let seg = serde_json::json!({
        "id": id,
        "text": result.text,
        "speaker": speaker,
        "timestamp_ms": result.timestamp_ms,
        "is_final": result.is_final,
        "confidence": result.confidence
    });
    with_turn(seg, result.turn)
}

/// Adds the provider's turn signal ("eager_end", "resumed", "end"), if any.
fn with_turn(mut seg: serde_json::Value, turn: Option<crate::stt::provider::TurnSignal>) -> serde_json::Value {
    if let Some(turn) = turn {
        seg["turn"] = serde_json::json!(turn.as_str());
    }
    seg
}

/// List all available audio input and output devices.
#[command]
pub async fn list_audio_devices() -> Result<String, UserError> {
    let device_list = device_manager::enumerate_devices().map_err(|e| UserError::because("audio.devicesFailed", e))?;
    serde_json::to_string(&device_list).map_err(UserError::internal)
}

/// Start dual audio capture (mic + system).
#[command]
pub async fn start_capture(
    app: AppHandle,
    mic_device_id: String,
    system_device_id: String,
) -> Result<(), UserError> {
    let state = app.state::<AppState>();

    // The legacy single-provider route also uses browser Web Speech for the
    // microphone and may use providers/models that cannot honor `auto`.
    // Require per-party configuration before changing capture state.
    let auto_language_selected = state.stt.as_ref().is_some_and(|stt| {
        stt.lock()
            .map(|router| router.language.eq_ignore_ascii_case("auto"))
            .unwrap_or(false)
    });
    if auto_language_selected {
        return Err(UserError::new("stt.autoDetect.needsSeparateSetup"));
    }
    let shared_language = get_stt_language(&state);
    set_question_language(&state, "You", &shared_language);
    let them_language = state.stt.as_ref().and_then(|stt| stt.lock().ok().map(|router| if router.active_provider_type() == Some(&crate::stt::provider::STTProviderType::GoogleLive) { "auto".to_string() } else { shared_language.clone() })).unwrap_or_else(|| shared_language.clone());
    set_question_language(&state, "Them", &them_language);

    // Check if already capturing
    {
        let guard = state
            .audio
            .lock()
            .map_err(|_| UserError::busy())?;
        if let Some(ref mgr) = *guard {
            if mgr.is_capturing() {
                return Err(UserError::new("audio.alreadyCapturing"));
            }
        }
    }
    // A prior stop may have ended the device streams while its MAI worker was
    // still draining the final SDK results. Do not start a replacement capture
    // until that capture's transcript pipeline has completed.
    wait_for_capture_drain(&state, false).await?;

    // Create the audio chunk channel
    let (tx, mut rx) = mpsc::channel::<crate::audio::AudioChunk>(256);

    // Initialize and start the manager
    {
        let mut guard = state
            .audio
            .lock()
            .map_err(|_| UserError::busy())?;
        let mgr = guard.get_or_insert_with(AudioCaptureManager::new);
        crate::commands::them_source_commands::prepare_capture_all(&app, mgr);
        mgr.start_capture(&mic_device_id, &system_device_id, false, tx, capture_status_sink(&app))?;
        for warning in mgr.take_warnings() {
            let _ = app.emit("capture_warning", &warning);
        }
    }

    // ---- System Audio STT (for remote party in calls) ----
    // Mic transcription is handled by Web Speech API in the frontend.
    // System audio (WASAPI loopback = other party in Zoom/Meet) needs a
    // cloud STT provider (Deepgram/Whisper/Azure/Groq) configured in Settings.
    // If no cloud provider is configured, system audio won't be transcribed.
    let mut system_mai_selected = false;
    let mut system_drain_required = false;
    let system_stt: Option<Box<dyn STTProvider>> = {
        let stt_config = state.stt.as_ref().and_then(|stt_arc| {
            let router = stt_arc.lock().ok()?;
            let provider_type = router.active_provider_type()?.clone();
            use crate::stt::provider::STTProviderType;
            if provider_type == STTProviderType::WindowsNative {
                return None; // WindowsNative can't transcribe system audio
            }
            Some((
                provider_type,
                router.deepgram_api_key.clone(),
                router.deepgram_config.clone(),
                router.azure_speech_key.clone(),
                router.azure_speech_region.clone(),
                router.groq_whisper_api_key.clone(),
                router.cartesia_api_key.clone(),
                router.language.clone(),
            ))
        });

        match stt_config {
            Some((pt, dk, dg_cfg, ak, ar, gk, ck, lang)) => {
                use crate::stt::provider::STTProviderType;
                system_mai_selected = matches!(pt, STTProviderType::AzureMaiStreaming | STTProviderType::GoogleLive);
                system_drain_required = pt == STTProviderType::AzureMaiStreaming;
                let p: Box<dyn STTProvider> = match pt {
                    STTProviderType::Deepgram => {
                        let mut p = match dk.as_deref() {
                            Some(k) => crate::stt::deepgram::DeepgramSTT::with_api_key(k),
                            None => crate::stt::deepgram::DeepgramSTT::new(),
                        };
                        p.set_language(&lang);
                        p.set_config(dg_cfg);
                        Box::new(p)
                    }
                    STTProviderType::WhisperApi => {
                        // Read fresh from the store (not the router cache) so saved
                        // changes apply without re-testing the provider.
                        let mut p = crate::stt::whisper_api::WhisperApiSTT::from_store(
                            |k| get_credential_key(&state, k),
                            &lang,
                        );
                        p.set_app_handle(app.clone());
                        p.set_party("Them");
                        Box::new(p)
                    }
                    STTProviderType::AzureSpeech => {
                        let mut p = match (ak.as_deref(), ar.as_deref()) {
                            (Some(k), Some(r)) => crate::stt::azure_speech::AzureSpeechSTT::with_config(k, r),
                            _ => crate::stt::azure_speech::AzureSpeechSTT::new(),
                        };
                        p.set_language(&lang);
                        Box::new(p)
                    }
                    STTProviderType::AzureMaiStreaming => {
                        let key = get_credential_key(&state, crate::stt::azure_mai_streaming::ID)
                            .unwrap_or_default();
                        let region = get_credential_key(
                            &state,
                            crate::stt::azure_mai_streaming::REGION_KEY,
                        )
                        .unwrap_or_default();
                        let mut p = crate::stt::azure_mai_streaming::AzureMaiSTT::new(
                            app.clone(),
                            key,
                            region,
                            "Them",
                        );
                        p.set_language(&lang);
                        Box::new(p)
                    }
                    STTProviderType::GroqWhisper => {
                        let mut p = match gk.as_deref() {
                            Some(k) => crate::stt::groq_whisper::GroqWhisperSTT::with_api_key(k),
                            None => crate::stt::groq_whisper::GroqWhisperSTT::new(),
                        };
                        p.set_language(&lang);
                        Box::new(p)
                    }
                    STTProviderType::GoogleLive => {
                        let mut p = crate::stt::google_live::GoogleLiveSTT::with_service_account(get_credential_key(&state, "google_live").as_deref().unwrap_or_default());
                        p.set_app_handle(app.clone());
                        Box::new(p)
                    }
                    STTProviderType::Cartesia => {
                        let mut p = match ck.as_deref() {
                            Some(k) => crate::stt::cartesia::CartesiaSTT::with_api_key(k),
                            None => crate::stt::cartesia::CartesiaSTT::new(),
                        };
                        p.set_language(&lang);
                        p.set_app_handle(app.clone());
                        Box::new(p)
                    }
                    _ => return Ok(()), // shouldn't reach
                };
                Some(p)
            }
            None => {
                log::info!(
                    "No cloud STT configured — system audio (remote party) won't be transcribed. \
                     Set up Deepgram/Whisper/Azure/Groq in Settings → STT."
                );
                None
            }
        }
    };

    // Start system STT if available
    let (sys_stt_tx, mut sys_stt_rx) =
        mpsc::channel::<crate::stt::provider::TranscriptResult>(256);
    let mut system_stt_provider = system_stt;
    let has_system_stt = if let Some(ref mut provider) = system_stt_provider {
        match provider.start_stream(sys_stt_tx).await {
            Ok(()) => {
                log::info!("System audio STT started (remote party transcription)");
                true
            }
            Err(e) => {
                log::warn!("Failed to start system STT: {}", e);
                system_stt_provider = None;
                false
            }
        }
    } else {
        false
    };

    let (mai_drain_tx, mai_drain_rx) = if has_system_stt && system_mai_selected {
        let (sender, receiver) = tokio::sync::oneshot::channel();
        (Some(sender), Some(receiver))
    } else {
        (None, None)
    };

    // Emit transcript events from system audio STT (speaker = "Them")
    // Uses the SegmentAccumulator to merge consecutive segments within a
    // configurable pause threshold, producing longer, more readable lines.
    let system_transcript_task = if has_system_stt {
        let stt_app = app.clone();
        let intel_arc = app.state::<AppState>().intelligence.clone();
        let pause_threshold = app.state::<AppState>().pause_threshold_ms.clone();
        Some(tokio::spawn(async move {
            use std::sync::atomic::Ordering;
            let threshold = pause_threshold.load(Ordering::Relaxed);
            let mut accumulator =
                crate::stt::segment_accumulator::SegmentAccumulator::new(threshold);
            // Lines the live notes have: a correction is no new line, a late one is.
            let mut noted = std::collections::HashSet::new();

            while let Some(result) = sys_stt_rx.recv().await {
                // Check for runtime threshold changes
                let current_threshold = pause_threshold.load(Ordering::Relaxed);
                accumulator.set_pause_threshold(current_threshold);

                if let (Some(language), Some(intel)) = (result.language.as_deref(), intel_arc.as_ref()) {
                    if let Ok(mut engine) = intel.lock() { engine.note_reported_language("Them", language); }
                }
                let outputs = accumulator.feed_result(result);
                for output in outputs {
                    let event_name = if output.is_final {
                        "transcript_final"
                    } else {
                        "transcript_update"
                    };
                    let payload = serde_json::json!({
                        "segment": accumulator_segment_json(&output.id, &output.speaker, &output)
                    });
                    let _ = stt_app.emit(event_name, &payload);

                    // A new line from Them replaces the old detected question.
                    let is_interim_clear = !output.is_final && output.text.is_empty();
                    if !is_interim_clear && !matches!(output.turn, Some(crate::stt::provider::TurnSignal::Replacement | crate::stt::provider::TurnSignal::Removed)) {
                        if let Some(ref intel) = intel_arc {
                            if let Ok(mut engine) = intel.lock() {
                                engine.note_them_line(&output.id, output.question_context.as_deref().unwrap_or(&output.text), output.is_final);
                            }
                        }
                    }

                    // Push final segments to the intelligence engine's
                    // transcript buffer so the AI has access to what "Them" said.
                    if output.is_final && !is_interim_clear {
                        if let Some(ref intel) = intel_arc {
                            if let Ok(mut engine) = intel.lock() {
                                engine.push_accumulated_transcript(&output, "Them", &output.id);
                            }
                        }
                        if let Some(rt) = crate::live_runtime::global().filter(|_| !output.context_only && output.turn != Some(crate::stt::provider::TurnSignal::Removed) && (noted.insert(output.id.clone()) || output.turn != Some(crate::stt::provider::TurnSignal::Replacement))) {
                            rt.feed_current("Them", &output.text, output.timestamp_ms);
                        }
                    }
                }
            }
        }))
    } else {
        None
    };

    // Grab the recorder handle for WAV recording (with mic/system mixing)
    let recorder = {
        let guard = state.audio.lock().map_err(|_| UserError::busy())?;
        guard.as_ref().and_then(|mgr| mgr.get_recorder())
    };

    // Audio processing task: levels + recording + system STT feed
    // (Mic STT is handled by Web Speech API in the frontend)
    let app_handle = app.clone();
    tokio::spawn(async move {
        let mut vad = VoiceActivityDetector::new();
        let mut mic_emit_counter: u32 = 0;
        let mut system_emit_counter: u32 = 0;
        // Mixer for proper two-source recording: places mic and system on the
        // wall clock so a stalled side cannot shift the other.
        let mut recording_mixer = RecordingMixer::new();
        // While no audio arrives, time still passes: the mixer pads a side that
        // went quiet as it happens, not all at once when it comes back.
        let mut mixer_tick = tokio::time::interval(MIXER_TICK_INTERVAL);
        mixer_tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);

        loop {
            // Audio first: the tick only runs once the queue is empty, so a
            // backlog is never mistaken for silence.
            let mut chunk = tokio::select! {
                biased;
                received = rx.recv() => match received {
                    Some(chunk) => chunk,
                    None => break,
                },
                _ = mixer_tick.tick() => {
                    if let Some(ref rec) = recorder {
                        recording_mixer.tick(wall_clock_ms(), &mut |b| rec.write_samples(b));
                    }
                    continue;
                }
            };
            if chunk.source == AudioSource::SystemReference {
                continue; // only the per-party loop uses the echo reference
            }
            let vad_result = vad.process_chunk(&chunk.pcm_data);
            chunk.is_speech = vad_result.is_speech;

            // Emit audio levels — separate counters per source for independent update rates
            let should_emit = match chunk.source {
                AudioSource::Mic | AudioSource::Room => {
                    mic_emit_counter += 1;
                    mic_emit_counter.is_multiple_of(3)
                }
                AudioSource::System | AudioSource::SystemReference => {
                    system_emit_counter += 1;
                    system_emit_counter.is_multiple_of(3)
                }
            };
            if should_emit {
                let rms = calculate_rms(&chunk.pcm_data);
                let peak = calculate_peak(&chunk.pcm_data);
                let level = AudioLevel {
                    source: chunk.source.clone(),
                    level: (rms / 3000.0).min(1.0),
                    peak,
                };
                let _ = app_handle.emit("audio_level", &level);
            }

            // Recording with mic/system mixing
            if let Some(ref rec) = recorder {
                // Placed by when it was captured, not when it was dequeued.
                let sink = &mut |b: &[i16]| rec.write_samples(b);
                match chunk.source {
                    AudioSource::Mic => recording_mixer.push(
                        MixSide::Mic,
                        &chunk.pcm_data,
                        chunk.timestamp_ms,
                        sink,
                    ),
                    AudioSource::System | AudioSource::SystemReference => recording_mixer.push(
                        MixSide::System,
                        &chunk.pcm_data,
                        chunk.timestamp_ms,
                        sink,
                    ),
                    AudioSource::Room => rec.write_mono_left(&chunk.pcm_data),
                }
            }

            // Feed ONLY system audio to the cloud STT provider
            if chunk.source == AudioSource::System {
                if let Some(ref mut provider) = system_stt_provider {
                    let _ = provider.feed_audio(chunk).await;
                }
            }
        }

        // Flush remaining mix buffers on loop exit
        if let Some(ref rec) = recorder {
            recording_mixer.finish(&mut |b| rec.write_samples(b));
        }

        // Clean shutdown
        if let Some(ref mut provider) = system_stt_provider {
            let _ = provider.stop_stream().await;
        }
        if let Some(drain_tx) = mai_drain_tx {
            let drained = match system_transcript_task {
                Some(task) => drain_transcript_tasks(vec![task]).await,
                None => true,
            };
            if drained {
                let _ = drain_tx.send(());
            } else {
                log::error!("Azure MAI system transcript task did not drain before timeout");
            }
        }
        log::info!("Audio processing task exiting");
    });

    if let Some(done) = mai_drain_rx {
        store_capture_drain(&state, crate::state::CaptureDrain { done, required: system_drain_required }).await?;
    }

    log::info!("Audio capture started via command");
    Ok(())
}

/// Stop all audio capture. `keep_recording` (a device change mid-meeting)
/// keeps the meeting's recording open for the capture that follows.
#[command]
pub async fn stop_capture(app: AppHandle, keep_recording: Option<bool>) -> Result<(), UserError> {
    let state = app.state::<AppState>();

    // Restore original default capture device if IPolicyConfig override was active
    restore_default_device_if_overridden(&state, &app);

    let recording_info = {
        let mut guard = state
            .audio
            .lock()
            .map_err(|_| UserError::busy())?;

        match guard.as_mut() {
            Some(mgr) => {
                let info = mgr.stop_capture(keep_recording.unwrap_or(false));
                log::info!("Audio capture stopped via command");
                // `keep_recording` means the meeting goes on (a device change), so the
                // sides running without speech-to-text stay remembered; a real stop forgets them.
                if !keep_recording.unwrap_or(false) {
                    if let Ok(mut refusals) = state.auto_refusals.lock() {
                        *refusals = [None, None];
                    }
                    crate::commands::them_source_commands::forget_meeting(&state);
                }
                info
            }
            None => return Err(UserError::not_ready()),
        }
    };

    // Park the recorder result even if the bounded MAI drain times out. A retry
    // can then finish the drain without losing the WAV that end_meeting needs.
    if let Some((wav_path, start_time_ms)) = recording_info {
        let mut pending = state
            .pending_recording
            .lock()
            .map_err(|_| UserError::busy())?;
        *pending = Some(crate::state::PendingRecording {
            wav_path,
            start_time_ms,
        });
        log::info!("Recording info stored for post-meeting pipeline");
    }

    // MAI closes the SDK stream asynchronously and may emit its last transcript
    // only after the capture device has stopped; SenseVoice only transcribes it then.
    // Keep the UI and meeting persistence behind that bounded drain barrier.
    wait_for_capture_drain(&state, keep_recording.unwrap_or(false)).await?;

    // Every side's thread has stopped: the windows drop what they showed about reconnecting.
    let _ = app.emit("audio_capture_stopped", ());

    Ok(())
}

/// Get current audio levels for UI meters.
#[command]
pub async fn get_audio_level(app: AppHandle) -> Result<String, UserError> {
    let state = app.state::<AppState>();
    let guard = state
        .audio
        .lock()
        .map_err(|_| UserError::busy())?;

    match guard.as_ref() {
        Some(mgr) => {
            let (mic_level, _system_level) = mgr.get_audio_levels();
            serde_json::to_string(&mic_level).map_err(UserError::internal)
        }
        None => Ok(r#"{"source":"Mic","level":0.0,"peak":0.0}"#.to_string()),
    }
}

/// Start a real audio test on a device — opens a capture stream and emits
/// audio_level events so the frontend level meter shows live data.
/// For input (mic): opens cpal input stream.
/// For output (system): starts WASAPI loopback capture.
#[command]
pub async fn start_audio_test(
    app: AppHandle,
    device_id: String,
    is_input: bool,
) -> Result<(), UserError> {
    let state = app.state::<AppState>();

    // Start test capture and get the audio chunk receiver
    let (mut rx, detected_flag) = {
        let mut guard = state
            .audio
            .lock()
            .map_err(|_| UserError::busy())?;
        let mgr = guard.get_or_insert_with(AudioCaptureManager::new);
        let rx = mgr.start_test(&device_id, is_input)?;
        let detected = Arc::clone(&mgr.test_audio_detected);
        (rx, detected)
    };

    // Spawn a tokio task that reads audio chunks from the test stream
    // and emits audio_level events to the frontend for the level meter.
    let app_clone = app.clone();
    tokio::spawn(async move {
        while let Some(chunk) = rx.recv().await {
            let rms = calculate_rms(&chunk.pcm_data);
            let peak = calculate_peak(&chunk.pcm_data);

            // Mark audio as detected if we get any meaningful signal
            if rms > 100.0 {
                detected_flag.store(true, Ordering::SeqCst);
            }

            let level = AudioLevel {
                source: if is_input {
                    AudioSource::Mic
                } else {
                    AudioSource::System
                },
                level: (rms / 3000.0).min(1.0),
                peak,
            };
            let _ = app_clone.emit("audio_level", &level);
        }
        log::info!("Audio test processing task exiting");
    });

    Ok(())
}

/// Stop an active audio test and return whether audio was detected.
#[command]
pub async fn stop_audio_test(app: AppHandle) -> Result<bool, UserError> {
    let state = app.state::<AppState>();
    let mut guard = state
        .audio
        .lock()
        .map_err(|_| UserError::busy())?;

    match guard.as_mut() {
        Some(mgr) => Ok(mgr.stop_test()),
        None => Ok(false),
    }
}

/// Test whether a specific audio device can be opened (legacy quick check).
#[command]
pub async fn test_audio_device(device_id: String) -> Result<bool, UserError> {
    device_manager::test_device(&device_id).map_err(|e| UserError::because("audio.devicesFailed", e))
}

/// Enable or disable audio recording to file.
#[command]
pub async fn set_recording_enabled(app: AppHandle, enabled: bool) -> Result<(), UserError> {
    let state = app.state::<AppState>();
    let mut guard = state
        .audio
        .lock()
        .map_err(|_| UserError::busy())?;

    match guard.as_mut() {
        Some(mgr) => {
            mgr.set_recording_enabled(enabled);
            Ok(())
        }
        None => {
            log::info!(
                "Recording {} (will take effect when capture starts)",
                if enabled { "enabled" } else { "disabled" }
            );
            Ok(())
        }
    }
}

/// Peak level entry returned by get_audio_peak_levels.
#[derive(serde::Serialize, Clone)]
pub struct DevicePeakLevel {
    pub device_id: String,
    pub level: f32,
}

/// Return the current peak audio level (0.0–1.0) for every active audio
/// endpoint simultaneously, without opening any capture streams.
///
/// Uses Win32 IAudioMeterInformation — the same mechanism Windows uses in
/// Sound Control Panel. Works for both input (mic) and output (speaker/loopback)
/// devices. All devices are read in one synchronous pass (~1–3 ms).
#[command]
pub async fn get_audio_peak_levels() -> Result<Vec<DevicePeakLevel>, UserError> {
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(get_all_peak_levels_win)
            .await
            .map_err(UserError::internal)?
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(vec![])
    }
}

#[cfg(target_os = "windows")]
fn get_all_peak_levels_win() -> Result<Vec<DevicePeakLevel>, UserError> {
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        // S_FALSE (0x1) means already initialized on this thread — that's fine
        if hr.is_err() && hr.0 != 1 {
            return Err(UserError::internal(format!("COM init failed: {:?}", hr)));
        }
        let results = read_all_peaks_raw();
        CoUninitialize();
        Ok(results)
    }
}

/// Read peak levels for all active audio endpoints.
/// Caller must have already called CoInitializeEx on this thread.
#[cfg(target_os = "windows")]
fn read_all_peaks_raw() -> Vec<DevicePeakLevel> {
    use windows::Win32::Media::Audio::{
        Endpoints::IAudioMeterInformation,
        IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
    unsafe {
        let enumerator: IMMDeviceEnumerator =
            match CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) {
                Ok(e) => e,
                Err(_) => return vec![],
            };
        // EDataFlow::eAll = 2 — enumerate both render and capture endpoints
        let e_all = windows::Win32::Media::Audio::EDataFlow(2);
        let collection = match enumerator.EnumAudioEndpoints(e_all, DEVICE_STATE_ACTIVE) {
            Ok(c) => c,
            Err(_) => return vec![],
        };
        let count = collection.GetCount().unwrap_or(0);
        let mut results = Vec::with_capacity(count as usize);
        for i in 0..count {
            let device = match collection.Item(i) {
                Ok(d) => d,
                Err(_) => continue,
            };
            // Use the friendly name as device_id so it matches cpal's name-based IDs
            // used by the frontend device list (device_manager::enumerate_devices).
            let name = match get_device_friendly_name(&device) {
                Some(n) => n,
                None => continue,
            };
            let meter: IAudioMeterInformation = match device.Activate(CLSCTX_ALL, None) {
                Ok(m) => m,
                Err(_) => continue,
            };
            let peak = meter.GetPeakValue().unwrap_or(0.0);
            results.push(DevicePeakLevel { device_id: name, level: peak });
        }
        results
    }
}

/// Extract the friendly name from a Windows audio endpoint device,
/// matching the format that cpal uses for device names.
#[cfg(target_os = "windows")]
fn get_device_friendly_name(device: &windows::Win32::Media::Audio::IMMDevice) -> Option<String> {
    use windows::Win32::Foundation::PROPERTYKEY;
    use windows::core::GUID;
    unsafe {
        // PKEY_Device_FriendlyName = {a45c254e-df1c-4efd-8020-67d146a850e0}, 14
        let pkey = PROPERTYKEY {
            fmtid: GUID::from_values(
                0xa45c254e,
                0xdf1c,
                0x4efd,
                [0x80, 0x20, 0x67, 0xd1, 0x46, 0xa8, 0x50, 0xe0],
            ),
            pid: 14,
        };
        let store = device.OpenPropertyStore(windows::Win32::System::Com::STGM(0)).ok()?;
        let prop = store.GetValue(&pkey).ok()?;
        let s = format!("{}", prop);
        if s.is_empty() || s == "VT_EMPTY" {
            return None;
        }
        Some(s)
    }
}

/// Holds a WASAPI capture client opened on an input endpoint.
/// Keeping this alive activates the audio engine's peak metering for the device.
/// Without an active capture client, IAudioMeterInformation returns 0 for input devices.
#[cfg(target_os = "windows")]
struct InputPeakActivator {
    client: windows::Win32::Media::Audio::IAudioClient,
    capture: windows::Win32::Media::Audio::IAudioCaptureClient,
}

#[cfg(target_os = "windows")]
impl InputPeakActivator {
    /// Drain any accumulated capture buffers so they don't overflow.
    unsafe fn drain(&self) {
        loop {
            let size = self.capture.GetNextPacketSize().unwrap_or(0);
            if size == 0 {
                break;
            }
            let mut buf = std::ptr::null_mut();
            let mut frames = 0u32;
            let mut flags = 0u32;
            if self.capture
                .GetBuffer(&mut buf, &mut frames, &mut flags, None, None)
                .is_ok()
            {
                let _ = self.capture.ReleaseBuffer(frames);
            } else {
                break;
            }
        }
    }
}

/// Open shared-mode WASAPI capture streams on all active input endpoints.
/// This activates the audio engine's peak metering for capture devices.
#[cfg(target_os = "windows")]
fn activate_input_peak_meters() -> Vec<InputPeakActivator> {
    use windows::Win32::Media::Audio::*;
    use windows::Win32::System::Com::*;

    let mut activators = Vec::new();
    unsafe {
        let enumerator: IMMDeviceEnumerator =
            match CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) {
                Ok(e) => e,
                Err(_) => return vec![],
            };

        // eCapture = 1 — only input endpoints
        let collection = match enumerator.EnumAudioEndpoints(EDataFlow(1), DEVICE_STATE_ACTIVE) {
            Ok(c) => c,
            Err(_) => return vec![],
        };

        let count = collection.GetCount().unwrap_or(0);
        for i in 0..count {
            let device = match collection.Item(i) {
                Ok(d) => d,
                Err(_) => continue,
            };
            let client: IAudioClient = match device.Activate(CLSCTX_ALL, None) {
                Ok(c) => c,
                Err(_) => continue,
            };
            let format_ptr = match client.GetMixFormat() {
                Ok(f) => f,
                Err(_) => continue,
            };

            // Initialize shared-mode with 200ms buffer
            let init_ok = client
                .Initialize(
                    AUDCLNT_SHAREMODE_SHARED,
                    0,
                    2_000_000, // 200ms in 100-nanosecond units
                    0,
                    format_ptr,
                    None,
                )
                .is_ok();
            CoTaskMemFree(Some(format_ptr as *const _));
            if !init_ok {
                continue;
            }

            let capture: IAudioCaptureClient = match client.GetService() {
                Ok(c) => c,
                Err(_) => continue,
            };
            if client.Start().is_err() {
                continue;
            }
            activators.push(InputPeakActivator { client, capture });
        }
    }
    log::info!(
        "Device monitor: activated peak metering on {} input endpoints",
        activators.len()
    );
    activators
}

/// Dedicated monitor thread: initializes COM once, reads all peak levels at ~60 fps,
/// and emits a `device_levels` Tauri event after each read.
/// Opens capture streams on input devices to activate their peak meters.
/// Exits once `run` has moved past `mine` (a stop, or a newer start).
#[cfg(target_os = "windows")]
fn run_device_monitor_loop(app: tauri::AppHandle, run: Arc<std::sync::atomic::AtomicU64>, mine: u64) {
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        if hr.is_err() && hr.0 != 1 {
            return;
        }

        // Open capture streams on input devices to enable peak metering
        let input_activators = activate_input_peak_meters();

        // One app's level: each audio session's own meter, summed per executable. About 20 times a
        // second is smooth enough for a bar and keeps the process list lookups cheap.
        let mut session_meters = crate::audio::session_meters::SessionMeters::new();
        let mut procs: Vec<crate::audio::per_app::ProcInfo> = Vec::new();
        let mut procs_at: Option<std::time::Instant> = None;
        let own_pid = std::process::id();
        let mut tick: u32 = 0;

        while monitor_run_is_current(&run, mine) {
            // Drain capture buffers to prevent overflow
            for a in &input_activators {
                a.drain();
            }

            let levels = read_all_peaks_raw();
            if !levels.is_empty() {
                let _ = app.emit("device_levels", &levels);
            }
            tick = tick.wrapping_add(1);
            if tick.is_multiple_of(3) {
                let readings = session_meters.read();
                // A pid we have not met means a new process: look at the list again, at most twice a second.
                let unknown = readings.iter().any(|(pid, _)| !procs.iter().any(|p| p.pid == *pid));
                let stale = procs_at.is_none_or(|t| t.elapsed() >= std::time::Duration::from_secs(2));
                if stale || (unknown && procs_at.is_none_or(|t| t.elapsed() >= std::time::Duration::from_millis(500))) {
                    procs = crate::audio::process_loopback::list_processes();
                    procs_at = Some(std::time::Instant::now());
                }
                // Emitted every time, an empty list too: the meters drop to 0 when the last session ends.
                let peaks = crate::audio::per_app::app_peaks(&readings, &procs, own_pid);
                let _ = app.emit("app_levels", &peaks);
            }
            std::thread::sleep(std::time::Duration::from_millis(16));
        }

        // Clean up capture streams
        for a in &input_activators {
            let _ = a.client.Stop();
        }

        // Release every COM object before this thread leaves COM: dropping one after CoUninitialize
        // is a use after the apartment is gone.
        drop(session_meters);
        drop(input_activators);

        CoUninitialize();
    }
}

/// Start the Live Monitor background thread.
/// Takes a new run number, which ends any earlier monitor thread; nothing is awaited between
/// taking it and starting the thread, so a stop that comes in meanwhile always wins.
#[command]
pub async fn start_device_monitor(app: tauri::AppHandle) -> Result<(), UserError> {
    #[cfg(target_os = "windows")]
    {
        let state = app.state::<crate::state::AppState>();
        let run = Arc::clone(&state.device_monitor_run);
        let mine = next_monitor_run(&run);
        let app_clone = app.clone();
        std::thread::spawn(move || run_device_monitor_loop(app_clone, run, mine));
    }
    #[cfg(not(target_os = "windows"))]
    let _ = app;
    Ok(())
}

/// Stop the Live Monitor background thread.
#[command]
pub async fn stop_device_monitor(app: tauri::AppHandle) -> Result<(), UserError> {
    let state = app.state::<crate::state::AppState>();
    next_monitor_run(&state.device_monitor_run);
    Ok(())
}

/// Move the Live Monitor on to a new run and return its number. A thread started for an
/// earlier number stops at its next check.
fn next_monitor_run(run: &std::sync::atomic::AtomicU64) -> u64 {
    run.fetch_add(1, Ordering::SeqCst) + 1
}

/// Whether the monitor thread of run `mine` should keep going.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn monitor_run_is_current(run: &std::sync::atomic::AtomicU64, mine: u64) -> bool {
    run.load(Ordering::SeqCst) == mine
}

/// Enumerate active audio sessions (per-app audio awareness).
/// Returns JSON array of AudioSessionInfo.
#[command]
pub async fn get_audio_sessions() -> Result<String, UserError> {
    let sessions = session_monitor::enumerate_audio_sessions().map_err(|e| UserError::because("audio.sessionsFailed", e))?;
    serde_json::to_string(&sessions).map_err(UserError::internal)
}

/// Whether a party's STT needs the OS default mic switched to its device (IPolicyConfig).
/// Web Speech and Windows Speech only hear the default recording device; every
/// other provider reads NexQ's own capture of the chosen device. A party whose
/// STT is skipped needs no switch.
fn needs_default_mic_override(config: &crate::audio::PartyAudioConfig, stt_skipped: bool) -> bool {
    let provider = config.stt_provider.as_str();
    !stt_skipped
        && (provider == "web_speech" || provider == "windows_native")
        && config.is_input_device
        && config.device_id != "default"
}

/// How often the audio loop re-checks the mute flags when no audio arrives (200 ms).
const MUTE_CHECK_INTERVAL: std::time::Duration = std::time::Duration::from_millis(200);
/// How often the recording mixer is ticked while no audio arrives.
const MIXER_TICK_INTERVAL: std::time::Duration = std::time::Duration::from_millis(100);

/// Where a capture side's reconnect statuses go: the log, the debug panel and
/// the `audio_capture_status` event (the toast decides what to show).
fn capture_status_sink(app: &AppHandle) -> StatusSink {
    let app = app.clone();
    Arc::new(move |status: CaptureStatus| {
        let line = format!(
            "{:?} capture {:?} on '{}'{}",
            status.side,
            status.state,
            status.device,
            if status.message.is_empty() { String::new() } else { format!(": {}", status.message) }
        );
        let level = match status.state {
            crate::audio::capture_supervisor::CaptureState::Lost => "warn",
            _ => "info",
        };
        crate::stt::emit_stt_debug(&app, level, "audio", &line);
        let _ = app.emit("audio_capture_status", &status);
    })
}

/// The stats line's xrun and rebuild counts for one side.
fn capture_counts(counters: &CaptureCounters) -> String {
    format!(", xruns: {}, rebuilds: {}", counters.xruns(), counters.rebuilds())
}

/// The `stt_connection_status` event of a side whose speech-to-text did not start. A reason NexQ
/// words itself (the provider's coded error) keeps its own code; any other goes inside
/// "Couldn't start speech-to-text: ...".
fn start_failed_event(provider: &str, party: &str, error: &(dyn std::error::Error + 'static)) -> serde_json::Value {
    crate::stt::status_json(provider, party, "error", &crate::stt::user_error_or(error, "stt.startFailed"))
}

/// Pass a party's mute flag on to its provider when it changed.
fn sync_mute(provider: &mut Option<Box<dyn STTProvider>>, applied: &mut bool, flag: &AtomicBool) {
    if crate::stt::provider::mute_changed(applied, flag.load(Ordering::Relaxed)) {
        if let Some(p) = provider.as_mut() {
            p.set_muted(*applied);
        }
    }
}

/// Start per-party audio capture with independent STT pipelines.
///
/// Each party (You / Them) independently selects:
///   - An audio device (mic or output/loopback)
///   - An STT provider (web_speech, windows_native, deepgram, etc.)
///
/// If STT = "web_speech", Rust skips STT for that party (frontend handles it).
/// `skip_you_stt` (in-person meetings, where the room mic is "Them") starts no
/// "You" provider at all, so a cloud provider isn't billed for a muted mic.
/// Audio is still captured for levels, recording, and (optionally) the other party's STT.
#[command]
pub async fn start_capture_per_party(
    app: AppHandle,
    you_config: String,
    them_config: String,
    skip_you_stt: Option<bool>,
) -> Result<(), UserError> {
    use crate::audio::PartyAudioConfig;

    let you: PartyAudioConfig =
        serde_json::from_str(&you_config).map_err(|e| UserError::internal(format!("Invalid you_config: {e}")))?;
    let them: PartyAudioConfig =
        serde_json::from_str(&them_config).map_err(|e| UserError::internal(format!("Invalid them_config: {e}")))?;
    let skip_you_stt = skip_you_stt.unwrap_or(false);

    let state = app.state::<AppState>();

    // Validate provider/model combinations before stopping an existing meeting,
    // switching the default microphone, or starting new audio capture.
    //
    // A side that can't detect the language goes without STT instead of
    // blocking a meeting that is just starting, and the user is told once
    // capture is up. While a capture runs (a swap), a refusal the side already
    // runs under is tolerated silently; a new one is returned as an error and
    // the running capture is left alone (see `resolve_sides`).
    let was_capturing = state
        .audio
        .lock()
        .map(|guard| guard.as_ref().is_some_and(|mgr| mgr.is_capturing()))
        .unwrap_or(false);
    if !was_capturing {
        // A previous stop can have closed the devices while its MAI transcript
        // task is still finishing. Do not replace that capture's resources.
        wait_for_capture_drain(&state, false).await?;
    }
    let you_result = if skip_you_stt {
        crate::stt::emit_stt_debug(&app, "info", "stt", "'You' STT skipped (in-person meeting)");
        Ok(None)
    } else {
        create_stt_provider_for_party(&you, &state, &app, "You").await
    };
    let them_role = if skip_you_stt { "Room" } else { "Them" };
    let them_result = create_stt_provider_for_party(&them, &state, &app, them_role).await;
    let running_refusals = state
        .auto_refusals
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    // Web Speech runs in the frontend, which stops it by itself when its language becomes Auto-detect.
    let frontend_stt = [
        !skip_you_stt && uses_frontend_stt(&you),
        uses_frontend_stt(&them),
    ];
    let (you_side, them_side) =
        resolve_sides(you_result, them_result, was_capturing, &running_refusals, frontend_stt)?;
    let you_refused = you_side.refusal.is_some();
    let them_refused = them_side.refusal.is_some();
    let sides_refusals = [
        you_side.refusal.as_ref().map(|e| e.message.clone()),
        them_side.refusal.as_ref().map(|e| e.message.clone()),
    ];
    let refusals = start_warnings(&[
        ("You", you_side.announce.then(|| you_side.refusal.clone()).flatten()),
        (them_role, them_side.announce.then(|| them_side.refusal.clone()).flatten()),
    ]);
    let you_stt = you_side.provider;
    let them_stt = them_side.provider;
    // Question detection reads each side's lines with the words of the language it is transcribed in.
    let shared_language = get_stt_language(&state);
    set_question_language(&state, "You", &question_output_language(&you, &shared_language));
    set_question_language(&state, "Them", &question_output_language(&them, &shared_language));

    // If already capturing, stop first (allows mid-meeting hot-swap).
    let mut stopped_existing_capture = false;
    {
        // Restore any previous IPolicyConfig override before hot-swap
        restore_default_device_if_overridden(&state, &app);

        let mut guard = state
            .audio
            .lock()
            .map_err(|_| UserError::busy())?;
        if let Some(ref mut mgr) = *guard {
            if mgr.is_capturing() {
                stopped_existing_capture = true;
                log::info!("start_capture_per_party: stopping existing capture for hot-swap");
                crate::stt::emit_stt_debug(&app, "info", "stt",
                    "Hot-swap: stopping existing audio capture + STT providers");
                mgr.stop_capture(true);
            }
        }
    }
    if stopped_existing_capture {
        // The old capture is already stopped. If its MAI transcripts don't
        // drain in time, drop the barrier and start the new capture anyway:
        // a late transcript is better than a meeting left with no audio.
        if let Err(e) = wait_for_capture_drain(&state, true).await {
            log::warn!("start_capture_per_party: {e}; restarting capture anyway");
            state.capture_drain.lock().await.retain(|d| !d.required);
        }
    }
    if stopped_existing_capture {
        // The old sides have stopped; the new capture starts with a clean slate.
        let _ = app.emit("audio_capture_stopped", ());
        // Give WASAPI time to release the previous stream before reopening the devices.
        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    }

    log::info!(
        "Starting per-party capture: You={{device='{}', input={}, stt={}, skipped={}}}, Them={{device='{}', input={}, stt={}}}",
        you.device_id,
        you.is_input_device,
        you.stt_provider,
        skip_you_stt,
        them.device_id,
        them.is_input_device,
        them.stt_provider
    );

    // Create the audio chunk channel
    let (tx, mut rx) = mpsc::channel::<crate::audio::AudioChunk>(256);

    // Use the existing AudioCaptureManager for the physical capture
    // Map "You" → mic device, "Them" → system device (backward compat with existing manager)
    let mic_device = if you.is_input_device {
        you.device_id.clone()
    } else {
        "default".to_string()
    };
    // Always use the user's selected device for "Them" — the AudioCaptureManager
    // will choose the right capture method (loopback vs input) based on system_is_input.
    let system_device = them.device_id.clone();
    let system_is_input = them.is_input_device;

    // ── IPolicyConfig: override system default mic BEFORE starting capture ──
    // Web Speech and Windows Speech always use the OS default recording device.
    // The override must happen before capture starts so that Web Speech API
    // picks up the correct device when recognition.start() is called.
    {
        let you_needs_override = needs_default_mic_override(&you, skip_you_stt || you_refused);
        let them_needs_override = needs_default_mic_override(&them, them_refused);
        log::info!(
            "IPolicyConfig check: You needs_override={} (provider='{}', stt_skipped={}), Them needs_override={} (provider='{}')",
            you_needs_override, you.stt_provider, skip_you_stt, them_needs_override, them.stt_provider
        );

        if you_needs_override || them_needs_override {
            // Pick the device that needs the override (prefer "You" if both need it)
            let target_device = if you_needs_override {
                &you.device_id
            } else {
                &them.device_id
            };

            crate::stt::emit_stt_debug(&app, "info", "audio",
                &format!("IPolicyConfig: overriding default capture → '{}'", target_device));

            match crate::audio::device_default::override_default_capture_device(target_device) {
                Ok(Some(original)) => {
                    // Store original so we can restore it on stop
                    if let Ok(mut guard) = state.original_default_device.lock() {
                        *guard = Some(original.clone());
                    }
                    // Also store the resolved target endpoint for ensure_ipolicy_override
                    match crate::audio::device_default::find_capture_endpoint_id_by_name(target_device) {
                        Ok(target_ep) => {
                            if let Ok(mut guard) = state.ipolicy_target_endpoint.lock() {
                                *guard = Some(target_ep.clone());
                            }
                            crate::stt::emit_stt_debug(&app, "info", "ipolicy",
                                &format!("IPolicyConfig: stored target endpoint '{}'", target_ep));
                        }
                        Err(e) => {
                            crate::stt::emit_stt_debug(&app, "warn", "ipolicy",
                                &format!("IPolicyConfig: could not resolve target endpoint: {}", e));
                        }
                    }
                    crate::stt::emit_stt_debug(&app, "info", "audio",
                        &format!("IPolicyConfig: saved original default '{}', override active", original));

                    // Verify the override took effect by reading back the current default
                    match crate::audio::device_default::get_default_capture_endpoint_id() {
                        Ok(current) => {
                            crate::stt::emit_stt_debug(&app, "info", "ipolicy",
                                &format!("Current default after override: '{}'", current));
                        }
                        Err(e) => {
                            crate::stt::emit_stt_debug(&app, "warn", "ipolicy",
                                &format!("Could not verify override: {}", e));
                        }
                    }
                }
                Ok(None) => {
                    // Target was already the default — no override applied
                    crate::stt::emit_stt_debug(&app, "info", "audio",
                        "IPolicyConfig: selected device is already the default — no override needed");
                    // Still store the target endpoint — it IS the current default
                    if let Ok(ep) = crate::audio::device_default::get_default_capture_endpoint_id() {
                        if let Ok(mut guard) = state.ipolicy_target_endpoint.lock() {
                            *guard = Some(ep);
                        }
                    }
                }
                Err(e) => {
                    crate::stt::emit_stt_debug(&app, "warn", "audio",
                        &format!("IPolicyConfig: override failed ({}). STT will use OS default mic.", e));
                }
            }
        } else {
            crate::stt::emit_stt_debug(&app, "info", "ipolicy",
                "IPolicyConfig: no override needed (neither party uses web_speech/windows_native with non-default input)");
        }

        // Emit IPolicyConfig status event for frontend synchronization
        let override_applied = you_needs_override || them_needs_override;
        let _ = app.emit("ipolicy_status", serde_json::json!({
            "applied": override_applied,
            "target_device": if you_needs_override { &you.device_id } else { &them.device_id },
        }));
    }

    {
        let mut guard = state
            .audio
            .lock()
            .map_err(|_| UserError::busy())?;
        let mgr = guard.get_or_insert_with(AudioCaptureManager::new);
        log::info!(
            "AudioCaptureManager::start_capture mic='{}', system='{}'",
            mic_device, system_device
        );
        crate::commands::them_source_commands::prepare_capture(&app, mgr);
        mgr.start_capture(&mic_device, &system_device, system_is_input, tx, capture_status_sink(&app))?;
        for warning in mgr.take_warnings() {
            let _ = app.emit("capture_warning", &warning);
        }
    }

    // Start STT streams
    // Each side's results arrive tagged with the generation of the provider that made
    // them (a side's provider can be swapped alone, see audio::side_swap).
    let (you_stt_tx, mut you_stt_rx) = mpsc::channel::<Tagged>(256);
    let (them_stt_tx, mut them_stt_rx) = mpsc::channel::<Tagged>(256);
    let you_signal = Arc::new(SwapSignal::default());
    let them_signal = Arc::new(SwapSignal::default());

    let mut you_stt_provider = you_stt;
    let mut them_stt_provider = them_stt;

    // A party that's already muted (hot-swap, in-person) starts muted, so a
    // provider that bills for an open stream doesn't connect until unmute.
    let you_muted_at_start = state.you_muted.load(Ordering::Relaxed);
    let them_muted_at_start = state.them_muted.load(Ordering::Relaxed);

    if let Some(ref mut provider) = you_stt_provider {
        crate::stt::emit_stt_debug(&app, "info", "stt",
            &format!("Starting 'You' STT ({})", you.stt_provider));
        provider.set_muted(you_muted_at_start);
        match provider.start_stream(you_signal.attach(&you_stt_tx)).await {
            Ok(()) => {
                log::info!("'You' party STT started ({})", you.stt_provider);
                crate::stt::emit_stt_debug(&app, "info", "stt",
                    &format!("'You' STT started: {}", you.stt_provider));
            }
            Err(e) => {
                log::warn!("Failed to start 'You' STT: {}", e);
                crate::stt::emit_stt_debug(&app, "error", "stt",
                    &format!("'You' STT failed to start: {}", e));
                let _ = app.emit("stt_connection_status", start_failed_event(&you.stt_provider, "You", e.as_ref()));
                you_stt_provider = None;
            }
        }
    }

    if let Some(ref mut provider) = them_stt_provider {
        crate::stt::emit_stt_debug(&app, "info", "stt",
            &format!("Starting 'Them' STT ({})", them.stt_provider));
        provider.set_muted(them_muted_at_start);
        match provider.start_stream(them_signal.attach(&them_stt_tx)).await {
            Ok(()) => {
                log::info!("'Them' party STT started ({})", them.stt_provider);
                crate::stt::emit_stt_debug(&app, "info", "stt",
                    &format!("'Them' STT started: {}", them.stt_provider));
            }
            Err(e) => {
                log::warn!("Failed to start 'Them' STT: {}", e);
                crate::stt::emit_stt_debug(&app, "error", "stt",
                    &format!("'Them' STT failed to start: {}", e));
                let _ = app.emit("stt_connection_status", start_failed_event(&them.stt_provider, "Them", e.as_ref()));
                them_stt_provider = None;
            }
        }
    }

    let mai_you_active =
        you_stt_provider.is_some() && you.stt_provider == crate::stt::azure_mai_streaming::ID;
    let mai_them_active =
        them_stt_provider.is_some() && them.stt_provider == crate::stt::azure_mai_streaming::ID;
    let drain_required = mai_you_active || mai_them_active;
    // SenseVoice too: its last words are transcribed after the stop.
    let slow_you = you_stt_provider.as_ref().is_some_and(|p| p.transcribes_after_stop());
    let slow_them = them_stt_provider.as_ref().is_some_and(|p| p.transcribes_after_stop());
    let (drain_tx, drain_rx) = if drain_required || slow_you || slow_them {
        let (sender, receiver) = tokio::sync::oneshot::channel();
        (Some(sender), Some(receiver))
    } else {
        (None, None)
    };

    // Unique session prefix to avoid segment ID collisions across mid-meeting restarts.
    // Each restart of start_capture_per_party gets a distinct prefix, so segment IDs
    // like "you_a3_1" won't collide with "you_b7_1" from a previous session.
    let session_prefix = format!("{:x}", std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() % 0xFFFF);

    // Emit transcript events from "You" STT (speaker = "User")
    // Uses SegmentAccumulator for cloud providers (Deepgram, Groq, etc.)
    // Skips accumulator for web_speech (browser handles segmentation)
    // and whisper_cpp (dual-pass engine manages its own line breaking).
    let mut mai_transcript_tasks = Vec::new();
    let mut slow_transcript_tasks = Vec::new();
    if you_stt_provider.is_some() {
        let stt_app = app.clone();
        let prefix = session_prefix.clone();
        let use_accumulator = you.stt_provider != "web_speech"
            && you.stt_provider != "whisper_cpp";
        let mut tally = TranscriptTally::new("You", &you.stt_provider);
        let you_signal_for_task = you_signal.clone();
        let pause_threshold = if use_accumulator {
            Some(app.state::<AppState>().pause_threshold_ms.clone())
        } else {
            None
        };
        let transcript_task = tokio::spawn(async move {
            if let Some(pause_threshold) = pause_threshold {
                // Accumulator path: merge same-speaker segments
                use std::sync::atomic::Ordering;
                let threshold = pause_threshold.load(Ordering::Relaxed);
                let mut accumulator =
                    crate::stt::segment_accumulator::SegmentAccumulator::new(threshold);

                side_swap::pump_accumulated(
                    &mut you_stt_rx,
                    &you_signal_for_task,
                    &mut accumulator,
                    &pause_threshold,
                    |result| {
                        if !result.is_interim_clear() {
                            tally.record(result.is_final);
                        }
                    },
                    |output| {
                        let event_name = if output.is_final {
                            "transcript_final"
                        } else {
                            "transcript_update"
                        };
                        let seg_id = format!("you_{}_{}", prefix, output.id);
                        let payload = serde_json::json!({
                            "segment": accumulator_segment_json(&seg_id, "User", &output)
                        });
                        let _ = stt_app.emit(event_name, &payload);
                    },
                )
                .await;

                // Flush remaining accumulated segment on meeting end
                if let Some(output) = accumulator.flush() {
                    let seg_id = format!("you_{}_{}", prefix, output.id);
                    let payload = serde_json::json!({
                        "segment": accumulator_segment_json(&seg_id, "User", &output)
                    });
                    let _ = stt_app.emit("transcript_final", &payload);
                }
            } else {
                // Direct path: web_speech / whisper_cpp handle their own segmentation
                let mut counter = 0u64;
                side_swap::pump_direct(
                    &mut you_stt_rx,
                    &you_signal_for_task,
                    |result| tally.record(result.is_final),
                    |generation, result| {
                        // A swapped provider's ids carry its generation, so they can't reuse the old one's.
                        let prefix = side_swap::generation_prefix(&prefix, generation);
                        let seg_id = if let Some(ref custom_id) = result.segment_id {
                            format!("you_{}_{}", prefix, custom_id)
                        } else {
                            if result.is_final {
                                counter += 1;
                            }
                            if result.is_final {
                                format!("you_{}_{}", prefix, counter)
                            } else {
                                format!("you_{}_{}", prefix, counter + 1)
                            }
                        };
                        let event_name = if result.is_final {
                            "transcript_final"
                        } else {
                            "transcript_update"
                        };
                        let payload = serde_json::json!({
                            "segment": result_segment_json(&seg_id, "User", &result)
                        });
                        let _ = stt_app.emit(event_name, &payload);
                    },
                )
                .await;
            }
        });
        if mai_you_active {
            mai_transcript_tasks.push(transcript_task);
        } else if slow_you {
            slow_transcript_tasks.push(transcript_task);
        }
    }

    // "Tell speakers apart on this PC": a worker beside the meeting that names
    // who is talking on the remote side (or the room, in person).
    let local_diarizer = if them_stt_provider.is_some() {
        let dg = get_deepgram_config(&app.state::<AppState>());
        let engine_names = them.stt_provider == "deepgram" && dg.diarize && !crate::stt::deepgram_flux::is_flux_model(&dg.model);
        crate::diarize::session::start_for_meeting(&app, skip_you_stt, engine_names)
    } else {
        None
    };
    // The microphone of an online meeting teaches speaker memory the user's own voice (collects voiceprints only).
    let you_diarizer = if !skip_you_stt && you_stt_provider.is_some() { crate::diarize::session::start_you_for_meeting(&app) } else { None };
    let them_engine_is_local = crate::jobs::store::is_local_live_engine(Some(them.stt_provider.as_str()));
    // A worker that only collects voiceprints (Deepgram names the lines) gets no
    // labeler: it still hears the audio below, but never touches a line.
    let line_labeler = local_diarizer.clone().filter(|d| !d.is_embed_only()).map(|d| {
        Arc::new(crate::diarize::live::LineLabeler::new(d, skip_you_stt).for_local_engine(them_engine_is_local))
    });

    // Emit transcript events from "Them" STT (speaker = "Them")
    // Uses SegmentAccumulator to merge consecutive same-speaker segments
    // within the configurable pause threshold, producing longer lines.
    if them_stt_provider.is_some() {
        let stt_app = app.clone();
        let prefix = session_prefix.clone();
        let intel_arc = app.state::<AppState>().intelligence.clone();
        let pause_threshold = app.state::<AppState>().pause_threshold_ms.clone();
        let mut tally = TranscriptTally::new("Them", &them.stt_provider);
        let them_signal_for_task = them_signal.clone();
        let line_labeler_for_task = line_labeler.clone();
        // With Deepgram naming the lines, the live matcher learns each final line's tag.
        let tagged_lines_for_task = local_diarizer.clone().filter(|d| d.is_embed_only());
        let transcript_task = tokio::spawn(async move {
            use std::sync::atomic::Ordering;
            let threshold = pause_threshold.load(Ordering::Relaxed);
            let mut accumulator =
                crate::stt::segment_accumulator::SegmentAccumulator::new(threshold);
            // Lines the live notes have: a correction is no new line, a late one is.
            let mut noted = std::collections::HashSet::new();

            side_swap::pump_accumulated_labelled(
                &mut them_stt_rx,
                &them_signal_for_task,
                &mut accumulator,
                &pause_threshold,
                line_labeler_for_task.as_deref(),
                |result| {
                    if let (Some(diarizer), true, Some(tag)) = (tagged_lines_for_task.as_ref(), result.is_final, result.speaker_tag.as_deref()) {
                        let (start, end) = crate::diarize::live::line_window(result);
                        diarizer.note_line(tag, start, end);
                    }
                    if !result.is_interim_clear() {
                        tally.record(result.is_final);
                        // On Auto-detect the engine says what it heard; question detection reads with that language.
                        if let (Some(language), Some(intel)) = (result.language.as_deref(), intel_arc.as_ref()) {
                            if let Ok(mut engine) = intel.lock() {
                                engine.note_reported_language("Them", language);
                            }
                        }
                    }
                },
                |output| {
                    let event_name = if output.is_final {
                        "transcript_final"
                    } else {
                        "transcript_update"
                    };
                    // Namespace IDs to avoid collision with "You" accumulator
                    let seg_id = format!("them_{}_{}", prefix, output.id);
                    let seg = accumulator_segment_json(&seg_id, "Them", &output);
                    let payload = serde_json::json!({ "segment": seg });
                    let _ = stt_app.emit(event_name, &payload);

                    // A new line from Them replaces the old detected question.
                    let is_interim_clear = !output.is_final && output.text.is_empty();
                    if !is_interim_clear && !matches!(output.turn, Some(crate::stt::provider::TurnSignal::Replacement | crate::stt::provider::TurnSignal::Removed)) {
                        if let Some(ref intel) = intel_arc {
                            if let Ok(mut engine) = intel.lock() {
                                engine.note_them_line(&seg_id, output.question_context.as_deref().unwrap_or(&output.text), output.is_final);
                            }
                        }
                    }

                    // Push final segments to the intelligence engine
                    if output.is_final && !is_interim_clear {
                        if let Some(ref intel) = intel_arc {
                            if let Ok(mut engine) = intel.lock() {
                                engine.push_accumulated_transcript(&output, "Them", &seg_id);
                            }
                        }
                        if let Some(rt) = crate::live_runtime::global().filter(|_| !output.context_only && output.turn != Some(crate::stt::provider::TurnSignal::Removed) && (noted.insert(output.id.clone()) || output.turn != Some(crate::stt::provider::TurnSignal::Replacement))) {
                            rt.feed_current("Them", &output.text, output.timestamp_ms);
                        }
                    }
                },
            )
            .await;

            // Flush remaining accumulated segment on meeting end
            if let Some(output) = accumulator.flush() {
                let seg_id = format!("them_{}_{}", prefix, output.id);
                let seg = accumulator_segment_json(&seg_id, "Them", &output);
                let payload = serde_json::json!({ "segment": seg });
                let _ = stt_app.emit("transcript_final", &payload);

                if let Some(ref intel) = intel_arc {
                    if let Ok(mut engine) = intel.lock() {
                        engine.push_transcript(
                            output.text.clone(),
                            "Them".to_string(),
                            output.timestamp_ms,
                            true,
                        );
                    }
                }
                if let Some(rt) = crate::live_runtime::global() {
                    rt.feed_current("Them", &output.text, output.timestamp_ms);
                }
            }
        });
        if mai_them_active {
            mai_transcript_tasks.push(transcript_task);
        } else if slow_them {
            slow_transcript_tasks.push(transcript_task);
        }
    }

    // Grab the recorder handle for WAV recording (with mic/system mixing), and
    // each side's xrun/rebuild counts for the stats line.
    let (recorder, (you_counters, them_counters)) = {
        let guard = state.audio.lock().map_err(|_| UserError::busy())?;
        let mgr = guard.as_ref().ok_or_else(UserError::not_ready)?;
        (mgr.get_recorder(), mgr.capture_counters())
    };

    // Grab mute flags so the audio loop can check them lock-free
    let you_muted_flag = state.you_muted.clone();
    let them_muted_flag = state.them_muted.clone();

    // Echo cancellation: what "Them" plays on the speakers is the reference
    // for the mic. Only for an output: an input "Them" (a second mic, the
    // same mic, a room mic) also carries the user's own voice.
    let echo_flag = state.echo_cancellation.clone();
    let echo_reference = !system_is_input;
    if echo_reference {
        log::info!(
            "Echo cancellation available: the output is the mic's reference (currently {})",
            if echo_flag.load(Ordering::Relaxed) { "on" } else { "off" }
        );
    }

    // A language change for one side reaches the loop here (set_party_language).
    let (swap_tx, mut swap_rx) =
        mpsc::unbounded_channel::<SideSwapMsg<Box<dyn STTProvider>>>();
    if let Ok(mut slot) = state.side_swap.lock() {
        *slot = Some(swap_tx);
    }
    // The loop keeps each side's result channel for the provider swapped in.
    let you_stt_tx = Some(you_stt_tx);
    let them_stt_tx = Some(them_stt_tx);

    // Audio processing task: levels + recording + STT feed per party
    let app_handle = app.clone();
    let loop_diarizer = local_diarizer.clone();
    let loop_you_diarizer = you_diarizer.clone();
    tokio::spawn(async move {
        // Separate VAD instances per audio source — sharing one VAD across
        // interleaved mic + system chunks corrupts smoothed_energy state.
        let mut mic_vad = VoiceActivityDetector::new();
        let mut sys_vad = VoiceActivityDetector::new();
        let mut mic_emit_ctr: u32 = 0;
        let mut sys_emit_ctr: u32 = 0;
        let mut mic_chunk_count: u64 = 0;
        let mut system_chunk_count: u64 = 0;
        // Debug log only: where a span of "Them" sound reaches the speech engine's feed.
        let mut feed_onset = crate::audio::per_app::OnsetTrace::new();

        // Time-based stats — emit only every 120s to reduce dev log noise
        let mut last_mic_stats = std::time::Instant::now();
        let mut last_sys_stats = std::time::Instant::now();
        let stats_interval = std::time::Duration::from_secs(120);

        // Mixer for proper two-source recording: places mic and system on the
        // wall clock so a stalled side cannot shift the other.
        let mut recording_mixer = RecordingMixer::new();
        // Capture times of the mic audio as it passes the echo stage, which
        // holds some back: the recording places each sample by when it was
        // captured, not by when the stage let it go.
        let mut mic_times = CaptureTimes::new();
        let mut mic_pieces: Vec<(usize, u64)> = Vec::new();

        // Track feed_audio errors per provider (emit once, not every chunk)
        let mut you_feed_error_emitted = false;
        let mut them_feed_error_emitted = false;

        let mut echo = crate::audio::echo_cancel::MicEchoFilter::new();

        // Mute state last passed to each provider. Checked on every chunk and on
        // a timer: Windows loopback sends no chunks while nothing plays, and a
        // mute then must still reach the provider.
        let mut you_muted_applied = you_muted_at_start;
        let mut them_muted_applied = them_muted_at_start;
        let mut mute_check = tokio::time::interval(MUTE_CHECK_INTERVAL);
        mute_check.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);

        loop {
            // Audio first: the timer only runs once the queue is empty, so a
            // backlog is never mistaken for silence by the recording mixer.
            let mut chunk = tokio::select! {
                biased;
                received = rx.recv() => match received {
                    Some(chunk) => chunk,
                    None => break,
                },
                _ = mute_check.tick() => {
                    sync_mute(&mut you_stt_provider, &mut you_muted_applied, &you_muted_flag);
                    sync_mute(&mut them_stt_provider, &mut them_muted_applied, &them_muted_flag);
                    // Time passes while no audio arrives: the recording pads
                    // a side that went quiet as it happens.
                    if let Some(ref rec) = recorder {
                        recording_mixer.tick(wall_clock_ms(), &mut |b| rec.write_samples(b));
                    }
                    continue;
                }
                // One side's provider is being swapped for a new language; the other side,
                // the audio and the recording carry on.
                Some(msg) = swap_rx.recv() => {
                    match msg {
                        SideSwapMsg::Take { side: Side::You, reply } => side_swap::handle_take(
                            &mut you_stt_provider, you_stt_tx.as_ref(), &you_signal, reply),
                        SideSwapMsg::Take { side: Side::Them, reply } => side_swap::handle_take(
                            &mut them_stt_provider, them_stt_tx.as_ref(), &them_signal, reply),
                        SideSwapMsg::Put { side: Side::You, provider, muted } => side_swap::handle_put(
                            &mut you_stt_provider, &mut you_muted_applied, provider, muted),
                        SideSwapMsg::Put { side: Side::Them, provider, muted } => side_swap::handle_put(
                            &mut them_stt_provider, &mut them_muted_applied, provider, muted),
                    }
                    continue;
                }
            };
            sync_mute(&mut you_stt_provider, &mut you_muted_applied, &you_muted_flag);
            sync_mute(&mut them_stt_provider, &mut them_muted_applied, &them_muted_flag);

            // Echo cancellation comes first: levels, recording and STT all
            // get the cleaned mic.
            let cancel_echo = echo_reference && echo_flag.load(Ordering::Relaxed);
            match chunk.source {
                // The full loopback while "Them" is one app's audio: the echo
                // canceller's reference and nothing else (see audio::per_app).
                AudioSource::SystemReference => {
                    echo.reference(cancel_echo, &chunk.pcm_data);
                    continue;
                }
                AudioSource::System => echo.reference(cancel_echo, &chunk.pcm_data),
                AudioSource::Mic => {
                    mic_times.input(chunk.pcm_data.len(), chunk.timestamp_ms);
                    chunk.pcm_data = echo.mic(cancel_echo, std::mem::take(&mut chunk.pcm_data));
                    mic_pieces = mic_times.output(chunk.pcm_data.len());
                    if chunk.pcm_data.is_empty() {
                        continue; // held back until the reference catches up
                    }
                }
                AudioSource::Room => {}
            }

            // Apply VAD from the correct per-source instance
            let vad_result = match chunk.source {
                AudioSource::Mic | AudioSource::Room => mic_vad.process_chunk(&chunk.pcm_data),
                AudioSource::System | AudioSource::SystemReference => sys_vad.process_chunk(&chunk.pcm_data),
            };
            chunk.is_speech = vad_result.is_speech;
            // The user's voice is learned only from the time the other side is silent: without echo
            // cancellation the microphone also carries the call.
            if let (Some(diarizer), true, AudioSource::System) = (loop_you_diarizer.as_ref(), chunk.is_speech, &chunk.source) {
                let start = chunk.timestamp_ms.saturating_sub(chunk.pcm_data.len() as u64 / 16);
                diarizer.note_other_speech(start, chunk.timestamp_ms);
            }

            // Track chunk counts for diagnostics (time-based stats)
            match chunk.source {
                AudioSource::Mic | AudioSource::Room => {
                    mic_chunk_count += 1;
                    if mic_chunk_count == 1 {
                        let label = if chunk.source == AudioSource::Room { "room" } else { "mic" };
                        log::info!("First {} audio chunk received", label);
                        crate::stt::emit_stt_debug(&app_handle, "info", "audio",
                            &format!("First {} chunk received — audio pipeline active", label));
                    }
                    if last_mic_stats.elapsed() >= stats_interval {
                        let rms = calculate_rms(&chunk.pcm_data);
                        let label = if chunk.source == AudioSource::Room { "Room" } else { "Mic" };
                        let echo_queue = match (chunk.source == AudioSource::Mic, echo.queue_stats()) {
                            (true, Some((refills, trims))) => {
                                format!(", echo queue: {} refills, {} trims", refills, trims)
                            }
                            _ => String::new(),
                        };
                        crate::stt::emit_stt_debug_ex(&app_handle, "info", "audio",
                            &format!(
                                "{}: {} chunks, speech={}, rms={:.0}{}{}",
                                label, mic_chunk_count, chunk.is_speech, rms, echo_queue, capture_counts(&you_counters)
                            ),
                            Some("audio_mic_stats"));
                        last_mic_stats = std::time::Instant::now();
                    }
                }
                AudioSource::System | AudioSource::SystemReference => {
                    system_chunk_count += 1;
                    if system_chunk_count == 1 {
                        log::info!("First system audio chunk received — 'Them' capture is active");
                        crate::stt::emit_stt_debug(&app_handle, "info", "audio",
                            "First system chunk received — system audio capture active");
                    }
                    if last_sys_stats.elapsed() >= stats_interval {
                        let rms = calculate_rms(&chunk.pcm_data);
                        crate::stt::emit_stt_debug_ex(&app_handle, "info", "audio",
                            &format!(
                                "System: {} chunks, speech={}, rms={:.0}{}",
                                system_chunk_count, chunk.is_speech, rms, capture_counts(&them_counters)
                            ),
                            Some("audio_sys_stats"));
                        last_sys_stats = std::time::Instant::now();
                    }
                }
            }

            // Emit audio levels — separate counters per source for independent update rates
            let should_emit = match chunk.source {
                AudioSource::Mic | AudioSource::Room => {
                    mic_emit_ctr += 1;
                    mic_emit_ctr.is_multiple_of(3)
                }
                AudioSource::System | AudioSource::SystemReference => {
                    sys_emit_ctr += 1;
                    sys_emit_ctr.is_multiple_of(3)
                }
            };
            if should_emit {
                let rms = calculate_rms(&chunk.pcm_data);
                let peak = calculate_peak(&chunk.pcm_data);
                let level = AudioLevel {
                    source: chunk.source.clone(),
                    level: (rms / 3000.0).min(1.0),
                    peak,
                };
                let _ = app_handle.emit("audio_level", &level);
            }

            // Recording with mic/system mixing
            if let Some(ref rec) = recorder {
                // Placed by when it was captured, not when it was dequeued.
                let sink = &mut |b: &[i16]| rec.write_samples(b);
                match chunk.source {
                    AudioSource::Mic => {
                        let mut off = 0;
                        for &(n, end_ms) in &mic_pieces {
                            recording_mixer.push(
                                MixSide::Mic,
                                &chunk.pcm_data[off..off + n],
                                end_ms,
                                sink,
                            );
                            off += n;
                        }
                    }
                    AudioSource::System | AudioSource::SystemReference => recording_mixer.push(
                        MixSide::System,
                        &chunk.pcm_data,
                        chunk.timestamp_ms,
                        sink,
                    ),
                    AudioSource::Room => rec.write_mono_left(&chunk.pcm_data),
                }
            }

            // Route to the correct party's STT provider (surface errors once).
            // Mute gate: when a party is muted, skip feed_audio entirely —
            // audio levels + recording still flow, only STT is silenced.
            match chunk.source {
                AudioSource::Mic => {
                    if !you_muted_flag.load(Ordering::Relaxed) {
                        if let Some(ref diarizer) = loop_you_diarizer {
                            // Each piece by when it was captured: the echo stage holds some audio back.
                            let mut off = 0;
                            for &(n, end_ms) in &mic_pieces {
                                diarizer.feed(&chunk.pcm_data[off..off + n], end_ms);
                                off += n;
                            }
                        }
                        if let Some(ref mut provider) = you_stt_provider {
                            if let Err(e) = provider.feed_audio(chunk).await {
                                if !you_feed_error_emitted {
                                    crate::stt::emit_stt_debug(&app_handle, "error", "stt",
                                        &format!("'You' feed_audio error: {}", e));
                                    you_feed_error_emitted = true;
                                }
                            }
                        }
                    }
                }
                AudioSource::System | AudioSource::SystemReference => {
                    if !them_muted_flag.load(Ordering::Relaxed) {
                        if log::log_enabled!(log::Level::Debug) && feed_onset.is_onset(&chunk.pcm_data) {
                            let now_ms = std::time::SystemTime::now()
                                .duration_since(std::time::UNIX_EPOCH)
                                .map(|d| d.as_millis() as u64)
                                .unwrap_or(0);
                            log::debug!(
                                "Them feed: sound starts; captured at {} ms epoch, fed at {} ms ({} ms in the queue)",
                                chunk.timestamp_ms,
                                now_ms,
                                now_ms.saturating_sub(chunk.timestamp_ms)
                            );
                        }
                        if let Some(ref diarizer) = loop_diarizer {
                            diarizer.feed(&chunk.pcm_data, chunk.timestamp_ms);
                        }
                        if let Some(ref mut provider) = them_stt_provider {
                            if let Err(e) = provider.feed_audio(chunk).await {
                                if !them_feed_error_emitted {
                                    crate::stt::emit_stt_debug(&app_handle, "error", "stt",
                                        &format!("'Them' feed_audio error: {}", e));
                                    them_feed_error_emitted = true;
                                }
                            }
                        }
                    }
                }
                AudioSource::Room => {
                    // In-person mode: room audio routes to the "Them" provider
                    // (which handles diarization). Use the same mute gate.
                    if !them_muted_flag.load(Ordering::Relaxed) {
                        if let Some(ref diarizer) = loop_diarizer {
                            diarizer.feed(&chunk.pcm_data, chunk.timestamp_ms);
                        }
                        if let Some(ref mut provider) = them_stt_provider {
                            if let Err(e) = provider.feed_audio(chunk).await {
                                if !them_feed_error_emitted {
                                    crate::stt::emit_stt_debug(&app_handle, "error", "stt",
                                        &format!("'Room' feed_audio error: {}", e));
                                    them_feed_error_emitted = true;
                                }
                            }
                        }
                    }
                }
            }
        }

        // Restore IPolicyConfig override if active (crash recovery for async task exit).
        // Before the last words: after a device change the next capture sets its own meanwhile.
        {
            let original = app_handle
                .try_state::<AppState>()
                .and_then(|s| s.original_default_device.lock().ok()?.take());
            if let Some(ref original_id) = original {
                let _ = crate::audio::device_default::restore_default_capture_device(original_id);
                log::info!("IPolicyConfig: restored default device on audio task exit");
            }
        }

        // A side being swapped right now stops its new provider itself: put in this queue, it
        // would hold the side's result channel open and the last words back.
        drop(swap_rx);

        // Flush remaining mix buffers
        if let Some(ref rec) = recorder {
            recording_mixer.finish(&mut |b| rec.write_samples(b));
        }

        // Whatever the speaker worker is in the middle of is labelled now.
        if let Some(ref diarizer) = loop_diarizer {
            diarizer.pause();
        }
        if let Some(ref diarizer) = loop_you_diarizer {
            diarizer.pause();
        }

        // Clean shutdown, both parties at once: a cloud provider waits for its
        // last results here (Deepgram up to a few seconds).
        tokio::join!(
            async {
                if let Some(ref mut provider) = you_stt_provider {
                    let _ = provider.stop_stream().await;
                }
            },
            async {
                if let Some(ref mut provider) = them_stt_provider {
                    let _ = provider.stop_stream().await;
                }
            },
        );
        // The transcript tasks end (and flush) once no result channel is left open.
        drop(you_stt_tx);
        drop(them_stt_tx);
        if let Some(drain_tx) = drain_tx {
            if drain_both(mai_transcript_tasks, slow_transcript_tasks).await {
                let _ = drain_tx.send(());
            } else {
                log::error!("Azure MAI transcript task did not drain before timeout");
            }
        }

        log::info!("Per-party audio processing task exiting");
    });

    if let Some(done) = drain_rx {
        store_capture_drain(&state, crate::state::CaptureDrain { done, required: drain_required }).await?;
    }

    log::info!("Per-party audio capture started");
    // Remember what each side now runs under, so the next swap can tell news from old.
    if let Ok(mut stored) = state.auto_refusals.lock() {
        *stored = sides_refusals;
    }
    for warning in refusals {
        let _ = app.emit("capture_warning", &warning);
    }
    Ok(())
}

/// Create an STT provider for a party based on their config.
/// Returns None if the party uses web_speech (frontend-only).
///
/// API keys are read directly from the credential store (not the STTRouter)
/// because per-party mode never calls set_stt_provider(), so the router's
/// cached keys are always None.
async fn create_stt_provider_for_party(
    config: &crate::audio::PartyAudioConfig,
    state: &AppState,
    app: &AppHandle,
    party_role: &str,
) -> Result<Option<Box<dyn STTProvider>>, UserError> {
    use crate::stt::provider::STTProviderType;

    let stt_type = STTProviderType::from_str(&config.stt_provider)
        .ok_or_else(|| UserError::new("stt.unknownProvider").with("provider", config.stt_provider.as_str()))?;
    // This side's own language when it has one, else the shared transcription language.
    let stt_language = config.effective_language(&get_stt_language(state));
    let deepgram_config = matches!(&stt_type, STTProviderType::Deepgram)
        .then(|| get_deepgram_config(state));

    check_auto_language(
        &stt_language,
        &stt_type,
        config.local_model_id.as_deref(),
        deepgram_config.as_ref().map(|dg| dg.model.as_str()),
        party_role,
    )?;

    crate::stt::emit_stt_debug(app, "info", "stt",
        &format!("[{}] Creating provider: {} (lang: {}, model: {})",
            party_role, config.stt_provider,
            stt_language,
            config.local_model_id.as_deref().unwrap_or("n/a")));

    // Custom vocabulary of the running meeting's workspace, then the global one (read when
    // a provider starts, so a change applies to the next meeting). Only the providers that
    // take it ask for it: Azure Speech, Azure MAI, Cartesia, the local ONNX models, Web
    // Speech and Windows Speech have no way to use a list.
    let vocabulary = || crate::vocabulary::for_live_meeting(state);

    match stt_type {
        STTProviderType::WebSpeech => Ok(None), // Frontend handles this
        STTProviderType::WhisperCpp => {
            let model_id = config.local_model_id.as_deref().unwrap_or("base");
            let model_result = get_local_model_path(state, "whisper_cpp", model_id)
                .or_else(|_| find_any_downloaded_model(state, "whisper_cpp"));
            match model_result {
                Ok(model_path) => {
                    if stt_language.eq_ignore_ascii_case("auto") {
                        let resolved_model = model_path
                            .file_name()
                            .and_then(|name| name.to_str())
                            .unwrap_or_default();
                        if !is_multilingual_whisper_model(resolved_model) {
                            return Err(whisper_auto_refusal(resolved_model, party_role));
                        }
                    }
                    let lang = stt_language.clone();
                    let whisper_config = state.whisper_config.clone();
                    let mut p = crate::stt::whisper_cpp::WhisperCppSTT::new(model_path, whisper_config);
                    p.set_language(&lang);
                    p.set_vocabulary(vocabulary());
                    Ok(Some(Box::new(p)))
                }
                Err(e) => {
                    log::warn!(
                        "WhisperCpp: {} — no transcription for this party. \
                         Download the model in Settings.",
                        e
                    );
                    Ok(None)
                }
            }
        }
        STTProviderType::WindowsNative => {
            use crate::stt::windows_native::WindowsNativeSTT;
            let lang = stt_language.clone();
            let mut provider = if config.is_input_device {
                // IPolicyConfig already overrides system default to the selected device,
                // so DirectMic mode correctly captures from non-default devices too
                WindowsNativeSTT::for_mic()
            } else {
                // System audio: feed PCM from pipeline
                WindowsNativeSTT::for_custom_stream()
            };
            provider.set_language(&lang);
            provider.set_app_handle(app.clone());
            provider.set_party(party_role);
            Ok(Some(Box::new(provider)))
        }
        STTProviderType::Deepgram => {
            let lang = stt_language.clone();
            let key = get_credential_key(state, "deepgram");
            log::info!("Deepgram key for '{}': {}", party_role, if key.is_some() { "present" } else { "MISSING" });
            let mut dg_config = deepgram_config.unwrap_or_default();
            // Keyterms: the ones typed in the Deepgram settings, then the vocabulary (first 100).
            dg_config.keyterms = crate::vocabulary::deepgram_keyterms(&dg_config.model, &dg_config.keyterms, &vocabulary());
            let mut p = match key.as_deref() {
                Some(k) => crate::stt::deepgram::DeepgramSTT::with_api_key(k),
                None => crate::stt::deepgram::DeepgramSTT::new(),
            };
            p.set_language(&lang);
            p.set_config(dg_config);
            p.set_app_handle(app.clone());
            p.set_party(party_role);
            Ok(Some(Box::new(p)))
        }
        STTProviderType::WhisperApi => {
            let lang = stt_language.clone();
            let mut p = crate::stt::whisper_api::WhisperApiSTT::from_store(
                |k| get_credential_key(state, k),
                &lang,
            );
            p.set_vocabulary(vocabulary());
            p.set_app_handle(app.clone());
            p.set_party(party_role);
            Ok(Some(Box::new(p)))
        }
        STTProviderType::AzureSpeech => {
            let lang = stt_language.clone();
            let key = get_credential_key(state, "azure_speech");
            let region = get_credential_key(state, "azure_speech_region");
            log::info!("Azure key for '{}': {}, region: {}", party_role,
                if key.is_some() { "present" } else { "MISSING" },
                if region.is_some() { "present" } else { "MISSING" });
            let mut p = match (key.as_deref(), region.as_deref()) {
                (Some(k), Some(r)) => crate::stt::azure_speech::AzureSpeechSTT::with_config(k, r),
                _ => crate::stt::azure_speech::AzureSpeechSTT::new(),
            };
            p.set_language(&lang);
            Ok(Some(Box::new(p)))
        }
        STTProviderType::AzureMaiStreaming => {
            let key = get_credential_key(state, crate::stt::azure_mai_streaming::ID)
                .unwrap_or_default();
            let region = get_credential_key(state, crate::stt::azure_mai_streaming::REGION_KEY)
                .unwrap_or_default();
            log::info!(
                "Azure MAI key for '{}': {}, region: {}",
                party_role,
                if key.is_empty() { "MISSING" } else { "present" },
                if region.is_empty() { "MISSING" } else { "present" }
            );
            let mut p = crate::stt::azure_mai_streaming::AzureMaiSTT::new(
                app.clone(),
                key,
                region,
                party_role,
            );
            p.set_language(&stt_language);
            Ok(Some(Box::new(p)))
        }
        STTProviderType::GroqWhisper => {
            let lang = stt_language.clone();
            let key = get_credential_key(state, "groq_whisper");
            log::info!("Groq key for '{}': {}", party_role, if key.is_some() { "present" } else { "MISSING" });
            let mut p = match key.as_deref() {
                Some(k) => crate::stt::groq_whisper::GroqWhisperSTT::with_api_key(k),
                None => crate::stt::groq_whisper::GroqWhisperSTT::new(),
            };
            p.set_language(&lang);
            if let Some(own) = config.own_language() {
                p.pin_language(own);
            }
            // Use shared config Arc — provider reads latest config on each API call,
            // so settings changes take effect immediately without restarting.
            // A side with its own language keeps it (pinned above); the others follow the shared one.
            p.set_shared_config(state.shared_groq_config.clone());
            p.set_vocabulary(vocabulary());
            p.set_app_handle(app.clone());
            p.set_party(party_role);
            Ok(Some(Box::new(p)))
        }
        STTProviderType::GoogleLive => {
            let mut p = crate::stt::google_live::GoogleLiveSTT::with_service_account(get_credential_key(&state, "google_live").as_deref().unwrap_or_default());
            p.set_party(party_role);
            p.set_app_handle(app.clone());
            Ok(Some(Box::new(p)))
        }
        STTProviderType::Cartesia => {
            let lang = stt_language.clone();
            let key = get_credential_key(state, "cartesia");
            log::info!("Cartesia key for '{}': {}", party_role, if key.is_some() { "present" } else { "MISSING" });
            let mut p = match key.as_deref() {
                Some(k) => crate::stt::cartesia::CartesiaSTT::with_api_key(k),
                None => crate::stt::cartesia::CartesiaSTT::new(),
            };
            p.set_language(&lang);
            p.set_app_handle(app.clone());
            p.set_party(party_role);
            Ok(Some(Box::new(p)))
        }
        STTProviderType::GigaAm => {
            let mut p = crate::stt::gigaam::GigaAmSTT::with_context_ms(
                config.gigaam_context_ms.unwrap_or(crate::stt::gigaam::DEFAULT_CONTEXT_MS),
            );
            let dir = get_local_model_path(state, "gigaam", crate::stt::local_engines::model_registry::GIGAAM_MODEL_ID)
                .map_err(|_| UserError::new("stt.gigaamNotInstalled").with("side", party_role))?;
            p.set_model_dir(dir);
            p.set_language(&stt_language);
            Ok(Some(Box::new(p)))
        }
        STTProviderType::SherpaOnnx => {
            // Guard: ignore model_id from a different engine (e.g., parakeet model)
            let raw_model_id = config.local_model_id.as_deref();
            let model_id = match raw_model_id {
                Some(id) if is_parakeet_family_model(id) => {
                    log::warn!("SherpaOnnx: ignoring cross-engine model_id '{}', using default", id);
                    "streaming-zipformer-en-20M"
                }
                Some(id) => id,
                None => "streaming-zipformer-en-20M",
            };
            let model_result = get_local_model_path(state, "sherpa_onnx", model_id);
            match model_result {
                Ok(model_dir) => {
                    let lang = stt_language.clone();
                    // Check if this is a non-transducer model (SenseVoice, etc.)
                    // by trying offline discovery first.
                    let offline_files = crate::stt::local_engines::model_discovery::discover_offline_model_files(&model_dir);
                    if let Ok(offline) = offline_files {
                        // Non-transducer model → use the sherpa-onnx offline program
                        let binary = find_offline_binary_for_state(state);
                        match binary {
                            Some(binary_path) => {
                                crate::stt::emit_stt_debug(app, "info", "stt",
                                    &format!("[{}] SherpaOnnx offline model '{}' from {} (lang={})",
                                        party_role, model_id, model_dir.display(), lang));
                                // Detect model type from model_id
                                let model_type = if model_id.contains("sense-voice") {
                                    crate::stt::sherpa_offline::OfflineModelType::SenseVoice
                                } else {
                                    crate::stt::sherpa_offline::OfflineModelType::NemoCtc
                                };
                                let mut p = crate::stt::sherpa_offline::SherpaOfflineSTT::new(
                                    binary_path,
                                    offline.model,
                                    offline.tokens,
                                    model_type,
                                    STTProviderType::SherpaOnnx,
                                );
                                p.set_language(&lang);
                                p.set_app_handle(app.clone());
                                Ok(Some(Box::new(p)))
                            }
                            None => {
                                crate::stt::emit_stt_debug(app, "error", "stt",
                                    &format!("[{}] {}", party_role, missing_offline_binary(state)));
                                Ok(None)
                            }
                        }
                    } else {
                        // Transducer model → use in-process ORT engine
                        crate::stt::emit_stt_debug(app, "info", "stt",
                            &format!("[{}] SherpaOnnx loading model '{}' from {} (lang={})",
                                party_role, model_id, model_dir.display(), lang));
                        let mut p = crate::stt::ort_streaming::OrtStreamingSTT::new(model_dir);
                        p.set_language(&lang);
                        p.set_app_handle(app.clone());
                        Ok(Some(Box::new(p)))
                    }
                }
                Err(e) => {
                    crate::stt::emit_stt_debug(app, "error", "stt",
                        &format!("[{}] SherpaOnnx model '{}' not found: {}. Download in Settings.",
                            party_role, model_id, e));
                    Ok(None)
                }
            }
        }
        STTProviderType::OrtStreaming => {
            let model_id = config.local_model_id.as_deref().unwrap_or("zipformer-en-20M");
            let model_result = get_local_model_path(state, "ort_streaming", model_id);
            match model_result {
                Ok(model_dir) => {
                    let lang = stt_language.clone();
                    crate::stt::emit_stt_debug(app, "info", "stt",
                        &format!("[{}] ORT loading model '{}' from {} (lang={})",
                            party_role, model_id, model_dir.display(), lang));
                    let mut p = crate::stt::ort_streaming::OrtStreamingSTT::new(model_dir);
                    p.set_language(&lang);
                    p.set_app_handle(app.clone());
                    Ok(Some(Box::new(p)))
                }
                Err(e) => {
                    crate::stt::emit_stt_debug(app, "error", "stt",
                        &format!("[{}] ORT model '{}' not found: {}. Download in Settings.",
                            party_role, model_id, e));
                    Ok(None)
                }
            }
        }
        STTProviderType::ParakeetTdt => {
            // Guard: ignore model_id from a different engine (e.g., sense-voice-small from sherpa_onnx)
            let model_id = config
                .local_model_id
                .as_deref()
                .map(resolve_parakeet_model_id)
                .unwrap_or_else(|| "parakeet-tdt-0.6b-v3-int8".to_string());
            if config
                .local_model_id
                .as_deref()
                .is_some_and(|id| id != model_id && !is_parakeet_family_model(id))
            {
                log::warn!(
                    "ParakeetTdt: ignoring cross-engine model_id, using default '{}'",
                    model_id
                );
            }
            crate::stt::emit_stt_debug(app, "info", "stt",
                &format!("[{}] Parakeet TDT: looking for model '{}' (local_model_id={:?})",
                    party_role, model_id, config.local_model_id));
            let model_result = get_local_model_path(state, "parakeet_tdt", &model_id)
                .or_else(|_| find_any_downloaded_model(state, "parakeet_tdt"));
            match model_result {
                Ok(model_dir) => {
                    // OrtStreamingSTT discovers the layout itself at start_stream
                    // time: transducer (encoder/decoder/joiner, e.g. 0.6B v3) or
                    // a single-file CTC encoder (e.g. 110M) — both run natively,
                    // no external sherpa-onnx-offline program needed.
                    let lang = stt_language.clone();
                    // Auto-detect needs the multilingual transducer: a CTC folder can't do it,
                    // even when TDT v3 was asked for but only CTC is downloaded.
                    if stt_language.eq_ignore_ascii_case("auto")
                        && crate::stt::local_engines::model_discovery::discover_model_files(&model_dir).is_err()
                    {
                        return Err(parakeet_ctc_auto_refusal(party_role));
                    }
                    crate::stt::emit_stt_debug(app, "info", "stt",
                        &format!("[{}] Parakeet model from {} (lang={})",
                            party_role, model_dir.display(), lang));
                    let mut p = crate::stt::ort_streaming::OrtStreamingSTT::new(model_dir);
                    p.set_language(&lang);
                    p.set_app_handle(app.clone());
                    Ok(Some(Box::new(p)))
                }
                Err(e) => {
                    crate::stt::emit_stt_debug(app, "error", "stt",
                        &format!("[{}] Parakeet model '{}' not found: {}. Download in Settings.",
                            party_role, model_id, e));
                    Ok(None)
                }
            }
        }
    }
}

/// Find the sherpa-onnx offline program from the ModelManager's models directory.
fn find_offline_binary_for_state(state: &AppState) -> Option<std::path::PathBuf> {
    let model_mgr = state.model_manager.as_ref()?;
    let mgr = model_mgr.lock().ok()?;
    crate::stt::sherpa_offline::find_offline_binary(mgr.models_dir())
}

/// Dev Log message for a model whose offline program is missing.
fn missing_offline_binary(state: &AppState) -> String {
    let models_dir = state
        .model_manager
        .as_ref()
        .and_then(|m| m.lock().ok().map(|mgr| mgr.models_dir().to_path_buf()))
        .unwrap_or_default();
    crate::stt::sherpa_offline::missing_binary_message(&models_dir)
}

/// Find any downloaded model for an engine (fallback when requested model isn't available).
fn find_any_downloaded_model(
    state: &AppState,
    engine: &str,
) -> Result<std::path::PathBuf, String> {
    let model_mgr = state
        .model_manager
        .as_ref()
        .ok_or("Model manager not initialized")?;
    let mgr = model_mgr
        .lock()
        .map_err(|_| "Model manager lock poisoned".to_string())?;
    let engines = mgr.list_engines_with_status();
    for eng in &engines {
        if eng.engine == engine {
            for m in &eng.models {
                if m.is_downloaded {
                    if let Some(path) = mgr.get_model_path(engine, &m.definition.model_id) {
                        log::info!(
                            "WhisperCpp: using fallback model '{}' (requested model unavailable)",
                            m.definition.model_id
                        );
                        return Ok(path);
                    }
                }
            }
        }
    }
    Err(format!("No {} models downloaded", engine))
}

/// Get the model path for a local STT engine from the ModelManager.
fn get_local_model_path(
    state: &AppState,
    engine: &str,
    model_id: &str,
) -> Result<std::path::PathBuf, String> {
    let model_mgr = state
        .model_manager
        .as_ref()
        .ok_or("Model manager not initialized")?;
    let mgr = model_mgr
        .lock()
        .map_err(|_| "Model manager lock poisoned".to_string())?;
    mgr.get_model_path(engine, model_id)
        .ok_or_else(|| format!("Model {}:{} not downloaded", engine, model_id))
}

/// The detector's language, without changing the saved source-language selection.
fn question_output_language(config: &crate::audio::PartyAudioConfig, shared: &str) -> String {
    if config.stt_provider == crate::stt::google_live::ID {
        "auto".into()
    } else {
        config.effective_language(shared)
    }
}

/// Tell the intelligence engine the language a side ("You" or "Them") is
/// transcribed in, so question detection reads its lines with that language's words.
fn set_question_language(state: &AppState, speaker: &str, language: &str) {
    if let Some(Ok(mut engine)) = state.intelligence.as_ref().map(|intel| intel.lock()) {
        engine.set_side_language(speaker, language);
    }
}

/// Get the current STT language from the router.
fn get_stt_language(state: &AppState) -> String {
    state
        .stt
        .as_ref()
        .and_then(|stt| stt.lock().ok().map(|r| r.language.clone()))
        .unwrap_or_else(|| "en-US".to_string())
}

/// The Auto-detect check of one side: nothing unless `language` is Auto-detect,
/// else a refusal when the side's provider and model can't detect the language.
/// `local_model_id` is the side's own model, `deepgram_model` the shared Deepgram one.
fn check_auto_language(
    language: &str,
    provider: &crate::stt::provider::STTProviderType,
    local_model_id: Option<&str>,
    deepgram_model: Option<&str>,
    party_role: &str,
) -> Result<(), UserError> {
    use crate::stt::provider::STTProviderType;

    if !language.eq_ignore_ascii_case("auto") {
        return Ok(());
    }
    let model = match provider {
        STTProviderType::Deepgram => deepgram_model.unwrap_or_default().to_string(),
        STTProviderType::WhisperCpp => local_model_id.unwrap_or("base").to_string(),
        STTProviderType::ParakeetTdt => local_model_id
            .map(resolve_parakeet_model_id)
            .unwrap_or_else(|| "parakeet-tdt-0.6b-v3-int8".to_string()),
        STTProviderType::OrtStreaming => local_model_id.unwrap_or("zipformer-en-20M").to_string(),
        // The other providers don't depend on a model for Auto-detect.
        _ => String::new(),
    };
    validate_auto_language_provider(provider, &model, party_role)
}

/// Whether `provider` + `model` can detect the spoken language on its own.
/// Mirrors `supportsSTTAutoDetection` in `src/lib/sttLanguages.ts`; both sides
/// check the same table (`src/lib/autoDetectCases.json`, tested on both sides).
fn supports_auto_language(provider: &crate::stt::provider::STTProviderType, model: &str) -> bool {
    use crate::stt::provider::STTProviderType;

    match provider {
        STTProviderType::Deepgram => {
            matches!(model, "nova-3" | "nova-3-general" | "flux-general-multi")
        }
        STTProviderType::WhisperCpp => is_multilingual_whisper_model(model),
        STTProviderType::GroqWhisper
        | STTProviderType::WhisperApi
        | STTProviderType::GoogleLive
        | STTProviderType::Cartesia
        | STTProviderType::AzureMaiStreaming => true,
        STTProviderType::ParakeetTdt => is_multilingual_parakeet_model(model),
        // Only the multilingual Nemotron prompts the language "auto"; the zipformers and the English Nemotron are English.
        STTProviderType::OrtStreaming => model.starts_with("nemotron-3.5-asr-streaming"),
        _ => false,
    }
}

/// Refuse Auto-detect for a side whose provider or model can't do it, in words
/// a user can act on. `party_role` is "You", "Them" or "Room" (Them in an in-person meeting).
fn validate_auto_language_provider(
    provider: &crate::stt::provider::STTProviderType,
    model: &str,
    party_role: &str,
) -> Result<(), UserError> {
    use crate::stt::provider::STTProviderType;

    if supports_auto_language(provider, model) {
        return Ok(());
    }

    Err(match provider {
        STTProviderType::WhisperCpp => whisper_auto_refusal(model, party_role),
        STTProviderType::ParakeetTdt => parakeet_ctc_auto_refusal(party_role),
        STTProviderType::Deepgram => {
            auto_refusal(&format!("Deepgram {}", deepgram_model_label(model)), party_role)
        }
        STTProviderType::GigaAm => auto_refusal("GigaAM Streaming", party_role),
        STTProviderType::WebSpeech => auto_refusal("Web Speech", party_role),
        STTProviderType::WindowsNative => auto_refusal("Windows Speech", party_role),
        STTProviderType::AzureSpeech => auto_refusal("Azure Speech", party_role),
        STTProviderType::SherpaOnnx => auto_refusal("Sherpa-ONNX", party_role),
        STTProviderType::OrtStreaming => auto_refusal("ORT Streaming", party_role),
        // A provider added later that nobody listed here yet: its id is the best name there is.
        other => auto_refusal(other.as_str(), party_role),
    })
}

/// Auto-detect can't work with this provider or model: the refusal for one side. `name` is the
/// provider's own name (a brand name), `party_role` "You", "Them" or "Room". The window decides by the
/// code (`stt.autoDetect.refused*`) and by the `side` value, and shows the text in its language.
fn auto_refusal(name: &str, party_role: &str) -> UserError {
    UserError::new("stt.autoDetect.refused").with("name", name).with("side", party_role)
}

/// A Whisper.cpp model that can't detect the language ("ggml-base.en.bin", "distil-large-v3").
fn whisper_auto_refusal(model: &str, party_role: &str) -> UserError {
    let id = model.trim_start_matches("ggml-").trim_end_matches(".bin");
    UserError::new("stt.autoDetect.refusedWhisper").with("model", whisper_model_label(id)).with("side", party_role)
}

fn parakeet_ctc_auto_refusal(party_role: &str) -> UserError {
    auto_refusal("Parakeet CTC 110M", party_role)
}

/// Is this error the refusal of Auto-detect for a side (or for both)?
fn is_auto_refusal(error: &UserError) -> bool {
    error.code.starts_with("stt.autoDetect.refused")
}

/// The Deepgram model's name as the STT Providers picker shows it.
fn deepgram_model_label(model: &str) -> &str {
    match model {
        "nova-3" | "nova-3-general" => "Nova 3",
        "flux-general-en" => "Flux",
        "flux-general-multi" => "Flux Multilingual",
        "nova-2" => "Nova 2",
        "nova" => "Nova",
        "enhanced" => "Enhanced",
        "base" => "Base",
        other => other,
    }
}

/// A Whisper.cpp model's name as people know it; other models show their id.
fn whisper_model_label(model: &str) -> &str {
    match model {
        "distil-large-v3" => "Distil Large v3",
        other => other,
    }
}

/// What becomes of one side when its STT provider is created.
struct SideOutcome<T> {
    provider: Option<T>,
    /// Set when the side goes without STT because it can't detect the language.
    refusal: Option<UserError>,
    /// Whether the user hasn't been told about `refusal` yet.
    announce: bool,
}

/// Whether the frontend, not Rust, transcribes this side (Web Speech on a microphone).
fn uses_frontend_stt(config: &crate::audio::PartyAudioConfig) -> bool {
    config.stt_provider == "web_speech" && config.is_input_device
}

/// A side that can't detect the language goes without speech-to-text instead
/// of blocking the meeting:
/// - at a start, the refusal is announced;
/// - during a swap, the refusal the side already runs under (`running_refusal`)
///   is tolerated silently, and so is one for a `frontend_stt` side: the
///   frontend has already stopped it and told the user, and refusing here
///   would block every later swap. Any other new refusal is an error that
///   keeps the running capture untouched.
///
/// Any other error is an error.
fn resolve_side<T>(
    result: Result<Option<T>, UserError>,
    was_capturing: bool,
    running_refusal: Option<&str>,
    frontend_stt: bool,
) -> Result<SideOutcome<T>, UserError> {
    match result {
        Ok(provider) => Ok(SideOutcome { provider, refusal: None, announce: false }),
        Err(error) if is_auto_refusal(&error) => {
            if !was_capturing {
                Ok(SideOutcome { provider: None, refusal: Some(error), announce: true })
            } else if frontend_stt || running_refusal == Some(error.message.as_str()) {
                Ok(SideOutcome { provider: None, refusal: Some(error), announce: false })
            } else {
                Err(error)
            }
        }
        Err(error) => Err(error),
    }
}

/// Both sides at once. A swap refused for both says so for both (the side the
/// user just changed may not be the one named first); a real error wins over a refusal.
fn resolve_sides<T, U>(
    you: Result<Option<T>, UserError>,
    them: Result<Option<U>, UserError>,
    was_capturing: bool,
    running_refusals: &[Option<String>; 2],
    frontend_stt: [bool; 2],
) -> Result<(SideOutcome<T>, SideOutcome<U>), UserError> {
    match (
        resolve_side(you, was_capturing, running_refusals[0].as_deref(), frontend_stt[0]),
        resolve_side(them, was_capturing, running_refusals[1].as_deref(), frontend_stt[1]),
    ) {
        (Ok(you), Ok(them)) => Ok((you, them)),
        (Err(a), Err(b)) => {
            let (a_refusal, b_refusal) = (is_auto_refusal(&a), is_auto_refusal(&b));
            Err(match (a_refusal, b_refusal) {
                (true, true) => {
                    let side = |e: &UserError| e.params.get("side").cloned().unwrap_or_default();
                    UserError::new("stt.autoDetect.refusedBoth").with("side", side(&a)).with("otherSide", side(&b))
                }
                (true, false) => b,
                _ => a,
            })
        }
        (Err(error), _) | (_, Err(error)) => Err(error),
    }
}

/// What a language change for one running side comes to, by the same rules as a
/// full swap (`resolve_side`, while capturing):
/// - `Ok(Some(provider))`: restart that side's speech-to-text with it;
/// - `Ok(None)`: the side has no provider of its own (Web Speech, a refusal it already
///   runs under, no model): nothing for Rust to restart, so the caller falls back to a full swap;
/// - `Err`: a new Auto-detect refusal or another error, before anything was stopped.
fn resolve_language_swap<T>(
    result: Result<Option<T>, UserError>,
    running_refusal: Option<&str>,
    frontend_stt: bool,
) -> Result<Option<T>, UserError> {
    resolve_side(result, true, running_refusal, frontend_stt).map(|side| side.provider)
}

/// The toasts for sides that start without speech-to-text, one per side. `sides` is
/// (label, refusal to announce); empty when there is nothing to say.
fn start_warnings(sides: &[(&str, Option<UserError>)]) -> Vec<UserError> {
    sides
        .iter()
        .filter_map(|(label, refusal)| {
            let refusal = refusal.as_ref()?;
            let value = |name: &str| refusal.params.get(name).cloned().unwrap_or_default();
            match refusal.code.as_str() {
                "stt.autoDetect.refusedWhisper" => {
                    Some(UserError::new("stt.autoDetect.notTranscribedWhisper").with("model", value("model")).with("side", *label))
                }
                "stt.autoDetect.refused" => {
                    Some(UserError::new("stt.autoDetect.notTranscribed").with("name", value("name")).with("side", *label))
                }
                _ => None,
            }
        })
        .collect()
}

/// Whether a model id belongs to the `parakeet_tdt` engine: NVIDIA's Parakeet
/// and NeMo exports, and Orukeet (Oruk's Parakeet fine-tune).
fn is_parakeet_family_model(model: &str) -> bool {
    model.contains("parakeet") || model.contains("nemo") || model.starts_with("orukeet")
}

/// The `parakeet_tdt` models that detect the spoken language themselves: the
/// 25-language TDT 0.6B v3 and Orukeet, which is fine-tuned from it.
fn is_multilingual_parakeet_model(model: &str) -> bool {
    model.starts_with("parakeet-tdt-0.6b-v3") || model.starts_with("orukeet")
}

fn resolve_parakeet_model_id(model: &str) -> String {
    if is_parakeet_family_model(model) || crate::stt::local_engines::custom_models::is_custom_id(model) {
        model.to_string()
    } else {
        "parakeet-tdt-0.6b-v3-int8".to_string()
    }
}

fn is_multilingual_whisper_model(model: &str) -> bool {
    crate::stt::local_engines::custom_models::is_custom_multilingual_whisper(model)
        || matches!(
        model,
        "tiny" | "base" | "small" | "medium" | "large-v3-turbo"
            | "ggml-tiny.bin" | "ggml-base.bin" | "ggml-small.bin" | "ggml-medium.bin"
            | "ggml-large-v3-turbo.bin"
    )
}

/// Read an API key directly from the credential store (Windows Credential Manager).
/// This bypasses the STTRouter, which only has keys when set_stt_provider() was called.
/// Per-party mode never calls set_stt_provider(), so we read credentials directly.
fn get_credential_key(state: &AppState, provider: &str) -> Option<String> {
    state.credentials.as_ref()
        .and_then(|cred_arc| cred_arc.lock().ok())
        .and_then(|cred| cred.get_key(provider).ok().flatten())
}

/// Get the current Deepgram config from the STT router.
fn get_deepgram_config(state: &AppState) -> crate::stt::deepgram::DeepgramConfig {
    state
        .stt
        .as_ref()
        .and_then(|stt| stt.lock().ok().map(|r| r.deepgram_config.clone()))
        .unwrap_or_default()
}

// ── IPolicyConfig verification for Web Speech restart ───────────────

/// Verify the OS default capture device still matches the IPolicy target.
/// If Windows has reset the default (drift), re-apply the override.
/// Called by the frontend before each Web Speech restart.
/// Non-destructive: only reads original_default_device and ipolicy_target_endpoint.
#[command]
pub async fn ensure_ipolicy_override(app: AppHandle) -> Result<String, UserError> {
    let state = app.state::<AppState>();

    // 1. Check if an override is active (peek, not take)
    let original = match state.original_default_device.lock() {
        Ok(guard) => guard.clone(),
        Err(_) => return Err(UserError::busy()),
    };
    if original.is_none() {
        return serde_json::to_string(&serde_json::json!({
            "active": false,
            "was_drifted": false
        })).map_err(UserError::internal);
    }

    // 2. Get the target endpoint (peek, not take)
    let target = match state.ipolicy_target_endpoint.lock() {
        Ok(guard) => guard.clone(),
        Err(_) => return Err(UserError::busy()),
    };
    let target = match target {
        Some(t) => t,
        None => {
            log::warn!("IPolicyConfig: override active but no target endpoint stored");
            return serde_json::to_string(&serde_json::json!({
                "active": true,
                "was_drifted": false,
                "current_device": ""
            })).map_err(UserError::internal);
        }
    };

    // 3. Read current OS default (handles COM init internally)
    log::info!("IPolicyConfig: verifying default capture device...");

    #[cfg(target_os = "windows")]
    {
        use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};

        let result = unsafe {
            let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
            let we_initialized = hr.0 == 0;
            if hr.is_err() && hr.0 as u32 != 0x80010106 {
                return Err(UserError::internal(format!("CoInitializeEx failed: 0x{:08X}", hr.0)));
            }

            let res = (|| -> Result<String, UserError> {
                let current = crate::audio::device_default::get_default_capture_endpoint_id()?;
                log::debug!("IPolicyConfig verify: current='{}', target='{}'", current, target);

                let was_drifted = current != target;
                if was_drifted {
                    log::warn!(
                        "IPolicyConfig: drift detected! current='{}' != target='{}', re-applying...",
                        current, target
                    );
                    crate::audio::device_default::set_default_capture_endpoint(&target)?;
                    crate::stt::emit_stt_debug(&app, "warn", "ipolicy",
                        &format!("IPolicyConfig drift corrected: '{}' → '{}'", current, target));
                } else {
                    log::info!("IPolicyConfig: no drift — default is still correct");
                }

                serde_json::to_string(&serde_json::json!({
                    "active": true,
                    "was_drifted": was_drifted,
                    "current_device": target
                })).map_err(UserError::internal)
            })();

            if we_initialized {
                CoUninitialize();
            }
            res
        };
        result
    }

    #[cfg(not(target_os = "windows"))]
    {
        serde_json::to_string(&serde_json::json!({
            "active": false,
            "was_drifted": false
        })).map_err(UserError::internal)
    }
}

// ── IPolicyConfig restore helper ────────────────────────────────────

/// Restore the original default capture device if an IPolicyConfig override is active.
/// Safe to call even if no override was applied (no-op in that case).
/// Uses `take()` to atomically remove the stored value, preventing TOCTOU races
/// where a concurrent hot-swap could lose a newly-stored override.
fn restore_default_device_if_overridden(state: &AppState, app: &tauri::AppHandle) {
    // Atomically take the value — if another thread races, only one gets Some
    let original = match state.original_default_device.lock() {
        Ok(mut guard) => guard.take(),
        Err(_) => return,
    };

    // Also clear the target endpoint
    if let Ok(mut target_guard) = state.ipolicy_target_endpoint.lock() {
        target_guard.take();
    }

    if let Some(ref original_id) = original {
        crate::stt::emit_stt_debug(app, "info", "audio",
            &format!("IPolicyConfig: restoring default capture → '{}'", original_id));

        match crate::audio::device_default::restore_default_capture_device(original_id) {
            Ok(()) => {
                crate::stt::emit_stt_debug(app, "info", "audio",
                    "IPolicyConfig: default capture device restored");
            }
            Err(e) => {
                crate::stt::emit_stt_debug(app, "error", "audio",
                    &format!("IPolicyConfig: restore failed: {}", e));
            }
        }
    }
}

// ── Echo cancellation ───────────────────────────────────────────────

/// Turn echo cancellation for "You" on or off; applies mid-meeting.
#[command]
pub async fn set_echo_cancellation(app: AppHandle, enabled: bool) -> Result<(), UserError> {
    let state = app.state::<AppState>();
    state.echo_cancellation.store(enabled, Ordering::Relaxed);
    log::info!("Echo cancellation {}", if enabled { "on" } else { "off" });
    Ok(())
}

// ── Per-party mute control ──────────────────────────────────────────

/// Mute or unmute a specific audio source.
/// When muted, audio is still captured (levels + recording) but NOT forwarded to STT.
///
/// `source` must be "you" or "them".
#[command]
pub async fn set_source_muted(
    app: AppHandle,
    source: String,
    muted: bool,
) -> Result<(), UserError> {
    let state = app.state::<AppState>();
    match source.as_str() {
        "you" => {
            state.you_muted.store(muted, Ordering::Relaxed);
            log::info!("'You' audio source {}", if muted { "muted" } else { "unmuted" });
        }
        "them" => {
            state.them_muted.store(muted, Ordering::Relaxed);
            log::info!("'Them' audio source {}", if muted { "muted" } else { "unmuted" });
        }
        _ => return Err(UserError::internal(format!("Unknown source: '{}' (expected 'you' or 'them')", source))),
    }
    Ok(())
}

/// Change one side's transcription language mid-meeting by restarting only that
/// side's speech-to-text. The other side's capture and STT, the audio levels and
/// the recording keep running (see `audio::side_swap`).
///
/// `config` is the side's whole `PartyAudioConfig` with the new language;
/// `party` is "you" or "them" ("Room" in an in-person meeting is "them").
/// Returns `true` when the side was restarted, `false` when nothing was done and
/// the caller has to do a full `start_capture_per_party` (no capture running, the
/// side has no Rust provider, or the loop is gone). A new Auto-detect refusal is
/// an error with a code `stt.autoDetect.refused*`, before anything is stopped;
/// a new provider that fails to start is another error, after the side's old one has
/// stopped, and the caller restarts the whole capture.
#[command]
pub async fn set_party_language(
    app: AppHandle,
    party: String,
    config: String,
    skip_you_stt: Option<bool>,
) -> Result<bool, UserError> {
    let side = Side::parse(&party)
        .ok_or_else(|| UserError::internal(format!("Unknown party: '{}' (expected 'you' or 'them')", party)))?;
    let config: crate::audio::PartyAudioConfig =
        serde_json::from_str(&config).map_err(|e| UserError::internal(format!("Invalid party config: {e}")))?;
    let skip_you_stt = skip_you_stt.unwrap_or(false);
    let state = app.state::<AppState>();

    // Question detection follows the side's language: right away when the browser runs its
    // speech recognition (no Rust provider restarts), else once the new provider is running.
    let speaker = if side == Side::You { "You" } else { "Them" };
    let side_language = question_output_language(&config, &get_stt_language(&state));
    if uses_frontend_stt(&config) {
        set_question_language(&state, speaker, &side_language);
    }

    let capturing = state
        .audio
        .lock()
        .map(|guard| guard.as_ref().is_some_and(|mgr| mgr.is_capturing()))
        .unwrap_or(false);
    // An in-person meeting runs no "You" provider; Web Speech runs in the frontend.
    if !capturing || (side == Side::You && skip_you_stt) || uses_frontend_stt(&config) {
        return Ok(false);
    }
    let (role, label) = match side {
        Side::You => ("You", "You"),
        Side::Them => (if skip_you_stt { "Room" } else { "Them" }, "Them"),
    };

    let created = create_stt_provider_for_party(&config, &state, &app, role).await;
    let running_refusal = state
        .auto_refusals
        .lock()
        .ok()
        .and_then(|refusals| refusals[side.index()].clone());
    let Some(provider) = resolve_language_swap(created, running_refusal.as_deref(), false)? else {
        return Ok(false);
    };
    let Some(sender) = state.side_swap.lock().ok().and_then(|slot| slot.clone()) else {
        return Ok(false);
    };
    let muted_flag = match side {
        Side::You => state.you_muted.clone(),
        Side::Them => state.them_muted.clone(),
    };

    crate::stt::emit_stt_debug(&app, "info", "stt", &format!(
        "[{}] Language change: restarting only this side's STT ({})",
        role, config.stt_provider
    ));
    let answer = side_swap::swap_side_provider(&sender, side, provider, &muted_flag)
        .await
        .into_answer();
    match &answer {
        Ok(true) => {
            set_question_language(&state, speaker, &side_language);
            log::info!("'{}' STT restarted for a language change", label);
            crate::stt::emit_stt_debug(&app, "info", "stt",
                &format!("'{}' STT restarted: {}", label, config.stt_provider));
            // The overlay's language picker waits for a status of this side. Not every
            // provider reports one when it starts (the batch ones don't), so say it here.
            let _ = app.emit(
                "stt_connection_status",
                swap_status_event(&config.stt_provider, label, muted_flag.load(Ordering::Relaxed)),
            );
        }
        // The side has no STT now: the caller restarts the whole capture.
        Err(e) => {
            log::warn!("Failed to restart '{}' STT: {}", label, e);
            crate::stt::emit_stt_debug(&app, "error", "stt",
                &format!("'{}' STT failed to restart ({}): restarting the capture", label, e));
        }
        Ok(false) => {}
    }
    answer.map_err(UserError::from)
}

/// The `stt_connection_status` event for a side whose provider was just swapped:
/// connected, or paused while the side is muted (a muted provider holds no stream).
/// `label` is "You" or "Them" ("Them" is the room in an in-person meeting).
fn swap_status_event(provider: &str, label: &str, muted: bool) -> serde_json::Value {
    serde_json::json!({
        "provider": provider,
        "party": label,
        "status": if muted { "paused" } else { "connected" },
        "message": "Restarted for a language change",
    })
}

/// Get the current mute status for both sources.
#[command]
pub async fn get_mute_status(app: AppHandle) -> Result<String, UserError> {
    let state = app.state::<AppState>();
    let status = serde_json::json!({
        "you": state.you_muted.load(Ordering::Relaxed),
        "them": state.them_muted.load(Ordering::Relaxed),
    });
    serde_json::to_string(&status).map_err(UserError::internal)
}


#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::{PartyAudioConfig, PartyRole};

    #[test]
    fn a_stop_ends_the_monitor_run_and_a_new_start_ends_the_one_before() {
        let run = std::sync::atomic::AtomicU64::new(0);
        let first = next_monitor_run(&run);
        assert!(monitor_run_is_current(&run, first));
        // Closing the tab: the running thread sees it is no longer current.
        next_monitor_run(&run);
        assert!(!monitor_run_is_current(&run, first));
        // Opening it again: only the newest thread keeps going.
        let second = next_monitor_run(&run);
        let third = next_monitor_run(&run);
        assert!(!monitor_run_is_current(&run, second));
        assert!(monitor_run_is_current(&run, third));
    }
    use crate::stt::provider::{TranscriptResult, TurnSignal};

    fn output(turn: Option<TurnSignal>) -> AccumulatorOutput {
        AccumulatorOutput {
            question_context: None,
            context_only: false,
            id: "acc_1".into(),
            text: "What would you do?".into(),
            speaker: "Them".into(),
            speaker_tag: None,
            timestamp_ms: 5,
            is_final: true,
            confidence: 1.0,
            turn,
        }
    }

    #[test]
    fn a_line_carries_its_turn_signal_only_when_it_has_one() {
        let seg = accumulator_segment_json("them_x_acc_1", "Them", &output(Some(TurnSignal::End)));
        assert_eq!(seg["turn"], "end");
        assert_eq!(seg["text"], "What would you do?");
        let plain = accumulator_segment_json("them_x_acc_1", "Them", &output(None));
        assert!(plain.get("turn").is_none());
    }

    #[test]
    fn review_split_question_context_crosses_display_ids_once() {
        use crate::stt::segment_accumulator::SegmentAccumulator;
        let mut accumulator = SegmentAccumulator::new(3000);
        for (first, second, expected) in [
            ("Tell", "me about the migration.", "Tell me about the migration."),
            ("ስለ ሥራው", "ምን ታስባለህ፧", "ስለ ሥራው ምን ታስባለህ፧"),
        ] {
            let make = |text: &str, start, id: &str| TranscriptResult {
                text: text.into(), is_final: true, confidence: 1.0, timestamp_ms: start,
                duration_ms: Some(1000), speaker: Some("Them".into()), language: None,
                segment_id: Some(id.into()), speaker_tag: None, turn: Some(TurnSignal::End),
            };
            let a = accumulator.feed_result(make(first, 1000, "google_first")).pop().unwrap();
            let b = accumulator.feed_result(make(second, 3800, "google_second")).pop().unwrap();
            assert_ne!(a.id, b.id);
            assert_eq!(b.text, second);
            assert_eq!(accumulator_segment_json(&b.id, "Them", &b)["question_context"], expected);
            let mut engine = crate::intelligence::IntelligenceEngine::new();
            engine.note_them_line(&a.id, &a.text, true);
            engine.push_accumulated_transcript(&a, "Them", &a.id);
            engine.note_them_line(&b.id, b.question_context.as_deref().unwrap(), true);
            let detected = engine.push_accumulated_transcript(&b, "Them", &b.id);
            assert!(detected.iter().any(|q| q.text.contains(expected)), "{detected:?}");
            accumulator = SegmentAccumulator::new(3000);
        }
    }

    #[test]
    fn automatic_language_detection_is_limited_to_compatible_providers_and_models() {
        use crate::stt::provider::STTProviderType;

        // The same table src/lib/sttLanguages.test.ts reads.
        let table: serde_json::Value =
            serde_json::from_str(include_str!("../../../src/lib/autoDetectCases.json")).unwrap();
        for (model, label) in table["deepgramLabels"].as_object().unwrap() {
            assert_eq!(deepgram_model_label(model), label.as_str().unwrap(), "{model}");
        }
        for (model, label) in table["whisperLabels"].as_object().unwrap() {
            assert_eq!(whisper_model_label(model), label.as_str().unwrap(), "{model}");
        }
        let cases = table["cases"].as_array().unwrap();
        assert!(cases.len() > 20);
        for case in cases {
            let provider = case["provider"].as_str().unwrap();
            let model = case["model"].as_str().unwrap();
            let expected = case["supported"].as_bool().unwrap();
            let kind = STTProviderType::from_str(provider).expect(provider);
            assert_eq!(supports_auto_language(&kind, model), expected, "{provider} / {model}");
            let result = validate_auto_language_provider(&kind, model, "You");
            assert_eq!(result.is_ok(), expected, "{provider} / {model}");
            if let Err(error) = result {
                // A Whisper model is named by its model; any other provider by its own name.
                match case["whisperModel"].as_str() {
                    Some(label) => {
                        assert_eq!(error.code, "stt.autoDetect.refusedWhisper", "{provider} / {model}");
                        assert_eq!(error.params["model"], label);
                    }
                    None => {
                        assert_eq!(error.code, "stt.autoDetect.refused", "{provider}");
                        assert_eq!(error.params["name"], case["name"].as_str().unwrap());
                    }
                }
                assert_eq!(error.params["side"], "You");
            }
        }

        // Advice never points a failing Whisper model at "Whisper" in general: its own code has its own advice.
        let whisper = validate_auto_language_provider(&STTProviderType::WhisperCpp, "distil-large-v3", "Them")
            .unwrap_err();
        assert!(whisper.message.ends_with("Choose a multilingual Whisper model (Tiny, Base, Small, Medium or Large v3 Turbo), or pick a language."), "{whisper}");
        let web = validate_auto_language_provider(&STTProviderType::WebSpeech, "", "You").unwrap_err();
        assert!(web.message.ends_with("Choose Deepgram Nova-3, Parakeet TDT 0.6B v3, Groq Whisper or Whisper API for that side, or pick a language."), "{web}");
        assert_eq!(resolve_parakeet_model_id("small"), "parakeet-tdt-0.6b-v3-int8");
        assert_eq!(
            resolve_parakeet_model_id("parakeet-tdt-ctc-110m-int8"),
            "parakeet-tdt-ctc-110m-int8"
        );
        assert_eq!(resolve_parakeet_model_id("orukeet-v0.1.0-int8"), "orukeet-v0.1.0-int8");
    }

    #[test]
    fn azure_mai_streaming_is_selectable_and_supports_auto_detect() {
        use crate::stt::provider::{list_available_providers, STTProviderType};

        let provider = STTProviderType::from_str(crate::stt::azure_mai_streaming::ID).unwrap();
        assert_eq!(provider, STTProviderType::AzureMaiStreaming);
        assert_eq!(provider.as_str(), crate::stt::azure_mai_streaming::ID);
        assert!(supports_auto_language(&provider, ""));
        assert!(check_auto_language("auto", &provider, None, None, "Them").is_ok());

        let selector_entry = list_available_providers()
            .into_iter()
            .find(|entry| entry.provider_type == crate::stt::azure_mai_streaming::ID)
            .expect("MAI provider is advertised to the provider selector");
        assert_eq!(selector_entry.name, "Azure MAI Streaming");
        assert!(selector_entry.requires_api_key);
        assert!(!selector_entry.is_local);
        assert!(selector_entry.supported_languages.iter().any(|language| language == "auto"));
    }

    #[test]
    fn accumulator_clear_is_an_empty_interim_update_payload() {
        let mut clear = output(None);
        clear.text.clear();
        clear.is_final = false;

        let segment = accumulator_segment_json("them_x_acc_1", "Them", &clear);
        assert_eq!(segment["text"], "");
        assert_eq!(segment["is_final"], false);
    }

    #[test]
    fn every_auto_detect_refusal_has_a_refusal_code_and_a_side() {
        for error in [
            validate_auto_language_provider(&crate::stt::provider::STTProviderType::AzureSpeech, "", "You")
                .unwrap_err(),
            whisper_auto_refusal("ggml-base.en.bin", "Them"),
            parakeet_ctc_auto_refusal("You"),
        ] {
            assert!(is_auto_refusal(&error), "{error}");
            assert!(error.params.contains_key("side"), "{error}");
        }
        let whisper = whisper_auto_refusal("ggml-base.en.bin", "Them");
        assert_eq!((whisper.code.as_str(), whisper.params["model"].as_str()), ("stt.autoDetect.refusedWhisper", Some("base.en")));
        assert!(whisper.message.contains("the base.en Whisper model, used for Them"));
        // Other failures are not refusals.
        assert!(!is_auto_refusal(&UserError::new("stt.autoDetect.needsSeparateSetup")));
        assert!(!is_auto_refusal(&UserError::raw("Deepgram key missing")));
    }

    /// What `create_stt_provider_for_party` checks for a side before it creates the provider.
    fn auto_check(side: &PartyAudioConfig, shared: &str, role: &str) -> Result<(), UserError> {
        let provider = crate::stt::provider::STTProviderType::from_str(&side.stt_provider).unwrap();
        check_auto_language(
            &side.effective_language(shared),
            &provider,
            side.local_model_id.as_deref(),
            Some("nova-3"),
            role,
        )
    }

    #[test]
    fn auto_detect_is_checked_with_each_sides_own_language() {
        let mut you = party("web_speech", "default", true);
        let mut them = party("web_speech", "default", false);
        // Shared language is Auto-detect, no side has its own: both are refused.
        assert_eq!(auto_check(&you, "auto", "You").unwrap_err().code, "stt.autoDetect.refused");
        assert!(auto_check(&them, "auto", "Them").is_err());
        // "You" speaks English: no Auto-detect, so no refusal for You; Them still is.
        you.language = Some("en-US".into());
        assert!(auto_check(&you, "auto", "You").is_ok());
        assert_eq!(auto_check(&them, "auto", "Them").unwrap_err().params["side"], "Them");
        // A fixed shared language with Auto-detect on one side only refuses that side.
        them.language = Some("auto".into());
        assert!(auto_check(&you, "es-ES", "You").is_ok());
        assert_eq!(auto_check(&them, "es-ES", "Room").unwrap_err().params["side"], "Room");
        // A provider that can detect the language passes with Auto-detect on its side.
        them.stt_provider = "groq_whisper".into();
        assert!(auto_check(&them, "es-ES", "Them").is_ok());
        // The refusal for one side is the kind a swap tolerates or reports, per side.
        let refusal = auto_check(&party("web_speech", "d", true), "auto", "You").unwrap_err();
        let side = resolve_side::<u8>(Err(refusal), false, None, false).unwrap();
        assert!(side.provider.is_none() && side.announce);
    }

    #[test]
    fn each_side_resolves_its_own_language() {
        let mut you = party("deepgram", "default", true);
        let mut them = party("deepgram", "default", false);
        you.language = Some("en-US".into());
        them.language = Some("es-ES".into());
        assert_eq!(you.effective_language("fr-FR"), "en-US");
        assert_eq!(them.effective_language("fr-FR"), "es-ES");
        // A saved config from before this setting has none: both follow the shared language.
        you.language = None;
        assert_eq!(you.effective_language("fr-FR"), "fr-FR");
    }

    #[test]
    fn a_provider_that_works_passes_through() {
        let side = resolve_side(Ok(Some(1)), false, None, false).unwrap();
        assert_eq!((side.provider, side.refusal, side.announce), (Some(1), None, false));
    }

    #[test]
    fn a_refusal_at_a_start_goes_without_stt_and_is_announced() {
        let refusal = parakeet_ctc_auto_refusal("You");
        let side = resolve_side::<u8>(Err(refusal.clone()), false, None, false).unwrap();
        assert_eq!((side.provider, side.refusal, side.announce), (None, Some(refusal), true));
    }

    #[test]
    fn a_swap_tolerates_the_refusal_a_side_already_runs_under_without_a_word() {
        let refusal = parakeet_ctc_auto_refusal("You");
        let side = resolve_side::<u8>(Err(refusal.clone()), true, Some(&refusal.message), false).unwrap();
        assert_eq!((side.provider, side.refusal, side.announce), (None, Some(refusal), false));
    }

    #[test]
    fn a_swap_with_a_new_refusal_is_an_error() {
        let old = parakeet_ctc_auto_refusal("You");
        let new = whisper_auto_refusal("distil-large-v3", "You");
        assert_eq!(resolve_side::<u8>(Err(new.clone()), true, Some(&old.message), false).err(), Some(new.clone()));
        assert_eq!(resolve_side::<u8>(Err(new.clone()), true, None, false).err(), Some(new));
    }

    #[test]
    fn a_swapped_side_reports_a_status_the_overlay_picker_clears_on() {
        let event = swap_status_event("deepgram", "Them", false);
        assert_eq!(event["party"], "Them");
        assert_eq!(event["status"], "connected");
        assert_eq!(event["provider"], "deepgram");
        assert_eq!(swap_status_event("deepgram", "You", true)["status"], "paused");
    }

    #[test]
    fn a_language_change_restarts_a_side_that_still_has_a_provider() {
        assert_eq!(resolve_language_swap(Ok(Some(7u8)), None, false), Ok(Some(7)));
        // Provider and model are the same, only the language changed: Auto-detect on a
        // provider that can't do it is refused with that side's own words.
        let mut them = party("azure_speech", "default", false);
        them.language = Some("auto".into());
        let refusal = auto_check(&them, "en-US", "Them").unwrap_err();
        assert!(is_auto_refusal(&refusal));
        assert_eq!(resolve_language_swap::<u8>(Err(refusal.clone()), None, false), Err(refusal.clone()));
        // The side's own language wins over a shared Auto-detect it was not on.
        them.language = Some("es-ES".into());
        assert!(auto_check(&them, "auto", "Them").is_ok());
    }

    #[test]
    fn a_language_change_goes_on_to_a_full_swap_when_the_side_has_no_provider() {
        // No model, Web Speech: nothing for Rust to restart.
        assert_eq!(resolve_language_swap::<u8>(Ok(None), None, false), Ok(None));
        // The refusal the side already runs under is tolerated silently, like in a full swap.
        let refusal = parakeet_ctc_auto_refusal("Them");
        assert_eq!(resolve_language_swap::<u8>(Err(refusal.clone()), Some(&refusal.message), false), Ok(None));
        // Any other error stays an error.
        assert!(resolve_language_swap::<u8>(Err("Deepgram key missing".into()), None, false).is_err());
    }

    #[test]
    fn a_language_change_into_a_new_refusal_is_an_error_before_anything_stops() {
        let old = parakeet_ctc_auto_refusal("You");
        let new = whisper_auto_refusal("distil-large-v3", "You");
        assert_eq!(resolve_language_swap::<u8>(Err(new.clone()), Some(&old.message), false), Err(new.clone()));
        assert_eq!(resolve_language_swap::<u8>(Err(new.clone()), None, false), Err(new));
    }

    #[test]
    fn a_swap_tolerates_a_refusal_for_a_web_speech_side_the_frontend_already_stopped() {
        let refusal = auto_refusal("Web Speech", "You");
        // Not the side's running refusal, but its frontend told the user: not an error.
        let side = resolve_side::<u8>(Err(refusal.clone()), true, None, true).unwrap();
        assert_eq!((side.provider, side.refusal, side.announce), (None, Some(refusal.clone()), false));
        // At a start it is still announced.
        let started = resolve_side::<u8>(Err(refusal.clone()), false, None, true).unwrap();
        assert!(started.announce);
        // Other errors stay errors.
        assert!(resolve_side::<u8>(Err("Deepgram key missing".into()), true, None, true).is_err());

        // A later swap changing the other side still goes through, with the same refusal remembered.
        let you = Err(refusal.clone());
        let them: Result<Option<u8>, UserError> = Ok(None);
        let (you_side, them_side) =
            resolve_sides::<u8, u8>(you, them, true, &[Some(refusal.message.clone()), None], [true, false]).unwrap();
        assert_eq!(you_side.refusal, Some(refusal.clone()));
        assert!(!you_side.announce && them_side.refusal.is_none());

        // Another provider's refusal on a swap is still an error.
        let azure = auto_refusal("Azure Speech", "You");
        assert!(resolve_side::<u8>(Err(azure), true, None, false).is_err());
    }

    #[test]
    fn only_web_speech_on_a_microphone_is_frontend_stt() {
        assert!(uses_frontend_stt(&party("web_speech", "default", true)));
        assert!(!uses_frontend_stt(&party("web_speech", "Speakers", false)));
        assert!(!uses_frontend_stt(&party("windows_native", "default", true)));
    }

    #[test]
    fn the_auto_detect_check_looks_at_the_sides_model() {
        use crate::stt::provider::STTProviderType as P;
        // Not Auto-detect: never a refusal, whatever the provider.
        assert!(check_auto_language("es-ES", &P::WebSpeech, None, None, "You").is_ok());
        // Deepgram depends on the shared model, Whisper and Parakeet on the side's own.
        assert!(check_auto_language("auto", &P::Deepgram, None, Some("nova-3"), "Them").is_ok());
        assert!(check_auto_language("AUTO", &P::Deepgram, None, Some("flux-general-en"), "Them").is_err());
        assert!(check_auto_language("auto", &P::WhisperCpp, Some("base.en"), None, "You").is_err());
        assert!(check_auto_language("auto", &P::WhisperCpp, Some("small"), None, "You").is_ok());
        assert!(check_auto_language("auto", &P::ParakeetTdt, None, None, "Room").is_ok());
        assert!(check_auto_language("auto", &P::ParakeetTdt, Some("parakeet-tdt-ctc-110m-int8"), None, "Room")
            .unwrap_err()
            .params["side"]
            == "Room");
    }

    #[test]
    fn ort_streaming_detects_the_language_only_with_the_multilingual_nemotron() {
        use crate::stt::provider::STTProviderType as P;
        let multilingual = Some("nemotron-3.5-asr-streaming-0.6b-560ms");
        assert!(check_auto_language("auto", &P::OrtStreaming, multilingual, None, "You").is_ok());
        assert!(check_auto_language("auto", &P::OrtStreaming, Some("nemotron-speech-streaming-en-0.6b-560ms"), None, "You").is_err());
        assert!(check_auto_language("auto", &P::OrtStreaming, Some("zipformer-en-20M"), None, "You").is_err());
        // No model chosen yet: the default zipformer, which is English.
        assert!(check_auto_language("auto", &P::OrtStreaming, None, None, "Them").is_err());
        // A named language needs no detection.
        assert!(check_auto_language("es-ES", &P::OrtStreaming, Some("zipformer-en-20M"), None, "Them").is_ok());
    }

    #[test]
    fn other_errors_stay_errors_at_a_start_and_in_a_swap() {
        for was_capturing in [false, true] {
            assert!(resolve_side::<u8>(Err("Deepgram key missing".into()), was_capturing, None, false).is_err());
        }
    }

    #[test]
    fn a_swap_refused_for_both_sides_names_both_and_a_real_error_wins() {
        let you = parakeet_ctc_auto_refusal("You");
        let them = auto_refusal("Azure Speech", "Them");
        let none = [None, None];
        let both = resolve_sides::<u8, u8>(Err(you.clone()), Err(them.clone()), true, &none, [false; 2]).err().unwrap();
        assert_eq!((both.code.as_str(), both.params["side"].as_str(), both.params["otherSide"].as_str()), ("stt.autoDetect.refusedBoth", Some("You"), Some("Them")));
        assert!(both.message.contains("chosen for You and Them"), "{both}");
        // The side already running without STT isn't part of it: only the new refusal is reported.
        let known = [Some(you.message.clone()), None];
        assert_eq!(resolve_sides::<u8, u8>(Err(you.clone()), Err(them.clone()), true, &known, [false; 2]).err(), Some(them.clone()));
        // A real error is reported rather than a refusal.
        assert_eq!(
            resolve_sides::<u8, u8>(Err(you), Err("Deepgram key missing".into()), true, &none, [false; 2]).err(),
            Some(UserError::raw("Deepgram key missing"))
        );
    }

    #[test]
    fn the_start_toast_is_one_short_sentence_per_announced_side() {
        let you = auto_refusal("Web Speech", "You");
        let room = whisper_auto_refusal("ggml-base.en.bin", "Room");
        let one = start_warnings(&[("You", Some(you.clone())), ("Room", None)]);
        assert_eq!(one.len(), 1);
        assert_eq!(one[0].code, "stt.autoDetect.notTranscribed");
        assert_eq!(
            one[0].message,
            "You won't be transcribed: Web Speech can't detect the language. Change it in Audio & Devices or pick a language."
        );
        let both = start_warnings(&[("You", Some(you)), ("Room", Some(room))]);
        assert_eq!(both.len(), 2);
        assert_eq!(both[1].code, "stt.autoDetect.notTranscribedWhisper");
        assert!(both[1].message.contains("Room won't be transcribed: the base.en Whisper model can't detect the language."), "{}", both[1]);
        assert!(start_warnings(&[("You", None), ("Them", None)]).is_empty());
        for warning in &both {
            for sentence in warning.message.split(". ") {
                assert!(sentence.split_whitespace().count() <= 22, "{sentence}");
            }
        }
    }

    #[test]
    fn whisper_auto_support_includes_multilingual_models_only() {
        assert!(is_multilingual_whisper_model("tiny"));
        assert!(is_multilingual_whisper_model("ggml-small.bin"));
        assert!(is_multilingual_whisper_model("large-v3-turbo"));
        assert!(!is_multilingual_whisper_model("distil-large-v3"));
        assert!(!is_multilingual_whisper_model("ggml-distil-large-v3.bin"));
        assert!(!is_multilingual_whisper_model("ggml-base.en.bin"));
    }

    #[test]
    fn a_line_straight_from_a_provider_carries_its_turn_signal() {
        let result = TranscriptResult {
            text: "Hello".into(),
            is_final: false,
            confidence: 0.8,
            timestamp_ms: 7,
            speaker: Some("You".into()),
            language: None,
            segment_id: None,
            duration_ms: None,
            speaker_tag: None,
            turn: Some(TurnSignal::EagerEnd),
        };
        let seg = result_segment_json("you_x_1", "User", &result);
        assert_eq!((seg["turn"].as_str(), seg["speaker"].as_str()), (Some("eager_end"), Some("User")));
        let plain = result_segment_json("you_x_1", "User", &TranscriptResult { turn: None, ..result });
        assert!(plain.get("turn").is_none());
    }

    fn party(stt_provider: &str, device_id: &str, is_input_device: bool) -> PartyAudioConfig {
        PartyAudioConfig {
            role: PartyRole::You,
            device_id: device_id.to_string(),
            is_input_device,
            stt_provider: stt_provider.to_string(),
            local_model_id: None,
            gigaam_context_ms: None,
            language: None,
        }
    }

    /// Web Speech and Windows Speech hear only the OS default mic, so a
    /// non-default input device needs the default switched to it.
    #[test]
    fn default_mic_override_only_for_speech_engines_on_a_chosen_mic() {
        let headset = "Microphone (Logi USB Headset H340)";
        assert!(needs_default_mic_override(&party("web_speech", headset, true), false));
        assert!(needs_default_mic_override(&party("windows_native", headset, true), false));
        // Every other provider reads NexQ's own capture of the chosen device.
        assert!(!needs_default_mic_override(&party("cartesia", headset, true), false));
        assert!(!needs_default_mic_override(&party("parakeet_tdt", headset, true), false));
        // Already the default, or an output device: nothing to switch.
        assert!(!needs_default_mic_override(&party("web_speech", "default", true), false));
        assert!(!needs_default_mic_override(&party("web_speech", "Speakers (Realtek)", false), false));
    }

    /// In an in-person meeting "You" isn't transcribed, so its engine choice
    /// must not move the Windows default mic.
    #[test]
    fn a_skipped_party_never_switches_the_default_mic() {
        let headset = "Microphone (Logi USB Headset H340)";
        assert!(!needs_default_mic_override(&party("web_speech", headset, true), true));
        assert!(!needs_default_mic_override(&party("windows_native", headset, true), true));
    }

    #[test]
    fn google_question_language_follows_the_line() {
        let config = party("google_live", "default", false);
        let mut engine = crate::intelligence::IntelligenceEngine::new();
        engine.set_side_language("Them", &question_output_language(&config, "de-DE"));
        for (language, text) in [("en", "What should we do?"), ("am", "ምን እናድርግ፧")] {
            engine.note_reported_language("Them", language);
            assert!(!engine.push_transcript(text.into(), "Them".into(), 1000, true).is_empty());
        }
    }

}

#[cfg(test)]
mod capture_drain_tests {
    #[tokio::test]
    async fn a_device_change_leaves_a_draining_capture_for_the_end_of_the_meeting() {
        use crate::state::CaptureDrain;
        let (first_tx, first) = tokio::sync::oneshot::channel();
        let (second_tx, second) = tokio::sync::oneshot::channel();
        let drains = tokio::sync::Mutex::new(vec![
            CaptureDrain { done: first, required: false },
            CaptureDrain { done: second, required: true },
        ]);
        second_tx.send(()).unwrap();
        // The change does not wait for the first one, which is still busy.
        assert!(super::wait_for_drains(&drains, |d| d.required).await.is_ok());
        assert_eq!(drains.lock().await.len(), 1);
        // The end of the meeting does.
        let end = super::wait_for_drains(&drains, |_| true);
        tokio::pin!(end);
        assert!(tokio::time::timeout(std::time::Duration::from_millis(50), &mut end).await.is_err());
        first_tx.send(()).unwrap();
        assert!(end.await.is_ok());
        assert!(drains.lock().await.is_empty());
    }


    use super::*;
    use crate::state::CaptureDrain;

    /// What waiting gives for a capture whose lines came (`Some(true)`), failed (`Some(false)`)
    /// or are still being worked on (`None`).
    async fn wait(lines: Option<bool>, required: bool, goes_on: bool) -> Result<(), UserError> {
        let state = AppState::new();
        let (tx, done) = tokio::sync::oneshot::channel();
        store_capture_drain(&state, CaptureDrain { done, required }).await.unwrap();
        let mut pending = Some(tx);
        if let Some(came) = lines {
            let tx = pending.take().unwrap();
            if came {
                tx.send(()).unwrap();
            }
        }
        wait_for_capture_drain(&state, goes_on).await
    }

    #[tokio::test(start_paused = true)]
    async fn last_words_that_never_come_do_not_keep_a_meeting_from_ending() {
        let started = tokio::time::Instant::now();
        assert!(wait(Some(true), false, false).await.is_ok());
        assert!(wait(Some(false), false, false).await.is_ok());
        assert_eq!(started.elapsed().as_secs(), 0);
        assert!(wait(None, false, false).await.is_ok());
        assert_eq!(started.elapsed(), CAPTURE_DRAIN_TIMEOUT, "it did wait for them");
    }

    #[tokio::test(start_paused = true)]
    async fn a_side_too_slow_with_its_last_words_does_not_fail_the_mai_side() {
        let done = || vec![tokio::spawn(async {})];
        let stuck = || vec![tokio::spawn(std::future::pending::<()>())];
        assert!(drain_both(done(), stuck()).await);
        assert!(drain_both(vec![], stuck()).await);
        assert!(!drain_both(stuck(), done()).await);
    }

    #[tokio::test(start_paused = true)]
    async fn a_meeting_that_goes_on_only_waits_for_required_lines() {
        let started = tokio::time::Instant::now();
        assert!(wait(None, false, true).await.is_ok());
        assert_eq!(started.elapsed().as_secs(), 0);
        assert_eq!(wait(None, true, true).await.unwrap_err().code, "stt.maiDrainTimeout");
        assert_eq!(wait(Some(false), true, false).await.unwrap_err().code, "stt.maiDrainStopped");
    }
}
