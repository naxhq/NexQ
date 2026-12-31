//! Writes vocabulary terms the way the user spelled them, in the text of the local models that
//! can't be given a word list (Parakeet, Nemotron, Zipformer, SenseVoice, GigaAM).
//!
//! These models hear a name right and spell it their own way: "Ramon" for "Ramón", "Alastro" for
//! "Alastor". [`Speller`] looks for words that are a vocabulary term except for capitals, accents or
//! one small slip that sounds the same, and puts the term there.
//!
//! It is careful on purpose, because a wrong swap is worse than a misspelled name: any one-letter
//! difference would turn the Portuguese "marinha" (navy) into "Marina" and "martelo" (hammer) into
//! "Marcelo". See [`sounds_like`] for the slips that count.

use tokio::sync::mpsc;
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

use super::provider::{STTProvider, STTProviderType, TranscriptResult};
use crate::audio::AudioChunk;

/// A single word shorter than this is only touched when its spelling is one no ordinary word has
/// ("NexQ"): otherwise "it" would become "IT" and the Portuguese "para" would become "Pará".
const MIN_WORD: usize = 5;
/// Shortest word a slip in the letters is corrected in.
const MIN_SLIP: usize = 6;

/// One word, without capitals and accents.
type Folded = Vec<char>;

struct Term {
    text: String,
    words: Vec<Folded>,
}

/// The vocabulary, ready to be looked up in a line.
pub struct Speller {
    terms: Vec<Term>,
}

fn fold(word: &str) -> Folded {
    word.nfd().filter(|c| !is_combining_mark(*c)).flat_map(char::to_lowercase).collect()
}

/// The words of `text` as byte ranges: runs of letters and digits.
fn words(text: &str) -> Vec<(usize, usize)> {
    let mut out: Vec<(usize, usize)> = Vec::new();
    let mut start = None;
    for (at, c) in text.char_indices() {
        match (c.is_alphanumeric() || is_combining_mark(c), start) {
            (true, None) => start = Some(at),
            (false, Some(from)) => {
                out.push((from, at));
                start = None;
            }
            _ => {}
        }
    }
    out.extend(start.map(|from| (from, text.len())));
    out
}

/// "NexQ", "GPT4": a capital after a small letter, or a digit next to letters.
fn unusual(term: &str) -> bool {
    let chars: Vec<char> = term.chars().collect();
    chars.windows(2).any(|w| w[0].is_lowercase() && w[1].is_uppercase())
        || (chars.iter().any(|c| c.is_ascii_digit()) && chars.iter().any(|c| c.is_alphabetic()))
}

fn is_vowel(c: char) -> bool {
    matches!(c, 'a' | 'e' | 'i' | 'o' | 'u')
}

/// Whether `heard` is `term` with one slip that hardly changes the sound:
///
/// - a first "h" too few or too many ("arpias", "Harpias");
/// - a letter doubled or not ("Marcello", "Marcelo");
/// - "e" for "i" or "o" for "u", but not in the last letter, which often makes another word;
/// - an "r" or "l" and the vowel next to it swapped ("Alastro", "Alastor").
fn sounds_like(heard: &[char], term: &[char]) -> bool {
    if heard.len().min(term.len()) < MIN_SLIP || !term.iter().chain(heard).all(char::is_ascii_lowercase) {
        return false;
    }
    let same = heard.iter().zip(term).take_while(|(a, b)| a == b).count();
    if heard.len() != term.len() {
        let (long, short) = if heard.len() > term.len() { (heard, term) } else { (term, heard) };
        return long.len() == short.len() + 1
            && long[same + 1..] == short[same..]
            && if same == 0 { long[0] == 'h' } else { long[same] == long[same - 1] };
    }
    if same + 1 >= heard.len() {
        return false;
    }
    let (a, b) = (heard[same], term[same]);
    if heard[same + 1..] == term[same + 1..] {
        return matches!((a, b), ('e', 'i') | ('i', 'e') | ('o', 'u') | ('u', 'o'));
    }
    let liquid = |c| matches!(c, 'r' | 'l');
    same > 0
        && heard.len() > MIN_SLIP
        && (heard[same + 1], term[same + 1]) == (b, a)
        && heard[same + 2..] == term[same + 2..]
        && ((liquid(a) && is_vowel(b)) || (liquid(b) && is_vowel(a)))
}

