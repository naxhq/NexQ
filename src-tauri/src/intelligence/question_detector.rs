// Sub-PRD 6: Question detection
// Layer 1: Regex (sentences ending ?, interrogative words)
// Layer 2: Interview-specific contextual patterns
//
// The word lists exist per language (English, German, Spanish, French,
// Brazilian Portuguese, Russian). A side uses the lists of its transcription
// language (see `QuestionLanguage`); Chinese and Japanese are recognized by
// their script and are always on.

use serde::{Deserialize, Serialize};

/// A detected question from the transcript.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedQuestion {
    pub text: String,
    pub confidence: f64,
    pub timestamp_ms: u64,
    pub source: String,
}

/// Detects questions in transcript text using two layers:
/// - Layer 1: Regex patterns (question marks, interrogative words)
/// - Layer 2: Interview-specific contextual patterns
pub struct QuestionDetector;

/// The language whose word lists a line is checked against.
///
/// Applying every list at once would turn ordinary English into questions
/// ("It was fine" starts like German "Was ...", "Will see" like "Will ..."),
/// so a side uses the lists of the language it is transcribed in. On
/// Auto-detect that is the language the engine reports, when it reports one;
/// until then `Auto` uses the English lists plus only those entries of the
/// other languages that are not ordinary English words.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum QuestionLanguage {
    #[default]
    Auto,
    English,
    German,
    Spanish,
    French,
    Portuguese,
    Russian,
}

impl QuestionLanguage {
    /// The language of a transcription language code ("de-DE", "pt-BR", "ru",
    /// "auto"). A language without lists of its own (Italian, Korean...)
    /// keeps the English ones, which is what every language got before.
    pub fn from_code(code: &str) -> Self {
        let primary = code.trim().split(['-', '_']).next().unwrap_or("").to_lowercase();
        match primary.as_str() {
            "" | "auto" | "multi" => Self::Auto,
            "de" => Self::German,
            "es" => Self::Spanish,
            "fr" => Self::French,
            "pt" => Self::Portuguese,
            "ru" => Self::Russian,
            _ => Self::English,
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
    fn lists(self) -> Vec<Active> {
        let only = |lists: &'static WordLists| vec![Active { lists, distinct_only: false }];
        match self {
            Self::English => only(&ENGLISH),
            Self::German => only(&GERMAN),
            Self::Spanish => only(&SPANISH),
            Self::French => only(&FRENCH),
            Self::Portuguese => only(&PORTUGUESE),
            Self::Russian => only(&RUSSIAN),
            Self::Auto => {
                let mut lists = only(&ENGLISH);
                lists.extend(
                    [&GERMAN, &SPANISH, &FRENCH, &PORTUGUESE, &RUSSIAN]
                        .map(|lists| Active { lists, distinct_only: true }),
                );
                lists
            }
        }
    }
}

/// The word lists of one language. Every entry is lowercase, with a straight
/// apostrophe; a starter or a tag may be several words.
struct WordLists {
    /// Words (or opening phrases) that start a question without a question mark.
    starters: &'static [&'static str],
    /// Phrases that are interview prompts wherever they stand in the sentence.
    patterns: &'static [&'static str],
    /// Phrases where a question word means "any" or "no matter" ("was auch
    /// immer"); a sentence that has one is not recognized by its starter.
    not_questions: &'static [&'static str],
    /// A tag on its own ("Right?", "Oder?") asks nothing the AI could answer.
    tags: &'static [&'static str],
    /// Words that can come before a tag ("So, right?") or a question ("So how...").
    lead_ins: &'static [&'static str],
}

/// A list of words in use. `distinct_only` keeps just the entries that are
/// not ordinary English words (see `is_distinct`), for text of unknown language.
#[derive(Clone, Copy)]
struct Active {
    lists: &'static WordLists,
    distinct_only: bool,
}

impl Active {
    fn entries(self, list: fn(&WordLists) -> &'static [&'static str]) -> impl Iterator<Item = &'static str> {
        let distinct_only = self.distinct_only;
        list(self.lists).iter().copied().filter(move |entry| !distinct_only || is_distinct(entry))
    }
}

