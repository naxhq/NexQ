// Sub-PRD 6: Question detection
// Layer 1: Regex (sentences ending ?, interrogative words)
// Layer 2: Interview-specific contextual patterns
//
// The word lists are language packs (see `question_packs`): one data file per
// language, with its own cases file. A side uses the pack of its transcription
// language (see `QuestionLanguage`); Chinese and Japanese are recognized by
// their script and are always on.
//
// A line is scored by a few independent signals (`SIGNALS`). The strongest one
// wins, so another signal, such as a trained classifier, plugs in by joining
// that list.

use serde::{Deserialize, Serialize};

use super::question_packs::{registry, Lexicon, ENGLISH};

/// A detected question from the transcript.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedQuestion {
    pub text: String,
    pub confidence: f64,
    pub timestamp_ms: u64,
    pub source: String,
    /// Diarization tag ("S2") of the person who asked, when the line has one.
    /// The window turns it into the person's name when it asks (names live there).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speaker_tag: Option<String>,
}

/// Detects questions in transcript text using two layers:
/// - Layer 1: Regex patterns (question marks, interrogative words)
/// - Layer 2: Interview-specific contextual patterns
pub struct QuestionDetector {
    ignore_call_checks: bool,
    ignored_phrases: std::collections::HashSet<String>,
}

/// The language whose word lists a line is checked against.
///
/// Applying every list at once would turn ordinary English into questions
/// ("It was fine" starts like German "Was ...", "Will see" like "Will ..."),
/// so a side uses the lists of the language it is transcribed in. On
/// Auto-detect that is the language the engine reports, when it reports one;
/// until then `Auto` uses the English lists plus only those entries of the
/// other languages that no other language uses as an ordinary word.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum QuestionLanguage {
    #[default]
    Auto,
    /// The pack with this code (`en`, `de`, `pt-BR`...).
    Pack(&'static str),
}

impl QuestionLanguage {
    /// The language of a transcription language code ("de-DE", "pt-BR", "ru",
    /// "auto"). A language without a pack of its own (Italian, Korean...)
    /// keeps the English one, which is what every language got before.
    pub fn from_code(code: &str) -> Self {
        let primary = super::question_packs::primary_subtag(code);
        if matches!(primary.as_str(), "" | "auto" | "multi") {
            return Self::Auto;
        }
        let registry = registry();
        match registry.for_primary(&primary).or_else(|| registry.pack(ENGLISH)) {
            Some(pack) => Self::Pack(&pack.code),
            None => Self::Auto,
        }
    }

    /// The language of a side: the one picked for it, or, on Auto-detect, the
    /// one its engine reported last (`None` while it reports none).
    pub fn resolve(configured: &str, reported: Option<&str>) -> Self {
        match Self::from_code(configured) {
            Self::Auto => reported.map_or(Self::Auto, Self::from_code),
            picked => picked,
        }
    }

    /// The word lists this language reads a line with.
    fn lexicon(self) -> &'static Lexicon {
        let registry = registry();
        match self {
            Self::Auto => registry.auto(),
            Self::Pack(code) => registry.reading(code).unwrap_or_else(|| registry.auto()),
        }
    }
}

/// Common Chinese question words, including simplified and traditional forms.
const CHINESE_QUESTION_WORDS: &[&str] = &[
    "什么", "什麼", "怎么", "怎麼", "为什么", "為什麼",
    "哪", "谁", "誰", "多少", "如何",
];

/// Phrases where a Chinese question word means "any" or "no matter" rather
/// than asking (没什么问题 "no problem", 无论如何 "no matter what").
const CHINESE_NON_QUESTION_PHRASES: &[&str] = &[
    "没什么", "沒什麼", "什么都", "什麼都", "什么也", "什麼也",
    "不怎么", "不怎麼", "哪怕", "谁都", "誰都", "谁也", "誰也",
    "无论", "無論", "不管", "多多少少",
];

/// Japanese question endings. A bare か also ends ordinary words
/// (静か "quiet", 確か "surely", とか "and so on"), so it isn't enough alone.
const JAPANESE_QUESTION_ENDINGS: &[&str] = &[
    "ですか", "ますか", "ませんか", "でしたか", "ましたか",
    "でしょうか", "ましょうか", "のか", "ないか",
];

/// A line below this confidence is not a question.
const MIN_CONFIDENCE: f64 = 0.5;
/// The sentence ends with a question mark.
const CONFIDENCE_MARK: f64 = 0.95;
/// The sentence is a Chinese or Japanese question without a mark, or starts with a question word.
const CONFIDENCE_WEAK: f64 = 0.6;
/// The sentence has an interview prompt in it.
const CONFIDENCE_PATTERN: f64 = 0.85;

/// A sentence, ready to be scored: the text as it was spoken, in lowercase with
/// a straight apostrophe, and cut into words, and the lists it is read with.
struct Line<'a> {
    text: &'a str,
    lower: &'a str,
    words: &'a [&'a str],
    lexicon: &'a Lexicon,
}

