pub mod device_default;
pub mod capture_common;
pub mod capture_supervisor;
pub mod device_manager;
pub mod echo_cancel;
pub mod encoder;
pub mod mic_capture;
pub mod per_app;
#[cfg(target_os = "windows")]
pub mod process_loopback;
pub mod recorder;
pub mod recording_decode;
pub mod recording_format;
pub mod recording_mixer;
pub mod resampler;
#[cfg(target_os = "windows")]
pub mod session_meters;
pub mod session_monitor;
pub mod side_swap;
pub mod system_capture;
pub mod vad;
pub mod waveform;

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tokio::sync::mpsc;

use crate::audio::capture_supervisor::{
    CaptureCounters, CaptureKind, SideHandle, SideSpec, StatusSink, SystemClock, START_TIMEOUT,
};
use crate::audio::recorder::SharedRecorder;
use crate::audio::recording_format::RecordingLayout;
use crate::audio::vad::VoiceActivityDetector;

// ── Two-Party Model Types ──

/// Which side of the meeting this party represents.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum PartyRole {
    You,
    Them,
}

/// Per-party audio + STT configuration.
/// Each party independently selects an audio device and an STT provider.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PartyAudioConfig {
    pub role: PartyRole,
    pub device_id: String,
    pub is_input_device: bool,
    /// "web_speech" | "whisper_cpp" | "deepgram" | "whisper_api" | "azure_speech" | "groq_whisper" | "cartesia"
    pub stt_provider: String,
    /// Model ID for local STT engines (e.g., "base", "small", "medium").
    /// Only used when stt_provider is a local engine like "whisper_cpp".
    #[serde(default)]
    pub local_model_id: Option<String>,
    /// GigaAM v4 chunk duration for this source; absent means 160 ms.
    #[serde(default)]
    pub gigaam_context_ms: Option<u32>,
    /// Transcription language for this side only (e.g. "es-ES", or "auto").
    /// None or empty means the shared transcription language. Configs saved by
    /// older versions don't have it, hence the default.
    #[serde(default)]
    pub language: Option<String>,
}

impl PartyAudioConfig {
    /// The language this side is transcribed in: its own when it has one,
    /// otherwise the shared transcription language.
    pub fn effective_language(&self, shared: &str) -> String {
        self.own_language().unwrap_or(shared).to_string()
    }

    /// The language picked for this side alone, if any.
    pub fn own_language(&self) -> Option<&str> {
        self.language.as_deref().map(str::trim).filter(|own| !own.is_empty())
    }
}

/// Information about an active audio session on the system (per-app awareness).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioSessionInfo {
    pub pid: u32,
    pub process_name: String,
    pub display_name: String,
    pub device_name: String,
    pub is_active: bool,
}

/// Where "Them" listens when it is an output device.
#[derive(Clone)]
struct ThemContext {
    tx: mpsc::Sender<AudioChunk>,
    on_status: StatusSink,
    device_id: String,
}

/// The captures that make up "Them" on an output: the full loopback (always
/// there: it is "Them" in all-audio mode and the echo reference otherwise) and,
/// for one app, that app's capture.
#[derive(Default)]
struct ThemOutput {
    sides: Vec<SideHandle>,
    #[cfg(target_os = "windows")]
    app: Option<process_loopback::AppCapture>,
}

/// Coordinates mic + system capture threads and manages audio lifecycle.
pub struct AudioCaptureManager {
    pub is_capturing: bool,
    pub recording_enabled: bool,
    /// One thread per capture side, each owning its stream and reopening it
    /// when its device goes away (see `capture_supervisor`). "Them" on an
    /// output is kept apart (`them_output`) so it can be switched alone.
    sides: Vec<SideHandle>,
    /// What "Them" captures on an output, and how to restart it alone.
    them_output: ThemOutput,
    /// Which audio "Them" listens to (see `per_app`), and where its status goes.
    them_source: per_app::ThemAudioSource,
    them_report: Option<per_app::StatusReporter>,
    /// The channel and device "Them" runs on, while it is an output.
    them_context: Option<ThemContext>,
    /// Xruns and rebuilds of "You" and "Them" in this capture, for the stats line.
    counters: (Arc<CaptureCounters>, Arc<CaptureCounters>),
    /// What didn't start as chosen (a missing device replaced by the default,
    /// or one side not captured at all). Taken by the caller to warn the user.
    warnings: Vec<String>,
    /// Active recorder (if recording is enabled)
    recorder: Option<SharedRecorder>,
    /// When a device change paused capture with the recorder kept open: the
    /// restart fills the gap with silence so the recording stays in time.
    recording_paused_at: Option<std::time::Instant>,
    /// Current meeting ID for recording file naming
    meeting_id: Option<String>,
    /// VAD for mic audio
    mic_vad: VoiceActivityDetector,
    /// VAD for system audio
    system_vad: VoiceActivityDetector,
    /// Recent mic audio level (for UI)
    mic_level: f32,
    /// Recent mic peak level
    mic_peak: f32,
    /// Recent system audio level (for UI)
    system_level: f32,
    /// Recent system peak level
    system_peak: f32,
    // -- Audio test state --
    /// Temporary test stream for mic device testing
    pub test_stream: Option<cpal::Stream>,
    /// Temporary test thread for system audio (WASAPI loopback) testing
    pub test_system_thread: Option<std::thread::JoinHandle<()>>,
    /// Stop flag for system audio test thread
    pub test_stop_flag: Arc<AtomicBool>,
    /// Whether any non-silent audio was detected during test
    pub test_audio_detected: Arc<AtomicBool>,
}

impl AudioCaptureManager {
    pub fn new() -> Self {
        Self {
            is_capturing: false,
            recording_enabled: false,
            sides: Vec::new(),
            them_output: ThemOutput::default(),
            them_source: per_app::ThemAudioSource::All,
            them_report: None,
            them_context: None,
            counters: Default::default(),
            warnings: Vec::new(),
            recorder: None,
            recording_paused_at: None,
            meeting_id: None,
            mic_vad: VoiceActivityDetector::new(),
            system_vad: VoiceActivityDetector::new(),
            mic_level: 0.0,
            mic_peak: 0.0,
            system_level: 0.0,
            system_peak: 0.0,
            test_stream: None,
            test_system_thread: None,
            test_stop_flag: Arc::new(AtomicBool::new(false)),
            test_audio_detected: Arc::new(AtomicBool::new(false)),
        }
    }

