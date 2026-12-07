//! Does a memory suggestion come from this meeting? The whole transcript is the
//! ground truth, not a time window: the model's timestamps are guesses, it
//! paraphrases, and long meetings reach it with the middle skipped.
//!
//! 1. A verbatim `quote` from the model is searched over every 1 to 3 lines
//!    in a row. The line it lands on gives the accurate source time.
//! 2. With no quote (or one that is not in the transcript) the item's content
//!    words are matched against the best 1 to 3 lines. Speaker names count.
//! 3. Either way a number or a name that appears nowhere in the whole
//!    transcript (or its speakers) is a hallucination and flags the item.
//!
//! An item is flagged only when nothing matches. Nothing is ever hidden.

use super::MemLine;
use crate::live_common::is_stopword;
use std::collections::HashSet;
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

/// Share of a quote's words (weighted) that must be found in 1 to 3 lines.
const QUOTE_ACCEPT: f32 = 0.6;
/// Share of an item's content words found in 1 to 3 lines to count as "from this meeting".
const CONTENT_ACCEPT: f32 = 0.3;
/// From this share on the matched line is also the better source time.
const CONTENT_PLACE: f32 = 0.5;
const MAX_SPAN: usize = 3;
const MIN_QUOTE_TOKENS: usize = 3;
/// Whole numbers up to this are not checked: spoken as words in other languages, "a" or "one" in English.
const SMALL_NUMBER_MAX: u32 = 10;
/// Weight of a word that carries no content ("the", "to", one letter) when scoring a quote.
const FILLER_WEIGHT: f32 = 0.25;

const FILLERS: &[&str] = &["um", "uh", "uhm", "umm", "erm", "hmm", "like"];

const CALENDAR_WORDS: &[&str] = &[
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "january", "february", "march", "april", "june", "july", "august",
    "september", "october", "november", "december",
];

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) struct Verdict {
    pub supported: bool,
    /// Where the item really came from, when a line was matched well enough to say.
    pub source_ms: Option<u64>,
}

struct LineIdx {
    ms: u64,
    /// Folded words of the line (fillers dropped).
    words: HashSet<String>,
    /// Stems of its content words and of its speaker's name.
    stems: HashSet<String>,
}

pub(super) struct Index {
    lines: Vec<LineIdx>,
    /// Every stem of every line and speaker: for names.
    all_stems: HashSet<String>,
    /// Every number in the transcript, written in digits or in words.
    numbers: HashSet<String>,
    /// NFKC text of the whole transcript and its speakers: for CJK names.
    all_text: String,
    speakers: HashSet<String>,
    /// The transcript is German: every noun has a capital there, so a capital says nothing about names.
    german: bool,
}

// ---------------------------------------------------------------- folding

fn is_hiragana(c: char) -> bool {
    matches!(c as u32, 0x3040..=0x309F)
}

fn is_katakana(c: char) -> bool {
    matches!(c as u32, 0x30A0..=0x30FF)
}

fn is_han(c: char) -> bool {
    matches!(c as u32, 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF)
}

fn is_cjk(c: char) -> bool {
    is_han(c) || is_hiragana(c) || is_katakana(c)
}

fn is_apostrophe(c: char) -> bool {
    matches!(c, '\'' | '’' | '‘' | '`' | '´' | 'ʼ' | '′')
}

/// NFKC, lowercase, accents on Latin letters dropped (Pérez = Perez), apostrophes removed.
fn fold_chars(s: &str) -> Vec<char> {
    let mut out = Vec::with_capacity(s.len());
    for c in s.nfkc() {
        if is_apostrophe(c) {
            continue;
        }
        for lc in c.to_lowercase() {
            let d: Vec<char> = lc.to_string().nfd().collect();
            if d.len() > 1 && d[0].is_ascii_alphabetic() && d[1..].iter().all(|m| is_combining_mark(*m)) {
                out.push(d[0]);
            } else {
                out.push(lc);
            }
        }
    }
    out
}

