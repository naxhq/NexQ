// Stateful GigaAM v4 streaming RNN-T, matching the model's stream_test.py.
mod cuda;
use super::local_engines::model_registry::{GIGAAM_CUDA_BYTES, GIGAAM_CUDA_ID, GIGAAM_MODEL_ID};
use super::provider::{STTProvider, STTProviderType, TranscriptResult};
use crate::audio::AudioChunk;
use crate::user_error::UserError;
use async_trait::async_trait;
use ort::{
    session::{Session, SessionInputValue},
    value::{DynValue, Tensor, ValueType},
};
use rustfft::{num_complex::Complex, FftPlanner};
use std::{
    path::{Path, PathBuf},
    sync::mpsc as std_mpsc,
    thread,
};
use tokio::sync::mpsc;

const WINDOW: usize = 320;
const HOP: usize = 160;
pub const DEFAULT_CONTEXT_MS: u32 = 160;
/// No line runs longer than this, as with the other live engines: a speaker who never pauses
/// still gets a final line, and the model's text does not grow without end.
const MAX_SEGMENT_SAMPLES: usize = 15 * 16_000;

/// How many audio chunks wait for the model: about 5 s of the 20 ms pieces the capture sends. A
/// model that falls behind (a slow PC) drops the newest audio and says so in the log, instead of
/// letting the queue, and the memory it holds, grow for as long as the meeting runs.
const AUDIO_QUEUE_CHUNKS: usize = 250;

fn context_frames(context_ms: u32) -> Result<usize, UserError> {
    match context_ms {
        160 | 320 | 640 => Ok((context_ms / 10) as usize),
        _ => Err(UserError::new("stt.gigaamContext").with("ms", context_ms)),
    }
}
const BLANK: usize = 1024;
type Error = Box<dyn std::error::Error + Send + Sync>;

/// Old configurations didn't store a model, or carried the previous engine's ID.
pub fn model_id(saved: Option<&str>) -> &str {
    saved.filter(|id| id.starts_with("gigaam-")).unwrap_or(GIGAAM_MODEL_ID)
}

pub fn validate_model(path: &Path, id: &str) -> Result<(), UserError> {
    match id {
        GIGAAM_MODEL_ID => validate(path),
        GIGAAM_CUDA_ID if std::fs::metadata(path).is_ok_and(|m| m.is_file() && m.len() == GIGAAM_CUDA_BYTES) => Ok(()),
        GIGAAM_CUDA_ID => Err(UserError::new("model.downloadDamaged")),
        _ => Err(UserError::new("model.unknown").with("model", id)),
    }
}

trait LiveStream {
    fn accept(&mut self, pcm: &[i16], final_chunk: bool) -> Result<(), String>;
    fn text(&self) -> String;
    fn reset(&mut self) -> Result<(), String>;
}

fn open_stream(path: &Path, id: &str, context_ms: u32) -> Result<Box<dyn LiveStream>, UserError> {
    let frames = context_frames(context_ms)?;
    validate_model(path, id)?;
    if id == GIGAAM_CUDA_ID {
        let stream = cuda::CudaStream::open(path, context_ms)
            .map_err(|e| UserError::because("stt.gigaamCudaFailed", e))?;
        Ok(Box::new(stream))
    } else {
        let stream = Stream::open(path, frames)
            .map_err(|e| UserError::because("stt.gigaamModelFailed", e))?;
        Ok(Box::new(stream))
    }
}

