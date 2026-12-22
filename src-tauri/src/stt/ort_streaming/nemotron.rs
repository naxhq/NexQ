// Nemotron streaming (cache-aware FastConformer RNN-T) in our own ONNX Runtime.
//
// The sherpa-onnx exports of Nemotron Speech Streaming EN 0.6B and Nemotron 3.5
// ASR Streaming 0.6B are cache-aware: one encoder call takes a fixed window of
// log-mel frames plus three cache tensors and returns the encoder frames for
// the new audio plus the next caches. Everything the model needs to be driven
// (window, shift, cache shapes, language prompts) sits in the encoder's ONNX
// metadata, the same contract sherpa-onnx's OnlineTransducerNeMoModel reads.
//
// What lives here:
// - `NemotronMeta`: that metadata, parsed.
// - `StreamFbank`: the 128-bin log-mel front end with the exact framing of
//   sherpa-onnx's streaming extractor (kaldi-native-fbank, snip_edges=false).
// - `OrtDecoder`: encoder + cache pairing + greedy RNN-T over decoder/joiner.
// - `Streamer`: partials on every chunk, finals at a Silero VAD pause.
//
// Text is not produced after the fact: every 560 ms chunk is decoded as it
// arrives, so a partial (`is_final: false`) goes out whenever it has new tokens.

use super::nemo::{gather_encoder_frame, predict, Features, Prediction};
use super::segmenter::{argmax, SegmenterConfig};
use super::{AudioMessage, StateTensor, TranscriptResult, SAMPLE_RATE};
use crate::stt::vad::{self, Vad, WINDOW};
use ort::session::{Session, SessionInputValue};
use ort::value::{DynValue, Tensor, TensorRef, ValueType};
use rustfft::{num_complex::Complex, FftPlanner};
use std::borrow::Cow;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::mpsc;

/// Samples in `ms` milliseconds of 16 kHz audio.
const fn ms(ms: usize) -> usize {
    SAMPLE_RATE as usize / 1000 * ms
}

/// Samples per feature frame (10 ms).
const HOP: usize = 160;
/// Samples in one analysis window (25 ms).
const FRAME_LEN: usize = 400;
/// FFT size the window is padded to.
const FFT_LEN: usize = 512;
/// Most symbols the joiner may emit for one encoder frame.
const MAX_SYMBOLS_PER_FRAME: usize = 10;
/// With no audio arriving for this long, what is buffered is finished.
const IDLE_FLUSH: Duration = Duration::from_millis(800);
/// How long one wait for audio lasts before the stop flag and idle time are checked.
const POLL: Duration = Duration::from_millis(100);

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------

/// What an encoder's ONNX metadata says about a Nemotron streaming export.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct NemotronMeta {
    /// Token count including the blank, which is the last id.
    pub vocab_size: usize,
    /// Feature frames per encoder call.
    pub window: usize,
    /// Feature frames the window advances per call.
    pub shift: usize,
    pub subsampling: usize,
    /// Mel bins.
    pub feat_dim: usize,
    pub pred_layers: usize,
    pub pred_hidden: usize,
    /// `cache_last_channel` without its batch dimension.
    pub channel_cache: [usize; 3],
    /// `cache_last_time` without its batch dimension.
    pub time_cache: [usize; 3],
    /// Language prompts; only the multilingual export has them.
    pub prompts: Option<PromptTable>,
}

impl NemotronMeta {
    /// Parses the metadata read through `get` (key to value).
    pub(super) fn parse(get: impl Fn(&str) -> Option<String>) -> Result<Self, String> {
        let number = |key: &str| -> Result<usize, String> {
            get(key)
                .ok_or_else(|| format!("encoder metadata has no '{key}'"))?
                .trim()
                .parse::<usize>()
                .map_err(|e| format!("encoder metadata '{key}' is not a number: {e}"))
        };
        // No normalization is the only contract the streaming exports use; a
        // per-feature one would need statistics over a whole utterance.
        let normalize = get("normalize_type").unwrap_or_default();
        if !matches!(normalize.trim(), "" | "NA") {
            return Err(format!("unsupported feature normalization '{normalize}' in a streaming NeMo export"));
        }
        let window = number("window_size")?;
        let shift = number("chunk_shift")?;
        if window == 0 || shift == 0 || shift > window {
            return Err(format!("implausible streaming window {window} / shift {shift}"));
        }
        let prompts = match get("prompt_dictionary") {
            Some(json) if !json.trim().is_empty() => {
                Some(PromptTable::parse(&json, get("auto_prompt_id").and_then(|v| v.trim().parse().ok()))?)
            }
            _ => None,
        };
        Ok(Self {
            // NeMo's vocab_size leaves the blank out.
            vocab_size: number("vocab_size")? + 1,
            window,
            shift,
            subsampling: number("subsampling_factor")?,
            feat_dim: number("feat_dim")?,
            pred_layers: number("pred_rnn_layers")?,
            pred_hidden: number("pred_hidden")?,
            channel_cache: [number("cache_last_channel_dim1")?, number("cache_last_channel_dim2")?, number("cache_last_channel_dim3")?],
            time_cache: [number("cache_last_time_dim1")?, number("cache_last_time_dim2")?, number("cache_last_time_dim3")?],
            prompts,
        })
    }

    pub(super) fn blank(&self) -> usize {
        self.vocab_size - 1
    }
}

/// Language name to prompt id, as the multilingual export declares it.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct PromptTable {
    by_language: HashMap<String, i64>,
    auto: i64,
}