/// Words of a text: folded, punctuation and dashes split words, CJK runs become
/// overlapping character pairs (one character alone stays as it is).
fn tokens(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut word = String::new();
    let mut run: Vec<char> = Vec::new();
    let flush_word = |word: &mut String, out: &mut Vec<String>| {
        if !word.is_empty() {
            out.push(std::mem::take(word));
        }
    };
    let flush_run = |run: &mut Vec<char>, out: &mut Vec<String>| {
        match run.len() {
            0 => {}
            1 => out.push(run[0].to_string()),
            _ => out.extend(run.windows(2).map(|p| p.iter().collect::<String>())),
        }
        run.clear();
    };
    for c in fold_chars(s) {
        if is_cjk(c) {
            flush_word(&mut word, &mut out);
            run.push(c);
        } else if c.is_alphanumeric() {
            flush_run(&mut run, &mut out);
            word.push(c);
        } else {
            flush_word(&mut word, &mut out);
            flush_run(&mut run, &mut out);
        }
    }
    flush_word(&mut word, &mut out);
    flush_run(&mut run, &mut out);
    out
}

/// Drops "um", "uh", "like" and "you know".
fn drop_fillers(toks: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(toks.len());
    let mut i = 0;
    while i < toks.len() {
        if toks[i] == "you" && toks.get(i + 1).map(|t| t == "know").unwrap_or(false) {
            i += 2;
            continue;
        }
        if !FILLERS.contains(&toks[i].as_str()) {
            out.push(toks[i].clone());
        }
        i += 1;
    }
    out
}

fn is_cjk_token(t: &str) -> bool {
    t.chars().next().map(is_cjk).unwrap_or(false)
}

/// Cheap, language-agnostic stem: common English endings off, then the first five letters.
fn stem(t: &str) -> String {
    if is_cjk_token(t) || t.chars().any(|c| c.is_ascii_digit()) {
        return t.to_string();
    }
    let mut w = t;
    for suf in ["ing", "ed", "es", "ly", "al", "s"] {
        if let Some(r) = w.strip_suffix(suf) {
            if r.chars().count() >= 4 {
                w = r;
                break;
            }
        }
    }
    w.chars().take(5).collect()
}

/// Stems of the words that carry content: no stop words, no short words, no
/// kana-only pairs (particles and endings).
fn content_stems(s: &str) -> Vec<String> {
    drop_fillers(tokens(s))
        .into_iter()
        .filter(|t| {
            if is_cjk_token(t) {
                !t.chars().any(is_hiragana)
            } else {
                // "c1", "q3", "2024" are strong evidence even when short
                (t.chars().count() >= 3 && !is_stopword(t)) || (t.chars().count() >= 2 && t.chars().any(|c| c.is_ascii_digit()))
            }
        })
        .map(|t| stem(&t))
        .collect()
}

// ---------------------------------------------------------------- numbers

fn word_number(w: &str) -> Option<u32> {
    Some(match w {
        "zero" => 0,
        "one" | "first" => 1,
        "two" | "second" => 2,
        "three" | "third" => 3,
        "four" | "fourth" => 4,
        "five" | "fifth" => 5,
        "six" | "sixth" => 6,
        "seven" | "seventh" => 7,
        "eight" | "eighth" => 8,
        "nine" | "ninth" => 9,
        "ten" | "tenth" => 10,
        "eleven" | "eleventh" => 11,
        "twelve" | "twelfth" => 12,
        "thirteen" => 13,
        "fourteen" => 14,
        "fifteen" => 15,
        "sixteen" => 16,
        "seventeen" => 17,
        "eighteen" => 18,
        "nineteen" => 19,
        "twenty" | "twentieth" => 20,
        "thirty" => 30,
        "forty" => 40,
        "fifty" => 50,
        "sixty" => 60,
        "seventy" => 70,
        "eighty" => 80,
        "ninety" => 90,
        "hundred" => 100,
        "thousand" => 1000,
        "million" => 1_000_000,
        _ => return None,
    })
}

