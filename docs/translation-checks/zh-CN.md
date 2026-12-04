# zh-CN back-translation check

Sample: 100 strings, every 51st key of the sorted flat key list (namespace:key) across all 31 namespaces, 5134 keys in total. Each Chinese string was back-translated before the English source was shown, then compared for meaning.

| # | Key | English | zh-CN | Back-translation | Kept |
|---|---|---|---|---|---|
| 1 | app:agentChip.note.signIn | Not logged in — sign in from Settings | 未登录：请在设置中登录 | Not signed in: please sign in in Settings | yes |
| 2 | app:cli.outdated.noteNewer | NexQ needs a newer Claude Code. Update it, then check the connection. | NexQ 需要更新版本的 Claude Code。请更新它，然后检查连接。 | NexQ needs a newer version of Claude Code. Update it, then check the connection. | yes |
| 3 | app:modelPicker.noProvider | No provider is set up yet. Add a key or sign in under LLM providers in settings. | 尚未设置提供商。请在设置的“LLM 提供商”下添加密钥或登录。 | No provider is set up yet. Add a key or sign in under "LLM provider" in Settings. | yes |
| 4 | app:updateDialog.nothingToCallOut | Small improvements, with nothing new to call out. | 一些小改进，没有需要特别说明的新内容。 | A few small improvements, nothing new that needs calling out. | yes |
| 5 | audio:listen.chipHelp | What Them hears right now. Pick another source for this meeting only; your saved choice in Settings stays. | 对方此刻听到的内容。你可以只为本次会议选择其他来源，设置中保存的选择不会改变。 | What the other side hears right now. You can pick another source for this meeting only; the choice saved in Settings does not change. | yes |
| 6 | audio:party.languageLabel | {{side}} language | {{side}}：语言 | {{side}}: language | yes |
| 7 | audio:speakers.best | Best available | 最佳可用 | Best available | yes |
| 8 | calendar:removeHelp | Forgets this calendar and deletes its link from the Windows Credential Manager. Meetings already named from it keep their names. | 忘记此日历，并从 Windows 凭据管理器中删除其链接。已经以它命名的会议会保留名称。 | Forget this calendar and delete its link from the Windows Credential Manager. Meetings already named after it keep their names. | yes |
| 9 | calllog:panel.pickEntry | Click an entry to view prompt details | 点击一条记录以查看提示词详情 | Click an entry to see prompt details | yes |
| 10 | calllog:source.question.name | Question | 问题 | Question | yes |
| 11 | chat:approval.wantsToRun | The model wants to run <b>{{tool}}</b> on <b>{{server}}</b>. | 模型想在 <b>{{server}}</b> 上运行 <b>{{tool}}</b>。 | The model wants to run <b>{{tool}}</b> on <b>{{server}}</b>. | yes |
| 12 | chat:help.approvalDeny | Refuses this request. The model carries on without running the tool. | 拒绝此请求。模型会在不运行该工具的情况下继续。 | Reject this request. The model continues without running the tool. | yes |
| 13 | chat:save.save | Save | 保存 | Save | yes |
| 14 | chat:turn.status.writing | Writing | 正在撰写 | Writing | yes |
| 15 | chatContext:scope.allUsed | All {{count}} used | 全部 {{count}} 个均已使用 | All {{count}} used | yes |
| 16 | connect:any.intro | For an app that takes MCP servers from a JSON file, copy this. It starts <code>{{exe}}</code> with <code>--mcp</code>. | 对于从 JSON 文件读取 MCP 服务器的应用，请复制这段内容。它会用 <code>--mcp</code> 启动 <code>{{exe}}</code>。 | For apps that read MCP servers from a JSON file, copy this. It starts <code>{{exe}}</code> with <code>--mcp</code>. | yes |
| 17 | context:context.budget.used | {{used}} / {{limit}} tokens used ({{percent}}%) | 已使用 {{used}} / {{limit}} 个 Token（{{percent}}%） | {{used}} / {{limit}} tokens used ({{percent}}%) | yes |
| 18 | context:context.test.templates.skills.label | Skills | 技能 | Skills | yes |
| 19 | context:memory.model.dialogTitle | Model for memory suggestions | 记忆建议所用的模型 | Model used for memory suggestions | yes |
| 20 | context:memory.suggestion.couldntSave | Couldn't save it: {{error}} | 无法保存：{{error}} | Couldn't save: {{error}} | yes |
| 21 | context:voiceprint.meetings.underMinute | under a minute | 不到 1 分钟 | Under 1 minute | yes |
| 22 | help:tellingSpeakersApart.body | Labels each voice on the other side as Speaker 1, Speaker 2 and so on, and you can rename them. Your own voice is always You. | 把对方的每个声音标为说话人 1、说话人 2 等，你可以重命名它们。你自己的声音始终标为“你”。 | Mark each voice on the other side as Speaker 1, Speaker 2 and so on, and you can rename them. Your own voice is always labelled "You". | yes |
| 23 | launcher:details.loading | Loading meeting... | 正在加载会议… | Loading meeting... | yes |
| 24 | launcher:import.errors.when | Enter the date and time of the recording. | 请输入录音的日期和时间。 | Enter the date and time of the recording. | yes |
| 25 | launcher:prompt.start | Start NexQ | 启动 NexQ | Start NexQ | yes |
| 26 | launcher:view.status | Status | 状态 | Status | yes |
| 27 | liveNotes:actions.startAgain | Start again | 重新开始 | Start again | yes |
| 28 | liveNotes:error.title | That did not work | 没有成功 | That did not work | yes |
| 29 | liveNotes:panel.emptyBeforeMeeting | Notes appear here once a meeting has started. | 会议开始后，笔记会显示在这里。 | Once the meeting starts, notes appear here. | yes |
| 30 | liveNotes:type.question | Question | 问题 | Question | yes |
| 31 | meeting:ask.label | Ask about this meeting | 询问有关这场会议的问题 | Ask a question about this meeting | yes |
| 32 | meeting:export.formats.markdown.description | Full transcript + summary | 完整转录文本 + 摘要 | Full transcript + summary | yes |
| 33 | meeting:notes.updating | Updating | 正在更新 | Updating | yes |
| 34 | meeting:translations.hover | Hover | 悬停 | Hover | yes |
| 35 | meetingTranscript:help.previousMatch | Moves to the match before this one. | 移到这个匹配项之前的那一个。 | Move to the match before this one. | yes |
| 36 | meetingTranscript:versions.close | Close | 关闭 | Close | yes |
| 37 | meetingTranscript:view.showTranslations | Show translations | 显示翻译 | Show translations | yes |
| 38 | models:manager.removeCustomHelp | Deletes the copy NexQ made, not your original file. | 删除 NexQ 创建的副本，不会删除你的原始文件。 | Deletes the copy NexQ created; your original file is not deleted. | yes |
| 39 | models:stt.groqPrompt.count | ~{{n}} tokens (max {{max}}) | 约 {{n}} 个 Token（最多 {{max}}） | About {{n}} tokens (max {{max}}) | yes |
| 40 | overlay:aiResponse.typeset.marginMore | Increase margin | 增大边距 | Increase the margin | yes |
| 41 | overlay:dock.drop.side.right | Right of {{name}} | {{name}} 的右侧 | Right of {{name}} | yes |
| 42 | overlay:dock.presets.classic | Classic | 经典 | Classic | yes |
| 43 | overlay:header.menu.callLog | AI call log | AI 调用日志 | AI call log | yes |
| 44 | overlay:noTranscript.theProvider | The provider | 提供商 | Provider | yes |
| 45 | overlay:responseProgress.phase.thinking | Thinking… | 思考中… | Thinking... | yes |
| 46 | overlay:statusBar.noProviders | No providers available. Configure one in Settings. | 没有可用的提供商。请在设置中配置一个。 | No provider available. Configure one in Settings. | yes |
| 47 | overlay:transcriptPanel.text | Text | 文本 | Text | yes |
| 48 | settings-ai:actions.row.expandTip | Open this action's settings | 打开此操作的设置 | Open this action's settings | yes |
| 49 | settings-ai:preview.temperature | Temperature | 温度 | Temperature | yes |
| 50 | settings-ai:style.tone.options.Professional | Professional | 专业 | Professional | yes |
| 51 | settings-cli:line.checking | Looking for {{product}}… | 正在查找 {{product}}… | Looking for {{product}}... | yes |
| 52 | settings-cli:models.unavailableOther | Model list unavailable. Log in and check the connection. | 无法获取模型列表。请登录并检查连接。 | Could not get the model list. Sign in and check the connection. | yes |
| 53 | settings-context:advanced.overlap.help | Tokens repeated between neighbouring pieces so an idea is not cut at the edge. More overlap makes a bigger index; changing it needs a rebuild. | 相邻片段之间重复的 Token，避免一个想法在边缘被截断。重叠越多，索引越大；更改它需要重建。 | Tokens repeated between adjacent pieces, so an idea is not cut off at the edge. More overlap means a larger index; changing it needs a rebuild. | yes |
| 54 | settings-context:gemini.create.description | Upload them once so every question skips local search. | 一次性上传，这样每个问题都可以跳过本地搜索。 | Upload once, so every question can skip the local search. | yes |
| 55 | settings-context:presets.title | Quick Presets | 快速预设 | Quick presets | yes |
| 56 | settings-llm:custom.token.apiKeyPlaceholder | API key... | API 密钥… | API key... | yes |
| 57 | settings-llm:openrouter.filters.search.placeholder | Search models... | 搜索模型… | Search models... | yes |
| 58 | settings-llm:status.noKey | No key | 没有密钥 | No key | yes |
| 59 | settings-sources:form.args.label | Arguments, one per line | 参数，每行一个 | Arguments, one per line | yes |
| 60 | settings-sources:guide.tools.add.title | How to add one | 如何添加 | How to add | yes |
| 61 | settings-sources:server.notChecked | Not checked | 未检查 | Not checked | yes |
| 62 | settings-stt:apiKey.status.maiReenter | Re-enter the saved API key to test the updated region. Existing credentials remain in use until the test succeeds. | 请重新输入已保存的 API 密钥，以测试更新后的区域。在测试成功之前，现有凭据会继续使用。 | Re-enter the saved API key to test the updated region. Until the test succeeds, the existing credentials keep being used. | yes |
| 63 | settings-stt:deepgram.model.desc.whisper-medium | OpenAI Whisper medium | OpenAI Whisper medium | OpenAI Whisper medium | yes |
| 64 | settings-stt:dualPass.pause.default | 1.5 s | 1.5 秒 | 1.5 s | yes |
| 65 | settings-stt:groq.temperature.help | How much Whisper may vary its guesses. 0 is the most consistent and best for transcription; higher values can invent words. | Whisper 的猜测可以有多大变化。0 最一致，最适合转录；数值较高时可能会凭空编造词语。 | How much Whisper's guesses may vary. 0 is the most consistent and best for transcription; higher values may make up words. | yes |
| 66 | settings-stt:provider.description | The engine that listens to you. The other side picks its engine in Audio & Devices. | 聆听你的引擎。对方的引擎在“音频和设备”中选择。 | The engine that listens to you. The other side's engine is chosen in Audio and devices. | yes |
| 67 | settings-stt:whisperApi.endpoint.description | Any OpenAI-compatible transcription server, for example a local faster-whisper server. Leave empty for OpenAI. | 任何与 OpenAI 兼容的转录服务器，例如本地的 faster-whisper 服务器。留空则使用 OpenAI。 | Any OpenAI-compatible transcription server, for example a local faster-whisper server. Leave empty to use OpenAI. | yes |
| 68 | settings-translation:connection.makeActive | Make Active | 设为当前 | Set as current | yes |
| 69 | settings-translation:language.title | Language | 语言 | Language | yes |
| 70 | settings:about.licenses.help | Opens the list of open source projects NexQ uses and their licenses. | 打开 NexQ 所用开源项目及其许可证的列表。 | Opens the list of open source projects NexQ uses and their licenses. | yes |
| 71 | settings:confidence.threshold.help | How sure the engine must be before a word goes unmarked. A higher value underlines more words; a lower one only the doubtful ones. | 引擎要有多大把握，一个词才不被标记。数值越高，加下划线的词越多；越低，则只标出可疑的词。 | How sure the engine must be for a word not to be flagged. The higher the value, the more words are underlined; the lower, only doubtful words are marked. | yes |
| 72 | settings:general.export.folder.choose | Choose a folder to start saving. | 选择一个文件夹以开始保存。 | Choose a folder to start saving. | yes |
| 73 | settings:hotkeys.actions.mode_shorten.description | Make the last answer shorter. | 把上一个回答变短。 | Make the last answer shorter. | yes |
| 74 | settings:hotkeys.resetDone | Hotkeys reset to defaults | 快捷键已重置为默认值 | Hotkeys reset to defaults | yes |
| 75 | settings:liveNotes.scope.meeting | This meeting | 这场会议 | This meeting | yes |
| 76 | settings:nav.wizard | Run Setup Wizard | 运行设置向导 | Run the setup wizard | yes |
| 77 | settings:noise.presets.quiet_office.name | Quiet Office | 安静的办公室 | Quiet office | yes |
| 78 | settings:scenarios.form.clone | Clone | 创建副本 | Create a copy | yes |
| 79 | settings:stealth.shortcut.help | The key that turns Hide from screen share on and off from any app. Pick one no other program uses. | 在任意应用中开启或关闭“共享屏幕时隐藏”的按键。请选一个没有其他程序使用的按键。 | The key that turns "hide when sharing screen" on or off in any app. Pick one no other program uses. | yes |
| 80 | stats:length.barsLabel | Meetings by length | 按长度统计的会议 | Meetings by length | yes |
| 81 | stats:scope.label | Meetings to count | 要统计的会议 | Meetings to count | yes |
| 82 | stats:when.spanLate | 21:00 or later | 21:00 或更晚 | 21:00 or later | yes |
| 83 | talkingPoints:editor.writeNote | Write a note | 写一条笔记 | Write a note | yes |
| 84 | talkingPoints:pane.contextInfoLabel | About using this note as AI context | 关于把此笔记用作 AI 上下文 | About using this note as AI context | yes |
| 85 | talkingPoints:section.infoLabel | About talking points | 关于谈话要点 | About talking points | yes |
| 86 | talkingPoints:textStyle.highlight.name | Highlight | 高亮 | Highlight | yes |
| 87 | vocabulary:keytermsRow.edit | Edit vocabulary | 编辑词汇表 | Edit vocabulary | yes |
| 88 | vocabulary:preview.toAdd | to add | 待添加 | To add | yes |
| 89 | wizard:audio.active | Active | 有声音 | Has sound | no |
| 90 | wizard:llm.agent.note | Uses your own {{name}} login on this PC. NexQ never sees your credentials. | 使用你在此电脑上自己的 {{name}} 登录。NexQ 永远看不到你的凭据。 | Uses your own {{name}} sign-in on this computer. NexQ never sees your credentials. | yes |
| 91 | wizard:llm.test | Test connection | 测试连接 | Test connection | yes |
| 92 | wizard:stt.local.progressLabel | Download progress | 下载进度 | Download progress | yes |
| 93 | wizard:welcome.microphones_other | {{count}} microphones | {{count}} 个麦克风 | {{count}} microphones | yes |
| 94 | workspace:borrow.separate | Kept separate | 独立保存 | Kept separate | yes |
| 95 | workspace:dbProblem.kind.upgrade_failed.what | Bringing your meetings up to this version didn't complete. | 把你的会议升级到此版本的过程没有完成。 | Upgrading your meetings to this version did not complete. | yes |
| 96 | workspace:dialog.generalNone | General has no files or tools yet. | “常规”还没有文件或工具。 | "General" has no files or tools yet. | yes |
| 97 | workspace:fromLibrary.title | Add from library | 从资料库添加 | Add from library | yes |
| 98 | workspace:kind.tool | Tool | 工具 | Tool | yes |
| 99 | workspace:meetings.everywhere | Everywhere | 所有位置 | All locations | yes |
| 100 | workspace:shell.dismissNote | Dismiss this note | 关闭此提示 | Close this note | yes |

