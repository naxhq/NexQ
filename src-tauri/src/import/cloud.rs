//! Speech-to-text for a whole file with the cloud providers.
//!
//! * Deepgram's pre-recorded API takes the file in one request and tells the
//!   speakers apart (`diarize`), with the vocabulary as `keyterm`s.
//! * Groq, OpenAI and any OpenAI-compatible server take Whisper requests under a
//!   size limit: the audio is cut into pieces (`chunking::split_for_upload`), each
//!   piece goes up as a WAV, and `verbose_json` brings back the lines with their
//!   times. Each piece's times are shifted by where the piece starts, so the
//!   whole file keeps one continuous clock.
//!
//! Every request goes through `crate::net`, so the proxy setting applies. The
//! audio leaves this PC: the UI says so before the user picks one of these.

use std::time::Duration;

use serde::Deserialize;

use super::chunking::{rms, split_for_upload, wav_bytes, Span};
use super::{Check, FileSegment};
use crate::stt::speaker_runs::{smoothed_speakers, speaker_runs, words_make_transcript, WordSpeaker};
use crate::jobs::engine::JobError;
use crate::user_error::UserError;

/// The largest piece sent to a Whisper-style API (25 MB is the services' limit).
pub const UPLOAD_LIMIT_BYTES: usize = 20 * 1024 * 1024;
/// A piece quieter than this (RMS of 16-bit samples) is not worth a request.
const SILENT_RMS: f64 = 25.0;
/// Whisper's own "this is not speech" marks.
const NO_SPEECH_PROB: f64 = 0.85;
const LOW_LOGPROB: f64 = -0.8;
/// Longest a line of a diarized transcript runs, in words, before it is cut where the sentence ends.
const MAX_WORDS_PER_LINE: usize = 60;

fn trim_body(body: &str) -> String {
    let body = body.trim();
    let mut out: String = body.chars().take(200).collect();
    if body.chars().count() > 200 {
        out.push_str("...");
    }
    out
}

/// Waits for a request while watching for cancel.
async fn cancellable<T>(future: impl std::future::Future<Output = T>, check: Check<'_>) -> Result<T, JobError> {
    tokio::pin!(future);
    loop {
        tokio::select! {
            out = &mut future => return Ok(out),
            _ = tokio::time::sleep(Duration::from_millis(250)) => check()?,
        }
    }
}

fn http_error(service: &str, status: reqwest::StatusCode, body: &str) -> UserError {
    match status.as_u16() {
        401 | 403 => UserError::new("import.serviceKeyRejected").with("service", service),
        402 => UserError::new("import.serviceNoCredit").with("service", service),
        413 => UserError::new("import.serviceTooLarge").with("service", service),
        429 => UserError::new("import.serviceLimiting").with("service", service),
        code if code >= 500 => UserError::new("import.serviceDown").with("service", service).with("status", code),
        code => {
            let body = trim_body(body);
            if body.is_empty() {
                UserError::new("import.serviceAnswered").with("service", service).with("status", code)
            } else {
                UserError::new("import.serviceAnsweredWith").with("service", service).with("status", code).with("body", body)
            }
        }
    }
}

fn unreachable(service: &str, error: &reqwest::Error) -> UserError {
    if error.is_timeout() {
        UserError::new("import.unreachableTimeout").with("service", service)
    } else if error.is_connect() {
        UserError::new("import.unreachableConnect").with("service", service)
    } else {
        UserError::new("import.unreachableOther").with("service", service)
    }
}

// ---------------------------------------------------------------------------
// Deepgram
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub struct DeepgramRequest {
    /// `https://api.deepgram.com` (a test server in tests).
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    /// "en-US", "fr", or "auto".
    pub language: String,
    /// Names and terms to get right (already limited to what the model takes).
    pub keyterms: Vec<String>,
}

impl DeepgramRequest {
    pub fn url(&self) -> String {
        use crate::stt::deepgram::{deepgram_language_parameter, encode_query_value};
        let mut params = vec![
            format!("model={}", encode_query_value(&self.model)),
            "punctuate=true".to_string(),
            "smart_format=true".to_string(),
            "diarize=true".to_string(),
            "utterances=true".to_string(),
        ];
        if self.language.trim().eq_ignore_ascii_case("auto") && !matches!(self.model.as_str(), "nova-3" | "nova-3-general") {
            params.push("detect_language=true".to_string());
        } else {
            params.push(format!("language={}", encode_query_value(&deepgram_language_parameter(&self.model, &self.language))));
        }
        for term in &self.keyterms {
            params.push(format!("keyterm={}", encode_query_value(term)));
        }
        format!("{}/v1/listen?{}", self.base_url.trim_end_matches('/'), params.join("&"))
    }
}

