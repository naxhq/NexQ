//! A question that starts with a workspace's name: "In Acme, what did we agree on?",
//! "dans Acme : quel est le budget ?", "Acme what's the deadline". The name picks whose documents
//! are searched, and the question goes on without it.
//!
//! Speech recognition spells names its own way ("next q" for NexQ, "Acmé" for Acme), so names
//! are compared without case, accents, spaces or punctuation, and a long name may be one or two
//! letters off.

use unicode_normalization::UnicodeNormalization;

/// Short words that may come before the name, in the languages NexQ speaks: "in", "dans le
/// projet", "im Projekt", "para el proyecto", "в проекте".
const BEFORE: &[&str] = &[
    // English
    "in", "on", "for", "about", "at", "from", "regarding", "the", "my", "our", "project", "workspace", "so", "ok", "okay", "hey", "um", "uh",
    // French
    "dans", "sur", "pour", "chez", "a", "au", "aux", "de", "du", "des", "d", "le", "la", "les", "l", "mon", "ma", "notre", "projet", "espace", "travail", "concernant", "en", "alors", "euh",
    // German
    "im", "bei", "fur", "uber", "zu", "zum", "zur", "projekt", "arbeitsbereich", "dem", "der", "das", "den", "die", "mein", "meinem", "unser", "unserem", "also", "ahm",
    // Spanish and Portuguese
    "para", "sobre", "del", "el", "proyecto", "mi", "nuestro", "no", "na", "em", "o", "projeto", "meu", "nosso", "do", "da", "entao", "pues",
    // Russian
    "в", "во", "по", "для", "про", "о", "об", "проект", "проекте", "проекту",
];

/// Words that may follow the name before the question: "Acme project, …", "projet Acme : …".
const AFTER: &[&str] = &["project", "workspace", "projet", "projekt", "proyecto", "projeto", "проект", "проекте"];

/// Fillers that say a name comes next ("in Acme", "dans le projet …"), so a short name heard a
/// letter off may still be it. Articles and small talk ("the", "on", "so") don't: "The best way…"
/// is not a workspace called Test.
const INTRODUCE: &[&str] = &[
    "in", "about", "regarding", "project", "workspace", "dans", "chez", "concernant", "projet", "espace", "travail", "im", "projekt",
    "arbeitsbereich", "proyecto", "projeto", "в", "во", "про", "проект", "проекте", "проекту",
];

/// The built-in workspace: its name is an everyday word ("in general, …"), so it is picked only
/// when the question says it is a workspace ("in the General workspace, …").
const GENERAL_ID: &str = crate::workspace::types::GENERAL_ID;

/// Fillers looked through before the name, at most.
const MAX_BEFORE: usize = 4;

/// A word of the question: its folded text and where it starts in the question.
struct Word {
    text: String,
    start: usize,
}

/// Lower case, without accents ("Für" → "fur", "Été" → "ete").
fn fold(s: &str) -> String {
    s.nfd().filter(|c| !unicode_normalization::char::is_combining_mark(*c)).flat_map(char::to_lowercase).collect()
}

/// The words of `text`: runs of letters and digits (an apostrophe ends a word: "l'Acme" is "l", "acme").
fn words(text: &str) -> Vec<Word> {
    let mut out = Vec::new();
    let mut start = None;
    for (i, c) in text.char_indices().chain(std::iter::once((text.len(), ' '))) {
        // A combining mark (an accent typed apart, "u\u{308}") belongs to its letter's word.
        let in_word = c.is_alphanumeric() || (start.is_some() && unicode_normalization::char::is_combining_mark(c));
        match (in_word, start) {
            (true, None) => start = Some(i),
            (false, Some(s)) => {
                out.push(Word { text: fold(&text[s..i]), start: s });
                start = None;
            }
            _ => {}
        }
    }
    out
}

/// Edits (insert, delete, change one letter) from `a` to `b`.
fn distance(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.iter().enumerate() {
        let mut diagonal = row[0];
        row[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let above = row[j + 1];
            row[j + 1] = (diagonal + usize::from(ca != cb)).min(row[j] + 1).min(above + 1);
            diagonal = above;
        }
    }
    row[b.len()]
}

/// The letters a name may be off by when heard: none for short names, where one letter makes
/// another word ("Notes" and "noted"), unless a word said a name comes ("in next q" for NexQ).
fn slack(name: &str, introduced: bool) -> usize {
    match name.chars().count() {
        0..=3 => 0,
        4..=5 => usize::from(introduced),
        6..=8 => 1,
        _ => 2,
    }
}

/// How many words from `from` say `name` (folded, without spaces), and how far off they are.
fn says(words: &[Word], from: usize, name: &str) -> Option<(usize, usize)> {
    let introduced = from > 0 && INTRODUCE.contains(&words[from - 1].text.as_str());
    let slack = slack(name, introduced);
    let mut heard = String::new();
    let mut best: Option<(usize, usize)> = None;
    for (n, word) in words[from..].iter().enumerate() {
        heard.push_str(&word.text);
        let off = distance(&heard, name);
        // Equally close, the more words heard the better: "next q" is all of NexQ.
        if off <= slack && best.is_none_or(|(_, b)| off <= b) {
            best = Some((n + 1, off));
        }
        if heard.chars().count() > name.chars().count() + 2 {
            break;
        }
    }
    best
}

