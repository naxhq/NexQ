# Japanese (ja) back-translation check

Sample: 100 strings, every 51st key of the sorted list of all 5134 translated keys across the 31 namespaces (starting at the 26th key). Each Japanese string was back-translated into English without looking at the English source, then compared with it.

Result: 99 of 100 kept their meaning on the first pass (99%). The one miss is fixed (see below); after the fix the sample scores 100 of 100.

Miss and fix:

- `workspace:meetings.everywhere`: the Japanese read as just "すべて" ("All"), which loses that it is the counterpart of "Here" in the search-scope switch. Changed to "すべての場所".

| # | Key | English | Japanese | Back-translation | Kept |
|---|-----|---------|----------|------------------|------|
| 1 | `app:agentChip.note.signIn` | Not logged in — sign in from Settings | 未ログインです。設定からログインしてください | Not signed in. Please sign in from Settings | yes |
| 2 | `app:cli.outdated.noteNewer` | NexQ needs a newer Claude Code. Update it, then check the connection. | NexQにはより新しいClaude Codeが必要です。更新してから、接続を確認してください。 | NexQ needs a newer Claude Code. Update it, then check the connection. | yes |
| 3 | `app:modelPicker.noProvider` | No provider is set up yet. Add a key or sign in under LLM providers in settings. | プロバイダーがまだ設定されていません。設定の「LLMプロバイダー」で、キーを追加するかログインしてください。 | No provider is set up yet. In Settings under "LLM providers", add a key or sign in. | yes |
| 4 | `app:updateDialog.nothingToCallOut` | Small improvements, with nothing new to call out. | 小さな改善のみで、特に紹介する新機能はありません。 | Only small improvements, no new features worth calling out. | yes |
| 5 | `audio:listen.chipHelp` | What Them hears right now. Pick another source for this meeting only; your saved choice in Settings stays. | 「相手」が今聞き取っている音声です。この会議だけ別のソースを選べます。設定で保存した選択はそのままです。 | The audio the "Them" side is listening to now. You can pick a different source for this meeting only. The choice saved in Settings stays as it is. | yes |
| 6 | `audio:party.languageLabel` | {{side}} language | {{side}}の言語 | {{side}} language | yes |
| 7 | `audio:speakers.best` | Best available | 利用可能な最良の方法 | Best available method | yes |
| 8 | `calendar:removeHelp` | Forgets this calendar and deletes its link from the Windows Credential Manager. Meetings already named from it keep their names. | このカレンダーを忘れ、そのリンクをWindowsの資格情報マネージャーから削除します。このカレンダーから名前を付けた会議は、名前がそのまま残ります。 | Forget this calendar and remove its link from the Windows credential manager. Meetings named from this calendar keep their names. | yes |
| 9 | `calllog:panel.pickEntry` | Click an entry to view prompt details | 項目をクリックすると、プロンプトの詳細を表示します | Click an item to see the prompt details | yes |
| 10 | `calllog:source.question.name` | Question | 質問 | Question | yes |
| 11 | `chat:approval.wantsToRun` | The model wants to run <b>{{tool}}</b> on <b>{{server}}</b>. | モデルが<b>{{server}}</b>の<b>{{tool}}</b>を実行しようとしています。 | The model is about to run <b>{{tool}}</b> on <b>{{server}}</b>. | yes |
| 12 | `chat:help.approvalDeny` | Refuses this request. The model carries on without running the tool. | このリクエストを拒否します。モデルは、ツールを実行せずに続行します。 | Reject this request. The model continues without running the tool. | yes |
| 13 | `chat:save.save` | Save | 保存 | Save | yes |
| 14 | `chat:turn.status.writing` | Writing | 作成中 | Writing | yes |
| 15 | `chatContext:scope.allUsed` | All {{count}} used | すべて（{{count}}件）を使用 | Using all ({{count}} items) | yes |
| 16 | `connect:any.intro` | For an app that takes MCP servers from a JSON file, copy this. It starts <code>{{exe}}</code> with <code>--mcp</code>. | JSONファイルからMCPサーバーを読み込むアプリでは、これをコピーします。<code>{{exe}}</code>を<code>--mcp</code>付きで起動します。 | For apps that load MCP servers from a JSON file, copy this. It launches <code>{{exe}}</code> with <code>--mcp</code>. | yes |
| 17 | `context:context.budget.used` | {{used}} / {{limit}} tokens used ({{percent}}%) | {{used}} / {{limit}}トークンを使用（{{percent}}%） | {{used}} / {{limit}} tokens used ({{percent}}%) | yes |
| 18 | `context:context.test.templates.skills.label` | Skills | スキル | Skills | yes |
| 19 | `context:memory.model.dialogTitle` | Model for memory suggestions | 記憶の提案に使うモデル | Model used for memory suggestions | yes |
| 20 | `context:memory.suggestion.couldntSave` | Couldn't save it: {{error}} | 保存できませんでした: {{error}} | Could not save: {{error}} | yes |
| 21 | `context:voiceprint.meetings.underMinute` | under a minute | 1分未満 | Under 1 minute | yes |
| 22 | `help:tellingSpeakersApart.body` | Labels each voice on the other side as Speaker 1, Speaker 2 and so on, and you can rename them. Your own voice is always You. | 相手側の声を「話者 1」「話者 2」のように分けて表示し、名前も変更できます。自分の声は常に「自分」になります。 | Shows the other side's voices split like "Speaker 1", "Speaker 2", and you can rename them. Your own voice is always "You". | yes |
| 23 | `launcher:details.loading` | Loading meeting... | 会議を読み込んでいます… | Loading the meeting... | yes |
| 24 | `launcher:import.errors.when` | Enter the date and time of the recording. | 録音の日時を入力してください。 | Enter the date and time of the recording. | yes |
| 25 | `launcher:prompt.start` | Start NexQ | NexQを開始 | Start NexQ | yes |
| 26 | `launcher:view.status` | Status | 状態 | Status | yes |
| 27 | `liveNotes:actions.startAgain` | Start again | 最初から | From the beginning | yes |
| 28 | `liveNotes:error.title` | That did not work | うまくいきませんでした | It did not work out | yes |
| 29 | `liveNotes:panel.emptyBeforeMeeting` | Notes appear here once a meeting has started. | 会議が始まると、ノートがここに表示されます。 | When the meeting starts, notes appear here. | yes |
| 30 | `liveNotes:type.question` | Question | 質問 | Question | yes |
| 31 | `meeting:ask.label` | Ask about this meeting | この会議について質問 | Ask about this meeting | yes |
| 32 | `meeting:export.formats.markdown.description` | Full transcript + summary | 文字起こし全文と要約 | Full transcript and summary | yes |
| 33 | `meeting:notes.updating` | Updating | 更新しています | Updating | yes |
| 34 | `meeting:translations.hover` | Hover | ホバー | Hover | yes |
| 35 | `meetingTranscript:help.previousMatch` | Moves to the match before this one. | 1つ前の一致に移動します。 | Go to the previous match. | yes |
| 36 | `meetingTranscript:versions.close` | Close | 閉じる | Close | yes |
| 37 | `meetingTranscript:view.showTranslations` | Show translations | 翻訳を表示 | Show translations | yes |
| 38 | `models:manager.removeCustomHelp` | Deletes the copy NexQ made, not your original file. | NexQが作成したコピーを削除します。元のファイルは削除されません。 | Delete the copy NexQ made. The original file is not deleted. | yes |
| 39 | `models:stt.groqPrompt.count` | ~{{n}} tokens (max {{max}}) | 約{{n}}トークン（最大{{max}}） | About {{n}} tokens (max {{max}}) | yes |
| 40 | `overlay:aiResponse.typeset.marginMore` | Increase margin | 余白を広くする | Widen the margin | yes |
| 41 | `overlay:dock.drop.side.right` | Right of {{name}} | {{name}}の右 | Right of {{name}} | yes |
| 42 | `overlay:dock.presets.classic` | Classic | クラシック | Classic | yes |
| 43 | `overlay:header.menu.callLog` | AI call log | AI呼び出しログ | AI call log | yes |
| 44 | `overlay:noTranscript.theProvider` | The provider | プロバイダー | Provider | yes |
| 45 | `overlay:responseProgress.phase.thinking` | Thinking… | 考え中… | Thinking... | yes |
| 46 | `overlay:statusBar.noProviders` | No providers available. Configure one in Settings. | 利用できるプロバイダーがありません。設定で1つ設定してください。 | No providers available. Set one up in Settings. | yes |
| 47 | `overlay:transcriptPanel.text` | Text | テキスト | Text | yes |
| 48 | `settings-ai:actions.row.expandTip` | Open this action's settings | このアクションの設定を開く | Open the settings for this action | yes |
| 49 | `settings-ai:preview.temperature` | Temperature | 温度 | Temperature | yes |
| 50 | `settings-ai:style.tone.options.Professional` | Professional | プロフェッショナル | Professional | yes |
| 51 | `settings-cli:line.checking` | Looking for {{product}}… | {{product}}を探しています… | Looking for {{product}}... | yes |
| 52 | `settings-cli:models.unavailableOther` | Model list unavailable. Log in and check the connection. | モデルの一覧を利用できません。ログインして、接続を確認してください。 | Model list not available. Sign in and check the connection. | yes |
| 53 | `settings-context:advanced.overlap.help` | Tokens repeated between neighbouring pieces so an idea is not cut at the edge. More overlap makes a bigger index; changing it needs a rebuild. | 隣り合う部分の間で繰り返すトークン数です。内容が境界で途切れないようにします。オーバーラップが多いとインデックスが大きくなります。変更には再構築が必要です。 | The number of tokens repeated between adjacent parts. Keeps content from being cut at boundaries. More overlap makes the index larger. Changing it requires a rebuild. | yes |
| 54 | `settings-context:gemini.create.description` | Upload them once so every question skips local search. | 一度アップロードして、すべての質問でローカル検索を省略します。 | Upload once, and skip local search for every question. | yes |
| 55 | `settings-context:presets.title` | Quick Presets | クイックプリセット | Quick presets | yes |
| 56 | `settings-llm:custom.token.apiKeyPlaceholder` | API key... | APIキー… | API key... | yes |
| 57 | `settings-llm:openrouter.filters.search.placeholder` | Search models... | モデルを検索… | Search models... | yes |
| 58 | `settings-llm:status.noKey` | No key | キーなし | No key | yes |
| 59 | `settings-sources:form.args.label` | Arguments, one per line | 引数（1行に1つ） | Arguments (one per line) | yes |
| 60 | `settings-sources:guide.tools.add.title` | How to add one | 追加するには | To add | yes |
| 61 | `settings-sources:server.notChecked` | Not checked | 未チェック | Not checked | yes |
| 62 | `settings-stt:apiKey.status.maiReenter` | Re-enter the saved API key to test the updated region. Existing credentials remain in use until the test succeeds. | 更新したリージョンをテストするため、保存済みのAPIキーを再入力してください。テストに成功するまでは、既存の認証情報が引き続き使われます。 | Re-enter the saved API key to test the updated region. Until the test succeeds, the existing credentials continue to be used. | yes |
| 63 | `settings-stt:deepgram.model.desc.whisper-medium` | OpenAI Whisper medium | OpenAI Whisper medium | OpenAI Whisper medium | yes |
| 64 | `settings-stt:dualPass.pause.default` | 1.5 s | 1.5秒 | 1.5 seconds | yes |
| 65 | `settings-stt:groq.temperature.help` | How much Whisper may vary its guesses. 0 is the most consistent and best for transcription; higher values can invent words. | Whisperが推測をどれだけ変えてよいかです。0が最も安定していて、文字起こしに最適です。値が高いと、単語を作り出すことがあります。 | How much Whisper may vary its guesses. 0 is the most stable and best for transcription. Higher values may invent words. | yes |
| 66 | `settings-stt:provider.description` | The engine that listens to you. The other side picks its engine in Audio & Devices. | 自分の声を聞き取るエンジンです。相手側のエンジンは、「音声とデバイス」で選びます。 | The engine that listens to your own voice. Choose the other side's engine under "Audio and devices". | yes |
| 67 | `settings-stt:whisperApi.endpoint.description` | Any OpenAI-compatible transcription server, for example a local faster-whisper server. Leave empty for OpenAI. | OpenAI互換の任意の文字起こしサーバー（たとえば、ローカルのfaster-whisperサーバー）です。OpenAIを使う場合は空のままにします。 | Any OpenAI-compatible transcription server (for example a local faster-whisper server). Leave empty to use OpenAI. | yes |
| 68 | `settings-translation:connection.makeActive` | Make Active | 有効にする | Make active | yes |
| 69 | `settings-translation:language.title` | Language | 言語 | Language | yes |
| 70 | `settings:about.licenses.help` | Opens the list of open source projects NexQ uses and their licenses. | NexQが使用しているオープンソースのプロジェクトと、そのライセンスの一覧を開きます。 | Opens the list of open-source projects NexQ uses and their licenses. | yes |
| 71 | `settings:confidence.threshold.help` | How sure the engine must be before a word goes unmarked. A higher value underlines more words; a lower one only the doubtful ones. | 単語に印が付かないために、エンジンがどれだけ確信している必要があるかです。値が高いと下線が増え、低いと疑わしいものだけになります。 | How sure the engine must be so a word is not marked. Higher values give more underlines, lower values only the doubtful ones. | yes |
| 72 | `settings:general.export.folder.choose` | Choose a folder to start saving. | 保存を始めるには、フォルダーを選択してください。 | Choose a folder to start saving. | yes |
| 73 | `settings:hotkeys.actions.mode_shorten.description` | Make the last answer shorter. | 直前の回答を短くします。 | Makes the previous answer shorter. | yes |
| 74 | `settings:hotkeys.resetDone` | Hotkeys reset to defaults | ホットキーを既定に戻しました | Hotkeys reset to default | yes |
| 75 | `settings:liveNotes.scope.meeting` | This meeting | この会議 | This meeting | yes |
| 76 | `settings:nav.wizard` | Run Setup Wizard | セットアップウィザードを実行 | Run the setup wizard | yes |
| 77 | `settings:noise.presets.quiet_office.name` | Quiet Office | 静かなオフィス | Quiet office | yes |
| 78 | `settings:scenarios.form.clone` | Clone | 複製 | Duplicate | yes |
| 79 | `settings:stealth.shortcut.help` | The key that turns Hide from screen share on and off from any app. Pick one no other program uses. | どのアプリからでも、「画面共有で非表示」をオンまたはオフにするキーです。他のプログラムが使っていないものを選んでください。 | The key that turns "Hide from screen sharing" on or off from any app. Pick one no other program uses. | yes |
| 80 | `stats:length.barsLabel` | Meetings by length | 長さ別の会議 | Meetings by length | yes |
| 81 | `stats:scope.label` | Meetings to count | 集計する会議 | Meetings to count | yes |
| 82 | `stats:when.spanLate` | 21:00 or later | 21:00以降 | After 21:00 | yes |
| 83 | `talkingPoints:editor.writeNote` | Write a note | ノートを書く | Write a note | yes |
| 84 | `talkingPoints:pane.contextInfoLabel` | About using this note as AI context | このノートをAIのコンテキストとして使うことについて | About using this note as AI context | yes |
| 85 | `talkingPoints:section.infoLabel` | About talking points | 話すポイントについて | About talking points | yes |
| 86 | `talkingPoints:textStyle.highlight.name` | Highlight | ハイライト | Highlight | yes |
| 87 | `vocabulary:keytermsRow.edit` | Edit vocabulary | 語彙を編集 | Edit vocabulary | yes |
| 88 | `vocabulary:preview.toAdd` | to add | 追加 | Add | yes |
| 89 | `wizard:audio.active` | Active | 有効 | Active | yes |
| 90 | `wizard:llm.agent.note` | Uses your own {{name}} login on this PC. NexQ never sees your credentials. | このPCにある、ご自身の{{name}}のログインを使用します。NexQが認証情報を見ることはありません。 | Uses your own {{name}} login that is on this PC. NexQ never sees the credentials. | yes |
| 91 | `wizard:llm.test` | Test connection | 接続をテスト | Test connection | yes |
| 92 | `wizard:stt.local.progressLabel` | Download progress | ダウンロードの進行状況 | Download progress | yes |
| 93 | `wizard:welcome.microphones_other` | {{count}} microphones | マイク{{count}}個 | {{count}} microphones | yes |
| 94 | `workspace:borrow.separate` | Kept separate | 分離済み | Separated | yes |
| 95 | `workspace:dbProblem.kind.upgrade_failed.what` | Bringing your meetings up to this version didn't complete. | 会議をこのバージョンに更新する処理が、完了しませんでした。 | The process of updating meetings to this version did not finish. | yes |
| 96 | `workspace:dialog.generalNone` | General has no files or tools yet. | 「全般」には、まだファイルもツールもありません。 | "General" has no files or tools yet. | yes |
| 97 | `workspace:fromLibrary.title` | Add from library | ライブラリから追加 | Add from library | yes |
| 98 | `workspace:kind.tool` | Tool | ツール | Tool | yes |
| 99 | `workspace:meetings.everywhere` | Everywhere | すべての場所 | All | no |
| 100 | `workspace:shell.dismissNote` | Dismiss this note | このメモを閉じる | Close this note | yes |