    /// Start capturing audio from both mic and system sources.
    ///
    /// `tx` is the channel where AudioChunks (with VAD applied) will be sent.
    /// The caller (typically the STT module) receives chunks from this channel.
    ///
    /// When `system_is_input` is true, the system device is an input device
    /// (e.g. a virtual cable like AudienceMix) — capture it via standard
    /// mic capture tagged as AudioSource::System instead of WASAPI loopback.
    ///
    /// Each side runs on its own thread, which reconnects it on its own when
    /// its device goes away and reports that through `on_status`.
    pub fn start_capture(
        &mut self,
        mic_device_id: &str,
        system_device_id: &str,
        system_is_input: bool,
        tx: mpsc::Sender<AudioChunk>,
        on_status: StatusSink,
    ) -> Result<(), String> {
        if self.is_capturing {
            return Err("Capture already in progress".to_string());
        }

        log::info!("Starting audio capture pipeline");
        self.warnings.clear();
        self.counters = Default::default();
        // Why "You" isn't captured, if the mic (and the default mic) failed.
        let mut mic_error: Option<String> = None;
        // Why "Them" isn't captured, if their device failed.
        let mut system_error: Option<String> = None;

        // Same-device optimization: when both parties use the same input device,
        // open ONE capture and duplicate chunks with both Mic + System tags.
        // This avoids two cpal streams contending for the same 256-slot channel.
        let same_device = system_is_input
            && !system_device_id.is_empty()
            && system_device_id != "default"
            && mic_device_id == system_device_id;

        if same_device {
            log::info!(
                "Same input device for mic & system ('{}') — single capture with dual tagging",
                mic_device_id
            );
            // Single capture that produces both Mic and System chunks
            let (side, _) = self
                .spawn_input(CaptureKind::Dual, mic_device_id, mic_capture::InputTags::Both, &tx, &on_status)
                .map_err(|errors| format!("Dual capture failed: {}", errors.join("; ")))?;
            self.sides.push(side);
            // One stream serves both sides: its xruns and rebuilds show on both stats lines.
            self.counters.1 = Arc::clone(&self.counters.0);
            log::info!("Dual-tagged capture started on shared device");
        } else {
            // Standard: separate mic capture, or the default mic when the chosen one fails.
            match self.spawn_input(
                CaptureKind::Mic,
                mic_device_id,
                mic_capture::InputTags::One(AudioSource::Mic),
                &tx,
                &on_status,
            ) {
                Ok((side, replaced)) => {
                    self.sides.push(side);
                    if replaced {
                        self.warnings.push(format!(
                            "Your microphone '{mic_device_id}' isn't available, so NexQ is using the default microphone."
                        ));
                    }
                    log::info!("Mic capture started");
                }
                Err(errors) => {
                    // Keep going: the other side may still be captured.
                    let e = match errors.as_slice() {
                        [chosen, default] => format!("{chosen}; the default microphone failed too: {default}"),
                        _ => errors.join("; "),
                    };
                    log::error!("Failed to start mic capture: {e}");
                    mic_error = Some(e);
                }
            }
        }

        // Start system audio capture (only if not already handled by same-device path)
        if same_device {
            // Already handled above — both Mic and System chunks from single stream
        } else if system_is_input {
            // "Them" is a different input device — capture tagged as System
            match self.spawn_input(
                CaptureKind::InputThem,
                system_device_id,
                mic_capture::InputTags::One(AudioSource::System),
                &tx,
                &on_status,
            ) {
                Ok((side, _)) => {
                    self.sides.push(side);
                    log::info!("System audio capture started via input device (tagged as System)");
                }
                Err(errors) => {
                    // Keep "You" running; the caller warns about the other side.
                    let e = errors.join("; ");
                    log::error!("System input capture failed: {e}. The other party won't be captured.");
                    system_error = Some(e);
                }
            }
        } else {
            // "Them" is what plays on an output: all of it, or one app's.
            self.them_context = Some(ThemContext {
                tx: tx.clone(),
                on_status: Arc::clone(&on_status),
                device_id: system_device_id.to_string(),
            });
            if let Err(e) = self.start_them_output() {
                log::error!("System output capture failed: {e}. The other party won't be captured.");
                system_error = Some(e);
            }
        }

        match (mic_error, system_error) {
            (Some(mic), Some(system)) => {
                self.stop_sides();
                return Err(format!("Couldn't capture any audio. Microphone: {mic}. Other side: {system}"));
            }
            (Some(mic), None) => self.warnings.push(format!(
                "Couldn't capture your microphone ({mic}). The other side is still transcribed."
            )),
            (None, Some(system)) => self.warnings.push(format!(
                "Couldn't capture the other side ({system}). Your microphone is still transcribed."
            )),
            (None, None) => {}
        }

        self.resume_or_start_recording();

        self.is_capturing = true;
        log::info!("Audio capture pipeline started");
        Ok(())
    }

    /// Start a supervised input-device side. Ok: its handle, and whether the
    /// default device stands in for the chosen one. Err: each device's error.
    fn spawn_input(
        &self,
        kind: CaptureKind,
        device_id: &str,
        tags: mic_capture::InputTags,
        tx: &mpsc::Sender<AudioChunk>,
        on_status: &StatusSink,
    ) -> Result<(SideHandle, bool), Vec<String>> {
        let (messages_tx, messages_rx) = capture_supervisor::side_channel();
        let opener = mic_capture::InputOpener {
            tx: tx.clone(),
            tags,
            side: kind.side(),
            errors: messages_tx.clone(),
        };
        let counters = match kind.side() {
            capture_supervisor::CaptureSide::You => &self.counters.0,
            capture_supervisor::CaptureSide::Them => &self.counters.1,
        };
        let (side, started) = capture_supervisor::spawn_side(
            SideSpec {
                kind,
                device_id: device_id.to_string(),
                opener,
                clock: SystemClock,
                counters: Arc::clone(counters),
                sink: Arc::clone(on_status),
                start_timeout: START_TIMEOUT,
            },
            (messages_tx, messages_rx),
        )?;
        if let Some(reason) = started.as_ref().and_then(|s| s.replaced.as_ref()) {
            log::warn!("Input '{device_id}' failed ({reason}); using the default input instead");
        }
        let replaced = started.is_some_and(|s| s.replaced.is_some());
        Ok((side, replaced))
    }

