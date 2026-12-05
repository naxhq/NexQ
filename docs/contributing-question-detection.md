# Adding a language to question detection

NexQ finds questions in a live transcript. A question with a question mark is easy. A question without one ("Warum haben Sie sich beworben", "Cuéntame sobre tu último proyecto") is found by reading the words it starts with and the interview prompts it contains. Those words are different in every language, so each language has a **pack**: two plain text files that you can write without touching any Rust code.

```
src-tauri/resources/question-packs/
  de.toml            the word lists of German
  de.cases.tsv       real sentences that say what German must find and must leave alone
  _template.toml     copy this to start a language
  _template.cases.tsv
```

Short version:

1. Copy `_template.toml` to `<code>.toml` and `_template.cases.tsv` to `<code>.cases.tsv`. The code is the transcription language code of the app, such as `it`, `nl` or `pt-BR`. One pack reads all regional variants of its language (`pt-BR` also reads `pt-PT`).
2. Fill in the lists and write the cases.
3. Run the tests from the `src-tauri` folder and read the numbers they print:

   ```bash
   cargo test --lib question_packs -- --nocapture
   ```

4. Open a pull request. The build embeds every pack it finds, so nothing else needs to change.

## What goes in the pack file

| Field | What it holds |
| --- | --- |
| `code`, `name` | The language code (the same as the file name) and its English name. |
| `status` | `"preview"` until native speakers have checked the lists and the cases, then `"stable"`. |
| `starters` | Words or opening phrases that start a question without a question mark: question words ("why"), verbs that open a question ("can you"), requests ("tell me", "describe"). Only the start of a sentence counts. |
| `patterns` | Interview prompts ("walk me through", "describe a time"). They count anywhere in a sentence, so keep them specific. |
| `not_questions` | Phrases where a question word means "any" or "no matter" ("whatever", "as I said"). A sentence with one is not read by its starter. |
| `tags` | A tag on its own asks nothing the AI could answer ("Right?", "You know?"). |
| `lead_ins` | Words that can come before a tag or a question ("So, right?", "So how..."). |
| `common_words` | The 150 to 200 most frequent words of the language, one word each. See "Auto-detect" below. |

Every entry is written the way a speech engine writes the language: lowercase, with accents and letters such as ß, with a straight apostrophe (`'`) and never the typographic one. Write `qu'est-ce`, not `qu’est-ce`. An accent is one character (é), not a letter plus a combining mark. The tests refuse entries that are not written this way, that appear twice in a list, or that are both a starter and a not-question.

## What goes in the cases file

One line per case: `q` or `n`, a tab, and the sentence.

```
q	Warum haben Sie sich bei uns beworben
n	Wie gesagt, das dauert
```

- `q` is a question the detector should find. `n` is a sentence it should leave alone: statements, a bare tag, "whatever" phrases, and sentences in another language such as English ("It was fine").
- Write at least 30 of each, in the words people really say in an interview or a meeting. Most `q` lines should have no question mark, because that is what the word lists are for.
- Keep the cases the pack gets wrong. Add `<tab>known-miss` to the end of such a line. The mark is a ratchet: a case that is wrong and not marked fails the test, and a case that is marked but now right fails too, so the marks always say what is true today.
- The test also needs the pack to reach at least 0.80 precision and 0.85 recall on its cases. It prints the numbers for every language, so you can see where your pack stands.

## Auto-detect and `common_words`

When a side is set to Auto-detect and the speech engine has not said which language it hears yet, NexQ does not know which pack to use. It reads English in full plus those entries of the other packs that no other language uses as everyday words. Otherwise "It was fine" would be read as the German question "Was ..." and "Come in" as a French one.

This set is worked out automatically from the `common_words` of all packs:

- An entry stays out of Auto when one of its words is a common English word, because English is always read.
- A `not_questions` phrase or a tag is always read otherwise: it can only hide a match, never make one.
- Any other entry stays out when every word of it is a common word of another pack, unless it is a starter or a pattern of that pack too (a question word two languages share is a question word in both), or your pack keeps it with the optional `auto_keep` list. Use `auto_keep` for the core question words of your language that another language says as a statement, such as Portuguese "como" (Spanish asks with "cómo"), and for nothing else.

So the `common_words` of your pack matter for the other languages too. Write them as a frequency list says, not as your entries need them, and do not leave a frequent word out to keep an entry in Auto.

The tests print what Auto does with the cases of every pack and refuse a change that finds fewer questions or raises more false alarms than before. A new pack can only take entries out of what the other packs add to Auto. It never changes how a language that is picked for a side reads its own pack. The tests check both. The test output lists the entries a pack has in common with another pack and the entries it leaves out of Auto, so you can see what Auto gains and loses.

One thing is shared on purpose: the English `tags` and `lead_ins` are read in every language ("ok", "right", "so", "well"), as they were before packs existed.

## Checks the tests run

- The file parses, has every field, and has no unknown field. The code is the file name and is one of the transcription languages of the app, and no other pack reads the same language.
- Every entry is written as above, with no duplicates.
- `common_words` has 100 to 300 single words. `auto_keep` lists only starters and patterns of the pack, without an English word.
- The cases file has the right format and meets the numbers above.
- Adding a pack does not change any other pack or Auto except by leaving entries out.
