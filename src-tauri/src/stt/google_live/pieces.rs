//! One request per spoken piece. We cut the audio at the speaker's own pauses
//! and send each piece once, so a text always belongs to known audio: nothing
//! to match, no late sentence on the wrong line, English and Amharic alike.
use super::{
    scope::{amharic_text, ethiopic, wav},
    *,
};
use crate::stt::vad::{self, Vad, WINDOW};
use futures::stream::FuturesUnordered;
use std::{
    collections::{BTreeMap, HashMap},
    sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed},
};

const MS: usize = 16;
/// Quiet after which a piece is sent, and after which it is really over.
const EARLY: usize = 300 * MS;
const PAUSE: usize = 700 * MS;
/// Longest piece, and how far back to look for the quietest place to cut it.
const MAX: usize = 20_000 * MS;
const CUT_BACK: usize = 4_000 * MS;
const LEAD: usize = 300 * MS;
/// Shorter bursts are clicks. "Yes" and "አዎ" are longer.
const MIN_SPEECH: usize = 4;
/// How long the last lines may take after a call ends, and the first login.
const LAST: Duration = Duration::from_secs(9);
const LOGIN: Duration = Duration::from_secs(3);
/// When a stopped listener is surely done. audio_commands waits longer than this.
pub(crate) const STOPPED: Duration = Duration::from_secs(LAST.as_secs() + LOGIN.as_secs() + 1);
/// Long enough to outlast a dropped connection: the audio is still here.
const GIVE_UP: Duration = Duration::from_secs(60);
/// Speech between two previews of a piece that is still being spoken, at first: each one sends the whole piece again.
const PREVIEW: usize = 3_000 * MS;

/// The volume the detector hears speech at: it misses voices far from the microphone when they are left as quiet as they are.
const EVEN: f32 = 0.1;

const FAST: &str = "gemini-3.5-transcribe";
/// Better at Amharic and three times slower: it corrects the line afterwards.
const STRONG: &str = "gemini-4-argon";
const PROMPT: &str = "Transcribe this short piece of a work meeting word for word. The speech is English (any accent), Amharic, or both mixed. Write Amharic in Amharic script and English in Latin script. Do not translate, explain or guess at silence. Output only the words.";

