// OpenAI Live STT: gpt-live-transcribe over the Realtime WebSocket
//
// Connects to wss://api.openai.com/v1/realtime?intent=transcription and sends
// 24 kHz mono PCM. Text comes back while people talk (`delta` events, shown as
// interim results) and once more when a line is finished (`completed`, the
// final result).
//
// The model doesn't detect turns, so NexQ does: the voice detector finds where
// speech starts and stops, only speech is sent, and a pause ends the line with
// a commit. OpenAI may finish lines out of order, so they are put back in the
// order they were spoken.
//
// One background task per party owns the voice detector, the connection and
// the lines in progress. The audio loop only drops audio in its queue.
//
// - The API key (the one Whisper API uses for OpenAI) goes in the Authorization
//   header, never in the URL or a log. OpenAI's own error text can quote part
//   of a refused key, so only its error code is shown
// - Every line keeps its audio until its text is final. After a lost connection
//   the unfinished lines are sent again, so a short outage loses nothing. A line
//   that fails or gets no answer is sent once more before it ends as it is
// - Reconnects in the background (1, 2, 4, 8, then every 15 s)
// - Muting finishes the open line and closes the connection
// - Status events on `stt_connection_status`, like Cartesia

use async_trait::async_trait;
use base64::Engine as _;
use futures::stream::{SplitSink, SplitStream};
use futures::{SinkExt, StreamExt};
use serde::Deserialize;
use std::collections::VecDeque;
use std::time::{Duration, Instant};
use tokio::sync::{mpsc, oneshot, watch};
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::{Error as WsError, Message};

use crate::audio::resampler::StreamResampler;
use crate::audio::AudioChunk;
use crate::net::ws::WsStream as Socket;
use crate::stt::deepgram::{epoch_now_ms, reconnect_backoff, ConnectionStatusEvent};
use crate::stt::provider::{reported_language, STTProvider, STTProviderType, TranscriptResult};
use crate::stt::vad::{self, Vad};
use crate::user_error::UserError;

/// The provider's id in settings and events.
pub const ID: &str = "openai_live";

/// The name shown in messages.
const NAME: &str = "OpenAI";

/// OpenAI's live transcription model.
const MODEL: &str = "gpt-live-transcribe";

/// Realtime endpoint for a transcription session. The model goes in the session settings.
const DEFAULT_WS_URL: &str = "wss://api.openai.com/v1/realtime?intent=transcription";

/// How much audio the model hears before it writes (minimal, low, medium, high, xhigh).
const DELAY: &str = "low";

/// Sample rate of the captured audio.
const CAPTURE_RATE: usize = vad::SAMPLE_RATE;

/// Sample rate OpenAI takes (`audio/pcm`).
const SEND_RATE: usize = 24_000;

/// How long a connection attempt (handshake and session settings) may take.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

/// How long one message may take to send before the connection counts as lost.
const SEND_TIMEOUT: Duration = Duration::from_secs(5);

/// How long OpenAI may take to finish a line after its commit (normally under 1 s).
const LINE_TIMEOUT: Duration = Duration::from_secs(10);

/// How long the task waits for the last lines when the stream stops.
const LAST_LINES_WAIT: Duration = Duration::from_secs(4);

/// How long stop_stream waits for the task: the time above and a margin.
const STOP_WAIT: Duration = Duration::from_secs(5);

/// When the stream stops, a task still stuck in a slow send is cut off after this long, so
/// the text it has comes out before [`STOP_WAIT`] ends.
const CUT_OFF: Duration = Duration::from_millis(4500);

/// A ping this often shows a dead connection even when nobody talks.
const PING_INTERVAL: Duration = Duration::from_secs(15);

/// Nothing received for this long (not even a pong): the connection is dead.
const SILENT_SERVER: Duration = Duration::from_secs(40);

/// A connection that lasted this long was a good one, so the next reconnect starts at once.
const GOOD_CONNECTION: Duration = Duration::from_secs(30);

/// How often the task looks at its timers.
const TICK: Duration = Duration::from_millis(100);

/// Audio chunks queued for the task (capture sends one per ~10 ms, so about 20 s).
const AUDIO_QUEUE_CHUNKS: usize = 2048;

/// With no audio for this long inside a line, silence is filled in: idle
/// system loopback sends no audio at all, and the line still has to end.
const GAP_BEFORE_SILENCE: Duration = Duration::from_millis(150);

/// Speech this long starts a line (3 windows, about 100 ms), so a click doesn't.
const START_WINDOWS: usize = 3;

/// Audio sent from before the start was noticed (400 ms), so the first word is whole.
const PRE_ROLL_SAMPLES: usize = CAPTURE_RATE * 4 / 10;

/// A pause this long ends a line (600 ms).
const PAUSE_SAMPLES: usize = CAPTURE_RATE * 6 / 10;

/// After this much speech (15 s), a shorter pause is enough (250 ms).
const LONG_LINE_SAMPLES: usize = CAPTURE_RATE * 15;
const SHORT_PAUSE_SAMPLES: usize = CAPTURE_RATE / 4;

/// A line never gets longer than this (30 s).
const MAX_LINE_SAMPLES: usize = CAPTURE_RATE * 30;

/// Live audio goes out in frames of at least 100 ms, and a backlog in frames of at most 1 s.
const MIN_FRAME_SAMPLES: usize = SEND_RATE / 10;
const MAX_FRAME_SAMPLES: usize = SEND_RATE;

/// Most audio kept for lines without a final text (60 s). Past it, the oldest
/// line ends with the text it has.
const MAX_HELD_SAMPLES: usize = SEND_RATE * 60;

// ------------------------------------------------------------------- errors

#[derive(Debug)]
enum ConnectError {
    /// Trying again won't help: the key, the account or the session settings were refused.
    Fatal(UserError),
    /// Anything else, as the reason of "Couldn't connect to OpenAI".
    Other(String),
}

impl From<ConnectError> for UserError {
    fn from(error: ConnectError) -> Self {
        match error {
            ConnectError::Fatal(error) => error,
            ConnectError::Other(reason) => connect_failed(reason),
        }
    }
}

/// "Couldn't connect to OpenAI: <reason>".
fn connect_failed(reason: impl std::fmt::Display) -> UserError {
    UserError::because("stt.connectFailed", reason).with("provider", NAME)
}

fn key_missing() -> UserError {
    UserError::new("stt.keyMissing").with("provider", NAME)
}

fn key_rejected() -> UserError {
    UserError::new("stt.keyRejected").with("provider", NAME)
}

/// OpenAI's error object. Its `message` is left out on purpose: it can quote part of the key.
#[derive(Debug, Default, Deserialize)]
struct ApiError {
    #[serde(rename = "type", default)]
    kind: Option<String>,
    #[serde(default)]
    code: Option<String>,
    #[serde(default)]
    param: Option<String>,
}

impl ApiError {
    /// What can be shown and logged: the code (or type) and the setting it is about.
    fn label(&self) -> String {
        let code = self.code.as_deref().or(self.kind.as_deref()).unwrap_or("unknown error");
        match self.param.as_deref() {
            Some(param) => format!("{code} ({param})"),
            None => code.to_string(),
        }
    }

    /// The message for an error that a new connection can't fix.
    fn fatal(&self) -> Option<UserError> {
        let is = |name: &str| self.code.as_deref() == Some(name) || self.kind.as_deref() == Some(name);
        if is("invalid_api_key") || is("authentication_error") {
            Some(key_rejected())
        } else if is("insufficient_quota") || is("billing_hard_limit_reached") {
            Some(UserError::new("stt.openaiNoCredit"))
        } else if is("model_not_found") {
            Some(connect_failed(self.label()))
        } else {
            None
        }
    }
}

// ----------------------------------------------------------------- protocol

/// The messages from OpenAI that matter here.
#[derive(Debug, Deserialize)]
#[serde(tag = "type")]
enum ServerEvent {
    #[serde(rename = "session.created")]
    SessionCreated,
    #[serde(rename = "session.updated")]
    SessionUpdated,
    #[serde(rename = "input_audio_buffer.committed")]
    Committed { item_id: String },
    #[serde(rename = "conversation.item.input_audio_transcription.delta")]
    Delta {
        item_id: String,
        #[serde(default)]
        delta: String,
    },
    #[serde(rename = "conversation.item.input_audio_transcription.completed")]
    Completed {
        item_id: String,
        #[serde(default)]
        transcript: String,
    },
    #[serde(rename = "conversation.item.input_audio_transcription.failed")]
    Failed {
        item_id: String,
        #[serde(default)]
        error: ApiError,
    },
    #[serde(rename = "error")]
    Error {
        #[serde(default)]
        error: ApiError,
    },
    #[serde(other)]
    Other,
}

impl ServerEvent {
    fn parse(text: &str) -> Option<Self> {
        serde_json::from_str(text).ok()
    }
}

/// The language code OpenAI takes: "pt-BR" becomes "pt", Chinese keeps its
/// region. `None` for Auto-detect.
fn language_code(language: &str) -> Option<String> {
    let code = reported_language(language)?.replace('_', "-").to_lowercase();
    if matches!(code.as_str(), "zh-cn" | "zh-tw" | "zh-hk") {
        return Some(code);
    }
    code.split('-').next().filter(|base| !base.is_empty()).map(str::to_string)
}

