//! Temporary: the word lists as they were in question_detector.rs before they moved to the packs,
//! kept for one commit to prove the packs hold the same lists. Removed in the next commit.

/// The word lists of one language. Every entry is lowercase, with a straight
/// apostrophe; a starter or a tag may be several words.
pub struct WordLists {
    /// Words (or opening phrases) that start a question without a question mark.
    pub starters: &'static [&'static str],
    /// Phrases that are interview prompts wherever they stand in the sentence.
    pub patterns: &'static [&'static str],
    /// Phrases where a question word means "any" or "no matter" ("was auch
    /// immer"); a sentence that has one is not recognized by its starter.
    pub not_questions: &'static [&'static str],
    /// A tag on its own ("Right?", "Oder?") asks nothing the AI could answer.
    pub tags: &'static [&'static str],
    /// Words that can come before a tag ("So, right?") or a question ("So how...").
    pub lead_ins: &'static [&'static str],
}

/// Words every English speaker knows. A starter or phrase of another language
/// that has one of them ("was", "will", "die", "so", "come", "pour") would turn
/// English sentences into questions, so it is used only when its language is
/// known.
pub const ENGLISH_WORDS: &[&str] = &[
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
/// Interrogative words that commonly start questions.
pub const INTERROGATIVE_STARTERS: &[&str] = &[
    "what", "why", "how", "when", "where", "who", "which",
    "can", "could", "would", "should",
    "do", "does", "is", "are", "will", "have", "has",
    "tell",
];
/// A tag on its own ("Right?", "You know?") asks nothing the AI could answer.
pub const TAG_QUESTIONS: &[&str] = &[
    "right", "okay", "ok", "yeah", "yep", "yes", "no", "nope", "sure", "correct", "true", "really",
    "agreed", "alright", "all right", "huh", "hmm", "hm", "eh", "see", "you see", "you know",
    "isn't it", "sorry", "pardon", "hello", "cool", "good",
];

/// Words that can come before a tag ("So, right?").
pub const TAG_LEAD_INS: &[&str] = &[
    "and", "so", "but", "well", "oh", "um", "uh", "okay", "ok", "yeah", "yes", "no",
];

/// Interview-specific patterns that indicate a question or prompt.
pub const INTERVIEW_PATTERNS: &[&str] = &[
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
pub static ENGLISH: WordLists = WordLists {
    starters: INTERROGATIVE_STARTERS,
    patterns: INTERVIEW_PATTERNS,
    not_questions: &[],
    tags: TAG_QUESTIONS,
    lead_ins: TAG_LEAD_INS,
};

pub static GERMAN: WordLists = WordLists {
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

pub static SPANISH: WordLists = WordLists {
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

pub static FRENCH: WordLists = WordLists {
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

pub static PORTUGUESE: WordLists = WordLists {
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

pub static RUSSIAN: WordLists = WordLists {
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

#[test]
fn the_packs_hold_the_old_lists_unchanged() {
    let registry = crate::intelligence::question_packs::registry();
    let owned = |list: &[&str]| list.iter().map(|entry| entry.to_string()).collect::<Vec<String>>();
    for (code, old) in
        [("en", &ENGLISH), ("de", &GERMAN), ("es", &SPANISH), ("fr", &FRENCH), ("pt-BR", &PORTUGUESE), ("ru", &RUSSIAN)]
    {
        let new = &registry.pack(code).unwrap().lists;
        assert_eq!(new.starters, owned(old.starters), "{code} starters");
        assert_eq!(new.patterns, owned(old.patterns), "{code} patterns");
        assert_eq!(new.not_questions, owned(old.not_questions), "{code} not_questions");
        assert_eq!(new.tags, owned(old.tags), "{code} tags");
        assert_eq!(new.lead_ins, owned(old.lead_ins), "{code} lead_ins");
    }
    let english = registry.pack("en").unwrap();
    for word in ENGLISH_WORDS {
        assert!(english.common_words.iter().any(|w| w == word), "{word}");
    }
}