#[derive(Clone, Debug)]
pub(super) struct Piece {
    pub id: u64,
    pub start_ms: u64,
    pub samples: Arc<Vec<i16>>,
    /// The speaker paused; false when the piece was cut for length.
    pub ended: bool,
}
#[derive(Debug)]
pub(super) enum Cut {
    /// Probably over: worth sending already.
    Early(Piece),
    Done(Piece),
}
struct Open {
    samples: Vec<i16>,
    start_ms: u64,
    speech: usize,
    quiet: usize,
    /// Speech windows in a row.
    run: usize,
    early: bool,
}
pub(super) struct Cutter {
    vad: Box<dyn Vad>,
    carry: Vec<i16>,
    lead: VecDeque<i16>,
    open: Option<Open>,
    id: u64,
    heard_ms: u64,
    /// The volume of the last seconds.
    level: f32,
}
impl Cutter {
    pub fn new(vad: Box<dyn Vad>) -> Self {
        Self {
            vad,
            carry: Vec::new(),
            lead: VecDeque::new(),
            open: None,
            id: 1,
            heard_ms: 0,
            level: 0.0,
        }
    }
    /// `end_ms` is when the last of these samples was captured.
    pub fn push(&mut self, samples: &[i16], end_ms: u64) -> Vec<Cut> {
        let start = end_ms.saturating_sub((samples.len() / MS) as u64);
        // Loopback capture sends nothing while nothing plays: that is a pause too.
        let mut out = if self.heard_ms > 0 && start > self.heard_ms + (PAUSE / MS) as u64 {
            self.flush()
        } else {
            Vec::new()
        };
        self.heard_ms = end_ms;
        self.carry.extend_from_slice(samples);
        while self.carry.len() >= WINDOW {
            let window: Vec<i16> = self.carry.drain(..WINDOW).collect();
            let at = end_ms.saturating_sub((self.carry.len() / MS) as u64);
            self.window(&window, at, &mut out);
        }
        out
    }
    /// Closes the piece when no audio has arrived for a pause.
    pub fn tick(&mut self, time: u64) -> Vec<Cut> {
        if self.open.is_some() && time > self.heard_ms + (PAUSE / MS) as u64 {
            self.flush()
        } else {
            Vec::new()
        }
    }
    pub fn flush(&mut self) -> Vec<Cut> {
        self.carry.clear();
        self.lead.clear();
        self.vad.reset();
        self.open
            .take()
            .and_then(|open| self.close(open, true))
            .into_iter()
            .collect()
    }
    /// The piece being spoken, with at least `more` samples.
    pub fn speaking(&self, more: usize) -> Option<Piece> {
        let open = self.open.as_ref()?;
        (open.samples.len() >= more && open.speech >= MIN_SPEECH && !open.early)
            .then(|| self.piece(open, false))
    }
    pub fn current(&self) -> u64 {
        self.id
    }
    fn piece(&self, open: &Open, ended: bool) -> Piece {
        let keep = open.samples.len() - open.quiet.saturating_sub(200 * MS).min(open.samples.len());
        Piece {
            id: self.id,
            start_ms: open.start_ms,
            samples: Arc::new(open.samples[..keep].to_vec()),
            ended,
        }
    }
    fn close(&mut self, open: Open, ended: bool) -> Option<Cut> {
        if open.speech < MIN_SPEECH {
            return None;
        }
        let piece = self.piece(&open, ended);
        self.id += 1;
        Some(Cut::Done(piece))
    }
    fn window(&mut self, window: &[i16], end_ms: u64, out: &mut Vec<Cut>) {
        let mut float: Vec<f32> = window.iter().map(|s| *s as f32 / 32768.0).collect();
        let volume = (float.iter().map(|s| s * s).sum::<f32>() / WINDOW as f32).sqrt();
        self.level = volume.max(self.level * 0.98);
        let gain = (EVEN / self.level.max(0.001)).max(1.0);
        for s in &mut float {
            *s = (*s * gain).clamp(-1.0, 1.0);
        }
        let speech = self.vad.push_window(&float);
        let Some(open) = &mut self.open else {
            self.lead.extend(window);
            while self.lead.len() > LEAD {
                self.lead.pop_front();
            }
            if speech {
                let samples: Vec<i16> = self.lead.drain(..).collect();
                let start_ms = end_ms.saturating_sub((samples.len() / MS) as u64);
                self.open = Some(Open {
                    samples,
                    start_ms,
                    speech: 1,
                    quiet: 0,
                    run: 1,
                    early: false,
                });
            }
            return;
        };
        open.samples.extend_from_slice(window);
        if speech {
            open.speech += 1;
            open.run += 1;
        } else {
            open.run = 0;
        }
        // One or two windows alone are a click or a key, not somebody going on.
        if open.run >= 3 || (open.run > 0 && open.quiet == 0) {
            open.quiet = 0;
            open.early = false;
        } else {
            open.quiet += WINDOW;
        }
        if open.quiet >= PAUSE {
            let open = self.open.take().unwrap();
            // The end of this pause leads into the next piece.
            self.lead
                .extend(&open.samples[open.samples.len() - LEAD.min(open.samples.len())..]);
            out.extend(self.close(open, true));
        } else if open.quiet >= EARLY && !open.early && open.speech >= MIN_SPEECH {
            open.early = true;
            out.push(Cut::Early(self.piece(self.open.as_ref().unwrap(), true)));
        } else if open.samples.len() >= MAX && open.quiet == 0 {
            let mut open = self.open.take().unwrap();
            let at = quietest(&open.samples);
            let rest = open.samples.split_off(at);
            let start_ms = open.start_ms + (at / MS) as u64;
            open.speech = open.speech.max(MIN_SPEECH);
            out.extend(self.close(open, false));
            self.open = Some(Open {
                quiet: 0,
                samples: rest,
                start_ms,
                speech: MIN_SPEECH,
                run: 1,
                early: false,
            });
        }
    }
}
/// Middle of the quietest 160 ms near the end.
fn quietest(samples: &[i16]) -> usize {
    let step = 160 * MS;
    let from = samples.len().saturating_sub(CUT_BACK);
    (from..samples.len() - step)
        .step_by(20 * MS)
        .min_by_key(|&at| {
            samples[at..at + step]
                .iter()
                .map(|s| (*s as i64).pow(2))
                .sum::<i64>()
        })
        .map_or(samples.len(), |at| at + step / 2)
}