/// Prompt id the multilingual export uses for "detect the language".
const DEFAULT_AUTO_PROMPT: i64 = 101;

/// `"pt_BR"`, `"<pt-BR>"` and `" PT-br "` all name the same language.
fn normalize_language(language: &str) -> String {
    let trimmed = language.trim().trim_matches(|c| c == '"' || c == '\'');
    let trimmed = trimmed.strip_prefix('<').and_then(|t| t.strip_suffix('>')).unwrap_or(trimmed);
    trimmed.replace('_', "-").to_lowercase()
}

impl PromptTable {
    fn parse(json: &str, auto_override: Option<i64>) -> Result<Self, String> {
        let value: serde_json::Value = serde_json::from_str(json).map_err(|e| format!("prompt_dictionary: {e}"))?;
        let object = value.as_object().ok_or("prompt_dictionary is not an object")?;
        let mut entries: Vec<(String, i64)> = object
            .iter()
            .filter_map(|(key, id)| id.as_i64().filter(|id| *id >= 0).map(|id| (normalize_language(key), id)))
            .filter(|(key, _)| !key.is_empty())
            .collect();
        // Sorted, so a bare language ("en") that is not listed resolves to a fixed locale.
        entries.sort();
        let mut by_language: HashMap<String, i64> = HashMap::new();
        for (key, id) in &entries {
            by_language.entry(key.clone()).or_insert(*id);
        }
        let auto = by_language.get("auto").copied().or(auto_override).unwrap_or(DEFAULT_AUTO_PROMPT);
        by_language.entry("auto".into()).or_insert(auto);
        for (key, id) in &entries {
            if let Some((base, _)) = key.split_once('-') {
                if !base.is_empty() {
                    by_language.entry(base.to_string()).or_insert(*id);
                }
            }
        }
        Ok(Self { by_language, auto })
    }

    /// The prompt for a language setting. Empty, "auto" and unknown languages
    /// fall back to auto-detect (the second is logged by the caller).
    pub(super) fn resolve(&self, language: &str) -> (i64, bool) {
        let key = normalize_language(language);
        if key.is_empty() || key == "auto" {
            return (self.auto, true);
        }
        if let Some(id) = self.by_language.get(&key) {
            return (*id, true);
        }
        if let Some(id) = key.split_once('-').and_then(|(base, _)| self.by_language.get(base)) {
            return (*id, true);
        }
        (self.auto, false)
    }
}

// ---------------------------------------------------------------------------
// Cache-aware encoder: pairing inputs with their `*_next` outputs
// ---------------------------------------------------------------------------

/// The output that carries the next value of encoder state input `input`:
/// `new_<input>` (zipformer exports) or `<input>_next` (NeMo cache exports),
/// where the length cache is named `<stem>_next_len` rather than `<input>_next`.
pub(super) fn paired_state_output(input: &str, outputs: &[String]) -> Option<String> {
    let mut candidates = vec![format!("new_{input}"), format!("{input}_next")];
    if let Some(stem) = input.strip_suffix("_len") {
        candidates.push(format!("{stem}_next_len"));
    }
    candidates.into_iter().find(|name| outputs.iter().any(|o| o == name))
}

/// One cache tensor and the output that replaces it after every call.
struct CacheSlot {
    input: String,
    output: String,
    shape: Vec<usize>,
    value: StateTensor,
}

/// The encoder session's wiring: which input is which, and the caches.
struct CacheEncoder {
    audio: String,
    length: Option<String>,
    prompt: Option<String>,
    /// Names of the encoder's inputs, in graph order.
    input_order: Vec<String>,
    caches: Vec<CacheSlot>,
    /// Name of the output holding the encoder frames.
    frames_output: String,
    /// Mel bins and the window the model was exported for.
    feat_dim: usize,
}

fn zero_state(session_type: &ort::value::TensorElementType, shape: &[usize]) -> StateTensor {
    let dims = ndarray::IxDyn(shape);
    match session_type {
        ort::value::TensorElementType::Int64 => StateTensor::I64(ndarray::ArrayD::zeros(dims)),
        ort::value::TensorElementType::Int32 => StateTensor::I32(ndarray::ArrayD::zeros(dims)),
        _ => StateTensor::F32(ndarray::ArrayD::zeros(dims)),
    }
}

impl CacheEncoder {
    fn discover(session: &Session, meta: &NemotronMeta) -> Result<Self, String> {
        let outputs: Vec<String> = session.outputs().iter().map(|o| o.name().to_string()).collect();
        let mut audio = None;
        let mut length = None;
        let mut prompt = None;
        let mut caches = Vec::new();
        let mut input_order = Vec::new();
        for input in session.inputs() {
            let name = input.name().to_string();
            input_order.push(name.clone());
            let ValueType::Tensor { ty, shape, .. } = input.dtype() else {
                return Err(format!("encoder input '{name}' is not a tensor"));
            };
            if let Some(output) = paired_state_output(&name, &outputs) {
                // The batch is 1; the rest comes from the metadata (the graph leaves it dynamic).
                let dims: Vec<usize> = match name.as_str() {
                    "cache_last_channel" => std::iter::once(1).chain(meta.channel_cache).collect(),
                    "cache_last_time" => std::iter::once(1).chain(meta.time_cache).collect(),
                    _ if shape.len() == 1 => vec![1],
                    _ => return Err(format!("unknown encoder cache '{name}'")),
                };
                let value = zero_state(ty, &dims);
                caches.push(CacheSlot { input: name, output, shape: dims, value });
            } else if name == "prompt_index" {
                prompt = Some(name);
            } else if shape.len() == 3 && audio.is_none() {
                audio = Some(name);
            } else if shape.len() == 1 && length.is_none() {
                length = Some(name);
            } else {
                return Err(format!("unexpected encoder input '{name}'"));
            }
        }
        let audio = audio.ok_or("encoder has no audio input")?;
        if caches.len() != 3 {
            return Err(format!("expected 3 encoder caches, found {}", caches.len()));
        }
        let frames_output = outputs.first().cloned().ok_or("encoder has no outputs")?;
        Ok(Self { audio, length, prompt, input_order, caches, frames_output, feat_dim: meta.feat_dim })
    }

