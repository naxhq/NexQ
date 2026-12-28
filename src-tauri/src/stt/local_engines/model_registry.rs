// Static metadata for all downloadable local STT models.
// Supports whisper.cpp, sherpa-onnx, and ort streaming engines.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct ModelDefinition {
    pub engine: &'static str,
    pub model_id: &'static str,
    pub display_name: &'static str,
    pub size_bytes: u64,
    pub download_url: &'static str,
    pub sha256: &'static str,
    pub accuracy_rating: u8,
    pub speed_rating: u8,
    pub is_streaming: bool,
    pub filename: &'static str,
    /// Whether the download is a .tar.bz2 archive that needs extraction.
    pub is_archive: bool,
    /// The files of a model that is published as separate files: each is downloaded into the folder
    /// `filename`. Empty for a single file or an archive. `download_url` and `sha256` are then those of
    /// the first file, and `size_bytes` is the sum.
    pub files: &'static [ModelFile],
    /// What the model picker shows besides the ratings; `None` for models that predate it.
    pub info: Option<ModelInfo>,
}

/// One file of a model that is published as separate files.
#[derive(Debug, Clone, Serialize)]
pub struct ModelFile {
    /// Name in the model's folder.
    pub name: &'static str,
    pub url: &'static str,
    pub sha256: &'static str,
    pub size_bytes: u64,
}

/// Picker details for a model: where it may be used and what it costs to run.
#[derive(Debug, Clone, Serialize)]
pub struct ModelInfo {
    /// Licence name as the model's own page gives it.
    pub license: &'static str,
    pub license_url: &'static str,
    /// Memory one running copy needs, in MB (peak working set measured on the CPU). Each
    /// side of a meeting runs its own copy.
    pub ram_mb: u32,
    /// Streams text while the person talks: usable for a live meeting.
    pub live: bool,
    /// Languages it transcribes (two-letter codes); empty means English only.
    pub languages: &'static [&'static str],
    /// Where `ram_mb` comes from, for the tooltip next to it.
    pub ram_source: &'static str,
    /// Accuracy numbers its makers (or a public leaderboard) published. Only what a source
    /// states; empty means nothing was published for this exact model.
    pub benchmarks: &'static [PublishedWer],
}

/// One published error rate: what was measured, on which dataset, and where it is written.
#[derive(Debug, Clone, Serialize)]
pub struct PublishedWer {
    /// "WER" or "CER" (Chinese is scored per character).
    pub metric: &'static str,
    /// The dataset and split, as the source names them.
    pub dataset: &'static str,
    pub percent: f32,
    /// Decoding or chunk detail the number depends on ("greedy decoding"); may be empty.
    pub note: &'static str,
    /// Name of the page or paper that states the number.
    pub source: &'static str,
    pub source_url: &'static str,
}


const RAM_MEASURED: &str = "Peak working set measured on the CPU";
const RAM_WHISPER_CPP: &str = "Published in the whisper.cpp README";
const RAM_ESTIMATED: &str = "Estimated from the model files (about 1.3 times their size), not measured";

const LIC_MIT: (&str, &str) = ("MIT", "https://opensource.org/license/mit");
const LIC_APACHE: (&str, &str) = ("Apache-2.0", "https://www.apache.org/licenses/LICENSE-2.0");
const LIC_CC_BY: (&str, &str) = ("CC-BY-4.0", "https://creativecommons.org/licenses/by/4.0/");
const LIC_CC_BY_SA: (&str, &str) = ("CC-BY-SA-4.0", "https://creativecommons.org/licenses/by-sa/4.0/");

const WHISPER_PAPER: &str = "Whisper paper, Table 8";
const WHISPER_PAPER_URL: &str = "https://arxiv.org/abs/2212.04356";
const OPEN_ASR: &str = "Open ASR Leaderboard";
const OPEN_ASR_URL: &str = "https://huggingface.co/datasets/hf-audio/open-asr-leaderboard";
const ICEFALL_RESULTS_URL: &str = "https://github.com/k2-fsa/icefall/blob/master/egs/librispeech/ASR/RESULTS.md";
const SENSE_VOICE_PAPER: &str = "SenseVoice paper, Table 6";
const SENSE_VOICE_PAPER_URL: &str = "https://arxiv.org/abs/2407.04051";
const COMPACT_CARD_URL: &str = "https://huggingface.co/desh2608/icefall-asr-librispeech-pruned-transducer-stateless7-streaming-small";
const PARAKEET_V3_URL: &str = "https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3";
const PARAKEET_110M_URL: &str = "https://huggingface.co/nvidia/parakeet-tdt_ctc-110m";
const NEMOTRON_EN_URL: &str = "https://huggingface.co/nvidia/nemotron-speech-streaming-en-0.6b";
const NEMOTRON_ML_URL: &str = "https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b";

/// The 99 languages of Whisper as ISO 639 codes.
pub const WHISPER_LANGUAGES: &[&str] = &[
    "en", "zh", "de", "es", "ru", "ko", "fr", "ja", "pt", "tr", "pl", "ca", "nl", "ar", "sv", "it",
    "id", "hi", "fi", "vi", "he", "uk", "el", "ms", "cs", "ro", "da", "hu", "ta", "no", "th", "ur",
    "hr", "bg", "lt", "la", "mi", "ml", "cy", "sk", "te", "fa", "lv", "bn", "sr", "az", "sl", "kn",
    "et", "mk", "br", "eu", "is", "hy", "ne", "mn", "bs", "kk", "sq", "sw", "gl", "mr", "pa", "si",
    "km", "sn", "yo", "so", "af", "oc", "ka", "be", "tg", "sd", "gu", "am", "yi", "lo", "uz", "fo",
    "ht", "ps", "tk", "nn", "mt", "sa", "lb", "my", "bo", "tl", "mg", "as", "tt", "haw", "ln", "ha",
    "ba", "jv", "su",
];