/// One reason to take a sentence for a question. It says how sure it is, from 0.0
/// (no reason) to 1.0.
trait Signal {
    fn score(&self, line: &Line<'_>) -> f64;
}

/// "Why?" and "计划完成了？".
struct QuestionMark;

impl Signal for QuestionMark {
    fn score(&self, line: &Line<'_>) -> f64 {
        if line.text.ends_with(['?', '？']) { CONFIDENCE_MARK } else { 0.0 }
    }
}

/// Chinese and Japanese question words and endings. STT may omit question
/// marks or use a full stop instead.
struct CjkQuestion;

impl Signal for CjkQuestion {
    fn score(&self, line: &Line<'_>) -> f64 {
        if is_cjk_question(line.text) { CONFIDENCE_WEAK } else { 0.0 }
    }
}

/// An interrogative word at the start ("What did you do"), unless the sentence
/// has a phrase where that word means "any" ("was auch immer").
struct Starter;

impl Signal for Starter {
    fn score(&self, line: &Line<'_>) -> f64 {
        if starts_with_starter(line.words, line.lexicon, false) && !has_non_question_phrase(line.lower, line.lexicon) {
            CONFIDENCE_WEAK
        } else {
            0.0
        }
    }
}

/// An interview prompt anywhere in the sentence ("walk me through"). Interview
/// patterns are strong signals.
struct InterviewPattern;

impl Signal for InterviewPattern {
    fn score(&self, line: &Line<'_>) -> f64 {
        if line.lexicon.patterns.iter().any(|pattern| contains_phrase(line.lower, pattern)) {
            CONFIDENCE_PATTERN
        } else {
            0.0
        }
    }
}

/// Every signal, and the only place they are listed. Their scores are combined
/// by `question_score`.
const SIGNALS: &[&dyn Signal] = &[&QuestionMark, &CjkQuestion, &Starter, &InterviewPattern];

/// How sure the signals are that a sentence is a question: the strongest of them.
fn question_score(line: &Line<'_>) -> f64 {
    SIGNALS.iter().map(|signal| signal.score(line)).fold(0.0, f64::max)
}

impl Default for QuestionDetector {
    fn default() -> Self {
        Self::new()
    }
}

impl QuestionDetector {
    pub fn new() -> Self {
        Self::from_defaults(&super::action_config::GlobalDefaults::default())
    }

    pub(super) fn from_defaults(settings: &super::action_config::GlobalDefaults) -> Self {
        let ignored_phrases = settings.ignored_question_phrases.lines()
            .map(|line| words_of(&normalized(line)).join(" "))
            .filter(|key| !key.is_empty())
            .collect();
        Self { ignore_call_checks: settings.ignore_call_checks, ignored_phrases }
    }

    // Only bundled rules are regexes. User input is literal, one full sentence per line.
    fn ignores(&self, words: &[&str]) -> bool {
        let key = words.join(" ");
        self.ignored_phrases.contains(&key) || (self.ignore_call_checks && is_call_check(&key))
    }

    /// Detect questions in text of unknown language (`QuestionLanguage::Auto`).
    /// Returns a list of detected questions with confidence scores.
    pub fn detect_questions(&self, text: &str, timestamp_ms: u64, source: &str) -> Vec<DetectedQuestion> {
        self.detect_questions_in(text, timestamp_ms, source, QuestionLanguage::Auto)
    }

    /// Detect questions in text spoken in `language`.
    pub fn detect_questions_in(
        &self,
        text: &str,
        timestamp_ms: u64,
        source: &str,
        language: QuestionLanguage,
    ) -> Vec<DetectedQuestion> {
        self.detect_questions_with(text, timestamp_ms, source, language.lexicon())
    }

    /// Detect questions in text read with the word lists `lexicon`.
    pub fn detect_questions_with(
        &self,
        text: &str,
        timestamp_ms: u64,
        source: &str,
        lexicon: &Lexicon,
    ) -> Vec<DetectedQuestion> {
        let mut questions: Vec<DetectedQuestion> = Vec::new();

        // Split text into sentences
        let sentences = split_sentences(text);

        for sentence in &sentences {
            let trimmed = sentence.trim();
            // Short questions such as "谁？" and "Why?" are valid, but
            // punctuation-only fragments are not. A tag on its own asks nothing.
            if !trimmed.chars().any(char::is_alphanumeric) {
                continue;
            }

            let lower = normalized(trimmed);
            let words = words_of(&lower);
            if self.ignores(&words) || is_tag_question(&words, lexicon) {
                continue;
            }
            let confidence = question_score(&Line { text: trimmed, lower: &lower, words: &words, lexicon });

            // Only include if confidence is above threshold
            if confidence >= MIN_CONFIDENCE {
                questions.push(DetectedQuestion {
                    text: trimmed.to_string(),
                    confidence,
                    timestamp_ms,
                    source: source.to_string(),
                    speaker_tag: None,
                });
            }
        }

        questions
    }

