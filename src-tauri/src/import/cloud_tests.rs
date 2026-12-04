use std::sync::atomic::{AtomicUsize, Ordering};

use super::super::chunking::{BYTES_PER_SECOND, WAV_HEADER};
use super::super::mock_http::{serve, Reply};
use super::*;

fn no_stop() -> Result<(), JobError> {
    Ok(())
}

fn tone(secs: f64, amplitude: f64) -> Vec<i16> {
    (0..(16_000.0 * secs) as usize).map(|n| ((n as f64 * 0.3).sin() * amplitude) as i16).collect()
}

fn dg(base: &str) -> DeepgramRequest {
    DeepgramRequest { base_url: base.to_string(), api_key: "test-key".into(), model: "nova-3".into(), language: "en-US".into(), keyterms: vec!["NexQ".into(), "Kubernetes".into()] }
}

fn whisper_req(base: &str) -> WhisperRequest {
    WhisperRequest {
        service: "Groq".into(),
        base_url: format!("{base}/openai/v1"),
        api_key: "test-key".into(),
        model: "whisper-large-v3-turbo".into(),
        language: Some("en".into()),
        prompt: "NexQ, Kubernetes".into(),
        retry_base: Duration::from_millis(5),
    }
}

const DG_UTTERANCES: &str = r#"{"results":{"utterances":[
  {"start":0.5,"end":3.25,"confidence":0.98,"channel":0,"transcript":"Hello everyone, welcome.","speaker":0,"id":"a"},
  {"start":3.6,"end":6.0,"confidence":0.97,"channel":0,"transcript":"Thanks for having me.","speaker":1,"id":"b"},
  {"start":6.1,"end":6.3,"confidence":0.5,"channel":0,"transcript":"  ","speaker":1,"id":"c"}
]}}"#;

#[test]
fn the_deepgram_address_asks_for_diarization_utterances_and_the_keyterms() {
    let url = dg("https://api.deepgram.com").url();
    assert!(url.starts_with("https://api.deepgram.com/v1/listen?"), "{url}");
    for want in ["model=nova-3", "punctuate=true", "smart_format=true", "diarize=true", "utterances=true", "language=en-US", "keyterm=NexQ", "keyterm=Kubernetes"] {
        assert!(url.contains(want), "{want} missing from {url}");
    }
    // A trailing slash on the base does not double up; a term with spaces is encoded.
    let mut req = dg("http://127.0.0.1:9/");
    req.keyterms = vec!["Acme Corp".into()];
    assert!(req.url().starts_with("http://127.0.0.1:9/v1/listen?"));
    assert!(req.url().contains("keyterm=Acme%20Corp"), "{}", req.url());
}

#[test]
fn automatic_language_is_multi_on_nova_3_and_detected_on_older_models() {
    let mut req = dg("https://x");
    req.language = "auto".into();
    assert!(req.url().contains("language=multi"), "{}", req.url());
    req.model = "nova-2".into();
    let url = req.url();
    assert!(url.contains("detect_language=true") && !url.contains("language=multi"), "{url}");
    req.language = "fr-FR".into();
    assert!(req.url().contains("language=fr"), "{}", req.url());
}

#[test]
fn deepgram_utterances_become_lines_with_one_based_speakers() {
    let lines = parse_deepgram(DG_UTTERANCES).unwrap();
    assert_eq!(lines.len(), 2, "the blank utterance is dropped");
    assert_eq!(lines[0], FileSegment { start_ms: 500, end_ms: 3250, text: "Hello everyone, welcome.".into(), speaker: Some(1) });
    assert_eq!((lines[1].start_ms, lines[1].speaker), (3600, Some(2)));
}

#[test]
fn without_utterances_the_words_are_grouped_by_speaker_and_by_pause() {
    let body = r#"{"results":{"channels":[{"alternatives":[{"words":[
      {"word":"hi","punctuated_word":"Hi","start":0.0,"end":0.3,"speaker":0},
      {"word":"there","punctuated_word":"there.","start":0.35,"end":0.7,"speaker":0},
      {"word":"hello","punctuated_word":"Hello","start":0.8,"end":1.1,"speaker":1},
      {"word":"again","punctuated_word":"again","start":1.15,"end":1.5,"speaker":1},
      {"word":"later","punctuated_word":"Later","start":4.0,"end":4.4,"speaker":1}
    ]}]}]}}"#;
    let lines = parse_deepgram(body).unwrap();
    assert_eq!(lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["Hi there.", "Hello again", "Later"]);
    assert_eq!(lines.iter().map(|l| l.speaker).collect::<Vec<_>>(), [Some(1), Some(2), Some(2)]);
    assert_eq!((lines[2].start_ms, lines[2].end_ms), (4000, 4400));
}

