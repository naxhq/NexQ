// Cohere Transcribe 2 Nano: an offline encoder-decoder speech model for 14 languages.
//
// Unlike the NeMo models next door there is no joiner and no frame loop: the encoder reads a whole
// segment at once, and the decoder writes the text token by token after a short prompt that names the language. It does not stream, so it runs behind
// the shared segmenter (segmenter.rs), which decodes a growing segment again and again for the
// interim line.
//
// The ONNX export is the one made for Transformers.js (`COHERE_NANO_FILES` in
// local_engines/model_registry.rs). Its graphs keep their weights in a `_data` file next to them:
//   encoder: input_features [1, frames, 128] -> last_hidden_state (and two timing heads, not used here)
//   decoder: input_ids, encoder_hidden_states, past_key_values.* -> logits, present.*
//   tokenizer.json: the vocabulary, in the Hugging Face tokenizers format

use super::nemo::Features;
use super::segmenter::{argmax, segment_loop_with_pass, SegmenterConfig};
use super::{AudioMessage, TranscriptResult, SAMPLE_RATE};
use crate::stt::local_engines::model_registry::{COHERE_LANGUAGES, COHERE_NANO_FILES};
use ort::memory::Allocator;
use ort::session::{Session, SessionInputValue};
use ort::value::{DynValue, Tensor, TensorRef, ValueType};
use std::borrow::Cow;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use tokio::sync::mpsc;

const MELS: usize = 128;
const END_OF_TEXT: &str = "<|endoftext|>";
/// The model never writes more than this for one piece of audio.
const MAX_TOKENS: usize = 448;

/// The files the model is loaded from.
#[derive(Debug, Clone)]
pub(super) struct CohereFiles {
    pub encoder: PathBuf,
    pub decoder: PathBuf,
    pub vocab: PathBuf,
}

impl CohereFiles {
    /// The model in `dir`, when all of its files are there, the graphs' weights included.
    pub(super) fn find(dir: &Path) -> Option<Self> {
        COHERE_NANO_FILES.iter().all(|f| dir.join(f.name).is_file()).then(|| Self {
            encoder: dir.join("encoder_model_q4.onnx"),
            decoder: dir.join("decoder_model_merged_q4.onnx"),
            vocab: dir.join("tokenizer.json"),
        })
    }
}

/// What a token adds to the text.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Piece {
    /// A control token such as `<|en|>`: never text.
    Special(String),
    /// UTF-8 text, or one byte of a character that has no token of its own (`<0xE2>`).
    Text(Vec<u8>),
}

/// The parts of tokenizer.json that turn ids into text.
#[derive(serde::Deserialize)]
struct Tokenizer {
    model: TokenizerModel,
    added_tokens: Vec<AddedToken>,
}

#[derive(serde::Deserialize)]
struct TokenizerModel {
    vocab: HashMap<String, usize>,
}

#[derive(serde::Deserialize)]
struct AddedToken {
    id: usize,
    content: String,
    special: bool,
}

pub(super) struct Vocab {
    pieces: Vec<Piece>,
    /// The id of the lone `▁`, which starts the prompt. Not the only token that is a space: `<0x20>` is one too.
    start: Option<i64>,
}

impl Vocab {
    pub(super) fn load(path: &Path) -> Result<Self, String> {
        Self::parse(&std::fs::read_to_string(path).map_err(|e| format!("Failed to read the vocabulary: {e}"))?)
    }

    fn parse(tokenizer: &str) -> Result<Self, String> {
        let tokenizer: Tokenizer = serde_json::from_str(tokenizer).map_err(|e| format!("Failed to read the vocabulary: {e}"))?;
        let start = tokenizer.model.vocab.get("▁").map(|&id| id as i64);
        let text = tokenizer.model.vocab.into_iter().map(|(piece, id)| (id, Piece::Text(piece_bytes(&piece))));
        // The control tokens may be in the vocabulary too: the later entry wins.
        let special = tokenizer.added_tokens.into_iter().filter(|t| t.special).map(|t| (t.id, Piece::Special(t.content)));
        let by_id: BTreeMap<usize, Piece> = text.chain(special).collect();
        if by_id.keys().enumerate().any(|(row, &id)| row != id) {
            return Err("The vocabulary has gaps".into());
        }
        Ok(Self { pieces: by_id.into_values().collect(), start })
    }

    pub(super) fn len(&self) -> usize {
        self.pieces.len()
    }

    fn special(&self, name: &str) -> Result<i64, String> {
        let found = self.pieces.iter().position(|piece| matches!(piece, Piece::Special(n) if n == name));
        found.map(|id| id as i64).ok_or_else(|| format!("The vocabulary has no {name}"))
    }