/// Words every English speaker knows. A starter or phrase of another language
/// that has one of them ("was", "will", "die", "so", "come", "pour") would turn
/// English sentences into questions, so it is used only when its language is
/// known.
const ENGLISH_WORDS: &[&str] = &[
    "a", "about", "all", "also", "am", "an", "and", "any", "are", "as", "at", "bad", "be", "been", "but", "by",
    "call", "came", "can", "cite", "come", "comment", "could", "dame", "day", "describe", "did", "die", "dime",
    "do", "does", "done", "even", "far", "fast", "for", "from", "get", "gift", "give", "go", "good", "had",
    "has", "hat", "have", "hay", "he", "hell", "her", "here", "him", "his", "how", "i", "if", "in", "into",
    "is", "it", "its", "just", "kind", "know", "like", "list", "look", "make", "many", "me", "men", "mist",
    "more", "most", "my", "no", "not", "now", "of", "on", "one", "only", "or", "other", "our", "out", "over",
    "pass", "pour", "rat", "said", "say", "see", "she", "should", "so", "some", "son", "than", "that", "the",
    "their", "them", "then", "there", "these", "they", "this", "time", "to", "too", "two", "under", "up", "us",
    "very", "want", "war", "was", "way", "we", "well", "were", "what", "when", "where", "which", "who", "why",
    "will", "with", "would", "yes", "you", "your",
];

/// Whether no word of `entry` is an ordinary English word.
fn is_distinct(entry: &str) -> bool {
    !entry
        .split(|c: char| !c.is_alphanumeric())
        .any(|word| ENGLISH_WORDS.contains(&word))
}

/// Interrogative words that commonly start questions.
const INTERROGATIVE_STARTERS: &[&str] = &[
    "what", "why", "how", "when", "where", "who", "which",
    "can", "could", "would", "should",
    "do", "does", "is", "are", "will", "have", "has",
    "tell",
];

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

/// A tag on its own ("Right?", "You know?") asks nothing the AI could answer.
const TAG_QUESTIONS: &[&str] = &[
    "right", "okay", "ok", "yeah", "yep", "yes", "no", "nope", "sure", "correct", "true", "really",
    "agreed", "alright", "all right", "huh", "hmm", "hm", "eh", "see", "you see", "you know",
    "isn't it", "sorry", "pardon", "hello", "cool", "good",
];

/// Words that can come before a tag ("So, right?").
const TAG_LEAD_INS: &[&str] = &[
    "and", "so", "but", "well", "oh", "um", "uh", "okay", "ok", "yeah", "yes", "no",
];

/// Interview-specific patterns that indicate a question or prompt.
const INTERVIEW_PATTERNS: &[&str] = &[
    "walk me through",
    "describe a time",
    "tell me about",
    "what would you do",
    "how do you handle",
    "give me an example",
    "explain how",
    "what's your experience with",
    "what is your experience with",
    "can you walk me through",
    "can you describe",
    "can you explain",
    "can you tell me",
    "talk about a time",
    "share an example",
    "how would you",
    "how have you",
    "what approach would you",
    "what's your approach to",
    "what is your approach to",
];

static ENGLISH: WordLists = WordLists {
    starters: INTERROGATIVE_STARTERS,
    patterns: INTERVIEW_PATTERNS,
    not_questions: &[],
    tags: TAG_QUESTIONS,
    lead_ins: TAG_LEAD_INS,
};