    /// Clears the caches: the next window starts a fresh utterance.
    fn reset(&mut self) {
        for slot in &mut self.caches {
            slot.value = match &slot.value {
                StateTensor::F32(_) => StateTensor::F32(ndarray::ArrayD::zeros(ndarray::IxDyn(&slot.shape))),
                StateTensor::I32(_) => StateTensor::I32(ndarray::ArrayD::zeros(ndarray::IxDyn(&slot.shape))),
                StateTensor::I64(_) => StateTensor::I64(ndarray::ArrayD::zeros(ndarray::IxDyn(&slot.shape))),
            };
        }
    }

    /// Runs one window (`features` is channel-major, `feat_dim x window`) and
    /// returns the encoder frames, channel-major `(dim, time)`, plus the caches updated.
    fn run(&mut self, session: &mut Session, features: &[f32], window: usize, prompt: i64) -> Result<(Vec<f32>, usize, usize), String> {
        let mut inputs: Vec<(Cow<'_, str>, SessionInputValue<'_>)> = Vec::with_capacity(self.input_order.len());
        for name in &self.input_order {
            let value: SessionInputValue<'_> = if *name == self.audio {
                Tensor::from_array(([1usize, self.feat_dim, window], features.to_vec())).map_err(|e| e.to_string())?.into()
            } else if self.length.as_deref() == Some(name.as_str()) {
                Tensor::from_array(([1usize], vec![window as i64])).map_err(|e| e.to_string())?.into()
            } else if self.prompt.as_deref() == Some(name.as_str()) {
                Tensor::from_array(([1usize], vec![prompt])).map_err(|e| e.to_string())?.into()
            } else if let Some(slot) = self.caches.iter().find(|slot| slot.input == *name) {
                match &slot.value {
                    StateTensor::F32(a) => Tensor::from_array(a.clone()).map_err(|e| format!("cache '{name}': {e}"))?.into(),
                    StateTensor::I64(a) => Tensor::from_array(a.clone()).map_err(|e| format!("cache '{name}': {e}"))?.into(),
                    StateTensor::I32(a) => Tensor::from_array(a.clone()).map_err(|e| format!("cache '{name}': {e}"))?.into(),
                }
            } else {
                return Err(format!("no value for encoder input '{name}'"));
            };
            inputs.push((name.clone().into(), value));
        }
        let outputs = session.run(inputs).map_err(|e| format!("Nemotron encoder: {e}"))?;
        let (shape, data) = outputs[self.frames_output.as_str()].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        if shape.len() != 3 || shape[0] != 1 || shape[1] <= 0 || shape[2] <= 0 {
            return Err(format!("unexpected Nemotron encoder output shape {shape:?}"));
        }
        let (dim, time) = (shape[1] as usize, shape[2] as usize);
        let frames = data.to_vec();
        for slot in &mut self.caches {
            let next = &outputs[slot.output.as_str()];
            slot.value = match &slot.value {
                StateTensor::F32(_) => {
                    let (shape, data) = next.try_extract_tensor::<f32>().map_err(|e| format!("cache '{}': {e}", slot.output))?;
                    StateTensor::F32(rebuild(shape, data)?)
                }
                StateTensor::I64(_) => {
                    let (shape, data) = next.try_extract_tensor::<i64>().map_err(|e| format!("cache '{}': {e}", slot.output))?;
                    StateTensor::I64(rebuild(shape, data)?)
                }
                StateTensor::I32(_) => {
                    let (shape, data) = next.try_extract_tensor::<i32>().map_err(|e| format!("cache '{}': {e}", slot.output))?;
                    StateTensor::I32(rebuild(shape, data)?)
                }
            };
        }
        Ok((frames, dim, time))
    }
}

fn rebuild<T: Clone>(shape: &[i64], data: &[T]) -> Result<ndarray::ArrayD<T>, String> {
    let dims: Vec<usize> = shape.iter().map(|&d| d.max(0) as usize).collect();
    ndarray::ArrayD::from_shape_vec(ndarray::IxDyn(&dims), data.to_vec()).map_err(|e| format!("cache reshape: {e}"))
}

// ---------------------------------------------------------------------------
// Features
// ---------------------------------------------------------------------------

/// Streaming log-mel front end with sherpa-onnx's framing: frame `t` is the
/// 25 ms window centred on sample `160 t + 80` (so it starts at `160 t - 120`),
/// reflected at the edges, pre-emphasised inside the frame, Hann (periodic)
/// windowed, then `ln(mel energy + 2^-24)`. The models were exported with no
/// normalization, so there is nothing else to apply.
pub(super) struct StreamFbank {
    filters: Vec<Vec<f32>>,
    window: Vec<f32>,
    fft: Arc<dyn rustfft::Fft<f32>>,
    /// Samples from absolute index `base` on.
    samples: Vec<f32>,
    base: usize,
    /// Next frame to produce.
    next_frame: usize,
    /// Reused FFT buffers.
    spectrum: Vec<Complex<f32>>,
    scratch: Vec<Complex<f32>>,
}