    /// The decoder's prompt: punctuated, word-for-word text in `language` (a two-letter code). Auto-detect,
    /// and a language the model was not trained on, leave the language to the model.
    fn prompt(&self, language: &str) -> Result<Vec<i64>, String> {
        let language = if COHERE_LANGUAGES.contains(&language) { format!("<|{language}|>") } else { "<|unklang|>".to_string() };
        let mut ids = vec![self.start.ok_or("The vocabulary has no start token")?];
        for name in ["<|startofcontext|>", "<|startoftranscript|>", "<|pnc|>", "<|verbatim|>", &language] {
            ids.push(self.special(name)?);
        }
        Ok(ids)
    }

    fn text(&self, ids: &[i64]) -> String {
        let bytes: Vec<u8> = ids
            .iter()
            .filter_map(|&id| match self.pieces.get(id as usize) {
                Some(Piece::Text(bytes)) => Some(bytes.as_slice()),
                _ => None,
            })
            .flatten()
            .copied()
            .collect();
        String::from_utf8_lossy(&bytes).trim().to_string()
    }
}

/// `▁` is a space and `<0x41>` is one byte; everything else is itself.
fn piece_bytes(piece: &str) -> Vec<u8> {
    let byte = piece.strip_prefix("<0x").and_then(|rest| rest.strip_suffix('>')).and_then(|hex| u8::from_str_radix(hex, 16).ok());
    match byte {
        Some(byte) => vec![byte],
        None => piece.replace('▁', " ").into_bytes(),
    }
}

/// Tokens allowed for this much audio. Speech stays far below 20 tokens a second in every language the
/// model covers, so this only stops a decode that repeats itself, long before `MAX_TOKENS`.
fn token_limit(samples: usize) -> usize {
    (16 + samples * 20 / SAMPLE_RATE as usize).min(MAX_TOKENS)
}

/// Adds noise far below one 16-bit step, as the model's own processor does. Without it digital silence is
/// the same number in every channel, and the model writes a made-up sentence for it. Uniform noise with
/// the processor's standard deviation (1e-5); the same audio always gets the same noise.
fn dithered(samples: &[f32]) -> Vec<f32> {
    const PEAK: f32 = 1.732e-5;
    let mut seed = 1u32;
    samples
        .iter()
        .map(|sample| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            sample + ((seed >> 8) as f32 / 16_777_216.0 * 2.0 - 1.0) * PEAK
        })
        .collect()
}

/// `Features` gives one row per mel channel; this encoder wants one row per frame.
fn frames_first(mel: &[f32], frames: usize) -> Vec<f32> {
    let channels = mel.len() / frames;
    (0..frames).flat_map(|t| (0..channels).map(move |m| mel[m * frames + t])).collect()
}

/// One key or value tensor of the decoder's attention cache: what the decoder reads it as, what it
/// writes the grown one as, and the tensor itself.
struct Cached {
    input: String,
    output: String,
    value: DynValue,
}

/// The cache before the first token: every length that is not fixed is zero, which also tells the merged
/// decoder to work out the cross attention from the encoder's output.
fn empty_cache(decoder: &Session) -> Result<Vec<Cached>, String> {
    let mut cache = Vec::new();
    for input in decoder.inputs() {
        let Some(rest) = input.name().strip_prefix("past_key_values") else { continue };
        let ValueType::Tensor { shape, .. } = input.dtype() else { return Err("The Cohere decoder's cache is not a tensor".into()) };
        let shape: Vec<usize> = shape.iter().map(|&n| n.max(0) as usize).collect();
        // `from_array` refuses a dimension of zero.
        let value = Tensor::<f32>::new(&Allocator::default(), shape).map_err(|e| e.to_string())?.into_dyn();
        cache.push(Cached { input: input.name().to_string(), output: format!("present{rest}"), value });
    }
    if cache.is_empty() {
        return Err("The Cohere decoder has no cache inputs".into());
    }
    Ok(cache)
}

struct Model<'a> {
    encoder: &'a mut Session,
    decoder: &'a mut Session,
    features: Features,
    vocab: &'a Vocab,
    prompt: Vec<i64>,
    end_of_text: i64,
}