    pub(super) fn looks_like_new_question(&self, text: &str, language: QuestionLanguage) -> bool {
        let lexicon = language.lexicon();
        if !self.detect_questions_with(text, 0, "", lexicon).is_empty() {
            return true;
        }
        split_sentences(text).iter().any(|sentence| {
            let lower = normalized(sentence);
            let words = words_of(&lower);
            if self.ignores(&words) { return false; }
            let lead_ins = words.iter().take_while(|word| is_lead_in(word, lexicon)).count();
            starts_with_starter(&words[lead_ins..], lexicon, true) && !has_non_question_phrase(&lower, lexicon)
        })
    }
}

/// Whether `text`, a new line from the other party that may still be growing,
/// already reads as a question: the detector finds one, or a sentence starts
/// with a question word after a lead-in such as "so" or "and" ("So how did you
/// handle that"). Used only to decide that a newer question replaces an older
/// one; it does not change what `detect_questions_in` reports. It reads the
/// line with the same word lists as the detector.
pub fn looks_like_new_question(text: &str, language: QuestionLanguage) -> bool {
    QuestionDetector::new().looks_like_new_question(text, language)
}

/// A sentence in lowercase, with the typographic apostrophe made straight
/// ("what\u{2019}s" and "qu\u{2019}est-ce" are what the lists spell). Entries of
/// a pack are written in this form too.
pub(crate) fn normalized(sentence: &str) -> String {
    sentence.to_lowercase().replace('\u{2019}', "'")
}

/// The words of a lowercase sentence, without the punctuation around them
/// ("¿Cómo" is "cómo"). Apostrophes and hyphens inside a word stay ("qu'est-ce").
fn words_of(lower: &str) -> Vec<&str> {
    lower
        .split(|c: char| {
            c.is_whitespace()
                || matches!(
                    c,
                    ',' | '.' | '。' | '?' | '？' | '!' | '！' | '…' | ';' | ':' | '¿' | '¡' | '"' | '«' | '»' | '(' | ')' | '—' | '–'
                )
        })
        .map(|word| word.trim_matches(['\'', '-']))
        .filter(|word| !word.is_empty())
        .collect()
}

/// Whether `phrase` stands in `text` as whole words ("wie gesagt" is in "ja, wie
/// gesagt", but "was" is not in "etwas"). Letters of any script count as word characters.
fn contains_phrase(text: &str, phrase: &str) -> bool {
    text.match_indices(phrase).any(|(start, _)| {
        let before = text[..start].chars().next_back();
        let after = text[start + phrase.len()..].chars().next();
        !before.is_some_and(char::is_alphanumeric) && !after.is_some_and(char::is_alphanumeric)
    })
}

/// Whether a sentence has a phrase where a question word means "any" or "no
/// matter" ("was auch immer").
fn has_non_question_phrase(lower: &str, lexicon: &Lexicon) -> bool {
    lexicon.not_questions.iter().any(|phrase| contains_phrase(lower, phrase))
}

/// Whether `words` open with a question starter of the lists. With `stem`, a
/// contraction counts as its word ("what's" as "what").
fn starts_with_starter(words: &[&str], lexicon: &Lexicon, stem: bool) -> bool {
    let Some(&first) = words.first() else {
        return false;
    };
    let stemmed = if stem { question_word_stem(first) } else { first };
    lexicon.starters.iter().any(|starter| {
        let mut parts = starter.split_whitespace();
        let head = parts.next().unwrap_or("");
        (first == head || stemmed == head) && parts.enumerate().all(|(i, part)| words.get(i + 1) == Some(&part))
    })
}

/// A word without its contraction ("what's" and "what\u{2019}s" are "what").
/// Negations ("can't") are left whole: they are not question starters.
fn question_word_stem(word: &str) -> &str {
    if word.ends_with("n't") || word.ends_with("n\u{2019}t") {
        return word;
    }
    word.split(['\'', '\u{2019}']).next().unwrap_or(word)
}

/// Whether `word` can come before a tag or a question ("so", "und", "pues").
fn is_lead_in(word: &str, lexicon: &Lexicon) -> bool {
    lexicon.lead_ins.iter().any(|lead_in| lead_in == word)
}

/// Connection checks can contain a question mark or a question starter but
/// ask nothing of the AI. The overlay also reads these full-sentence rules.
fn is_call_check(key: &str) -> bool {
    static CHECK: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        let patterns: Vec<&str> = serde_json::from_str(include_str!("../../../src/lib/callChecks.json")).unwrap();
        regex::Regex::new(&format!("^(?:{})$", patterns.join("|"))).unwrap()
    });
    CHECK.is_match(key)
}

/// Whether a sentence is only a tag, with or without words leading into it.
fn is_tag_question(words: &[&str], lexicon: &Lexicon) -> bool {
    let lead_ins = words
        .iter()
        .take(words.len().saturating_sub(1))
        .take_while(|word| is_lead_in(word, lexicon))
        .count();
    // Without the lead-ins first: "no es así" starts with a lead-in and is a tag all the same.
    [words[lead_ins..].join(" "), words.join(" ")]
        .iter()
        .any(|candidate| lexicon.tags.iter().any(|tag| tag == candidate))
}

/// Chinese and Japanese question signals for a sentence without a question
/// mark. Question particles count only at the end of the sentence; Chinese
/// question words need no whitespace boundaries. Auto-Trigger answers detected
/// questions, so suggestions such as 我们开始吧 ("let's start") are left out.
fn is_cjk_question(sentence: &str) -> bool {
    let body = sentence.trim_end_matches(['.', '!', '。', '！', '…']);
    body.ends_with(['吗', '嗎', '呢'])
        || JAPANESE_QUESTION_ENDINGS.iter().any(|ending| body.ends_with(ending))
        || (CHINESE_QUESTION_WORDS.iter().any(|word| body.contains(word))
            && !CHINESE_NON_QUESTION_PHRASES.iter().any(|phrase| body.contains(phrase)))
}