impl StreamFbank {
    /// Starts a new stream: forgets all audio, keeps the filter bank and FFT plan.
    pub(super) fn reset(&mut self) {
        self.samples.clear();
        self.base = 0;
        self.next_frame = 0;
    }

    pub(super) fn new(num_mels: usize) -> Self {
        let fft = FftPlanner::new().plan_fft_forward(FFT_LEN);
        let scratch = vec![Complex::new(0.0, 0.0); fft.get_inplace_scratch_len()];
        Self {
            filters: Features::new(num_mels).filters().to_vec(),
            window: (0..FRAME_LEN).map(|i| (0.5 - 0.5 * (2.0 * std::f64::consts::PI * i as f64 / FRAME_LEN as f64).cos()) as f32).collect(),
            fft,
            samples: Vec::new(),
            base: 0,
            next_frame: 0,
            spectrum: vec![Complex::new(0.0, 0.0); FFT_LEN],
            scratch,
        }
    }

    /// Frames of zero audio all have this value in every bin.
    pub(super) fn silence_value() -> f32 {
        2.0f32.powi(-24).ln()
    }

    fn total_samples(&self) -> usize {
        self.base + self.samples.len()
    }

    /// Adds audio and appends the frames it completes to `out` (frame-major).
    pub(super) fn push(&mut self, audio: &[f32], out: &mut Vec<f32>) {
        self.samples.extend_from_slice(audio);
        // A frame is complete once the samples after its centre (200) exist.
        while self.next_frame * HOP + HOP / 2 + FRAME_LEN / 2 <= self.total_samples() {
            self.frame(self.next_frame, out);
            self.next_frame += 1;
        }
        self.trim();
    }

    /// The end of the stream: the frames that still lack samples on the right,
    /// computed with the edge reflected (kaldi-native-fbank's InputFinished).
    pub(super) fn flush(&mut self, out: &mut Vec<f32>) {
        let total = (self.total_samples() + HOP / 2) / HOP;
        while self.next_frame < total {
            self.frame(self.next_frame, out);
            self.next_frame += 1;
        }
        self.trim();
    }

    /// Drops samples no later frame needs.
    fn trim(&mut self) {
        // Frame `t` starts at `160 t - 120`. Frame 0 reflects around the first
        // samples, so nothing goes before it is done.
        if self.next_frame == 0 {
            return;
        }
        let needed_from = (self.next_frame * HOP).saturating_sub(FRAME_LEN / 2 - HOP / 2);
        if needed_from > self.base {
            let drop = (needed_from - self.base).min(self.samples.len());
            self.samples.drain(..drop);
            self.base += drop;
        }
    }

    fn sample_at(&self, index: isize) -> f32 {
        let total = self.total_samples() as isize;
        if total == 0 {
            return 0.0;
        }
        let mut i = index;
        while i < 0 || i >= total {
            i = if i < 0 { -i - 1 } else { 2 * total - 1 - i };
        }
        // Reflection only reaches the first or last samples, which are still held.
        self.samples.get((i as usize).saturating_sub(self.base)).copied().unwrap_or(0.0)
    }

    fn frame(&mut self, t: usize, out: &mut Vec<f32>) {
        let start = (t * HOP + HOP / 2) as isize - (FRAME_LEN / 2) as isize;
        self.spectrum.fill(Complex::new(0.0, 0.0));
        let mut raw = [0.0f32; FRAME_LEN];
        for (i, slot) in raw.iter_mut().enumerate() {
            *slot = self.sample_at(start + i as isize);
        }
        for i in (1..FRAME_LEN).rev() {
            raw[i] -= 0.97 * raw[i - 1];
        }
        raw[0] -= 0.97 * raw[0];
        for ((bin, sample), weight) in self.spectrum.iter_mut().zip(raw).zip(&self.window) {
            bin.re = sample * weight;
        }
        self.fft.process_with_scratch(&mut self.spectrum, &mut self.scratch);
        let mut power = [0.0f32; FFT_LEN / 2 + 1];
        for (value, bin) in power.iter_mut().zip(&self.spectrum) {
            *value = bin.norm_sqr();
        }
        let floor = 2.0f32.powi(-24);
        for filter in &self.filters {
            let energy: f32 = filter.iter().zip(&power).map(|(a, b)| a * b).sum();
            out.push((energy + floor).ln());
        }
    }
}

