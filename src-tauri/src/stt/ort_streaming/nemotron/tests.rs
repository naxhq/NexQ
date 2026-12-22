use super::*;
use std::cell::RefCell;
use std::rc::Rc;

/// The metadata of the English 560 ms export, as ONNX stores it (strings).
fn english_meta() -> HashMap<String, String> {
    [
        ("vocab_size", "1024"), ("window_size", "65"), ("chunk_shift", "56"), ("normalize_type", ""),
        ("subsampling_factor", "8"), ("feat_dim", "128"), ("pred_rnn_layers", "2"), ("pred_hidden", "640"),
        ("cache_last_channel_dim1", "24"), ("cache_last_channel_dim2", "70"), ("cache_last_channel_dim3", "1024"),
        ("cache_last_time_dim1", "24"), ("cache_last_time_dim2", "1024"), ("cache_last_time_dim3", "8"),
    ].into_iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
}

fn parse(map: &HashMap<String, String>) -> Result<NemotronMeta, String> {
    NemotronMeta::parse(|key| map.get(key).cloned())
}

#[test]
fn english_metadata_is_read_without_prompts() {
    let meta = parse(&english_meta()).unwrap();
    assert_eq!((meta.window, meta.shift, meta.subsampling, meta.feat_dim), (65, 56, 8, 128));
    assert_eq!(meta.vocab_size, 1025, "NeMo leaves the blank out of vocab_size");
    assert_eq!(meta.blank(), 1024);
    assert_eq!((meta.pred_layers, meta.pred_hidden), (2, 640));
    assert_eq!(meta.channel_cache, [24, 70, 1024]);
    assert_eq!(meta.time_cache, [24, 1024, 8]);
    assert!(meta.prompts.is_none());
}

#[test]
fn multilingual_metadata_carries_the_language_prompts() {
    let mut map = english_meta();
    map.insert("vocab_size".into(), "13087".into());
    map.insert("cache_last_channel_dim2".into(), "56".into());
    map.insert(
        "prompt_dictionary".into(),
        r#"{"auto": 101, "en-US": 0, "en-GB": 1, "es-ES": 2, "es-US": 3, "pt-BR": 12, "ja-JP": 10, "<zh-CN>": 40}"#.into(),
    );
    map.insert("auto_prompt_id".into(), "101".into());
    let meta = parse(&map).unwrap();
    assert_eq!(meta.blank(), 13087);
    assert_eq!(meta.channel_cache[1], 56);
    let table = meta.prompts.expect("prompts");
    assert_eq!(table.resolve("auto"), (101, true));
    assert_eq!(table.resolve(""), (101, true));
    assert_eq!(table.resolve("en-US"), (0, true));
    assert_eq!(table.resolve("en-GB"), (1, true));
    assert_eq!(table.resolve("pt_br"), (12, true), "case and separator do not matter");
    assert_eq!(table.resolve("PT-br"), (12, true));
    assert_eq!(table.resolve("zh-CN"), (40, true), "angle brackets in the dictionary are ignored");
    // A bare language the model does not list is its first locale in alphabetical order
    // (sherpa-onnx's rule; the real exports list the bare languages themselves).
    assert_eq!(table.resolve("en"), (1, true));
    assert_eq!(table.resolve("es"), (2, true));
    assert_eq!(table.resolve("ja"), (10, true));
    assert_eq!(table.resolve("es-MX"), (2, true));
    // A language the model does not know is detected automatically, and the caller can say so.
    assert_eq!(table.resolve("xx"), (101, false));
}

