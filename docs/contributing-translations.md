# Adding a language to NexQ

You can add a language, or finish one that is still in Preview, without touching any code. A language is one folder of JSON files. You do not need to translate everything before you send it: any text you have not translated yet shows in English, so a language can grow one screen at a time.

Short version:

```bash
npm install
npm run i18n:new it            # makes src/i18n/locales/it/ (use your own language code)
npm run i18n:status it         # what is left
npm run i18n:missing it common # the English of one catalog, ready to translate
```

Put your translations into `src/i18n/locales/it/<catalog>.json`, then run `npm run i18n:check` and `npm test`, and open a pull request.

## How a language is laid out

```
src/i18n/locales/
  en/                  English, the source text. Never edit it from a translation PR.
  de/
    language.json      name, English name, Preview flag, text direction
    common.json        one JSON file per area of the app (a "catalog")
    settings.json
    ...
```

- `language.json` is the only place a language is declared. The Language picker in Settings, the checks and the term base tests all read it. There is no other list a contributor has to edit (maintainers add a language to the release lists, see below).
- Every catalog has the same name and the same keys as the English one. Keys are never translated, only the values.
- A key you leave out shows the English text. An empty value (`""`) counts as "not translated" too.
- The files use the i18next JSON v4 layout: nested keys, `{{placeholders}}`, and plural keys that end in `_one`, `_other` and so on.

## Step by step

### 1. Pick the language code

Use a BCP 47 code: the language in lower case (`de`, `it`, `ko`), and a region only when the written language really differs (`pt-BR`, `zh-CN`, `zh-TW`). Check that `src/i18n/locales/<code>/` does not exist yet. If a language is already there and in Preview, you do not need `i18n:new`: skip to step 3.

### 2. Make the folder

```bash
npm run i18n:new <code>
```

NexQ looks up the language's own name and its English name for you. If it cannot, or you want other spelling, say so:

```bash
npm run i18n:new ko --name "한국어" --english "Korean"
npm run i18n:new ar --dir rtl          # a right-to-left language, see below
```

This creates `language.json` (with `"preview": true`), one catalog per English catalog, each containing just `{}`, and adds the language to the term base (step 5). It refuses a code that already exists.

The native name goes in `name` exactly as speakers write it, with their own capital letters. `englishName` is only for tools and docs.

### 3. See what there is to do

```bash
npm run i18n:status <code>
```

It shows the percent done and, per catalog, how many keys are missing. To get the work as JSON you can fill in:

```bash
npm run i18n:missing <code> <catalog>     # one catalog, for example: npm run i18n:missing ko settings
npm run i18n:missing <code>               # every catalog
```

The output has the same shape as the catalog file, with the English text as the values. Replace each value with your translation and paste it into `src/i18n/locales/<code>/<catalog>.json`. Keep the keys exactly as they are.

Start with the catalogs people see first: `common`, `launcher`, `overlay` and `settings`. Then `wizard`, `meeting` and the rest. `tray.json` (the tray menu) is small and always visible, so do it early too. Send a first pull request after one or two catalogs if you like. Smaller pull requests are easier to review.

### 4. Follow the rules of the text

- **Placeholders.** `{{count}}`, `{{name}}` and similar stay exactly as written, spelled the same. You may move them to where your grammar needs them. The check fails if a placeholder is missing, renamed or added.
- **Names that cannot change their ending.** In a language with cases or gender (Russian, German, Polish), a `{{name}}` that holds a product, provider or label name cannot be inflected. Reword so it stays in its base form: put it after a colon ("Источник: {{name}}"), put it in quotation marks, or use it as the subject. Do not guess an ending.
- **Tags.** Numbered tags such as `<0>text</0>` and HTML-like tags such as `<b>text</b>` mark a link or bold word. Translate the text between them, keep the tags.
- **Plurals.** A plural key comes as a family: `files_one`, `files_other`. Give the forms your language needs, not the forms English has. Japanese and Chinese need only `_other`. German, Italian and Spanish need `_one` and `_other` (and some also `_many`). Polish and Russian need `_one`, `_few`, `_many` and `_other`. Arabic needs all six. `npm run i18n:missing <code> <catalog>` lists the exact forms, and `npm run i18n:check` tells you if one is missing. The numbers are formatted for you, so write `{{count}}` and do not type a number. In some languages `_one` is not only for 1: Russian uses it for 1, 21, 31 and so on, so write `{{count}}` in it even when the English `_one` says "this line" or "one file" (a bare "this line" would be wrong for 21). Pick the form that agrees with the number, for example Russian "1 файл, 2 файла, 5 файлов, 1,5 файла".
- **Dates, numbers and lists** are formatted by the app in the language's own style. Never type them in a translation.
- **Length.** Buttons and labels have little room. If your wording is much longer than the English, pick a shorter word. Check the screens in step 7.
- **The language picker label.** `settings.json` has `general.language.preview`, the "(Preview)" word shown next to your language in the picker. Translate it, otherwise the picker shows your language with an English word.
- **Tone.** No em dashes or en dashes. Hover help (the small "i" icon tips) follows the English rules: plain words, at most two sentences.
- **Do not change the English.** If you find a mistake in the English text, fix it in a separate pull request.