/// The 99 languages of Whisper plus Cantonese, which large-v3 and its turbo variant added.
pub const WHISPER_V3_LANGUAGES: &[&str] = &[
    "en", "zh", "de", "es", "ru", "ko", "fr", "ja", "pt", "tr", "pl", "ca", "nl", "ar", "sv", "it",
    "id", "hi", "fi", "vi", "he", "uk", "el", "ms", "cs", "ro", "da", "hu", "ta", "no", "th", "ur",
    "hr", "bg", "lt", "la", "mi", "ml", "cy", "sk", "te", "fa", "lv", "bn", "sr", "az", "sl", "kn",
    "et", "mk", "br", "eu", "is", "hy", "ne", "mn", "bs", "kk", "sq", "sw", "gl", "mr", "pa", "si",
    "km", "sn", "yo", "so", "af", "oc", "ka", "be", "tg", "sd", "gu", "am", "yi", "lo", "uz", "fo",
    "ht", "ps", "tk", "nn", "mt", "sa", "lb", "my", "bo", "tl", "mg", "as", "tt", "haw", "ln", "ha",
    "ba", "jv", "su", "yue",
];

/// The 25 European languages of Parakeet TDT 0.6B v3.
pub const PARAKEET_V3_LANGUAGES: &[&str] = &[
    "bg", "hr", "cs", "da", "nl", "en", "et", "fi", "fr", "de", "el", "hu", "it", "lv", "lt", "mt",
    "pl", "pt", "ro", "sk", "sl", "es", "sv", "ru", "uk",
];

const fn wer(dataset: &'static str, percent: f32, note: &'static str, source: &'static str, source_url: &'static str) -> PublishedWer {
    PublishedWer { metric: "WER", dataset, percent, note, source, source_url }
}

static WHISPER_TINY_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 7.6, "greedy decoding", WHISPER_PAPER, WHISPER_PAPER_URL),
    wer("LibriSpeech test-other", 16.9, "greedy decoding", WHISPER_PAPER, WHISPER_PAPER_URL),
];
static WHISPER_BASE_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 5.0, "greedy decoding", WHISPER_PAPER, WHISPER_PAPER_URL),
    wer("LibriSpeech test-other", 12.4, "greedy decoding", WHISPER_PAPER, WHISPER_PAPER_URL),
];
static WHISPER_SMALL_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 3.4, "greedy decoding", WHISPER_PAPER, WHISPER_PAPER_URL),
    wer("LibriSpeech test-other", 7.6, "greedy decoding", WHISPER_PAPER, WHISPER_PAPER_URL),
];
static WHISPER_MEDIUM_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 2.9, "greedy decoding", WHISPER_PAPER, WHISPER_PAPER_URL),
    wer("LibriSpeech test-other", 5.9, "greedy decoding", WHISPER_PAPER, WHISPER_PAPER_URL),
];
static WHISPER_DISTIL_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 2.54, "", OPEN_ASR, OPEN_ASR_URL),
    wer("LibriSpeech test-other", 5.19, "", OPEN_ASR, OPEN_ASR_URL),
];
static WHISPER_TURBO_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 2.10, "", OPEN_ASR, OPEN_ASR_URL),
    wer("LibriSpeech test-other", 4.24, "", OPEN_ASR, OPEN_ASR_URL),
];
static ZIPFORMER_EN_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 3.06, "greedy search, 320 ms chunks", "icefall RESULTS", ICEFALL_RESULTS_URL),
    wer("LibriSpeech test-other", 7.79, "greedy search, 320 ms chunks", "icefall RESULTS", ICEFALL_RESULTS_URL),
];
static ZIPFORMER_COMPACT_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 3.94, "greedy search", "Model card", COMPACT_CARD_URL),
    wer("LibriSpeech test-other", 9.79, "greedy search", "Model card", COMPACT_CARD_URL),
];
static SENSE_VOICE_WER: &[PublishedWer] = &[
    PublishedWer { metric: "CER", dataset: "AISHELL-1 test", percent: 2.96, note: "", source: SENSE_VOICE_PAPER, source_url: SENSE_VOICE_PAPER_URL },
    wer("LibriSpeech test-clean", 3.15, "", SENSE_VOICE_PAPER, SENSE_VOICE_PAPER_URL),
];
static PARAKEET_V3_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 1.93, "", "Model card", PARAKEET_V3_URL),
    wer("LibriSpeech test-other", 3.59, "", "Model card", PARAKEET_V3_URL),
];
static PARAKEET_110M_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 2.4, "transducer decoder, greedy", "Model card", PARAKEET_110M_URL),
    wer("LibriSpeech test-other", 5.2, "transducer decoder, greedy", "Model card", PARAKEET_110M_URL),
];
const ORUKEET_URL: &str = "https://huggingface.co/oruk/orukeet";
static ORUKEET_WER: &[PublishedWer] = &[
    wer("FLEURS test, 25 languages pooled", 9.85, "self-reported, not independently verified", "Model card", ORUKEET_URL),
    wer("FLEURS English (en_us) test", 3.82, "self-reported, not independently verified", "Model card", ORUKEET_URL),
];
const GIGAAM_URL: &str = "https://huggingface.co/ai-sage/GigaAM-v4";
static GIGAAM_WER: &[PublishedWer] = &[
    wer("Russian test sets, average of 9", 5.99, "full-context model, not the streaming export", "Model card", GIGAAM_URL),
    wer("Open ASR Leaderboard public subset, English average", 8.49, "640 ms streaming, full-precision model", "Model card", GIGAAM_URL),
];
static NEMOTRON_EN_WER: &[PublishedWer] = &[
    wer("LibriSpeech test-clean", 2.46, "560 ms chunks", "Model card", NEMOTRON_EN_URL),
    wer("LibriSpeech test-other", 5.07, "560 ms chunks", "Model card", NEMOTRON_EN_URL),
];
static NEMOTRON_ML_WER: &[PublishedWer] = &[
    wer("FLEURS English (en-US)", 7.99, "560 ms chunks, language given", "Model card", NEMOTRON_ML_URL),
    wer("FLEURS, average of 19 languages", 9.12, "560 ms chunks, language given", "Model card", NEMOTRON_ML_URL),
];

const COHERE_NANO_URL: &str = "https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano";
static COHERE_NANO_WER: &[PublishedWer] = &[
    wer("Open ASR Leaderboard, 9 English sets", 5.77, "full-precision model", "Model card", COHERE_NANO_URL),
    wer("FLEURS, average of 14 languages", 4.51, "full-precision model; CER for Chinese, Japanese and Korean", "Model card", COHERE_NANO_URL),
];