pub fn validate(dir: &Path) -> Result<(), UserError> {
    for name in [
        "frontend.onnx",
        "step.onnx",
        "decoder.onnx",
        "joint.onnx",
        "pieces.txt",
    ] {
        if !std::fs::metadata(dir.join(name)).is_ok_and(|m| m.is_file() && m.len() > 0) {
            return Err(UserError::new("stt.gigaamFileMissing")
                .with("name", name)
                .with("dir", dir.display().to_string()));
        }
    }
    Ok(())
}
fn tensor_f(shape: Vec<usize>, data: Vec<f32>) -> Result<DynValue, String> {
    Tensor::from_array((shape, data))
        .map(|x| x.into_dyn())
        .map_err(|e| e.to_string())
}
fn tensor_i(shape: Vec<usize>, data: Vec<i64>) -> Result<DynValue, String> {
    Tensor::from_array((shape, data))
        .map(|x| x.into_dyn())
        .map_err(|e| e.to_string())
}
fn zeros(session: &Session, start: usize) -> Result<Vec<DynValue>, String> {
    session.inputs()[start..]
        .iter()
        .map(|input| {
            let ValueType::Tensor { shape, .. } = input.dtype() else {
                return Err("GigaAM state is not a tensor".into());
            };
            let shape: Vec<usize> = shape.iter().map(|n| (*n).max(1) as usize).collect();
            tensor_f(shape.clone(), vec![0.0; shape.iter().product()])
        })
        .collect()
}
fn run(session: &mut Session, input: &[DynValue]) -> Result<Vec<DynValue>, String> {
    let names: Vec<String> = session
        .inputs()
        .iter()
        .map(|i| i.name().to_owned())
        .collect();
    let values: Vec<(std::borrow::Cow<'_, str>, SessionInputValue<'_>)> = names
        .iter()
        .zip(input)
        .map(|(name, value)| (name.as_str().into(), SessionInputValue::from(value)))
        .collect();
    let outputs = session.run(values).map_err(|e| e.to_string())?;
    (0..outputs.len())
        .map(|i| {
            if let Ok((shape, data)) = outputs[i].try_extract_tensor::<f32>() {
                tensor_f(shape.iter().map(|x| *x as usize).collect(), data.to_vec())
            } else {
                let (shape, data) = outputs[i]
                    .try_extract_tensor::<i64>()
                    .map_err(|e| e.to_string())?;
                tensor_i(shape.iter().map(|x| *x as usize).collect(), data.to_vec())
            }
        })
        .collect()
}
fn load(path: &Path, threads: usize) -> Result<Session, String> {
    Session::builder()
        .map_err(|e| e.to_string())?
        .with_intra_threads(threads)
        .map_err(|e| e.to_string())?
        .commit_from_file(path)
        .map_err(|e| format!("GigaAM {}: {e}", path.display()))
}
struct Stream {
    mel_frames: usize,
    frontend: Session,
    encoder: Session,
    decoder: Session,
    joint: Session,
    front_state: Vec<DynValue>,
    encoder_state: Vec<DynValue>,
    decoder_state: Vec<DynValue>,
    prediction: DynValue,
    position: i64,
    valid: i64,
    pieces: Vec<String>,
    tokens: Vec<usize>,
    pending: Vec<f32>,
    filters: Vec<f32>,
    fft: std::sync::Arc<dyn rustfft::Fft<f32>>,
}
impl Stream {
    /// Loads the four sessions and the vocabulary (the reason of a failure is the technical text underneath).
    fn open(dir: &Path, mel_frames: usize) -> Result<Self, String> {
        crate::ort_runtime::ensure_loaded()?;
        let frontend = load(&dir.join("frontend.onnx"), 1)?;
        let encoder = load(
            &dir.join("step.onnx"),
            crate::stt::local_threads::session_threads(),
        )?;
        let mut decoder = load(&dir.join("decoder.onnx"), 1)?;
        let joint = load(&dir.join("joint.onnx"), 1)?;
        let front_state = zeros(&frontend, 2)?;
        let encoder_state = zeros(&encoder, 5)?;
        let mut decoder_inputs = vec![tensor_i(vec![1, 1], vec![BLANK as i64])?];
        decoder_inputs.extend(zeros(&decoder, 1)?);
        let mut out = run(&mut decoder, &decoder_inputs)?.into_iter();
        let prediction = out.next().ok_or("decoder returned no prediction")?;
        let decoder_state = out.collect();
        let pieces: Vec<String> = std::fs::read_to_string(dir.join("pieces.txt"))
            .map_err(|e| e.to_string())?
            .lines()
            .map(str::to_owned)
            .collect();
        if pieces.len() != BLANK {
            return Err(format!(
                "GigaAM expected {BLANK} pieces, got {}",
                pieces.len()
            ));
        }
        let mel_max = 2595.0_f64 * (1.0_f64 + 8000.0 / 700.0).log10();
        let mel: Vec<f64> = (0..66)
            .map(|i| 700.0 * (10_f64.powf((mel_max * i as f64 / 65.0) / 2595.0) - 1.0))
            .collect();
        let mut filters = vec![0.0; 161 * 64];
        for f in 0..161 {
            let hz = f as f64 * 50.0;
            for m in 0..64 {
                filters[f * 64 + m] = ((hz - mel[m]) / (mel[m + 1] - mel[m]))
                    .min((mel[m + 2] - hz) / (mel[m + 2] - mel[m + 1]))
                    .max(0.0) as f32;
            }
        }
        Ok(Self {
            mel_frames,
            frontend,
            encoder,
            decoder,
            joint,
            front_state,
            encoder_state,
            decoder_state,
            prediction,
            position: 0,
            valid: 0,
            pieces,
            tokens: vec![],
            pending: vec![],
            filters,
            fft: FftPlanner::new().plan_fft_forward(WINDOW),
        })
    }
}