    /// Choose what "Them" listens to, before capture starts. `report` hears
    /// about the app being followed (quiet, closed) for as long as it runs.
    pub fn set_them_source(&mut self, source: per_app::ThemAudioSource, report: per_app::StatusReporter) {
        self.them_source = source;
        self.them_report = Some(report);
    }

    pub fn them_source(&self) -> &per_app::ThemAudioSource {
        &self.them_source
    }

    /// Start "Them" on the output: everything it plays, or one app (then the
    /// full loopback keeps running as the echo reference). Errors: why "Them"
    /// isn't captured.
    fn start_them_output(&mut self) -> Result<(), String> {
        let Some(ctx) = self.them_context.clone() else {
            return Err("Them has no output to capture".to_string());
        };
        let report = self.them_report.clone().unwrap_or_else(|| Arc::new(|_| {}));
        let mut source = self.them_source.clone();
        if source.is_per_app() {
            let support = per_app::support();
            if !support.supported {
                let reason = support.reason.unwrap_or_default();
                log::warn!("Per-app audio isn't available ({reason}); capturing all system audio");
                self.warnings.push(format!(
                    "Capturing one app's audio isn't available on this PC ({reason}), so NexQ is capturing all system audio."
                ));
                report(per_app::ThemSourceStatus::all(source.mode(), Some(reason)));
                source = per_app::ThemAudioSource::All;
            }
        }
        let route = source.is_per_app().then(|| Arc::new(per_app::ThemRoute::new(true)));

        // The full loopback. With one app followed it only feeds the echo
        // canceller, so its reconnects aren't news about the other side.
        let sink: StatusSink = match &route {
            Some(route) => {
                let (route, sink) = (Arc::clone(route), Arc::clone(&ctx.on_status));
                Arc::new(move |status| {
                    if route.full_is_them() {
                        sink(status)
                    } else {
                        log::debug!("Echo reference capture: {:?} on '{}'", status.state, status.device);
                    }
                })
            }
            None => Arc::clone(&ctx.on_status),
        };
        let (messages_tx, messages_rx) = capture_supervisor::side_channel();
        let opener = system_capture::OutputOpener {
            tx: ctx.tx.clone(),
            errors: messages_tx.clone(),
            route: route.clone(),
        };
        // A chosen output that isn't connected falls back to the default output.
        let (side, started) = capture_supervisor::spawn_side(
            SideSpec {
                kind: CaptureKind::Output,
                device_id: ctx.device_id.clone(),
                opener,
                clock: SystemClock,
                counters: Arc::clone(&self.counters.1),
                sink,
                start_timeout: START_TIMEOUT,
            },
            (messages_tx, messages_rx),
        )
        .map_err(|errors| errors.last().cloned().unwrap_or_default())?;
        self.them_output.sides.push(side);
        if let Some(reason) = started.and_then(|s| s.replaced) {
            log::warn!("Output '{}' failed ({reason}); capturing the default output instead", ctx.device_id);
            self.warnings.push(format!(
                "The other side's device '{}' isn't available, so NexQ is capturing your default output instead.",
                ctx.device_id
            ));
        }

        match route {
            None => {
                report(per_app::ThemSourceStatus::all("all", None));
                log::info!("System output audio capture started");
            }
            Some(route) => {
                #[cfg(target_os = "windows")]
                {
                    match process_loopback::spawn(process_loopback::AppCaptureSpec {
                        source: source.clone(),
                        tx: ctx.tx.clone(),
                        route: Arc::clone(&route),
                        report: Arc::clone(&report),
                    }) {
                        Ok(app) => self.them_output.app = Some(app),
                        Err(e) => {
                            // The full loopback stays "Them": nothing is lost, and the user is told.
                            log::warn!("{e}");
                            report(per_app::ThemSourceStatus::all(source.mode(), Some(e)));
                        }
                    }
                }
                #[cfg(not(target_os = "windows"))]
                drop(route);
                log::info!("System output audio capture started (source: {})", source.mode());
            }
        }
        Ok(())
    }

    /// Stop the captures that make up "Them" on an output (all asked first, then joined).
    fn stop_them_output(&mut self) {
        for side in &self.them_output.sides {
            side.request_stop();
        }
        #[cfg(target_os = "windows")]
        if let Some(app) = &self.them_output.app {
            app.request_stop();
        }
        for side in self.them_output.sides.drain(..) {
            side.join();
        }
        #[cfg(target_os = "windows")]
        if let Some(app) = self.them_output.app.take() {
            app.join();
        }
    }

    /// Change what "Them" listens to while a meeting runs. Only "Them"'s
    /// capture is replaced: speech-to-text, the recording and "You" go on, and
    /// the recording's mixer fills the moment between the two captures with
    /// silence. If the new source can't start, "Them" goes back to all audio.
    pub fn switch_them_source(&mut self, source: per_app::ThemAudioSource) -> Result<(), String> {
        if self.them_source == source && !self.them_output.sides.is_empty() {
            return Ok(());
        }
        self.them_source = source;
        if !self.is_capturing || self.them_context.is_none() {
            return Ok(()); // applies when capture starts (or never, on an input device)
        }
        self.stop_them_output();
        if let Err(first) = self.start_them_output() {
            log::warn!("Them: couldn't switch ({first}); going back to all system audio");
            self.them_source = per_app::ThemAudioSource::All;
            self.start_them_output().map_err(|e| format!("{first}; {e}"))?;
            return Err(first);
        }
        Ok(())
    }

