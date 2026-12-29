// Segment Accumulator — merges consecutive STT finals from the same speaker
// into one paragraph until a pause, a speaker change or the paragraph cap.
//
// Sits between the STT provider output and IPC event emission.
// Interim results pass through immediately. One that continues the current
// paragraph reuses its ID and extends its text (in-place replacement); one that
// would start a new paragraph (pause, speaker change, paragraph cap) shows on
// its own line under the ID the next final will take, so speech after a pause
// never appears at the end of the previous line. That is decided once per
// utterance, on its first interim, because some providers stamp interims with
// a moving time; the tag is only checked on finals (interim tags are unsettled).
// Final results are merged into the current paragraph (re-emitted under the
// same ID with the longer text) until one of these starts a new paragraph:
// - the silence between the END of the previous final and the START of the
//   new one reaches the pause threshold (a final's end is start + duration;
//   when the provider gives no duration, the time the previous final arrived);
// - the speaker or the diarization speaker tag changes;
//   A stray piece is taken back: a few words given to someone else in the
//   middle of a sentence, after which the first speaker goes on, were that
//   speaker's (see `is_stray`), so the piece and what follows are one line;
// - the paragraph already spans MAX_PARAGRAPH_MS (so long monologues still
//   get fresh timestamps).

use super::provider::{TranscriptResult, TurnSignal};

/// A paragraph that already spans this long ends at the next final.
pub const MAX_PARAGRAPH_MS: u64 = 60_000;

/// Longest a stray piece is (see `SegmentAccumulator::is_stray`).
const STRAY_MAX_WORDS: usize = 3;
const STRAY_MAX_MS: u64 = 1_500;
/// Silence before and after a stray piece stays under this: the sentence runs on.
const STRAY_MAX_GAP_MS: u64 = 800;

/// Timestamps at or above this are epoch ms (2001+); smaller ones are
/// relative to the STT stream's start.
pub const EPOCH_MS_FLOOR: u64 = 1_000_000_000_000;

/// Rough speaking time of `text` (~150 words per minute).
fn estimated_speech_ms(text: &str) -> u64 {
    text.split_whitespace().count() as u64 * 400
}

/// Whether `text` ends where a sentence does (also in scripts with their own marks).
fn ends_sentence(text: &str) -> bool {
    text.trim_end().ends_with(['.', '?', '!', '…', '。', '？', '！', '।', '؟', '۔'])
}

/// Wall-clock time in epoch milliseconds (injectable for tests).
pub type Clock = Box<dyn Fn() -> u64 + Send>;

fn epoch_now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Output from the accumulator — one or two segments per `feed_result` call.
#[derive(Debug, Clone)]
pub struct AccumulatorOutput {
    pub id: String,
    pub text: String,
    pub speaker: String,
    /// Diarization tag of the paragraph's speaker ("S1", "S2"...), if any.
    pub speaker_tag: Option<String>,
    pub timestamp_ms: u64,
    pub is_final: bool,
    pub confidence: f32,
    /// The provider's turn signal for the result this output reports. A
    /// paragraph closed by a new one carries none.
    pub turn: Option<TurnSignal>,
    /// Detection context only; display and persistence retain each utterance ID.
    pub question_context: Option<String>,
    /// Recomputed detection context; the spoken text itself did not change.
    pub context_only: bool,
}

pub struct SegmentAccumulator {
    /// Configurable pause duration in ms (default: 3000ms)
    pause_threshold_ms: u64,
    /// Accumulated text for the current (in-progress) segment
    current_text: String,
    /// Speaker for the current segment
    current_speaker: String,
    /// Diarization tag for the current segment
    current_tag: Option<String>,
    /// Start of the first final in the current segment
    current_start_ms: u64,
    /// End of the most recent final (start + duration, or its arrival time)
    last_end_ms: u64,
    /// The tag of the paragraph before the current one, when that one stopped in the middle of a sentence
    /// and the current one began right after it, without a pause.
    cut_into: Option<String>,
    /// Monotonic counter for generating unique segment IDs
    segment_counter: u64,
    /// Whether we have an active accumulated segment
    has_active: bool,
    /// The interim line last shown, until a final replaces it: words the
    /// provider hasn't confirmed, which `close_line` still turns into a line.
    last_interim: Option<AccumulatorOutput>,
    /// Whether the interims since the last final show on a new line, decided
    /// by the first of them. None until an interim arrives after a final.
    interim_new_line: Option<bool>,
    clock: Clock,
    google_finals: std::collections::VecDeque<TranscriptResult>,
}

impl SegmentAccumulator {
    pub fn new(pause_threshold_ms: u64) -> Self {
        Self::with_clock(pause_threshold_ms, Box::new(epoch_now_ms))
    }

    /// Like `new`, with the clock used when a final has no duration.
    pub fn with_clock(pause_threshold_ms: u64, clock: Clock) -> Self {
        Self {
            pause_threshold_ms,
            current_text: String::new(),
            current_speaker: String::new(),
            current_tag: None,
            current_start_ms: 0,
            last_end_ms: 0,
            cut_into: None,
            segment_counter: 0,
            has_active: false,
            last_interim: None,
            interim_new_line: None,
            clock,
            google_finals: std::collections::VecDeque::new(),
        }
    }