#[test]
fn a_dictionary_without_auto_falls_back_to_the_declared_or_default_id() {
    let table = PromptTable::parse(r#"{"en-US": 0}"#, Some(77)).unwrap();
    assert_eq!(table.resolve("auto"), (77, true));
    let table = PromptTable::parse(r#"{"en-US": 0}"#, None).unwrap();
    assert_eq!(table.resolve("auto"), (101, true));
    assert!(PromptTable::parse("[1]", None).is_err());
    assert!(PromptTable::parse("not json", None).is_err());
}

#[test]
fn metadata_the_streamer_cannot_honour_is_refused() {
    let mut map = english_meta();
    map.insert("normalize_type".into(), "per_feature".into());
    assert!(parse(&map).unwrap_err().contains("normalization"));

    let mut map = english_meta();
    map.remove("window_size");
    assert!(parse(&map).unwrap_err().contains("window_size"));

    let mut map = english_meta();
    map.insert("chunk_shift".into(), "80".into());
    assert!(parse(&map).unwrap_err().contains("implausible"));

    let mut map = english_meta();
    map.insert("feat_dim".into(), "many".into());
    assert!(parse(&map).unwrap_err().contains("feat_dim"));
}

fn names(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| s.to_string()).collect()
}

#[test]
fn nemo_cache_inputs_pair_with_their_next_outputs() {
    let outputs = names(&["outputs", "encoded_lengths", "cache_last_channel_next", "cache_last_time_next", "cache_last_channel_next_len"]);
    assert_eq!(paired_state_output("cache_last_channel", &outputs).as_deref(), Some("cache_last_channel_next"));
    assert_eq!(paired_state_output("cache_last_time", &outputs).as_deref(), Some("cache_last_time_next"));
    assert_eq!(paired_state_output("cache_last_channel_len", &outputs).as_deref(), Some("cache_last_channel_next_len"));
    for not_a_state in ["audio_signal", "length", "prompt_index"] {
        assert_eq!(paired_state_output(not_a_state, &outputs), None, "{not_a_state}");
    }
}

#[test]
fn zipformer_new_prefix_pairs_still_pair() {
    let outputs = names(&["encoder_out", "new_cached_len_0", "new_cached_avg_0"]);
    assert_eq!(paired_state_output("cached_len_0", &outputs).as_deref(), Some("new_cached_len_0"));
    assert_eq!(paired_state_output("cached_avg_0", &outputs).as_deref(), Some("new_cached_avg_0"));
    assert_eq!(paired_state_output("x", &outputs), None);
}

#[test]
fn language_tags_are_recognised_but_words_in_angle_brackets_are_not() {
    for tag in ["<en-US>", "<ja>", "<pt-BR>", "<fil>", "<hi-IN>"] {
        assert!(is_language_tag(tag), "{tag}");
    }
    for other in ["<unk>x", "<blk>x", "▁en", "<EN>", "<en-us>", "<e>", "<en-USA>", "en-US", "<>", "<0x41>"] {
        assert!(!is_language_tag(other), "{other}");
    }
}

fn vocab(pieces: &[(i64, &str)]) -> HashMap<i64, String> {
    pieces.iter().map(|(id, piece)| (*id, piece.to_string())).collect()
}

#[test]
fn text_drops_language_tags_blank_and_unknown_and_trims() {
    let vocab = vocab(&[(0, "<en-US>"), (1, "▁Hello"), (2, ","), (3, "▁wor"), (4, "ld"), (5, "<unk>"), (6, "<blk>"), (7, "<ja-JP>")]);
    assert_eq!(assemble_text(&[0, 1, 2, 3, 5, 4, 6], &vocab), "Hello, world");
    assert_eq!(assemble_text(&[7, 0], &vocab), "");
    assert_eq!(assemble_text(&[99, 1], &vocab), "Hello", "an id outside the vocabulary is skipped");
    assert_eq!(assemble_text(&[], &vocab), "");
}

#[test]
fn spaces_between_chinese_and_japanese_characters_go_but_korean_and_latin_keep_theirs() {
    let vocab = vocab(&[(1, "▁彼"), (2, "▁女"), (3, "▁の"), (4, "▁안녕"), (5, "▁하세요"), (6, "▁is"), (7, "▁ok"), (8, "▁。"), (9, "▁!")]);
    assert_eq!(assemble_text(&[1, 2, 3], &vocab), "彼女の");
    assert_eq!(assemble_text(&[4, 5], &vocab), "안녕 하세요");
    assert_eq!(assemble_text(&[6, 7], &vocab), "is ok");
    assert_eq!(assemble_text(&[1, 2, 8], &vocab), "彼女。", "no space before punctuation");
    assert_eq!(assemble_text(&[6, 9], &vocab), "is!", "sherpa-onnx drops a space before ASCII punctuation too");
}

/// 16 kHz test audio: a tone of `ms` milliseconds.
fn tone(ms: usize, amplitude: f32) -> Vec<f32> {
    (0..ms * 16).map(|i| amplitude * (i as f32 * 0.07).sin()).collect()
}

fn all_frames(chunks: &[usize], audio: &[f32]) -> Vec<f32> {
    let mut fbank = StreamFbank::new(16);
    let mut out = Vec::new();
    let mut at = 0;
    let mut sizes = chunks.iter().cycle();
    while at < audio.len() {
        let n = (*sizes.next().unwrap()).min(audio.len() - at);
        fbank.push(&audio[at..at + n], &mut out);
        at += n;
    }
    fbank.flush(&mut out);
    out
}

#[test]
fn features_do_not_depend_on_how_the_audio_is_chunked() {
    let audio = tone(1234, 0.3);
    let once = all_frames(&[audio.len()], &audio);
    let odd = all_frames(&[1, 7, 160, 333, 4096, 17], &audio);
    let regular = all_frames(&[1600], &audio);
    assert_eq!(once.len(), 16 * ((audio.len() + 80) / 160), "frame count is round(samples / 160)");
    assert_eq!(once, odd);
    assert_eq!(once, regular);
}

#[test]
fn frames_appear_as_soon_as_their_last_sample_has_arrived() {
    let mut fbank = StreamFbank::new(16);
    let mut out = Vec::new();
    let audio = tone(100, 0.3);
    // Frame 0 covers samples -120..280 (reflected on the left): it needs 280 samples.
    fbank.push(&audio[..279], &mut out);
    assert!(out.is_empty());
    fbank.push(&audio[279..280], &mut out);
    assert_eq!(out.len(), 16);
    // Frame 1 needs 440.
    fbank.push(&audio[280..439], &mut out);
    assert_eq!(out.len(), 16);
    fbank.push(&audio[439..440], &mut out);
    assert_eq!(out.len(), 32);
}

#[test]
fn silence_gives_the_log_floor_in_every_bin() {
    let mut fbank = StreamFbank::new(8);
    let mut out = Vec::new();
    fbank.push(&vec![0.0; 3200], &mut out);
    fbank.flush(&mut out);
    assert_eq!(out.len(), 8 * 20);
    assert!(out.iter().all(|&x| x == StreamFbank::silence_value()));
}

#[test]
fn a_tone_lights_one_region_of_the_mel_bins_and_stays_there() {
    let mut fbank = StreamFbank::new(64);
    let mut out = Vec::new();
    // 1 kHz.
    let audio: Vec<f32> = (0..16000).map(|i| 0.5 * (2.0 * std::f32::consts::PI * 1000.0 * i as f32 / 16000.0).sin()).collect();
    fbank.push(&audio, &mut out);
    let peak_of = |frame: &[f32]| frame.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1)).unwrap().0;
    let peak = peak_of(&out[10 * 64..11 * 64]);
    assert!((10..=30).contains(&peak), "1 kHz peaks in the low-middle bins, got {peak}");
    assert_eq!(peak, peak_of(&out[30 * 64..31 * 64]));
}

