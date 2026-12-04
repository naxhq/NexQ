# ru back-check

Method: 40 strings sampled evenly across all 32 namespaces (sorted keys, strings of at least 25 characters with a space, plural forms _few and _many left out). The Russian was read and back-translated into English, then compared with the English source.

Score: 40 of 40 kept the meaning after the fixes below (100%). Three of them (rows 11, 26 and 36) only kept it after a rewrite. Target is 95% or more.

Fixes made after the back-check:
- row 11 (help:keyterm.body): First draft: "a word the user asks speech recognition to take into account", an awkward construction. Rewritten as "a word the speech engine must recognise ... so it writes it correctly".
- row 26 (settings-stt:groq.model.cost): First draft read "{{speed}} of real time" (ot realnogo vremeni, wrong preposition for a speed like 216x). Now "{{speed}} real time" in the genitive.
- row 36 (wizard:llm.agent.pickTiers): First draft "not ready" was a bare adjective that did not say what was not ready. Now "setup is not finished".

Rows where the wording drifted but the meaning held:
- row 3 (audio:callout.body): English "Speakers" (the card name) stays "Спикеры", the termbase word for a voice.
- row 6 (chat:instructions.length): "are not kept" came back as "are not saved": same meaning.
- row 24 (settings-sources:guide.tools.slow.body): "pill" came back as "button": the Russian UI word for the control, kept on purpose.
- row 31 (settings:retention.audio.help): The English {{trash}} name is quoted by the sentence as "system trash ({{trash}})" because a placeholder cannot take a case ending.