#[derive(Debug, Deserialize)]
struct DgResponse {
    results: Option<DgResults>,
}

#[derive(Debug, Deserialize)]
struct DgResults {
    #[serde(default)]
    utterances: Vec<DgUtterance>,
    #[serde(default)]
    channels: Vec<DgChannel>,
}

#[derive(Debug, Deserialize)]
struct DgUtterance {
    start: f64,
    end: f64,
    #[serde(default)]
    transcript: String,
    speaker: Option<u32>,
    /// The utterance's words, each with its own speaker.
    #[serde(default)]
    words: Vec<DgWord>,
}

#[derive(Debug, Deserialize)]
struct DgChannel {
    #[serde(default)]
    alternatives: Vec<DgAlternative>,
}

#[derive(Debug, Deserialize)]
struct DgAlternative {
    #[serde(default)]
    words: Vec<DgWord>,
}

#[derive(Debug, Deserialize)]
struct DgWord {
    word: String,
    punctuated_word: Option<String>,
    start: f64,
    end: f64,
    speaker: Option<u32>,
}

fn secs_to_ms(seconds: f64) -> u64 {
    (seconds.max(0.0) * 1000.0).round() as u64
}

/// Lines from a Deepgram pre-recorded response: its utterances, else the words grouped by
/// speaker. Speakers are 1-based here (Deepgram counts from 0).
///
/// An utterance is cut into lines where the word speaker changes: Deepgram's own per-utterance
/// speaker is the dominant one, which mixes in whoever else spoke inside it. A run of one word
/// or under half a second between two runs of the same speaker is a flicker of the labels and is
/// given to that speaker (see `stt::speaker_runs`). An utterance without word speakers, or
/// whose words do not read as its transcript, stays one line with the utterance's speaker.
pub fn parse_deepgram(body: &str) -> Result<Vec<FileSegment>, UserError> {
    let response: DgResponse = serde_json::from_str(body).map_err(|_| UserError::new("import.deepgramNotTranscript"))?;
    let results = response.results.ok_or_else(|| UserError::new("import.deepgramNoResults"))?;
    if !results.utterances.is_empty() {
        return Ok(results.utterances.into_iter().flat_map(utterance_lines).collect());
    }
    let words = results.channels.into_iter().next().and_then(|c| c.alternatives.into_iter().next()).map(|a| a.words).unwrap_or_default();
    Ok(group_words(words))
}

fn word_text(w: &DgWord) -> &str {
    w.punctuated_word.as_deref().unwrap_or(&w.word)
}

fn word_speakers(words: &[DgWord]) -> Vec<WordSpeaker> {
    words.iter().map(|w| WordSpeaker { start: Some(w.start), end: Some(w.end), speaker: w.speaker }).collect()
}

/// One utterance as lines: one per run of a speaker in its words, or the utterance whole.
fn utterance_lines(u: DgUtterance) -> Vec<FileSegment> {
    let transcript = u.transcript.trim();
    if transcript.is_empty() {
        return Vec::new();
    }
    let whole = || vec![FileSegment { start_ms: secs_to_ms(u.start), end_ms: secs_to_ms(u.end), text: transcript.to_string(), speaker: u.speaker.map(|s| s + 1) }];
    let texts: Vec<&str> = u.words.iter().map(word_text).collect();
    if u.words.len() < 2 || !words_make_transcript(&texts, transcript) {
        return whole();
    }
    let runs = speaker_runs(&word_speakers(&u.words));
    if runs.len() < 2 {
        return whole();
    }
    runs.iter()
        .map(|run| FileSegment {
            start_ms: secs_to_ms(u.words[run.lo].start),
            end_ms: secs_to_ms(u.words[run.hi - 1].end),
            text: texts[run.lo..run.hi].join(" "),
            speaker: run.speaker.map(|s| s + 1),
        })
        .collect()
}