impl LiveStream for Stream {
    fn reset(&mut self) -> Result<(), String> {
        self.front_state = zeros(&self.frontend, 2)?;
        self.encoder_state = zeros(&self.encoder, 5)?;
        let mut input = vec![tensor_i(vec![1, 1], vec![BLANK as i64])?];
        input.extend(zeros(&self.decoder, 1)?);
        let mut out = run(&mut self.decoder, &input)?.into_iter();
        self.prediction = out.next().ok_or("decoder missing prediction")?;
        self.decoder_state = out.collect();
        self.position = 0;
        self.valid = 0;
        self.pending.clear();
        self.tokens.clear();
        Ok(())
    }
    fn text(&self) -> String {
        self.tokens
            .iter()
            .filter_map(|&i| self.pieces.get(i))
            .cloned()
            .collect::<String>()
            .replace('▁', " ")
            .trim_start()
            .to_owned()
    }
    fn accept(&mut self, pcm: &[i16], final_chunk: bool) -> Result<(), String> {
        self.pending.extend(pcm.iter().map(|&s| s as f32 / 32768.0));
        loop {
            let frames = if self.pending.len() >= WINDOW {
                1 + (self.pending.len() - WINDOW) / HOP
            } else {
                0
            };
            if frames < self.mel_frames && !(final_chunk && frames > 0) {
                break;
            }
            self.step(frames.min(self.mel_frames))?;
        }
        Ok(())
    }
}