/// Letters of neither language: the fast model sometimes writes a short or
/// noisy Amharic piece in another script.
fn foreign(text: &str) -> bool {
    let (mut ours, mut other) = (0, 0);
    for c in text.chars().filter(|c| c.is_alphabetic()) {
        if ethiopic(c.encode_utf8(&mut [0; 4])) || (c as u32) < 0x250 {
            ours += 1
        } else {
            other += 1
        }
    }
    other > ours
}

#[derive(Clone, Copy, PartialEq)]
enum Refusal {
    Login,
    Busy,
    /// Asking again gives the same answer.
    Wrong,
    /// An answer without text that is not "nobody spoke".
    Blank,
}
async fn ask(
    config: &Credentials,
    model: &str,
    samples: &[i16],
    limit: Duration,
) -> Result<String, Refusal> {
    let (token, project) = config.get().await.map_err(|e| {
        if e.code == "stt.googleLiveLoginRefused" {
            Refusal::Login
        } else {
            Refusal::Busy
        }
    })?;
    let url = format!("https://aiplatform.googleapis.com/v1/projects/{project}/locations/global/publishers/google/models/{model}:generateContent");
    #[cfg(test)]
    let url = if config.endpoint.is_empty() {
        url
    } else {
        format!("{}/{model}", config.endpoint)
    };
    let terms = config
        .scope
        .as_ref()
        .map(|s| s.vocabulary())
        .unwrap_or_default();
    let prompt = if terms.is_empty() {
        PROMPT.to_string()
    } else {
        format!(
            "{PROMPT} Spelling of names and terms, only if they are really said: {}.",
            terms[..terms.len().min(100)].join(", ")
        )
    };
    let mut settings = json!({"temperature": 0});
    if model == STRONG {
        settings["thinkingConfig"] = json!({"thinkingLevel": "low"});
    }
    let body = json!({"contents":[{"role":"user","parts":[{"inlineData":{"mimeType":"audio/wav","data":STANDARD.encode(wav(samples))}},{"text":prompt}]}],"generationConfig":settings});
    let response = client()
        .ok_or(Refusal::Busy)?
        .post(url)
        .bearer_auth(&token)
        .timeout(limit)
        .json(&body)
        .send()
        .await
        .map_err(|e| {
            log::warn!(
                "Google transcription not reached ({})",
                if e.is_timeout() {
                    "too slow"
                } else if e.is_connect() {
                    "no connection"
                } else {
                    "connection lost"
                }
            );
            Refusal::Busy
        })?;
    if !response.status().is_success() {
        let code = response.status().as_u16();
        log::warn!("Google transcription answered {code}");
        return Err(match code {
            401 => {
                config.invalidate(&token).await;
                Refusal::Login
            }
            403 => Refusal::Login,
            400 | 404 => Refusal::Wrong,
            _ => Refusal::Busy,
        });
    }
    let value: Value = response.json().await.map_err(|_| Refusal::Busy)?;
    let text: String = value
        .pointer("/candidates/0/content/parts")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|part| part["thought"] != true)
        .filter_map(|p| p["text"].as_str())
        .collect();
    if text.trim().is_empty() {
        let reason = value
            .pointer("/candidates/0/finishReason")
            .and_then(Value::as_str)
            .unwrap_or("none");
        if reason != "STOP" {
            log::warn!("Google transcription gave no text ({reason})");
            return Err(Refusal::Blank);
        }
    }
    Ok(text.split_whitespace().collect::<Vec<_>>().join(" "))
}
/// The connection test in Settings: half a second of silence.
pub(super) async fn check(config: &Credentials) -> Result<(), UserError> {
    config.get().await?;
    ask(config, FAST, &[0; 8000], Duration::from_secs(15))
        .await
        .map(|_| ())
        .or_else(|e| match e {
            Refusal::Blank => Ok(()),
            Refusal::Login => Err(refused()),
            Refusal::Busy | Refusal::Wrong => Err(connection_failed()),
        })
}
/// One client for the whole app run: a new connection per piece costs half a second.
fn client() -> Option<reqwest::Client> {
    static CLIENT: OnceLock<Option<reqwest::Client>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            crate::net::builder()
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .ok()
        })
        .clone()
}
/// One request, and a second one when the first is slow: now and then Google
/// takes ten seconds for what takes one.
async fn hear(config: &Credentials, samples: &[i16]) -> Result<String, Refusal> {
    let seconds = (samples.len() / 16_000) as u64;
    let limit = Duration::from_secs(8 + seconds / 2);
    let first = ask(config, FAST, samples, limit);
    tokio::pin!(first);
    if let Ok(answer) =
        tokio::time::timeout(Duration::from_millis(2500 + seconds * 100), &mut first).await
    {
        return answer;
    }
    let second = ask(config, FAST, samples, limit);
    tokio::pin!(second);
    tokio::select! {
        answer = &mut first => if answer.is_ok() { answer } else { second.await },
        answer = &mut second => if answer.is_ok() { answer } else { first.await },
    }
}
/// `trouble` is up while Google can't be reached.
async fn transcribe(
    config: Arc<Credentials>,
    samples: Arc<Vec<i16>>,
    trouble: Arc<AtomicBool>,
) -> Result<String, UserError> {
    tokio::time::timeout(GIVE_UP, keep_asking(config, samples, trouble))
        .await
        .unwrap_or_else(|_| Err(connection_failed()))
}
async fn keep_asking(
    config: Arc<Credentials>,
    samples: Arc<Vec<i16>>,
    trouble: Arc<AtomicBool>,
) -> Result<String, UserError> {
    let mut logins = 0;
    let mut wait = 300;
    loop {
        let mut heard = hear(&config, &samples).await;
        if heard == Err(Refusal::Blank) || heard.as_ref().is_ok_and(|text| foreign(text)) {
            heard = match ask(&config, STRONG, &samples, Duration::from_secs(20)).await {
                Ok(text) if foreign(&text) => Ok(String::new()),
                Err(Refusal::Blank) => Ok(String::new()),
                other => other,
            };
        }
        match heard {
            Ok(text) => {
                trouble.store(false, Relaxed);
                return Ok(text);
            }
            Err(Refusal::Wrong) => return Err(connection_failed()),
            // A token can expire, or a permission lag, in the middle of a call.
            Err(Refusal::Login) if logins == 4 => return Err(refused()),
            Err(Refusal::Login) => logins += 1,
            Err(_) => trouble.store(true, Relaxed),
        }
        tokio::time::sleep(Duration::from_millis(wait)).await;
        wait = (wait * 2).min(2000);
    }
}