    fn output(&self, is_final: bool, confidence: f32) -> AccumulatorOutput {
        AccumulatorOutput {
            id: format!("acc_{}", self.segment_counter),
            text: self.current_text.clone(),
            speaker: self.current_speaker.clone(),
            speaker_tag: self.current_tag.clone(),
            timestamp_ms: self.current_start_ms,
            is_final,
            confidence,
            turn: None,
            question_context: None,
            context_only: false,
        }
    }

    /// Process a transcript result and return accumulated outputs.
    ///
    /// Returns 0-2 outputs:
    /// - Interim result: emits a single interim output with the accumulated text + interim text
    /// - Final result continuing the paragraph: merges text, returns the updated final
    /// - Final result starting a new paragraph: finalizes the old one + starts the new one
    pub fn feed_result(&mut self, result: TranscriptResult) -> Vec<AccumulatorOutput> {
        if result.is_interim_clear() {
            return self.discard_interim().into_iter().collect();
        }
        // Google owns utterance IDs, including background replacements of an
        // older final. Merging one into the current paragraph would corrupt
        // both lines. Other providers retain paragraph accumulation.
        if result.segment_id.as_deref().is_some_and(|id| id.starts_with("google_")) {
            let mut result = result;
            let question_context = self.google_question_context(&mut result);
            let id = result.segment_id.as_deref().unwrap();
            let output = AccumulatorOutput {
                id: id.into(), text: result.text, speaker: result.speaker.unwrap_or_else(|| "Unknown".into()),
                speaker_tag: result.speaker_tag, timestamp_ms: result.timestamp_ms,
                is_final: result.is_final, confidence: result.confidence, turn: result.turn,
                question_context,
                context_only: false,
            };
            if output.is_final {
                if self.last_interim.as_ref().is_some_and(|line| line.id == output.id) { self.last_interim = None; }
            } else { self.last_interim = Some(output.clone()); }
            let mut outputs = vec![output];
            // A correction to an earlier fragment also changes the context of
            // later fragments. Keep their IDs and display text unchanged.
            if result.turn == Some(TurnSignal::Replacement) {
                let trailing: Vec<_> = self.google_finals.iter()
                    .skip_while(|r| r.segment_id.as_deref() != Some(id)).skip(1).cloned().collect();
                for mut next in trailing {
                    let context = self.google_question_context(&mut next);
                    outputs.push(AccumulatorOutput {
                        id: next.segment_id.unwrap(), text: next.text,
                        speaker: next.speaker.unwrap_or_else(|| "Unknown".into()), speaker_tag: next.speaker_tag,
                        timestamp_ms: next.timestamp_ms, is_final: true, confidence: next.confidence,
                        turn: Some(TurnSignal::Replacement), question_context: context,
                        context_only: true,
                    });
                }
                // Keep the incoming line last, as callers taking the primary
                // output have always done. Context refreshes are ancillary.
                outputs.rotate_left(1);
            }
            return outputs;
        }
        let speaker = result
            .speaker
            .clone()
            .unwrap_or_else(|| "Unknown".to_string());

        // Interim results: pass through with accumulated prefix for display
        if !result.is_final {
            let continues_line = self.has_active && {
                let new_line = match self.interim_new_line {
                    Some(decided) => decided,
                    None => {
                        let decided = self.starts_new_paragraph(&result, &speaker, false);
                        self.interim_new_line = Some(decided);
                        decided
                    }
                };
                !new_line
            };
            let out = if continues_line {
                // Shown as the end of the current line (same id, speaker and
                // tag), so the interim replaces it in place instead of
                // adding a duplicate line in the UI.
                let mut out = self.output(false, result.confidence);
                out.text = format!("{} {}", self.current_text, result.text);
                out.turn = result.turn;
                out
            } else {
                AccumulatorOutput {
                            id: format!("acc_{}", self.segment_counter + 1),
                    text: result.text.clone(),
                    speaker,
                    speaker_tag: result.speaker_tag.clone(),
                    timestamp_ms: result.timestamp_ms,
                    is_final: false,
                    confidence: result.confidence,
                    turn: result.turn,
                    question_context: None,
                    context_only: false,
                }
            };
            self.last_interim = Some(out.clone());
            return vec![out];
        }
        self.last_interim = None;
        // An interim already showed this utterance on a new line: its final
        // starts that paragraph too, even if the threshold changed since.
        let interim_split = self.interim_new_line == Some(true);
        self.interim_new_line = None;

        let end_ms = match result.duration_ms {
            Some(duration) => result.timestamp_ms + duration,
            // Epoch-stamped final: it arrives about when the speech ends.
            None if result.timestamp_ms >= EPOCH_MS_FLOOR => (self.clock)().max(result.timestamp_ms),
            // Stamped relative to its stream (whisper.cpp, Groq, Azure...):
            // the wall clock is another time base, so estimate the end
            // from the words spoken.
            None => result.timestamp_ms + estimated_speech_ms(&result.text),
        };

        if self.is_stray(&result, &speaker) {
            self.current_tag = result.speaker_tag.clone();
        }
        let mut outputs = Vec::new();
        if self.has_active && !interim_split && !self.starts_new_paragraph(&result, &speaker, true) {
            if !self.current_text.is_empty() {
                self.current_text.push(' ');
            }
            self.current_text.push_str(&result.text);
            self.last_end_ms = self.last_end_ms.max(end_ms);
            // Updated paragraph as a final (replaces the previous one with the same ID)
            outputs.push(AccumulatorOutput { turn: result.turn, ..self.output(true, result.confidence) });
            return outputs;
        }

        if self.has_active && !self.current_text.is_empty() {
            outputs.push(self.output(true, result.confidence));
        }
        self.cut_into = self.interrupted_by(&result, &speaker);
        self.segment_counter += 1;
        self.current_text = result.text.clone();
        self.current_speaker = speaker;
        self.current_tag = result.speaker_tag.clone();
        self.current_start_ms = result.timestamp_ms;
        self.last_end_ms = end_ms;
        self.has_active = true;
        // The new paragraph as a final (it may get merged with later results)
        outputs.push(AccumulatorOutput { turn: result.turn, ..self.output(true, result.confidence) });
        outputs
    }