## Delta (3.4.0)

Added the 271 English keys that ja lacked (plural families count once; ja uses `_other` only) and re-checked the keys whose English was reworded (em dashes removed, "Settings > LLM Providers", "STT Providers tab"). `npm run i18n:status ja` shows 100% (5405 of 5405).

Changed values: `audio:provider.none` (now the "STTプロバイダー" tab), `images:needProvider`, `images:blind`, `settings-cli:fallback.provider.help` (now 設定の「LLMプロバイダー」) and `talkingPoints:voice.noEngine` (now 設定の「STTプロバイダー」, the real nav label; the English says "under Speech", which is not a tab). The other reworded keys already read correctly in ja.

Consistency: `app:scenarios.builtin.*` equals `settings:scenarios.builtin.*`, and `app:hotkeys.names` and `app:hotkeys.where` equal `settings:hotkeys.names` and `settings:hotkeys.where`. Every Settings tab named in running text matches `settings:nav.tabs.*`.

Spot-check: 20 new strings, back-translated blind from the Japanese, then compared. 20 of 20 kept their meaning (100%).

| # | Key | Back-translation | Kept |
|---|-----|------------------|------|
| 1 | `app:usage.lastAnswerFirst` | Last answer: {{total}} in total, {{first}} until the first response | yes |
| 2 | `app:selection.tooManyLines` | You can select up to {{max}} transcript lines at once. To add more, deselect some. | yes |
| 3 | `app:capture.webSpeechStopped` | Transcription of "{{side}}" stopped. Web Speech can't detect the language. {{advice}} | yes |
| 4 | `app:scope.chip.sinceLastSame` | Since the previous same action | yes |
| 5 | `app:pills.serverTools` | {{label}} ({{allowed}} of {{total}} tools) | yes |
| 6 | `app:pills.limit.knowledgeSearch` | With this provider NexQ searches the folders and sends the best matching parts with your question. | yes |
| 7 | `app:liveBriefStore.offUnconfirmed` | Couldn't confirm whether the brief is off. Check again before relying on it. | yes |
| 8 | `app:postMeetingNotice.both.live` | Auto-summary and AI titles will now run with {{provider}} during and after each meeting. | yes |
| 9 | `app:updater.endMeetingBody` | The meeting will be saved, then NexQ restarts on the new version. | yes |
| 10 | `app:jobs.retranscribed` | A new transcript of "{{title}}" is ready. Open "Versions" in the meeting to compare or use it. | yes |
| 11 | `app:meeting.closeFailed` | Couldn't close the meeting in the database. It is still open. Press "End" again. | yes |
| 12 | `audio:sttHint.parakeetV3` | Parakeet TDT 0.6B v3 only transcribes 25 European languages. For this language choose multilingual Whisper, Deepgram Nova-3 or Azure Speech. | yes |
| 13 | `audio:sttHint.cartesia` | Cartesia only transcribes English, French, Hindi, Japanese and Spanish. Choose another provider for this language. | yes |
| 14 | `chat:store.settingNotSaved` | A setting wasn't saved, so the question wasn't sent. Check the settings and ask again. | yes |
| 15 | `common:retention.willDeleteTranscripts` | {{transcripts}} ({{lines}}) will be deleted. Meetings remain with their summary, notes and action items. | yes |
| 16 | `common:retention.run.done` | {{parts}}. Done according to the settings. | yes |
| 17 | `meetingTranscript:compare.header_other` | {{number}} words differ ({{percent}}) | yes |
| 18 | `models:manager.toast.addedFilesOnly` | Added "{{name}}" (files only). It is for reading recordings and can't be used live. | yes |
| 19 | `settings-translation:provider.opusMt.withCounts` | {{models}} models · {{languages}} languages · fully offline · private | yes |
| 20 | `images:blind` | This model can't recognize images. Choose another model in Settings, "LLM Providers". | yes |

