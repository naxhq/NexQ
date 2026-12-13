use serde::{Deserialize, Serialize};

/// RAG pipeline configuration.
///
/// Kept in `rag-config.json` in the app data folder, so the embedding server, model and
/// chunking survive a restart. Fields missing from the file take their defaults.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct RagConfig {
    /// Whether the RAG pipeline is enabled.
    pub enabled: bool,
    /// Ollama embedding model name.
    pub embedding_model: String,
    /// Ollama server base URL.
    pub ollama_url: String,
    /// Number of texts to embed per batch request.
    pub batch_size: usize,
    /// Target chunk size in tokens.
    pub chunk_size: usize,
    /// Overlap between consecutive chunks in tokens.
    pub chunk_overlap: usize,
    /// Text splitting strategy ("recursive", etc.).
    pub splitting_strategy: String,
    /// Number of top results to return from search.
    pub top_k: usize,
    /// Search mode: "hybrid", "semantic", or "keyword".
    pub search_mode: String,
    /// Minimum similarity score to include in results.
    pub similarity_threshold: f32,
    /// Weight for semantic search in hybrid mode (0.0–1.0).
    pub semantic_weight: f32,
    /// Whether to index live transcript segments.
    pub include_transcript: bool,
    /// Dimensionality of the embedding vectors.
    pub embedding_dimensions: usize,
}

impl Default for RagConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            embedding_model: "nomic-embed-text".to_string(),
            ollama_url: "http://localhost:11434".to_string(),
            batch_size: 32,
            chunk_size: 512,
            chunk_overlap: 64,
            splitting_strategy: "recursive".to_string(),
            top_k: 5,
            search_mode: "hybrid".to_string(),
            similarity_threshold: 0.3,
            semantic_weight: 0.7,
            include_transcript: true,
            embedding_dimensions: 768,
        }
    }
}

/// File name of the saved RAG configuration, inside the app data folder.
pub const RAG_CONFIG_FILE: &str = "rag-config.json";

impl RagConfig {
    /// The saved configuration, or the defaults when there is none or it cannot be read.
    pub fn load_or_default(path: &std::path::Path) -> Self {
        match std::fs::read_to_string(path) {
            Ok(text) => match serde_json::from_str::<RagConfig>(&text) {
                Ok(cfg) => {
                    log::info!("RAG config loaded from {}", path.display());
                    cfg
                }
                Err(e) => {
                    log::warn!("RAG config at {} could not be read ({e}); using defaults", path.display());
                    Self::default()
                }
            },
            Err(_) => Self::default(),
        }
    }

    /// Write the configuration atomically (temp file, then rename).
    pub fn save(&self, path: &std::path::Path) -> std::io::Result<()> {
        let text = serde_json::to_string_pretty(self)
            .map_err(std::io::Error::other)?;
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, text)?;
        std::fs::rename(&tmp, path)
    }
}

#[cfg(test)]
mod persistence_tests {
    use super::*;

    #[test]
    fn saved_config_round_trips_and_missing_fields_default() {
        let dir = std::env::temp_dir().join(format!("nexq-rag-cfg-{}", std::process::id()));
        let path = dir.join(RAG_CONFIG_FILE);
        let cfg = RagConfig {
            enabled: true,
            embedding_model: "qwen3-embedding-8b".into(),
            ollama_url: "http://127.0.0.1:8091".into(),
            chunk_size: 256,
            embedding_dimensions: 2048,
            ..RagConfig::default()
        };
        cfg.save(&path).unwrap();
        let back = RagConfig::load_or_default(&path);
        assert!(back.enabled);
        assert_eq!(back.embedding_model, "qwen3-embedding-8b");
        assert_eq!(back.ollama_url, "http://127.0.0.1:8091");
        assert_eq!(back.chunk_size, 256);
        assert_eq!(back.embedding_dimensions, 2048);

        std::fs::write(&path, r#"{"embedding_model":"x"}"#).unwrap();
        let partial = RagConfig::load_or_default(&path);
        assert_eq!(partial.embedding_model, "x");
        assert_eq!(partial.top_k, RagConfig::default().top_k);

        std::fs::write(&path, "not json").unwrap();
        assert_eq!(RagConfig::load_or_default(&path).embedding_model, "nomic-embed-text");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
