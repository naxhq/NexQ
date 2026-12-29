use super::*;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

/// Loud is speech.
struct Loud;
impl Vad for Loud {
    fn push_window(&mut self, window: &[f32]) -> bool {
        window.iter().any(|s| s.abs() > 0.05)
    }
    fn reset(&mut self) {}
    fn name(&self) -> &'static str {
        "loud"
    }
}
fn sound(ms: usize) -> Vec<i16> {
    vec![8000; ms * MS]
}
fn quiet(ms: usize) -> Vec<i16> {
    vec![0; ms * MS]
}
/// Feeds 100 ms blocks from t = 0 and returns the finished pieces and the number of early ones.
fn cut(audio: &[i16]) -> (Vec<Piece>, usize) {
    let mut cutter = Cutter::new(Box::new(Loud));
    let (mut done, mut early) = (vec![], 0);
    let mut take = |cuts: Vec<Cut>| {
        for c in cuts {
            match c {
                Cut::Done(p) => done.push(p),
                Cut::Early(_) => early += 1,
            }
        }
    };
    for (i, block) in audio.chunks(1600).enumerate() {
        take(cutter.push(block, 1_000_000 + (i as u64 + 1) * 100));
    }
    take(cutter.flush());
    (done, early)
}

#[test]
fn a_pause_ends_a_piece_and_keeps_its_time() {
    let (pieces, _) = cut(&[
        quiet(1000),
        sound(2000),
        quiet(1000),
        sound(1500),
        quiet(1000),
    ]
    .concat());
    assert_eq!(pieces.len(), 2);
    assert!(pieces.iter().all(|p| p.ended));
    assert!(
        pieces[0].start_ms.abs_diff(1_000_700) <= 64,
        "{}",
        pieces[0].start_ms
    );
    assert!(
        pieces[1].start_ms.abs_diff(1_003_700) <= 64,
        "{}",
        pieces[1].start_ms
    );
    assert!((pieces[0].samples.len() / MS).abs_diff(2500) <= 64);
}
#[test]
fn a_short_breath_does_not_end_a_piece_and_a_click_is_no_piece() {
    let (pieces, early) = cut(&[sound(1000), quiet(500), sound(1000), quiet(1000)].concat());
    assert_eq!((pieces.len(), early), (1, 2));
    assert!(cut(&[quiet(500), sound(60), quiet(1000)].concat())
        .0
        .is_empty());
}
#[test]
fn long_speech_is_cut_at_the_quietest_place_and_loses_nothing() {
    let audio = [
        sound(18_000),
        vec![1000; 200 * MS],
        sound(9_000),
        quiet(1000),
    ]
    .concat();
    let (pieces, _) = cut(&audio);
    assert_eq!(pieces.len(), 2);
    assert!(!pieces[0].ended && pieces[1].ended);
    assert!((pieces[0].samples.len() / MS).abs_diff(18_100) <= 100);
    assert_eq!(
        pieces[0].start_ms + (pieces[0].samples.len() / MS) as u64,
        pieces[1].start_ms
    );
}
#[test]
fn a_device_that_goes_silent_by_sending_nothing_ends_the_piece() {
    let mut cutter = Cutter::new(Box::new(Loud));
    assert!(cutter.push(&sound(1000), 1000).is_empty());
    assert!(cutter.tick(1500).is_empty());
    assert!(matches!(cutter.tick(1800)[..], [Cut::Done(_)]));
    cutter.push(&sound(1000), 5000);
    assert!(matches!(
        cutter.push(&sound(1000), 9000)[..],
        [Cut::Done(_)]
    ));
}
#[test]
fn only_other_scripts_are_foreign() {
    assert!(foreign("താവക്കി ഈ അഗ്രോ കെമിക്കൽ"));
    assert!(
        !foreign("ሰላም team, 12 tasks") && !foreign("Café, okay?") && !foreign("") && !foreign("42")
    );
}