impl Stream {
    fn step(&mut self, count: usize) -> Result<(), String> {
        let mut features = vec![0.0_f32; 64 * self.mel_frames];
        let mut fft = vec![Complex::new(0.0, 0.0); WINDOW];
        for t in 0..count {
            for (i, slot) in fft.iter_mut().enumerate() {
                let window =
                    0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / WINDOW as f32).cos();
                *slot = Complex::new(self.pending[t * HOP + i] * window, 0.0);
            }
            self.fft.process(&mut fft);
            for m in 0..64 {
                let power: f32 = (0..161)
                    .map(|f| fft[f].norm_sqr() * self.filters[f * 64 + m])
                    .sum();
                features[m * self.mel_frames + t] = power.clamp(1e-9, 1e9).ln();
            }
        }
        self.pending.drain(..count * HOP);
        let mut input = vec![
            tensor_f(vec![1, 64, self.mel_frames], features)?,
            tensor_i(vec![1], vec![count as i64])?,
        ];
        input.append(&mut self.front_state);
        let mut front = run(&mut self.frontend, &input)?.into_iter();
        let pre = front.next().ok_or("frontend missing features")?;
        let lengths = front.next().ok_or("frontend missing lengths")?;
        self.front_state = front.collect();
        let mut input = vec![
            pre,
            lengths,
            tensor_i(vec![1], vec![(self.mel_frames / 4) as i64])?,
            tensor_i(vec![1], vec![self.position])?,
            tensor_i(vec![1], vec![self.valid])?,
        ];
        input.append(&mut self.encoder_state);
        let mut encoded = run(&mut self.encoder, &input)?.into_iter();
        let frames = encoded.next().ok_or("encoder missing frames")?;
        let lengths = encoded.next().ok_or("encoder missing lengths")?;
        self.position = encoded
            .next()
            .ok_or("encoder missing position")?
            .try_extract_tensor::<i64>()
            .map_err(|e| e.to_string())?
            .1[0];
        self.valid = encoded
            .next()
            .ok_or("encoder missing valid")?
            .try_extract_tensor::<i64>()
            .map_err(|e| e.to_string())?
            .1[0];
        self.encoder_state = encoded.collect();
        let length = lengths
            .try_extract_tensor::<i64>()
            .map_err(|e| e.to_string())?
            .1[0] as usize;
        let (shape, data) = frames
            .try_extract_tensor::<f32>()
            .map_err(|e| e.to_string())?;
        let (dim, time) = (shape[1] as usize, shape[2] as usize);
        if length > time {
            return Err("GigaAM encoder length exceeds output".into());
        }
        for t in 0..length {
            let frame: Vec<f32> = (0..dim).map(|d| data[d * time + t]).collect();
            for _ in 0..10 {
                let pred = self
                    .prediction
                    .try_extract_tensor::<f32>()
                    .map_err(|e| e.to_string())?
                    .1
                    .to_vec();
                let logits = run(
                    &mut self.joint,
                    &[
                        tensor_f(vec![1, dim, 1], frame.clone())?,
                        tensor_f(vec![1, pred.len(), 1], pred)?,
                    ],
                )?;
                let scores = logits[0]
                    .try_extract_tensor::<f32>()
                    .map_err(|e| e.to_string())?
                    .1;
                let label = scores
                    .iter()
                    .enumerate()
                    .max_by(|a, b| a.1.total_cmp(b.1))
                    .map(|(i, _)| i)
                    .ok_or("empty GigaAM scores")?;
                if label == BLANK {
                    break;
                }
                if label >= self.pieces.len() {
                    return Err(format!("invalid GigaAM token {label}"));
                }
                self.tokens.push(label);
                let mut inputs = vec![tensor_i(vec![1, 1], vec![label as i64])?];
                inputs.append(&mut self.decoder_state);
                let mut out = run(&mut self.decoder, &inputs)?.into_iter();
                self.prediction = out.next().ok_or("decoder missing prediction")?;
                self.decoder_state = out.collect();
            }
        }
        Ok(())
    }
}

// Endpointing is independent of the capture pipeline's fixed loudness threshold.
// A token also proves that the model is still hearing speech, even if the VAD
// is uncertain (for example with a quiet microphone).
struct Endpoint {
    vad: Box<dyn super::vad::Vad>,
    pending: Vec<f32>,
    silence: usize,
}

impl Endpoint {
    fn new(vad: Box<dyn super::vad::Vad>) -> Self {
        Self {
            vad,
            pending: Vec::new(),
            silence: 0,
        }
    }