fn is_dash(c: char) -> bool {
    matches!(c, '-' | '–' | '—' | '−' | '‑' | '‒' | '~' | '→')
}

/// "1,200" -> "1200", "$3.5" -> "3.5", "C1" -> "c1", "15th" -> "15". None when there is no digit.
fn number_key(part: &str) -> Option<String> {
    let cs: Vec<char> = part.chars().collect();
    let mut key = String::new();
    for (i, &c) in cs.iter().enumerate() {
        let inner_dot = c == '.' && i > 0 && cs[i - 1].is_ascii_digit() && cs.get(i + 1).map(|n| n.is_ascii_digit()).unwrap_or(false);
        if c.is_alphanumeric() || inner_dot {
            key.push(c);
        }
    }
    if !key.chars().any(|c| c.is_ascii_digit()) {
        return None;
    }
    for suf in ["st", "nd", "rd", "th"] {
        if let Some(r) = key.strip_suffix(suf) {
            if !r.is_empty() && r.chars().all(|c| c.is_ascii_digit()) {
                return Some(r.to_string());
            }
        }
    }
    Some(key)
}

/// The leading number of a key ("1.2m" -> "1.2"), when it starts with a digit.
fn number_prefix(key: &str) -> Option<String> {
    let p: String = key.chars().take_while(|c| c.is_ascii_digit() || *c == '.').collect();
    let p = p.trim_end_matches('.').to_string();
    if p.is_empty() || p == key {
        None
    } else {
        Some(p)
    }
}

/// Groups of number keys of a text: the parts of "C1–C3" are one group (any part
/// found is enough), every other number is a group of its own.
fn number_groups(s: &str) -> Vec<Vec<String>> {
    let folded: String = fold_chars(s).into_iter().collect();
    let mut out = Vec::new();
    for chunk in folded.split_whitespace() {
        let parts: Vec<&str> = chunk.split(is_dash).filter(|p| !p.is_empty()).collect();
        let keys: Vec<String> = parts.iter().filter_map(|p| number_key(p)).collect();
        if keys.is_empty() {
            continue;
        }
        if parts.len() > 1 {
            out.push(keys);
        } else {
            out.push(vec![keys[0].clone()]);
        }
    }
    out
}

fn numbers_of_transcript(lines: &[MemLine]) -> HashSet<String> {
    let mut set = HashSet::new();
    for l in lines {
        for g in number_groups(&l.text) {
            for k in g {
                if let Some(p) = number_prefix(&k) {
                    set.insert(p);
                }
                set.insert(k);
            }
        }
        // numbers spoken as words: "five", "twenty five", "first"
        let toks = tokens(&l.text);
        let mut i = 0;
        while i < toks.len() {
            if let Some(n) = word_number(&toks[i]) {
                set.insert(n.to_string());
                if (20..=90).contains(&n) && n % 10 == 0 {
                    if let Some(u) = toks.get(i + 1).and_then(|t| word_number(t)).filter(|u| (1..=9).contains(u)) {
                        set.insert((n + u).to_string());
                    }
                }
            }
            i += 1;
        }
    }
    set
}

// ---------------------------------------------------------------- names