/// Split text into sentences using common sentence terminators.
fn split_sentences(text: &str) -> Vec<String> {
    let mut sentences = Vec::new();
    let mut current = String::new();

    for ch in text.chars() {
        current.push(ch);
        if matches!(ch, '.' | '?' | '!' | '。' | '？' | '！' | '\n') {
            let trimmed = current.trim().to_string();
            if !trimmed.is_empty() {
                sentences.push(trimmed);
            }
            current.clear();
        }
    }

    // Don't forget the last sentence fragment (may not end with punctuation)
    let trimmed = current.trim().to_string();
    if !trimmed.is_empty() {
        sentences.push(trimmed);
    }

    sentences
}

#[cfg(test)]
mod tests {
    use super::*;
    use QuestionLanguage::{Auto, Pack};

    // The languages of the tests, named as they were when each one was an enum variant.
    #[allow(non_upper_case_globals)]
    const English: QuestionLanguage = Pack("en");
    #[allow(non_upper_case_globals)]
    const German: QuestionLanguage = Pack("de");
    #[allow(non_upper_case_globals)]
    const Spanish: QuestionLanguage = Pack("es");
    #[allow(non_upper_case_globals)]
    const French: QuestionLanguage = Pack("fr");
    #[allow(non_upper_case_globals)]
    const Portuguese: QuestionLanguage = Pack("pt-BR");
    #[allow(non_upper_case_globals)]
    const Russian: QuestionLanguage = Pack("ru");

    /// What `detect_questions_in` finds for one line, as (found, confidence).
    fn detect(text: &str, language: QuestionLanguage) -> Option<f64> {
        QuestionDetector::new()
            .detect_questions_in(text, 0, "Them", language)
            .first()
            .map(|q| q.confidence)
    }

    #[test]
    fn detects_full_width_and_short_questions() {
        for text in ["计划完成了？", "準備できました？", "谁？", "Why?"] {
            let questions = QuestionDetector::new().detect_questions(text, 42, "Them");
            assert_eq!(questions.len(), 1, "{text}");
            assert_eq!(questions[0].text, text);
            assert_eq!(questions[0].confidence, 0.95);
            assert_eq!(questions[0].timestamp_ms, 42);
            assert_eq!(questions[0].source, "Them");
        }
    }

    #[test]
    fn skips_a_bare_tag_but_keeps_short_questions() {
        for text in ["Right?", "right?", "Okay?", "Yeah, right?", "So, right?", "You know?", "Isn't it?", "Really?"] {
            let questions = QuestionDetector::new().detect_questions(text, 0, "Them");
            assert!(questions.is_empty(), "{text}");
        }
        for text in ["Why?", "Is that right?", "Right now?", "And you?"] {
            let questions = QuestionDetector::new().detect_questions(text, 0, "Them");
            assert_eq!(questions.len(), 1, "{text}");
        }
    }

    #[test]
    fn connection_checks_do_not_replace_a_substantive_question() {
        for text in ["Ты здесь?", "Господи, меня слышно, да?", "Как меня слышно?", "Can you hear me?"] {
            assert_eq!(detect(text, Russian), None, "{text}");
            assert!(!looks_like_new_question(text, Russian), "{text}");
        }
        let found = QuestionDetector::new().detect_questions_in(
            "Ты здесь? Где проект? Видно экран? Ты здесь используешь RAII?", 0, "Them", Russian,
        );
        assert_eq!(found.iter().map(|q| q.text.as_str()).collect::<Vec<_>>(),
            ["Где проект?", "Ты здесь используешь RAII?"]);
    }

    #[test]
    fn literal_exclusions_apply_to_finals_and_interim_starters() {
        let detector = QuestionDetector::from_defaults(&super::super::action_config::GlobalDefaults {
            ignore_call_checks: false,
            ignored_question_phrases: "  Когда,  начинаем?\r\n\n How are YOU\nC++\n.*\n始めますか。".into(),
            ..Default::default()
        });
        for check in ["Когда начинаем?", "how are you?", "C++?", "始めますか？"] {
            assert!(detector.detect_questions(check, 0, "Them").is_empty(), "{check}");
            assert!(!detector.looks_like_new_question(check, Auto), "{check}");
        }
        assert!(!detector.looks_like_new_question("How are you", English));
        assert!(detector.looks_like_new_question("Can you hear me?", English));
        let found = detector.detect_questions("Когда начинаем? Когда начинаем сборку? Ты здесь? C?", 0, "Them");
        assert_eq!(found.iter().map(|q| q.text.as_str()).collect::<Vec<_>>(),
            ["Когда начинаем сборку?", "Ты здесь?", "C?"]);
    }

    #[test]
    fn a_trailing_tag_leaves_the_question_before_it() {
        let questions = QuestionDetector::new().detect_questions(
            "Is that what you were thinking about? Right?", 0, "Them",
        );
        assert_eq!(
            questions.iter().map(|q| q.text.as_str()).collect::<Vec<_>>(),
            ["Is that what you were thinking about?"]
        );
    }