/// `frames` (frame-major, `n x dim`) to the channel-major `dim x n` the encoder takes.
fn channel_major(frames: &[f32], n: usize, dim: usize) -> Vec<f32> {
    let mut out = vec![0.0; frames.len()];
    for t in 0..n {
        for c in 0..dim {
            out[c * n + t] = frames[t * dim + c];
        }
    }
    out
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/// A language tag piece such as `<en-US>` or `<ja>`: sherpa-onnx drops these
/// from the text (the model emits one in auto-detect mode).
pub(super) fn is_language_tag(piece: &str) -> bool {
    let Some(inner) = piece.strip_prefix('<').and_then(|p| p.strip_suffix('>')) else { return false };
    let (base, region) = match inner.split_once('-') {
        Some((base, region)) => (base, Some(region)),
        None => (inner, None),
    };
    let base_ok = (2..=3).contains(&base.len()) && base.bytes().all(|b| b.is_ascii_lowercase());
    let region_ok = region.is_none_or(|r| r.len() == 2 && r.bytes().all(|b| b.is_ascii_uppercase()));
    base_ok && region_ok
}

fn is_cjk(c: char) -> bool {
    let cp = c as u32;
    (0x1100..=0x11FF).contains(&cp) || (0x2E80..=0xA4CF).contains(&cp) || (0xA840..=0xD7AF).contains(&cp)
        || (0xF900..=0xFAFF).contains(&cp) || (0xFE30..=0xFE4F).contains(&cp) || (0xFF65..=0xFFDC).contains(&cp)
        || (0x20000..=0x2FFFF).contains(&cp)
}

fn is_hangul(c: char) -> bool {
    let cp = c as u32;
    (0x1100..=0x11FF).contains(&cp) || (0x3130..=0x318F).contains(&cp) || (0xA960..=0xA97F).contains(&cp)
        || (0xAC00..=0xD7A3).contains(&cp) || (0xD7B0..=0xD7FF).contains(&cp) || (0xFFA0..=0xFFDC).contains(&cp)
}

fn is_punct(c: char) -> bool {
    let cp = c as u32;
    (0x21..=0x2F).contains(&cp) || (0x3A..=0x40).contains(&cp) || (0x5B..=0x60).contains(&cp) || (0x7B..=0x7E).contains(&cp)
        || (0x3000..=0x303F).contains(&cp) || (0xFF01..=0xFF0F).contains(&cp) || (0xFF1A..=0xFF20).contains(&cp)
        || (0xFF3B..=0xFF40).contains(&cp) || (0xFF5B..=0xFF65).contains(&cp)
}

/// A space between two characters of a script written without spaces (Han,
/// kana), or before punctuation, goes (sherpa-onnx's RemoveSpaceBetweenCjk).
fn remove_cjk_spaces(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let no_space_script = |c: char| is_cjk(c) && !is_hangul(c);
    let mut out = String::with_capacity(text.len());
    for (i, &c) in chars.iter().enumerate() {
        if i > 0 && c == ' ' && i + 1 < chars.len()
            && ((no_space_script(chars[i - 1]) && no_space_script(chars[i + 1])) || is_punct(chars[i + 1]))
        {
            continue;
        }
        out.push(c);
    }
    out
}

/// Token ids to text: `<unk>` and language tags dropped, `▁` a space, CJK
/// spacing fixed, the ends trimmed.
pub(super) fn assemble_text(ids: &[i64], vocab: &HashMap<i64, String>) -> String {
    let mut text = String::new();
    for id in ids {
        let Some(piece) = vocab.get(id) else { continue };
        if piece == "<unk>" || piece == "<blk>" || is_language_tag(piece) {
            continue;
        }
        text.extend(piece.chars().map(|c| if c == '▁' { ' ' } else { c }));
    }
    remove_cjk_spaces(&text).trim().to_owned()
}

// ---------------------------------------------------------------------------
// Decoding
// ---------------------------------------------------------------------------

/// The model side of the streamer: one window in, the tokens it adds out.
pub(super) trait ChunkDecoder {
    /// Decodes one encoder window (`features` is channel-major, `dim x window`).
    fn decode_window(&mut self, features: &[f32], window: usize) -> Result<Vec<i64>, String>;
    /// Starts over for a new utterance: caches and the decoder's context.
    fn reset(&mut self) -> Result<(), String>;
}

/// Encoder + decoder + joiner on ONNX Runtime, greedy RNN-T.
pub(super) struct OrtDecoder<'a> {
    encoder: &'a mut Session,
    decoder: &'a mut Session,
    joiner: &'a mut Session,
    cache: CacheEncoder,
    meta: NemotronMeta,
    prompt: i64,
    prediction: Option<Prediction>,
}

impl<'a> OrtDecoder<'a> {
    pub(super) fn new(
        encoder: &'a mut Session, decoder: &'a mut Session, joiner: &'a mut Session, meta: NemotronMeta, language: &str,
    ) -> Result<(Self, Option<String>), String> {
        let cache = CacheEncoder::discover(encoder, &meta)?;
        if cache.prompt.is_some() != meta.prompts.is_some() {
            return Err("the encoder's language prompt input and its prompt_dictionary metadata disagree".into());
        }
        let mut note = None;
        let prompt = match &meta.prompts {
            Some(table) => {
                let (id, known) = table.resolve(language);
                if !known {
                    note = Some(format!("language '{language}' is not one of the model's locales; detecting it automatically"));
                }
                id
            }
            None => 0,
        };
        Ok((Self { encoder, decoder, joiner, cache, meta, prompt, prediction: None }, note))
    }

    fn zero_states(&self) -> Result<Vec<DynValue>, String> {
        let shape = vec![self.meta.pred_layers, 1, self.meta.pred_hidden];
        let size: usize = shape.iter().product();
        (0..2)
            .map(|_| Tensor::from_array((shape.clone(), vec![0.0f32; size])).map(|t| t.into_dyn()).map_err(|e| e.to_string()))
            .collect()
    }

    fn fresh_prediction(&mut self) -> Result<Prediction, String> {
        let states = self.zero_states()?;
        predict(self.decoder, self.meta.blank() as i32, &states)
    }
}

