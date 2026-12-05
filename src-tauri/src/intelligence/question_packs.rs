//! Language packs for question detection.
//!
//! Each language is one file, `src-tauri/resources/question-packs/<code>.toml`, with its question words,
//! interview prompts, "whatever" phrases, tags, lead-ins and its most frequent words. A second file,
//! `<code>.cases.tsv`, holds real sentences that say what the pack must find and leave alone. `build.rs`
//! embeds every pack, so adding a language is adding those two files (see
//! docs/contributing-question-detection.md); nothing in Rust changes.
//!
//! A language that is configured reads only its own pack. The one shared part is that the English tags and
//! lead-ins ("right", "so", "okay") are read for every language, as they always were. On Auto-detect, where
//! the language is not known, a line is read with the English pack plus those entries of the other packs
//! that no other language uses as everyday words, worked out here from the packs' own
//! `common_words`, so a new pack can only shrink what the other packs add to Auto.

use std::sync::OnceLock;

use toml_edit::{DocumentMut, Item};

include!(concat!(env!("OUT_DIR"), "/question_packs_index.rs"));

/// The pack whose lists are read for every language that has none, and in full on Auto-detect.
pub const ENGLISH: &str = "en";

/// How far a pack has been checked. A preview pack works but has not had a native speaker go over it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(not(test), allow(dead_code))]
pub enum Status {
    Preview,
    Stable,
}

/// The word lists a line is read with. Every entry is lowercase with a straight apostrophe; a starter, a
/// pattern or a tag may be several words.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Lexicon {
    /// Words (or opening phrases) that start a question without a question mark.
    pub starters: Vec<String>,
    /// Phrases that are interview prompts wherever they stand in the sentence.
    pub patterns: Vec<String>,
    /// Phrases where a question word means "any" or "no matter" ("was auch immer"); a sentence that has one
    /// is not recognized by its starter.
    pub not_questions: Vec<String>,
    /// A tag on its own ("Right?", "Oder?") asks nothing the AI could answer.
    pub tags: Vec<String>,
    /// Words that can come before a tag ("So, right?") or a question ("So how...").
    pub lead_ins: Vec<String>,
}

impl Lexicon {
    /// The five lists with their field names, in file order.
    pub fn lists(&self) -> [(&'static str, &Vec<String>); 5] {
        [
            ("starters", &self.starters),
            ("patterns", &self.patterns),
            ("not_questions", &self.not_questions),
            ("tags", &self.tags),
            ("lead_ins", &self.lead_ins),
        ]
    }

    fn lists_mut(&mut self) -> [&mut Vec<String>; 5] {
        [&mut self.starters, &mut self.patterns, &mut self.not_questions, &mut self.tags, &mut self.lead_ins]
    }

    /// How many entries there are in all five lists.
    pub fn entry_count(&self) -> usize {
        self.lists().iter().map(|(_, list)| list.len()).sum()
    }

    fn extend(&mut self, other: &Lexicon) {
        for (mine, (_, theirs)) in self.lists_mut().into_iter().zip(other.lists()) {
            mine.extend(theirs.iter().cloned());
        }
    }
}

/// One language: its lists and the frequent words that keep other languages' entries out of Auto.
#[derive(Debug, Clone)]
pub struct Pack {
    pub code: String,
    #[cfg_attr(not(test), allow(dead_code))]
    pub name: String,
    #[cfg_attr(not(test), allow(dead_code))]
    pub status: Status,
    pub lists: Lexicon,
    pub common_words: Vec<String>,
    /// Starters and patterns the pack keeps in Auto although they are made of words another language uses
    /// too, because they are the language's own question words (see `Registry::auto_split`).
    pub auto_keep: Vec<String>,
}

/// The fields of a pack file. Anything else is a typo and is refused.
const PACK_KEYS: [&str; 10] = [
    "code", "name", "status", "starters", "patterns", "not_questions", "tags", "lead_ins", "common_words", "auto_keep",
];

/// Read one pack file.
pub fn parse_pack(text: &str) -> Result<Pack, String> {
    let doc: DocumentMut = text.parse().map_err(|e| format!("not valid TOML: {e}"))?;
    for (key, _) in doc.iter() {
        if !PACK_KEYS.contains(&key) {
            return Err(format!("unknown field `{key}`"));
        }
    }
    let string = |key: &str| -> Result<String, String> {
        doc.get(key)
            .ok_or_else(|| format!("missing field `{key}`"))?
            .as_str()
            .map(str::to_string)
            .ok_or_else(|| format!("`{key}` must be a string"))
    };
    let list = |key: &str| -> Result<Vec<String>, String> {
        let item: &Item = doc.get(key).ok_or_else(|| format!("missing field `{key}`"))?;
        let array = item.as_array().ok_or_else(|| format!("`{key}` must be a list of strings"))?;
        array
            .iter()
            .map(|value| {
                value.as_str().map(str::to_string).ok_or_else(|| format!("`{key}` must hold only strings"))
            })
            .collect()
    };
    let status = match string("status")?.as_str() {
        "preview" => Status::Preview,
        "stable" => Status::Stable,
        other => return Err(format!("`status` must be \"preview\" or \"stable\", not \"{other}\"")),
    };
    Ok(Pack {
        code: string("code")?,
        name: string("name")?,
        status,
        lists: Lexicon {
            starters: list("starters")?,
            patterns: list("patterns")?,
            not_questions: list("not_questions")?,
            tags: list("tags")?,
            lead_ins: list("lead_ins")?,
        },
        common_words: list("common_words")?,
        auto_keep: if doc.get("auto_keep").is_some() { list("auto_keep")? } else { Vec::new() },
    })
}

/// The words of an entry, split the way a line is split into words.
pub fn entry_words(entry: &str) -> impl Iterator<Item = &str> {
    entry.split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty())
}