/// Whisper.cpp GGML models hosted on HuggingFace.
static WHISPER_CPP_MODELS: &[ModelDefinition] = &[
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "tiny",
        display_name: "Whisper Tiny (75 MB)",
        size_bytes: 75_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
        sha256: "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21",
        accuracy_rating: 2,
        speed_rating: 5,
        is_streaming: false,
        filename: "ggml-tiny.bin",
        is_archive: false,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_MIT.0,
            license_url: LIC_MIT.1,
            ram_mb: 273,
            live: true,
            languages: WHISPER_LANGUAGES,
            ram_source: RAM_WHISPER_CPP,
            benchmarks: WHISPER_TINY_WER,
        }),
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "base",
        display_name: "Whisper Base (142 MB)",
        size_bytes: 142_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",
        sha256: "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe",
        accuracy_rating: 3,
        speed_rating: 4,
        is_streaming: false,
        filename: "ggml-base.bin",
        is_archive: false,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_MIT.0,
            license_url: LIC_MIT.1,
            ram_mb: 388,
            live: true,
            languages: WHISPER_LANGUAGES,
            ram_source: RAM_WHISPER_CPP,
            benchmarks: WHISPER_BASE_WER,
        }),
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "small",
        display_name: "Whisper Small (488 MB)",
        size_bytes: 488_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
        sha256: "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b",
        accuracy_rating: 4,
        speed_rating: 3,
        is_streaming: false,
        filename: "ggml-small.bin",
        is_archive: false,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_MIT.0,
            license_url: LIC_MIT.1,
            ram_mb: 852,
            live: true,
            languages: WHISPER_LANGUAGES,
            ram_source: RAM_WHISPER_CPP,
            benchmarks: WHISPER_SMALL_WER,
        }),
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "medium",
        display_name: "Whisper Medium (1.5 GB)",
        size_bytes: 1_500_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium.bin",
        sha256: "6c14d5adee5f86394037b4e4e8b59f1673b6cee10e3cf0b11bbdbee79c156208",
        accuracy_rating: 4,
        speed_rating: 2,
        is_streaming: false,
        filename: "ggml-medium.bin",
        is_archive: false,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_MIT.0,
            license_url: LIC_MIT.1,
            ram_mb: 2100,
            live: true,
            languages: WHISPER_LANGUAGES,
            ram_source: RAM_WHISPER_CPP,
            benchmarks: WHISPER_MEDIUM_WER,
        }),
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "distil-large-v3",
        display_name: "Distil Whisper Large v3 (1.5 GB)",
        size_bytes: 1_519_521_155,
        // ggerganov/whisper.cpp doesn't host this file; the distil-whisper team publishes it.
        download_url: "https://huggingface.co/distil-whisper/distil-large-v3-ggml/resolve/main/ggml-distil-large-v3.bin",
        sha256: "2883a11b90fb10ed592d826edeaee7d2929bf1ab985109fe9e1e7b4d2b69a298",
        accuracy_rating: 5,
        speed_rating: 3,
        is_streaming: false,
        filename: "ggml-distil-large-v3.bin",
        is_archive: false,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_MIT.0,
            license_url: LIC_MIT.1,
            ram_mb: 2000,
            live: true,
            languages: &[],
            ram_source: RAM_ESTIMATED,
            benchmarks: WHISPER_DISTIL_WER,
        }),
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "large-v3-turbo",
        display_name: "Whisper Large v3 Turbo (1.6 GB)",
        size_bytes: 1_600_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin",
        sha256: "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69",
        accuracy_rating: 5,
        speed_rating: 2,
        is_streaming: false,
        filename: "ggml-large-v3-turbo.bin",
        is_archive: false,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_MIT.0,
            license_url: LIC_MIT.1,
            ram_mb: 2100,
            live: true,
            languages: WHISPER_V3_LANGUAGES,
            ram_source: RAM_ESTIMATED,
            benchmarks: WHISPER_TURBO_WER,
        }),
    },
];

/// Sherpa-ONNX streaming transducer models.
/// Uses in-process ONNX Runtime (same engine as ORT Streaming) — no separate binary needed.
/// Note: "M" in these names = million parameters, NOT megabytes. The `-en-compact` model is the
/// 20M one (sherpa-onnx-streaming-zipformer-en-20M-2023-02-17); `streaming-zipformer-en-20M` keeps its
/// id for saved settings but is the 2023-06-26 model, converted from icefall's
/// librispeech streaming zipformer 2023-05-17: 66.11M parameters (icefall RESULTS.md).
/// size_bytes values are the actual download sizes (tar.bz2 archive).
static SHERPA_ONNX_MODELS: &[ModelDefinition] = &[
    ModelDefinition {
        engine: "sherpa_onnx",
        model_id: "streaming-zipformer-en-20M",
        display_name: "English (66M params)",
        size_bytes: 310_414_022, // actual: 296 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2",
        sha256: "639e25b578e9e997131402199419c13a941f8e4e198e2da1ce57dbf5cf401282",
        accuracy_rating: 3,
        speed_rating: 5,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-en-2023-06-26",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_APACHE.0,
            license_url: LIC_APACHE.1,
            ram_mb: 350,
            live: true,
            languages: &[],
            ram_source: RAM_ESTIMATED,
            benchmarks: ZIPFORMER_EN_WER,
        }),
    },
    ModelDefinition {
        engine: "sherpa_onnx",
        model_id: "streaming-zipformer-en-compact",
        display_name: "English Compact (20M params, balanced)",
        size_bytes: 127_887_156, // actual: 122 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17.tar.bz2",
        sha256: "9c559283e8498d3fe95913c79ca1cb454bb26281ac2b102b41306c7d752765d9",
        accuracy_rating: 4,
        speed_rating: 4,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-en-20M-2023-02-17",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_APACHE.0,
            license_url: LIC_APACHE.1,
            ram_mb: 170,
            live: true,
            languages: &[],
            ram_source: RAM_ESTIMATED,
            benchmarks: ZIPFORMER_COMPACT_WER,
        }),
    },
    ModelDefinition {
        engine: "sherpa_onnx",
        model_id: "streaming-zipformer-multi",
        display_name: "Chinese/Multilingual (zh-hans, NOT English)",
        size_bytes: 310_380_628, // actual: 296 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-multi-zh-hans-2023-12-12.tar.bz2",
        sha256: "865308b30fba262182225f7e55ebb02a092566fe25dd6a78ec9dfeb7425dc7ba",
        accuracy_rating: 3,
        speed_rating: 3,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-multi-zh-hans-2023-12-12",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_APACHE.0,
            license_url: LIC_APACHE.1,
            ram_mb: 350,
            live: true,
            languages: &["zh"],
            ram_source: RAM_ESTIMATED,
            benchmarks: &[],
        }),
    },
    ModelDefinition {
        engine: "sherpa_onnx",
        model_id: "sense-voice-small",
        display_name: "SenseVoice Small (Multilingual, 1 GB, <80ms)",
        size_bytes: 1_047_870_769, // the archive carries model.onnx and model.int8.onnx; the int8 one is loaded
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2",
        sha256: "f6b2a72ebcb1ac7a764d4cfccd886e6bcb2a95c4657c2199d0ba95ed4b9ea71a",
        accuracy_rating: 4,
        speed_rating: 5,
        is_streaming: false,
        filename: "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: "FunASR Model License",
            license_url: "https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE",
            ram_mb: 400,
            live: true,
            languages: &["zh", "en", "ja", "ko", "yue"],
            ram_source: RAM_ESTIMATED,
            benchmarks: SENSE_VOICE_WER,
        }),
    },
];