impl ChunkDecoder for OrtDecoder<'_> {
    fn decode_window(&mut self, features: &[f32], window: usize) -> Result<Vec<i64>, String> {
        let (frames, dim, time) = self.cache.run(self.encoder, features, window, self.prompt)?;
        let blank = self.meta.blank();
        let mut prediction = match self.prediction.take() {
            Some(p) => p,
            None => self.fresh_prediction()?,
        };
        let mut tokens = Vec::new();
        let mut frame = vec![0.0f32; dim];
        for t in 0..time {
            gather_encoder_frame(&frames, time, t, &mut frame);
            for _ in 0..MAX_SYMBOLS_PER_FRAME {
                let encoder_tensor = TensorRef::from_array_view(([1usize, dim, 1], &frame[..])).map_err(|e| e.to_string())?;
                let logits = self.joiner.run(ort::inputs![encoder_tensor, &prediction.embedding]).map_err(|e| format!("Nemotron joiner: {e}"))?;
                let (_, values) = logits[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
                if values.len() != self.meta.vocab_size {
                    return Err(format!("joiner returned {} logits, expected {}", values.len(), self.meta.vocab_size));
                }
                let token = argmax(values);
                if token == blank {
                    break;
                }
                tokens.push(token as i64);
                prediction = predict(self.decoder, token as i32, &prediction.states)?;
            }
        }
        self.prediction = Some(prediction);
        Ok(tokens)
    }

    fn reset(&mut self) -> Result<(), String> {
        self.cache.reset();
        self.prediction = None;
        Ok(())
    }
}

// ---------------------------------------------------------------------------
// The streamer
// ---------------------------------------------------------------------------

fn epoch_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}

/// Turns audio into partial and final transcript lines. Everything runs on
/// the caller's thread; audio waits in the channel while a window is decoded.
pub(super) struct Streamer<'a, D: ChunkDecoder> {
    cfg: SegmenterConfig,
    dec: D,
    window: usize,
    shift: usize,
    dim: usize,
    vad: Box<dyn Vad>,
    vocab: &'a HashMap<i64, String>,
    result_tx: &'a mpsc::Sender<TranscriptResult>,
    language: Option<String>,
    /// Id number of the line being built; advances when a final has text.
    segment: u64,
    /// Samples that have not filled a VAD window yet.
    carry: Vec<f32>,
    /// While nobody talks: the last `preroll_ms` of audio.
    preroll: Vec<f32>,
    fbank: StreamFbank,
    /// Frames produced but not yet through the encoder (frame-major).
    pending: Vec<f32>,
    in_utterance: bool,
    /// Tokens of the line being built.
    tokens: Vec<i64>,
    speech_samples: usize,
    silence_run: usize,
    /// Samples of audio fed into this utterance.
    utterance_samples: usize,
    segment_start_ms: u64,
    /// The last partial sent, so an unchanged one is not sent again.
    shown_partial: Option<String>,
}

impl<'a, D: ChunkDecoder> Streamer<'a, D> {
    #[allow(clippy::too_many_arguments)]
    pub(super) fn new(
        dec: D, meta: &NemotronMeta, vad: Box<dyn Vad>, cfg: SegmenterConfig, vocab: &'a HashMap<i64, String>,
        result_tx: &'a mpsc::Sender<TranscriptResult>, language: &str, segment: u64,
    ) -> Self {
        Self {
            cfg, dec, window: meta.window, shift: meta.shift, dim: meta.feat_dim, vad, vocab, result_tx,
            language: crate::stt::provider::reported_language(language), segment,
            carry: Vec::with_capacity(WINDOW),
            preroll: Vec::new(),
            fbank: StreamFbank::new(meta.feat_dim),
            pending: Vec::new(),
            in_utterance: false,
            tokens: Vec::new(),
            speech_samples: 0,
            silence_run: 0,
            utterance_samples: 0,
            segment_start_ms: 0,
            shown_partial: None,
        }
    }

    fn pending_frames(&self) -> usize {
        self.pending.len() / self.dim
    }

    /// Takes a chunk of 16 kHz PCM that arrived at `arrived_ms` (epoch ms).
    pub(super) fn feed(&mut self, audio: &[i16], arrived_ms: u64) -> Result<(), String> {
        let chunk_start_ms = arrived_ms.saturating_sub(audio.len() as u64 * 1000 / SAMPLE_RATE as u64);
        let mut consumed = 0;
        while consumed < audio.len() {
            let take = (WINDOW - self.carry.len()).min(audio.len() - consumed);
            self.carry.extend(audio[consumed..consumed + take].iter().map(|&x| x as f32 / 32768.0));
            consumed += take;
            if self.carry.len() == WINDOW {
                let window = std::mem::take(&mut self.carry);
                let end_ms = chunk_start_ms + consumed as u64 * 1000 / SAMPLE_RATE as u64;
                self.voice_window(&window, end_ms)?;
                self.carry = window;
                self.carry.clear();
            }
        }
        Ok(())
    }

    fn voice_window(&mut self, window: &[f32], end_ms: u64) -> Result<(), String> {
        let speech = self.vad.push_window(window);
        if !self.in_utterance {
            // Only the pre-roll is worth keeping while nobody talks: the encoder sleeps.
            self.preroll.extend_from_slice(window);
            let keep = ms(self.cfg.preroll_ms);
            if self.preroll.len() > keep {
                self.preroll.drain(..self.preroll.len() - keep);
            }
            if !speech {
                return Ok(());
            }
            self.begin(end_ms)?;
            self.speech_samples = WINDOW;
            return self.run_ready();
        }
        self.utterance_samples += WINDOW;
        self.audio_in(window);
        if speech {
            self.speech_samples += WINDOW;
            self.silence_run = 0;
        } else {
            self.silence_run += WINDOW;
        }
        let pause = if self.utterance_samples >= ms(self.cfg.long_segment_ms) { self.cfg.long_pause_ms } else { self.cfg.pause_ms };
        if self.silence_run >= ms(pause) {
            self.end_utterance(false, end_ms)
        } else if self.utterance_samples >= ms(self.cfg.max_segment_ms) {
            // A hard cut: speech that is still going on continues in the next line.
            self.end_utterance(true, end_ms)
        } else {
            self.run_ready()
        }
    }