/// The first part of a language code, lowercase: "pt" for "pt-BR" and "pt_PT".
pub fn primary_subtag(code: &str) -> String {
    code.trim().split(['-', '_']).next().unwrap_or("").to_lowercase()
}

/// All packs, and what each language reads.
pub struct Registry {
    packs: Vec<Pack>,
    /// What a configured language reads, in the order of `packs`.
    readings: Vec<Lexicon>,
    auto: Lexicon,
}

impl Registry {
    pub fn new(packs: Vec<Pack>) -> Self {
        let english = packs.iter().find(|pack| pack.code == ENGLISH).map(|pack| pack.lists.clone());
        let english = english.unwrap_or_default();
        let readings: Vec<Lexicon> = packs
            .iter()
            .map(|pack| {
                let mut reading = pack.lists.clone();
                if pack.code != ENGLISH {
                    // The English tags and lead-ins are read in every language.
                    reading.tags.extend(english.tags.iter().cloned());
                    reading.lead_ins.extend(english.lead_ins.iter().cloned());
                }
                reading
            })
            .collect();
        let mut registry = Registry { packs, readings, auto: Lexicon::default() };
        let mut auto = english;
        for pack in registry.packs.iter().filter(|pack| pack.code != ENGLISH) {
            auto.extend(&registry.auto_split(&pack.code).expect("the pack is listed").0);
        }
        registry.auto = auto;
        registry
    }

    #[cfg_attr(not(test), allow(dead_code))]
    pub fn packs(&self) -> &[Pack] {
        &self.packs
    }

    pub fn pack(&self, code: &str) -> Option<&Pack> {
        self.packs.iter().find(|pack| pack.code == code)
    }

    /// The pack of a language whose code starts with `primary` ("pt" finds "pt-BR").
    pub fn for_primary(&self, primary: &str) -> Option<&Pack> {
        self.packs.iter().find(|pack| primary_subtag(&pack.code) == primary)
    }

    /// What the language of the pack `code` reads: its own lists and the English tags and lead-ins.
    pub fn reading(&self, code: &str) -> Option<&Lexicon> {
        self.packs.iter().position(|pack| pack.code == code).map(|index| &self.readings[index])
    }

    /// What a line of unknown language reads.
    pub fn auto(&self) -> &Lexicon {
        &self.auto
    }