/// A request that runs on its own and stops when nobody wants it any more.
struct Task<T>(tokio::task::JoinHandle<T>);
impl<T: Send + 'static> Task<T> {
    fn new(work: impl std::future::Future<Output = T> + Send + 'static) -> Self {
        Self(tokio::spawn(work))
    }
    async fn done(mut self) -> Option<T> {
        (&mut self.0).await.ok()
    }
}
impl<T> Drop for Task<T> {
    fn drop(&mut self) {
        self.0.abort();
    }
}
type Heard = Task<Result<String, UserError>>;

/// A correction often comes without the end mark, and a question without its mark is no question to the rest of the app.
fn keep_end_mark(first: &str, mut text: String) -> String {
    if let Some(mark) = first.trim_end().chars().last().filter(|c| "?፧!.።".contains(*c)) {
        if text.ends_with(char::is_alphanumeric) {
            text.push(mark);
        }
    }
    text
}
/// When the other side's newest line was spoken, over the listeners a device change replaces.
static NEWEST: AtomicU64 = AtomicU64::new(0);
/// A line that comes after a later one belongs in the transcript, but it is not what was just said.
fn in_time(newest: &AtomicU64, mut line: TranscriptResult) -> TranscriptResult {
    if newest.fetch_max(line.timestamp_ms, Relaxed) > line.timestamp_ms {
        line.turn = Some(TurnSignal::Replacement);
    }
    line
}