### 5. Use the term base

`src/i18n/termbase.json` is the list of product words that are translated the same way on every screen (Meeting, Overlay, Vocabulary, You, Them, and so on), plus the words that must never be translated. Read [docs/translation.md](translation.md) first, then:

1. `npm run i18n:new` has already added your language to the term base. Every term's `tr.<code>` starts as the English word. Replace each one with the wording your language uses, term by term. Each term also has `"todo": ["<code>"]`, which marks it as not translated yet: when you have replaced a term, delete your code from its `todo` list (delete the list if it is empty). A value of `keep` means the English word is the right word on purpose. Brand names and acronyms in `doNotTranslate` must stay as written. `npm run i18n:status <code>` counts the terms still marked and the style notes still to write.
2. In `style.<code>`, fill in the five notes (register, casing, punctuation, length, sides). They are the rules a reviewer will hold the catalogs to, so be specific, for example whether you address the user formally.
3. In `decisions.youThem.<code>`, the label for your side and the other side must equal the `you` and `them` terms, joined with ` / `. Keep them short, and not a gendered pronoun. [docs/translation.md](translation.md#you-and-them) explains why.
4. Run `npx vitest run src/i18n/termbase.test.ts`. The term base tests read the list of languages from the `language.json` files, so they require every term, a style block and the You / Them decision for your language. If you add a language by hand instead of with `i18n:new`, add the column yourself: a `tr.<code>` for every term, `<code>` in `languages`, `style.<code>` and `decisions.youThem.<code>`.

Use the term base wording inside the catalogs too. If you translate a catalog before the terms, search it again afterwards.

### 6. Run the checks

```bash
npm run i18n:check             # catalogs against English, plus the code scan
node scripts/i18n-check.mjs --strict-literals   # the same, and also fails on English left in code (the release gate)
npx tsc --noEmit
npm test
```

What `npm run i18n:check` does for a language that is in Preview:

- Missing and empty keys are listed as a warning and do not fail the build. Your report line looks like `it: 120 not translated yet, shown in English`, and the first block shows a line such as `it     91.5% of English keys`.
- A wrong placeholder, a missing plural form, a key English does not have, or a bad `language.json` still fails the build. Fix those before you send the pull request.

When a language is finished (every key done and reviewed by a native speaker), a maintainer sets `"preview": false` in `language.json`, and from then on missing keys fail the build for it too.

**When you remove UI, remove its keys from every catalog.** `npm run i18n:check` (and `npm test`) also fails on an English key that no code uses any more: the check reads every string in `src/` (and, for `backend` and `tray`, in `src-tauri/src`), counts a key as used when a string is the key or `ns:key`, when a template such as ``t(`speakers.method.${m}`)`` or a concatenation such as `"audio.errors." + code` can build it, when a plural family's base is used, or when `t("key", { context })` reads `key_context`. The report lists each unused key as `ns:key`. Delete it from the English file and from the same file of every language (`de`, `es`, `fr`, `ja`, `pt-BR`, `ru`, `zh-CN`, and any other), then run the check again. If a key really is used but built from data at run time, so the scan cannot see it, add it to `unusedKeys` in `scripts/i18n-allowlist.json` as `{ "key": "ns:key" }` (or `"ns:branch.*"` for a whole branch) with a `reason` that says where it is built.

### 7. Try it in the app

- **Without a build.** Run `npm run dev` and open `http://localhost:5173/index.html?stub=1&lang=<code>` in a browser. It shows the real screens with stand-in data, in your language. Add `&lang=en-XA` for the pseudo-language: English with accents and 40 percent extra length. Text that stays plain in `en-XA` was never moved into a catalog (report it), and boxes that clip text in `en-XA` will clip in German and Finnish too.
- **In the app.** Run `npx tauri dev`, open **Settings > General > Language** and pick your language. It changes at once, with no restart, and a running meeting or download is not touched. Languages in Preview show as "Name (Preview)".
- Look at the busy places: Settings, the launcher's meeting list, the overlay while a meeting runs, and any button with a long label.

### 8. Open the pull request

Use the checklist at the end of this page. Say in the description whether you are a native speaker and whether someone else read your work. If you used a machine translation tool or an AI model for a first pass, say so, and give it the term base as part of its prompt (docs/translation.md explains how).

## The tray menu and file dialogs

The tray icon's menu, its tooltip and the titles of the file pickers (and of the window that offers a detected meeting) are drawn by the operating system side of the app, not the window. Their text is in `src/i18n/locales/<code>/tray.json`, one of the catalogs `i18n:new` makes, and is translated like the others (it has `{{elapsed}}` and `{{text}}` placeholders). When the app is built, every `tray.json` and `language.json` is read into the Rust code, so a new language needs no Rust change. A message you leave out shows in English. It is picked up the next time you run `npx tauri dev`.

## Messages from the backend

Error and status messages the Rust side sends to the windows (a meeting that cannot start, a microphone that disconnected, a calendar link that does not work) are translated too. The backend sends a code, such as `library.parserStopped`, its values and an English fallback; the window looks the code up in `src/i18n/locales/<code>/backend.json` (the `backend` catalog), fills the `{{placeholders}}` and shows the result in the language of the window. `i18n:new` creates the file with the other catalogs and `npm run i18n:status <code>` counts it. A message you leave out shows the English fallback. Translate them like any other catalog: keep every `{{placeholder}}`, name the screens as the app does (Audio & Devices and so on), and keep each message one or two plain sentences. Keys that end in `_one`, `_few`, `_many` or `_other` are plural forms of one message. For maintainers: a new message is a new key in `en/backend.json` and, in Rust, `UserError::new("group.key")` (see `src-tauri/src/user_error.rs`, which also lists the older English sentences it maps to codes); a test checks that every code used in Rust is in the English catalog, and another that every code of the catalog is used somewhere (remove a text nobody asks for). A message can hold another message (`UserError::with_error("reason", &other)` and `with_errors` for a list, shown one after the other with `; `): the window translates the inner one too, so write the outer sentence so a whole translated sentence fits where `{{reason}}` or `{{list}}` stands. Where a message points at a button, `UserError::place` gives the name the screen itself shows in the user's language.

## For maintainers: shipping a language complete

A language you drop in is allowed to be partial while it is in Preview. To make a release require it to be 100 percent, add its code to two lists, which a contributor's pull request does not need to touch:

- `REQUIRED_LANGUAGES` in `scripts/i18n-status.mjs` (a release stops while a listed language lacks a key).
- `SHIPPED_COMPLETE` in the tests of `src-tauri/src/tray/catalog.rs` (the tray menu and dialog text must be complete for it).

Optional: add the language to the per-language rows of `src/lib/displayNames.test.tsx`, and write a back-check note in `docs/translation-checks/<code>.md` (a sample of strings translated back into English by someone who has not seen the original, as the existing notes there do).

## What stays in English

- Brand and product names, acronyms and key names: the `doNotTranslate` lists in the term base (NexQ, Deepgram, Whisper, Claude, Windows, MCP, ICS, Ctrl, Esc and the rest).
- License, privacy and legal text. Show it in English on purpose, so nobody reads a translation that is not legally checked.
- Text sent to an AI model (the prompts), and text that goes into an exported file or that the app compares against. These are not in the catalogs.
- Names the services choose themselves, such as model names and provider names.

## Right-to-left languages

If you add `--dir rtl` (or set `"dir": "rtl"` in `language.json`), NexQ sets the text direction of the window to right to left, and the text of a translation reads the right way. The layout is not mirrored yet: panels, icons and arrows keep their left-to-right places, and some screens will look wrong. Full right-to-left support is its own piece of work, so open an issue first if you want to take it on. Translating a right-to-left language into the catalogs is still welcome in the meantime.

## Translation tools

The catalogs are plain JSON in the i18next v4 layout, so tools such as Weblate and Crowdin can read and write them. There is no hosted translation project yet. For now, translate in your editor and send a pull request. If you would like a hosted project for your language, open an issue and say so.

## Pull request checklist

- [ ] `src/i18n/locales/<code>/language.json` has the language's own name in `name`, and `"preview": true`.
- [ ] Every translated value keeps the placeholders, tags and plural forms of the English one (`npm run i18n:check` has no problems).
- [ ] Product words follow the term base, and `tr.<code>`, `style.<code>` and `decisions.youThem.<code>` are filled in (`npx vitest run src/i18n/termbase.test.ts` passes).
- [ ] Brands, acronyms and legal text are unchanged.
- [ ] No em dashes or en dashes, and hover help is at most two sentences.
- [ ] I opened the screens in my language, and nothing important is cut off.
- [ ] `npx tsc --noEmit` and `npm test` pass.
- [ ] I did not change the English catalogs, or the pull request says why.
- [ ] The description says who reviewed the translation, and whether a machine translation tool was used.
