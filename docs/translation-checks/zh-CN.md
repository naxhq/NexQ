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
