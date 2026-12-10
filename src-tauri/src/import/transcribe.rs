//! Turns decoded audio into lines with whichever provider the user picked.

use std::path::PathBuf;

use tokio::runtime::Handle;

use super::chunking::{speech_spans, speech_windows};
use super::cloud::{self, DeepgramRequest, WhisperRequest};
use super::local::{self, Pacing};
use super::{Check, FileSegment};
use crate::jobs::engine::JobError;
use crate::stt::sherpa_offline::OfflineModelType;
use crate::user_error::UserError;

/// A provider, ready to take a file.
#[derive(Debug)]
pub enum FileProvider {
    /// whisper.cpp on this PC.
    WhisperCpp { model_path: PathBuf },
    /// An ONNX model on this PC through the same engine a live meeting uses (Parakeet, Zipformer).
    Onnx { model_dir: PathBuf },
    /// The offline program of sherpa-onnx (SenseVoice and others).
    SherpaOffline { binary: PathBuf, model: PathBuf, tokens: PathBuf, model_type: OfflineModelType },
    Deepgram(DeepgramRequest),
    /// Groq, OpenAI, or a server of the user's own.
    Whisper(WhisperRequest),
}

impl FileProvider {
    /// The audio leaves this PC.
    pub fn sends_audio_away(&self) -> bool {
        matches!(self, FileProvider::Deepgram(_) | FileProvider::Whisper(_))
    }

    /// The provider tells the speakers apart by itself.
    pub fn tells_speakers_apart(&self) -> bool {
        matches!(self, FileProvider::Deepgram(_))
    }
}

/// The transcript of a file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Transcribed {
    pub lines: Vec<FileSegment>,
    /// The speakers in `lines` come from the provider.
    pub diarized: bool,
}

/// The stretches of speech of `samples`, found with the voice detector (the energy one when Silero does not load).
fn spans_of(samples: &[i16], check: Check<'_>) -> Result<Vec<super::chunking::Span>, JobError> {
    check()?;
    let mut vad = crate::stt::vad::create();
    let flags = speech_windows(samples, vad.as_mut());
    check()?;
    Ok(speech_spans(samples, &flags))
}

/// A whisper.cpp model is loading ahead of a dictation.
static WHISPER_WARMING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// What dictation gets ready while the person is still speaking, so the text comes sooner.
pub enum Warm {
    Nothing,
    /// An HTTP client whose connection to the service is already open.
    Client(reqwest::Client),
    /// The whisper.cpp model, loading on its own thread.
    WhisperCpp(std::thread::JoinHandle<Result<whisper_rs::WhisperContext, JobError>>),
}

impl Warm {
    /// Starts getting `provider` ready: a whisper.cpp model starts loading, a service gets a connection.
    pub fn start(handle: &Handle, provider: &FileProvider) -> Warm {
        match provider {
            FileProvider::WhisperCpp { model_path } => {
                // One load at a time: a load whose take was dropped runs to its end (whisper.cpp can't
                // stop one), and several at once would each hold the whole model.
                if WHISPER_WARMING.swap(true, std::sync::atomic::Ordering::SeqCst) {
                    return Warm::Nothing;
                }
                let path = model_path.clone();
                let load = move || {
                    let ctx = local::whisper_cpp_load(&path);
                    WHISPER_WARMING.store(false, std::sync::atomic::Ordering::SeqCst);
                    ctx
                };
                match std::thread::Builder::new().name("whisper-warm".into()).spawn(load) {
                    Ok(thread) => Warm::WhisperCpp(thread),
                    Err(_) => {
                        WHISPER_WARMING.store(false, std::sync::atomic::Ordering::SeqCst);
                        Warm::Nothing
                    }
                }
            }
            FileProvider::Deepgram(DeepgramRequest { base_url, .. }) | FileProvider::Whisper(WhisperRequest { base_url, .. }) => {
                let client = crate::net::client();
                // Any answer will do: the TLS handshake is what takes time, and the connection stays in the client's pool.
                let (warm, url) = (client.clone(), base_url.clone());
                handle.spawn(async move {
                    let _ = warm.head(url).timeout(std::time::Duration::from_secs(5)).send().await;
                });
                Warm::Client(client)
            }
            _ => Warm::Nothing,
        }
    }

    fn client(self) -> reqwest::Client {
        match self {
            Warm::Client(client) => client,
            _ => crate::net::client(),
        }
    }
}

/// Transcribes `samples` (16 kHz mono). Blocking: it waits on `handle`'s runtime for the
/// network and the engines, so call it from a blocking thread.
pub fn transcribe(
    handle: &Handle,
    provider: &FileProvider,
    samples: &[i16],
    language: &str,
    vocabulary: &[String],
    check: Check<'_>,
    progress: &(dyn Fn(f64) + Sync),
) -> Result<Transcribed, JobError> {
    transcribe_warm(handle, provider, Warm::Nothing, samples, language, vocabulary, check, progress)
}

