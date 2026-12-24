// Sherpa-ONNX offline (batch) STT provider.
//
// Handles models NexQ can't decode in-process (today SenseVoice) through
// sherpa-onnx's offline program. Parakeet CTC is decoded natively in
// ort_streaming/ctc.rs. Audio chunks are accumulated, written to a temp WAV
// file, and run through the `sherpa-onnx-offline` program on each batch.
//
// This is inherently higher-latency than streaming (3–5s chunk delay) but
// supports the full range of sherpa-onnx non-streaming model architectures.

use async_trait::async_trait;
use std::io::Write as IoWrite;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering as AtomicOrdering};
use std::sync::Arc;
use tauri::AppHandle;
use tokio::sync::mpsc;

use crate::audio::AudioChunk;
use crate::stt::provider::{STTProvider, STTProviderType, TranscriptResult};

/// How many seconds of audio to accumulate before running offline recognition.
const BATCH_SECONDS: f32 = 3.0;

/// Sample rate expected by sherpa-onnx models.
const SAMPLE_RATE: u32 = 16_000;

/// Model architecture type (determines CLI flags).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OfflineModelType {
    /// SenseVoice: `--sense-voice-model=...`
    SenseVoice,
    /// NeMo CTC through the offline program: `--nemo-ctc-model=...`; Parakeet no
    /// longer uses this (ort_streaming/ctc.rs).
    NemoCtc,
}

/// Messages from feed_audio to the batch processing thread.
enum AudioMessage {
    Samples(Vec<i16>),
    Stop,
}

/// Sherpa-ONNX offline (batch) STT provider.
pub struct SherpaOfflineSTT {
    /// Path to the sherpa-onnx offline program.
    binary_path: PathBuf,
    /// Path to model.onnx or model.int8.onnx.
    model_path: PathBuf,
    /// Path to tokens.txt.
    tokens_path: PathBuf,
    /// Model architecture type.
    model_type: OfflineModelType,
    /// Provider type for identification.
    provider_type: STTProviderType,
    /// Recognition language code.
    language: String,
    /// Whether the stream is currently active.
    is_streaming: bool,
    /// Shared stop flag.
    stop_flag: Arc<AtomicBool>,
    /// Channel for sending audio to the batch processing thread.
    audio_tx: Option<std::sync::mpsc::Sender<AudioMessage>>,
    /// Handle to the batch processing thread.
    batch_thread: Option<std::thread::JoinHandle<()>>,
    /// Segment counter for unique IDs (shared with batch thread).
    segment_counter: Arc<AtomicU64>,
    /// Tauri app handle for debug events.
    app_handle: Option<AppHandle>,
}

impl SherpaOfflineSTT {
    pub fn new(
        binary_path: PathBuf,
        model_path: PathBuf,
        tokens_path: PathBuf,
        model_type: OfflineModelType,
        provider_type: STTProviderType,
    ) -> Self {
        Self {
            binary_path,
            model_path,
            tokens_path,
            model_type,
            provider_type,
            language: "en".to_string(),
            is_streaming: false,
            stop_flag: Arc::new(AtomicBool::new(false)),
            audio_tx: None,
            batch_thread: None,
            segment_counter: Arc::new(AtomicU64::new(0)),
            app_handle: None,
        }
    }

    pub fn set_language(&mut self, lang: &str) {
        self.language = lang.to_string();
    }

    pub fn set_app_handle(&mut self, handle: AppHandle) {
        self.app_handle = Some(handle);
    }
}

#[async_trait]
impl STTProvider for SherpaOfflineSTT {
    fn provider_name(&self) -> &str {
        match self.model_type {
            OfflineModelType::SenseVoice => "Sherpa-ONNX Offline (SenseVoice)",
            OfflineModelType::NemoCtc => "Sherpa-ONNX Offline (Parakeet TDT)",
        }
    }

    fn provider_type(&self) -> STTProviderType {
        self.provider_type.clone()
    }

    async fn start_stream(
        &mut self,
        result_tx: mpsc::Sender<TranscriptResult>,
    ) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        if self.is_streaming {
            return Err("Stream already active".into());
        }

        if !self.binary_path.exists() {
            return Err(format!(
                "sherpa-onnx-offline binary not found at: {}",
                self.binary_path.display()
            )
            .into());
        }

        self.stop_flag.store(false, AtomicOrdering::SeqCst);

        let (audio_tx, audio_rx) = std::sync::mpsc::channel::<AudioMessage>();
        self.audio_tx = Some(audio_tx);

        let binary_path = self.binary_path.clone();
        let model_path = self.model_path.clone();
        let tokens_path = self.tokens_path.clone();
        let model_type = self.model_type;
        let language = self.language.clone();
        let stop_flag = Arc::clone(&self.stop_flag);
        let segment_counter = Arc::clone(&self.segment_counter);
        let app_handle = self.app_handle.clone();