    /// Starts an utterance from the pre-roll (which already holds the window that woke it).
    fn begin(&mut self, end_ms: u64) -> Result<(), String> {
        self.dec.reset()?;
        self.fbank.reset();
        self.pending.clear();
        self.tokens.clear();
        self.shown_partial = None;
        self.silence_run = 0;
        self.in_utterance = true;
        let preroll = std::mem::take(&mut self.preroll);
        self.utterance_samples = preroll.len();
        self.segment_start_ms = end_ms.saturating_sub(preroll.len() as u64 * 1000 / SAMPLE_RATE as u64);
        self.audio_in(&preroll);
        Ok(())
    }

    fn audio_in(&mut self, audio: &[f32]) {
        self.fbank.push(audio, &mut self.pending);
    }

    /// Decodes every complete window and shows the new text, if any.
    fn run_ready(&mut self) -> Result<(), String> {
        let before = self.tokens.len();
        while self.pending_frames() > self.window {
            self.decode_one()?;
        }
        if self.tokens.len() != before {
            self.show_partial();
        }
        Ok(())
    }

    /// Runs the first window of `pending` through the model and advances by one shift.
    fn decode_one(&mut self) -> Result<(), String> {
        let features = channel_major(&self.pending[..self.window * self.dim], self.window, self.dim);
        let dec = &mut self.dec;
        let window = self.window;
        let new = crate::stt::lat_probe::timed(|| dec.decode_window(&features, window))?;
        self.tokens.extend(new);
        self.pending.drain(..self.shift * self.dim);
        Ok(())
    }

    fn show_partial(&mut self) {
        let text = assemble_text(&self.tokens, self.vocab);
        if !text.is_empty() && self.shown_partial.as_deref() != Some(text.as_str()) {
            self.shown_partial = Some(text.clone());
            let duration = self.utterance_samples as u64 * 1000 / SAMPLE_RATE as u64;
            // Interim lines are replaced by the next one: a full channel just drops this one.
            let _ = self.result_tx.try_send(self.result(text, false, duration));
        }
    }

    fn result(&self, text: String, is_final: bool, duration_ms: u64) -> TranscriptResult {
        TranscriptResult {
            text, is_final, confidence: if is_final { 0.9 } else { 0.8 },
            timestamp_ms: self.segment_start_ms,
            speaker: None, language: self.language.clone(), segment_id: Some(format!("ort_{}", self.segment)),
            duration_ms: Some(duration_ms), speaker_tag: None, turn: None,
        }
    }

    /// Runs what is left through the model: the frames after the last full
    /// window are padded with silence so the last words are not left behind.
    fn drain(&mut self) -> Result<(), String> {
        self.fbank.flush(&mut self.pending);
        let mut real = self.pending_frames();
        while real > 0 {
            let missing = (self.window + 1).saturating_sub(self.pending_frames());
            self.pending.extend(std::iter::repeat_n(StreamFbank::silence_value(), missing * self.dim));
            self.decode_one()?;
            real = real.saturating_sub(self.shift);
        }
        self.pending.clear();
        Ok(())
    }

    /// Ends the line. `continues` is a hard cut in the middle of speech: the
    /// encoder and the decoder keep their context and only the text restarts.
    fn end_utterance(&mut self, continues: bool, end_ms: u64) -> Result<(), String> {
        if !continues {
            self.drain()?;
        } else {
            while self.pending_frames() > self.window {
                self.decode_one()?;
            }
        }
        // Tokens only ever accumulate, so a line that was shown has text now too.
        let text = assemble_text(&self.tokens, self.vocab);
        if !text.is_empty() {
            let duration = self.utterance_samples as u64 * 1000 / SAMPLE_RATE as u64;
            self.result_tx.blocking_send(self.result(text, true, duration)).map_err(|e| e.to_string())?;
            self.segment += 1;
        }
        self.tokens.clear();
        self.shown_partial = None;
        self.silence_run = 0;
        self.speech_samples = 0;
        if continues {
            self.utterance_samples = 0;
            self.segment_start_ms = end_ms;
        } else {
            self.in_utterance = false;
            self.pending.clear();
            self.preroll.clear();
        }
        Ok(())
    }

    /// Finishes what is buffered (idle flush, stop, closed channel).
    pub(super) fn flush(&mut self, end_ms: u64) -> Result<(), String> {
        if self.in_utterance {
            self.end_utterance(false, end_ms)?;
        }
        Ok(())
    }

    /// Ends the open line, then answers a [`AudioMessage::Sync`].
    fn sync(&mut self, end_ms: u64) -> Result<(), String> {
        self.flush(end_ms)?;
        let _ = self.result_tx.blocking_send(super::synced());
        Ok(())
    }

    /// Final flush: the last audio shorter than a VAD window counts too.
    pub(super) fn finish(&mut self, end_ms: u64) -> Result<(), String> {
        if self.in_utterance {
            let tail = std::mem::take(&mut self.carry);
            self.utterance_samples += tail.len();
            self.audio_in(&tail);
        }
        self.carry.clear();
        self.flush(end_ms)
    }

}