#[test]
fn channel_major_transposes_frames() {
    assert_eq!(channel_major(&[1.0, 2.0, 3.0, 4.0, 5.0, 6.0], 3, 2), [1.0, 3.0, 5.0, 2.0, 4.0, 6.0]);
}

// ----- the streamer, on a fake model -----

/// Says each window adds the words of a script, and records what it was given.
struct FakeDecoder {
    log: Rc<RefCell<Log>>,
    script: Vec<Vec<i64>>,
}

#[derive(Default)]
struct Log {
    windows: Vec<Vec<f32>>,
    resets: usize,
}

impl ChunkDecoder for FakeDecoder {
    fn decode_window(&mut self, features: &[f32], _window: usize) -> Result<Vec<i64>, String> {
        let mut log = self.log.borrow_mut();
        log.windows.push(features.to_vec());
        Ok(self.script.get(log.windows.len() - 1).cloned().unwrap_or_default())
    }
    fn reset(&mut self) -> Result<(), String> {
        self.log.borrow_mut().resets += 1;
        Ok(())
    }
}

/// A window is speech when any sample is above 1 % of full scale.
struct AmplitudeVad;
impl Vad for AmplitudeVad {
    fn push_window(&mut self, window: &[f32]) -> bool { window.iter().any(|x| x.abs() > 0.01) }
    fn reset(&mut self) {}
    fn name(&self) -> &'static str { "amplitude" }
}