/// `transcribe`, with what was got ready while the person spoke.
#[allow(clippy::too_many_arguments)]
pub fn transcribe_warm(
    handle: &Handle,
    provider: &FileProvider,
    warm: Warm,
    samples: &[i16],
    language: &str,
    vocabulary: &[String],
    check: Check<'_>,
    progress: &(dyn Fn(f64) + Sync),
) -> Result<Transcribed, JobError> {
    match provider {
        FileProvider::WhisperCpp { model_path } => {
            let prompt = crate::vocabulary::whisper_prompt("", vocabulary);
            check()?;
            let ctx = match warm {
                Warm::WhisperCpp(thread) => thread.join().map_err(|_| JobError::Failed(UserError::because("import.whisperLoadFailed", "the model crashed while loading")))??,
                _ => local::whisper_cpp_load(model_path)?,
            };
            let lines = local::whisper_cpp_with(&ctx, samples, language, &prompt, check, progress)?;
            Ok(Transcribed { lines, diarized: false })
        }
        FileProvider::Onnx { model_dir } => {
            let spans = spans_of(samples, check)?;
            let mut engine = crate::stt::ort_streaming::OrtStreamingSTT::new(model_dir.clone());
            crate::stt::provider::STTProvider::set_language(&mut engine, language);
            let lines = handle.block_on(local::drive_streaming(Box::new(engine), samples, &spans, Pacing::NORMAL, check, progress))?;
            Ok(Transcribed { lines, diarized: false })
        }
        FileProvider::SherpaOffline { binary, model, tokens, model_type } => {
            let spans = spans_of(samples, check)?;
            let lines = local::sherpa_offline(binary, model, tokens, *model_type, language, samples, &spans, check, progress)?;
            Ok(Transcribed { lines, diarized: false })
        }
        FileProvider::Deepgram(request) => {
            let client = warm.client();
            // Ogg Opus, not a WAV: the upload is a tenth of the size and no second copy of the audio is held.
            let opus = crate::audio::encoder::encode_mono_samples_to_opus(samples).map_err(|e| JobError::Failed(UserError::because("import.uploadPrepareFailed", e)))?;
            let lines = handle.block_on(cloud::deepgram(&client, request, opus, check, progress))?;
            Ok(Transcribed { lines, diarized: true })
        }
        FileProvider::Whisper(request) => {
            let client = warm.client();
            let lines = handle.block_on(cloud::whisper(&client, request, samples, cloud::UPLOAD_LIMIT_BYTES, check, progress))?;
            Ok(Transcribed { lines, diarized: false })
        }
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::super::chunking::wav_bytes;
    use super::super::mock_http::{serve, Reply};
    use super::*;

    fn tone(secs: f64) -> Vec<i16> {
        (0..(16_000.0 * secs) as usize).map(|n| ((n as f64 * 0.3).sin() * 5000.0) as i16).collect()
    }

    async fn run(provider: FileProvider, samples: Vec<i16>) -> Result<Transcribed, JobError> {
        let handle = Handle::current();
        tokio::task::spawn_blocking(move || transcribe(&handle, &provider, &samples, "en-US", &[], &|| Ok(()), &|_| {})).await.unwrap()
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn deepgram_is_called_once_and_its_speakers_are_kept() {
        let mock = serve(|_, _| Reply::json(200, r#"{"results":{"utterances":[{"start":0.0,"end":1.0,"transcript":"Hi","speaker":0},{"start":1.0,"end":2.0,"transcript":"Hello","speaker":1}]}}"#)).await;
        let provider = FileProvider::Deepgram(DeepgramRequest { base_url: mock.base.clone(), api_key: "k".into(), model: "nova-3".into(), language: "en-US".into(), keyterms: vec![] });
        assert!(provider.sends_audio_away() && provider.tells_speakers_apart());
        let out = run(provider, tone(2.0)).await.unwrap();
        // The upload is Ogg Opus, far smaller than the WAV of the same audio.
        let sent = mock.request(0);
        assert_eq!(sent.headers.get("content-type").map(String::as_str), Some("audio/ogg"));
        assert_eq!(&sent.body[..4], b"OggS");
        assert!(sent.body.windows(8).any(|w| w == b"OpusHead"));
        assert!(sent.body.len() < wav_bytes(&tone(2.0)).len() / 4, "{} bytes", sent.body.len());
        assert!(out.diarized);
        assert_eq!(out.lines.iter().map(|l| l.speaker).collect::<Vec<_>>(), [Some(1), Some(2)]);
        assert_eq!(mock.count(), 1);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_whisper_service_gives_lines_without_speakers() {
        let mock = serve(|_, _| Reply::json(200, r#"{"text":"x","segments":[{"start":0.5,"end":1.5,"text":" Hi there"}]}"#)).await;
        let provider = FileProvider::Whisper(WhisperRequest {
            service: "OpenAI".into(),
            base_url: format!("{}/v1", mock.base),
            api_key: "k".into(),
            model: "whisper-1".into(),
            language: Some("en".into()),
            prompt: String::new(),
            retry_base: Duration::from_millis(5),
        });
        assert!(provider.sends_audio_away() && !provider.tells_speakers_apart());
        let out = run(provider, tone(3.0)).await.unwrap();
        assert!(!out.diarized);
        assert_eq!(out.lines[0].text, "Hi there");
        assert_eq!(out.lines[0].speaker, None);
    }

    #[test]
    fn local_providers_keep_the_audio_on_this_pc() {
        assert!(!FileProvider::WhisperCpp { model_path: PathBuf::new() }.sends_audio_away());
        assert!(!FileProvider::Onnx { model_dir: PathBuf::new() }.sends_audio_away());
    }
}