/// Capitalised words in the middle of a sentence, and in Japanese a name before an honorific
/// or a katakana word of 3+ characters. Words with digits are numbers, not names.
fn name_candidates(text: &str) -> (Vec<String>, Vec<String>) {
    let mut latin = Vec::new();
    let chars: Vec<char> = text.nfkc().collect();
    let mut sentence_start = true;
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c.is_alphanumeric() && !is_cjk(c) {
            let start = i;
            while i < chars.len() && chars[i].is_alphanumeric() && !is_cjk(chars[i]) {
                i += 1;
            }
            let w: String = chars[start..i].iter().collect();
            let first_upper = w.chars().next().map(|f| f.is_uppercase()).unwrap_or(false);
            let has_digit = w.chars().any(|c| c.is_ascii_digit());
            if !sentence_start && first_upper && !has_digit && w.chars().count() >= 3 {
                let lower = fold_chars(&w).into_iter().collect::<String>();
                if !is_stopword(&lower) && !CALENDAR_WORDS.contains(&lower.as_str()) {
                    latin.push(w);
                }
            }
            sentence_start = false;
            continue;
        }
        if matches!(c, '.' | '!' | '?' | ':' | ';' | '。' | '！' | '？' | '\n') {
            sentence_start = true;
        } else if !c.is_whitespace() && !matches!(c, '"' | '(' | '[' | '“' | '‘' | '\'') && !is_apostrophe(c) {
            sentence_start = false;
        }
        i += 1;
    }

    let mut cjk = Vec::new();
    let mut j = 0;
    while j < chars.len() {
        if is_han(chars[j]) {
            let start = j;
            while j < chars.len() && is_han(chars[j]) {
                j += 1;
            }
            let rest: String = chars[j..].iter().take(2).collect();
            let honorific = ["さん", "さま", "様", "氏", "君", "先生"].iter().any(|h| rest.starts_with(h));
            if honorific && (2..=4).contains(&(j - start)) {
                cjk.push(chars[start..j].iter().collect());
            }
        } else if is_katakana(chars[j]) {
            let start = j;
            while j < chars.len() && is_katakana(chars[j]) {
                j += 1;
            }
            let run: String = chars[start..j].iter().filter(|c| **c != 'ー' && **c != '・').collect();
            if run.chars().count() >= 3 {
                cjk.push(chars[start..j].iter().collect());
            }
        } else {
            j += 1;
        }
    }
    (latin, cjk)
}

// ---------------------------------------------------------------- the index

const GERMAN_WORDS: &[&str] = &[
    "der", "die", "das", "und", "ist", "nicht", "ein", "eine", "mit", "auf", "für", "den", "dem", "wir", "ich", "zu", "von", "auch", "wird", "werden", "haben",
    "noch", "aber", "dass", "oder", "sind", "ja", "dann", "bei",
];

/// More than one word in ten is a common German word.
fn looks_german(lines: &[MemLine]) -> bool {
    let (mut all, mut de) = (0usize, 0usize);
    for l in lines {
        for t in tokens(&l.text) {
            all += 1;
            if GERMAN_WORDS.contains(&t.as_str()) {
                de += 1;
            }
        }
    }
    all >= 8 && de * 10 > all
}

impl Index {
    pub(super) fn new(lines: &[MemLine]) -> Index {
        let mut speakers = HashSet::new();
        let mut all_stems = HashSet::new();
        let mut all_text = String::new();
        let idx: Vec<LineIdx> = lines
            .iter()
            .map(|l| {
                let sp = drop_fillers(tokens(&l.speaker));
                if !sp.is_empty() {
                    speakers.insert(sp.join(" "));
                }
                let mut stems: HashSet<String> = content_stems(&l.text).into_iter().collect();
                stems.extend(sp.iter().filter(|t| t.chars().count() >= 2).map(|t| stem(t)));
                all_stems.extend(stems.iter().cloned());
                all_text.extend(l.speaker.nfkc());
                all_text.push(' ');
                all_text.extend(l.text.nfkc());
                all_text.push('\n');
                LineIdx { ms: l.ms, words: drop_fillers(tokens(&l.text)).into_iter().collect(), stems }
            })
            .collect();
        let german = looks_german(lines);
        Index { lines: idx, all_stems, numbers: numbers_of_transcript(lines), all_text, speakers, german }
    }