        // Working directory for DLL resolution
        let working_dir = binary_path
            .parent()
            .unwrap_or(&binary_path)
            .to_path_buf();

        let batch_thread = std::thread::spawn(move || {
            let batch_samples = (BATCH_SECONDS * SAMPLE_RATE as f32) as usize;
            let mut buffer: Vec<i16> = Vec::with_capacity(batch_samples);
            let mut segment_id = segment_counter.load(AtomicOrdering::Relaxed);

            loop {
                if stop_flag.load(AtomicOrdering::SeqCst) {
                    break;
                }

                // Receive audio samples
                match audio_rx.recv_timeout(std::time::Duration::from_millis(100)) {
                    Ok(AudioMessage::Samples(samples)) => {
                        buffer.extend_from_slice(&samples);
                    }
                    Ok(AudioMessage::Stop) => break,
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                }

                // Process when we have enough audio
                if buffer.len() >= batch_samples {
                    let chunk = std::mem::take(&mut buffer);

                    // Write temp WAV file
                    let temp_dir = std::env::temp_dir();
                    let wav_path = temp_dir.join(format!(
                        "nexq_offline_stt_{}.wav",
                        std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .unwrap_or_default()
                            .as_millis()
                    ));

                    if let Err(e) = write_wav(&wav_path, &chunk, SAMPLE_RATE) {
                        log::error!("SherpaOfflineSTT: Failed to write temp WAV: {}", e);
                        continue;
                    }

                    // Verify model file exists before calling sidecar
                    if !model_path.exists() {
                        log::error!("SherpaOfflineSTT: Model file not found: {}", model_path.display());
                        if let Some(ref handle) = app_handle {
                            crate::stt::emit_stt_debug(handle, "error", "sherpa_offline",
                                &format!("Model file missing: {}", model_path.display()));
                        }
                        let _ = std::fs::remove_file(&wav_path);
                        continue;
                    }

                    let args = offline_args(model_type, &working_dir, &model_path, &tokens_path, &language, &wav_path);

                    log::debug!("SherpaOfflineSTT: cmd={} args={:?}", binary_path.display(), args);

                    match recognize(&binary_path, &working_dir, &args) {
                        Ok(text) if text.is_empty() => {} // no speech in it
                        Ok(text) => {
                            if let Err(e) = result_tx.blocking_send(spoken_line(&text, &language, segment_id)) {
                                log::error!("SherpaOfflineSTT: Failed to send result: {}", e);
                                let _ = std::fs::remove_file(&wav_path);
                                break;
                            }
                            if let Some(ref handle) = app_handle {
                                crate::stt::emit_stt_debug(handle, "info", "sherpa_offline", &format!("Recognized: {}", text));
                            }
                            segment_id += 1;
                            segment_counter.store(segment_id, AtomicOrdering::Relaxed);
                        }
                        Err(reason) => {
                            log::warn!("SherpaOfflineSTT: Offline recognizer failed: {}", reason);
                            if let Some(ref handle) = app_handle {
                                crate::stt::emit_stt_debug(handle, "error", "sherpa_offline", &format!("Offline recognizer failed: {}", reason));
                            }
                        }
                    }

                    // Clean up temp WAV
                    let _ = std::fs::remove_file(&wav_path);
                }
            }

            // Process any remaining audio in the buffer
            if !buffer.is_empty() && !stop_flag.load(AtomicOrdering::SeqCst) {
                let wav_path = std::env::temp_dir().join("nexq_offline_stt_final.wav");
                if write_wav(&wav_path, &buffer, SAMPLE_RATE).is_ok() && model_path.exists() {
                    let args = offline_args(model_type, &working_dir, &model_path, &tokens_path, &language, &wav_path);
                    match recognize(&binary_path, &working_dir, &args) {
                        Ok(text) if text.is_empty() => {}
                        Ok(text) => {
                            let _ = result_tx.blocking_send(spoken_line(&text, &language, segment_id));
                        }
                        Err(reason) => log::warn!("SherpaOfflineSTT: Offline recognizer failed on the last audio: {}", reason),
                    }
                    let _ = std::fs::remove_file(&wav_path);
                }
            }

            log::info!("SherpaOfflineSTT: batch processing thread exiting");
        });

        self.batch_thread = Some(batch_thread);
        self.is_streaming = true;

        Ok(())
    }

    async fn feed_audio(
        &mut self,
        chunk: AudioChunk,
    ) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        if let Some(ref tx) = self.audio_tx {
            let _ = tx.send(AudioMessage::Samples(chunk.pcm_data));
        }
        Ok(())
    }

    async fn test_connection(&self) -> Result<bool, Box<dyn std::error::Error + Send + Sync>> {
        Ok(self.binary_path.exists())
    }

    async fn stop_stream(&mut self) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        self.stop_flag.store(true, AtomicOrdering::SeqCst);

        if let Some(tx) = self.audio_tx.take() {
            let _ = tx.send(AudioMessage::Stop);
        }

        if let Some(thread) = self.batch_thread.take() {
            let _ = thread.join();
        }

        self.is_streaming = false;
        Ok(())
    }

    fn set_language(&mut self, lang: &str) {
        self.language = lang.to_string();
    }
}