static GERMAN: WordLists = WordLists {
    starters: &[
        // Question words
        "was", "warum", "wieso", "weshalb", "wann", "wo", "woher", "wohin", "wer", "wen", "wem", "wessen",
        "wie", "wieviel", "wieviele", "welche", "welcher", "welches", "welchen", "welchem",
        "womit", "wofür", "worüber", "wozu", "woran", "worauf", "wodurch",
        // Verb first
        "kann", "kannst", "können", "könnt", "könnte", "könntest", "könnten", "könntet",
        "würde", "würdest", "würden", "würdet",
        "ist", "bist", "sind", "seid", "war", "waren", "wird", "werden", "wirst",
        "darf", "dürfen", "soll", "sollen", "sollte", "sollten", "müssen", "musst",
        "möchten", "möchtest", "willst", "wollen",
        "gibt es", "gab es", "gibt's",
        "haben sie", "hast du", "habt ihr", "haben wir", "hatten sie", "hattest du",
        "kennen sie", "kennst du", "wissen sie", "weißt du", "weisst du",
        // Requests
        "erzählen", "erzähl", "beschreiben", "beschreibe", "beschreib", "erklären", "erkläre", "erklär",
        "nennen", "nenne", "nenn", "zeigen", "zeige", "zeig",
        "sagen sie", "sag mir", "sag mal",
    ],
    patterns: &[
        "erzählen sie", "erzähl mir", "erzählen sie mir von", "berichten sie von", "schildern sie",
        "beschreiben sie", "beschreib mir", "erklären sie", "erkläre mir", "nennen sie ein beispiel",
        "geben sie ein beispiel", "gib mir ein beispiel", "haben sie erfahrung mit", "hast du erfahrung mit",
        "was würden sie", "was würdest du", "wie würden sie", "wie würdest du",
        "wie gehen sie mit", "wie gehst du mit", "wie gehen sie vor", "wie haben sie",
        "führen sie mich durch", "sprechen sie über", "sagen sie mir", "sagen sie mal",
        "was ist ihre erfahrung", "was ist deine erfahrung", "was ist ihr ansatz", "was ist dein ansatz",
        "erinnern sie sich an", "beschreiben sie eine situation",
    ],
    not_questions: &[
        "was auch immer", "wie auch immer", "wer auch immer", "wo auch immer", "wann auch immer",
        "egal was", "egal wie", "egal wer", "egal wo", "egal wann", "so was",
        "wie gesagt", "wie bereits", "wie immer", "wie folgt", "wie gewohnt", "wie besprochen",
        "wie schön", "wie toll", "wie schade",
    ],
    tags: &[
        "oder", "ne", "gell", "ja", "nein", "genau", "stimmt", "stimmt's", "richtig", "verstanden", "klar",
        "nicht wahr", "wirklich", "echt", "aha", "ach so", "ok", "okay",
    ],
    lead_ins: &["und", "also", "aber", "ja", "nein", "ok", "okay", "dann", "nun", "gut", "na", "ähm", "äh"],
};

static SPANISH: WordLists = WordLists {
    starters: &[
        // Question words (STT writes them with their accent)
        "qué", "cómo", "cuándo", "dónde", "adónde", "quién", "quiénes", "cuál", "cuáles",
        "cuánto", "cuánta", "cuántos", "cuántas", "por qué", "para qué",
        "de qué", "en qué", "a qué", "con qué", "de dónde", "a quién", "con quién", "de quién",
        "desde cuándo", "hasta cuándo", "por dónde",
        // Verb first
        "puedes", "pueden", "podrías", "podría", "podrían", "podemos", "puedo",
        "sabes", "conoces", "crees", "piensas", "quieres", "prefieres", "tienes",
        "tienes experiencia", "tiene experiencia", "tienen experiencia",
        "has trabajado", "has usado", "has tenido", "ha trabajado", "ha usado", "ha tenido",
        "hay algún", "hay alguna", "hay algo", "hay alguien",
        // Requests
        "cuéntame", "cuéntanos", "cuéntenme", "cuente", "háblame", "hábleme", "háblanos",
        "describe", "descríbeme", "descríbame", "describa", "explica", "explique", "explícame", "explíqueme",
        "dime", "dígame", "dinos", "menciona", "mencione", "comparte", "comparta", "muéstrame", "dame", "deme",
    ],
    patterns: &[
        "cuéntame sobre", "cuéntame acerca de", "cuéntame de", "cuéntanos sobre", "cuéntame una vez",
        "háblame de", "háblame sobre", "háblanos de", "hábleme de", "hábleme sobre",
        "descríbeme una", "descríbame una", "describa una situación", "describe una situación",
        "dame un ejemplo", "deme un ejemplo", "dime un ejemplo", "comparte un ejemplo", "comparta un ejemplo",
        "explícame cómo", "explíqueme cómo", "guíame a través", "guíame por",
        "cómo manejarías", "cómo manejas", "cómo resolverías", "cómo harías", "cómo abordarías",
        "qué harías", "qué haría", "cuál es tu experiencia", "cuál es su experiencia",
        "cuál es tu enfoque", "cuál es su enfoque", "tienes experiencia con", "tiene experiencia con",
        "puedes explicar", "puedes describir", "puedes contarme", "puedes decirme", "podrías explicar",
        "podrías describir", "podría explicar", "podría describir",
    ],
    not_questions: &[
        "lo que sea", "lo que quieras", "lo que quiera", "como sea", "cuando sea", "donde sea", "quien sea",
        "sea lo que sea", "da igual", "no importa", "qué bien", "qué bueno", "qué lástima", "qué pena",
        "qué genial",
    ],
    tags: &[
        "verdad", "cierto", "vale", "claro", "sí", "si", "no", "eh", "sabes", "entiendes", "entendido",
        "en serio", "de verdad", "exacto", "correcto", "no es así", "no es verdad", "ok", "okay", "bueno",
    ],
    lead_ins: &["y", "pero", "bueno", "entonces", "pues", "vale", "oye", "ok", "okay", "sí", "no", "eh", "bien", "ah"],
};