#[test]
fn a_deepgram_answer_that_is_not_a_transcript_is_an_error() {
    assert!(parse_deepgram("<html>").is_err());
    assert!(parse_deepgram(r#"{"error":"x"}"#).is_err());
    assert!(parse_deepgram(r#"{"results":{"utterances":[],"channels":[]}}"#).unwrap().is_empty());
}

#[tokio::test]
async fn deepgram_gets_the_file_with_the_key_and_gives_back_the_speakers() {
    let mock = serve(|_, _| Reply::json(200, DG_UTTERANCES)).await;
    let samples = tone(2.0, 4000.0);
    let opus = crate::audio::encoder::encode_mono_samples_to_opus(&samples).unwrap();
    let lines = deepgram(&crate::net::client(), &dg(&mock.base), opus.clone(), &no_stop, &|_| {}).await.unwrap();
    assert_eq!(lines.len(), 2);
    assert_eq!(mock.count(), 1);
    let sent = mock.request(0);
    assert_eq!(sent.method, "POST");
    assert!(sent.target.starts_with("/v1/listen?") && sent.target.contains("diarize=true") && sent.target.contains("keyterm=NexQ"), "{}", sent.target);
    assert_eq!(sent.headers.get("authorization").map(String::as_str), Some("Token test-key"));
    assert_eq!(sent.headers.get("content-type").map(String::as_str), Some("audio/ogg"));
    assert_eq!(&sent.body[..4], b"OggS", "the audio is sent as Ogg Opus");
    assert_eq!(sent.body, opus);
}

#[tokio::test]
async fn deepgram_refusals_say_what_to_do() {
    let bad_key = serve(|_, _| Reply::json(401, r#"{"err_code":"INVALID_AUTH"}"#)).await;
    let err = deepgram(&crate::net::client(), &dg(&bad_key.base), vec![0; 100], &no_stop, &|_| {}).await.unwrap_err();
    assert_eq!(err, JobError::Failed(UserError::new("import.serviceKeyRejected").with("service", "Deepgram")));
    let broke = serve(|_, _| Reply::json(402, "{}")).await;
    let JobError::Failed(m) = deepgram(&crate::net::client(), &dg(&broke.base), vec![0; 100], &no_stop, &|_| {}).await.unwrap_err() else { panic!() };
    assert!(m.message.contains("no credit"), "{m}");
    let odd = serve(|_, _| Reply::json(400, r#"{"err_msg":"Corrupt audio"}"#)).await;
    let JobError::Failed(m) = deepgram(&crate::net::client(), &dg(&odd.base), vec![0; 100], &no_stop, &|_| {}).await.unwrap_err() else { panic!() };
    assert!(m.message.contains("400") && m.message.contains("Corrupt audio"), "{m}");
}

#[tokio::test]
async fn an_unreachable_provider_is_named() {
    let err = deepgram(&crate::net::client(), &dg("http://127.0.0.1:1"), vec![0; 10], &no_stop, &|_| {}).await.unwrap_err();
    let JobError::Failed(m) = err else { panic!() };
    assert!(m.message.starts_with("Could not reach Deepgram"), "{m}");
}

#[test]
fn whisper_lines_are_moved_to_where_their_piece_starts() {
    let body = r#"{"text":"a b","segments":[
      {"start":0.0,"end":2.5,"text":" First line.","no_speech_prob":0.01,"avg_logprob":-0.2},
      {"start":2.5,"end":4.0,"text":" Second line.","no_speech_prob":0.02,"avg_logprob":-0.3},
      {"start":4.0,"end":9.0,"text":" Thank you.","no_speech_prob":0.97,"avg_logprob":-1.4}
    ]}"#;
    let lines = parse_whisper(body, 600_000, 10_000).unwrap();
    assert_eq!(lines.len(), 2, "a line the model itself marks as no speech is dropped");
    assert_eq!((lines[0].start_ms, lines[0].end_ms, lines[0].text.as_str()), (600_000, 602_500, "First line."));
    assert_eq!(lines[1].start_ms, 602_500);
    assert!(lines.iter().all(|l| l.speaker.is_none()));
}

#[test]
fn a_server_that_only_sends_text_gives_one_line_over_the_piece() {
    let lines = parse_whisper(r#"{"text":" Just some words. "}"#, 30_000, 12_000).unwrap();
    assert_eq!(lines, vec![FileSegment { start_ms: 30_000, end_ms: 42_000, text: "Just some words.".into(), speaker: None }]);
    assert!(parse_whisper(r#"{"text":"  "}"#, 0, 1000).unwrap().is_empty());
    assert!(parse_whisper("not json", 0, 1).is_err());
    assert!(parse_whisper(r#"{"language":"en"}"#, 0, 1).is_err());
}

fn segment_reply(index: usize) -> Reply {
    Reply::json(200, &format!(r#"{{"text":"x","segments":[{{"start":1.0,"end":3.0,"text":" Piece {index} speaks.","no_speech_prob":0.0,"avg_logprob":-0.1}}]}}"#))
}

#[tokio::test]
async fn a_long_file_goes_up_in_pieces_and_the_times_run_on_from_piece_to_piece() {
    let mock = serve(|_, n| segment_reply(n)).await;
    let samples = tone(50.0, 4000.0);
    let limit = WAV_HEADER + 20 * BYTES_PER_SECOND;
    let progress = std::sync::Mutex::new(Vec::<f64>::new());
    let lines = whisper(&crate::net::client(), &whisper_req(&mock.base), &samples, limit, &no_stop, &|p| progress.lock().unwrap().push(p)).await.unwrap();

    assert_eq!(mock.count(), 3, "20 s + 20 s + 10 s");
    assert_eq!(lines.len(), 3);
    let starts: Vec<u64> = lines.iter().map(|l| l.start_ms).collect();
    // Each piece starts where the one before ended (about 20 s apart; the cut moves a little for a quiet moment) and the line is 1 s in.
    assert!(starts.windows(2).all(|w| w[1] > w[0]), "strictly increasing: {starts:?}");
    assert_eq!(starts[0], 1000);
    assert!((starts[1] as i64 - 21_000).abs() <= 2500, "{starts:?}");
    assert!((starts[2] as i64 - 41_000).abs() <= 5000, "{starts:?}");
    let seen = progress.lock().unwrap().clone();
    assert!(seen.windows(2).all(|w| w[0] <= w[1]) && *seen.last().unwrap() == 1.0, "{seen:?}");

    let first = mock.request(0);
    assert_eq!(first.target, "/openai/v1/audio/transcriptions");
    assert_eq!(first.headers.get("authorization").map(String::as_str), Some("Bearer test-key"));
    let form = first.body_text();
    for field in ["name=\"model\"", "whisper-large-v3-turbo", "verbose_json", "timestamp_granularities[]", "name=\"language\"", "name=\"prompt\"", "NexQ, Kubernetes", "audio.wav"] {
        assert!(form.contains(field), "{field} missing from the form");
    }
    // Every piece is under the limit.
    for i in 0..3 {
        assert!(mock.request(i).body.len() <= limit + 2000, "piece {i} is {} bytes", mock.request(i).body.len());
    }
}

#[tokio::test]
async fn a_rate_limit_is_waited_out_and_the_piece_goes_again() {
    let mock = serve(|_, n| if n == 0 { Reply::json(429, r#"{"error":"slow down"}"#).with_header("Retry-After", "0") } else { segment_reply(n) }).await;
    let samples = tone(5.0, 4000.0);
    let lines = whisper(&crate::net::client(), &whisper_req(&mock.base), &samples, UPLOAD_LIMIT_BYTES, &no_stop, &|_| {}).await.unwrap();
    assert_eq!(mock.count(), 2);
    assert_eq!(lines.len(), 1);
}

#[tokio::test]
async fn a_service_that_keeps_failing_gives_up_with_a_reason() {
    let mock = serve(|_, _| Reply::json(503, "down")).await;
    let err = whisper(&crate::net::client(), &whisper_req(&mock.base), &tone(5.0, 4000.0), UPLOAD_LIMIT_BYTES, &no_stop, &|_| {}).await.unwrap_err();
    let JobError::Failed(m) = err else { panic!() };
    assert!(m.message.starts_with("Groq had a problem on its side"), "{m}");
    assert_eq!(mock.count(), 4, "one try and three retries");
}

#[tokio::test]
async fn a_refused_key_stops_at_once() {
    let mock = serve(|_, _| Reply::json(401, r#"{"error":{"message":"Invalid API Key"}}"#)).await;
    let err = whisper(&crate::net::client(), &whisper_req(&mock.base), &tone(5.0, 4000.0), UPLOAD_LIMIT_BYTES, &no_stop, &|_| {}).await.unwrap_err();
    assert_eq!(err, JobError::Failed(UserError::new("import.serviceKeyRejected").with("service", "Groq")));
    assert_eq!(mock.count(), 1);
}

#[tokio::test]
async fn a_model_that_cannot_give_segments_is_asked_for_plain_json_from_then_on() {
    let mock = serve(|req, n| {
        if req.body_text().contains("verbose_json") {
            Reply::json(400, r#"{"error":{"message":"response_format 'verbose_json' is not compatible with model gpt-4o-transcribe"}}"#)
        } else {
            Reply::json(200, &format!(r#"{{"text":"Words of piece {n}."}}"#))
        }
    })
    .await;
    let samples = tone(30.0, 4000.0);
    let mut req = whisper_req(&mock.base);
    req.service = "OpenAI".into();
    let lines = whisper(&crate::net::client(), &req, &samples, WAV_HEADER + 20 * BYTES_PER_SECOND, &no_stop, &|_| {}).await.unwrap();
    assert_eq!(lines.len(), 2);
    assert_eq!(mock.count(), 3, "the first piece twice (refused, then json), the second once");
    assert!(!mock.request(2).body_text().contains("verbose_json"), "the second piece does not ask again");
    assert_eq!(lines[1].start_ms, lines[0].end_ms, "the pieces touch, so the lines do");
}

#[tokio::test]
async fn silent_pieces_are_not_sent() {
    let mock = serve(|_, n| segment_reply(n)).await;
    let mut samples = vec![0i16; 16_000 * 20];
    samples.extend(tone(5.0, 4000.0));
    let lines = whisper(&crate::net::client(), &whisper_req(&mock.base), &samples, WAV_HEADER + 20 * BYTES_PER_SECOND, &no_stop, &|_| {}).await.unwrap();
    assert_eq!(mock.count(), 1, "only the piece with sound");
    assert_eq!(lines.len(), 1);
    assert!(lines[0].start_ms >= 19_000, "{}", lines[0].start_ms);
}

#[tokio::test]
async fn a_server_without_a_key_gets_no_authorization_header_and_no_language_when_unset() {
    let mock = serve(|_, n| segment_reply(n)).await;
    let mut req = whisper_req(&mock.base);
    req.api_key = String::new();
    req.language = None;
    req.prompt = String::new();
    whisper(&crate::net::client(), &req, &tone(3.0, 4000.0), UPLOAD_LIMIT_BYTES, &no_stop, &|_| {}).await.unwrap();
    let sent = mock.request(0);
    assert!(!sent.headers.contains_key("authorization"));
    let form = sent.body_text();
    assert!(!form.contains("name=\"language\"") && !form.contains("name=\"prompt\""), "left out when unset");
}

#[tokio::test]
async fn cancelling_between_pieces_stops_the_upload() {
    let mock = serve(|_, n| segment_reply(n)).await;
    let polls = AtomicUsize::new(0);
    let check = || {
        // The first piece goes through; by the second the user has cancelled.
        if polls.fetch_add(1, Ordering::SeqCst) >= 3 {
            Err(JobError::Cancelled)
        } else {
            Ok(())
        }
    };
    let err = whisper(&crate::net::client(), &whisper_req(&mock.base), &tone(50.0, 4000.0), WAV_HEADER + 20 * BYTES_PER_SECOND, &check, &|_| {}).await.unwrap_err();
    assert_eq!(err, JobError::Cancelled);
    assert!(mock.count() < 3, "{} requests", mock.count());
}