/// ORT Streaming: same ONNX model files, loaded in-process via ort crate.
/// size_bytes values are the actual download sizes (tar.bz2 archive).
static ORT_STREAMING_MODELS: &[ModelDefinition] = &[
    ModelDefinition {
        engine: "ort_streaming",
        model_id: "zipformer-en-20M",
        display_name: "Zipformer English (66M params)",
        size_bytes: 310_414_022, // actual: 296 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2",
        sha256: "639e25b578e9e997131402199419c13a941f8e4e198e2da1ce57dbf5cf401282",
        accuracy_rating: 3,
        speed_rating: 5,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-en-2023-06-26",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_APACHE.0,
            license_url: LIC_APACHE.1,
            ram_mb: 350,
            live: true,
            languages: &[],
            ram_source: RAM_ESTIMATED,
            benchmarks: ZIPFORMER_EN_WER,
        }),
    },
    ModelDefinition {
        engine: "ort_streaming",
        model_id: "zipformer-en-compact",
        display_name: "Zipformer English (20M params, compact)",
        size_bytes: 127_887_156, // actual: 122 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17.tar.bz2",
        sha256: "9c559283e8498d3fe95913c79ca1cb454bb26281ac2b102b41306c7d752765d9",
        accuracy_rating: 4,
        speed_rating: 4,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-en-20M-2023-02-17",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_APACHE.0,
            license_url: LIC_APACHE.1,
            ram_mb: 170,
            live: true,
            languages: &[],
            ram_source: RAM_ESTIMATED,
            benchmarks: ZIPFORMER_COMPACT_WER,
        }),
    },
    // Nemotron streaming (NVIDIA): cache-aware FastConformer RNN-T run by our own ONNX Runtime
    // code (stt/ort_streaming/nemotron.rs), with partial text every 560 ms chunk. The archives
    // are the sherpa-onnx int8 exports (k2-fsa/sherpa-onnx, release tag `asr-models`).
    ModelDefinition {
        engine: "ort_streaming",
        model_id: "nemotron-speech-streaming-en-0.6b-560ms",
        display_name: "Nemotron Speech Streaming EN 0.6B (live, English)",
        size_bytes: 463_945_051,
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemotron-speech-streaming-en-0.6b-560ms-int8-2026-04-25.tar.bz2",
        sha256: "78e2b79fcf7271553a74402a76b771b09ea40117a39566a79f52235b23db6358",
        accuracy_rating: 4,
        speed_rating: 3,
        is_streaming: true,
        filename: "sherpa-onnx-nemotron-speech-streaming-en-0.6b-560ms-int8-2026-04-25",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: "NVIDIA Open Model License",
            license_url: "https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/",
            ram_mb: NEMOTRON_EN_RAM_MB,
            live: true,
            languages: &[],
            ram_source: RAM_MEASURED,
            benchmarks: NEMOTRON_EN_WER,
        }),
    },
    ModelDefinition {
        engine: "ort_streaming",
        model_id: "nemotron-3.5-asr-streaming-0.6b-560ms",
        display_name: "Nemotron 3.5 ASR Streaming 0.6B (live, 28 languages)",
        size_bytes: 475_271_763,
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11.tar.bz2",
        sha256: "c6bf5e0df765f9d5b43bc9e0536d4b4b3e7d40bdf5ecf13e45f134c51c05ae3a",
        accuracy_rating: 4,
        speed_rating: 3,
        is_streaming: true,
        filename: "sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: "OpenMDW-1.1",
            license_url: "https://openmdw.ai/license/1-1/",
            ram_mb: NEMOTRON_ML_RAM_MB,
            live: true,
            languages: NEMOTRON_ML_LANGUAGES,
            ram_source: RAM_MEASURED,
            benchmarks: NEMOTRON_ML_WER,
        }),
    },
    // Cohere Transcribe 2 Nano: an offline encoder-decoder run by stt/ort_streaming/cohere.rs. Cohere
    // publishes no ONNX files; these are the 4-bit files of the ONNX Community's conversion for
    // Transformers.js. On Cohere's own 28 test clips they differ from the full-precision model in 0.8 % of
    // the characters. Every file is pinned to a commit and a checksum.
    ModelDefinition {
        engine: "ort_streaming",
        model_id: "cohere-transcribe-2.0-nano",
        display_name: "Cohere Transcribe 2 Nano (14 languages)",
        size_bytes: 545_625_179,
        download_url: COHERE_NANO_FILES[0].url,
        sha256: COHERE_NANO_FILES[0].sha256,
        accuracy_rating: 5,
        speed_rating: 3,
        is_streaming: false,
        filename: "cohere-transcribe-2.0-nano",
        is_archive: false,
        files: COHERE_NANO_FILES,
        info: Some(ModelInfo {
            license: LIC_APACHE.0,
            license_url: LIC_APACHE.1,
            ram_mb: COHERE_NANO_RAM_MB,
            live: true,
            languages: COHERE_LANGUAGES,
            ram_source: RAM_MEASURED,
            benchmarks: COHERE_NANO_WER,
        }),
    },
];