static FRENCH: WordLists = WordLists {
    starters: &[
        // Question words
        "qui", "que", "quoi", "quand", "où", "comment", "pourquoi", "combien",
        "quel", "quelle", "quels", "quelles", "lequel", "laquelle", "lesquels", "lesquelles",
        "est-ce", "qu'est-ce", "qu'est ce", "qu'avez-vous", "qu'as-tu", "qu'en pensez-vous",
        "à quoi", "de quoi", "en quoi", "avec qui", "à qui", "de qui", "depuis quand", "d'où", "jusqu'où",
        "par où", "dans quel", "dans quelle", "sur quel", "à quel", "pour qui",
        // Verb first (inverted)
        "peux-tu", "pouvez-vous", "pourriez-vous", "pourrais-tu", "pouvons-nous", "peut-on", "puis-je",
        "avez-vous", "as-tu", "êtes-vous", "es-tu", "sommes-nous", "est-il", "est-elle",
        "sais-tu", "savez-vous", "connaissez-vous", "connais-tu", "pensez-vous", "penses-tu",
        "croyez-vous", "voulez-vous", "veux-tu", "aimez-vous", "aimeriez-vous", "souhaitez-vous",
        "feriez-vous", "ferais-tu", "auriez-vous", "aurais-tu", "devons-nous", "doit-on", "faut-il",
        "y a-t-il", "existe-t-il", "a-t-on",
        // Requests
        "parlez-moi", "parle-moi", "dites-moi", "dis-moi", "décrivez", "décris", "expliquez", "explique-moi",
        "expliquez-moi", "racontez", "raconte-moi", "racontez-moi", "donnez-moi", "donne-moi", "présentez",
        "citez", "détaillez", "montrez-moi",
    ],
    patterns: &[
        "parlez-moi de", "parle-moi de", "racontez-moi", "raconte-moi", "décrivez-moi", "décris-moi",
        "donnez-moi un exemple", "donne-moi un exemple", "expliquez-moi comment", "explique-moi comment",
        "pouvez-vous m'expliquer", "pouvez-vous me parler", "pouvez-vous décrire", "pouvez-vous expliquer",
        "pouvez-vous me dire", "peux-tu m'expliquer", "peux-tu me parler",
        "que feriez-vous", "que ferais-tu", "comment géreriez-vous", "comment gérez-vous",
        "comment feriez-vous", "quelle est votre expérience", "quelle est ton expérience",
        "quelle est votre approche", "quelle est ton approche", "avez-vous de l'expérience",
        "as-tu de l'expérience", "avez-vous une expérience", "guidez-moi à travers",
        "décrivez une situation", "partagez un exemple", "citez un exemple", "parlez de",
    ],
    not_questions: &[
        "quoi que", "qui que", "où que", "quel que", "quelle que", "quels que", "quelles que",
        "n'importe quoi", "n'importe qui", "n'importe où", "n'importe quand", "n'importe comment",
        "peu importe", "qu'importe", "que ce soit",
    ],
    tags: &[
        "n'est-ce pas", "hein", "d'accord", "ok", "okay", "oui", "non", "vrai", "pas vrai", "bon", "bien",
        "exact", "exactement", "voilà", "vraiment", "sérieux", "sérieusement", "tu vois", "vous voyez",
        "tu sais", "vous savez", "ah bon",
    ],
    lead_ins: &["et", "mais", "alors", "bon", "ben", "donc", "eh", "euh", "oui", "non", "ok", "bien", "ah", "enfin"],
};