    #[test]
    fn detects_chinese_questions_without_question_marks() {
        for text in [
            "准备好了吗", "準備好了嗎。", "你的计划呢",
            "这是什么", "這是什麼", "这个问题怎么解决", "這個問題怎麼解決",
            "为什么需要重试", "為什麼需要重試", "哪天发布", "选哪个方案",
            "谁来负责", "誰來負責", "需要多少时间", "如何开始",
        ] {
            let questions = QuestionDetector::new().detect_questions(text, 0, "You");
            assert_eq!(questions.len(), 1, "{text}");
            assert_eq!(questions[0].confidence, 0.6, "{text}");
        }
    }

    #[test]
    fn detects_japanese_question_endings() {
        for text in ["準備できましたか", "いつ始めますか。", "これでよいですか！", "一緒に行きませんか", "どうでしょうか"] {
            let questions = QuestionDetector::new().detect_questions(text, 0, "Them");
            assert_eq!(questions.len(), 1, "{text}");
            assert_eq!(questions[0].confidence, 0.6, "{text}");
        }
    }

    #[test]
    fn separates_cjk_sentences_and_unpunctuated_lines() {
        let questions = QuestionDetector::new().detect_questions(
            "今天讨论进度。计划完成了吗？谢谢！\n準備できましたか\nCan we start?", 7, "Them",
        );
        assert_eq!(
            questions.iter().map(|q| q.text.as_str()).collect::<Vec<_>>(),
            ["计划完成了吗？", "準備できましたか", "Can we start?"]
        );
    }

    #[test]
    fn preserves_english_confidence_and_ignores_statements() {
        for (text, confidence) in [
            ("What is the plan?", 0.95),
            ("How can we start", 0.6),
            ("Tell me about your last project", 0.85),
        ] {
            let questions = QuestionDetector::new().detect_questions(text, 0, "Them");
            assert_eq!(questions.len(), 1, "{text}");
            assert_eq!(questions[0].confidence, confidence);
        }
        for text in [
            "", "   ", "！？??...", "会议结束了。谢谢大家！", "会議は終了しました。", "The meeting is over.",
            // Suggestions and indefinite uses of question words are statements.
            "我们开始吧", "好，那就这样吧。", "没什么问题", "我什么都可以", "无论如何都要按时完成",
            "不管怎么样，我们明天发布", "哪怕晚一点也没关系",
            // Words that merely end in か.
            "とても静か", "確か", "コーヒーとか",
        ] {
            assert!(QuestionDetector::new().detect_questions(text, 0, "Them").is_empty(), "{text}");
        }
    }

    #[test]
    fn a_new_question_may_start_with_a_lead_in_or_a_contraction() {
        assert!(looks_like_new_question("So what's your current role", Auto));
        assert!(looks_like_new_question("So what\u{2019}s your current role", Auto));
        assert!(looks_like_new_question("And how'd you do that", Auto));
        assert!(!looks_like_new_question("That's fine", Auto));
        assert!(!looks_like_new_question("Can't say I mind", Auto));
    }

    #[test]
    fn detects_german_questions_without_question_marks() {
        // The sentences of the issue, with the confidence the English branch gives the same shape.
        for (text, confidence) in [
            ("Was hast du bisher gemacht", 0.6),
            ("Warum haben Sie sich bei uns beworben", 0.6),
            ("Können Sie das kurz erklären", 0.6),
            ("Erzählen Sie mal von sich", 0.85),
            ("Wie würden Sie das lösen", 0.85),
        ] {
            assert_eq!(detect(text, German), Some(confidence), "{text}");
        }
        assert_eq!(detect("Was hast du bisher gemacht?", German), Some(0.95));
        // Every inflected form of a starter, with an umlaut or ß, in any case.
        for text in [
            "WIESO nicht", "weshalb dauert das so lange", "Wann ist der Termin", "Wo liegt das Problem",
            "Woher wissen Sie das", "Wohin geht die Reise", "Wer ist zuständig", "Welche Rolle haben Sie",
            "Welcher Ansatz passt", "Welches Tool nutzen Sie", "Welchen Plan haben wir", "Welchem Team gehören Sie an",
            "Kann ich das sehen", "Könnte das klappen", "Könnten wir anfangen", "Würde das helfen",
            "Würden Sie das noch mal sagen", "Ist das klar", "Sind wir fertig", "Gibt es einen Plan",
            "Haben Sie Fragen", "Hast du Zeit", "Weißt du das noch", "Sollen wir starten", "Darf ich etwas fragen",
        ] {
            assert_eq!(detect(text, German), Some(0.6), "{text}");
        }
        for text in [
            "Beschreiben Sie eine schwierige Situation", "Geben Sie ein Beispiel", "Haben Sie Erfahrung mit Rust",
            "Und wie würden Sie das lösen", "Sagen Sie mir Ihre Stärken",
        ] {
            assert_eq!(detect(text, German), Some(0.85), "{text}");
        }
    }