    /// The entries of the pack `code` that Auto reads and the ones it leaves out.
    ///
    /// - An entry that has an ordinary English word stays out, whatever it is: English is always read, and
    ///   an entry such as "so was" or "no importa" would turn English sentences into questions or hide them.
    /// - The phrases that only stop a match (`not_questions` and `tags`) are otherwise always read: they can
    ///   hide a question, never make one.
    /// - Any other entry (a starter, a pattern, a lead-in) stays out when every word of it is a common word of
    ///   another pack: the other language uses it as everyday words. An entry with a word that
    ///   language does not use ("hast du", "fale sobre") is not mistaken for it. It is read anyway when it is
    ///   itself a starter or a pattern of that pack (a question word two languages share is a question word
    ///   in both), or when its own pack lists it in `auto_keep`.
    pub fn auto_split(&self, code: &str) -> Option<(Lexicon, Lexicon)> {
        let pack = self.pack(code)?;
        let others: Vec<&Pack> = self.packs.iter().filter(|other| other.code != pack.code).collect();
        let (mut joins, mut stays_out) = (Lexicon::default(), Lexicon::default());
        let targets = joins.lists_mut().into_iter().zip(stays_out.lists_mut());
        for ((list, entries), (join, out)) in pack.lists.lists().into_iter().zip(targets) {
            let only_hides = matches!(list, "not_questions" | "tags");
            for entry in entries {
                let kept = pack.auto_keep.contains(entry);
                let shared = others.iter().any(|other| {
                    let is_common = |word: &str| other.common_words.iter().any(|w| w == word);
                    if other.code == ENGLISH {
                        return entry_words(entry).any(is_common);
                    }
                    let all_common = entry_words(entry).next().is_some() && entry_words(entry).all(is_common);
                    let question_of_other = other.lists.starters.contains(entry) || other.lists.patterns.contains(entry);
                    all_common && !only_hides && !question_of_other && !kept
                });
                if shared { out.push(entry.clone()) } else { join.push(entry.clone()) }
            }
        }
        Some((joins, stays_out))
    }
}