    /// What didn't start as chosen, once (see `warnings`).
    pub fn take_warnings(&mut self) -> Vec<String> {
        std::mem::take(&mut self.warnings)
    }

    /// Xruns and rebuilds per side ("You", "Them") for the current capture.
    pub fn capture_counters(&self) -> (Arc<CaptureCounters>, Arc<CaptureCounters>) {
        (Arc::clone(&self.counters.0), Arc::clone(&self.counters.1))
    }

    /// Stop all audio capture.
    /// Returns (wav_path, start_time_ms) if a recording was active.
    ///
    /// `keep_recording` (a device change mid-meeting): the recorder stays
    /// open and the next `start_capture` keeps writing to it.
    pub fn stop_capture(&mut self, keep_recording: bool) -> Option<(std::path::PathBuf, u64)> {
        if self.is_capturing {
            self.stop_streams();
        }
        if keep_recording {
            if self.recorder.is_some() && self.recording_paused_at.is_none() {
                self.recording_paused_at = Some(std::time::Instant::now());
            }
            return None;
        }
        // Also when the restart after a device change failed: the recording
        // kept open for it is finalized here.
        self.recording_paused_at = None;
        self.stop_recording_internal()
    }

    fn stop_streams(&mut self) {
        log::info!("Stopping audio capture pipeline");

        // Each side drops its stream and cancels any pending reconnect.
        self.stop_sides();

        // Reset VADs
        self.mic_vad.reset();
        self.system_vad.reset();

        self.is_capturing = false;
        log::info!("Audio capture pipeline stopped");
    }

    /// Stop every side's thread (all asked first, then joined).
    fn stop_sides(&mut self) {
        for side in &self.sides {
            side.request_stop();
        }
        self.stop_them_output();
        for side in self.sides.drain(..) {
            side.join();
        }
        self.them_context = None;
    }

    /// Check if capture is active.
    pub fn is_capturing(&self) -> bool {
        self.is_capturing
    }

    /// Enable or disable recording to file.
    pub fn set_recording_enabled(&mut self, enabled: bool) {
        self.recording_enabled = enabled;

        if self.is_capturing {
            if enabled && self.recorder.is_none() {
                self.start_recording_internal();
            } else if !enabled && self.recorder.is_some() {
                self.stop_recording_internal();
            }
        }

        log::info!("Recording {}", if enabled { "enabled" } else { "disabled" });
    }

    /// Set the meeting ID for file naming.
    pub fn set_meeting_id(&mut self, meeting_id: String) {
        self.meeting_id = Some(meeting_id);
    }

    /// Process an audio chunk through VAD and optionally record it.
    /// Returns a new chunk with `is_speech` set correctly.
    pub fn process_chunk(&mut self, mut chunk: AudioChunk) -> AudioChunk {
        match chunk.source {
            AudioSource::Mic => {
                let vad_result = self.mic_vad.process_chunk(&chunk.pcm_data);
                chunk.is_speech = vad_result.is_speech;
                self.mic_level = vad_result.energy;
                self.mic_peak = vad::calculate_peak(&chunk.pcm_data);
            }
            AudioSource::System | AudioSource::SystemReference => {
                let vad_result = self.system_vad.process_chunk(&chunk.pcm_data);
                chunk.is_speech = vad_result.is_speech;
                self.system_level = vad_result.energy;
                self.system_peak = vad::calculate_peak(&chunk.pcm_data);
            }
            AudioSource::Room => {
                // In-person mode: Room audio uses the mic VAD pipeline but
                // reports levels as both mic and system (since it's a single shared source).
                let vad_result = self.mic_vad.process_chunk(&chunk.pcm_data);
                chunk.is_speech = vad_result.is_speech;
                self.mic_level = vad_result.energy;
                self.mic_peak = vad::calculate_peak(&chunk.pcm_data);
                // Mirror to system level so UI shows activity on both meters
                self.system_level = vad_result.energy;
                self.system_peak = self.mic_peak;
            }
        }

        // Note: Recording is handled by the processing loops in audio_commands.rs
        // (with proper mic/system mixing). process_chunk only handles VAD + levels.

        chunk
    }

    /// Flush the mic/system mix buffers to the recorder.
    /// When `force` is true, flush all remaining samples (used at recording end).
    /// Otherwise, only flush when both buffers have samples.
    /// Get the current audio levels for UI display.
    pub fn get_audio_levels(&self) -> (AudioLevel, AudioLevel) {
        (
            AudioLevel {
                source: AudioSource::Mic,
                level: self.mic_level,
                peak: self.mic_peak,
            },
            AudioLevel {
                source: AudioSource::System,
                level: self.system_level,
                peak: self.system_peak,
            },
        )
    }

    /// Get a clone of the shared recorder (for use in audio processing pipeline).
    pub fn get_recorder(&self) -> Option<SharedRecorder> {
        self.recorder.clone()
    }

    /// Start a device test capture. Returns a channel receiver for audio chunks.
    /// For input devices: opens a mic capture stream.
    /// For output devices: starts WASAPI loopback capture.
    pub fn start_test(
        &mut self,
        device_id: &str,
        is_input: bool,
    ) -> Result<mpsc::Receiver<AudioChunk>, String> {
        // Stop any existing test first
        self.stop_test();

        let (tx, rx) = mpsc::channel::<AudioChunk>(64);
        self.test_audio_detected.store(false, Ordering::SeqCst);

        if is_input {
            let stream = mic_capture::start_mic_capture(device_id, tx, AudioSource::Mic)?;
            self.test_stream = Some(stream);
            log::info!("Audio test started for input device: {}", device_id);
        } else {
            // For output devices, use WASAPI loopback on the selected device
            self.test_stop_flag.store(false, Ordering::SeqCst);
            let stop_flag = Arc::clone(&self.test_stop_flag);
            let dev_name = if device_id.is_empty() || device_id == "default" {
                None
            } else {
                Some(device_id.to_string())
            };
            match system_capture::start_system_capture_device(tx, stop_flag, dev_name) {
                Ok(handle) => {
                    self.test_system_thread = Some(handle);
                    log::info!("Audio test started for output device: {}", device_id);
                }
                Err(e) => {
                    return Err(format!("System audio test failed: {}", e));
                }
            }
        }

        Ok(rx)
    }