    /// The best 1 to 3 lines in a row for a list of wanted words (`hits[i]` = which wanted
    /// words line i has). Score 0..=1 (weighted share found) and the line that gave most of it.
    fn best_window(&self, hits: &[Vec<usize>], weights: &[f32], t_hint: u64) -> Option<(f32, usize)> {
        let total: f32 = weights.iter().sum();
        if total <= 0.0 || self.lines.is_empty() {
            return None;
        }
        let dist = |i: usize| self.lines[i].ms.abs_diff(t_hint);
        let line_weight = |i: usize| hits[i].iter().map(|h| weights[*h]).sum::<f32>();
        let mut best: Option<(f32, usize, usize, u64)> = None; // score, lines used, line, distance
        let mut seen = vec![false; weights.len()];
        for start in 0..self.lines.len() {
            seen.iter_mut().for_each(|s| *s = false);
            let mut got = 0.0f32;
            let mut top: Option<(f32, u64, usize)> = None; // weight, distance, line
            for k in 0..MAX_SPAN {
                let li = start + k;
                if li >= self.lines.len() {
                    break;
                }
                for &h in &hits[li] {
                    if !seen[h] {
                        seen[h] = true;
                        got += weights[h];
                    }
                }
                let lw = line_weight(li);
                let better = match top {
                    None => true,
                    Some((w, d, _)) => lw > w + 1e-6 || ((lw - w).abs() <= 1e-6 && dist(li) < d),
                };
                if better {
                    top = Some((lw, dist(li), li));
                }
                let score = got / total;
                let (_, d, line) = top.unwrap_or((0.0, 0, li));
                let cand = (score, k + 1, line, d);
                let wins = match best {
                    None => true,
                    Some((bs, bk, _, bd)) => {
                        if (score - bs).abs() > 1e-6 {
                            score > bs
                        } else if bk != k + 1 {
                            k + 1 < bk
                        } else {
                            d < bd
                        }
                    }
                };
                if wins {
                    best = Some(cand);
                }
            }
        }
        best.map(|(s, _, line, _)| (s, line))
    }

    fn strip_quote_prefix(&self, quote: &str) -> String {
        let mut q = quote.trim().trim_matches(|c: char| matches!(c, '"' | '“' | '”' | '«' | '»' | '\'' | '’')).trim();
        if let Some(rest) = q.strip_prefix('[') {
            if let Some(end) = rest.find(']') {
                q = rest[end + 1..].trim();
            }
        }
        if let Some(pos) = q.find(':') {
            let who = q[..pos].trim();
            if who.chars().count() <= 40 {
                let key = drop_fillers(tokens(who)).join(" ");
                if !key.is_empty() && self.speakers.contains(&key) {
                    q = q[pos + 1..].trim();
                }
            }
        }
        q.to_string()
    }

    /// Where a verbatim quote is, if it is in the transcript.
    fn locate_quote(&self, quote: &str, t_hint: u64) -> Option<usize> {
        let cleaned = self.strip_quote_prefix(quote);
        let mut seen = HashSet::new();
        let words: Vec<String> = drop_fillers(tokens(&cleaned)).into_iter().filter(|t| seen.insert(t.clone())).collect();
        if words.len() < MIN_QUOTE_TOKENS {
            return None;
        }
        let weights: Vec<f32> = words
            .iter()
            .map(|w| if is_cjk_token(w) || (w.chars().count() >= 3 && !is_stopword(w)) { 1.0 } else { FILLER_WEIGHT })
            .collect();
        let hits: Vec<Vec<usize>> =
            self.lines.iter().map(|l| words.iter().enumerate().filter(|(_, w)| l.words.contains(*w)).map(|(i, _)| i).collect()).collect();
        let (score, line) = self.best_window(&hits, &weights, t_hint)?;
        if score < QUOTE_ACCEPT {
            return None;
        }
        // Function words alone prove nothing ("we will do that"): the lines around the match must
        // hold real words of the quote, at least two when it has that many. A quote with none is no quote.
        let content: Vec<usize> = (0..words.len()).filter(|i| weights[*i] >= 1.0).collect();
        if content.is_empty() {
            return None;
        }
        let from = line.saturating_sub(MAX_SPAN - 1);
        let to = (line + MAX_SPAN).min(self.lines.len());
        let found: HashSet<usize> = hits[from..to].iter().flatten().copied().filter(|i| weights[*i] >= 1.0).collect();
        if found.len() < content.len().min(2) {
            return None;
        }
        Some(line)
    }

