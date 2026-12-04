//! The speaker embedding model (3D-Speaker CAM++, ONNX) on our ONNX Runtime.

use std::path::Path;

use ort::session::Session;
use ort::value::Tensor;

use super::fbank::{SpeakerFbank, NUM_MELS};

/// Shortest clip the model gets: 0.4 s (40 frames). Shorter audio has too little
/// to say who is talking.
pub const MIN_SAMPLES: usize = 6_400;
/// Longest clip, 12 s: the model's cost grows with length and a longer clip
/// adds nothing to who is talking.
pub const MAX_SAMPLES: usize = 16_000 * 12;

pub struct SpeakerEmbedder {
    session: Session,
    fbank: SpeakerFbank,
    input_name: String,
    output_name: String,
    dim: usize,
}

impl SpeakerEmbedder {
    /// Loads the model file. One thread: it runs beside the meeting and must
    /// not compete with the speech recognizers for cores.
    pub fn load(path: &Path) -> Result<Self, String> {
        crate::ort_runtime::ensure_loaded()?;
        let session = Session::builder()
            .map_err(|e| format!("Speaker model session builder: {e}"))?
            .with_intra_threads(1)
            .map_err(|e| format!("Speaker model thread config: {e}"))?
            .with_inter_threads(1)
            .map_err(|e| format!("Speaker model thread config: {e}"))?
            .commit_from_file(path)
            .map_err(|e| format!("Failed to load the speaker model {}: {e}", path.display()))?;
        let input_name = session.inputs().first().map(|i| i.name().to_string()).ok_or("The speaker model has no input")?;
        let output_name = session.outputs().first().map(|o| o.name().to_string()).ok_or("The speaker model has no output")?;
        let mut embedder = Self { session, fbank: SpeakerFbank::new(), input_name, output_name, dim: 0 };
        // The width is read from one run: the metadata is not reliable across exports.
        embedder.dim = embedder.embed(&vec![0.01f32; 16_000])?.len();
        if embedder.dim == 0 {
            return Err("The speaker model returned an empty embedding".into());
        }
        Ok(embedder)
    }

    /// Width of an embedding.
    pub fn dim(&self) -> usize {
        self.dim
    }

    /// Embedding of one utterance (16 kHz mono in [-1, 1]), or an error when
    /// it is shorter than [`MIN_SAMPLES`]. Audio past [`MAX_SAMPLES`] is cut.
    pub fn embed(&mut self, audio: &[f32]) -> Result<Vec<f32>, String> {
        if audio.len() < MIN_SAMPLES {
            return Err(format!("{} samples is too short to embed", audio.len()));
        }
        let audio = &audio[..audio.len().min(MAX_SAMPLES)];
        let features = self.fbank.features(audio);
        let frames = features.len() / NUM_MELS;
        if frames == 0 {
            return Err("No feature frames".into());
        }
        let input = Tensor::from_array(([1usize, frames, NUM_MELS], features)).map_err(|e| e.to_string())?;
        let outputs = self
            .session
            .run(ort::inputs![self.input_name.as_str() => input])
            .map_err(|e| format!("Speaker model inference: {e}"))?;
        let (_, values) = outputs[self.output_name.as_str()].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        Ok(values.to_vec())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The model file, when a developer points at one (the file is not in the repo).
    fn model() -> Option<std::path::PathBuf> {
        std::env::var("NEXQ_SPEAKER_MODEL").ok().map(Into::into).filter(|p: &std::path::PathBuf| p.exists())
    }

    #[test]
    fn embeds_a_clip_when_the_model_is_available() {
        let Some(path) = model() else {
            assert!(std::env::var("NEXQ_REQUIRE_SPEAKER_MODEL").is_err(), "NEXQ_SPEAKER_MODEL must name the model file");
            return;
        };
        let mut embedder = SpeakerEmbedder::load(&path).expect("model loads");
        assert!(embedder.dim() >= 128);
        let tone: Vec<f32> = (0..32_000).map(|i| 0.3 * (i as f32 * 0.05).sin()).collect();
        let a = embedder.embed(&tone).unwrap();
        let b = embedder.embed(&tone).unwrap();
        assert_eq!(a.len(), embedder.dim());
        assert!(super::super::cluster::cosine(&a, &b) > 0.999, "deterministic");
        assert!(embedder.embed(&tone[..100]).is_err());
    }
}