| # | Key | English | ru | Back-translation | Kept |
|---|---|---|---|---|---|
| 1 | app:config.aiSettingNotApplied | Couldn't apply the AI setting: {{error}} | Не удалось применить настройку ИИ: {{error}} | Could not apply the AI setting: {{error}} | yes |
| 2 | app:rag.pullFailed | Failed to pull model: {{error}} | Не удалось загрузить модель: {{error}} | Could not download the model: {{error}} | yes |
| 3 | audio:callout.body | In online meetings, You is your microphone and Them is the sound from this PC (or one app). In in-person meetings, one microphone hears the room, and Speakers can name the voices. | В онлайн-встречах «Вы» означает ваш микрофон, а «Другие» звук с этого ПК (или из одного приложения). В очных встречах один микрофон слышит комнату, а «Спикеры» могут назвать голоса. | In online meetings, "You" means your microphone and "Others" the sound from this PC (or from one app). In in-person meetings one microphone hears the room, and "Speakers" can name the voices. | yes |
| 4 | audio:provider.none | No providers ready: configure in the STT Providers tab | Нет готовых поставщиков: настройте их на вкладке «Поставщики STT» | No ready providers: set them up in the "STT Providers" tab | yes |
| 5 | calllog:prompt.budget.sessionPromptNote | (sent once when the session started) | (отправлен один раз при запуске сеанса) | (sent once when the session started) | yes |
| 6 | chat:instructions.length | {{length}} of {{cap}} characters. Plain text only: links, images and HTML are not kept. | {{length}} из {{cap}} символов. Только обычный текст: ссылки, изображения и HTML не сохраняются. | {{length}} of {{cap}} characters. Plain text only: links, images and HTML are not saved. | yes |
| 7 | chat:transcript.condensedNote | The model reads a summary of them. Nothing was deleted. | Модель читает их краткое содержание. Ничего не удалено. | The model reads their short summary. Nothing was removed. | yes |
| 8 | common:retention.keepTooltip | Never removed by automatic cleanup | Автоматическая очистка никогда не удаляет | Automatic cleanup never deletes | yes |
| 9 | context:context.test.retrieved_one | {{count}} chunk retrieved | Получен {{count}} фрагмент | {{count}} fragment received | yes |
| 10 | context:voiceprint.context.nothingYetDot | Nothing in the context yet. | В контексте пока ничего нет. | There is nothing in the context yet. | yes |
| 11 | help:keyterm.body | A word or name you ask the speech engine to listen for, such as a product or a colleague's name. It helps the engine spell it right. | Слово или имя, которое движок распознавания речи должен узнать, например название продукта или имя коллеги. Так он запишет его правильно. | A word or name that you ask speech recognition to take into account, for example a product name or a colleague's name. This helps the engine write it correctly. | yes |
| 12 | launcher:import.dialog.description | A recording from your phone or another app becomes a past meeting, with a transcript, a summary and the audio. | Запись с телефона или из другого приложения станет прошедшей встречей с расшифровкой, сводкой и аудио. | A recording from a phone or another app will become a past meeting with a transcript, a summary and audio. | yes |
| 13 | liveNotes:clipboard.failed | Could not copy. Select the text and copy it instead. | Не удалось скопировать. Выделите текст и скопируйте его вручную. | Could not copy. Select the text and copy it manually. | yes |
| 14 | meeting:ask.hint | Enter to send · Shift+Enter for a new line | Enter, чтобы отправить · Shift+Enter для новой строки | Enter to send · Shift+Enter for a new line | yes |
| 15 | meetingTranscript:compare.onlyInThisRemoved | Only in this version, removed: | Только в этой версии, удалено: | Only in this version, removed: | yes |
| 16 | models:agentChip.apiBilled | This {{name}} login bills an API account, not your subscription. | Этот вход в {{name}} оплачивается через аккаунт API, а не вашу подписку. | This sign-in to {{name}} is billed through an API account, not your subscription. | yes |
| 17 | models:toolbar.downloadedOnlyHelp | Hides models that are not on your PC yet. | Скрывает модели, которых ещё нет на вашем ПК. | Hides models that are not on your PC yet. | yes |
| 18 | overlay:header.help.settings | Opens Settings. Your meeting keeps running and you come back to it afterwards. | Открывает настройки. Встреча продолжается, и потом вы к ней вернётесь. | Opens the settings. The meeting continues, and you will come back to it later. | yes |
| 19 | overlay:sideLanguage.summaryNotice | {{name}}: {{language}}. {{text}} | {{name}}: {{language}}. {{text}} | {{name}}: {{language}}. {{text}} | yes |
| 20 | settings-ai:actions.sources.transcript.help | Adds the recent conversation to this action's prompt. Turn it off for an action that should not see the meeting. | Добавляет недавний разговор в промпт этого действия. Выключите для действия, которое не должно видеть встречу. | Adds the recent conversation to this action's prompt. Turn it off for an action that must not see the meeting. | yes |
| 21 | settings-cli:models.effortNone | This model doesn't take an effort level. | Эта модель не принимает уровень усилий. | This model does not accept an effort level. | yes |
| 22 | settings-context:presets.accurate.description | More results, finer chunks, better coverage | Больше результатов, более мелкие фрагменты, лучший охват | More results, smaller fragments, better coverage | yes |
| 23 | settings-llm:providers.description | Pick a provider to see its details. Click "Use" to make it the one NexQ answers with. | Выберите поставщика, чтобы увидеть подробности. Нажмите «Использовать», чтобы NexQ отвечал через него. | Choose a provider to see the details. Click "Use" so NexQ answers through it. | yes |
| 24 | settings-sources:guide.tools.slow.body | Starting a server and calling a tool takes a moment. That is why the Tools pill in a meeting decides, for each answer you ask for, whether it may use your tools. The pill stays as you left it. | Запуск сервера и вызов инструмента занимают время. Поэтому кнопка «Инструменты» на встрече решает для каждого запрошенного ответа, можно ли использовать ваши инструменты. Кнопка остаётся в том положении, в каком вы её оставили. | Starting a server and calling a tool takes time. That is why the "Tools" button in a meeting decides, for each requested answer, whether your tools may be used. The button stays in the position you left it in. | yes |
| 25 | settings-stt:apiKey.status.testEndpoint | Click Save & Test to check the endpoint | Нажмите «Сохранить и проверить», чтобы проверить конечную точку | Click "Save and test" to check the endpoint | yes |
| 26 | settings-stt:groq.model.cost | {{description}} · ${{cost}}/hr · {{speed}} real-time | {{description}} · ${{cost}}/ч · {{speed}} реального времени | {{description}} · ${{cost}}/h · {{speed}} of real time | yes |
| 27 | settings-stt:provider.windows_native.help | Uses Windows speech recognition, for your microphone only. Free and no key, but the audio goes online. | Использует распознавание речи Windows только для вашего микрофона. Бесплатно и без ключа, но звук уходит в сеть. | Uses Windows speech recognition for your microphone only. Free and without a key, but the audio goes over the network. | yes |
| 28 | settings-translation:status.connectedLanguages | Connected, {{languages}} languages ({{ms}}ms) | Подключено, языков: {{languages}} ({{ms}} мс) | Connected, languages: {{languages}} ({{ms}} ms) | yes |
| 29 | settings:general.language.description | The language of NexQ's own screens. English is the default. | Язык экранов самого NexQ. По умолчанию английский. | The language of NexQ's own screens. The default is English. | yes |
| 30 | settings:liveNotes.colors.help | Highlights names of people and places in color so they are easy to spot in the notes. | Подсвечивает цветом имена людей и названия мест, чтобы их было легко найти в заметках. | Highlights the names of people and places in color so they are easy to find in the notes. | yes |
| 31 | settings:retention.audio.help | How long the audio of a meeting stays on this PC. Older recordings go to the {{trash}}, so you can still get one back. | Как долго звук встречи остаётся на этом ПК. Старые записи перемещаются в системную корзину ({{trash}}), так что их ещё можно вернуть. | How long the meeting audio stays on this PC. Old recordings are moved to the system trash ({{trash}}), so they can still be returned. | yes |
| 32 | settings:thinking.json.description | A JSON object merged into each request after NexQ's own fields. | Объект JSON, который добавляется в каждый запрос после собственных полей NexQ. | A JSON object that is added to every request after NexQ's own fields. | yes |
| 33 | stats:when.cell | {{where}}: {{meetings}}, {{time}} | {{where}}: {{meetings}}, {{time}} | {{where}}: {{meetings}}, {{time}} | yes |
| 34 | talkingPoints:store.noteVanished | That note was deleted in another window. | Эта заметка была удалена в другом окне. | This note was deleted in another window. | yes |
| 35 | vocabulary:preview.confirmHelp | Adds the terms listed above to this list. | Добавляет термины из списка выше в этот список. | Adds the terms from the list above to this list. | yes |
| 36 | wizard:llm.agent.pickTiers | Signed in, but not ready: pick a model for each tier. NexQ never picks one for you. | Вход выполнен, но настройка не завершена: выберите модель для каждого уровня. NexQ никогда не выбирает за вас. | Signed in, but not ready: choose a model for each level. NexQ never chooses for you. | yes |
| 37 | wizard:stt.local.status.ready | Downloaded and ready. Works offline. | Скачано и готово. Работает офлайн. | Downloaded and ready. Works offline. | yes |
| 38 | workspace:dbProblem.emptyBody | NexQ will make a new, empty one. The damaged file, {{fileName}}, is not deleted: it is kept aside under its name, in the same folder, so it can still be recovered. | NexQ создаст новую пустую базу. Повреждённый файл {{fileName}} не удаляется: он сохраняется отдельно под своим именем в той же папке, поэтому его ещё можно восстановить. | NexQ will create a new empty database. The damaged file {{fileName}} is not deleted: it is saved separately under its own name in the same folder, so it can still be restored. | yes |
| 39 | workspace:header.switch | {{name}}, switch workspace ({{shortcut}}) | {{name}}, сменить рабочую область ({{shortcut}}) | {{name}}, switch workspace ({{shortcut}}) | yes |
| 40 | workspace:openFile.refused | This file can't be shown: {{error}} | Этот файл нельзя показать: {{error}} | This file cannot be shown: {{error}} | yes |