/// The `session.update` message.
fn session_update(language: &str, keywords: &[String]) -> String {
    let mut transcription = serde_json::json!({ "model": MODEL, "delay": DELAY });
    if let Some(code) = language_code(language) {
        transcription["languages"] = serde_json::json!([code]);
    }
    if !keywords.is_empty() {
        transcription["keywords"] = serde_json::json!(keywords);
    }
    serde_json::json!({
        "type": "session.update",
        "session": {
            "type": "transcription",
            "audio": { "input": {
                "format": { "type": "audio/pcm", "rate": SEND_RATE },
                "transcription": transcription,
                "turn_detection": null,
            } },
        },
    })
    .to_string()
}

/// The message that carries `samples` (base64 of 16-bit little-endian PCM).
fn append_message(samples: &[i16]) -> String {
    let bytes: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
    let audio = base64::engine::general_purpose::STANDARD.encode(bytes);
    serde_json::json!({ "type": "input_audio_buffer.append", "audio": audio }).to_string()
}

fn commit_message() -> String {
    serde_json::json!({ "type": "input_audio_buffer.commit" }).to_string()
}

/// What a connection needs, so it can be opened again in the background.
#[derive(Clone)]
struct Endpoint {
    url: String,
    api_key: String,
    session_update: String,
}

impl Endpoint {
    /// Open the socket and apply the session settings. No audio is sent, so it costs nothing.
    async fn connect(&self) -> Result<Socket, ConnectError> {
        match tokio::time::timeout(CONNECT_TIMEOUT, self.open_session()).await {
            Ok(result) => result,
            Err(_) => Err(ConnectError::Other("no answer within 10 s".to_string())),
        }
    }

    async fn open_session(&self) -> Result<Socket, ConnectError> {
        let mut request = self
            .url
            .as_str()
            .into_client_request()
            .map_err(|e| ConnectError::Other(format!("invalid URL: {}", e)))?;
        let mut key =
            HeaderValue::from_str(&format!("Bearer {}", self.api_key)).map_err(|_| ConnectError::Fatal(key_rejected()))?;
        key.set_sensitive(true);
        request.headers_mut().insert("Authorization", key);

        let mut socket = match crate::net::ws::connect(request).await {
            Ok((socket, _response)) => socket,
            Err(WsError::Http(response)) => {
                let code = response.status().as_u16();
                return Err(match code {
                    401 | 403 => ConnectError::Fatal(key_rejected()),
                    _ => ConnectError::Other(format!("refused the connection (HTTP {})", code)),
                });
            }
            Err(e) => return Err(ConnectError::Other(e.to_string())),
        };

        while let Some(message) = socket.next().await {
            let text = match message {
                Ok(Message::Text(text)) => text,
                Ok(Message::Close(_)) => break,
                Ok(_) => continue,
                Err(e) => return Err(ConnectError::Other(e.to_string())),
            };
            match ServerEvent::parse(&text) {
                Some(ServerEvent::SessionCreated) => socket
                    .send(Message::Text(self.session_update.clone().into()))
                    .await
                    .map_err(|e| ConnectError::Other(e.to_string()))?,
                Some(ServerEvent::SessionUpdated) => return Ok(socket),
                Some(ServerEvent::Error { error }) => {
                    // A refused setting is refused every time.
                    let refused_setting = error.kind.as_deref() == Some("invalid_request_error");
                    return Err(match error.fatal() {
                        Some(fatal) => ConnectError::Fatal(fatal),
                        None if refused_setting => ConnectError::Fatal(connect_failed(error.label())),
                        None => ConnectError::Other(error.label()),
                    });
                }
                _ => {}
            }
        }
        Err(ConnectError::Other("it closed the connection".to_string()))
    }
}

// ---------------------------------------------------------------- segmenter

#[derive(Debug, PartialEq)]
enum Segment {
    /// Speech started: the audio so far, with a little from before.
    Start(Vec<i16>),
    Audio(Vec<i16>),
    /// The line ended; the length of its speech.
    End { speech_ms: u64 },
}

struct OpenLine {
    samples: usize,
    /// Samples up to the end of the last window with speech.
    speech_end: usize,
}

/// Splits captured audio into lines at the pauses.
struct Segmenter {
    vad: Box<dyn Vad>,
    carry: Vec<i16>,
    /// The latest audio before a line, at most [`PRE_ROLL_SAMPLES`].
    pre_roll: VecDeque<i16>,
    speech_windows: usize,
    line: Option<OpenLine>,
}

impl Segmenter {
    fn new(vad: Box<dyn Vad>) -> Self {
        Self { vad, carry: Vec::new(), pre_roll: VecDeque::new(), speech_windows: 0, line: None }
    }

    fn push(&mut self, samples: &[i16]) -> Vec<Segment> {
        let mut out = Vec::new();
        self.carry.extend_from_slice(samples);
        let whole = self.carry.len() / vad::WINDOW * vad::WINDOW;
        let audio: Vec<i16> = self.carry.drain(..whole).collect();
        for window in audio.as_chunks::<{ vad::WINDOW }>().0 {
            self.push_window(window, &mut out);
        }
        out
    }

    fn push_window(&mut self, window: &[i16], out: &mut Vec<Segment>) {
        let float: Vec<f32> = window.iter().map(|&s| s as f32 / 32768.0).collect();
        let speech = self.vad.push_window(&float);
        let Some(line) = self.line.as_mut() else {
            self.pre_roll.extend(window);
            let excess = self.pre_roll.len().saturating_sub(PRE_ROLL_SAMPLES);
            self.pre_roll.drain(..excess);
            self.speech_windows = if speech { self.speech_windows + 1 } else { 0 };
            if self.speech_windows >= START_WINDOWS {
                self.line = Some(OpenLine {
                    samples: START_WINDOWS * vad::WINDOW,
                    speech_end: START_WINDOWS * vad::WINDOW,
                });
                out.push(Segment::Start(self.pre_roll.drain(..).collect()));
            }
            return;
        };
        line.samples += window.len();
        if speech {
            line.speech_end = line.samples;
        }
        let pause = if line.samples > LONG_LINE_SAMPLES { SHORT_PAUSE_SAMPLES } else { PAUSE_SAMPLES };
        let ended = line.samples - line.speech_end >= pause || line.samples >= MAX_LINE_SAMPLES;
        out.push(Segment::Audio(window.to_vec()));
        if ended {
            out.extend(self.finish());
        }
    }

    /// End the open line now (mute, stop, or a pause).
    fn finish(&mut self) -> Option<Segment> {
        self.speech_windows = 0;
        self.pre_roll.clear();
        let line = self.line.take()?;
        Some(Segment::End { speech_ms: (line.speech_end * 1000 / CAPTURE_RATE) as u64 })
    }

    /// Muted: nothing heard before may end up in a later line.
    fn reset(&mut self) {
        self.carry.clear();
        self.pre_roll.clear();
        self.speech_windows = 0;
        self.vad.reset();
    }
}

// -------------------------------------------------------------------- lines

/// One line from its first word until its text is final.
struct Line {
    start_ms: u64,
    speech_ms: u64,
    /// The whole line at [`SEND_RATE`], kept so it can be sent again.
    audio: Vec<i16>,
    resampler: StreamResampler,
    /// Speech has ended, so no more audio follows.
    closed: bool,
    /// Samples sent on this connection.
    sent: usize,
    /// When the commit was sent on this connection.
    committed_at: Option<Instant>,
    /// OpenAI's id for the line on this connection.
    item_id: Option<String>,
    text: String,
    /// `text` is from a connection that was lost; the next delta starts over.
    stale: bool,
    /// It failed or got no answer once, and was sent again.
    retried: bool,
    done: bool,
}

/// The lines without a final text, in the order they were spoken.
struct Lines {
    party: String,
    language: Option<String>,
    queue: VecDeque<Line>,
    /// The first line's text is on screen as an interim.
    interim_shown: bool,
    /// Lines dropped after they were sent on this connection: OpenAI still answers for them.
    /// `None` until it names the line.
    dropped: Vec<Option<String>>,
    /// When the first line became the first one, or last got text.
    first_moved: Instant,
}

impl Lines {
    fn new(party: &str, language: &str) -> Self {
        Self { party: party.to_string(), language: reported_language(language), queue: VecDeque::new(), interim_shown: false, dropped: Vec::new(), first_moved: Instant::now() }
    }

    fn apply(&mut self, segment: Segment, now_ms: u64) {
        match segment {
            Segment::Start(audio) => {
                let heard_ms = (START_WINDOWS * vad::WINDOW * 1000 / CAPTURE_RATE) as u64;
                self.queue.push_back(Line {
                    start_ms: now_ms.saturating_sub(heard_ms),
                    speech_ms: 0,
                    audio: Vec::new(),
                    resampler: StreamResampler::new(CAPTURE_RATE as u32, SEND_RATE as u32, 1),
                    closed: false,
                    sent: 0,
                    committed_at: None,
                    item_id: None,
                    text: String::new(),
                    stale: false,
                    retried: false,
                    done: false,
                });
                self.add_audio(&audio);
            }
            Segment::Audio(audio) => self.add_audio(&audio),
            Segment::End { speech_ms } => {
                if let Some(line) = self.queue.back_mut() {
                    line.speech_ms = speech_ms;
                    line.closed = true;
                }
            }
        }
    }

    fn add_audio(&mut self, samples: &[i16]) {
        if let Some(line) = self.queue.back_mut().filter(|line| !line.closed) {
            let resampled = line.resampler.process(samples);
            line.audio.extend(resampled);
        }
    }