pub(super) async fn run(
    audio: mpsc::Receiver<(Vec<i16>, u64)>,
    muted: watch::Receiver<bool>,
    tx: mpsc::Sender<TranscriptResult>,
    party: String,
    app: Option<tauri::AppHandle>,
    config: Arc<Credentials>,
) {
    run_with(
        vad::create_sensitive(),
        audio,
        muted,
        tx,
        party,
        app,
        config,
    )
    .await
}
async fn run_with(
    vad: Box<dyn Vad>,
    mut audio: mpsc::Receiver<(Vec<i16>, u64)>,
    mut muted: watch::Receiver<bool>,
    tx: mpsc::Sender<TranscriptResult>,
    party: String,
    mut app: Option<tauri::AppHandle>,
    config: Arc<Credentials>,
) {
    let prefix = uuid::Uuid::new_v4();
    let line = |piece: &Piece, text: String, is_final: bool| TranscriptResult {
        language: Some(if amharic_text(&text) { "am" } else { "en" }.into()),
        text,
        is_final,
        confidence: 0.9,
        timestamp_ms: piece.start_ms,
        duration_ms: Some((piece.samples.len() / MS) as u64),
        speaker: Some(party.clone()),
        segment_id: Some(format!("google_{prefix}_{}", piece.id)),
        turn: (is_final && piece.ended).then_some(TurnSignal::End),
        ..TranscriptResult::clear_interim()
    };
    status(&app, &party, "connecting", None);
    let mut state = match tokio::time::timeout(LOGIN, config.get()).await {
        Ok(Ok(_)) => {
            status(&app, &party, "connected", None);
            "connected"
        }
        Ok(Err(error)) => {
            status(&app, &party, "error", Some(&error));
            "error"
        }
        Err(_) => {
            status(&app, &party, "reconnecting", None);
            "reconnecting"
        }
    };
    // Tests share one process and make up their own times.
    let in_time = |line| {
        if config.scope.is_some() && party != "You" {
            in_time(&NEWEST, line)
        } else {
            line
        }
    };
    let mut cutter = Cutter::new(vad);
    let mut arrived = tokio::time::Instant::now();
    let mut jobs = FuturesUnordered::new();
    // Lines come out in the order they were spoken: an answer waits here for the ones before it.
    let mut waiting: BTreeMap<u64, (Piece, Option<Option<Result<String, UserError>>>)> =
        BTreeMap::new();
    let mut fixes = FuturesUnordered::new();
    let mut early: Option<(u64, usize, Heard)> = None;
    let mut preview: Option<(Piece, Heard)> = None;
    let mut previewed = (0, 0);
    let mut shown: HashMap<u64, TranscriptResult> = HashMap::new();
    let trouble = Arc::new(AtomicBool::new(false));
    let mut checked = tokio::time::Instant::now();
    let mut open = true;
    let mut ended = None;
    let mut tick = tokio::time::interval(Duration::from_millis(100));
    loop {
        if checked.elapsed() > Duration::from_secs(1) {
            checked = tokio::time::Instant::now();
            if config.scope.as_ref().is_some_and(|scope| !scope.current()) {
                break;
            }
            if trouble.load(Relaxed) && state == "connected" {
                state = "reconnecting";
                status(&app, &party, state, None);
            }
        }
        // The last corrections get a moment, but never hold up the end of a call.
        if !open && ended.is_none() {
            ended = Some(tokio::time::Instant::now());
            // From here on the side may already have a new listener, whose status counts.
            status(&app, &party, "disconnected", None);
            app = None;
        }
        // Time is up: what is still missing no longer holds back what is here.
        let late = ended.is_some_and(|at| at.elapsed() > LAST);
        while waiting
            .first_key_value()
            .is_some_and(|(_, (_, heard))| late || heard.is_some())
        {
            let Some((_, (piece, heard))) = waiting.pop_first() else {
                break;
            };
            let was_shown = shown.remove(&piece.id);
            match heard.flatten() {
                Some(Ok(text)) => {
                    if state != "connected" {
                        state = "connected";
                        status(&app, &party, state, None);
                    }
                    if !text.is_empty() {
                        let result = in_time(line(&piece, text, true));
                        let _ = tx.send(result.clone()).await;
                        if amharic_text(&result.text) {
                            let config = config.clone();
                            fixes.push(
                                Task::new(async move {
                                    let text = ask(
                                        &config,
                                        STRONG,
                                        &piece.samples,
                                        Duration::from_secs(25),
                                    )
                                    .await
                                    .ok()?;
                                    (amharic_text(&text) && !foreign(&text)).then(|| {
                                        TranscriptResult {
                                            text: keep_end_mark(&result.text, text),
                                            turn: Some(TurnSignal::Replacement),
                                            ..result
                                        }
                                    })
                                })
                                .done(),
                            );
                        }
                    } else if was_shown.is_some() {
                        let _ = tx
                            .send(TranscriptResult {
                                turn: Some(TurnSignal::Removed),
                                ..line(&piece, String::new(), true)
                            })
                            .await;
                    }
                }
                other => {
                    // Most of the line was already heard for the preview: better than nothing.
                    if let Some(heard) = was_shown {
                        let _ = tx
                            .send(in_time(TranscriptResult {
                                is_final: true,
                                ..heard
                            }))
                            .await;
                    }
                    state = "error";
                    let error = match other {
                        Some(Err(e)) => e,
                        _ => connection_failed(),
                    };
                    status(&app, &party, state, Some(&error));
                }
            }
        }
        if late
            || waiting.is_empty()
                && ended.is_some_and(|at| fixes.is_empty() || at.elapsed() > Duration::from_secs(3))
        {
            break;
        }
        let cuts = tokio::select! {
            chunk = audio.recv(), if open => match chunk {
                // Also after a mute: nothing captured while muted gets into the queue.
                Some((samples, end_ms)) => { arrived = tokio::time::Instant::now(); cutter.push(&samples, end_ms) }
                None => { open = false; cutter.flush() }
            },
            changed = muted.changed(), if open => {
                if changed.is_err() { open = false; }
                if state == "connected" { status(&app, &party, if *muted.borrow() { "paused" } else { "connected" }, None); }
                // What was said before the mute still counts.
                if *muted.borrow() || !open { cutter.flush() } else { vec![] }
            },
            Some((id, heard)) = jobs.next(), if !jobs.is_empty() => {
                if let Some(slot) = waiting.get_mut(&id) { slot.1 = Some(heard); }
                vec![]
            }
            Some(fix) = fixes.next(), if !fixes.is_empty() => {
                if let Some(result) = fix.flatten() { let _ = tx.send(result).await; }
                vec![]
            }
            text = async { (&mut preview.as_mut().unwrap().1.0).await }, if preview.is_some() => {
                let (piece, _) = preview.take().unwrap();
                if let Ok(Ok(text)) = text {
                    // Its final may be out already.
                    if piece.id == cutter.current() && !text.is_empty() {
                        let heard = line(&piece, text, false);
                        shown.insert(piece.id, heard.clone());
                        let _ = tx.send(heard).await;
                    }
                }
                vec![]
            }
            _ = tick.tick() => if open { cutter.tick(cutter.heard_ms + arrived.elapsed().as_millis() as u64) } else { vec![] },
        };
        for cut in cuts {
            match cut {
                Cut::Early(piece) => {
                    early = Some((
                        piece.id,
                        piece.samples.len(),
                        Task::new(transcribe(config.clone(), piece.samples, trouble.clone())),
                    ))
                }
                Cut::Done(piece) => {
                    let ready = early.take().filter(|(id, length, _)| {
                        *id == piece.id && length.abs_diff(piece.samples.len()) <= 200 * MS
                    });
                    let job = ready.map_or_else(
                        || {
                            Task::new(transcribe(
                                config.clone(),
                                piece.samples.clone(),
                                trouble.clone(),
                            ))
                        },
                        |(_, _, job)| job,
                    );
                    let id = piece.id;
                    waiting.insert(id, (piece, None));
                    jobs.push(async move { (id, job.done().await) });
                }
            }
        }
        if preview.is_none() && open {
            let after = if previewed.0 == cutter.current() {
                previewed.1 + PREVIEW.max(previewed.1 / 2)
            } else {
                PREVIEW
            };
            if let Some(piece) = cutter.speaking(after) {
                previewed = (piece.id, piece.samples.len());
                let config = config.clone();
                let samples = piece.samples.clone();
                preview = Some((
                    piece,
                    Task::new(async move {
                        ask(&config, FAST, &samples, Duration::from_secs(8))
                            .await
                            .map_err(|_| connection_failed())
                            .map(|t| if foreign(&t) { String::new() } else { t })
                    }),
                ));
            }
        }
    }
    status(&app, &party, "disconnected", None);
}

#[cfg(test)]
#[path = "pieces_tests.rs"]
mod tests;