/// The workspace named at the start of `question` (its id, from `workspaces` as (id, name)) and
/// the question without it; None when the question doesn't start with a name, or is only one.
pub fn split<'a>(question: &str, workspaces: &'a [(String, String)]) -> Option<(&'a str, String)> {
    let words = words(question);
    // (words before the name, words of the name, letters off, workspace)
    let mut best: Option<(usize, usize, usize, &'a str)> = None;
    for before in 0..=MAX_BEFORE.min(words.len()) {
        if before > 0 && !BEFORE.contains(&words[before - 1].text.as_str()) {
            break;
        }
        for (id, name) in workspaces {
            let name = words_of(name);
            if name.is_empty() {
                continue;
            }
            let Some((len, off)) = says(&words, before, &name) else { continue };
            if id == GENERAL_ID {
                let said_workspace = |i: usize| words.get(i).is_some_and(|w| AFTER.contains(&w.text.as_str()));
                if !(before > 0 && said_workspace(before - 1)) && !said_workspace(before + len) {
                    continue;
                }
            }
            // The closest name wins; then the one heard after the fewest fillers; then the longest
            // ("Acme Mobile" over "Acme").
            if best.is_none_or(|(b, l, o, _)| off < o || (off == o && (before < b || (before == b && len > l)))) {
                best = Some((before, len, off, id.as_str()));
            }
        }
    }
    let (before, len, _, id) = best?;
    let mut next = before + len;
    while next < words.len() && AFTER.contains(&words[next].text.as_str()) {
        next += 1;
    }
    let rest = &question[words.get(next)?.start..];
    let mut chars = rest.chars();
    let first = chars.next()?;
    Some((id, first.to_uppercase().chain(chars).collect::<String>().trim_end().to_string()))
}

/// A name as it is compared: folded, its letters and digits only.
fn words_of(name: &str) -> String {
    fold(name).chars().filter(|c| c.is_alphanumeric()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spaces() -> Vec<(String, String)> {
        [("1", "Acme"), ("2", "NexQ"), ("3", "La Poste"), ("4", "Projet Hélios"), ("5", "Berlin office"), (GENERAL_ID, "General"), ("6", "Test"), ("7", "Notes"), ("8", "Home"), ("9", "Acme Mobile")].iter().map(|(i, n)| (i.to_string(), n.to_string())).collect()
    }

    fn picked(q: &str) -> Option<(String, String)> {
        let list = spaces();
        split(q, &list).map(|(id, rest)| (id.to_string(), rest))
    }

    #[test]
    fn a_name_after_a_filler_word_picks_the_workspace_and_leaves_the_question() {
        assert_eq!(picked("In Acme, what did we agree on?"), Some(("1".into(), "What did we agree on?".into())));
        assert_eq!(picked("dans Acme : quel est le budget ?"), Some(("1".into(), "Quel est le budget ?".into())));
        assert_eq!(picked("Im Projekt Acme: wer ist zuständig?"), Some(("1".into(), "Wer ist zuständig?".into())));
        assert_eq!(picked("Acme what's the deadline"), Some(("1".into(), "What's the deadline".into())));
    }

    #[test]
    fn names_are_heard_without_case_accents_or_spaces_and_a_long_one_may_be_a_letter_off() {
        assert_eq!(picked("in next q, how do I run it?").map(|p| p.0), Some("2".into()));
        assert_eq!(picked("dans le projet helios, c'est pour quand ?"), Some(("4".into(), "C'est pour quand ?".into())));
        assert_eq!(picked("pour la poste, combien de colis ?"), Some(("3".into(), "Combien de colis ?".into())));
        assert_eq!(picked("in the berlin ofice: who has the keys?").map(|p| p.0), Some("5".into()));
        assert_eq!(picked("about the Acme project, any news?"), Some(("1".into(), "Any news?".into())));
    }

    #[test]
    fn a_question_that_doesnt_start_with_a_name_is_left_alone() {
        assert_eq!(picked("What is Acme's budget?"), None);
        assert_eq!(picked("In general, how does this work?"), None);
        assert_eq!(picked("Acne treatment options"), None, "a short name must be heard exactly");
        assert_eq!(picked("Nexus pricing?"), None);
        assert_eq!(picked("In Acme"), None, "only a name: there is no question");
        assert_eq!(picked(""), None);
    }

    #[test]
    fn everyday_words_are_not_taken_for_a_short_name() {
        assert_eq!(picked("The best way to start?"), None);
        assert_eq!(picked("On some days, what changes?"), None);
        assert_eq!(picked("Noted, what comes next?"), None);
        assert_eq!(picked("In general, how does this work?"), None);
        assert_eq!(picked("General question: what is RAG?"), None);
    }

    #[test]
    fn the_general_workspace_is_picked_when_called_a_workspace() {
        assert_eq!(picked("In the General workspace, what's new?"), Some((GENERAL_ID.into(), "What's new?".into())));
        assert_eq!(picked("workspace general: what's new?").map(|p| p.0), Some(GENERAL_ID.into()));
    }

    #[test]
    fn the_longer_of_two_names_that_start_alike_wins() {
        assert_eq!(picked("In Acme Mobile, what shipped?"), Some(("9".into(), "What shipped?".into())));
        assert_eq!(picked("In Acme, what shipped?"), Some(("1".into(), "What shipped?".into())));
    }

    #[test]
    fn an_accent_typed_apart_stays_in_its_word() {
        assert_eq!(picked("Im Projekt Acme: wer ist zu\u{0308}ständig?"), Some(("1".into(), "Wer ist zu\u{0308}ständig?".into())));
        assert_eq!(picked("fu\u{0308}r Acme: was gibt's?").map(|p| p.0), Some("1".into()));
    }
}