    /// The line `item_id` stands for. OpenAI takes the audio in order, so an id
    /// seen for the first time belongs to the first line sent that has none. An
    /// id of a dropped line is nobody's.
    fn line(&mut self, item_id: &str) -> Option<&mut Line> {
        if self.dropped.iter().any(|id| id.as_deref() == Some(item_id)) {
            return None;
        }
        let known = self.queue.iter().position(|l| l.item_id.as_deref() == Some(item_id));
        if known.is_none() {
            // Dropped lines are older than the ones in the queue, so they are named first.
            if let Some(id) = self.dropped.iter_mut().find(|id| id.is_none()) {
                *id = Some(item_id.to_string());
                return None;
            }
        }
        let index = known.or_else(|| self.queue.iter().position(|l| l.item_id.is_none() && l.sent > 0 && !l.done))?;
        let line = &mut self.queue[index];
        line.item_id = Some(item_id.to_string());
        Some(line)
    }

    /// More text for a line; the interim to show when it is the first one.
    fn on_delta(&mut self, item_id: &str, delta: &str) -> Option<TranscriptResult> {
        let line = self.line(item_id)?;
        if std::mem::take(&mut line.stale) {
            line.text.clear();
        }
        line.text.push_str(delta);
        let is_first = self.queue.front().is_some_and(|l| l.item_id.as_deref() == Some(item_id));
        if !is_first {
            return None;
        }
        self.first_moved = Instant::now();
        self.interim()
    }

    /// OpenAI failed a line: true when it should be sent again, which happens once.
    fn retry(&mut self, item_id: &str) -> bool {
        self.line(item_id).is_some_and(|line| !std::mem::replace(&mut line.retried, true))
    }

    /// A line is finished, with its final text or (when OpenAI gave up on it) what it has.
    fn on_done(&mut self, item_id: &str, transcript: Option<String>) {
        if let Some(line) = self.line(item_id) {
            if let Some(transcript) = transcript {
                line.text = transcript;
            }
            line.done = true;
        }
    }

    fn interim(&mut self) -> Option<TranscriptResult> {
        let line = self.queue.front()?;
        let text = line.text.trim();
        if text.is_empty() {
            return None;
        }
        let result = self.result(line, text, false);
        self.interim_shown = true;
        Some(result)
    }

    fn result(&self, line: &Line, text: &str, is_final: bool) -> TranscriptResult {
        TranscriptResult {
            text: text.to_string(),
            is_final,
            // OpenAI reports no confidence for this model.
            confidence: 1.0,
            timestamp_ms: line.start_ms,
            speaker: Some(self.party.clone()),
            language: self.language.clone(),
            segment_id: None,
            duration_ms: is_final.then_some(line.speech_ms).filter(|ms| *ms > 0),
            speaker_tag: None,
            turn: None,
        }
    }

    /// Take the first line out as a final. A line without text only clears its interim.
    fn finish_first(&mut self, out: &mut Vec<TranscriptResult>) {
        let Some(line) = self.queue.pop_front() else { return };
        self.first_moved = Instant::now();
        let shown = std::mem::take(&mut self.interim_shown);
        let text = line.text.trim();
        if !text.is_empty() {
            out.push(self.result(&line, text, true));
        } else if shown {
            out.push(TranscriptResult::clear_interim());
        }
    }

    /// The finished lines at the front, then the interim of the line after them.
    fn take_finished(&mut self) -> Vec<TranscriptResult> {
        let mut out = Vec::new();
        while self.queue.front().is_some_and(|l| l.done) {
            self.finish_first(&mut out);
        }
        // Too much audio waiting (a long outage): the oldest lines end as they are.
        while self.queue.front().is_some_and(|l| l.closed) && self.held_samples() > MAX_HELD_SAMPLES {
            log::warn!("OpenAiLiveSTT: over 60 s of audio waiting ({}); a line ended without its full text", self.party);
            if let Some(line) = self.queue.front().filter(|l| l.committed_at.is_some()) {
                self.dropped.push(line.item_id.clone());
            }
            self.finish_first(&mut out);
        }
        if !out.is_empty() {
            out.extend(self.interim());
        }
        out
    }

    /// Every line left, with the text it has.
    fn take_all(&mut self) -> Vec<TranscriptResult> {
        let mut out = Vec::new();
        while !self.queue.is_empty() {
            self.finish_first(&mut out);
        }
        out
    }

    fn held_samples(&self) -> usize {
        self.queue.iter().filter(|l| !l.done).map(|l| l.audio.len()).sum()
    }

    /// The connection is gone: the unfinished lines have to be sent again.
    fn send_again(&mut self) {
        self.dropped.clear();
        for line in self.queue.iter_mut().filter(|l| !l.done) {
            line.sent = 0;
            line.committed_at = None;
            line.item_id = None;
            line.stale = true;
        }
    }

    /// The next message to send, if a frame or a commit is ready.
    fn next_message(&mut self) -> Option<String> {
        let line = self.queue.iter_mut().find(|l| !l.done && l.committed_at.is_none())?;
        let waiting = line.audio.len() - line.sent;
        if waiting >= MIN_FRAME_SAMPLES || (line.closed && waiting > 0) {
            let end = line.sent + waiting.min(MAX_FRAME_SAMPLES);
            let message = append_message(&line.audio[line.sent..end]);
            line.sent = end;
            return Some(message);
        }
        if line.closed {
            line.committed_at = Some(Instant::now());
            return Some(commit_message());
        }
        None
    }

    /// OpenAI doesn't finish the first line. After an outage many lines are sent at once,
    /// so the time counts from when it became the first one.
    fn first_is_stuck(&self) -> bool {
        self.queue.front().and_then(|l| l.committed_at).is_some_and(|at| at.max(self.first_moved).elapsed() > LINE_TIMEOUT)
    }
}

// --------------------------------------------------------------------- task

struct Connection {
    write: SplitSink<Socket, Message>,
    read: SplitStream<Socket>,
    since: Instant,
    last_received: Instant,
    last_ping: Instant,
    /// A line was finished on it.
    useful: bool,
}

impl Connection {
    fn new(socket: Socket) -> Self {
        let (write, read) = socket.split();
        let now = Instant::now();
        Self { write, read, since: now, last_received: now, last_ping: now, useful: false }
    }

    async fn send(&mut self, message: Message) -> Result<(), String> {
        match tokio::time::timeout(SEND_TIMEOUT, self.write.send(message)).await {
            Ok(result) => result.map_err(|e| e.to_string()),
            Err(_) => Err("sending took over 5 s".to_string()),
        }
    }
}

/// Emits `stt_connection_status` for one party.
#[derive(Clone)]
struct Status {
    app_handle: Option<tauri::AppHandle>,
    party: String,
}

impl Status {
    fn emit(&self, status: &str, message: Option<String>) {
        self.send(ConnectionStatusEvent::new(ID, &self.party, status, message));
    }

    fn error(&self, error: &UserError) {
        self.send(ConnectionStatusEvent::with_error(ID, &self.party, "error", error));
    }

    fn muted(&self) {
        self.emit("paused", Some("Muted: not streaming to OpenAI".to_string()));
    }

    fn send(&self, event: ConnectionStatusEvent) {
        if let Some(ref handle) = self.app_handle {
            if let Err(e) = tauri::Emitter::emit(handle, "stt_connection_status", &event) {
                log::warn!("OpenAiLiveSTT: Failed to emit status event: {}", e);
            }
        }
    }
}

enum Wake {
    Audio(Option<Vec<i16>>),
    Mute,
    Server(Option<Result<Message, WsError>>),
    Connected(Box<Result<Socket, ConnectError>>),
    Tick,
}

/// The background task of one party.
struct Task {
    endpoint: Endpoint,
    status: Status,
    audio_rx: mpsc::Receiver<Vec<i16>>,
    muted_rx: watch::Receiver<bool>,
    result_tx: mpsc::Sender<TranscriptResult>,
    segmenter: Segmenter,
    lines: Lines,
    connection: Option<Connection>,
    connecting: Option<JoinHandle<Result<Socket, ConnectError>>>,
    /// Failed attempts in a row.
    failures: u32,
    next_attempt: Instant,
    muted: bool,
    last_audio: Instant,
    /// Set when the stream stops: the last lines have until then.
    stop_at: Option<Instant>,
}

async fn next_message(connection: &mut Option<Connection>) -> Option<Result<Message, WsError>> {
    match connection {
        Some(connection) => connection.read.next().await,
        None => std::future::pending().await,
    }
}

async fn next_connection(connecting: &mut Option<JoinHandle<Result<Socket, ConnectError>>>) -> Result<Socket, ConnectError> {
    match connecting {
        Some(task) => task.await.unwrap_or_else(|e| Err(ConnectError::Other(e.to_string()))),
        None => std::future::pending().await,
    }
}

impl Task {
    /// `stopping` ends when the stream stops.
    async fn run(mut self, stopping: oneshot::Receiver<()>) {
        let cut_off = async {
            let _ = stopping.await;
            tokio::time::sleep(CUT_OFF).await;
        };
        tokio::select! {
            _ = self.work() => {}
            _ = cut_off => {
                log::warn!("OpenAiLiveSTT: the connection was too slow to finish the last lines ({})", self.status.party);
                for result in self.lines.take_all() {
                    if self.result_tx.send(result).await.is_err() {
                        break;
                    }
                }
            }
        }
        self.close().await;
        log::info!("OpenAiLiveSTT: task finished ({})", self.status.party);
    }