/// Answers each request with the next reply (status, text, delay ms); returns the paths asked for.
async fn google(
    replies: Vec<(u16, &'static str, u64)>,
) -> (Arc<Credentials>, tokio::task::JoinHandle<Vec<String>>) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let endpoint = format!("http://{}", listener.local_addr().unwrap());
    let server = tokio::spawn(async move {
        let mut answers = Vec::new();
        for (code, text, delay) in replies {
            let (mut tcp, _) = listener.accept().await.unwrap();
            answers.push(tokio::spawn(async move {
                let mut request = Vec::new();
                let mut buffer = vec![0; 65536];
                loop {
                    let n = tcp.read(&mut buffer).await.unwrap_or(0);
                    if n == 0 { break; }
                    request.extend_from_slice(&buffer[..n]);
                    let Some(end) = request.windows(4).position(|w| w == b"\r\n\r\n") else { continue };
                    let head = String::from_utf8_lossy(&request[..end]).to_lowercase();
                    let length: usize = head.split("content-length: ").nth(1).and_then(|s| s.split("\r\n").next()).unwrap().parse().unwrap();
                    if request.len() >= end + 4 + length { break; }
                }
                tokio::time::sleep(Duration::from_millis(delay)).await;
                let body = json!({"candidates":[{"content":{"parts":[{"text":text}]},"finishReason":if text.is_empty() && code == 200 && delay == 1 { "SAFETY" } else { "STOP" }}]}).to_string();
                let _ = tcp.write_all(format!("HTTP/1.1 {code} X\r\ncontent-type: application/json\r\nconnection: close\r\ncontent-length: {}\r\n\r\n{body}", body.len()).as_bytes()).await;
                String::from_utf8_lossy(&request).split_whitespace().nth(1).unwrap_or("").to_string()
            }));
        }
        let mut paths = Vec::new();
        for a in answers {
            paths.push(a.await.unwrap());
        }
        paths
    });
    (super::super::tests::fake_credentials(endpoint), server)
}
#[tokio::test]
async fn a_failed_request_is_tried_again_and_loses_nothing() {
    let (config, server) = google(vec![(503, "", 0), (200, " What is  blocking us? ", 0)]).await;
    assert_eq!(
        transcribe(config, Arc::new(sound(500)), Arc::default())
            .await
            .unwrap(),
        "What is blocking us?"
    );
    assert_eq!(server.await.unwrap(), ["/gemini-3.5-transcribe"; 2]);
}
#[tokio::test]
async fn a_blocked_answer_or_a_short_permission_lag_loses_nothing() {
    // The delay of 1 marks an answer that was blocked, not silence.
    let (config, _server) = google(vec![
        (403, "", 0),
        (200, "", 1),
        (503, "", 0),
        (200, "", 1),
        (200, "Who fixes it?", 0),
    ])
    .await;
    assert_eq!(
        transcribe(config, Arc::new(sound(500)), Arc::default())
            .await
            .unwrap(),
        "Who fixes it?"
    );
}
#[tokio::test]
async fn a_request_google_will_never_take_does_not_hold_the_next_lines() {
    let (config, _server) = google(vec![(400, "", 0), (200, "Next.", 0)]).await;
    let lines = listen(
        config,
        [sound(1000), quiet(1000), sound(1000), quiet(1000)].concat(),
        false,
    )
    .await;
    assert_eq!(
        lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(),
        ["Next."]
    );
}
#[tokio::test]
async fn an_unreachable_google_never_holds_the_end_of_a_call() {
    let (config, _server) = google(vec![(503, "", 0)]).await;
    let start = std::time::Instant::now();
    assert!(listen(config, sound(1000), false).await.is_empty());
    assert!(
        start.elapsed() < Duration::from_secs(11),
        "{:?}",
        start.elapsed()
    );
}
#[test]
fn single_noises_do_not_hide_a_pause() {
    let audio = [
        sound(1000),
        quiet(224),
        sound(30),
        quiet(224),
        sound(30),
        quiet(300),
        sound(1000),
        quiet(1000),
    ]
    .concat();
    assert_eq!(cut(&audio).0.len(), 2);
}
#[test]
fn a_pause_that_crosses_the_longest_length_ends_the_piece_there() {
    let (pieces, _) = cut(&[sound(19_600), quiet(2000), sound(1000), quiet(1000)].concat());
    assert_eq!(
        pieces.iter().map(|p| p.ended).collect::<Vec<_>>(),
        [true, true]
    );
}
#[tokio::test]
async fn a_slow_answer_is_overtaken_by_a_second_request() {
    let (config, _server) = google(vec![(200, "late", 9000), (200, "in time", 0)]).await;
    let began = std::time::Instant::now();
    assert_eq!(
        transcribe(config, Arc::new(sound(500)), Arc::default())
            .await
            .unwrap(),
        "in time"
    );
    assert!(began.elapsed() < Duration::from_secs(5));
}