/// A finished transcript line from the offline program.
fn spoken_line(text: &str, language: &str, segment_id: u64) -> TranscriptResult {
    TranscriptResult {
        text: text.to_string(),
        is_final: true,
        confidence: 1.0,
        timestamp_ms: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
        speaker: None,
        language: Some(language.to_string()),
        segment_id: Some(segment_id.to_string()),
        duration_ms: None,
        speaker_tag: None,
        turn: None,
    }
}

/// The command-line arguments that make the offline program recognize `wav_path`. Always
/// `--flag=value`: sherpa-onnx's option parser refuses `--flag value` ("option format is --x=y")
/// and takes everything after the first `=` as the value, Windows paths included. `working_dir` is
/// the folder the program is run in.
pub fn offline_args(model_type: OfflineModelType, working_dir: &std::path::Path, model_path: &std::path::Path, tokens_path: &std::path::Path, language: &str, wav_path: &std::path::Path) -> Vec<String> {
    let model_flag = match model_type {
        OfflineModelType::SenseVoice => "--sense-voice-model",
        OfflineModelType::NemoCtc => "--nemo-ctc-model",
    };
    let mut args = vec![
        format!("{model_flag}={}", readable_path(working_dir, model_path)),
        format!("--tokens={}", readable_path(working_dir, tokens_path)),
        "--num-threads=4".to_string(),
        "--provider=cpu".to_string(),
    ];
    // SenseVoice-specific: set language and enable ITN
    if matches!(model_type, OfflineModelType::SenseVoice) {
        let sv_lang = match language.split('-').next().unwrap_or("en") {
            "zh" => "zh",
            "ja" => "ja",
            "ko" => "ko",
            "yue" => "yue",
            "auto" => "auto",
            _ => "en",
        };
        args.push(format!("--sense-voice-language={sv_lang}"));
        args.push("--sense-voice-use-itn=true".to_string());
    }
    args.push(readable_path(working_dir, wav_path));
    args
}

/// `path` as the offline program can open it. On Windows it can't open a path with letters outside
/// ASCII (a user folder named José or 张), so such a path is given from `working_dir` instead, which
/// leaves the shared part out. Kept as it is when that doesn't help (another drive).
fn readable_path(working_dir: &std::path::Path, path: &std::path::Path) -> String {
    let full = path.to_string_lossy().to_string();
    if !cfg!(windows) || full.is_ascii() {
        return full;
    }
    let from: Vec<_> = working_dir.components().collect();
    let to: Vec<_> = path.components().collect();
    let shared = from.iter().zip(&to).take_while(|(a, b)| a.as_os_str().eq_ignore_ascii_case(b.as_os_str())).count();
    if shared == 0 {
        return full;
    }
    let up = std::iter::repeat_n(std::ffi::OsStr::new(".."), from.len() - shared);
    let relative: PathBuf = up.chain(to[shared..].iter().map(|c| c.as_os_str())).collect();
    let relative = relative.to_string_lossy().to_string();
    if relative.is_ascii() { relative } else { full }
}

/// Runs the offline program: the text it recognized (empty when it heard no words), or why it
/// gave no result. A run without a result is never silence.
pub fn recognize(binary: &std::path::Path, working_dir: &std::path::Path, args: &[String]) -> Result<String, String> {
    let mut command = std::process::Command::new(binary);
    command.args(args).current_dir(working_dir).stdin(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console over the meeting
    }
    let output = command.output().map_err(|e| e.to_string())?;
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    parse_offline_text(&stderr, &stdout).ok_or_else(|| {
        let last: String = stderr.lines().rev().map(str::trim).find(|l| !l.is_empty()).unwrap_or("no result").chars().take(300).collect();
        format!("{last} ({})", output.status)
    })
}

/// The recognized text in what the offline program printed, or `None` when it printed no result.
/// The result is a line of JSON with a `text` (on stdout since March 2026, on stderr before).
pub fn parse_offline_text(stderr: &str, stdout: &str) -> Option<String> {
    #[derive(serde::Deserialize)]
    struct Recognized {
        text: String,
    }
    stdout.lines().chain(stderr.lines()).map(str::trim).find_map(|line| {
        if line.starts_with('{') {
            return serde_json::from_str::<Recognized>(line).ok().map(|r| r.text.trim().to_string());
        }
        line.strip_prefix("text:").or_else(|| line.strip_prefix("text :")).map(|text| text.trim().to_string())
    })
}