/// The packs the app ships, read once.
pub fn registry() -> &'static Registry {
    static REGISTRY: OnceLock<Registry> = OnceLock::new();
    REGISTRY.get_or_init(|| {
        let packs = PACK_FILES
            .iter()
            .filter_map(|(stem, text, _)| match parse_pack(text) {
                Ok(pack) => Some(pack),
                Err(error) => {
                    // The tests refuse a broken pack, so this is only a safety net.
                    log::error!("question pack {stem}.toml is not used: {error}");
                    None
                }
            })
            .collect();
        Registry::new(packs)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::intelligence::question_detector::{normalized, QuestionDetector, QuestionLanguage};
    use std::collections::{BTreeMap, BTreeSet, HashSet};

    /// One line of a cases file.
    struct Case {
        question: bool,
        text: String,
        /// The detector is known to get this one wrong. The mark is a ratchet: a case marked and found
        /// right, or wrong and not marked, fails the test.
        known_miss: bool,
    }

    fn cases(text: &str, file: &str) -> Vec<Case> {
        text.lines()
            .enumerate()
            .filter(|(_, line)| !line.trim().is_empty() && !line.starts_with('#'))
            .map(|(number, line)| {
                let columns: Vec<&str> = line.split('\t').collect();
                let place = format!("{file} line {}", number + 1);
                assert!(
                    (2..=3).contains(&columns.len()),
                    "{place}: expected `q` or `n`, a tab, the sentence, optionally a tab and `known-miss`"
                );
                assert!(matches!(columns[0], "q" | "n"), "{place}: the first column is `q` or `n`");
                assert!(!columns[1].trim().is_empty(), "{place}: the sentence is empty");
                assert!(columns.get(2).is_none_or(|mark| *mark == "known-miss"), "{place}: the third column is `known-miss`");
                Case { question: columns[0] == "q", text: columns[1].to_string(), known_miss: columns.len() == 3 }
            })
            .collect()
    }

    fn real_packs() -> Vec<Pack> {
        PACK_FILES.iter().map(|(stem, text, _)| parse_pack(text).unwrap_or_else(|e| panic!("{stem}.toml: {e}"))).collect()
    }

    /// Whether the detector finds a question in `text` when it reads with `lexicon`.
    fn found(lexicon: &Lexicon, text: &str) -> Option<f64> {
        QuestionDetector::new().detect_questions_with(text, 0, "Them", lexicon).first().map(|q| q.confidence)
    }

    /// The codes the transcription pickers offer ("de-DE"), from src/lib/sttLanguages.ts.
    fn transcription_primaries() -> BTreeSet<String> {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("src").join("lib").join("sttLanguages.ts");
        let source = std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("cannot read {}: {e}", path.display()));
        let codes: BTreeSet<String> = source
            .lines()
            .filter_map(|line| {
                let rest = line.trim_start().strip_prefix("{ value: \"")?;
                Some(primary_subtag(&rest[..rest.find('"')?]))
            })
            .filter(|primary| primary != "auto" && !primary.is_empty())
            .collect();
        assert!(codes.len() > 10, "found only {codes:?} in {}", path.display());
        codes
    }

    #[test]
    fn every_pack_file_reads_and_the_template_stays_valid() {
        assert!(!PACK_FILES.is_empty());
        for (stem, text, _) in PACK_FILES {
            parse_pack(text).unwrap_or_else(|e| panic!("{stem}.toml: {e}"));
        }
        parse_pack(TEMPLATE_PACK).unwrap_or_else(|e| panic!("_template.toml: {e}"));
        // The template cases read with the same rules as a real file.
        assert!(!cases(TEMPLATE_CASES, "_template.cases.tsv").is_empty());
        // A typo in a field name or a missing list is refused, not ignored.
        assert!(parse_pack("code = \"xx\"").is_err());
        let with_typo = format!("{TEMPLATE_PACK}\nstarter = []\n");
        assert!(parse_pack(&with_typo).unwrap_err().contains("unknown field"));
    }

    #[test]
    fn every_pack_is_well_formed() {
        let packs = real_packs();
        let known = transcription_primaries();
        let mut primaries = BTreeSet::new();
        for ((stem, _, _), pack) in PACK_FILES.iter().zip(&packs) {
            let who = &pack.code;
            assert_eq!(pack.code, *stem, "the code of {stem}.toml must be its file name");
            assert!(
                known.contains(&primary_subtag(&pack.code)),
                "{who} is not a transcription language code of the app (src/lib/sttLanguages.ts)"
            );
            assert!(primaries.insert(primary_subtag(&pack.code)), "{who}: another pack already reads this language");
            assert!(!pack.name.trim().is_empty(), "{who}: the name is empty");
            for (list, entries) in pack.lists.lists() {
                let mut seen = HashSet::new();
                for entry in entries {
                    let place = format!("{who} {list} \"{entry}\"");
                    assert!(!entry.trim().is_empty(), "{place}: empty entry");
                    assert!(
                        entry == entry.trim() && !entry.contains("  ") && !entry.contains('\t'),
                        "{place}: stray spaces"
                    );
                    // The same normalization a sentence gets before it is compared.
                    assert_eq!(*entry, normalized(entry), "{place}: write it lowercase with a straight apostrophe");
                    assert!(
                        !entry.chars().any(|c| ('\u{300}'..='\u{36f}').contains(&c)),
                        "{place}: write accents as single characters (é), not as a letter and a combining mark"
                    );
                    assert!(seen.insert(entry), "{place}: listed twice");
                }
            }
            let starters: HashSet<&String> = pack.lists.starters.iter().collect();
            for phrase in &pack.lists.not_questions {
                assert!(!starters.contains(phrase), "{who}: \"{phrase}\" is both a starter and a not_question");
            }
            assert!(!pack.lists.starters.is_empty(), "{who}: no starters");
            let english_words: HashSet<&str> = packs
                .iter()
                .filter(|p| p.code == ENGLISH)
                .flat_map(|p| p.common_words.iter().map(String::as_str))
                .collect();
            let mut kept = HashSet::new();
            for entry in &pack.auto_keep {
                let place = format!("{who} auto_keep \"{entry}\"");
                assert!(
                    pack.lists.starters.contains(entry) || pack.lists.patterns.contains(entry),
                    "{place}: keep only starters and patterns of the pack"
                );
                assert!(!entry_words(entry).any(|word| english_words.contains(word)), "{place}: has an English word");
                assert!(kept.insert(entry), "{place}: listed twice");
            }
            let mut seen = HashSet::new();
            for word in &pack.common_words {
                let place = format!("{who} common word \"{word}\"");
                assert_eq!(*word, normalized(word), "{place}: write it lowercase");
                assert!(
                    !word.is_empty() && word.chars().all(char::is_alphanumeric),
                    "{place}: one word, letters only (no space or apostrophe)"
                );
                assert!(seen.insert(word), "{place}: listed twice");
            }
            assert!(
                (100..=300).contains(&pack.common_words.len()),
                "{who}: list the 150 to 200 most frequent words, not {}",
                pack.common_words.len()
            );
        }
        assert!(packs.iter().any(|pack| pack.code == ENGLISH), "the English pack is missing");
    }

    #[test]
    fn report_what_the_packs_share() {
        let packs = real_packs();
        let mut shared: BTreeMap<(String, String), Vec<String>> = BTreeMap::new();
        for (a, pack) in packs.iter().enumerate() {
            for other in &packs[a + 1..] {
                for (list, entries) in pack.lists.lists() {
                    for entry in entries {
                        for (other_list, other_entries) in other.lists.lists() {
                            if other_entries.contains(entry) {
                                let key = (pack.code.clone(), other.code.clone());
                                shared.entry(key).or_default().push(format!("\"{entry}\" ({list}/{other_list})"));
                            }
                        }
                    }
                }
            }
        }
        eprintln!("entries two packs have in common (fine: the pack of the configured language decides):");
        for ((a, b), entries) in &shared {
            eprintln!("  {a} / {b}: {}", entries.join(", "));
        }
        let registry = Registry::new(packs);
        eprintln!("Auto set (entries of the other packs read when the language is not known):");
        for pack in registry.packs() {
            if pack.code == ENGLISH {
                eprintln!("  {}: all {} entries (the base of Auto)", pack.code, pack.lists.entry_count());
                continue;
            }
            let (joins, stays_out) = registry.auto_split(&pack.code).unwrap();
            let left_out: Vec<String> = stays_out
                .lists()
                .iter()
                .flat_map(|(_, entries)| entries.iter().map(|e| format!("\"{e}\"")))
                .collect();
            eprintln!("  {}: {} of {} entries; left out: {}", pack.code, joins.entry_count(), pack.lists.entry_count(), left_out.join(", "));
        }
        eprintln!("  Auto reads {} entries in all", registry.auto().entry_count());
    }

    #[test]
    fn language_codes_find_their_pack() {
        use QuestionLanguage::{Auto, Pack};
        let from = QuestionLanguage::from_code;
        assert_eq!(from("de-DE"), Pack("de"));
        assert_eq!(from("pt-BR"), Pack("pt-BR"));
        assert_eq!(from("pt-PT"), Pack("pt-BR"));
        assert_eq!(from("pt"), Pack("pt-BR"));
        assert_eq!(from("ru_RU"), Pack("ru"));
        assert_eq!(from("en-GB"), Pack("en"));
        // A language without a pack keeps the English one.
        for code in ["it-IT", "zh-CN", "ko-KR", "xx"] {
            assert_eq!(from(code), Pack("en"), "{code}");
        }
        for code in ["", "auto", "multi", " "] {
            assert_eq!(from(code), Auto, "{code:?}");
        }
    }

    #[test]
    fn auto_reads_english_in_full_and_the_distinct_entries_of_the_others() {
        let registry = registry();
        let english = &registry.pack(ENGLISH).unwrap().lists;
        for (list, entries) in english.lists() {
            let auto = registry.auto().lists().into_iter().find(|(name, _)| *name == list).unwrap().1;
            for entry in entries {
                assert!(auto.contains(entry), "English \"{entry}\" ({list}) must be in Auto");
            }
        }
        let read_in_auto = |entry: &str| registry.auto().lists().iter().any(|(_, list)| list.iter().any(|e| e == entry));
        // Words that would turn an ordinary English sentence into a question stay out of Auto.
        for entry in ["was", "will", "die", "so", "come", "pour", "comment", "war", "hat", "so was"] {
            let own = registry.packs().iter().filter(|p| p.code != ENGLISH).any(|p| {
                p.lists.lists().iter().any(|(_, list)| list.iter().any(|e| e == entry))
            });
            if own {
                let from_other = registry.packs().iter().filter(|p| p.code != ENGLISH).filter(|p| {
                    let (joins, _) = registry.auto_split(&p.code).unwrap();
                    joins.lists().iter().any(|(_, list)| list.iter().any(|e| e == entry))
                });
                assert_eq!(from_other.count(), 0, "\"{entry}\" is an ordinary word of another language and must stay out of Auto");
            }
        }
        for entry in ["warum", "können", "erzählen sie", "cómo", "pourquoi", "почему", "como", "o que"] {
            assert!(read_in_auto(entry), "\"{entry}\" is distinctive and must be read in Auto");
        }
        // An entry that Auto reads from another pack has no ordinary English word. It is made only of common words
        // of another pack just when it cannot make a match (a "whatever" phrase or a tag), is a starter or a pattern
        // of that pack too, or is kept by its own pack.
        for pack in registry.packs().iter().filter(|p| p.code != ENGLISH) {
            let (joins, _) = registry.auto_split(&pack.code).unwrap();
            for (list, entries) in joins.lists() {
                for entry in entries {
                    for other in registry.packs().iter().filter(|o| o.code != pack.code) {
                        let is_common = |word: &str| other.common_words.iter().any(|w| w == word);
                        if other.code == ENGLISH {
                            assert!(!entry_words(entry).any(is_common), "{} \"{entry}\" ({list}) has an English word", pack.code);
                            continue;
                        }
                        let all_common = entry_words(entry).all(is_common);
                        let question_of_other = other.lists.starters.contains(entry) || other.lists.patterns.contains(entry);
                        let allowed = !all_common
                            || matches!(list, "not_questions" | "tags")
                            || question_of_other
                            || pack.auto_keep.contains(entry);
                        assert!(allowed, "{} \"{entry}\" ({list}) is only common words of {}", pack.code, other.code);
                    }
                }
            }
        }
    }

    /// A pack that shares as much as it can with everything: the words of every other pack as starters,
    /// tags, lead-ins and "whatever" phrases, and the same words as its own frequent words.
    fn crowded_pack(packs: &[Pack]) -> Pack {
        let all = |select: fn(&Lexicon) -> &Vec<String>| -> Vec<String> {
            let mut entries: Vec<String> = packs.iter().flat_map(|p| select(&p.lists).clone()).collect();
            entries.sort();
            entries.dedup();
            entries
        };
        let mut common: Vec<String> = packs.iter().flat_map(|p| p.common_words.clone()).collect();
        common.sort();
        common.dedup();
        Pack {
            code: "zz".to_string(),
            name: "Crowded".to_string(),
            status: Status::Preview,
            lists: Lexicon {
                starters: vec!["zzstart".to_string()],
                patterns: vec!["zzpattern".to_string()],
                not_questions: all(|l| &l.starters),
                tags: all(|l| &l.starters),
                lead_ins: all(|l| &l.starters),
            },
            common_words: common,
            auto_keep: Vec::new(),
        }
    }

    #[test]
    fn a_new_pack_cannot_change_a_configured_language() {
        let packs = real_packs();
        let alone = Registry::new(packs.clone());
        let mut crowded = packs.clone();
        crowded.push(crowded_pack(&packs));
        let together = Registry::new(crowded);
        assert!(together.pack("zz").is_some());
        for (stem, _, cases_text) in PACK_FILES {
            // What the language reads is exactly the same with and without the new pack...
            assert_eq!(alone.reading(stem), together.reading(stem), "{stem}: the lists changed");
            // ...so every sentence reads the same.
            for case in cases(cases_text, stem) {
                assert_eq!(
                    found(alone.reading(stem).unwrap(), &case.text),
                    found(together.reading(stem).unwrap(), &case.text),
                    "{stem}: {}",
                    case.text
                );
            }
        }
        // On Auto the new pack can only take entries out of what the other packs add, never put one in.
        for pack in packs.iter().filter(|p| p.code != ENGLISH) {
            let before = alone.auto_split(&pack.code).unwrap().0;
            let after = together.auto_split(&pack.code).unwrap().0;
            for ((list, kept), (_, was)) in after.lists().iter().zip(before.lists()) {
                for entry in kept.iter() {
                    assert!(was.contains(entry), "{} \"{entry}\" ({list}) joined Auto because of a new pack", pack.code);
                }
            }
        }
        assert!(together.auto().entry_count() <= alone.auto().entry_count() + together.pack("zz").unwrap().lists.entry_count());
    }

    /// The least a pack must reach, whatever its cases mark as known misses.
    const MIN_PRECISION: f64 = 0.80;
    const MIN_RECALL: f64 = 0.85;

    #[test]
    fn every_pack_meets_its_cases() {
        let registry = registry();
        let mut report = String::new();
        let mut failures = Vec::new();
        for (stem, _, cases_text) in PACK_FILES {
            let file = format!("{stem}.cases.tsv");
            let cases = cases(cases_text, &file);
            let lexicon = registry.reading(stem).unwrap_or_else(|| panic!("{stem}: no pack"));
            let (mut tp, mut fp, mut fneg, mut tn) = (0u32, 0u32, 0u32, 0u32);
            for case in &cases {
                let hit = found(lexicon, &case.text).is_some();
                match (case.question, hit) {
                    (true, true) => tp += 1,
                    (true, false) => fneg += 1,
                    (false, true) => fp += 1,
                    (false, false) => tn += 1,
                }
                let wrong = hit != case.question;
                if wrong && !case.known_miss {
                    failures.push(format!("{file}: wrong and not marked known-miss: {} \"{}\"", if case.question { "q" } else { "n" }, case.text));
                }
                if !wrong && case.known_miss {
                    failures.push(format!("{file}: now right, remove known-miss: \"{}\"", case.text));
                }
            }
            let (questions, others) = (tp + fneg, fp + tn);
            let precision = if tp + fp == 0 { 1.0 } else { f64::from(tp) / f64::from(tp + fp) };
            let recall = f64::from(tp) / f64::from(questions.max(1));
            // For information: the same cases when the language is not known (Auto-detect).
            let on_auto = |wanted: bool| {
                cases.iter().filter(|case| case.question == wanted && found(registry.auto(), &case.text).is_some()).count()
            };
            report += &format!(
                "  {stem}: {questions} questions, {others} others, found {tp}, missed {fneg}, false alarms {fp}, \
                 precision {precision:.3}, recall {recall:.3}; on Auto: found {}, false alarms {}\n",
                on_auto(true),
                on_auto(false)
            );
            if questions < 30 || others < 30 {
                failures.push(format!("{file}: needs at least 30 q and 30 n lines, has {questions} and {others}"));
            }
            if precision < MIN_PRECISION || recall < MIN_RECALL {
                failures.push(format!("{file}: precision {precision:.3} (at least {MIN_PRECISION}) or recall {recall:.3} (at least {MIN_RECALL}) is too low"));
            }
        }
        eprintln!("question detection against the cases of every pack:\n{report}");
        assert!(failures.is_empty(), "{}", failures.join("\n"));
    }

    /// What the cases of each pack gave on Auto-detect under the first rule, "an entry joins Auto only when no
    /// word of it is a common word of any other pack": (code, questions found, false alarms). Auto must never
    /// do worse than this. Raise the numbers when Auto gets better; never lower them.
    const AUTO_BEFORE: [(&str, usize, usize); 6] =
        [("de", 34, 4), ("en", 36, 9), ("es", 28, 1), ("fr", 29, 2), ("pt-BR", 30, 3), ("ru", 33, 1)];

    #[test]
    fn auto_is_never_worse_than_it_was() {
        let registry = registry();
        for (code, found_before, false_alarms_before) in AUTO_BEFORE {
            let text = PACK_FILES.iter().find(|(stem, _, _)| *stem == code).unwrap().2;
            let cases = cases(text, code);
            let count = |wanted: bool| {
                cases.iter().filter(|c| c.question == wanted && found(registry.auto(), &c.text).is_some()).count()
            };
            let (found_now, false_alarms_now) = (count(true), count(false));
            eprintln!("Auto on the {code} cases: found {found_now} (was {found_before}), false alarms {false_alarms_now} (was {false_alarms_before})");
            assert!(found_now >= found_before, "{code}: Auto finds {found_now} questions, it found {found_before}");
            assert!(
                false_alarms_now <= false_alarms_before,
                "{code}: Auto has {false_alarms_now} false alarms, it had {false_alarms_before}"
            );
        }
    }

    #[test]
    fn english_is_a_regression_lock() {
        // The sentences every English line has been read with since the first release.
        let lexicon = registry().reading(ENGLISH).unwrap();
        for (text, confidence) in [("What is the plan?", 0.95), ("How can we start", 0.6), ("Tell me about your last project", 0.85)] {
            assert_eq!(found(lexicon, text), Some(confidence), "{text}");
        }
        let english = PACK_FILES.iter().find(|(stem, _, _)| *stem == ENGLISH).unwrap();
        for case in cases(english.2, "en.cases.tsv") {
            // An English case is never a known miss that gets better silently, and never a new miss.
            assert_eq!(found(lexicon, &case.text).is_some() == case.question, !case.known_miss, "{}", case.text);
        }
    }

    #[test]
    fn auto_keeps_the_english_cases_english() {
        // Whatever the other packs add, the English questions and statements read the same on Auto.
        let registry = registry();
        let english = PACK_FILES.iter().find(|(stem, _, _)| *stem == ENGLISH).unwrap();
        for case in cases(english.2, "en.cases.tsv") {
            assert_eq!(
                found(registry.auto(), &case.text).is_some(),
                found(registry.reading(ENGLISH).unwrap(), &case.text).is_some(),
                "{}",
                case.text
            );
        }
    }
}