Note for a native reviewer: the back-translation was done by the same author, so it checks meaning, not naturalness. Worth a look: the unit forms in `app:usage.duration.*` (ミリ秒, 秒, 分), the color names in `common:hues.*` (katakana loanwords) and 「ごみ箱」 (Windows) versus 「ゴミ箱」 (Mac) in `common:retention.trash`.


## Full model review (3.4.0)

Date: 2026-12-04. This is a model review, not a native review: no native speaker was involved. Every key of the Japanese catalogs (6372 keys, 31 catalogs) was read against its English text by an Opus-class reviewer, in six slices of about 1,100 keys each, with the termbase (style, terms, Settings tab labels) next to it. The reviewers checked meaning, termbase and label use, register, plurals, placeholders, untranslated text, punctuation, and the length of tight labels. A reviewer could only change a string that was wrong, unnatural or against the termbase; shared wording and termbase disagreements were collected as doubts and decided centrally.

Result of the review slices: 6372 keys reviewed, 157 keys changed (2.5%). By category: meaning 22, term 43, grammar 12, register 1, untranslated 4, punctuation 35, wording 40.

Central consistency pass (a script over the whole language, then a hand check):
- `サインイン` became `ログイン` (termbase `log_in`), except the Windows sign-in sentence, which keeps the Microsoft term: 12 strings. `このコンピューター` became `このPC` (5). The sort option `おすすめ` became the termbase `推奨` (2).