    #[test]
    fn german_non_questions_and_statements_are_not_detected() {
        for text in [
            "Was auch immer Sie sagen", "Wie auch immer, wir machen weiter", "Egal was passiert",
            "Wer auch immer das war", "So was habe ich noch nie gesehen", "Wie gesagt, das dauert",
            "Das ist ein guter Plan", "Wir sind fertig", "Es gibt keinen Grund", "Die Sitzung ist vorbei.",
        ] {
            assert_eq!(detect(text, German), None, "{text}");
        }
        // The same words still make a question with a question mark, and the interview phrases still count.
        assert_eq!(detect("Wie auch immer?", German), Some(0.95));
        assert_eq!(detect("Wie würden Sie das lösen, wie auch immer", German), Some(0.85));
        // English sentences are not German questions.
        assert_eq!(detect("It was fine", German), None);
        assert_eq!(detect("Will see how it goes", German), None);
        assert_eq!(detect("What did you do", German), None);
        // A tag in German asks nothing.
        for text in ["Oder?", "Ne?", "Ja, genau?", "Nicht wahr?", "Stimmt?"] {
            assert_eq!(detect(text, German), None, "{text}");
        }
        assert_eq!(detect("Stimmt das?", German), Some(0.95));
    }

    #[test]
    fn detects_spanish_questions_without_question_marks() {
        for (text, confidence) in [
            ("¿Cómo resolverías este problema", 0.85),
            ("Cómo estás", 0.6),
            ("¿Qué experiencia tienes con Rust", 0.6),
            ("Por qué dejaste tu trabajo anterior", 0.6),
            ("Dónde trabajabas antes", 0.6),
            ("Cuál es tu mayor fortaleza", 0.6),
            ("Quién lideraba el equipo", 0.6),
            ("Cuánto tiempo tomó", 0.6),
            ("Puedes explicar esa decisión", 0.85),
            ("Podrías repetir la pregunta", 0.6),
            ("Cuéntame sobre tu último proyecto", 0.85),
            ("Háblame de tu experiencia", 0.85),
            ("Dame un ejemplo de liderazgo", 0.85),
            ("Hay algún problema con el plan", 0.6),
            ("Tienes experiencia con bases de datos", 0.85),
        ] {
            assert_eq!(detect(text, Spanish), Some(confidence), "{text}");
        }
        for text in [
            "Lo que sea", "Como sea, seguimos", "Quien sea que lo haya hecho", "Da igual",
            "Qué bien que viniste", "Eso es todo por hoy.", "Hay muchas opciones", "Es importante terminar",
        ] {
            assert_eq!(detect(text, Spanish), None, "{text}");
        }
        for text in ["Verdad?", "Vale?", "¿Sabes?"] {
            assert_eq!(detect(text, Spanish), None, "{text}");
        }
        assert_eq!(detect("It was fine", Spanish), None);
    }

    #[test]
    fn detects_french_questions_without_question_marks() {
        for (text, confidence) in [
            ("Pourquoi avez-vous postulé chez nous", 0.6),
            ("Comment gérez-vous le stress", 0.85),
            ("Qu'est-ce que vous avez fait", 0.6),
            ("Qu\u{2019}est-ce que vous avez fait", 0.6),
            ("Est-ce que vous pouvez répéter", 0.6),
            ("Pouvez-vous expliquer ce choix", 0.85),
            ("Quelle est votre expérience avec Rust", 0.85),
            ("Où travailliez-vous avant", 0.6),
            ("Quand avez-vous commencé", 0.6),
            ("Combien de personnes dans l'équipe", 0.6),
            ("Avez-vous des questions", 0.6),
            ("Parlez-moi de votre dernier projet", 0.85),
            ("Racontez-moi une situation difficile", 0.85),
            ("Décrivez un échec", 0.6),
            ("Donnez-moi un exemple", 0.85),
            ("Y a-t-il un problème", 0.6),
            ("Avec qui travailliez-vous", 0.6),
        ] {
            assert_eq!(detect(text, French), Some(confidence), "{text}");
        }
        for text in [
            "Quoi que vous disiez", "Qui que ce soit", "N'importe quoi", "Peu importe", "La réunion est terminée.",
            "Nous avons fini",
        ] {
            assert_eq!(detect(text, French), None, "{text}");
        }
        for text in ["N'est-ce pas?", "D'accord?", "Hein?", "Tu vois?"] {
            assert_eq!(detect(text, French), None, "{text}");
        }
        assert_eq!(detect("Pour quoi faire", French), None);
        assert_eq!(detect("It was fine", French), None);
    }