/// Speech blocks fed through the whole listener, as fast as it takes them.
async fn listen(
    config: Arc<Credentials>,
    audio: Vec<i16>,
    mute_at_end: bool,
) -> Vec<TranscriptResult> {
    let (feed, blocks) = mpsc::channel(500);
    let (mute, muted) = watch::channel(false);
    let (tx, mut lines) = mpsc::channel(500);
    let task = tokio::spawn(run_with(
        Box::new(Loud),
        blocks,
        muted,
        tx,
        "Them".into(),
        None,
        config,
    ));
    for (i, block) in audio.chunks(1600).enumerate() {
        let end_ms = 1_000_000 + (i as u64 + 1) * 100;
        feed.send((block.to_vec(), end_ms)).await.unwrap();
    }
    if mute_at_end {
        tokio::time::sleep(Duration::from_millis(200)).await;
        mute.send(true).unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await;
    }
    drop(feed);
    tokio::time::timeout(Duration::from_secs(12), task)
        .await
        .expect("the listener ends")
        .unwrap();
    let mut out = vec![];
    while let Some(line) = lines.recv().await {
        out.push(line);
    }
    out
}
#[tokio::test]
async fn lines_keep_the_spoken_order_and_have_their_own_ids() {
    // The first answer is the slowest one.
    let (config, _server) = google(vec![(200, "First.", 700), (200, "Second?", 0)]).await;
    let lines = listen(
        config,
        [sound(1000), quiet(1000), sound(1000), quiet(1000)].concat(),
        false,
    )
    .await;
    assert_eq!(
        lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(),
        ["First.", "Second?"]
    );
    assert_ne!(lines[0].segment_id, lines[1].segment_id);
    assert!(lines.iter().all(|l| l.is_final
        && l.turn == Some(TurnSignal::End)
        && l.language.as_deref() == Some("en")));
}
#[tokio::test]
async fn a_line_that_never_comes_does_not_take_the_later_ones_with_it_at_the_end() {
    // Both requests for the first line hang; the second line is there.
    let (config, _server) = google(vec![
        (200, "Never.", 60_000),
        (200, "Second?", 0),
        (200, "Never.", 60_000),
    ])
    .await;
    let lines = listen(
        config,
        [sound(1000), quiet(1000), sound(1000), quiet(1000)].concat(),
        false,
    )
    .await;
    assert_eq!(
        lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(),
        ["Second?"]
    );
}
#[tokio::test]
async fn the_same_words_said_twice_are_two_lines() {
    let (config, _server) = google(vec![(200, "Okay.", 0), (200, "Okay.", 0)]).await;
    assert_eq!(
        listen(
            config,
            [sound(500), quiet(1000), sound(500), quiet(1000)].concat(),
            false
        )
        .await
        .len(),
        2
    );
}
#[tokio::test]
async fn amharic_is_shown_at_once_and_corrected_on_the_same_line() {
    let (config, server) = google(vec![(200, "ችግሩ ምንድ ነው", 0), (200, "ችግሩ ምንድን ነው?", 300)]).await;
    let lines = listen(config, [sound(1000), quiet(1000)].concat(), false).await;
    assert_eq!(lines.len(), 2);
    assert_eq!(
        (lines[0].turn, lines[1].turn),
        (Some(TurnSignal::End), Some(TurnSignal::Replacement))
    );
    assert_eq!(
        (lines[1].text.as_str(), lines[1].language.as_deref()),
        ("ችግሩ ምንድን ነው?", Some("am"))
    );
    assert_eq!(lines[0].segment_id, lines[1].segment_id);
    assert_eq!(
        server.await.unwrap(),
        ["/gemini-3.5-transcribe", "/gemini-4-argon"]
    );
}
#[tokio::test]
async fn words_before_a_mute_are_kept_and_noise_gives_no_line() {
    let (config, _server) = google(vec![(200, "Before the mute.", 0)]).await;
    assert_eq!(
        listen(config, sound(1000), true).await[0].text,
        "Before the mute."
    );
    let (config, _server) = google(vec![(200, "", 0)]).await;
    assert!(listen(config, [sound(500), quiet(1000)].concat(), false)
        .await
        .is_empty());
}
#[tokio::test]
async fn what_waited_in_the_queue_survives_a_mute_and_keeps_its_time() {
    let (config, _server) = google(vec![(200, "Before the mute.", 0)]).await;
    let (feed, blocks) = mpsc::channel(500);
    let (mute, muted) = watch::channel(false);
    let (tx, mut lines) = mpsc::channel(500);
    for i in 1..=10 {
        feed.send((sound(100), 1_000_000 + i * 100)).await.unwrap();
    }
    mute.send(true).unwrap();
    let task = tokio::spawn(run_with(
        Box::new(Loud),
        blocks,
        muted,
        tx,
        "Them".into(),
        None,
        config,
    ));
    let line = tokio::time::timeout(Duration::from_secs(5), lines.recv())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(line.text, "Before the mute.");
    assert!(
        line.timestamp_ms.abs_diff(1_000_000) <= 64,
        "{}",
        line.timestamp_ms
    );
    drop(feed);
    task.await.unwrap();
}
#[test]
fn a_line_that_comes_after_a_later_one_is_not_what_was_just_said() {
    let newest = AtomicU64::new(0);
    let line = |timestamp_ms| TranscriptResult {
        timestamp_ms,
        is_final: true,
        turn: Some(TurnSignal::End),
        ..TranscriptResult::clear_interim()
    };
    assert_eq!(in_time(&newest, line(5_000)).turn, Some(TurnSignal::End));
    assert_eq!(
        in_time(&newest, line(2_000)).turn,
        Some(TurnSignal::Replacement)
    );
    assert_eq!(in_time(&newest, line(6_000)).turn, Some(TurnSignal::End));
}
#[test]
fn a_correction_keeps_the_question_mark_it_lost() {
    let keep = |first: &str, text: &str| keep_end_mark(first, text.into());
    assert_eq!(keep("መቼ ነው የሚያልቀው?", "መቼ ነው ሚያልቀው"), "መቼ ነው ሚያልቀው?");
    assert_eq!(keep("መቼ ነው?", "መቼ ነው፧"), "መቼ ነው፧");
    assert_eq!(keep("መቼ ነው", "መቼ ነው"), "መቼ ነው");
}
#[tokio::test]
async fn another_script_is_heard_again_by_the_strong_model() {
    let (config, server) = google(vec![(200, "താവക്കി ഈ", 0), (200, "ታዋቂ ነው", 0)]).await;
    assert_eq!(
        transcribe(config, Arc::new(sound(500)), Arc::default())
            .await
            .unwrap(),
        "ታዋቂ ነው"
    );
    assert_eq!(server.await.unwrap()[1], "/gemini-4-argon");
}
#[tokio::test]
async fn a_refused_login_ends_after_a_few_tries() {
    let (config, _server) = google(vec![(401, "", 0)]).await;
    assert_eq!(
        transcribe(config, Arc::new(sound(500)), Arc::default())
            .await
            .unwrap_err()
            .code,
        "stt.googleLiveLoginRefused"
    );
}
#[tokio::test]
async fn an_unwanted_request_is_stopped() {
    let flag = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let seen = flag.clone();
    drop(Task::new(async move {
        tokio::time::sleep(Duration::from_millis(50)).await;
        seen.store(true, std::sync::atomic::Ordering::SeqCst);
    }));
    tokio::time::sleep(Duration::from_millis(120)).await;
    assert!(!flag.load(std::sync::atomic::Ordering::SeqCst));
}

/// Where recordings are cut: CUT_WAVS=a.wav;b.wav, run with --ignored --nocapture.
#[test]
#[ignore = "Prints the pieces of the recordings in CUT_WAVS"]
fn cuts_of_recordings() {
    for path in std::env::var("CUT_WAVS").unwrap().split(';') {
        println!("file {path}");
        let audio: Vec<i16> = hound::WavReader::open(path)
            .unwrap()
            .samples()
            .map(Result::unwrap)
            .collect();
        let mut cutter = Cutter::new(vad::create_sensitive());
        let mut cuts = vec![];
        for (i, block) in audio.chunks(1600).enumerate() {
            cuts.extend(cutter.push(block, 1_000_000 + (i as u64 + 1) * 100));
        }
        cuts.extend(cutter.flush());
        for cut in cuts {
            if let Cut::Done(p) = cut {
                let at = (p.start_ms as f64 - 1_000_000.0) / 1000.0;
                println!(
                    "piece {at:.1} {:.1}{}",
                    at + (p.samples.len() / MS) as f64 / 1000.0,
                    if p.ended { "" } else { " cut" }
                );
            }
        }
    }
}