/// What may stand between the words of a term: a space, or a mark like the one in "Node.js".
fn joins(between: &str) -> bool {
    matches!(between, " " | "-" | "." | "_" | "/" | "'" | "’" | "&")
}

impl Speller {
    pub fn new(vocabulary: &[String]) -> Self {
        let terms = vocabulary
            .iter()
            .filter_map(|text| {
                let at = words(text);
                // "C++" and ".NET": the mark is what makes the term, and speech has no marks.
                let whole = at.first()?.0 == 0 && at.last()?.1 == text.len();
                let words: Vec<Folded> = at.iter().map(|&(from, to)| fold(&text[from..to])).collect();
                let long_enough = words.len() > 1 || words[0].len() >= MIN_WORD || unusual(text);
                (whole && long_enough).then(|| Term { text: text.clone(), words })
            })
            .collect();
        Self { terms }
    }

    /// `text` with the vocabulary's spelling. Everything else stays as it is.
    pub fn fix(&self, text: &str) -> String {
        if self.terms.is_empty() || text.is_empty() {
            return text.to_string();
        }
        let at = words(text);
        let heard: Vec<Folded> = at.iter().map(|&(from, to)| fold(&text[from..to])).collect();
        let mut out = String::with_capacity(text.len());
        let (mut copied, mut i) = (0, 0);
        while i < at.len() {
            let Some(term) = self.term_at(text, &at, &heard, i) else {
                i += 1;
                continue;
            };
            let (from, to) = (at[i].0, at[i + term.words.len() - 1].1);
            out.push_str(&text[copied..from]);
            out.push_str(&spelled(&text[from..to], &term.text));
            copied = to;
            i += term.words.len();
        }
        out.push_str(&text[copied..]);
        out
    }

    /// The term that starts at word `i`. The longest wins, and the same letters win over a slip.
    /// Two terms the word could be a slip of ("Marcela" and "Marcelo") leave it alone.
    fn term_at(&self, text: &str, at: &[(usize, usize)], heard: &[Folded], i: usize) -> Option<&Term> {
        let mut exact: Option<&Term> = None;
        let mut slip: Option<&Term> = None;
        let mut slips = 0;
        for term in &self.terms {
            let n = term.words.len();
            let Some(here) = heard.get(i..i + n) else { continue };
            if !here.iter().zip(&term.words).all(|(h, t)| h == t || sounds_like(h, t)) {
                continue;
            }
            if !(i + 1..i + n).all(|k| joins(&text[at[k - 1].1..at[k].0])) {
                continue;
            }
            if here == term.words {
                if exact.is_none_or(|best| n > best.words.len()) {
                    exact = Some(term);
                }
            } else if slip.is_none_or(|best| n > best.words.len()) {
                slip = Some(term);
                slips = 1;
            } else if slip.is_some_and(|best| n == best.words.len()) {
                slips += 1;
            }
        }
        exact.or(slip.filter(|_| slips == 1))
    }
}

/// The term, with the capital the line had when the term itself is written in small letters
/// ("Backlog" at the start of a sentence).
fn spelled(heard: &str, term: &str) -> String {
    if heard.starts_with(char::is_uppercase) && !term.contains(char::is_uppercase) {
        let mut chars = term.chars();
        return chars.next().into_iter().flat_map(char::to_uppercase).chain(chars).collect();
    }
    term.to_string()
}

/// A provider whose lines go through a [`Speller`] on their way out, partial and final ones alike,
/// so a name doesn't change under the reader's eyes when the line ends.
pub struct SpelledStt {
    inner: Box<dyn STTProvider>,
    speller: std::sync::Arc<Speller>,
}