    #[test]
    fn detects_portuguese_questions_without_question_marks() {
        for (text, confidence) in [
            ("Como você resolveria isso", 0.85),
            ("O que você fez antes", 0.6),
            ("Por que você saiu do emprego", 0.6),
            ("Por quê", 0.6),
            ("Onde você trabalhava", 0.6),
            ("Quando você começou", 0.6),
            ("Quem liderava o time", 0.6),
            ("Qual é a sua experiência com Rust", 0.85),
            ("Quais foram os resultados", 0.6),
            ("Quanto tempo levou", 0.6),
            ("Você pode explicar essa decisão", 0.85),
            ("Poderia repetir a pergunta", 0.6),
            ("Fale sobre o seu último projeto", 0.85),
            ("Conte-me sobre uma situação difícil", 0.85),
            ("Descreva uma situação", 0.85),
            ("Me dê um exemplo", 0.85),
            ("Existe algum problema", 0.6),
        ] {
            assert_eq!(detect(text, Portuguese), Some(confidence), "{text}");
        }
        for text in [
            "Tanto faz", "Não importa", "O que quer que seja", "Como eu disse, vamos seguir", "A reunião acabou.",
            "Pode ser que sim",
        ] {
            assert_eq!(detect(text, Portuguese), None, "{text}");
        }
        for text in ["Né?", "Certo?", "Tá bom?", "Entendeu?"] {
            assert_eq!(detect(text, Portuguese), None, "{text}");
        }
        assert_eq!(detect("It was fine", Portuguese), None);
    }

    #[test]
    fn detects_russian_questions_without_question_marks() {
        for (text, confidence) in [
            ("Что вы делали раньше", 0.6),
            ("Почему вы ушли с прошлой работы", 0.6),
            ("Как вы решили эту задачу", 0.6),
            ("Как бы вы решили эту задачу", 0.85),
            ("Где вы работали", 0.6),
            ("Когда вы начали", 0.6),
            ("Кто руководил командой", 0.6),
            ("Какой у вас опыт с Rust", 0.85),
            ("Сколько это заняло", 0.6),
            ("Можете повторить вопрос", 0.6),
            ("Можешь объяснить это решение", 0.85),
            ("Есть ли у вас вопросы", 0.6),
            ("Расскажите о вашем последнем проекте", 0.85),
            ("Расскажи про свой опыт", 0.85),
            ("Опишите сложную ситуацию", 0.6),
            ("Приведите пример", 0.85),
            ("В чём разница", 0.6),
            ("В чем разница", 0.6),
            ("ЧТО ЭТО", 0.6),
        ] {
            assert_eq!(detect(text, Russian), Some(confidence), "{text}");
        }
        for text in [
            "Что угодно", "Кто угодно может прийти", "Как всегда", "Как я уже говорил, мы продолжаем",
            "Что бы ни случилось", "Встреча закончена.",
        ] {
            assert_eq!(detect(text, Russian), None, "{text}");
        }
        for text in ["Да?", "Правда?", "Ладно?", "Понятно?", "Ну, да?"] {
            assert_eq!(detect(text, Russian), None, "{text}");
        }
        assert_eq!(detect("It was fine", Russian), None);
    }

    #[test]
    fn english_stays_english_under_auto_and_for_other_languages() {
        for language in [Auto, English] {
            for (text, confidence) in [
                ("What did you do", 0.6),
                ("Tell me about your last project", 0.85),
                ("It was fine?", 0.95),
            ] {
                assert_eq!(detect(text, language), Some(confidence), "{text}");
            }
            for text in ["It was fine", "So was that", "Come in", "The die is cast"] {
                assert_eq!(detect(text, language), None, "{text}");
            }
        }
        // A language without lists keeps the English ones, as before.
        assert_eq!(QuestionLanguage::from_code("it-IT"), English);
        assert_eq!(QuestionLanguage::from_code("zh-CN"), English);
        assert_eq!(detect("What did you do", QuestionLanguage::from_code("ko-KR")), Some(0.6));
        // Chinese and Japanese are recognized by script under every language.
        for language in [Auto, English, German, Russian] {
            assert_eq!(detect("准备好了吗", language), Some(0.6));
            assert_eq!(detect("準備できましたか", language), Some(0.6));
        }
    }

    #[test]
    fn auto_detect_reads_the_starters_that_are_not_english_words() {
        // Without a reported language, the German of the issue is found where it cannot be English...
        for (text, confidence) in [
            ("Warum haben Sie sich bei uns beworben", 0.6),
            ("Können Sie das kurz erklären", 0.6),
            ("Erzählen Sie mal von sich", 0.85),
            ("Wie würden Sie das lösen", 0.85),
            ("Cómo resolverías esto", 0.85),
            ("Pourquoi avez-vous postulé", 0.6),
            ("Расскажите о проекте", 0.85),
            ("Почему вы ушли", 0.6),
        ] {
            assert_eq!(detect(text, Auto), Some(confidence), "{text}");
        }
        // ...and not where the first word is an English word ("was", "comment").
        assert_eq!(detect("Was hast du bisher gemacht", Auto), None);
        assert_eq!(detect("Comment gérez-vous le stress", Auto), None);
        // A reported language switches the lists it names on in full.
        let german = QuestionLanguage::resolve("auto", Some("de"));
        assert_eq!(german, German);
        assert_eq!(detect("Was hast du bisher gemacht", german), Some(0.6));
        let english = QuestionLanguage::resolve("auto", Some("en"));
        assert_eq!(detect("Warum haben Sie sich bei uns beworben", english), None);
        assert_eq!(QuestionLanguage::resolve("auto", None), Auto);
        // A language picked for the side wins over what the engine reports.
        assert_eq!(QuestionLanguage::resolve("de-DE", Some("en")), German);
        assert_eq!(QuestionLanguage::resolve("pt-BR", None), Portuguese);
        assert_eq!(QuestionLanguage::resolve("es-ES", None), Spanish);
        assert_eq!(QuestionLanguage::resolve("fr-FR", None), French);
        assert_eq!(QuestionLanguage::resolve("ru-RU", None), Russian);
    }