    /// Stop a running device test and return whether audio was detected.
    pub fn stop_test(&mut self) -> bool {
        // Stop mic test stream
        self.test_stream.take();

        // Stop system audio test thread
        self.test_stop_flag.store(true, Ordering::SeqCst);
        if let Some(thread) = self.test_system_thread.take() {
            let _ = thread.join();
        }

        let detected = self.test_audio_detected.load(Ordering::SeqCst);
        log::info!(
            "Audio test stopped, audio detected: {}",
            detected
        );
        detected
    }

    /// Start recording if enabled, or keep writing the one a device change
    /// kept open (a new recorder would replace the meeting's audio so far).
    fn resume_or_start_recording(&mut self) {
        if let (Some(rec), Some(paused_at)) = (&self.recorder, self.recording_paused_at.take()) {
            rec.write_samples(&gap_silence(paused_at.elapsed()));
        } else if self.recording_enabled && self.recorder.is_none() {
            self.start_recording_internal();
        }
    }

    fn start_recording_internal(&mut self) {
        let meeting_id = self
            .meeting_id
            .clone()
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

        match recorder::start_recording(&meeting_id) {
            Ok(handle) => {
                self.recorder = Some(SharedRecorder::new(handle));
                log::info!("Recording started for meeting: {}", meeting_id);
            }
            Err(e) => {
                log::error!("Failed to start recording: {}", e);
            }
        }
    }

    /// Stop the active recorder and return (wav_path, start_time_ms) if one was running.
    pub fn stop_recording_internal(&mut self) -> Option<(std::path::PathBuf, u64)> {
        if let Some(rec) = self.recorder.take() {
            let start_time_ms = rec.start_time_ms;
            match rec.stop() {
                Ok(path) => {
                    log::info!("Recording saved to: {}", path.display());
                    Some((path, start_time_ms))
                }
                Err(e) => {
                    log::error!("Failed to stop recording: {}", e);
                    None
                }
            }
        } else {
            None
        }
    }
}

impl Drop for AudioCaptureManager {
    fn drop(&mut self) {
        self.stop_capture(false);
    }
}

/// Silence for the time capture was paused by a device change (16 kHz, both
/// channels of the recording), at most a minute.
fn gap_silence(gap: std::time::Duration) -> Vec<i16> {
    let ms = gap.as_millis().min(60_000) as usize;
    vec![0; ms * 16 * 2]
}