Automatic checks after the changes: `node scripts/i18n-check.mjs --strict-literals` reports 0 errors and 100% of the English keys; the Settings tab labels named in running text were checked against `settings:nav.tabs` for every language (no wrong label left; the remaining hits are the same words used as ordinary nouns).

### Ten before and after examples

| # | Key | Category | English | Before | After |
|---|-----|----------|---------|--------|-------|
| 1 | `backend:library.noteGone` | meaning | That note is no longer in the library. | そのノートは、ライブラリにありません。 | そのノートは、もうライブラリにありません。 |
| 2 | `launcher:card.help.summary` | term | You have a summary for this meeting. Open it to read, copy or export it. | この会議には要約があります。開くと、読む、コピーする、書き出すことができます。 | この会議には要約があります。開くと、読んだり、コピーしたり、エクスポートしたりできます。 |
| 3 | `meeting:actions.reorderFailed` | grammar | Failed to reorder | 並べ替えできませんでした | 並べ替えられませんでした |
| 4 | `chatContext:inspector.why.newest` | wording | newest | 新しい | 最新 |
| 5 | `context:voiceprint.legend.readIndexed` | punctuation | {{available}} indexed · read by the agent | {{available}} インデックス済み · エージェントが読み取り | インデックス済み{{available}} · エージェントが読み取り |
| 6 | `chatContext:strategy.ladder_agent` | register | A subscription agent starts from your instructions, pinned items and a list of your meetings with their dates and a line of summary. It then searches and reads the ful... | サブスクリプションのエージェントは、あなたの指示、固定した項目、日付と要約1行つきの会議一覧から始めます。回答する前に、文字起こし全体とフォルダーを自分で検索して読みます。 | サブスクリプションのエージェントは、指示、固定した項目、日付と要約1行つきの会議一覧から始めます。回答する前に、文字起こし全体とフォルダーを自分で検索して読みます。 |
| 7 | `settings-sources:notes.help` | untranslated | Folders of notes (an Obsidian vault or any .md files) the AI may search while it answers. Nothing is copied or indexed, and the files stay where they are. | AIが回答中に検索できるノートのフォルダー（Obsidianのvault、または任意の.mdファイル）です。コピーもインデックスも行われず、ファイルはその場所に残ります。 | AIが回答中に検索できるノートのフォルダー（Obsidianの保管庫、または任意の.mdファイル）です。コピーもインデックスも行われず、ファイルはその場所に残ります。 |
| 8 | `overlay:selectionBar.placeholder` | meaning | Ask about these lines | この行について質問 | これらの行について質問 |
| 9 | `settings-cli:agents.opencode_cli.installHint` | term | OpenCode isn't installed on this PC. Install the release NexQ is tested with ('{{command}}'), run 'opencode auth login' once, then check the connection. | OpenCodeがこのコンピューターにインストールされていません。NexQでテスト済みのリリースを（'{{command}}'で）インストールし、'opencode auth login'を1回実行してから、接続を確認してください。 | OpenCodeがこのPCにインストールされていません。NexQでテスト済みのリリースを（'{{command}}'で）インストールし、'opencode auth login'を1回実行してから、接続を確認してください。 |
| 10 | `settings-cli:result.checked` | grammar | checked {{ago}} | {{ago}}に確認 | 確認: {{ago}} |