    #[test]
    fn nothing_the_auto_lists_start_with_is_an_ordinary_english_word() {
        // Words that turn an English sentence into a question or a tag when another language's list has them.
        let english = [
            "a", "about", "above", "after", "again", "all", "also", "always", "am", "an", "and", "another", "any",
            "are", "around", "as", "ask", "at", "away", "back", "bad", "be", "because", "been", "before", "best",
            "better", "big", "but", "by", "call", "came", "can", "cite", "come", "comment", "could", "dame",
            "day", "describe", "did", "die", "dime", "do", "does", "done", "down", "each", "end", "even", "every",
            "far", "fast", "find", "first", "for", "from", "get", "gift", "give", "go", "going", "good", "got",
            "great", "had", "hat", "has", "have", "hay", "he", "hell", "help", "her", "here", "high", "him",
            "his", "how", "i", "if", "in", "into", "is", "it", "its", "just", "keep", "kind", "know", "last",
            "let", "like", "list", "little", "long", "look", "made", "make", "man", "many", "may", "me", "men",
            "mist", "more", "most", "much", "must", "my", "need", "never", "new", "no", "not", "now", "of",
            "off", "old", "on", "one", "only", "or", "other", "our", "out", "over", "own", "part", "pass",
            "people", "place", "pour", "put", "rat", "right", "said", "same", "say", "see", "set", "she",
            "should", "show", "small", "so", "some", "son", "still", "such", "take", "tell", "than", "that",
            "the", "their", "them", "then", "there", "these", "they", "thing", "think", "this", "those",
            "through", "time", "to", "too", "two", "under", "up", "us", "use", "very", "want", "war", "was",
            "way", "we", "well", "went", "were", "what", "when", "where", "which", "while", "who", "why",
            "will", "with", "work", "would", "yes", "yet", "you", "your",
        ];
        // The English pack lists every one of them, so no other language's entry that has one is read on Auto.
        let registry = registry();
        let common = &registry.pack("en").unwrap().common_words;
        for word in english {
            assert!(common.iter().any(|w| w == word), "{word} is missing from the English common words");
        }
        for pack in registry.packs().iter().filter(|pack| pack.code != "en") {
            let (joins, _) = registry.auto_split(&pack.code).unwrap();
            for (_, entries) in joins.lists() {
                for entry in entries {
                    for word in entry.split(|c: char| !c.is_alphanumeric()) {
                        assert!(!english.contains(&word), "{entry} has the English word {word}");
                    }
                }
            }
        }
        // The words the issue and the decision name are held back from Auto.
        let auto = registry.auto();
        let read_on_auto = |entry: &str| auto.lists().iter().any(|(_, list)| list.iter().any(|e| e == entry));
        for entry in ["was", "will", "die", "so", "come", "pour", "comment", "war", "hat", "so was"] {
            let english_own = registry.pack("en").unwrap().lists.lists().iter().any(|(_, l)| l.iter().any(|e| e == entry));
            let from_others = registry.packs().iter().filter(|p| p.code != "en").any(|p| {
                registry.auto_split(&p.code).unwrap().0.lists().iter().any(|(_, l)| l.iter().any(|e| e == entry))
            });
            assert!(!from_others, "{entry}");
            assert_eq!(read_on_auto(entry), english_own, "{entry}");
        }
        // "como" is a Spanish word too, but it is the Portuguese question word and the pack keeps it.
        for entry in ["warum", "können", "erzählen sie", "cómo", "pourquoi", "почему", "como", "o que"] {
            assert!(read_on_auto(entry), "{entry}");
        }
    }

    #[test]
    fn a_new_question_is_read_with_the_lists_of_its_language() {
        // The lines of the issue: "So warum haben Sie gekündigt" did not replace the older question.
        assert!(looks_like_new_question("So warum haben Sie gekündigt", German));
        assert!(looks_like_new_question("Also, wie würden Sie das lösen", German));
        assert!(looks_like_new_question("Und was haben Sie dann gemacht", German));
        assert!(looks_like_new_question("So warum haben Sie gekündigt", Auto));
        assert!(looks_like_new_question("Entonces cómo resolviste eso", Spanish));
        assert!(looks_like_new_question("Et pourquoi avez-vous quitté", French));
        assert!(looks_like_new_question("E como você resolveu", Portuguese));
        assert!(looks_like_new_question("А почему вы ушли", Russian));
        assert!(looks_like_new_question("Ну и что вы сделали", Russian));
        assert!(looks_like_new_question("So how did you handle that", Auto));
        // "so was" means "something like that", and "Und was" is not English.
        assert!(!looks_like_new_question("So was habe ich noch nie gesehen", German));
        assert!(!looks_like_new_question("Und wie auch immer", German));
        assert!(!looks_like_new_question("Danke, das war's", German));
        assert!(!looks_like_new_question("So was happened", Auto));
        assert!(!looks_like_new_question("So was happened", English));
        assert!(!looks_like_new_question("So warum haben Sie gekündigt", English));
    }
}