pub const COHERE_NANO_FILES: &[ModelFile] = &[
    ModelFile {
        name: "encoder_model_q4.onnx",
        url: "https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/resolve/772ddbc4c50b683b944afd58dc48e1bbc9040797/onnx/encoder_model_q4.onnx",
        sha256: "785079b9d128be0c60875457f9d532d54a3877f9872a508618951c5806341030",
        size_bytes: 963_817,
    },
    ModelFile {
        name: "encoder_model_q4.onnx_data",
        url: "https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/resolve/772ddbc4c50b683b944afd58dc48e1bbc9040797/onnx/encoder_model_q4.onnx_data",
        sha256: "455bd3e0856f847048a851f46bdbd1ae1b4e270ba2b1f0e9268bfc94a5e4cfaa",
        size_bytes: 423_022_036,
    },
    ModelFile {
        name: "decoder_model_merged_q4.onnx",
        url: "https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/resolve/772ddbc4c50b683b944afd58dc48e1bbc9040797/onnx/decoder_model_merged_q4.onnx",
        sha256: "4cfefda868de8c21a6dc61f1b02866fa9a6a2a6adc665f3fa2ed7d7d4aae2a87",
        size_bytes: 231_730,
    },
    ModelFile {
        name: "decoder_model_merged_q4.onnx_data",
        url: "https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/resolve/772ddbc4c50b683b944afd58dc48e1bbc9040797/onnx/decoder_model_merged_q4.onnx_data",
        sha256: "f16753ba8f7be5743b85430768d2f956aee6cf88bd16ca858e2234488a385a67",
        size_bytes: 119_590_912,
    },
    ModelFile {
        name: "tokenizer.json",
        url: "https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/resolve/772ddbc4c50b683b944afd58dc48e1bbc9040797/tokenizer.json",
        sha256: "e1d0e811976d86979b8d4320d26b52c626b45588b1d9bb39846613bdb054fee5",
        size_bytes: 1_816_684,
    },
];

// Peak working set of the real pipeline over six minutes of speech, 4 threads (860 MB).
const COHERE_NANO_RAM_MB: u32 = 860;

/// The 14 languages of Cohere Transcribe 2, as its model card lists them.
pub const COHERE_LANGUAGES: &[&str] = &[
    "en", "fr", "de", "it", "es", "pt", "el", "nl", "pl", "zh", "ja", "ko", "vi", "ar",
];

const NEMOTRON_EN_RAM_MB: u32 = 750;
const NEMOTRON_ML_RAM_MB: u32 = 770;

/// The 19 transcription-ready and 13 broad-coverage locales of Nemotron 3.5 ASR Streaming, as
/// languages (the 8 adaptation-ready ones need fine-tuning and are left out).
/// Source: k2-fsa.github.io/sherpa/onnx/nemo/nemotron-streaming.html
pub const NEMOTRON_ML_LANGUAGES: &[&str] = &[
    "en", "es", "fr", "it", "pt", "nl", "de", "tr", "ru", "ar", "hi", "ja", "ko", "vi", "uk",
    "pl", "sv", "cs", "nb", "da", "bg", "fi", "hr", "sk", "zh", "hu", "ro", "et",
];

/// NVIDIA Parakeet TDT models — CTC/TDT architecture, ONNX format.
/// #1 on Open ASR Leaderboard (~6% WER).
static PARAKEET_TDT_MODELS: &[ModelDefinition] = &[
    ModelDefinition {
        engine: "parakeet_tdt",
        model_id: "parakeet-tdt-0.6b-v3-int8",
        display_name: "Parakeet TDT 0.6B v3 (int8, best accuracy)",
        // 466 MB. sherpa-onnx replaced this release asset on 2026-12-14 (PR 4510, keeps 29 FP32
        // convolutions to reduce dropped words); the size and checksum are those of the new file,
        // as GitHub reports them (`scripts/check-model-downloads.mjs` compares them before a release).
        size_bytes: 488_251_891,
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2",
        sha256: "a2bc508667e1016024d4a335627c1f3d866a0b9e70a2279fed299b18e756e3d1",
        accuracy_rating: 5,
        speed_rating: 3,
        is_streaming: false,
        filename: "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_CC_BY.0,
            license_url: LIC_CC_BY.1,
            // Peak working set of the real pipeline over a 17 minute meeting, 4 threads (1197 MB, rounded).
            ram_mb: 1200,
            live: true,
            languages: PARAKEET_V3_LANGUAGES,
            ram_source: RAM_MEASURED,
            benchmarks: PARAKEET_V3_WER,
        }),
    },
    // Orukeet: Oruk's multilingual fine-tune of Parakeet TDT 0.6B v3 (same
    // 25 languages, same sherpa-onnx transducer layout). Weights are
    // CC-BY-SA-4.0, see https://huggingface.co/oruk/orukeet. The URL is
    // pinned to a full commit and the archive to its SHA-256 (the value the
    // repository's own manifest and Hugging Face's LFS record also give).
    ModelDefinition {
        engine: "parakeet_tdt",
        model_id: "orukeet-v0.1.0-int8",
        display_name: "Orukeet v0.1.0 (int8, Parakeet fine-tune)",
        size_bytes: 486_807_585, // 464 MB
        download_url: "https://huggingface.co/oruk/orukeet/resolve/55a984d46f68323301837194ce647c702f55facc/onnx/sherpa-onnx-orukeet-v0.1.0-int8.tar.bz2",
        sha256: "f9191f30178cc9122ce2f023bf9fefafc822028307b0efa4caff645ba3fe8d0a",
        accuracy_rating: 5,
        speed_rating: 3,
        is_streaming: false,
        filename: "sherpa-onnx-orukeet-v0.1.0-int8",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_CC_BY_SA.0,
            license_url: LIC_CC_BY_SA.1,
            // Peak working set of the real pipeline over a 17 minute meeting, 4 threads (1194 MB, rounded).
            ram_mb: 1200,
            live: true,
            languages: PARAKEET_V3_LANGUAGES,
            ram_source: RAM_MEASURED,
            benchmarks: ORUKEET_WER,
        }),
    },
    ModelDefinition {
        engine: "parakeet_tdt",
        model_id: "parakeet-tdt-ctc-110m-int8",
        display_name: "Parakeet CTC 110M (int8, fast & lightweight)",
        size_bytes: 104_857_600, // 100 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8.tar.bz2",
        sha256: "17f945007b52ccd8b7200ffc7c5652e9e8e961dfdf479cefcabd06cf5703630b",
        accuracy_rating: 4,
        speed_rating: 5,
        is_streaming: false,
        filename: "sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8",
        is_archive: true,
        files: &[],
        info: Some(ModelInfo {
            license: LIC_CC_BY.0,
            license_url: LIC_CC_BY.1,
            ram_mb: 250,
            live: true,
            languages: &[],
            ram_source: RAM_ESTIMATED,
            benchmarks: PARAKEET_110M_WER,
        }),
    },
];

