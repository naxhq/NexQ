# Translating NexQ

`src/i18n/termbase.json` is the one list of product words that must be translated the same way everywhere, plus the words that must never be translated and the style of each language. Read it before you translate, review or machine-translate any catalog in `src/i18n/locales/`. It covers every language folder in `src/i18n/locales/` (today German (de), Spanish (es), French (fr), Brazilian Portuguese (pt-BR), Simplified Chinese (zh-CN), Japanese (ja) and Russian (ru)). To add a language, follow [contributing-translations.md](contributing-translations.md).

## What is in the file

- `terms`: about 200 entries. Each has the English term (`en`), what it means in NexQ (`meaning`), its part of speech (`pos`), and `tr` with one wording per language (one for every `language.json` folder). A value of `keep` means the English word stays. `note` explains a choice when it is not obvious.
- `doNotTranslate`: brands and models (NexQ, Deepgram, Parakeet, Whisper, OpenCode, Claude Desktop, Claude Code, Ollama and more), acronyms (ICS, MCP, API, CLI, WER and more), key names (Ctrl, Esc, Enter), and the rule for placeholders such as `{{count}}`.
- `style`: for each language, the register (formal or not), casing, punctuation, how to handle length, and gender. `_all` holds the rules every language shares.
- `decisions.youThem`: the label chosen for the two sides of a meeting, per language.

## How to use it

1. Look up every product term in the string you are translating. If the term is in `terms`, use that wording exactly, in the singular, plural and inflected forms of the language. Do not invent a synonym.
2. Leave anything in `doNotTranslate` as written, including capital letters. Copy `{{placeholders}}` and tags such as `<s>...</s>` unchanged.
3. Follow the language's `style` block for formality, casing and punctuation. Generic verbs (Save, Cancel, Settings, Download) follow Windows and Microsoft Terminology wording, and the entries already do.
4. Keep buttons short. If a translation is much longer than the English, pick a shorter synonym first.
5. No em dashes or en dashes. Use a comma, colon or full stop.
6. Hover help follows the same rules as the English: plain words, at most two sentences.
7. Speaker and loudspeakers are different words. A speaker is a voice in a meeting; loudspeakers are the output device (the Speakers card and "Speakers or headphones"). Check every "speaker" string against both entries.
8. You, Them and Room are labels, not pronouns. Where they fill a placeholder such as {{who}}, {{side}}, {{label}}, {{you}} or {{them}}, write label + colon + text, or quote the label. Never inflect it or make it the subject or object of a sentence (de „Ich“ stummschalten; es "Silenciar: {{who}}"). In running text use the other_side entry.
9. The built-in AI action names (Assist, Say, Short, F/U, Recap, Ask) translate with action_assist, action_say, action_shorten, action_followup, recap and action_ask. Never copy Short or F/U.
10. ru uses formal lower-case вы, sentence case, «ёлочки» quotes, and a no-break space before % and units (50 %). ja writes no space between Latin letters or digits and Japanese (APIキー, ICSフィード), uses full-width （） and writes ： and ？ full-width after Japanese text. zh-CN uses full-width （） and ：？ with no space before, and a space between Chinese and Latin. pt-BR has no space before % (50%).

If a machine translation tool or an AI model does the first pass, give it the `terms`, `doNotTranslate` and the `style` block for that language as part of the prompt, then review the result against them.

## You and Them

The two sides of an online meeting appear in the transcript, in stats and in error messages. A label has to work for one person or many, so it is never a gendered pronoun and never the formal `Sie` or `您`.

| Language | You | Them | Why |
| --- | --- | --- | --- |
| de | Ich | Andere | `Sie` clashes with the formal address and with `sie` (they). `Ich` is a clear label. `Andere` works for one or many; `Gegenüber` reads as one person. |
| es | Tú | Otros | Matches the informal address. Avoids gendered `ellos`. |
| fr | Vous | Autres | Matches the formal address, as Teams does. `Autres` stays neutral. |
| pt-BR | Você | Outros | Matches the address. Avoids gendered `eles`. |
| zh-CN | 你 | 对方 | 你 is the Windows and Microsoft form. 对方 means the other side and leaves number and gender open. |
| ja | 自分 | 相手 | Avoids あなた. 自分 is the self, 相手 is the other party. |
| ru | Вы | Другие | Matches the formal address (вы). Другие works for one or many. Avoids the pronoun Они and the single-person Собеседник. |

In running text, put the label in quotation marks or reword. Do not turn a label into a sentence pronoun.

## Add or change a term

1. Add an entry to `terms` in `src/i18n/termbase.json` with a unique lower-case `id` (letters, digits, underscore), `en`, `pos`, `meaning` and a translation for every language. Use `keep` only when the English word stays.
2. If the term contains a product name or acronym, check it is in `doNotTranslate`; if it is new there, add it.
3. Run `npx vitest run src/i18n/termbase.test.ts`. It checks that the file parses, every entry has every language, placeholders survive, no dashes are used, and no do-not-translate term is written differently in a translation.
4. When you change a translation that is already in a catalog, search the catalogs for the old wording and update them in the same change.

## Open questions

The owner approved the current wording. These are the points native speakers should still confirm when they review the Preview languages.

- `action_say` and `action_followup` in es, fr and pt-BR: the short button names describe the action rather than copy the English.
- `recap` length in es, fr and pt-BR (Recapitulación, Récapitulatif, Recapitulação): long for an overlay button.
- `brief`: es and fr use the loanword Briefing. Check whether a native word would read better.
- `split_recording` in ja (分割録音).
- `call_app` and `one_app`: the wording in every language, because they sit in the per-app audio picker.

### Russian (ru)

For the Russian speakers who review the Preview language:

- `meeting`: Встреча (as Google Meet) or Собрание (as Microsoft Teams)?
- `transcript`: Расшифровка, or Транскрипт?
- `settings`: Настройки (Teams, Chrome) or Параметры (Windows)?
- `speaker`: Спикер. The wizard stepper uses the short «Речь в текст», the page title the full «Преобразование речи в текст».
- `brief`: Бриф. `recap`: Обзор. `action_followup`: Уточнить.
- The "Listen to" segment label «Звук» (sound from this PC): short on purpose so the three segments fit, the hover help gives the full text.
- The overlay's scope chip «Как у действия» (Action default).
- A live meeting badge is «Идёт», not the term base «Выполняется».
- The language picker shows «Русский (предварительная версия)».