impl Model<'_> {
    fn recognize(&mut self, samples: &[f32]) -> Result<String, String> {
        let (frames, mel) = self.features.extract(&dithered(samples), true);
        if frames == 0 {
            return Ok(String::new());
        }
        let mel = frames_first(&mel, frames);
        let feats = TensorRef::from_array_view(([1, frames, MELS], &mel[..])).map_err(|e| e.to_string())?;
        let mut encoded = self.encoder.run(ort::inputs!["input_features" => feats]).map_err(|e| format!("Cohere encoder: {e}"))?;
        let encoded = encoded.remove("last_hidden_state").ok_or("The Cohere encoder returned no last_hidden_state")?;

        let mut cache = empty_cache(self.decoder)?;
        let mut input = self.prompt.clone();
        let mut written = Vec::new();
        for _ in 0..token_limit(samples.len()) {
            let ids = TensorRef::from_array_view(([1, input.len()], &input[..])).map_err(|e| e.to_string())?;
            let mut inputs: Vec<(Cow<'_, str>, SessionInputValue<'_>)> = vec![("input_ids".into(), ids.into()), ("encoder_hidden_states".into(), (&encoded).into())];
            inputs.extend(cache.iter().map(|c| (c.input.as_str().into(), (&c.value).into())));
            let mut out = self.decoder.run(inputs).map_err(|e| format!("Cohere decoder: {e}"))?;
            let next = {
                let (_, logits) = out["logits"].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
                let last = logits.len().checked_sub(self.vocab.len()).ok_or("The Cohere decoder returned too few logits")?;
                argmax(&logits[last..]) as i64
            };
            if next == self.end_of_text {
                break;
            }
            written.push(next);
            input = vec![next];
            for cached in &mut cache {
                cached.value = out.remove(&cached.output).ok_or_else(|| format!("The Cohere decoder returned no {}", cached.output))?;
            }
        }
        Ok(self.vocab.text(&written))
    }
}