    fn feed(&mut self, audio: &[i16]) {
        self.pending
            .extend(audio.iter().map(|&s| s as f32 / 32768.0));
        let mut consumed = 0;
        while self.pending.len() - consumed >= super::vad::WINDOW {
            let end = consumed + super::vad::WINDOW;
            if self.vad.push_window(&self.pending[consumed..end]) {
                self.silence = 0;
            } else {
                self.silence = self.silence.saturating_add(super::vad::WINDOW);
            }
            consumed = end;
        }
        self.pending.drain(..consumed);
    }

    fn recognized(&mut self) {
        self.silence = 0;
    }
    fn should_finish(&self) -> bool {
        self.silence >= 16_000
    }
    fn reset(&mut self) {
        self.silence = 0;
    }
}

/// Hands one chunk to the inference thread without ever waiting: the audio loop also serves the other
/// side and the recording. A full queue drops the chunk and counts it (the first drop and every doubling
/// of the count is logged); a thread that is gone is an error the window can show.
fn queue_chunk(tx: &std_mpsc::SyncSender<AudioChunk>, chunk: AudioChunk, dropped: &mut u64) -> Result<(), UserError> {
    match tx.try_send(chunk) {
        Ok(()) => Ok(()),
        Err(std_mpsc::TrySendError::Full(_)) => {
            *dropped += 1;
            if dropped.is_power_of_two() {
                log::warn!("GigaAM is behind: {dropped} audio chunks dropped so far");
            }
            Ok(())
        }
        Err(std_mpsc::TrySendError::Disconnected(_)) => Err(UserError::new("stt.gigaamStopped")),
    }
}

pub struct GigaAmSTT {
    context_ms: u32,
    model_path: PathBuf,
    model_id: String,
    language: String,
    tx: Option<std_mpsc::SyncSender<AudioChunk>>,
    /// Chunks dropped because the model was behind, in this stream.
    dropped_chunks: u64,
    thread: Option<thread::JoinHandle<()>>,
    _local_session: crate::stt::local_threads::LocalSession,
}
impl Default for GigaAmSTT {
    fn default() -> Self {
        Self::new()
    }
}

impl GigaAmSTT {
    pub fn new() -> Self {
        Self::with_context_ms(DEFAULT_CONTEXT_MS)
    }