Score: 99/100 kept (99%). Target 95%.

Notes on the sample:
- #5: Them is rendered 对方 per the termbase.
- #44: English is The provider, inside a sentence; the Chinese is the bare noun used there.
- #78: Clone is 创建副本 per the termbase (zh-CN clone).
- #89: Loose: English is Active (paired with Silent); Chinese says has sound, same sense in the microphone scan.

## Delta (3.4.0, R2-C)

Translated the 271 keys that zh-CN lacked (all `app` runtime messages, usage and duration formats, pills, hotkey names, scenarios, retention text, hues, STT hints, store errors and more) and re-checked the 27 reworded keys: em dashes removed, "Settings > LLM" is now "设置 > LLM 提供商", "STT 密钥" is now "STT 提供商". Settings tab names in running text match `settings:nav.tabs.*`. `app:scenarios.builtin.*` equals `settings:scenarios.builtin.*` and `app:hotkeys.names.*` equals `settings:hotkeys.names.*`. Plural keys use `_other` only.

Spot check: 20 new or changed strings, back-translated from the Chinese alone, then compared with the English.

| # | Key | English | Chinese | Back-translation | Kept |
|---|-----|---------|---------|------------------|------|
| 1 | app:actionItems.parseFailed | Couldn't parse action items from AI response. Try again. | 无法从 AI 的回复中解析出行动项，请重试。 | Could not pull action items out of the AI's reply. Please retry. | yes |
| 2 | app:shortcuts.captureKeyTaken | {{key}} is in use by another app, so Capture screen into Ask is off. Choose another key in Settings > General. | {{key}} 已被其他应用占用，因此“把屏幕截图放入提问框”已关闭。请在“设置 > 常规”中选择其他按键。 | {{key}} is already used by another app, so "put screenshot into the Ask box" is turned off. Pick another key in Settings > General. | yes |
| 3 | app:selection.tooMuchText | That is more text than one request can carry. Pick fewer lines. | 文字量超出一次请求可承载的范围。请少选几行。 | The amount of text is more than one request can carry. Select a few fewer lines. | yes |
| 4 | app:usage.lastAnswerFirst | Last answer: {{total}} total, first words after {{first}} | 上次回答：共 {{total}}，首字出现于 {{first}} 后 | Last answer: {{total}} in all, first word appeared after {{first}}. | yes |
| 5 | app:usage.costEstimateApi | ≈ {{cost}} estimate, billed to your API account | 约 {{cost}}（估算），计入你的 API 账户 | About {{cost}} (estimate), counted on your API account | yes |
| 6 | app:capture.webSpeechStopped | Stopped transcribing {{side}}: Web Speech can't detect the language. {{advice}} | 已停止转录“{{side}}”：Web Speech 无法检测语言。{{advice}} | Stopped transcribing "{{side}}": Web Speech cannot detect the language. {{advice}} | yes |
| 7 | app:pills.limit.knowledgeSearch | With this provider NexQ searches the folders and sends the best matching passages with your question. | 使用此提供商时，NexQ 会搜索这些文件夹，并把最匹配的段落连同你的问题一起发送。 | With this provider, NexQ searches these folders and sends the best-matching passages together with your question. | yes |
| 8 | app:rag.ollamaConnected_other | Ollama connected: {{count}} models available | Ollama 已连接：有 {{count}} 个模型可用 | Ollama connected: {{count}} models available | yes |
| 9 | audio:sttHint.parakeetV3 | Parakeet TDT 0.6B v3 transcribes 25 European languages only. Choose a multilingual Whisper model, Deepgram Nova-3, or Azure Speech for this language. | Parakeet TDT 0.6B v3 仅能转录 25 种欧洲语言。对于此语言，请选择多语言 Whisper 模型、Deepgram Nova-3 或 Azure Speech。 | Parakeet TDT 0.6B v3 can only transcribe 25 European languages. For this language, choose a multilingual Whisper model, Deepgram Nova-3 or Azure Speech. | yes |
| 10 | chat:store.settingNotSaved | A setting didn't save, so the question wasn't sent. Check it and ask again. | 有一项设置未能保存，所以问题没有发送。请检查后再提问。 | One setting failed to save, so the question was not sent. Check it and ask again. | yes |
| 11 | common:retention.willDeleteTranscripts | {{transcripts}} ({{lines}}) will be deleted. The meetings stay with their summary, notes and action items. | {{transcripts}}（{{lines}}）将被删除。会议及其摘要、笔记和行动项会保留。 | {{transcripts}} ({{lines}}) will be deleted. The meetings and their summaries, notes and action items are kept. | yes |
| 12 | common:hues.clay | Clay | 陶土色 | Clay (terracotta) | yes |
| 13 | liveNotes:store.mayStillRun | Notes may still be running. Try turning them off again. | 笔记可能仍在运行。请再试着关闭一次。 | The notes may still be running. Try switching them off once more. | yes |
| 14 | meetingTranscript:compare.header_other | {{number}} words differ ({{percent}}) | {{number}} 个词不同（{{percent}}） | {{number}} words differ ({{percent}}) | yes |
| 15 | models:manager.toast.addedFilesOnly | Added "{{name}}" (Files only). It reads recordings; it cannot be used live. | 已添加“{{name}}”（仅限文件）。它只读取录音，不能用于实时转录。 | Added "{{name}}" (Files only). It only reads recordings and cannot be used for live transcription. | yes |
| 16 | overlay:header.stealth.visibleAria | Visible in screen share. Click to hide ({{shortcut}}) | 屏幕共享中可见。点击以隐藏（{{shortcut}}） | Visible in screen share. Click to hide ({{shortcut}}) | yes |
| 17 | settings-translation:provider.opusMt.withCounts | {{models}} models · {{languages}} langs · Fully offline · Private | {{models}} 个模型 · {{languages}} 种语言 · 完全离线 · 私密 | {{models}} models · {{languages}} languages · fully offline · private | yes |
| 18 | talkingPoints:store.changedElsewhere | Changed in another window | 已在另一个窗口中更改 | Changed in another window | yes |
| 19 | wizard:ready.shortcutList.say | What to Say mode | “说什么”模式 | "What to say" mode | yes |
| 20 | settings-stt:apiKey.messages.keptCreds | Connection failed: existing credentials were kept | 连接失败：已保留现有凭据 | Connection failed: the existing credentials were kept | yes |