    async fn work(&mut self) {
        let mut tick = tokio::time::interval(TICK);
        tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            let live = self.stop_at.is_none();
            // Audio comes first, so a pause is only filled in when none is waiting.
            let wake = tokio::select! {
                biased;
                audio = self.audio_rx.recv(), if live => Wake::Audio(audio),
                _ = self.muted_rx.changed(), if live => Wake::Mute,
                message = next_message(&mut self.connection) => Wake::Server(message),
                result = next_connection(&mut self.connecting) => Wake::Connected(Box::new(result)),
                _ = tick.tick() => Wake::Tick,
            };
            let outcome = match wake {
                Wake::Audio(Some(samples)) => {
                    self.last_audio = Instant::now();
                    self.hear(&samples);
                    Ok(())
                }
                Wake::Audio(None) => {
                    self.end_line();
                    self.stop_at = Some(Instant::now() + LAST_LINES_WAIT);
                    Ok(())
                }
                Wake::Mute => {
                    self.on_mute();
                    Ok(())
                }
                Wake::Server(message) => self.on_message(message).await,
                Wake::Connected(result) => {
                    self.connecting = None;
                    self.on_connected(*result)
                }
                Wake::Tick => {
                    self.on_tick().await;
                    Ok(())
                }
            };
            self.send_ready().await;
            let mut results = self.lines.take_finished();
            if let Err(ref error) = outcome {
                log::warn!("OpenAiLiveSTT: {} ({}); not reconnecting", error.message, self.status.party);
                self.status.error(error);
            }
            let stopped = self.stop_at.is_some_and(|at| self.lines.queue.is_empty() || Instant::now() >= at);
            let finished = outcome.is_err() || stopped;
            if finished {
                results.extend(self.lines.take_all());
            }
            for result in results {
                if self.result_tx.send(result).await.is_err() {
                    return;
                }
            }
            if finished {
                return;
            }
        }
    }

    fn hear(&mut self, samples: &[i16]) {
        if self.muted {
            return;
        }
        for segment in self.segmenter.push(samples) {
            self.lines.apply(segment, epoch_now_ms());
        }
    }

    fn end_line(&mut self) {
        if let Some(end) = self.segmenter.finish() {
            self.lines.apply(end, epoch_now_ms());
        }
    }

    fn on_mute(&mut self) {
        let muted = *self.muted_rx.borrow_and_update();
        if muted == self.muted {
            return;
        }
        self.muted = muted;
        if muted {
            self.end_line();
            self.segmenter.reset();
            self.status.muted();
        } else {
            self.failures = 0;
            self.next_attempt = Instant::now();
            // Still open: the last line before the mute wasn't finished yet.
            if self.connection.is_some() {
                self.status.emit("connected", None);
            }
        }
    }

    /// A connection is needed to hear more, or to finish the lines there are.
    fn wants_connection(&self) -> bool {
        !self.lines.queue.is_empty() || (!self.muted && self.stop_at.is_none())
    }

    async fn on_tick(&mut self) {
        let idle = self.last_audio.elapsed();
        if self.segmenter.line.is_some() && idle >= GAP_BEFORE_SILENCE {
            self.last_audio = Instant::now();
            let samples = idle.min(Duration::from_secs(1)).as_millis() as usize * CAPTURE_RATE / 1000;
            self.hear(&vec![0; samples]);
        }
        if !self.wants_connection() {
            if let Some(task) = self.connecting.take() {
                task.abort();
            }
            self.close().await;
            return;
        }
        if self.lines.first_is_stuck() {
            // The connection may be dead without saying so: send the lines again on a new
            // one. The second time only this line gives up its place.
            if let Some(line) = self.lines.queue.front_mut() {
                line.done = std::mem::replace(&mut line.retried, true);
            }
            self.lost("a line got no final text within 10 s");
        }
        let Some(connection) = self.connection.as_mut() else {
            if self.connecting.is_none() && Instant::now() >= self.next_attempt {
                let endpoint = self.endpoint.clone();
                self.connecting = Some(tokio::spawn(async move { endpoint.connect().await }));
            }
            return;
        };
        if connection.last_received.elapsed() > SILENT_SERVER {
            self.lost("no answer to the pings");
        } else if connection.last_ping.elapsed() > PING_INTERVAL {
            connection.last_ping = Instant::now();
            if let Err(reason) = connection.send(Message::Ping(Default::default())).await {
                self.lost(&reason);
            }
        }
    }

    fn on_connected(&mut self, result: Result<Socket, ConnectError>) -> Result<(), UserError> {
        match result {
            Ok(socket) => {
                log::info!("OpenAiLiveSTT: connected ({})", self.status.party);
                self.connection = Some(Connection::new(socket));
                if !self.muted {
                    self.status.emit("connected", None);
                }
                Ok(())
            }
            Err(ConnectError::Fatal(error)) => Err(error),
            Err(ConnectError::Other(reason)) => {
                self.failures += 1;
                let wait = reconnect_backoff(self.failures);
                self.next_attempt = Instant::now() + wait;
                log::warn!("OpenAiLiveSTT: couldn't connect ({}): {}; next try in {} s", self.status.party, reason, wait.as_secs());
                if !self.muted {
                    self.status.emit("reconnecting", Some(connect_failed(reason).message));
                }
                Ok(())
            }
        }
    }

    /// Handle a message from OpenAI. An error ends the task.
    async fn on_message(&mut self, message: Option<Result<Message, WsError>>) -> Result<(), UserError> {
        let text = match message {
            Some(Ok(Message::Text(text))) => text,
            Some(Ok(Message::Close(frame))) => {
                self.lost(&format!("closed by OpenAI: {:?}", frame.map(|f| f.code)));
                return Ok(());
            }
            Some(Ok(_)) => {
                self.received(false);
                return Ok(());
            }
            Some(Err(e)) => {
                self.lost(&e.to_string());
                return Ok(());
            }
            None => {
                self.lost("the connection ended");
                return Ok(());
            }
        };
        let event = ServerEvent::parse(&text);
        self.received(matches!(event, Some(ServerEvent::Completed { .. })));
        match event {
            Some(ServerEvent::Committed { item_id }) => {
                self.lines.line(&item_id);
            }
            Some(ServerEvent::Delta { item_id, delta }) => {
                if let Some(interim) = self.lines.on_delta(&item_id, &delta) {
                    let _ = self.result_tx.send(interim).await;
                }
            }
            Some(ServerEvent::Completed { item_id, transcript }) => self.lines.on_done(&item_id, Some(transcript)),
            Some(ServerEvent::Failed { item_id, error }) => {
                log::warn!("OpenAiLiveSTT: a line failed ({}): {}", self.status.party, error.label());
                if let Some(fatal) = error.fatal() {
                    return Err(fatal);
                }
                if self.lines.retry(&item_id) {
                    self.lost("a line failed");
                } else {
                    self.lines.on_done(&item_id, None);
                }
            }
            Some(ServerEvent::Error { error }) => {
                log::warn!("OpenAiLiveSTT: error from OpenAI ({}): {}", self.status.party, error.label());
                if let Some(fatal) = error.fatal() {
                    return Err(fatal);
                }
            }
            _ => {}
        }
        Ok(())
    }

    fn received(&mut self, finished_a_line: bool) {
        if let Some(connection) = self.connection.as_mut() {
            connection.last_received = Instant::now();
            connection.useful |= finished_a_line;
        }
    }

    /// Drop the connection and plan the next one. The unfinished lines are sent again.
    fn lost(&mut self, reason: &str) {
        let Some(connection) = self.connection.take() else { return };
        log::warn!("OpenAiLiveSTT: connection lost ({}): {}", self.status.party, reason);
        if connection.useful || connection.since.elapsed() > GOOD_CONNECTION {
            self.failures = 0;
            self.next_attempt = Instant::now();
        } else {
            self.failures += 1;
            self.next_attempt = Instant::now() + reconnect_backoff(self.failures);
        }
        self.lines.send_again();
        if !self.muted && self.stop_at.is_none() {
            self.status.emit("reconnecting", Some("Connection lost, reconnecting".to_string()));
        }
    }

    /// Send the audio and commits that are ready.
    async fn send_ready(&mut self) {
        while let Some(connection) = self.connection.as_mut() {
            let Some(message) = self.lines.next_message() else { return };
            if let Err(reason) = connection.send(Message::Text(message.into())).await {
                self.lost(&reason);
            }
        }
    }

    async fn close(&mut self) {
        if let Some(task) = self.connecting.take() {
            task.abort();
        }
        if let Some(mut connection) = self.connection.take() {
            let _ = tokio::time::timeout(Duration::from_millis(500), connection.write.close()).await;
        }
    }
}

// ----------------------------------------------------------------- provider

/// OpenAI gpt-live-transcribe for one party.
pub struct OpenAiLiveSTT {
    api_key: String,
    language: String,
    /// Names and terms sent as `keywords`.
    keywords: Vec<String>,
    /// Speaker label for results ("You" or "Them").
    party: String,
    app_handle: Option<tauri::AppHandle>,
    /// Tests point it at a local server.
    url: String,
    /// Tests use a detector that only looks at the volume.
    make_vad: fn() -> Box<dyn Vad>,
    muted_tx: watch::Sender<bool>,
    audio_tx: Option<mpsc::Sender<Vec<i16>>>,
    /// Dropped to tell the task that the stream stops.
    stop_tx: Option<oneshot::Sender<()>>,
    task: Option<JoinHandle<()>>,
    dropped_chunks: u64,
}