/// Engine name of the speaker model. Not in `get_engines()`: it is not a
/// speech recognizer and must not appear in the speech model pickers; it is
/// downloaded through the same commands from its own setting.
pub const SPEAKER_ENGINE: &str = "diarization";
/// The speaker model "Tell speakers apart on this PC" uses.
pub const SPEAKER_MODEL_ID: &str = "campplus-en-voxceleb";

/// 3D-Speaker CAM++ speaker embedding (Apache-2.0), ONNX export from the
/// sherpa-onnx speaker-recognition release.
static SPEAKER_MODELS: &[ModelDefinition] = &[ModelDefinition {
    engine: SPEAKER_ENGINE,
    model_id: SPEAKER_MODEL_ID,
    display_name: "Speaker model (CAM++, 28 MB)",
    size_bytes: 29_596_979,
    download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
    sha256: "98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5",
    accuracy_rating: 4,
    speed_rating: 5,
    is_streaming: false,
    filename: "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
    is_archive: false,
    files: &[],
    info: None,
}];

/// The one GigaAM model. The export is a repackaging of ai-sage/GigaAM-v4 (MIT) by a third-party
/// account; the URL is pinned to a full commit and the archive to its SHA-256, and the five files
/// inside are checked again when it is unpacked.
pub const GIGAAM_MODEL_ID: &str = "gigaam-v4-stream-int8";

pub const GIGAAM_MODELS: &[ModelDefinition] = &[ModelDefinition {
    engine: "gigaam",
    model_id: GIGAAM_MODEL_ID,
    display_name: "GigaAM v4 Streaming INT8 (Russian and English, live)",
    size_bytes: 250_695_680,
    download_url: "https://huggingface.co/Tdhdcd/gigaam-v4-rnnt-stream-int8-onnx/resolve/8bfa195d60dac36259ad86d1a5ac0e2d9e1a0bad/gigaam-v4-rnnt-stream-int8.tar",
    sha256: "819f8f3bf414c6316543119b3658c8d30d5eac038205f961d08c19518ade13a5",
    accuracy_rating: 4,
    speed_rating: 4,
    is_streaming: true,
    filename: "gigaam-v4-stream-int8",
    is_archive: true,
    files: &[],
    info: Some(ModelInfo {
        license: LIC_MIT.0,
        license_url: "https://github.com/salute-developers/GigaAM/blob/main/LICENSE",
        // Peak working set while streaming 50 minutes of Russian at 160, 320 and 640 ms (354 to 543 MB).
        ram_mb: 545,
        live: true,
        languages: &["ru", "en"],
        ram_source: RAM_MEASURED,
        benchmarks: GIGAAM_WER,
    }),
}];

/// Get all model definitions for a given engine.
pub fn get_models_for_engine(engine: &str) -> &'static [ModelDefinition] {
    match engine {
        SPEAKER_ENGINE => SPEAKER_MODELS,
        "gigaam" => GIGAAM_MODELS,
        "whisper_cpp" => WHISPER_CPP_MODELS,
        "sherpa_onnx" => SHERPA_ONNX_MODELS,
        "ort_streaming" => ORT_STREAMING_MODELS,
        "parakeet_tdt" => PARAKEET_TDT_MODELS,
        _ => &[],
    }
}

/// Get a specific model definition by engine and model_id.
pub fn get_model(engine: &str, model_id: &str) -> Option<&'static ModelDefinition> {
    get_models_for_engine(engine)
        .iter()
        .find(|m| m.model_id == model_id)
}

/// Engine metadata for the frontend.
#[derive(Debug, Clone, Serialize)]
pub struct EngineInfo {
    pub engine: &'static str,
    pub name: &'static str,
    pub description: &'static str,
}