/// The output contract consumed by STT (Sub-PRD 4).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioChunk {
    pub pcm_data: Vec<i16>,
    pub source: AudioSource,
    pub timestamp_ms: u64,
    pub is_speech: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum AudioSource {
    Mic,
    System,
    /// The full loopback while "Them" is captured from one app (see `per_app`):
    /// the echo canceller's reference only, never transcribed or recorded.
    SystemReference,
    /// In-person meeting mode: single shared microphone capturing the room.
    Room,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioDevice {
    pub id: String,
    pub name: String,
    pub is_input: bool,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioDeviceList {
    pub inputs: Vec<AudioDevice>,
    pub outputs: Vec<AudioDevice>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioLevel {
    pub source: AudioSource,
    pub level: f32,
    pub peak: f32,
}

/// Post-meeting recording pipeline.
///
/// Steps:
/// 1. Extract waveform peaks from the WAV (CPU-bound, runs in spawn_blocking).
///    The WAV has 2 channels (You, Them) or, for older recordings, 1; the
///    waveform is of both sides together either way.
/// 2. Encode WAV → OGG/Opus (CPU-bound, runs in spawn_blocking): one file with
///    the two sides on separate channels (`split`), or a plain mono file
///    (`mixed`) for a 1-channel WAV or one where the second side never made
///    a sound (in-person meetings).
/// 3. If Opus succeeds: delete WAV, use .ogg as recording_path
///    If Opus fails: keep WAV, use .wav as recording_path (graceful fallback)
/// 4. Write waveform JSON to <recordings_dir>/<meeting_id>.waveform.json
/// 5. Update DB with recording_path, recording_size, waveform_path, recording_offset_ms, recording_layout
/// 6. Emit "recording_ready" to frontend
///
/// Called via tokio::spawn from end_meeting — does NOT block the IPC response.
pub async fn process_recording(
    wav_path: std::path::PathBuf,
    meeting_id: String,
    recording_offset_ms: i64,
    db: std::sync::Arc<std::sync::Mutex<crate::db::DatabaseManager>>,
    app: tauri::AppHandle,
) {
    use tauri::Emitter;

    log::info!(
        "Post-meeting pipeline starting for meeting {} (wav: {}, offset: {}ms)",
        meeting_id,
        wav_path.display(),
        recording_offset_ms
    );

    let wav_path_clone = wav_path.clone();
    let meeting_id_clone = meeting_id.clone();

    // ── Step 1: Extract waveform peaks ────────────────────────────────────────
    let waveform_path = wav_path.with_extension("waveform.json");
    let waveform_path_clone = waveform_path.clone();
    let wav_for_waveform = wav_path.clone();

    let waveform_result = tokio::task::spawn_blocking(move || {
        match crate::audio::waveform::extract_peaks(&wav_for_waveform) {
            Ok(data) => {
                match crate::audio::waveform::write_waveform_json(&data, &waveform_path_clone) {
                    Ok(()) => {
                        log::info!("Waveform written to: {}", waveform_path_clone.display());
                        Ok(waveform_path_clone)
                    }
                    Err(e) => {
                        log::error!("Failed to write waveform JSON: {}", e);
                        Err(e)
                    }
                }
            }
            Err(e) => {
                log::error!("Failed to extract waveform peaks: {}", e);
                Err(e)
            }
        }
    })
    .await;

    let waveform_path_result = match waveform_result {
        Ok(Ok(p)) => Some(p),
        Ok(Err(_)) => None,
        Err(e) => {
            log::error!("Waveform task panicked: {:?}", e);
            None
        }
    };

    // ── Step 2: Encode WAV → Opus ──────────────────────────────────────────────
    let opus_path = wav_path_clone.with_extension("ogg");
    let opus_path_clone = opus_path.clone();
    let wav_for_encode = wav_path_clone.clone();

    let encode_result = tokio::task::spawn_blocking(move || {
        crate::audio::encoder::encode_wav_to_opus(&wav_for_encode, &opus_path_clone)
    })
    .await;

    // The kept WAV is `split` when it has two channels (the same file the
    // player downmixes), `mixed` when it is an old mono one.
    let wav_layout = || match crate::audio::encoder::wav_channels(&wav_path_clone) {
        Ok(2) => RecordingLayout::Split,
        _ => RecordingLayout::Mixed,
    };
    let (recording_path, recording_size, recording_layout) = match encode_result {
        Ok(Ok(done)) => {
            // Opus encoding succeeded — delete the WAV to save space
            if let Err(e) = std::fs::remove_file(&wav_path_clone) {
                log::warn!("Failed to delete WAV after Opus encoding: {}", e);
            }
            log::info!(
                "Opus encoding succeeded ({} bytes, {}), WAV deleted",
                done.size,
                done.layout.as_str()
            );
            (opus_path, done.size as i64, done.layout)
        }
        Ok(Err(e)) => {
            // Encoding failed — fall back to WAV
            log::warn!("Opus encoding failed ({}), keeping WAV as fallback", e);
            let wav_size = std::fs::metadata(&wav_path_clone)
                .map(|m| m.len() as i64)
                .unwrap_or(0);
            (wav_path_clone.clone(), wav_size, wav_layout())
        }
        Err(e) => {
            log::error!("Opus encoding task panicked: {:?}", e);
            let wav_size = std::fs::metadata(&wav_path_clone)
                .map(|m| m.len() as i64)
                .unwrap_or(0);
            (wav_path_clone.clone(), wav_size, wav_layout())
        }
    };

    // ── Step 3: Update DB ──────────────────────────────────────────────────────
    let recording_path_str = recording_path.to_string_lossy().to_string();
    let waveform_path_str = waveform_path_result
        .as_ref()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let db_result = {
        let db_guard = db.lock();
        match db_guard {
            Ok(guard) => {
                crate::db::meetings::update_meeting_recording(
                    guard.connection(),
                    &meeting_id_clone,
                    &recording_path_str,
                    recording_size,
                    &waveform_path_str,
                    recording_offset_ms,
                )
                .map_err(|e| e.to_string())
                .map(|()| {
                    crate::db::meetings::set_recording_layout(
                        guard.connection(),
                        &meeting_id_clone,
                        recording_layout,
                    )
                })
            }
            Err(e) => Err(format!("DB lock poisoned: {}", e)),
        }
    };

    if let Err(e) = db_result {
        log::error!("Failed to update DB with recording info: {}", e);
    } else {
        log::info!(
            "DB updated for meeting {}: path={}, size={}, offset={}ms",
            meeting_id_clone,
            recording_path_str,
            recording_size,
            recording_offset_ms
        );
    }

    // ── Step 4: Emit "recording_ready" to frontend ─────────────────────────────
    let payload = serde_json::json!({
        "meeting_id": meeting_id_clone,
        "recording_path": recording_path_str,
        "recording_size": recording_size,
        "waveform_path": waveform_path_str,
        "recording_offset_ms": recording_offset_ms,
        "recording_layout": recording_layout.as_str(),
    });

    if let Err(e) = app.emit("recording_ready", &payload) {
        log::error!("Failed to emit recording_ready event: {}", e);
    } else {
        log::info!("Emitted recording_ready for meeting {}", meeting_id_clone);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_wav(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("nexq-rec-{}-{}", name, std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir.join("meeting.wav")
    }

    /// A device change mid-meeting must not replace the recording: the
    /// recorder stays open and the gap becomes silence.
    #[test]
    fn a_device_change_keeps_the_recording() {
        let path = temp_wav("keep");
        let mut mgr = AudioCaptureManager::new();
        mgr.recording_enabled = true;
        let rec = SharedRecorder::new(recorder::start_recording_at(path.clone()).unwrap());
        let started = rec.start_time_ms;
        rec.write_samples(&[100; 32_000]); // 1 s (both channels) before the change
        mgr.recorder = Some(rec);

        assert_eq!(mgr.stop_capture(true), None, "nothing to process yet");
        std::thread::sleep(std::time::Duration::from_millis(200));
        mgr.resume_or_start_recording();
        mgr.recorder.as_ref().unwrap().write_samples(&[100; 32_000]); // 1 s after

        let (saved, start_time_ms) = mgr.stop_capture(false).expect("recording info at End");
        assert_eq!((saved.as_path(), start_time_ms), (path.as_path(), started));
        let reader = hound::WavReader::open(&path).unwrap();
        assert_eq!(reader.spec().channels, 2, "You and Them");
        let samples: Vec<i16> = reader.into_samples::<i16>().map(Result::unwrap).collect();
        assert!(samples.len() >= 64_000 + 6_400, "both parts and the gap: {}", samples.len());
        assert_eq!(samples[0], 100, "audio from before the change is still there");
        assert_eq!(samples[32_000], 0, "the gap is silence on both channels");
        assert_eq!(samples[32_001], 0);
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    /// In-person meetings have one side: the room is on channel 0 and channel 1
    /// stays silent, so the file is stored as a plain mono recording.
    #[test]
    fn room_audio_goes_on_channel_zero_and_is_stored_mixed() {
        let path = temp_wav("room");
        let rec = SharedRecorder::new(recorder::start_recording_at(path.clone()).unwrap());
        rec.write_mono_left(&[500; 16_000]);
        rec.stop().unwrap();
        let reader = hound::WavReader::open(&path).unwrap();
        assert_eq!(reader.spec().channels, 2);
        let samples: Vec<i16> = reader.into_samples::<i16>().map(Result::unwrap).collect();
        assert_eq!(samples.len(), 32_000);
        assert!(samples.chunks(2).all(|f| f == [500, 0]), "room on 0, nothing on 1");

        let ogg = path.with_extension("ogg");
        let made = encoder::encode_wav_to_opus(&path, &ogg).unwrap();
        assert_eq!(made.layout, RecordingLayout::Mixed);
        assert_eq!(recording_decode::decode_recording(&ogg).unwrap().len(), 16_000);
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    /// The restart after a device change failed: End still finalizes the recording.
    #[test]
    fn end_finalizes_a_kept_recording_without_capture() {
        let path = temp_wav("end");
        let mut mgr = AudioCaptureManager::new();
        mgr.recorder = Some(SharedRecorder::new(recorder::start_recording_at(path.clone()).unwrap()));
        mgr.stop_capture(true);
        assert!(mgr.stop_capture(false).is_some());
        assert!(mgr.recorder.is_none() && mgr.recording_paused_at.is_none());
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    use capture_supervisor::tests::Rig;
    use capture_supervisor::{side_channel, spawn_side, SideSpec, CaptureSide, SideMessage};

    /// A side on a fake device, as `start_capture` would add it. Returns the
    /// sender its stream's error callback would use.
    fn fake_side(
        mgr: &mut AudioCaptureManager,
        rig: &Rig,
        kind: CaptureKind,
        device: &str,
    ) -> std::sync::mpsc::SyncSender<SideMessage> {
        let (tx, rx) = side_channel();
        let errors = tx.clone();
        let (side, started) = spawn_side(
            SideSpec {
                kind,
                device_id: device.to_string(),
                opener: rig.opener(kind.side(), device),
                clock: SystemClock,
                counters: Arc::clone(&rig.counters),
                sink: rig.sink(),
                start_timeout: START_TIMEOUT,
            },
            (tx, rx),
        )
        .unwrap();
        assert!(started.is_some());
        mgr.sides.push(side);
        mgr.is_capturing = true;
        errors
    }

    fn invalidated(side: CaptureSide) -> SideMessage {
        // A device id that is a single choice opens once at start: generation 1.
        SideMessage::StreamError { side, generation: 1, error: cpal::Error::new(cpal::ErrorKind::StreamInvalidated) }
    }

    fn wait_until(what: impl Fn() -> bool) {
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        while !what() && std::time::Instant::now() < deadline {
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    }

    /// (h) A side reconnecting mid-meeting never finalizes or replaces the recording.
    #[test]
    fn a_rebuild_keeps_the_recording_open() {
        let path = temp_wav("rebuild");
        let mut mgr = AudioCaptureManager::new();
        let rec = SharedRecorder::new(recorder::start_recording_at(path.clone()).unwrap());
        mgr.recorder = Some(rec.clone());
        let rig = Rig::new(&["Mic"]);
        let errors = fake_side(&mut mgr, &rig, CaptureKind::Mic, "Mic");

        rec.write_samples(&[100; 32_000]);
        errors.send(invalidated(CaptureSide::You)).unwrap();
        wait_until(|| rig.attempts(CaptureSide::You) == 2);
        assert_eq!(rig.attempts(CaptureSide::You), 2, "the mic was reopened");
        assert_eq!(rig.live(CaptureSide::You), 1);
        assert!(mgr.recording_paused_at.is_none());
        rec.write_samples(&[100; 32_000]);

        let (saved, _) = mgr.stop_capture(false).expect("one recording at End");
        assert_eq!(saved, path);
        let reader = hound::WavReader::open(&path).unwrap();
        let samples: Vec<i16> = reader.into_samples::<i16>().map(Result::unwrap).collect();
        assert_eq!(samples.len(), 64_000, "before and after the rebuild, in one file");
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    /// (i) A Settings hot-swap while a rebuild is pending: the old sides stop
    /// without reopening, the new ones start, one stream per side.
    #[test]
    fn a_hot_swap_cancels_pending_rebuilds() {
        let mut mgr = AudioCaptureManager::new();
        let rig = Rig::new(&["Mic", "Speakers"]);
        let you = fake_side(&mut mgr, &rig, CaptureKind::Mic, "Mic");
        let them = fake_side(&mut mgr, &rig, CaptureKind::Output, "Speakers");
        you.send(invalidated(CaptureSide::You)).unwrap();
        them.send(invalidated(CaptureSide::Them)).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(50)); // both rebuilds pending

        mgr.stop_capture(true);
        assert_eq!((rig.live(CaptureSide::You), rig.live(CaptureSide::Them)), (0, 0));
        fake_side(&mut mgr, &rig, CaptureKind::Mic, "Mic");
        fake_side(&mut mgr, &rig, CaptureKind::Output, "Speakers");
        std::thread::sleep(std::time::Duration::from_millis(800)); // past the debounce

        assert_eq!((rig.live(CaptureSide::You), rig.live(CaptureSide::Them)), (1, 1));
        assert_eq!(rig.attempts(CaptureSide::You), 2, "two starts, no rebuild");
        assert_eq!(rig.attempts(CaptureSide::Them), 2, "two starts, no rebuild");
        assert!(!rig.states().contains(&capture_supervisor::CaptureState::Recovered));
        mgr.stop_capture(false);
        assert_eq!((rig.live(CaptureSide::You), rig.live(CaptureSide::Them)), (0, 0));
    }

    /// Samples per source over `secs` of real capture through `start_capture`
    /// on the default devices, while a silent output stream keeps the
    /// loopback fed (Windows loopback sends nothing while nothing plays).
    fn capture_default_devices(secs: u64) -> (usize, usize, Vec<String>) {
        use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
        let output = cpal::default_host().default_output_device().expect("a default output");
        let config = output.default_output_config().expect("an output config");
        let silence = output
            .build_output_stream_raw(
                config.config(),
                config.sample_format(),
                |data: &mut cpal::Data, _: &cpal::OutputCallbackInfo| data.bytes_mut().fill(0),
                |e| log::warn!("silence stream: {e}"),
                None,
            )
            .expect("a silent output stream");
        silence.play().unwrap();

        let (tx, mut rx) = mpsc::channel::<AudioChunk>(4096);
        let mut mgr = AudioCaptureManager::new();
        let statuses = Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink_statuses = Arc::clone(&statuses);
        mgr.start_capture(
            "default",
            "default",
            false,
            tx,
            Arc::new(move |s: capture_supervisor::CaptureStatus| sink_statuses.lock().unwrap().push(s.message)),
        )
        .expect("capture starts");
        let warnings = mgr.take_warnings();
        let (mut mic, mut system) = (0, 0);
        let end = std::time::Instant::now() + std::time::Duration::from_secs(secs);
        while std::time::Instant::now() < end {
            while let Ok(chunk) = rx.try_recv() {
                match chunk.source {
                    AudioSource::Mic => mic += chunk.pcm_data.len(),
                    AudioSource::System => system += chunk.pcm_data.len(),
                    AudioSource::Room | AudioSource::SystemReference => {}
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        mgr.stop_capture(false);
        drop(silence);
        let mut notes = warnings;
        notes.extend(statuses.lock().unwrap().iter().cloned());
        (mic, system, notes)
    }

    /// Hardware probe: the default mic delivers 16 kHz through the supervised side.
    /// `cargo test --lib -- --ignored hardware_default_mic`
    #[test]
    #[ignore = "needs a microphone"]
    fn hardware_default_mic_delivers_16k() {
        let (mic, _, notes) = capture_default_devices(3);
        assert!(mic >= 3 * 14_000, "mic: {mic} samples in 3 s ({notes:?})");
    }

    /// Hardware probe: default-output loopback delivers 16 kHz through the supervised side.
    /// `cargo test --lib -- --ignored hardware_default_output_loopback`
    #[test]
    #[ignore = "needs an output device"]
    fn hardware_default_output_loopback_delivers_16k() {
        let (_, system, notes) = capture_default_devices(3);
        assert!(system >= 3 * 14_000, "loopback: {system} samples in 3 s ({notes:?})");
    }

    /// Hardware probe: a real mic stream dropped and reopened by its side after
    /// a StreamInvalidated keeps delivering on the same channel.
    /// `cargo test --lib -- --ignored hardware_default_mic_reopens`
    #[test]
    #[ignore = "needs a microphone"]
    fn hardware_default_mic_reopens_after_stream_invalidated() {
        let (tx, mut rx) = mpsc::channel::<AudioChunk>(4096);
        let (side_tx, side_rx) = side_channel();
        let errors = side_tx.clone();
        let opener = mic_capture::InputOpener {
            tx,
            tags: mic_capture::InputTags::One(AudioSource::Mic),
            side: CaptureSide::You,
            errors: side_tx.clone(),
        };
        let statuses = Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink_statuses = Arc::clone(&statuses);
        let counters = Arc::new(CaptureCounters::default());
        let (side, _) = spawn_side(
            SideSpec {
                kind: CaptureKind::Mic,
                device_id: "default".to_string(),
                opener,
                clock: SystemClock,
                counters: Arc::clone(&counters),
                sink: Arc::new(move |s: capture_supervisor::CaptureStatus| sink_statuses.lock().unwrap().push(s.state)),
                start_timeout: START_TIMEOUT,
            },
            (side_tx, side_rx),
        )
        .expect("the default mic opens");
        let count = |rx: &mut mpsc::Receiver<AudioChunk>, secs: u64| {
            let mut n = 0;
            let end = std::time::Instant::now() + std::time::Duration::from_secs(secs);
            while std::time::Instant::now() < end {
                while let Ok(chunk) = rx.try_recv() {
                    n += chunk.pcm_data.len();
                }
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            n
        };
        let before = count(&mut rx, 2);
        errors.send(invalidated(CaptureSide::You)).unwrap();
        let _ = count(&mut rx, 1); // debounce + reopen
        let after = count(&mut rx, 2);
        side.join();
        assert_eq!(
            *statuses.lock().unwrap(),
            vec![capture_supervisor::CaptureState::Recovering, capture_supervisor::CaptureState::Recovered]
        );
        assert_eq!(counters.rebuilds(), 1);
        assert!(before >= 2 * 14_000 && after >= 2 * 14_000, "before {before}, after {after}");
    }

    #[test]
    fn gap_silence_is_capped_at_a_minute() {
        // Two samples (You, Them) per frame.
        assert_eq!(gap_silence(std::time::Duration::from_millis(250)).len(), 8_000);
        assert_eq!(gap_silence(std::time::Duration::from_secs(600)).len(), 2 * 60 * 16_000);
    }

    #[test]
    fn a_config_saved_before_per_side_languages_still_loads() {
        // Exactly what an older version stored: no `language`, no `local_model_id`.
        let old = r#"{"role":"Them","device_id":"default","is_input_device":false,"stt_provider":"deepgram"}"#;
        let config: PartyAudioConfig = serde_json::from_str(old).unwrap();
        assert_eq!(config.language, None);
        assert_eq!(config.gigaam_context_ms, None);
        assert_eq!(config.effective_language("fr-FR"), "fr-FR");
    }

    #[test]
    fn a_side_language_wins_over_the_shared_one() {
        let json = |language: &str| {
            format!(
                r#"{{"role":"You","device_id":"d","is_input_device":true,"stt_provider":"deepgram","language":{language}}}"#
            )
        };
        let own: PartyAudioConfig = serde_json::from_str(&json(r#""es-ES""#)).unwrap();
        assert_eq!(own.effective_language("en-US"), "es-ES");
        let auto: PartyAudioConfig = serde_json::from_str(&json(r#""auto""#)).unwrap();
        assert_eq!(auto.effective_language("en-US"), "auto");
        // null, empty and blank all mean "same as the shared language".
        for same in ["null", r#""""#, r#""  ""#] {
            let config: PartyAudioConfig = serde_json::from_str(&json(same)).unwrap();
            assert_eq!(config.effective_language("de-DE"), "de-DE", "{same}");
        }
        // The shared language can itself be Auto-detect.
        let none: PartyAudioConfig = serde_json::from_str(&json("null")).unwrap();
        assert_eq!(none.effective_language("auto"), "auto");
    }
}