    /// The current paragraph's tag, when `result` begins someone else's right in the middle of its sentence.
    fn interrupted_by(&self, result: &TranscriptResult, speaker: &str) -> Option<String> {
        let mid_sentence = self.has_active && speaker == self.current_speaker && !ends_sentence(&self.current_text);
        let at_once = result.timestamp_ms.saturating_sub(self.last_end_ms) < STRAY_MAX_GAP_MS;
        self.current_tag.clone().filter(|_| mid_sentence && at_once)
    }

    /// Whether the current paragraph is a stray piece: a few words under another tag that cut into a sentence of the
    /// speaker `result` goes on with. On six meetings streamed to Deepgram, taking such pieces back left fewer
    /// words under the wrong person (4.4% against 4.6%), also when the piece ends a sentence itself.
    fn is_stray(&self, result: &TranscriptResult, speaker: &str) -> bool {
        self.has_active
            && speaker == self.current_speaker
            && self.cut_into.is_some()
            && result.speaker_tag == self.cut_into
            && self.current_text.split_whitespace().count() <= STRAY_MAX_WORDS
            && self.last_end_ms.saturating_sub(self.current_start_ms) < STRAY_MAX_MS
            && result.timestamp_ms.saturating_sub(self.last_end_ms) < STRAY_MAX_GAP_MS
    }

    /// Whether `result` (from `speaker`) ends the current paragraph. Finals
    /// also check the diarization tag; interims do not (theirs is unsettled).
    fn starts_new_paragraph(&self, result: &TranscriptResult, speaker: &str, check_tag: bool) -> bool {
        let speaker_changed = speaker != self.current_speaker;
        // A final without a tag (diarization off, or no word data) keeps the current one.
        let tag_changed = check_tag && result.speaker_tag.is_some() && result.speaker_tag != self.current_tag;
        let pause = result.timestamp_ms.saturating_sub(self.last_end_ms) >= self.pause_threshold_ms;
        let long = self.last_end_ms.saturating_sub(self.current_start_ms) >= MAX_PARAGRAPH_MS;
        speaker_changed || tag_changed || pause || long
    }

    fn google_question_context(&mut self, result: &mut TranscriptResult) -> Option<String> {
        if !result.is_final { return None; }
        if result.turn == Some(TurnSignal::Removed) {
            self.google_finals.retain(|r| r.segment_id != result.segment_id);
            return None;
        }
        if let Some(existing) = self.google_finals.iter_mut().find(|r| r.segment_id == result.segment_id) {
            result.turn = Some(TurnSignal::Replacement);
            *existing = result.clone();
        } else {
            self.google_finals.push_back(result.clone());
        }
        while self.google_finals.len() > 64 { self.google_finals.pop_front(); }
        let last = self.google_finals.iter().position(|r| r.segment_id == result.segment_id)?;
        let mut first = last;
        while first > 0 {
            let previous = &self.google_finals[first - 1];
            let next = &self.google_finals[first];
            let end = previous.timestamp_ms + previous.duration_ms.unwrap_or_else(|| estimated_speech_ms(&previous.text));
            if previous.text.trim_end().ends_with(['.', '?', '!', '፧', '።', '。', '？', '！'])
                || previous.speaker != next.speaker
                || (next.speaker_tag.is_some() && next.speaker_tag != previous.speaker_tag)
                || next.timestamp_ms.saturating_sub(end) >= self.pause_threshold_ms
                || result.timestamp_ms.saturating_sub(previous.timestamp_ms) >= MAX_PARAGRAPH_MS
            { break; }
            first -= 1;
        }
        Some(self.google_finals.iter().skip(first).take(last - first + 1).map(|r| r.text.trim()).collect::<Vec<_>>().join(" "))
    }

    /// Force-finalize the current accumulated segment (e.g., on meeting end).
    pub fn flush(&mut self) -> Option<AccumulatorOutput> {
        if self.has_active && !self.current_text.is_empty() {
            let output = self.output(true, 1.0);
            self.current_text.clear();
            self.has_active = false;
            self.interim_new_line = None;
            Some(output)
        } else {
            None
        }
    }

    /// End the line being shown, interim words included, as a final line, and
    /// leave the next result a new id (the provider behind this accumulator is
    /// being replaced). Nothing when no line is showing.
    pub fn close_line(&mut self) -> Option<AccumulatorOutput> {
        let Some(mut shown) = self.last_interim.take() else {
            return self.flush();
        };
        if shown.id == format!("acc_{}", self.segment_counter + 1) {
            // Interim words on a line of their own (no final yet, or speech
            // after a pause): they own the next id.
            self.segment_counter += 1;
        }
        shown.is_final = true;
        shown.turn = None;
        self.interim_new_line = None;
        self.current_text.clear();
        self.has_active = false;
        Some(shown)
    }