/// Get all available engine metadata.
pub fn get_engines() -> Vec<EngineInfo> {
    vec![
        EngineInfo { engine: "gigaam", name: "GigaAM Streaming", description: "GigaAM v4 streaming INT8 for Russian and English." },
        EngineInfo {
            engine: "whisper_cpp",
            name: "Whisper.cpp",
            description: "OpenAI Whisper running locally via whisper.cpp. Offline, free. Can lag behind on most PCs. Parakeet is faster for live.",
        },
        EngineInfo {
            engine: "sherpa_onnx",
            name: "Sherpa-ONNX",
            description: "Streaming transducer (Zipformer) runs in-process; SenseVoice runs through the sherpa-onnx-offline program. Multilingual. Fully offline, free.",
        },
        EngineInfo {
            engine: "ort_streaming",
            name: "ORT Streaming",
            description: "ONNX Runtime in-process streaming. Runs on the CPU. For advanced users.",
        },
        EngineInfo {
            engine: "parakeet_tdt",
            name: "Parakeet TDT",
            description: "NVIDIA Parakeet TDT 0.6B — #1 on Open ASR Leaderboard (~6% WER). CTC/TDT architecture via ONNX Runtime.",
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_archive_model_extracts_into_the_folder_named_by_its_url() {
        for engine in ["whisper_cpp", "sherpa_onnx", "ort_streaming", "parakeet_tdt"] {
            for model in get_models_for_engine(engine).iter().filter(|m| m.is_archive) {
                let stem = model.download_url.rsplit('/').next().unwrap().trim_end_matches(".tar.bz2");
                assert_eq!(model.filename, stem, "{engine}/{}", model.model_id);
            }
        }
    }

    #[test]
    fn nemotron_models_are_live_and_say_what_they_cost_and_who_made_them() {
        let english = get_model("ort_streaming", "nemotron-speech-streaming-en-0.6b-560ms").expect("English");
        let multilingual = get_model("ort_streaming", "nemotron-3.5-asr-streaming-0.6b-560ms").expect("multilingual");
        for model in [english, multilingual] {
            assert!(model.is_streaming && model.is_archive);
            assert_eq!(model.sha256.len(), 64, "{} has a checksum", model.model_id);
            assert!(model.download_url.starts_with("https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/"));
            assert!(model.download_url.contains("560ms-int8"), "the 560 ms int8 build");
            let info = model.info.as_ref().expect("picker details");
            assert!(info.live);
            assert!(info.ram_mb >= 500, "{} RAM {}", model.model_id, info.ram_mb);
            assert!(info.license_url.starts_with("https://"));
        }
        assert_eq!(english.info.as_ref().unwrap().license, "NVIDIA Open Model License");
        assert!(english.info.as_ref().unwrap().languages.is_empty(), "English only");
        assert_eq!(multilingual.info.as_ref().unwrap().license, "OpenMDW-1.1");
        let languages = multilingual.info.as_ref().unwrap().languages;
        for expected in ["en", "es", "ja", "zh", "uk", "vi"] {
            assert!(languages.contains(&expected), "{expected}");
        }
        // The locales that need fine-tuning are not offered.
        for missing in ["el", "he", "th"] {
            assert!(!languages.contains(&missing), "{missing}");
        }
    }

    #[test]
    fn model_ids_are_unique_within_an_engine() {
        for engine in ["gigaam", "whisper_cpp", "sherpa_onnx", "ort_streaming", "parakeet_tdt"] {
            let models = get_models_for_engine(engine);
            for (i, a) in models.iter().enumerate() {
                assert!(models[i + 1..].iter().all(|b| b.model_id != a.model_id), "{engine}/{}", a.model_id);
            }
        }
    }

    fn every_model() -> Vec<&'static ModelDefinition> {
        ["gigaam", "whisper_cpp", "sherpa_onnx", "ort_streaming", "parakeet_tdt"]
            .iter()
            .flat_map(|engine| get_models_for_engine(engine).iter())
            .collect()
    }

    #[test]
    fn models_from_a_third_party_repository_are_pinned_to_a_commit_and_a_checksum() {
        // GigaAM and Orukeet come from repositories NexQ does not control, so the URL names one
        // 40-character commit (a branch or a short hash could change under us) and the archive
        // has a SHA-256 that the download is checked against before anything is unpacked.
        for (engine, id) in [("gigaam", GIGAAM_MODEL_ID), ("parakeet_tdt", "orukeet-v0.1.0-int8")] {
            let model = get_model(engine, id).unwrap_or_else(|| panic!("{engine}/{id}"));
            assert!(model.download_url.starts_with("https://huggingface.co/"), "{id}");
            let commit = model.download_url.split("/resolve/").nth(1).and_then(|rest| rest.split('/').next()).unwrap_or("");
            assert!(commit.len() == 40 && commit.chars().all(|c| c.is_ascii_hexdigit()), "{id}: {commit}");
            assert!(model.sha256.len() == 64 && model.sha256.chars().all(|c| c.is_ascii_hexdigit()), "{id}");
            assert!(model.is_archive);
        }
    }

    #[test]
    fn a_model_in_separate_files_pins_each_file_to_a_commit_and_a_checksum() {
        let model = get_model("ort_streaming", "cohere-transcribe-2.0-nano").expect("Cohere Transcribe 2 Nano");
        assert!(!model.is_archive && !model.is_streaming);
        assert_eq!(model.files.len(), 5, "two graphs, their weights and the vocabulary");
        assert_eq!(model.files.iter().map(|f| f.size_bytes).sum::<u64>(), model.size_bytes);
        assert_eq!((model.download_url, model.sha256), (model.files[0].url, model.files[0].sha256));
        for file in model.files {
            let (repo, rest) = file.url.split_once("/resolve/").expect("a Hugging Face file");
            let (commit, path) = rest.split_once('/').unwrap();
            let name = path.rsplit('/').next().unwrap();
            assert!(repo.starts_with("https://huggingface.co/"));
            assert!(commit.len() == 40 && commit.bytes().all(|b| b.is_ascii_hexdigit()), "{commit}");
            assert_eq!(name, file.name);
            assert!(file.sha256.len() == 64 && file.sha256.bytes().all(|b| b.is_ascii_hexdigit()), "{name}");
        }
        let info = model.info.as_ref().unwrap();
        assert_eq!((info.license, info.languages.len(), info.live), ("Apache-2.0", 14, true));
        assert!(every_model().iter().all(|m| m.files.is_empty() || !m.is_archive), "an archive is one download");
    }

    #[test]
    fn gigaam_and_orukeet_say_their_licence_languages_and_numbers() {
        let giga = get_model("gigaam", GIGAAM_MODEL_ID).unwrap();
        let info = giga.info.as_ref().unwrap();
        assert!(giga.is_streaming && info.live);
        assert_eq!((info.license, info.languages), ("MIT", &["ru", "en"][..]));
        assert!(info.benchmarks.iter().all(|b| b.source_url == "https://huggingface.co/ai-sage/GigaAM-v4"));
        let oruk = get_model("parakeet_tdt", "orukeet-v0.1.0-int8").unwrap();
        let info = oruk.info.as_ref().unwrap();
        assert_eq!(info.license, "CC-BY-SA-4.0", "share-alike: the licence has to be said");
        assert_eq!(info.languages, PARAKEET_V3_LANGUAGES);
        assert!(!info.benchmarks.is_empty() && info.benchmarks.iter().all(|b| b.note.contains("self-reported")));
    }

    #[test]
    fn the_memory_of_parakeet_orukeet_and_gigaam_is_what_nexq_measured() {
        // Peak working set of the real pipeline in a release build (scripts/stt-eval); the earlier
        // estimates (750 and 330 MB) were too low.
        for (engine, id, mb) in [("parakeet_tdt", "parakeet-tdt-0.6b-v3-int8", 1200), ("parakeet_tdt", "orukeet-v0.1.0-int8", 1200), ("gigaam", GIGAAM_MODEL_ID, 545)] {
            let info = get_model(engine, id).unwrap().info.as_ref().unwrap();
            assert_eq!((info.ram_mb, info.ram_source), (mb, RAM_MEASURED), "{id}");
        }
    }

    #[test]
    fn every_download_has_a_sha256_that_agrees_for_a_shared_download() {
        let models = every_model();
        for model in &models {
            let sha = model.sha256;
            assert!(
                sha.len() == 64 && sha.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)),
                "{}: not a lowercase SHA-256: {sha:?}",
                model.model_id
            );
            for other in &models {
                if other.download_url == model.download_url {
                    assert_eq!(other.sha256, sha, "{} and {} share a download", model.model_id, other.model_id);
                }
            }
        }
    }

    #[test]
    fn every_model_says_its_licence_memory_and_whether_it_is_live() {
        for model in every_model() {
            let info = model.info.as_ref().unwrap_or_else(|| panic!("{} has no details", model.model_id));
            assert!(!info.license.is_empty() && info.license_url.starts_with("https://"), "{}", model.model_id);
            assert!(info.ram_mb >= 100, "{} RAM {}", model.model_id, info.ram_mb);
            assert!(!info.ram_source.is_empty(), "{}", model.model_id);
            assert!(info.live, "{}: the models that ship today all run in a live meeting", model.model_id);
        }
    }

    #[test]
    fn published_numbers_name_their_dataset_and_link_their_source() {
        let mut with_numbers = 0;
        for model in every_model() {
            let info = model.info.as_ref().unwrap();
            if !info.benchmarks.is_empty() {
                with_numbers += 1;
            }
            for wer in info.benchmarks {
                assert!(wer.metric == "WER" || wer.metric == "CER", "{}", model.model_id);
                assert!(!wer.dataset.is_empty() && !wer.source.is_empty(), "{}", model.model_id);
                assert!(wer.source_url.starts_with("https://"), "{}: {}", model.model_id, wer.source_url);
                assert!(wer.percent > 0.0 && wer.percent < 60.0, "{}: {}", model.model_id, wer.percent);
            }
        }
        assert!(with_numbers >= 12, "{with_numbers} models have published numbers");
        // Where nothing was found the list stays empty: the page says "not published".
        let multi_zh = get_model("sherpa_onnx", "streaming-zipformer-multi").unwrap();
        assert!(multi_zh.info.as_ref().unwrap().benchmarks.is_empty());
    }

    #[test]
    fn the_frontend_fixture_of_every_models_published_numbers_is_current() {
        // The model manager's test (src/settings/ModelDetails.test.tsx) lays out every registry model's
        // numbers from this file, to prove that no model shows the same link twice. If the registry
        // changes, `NEXQ_UPDATE_FIXTURES=1 cargo test --lib frontend_fixture` rewrites it.
        // The percent is written with the two decimals the sources state (an f32 would print as 1.9299999...).
        let two_decimals = |p: f32| format!("{p:.2}").parse::<f64>().unwrap();
        let current: std::collections::BTreeMap<String, serde_json::Value> = every_model()
            .into_iter()
            .map(|m| {
                let numbers: Vec<serde_json::Value> = m
                    .info
                    .as_ref()
                    .unwrap()
                    .benchmarks
                    .iter()
                    .map(|b| serde_json::json!({ "metric": b.metric, "dataset": b.dataset, "percent": two_decimals(b.percent), "note": b.note, "source": b.source, "source_url": b.source_url }))
                    .collect();
                (format!("{}/{}", m.engine, m.model_id), serde_json::Value::Array(numbers))
            })
            .collect();
        let current = serde_json::to_value(&current).unwrap();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("src").join("settings").join("__fixtures__").join("registry-benchmarks.json");
        if std::env::var("NEXQ_UPDATE_FIXTURES").is_ok_and(|v| v == "1") {
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, serde_json::to_string_pretty(&current).unwrap() + "\n").unwrap();
        }
        let saved: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&path).expect("the fixture exists")).unwrap();
        assert_eq!(saved, current, "src/settings/__fixtures__/registry-benchmarks.json is out of date: run with NEXQ_UPDATE_FIXTURES=1");
    }

    #[test]
    fn the_numbers_are_the_ones_the_sources_state() {
        let wer = |engine, id, dataset: &str| -> f32 {
            get_model(engine, id).unwrap().info.as_ref().unwrap().benchmarks.iter().find(|b| b.dataset == dataset).unwrap().percent
        };
        assert_eq!(wer("parakeet_tdt", "parakeet-tdt-0.6b-v3-int8", "LibriSpeech test-clean"), 1.93);
        assert_eq!(wer("ort_streaming", "nemotron-speech-streaming-en-0.6b-560ms", "LibriSpeech test-clean"), 2.46);
        assert_eq!(wer("whisper_cpp", "small", "LibriSpeech test-clean"), 3.4);
        assert_eq!(wer("whisper_cpp", "large-v3-turbo", "LibriSpeech test-other"), 4.24);
        assert_eq!(wer("ort_streaming", "zipformer-en-compact", "LibriSpeech test-clean"), 3.94);
    }

    #[test]
    fn languages_are_listed_for_the_multilingual_models_only() {
        let langs = |engine, id| get_model(engine, id).unwrap().info.as_ref().unwrap().languages;
        assert!(langs("whisper_cpp", "base").len() >= 98 && !langs("whisper_cpp", "base").contains(&"yue"));
        assert!(langs("whisper_cpp", "large-v3-turbo").contains(&"yue"));
        assert!(langs("whisper_cpp", "distil-large-v3").is_empty(), "distil-large-v3 is English only");
        assert_eq!(langs("parakeet_tdt", "parakeet-tdt-0.6b-v3-int8").len(), 25);
        assert!(langs("parakeet_tdt", "parakeet-tdt-ctc-110m-int8").is_empty());
        assert_eq!(langs("sherpa_onnx", "sense-voice-small"), &["zh", "en", "ja", "ko", "yue"]);
    }
}

#[cfg(test)]
mod speaker_model_tests {
    use super::*;

    #[test]
    fn the_speaker_model_downloads_like_any_model_but_is_not_a_speech_engine() {
        let model = get_model(SPEAKER_ENGINE, SPEAKER_MODEL_ID).expect("registered");
        assert!(!model.is_archive && !model.is_streaming);
        assert_eq!(model.sha256.len(), 64, "the download is verified");
        assert!(model.download_url.starts_with("https://github.com/k2-fsa/sherpa-onnx/releases/"));
        assert!(model.size_bytes < 40_000_000);
        assert!(
            get_engines().iter().all(|e| e.engine != SPEAKER_ENGINE),
            "it must not appear in the speech model pickers"
        );
    }
}
