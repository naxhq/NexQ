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
use std::sync::atomic::{AtomicU64, Ordering as AtomicOrdering};
use std::sync::Arc;
use tauri::AppHandle;
use tokio::sync::mpsc;

use crate::audio::AudioChunk;
use crate::stt::provider::{STTProvider, STTProviderType, TranscriptResult};

/// How many seconds of audio to accumulate before running offline recognition.
const BATCH_SECONDS: f32 = 3.0;

/// The least audio worth a run when the meeting stops: no word fits in less.
const SHORTEST_SECONDS: f32 = 0.1;

/// How long a stop waits for the last words. A PC that needs longer still gets them:
/// the end of the meeting waits for the transcript itself (`transcribes_after_stop`).
const STOP_LIMIT: std::time::Duration = std::time::Duration::from_secs(4);

/// Sample rate expected by sherpa-onnx models.
const SAMPLE_RATE: u32 = 16_000;

fn seconds(seconds: f32) -> usize {
    (seconds * SAMPLE_RATE as f32) as usize
}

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

        let (audio_tx, audio_rx) = std::sync::mpsc::channel::<AudioMessage>();
        self.audio_tx = Some(audio_tx);

        let binary_path = self.binary_path.clone();
        let model_path = self.model_path.clone();
        let tokens_path = self.tokens_path.clone();
        let model_type = self.model_type;
        let language = self.language.clone();
        let segment_counter = Arc::clone(&self.segment_counter);
        let app_handle = self.app_handle.clone();

        // Working directory for DLL resolution
        let working_dir = binary_path
            .parent()
            .unwrap_or(&binary_path)
            .to_path_buf();

        let batch_thread = std::thread::spawn(move || {
            let mut buffer: Vec<i16> = Vec::new();
            let mut segment_id = segment_counter.load(AtomicOrdering::Relaxed);

            loop {
                // Everything waiting goes into one run: after a slow one this catches up, and
                // once the meeting stops it is the last one.
                let mut next = audio_rx.recv().unwrap_or(AudioMessage::Stop);
                let ended = loop {
                    match next {
                        AudioMessage::Samples(samples) => buffer.extend_from_slice(&samples),
                        AudioMessage::Stop => break true,
                    }
                    match audio_rx.try_recv() {
                        Ok(message) => next = message,
                        Err(std::sync::mpsc::TryRecvError::Empty) => break false,
                        Err(std::sync::mpsc::TryRecvError::Disconnected) => break true,
                    }
                };

                if buffer.len() >= seconds(if ended { SHORTEST_SECONDS } else { BATCH_SECONDS }) {
                    let chunk = std::mem::take(&mut buffer);
                    match recognize_samples(&chunk, &binary_path, &working_dir, model_type, &model_path, &tokens_path, &language) {
                        Ok(text) if text.is_empty() => {} // no speech in it
                        Ok(text) => {
                            if let Err(e) = result_tx.blocking_send(spoken_line(&text, &language, segment_id)) {
                                log::error!("SherpaOfflineSTT: Failed to send result: {}", e);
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
                }
                if ended {
                    break;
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
        if let Some(tx) = self.audio_tx.take() {
            let _ = tx.send(AudioMessage::Stop);
        }

        // Not `join`: the other side of the meeting stops at the same time.
        if let Some(thread) = self.batch_thread.take() {
            let last_words = async {
                while !thread.is_finished() {
                    tokio::time::sleep(std::time::Duration::from_millis(20)).await;
                }
            };
            if tokio::time::timeout(STOP_LIMIT, last_words).await.is_err() {
                log::warn!("SherpaOfflineSTT: still transcribing the last words {:?} after the stop", STOP_LIMIT);
            }
        }

        self.is_streaming = false;
        Ok(())
    }

    fn transcribes_after_stop(&self) -> bool {
        true
    }

    fn set_language(&mut self, lang: &str) {
        self.language = lang.to_string();
    }
}

/// Runs the offline program on `samples`, through a file of its own that is gone afterwards.
fn recognize_samples(
    samples: &[i16],
    binary: &std::path::Path,
    working_dir: &std::path::Path,
    model_type: OfflineModelType,
    model: &std::path::Path,
    tokens: &std::path::Path,
    language: &str,
) -> Result<String, String> {
    if !model.exists() {
        return Err(format!("Model file missing: {}", model.display()));
    }
    let wav_path = std::env::temp_dir().join(format!("nexq_offline_stt_{}.wav", uuid::Uuid::new_v4()));
    let result = write_wav(&wav_path, samples, SAMPLE_RATE)
        .map_err(|e| format!("Failed to write temp WAV: {e}"))
        .and_then(|()| recognize(binary, working_dir, &offline_args(model_type, working_dir, model, tokens, language, &wav_path)));
    let _ = std::fs::remove_file(&wav_path);
    result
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

    /// A stream on a stand-in for the program that answers with the size of the
    /// audio file it was given.
    async fn stream(name: &str) -> (std::path::PathBuf, SherpaOfflineSTT, mpsc::Receiver<TranscriptResult>) {
        let dir = std::env::temp_dir().join(format!("nexq-offline-live-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let program = dir.join(if cfg!(windows) { "program.cmd" } else { "program.sh" });
        let script = if cfg!(windows) {
            "@echo off\r\n:next\r\nif not \"%~2\"==\"\" (shift & goto next)\r\necho {\"text\": \"%~z1\"}\r\n"
        } else {
            "#!/bin/sh\nfor f; do :; done\necho \"{\\\"text\\\": \\\"$(wc -c < \"$f\" | tr -d ' ')\\\"}\"\n"
        };
        std::fs::write(&program, script).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let model = dir.join("model.onnx");
        std::fs::write(&model, b"").unwrap();
        let mut stt = SherpaOfflineSTT::new(program, model, dir.join("tokens.txt"), OfflineModelType::SenseVoice, STTProviderType::SherpaOnnx);
        let (tx, rx) = mpsc::channel(16);
        stt.start_stream(tx).await.unwrap();
        (dir, stt, rx)
    }

    async fn hear(stt: &mut SherpaOfflineSTT, seconds: f32) {
        let chunk = AudioChunk { pcm_data: vec![0; (seconds * SAMPLE_RATE as f32) as usize], source: crate::audio::AudioSource::Mic, timestamp_ms: 0, is_speech: true };
        stt.feed_audio(chunk).await.unwrap();
    }

    /// Seconds of audio transcribed after the stop.
    async fn seconds_heard(mut rx: mpsc::Receiver<TranscriptResult>) -> f32 {
        let mut bytes = 0;
        while let Some(line) = rx.recv().await {
            bytes += line.text.parse::<usize>().unwrap() - 44;
        }
        bytes as f32 / 2.0 / SAMPLE_RATE as f32
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn the_last_words_are_transcribed_when_the_meeting_stops() {
        // Both sides stop at the same moment, each with its own words.
        let (you_dir, mut you, you_rx) = stream("you").await;
        let (them_dir, mut them, them_rx) = stream("them").await;
        hear(&mut you, 3.5).await;
        hear(&mut you, 1.0).await;
        hear(&mut them, 2.0).await;
        let (a, b) = tokio::join!(you.stop_stream(), them.stop_stream());
        a.unwrap();
        b.unwrap();
        assert_eq!((seconds_heard(you_rx).await, seconds_heard(them_rx).await), (4.5, 2.0));
        let _ = std::fs::remove_dir_all(you_dir);
        let _ = std::fs::remove_dir_all(them_dir);
    }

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