    /// Withdraw an unconfirmed hypothesis without promoting it at a provider
    /// boundary. Confirmed paragraph text remains active for a subsequent flush.
    pub fn discard_interim(&mut self) -> Option<AccumulatorOutput> {
        self.interim_new_line = None;
        self.last_interim.take().map(|mut output| {
            output.text.clear();
            output.is_final = false;
            output.turn = None;
            output
        })
    }

    /// Update the pause threshold at runtime.
    pub fn set_pause_threshold(&mut self, ms: u64) {
        self.pause_threshold_ms = ms;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::Arc;

    const T0: u64 = 1_700_000_000_000;

    #[test]
    fn fix2_complete_question_is_not_context_for_next_statement() {
        let mut acc=SegmentAccumulator::new(3000);
        let mut a=TranscriptResult::clear_interim(); a.is_final=true; a.text="What is blocking the release?".into(); a.segment_id=Some("google_a".into()); a.timestamp_ms=1000; a.duration_ms=Some(1000);
        acc.feed_result(a.clone()); a.text="The deployment is tomorrow.".into(); a.segment_id=Some("google_b".into()); a.timestamp_ms=3800;
        assert_eq!(acc.feed_result(a)[0].question_context.as_deref(),Some("The deployment is tomorrow."));
    }
    #[test]
    fn a_removed_google_line_keeps_its_original_id() {
        let mut accumulator = acc();
        let mut result = fin("Earlier text", T0, Some(1000), None);
        result.segment_id = Some("google_removed".into());
        accumulator.feed_result(result.clone());
        result.text.clear();
        result.turn = Some(TurnSignal::Removed);
        let removed = accumulator.feed_result(result).pop().unwrap();
        assert_eq!(removed.id, "google_removed");
        assert_eq!(removed.turn, Some(TurnSignal::Removed));
        assert!(removed.text.is_empty());
        assert!(removed.question_context.is_none());
    }

    #[test]
    fn review_corrected_fragment_refreshes_context_without_changing_display_ids() {
        let mut accumulator = acc();
        let mut first = fin("Wrong", T0, Some(1000), None);
        first.segment_id = Some("google_first".into());
        let mut second = fin("me about the migration.", T0 + 2800, Some(1000), None);
        second.segment_id = Some("google_second".into());
        accumulator.feed_result(first.clone());
        accumulator.feed_result(second.clone());
        first.text = "Tell".into();
        let outputs = accumulator.feed_result(first);
        assert_eq!(outputs.len(), 2);
        assert_eq!(outputs[0].id, "google_second");
        assert_eq!(outputs[0].text, second.text);
        assert_eq!(outputs[0].question_context.as_deref(), Some("Tell me about the migration."));
        assert_eq!(outputs[0].turn, Some(TurnSignal::Replacement));
        assert!(outputs[0].context_only);
        assert_eq!(outputs[1].id, "google_first");
    }

    #[test]
    fn review_question_context_respects_pause_tag_and_speaker_boundaries() {
        for (pause, speaker, tag, joined) in [
            (1800, "Them", None, true), (3000, "Them", None, false),
            (1800, "User", None, false), (1800, "Them", Some("S2"), false),
        ] {
            let mut accumulator = acc();
            let mut first = fin("Tell", T0, Some(1000), Some("S1"));
            first.segment_id = Some("google_first".into());
            let mut second = fin("me about the migration.", T0 + 1000 + pause, Some(1000), tag);
            second.segment_id = Some("google_second".into());
            second.speaker = Some(speaker.into());
            accumulator.feed_result(first);
            let output = accumulator.feed_result(second).pop().unwrap();
            assert_eq!(output.question_context.as_deref(), Some(if joined { "Tell me about the migration." } else { "me about the migration." }));
        }
    }

    /// One paragraph per id, as the transcript shows them after these finals.
    fn shown(finals: &[(&str, u64, u64, &str)]) -> Vec<(String, String)> {
        let mut accumulator = SegmentAccumulator::new(3_000);
        let mut lines: Vec<(String, String, String)> = Vec::new();
        for (text, at, duration, tag) in finals {
            for out in accumulator.feed_result(fin(text, T0 + at, Some(*duration), Some(tag))) {
                let line = (out.id, out.speaker_tag.unwrap(), out.text);
                match lines.iter_mut().find(|l| l.0 == line.0) {
                    Some(old) => *old = line,
                    None => lines.push(line),
                }
            }
        }
        lines.into_iter().map(|(_, tag, text)| (tag, text)).collect()
    }

    fn lines(list: &[(&str, &str)]) -> Vec<(String, String)> {
        list.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect()
    }

    #[test]
    fn a_stray_piece_in_the_middle_of_a_sentence_goes_back_to_its_speaker() {
        let got = shown(&[("we should look at", 0, 1_500, "S1"), ("the budget", 1_600, 600, "S2"), ("before we hire anyone.", 2_300, 1_500, "S1")]);
        assert_eq!(got, lines(&[("S1", "we should look at"), ("S1", "the budget before we hire anyone.")]));
    }

    #[test]
    fn a_short_answer_after_a_finished_sentence_stays_with_who_gave_it() {
        let got = shown(&[("Can we start?", 0, 1_000, "S1"), ("Yes.", 1_100, 300, "S2"), ("Good, the budget.", 1_500, 1_000, "S1")]);
        assert_eq!(got, lines(&[("S1", "Can we start?"), ("S2", "Yes."), ("S1", "Good, the budget.")]));
    }

    #[test]
    fn a_longer_turn_a_pause_or_a_third_speaker_is_not_a_stray_piece() {
        let turn = shown(&[("so I think", 0, 800, "S1"), ("no wait a moment please", 900, 1_200, "S2"), ("we can", 2_200, 400, "S1")]);
        assert_eq!(turn.len(), 3);
        assert_eq!(turn[1].0, "S2");
        let pause = shown(&[("so I think", 0, 800, "S1"), ("okay", 2_000, 300, "S2"), ("we can", 2_400, 400, "S1")]);
        assert_eq!(pause[1].0, "S2", "the speaker had stopped");
        let third = shown(&[("so I think", 0, 800, "S1"), ("okay", 900, 300, "S2"), ("we can", 1_300, 400, "S3")]);
        assert_eq!(third[1].0, "S2");
    }

    #[test]
    fn explicit_withdrawal_removes_only_the_unconfirmed_hypothesis() {
        let mut accumulator = SegmentAccumulator::new(3_000);
        let mut partial = fin("Wait", T0, Some(100), None);
        partial.is_final = false;
        let initial = accumulator.feed_result(partial.clone());
        let clear = accumulator.feed_result(TranscriptResult::clear_interim());
        assert_eq!(clear[0].id, initial[0].id);
        assert!(clear[0].text.is_empty());
        assert!(!clear[0].is_final);
        assert!(accumulator.close_line().is_none());

        accumulator.feed_result(fin("Confirmed.", T0, Some(100), None));
        partial.timestamp_ms += 1_000;
        accumulator.feed_result(partial);
        let clear = accumulator.feed_result(TranscriptResult::clear_interim());
        assert_eq!(clear[0].id, initial[0].id);
        assert!(clear[0].text.is_empty());
        assert_eq!(accumulator.close_line().unwrap().text, "Confirmed.");
    }

    #[test]
    fn discard_interim_withdraws_hypothesis_but_preserves_confirmed_text_for_flush() {
        let mut accumulator = SegmentAccumulator::new(3_000);
        accumulator.feed_result(fin("Confirmed.", T0, Some(500), None));
        let mut partial = fin("guess", T0 + 600, Some(500), None);
        partial.is_final = false;
        let shown = accumulator.feed_result(partial).pop().unwrap();

        let clear = accumulator.discard_interim().unwrap();
        assert_eq!(clear.id, shown.id);
        assert!(clear.text.is_empty());
        assert!(!clear.is_final);
        assert_eq!(accumulator.flush().unwrap().text, "Confirmed.");
        assert!(accumulator.discard_interim().is_none());
    }

    fn fin(text: &str, start: u64, duration: Option<u64>, tag: Option<&str>) -> TranscriptResult {
        TranscriptResult {
            text: text.into(),
            is_final: true,
            confidence: 0.9,
            timestamp_ms: start,
            speaker: Some("Them".into()),
            language: None,
            segment_id: None,
            duration_ms: duration,
            speaker_tag: tag.map(str::to_string),
            turn: None,
        }
    }

    fn interim(text: &str, start: u64) -> TranscriptResult {
        TranscriptResult { is_final: false, ..fin(text, start, None, None) }
    }

    fn acc() -> SegmentAccumulator {
        SegmentAccumulator::with_clock(3000, Box::new(|| panic!("clock not expected")))
    }

    /// Feed all results; return every output in order.
    fn feed_all(acc: &mut SegmentAccumulator, results: Vec<TranscriptResult>) -> Vec<AccumulatorOutput> {
        results.into_iter().flat_map(|r| acc.feed_result(r)).collect()
    }

    #[test]
    fn deepgram_continuous_speech_is_one_paragraph() {
        // ~4 s finals with 0.3-0.8 s gaps: start-to-start is always >= 3 s,
        // but the silence between them is short.
        let mut a = acc();
        let mut start = T0;
        let mut results = Vec::new();
        for (i, gap) in [300u64, 800, 500, 400, 700, 300].iter().enumerate() {
            results.push(fin(&format!("part{i}"), start, Some(4_000), None));
            start += 4_000 + gap;
        }
        let outs = feed_all(&mut a, results);
        assert!(outs.iter().all(|o| o.id == "acc_1" && o.is_final));
        assert_eq!(outs.last().unwrap().text, "part0 part1 part2 part3 part4 part5");
        assert_eq!(outs.last().unwrap().timestamp_ms, T0);
    }

    #[test]
    fn long_silence_starts_a_new_paragraph() {
        let mut a = acc();
        a.feed_result(fin("Hello there.", T0, Some(4_000), None));
        // 3.5 s of silence after the first final ended.
        let outs = a.feed_result(fin("New topic.", T0 + 7_500, Some(2_000), None));
        assert_eq!(outs.len(), 2);
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_1", "Hello there."));
        assert_eq!((outs[1].id.as_str(), outs[1].text.as_str()), ("acc_2", "New topic."));
        assert_eq!(outs[1].timestamp_ms, T0 + 7_500);
    }

    #[test]
    fn paragraph_is_capped_at_sixty_seconds() {
        let mut a = acc();
        let mut ids = Vec::new();
        let mut start = T0;
        // 20 finals of 4 s with 0.5 s gaps = 90 s of continuous speech.
        for i in 0..20 {
            let outs = a.feed_result(fin(&format!("w{i}"), start, Some(4_000), None));
            ids.push(outs.last().unwrap().id.clone());
            start += 4_500;
        }
        // The paragraph spans >= 60 s after 14 finals (13 * 4.5 s + 4 s = 62.5 s).
        assert!(ids[..14].iter().all(|id| id == "acc_1"), "{ids:?}");
        assert!(ids[14..].iter().all(|id| id == "acc_2"), "{ids:?}");
    }

    #[test]
    fn speaker_tag_change_splits_and_untagged_final_continues() {
        let mut a = acc();
        a.feed_result(fin("I think so.", T0, Some(2_000), Some("S1")));
        let outs = a.feed_result(fin("No way.", T0 + 2_200, Some(1_000), Some("S2")));
        assert_eq!(outs.len(), 2);
        assert_eq!(outs[0].speaker_tag.as_deref(), Some("S1"));
        assert_eq!((outs[1].id.as_str(), outs[1].speaker_tag.as_deref()), ("acc_2", Some("S2")));
        assert_eq!(outs[1].speaker, "Them");
        // A final without word data keeps the current speaker's line.
        let outs = a.feed_result(fin("Really.", T0 + 3_400, Some(800), None));
        assert_eq!(outs.len(), 1);
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_2", "No way. Really."));
        assert_eq!(outs[0].speaker_tag.as_deref(), Some("S2"));
    }

    #[test]
    fn speaker_change_splits() {
        let mut a = acc();
        a.feed_result(fin("Hi", T0, Some(500), None));
        let outs = a.feed_result(TranscriptResult { speaker: Some("User".into()), ..fin("Hey", T0 + 600, Some(500), None) });
        assert_eq!(outs.last().unwrap().id, "acc_2");
        assert_eq!(outs.last().unwrap().speaker, "User");
    }

    #[test]
    fn unknown_duration_measures_from_arrival_of_previous_final() {
        let now = Arc::new(AtomicU64::new(T0 + 2_500));
        let clock_now = now.clone();
        let mut a = SegmentAccumulator::with_clock(3000, Box::new(move || clock_now.load(Ordering::SeqCst)));
        // Final for speech that started at T0 arrives at T0 + 2.5 s.
        a.feed_result(fin("one", T0, None, None));
        // Next utterance starts 1 s after that arrival: same paragraph.
        now.store(T0 + 6_000, Ordering::SeqCst);
        let outs = a.feed_result(fin("two", T0 + 3_500, None, None));
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_1", "one two"));
        // Next starts 4 s after the previous arrival: new paragraph.
        now.store(T0 + 11_000, Ordering::SeqCst);
        let outs = a.feed_result(fin("three", T0 + 10_000, None, None));
        assert_eq!(outs.last().unwrap().id, "acc_2");
    }

    #[test]
    fn stream_relative_timestamps_without_duration_stay_in_their_time_base() {
        // whisper.cpp / Groq style: ms since the stream started, no duration.
        let mut a = SegmentAccumulator::with_clock(3000, Box::new(|| panic!("clock not expected")));
        a.feed_result(fin("so we start to fine tune this", 1_200, None, None)); // ~2.4 s of speech
        let outs = a.feed_result(fin("almost cell by cell", 4_000, None, None));
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_1", "so we start to fine tune this almost cell by cell"));
        // 5 s of silence after the estimated end: new paragraph.
        let outs = a.feed_result(fin("Next point", 10_600, None, None));
        assert_eq!(outs.last().unwrap().id, "acc_2");
    }

    #[test]
    fn interim_extends_the_current_line_in_place() {
        let mut a = acc();
        let first = a.feed_result(interim("hel", T0));
        assert_eq!((first[0].id.as_str(), first[0].is_final), ("acc_1", false));
        a.feed_result(fin("Hello.", T0, Some(1_000), Some("S1")));
        let outs = a.feed_result(interim("how are", T0 + 1_200));
        assert_eq!(outs.len(), 1);
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_1", "Hello. how are"));
        assert!(!outs[0].is_final);
        assert_eq!(outs[0].timestamp_ms, T0);
        assert_eq!(outs[0].speaker_tag.as_deref(), Some("S1"));
    }

    fn signal(result: TranscriptResult, turn: TurnSignal) -> TranscriptResult {
        TranscriptResult { turn: Some(turn), ..result }
    }

    #[test]
    fn a_turn_signal_stays_on_the_output_for_its_result() {
        let mut a = acc();
        let eager = a.feed_result(signal(interim("What would", T0), TurnSignal::EagerEnd));
        assert_eq!(eager[0].turn, Some(TurnSignal::EagerEnd));

        let end = a.feed_result(signal(fin("What would you do?", T0, Some(1_000), None), TurnSignal::End));
        assert_eq!((end.len(), end[0].turn), (1, Some(TurnSignal::End)));

        // An interim extending the paragraph, then a final merged into it.
        let resumed = a.feed_result(signal(interim("And then", T0 + 1_500), TurnSignal::Resumed));
        assert_eq!(resumed[0].turn, Some(TurnSignal::Resumed));
        let merged = a.feed_result(signal(fin("And then?", T0 + 1_500, Some(800), None), TurnSignal::End));
        assert_eq!((merged.len(), merged[0].text.as_str()), (1, "What would you do? And then?"));
        assert_eq!(merged[0].turn, Some(TurnSignal::End));

        // Results without a signal carry none.
        assert_eq!(a.feed_result(interim("so", T0 + 2_500))[0].turn, None);
        assert_eq!(a.feed_result(fin("So.", T0 + 2_500, Some(300), None))[0].turn, None);
    }

    #[test]
    fn the_paragraph_a_new_one_closes_carries_no_signal() {
        let mut a = acc();
        a.feed_result(fin("Hello.", T0, Some(500), None));
        let outs = a.feed_result(signal(fin("New topic?", T0 + 10_000, Some(800), None), TurnSignal::End));
        assert_eq!(outs.len(), 2);
        assert_eq!((outs[0].text.as_str(), outs[0].turn), ("Hello.", None));
        assert_eq!((outs[1].text.as_str(), outs[1].turn), ("New topic?", Some(TurnSignal::End)));
        assert_eq!(a.flush().unwrap().turn, None);
    }

    #[test]
    fn flush_finalizes_once() {
        let mut a = acc();
        a.feed_result(fin("Bye.", T0, Some(500), None));
        let out = a.flush().unwrap();
        assert_eq!((out.id.as_str(), out.text.as_str(), out.is_final), ("acc_1", "Bye.", true));
        assert!(a.flush().is_none());
    }

    #[test]
    fn closing_a_line_with_only_interim_words_makes_them_a_final_and_moves_on() {
        let mut a = acc();
        let shown = a.feed_result(interim("good mor", T0));
        assert_eq!((shown[0].id.as_str(), shown[0].is_final), ("acc_1", false));

        let closed = a.close_line().unwrap();
        assert_eq!((closed.id.as_str(), closed.text.as_str(), closed.is_final), ("acc_1", "good mor", true));
        assert!(a.close_line().is_none(), "closed once");

        // The next provider's first final is a line of its own, not a rewrite of the old one.
        let next = a.feed_result(fin("buenos dias", T0 + 5_000, Some(500), None));
        assert_eq!((next[0].id.as_str(), next[0].text.as_str()), ("acc_2", "buenos dias"));
    }

    #[test]
    fn closing_a_line_keeps_the_interim_words_after_its_finals() {
        let mut a = acc();
        a.feed_result(fin("Hello there.", T0, Some(500), None));
        a.feed_result(interim("how ar", T0 + 700));

        let closed = a.close_line().unwrap();
        assert_eq!((closed.id.as_str(), closed.text.as_str(), closed.is_final), ("acc_1", "Hello there. how ar", true));
        let next = a.feed_result(fin("Hola.", T0 + 900, Some(300), None));
        assert_eq!(next[0].id, "acc_2");
    }

    #[test]
    fn closing_a_line_whose_interim_was_confirmed_adds_nothing_twice() {
        let mut a = acc();
        a.feed_result(interim("Hello", T0));
        a.feed_result(fin("Hello there.", T0, Some(500), None));
        let closed = a.close_line().unwrap();
        assert_eq!((closed.id.as_str(), closed.text.as_str()), ("acc_1", "Hello there."));
        assert!(a.close_line().is_none());
    }

    #[test]
    fn interim_after_a_pause_gets_its_own_line_and_the_final_takes_its_place() {
        let mut a = acc();
        a.feed_result(fin("Is that okay?", T0, Some(2_000), None));
        // 60 s of silence, then the speaker resumes.
        let resumed = T0 + 62_000;
        let outs = a.feed_result(interim("so about the", resumed));
        assert_eq!(outs.len(), 1);
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str(), outs[0].is_final), ("acc_2", "so about the", false));
        assert_eq!(outs[0].timestamp_ms, resumed);
        // A longer interim keeps the same new id and its own text only.
        let outs = a.feed_result(interim("so about the budget", resumed));
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_2", "so about the budget"));
        // The final lands on that id; the old paragraph is not re-emitted or changed.
        let outs = a.feed_result(fin("So about the budget.", resumed, Some(2_500), None));
        assert_eq!(outs.len(), 2);
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_1", "Is that okay?"));
        assert_eq!((outs[1].id.as_str(), outs[1].text.as_str(), outs[1].is_final), ("acc_2", "So about the budget.", true));
        assert_eq!(outs[1].timestamp_ms, resumed);
    }

    #[test]
    fn interim_within_the_threshold_still_extends_the_current_line() {
        let mut a = acc();
        a.feed_result(fin("Hello there.", T0, Some(2_000), None));
        // 1 s after the final ended: below the 3 s threshold.
        let outs = a.feed_result(interim("how are", T0 + 3_000));
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_1", "Hello there. how are"));
        assert_eq!(outs[0].timestamp_ms, T0);
    }

    #[test]
    fn interim_from_another_speaker_gets_its_own_line() {
        let mut a = acc();
        a.feed_result(fin("Hello there.", T0, Some(2_000), None));
        let you = TranscriptResult { speaker: Some("You".into()), ..interim("hi", T0 + 2_100) };
        let outs = a.feed_result(you);
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str(), outs[0].speaker.as_str()), ("acc_2", "hi", "You"));
    }

    #[test]
    fn a_tag_change_on_an_interim_continues_the_line_but_splits_on_the_final() {
        let mut a = acc();
        a.feed_result(fin("Hello there.", T0, Some(2_000), Some("S1")));
        let tagged = TranscriptResult { speaker_tag: Some("S2".into()), ..interim("yes", T0 + 2_100) };
        let outs = a.feed_result(tagged);
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_1", "Hello there. yes"));
        let outs = a.feed_result(fin("Yes.", T0 + 2_100, Some(500), Some("S2")));
        assert_eq!(outs.len(), 2);
        assert_eq!((outs[1].id.as_str(), outs[1].text.as_str()), ("acc_2", "Yes."));
    }

    #[test]
    fn interims_that_cross_the_threshold_mid_utterance_keep_one_line() {
        // Moving interim stamps: the first is inside the threshold, later ones pass it.
        let mut a = acc();
        a.feed_result(fin("Is that okay?", T0, Some(2_000), None));
        let mut ids = Vec::new();
        for (text, at) in [("so", T0 + 2_500), ("so about", T0 + 4_000), ("so about the budget", T0 + 9_000)] {
            let outs = a.feed_result(interim(text, at));
            assert_eq!(outs.len(), 1);
            ids.push((outs[0].id.clone(), outs[0].text.clone()));
        }
        assert_eq!(ids[2], ("acc_1".to_string(), "Is that okay? so about the budget".to_string()));
        assert!(ids.iter().all(|(id, _)| id == "acc_1"), "{ids:?}");
    }

    #[test]
    fn interims_after_a_pause_stay_on_the_new_line_even_if_a_stamp_moves_back() {
        let mut a = acc();
        a.feed_result(fin("Is that okay?", T0, Some(2_000), None));
        let first = a.feed_result(interim("so", T0 + 62_000));
        assert_eq!(first[0].id, "acc_2");
        // A later interim stamped inside the threshold of the old line still stays on acc_2.
        let later = a.feed_result(interim("so about", T0 + 2_500));
        assert_eq!((later[0].id.as_str(), later[0].text.as_str()), ("acc_2", "so about"));
        // After the final, the next utterance is decided afresh.
        a.feed_result(fin("So about it.", T0 + 62_000, Some(1_000), None));
        let next = a.feed_result(interim("and", T0 + 63_500));
        assert_eq!((next[0].id.as_str(), next[0].text.as_str()), ("acc_2", "So about it. and"));
    }

    #[test]
    fn closing_a_line_after_a_new_line_interim_keeps_the_old_paragraph_untouched() {
        let mut a = acc();
        a.feed_result(fin("Is that okay?", T0, Some(2_000), None));
        a.feed_result(interim("so about the", T0 + 62_000));

        let closed = a.close_line().unwrap();
        assert_eq!((closed.id.as_str(), closed.text.as_str(), closed.is_final), ("acc_2", "so about the", true));
        assert_eq!(closed.timestamp_ms, T0 + 62_000);
        assert!(a.close_line().is_none(), "closed once");

        // The next result is a fresh line, neither the old one nor the closed one.
        let next = a.feed_result(fin("Hola.", T0 + 63_000, Some(300), None));
        assert_eq!(next.len(), 1);
        assert_eq!((next[0].id.as_str(), next[0].text.as_str()), ("acc_3", "Hola."));
    }

    #[test]
    fn an_interim_after_close_line_or_flush_gets_a_fresh_line_decision() {
        // Decided "new line" before the line was closed...
        let mut a = acc();
        a.feed_result(fin("Is that okay?", T0, Some(2_000), None));
        a.feed_result(interim("so", T0 + 62_000));
        a.close_line();
        a.feed_result(fin("Fine.", T0 + 63_000, Some(500), None));
        // ...and a new utterance right after the next final is decided again.
        let outs = a.feed_result(interim("and", T0 + 64_000));
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_3", "Fine. and"));

        // Decided "continue", then flush: the next interim is its own line, not stuck on continue.
        let mut a = acc();
        a.feed_result(fin("Hello.", T0, Some(500), None));
        let outs = a.feed_result(interim("how", T0 + 700));
        assert_eq!(outs[0].id, "acc_1");
        a.flush();
        let outs = a.feed_result(interim("again", T0 + 800));
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_2", "again"));
    }

    #[test]
    fn the_final_follows_its_interim_when_the_threshold_changes_in_between() {
        let mut a = acc();
        a.feed_result(fin("Is that okay?", T0, Some(1_000), None));
        // 4 s of silence with a 3 s threshold: the interim gets its own line.
        let outs = a.feed_result(interim("so", T0 + 5_000));
        assert_eq!(outs[0].id, "acc_2");
        a.set_pause_threshold(10_000);
        let outs = a.feed_result(fin("So about it.", T0 + 5_000, Some(1_000), None));
        assert_eq!(outs.len(), 2);
        assert_eq!((outs[0].id.as_str(), outs[0].text.as_str()), ("acc_1", "Is that okay?"));
        assert_eq!((outs[1].id.as_str(), outs[1].text.as_str()), ("acc_2", "So about it."));
    }
}