    /// How much of the item's content words the best 1 to 3 lines have: (score, line).
    /// None when the item has no content words to compare.
    fn match_content(&self, title: &str, text: &str, t_hint: u64) -> Option<Option<(f32, usize)>> {
        let mut seen = HashSet::new();
        let wanted: Vec<String> = content_stems(&format!("{title}. {text}")).into_iter().filter(|s| seen.insert(s.clone())).collect();
        if wanted.is_empty() {
            return None;
        }
        let weights = vec![1.0f32; wanted.len()];
        let hits: Vec<Vec<usize>> =
            self.lines.iter().map(|l| wanted.iter().enumerate().filter(|(_, w)| l.stems.contains(*w)).map(|(i, _)| i).collect()).collect();
        Some(self.best_window(&hits, &weights, t_hint))
    }

    /// A number in the text that is nowhere in the transcript.
    fn invented_number(&self, text: &str) -> bool {
        number_groups(text).into_iter().any(|group| {
            let small = |k: &str| k.parse::<u32>().map(|n| n <= SMALL_NUMBER_MAX).unwrap_or(false);
            let found = |k: &String| {
                small(k) || self.numbers.contains(k) || number_prefix(k).map(|p| self.numbers.contains(&p)).unwrap_or(false)
            };
            !group.iter().any(found)
        })
    }

    /// A name in the text that is nowhere in the transcript or its speakers.
    fn invented_name(&self, text: &str, skip_latin: bool) -> bool {
        let (latin, cjk) = name_candidates(text);
        if !skip_latin {
            for w in latin {
                let key = fold_chars(&w).into_iter().collect::<String>();
                if !self.all_stems.contains(&stem(&key)) {
                    return true;
                }
            }
        }
        cjk.iter().any(|n| !self.all_text.contains(n.as_str()))
    }

    /// `skip_latin_names`: the text is written in a language that capitalises every noun.
    pub(super) fn verify(&self, quote: Option<&str>, title: &str, text: &str, t_hint: u64, skip_latin_names: bool) -> Verdict {
        if self.lines.is_empty() {
            return Verdict { supported: true, source_ms: None };
        }
        let mut matched = false;
        let mut source_ms = None;
        let mut by_quote = false;
        if let Some(line) = quote.and_then(|q| self.locate_quote(q, t_hint)) {
            matched = true;
            by_quote = true;
            source_ms = Some(self.lines[line].ms);
        }
        if !matched {
            match self.match_content(title, text, t_hint) {
                None => matched = true, // nothing to compare: not a reason to warn
                Some(Some((score, line))) if score >= CONTENT_ACCEPT => {
                    matched = true;
                    if score >= CONTENT_PLACE {
                        source_ms = Some(self.lines[line].ms);
                    }
                }
                _ => {}
            }
        }
        let supported = matched && !self.invented_number(text) && (by_quote || !self.invented_name(text, skip_latin_names || self.german));
        Verdict { supported, source_ms }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn l(ms: u64, speaker: &str, text: &str) -> MemLine {
        MemLine { ms, speaker: speaker.into(), text: text.into() }
    }

    #[test]
    fn folding_unifies_case_accents_quotes_dashes_and_fillers() {
        assert_eq!(tokens("Ana’s “Pérez”—C1–C3!"), ["anas", "perez", "c1", "c3"]);
        assert_eq!(drop_fillers(tokens("Um, we, like, you know, ship it")), ["we", "ship", "it"]);
        assert_eq!(tokens("経理部長"), ["経理", "理部", "部長"]);
    }

    #[test]
    fn numbers_ranges_and_words() {
        let idx = Index::new(&[l(0, "A", "We pay 1,200 dollars for twenty five seats, c1 and then c2, on the 15th.")]);
        assert!(!idx.invented_number("Pay $1200 for 25 seats on the 15th."));
        assert!(!idx.invented_number("Courses C1–C3 first."), "one part of a range is enough");
        assert!(idx.invented_number("Pay 1,500 dollars."));
        assert!(!idx.invented_number("Three people, 9 slides."), "small numbers are not checked");
    }
}