## Full model review (3.4.0)

Date: 2026-12-04. This is a model review, not a native review: no native speaker was involved. Every key of the Russian catalogs (6804 keys, 31 catalogs) was read against its English text by an Opus-class reviewer, in six slices of about 1,100 keys each, with the termbase (style, terms, Settings tab labels) next to it. The reviewers checked meaning, termbase and label use, register, plurals, placeholders, untranslated text, punctuation, and the length of tight labels. A reviewer could only change a string that was wrong, unnatural or against the termbase; shared wording and termbase disagreements were collected as doubts and decided centrally.

Result of the review slices: 6804 keys reviewed, 184 keys changed (2.7%). By category: meaning 22, term 35, plural 4, grammar 35, register 2, punctuation 14, length 3, wording 69.

Central consistency pass (a script over the whole language, then a hand check):
- No-break space between a number and its unit (с, мин, %): 12 strings.
- `Выбрать всё` became the Windows wording `Выделить всё` (2 strings).

Automatic checks after the changes: `node scripts/i18n-check.mjs --strict-literals` reports 0 errors and 100% of the English keys; the Settings tab labels named in running text were checked against `settings:nav.tabs` for every language (no wrong label left; the remaining hits are the same words used as ordinary nouns).

### Ten before and after examples

| # | Key | Category | English | Before | After |
|---|-----|----------|---------|--------|-------|
| 1 | `backend:sources.folderIsPrivate` | meaning | This folder holds NexQ's private files, so it can't be a notes folder. | В этой папке хранятся личные файлы NexQ, поэтому её нельзя использовать как папку с заметками. | В этой папке хранятся служебные файлы NexQ, поэтому её нельзя использовать как папку с заметками. |
| 2 | `app:postMeetingNotice.both.live` | term | Auto-Summary and AI titles now run during and after each meeting with {{provider}}. | Автосводка и названия от ИИ теперь создаются во время и после каждой встречи с помощью {{provider}}. | Автосводка и заголовки от ИИ теперь создаются во время и после каждой встречи с помощью {{provider}}. |
| 3 | `meetingTranscript:row.restoreTarget_one` | plural | this line | эту {{count}} строку | {{count}} строку |
| 4 | `common:retention.keepTooltip` | grammar | Never removed by automatic cleanup | Автоматическая очистка никогда не удаляет | Не удаляется при автоматической очистке |
| 5 | `backend:workspace.nameRequired` | wording | Give the workspace a name. | Дайте рабочей области имя. | Укажите имя рабочей области. |
| 6 | `context:memory.suggestion.couldntSaveNamed` | punctuation | Couldn't save {{title}}: {{error}} | Не удалось сохранить {{title}}: {{error}} | Не удалось сохранить «{{title}}»: {{error}} |
| 7 | `app:reservedShortcuts.switchView` | register | Switch between overlay and dashboard | Переключение между оверлеем и панелью | Переключиться между оверлеем и панелью |
| 8 | `models:toolbar.use` | length | Use | Применение | Режим |
| 9 | `settings-stt:provider.whisper_cpp.help` | meaning | OpenAI's Whisper models running on this PC. Accurate, but the bigger models can lag behind a live meeting on most PCs. | Модели Whisper от OpenAI, работающие на этом ПК. Точные, но крупные модели на большинстве ПК могут отставать от живой встречи. | Модели Whisper от OpenAI, работающие на этом ПК. Точные, но крупные модели на большинстве ПК могут отставать от встречи в реальном времени. |
| 10 | `settings-context:connection.pull.button` | term | Pull Model | Загрузить модель | Скачать модель |