Delta score: 20/20 kept (100%). Target 95%.


## Full model review (3.4.0)

Date: 2026-12-04. This is a model review, not a native review: no native speaker was involved. Every key of the Simplified Chinese catalogs (6372 keys, 31 catalogs) was read against its English text by an Opus-class reviewer, in six slices of about 1,100 keys each, with the termbase (style, terms, Settings tab labels) next to it. The reviewers checked meaning, termbase and label use, register, plurals, placeholders, untranslated text, punctuation, and the length of tight labels. A reviewer could only change a string that was wrong, unnatural or against the termbase; shared wording and termbase disagreements were collected as doubts and decided centrally.

Result of the review slices: 6372 keys reviewed, 101 keys changed (1.6%). By category: meaning 7, term 13, grammar 9, punctuation 18, wording 54.

Central consistency pass (a script over the whole language, then a hand check):
- `未归档` (not archived) used for meetings that are not filed in any workspace became `未归入工作区`, so it no longer clashes with `已归档` (archived workspace): 8 strings.

Automatic checks after the changes: `node scripts/i18n-check.mjs --strict-literals` reports 0 errors and 100% of the English keys; the Settings tab labels named in running text were checked against `settings:nav.tabs` for every language (no wrong label left; the remaining hits are the same words used as ordinary nouns).