impl Default for OpenAiLiveSTT {
    fn default() -> Self {
        Self::new()
    }
}

impl OpenAiLiveSTT {
    pub fn new() -> Self {
        Self {
            api_key: String::new(),
            language: "en".to_string(),
            keywords: Vec::new(),
            party: "Them".to_string(),
            app_handle: None,
            url: DEFAULT_WS_URL.to_string(),
            make_vad: vad::create,
            muted_tx: watch::channel(false).0,
            audio_tx: None,
            stop_tx: None,
            task: None,
            dropped_chunks: 0,
        }
    }

    pub fn with_api_key(api_key: &str) -> Self {
        let mut stt = Self::new();
        stt.api_key = api_key.trim().to_string();
        stt
    }

    /// Set the party label ("You" or "Them") used as the result speaker.
    pub fn set_party(&mut self, party: &str) {
        self.party = party.to_string();
    }

    pub fn set_app_handle(&mut self, handle: tauri::AppHandle) {
        self.app_handle = Some(handle);
    }

    /// The custom vocabulary, used from the next start.
    pub fn set_vocabulary(&mut self, terms: Vec<String>) {
        self.keywords = crate::vocabulary::openai_keywords(&terms);
    }

    fn endpoint(&self) -> Endpoint {
        Endpoint {
            url: self.url.clone(),
            api_key: self.api_key.clone(),
            session_update: session_update(&self.language, &self.keywords),
        }
    }

    fn status(&self) -> Status {
        Status { app_handle: self.app_handle.clone(), party: self.party.clone() }
    }
}

#[async_trait]
impl STTProvider for OpenAiLiveSTT {
    fn provider_name(&self) -> &str {
        "OpenAI Live"
    }

    fn provider_type(&self) -> STTProviderType {
        STTProviderType::OpenAiLive
    }