fn speech(ms: usize) -> Vec<i16> { vec![1000; ms * 16] }
fn silence(ms: usize) -> Vec<i16> { vec![0; ms * 16] }

/// Small window and shift keep the tests quick: 10 frames per call, 8 new each time.
fn small_meta() -> NemotronMeta {
    let mut meta = parse(&english_meta()).unwrap();
    meta.window = 10;
    meta.shift = 8;
    meta.feat_dim = 4;
    meta
}

/// Words `w1` to `w40`, ids 1 to 40.
fn words() -> HashMap<i64, String> {
    (1..=40).map(|i| (i, format!("▁w{i}"))).collect()
}

/// A word per call: w1, w2, w3, ...
fn counting_script() -> Vec<Vec<i64>> {
    (1..=40).map(|i| vec![i]).collect()
}

#[test]
fn a_sync_is_answered_after_the_line_of_the_audio_before_it() {
    let (audio, queued) = std::sync::mpsc::channel();
    for message in [AudioMessage::Samples(speech(1000)), AudioMessage::Sync, AudioMessage::Samples(speech(1000)), AudioMessage::Sync] {
        audio.send(message).unwrap();
    }
    drop(audio);
    let mut got = with_streamer(counting_script(), SegmenterConfig::default(), |streamer| {
        stream_loop(streamer, &AtomicBool::new(false), &queued).unwrap();
    });
    let got: Vec<bool> = collect(&mut got.rx).iter().filter(|r| r.is_final || r.segment_id.as_deref() == Some("synced")).map(|r| r.is_final).collect();
    assert_eq!(got, [true, false, true, false]);
}

struct Fixture {
    log: Rc<RefCell<Log>>,
    rx: mpsc::Receiver<TranscriptResult>,
}