### Ten before and after examples

| # | Key | Category | English | Before | After |
|---|-----|----------|---------|--------|-------|
| 1 | `help:echoCancellation.body` | meaning | Removes the sound from your speakers out of your microphone, so the other side is not heard twice. It matters most when you do not wear headphones. | 把扬声器的声音从你的麦克风中去除，这样对方就不会听到两遍。不戴耳机时作用最明显。 | 把扬声器的声音从你的麦克风中去除，这样对方的声音就不会被听到两遍。不戴耳机时作用最明显。 |
| 2 | `backend:mcpCheck.headerMissing` | term | {{server}}: the saved value for the {{name}} header is missing. | {{server}}：{{name}} 标头的已保存值缺失。 | {{server}}：请求头 {{name}} 的已保存值缺失。 |
| 3 | `chat:start.lastAsked` | grammar | What did {{name}} last ask me for? | {{name}} 上次向我要什么？ | {{name}} 上次向我要了什么？ |
| 4 | `launcher:import.errors.future` | wording | The date is in the future. | 日期在未来。 | 该日期晚于当前时间。 |
| 5 | `audio:autoDetect.refusal` | punctuation | Auto-detect doesn't work with {{name}}, used for {{side}}. {{advice}} | 自动检测不适用于 {{name}}（用于{{side}}）。{{advice}} | 自动检测不适用于 {{name}}（用于“{{side}}”）。{{advice}} |
| 6 | `talkingPoints:conflict.useTheirs` | meaning | Use theirs | 采用对方的 | 采用另一版本 |
| 7 | `chatContext:strategy.ladder_agent` | term | A subscription agent starts from your instructions, pinned items and a list of your meetings with their dates and a line of summary. It then searches and reads the ful... | 订阅代理从你的说明、固定项目和一份会议列表（含日期和一行摘要）开始。回答之前，它会自行搜索并读取完整的转录文本和你的文件夹。 | 订阅代理从你的指令、固定项目和一份会议列表（含日期和一行摘要）开始。回答之前，它会自行搜索并读取完整的转录文本和你的文件夹。 |
| 8 | `launcher:view.saveFailed` | grammar | Couldn't finish saving the meeting, so the new meeting was not started | 无法完成保存会议，因此没有开始新会议 | 会议未能保存完成，因此没有开始新会议 |
| 9 | `settings-stt:whisperApi.endpoint.help` | wording | Where your audio is sent. Leave it empty to use OpenAI; a server on your own network keeps audio off the internet. | 你的音频发送到哪里。留空则使用 OpenAI；使用你自己网络上的服务器可让音频不上互联网。 | 你的音频发送到哪里。留空则使用 OpenAI；使用你自己网络上的服务器可让音频不经过互联网。 |
| 10 | `overlay:noTranscript.body` | punctuation | NexQ has heard {{seconds}}s of audio, but {{provider}} hasn't returned any text. | NexQ 已听到 {{seconds}} 秒的音频，但没有收到“{{provider}}”返回的任何文本。 | NexQ 已听到 {{seconds}} 秒的音频，但 {{provider}} 尚未返回任何文本。 |