/// Words to lines: a line ends when the speaker changes, after a pause of a second or more,
/// or at the end of a sentence once it is long.
fn group_words(words: Vec<DgWord>) -> Vec<FileSegment> {
    let speakers = smoothed_speakers(&word_speakers(&words));
    let mut lines: Vec<FileSegment> = Vec::new();
    let mut count = 0usize;
    for (w, speaker) in words.into_iter().zip(speakers) {
        let text = w.punctuated_word.clone().unwrap_or_else(|| w.word.clone());
        let speaker = speaker.map(|s| s + 1);
        let start_new = match lines.last() {
            None => true,
            Some(last) => {
                last.speaker != speaker
                    || w.start * 1000.0 - last.end_ms as f64 >= 1000.0
                    || (count >= MAX_WORDS_PER_LINE && last.text.ends_with(['.', '?', '!']))
            }
        };
        if start_new {
            lines.push(FileSegment { start_ms: secs_to_ms(w.start), end_ms: secs_to_ms(w.end), text, speaker });
            count = 1;
        } else if let Some(last) = lines.last_mut() {
            last.text.push(' ');
            last.text.push_str(&text);
            last.end_ms = secs_to_ms(w.end);
            count += 1;
        }
    }
    lines
}

/// Sends the whole file to Deepgram and returns its lines with speakers. `opus` is the audio as
/// Ogg Opus (a tenth of the WAV's size: one copy of a long file, not 115 MB an hour).
pub async fn deepgram(client: &reqwest::Client, req: &DeepgramRequest, opus: Vec<u8>, check: Check<'_>, progress: &(dyn Fn(f64) + Sync)) -> Result<Vec<FileSegment>, JobError> {
    check()?;
    progress(0.05);
    // The upload of a long file takes a while: time out on the transfer, not on a fixed clock.
    let timeout = Duration::from_secs(600 + (opus.len() / 4_000) as u64);
    let request = client
        .post(req.url())
        .header("Authorization", format!("Token {}", req.api_key))
        .header("Content-Type", "audio/ogg")
        .timeout(timeout)
        .body(opus)
        .send();
    let response = match cancellable(request, check).await? {
        Ok(r) => r,
        Err(e) => return Err(unreachable("Deepgram", &e).into()),
    };
    let status = response.status();
    let body = cancellable(response.text(), check).await?.map_err(|e| JobError::from(unreachable("Deepgram", &e)))?;
    if !status.is_success() {
        return Err(http_error("Deepgram", status, &body).into());
    }
    progress(1.0);
    parse_deepgram(&body).map_err(JobError::from)
}

// ---------------------------------------------------------------------------
// Whisper-style APIs (Groq, OpenAI, a server of the user's own)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
pub struct WhisperRequest {
    /// How the service is named in messages ("Groq", "OpenAI", "your Whisper server").
    pub service: String,
    /// Up to and including `/v1` (or `/openai/v1`); `/audio/transcriptions` is added.
    pub base_url: String,
    /// May be empty for a server that wants none.
    pub api_key: String,
    pub model: String,
    /// ISO 639-1 ("en"), or None to let the model detect it.
    pub language: Option<String>,
    /// The vocabulary as the model's prompt (may be empty).
    pub prompt: String,
    /// Wait before a retry (doubles each time).
    pub retry_base: Duration,
}

#[derive(Debug, Deserialize)]
struct WhisperResponse {
    text: Option<String>,
    #[serde(default)]
    segments: Vec<WhisperSegment>,
}

#[derive(Debug, Deserialize)]
struct WhisperSegment {
    start: f64,
    end: f64,
    #[serde(default)]
    text: String,
    no_speech_prob: Option<f64>,
    avg_logprob: Option<f64>,
}

/// Lines from one piece's answer, moved to where the piece starts in the file. An answer
/// without segments (a server that only sends `text`) is one line over the whole piece.
pub fn parse_whisper(body: &str, offset_ms: u64, piece_ms: u64) -> Result<Vec<FileSegment>, UserError> {
    // The message has a `{{service}}` that the caller fills in (it knows which service answered).
    let response: WhisperResponse = serde_json::from_str(body).map_err(|_| UserError::new("import.replyNotTranscript"))?;
    if !response.segments.is_empty() {
        return Ok(response
            .segments
            .into_iter()
            .filter(|s| !s.text.trim().is_empty())
            .filter(|s| !(s.no_speech_prob.unwrap_or(0.0) > NO_SPEECH_PROB && s.avg_logprob.unwrap_or(0.0) < LOW_LOGPROB))
            .map(|s| FileSegment {
                start_ms: offset_ms + secs_to_ms(s.start).min(piece_ms),
                end_ms: offset_ms + secs_to_ms(s.end).min(piece_ms),
                text: s.text.trim().to_string(),
                speaker: None,
            })
            .collect());
    }
    let text = response.text.ok_or_else(|| UserError::new("import.replyNoText"))?;
    let text = text.trim();
    if text.is_empty() {
        return Ok(Vec::new());
    }
    Ok(vec![FileSegment { start_ms: offset_ms, end_ms: offset_ms + piece_ms, text: text.to_string(), speaker: None }])
}

