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
    /// What the model picker shows besides the ratings; `None` for models that predate it.
    pub info: Option<ModelInfo>,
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
}

/// Whisper.cpp GGML models hosted on HuggingFace.
static WHISPER_CPP_MODELS: &[ModelDefinition] = &[
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "tiny",
        display_name: "Whisper Tiny (75 MB)",
        size_bytes: 75_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
        sha256: "",
        accuracy_rating: 2,
        speed_rating: 5,
        is_streaming: false,
        filename: "ggml-tiny.bin",
        is_archive: false,
        info: None,
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "base",
        display_name: "Whisper Base (142 MB)",
        size_bytes: 142_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",
        sha256: "",
        accuracy_rating: 3,
        speed_rating: 4,
        is_streaming: false,
        filename: "ggml-base.bin",
        is_archive: false,
        info: None,
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "small",
        display_name: "Whisper Small (488 MB)",
        size_bytes: 488_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
        sha256: "",
        accuracy_rating: 4,
        speed_rating: 3,
        is_streaming: false,
        filename: "ggml-small.bin",
        is_archive: false,
        info: None,
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "medium",
        display_name: "Whisper Medium (1.5 GB)",
        size_bytes: 1_500_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium.bin",
        sha256: "",
        accuracy_rating: 4,
        speed_rating: 2,
        is_streaming: false,
        filename: "ggml-medium.bin",
        is_archive: false,
        info: None,
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "distil-large-v3",
        display_name: "Distil Whisper Large v3 (809 MB, fast+accurate)",
        size_bytes: 809_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-distil-large-v3.bin",
        sha256: "",
        accuracy_rating: 5,
        speed_rating: 3,
        is_streaming: false,
        filename: "ggml-distil-large-v3.bin",
        is_archive: false,
        info: None,
    },
    ModelDefinition {
        engine: "whisper_cpp",
        model_id: "large-v3-turbo",
        display_name: "Whisper Large v3 Turbo (1.6 GB, best accuracy)",
        size_bytes: 1_600_000_000,
        download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin",
        sha256: "",
        accuracy_rating: 5,
        speed_rating: 2,
        is_streaming: false,
        filename: "ggml-large-v3-turbo.bin",
        is_archive: false,
        info: None,
    },
];

/// Sherpa-ONNX streaming transducer models.
/// Uses in-process ONNX Runtime (same engine as ORT Streaming) — no separate binary needed.
/// Note: "20M" in model names = 20 million parameters, NOT 20 megabytes.
/// size_bytes values are the actual download sizes (tar.bz2 archive).
static SHERPA_ONNX_MODELS: &[ModelDefinition] = &[
    ModelDefinition {
        engine: "sherpa_onnx",
        model_id: "streaming-zipformer-en-20M",
        display_name: "English Small (20M params, fastest)",
        size_bytes: 310_414_022, // actual: 296 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2",
        sha256: "",
        accuracy_rating: 3,
        speed_rating: 5,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-en-2023-06-26",
        is_archive: true,
        info: None,
    },
    ModelDefinition {
        engine: "sherpa_onnx",
        model_id: "streaming-zipformer-en-compact",
        display_name: "English Compact (20M params, balanced)",
        size_bytes: 127_887_156, // actual: 122 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17.tar.bz2",
        sha256: "",
        accuracy_rating: 4,
        speed_rating: 4,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-en-20M-2023-02-17",
        is_archive: true,
        info: None,
    },
    ModelDefinition {
        engine: "sherpa_onnx",
        model_id: "streaming-zipformer-multi",
        display_name: "Chinese/Multilingual (zh-hans, NOT English)",
        size_bytes: 310_380_628, // actual: 296 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-multi-zh-hans-2023-12-12.tar.bz2",
        sha256: "",
        accuracy_rating: 3,
        speed_rating: 3,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-multi-zh-hans-2023-12-12",
        is_archive: true,
        info: None,
    },
    ModelDefinition {
        engine: "sherpa_onnx",
        model_id: "sense-voice-small",
        display_name: "SenseVoice Small (Multilingual, ~200 MB, <80ms)",
        size_bytes: 227_000_000, // actual: ~217 MB compressed
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17.tar.bz2",
        sha256: "",
        accuracy_rating: 4,
        speed_rating: 5,
        is_streaming: false,
        filename: "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17",
        is_archive: true,
        info: None,
    },
];

/// ORT Streaming: same ONNX model files, loaded in-process via ort crate.
/// size_bytes values are the actual download sizes (tar.bz2 archive).
static ORT_STREAMING_MODELS: &[ModelDefinition] = &[
    ModelDefinition {
        engine: "ort_streaming",
        model_id: "zipformer-en-20M",
        display_name: "Zipformer English (20M params)",
        size_bytes: 310_414_022, // actual: 296 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2",
        sha256: "",
        accuracy_rating: 3,
        speed_rating: 5,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-en-2023-06-26",
        is_archive: true,
        info: None,
    },
    ModelDefinition {
        engine: "ort_streaming",
        model_id: "zipformer-en-compact",
        display_name: "Zipformer English (20M params, compact)",
        size_bytes: 127_887_156, // actual: 122 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17.tar.bz2",
        sha256: "",
        accuracy_rating: 4,
        speed_rating: 4,
        is_streaming: true,
        filename: "sherpa-onnx-streaming-zipformer-en-20M-2023-02-17",
        is_archive: true,
        info: None,
    },    // Nemotron streaming (NVIDIA): cache-aware FastConformer RNN-T run by our own ONNX Runtime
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
        info: Some(ModelInfo {
            license: "NVIDIA Open Model License",
            license_url: "https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/",
            ram_mb: NEMOTRON_EN_RAM_MB,
            live: true,
            languages: &[],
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
        info: Some(ModelInfo {
            license: "OpenMDW-1.1",
            license_url: "https://openmdw.ai/license/1-1/",
            ram_mb: NEMOTRON_ML_RAM_MB,
            live: true,
            languages: NEMOTRON_ML_LANGUAGES,
        }),
    },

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
        size_bytes: 487_587_840, // 465 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2",
        sha256: "",
        accuracy_rating: 5,
        speed_rating: 3,
        is_streaming: false,
        filename: "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8",
        is_archive: true,
        info: None,
    },
    ModelDefinition {
        engine: "parakeet_tdt",
        model_id: "parakeet-tdt-ctc-110m-int8",
        display_name: "Parakeet CTC 110M (int8, fast & lightweight)",
        size_bytes: 104_857_600, // 100 MB
        download_url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8.tar.bz2",
        sha256: "",
        accuracy_rating: 4,
        speed_rating: 5,
        is_streaming: false,
        filename: "sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8",
        is_archive: true,
        info: None,
    },
];

/// Get all model definitions for a given engine.
pub fn get_models_for_engine(engine: &str) -> &'static [ModelDefinition] {
    match engine {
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
        EngineInfo {
            engine: "whisper_cpp",
            name: "Whisper.cpp",
            description: "OpenAI Whisper running locally via whisper.cpp. High accuracy, offline, free.",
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
        for engine in ["whisper_cpp", "sherpa_onnx", "ort_streaming", "parakeet_tdt"] {
            let models = get_models_for_engine(engine);
            for (i, a) in models.iter().enumerate() {
                assert!(models[i + 1..].iter().all(|b| b.model_id != a.model_id), "{engine}/{}", a.model_id);
            }
        }
    }
}