    pub fn with_context_ms(context_ms: u32) -> Self {
        Self {
            context_ms,
            model_path: PathBuf::new(),
            model_id: GIGAAM_MODEL_ID.into(),
            language: "ru".into(),
            tx: None,
            dropped_chunks: 0,
            thread: None,
            _local_session: crate::stt::local_threads::LocalSession::register(),
        }
    }
    pub fn set_model(&mut self, id: &str, path: PathBuf) {
        self.model_id = id.to_owned();
        self.model_path = path;
    }
}
#[async_trait]
impl STTProvider for GigaAmSTT {
    fn provider_name(&self) -> &str {
        "GigaAM Streaming"
    }
    fn provider_type(&self) -> STTProviderType {
        STTProviderType::GigaAm
    }
    async fn start_stream(&mut self, results: mpsc::Sender<TranscriptResult>) -> Result<(), Error> {
        if self.tx.is_some() {
            return Err(UserError::new("stt.gigaamAlreadyActive").into());
        }
        let path = self.model_path.clone();
        let id = self.model_id.clone();
        let context_ms = self.context_ms;
        let language = super::provider::reported_language(&self.language);
        let (tx, rx) = std_mpsc::sync_channel::<AudioChunk>(AUDIO_QUEUE_CHUNKS);
        let (ready_tx, ready_rx) = tokio::sync::oneshot::channel();
        let handle = thread::Builder::new()
            .name("gigaam-stream".into())
            .spawn(move || {
                let mut stream = match open_stream(&path, &id, context_ms) {
                    Ok(s) => {
                        let _ = ready_tx.send(Ok(()));
                        s
                    }
                    Err(e) => {
                        let _ = ready_tx.send(Err(e));
                        return;
                    }
                };
                let mut start = 0;
                let detector = super::vad::create();
                log::info!("GigaAM endpointing uses {} VAD", detector.name());
                let mut endpoint = Endpoint::new(detector);
                let mut last_text = String::new();
                let mut segment = 0u64;
                let mut segment_samples = 0usize;
                let emit = |text: String, is_final, start, segment| TranscriptResult {
                    text,
                    is_final,
                    confidence: 1.0,
                    timestamp_ms: start,
                    speaker: None,
                    language: language.clone(),
                    segment_id: Some(format!("gigaam_{segment}")),
                    duration_ms: None,
                    speaker_tag: None,
                    turn: None,
                };
                for chunk in rx {
                    if start == 0 {
                        start = chunk
                            .timestamp_ms
                            .saturating_sub(chunk.pcm_data.len() as u64 / 16);
                    }
                    endpoint.feed(&chunk.pcm_data);
                    if let Err(e) = stream.accept(&chunk.pcm_data, false) {
                        log::error!("GigaAM inference: {e}");
                        return;
                    }
                    // The count starts with the first word, not with the silence before it.
                    let text = stream.text();
                    if text.is_empty() {
                        segment_samples = 0;
                    } else {
                        segment_samples += chunk.pcm_data.len();
                    }
                    if !text.is_empty() && text != last_text {
                        endpoint.recognized();
                        let _ = results.try_send(emit(text.clone(), false, start, segment));
                        last_text = text;
                    }
                    if (endpoint.should_finish() || segment_samples >= MAX_SEGMENT_SAMPLES)
                        && !last_text.is_empty()
                    {
                        if let Err(e) = stream.accept(&[], true) {
                            log::error!("GigaAM flush: {e}");
                            return;
                        }
                        let text = stream.text();
                        if !text.is_empty() {
                            let _ = results.blocking_send(emit(text, true, start, segment));
                        }
                        segment += 1;
                        start = 0;
                        segment_samples = 0;
                        endpoint.reset();
                        last_text.clear();
                        if let Err(e) = stream.reset() {
                            log::error!("GigaAM reset: {e}");
                            return;
                        }
                    }
                }
                if let Err(e) = stream.accept(&[], true) {
                    log::error!("GigaAM final flush: {e}");
                    return;
                }
                let text = stream.text();
                if !text.is_empty() {
                    let _ = results.blocking_send(emit(text, true, start, segment));
                }
            })?;
        match ready_rx.await {
            Ok(Ok(())) => {
                self.tx = Some(tx);
                self.dropped_chunks = 0;
                self.thread = Some(handle);
                Ok(())
            }
            Ok(Err(e)) => Err(e.into()),
            // The thread ended before it said anything: it stopped (or panicked) while loading.
            Err(_) => Err(UserError::new("stt.gigaamStopped").into()),
        }
    }
    async fn feed_audio(&mut self, chunk: AudioChunk) -> Result<(), Error> {
        if let Some(tx) = &self.tx {
            queue_chunk(tx, chunk, &mut self.dropped_chunks)?;
        }
        Ok(())
    }
    async fn stop_stream(&mut self) -> Result<(), Error> {
        self.tx.take();
        if self.dropped_chunks > 0 {
            log::warn!("GigaAM was behind in this stream: {} audio chunks were dropped", self.dropped_chunks);
        }
        if let Some(t) = self.thread.take() {
            tokio::task::spawn_blocking(move || t.join())
                .await
                .map_err(UserError::internal)?
                .map_err(|_| UserError::new("stt.gigaamStopped"))?;
        }
        Ok(())
    }
    async fn test_connection(&self) -> Result<bool, Error> {
        context_frames(self.context_ms)?;
        validate_model(&self.model_path, &self.model_id)?;
        if self.model_id == GIGAAM_CUDA_ID {
            let path = self.model_path.clone();
            let ms = self.context_ms;
            tokio::task::spawn_blocking(move || open_stream(&path, GIGAAM_CUDA_ID, ms).map(drop))
                .await
                .map_err(UserError::internal)??;
        }
        Ok(true)
    }
    fn set_language(&mut self, language: &str) {
        self.language = language
            .split('-')
            .next()
            .unwrap_or(language)
            .to_lowercase();
    }
}

