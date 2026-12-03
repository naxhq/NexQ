# Translating NexQ

`src/i18n/termbase.json` is the one list of product words that must be translated the same way everywhere, plus the words that must never be translated and the style of each language. Read it before you translate, review or machine-translate any catalog in `src/i18n/locales/`. It covers German (de), Spanish (es), French (fr), Brazilian Portuguese (pt-BR), Simplified Chinese (zh-CN) and Japanese (ja).

## What is in the file

- `terms`: about 190 entries. Each has the English term (`en`), what it means in NexQ (`meaning`), its part of speech (`pos`), and `tr` with one wording per language. A value of `keep` means the English word stays. `note` explains a choice when it is not obvious.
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

In running text, put the label in quotation marks or reword. Do not turn a label into a sentence pronoun.

## Add or change a term

1. Add an entry to `terms` in `src/i18n/termbase.json` with a unique lower-case `id` (letters, digits, underscore), `en`, `pos`, `meaning` and all six translations. Use `keep` only when the English word stays.
2. If the term contains a product name or acronym, check it is in `doNotTranslate`; if it is new there, add it.
3. Run `npx vitest run src/i18n/termbase.test.ts`. It checks that the file parses, every entry has all six languages, placeholders survive, no dashes are used, and no do-not-translate term is written differently in a translation.
4. When you change a translation that is already in a catalog, search the catalogs for the old wording and update them in the same change.

## Open questions

These are the terms the first pass was least sure about. Native speakers should confirm them when they review the Preview languages.

- `brief` (the live brief): every language has a plausible word, but none is as short and clear as the English.
- `action_assist`, `action_say`, `action_followup`: short button names for AI actions. Their translations describe the action rather than copy the English.
- `effort`: the reasoning level of a model. zh-CN `推理强度` and ja `推論の強度` may read as too technical.
- `token`: the zh-CN entry keeps `Token`. A native term exists (词元) but is not yet common in apps.
- `meeting` in de (`Besprechung`, the Microsoft word, against `Meeting`), and `library` in zh-CN.
- `overlay`: de and fr keep the English word; es, pt-BR, zh-CN and ja translate it.