fn with_streamer(script: Vec<Vec<i64>>, cfg: SegmenterConfig, run: impl FnOnce(&mut Streamer<'_, FakeDecoder>)) -> Fixture {
    let log = Rc::new(RefCell::new(Log::default()));
    let (tx, rx) = mpsc::channel(256);
    let vocab = words();
    let dec = FakeDecoder { log: Rc::clone(&log), script };
    let mut streamer = Streamer::new(dec, &small_meta(), Box::new(AmplitudeVad), cfg, &vocab, &tx, "en", 0);
    run(&mut streamer);
    drop(streamer);
    drop(tx);
    Fixture { log, rx }
}

fn feed_all(streamer: &mut Streamer<'_, FakeDecoder>, audio: &[i16]) {
    for chunk in audio.chunks(1600) {
        streamer.feed(chunk, 1_000_000_000_000).unwrap();
    }
}

fn collect(rx: &mut mpsc::Receiver<TranscriptResult>) -> Vec<TranscriptResult> {
    std::iter::from_fn(|| rx.try_recv().ok()).collect()
}

#[test]
fn a_partial_goes_out_for_every_chunk_that_adds_words_and_a_final_at_the_pause() {
    let mut fixture = with_streamer(counting_script(), SegmenterConfig::default(), |s| {
        feed_all(s, &speech(1000));
        feed_all(s, &silence(700));
    });
    let results = collect(&mut fixture.rx);
    let partials: Vec<&TranscriptResult> = results.iter().filter(|r| !r.is_final).collect();
    let finals: Vec<&TranscriptResult> = results.iter().filter(|r| r.is_final).collect();

    assert!(partials.len() >= 2, "{} partials", partials.len());
    for pair in partials.windows(2) {
        assert!(pair[1].text.starts_with(&pair[0].text) && pair[1].text.len() > pair[0].text.len(), "{pair:?}");
    }
    assert!(partials.iter().all(|p| p.segment_id.as_deref() == Some("ort_0") && p.language.as_deref() == Some("en")));
    assert_eq!(finals.len(), 1);
    assert_eq!(finals[0].segment_id.as_deref(), Some("ort_0"));
    assert!(finals[0].text.starts_with(&partials.last().unwrap().text), "the final extends the last partial");
    assert_eq!(finals[0].text.split(' ').next(), Some("w1"));
    // The last partial is sent before the final, never after it.
    let last_partial = results.iter().rposition(|r| !r.is_final).unwrap();
    let final_at = results.iter().position(|r| r.is_final).unwrap();
    assert!(last_partial < final_at);
}

#[test]
fn nothing_is_decoded_while_nobody_talks() {
    let mut fixture = with_streamer(counting_script(), SegmenterConfig::default(), |s| {
        feed_all(s, &silence(5000));
    });
    assert!(collect(&mut fixture.rx).is_empty());
    assert!(fixture.log.borrow().windows.is_empty(), "the encoder sleeps in silence");
    assert_eq!(fixture.log.borrow().resets, 0);
}

#[test]
fn the_second_sentence_starts_clean_with_the_next_segment_id() {
    let mut fixture = with_streamer(counting_script(), SegmenterConfig::default(), |s| {
        feed_all(s, &speech(900));
        feed_all(s, &silence(800));
        feed_all(s, &speech(900));
        feed_all(s, &silence(800));
    });
    let finals: Vec<TranscriptResult> = collect(&mut fixture.rx).into_iter().filter(|r| r.is_final).collect();
    assert_eq!(finals.len(), 2);
    assert_eq!(finals[0].segment_id.as_deref(), Some("ort_0"));
    assert_eq!(finals[1].segment_id.as_deref(), Some("ort_1"));
    assert_eq!(fixture.log.borrow().resets, 2, "each sentence resets the caches");
}

#[test]
fn the_last_words_before_the_pause_are_flushed_through_a_silence_padded_window() {
    // 400 ms of speech never fills a window on its own; only the final flush decodes it.
    let mut fixture = with_streamer(vec![vec![6]], SegmenterConfig::default(), |s| {
        feed_all(s, &speech(400));
        feed_all(s, &silence(700));
    });
    let results = collect(&mut fixture.rx);
    let finals: Vec<&TranscriptResult> = results.iter().filter(|r| r.is_final).collect();
    assert_eq!(finals.len(), 1, "{results:?}");
    assert_eq!(finals[0].text, "w6");
    let log = fixture.log.borrow();
    assert!(!log.windows.is_empty());
    let floor = StreamFbank::silence_value();
    // A window with real audio first, silence floor in every bin at its end.
    let last = log.windows.last().unwrap();
    let frames = 10;
    let dim = 4;
    assert!((0..dim).all(|c| last[c * frames + frames - 1] == floor), "the padded tail of the last window is silence");
}

#[test]
fn a_hard_cut_keeps_the_context_and_continues_the_speech() {
    let cfg = SegmenterConfig { max_segment_ms: 2000, ..SegmenterConfig::default() };
    let mut fixture = with_streamer(counting_script(), cfg, |s| {
        feed_all(s, &speech(2600));
        feed_all(s, &silence(800));
    });
    let results = collect(&mut fixture.rx);
    let finals: Vec<&TranscriptResult> = results.iter().filter(|r| r.is_final).collect();
    assert_eq!(finals.len(), 2, "{results:?}");
    assert_eq!(finals[0].segment_id.as_deref(), Some("ort_0"));
    assert_eq!(finals[1].segment_id.as_deref(), Some("ort_1"));
    assert_eq!(fixture.log.borrow().resets, 1, "a cut does not reset the model");
    // The two lines together hold the words in order, none twice.
    let joined = format!("{} {}", finals[0].text, finals[1].text);
    let expected: Vec<String> = (1..=joined.split(' ').count()).map(|i| format!("w{i}")).collect();
    assert_eq!(joined.split(' ').map(str::to_string).collect::<Vec<_>>(), expected);
}

#[test]
fn a_stop_mid_sentence_finishes_the_line() {
    let mut fixture = with_streamer(counting_script(), SegmenterConfig::default(), |s| {
        feed_all(s, &speech(1500));
        s.finish(1_000_000_000_000).unwrap();
    });
    let results = collect(&mut fixture.rx);
    assert_eq!(results.iter().filter(|r| r.is_final).count(), 1);
    assert!(results.last().unwrap().is_final);
}

#[test]
fn an_idle_flush_finishes_the_line_once() {
    let mut fixture = with_streamer(counting_script(), SegmenterConfig::default(), |s| {
        feed_all(s, &speech(1500));
        s.flush(1_000_000_000_000).unwrap();
        s.flush(1_000_000_000_000).unwrap();
    });
    assert_eq!(collect(&mut fixture.rx).iter().filter(|r| r.is_final).count(), 1);
}

#[test]
fn a_blip_the_model_hears_nothing_in_sends_no_line() {
    let mut fixture = with_streamer(Vec::new(), SegmenterConfig::default(), |s| {
        feed_all(s, &speech(100));
        feed_all(s, &silence(1000));
    });
    assert!(collect(&mut fixture.rx).is_empty());
}

#[test]
fn a_model_error_ends_the_stream_with_that_error() {
    struct Failing;
    impl ChunkDecoder for Failing {
        fn decode_window(&mut self, _: &[f32], _: usize) -> Result<Vec<i64>, String> { Err("boom".into()) }
        fn reset(&mut self) -> Result<(), String> { Ok(()) }
    }
    let vocab = words();
    let (tx, _rx) = mpsc::channel(8);
    let mut streamer = Streamer::new(Failing, &small_meta(), Box::new(AmplitudeVad), SegmenterConfig::default(), &vocab, &tx, "en", 0);
    let mut outcome = Ok(());
    for chunk in speech(1500).chunks(1600) {
        outcome = streamer.feed(chunk, 1_000_000_000_000);
        if outcome.is_err() {
            break;
        }
    }
    assert_eq!(outcome, Err("boom".to_string()));
}

#[test]
fn auto_detect_reports_no_language_on_the_lines() {
    let log = Rc::new(RefCell::new(Log::default()));
    let (tx, mut rx) = mpsc::channel(64);
    let vocab = words();
    let dec = FakeDecoder { log, script: counting_script() };
    let mut streamer = Streamer::new(dec, &small_meta(), Box::new(AmplitudeVad), SegmenterConfig::default(), &vocab, &tx, "auto", 5);
    feed_all(&mut streamer, &speech(1000));
    feed_all(&mut streamer, &silence(800));
    drop(streamer);
    let results = collect(&mut rx);
    assert!(!results.is_empty());
    assert!(results.iter().all(|r| r.language.is_none()));
    assert!(results.iter().all(|r| r.segment_id.as_deref() == Some("ort_5")), "segment numbering starts where the caller said");
}