// Every argument is a separate input; a parameter struct would only restate them.
#[allow(clippy::too_many_arguments)]
pub(super) fn run(
    encoder: &mut Session, decoder: &mut Session, vocab: &Vocab, language: &str, stop: &AtomicBool,
    audio_rx: &std::sync::mpsc::Receiver<AudioMessage>,
    result_tx: &mpsc::Sender<TranscriptResult>, segment: u64,
    debug: &impl Fn(&str, &str),
) -> Result<(), String> {
    let mut model = Model {
        prompt: vocab.prompt(language)?,
        end_of_text: vocab.special(END_OF_TEXT)?,
        features: Features::new(MELS),
        encoder,
        decoder,
        vocab,
    };
    debug("info", &format!("Cohere Transcribe: offline encoder-decoder, {} tokens, language {language}", vocab.len()));
    // On less than about a second of audio the model guesses ("Yes, sir."), so the first interim line waits longer. Every interim
    // line decodes the segment from its start, which costs more here than with Parakeet: space them out, to leave room for the other side of a call.
    let cfg = SegmenterConfig { first_partial_speech_ms: 700, partial_min_interval_ms: 1_000, partial_decode_factor: 3, ..SegmenterConfig::default() };
    segment_loop_with_pass(stop, audio_rx, result_tx, segment, language, cfg, |samples, _| {
        crate::stt::lat_probe::timed(|| {
            #[cfg(test)]
            super::segmenter::trace::count_call();
            model.recognize(samples)
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A small tokenizer.json with every control token the prompt needs.
    fn vocab() -> Vocab {
        let rows = [
            ("0", "<0x20>"), ("1", "<|endoftext|>"), ("1", "<|startoftranscript|>"), ("1", "<|pnc|>"), ("1", "<|startofcontext|>"),
            ("1", "<|unklang|>"), ("1", "<|en|>"), ("1", "<|ja|>"), ("1", "<|ru|>"), ("1", "<|verbatim|>"),
            ("0", "<0xE5>"), ("0", "<0xBC>"), ("0", "<0xBE>"), ("0", "▁"), ("0", "▁Hello"), ("0", ","), ("0", "▁wor"), ("0", "ld"), ("0", "<"),
        ];
        let (mut vocab, mut added) = (serde_json::Map::new(), Vec::new());
        for (id, (special, piece)) in rows.iter().enumerate() {
            vocab.insert(piece.to_string(), id.into());
            if *special == "1" {
                added.push(serde_json::json!({ "id": id, "content": piece, "special": true }));
            }
        }
        Vocab::parse(&serde_json::json!({ "model": { "vocab": vocab }, "added_tokens": added }).to_string()).unwrap()
    }

    #[test]
    fn the_prompt_names_a_language_the_model_knows_and_leaves_the_others_to_it() {
        let vocab = vocab();
        assert_eq!(vocab.prompt("en").unwrap(), [13, 4, 2, 3, 9, 6]);
        assert_eq!(vocab.prompt("ja").unwrap(), [13, 4, 2, 3, 9, 7]);
        assert_eq!(vocab.prompt("auto").unwrap(), [13, 4, 2, 3, 9, 5]);
        // There is a token for Russian, but the model was not trained on it.
        assert_eq!(vocab.prompt("ru").unwrap(), [13, 4, 2, 3, 9, 5]);
    }

    #[test]
    fn pieces_join_into_text_without_control_tokens() {
        assert_eq!(vocab().text(&[14, 15, 6, 16, 17, 1]), "Hello, world");
        assert_eq!(vocab().text(&[]), "");
        assert_eq!(vocab().text(&[14, 999]), "Hello", "an id outside the table is skipped");
        assert_eq!(vocab().text(&[18]), "<", "only control tokens are dropped, not text that looks like one");
    }

    #[test]
    fn a_character_spelled_in_bytes_comes_out_whole() {
        assert_eq!(vocab().text(&[14, 10, 11, 12]), "Hello弾");
    }

    #[test]
    fn a_damaged_vocabulary_is_refused() {
        let gap = r#"{"model": {"vocab": {"a": 0, "b": 2}}, "added_tokens": []}"#;
        assert!(Vocab::parse(gap).is_err(), "a missing row would shift every id");
        assert!(Vocab::parse("{}").is_err() && Vocab::parse("").is_err());
        let bare = r#"{"model": {"vocab": {"▁": 0}}, "added_tokens": []}"#;
        assert!(Vocab::parse(bare).unwrap().prompt("en").is_err(), "no control tokens");
    }

    #[test]
    fn the_token_limit_follows_the_audio() {
        assert_eq!(token_limit(0), 16);
        assert_eq!(token_limit(15 * 16_000), 316);
        assert_eq!(token_limit(60 * 16_000), MAX_TOKENS);
    }

    #[test]
    fn features_are_turned_to_one_row_per_frame() {
        // Two channels, three frames.
        assert_eq!(frames_first(&[1.0, 2.0, 3.0, 10.0, 20.0, 30.0], 3), [1.0, 10.0, 2.0, 20.0, 3.0, 30.0]);
    }

    #[test]
    fn dither_is_repeatable_and_smaller_than_a_sixteen_bit_step() {
        let quiet = dithered(&[0.0; 1_000]);
        assert_eq!(quiet, dithered(&[0.0; 1_000]));
        assert!(quiet.iter().all(|x| x.abs() < 1.0 / 32_768.0) && quiet.iter().any(|x| *x != quiet[0]));
    }

    /// The real model over real recordings, against the transcripts its model card prints:
    /// `NEXQ_COHERE_DIR=<model folder> NEXQ_COHERE_AUDIO=<folder> NEXQ_REQUIRE_ORT=1 cargo test --release
    /// --lib cohere_smoke -- --ignored --nocapture`. The folder holds the card's `bcn_weather` and
    /// `fleur_es_sample` clips as 16 kHz mono 16-bit WAV files.
    #[test]
    #[ignore = "needs the downloaded model and two recordings"]
    fn cohere_smoke_writes_the_transcripts_of_the_model_card() {
        let (Some(dir), Some(audio)) = (std::env::var_os("NEXQ_COHERE_DIR"), std::env::var_os("NEXQ_COHERE_AUDIO")) else { return };
        let files = CohereFiles::find(Path::new(&dir)).expect("the model's files");
        let vocab = Vocab::load(&files.vocab).unwrap();
        assert_eq!(vocab.len(), 16_384);
        assert_eq!(vocab.prompt("en").unwrap(), [13764, 7, 4, 5, 221, 62], "the ids of the model's own processor");
        let mut encoder = super::super::load_ort_session_with_threads(&files.encoder, 4).unwrap();
        let mut decoder = super::super::load_ort_session_with_threads(&files.decoder, 4).unwrap();
        let mut recognize = |language: &str, samples: &[f32]| {
            Model {
                prompt: vocab.prompt(language).unwrap(), end_of_text: vocab.special(END_OF_TEXT).unwrap(), features: Features::new(MELS),
                encoder: &mut encoder, decoder: &mut decoder, vocab: &vocab,
            }
            .recognize(samples)
            .unwrap()
        };
        let read = |name: &str| -> Vec<f32> {
            hound::WavReader::open(Path::new(&audio).join(name)).unwrap().samples::<i16>().map(|s| s.unwrap() as f32 / 32768.0).collect()
        };
        let english = "Yesterday it was, uh, 35 degrees in Barcelona, but today the temperature will go go down to minus, uh, 20 degrees.";
        let spanish = "Esto parece tener sentido, ya que en la Tierra no se percibe su movimiento, ¿cierto?";
        for (file, language, expected) in [
            ("bcn_weather.wav", "en", english), ("bcn_weather.wav", "auto", english),
            ("fleur_es_sample.wav", "es", spanish), ("fleur_es_sample.wav", "auto", spanish),
        ] {
            assert_eq!(recognize(language, &read(file)), expected, "{file} as {language}");
        }
        // The shortest pieces the segmenter can hand over, and silence, decode without an error.
        let clip = read("bcn_weather.wav");
        for samples in [160, 320, 1_600, 4_800, 12_800] {
            println!("{samples} samples: {:?}", recognize("en", &clip[16_000..16_000 + samples]));
        }
        assert_eq!(recognize("en", &vec![0.0; 32_000]), "", "digital silence");
        assert_eq!(recognize("en", &vec![0.0; 160_000]), "", "digital silence");
    }
}