    async fn start_stream(
        &mut self,
        result_tx: mpsc::Sender<TranscriptResult>,
    ) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        if self.audio_tx.is_some() {
            return Err("Stream already active".into());
        }
        if self.api_key.is_empty() {
            return Err(key_missing().into());
        }
        let endpoint = self.endpoint();
        let status = self.status();
        let muted = *self.muted_tx.borrow();
        log::info!(
            "OpenAiLiveSTT: starting ({}, model {}, language {}, {} keywords, muted: {})",
            self.party, MODEL, self.language, self.keywords.len(), muted
        );
        let (mut connection, mut failures) = (None, 0);
        if muted {
            // Connect on the first unmute, not now.
            status.muted();
        } else {
            status.emit("connecting", None);
            match endpoint.connect().await {
                Ok(socket) => {
                    connection = Some(Connection::new(socket));
                    status.emit("connected", None);
                }
                Err(ConnectError::Fatal(error)) => {
                    status.error(&error);
                    return Err(error.into());
                }
                Err(ConnectError::Other(reason)) => {
                    // Network trouble at the start: connect in the background
                    // instead of losing the party for the whole meeting.
                    log::warn!("OpenAiLiveSTT: couldn't connect ({}): {}; retrying in the background", self.party, reason);
                    failures = 1;
                    status.emit("reconnecting", Some(connect_failed(reason).message));
                }
            }
        }
        let (audio_tx, audio_rx) = mpsc::channel(AUDIO_QUEUE_CHUNKS);
        let now = Instant::now();
        let task = Task {
            endpoint,
            status,
            audio_rx,
            muted_rx: self.muted_tx.subscribe(),
            result_tx,
            segmenter: Segmenter::new((self.make_vad)()),
            lines: Lines::new(&self.party, &self.language),
            connection,
            connecting: None,
            failures,
            next_attempt: if failures == 0 { now } else { now + reconnect_backoff(failures) },
            muted,
            last_audio: now,
            stop_at: None,
        };
        self.audio_tx = Some(audio_tx);
        self.dropped_chunks = 0;
        let (stop_tx, stopping) = oneshot::channel();
        self.stop_tx = Some(stop_tx);
        self.task = Some(tokio::spawn(task.run(stopping)));
        Ok(())
    }

    async fn feed_audio(
        &mut self,
        chunk: AudioChunk,
    ) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        let Some(audio_tx) = self.audio_tx.as_ref() else {
            return Ok(());
        };
        // Never wait here: the audio loop also serves the other party and the
        // recording. A closed queue means OpenAI refused the key or account,
        // which the task has already reported.
        if let Err(mpsc::error::TrySendError::Full(_)) = audio_tx.try_send(chunk.pcm_data) {
            self.dropped_chunks += 1;
            if self.dropped_chunks.is_power_of_two() {
                log::warn!("OpenAiLiveSTT: behind ({}); {} audio chunks dropped", self.party, self.dropped_chunks);
            }
        }
        Ok(())
    }

    async fn stop_stream(&mut self) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        // Dropping the audio sender makes the task finish the last lines.
        self.audio_tx = None;
        self.stop_tx = None;
        if let Some(task) = self.task.take() {
            let abort = task.abort_handle();
            if tokio::time::timeout(STOP_WAIT, task).await.is_err() {
                log::warn!("OpenAiLiveSTT: the task didn't finish within 5 s ({})", self.party);
                abort.abort();
            }
        }
        self.status().emit("disconnected", None);
        log::info!("OpenAiLiveSTT: stream stopped ({})", self.party);
        Ok(())
    }

    async fn test_connection(&self) -> Result<bool, Box<dyn std::error::Error + Send + Sync>> {
        if self.api_key.is_empty() {
            return Err(key_missing().into());
        }
        let mut socket = self.endpoint().connect().await.map_err(UserError::from)?;
        let _ = socket.close(None).await;
        log::info!("OpenAiLiveSTT: connection test passed");
        Ok(true)
    }

    fn set_language(&mut self, language: &str) {
        self.language = language.to_string();
    }

    fn set_muted(&mut self, muted: bool) {
        self.muted_tx.send_replace(muted);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::AudioSource;
    use serde_json::{json, Value};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use tokio::net::{TcpListener, TcpStream};
    use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
    use tokio_tungstenite::tungstenite::http::StatusCode;
    use tokio_tungstenite::WebSocketStream;

    type ServerSocket = WebSocketStream<TcpStream>;

    /// Any loud window is speech.
    struct LoudVad;

    impl Vad for LoudVad {
        fn push_window(&mut self, window: &[f32]) -> bool {
            window.iter().any(|s| s.abs() > 0.1)
        }
        fn reset(&mut self) {}
        fn name(&self) -> &'static str {
            "loud"
        }
    }

    const LOUD: i16 = 8_000;
    const MS: usize = CAPTURE_RATE / 1000;

    fn provider(url: &str) -> OpenAiLiveSTT {
        let mut stt = OpenAiLiveSTT::with_api_key("test-key");
        stt.url = url.to_string();
        stt.make_vad = || Box::new(LoudVad);
        stt.set_language("pt-BR");
        stt
    }

    async fn feed(stt: &mut OpenAiLiveSTT, level: i16, ms: usize) {
        for _ in 0..ms / 10 {
            let chunk = AudioChunk { pcm_data: vec![level; 10 * MS], source: AudioSource::System, timestamp_ms: 0, is_speech: true };
            stt.feed_audio(chunk).await.unwrap();
        }
    }

    /// 500 ms of speech and the pause that ends the line.
    async fn say_line(stt: &mut OpenAiLiveSTT) {
        feed(stt, LOUD, 500).await;
        feed(stt, 0, 700).await;
    }

    /// A local WebSocket server standing in for OpenAI, and its URL.
    async fn local_server() -> (TcpListener, String) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("ws://{}/v1/realtime?intent=transcription", listener.local_addr().unwrap());
        (listener, url)
    }

    async fn send(ws: &mut ServerSocket, value: Value) {
        ws.send(Message::Text(value.to_string().into())).await.unwrap();
    }

    /// The next JSON message from NexQ; `None` once it closed.
    async fn receive(ws: &mut ServerSocket) -> Option<Value> {
        while let Some(Ok(message)) = ws.next().await {
            if let Message::Text(text) = message {
                return Some(serde_json::from_str(&text).unwrap());
            }
        }
        None
    }

    /// Accept a connection and the session settings, which are returned.
    async fn accept(listener: &TcpListener) -> (ServerSocket, Value) {
        let (socket, _) = listener.accept().await.unwrap();
        let mut ws = tokio_tungstenite::accept_async(socket).await.unwrap();
        send(&mut ws, json!({"type": "session.created"})).await;
        let update = receive(&mut ws).await.expect("session.update");
        send(&mut ws, json!({"type": "session.updated"})).await;
        (ws, update)
    }

    /// Bytes of audio received up to the commit; `None` when the socket closed first.
    async fn until_commit(ws: &mut ServerSocket) -> Option<usize> {
        let mut bytes = 0;
        loop {
            let message = receive(ws).await?;
            match message["type"].as_str().unwrap() {
                "input_audio_buffer.append" => {
                    bytes += base64::engine::general_purpose::STANDARD.decode(message["audio"].as_str().unwrap()).unwrap().len();
                }
                "input_audio_buffer.commit" => return Some(bytes),
                other => panic!("unexpected message {other}"),
            }
        }
    }

    fn delta(id: &str, text: &str) -> Value {
        json!({"type": "conversation.item.input_audio_transcription.delta", "item_id": id, "delta": text})
    }

    fn completed(id: &str, text: &str) -> Value {
        json!({"type": "conversation.item.input_audio_transcription.completed", "item_id": id, "transcript": text})
    }

    fn committed(id: &str) -> Value {
        json!({"type": "input_audio_buffer.committed", "item_id": id})
    }

    async fn next_result(rx: &mut mpsc::Receiver<TranscriptResult>) -> TranscriptResult {
        tokio::time::timeout(Duration::from_secs(8), rx.recv()).await.expect("a result in time").expect("result channel open")
    }

    async fn next_final(rx: &mut mpsc::Receiver<TranscriptResult>) -> TranscriptResult {
        loop {
            let result = next_result(rx).await;
            if result.is_final {
                return result;
            }
        }
    }

    // ---- against the local server

    #[tokio::test]
    async fn text_streams_in_and_ends_as_one_final() {
        let (listener, url) = local_server().await;
        let server = tokio::spawn(async move {
            let (mut ws, update) = accept(&listener).await;
            // The first words come back before the line has ended.
            assert_eq!(receive(&mut ws).await.unwrap()["type"], "input_audio_buffer.append");
            send(&mut ws, delta("a", "Boa ")).await;
            send(&mut ws, delta("a", "noite")).await;
            let bytes = until_commit(&mut ws).await.unwrap();
            send(&mut ws, committed("a")).await;
            send(&mut ws, completed("a", "Boa noite, Miami.")).await;
            (update, bytes, receive(&mut ws).await)
        });

        let mut stt = provider(&url);
        stt.set_party("You");
        stt.set_vocabulary(vec!["Camarilla".into(), "<b>".into()]);
        let (tx, mut rx) = mpsc::channel(64);
        stt.start_stream(tx).await.unwrap();
        feed(&mut stt, LOUD, 500).await;
        assert_eq!(next_result(&mut rx).await.text, "Boa");
        let second = next_result(&mut rx).await;
        assert_eq!((second.text.as_str(), second.is_final), ("Boa noite", false));
        feed(&mut stt, 0, 700).await;
        let last = next_result(&mut rx).await;
        assert_eq!((last.text.as_str(), last.is_final), ("Boa noite, Miami.", true));
        assert_eq!((last.speaker.as_deref(), last.language.as_deref()), (Some("You"), Some("pt-BR")));
        assert!(last.duration_ms.is_some_and(|ms| (450..=600).contains(&ms)), "{:?}", last.duration_ms);
        assert!(epoch_now_ms() - last.timestamp_ms < 5_000);
        stt.stop_stream().await.unwrap();

        let (update, bytes, after) = server.await.unwrap();
        let input = &update["session"]["audio"]["input"];
        assert_eq!(update["session"]["type"], "transcription");
        assert_eq!(input["format"], json!({"type": "audio/pcm", "rate": 24_000}));
        assert_eq!(input["turn_detection"], Value::Null);
        assert_eq!(
            input["transcription"],
            json!({"model": "gpt-live-transcribe", "delay": "low", "languages": ["pt"], "keywords": ["Camarilla"]})
        );
        // Speech and its pause at 24 kHz, without the first frame.
        assert!((40_000..60_000).contains(&bytes), "{bytes} bytes");
        assert!(after.is_none(), "sent after the line: {after:?}");
    }

    #[tokio::test]
    async fn the_key_travels_only_in_the_header() {
        let (listener, url) = local_server().await;
        let server = tokio::spawn(async move {
            let (socket, _) = listener.accept().await.unwrap();
            let mut seen = None;
            #[allow(clippy::result_large_err)]
            let mut ws = tokio_tungstenite::accept_hdr_async(socket, |request: &Request, response: Response| {
                seen = Some((request.uri().to_string(), request.headers()["authorization"].to_str().unwrap().to_string()));
                Ok::<_, ErrorResponse>(response)
            })
            .await
            .unwrap();
            send(&mut ws, json!({"type": "session.created"})).await;
            let update = receive(&mut ws).await.unwrap().to_string();
            send(&mut ws, json!({"type": "session.updated"})).await;
            (seen.unwrap(), update, receive(&mut ws).await)
        });
        assert!(provider(&url).test_connection().await.unwrap());
        let ((uri, header), update, audio) = server.await.unwrap();
        assert_eq!(uri, "/v1/realtime?intent=transcription");
        assert_eq!(header, "Bearer test-key");
        assert!(!update.contains("test-key"));
        assert!(audio.is_none(), "the test sent audio: {audio:?}");
    }

    #[tokio::test]
    async fn lines_finished_out_of_order_come_out_in_spoken_order() {
        let (listener, url) = local_server().await;
        tokio::spawn(async move {
            let (mut ws, _) = accept(&listener).await;
            until_commit(&mut ws).await.unwrap();
            send(&mut ws, committed("a")).await;
            until_commit(&mut ws).await.unwrap();
            send(&mut ws, committed("b")).await;
            send(&mut ws, delta("b", "second")).await;
            send(&mut ws, completed("b", "second line")).await;
            send(&mut ws, delta("a", "first")).await;
            send(&mut ws, completed("a", "first line")).await;
            receive(&mut ws).await;
        });
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(64);
        stt.start_stream(tx).await.unwrap();
        say_line(&mut stt).await;
        say_line(&mut stt).await;
        let mut texts = Vec::new();
        for _ in 0..3 {
            let result = next_result(&mut rx).await;
            texts.push((result.text, result.is_final));
        }
        assert_eq!(texts, [("first".into(), false), ("first line".into(), true), ("second line".into(), true)]);
        stt.stop_stream().await.unwrap();
    }

    /// The connection drops in the middle of a line, and audio keeps coming.
    #[tokio::test]
    async fn a_lost_connection_sends_the_unfinished_lines_again() {
        let (listener, url) = local_server().await;
        let server = tokio::spawn(async move {
            let (mut ws, _) = accept(&listener).await;
            until_commit(&mut ws).await.unwrap();
            send(&mut ws, completed("a", "kept")).await;
            receive(&mut ws).await.unwrap();
            send(&mut ws, delta("b", "half a li")).await;
            drop(ws);
            let (mut ws, _) = accept(&listener).await;
            let bytes = until_commit(&mut ws).await.unwrap();
            send(&mut ws, delta("c", "half")).await;
            send(&mut ws, completed("c", "half a line, whole")).await;
            receive(&mut ws).await;
            bytes
        });
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(64);
        stt.start_stream(tx).await.unwrap();
        say_line(&mut stt).await;
        assert_eq!(next_final(&mut rx).await.text, "kept");
        feed(&mut stt, LOUD, 500).await;
        assert_eq!(next_result(&mut rx).await.text, "half a li");
        let started = Instant::now();
        feed(&mut stt, LOUD, 500).await;
        feed(&mut stt, 0, 700).await;
        assert!(started.elapsed() < Duration::from_millis(500), "feeding waited for the reconnect");
        // The new connection starts the text over instead of adding to the old one.
        assert_eq!(next_result(&mut rx).await.text, "half");
        assert_eq!(next_result(&mut rx).await.text, "half a line, whole");
        stt.stop_stream().await.unwrap();
        // The whole second line: 1 s of speech and its pause.
        assert!(server.await.unwrap() > 24_000 * 2 * 3 / 2);
    }

    #[tokio::test]
    async fn a_refused_key_fails_the_start_and_the_test() {
        let (listener, url) = local_server().await;
        tokio::spawn(async move {
            loop {
                let (socket, _) = listener.accept().await.unwrap();
                #[allow(clippy::result_large_err)]
                let _ = tokio_tungstenite::accept_hdr_async(socket, |_: &Request, _: Response| {
                    let mut refusal = ErrorResponse::new(None);
                    *refusal.status_mut() = StatusCode::UNAUTHORIZED;
                    Err::<Response, _>(refusal)
                })
                .await;
            }
        });
        let mut stt = provider(&url);
        let (tx, _rx) = mpsc::channel(4);
        for error in [stt.start_stream(tx).await.unwrap_err(), stt.test_connection().await.unwrap_err()] {
            assert_eq!(error.downcast_ref::<UserError>().unwrap().code, "stt.keyRejected");
        }
        assert!(stt.task.is_none());
    }

    /// OpenAI can also accept the socket and refuse the key in a message that quotes it.
    #[tokio::test]
    async fn an_error_never_shows_openais_text() {
        let (listener, url) = local_server().await;
        tokio::spawn(async move {
            for code in ["invalid_api_key", "invalid_value"] {
                let (socket, _) = listener.accept().await.unwrap();
                let mut ws = tokio_tungstenite::accept_async(socket).await.unwrap();
                send(&mut ws, json!({"type": "session.created"})).await;
                receive(&mut ws).await;
                let error = json!({"type": "invalid_request_error", "code": code, "param": "x", "message": "Incorrect key: sk-abc***xyz"});
                send(&mut ws, json!({"type": "error", "error": error})).await;
            }
        });
        let stt = provider(&url);
        for code in ["stt.keyRejected", "stt.connectFailed"] {
            let error = stt.test_connection().await.unwrap_err();
            let error = error.downcast_ref::<UserError>().unwrap();
            assert_eq!(error.code, code);
            assert!(!format!("{error:?}").contains("sk-abc"));
        }
    }

    #[tokio::test]
    async fn no_credit_ends_the_task_without_a_reconnect_loop() {
        let (listener, url) = local_server().await;
        let accepts = Arc::new(AtomicUsize::new(0));
        let counted = Arc::clone(&accepts);
        tokio::spawn(async move {
            loop {
                let (mut ws, _) = accept(&listener).await;
                counted.fetch_add(1, Ordering::SeqCst);
                receive(&mut ws).await;
                send(&mut ws, delta("a", "last words")).await;
                let error = json!({"type": "insufficient_quota", "code": "insufficient_quota", "message": "no"});
                send(&mut ws, json!({"type": "conversation.item.input_audio_transcription.failed", "item_id": "a", "error": error})).await;
            }
        });
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(64);
        stt.start_stream(tx).await.unwrap();
        feed(&mut stt, LOUD, 500).await;
        assert_eq!(next_final(&mut rx).await.text, "last words");
        assert!(rx.recv().await.is_none(), "the task is still running");
        say_line(&mut stt).await;
        tokio::time::sleep(Duration::from_millis(1_300)).await;
        assert_eq!(accepts.load(Ordering::SeqCst), 1);
        stt.stop_stream().await.unwrap();
    }

    /// No network when the meeting starts: what is said meanwhile is sent later.
    #[tokio::test]
    async fn offline_at_the_start_loses_nothing() {
        let (listener, url) = local_server().await;
        let address = listener.local_addr().unwrap();
        drop(listener);
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(64);
        stt.start_stream(tx).await.expect("a network failure isn't fatal");
        say_line(&mut stt).await;
        let listener = TcpListener::bind(address).await.unwrap();
        tokio::spawn(async move {
            let (mut ws, _) = accept(&listener).await;
            until_commit(&mut ws).await.unwrap();
            send(&mut ws, completed("a", "said while offline")).await;
            receive(&mut ws).await;
        });
        assert_eq!(next_final(&mut rx).await.text, "said while offline");
        stt.stop_stream().await.unwrap();
    }

    #[tokio::test]
    async fn stopping_while_offline_is_quick_and_final() {
        let (listener, url) = local_server().await;
        drop(listener);
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(4);
        stt.start_stream(tx).await.unwrap();
        let started = Instant::now();
        stt.stop_stream().await.unwrap();
        assert!(started.elapsed() < Duration::from_secs(1));
        assert!(rx.recv().await.is_none());
        feed(&mut stt, LOUD, 100).await;
    }

    /// Stopping in the middle of a line still waits for its text.
    #[tokio::test]
    async fn stopping_finishes_the_open_line() {
        let (listener, url) = local_server().await;
        tokio::spawn(async move {
            let (mut ws, _) = accept(&listener).await;
            until_commit(&mut ws).await.unwrap();
            tokio::time::sleep(Duration::from_millis(200)).await;
            send(&mut ws, completed("a", "the last words")).await;
            receive(&mut ws).await;
        });
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(4);
        stt.start_stream(tx).await.unwrap();
        feed(&mut stt, LOUD, 500).await;
        stt.stop_stream().await.unwrap();
        assert_eq!(rx.recv().await.unwrap().text, "the last words");
        assert!(rx.recv().await.is_none());
    }

    #[tokio::test]
    async fn muting_finishes_the_line_and_closes_the_connection() {
        let (listener, url) = local_server().await;
        let accepts = Arc::new(AtomicUsize::new(0));
        let counted = Arc::clone(&accepts);
        let (closed_tx, mut closed_rx) = mpsc::channel(4);
        tokio::spawn(async move {
            for text in ["before the mute", "after the mute"] {
                let (mut ws, _) = accept(&listener).await;
                counted.fetch_add(1, Ordering::SeqCst);
                until_commit(&mut ws).await.unwrap();
                send(&mut ws, completed("a", text)).await;
                assert!(receive(&mut ws).await.is_none(), "audio sent while muted");
                closed_tx.send(()).await.unwrap();
            }
        });
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(16);
        stt.start_stream(tx).await.unwrap();
        feed(&mut stt, LOUD, 500).await;
        stt.set_muted(true);
        assert_eq!(next_final(&mut rx).await.text, "before the mute");
        tokio::time::timeout(Duration::from_secs(3), closed_rx.recv()).await.expect("closed while muted");
        say_line(&mut stt).await;
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(accepts.load(Ordering::SeqCst), 1, "reconnected while muted");

        stt.set_muted(false);
        tokio::time::sleep(Duration::from_millis(20)).await;
        say_line(&mut stt).await;
        assert_eq!(next_final(&mut rx).await.text, "after the mute");
        stt.stop_stream().await.unwrap();
    }

    #[tokio::test]
    async fn muted_from_the_start_connects_on_unmute() {
        let (listener, url) = local_server().await;
        let mut stt = provider(&url);
        stt.set_muted(true);
        let (tx, _rx) = mpsc::channel(4);
        stt.start_stream(tx).await.unwrap();
        assert!(tokio::time::timeout(Duration::from_millis(400), listener.accept()).await.is_err(), "connected while muted");
        stt.set_muted(false);
        tokio::time::timeout(Duration::from_secs(3), listener.accept()).await.expect("connects on unmute").unwrap();
        stt.stop_stream().await.unwrap();
    }

    /// Idle system loopback sends nothing at all after the last word.
    #[tokio::test]
    async fn a_line_ends_when_the_audio_just_stops() {
        let (listener, url) = local_server().await;
        tokio::spawn(async move {
            let (mut ws, _) = accept(&listener).await;
            until_commit(&mut ws).await.unwrap();
            send(&mut ws, completed("a", "goodbye")).await;
            receive(&mut ws).await;
        });
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(4);
        stt.start_stream(tx).await.unwrap();
        feed(&mut stt, LOUD, 500).await;
        assert_eq!(next_final(&mut rx).await.text, "goodbye");
        stt.stop_stream().await.unwrap();
    }

    #[tokio::test]
    async fn a_missing_key_is_said_before_connecting() {
        let mut stt = OpenAiLiveSTT::new();
        let (tx, _rx) = mpsc::channel(1);
        for error in [stt.start_stream(tx).await.unwrap_err(), stt.test_connection().await.unwrap_err()] {
            assert_eq!(error.downcast_ref::<UserError>().unwrap().code, "stt.keyMissing");
        }
    }

    // ---- without a server

    fn segments(segmenter: &mut Segmenter, level: i16, ms: usize) -> Vec<Segment> {
        segmenter.push(&vec![level; ms * MS])
    }

    fn ends(found: &[Segment]) -> usize {
        found.iter().filter(|s| matches!(s, Segment::End { .. })).count()
    }

    #[test]
    fn only_speech_and_a_little_before_it_is_sent() {
        let mut segmenter = Segmenter::new(Box::new(LoudVad));
        assert!(segments(&mut segmenter, 1, 5_000).is_empty());
        // A click is too short to start a line.
        assert!(segments(&mut segmenter, LOUD, 40).is_empty());
        assert!(segments(&mut segmenter, 1, 1_000).is_empty());
        let found = segments(&mut segmenter, LOUD, 300);
        let Some(Segment::Start(audio)) = found.first() else { panic!("no start") };
        assert_eq!(audio.len(), PRE_ROLL_SAMPLES);
        assert_eq!((audio[0], *audio.last().unwrap()), (1, LOUD));
        assert_eq!(ends(&segments(&mut segmenter, 1, 400)), 0, "ended at a short pause");
        assert_eq!(ends(&segments(&mut segmenter, 1, 400)), 1);
    }

    #[test]
    fn a_long_line_ends_at_a_shorter_pause_and_never_passes_30_s() {
        let mut segmenter = Segmenter::new(Box::new(LoudVad));
        segments(&mut segmenter, LOUD, 16_000);
        assert_eq!(ends(&segments(&mut segmenter, 0, 350)), 1);
        assert_eq!(ends(&segments(&mut segmenter, LOUD, 29_000)), 0);
        let found = segments(&mut segmenter, LOUD, 2_000);
        assert_eq!(ends(&found), 1);
        // The speech goes on, so the next line starts right away.
        assert!(matches!(found.iter().rfind(|s| !matches!(s, Segment::Audio(_))), Some(Segment::Start(_))));
    }

    fn add_line(lines: &mut Lines, seconds: usize) {
        lines.apply(Segment::Start(vec![LOUD; CAPTURE_RATE * seconds]), 10_000);
        lines.apply(Segment::End { speech_ms: 500 }, 10_500);
    }

    fn send_all(lines: &mut Lines) -> usize {
        std::iter::from_fn(|| lines.next_message()).count()
    }

    #[test]
    fn a_line_without_words_only_clears_its_interim() {
        let mut lines = Lines::new("Them", "auto");
        add_line(&mut lines, 1);
        send_all(&mut lines);
        lines.on_done("a", Some("  ".into()));
        assert!(lines.take_finished().is_empty());
        add_line(&mut lines, 1);
        send_all(&mut lines);
        assert_eq!(lines.on_delta("b", "uh").unwrap().language, None);
        lines.on_done("b", Some(String::new()));
        let out = lines.take_finished();
        assert!(out.len() == 1 && out[0].is_interim_clear());
    }

    #[test]
    fn a_long_outage_drops_the_oldest_lines_first() {
        let mut lines = Lines::new("Them", "en");
        for _ in 0..4 {
            add_line(&mut lines, 20);
        }
        lines.take_finished();
        assert_eq!(lines.queue.len(), 3);
        assert!(lines.held_samples() <= MAX_HELD_SAMPLES);
    }

    #[test]
    fn a_line_is_sent_in_frames_and_committed_once() {
        let mut lines = Lines::new("Them", "en");
        add_line(&mut lines, 2);
        // 2 s in frames of at most 1 s, then the commit.
        assert_eq!(send_all(&mut lines), 3);
        assert_eq!(send_all(&mut lines), 0);
        lines.send_again();
        assert_eq!(send_all(&mut lines), 3);
    }

    #[test]
    fn languages_go_out_the_way_openai_takes_them() {
        for (language, code) in [("pt-BR", Some("pt")), ("en", Some("en")), ("zh-CN", Some("zh-cn")), ("zh_TW", Some("zh-tw")), ("auto", None)] {
            assert_eq!(language_code(language).as_deref(), code, "{language}");
        }
        let auto = session_update("auto", &[]);
        assert!(!auto.contains("languages") && !auto.contains("keywords"));
    }

    #[test]
    fn unknown_messages_are_harmless() {
        assert!(matches!(ServerEvent::parse(r#"{"type":"rate_limits.updated","x":1}"#), Some(ServerEvent::Other)));
        assert!(ServerEvent::parse("not json").is_none());
    }

    /// The link dies without closing the socket, so the only sign is that no text comes.
    #[tokio::test]
    async fn a_line_without_an_answer_is_sent_again_on_a_new_connection() {
        let (listener, url) = local_server().await;
        tokio::spawn(async move {
            let (mut dead, _) = accept(&listener).await;
            until_commit(&mut dead).await.unwrap();
            let (mut ws, _) = accept(&listener).await;
            until_commit(&mut ws).await.unwrap();
            send(&mut ws, completed("b", "the whole line")).await;
            receive(&mut ws).await;
        });
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(64);
        stt.start_stream(tx).await.unwrap();
        say_line(&mut stt).await;
        let result = tokio::time::timeout(LINE_TIMEOUT + Duration::from_secs(5), rx.recv()).await.expect("the line is lost").unwrap();
        assert_eq!((result.text.as_str(), result.is_final), ("the whole line", true));
        stt.stop_stream().await.unwrap();
    }

    #[tokio::test]
    async fn a_failed_line_is_sent_again_once() {
        let (listener, url) = local_server().await;
        let failed = |id: &str| json!({"type": "conversation.item.input_audio_transcription.failed", "item_id": id, "error": {"type": "server_error", "code": "server_error", "message": "x"}});
        let server = tokio::spawn(async move {
            let (mut ws, _) = accept(&listener).await;
            until_commit(&mut ws).await.unwrap();
            send(&mut ws, failed("a")).await;
            let (mut ws, _) = accept(&listener).await;
            until_commit(&mut ws).await.unwrap();
            send(&mut ws, delta("b", "almost")).await;
            send(&mut ws, failed("b")).await;
            // The same connection goes on: there is no third try.
            until_commit(&mut ws).await.unwrap();
            send(&mut ws, completed("c", "next line")).await;
            receive(&mut ws).await;
        });
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(64);
        stt.start_stream(tx).await.unwrap();
        say_line(&mut stt).await;
        assert_eq!(next_final(&mut rx).await.text, "almost");
        say_line(&mut stt).await;
        assert_eq!(next_final(&mut rx).await.text, "next line");
        stt.stop_stream().await.unwrap();
        server.await.unwrap();
    }

    #[test]
    fn the_text_of_a_dropped_line_never_lands_on_another_line() {
        for named_before in [true, false] {
            let mut lines = Lines::new("Them", "en");
            for _ in 0..3 {
                add_line(&mut lines, 20);
            }
            send_all(&mut lines);
            if named_before {
                lines.line("a");
            }
            // Over 60 s are waiting now, so the first line goes.
            add_line(&mut lines, 5);
            lines.take_finished();
            send_all(&mut lines);
            assert_eq!(lines.queue.len(), 3);
            assert!(lines.on_delta("a", "first").is_none());
            lines.on_done("a", Some("first".into()));
            assert!(lines.queue.iter().all(|l| l.text.is_empty() && !l.done), "named before: {named_before}");
            lines.on_done("b", Some("second".into()));
            assert_eq!(lines.take_finished()[0].text, "second");
        }
    }

    #[test]
    fn a_line_waiting_behind_others_is_not_stuck() {
        let long_ago = Instant::now().checked_sub(LINE_TIMEOUT * 2).expect("the PC just started");
        let mut lines = Lines::new("Them", "en");
        for _ in 0..2 {
            add_line(&mut lines, 1);
        }
        send_all(&mut lines);
        lines.first_moved = long_ago;
        for line in &mut lines.queue {
            line.committed_at = Some(long_ago);
        }
        assert!(lines.first_is_stuck());
        lines.on_done("a", Some("first".into()));
        lines.take_finished();
        assert!(!lines.first_is_stuck(), "the second line has its own 10 s");
    }

    /// OpenAI stops reading, so a send hangs until its timeout.
    #[tokio::test]
    async fn stopping_on_a_stuck_connection_keeps_the_text_on_screen() {
        let (listener, url) = local_server().await;
        tokio::spawn(async move {
            let (mut ws, _) = accept(&listener).await;
            receive(&mut ws).await.unwrap();
            send(&mut ws, delta("a", "on screen")).await;
            tokio::time::sleep(Duration::from_secs(30)).await;
        });
        let mut stt = provider(&url);
        let (tx, mut rx) = mpsc::channel(4096);
        stt.start_stream(tx).await.unwrap();
        feed(&mut stt, LOUD, 500).await;
        assert_eq!(next_result(&mut rx).await.text, "on screen");
        // Far more than the socket's buffers hold.
        for _ in 0..12 {
            feed(&mut stt, LOUD, 10_000).await;
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        let started = Instant::now();
        stt.stop_stream().await.unwrap();
        assert!(started.elapsed() < STOP_WAIT + Duration::from_millis(500));
        let mut finals = Vec::new();
        while let Some(result) = rx.recv().await {
            if result.is_final {
                finals.push(result.text);
            }
        }
        assert_eq!(finals, ["on screen"]);
    }

    #[tokio::test]
    async fn only_a_connection_that_stops_answering_pings_is_dropped() {
        let (listener, url) = local_server().await;
        tokio::spawn(async move {
            let (mut ws, _) = accept(&listener).await;
            receive(&mut ws).await;
        });
        let stt = provider(&url);
        let now = Instant::now();
        let mut task = Task {
            endpoint: stt.endpoint(),
            status: stt.status(),
            audio_rx: mpsc::channel(1).1,
            muted_rx: stt.muted_tx.subscribe(),
            result_tx: mpsc::channel(1).0,
            segmenter: Segmenter::new(Box::new(LoudVad)),
            lines: Lines::new("Them", "en"),
            connection: Some(Connection::new(stt.endpoint().connect().await.unwrap())),
            connecting: None,
            failures: 0,
            next_attempt: now,
            muted: false,
            last_audio: now,
            stop_at: None,
        };
        let long_ago = now.checked_sub(SILENT_SERVER).expect("the PC just started");
        let connection = task.connection.as_mut().unwrap();
        connection.last_received = long_ago + Duration::from_secs(5);
        connection.last_ping = long_ago;
        task.on_tick().await;
        let answer = tokio::time::timeout(Duration::from_secs(3), next_message(&mut task.connection)).await.expect("an answer to the ping");
        assert!(matches!(answer, Some(Ok(Message::Pong(_)))));
        task.on_message(answer).await.unwrap();
        assert!(task.connection.as_ref().unwrap().last_received >= now, "the answer didn't count");

        task.connection.as_mut().unwrap().last_received = long_ago;
        task.on_tick().await;
        assert!(task.connection.is_none());
    }

    #[test]
    fn registered_as_openai_live() {
        assert!(crate::stt::provider::list_available_providers().iter().any(|p| p.provider_type == "openai_live" && p.requires_api_key));
    }

    /// A 16 kHz mono 16-bit WAV through the real API, at the speed of speech:
    /// OPENAI_API_KEY=... OPENAI_LIVE_WAV=speech.wav cargo test --lib openai_live::tests::live -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "needs OPENAI_API_KEY and OPENAI_LIVE_WAV"]
    async fn live_transcribes_a_recording() {
        let key = std::env::var("OPENAI_API_KEY").unwrap();
        let wav = std::fs::read(std::env::var("OPENAI_LIVE_WAV").unwrap()).unwrap();
        let samples: Vec<i16> = wav[44..].as_chunks::<2>().0.iter().map(|b| i16::from_le_bytes(*b)).collect();
        let mut stt = OpenAiLiveSTT::with_api_key(&key);
        stt.set_language(&std::env::var("OPENAI_LIVE_LANGUAGE").unwrap_or("auto".into()));
        let (tx, mut rx) = mpsc::channel(1024);
        stt.start_stream(tx).await.unwrap();
        let started = Instant::now();
        let printer = tokio::spawn(async move {
            let (mut first, mut finals) = (None, 0);
            while let Some(result) = rx.recv().await {
                first.get_or_insert(started.elapsed());
                if result.is_final {
                    finals += 1;
                    println!("{:>6} ms  {}", started.elapsed().as_millis(), result.text);
                }
            }
            println!("first text after {:?}, {} finals", first, finals);
            finals
        });
        let mut pace = tokio::time::interval(Duration::from_millis(10));
        for chunk in samples.chunks(10 * MS) {
            pace.tick().await;
            stt.feed_audio(AudioChunk { pcm_data: chunk.to_vec(), source: AudioSource::System, timestamp_ms: 0, is_speech: true }).await.unwrap();
        }
        stt.stop_stream().await.unwrap();
        assert!(printer.await.unwrap() > 0);
    }
}