static PORTUGUESE: WordLists = WordLists {
    starters: &[
        // Question words
        "o que", "como", "quando", "onde", "aonde", "quem", "qual", "quais", "quanto", "quanta", "quantos",
        "quantas", "por que", "por quê", "para que", "pra que", "de que", "em que", "com que", "com quem",
        "para quem", "de quem", "desde quando", "até quando", "por onde", "de onde", "para onde", "pra onde",
        "em qual", "de qual", "com qual",
        // Verb first
        "poderia", "poderiam", "podemos", "posso", "consegue", "conseguem", "sabe", "conhece",
        "existe algum", "existe alguma", "há algum", "há alguma", "tem algum", "tem alguma", "tem como",
        "tem alguém", "será que", "você pode", "você poderia", "você já", "você tem", "você sabe",
        "você conhece", "você acha", "você consegue", "você faria", "você teria", "vocês podem",
        "vocês têm", "vocês já", "pode me", "pode explicar", "pode descrever", "pode falar", "pode contar",
        "pode dar", "pode repetir",
        // Requests
        "fale", "conte", "descreva", "explique", "compartilhe", "mostre", "diga",
        "me fale", "me conte", "me descreva", "me explique", "me diga", "me dê",
        "fale-me", "conte-me", "diga-me", "descreva-me", "explique-me",
    ],
    patterns: &[
        "fale sobre", "fale um pouco sobre", "fale-me sobre", "me fale sobre", "me fale de",
        "conte-me sobre", "me conte sobre", "conte uma situação", "descreva uma situação", "descreva uma vez",
        "descreva como", "dê um exemplo", "me dê um exemplo", "compartilhe um exemplo",
        "explique como", "me explique como", "como você lidaria", "como você lida", "como você resolveria",
        "como você faria", "como você abordaria", "o que você faria",
        "qual é a sua experiência", "qual a sua experiência", "qual é sua experiência",
        "qual é a sua abordagem", "qual a sua abordagem", "você tem experiência com", "tem experiência com",
        "pode me explicar", "pode me contar", "pode me descrever", "você pode explicar",
        "você poderia explicar",
    ],
    not_questions: &[
        "o que quer que", "o que for", "o que seja", "quem quer que", "onde quer que", "quando quer que",
        "como quer que", "tanto faz", "não importa", "seja o que for", "seja como for", "como eu disse",
        "como dissemos", "como sempre",
    ],
    tags: &[
        "né", "certo", "tá", "tá bom", "ok", "okay", "sim", "não", "verdade", "entendeu", "entendi", "sabe",
        "é", "ahn", "exato", "jura", "sério", "mesmo", "tá certo", "né não", "não é",
    ],
    lead_ins: &["e", "mas", "bom", "bem", "então", "ah", "olha", "aí", "ok", "sim", "não", "é", "né", "hum"],
};