#[cfg(test)]
mod endpoint_tests {
    use super::*;

    struct NoSpeech;
    impl super::super::vad::Vad for NoSpeech {
        fn push_window(&mut self, _: &[f32]) -> bool {
            false
        }
        fn reset(&mut self) {}
        fn name(&self) -> &'static str {
            "test"
        }
    }

    #[test]
    fn selected_language_is_used_for_transcript_metadata() {
        let mut provider = GigaAmSTT::new();
        provider.set_language("en-GB");
        assert_eq!(
            super::super::provider::reported_language(&provider.language).as_deref(),
            Some("en")
        );
        provider.set_language("ru-RU");
        assert_eq!(
            super::super::provider::reported_language(&provider.language).as_deref(),
            Some("ru")
        );
        provider.set_language("auto");
        assert_eq!(
            super::super::provider::reported_language(&provider.language),
            None
        );
    }

    /// Runs the real model on the bundled English speech clip (the one the speed check uses) at
    /// every interval and prints what it wrote and how long it took: `NEXQ_GIGAAM_SMOKE_DIR=<folder
    /// with the five model files> NEXQ_REQUIRE_ORT=1 cargo test --lib gigaam_smoke -- --ignored --nocapture`.
    #[test]
    #[ignore = "needs the downloaded model"]
    fn gigaam_smoke_runs_every_interval() {
        let Some(dir) = std::env::var_os("NEXQ_GIGAAM_SMOKE_DIR") else {
            return;
        };
        let dir = PathBuf::from(dir);
        let clip = crate::stt::local_engines::validate::speed_clip();
        let seconds = clip.len() as f64 / 16_000.0;
        for ms in [160, 320, 640] {
            let mut stream = open_stream(&dir, GIGAAM_MODEL_ID, ms).expect("the model loads");
            let started = std::time::Instant::now();
            for piece in clip.chunks(1600) {
                stream.accept(piece, false).expect("a step runs");
            }
            stream.accept(&[], true).expect("the flush runs");
            let took = started.elapsed().as_secs_f64();
            println!("GigaAM {ms} ms: {seconds:.1} s of speech in {took:.2} s (x{:.2} real time): {}", took / seconds, stream.text());
            assert!(!stream.text().is_empty(), "{ms} ms wrote nothing for clear English speech");
        }
    }

    #[test]
    fn legacy_ids_keep_int8_and_an_explicit_cuda_choice_never_falls_back() {
        assert_eq!(model_id(None), GIGAAM_MODEL_ID);
        assert_eq!(model_id(Some("zipformer-en-20M")), GIGAAM_MODEL_ID);
        assert_eq!(model_id(Some(GIGAAM_CUDA_ID)), GIGAAM_CUDA_ID);
        assert_eq!(model_id(Some("gigaam-unknown")), "gigaam-unknown");
        assert!(open_stream(Path::new(""), GIGAAM_CUDA_ID, 160).err().unwrap().is("model.downloadDamaged"));
    }

    #[test]
    #[ignore = "needs NEXQ_GIGAAM_CUDA_WEIGHTS, the CUDA runtime and an NVIDIA GPU"]
    fn gigaam_cuda_smoke_streams_before_flush_and_resets() {
        let path = PathBuf::from(std::env::var_os("NEXQ_GIGAAM_CUDA_WEIGHTS").expect("weights"));
        let clip = crate::stt::local_engines::validate::speed_clip();
        for ms in [160, 320, 640] {
            let mut stream = open_stream(&path, GIGAAM_CUDA_ID, ms).expect("CUDA warmup");
            let mut first = None;
            for (i, piece) in clip.chunks(320).enumerate() {
                stream.accept(piece, false).unwrap();
                if first.is_none() && !stream.text().is_empty() {
                    first = Some((i, stream.text()));
                }
            }
            let (i, partial) = first.expect("interim result before flush");
            stream.accept(&[], true).unwrap();
            let text = stream.text();
            println!("FP16 CUDA {ms} ms, first partial at {} ms: {partial:?}, final: {text}", (i + 1) * 20);
            assert!(text.starts_with(&partial) && text.len() > partial.len());
            assert!(text.to_lowercase().contains("yellow lamps"));
            stream.reset().unwrap();
            stream.accept(&[0; 320], false).unwrap();
            stream.accept(&[], true).unwrap();
            assert!(stream.text().is_empty(), "old tokens leaked into the next utterance");
        }
    }

    #[test]
    fn supported_contexts_map_to_the_exported_frame_sizes() {
        assert_eq!(context_frames(160).unwrap(), 16);
        assert_eq!(context_frames(320).unwrap(), 32);
        assert_eq!(context_frames(640).unwrap(), 64);
        assert!(context_frames(0).is_err());
        assert!(context_frames(480).is_err());
    }

    #[test]
    fn user_visible_errors_are_coded() {
        let err = context_frames(480).unwrap_err();
        assert!(err.is("stt.gigaamContext"), "{err}");
        assert_eq!(err.params["ms"], 480);
        let empty = std::env::temp_dir().join(format!("nexq-gigaam-empty-{}", std::process::id()));
        std::fs::create_dir_all(&empty).unwrap();
        let err = validate(&empty).unwrap_err();
        assert!(err.is("stt.gigaamFileMissing"), "{err}");
        assert_eq!(err.params["name"], "frontend.onnx");
        let _ = std::fs::remove_dir_all(&empty);
        // A context or a folder that is wrong is told before any model is loaded, with the same codes.
        assert!(open_stream(&empty, GIGAAM_MODEL_ID, 480).err().unwrap().is("stt.gigaamContext"));
        assert!(open_stream(&empty, GIGAAM_MODEL_ID, 160).err().unwrap().is("stt.gigaamFileMissing"));
        let started = tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(async {
            let mut p = GigaAmSTT::new();
            let (results, _rx) = mpsc::channel(1);
            p.start_stream(results).await
        });
        let boxed = started.unwrap_err();
        assert!(crate::stt::user_error_of(boxed.as_ref()).is("stt.gigaamFileMissing"));
    }

    fn chunk() -> AudioChunk {
        AudioChunk { pcm_data: vec![0; 320], source: crate::audio::AudioSource::Mic, timestamp_ms: 0, is_speech: false }
    }

    #[test]
    fn a_slow_model_drops_audio_instead_of_growing_the_queue_and_a_stopped_one_is_an_error() {
        let (tx, rx) = std_mpsc::sync_channel::<AudioChunk>(2);
        let mut dropped = 0;
        for _ in 0..5 {
            queue_chunk(&tx, chunk(), &mut dropped).unwrap();
        }
        assert_eq!(dropped, 3, "two chunks fit, three were dropped");
        assert_eq!(rx.try_iter().count(), 2, "the queue never held more than its capacity");
        drop(rx);
        let err = queue_chunk(&tx, chunk(), &mut dropped).unwrap_err();
        assert!(err.is("stt.gigaamStopped"), "{err}");
    }

    #[test]
    fn recognized_words_prevent_false_silence_from_cutting_off_speech() {
        let mut endpoint = Endpoint::new(Box::new(NoSpeech));
        endpoint.feed(&vec![0; 16_384]);
        assert!(endpoint.should_finish());
        endpoint.recognized();
        endpoint.feed(&vec![0; 8_192]);
        assert!(!endpoint.should_finish());
        endpoint.feed(&vec![0; 8_192]);
        assert!(endpoint.should_finish());
    }
}