/// Buffers audio from `audio_rx` into utterances and sends partial and final
/// lines on `result_tx`, until a stop (the flag or a `Stop` message, which
/// finish what is buffered) or the audio channel closes.
fn stream_loop<D: ChunkDecoder>(
    streamer: &mut Streamer<'_, D>, stop: &AtomicBool, audio_rx: &std::sync::mpsc::Receiver<AudioMessage>,
) -> Result<(), String> {
    let mut received = Instant::now();
    loop {
        // A stop request flushes only what is already buffered; queued audio is dropped.
        let message = if stop.load(Ordering::SeqCst) { Ok(AudioMessage::Stop) } else { audio_rx.recv_timeout(POLL) };
        match message {
            Ok(AudioMessage::Samples(audio)) => {
                received = Instant::now();
                streamer.feed(&audio, epoch_ms())?;
            }
            Ok(AudioMessage::Sync) => streamer.sync(epoch_ms())?,
            Ok(AudioMessage::Stop) | Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                return streamer.finish(epoch_ms());
            }
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                if stop.load(Ordering::SeqCst) {
                    return streamer.finish(epoch_ms());
                }
                if received.elapsed() >= IDLE_FLUSH {
                    streamer.flush(epoch_ms())?;
                }
            }
        }
    }
}

/// The metadata of a loaded encoder, read through ONNX Runtime.
pub(super) fn read_meta(encoder: &Session) -> Result<NemotronMeta, String> {
    let metadata = encoder.metadata().map_err(|e| e.to_string())?;
    NemotronMeta::parse(|key| metadata.custom(key))
}

/// Checks the token table against the model.
fn check_vocab(vocab: &HashMap<i64, String>, meta: &NemotronMeta) -> Result<(), String> {
    if vocab.len() != meta.vocab_size {
        return Err(format!("tokens.txt has {} entries, the model has {}", vocab.len(), meta.vocab_size));
    }
    if vocab.get(&(meta.blank() as i64)).map(String::as_str) != Some("<blk>") {
        return Err("the last token of tokens.txt is not <blk>".into());
    }
    Ok(())
}

/// Runs the streaming recognizer for one side until stopped. `language` is the
/// language to report on lines, `prompt_language` the full setting ("pt-BR")
/// the multilingual model is prompted with.
#[allow(clippy::too_many_arguments)]
pub(super) fn run(
    encoder: &mut Session, decoder: &mut Session, joiner: &mut Session,
    vocab: &HashMap<i64, String>, language: &str, prompt_language: &str, stop: &AtomicBool,
    audio_rx: &std::sync::mpsc::Receiver<AudioMessage>,
    result_tx: &mpsc::Sender<TranscriptResult>, segment: u64,
    debug: &impl Fn(&str, &str),
) -> Result<(), String> {
    let meta = read_meta(encoder)?;
    check_vocab(vocab, &meta)?;
    debug("info", &format!(
        "Nemotron streaming: {} mel bins, window {} / shift {} frames, {} tokens{}",
        meta.feat_dim, meta.window, meta.shift, meta.vocab_size,
        if meta.prompts.is_some() { ", multilingual" } else { "" },
    ));
    let (dec, note) = OrtDecoder::new(encoder, decoder, joiner, meta.clone(), prompt_language)?;
    if let Some(note) = note {
        debug("warn", &note);
    }
    // The first run of a session pays for lazy setup; take that now, not at the first word.
    let mut dec = dec;
    let quiet = vec![StreamFbank::silence_value(); meta.feat_dim * meta.window];
    dec.decode_window(&quiet, meta.window)?;
    dec.reset()?;
    let detector = vad::create();
    debug("info", &format!("Nemotron endpointing with the {} voice activity detector", detector.name()));
    let mut streamer = Streamer::new(dec, &meta, detector, SegmenterConfig::default(), vocab, result_tx, language, segment);
    stream_loop(&mut streamer, stop, audio_rx)
}

/// Decodes whole audio the way sherpa-onnx's command-line tool does (no VAD,
/// no endpoints): every complete window, then the tail padded with silence.
/// The reference behaviour the gate test compares against.
#[cfg(test)]
pub(super) fn transcribe_stream<D: ChunkDecoder>(
    dec: &mut D, meta: &NemotronMeta, vocab: &HashMap<i64, String>, audio: &[f32],
) -> Result<String, String> {
    dec.reset()?;
    let mut fbank = StreamFbank::new(meta.feat_dim);
    let mut pending = Vec::new();
    let mut tokens = Vec::new();
    for chunk in audio.chunks(SAMPLE_RATE as usize / 10) {
        fbank.push(chunk, &mut pending);
        while pending.len() / meta.feat_dim > meta.window {
            let features = channel_major(&pending[..meta.window * meta.feat_dim], meta.window, meta.feat_dim);
            tokens.extend(dec.decode_window(&features, meta.window)?);
            pending.drain(..meta.shift * meta.feat_dim);
        }
    }
    fbank.flush(&mut pending);
    while pending.len() / meta.feat_dim > meta.window {
        let features = channel_major(&pending[..meta.window * meta.feat_dim], meta.window, meta.feat_dim);
        tokens.extend(dec.decode_window(&features, meta.window)?);
        pending.drain(..meta.shift * meta.feat_dim);
    }
    Ok(assemble_text(&tokens, vocab))
}

#[cfg(test)]
mod gate;
#[cfg(test)]
mod tests;