static RUSSIAN: WordLists = WordLists {
    starters: &[
        // Question words
        "что", "почему", "зачем", "отчего", "когда", "где", "куда", "откуда", "кто", "кого", "кому", "кем",
        "чей", "чья", "чьё", "чьи", "чего", "чему", "чем", "как", "какой", "какая", "какое", "какие",
        "каких", "каким", "какого", "какому", "какую", "какими", "который", "которая", "которое", "которые",
        "которого", "которому", "которым", "которой", "которую", "сколько", "насколько", "разве", "неужели",
        "в чём", "в чем", "о чём", "о чем", "с чем", "для чего", "из-за чего", "в каком", "в какой",
        "на каком", "на какой", "с кем", "для кого", "о ком", "у кого", "на что", "за что", "во сколько",
        "с чего", "по какой причине", "до каких пор", "с каких пор",
        // Verb first
        "можешь", "можете", "можно ли", "могли бы", "мог бы", "не могли бы", "не мог бы", "могли ли",
        "есть ли", "был ли", "была ли", "были ли", "будет ли", "будут ли", "является ли",
        "знаете ли", "знаешь ли", "знаете", "знаешь", "умеете", "умеешь", "хотите", "хочешь",
        "считаете", "считаешь", "думаете", "думаешь",
        // Requests
        "подскажете", "подскажи", "скажете", "скажи", "скажите", "расскажите", "расскажи", "расскажете",
        "расскажешь", "опишите", "опиши", "объясните", "объясни", "приведите", "приведи", "поделитесь",
        "поделись", "покажите", "покажи", "назовите", "назови",
    ],
    patterns: &[
        "расскажите о", "расскажите мне о", "расскажи о", "расскажи мне о", "расскажите про", "расскажи про",
        "опишите ситуацию", "опишите случай", "опишите опыт", "приведите пример", "приведи пример",
        "поделитесь примером", "объясните как", "как бы вы", "как вы поступили бы", "как вы справились",
        "как вы справляетесь", "как вы решаете", "что бы вы сделали", "какой у вас опыт", "какой у тебя опыт",
        "есть ли у вас опыт", "у вас есть опыт", "у тебя есть опыт", "каков ваш подход", "каков твой подход",
        "какой ваш подход", "можете рассказать", "можешь рассказать", "можете объяснить", "можешь объяснить",
        "можете описать", "можете привести пример", "не могли бы вы", "покажите пример",
        "проведите меня через", "вспомните случай", "вспомните ситуацию",
    ],
    not_questions: &[
        "что угодно", "кто угодно", "где угодно", "когда угодно", "как угодно", "куда угодно",
        "что бы ни", "кто бы ни", "где бы ни", "когда бы ни", "как бы ни", "куда бы ни",
        "как всегда", "как обычно", "как правило", "как говорится", "как уже", "как я уже", "как мы уже",
        "как раз", "как бы", "что ж",
    ],
    tags: &[
        "да", "нет", "ага", "угу", "правда", "верно", "ясно", "понятно", "ладно", "хорошо", "окей", "ок",
        "так", "понимаете", "понимаешь", "видите", "видишь", "не так ли", "точно", "серьёзно", "серьезно",
        "в самом деле", "неужели", "хм", "эм", "ну",
    ],
    lead_ins: &[
        "и", "а", "но", "ну", "так", "тогда", "ладно", "хорошо", "окей", "ок", "итак", "да", "нет", "эм", "э",
        "ага", "значит",
    ],
};

impl Default for QuestionDetector {
    fn default() -> Self {
        Self::new()
    }
}

impl QuestionDetector {
    pub fn new() -> Self {
        Self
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
        let mut questions: Vec<DetectedQuestion> = Vec::new();
        let lists = language.lists();

        // Split text into sentences
        let sentences = split_sentences(text);

        for sentence in &sentences {
            let trimmed = sentence.trim();
            // Short questions such as "谁？" and "Why?" are valid, but
            // punctuation-only fragments are not.
            if !trimmed.chars().any(char::is_alphanumeric) || is_tag_question(trimmed, &lists) {
                continue;
            }

            let mut confidence: f64 = 0.0;

            // Layer 1: Check for question mark
            if trimmed.ends_with(['?', '？']) {
                confidence = 0.95;
            }

            // STT may omit question marks or use a full stop instead.
            if is_cjk_question(trimmed) {
                confidence = confidence.max(0.6);
            }

            let lower = normalized(trimmed);

            // Layer 1: Check for interrogative word starters
            if confidence < 0.5 {
                let words = words_of(&lower);
                if starts_with_starter(&words, &lists, false) && !has_non_question_phrase(&lower, &lists) {
                    // Interrogative word at start without question mark
                    confidence = confidence.max(0.6);
                }
            }

            // Layer 2: Check for interview-specific patterns
            if lists
                .iter()
                .any(|active| active.entries(|l| l.patterns).any(|pattern| contains_phrase(&lower, pattern)))
            {
                // Interview patterns are strong signals
                confidence = confidence.max(0.85);
            }

            // Only include if confidence is above threshold
            if confidence >= 0.5 {
                questions.push(DetectedQuestion {
                    text: trimmed.to_string(),
                    confidence,
                    timestamp_ms,
                    source: source.to_string(),
                });
            }
        }

        questions
    }
}

/// Whether `text`, a new line from the other party that may still be growing,
/// already reads as a question: the detector finds one, or a sentence starts
/// with a question word after a lead-in such as "so" or "and" ("So how did you
/// handle that"). Used only to decide that a newer question replaces an older
/// one; it does not change what `detect_questions_in` reports. It reads the
/// line with the same word lists as the detector.
pub fn looks_like_new_question(text: &str, language: QuestionLanguage) -> bool {
    if !QuestionDetector::new().detect_questions_in(text, 0, "", language).is_empty() {
        return true;
    }
    let lists = language.lists();
    split_sentences(text).iter().any(|sentence| {
        let lower = normalized(sentence);
        let words = words_of(&lower);
        let lead_ins = words.iter().take_while(|word| is_lead_in(word, &lists)).count();
        starts_with_starter(&words[lead_ins..], &lists, true) && !has_non_question_phrase(&lower, &lists)
    })
}