### What a native speaker should look at first

- Colon width is mixed: frontend catalogs use half-width ': ' (about 230 times), backend.json uses full-width '：' (38 times, e.g. backend:audio.captureFailed, live.finalLastPassFailed, mcpCheck.*, import.codecUnknown). Pick one centrally; Microsoft ja style favours full-width '：' without a following space.
- Question marks are mostly half-width '?' followed by a space (39 vs 4 full-width), e.g. audio:provider.stealPrompt '切り替えますか? もう一方'. Microsoft ja style uses full-width '？'. Decide centrally.
- Pattern 'label space placeholder' (app:streamLatency.thinking '思考 {{seconds}}秒', writing '作成 {{seconds}}秒', calllog '入力 {{tokens}}', termbase '話者 {{n}}') conflicts with the no-space-between-Japanese-and-digits rule. Also '思考'/'作成' read as nouns; suggest '思考中 {{seconds}}秒' / '作成中 {{seconds}}秒' if the space stays.
- Termbase requires full-width punctuation, but nearly every ja catalog uses half-width '?' (e.g. calendar:where.summary, chat:start.*, chat:switcher.deleteTitle, context test queries) and half-width ': ' (e.g. calllog:panel.exportFailed, chat:store.*), while newer backend strings use full-width ：. Decide centrally: ？ and ： (or...
- Mixed 他の (chat:help.newChat, chatContext:scope.useMeetingsDescription, connect:*, calendar:where.secret) and ほかの (backend:workspace.*). Microsoft ja style writes ほかの in hiragana; unify centrally.
- `backend:stt.winLanguageUnavailable`: Windows path 設定 > 時刻と言語 > 音声: please verify the Windows 11 ja page name for Time & language > Speech (it may be 音声認識). Same in stt.winLanguageUnsupported and stt.winSpeechUnavailable.
- Colon and question mark width: the ja catalogs mostly use half-width ': ' and '?' after Japanese (about 232 vs 50 colons, 39 vs 4 question marks), so I aligned the few outliers in this chunk to half-width. Microsoft Japanese style generally uses full-width ？ (and ： in running text). The owner should pick one centrally and app...
- '会議の実行中' / '実行中の会議' for a running meeting appears in about 15 places (launcher, liveNotes, meetingTranscript, chat, settings, wizard, audio). Meetings are naturally 進行中, not 実行中 (that's for programs). Suggest replacing it everywhere with 会議の進行中 / 進行中の会議, including launcher:view.conflict.title/description, launcher:import.dial...
- `models:picker.sort.recommended`: Termbase says Recommended = 推奨, but the sort option (and models:toolbar.sortHelp quoting it, launcher:import.provider.suggested) uses おすすめ. For a sort order おすすめ (or おすすめ順) is more idiomatic than 推奨. Decide whether sort options are an exception or align to 推奨.
- `settings-sources:intro`: EN: the pill in a meeting is labeled Knowledge (app.json pills.knowledge.title, ja ナレッジ), but intro, guide.notes.slow.body and folder.switchHelp call it the Notes pill, so ja says 「ノート」ボタン, a label that does not exist. Fix EN to 'Knowledge pill', then ja 「ナレッジ」ボタン.
- `settings-context:meetingNote.body`: EN: says the rolling transcript window is 'configured in General settings', but the Transcript Window lives in AI Actions (settings-ai context.transcriptWindow). ja copies 全般. Check the EN source.
- このコンピューター still appears in settings.json (3), settings-stt.json (1) and wizard.json (1) while the termbase and 100+ strings use このPC. Align them centrally (I fixed only the 4 settings-cli installHint keys in my slice).
- Half-width ': ' and '?' after Japanese dominate the ja catalogs (e.g. 'テストに失敗しました: {{error}}', '保存しますか?'), but meeting.json uses full-width ？ and backend.json uses full-width ： ('手動モード：'). Microsoft ja style favours full-width ？ and ：. Owner should pick one style and apply it globally; I left all as is.
- `wizard:needsKeyMai`: wizard.json still says 'Speech Resourceのリージョン'. To match backend.json and the settings-stt fixes in this chunk, change it to 'Speechリソースのリージョン'.