### What a native speaker should look at first

- Spacing around placeholders: the catalog dominantly spaces placeholders from Chinese (1236 vs 66). I left the tight ones whose value is Chinese text ({{what}} in app:storeRecovery.restored/reset, {{label}} in app:select.filterLabel and app:modelPicker.filterLabel), because a space around a Chinese insert renders as 包含 你的设置 的文...
- `app:scope.chip.default`: 操作默认 for 'Action default' is terse and reads unnatural; the same string is in overlay:contextScope.option.default. Suggest 按操作默认 or 操作默认值, changed in both places together.
- `app:app.transcriptLinesUnsaved_other`: 'Press End again' is 请再次点击“结束” here but 请再按一次“结束” in app:meeting.drainFailed and app:meeting.closeFailed. Both are fine; pick one wording across the catalog.
- Agent vs proxy: the catalog uses 代理 for 'agent' (subscription agent, 由代理读取, about 39 hits) but the termbase has cli_agent = CLI 智能体 and proxy = 代理. Two concepts share one word. Suggest 智能体 for every AI agent (订阅智能体, 由智能体读取) and keep 代理 only for the network proxy; needs a central decision.
- Placeholder spacing: the catalog deliberately leaves no space when the placeholder value is Chinese ({{trash}} 回收站, {{lang}}, {{what}} 配置, {{layer}}, help {{label}}, {{recordings}}/{{meetings}} ending in a Chinese noun). This matches clreq (spaces only next to Latin/digits), so I left them (common:retention.*, calllog:panel.t...
- `calendar:where.google`: Google Calendar zh-CN UI names: I believe Google uses “我的日历的设置” and “集成日历” (not “我的日历设置”/“整合日历”). A native check against the live Google UI is advised; suggested: 依次选择“设置”，在“我的日历的设置”下选择该日历，再选择“集成日历”。
- `meeting:notes.undo`: Code passes an internal English label lowercased as {{what}} (NotesTab.tsx:96 uses notes.undo for every case; LiveNotesPanel.tsx:123 for non-standard labels), so zh-CN shows e.g. '撤销 delete'. Map labels to translated keys (undo.edit/add/delete/change) in code.
- `launcher:prompt.startAs`: 开始为 is a literal 'start as' and reads oddly above a list of meeting types. Suggest 以此类型开始 or 开始类型; left unchanged because the right word depends on the option list.
- `overlay:contextScope.option.default`: 操作默认 is terse and reads like a noun compound; suggest 按操作默认 (each action's own default).
- `settings-stt:dualPass.fast.label`: "遍" used as a noun (快速遍间隔, 快速遍, 校正遍 in dualPass.fast.label/help and correction.help) reads awkwardly. Suggest 快速识别间隔 / 快速识别 / 校正识别 across those keys; left unchanged because it is a recurring term.
- `settings-sources:intro`: EN: intro, guide.notes.slow.body and folder.switchHelp refer to the "Notes pill", but the pill is titled Knowledge (app:pills.knowledge.title, zh 知识). zh follows EN with “笔记”. If EN is changed to Knowledge, zh should use “知识” in those three keys.
- `settings-cli:outdated.in`: {{where}} is either 终端 or the literal PowerShell, so "在{{where}}中：" renders "在PowerShell中：" without the required space, while adding spaces gives "在 终端 中：". Consider passing a Chinese word for PowerShell too, or rephrasing (e.g. "{{where}}：").
- `workspace:allWorkspaces.notFiled`: Not filed = 未归档 collides with Archived = 已归档 in the same list (workspace.json, stats.json rail, unfiled list labels). 未归档 reads as 'not archived'. Suggest 未归入工作区 (or short 未分配) across all Not filed keys centrally.
- `settings:detection.startAs.label`: 开始为 is a calque of 'Start as' (shared with launcher:startAs). It picks a scenario; suggest 起始场景 or 开始时使用, changed centrally in both keys.