/// A sentence in lowercase, with the typographic apostrophe made straight
/// ("what\u{2019}s" and "qu\u{2019}est-ce" are what the lists spell).
fn normalized(sentence: &str) -> String {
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
                    ',' | '.' | '?' | '？' | '!' | '…' | ';' | ':' | '¿' | '¡' | '"' | '«' | '»' | '(' | ')' | '—' | '–'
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
fn has_non_question_phrase(lower: &str, lists: &[Active]) -> bool {
    lists
        .iter()
        .any(|active| active.entries(|l| l.not_questions).any(|phrase| contains_phrase(lower, phrase)))
}

/// Whether `words` open with a question starter of one of the lists. With
/// `stem`, a contraction counts as its word ("what's" as "what").
fn starts_with_starter(words: &[&str], lists: &[Active], stem: bool) -> bool {
    let Some(&first) = words.first() else {
        return false;
    };
    let stemmed = if stem { question_word_stem(first) } else { first };
    lists.iter().any(|active| {
        active.entries(|l| l.starters).any(|starter| {
            let mut parts = starter.split_whitespace();
            let head = parts.next().unwrap_or("");
            (first == head || stemmed == head)
                && parts.enumerate().all(|(i, part)| words.get(i + 1) == Some(&part))
        })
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
fn is_lead_in(word: &str, lists: &[Active]) -> bool {
    TAG_LEAD_INS.contains(&word)
        || lists
            .iter()
            .any(|active| active.entries(|l| l.lead_ins).any(|lead_in| lead_in == word))
}

/// Whether a sentence is only a tag, with or without words leading into it.
fn is_tag_question(sentence: &str, lists: &[Active]) -> bool {
    let lower = normalized(sentence);
    let words = words_of(&lower);
    let lead_ins = words
        .iter()
        .take(words.len().saturating_sub(1))
        .take_while(|word| is_lead_in(word, lists))
        .count();
    // Without the lead-ins first: "no es así" starts with a lead-in and is a tag all the same.
    [words[lead_ins..].join(" "), words.join(" ")].iter().any(|candidate| {
        TAG_QUESTIONS.contains(&candidate.as_str())
            || lists
                .iter()
                .any(|active| active.entries(|l| l.tags).any(|tag| tag == candidate))
    })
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
    use QuestionLanguage::{Auto, English, French, German, Portuguese, Russian, Spanish};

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
        for active in Auto.lists() {
            if !active.distinct_only {
                continue;
            }
            for list in [
                active.lists.starters,
                active.lists.patterns,
                active.lists.not_questions,
                active.lists.tags,
                active.lists.lead_ins,
            ] {
                for entry in list.iter().filter(|entry| is_distinct(entry)) {
                    for word in entry.split(|c: char| !c.is_alphanumeric()) {
                        assert!(!english.contains(&word), "{entry} has the English word {word}");
                    }
                }
            }
        }
        // The words the issue and the decision name are held back from the always-on set.
        for entry in ["was", "will", "die", "so", "come", "pour", "comment", "war", "hat", "so was"] {
            assert!(!is_distinct(entry), "{entry}");
        }
        for entry in ["warum", "können", "erzählen sie", "cómo", "pourquoi", "почему", "como"] {
            assert!(is_distinct(entry), "{entry}");
        }
    }

    #[test]
    fn every_list_entry_is_lowercase_and_straight() {
        for lists in [&ENGLISH, &GERMAN, &SPANISH, &FRENCH, &PORTUGUESE, &RUSSIAN] {
            for entry in lists
                .starters
                .iter()
                .chain(lists.patterns)
                .chain(lists.not_questions)
                .chain(lists.tags)
                .chain(lists.lead_ins)
            {
                assert_eq!(*entry, entry.to_lowercase(), "{entry}");
                assert!(!entry.contains('\u{2019}') && !entry.starts_with(' ') && !entry.ends_with(' '), "{entry}");
            }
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