impl SpelledStt {
    /// `inner` itself when the vocabulary has nothing to correct.
    pub fn wrap(inner: Box<dyn STTProvider>, vocabulary: &[String]) -> Box<dyn STTProvider> {
        let speller = Speller::new(vocabulary);
        if speller.terms.is_empty() {
            return inner;
        }
        Box::new(Self { inner, speller: std::sync::Arc::new(speller) })
    }
}

#[async_trait::async_trait]
impl STTProvider for SpelledStt {
    fn provider_name(&self) -> &str {
        self.inner.provider_name()
    }

    fn provider_type(&self) -> STTProviderType {
        self.inner.provider_type()
    }

    async fn start_stream(&mut self, result_tx: mpsc::Sender<TranscriptResult>) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        let (tx, mut rx) = mpsc::channel::<TranscriptResult>(256);
        self.inner.start_stream(tx).await?;
        let speller = self.speller.clone();
        // Ends when the provider drops its sender, which then closes `result_tx` as before.
        tokio::spawn(async move {
            while let Some(mut result) = rx.recv().await {
                result.text = speller.fix(&result.text);
                if result_tx.send(result).await.is_err() {
                    break;
                }
            }
        });
        Ok(())
    }

    async fn feed_audio(&mut self, chunk: AudioChunk) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        self.inner.feed_audio(chunk).await
    }

    async fn stop_stream(&mut self) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
        self.inner.stop_stream().await
    }

    async fn test_connection(&self) -> Result<bool, Box<dyn std::error::Error + Send + Sync>> {
        self.inner.test_connection().await
    }

    fn set_language(&mut self, language: &str) {
        self.inner.set_language(language);
    }

    fn set_muted(&mut self, muted: bool) {
        self.inner.set_muted(muted);
    }

    fn transcribes_after_stop(&self) -> bool {
        self.inner.transcribes_after_stop()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fix(terms: &[&str], text: &str) -> String {
        Speller::new(&terms.iter().map(|t| t.to_string()).collect::<Vec<_>>()).fix(text)
    }

    #[test]
    fn accents_and_capitals_follow_the_vocabulary() {
        assert_eq!(fix(&["Ramón"], "O Ramon lê o recibo, e ramon sai."), "O Ramón lê o recibo, e Ramón sai.");
        assert_eq!(fix(&["NexQ"], "open nexq, then Nexq"), "open NexQ, then NexQ");
        // An accent written as a separate mark is the same letter.
        assert_eq!(fix(&["Ramón"], "Ramo\u{301}n"), "Ramón");
    }

    #[test]
    fn a_slip_that_sounds_the_same_is_corrected() {
        let terms = ["Elísio", "Harpias", "Alastor", "Marcelo"];
        assert_eq!(fix(&terms, "que é Ilísio."), "que é Elísio.");
        assert_eq!(fix(&terms, "uma das arpias, sim"), "uma das Harpias, sim");
        assert_eq!(fix(&terms, "vê o Alastro sem chapéu"), "vê o Alastor sem chapéu");
        assert_eq!(fix(&terms, "o Marcello"), "o Marcelo");
    }

    #[test]
    fn another_word_one_letter_away_is_left_alone() {
        for (term, line) in [
            ("Marina", "a marinha chegou"),
            ("Marcelo", "pegue o martelo"),
            ("Marcela", "paguei a parcela"),
            ("Roberto", "está coberto"),
            ("Leonardo", "um leopardo"),
            ("Fernando", "a Fernanda disse"),
            ("Martin", "a martian and a margin"),
            ("Michael", "Michelle called"),
            ("Carter", "a crater"),
        ] {
            assert_eq!(fix(&[term], line), line, "{term}");
        }
    }

    #[test]
    fn short_terms_that_are_also_words_are_left_alone() {
        assert_eq!(fix(&["IT", "US", "Pará", "Will"], "it told us para onde, and will"), "it told us para onde, and will");
    }

    #[test]
    fn terms_of_several_words_match_as_a_whole() {
        assert_eq!(fix(&["Casa Aurora"], "na casa aurora, a casa"), "na Casa Aurora, a casa");
        assert_eq!(fix(&["SOC 2", "Node.js"], "soc 2 and node js"), "SOC 2 and Node.js");
        // Words of two sentences are not one name, and the longer term wins.
        assert_eq!(fix(&["Casa Aurora"], "é a casa. Aurora saiu"), "é a casa. Aurora saiu");
        assert_eq!(fix(&["Aurora", "Aurora Belmonte"], "aurora belmonte"), "Aurora Belmonte");
    }

    #[test]
    fn a_word_that_could_be_two_terms_or_is_one_is_left_alone() {
        assert_eq!(fix(&["Marcela", "Marcella"], "Marcella e marcela"), "Marcella e Marcela");
        assert_eq!(fix(&["Bellini", "Belline"], "Belini"), "Bellini");
        assert_eq!(fix(&["Kristen", "Kristin", "Christen"], "Kristen"), "Kristen");
        assert_eq!(fix(&["Bennetto", "Beneto"], "Benneto"), "Benneto");
    }

    #[test]
    fn a_small_letter_term_keeps_the_capital_of_the_sentence() {
        assert_eq!(fix(&["sprint review"], "Sprint Review is on"), "Sprint review is on");
        assert_eq!(fix(&["retrô"], "Retro hoje"), "Retrô hoje");
    }

    #[test]
    fn marks_and_other_scripts_do_no_harm() {
        assert_eq!(fix(&["C++", ".NET", "", "--"], "c and net"), "c and net");
        assert_eq!(fix(&["東京", "Анна"], "東京に анна 🎲"), "東京に анна 🎲");
        assert_eq!(fix(&[], "same"), "same");
    }

    /// Sends one partial and one final line, then ends.
    struct Fake(Option<mpsc::Sender<TranscriptResult>>);

    #[async_trait::async_trait]
    impl STTProvider for Fake {
        fn provider_name(&self) -> &str {
            "fake"
        }
        fn provider_type(&self) -> STTProviderType {
            STTProviderType::ParakeetTdt
        }
        async fn start_stream(&mut self, tx: mpsc::Sender<TranscriptResult>) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
            for is_final in [false, true] {
                let line = TranscriptResult { text: "o Ramon".into(), is_final, timestamp_ms: 7, segment_id: Some("s".into()), ..TranscriptResult::clear_interim() };
                tx.send(line).await?;
            }
            self.0 = Some(tx);
            Ok(())
        }
        async fn feed_audio(&mut self, _: AudioChunk) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
            Ok(())
        }
        async fn stop_stream(&mut self) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
            self.0 = None;
            Ok(())
        }
        async fn test_connection(&self) -> Result<bool, Box<dyn std::error::Error + Send + Sync>> {
            Ok(true)
        }
        fn set_language(&mut self, _: &str) {}
        fn transcribes_after_stop(&self) -> bool {
            true
        }
    }

    #[tokio::test]
    async fn a_wrapped_provider_corrects_partial_and_final_lines_and_still_ends() {
        let mut p = SpelledStt::wrap(Box::new(Fake(None)), &["Ramón".to_string()]);
        assert!(p.transcribes_after_stop());
        let (tx, mut rx) = mpsc::channel(8);
        p.start_stream(tx).await.unwrap();
        for is_final in [false, true] {
            let line = rx.recv().await.unwrap();
            assert_eq!((line.text.as_str(), line.is_final, line.timestamp_ms, line.segment_id.as_deref()), ("o Ramón", is_final, 7, Some("s")));
        }
        p.stop_stream().await.unwrap();
        assert!(rx.recv().await.is_none(), "the channel closes once the provider is done");
    }
}