/// Write PCM i16 samples to a WAV file (mono, 16-bit, given sample rate).
fn write_wav(path: &std::path::Path, samples: &[i16], sample_rate: u32) -> std::io::Result<()> {
    let mut file = std::fs::File::create(path)?;

    let data_size = (samples.len() * 2) as u32;
    let file_size = 36 + data_size;

    // RIFF header
    file.write_all(b"RIFF")?;
    file.write_all(&file_size.to_le_bytes())?;
    file.write_all(b"WAVE")?;

    // fmt chunk
    file.write_all(b"fmt ")?;
    file.write_all(&16u32.to_le_bytes())?; // chunk size
    file.write_all(&1u16.to_le_bytes())?; // PCM format
    file.write_all(&1u16.to_le_bytes())?; // mono
    file.write_all(&sample_rate.to_le_bytes())?; // sample rate
    file.write_all(&(sample_rate * 2).to_le_bytes())?; // byte rate
    file.write_all(&2u16.to_le_bytes())?; // block align
    file.write_all(&16u16.to_le_bytes())?; // bits per sample

    // data chunk
    file.write_all(b"data")?;
    file.write_all(&data_size.to_le_bytes())?;

    // Write samples as little-endian i16
    for &sample in samples {
        file.write_all(&sample.to_le_bytes())?;
    }

    Ok(())
}

/// The sherpa-onnx offline program's file name on this platform.
pub const OFFLINE_BINARY: &str = if cfg!(windows) { "sherpa-onnx-offline.exe" } else { "sherpa-onnx-offline" };

/// Why a SenseVoice model can't start, for the Dev Log. NexQ doesn't
/// download the program those models run through.
pub fn missing_binary_message(models_base_dir: &std::path::Path) -> String {
    format!(
        "This model runs through the sherpa-onnx offline program ({OFFLINE_BINARY}), which NexQ doesn't download. \
         Use Parakeet TDT 0.6B v3, which runs inside NexQ, or place {OFFLINE_BINARY} in {}",
        models_base_dir.join("sherpa_onnx").join("sherpa-onnx-v<version>").join("bin").display()
    )
}

/// Find the sherpa-onnx offline program in the sherpa_onnx models directory:
/// `sherpa-onnx-v*/bin/` + [`OFFLINE_BINARY`] under the models base dir.
pub fn find_offline_binary(models_base_dir: &std::path::Path) -> Option<PathBuf> {
    let sherpa_dir = models_base_dir.join("sherpa_onnx");
    if !sherpa_dir.is_dir() {
        return None;
    }

    if let Ok(entries) = std::fs::read_dir(&sherpa_dir) {
        for entry in entries.filter_map(|e| e.ok()) {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("sherpa-onnx-v") && entry.path().is_dir() {
                let binary = entry.path().join("bin").join(OFFLINE_BINARY);
                if binary.exists() {
                    return Some(binary);
                }
            }
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn a_path_with_letters_the_program_cannot_open_is_given_from_its_own_folder() {
        use std::path::Path;
        let bin = Path::new(r"C:\Users\张\AppData\Roaming\nexq\models\sherpa_onnx\sherpa-onnx-v2.0.4\bin");
        let given = |path: &str| readable_path(bin, Path::new(path));
        assert_eq!(given(r"C:\Users\张\AppData\Roaming\nexq\models\sherpa_onnx\sense-voice-small\tokens.txt"), r"..\..\sense-voice-small\tokens.txt");
        assert_eq!(given(r"c:\users\张\AppData\Local\Temp\piece.wav"), r"..\..\..\..\..\..\Local\Temp\piece.wav");
        assert_eq!(given(r"C:\models\tokens.txt"), r"C:\models\tokens.txt", "one it can open is left alone");
        assert_eq!(given(r"D:\模型\tokens.txt"), r"D:\模型\tokens.txt", "nothing shared with another drive");
    }

    #[test]
    fn finds_the_offline_program_under_its_platform_name() {
        let models = std::env::temp_dir().join(format!("nexq-sherpa-offline-{}", std::process::id()));
        let bin = models.join("sherpa_onnx").join("sherpa-onnx-v1.12.0").join("bin");
        let _ = std::fs::remove_dir_all(&models);
        std::fs::create_dir_all(&bin).unwrap();
        assert_eq!(find_offline_binary(&models), None);
        std::fs::write(bin.join(OFFLINE_BINARY), b"").unwrap();
        assert_eq!(find_offline_binary(&models), Some(bin.join(OFFLINE_BINARY)));
        assert_eq!(OFFLINE_BINARY.ends_with(".exe"), cfg!(windows));
        assert!(missing_binary_message(&models).contains("Parakeet TDT 0.6B v3"));
        let _ = std::fs::remove_dir_all(&models);
    }
}