fn transcriptions_url(base: &str) -> String {
    format!("{}/audio/transcriptions", base.trim_end_matches('/'))
}

fn whisper_form(req: &WhisperRequest, wav: Vec<u8>, format: &str) -> reqwest::multipart::Form {
    let part = reqwest::multipart::Part::bytes(wav).file_name("audio.wav").mime_str("audio/wav").unwrap_or_else(|_| reqwest::multipart::Part::bytes(Vec::new()));
    let mut form = reqwest::multipart::Form::new().text("model", req.model.clone()).text("response_format", format.to_string()).text("temperature", "0").part("file", part);
    if format == "verbose_json" {
        form = form.text("timestamp_granularities[]", "segment");
    }
    if let Some(language) = &req.language {
        form = form.text("language", language.clone());
    }
    if !req.prompt.trim().is_empty() {
        form = form.text("prompt", req.prompt.clone());
    }
    form
}

/// One piece, with retries for the answers that pass (rate limits, a server hiccup).
async fn send_piece(client: &reqwest::Client, req: &WhisperRequest, wav: &[u8], format: &mut &'static str, check: Check<'_>) -> Result<String, JobError> {
    let mut delay = req.retry_base;
    for attempt in 0..4 {
        check()?;
        let mut builder = client.post(transcriptions_url(&req.base_url)).timeout(Duration::from_secs(600)).multipart(whisper_form(req, wav.to_vec(), format));
        if !req.api_key.is_empty() {
            builder = builder.header("Authorization", format!("Bearer {}", req.api_key));
        }
        let outcome = cancellable(builder.send(), check).await?;
        let retry_reason = match outcome {
            Ok(response) => {
                let status = response.status();
                let wait = response.headers().get("retry-after").and_then(|v| v.to_str().ok()).and_then(|v| v.parse::<f64>().ok());
                let body = cancellable(response.text(), check).await?.unwrap_or_default();
                if status.is_success() {
                    return Ok(body);
                }
                // A model that answers only `json` (gpt-4o-transcribe) refuses verbose_json: ask again for json.
                if status.as_u16() == 400 && *format == "verbose_json" && (body.contains("verbose_json") || body.contains("response_format")) {
                    *format = "json";
                    continue;
                }
                if status.as_u16() == 429 || status.as_u16() >= 500 {
                    if let Some(wait) = wait {
                        delay = Duration::from_secs_f64(wait.clamp(0.0, 30.0)).max(delay);
                    }
                    http_error(&req.service, status, &body)
                } else {
                    return Err(http_error(&req.service, status, &body).into());
                }
            }
            Err(e) => unreachable(&req.service, &e),
        };
        if attempt == 3 {
            return Err(retry_reason.into());
        }
        cancellable(tokio::time::sleep(delay), check).await?;
        delay *= 2;
    }
    Err(UserError::new("import.serviceNoAnswer").with("service", req.service.as_str()).into())
}

/// Transcribes the whole audio piece by piece. `progress` gets 0.0 to 1.0 as pieces finish.
pub async fn whisper(
    client: &reqwest::Client,
    req: &WhisperRequest,
    samples: &[i16],
    max_piece_bytes: usize,
    check: Check<'_>,
    progress: &(dyn Fn(f64) + Sync),
) -> Result<Vec<FileSegment>, JobError> {
    let pieces: Vec<Span> = split_for_upload(samples, max_piece_bytes);
    let mut lines: Vec<FileSegment> = Vec::new();
    let mut format: &'static str = "verbose_json";
    for (i, piece) in pieces.iter().enumerate() {
        check()?;
        progress(i as f64 / pieces.len() as f64);
        let audio = &samples[piece.start..piece.end];
        if rms(audio) < SILENT_RMS {
            continue;
        }
        let body = send_piece(client, req, &wav_bytes(audio), &mut format, check).await?;
        let mut found = parse_whisper(&body, piece.start_ms(), piece.end_ms() - piece.start_ms()).map_err(|e| e.with("service", req.service.as_str()))?;
        lines.append(&mut found);
    }
    progress(1.0);
    Ok(lines)
}

#[cfg(test)]
#[path = "cloud_tests.rs"]
mod tests;