### What a native speaker should look at first

- `app:hotkeys.editing.selectAll`: «Выбрать всё» (also common.json selectAll). Windows/Microsoft term for Select all is «Выделить все» / «Выделить всё». Suggest changing both centrally.
- Ollama gender is mixed: app/settings-context use feminine («Ollama недоступна», «не подключена»), backend uses masculine («Ollama не вернул», «отказался», «не смог скачать»). Pick one centrally (or rephrase neutrally, e.g. «Ollama: эмбеддинг не получен»).
- `app:scenarios.builtin.oral_exam.name`: «Тренировка устного экзамена» is a calque (also settings.json). More natural: «Подготовка к устному экзамену». Shared with settings, so not changed.
- `chat:start.promised`: {{name}} (a person's name) after «перед» needs the instrumental case and cannot inflect (перед Анна). Suggest «Какие у меня обязательства перед участником «{{name}}»?» or a colon form; a gendered «обещал» must be avoided.
- `chat:start.lastAsked`: Same issue: «от {{name}}» needs genitive. Tolerable for foreign names, wrong for Russian ones. Possible: «Какой последний запрос был от участника «{{name}}»?»
- `context:memory.section.autoFailed / suggestionCountFrom_*`: {{meeting}} is a meeting title (fallback memory.provenance.theMeeting = «встреча») placed where an inflected noun is needed (после {{meeting}}, из {{meeting}}). Suggest «после встречи «{{meeting}}»» / «по встрече «{{meeting}}»» for all plural forms and a fallback like «без названия».
- `launcher:prompt.nameLabel`: «Имя встречи» follows termbase name=Имя, but meetings have a «название» in Russian (Название встречи). Owner should decide whether name=Имя applies to meetings/workspaces.
- `liveNotes:settings.detail`: «Подробность» as a setting name is unusual; «Детализация» is the standard UI word. Shared with liveNotes:menu.settings («Модель, подробность и лимит») and settings.json:623, so change all together if accepted.
- `context:voiceprint.context.viewAsGraph`: The view is a bar chart (one bar per item); Russian «график» suggests a line plot. Consider «диаграмма» in viewAsGraph, viewAsGraphHelp, viewAsListHelp and graphLabel (График контекста).
- `settings-sources:intro`: EN: intro and guide.notes.slow.body (and a switchHelp key) say 'Notes pill', but the real pill label is 'Knowledge' (settings-sources pills.knowledge). ru already says «Знания»; fix the English.
- `overlay:header.minimize.tray`: «Скрыть в трей» is colloquial; Windows term is «область уведомлений». Suggest «Скрыть в область уведомлений» if space allows.
- 'pay per use' is rendered «оплата по использованию» (models.perUseGroup, opencode.perUseKey, settings-llm providers.openai.help / gemini.help). More idiomatic: «оплата за использование» / «плата по факту использования». Decide centrally.
- `settings-sources:folder.switchHelp`: EN: says the meeting's "Notes pill", but the pill is named Knowledge (pills.knowledge, intro text). ru already says «Знания»; the English should probably say Knowledge pill.
- «Сбросить по умолчанию» is a calque used in settings:hotkeys.reset.label/aria, hotkeys.resetDone, scenarios.prompts.resetAria and settings-context. Proposed: button «Восстановить по умолчанию» (or «Сбросить настройки»), aria «Вернуть всем горячим клавишам значения по умолчанию», toast «Горячие клавиши возвращены к значениям п...
