# zh-CN back-translation check (website and docs)

Sample: 40 landing page strings (every 17th key of the sorted flat key list of `website/src/i18n/en.ts`, 684 keys in total) and 10 sentences from the 6 translated docs. Each Chinese text was back-translated from the Chinese alone before the English source was compared for meaning.

## Landing page

| # | Key | English | zh-CN | Back-translation | Kept |
|---|---|---|---|---|---|
| 1 | after.ask.answer | She asked whether you can do a second round with the CTO next week. | 她问你下周能不能与 CTO 进行第二轮。 | She asked you whether you could do a second round with the CTO next week. | yes |
| 2 | after.features.summary.title | Summary | 摘要 | Summary | yes |
| 3 | after.log.askLabel | Ask meeting | 询问会议 | Ask the meeting | yes |
| 4 | after.tabs.ai | AI Log | AI 日志 | AI log | yes |
| 5 | ai.apps.intro | Claude Desktop, Claude Code, Cursor, Codex and OpenCode can search your meetings and read summaries and transcripts, through a small MCP server that comes with NexQ. “What did we decide about pricing last week?” | Claude Desktop、Claude Code、Cursor、Codex 和 OpenCode 可以通过 NexQ 自带的一个小型 MCP 服务器，搜索你的会议并读取摘要和转录文本。“上周我们对定价做了什么决定？” | Claude Desktop, Claude Code, Cursor, Codex and OpenCode can, through a small MCP server bundled with NexQ, search your meetings and read summaries and transcripts. "What did we decide about pricing last week?" | yes |
| 6 | ai.claude.guideLink | Claude subscription guide | Claude 订阅指南 | Claude subscription guide | yes |
| 7 | ai.claude.statShort | <1 s | <1 秒 | <1 s | yes |
| 8 | ai.counts.llm | {n} AI providers | {n} 个 AI 提供商 | {n} AI providers | yes |
| 9 | ai.positions.keys.label | Your cloud keys | 你自己的云端密钥 | Your own cloud keys | yes |
| 10 | ai.positions.plan.detail | Claude, ChatGPT, or the providers you use in OpenCode. You still pick any speech engine, so keep it on-device if the audio should stay home. You sign in inside each provider’s own tool. | Claude、ChatGPT，或你在 OpenCode 中使用的提供商。语音引擎仍可任选，所以如果音频要留在本地，就用设备端引擎。你在每个提供商自己的工具里登录。 | Claude, ChatGPT, or the providers you use in OpenCode. The speech engine is still your choice, so if the audio should stay local, use an on-device engine. You sign in inside each provider's own tool. | yes |
| 11 | ai.shortNotes.ORT Streaming | includes Nemotron | 含 Nemotron | includes Nemotron | yes |
| 12 | call.a.lede | Each side is transcribed on its own, so you can speak English while they speak Spanish and switch either language from the overlay. | 双方分别转录，所以你可以说中文，对方说西班牙语，并随时在悬浮窗中切换任何一方的语言。 | The two sides are transcribed separately, so you can speak Chinese while the other side speaks Spanish, and switch either side's language in the overlay at any time. | yes |
| 13 | call.d.fact3 | The Knowledge and Tools pills decide what an answer you ask for may use. Knowledge starts on and Tools start off. A lookup can add a few seconds, and automatic answers never use them. | “知识”和“工具”这两个标签决定你发起的回答可以用什么。“知识”默认开启，“工具”默认关闭。查找可能多花几秒，自动回答从不使用它们。 | The "Knowledge" and "Tools" pills decide what an answer you start may use. Knowledge is on by default, Tools off by default. A lookup may take a few extra seconds, and automatic answers never use them. | yes |
| 14 | common.skipToContent | Skip to content | 跳到正文 | Skip to the main text | yes |
| 15 | compare.note | Competitor details are from each vendor’s own pages on 24 November 2026 and change over time, so check each vendor’s own page. “Fully local option” for NexQ means choosing an on-device speech engine and a local model. | 竞品的细节来自各厂商自己的页面，时间为 2026 年 11 月 24 日，之后可能变化，请以各厂商自己的页面为准。NexQ 的“可完全本地运行”指选择设备端语音引擎和本地模型。 | The competitors' details come from each vendor's own pages, dated 24 November 2026, and may change afterwards, so go by each vendor's own page. NexQ's "fully local option" means choosing an on-device speech engine and a local model. | yes |
| 16 | docs.reportProblem | Report a problem | 报告问题 | Report a problem | yes |
| 17 | download.otherBuilds | Other builds and checksums | 其他版本和校验和 | Other builds and checksums | yes |
| 18 | faq.items[13].a | NexQ’s own screens come in English, German, Spanish, French, Brazilian Portuguese, Simplified Chinese, Japanese and Russian. Everything except English is marked Preview: the translation was made by machine and a native speaker has not reviewed it yet, so some wording may be off. Pick one in Settings, General, Language. It switches at once, needs no restart and never touches a running meeting. License and privacy text stays in English. The language you speak in a meeting is a separate setting for each side. | NexQ 自己的界面有英语、德语、西班牙语、法语、巴西葡萄牙语、简体中文、日语和俄语版本。除英语外都标为“预览”：这些翻译由机器完成，还没有母语者审阅，所以有些措辞可能不够准确。在“设置 → 常规 → 语言”中选择即可。它会立即切换，无需重启，也不会影响正在进行的会议。许可证和隐私文本仍保持英文。你在会议中说的语言是另一项设置，双方各有各的。 | NexQ's own screens come in English, German, Spanish, French, Brazilian Portuguese, Simplified Chinese, Japanese and Russian. Everything except English is marked "Preview": these translations were made by machine and no native speaker has reviewed them yet, so some wording may be inexact. Choose it under Settings → General → Language. It switches immediately, needs no restart and does not affect a meeting in progress. License and privacy text stays in English. The language you speak in a meeting is a separate setting, one for each side. | yes |
| 19 | faq.items[20].q | Do I need an API key? | 我需要 API 密钥吗？ | Do I need an API key? | yes |
| 20 | faq.items[3].a | Not with the settings a new install starts with: both sides are set to Parakeet, which runs on your computer once you download its model. If you pick an online engine such as Deepgram or Web Speech, your audio goes to that service. With an on-device speech engine such as Parakeet and a local model through Ollama or LM Studio, audio, transcripts and answers stay on your machine. A cloud provider receives what you send it, and Web Speech and Windows Speech send your microphone audio online even though they need no key. Live notes, the brief and memory suggestions send the transcript to the model you pick for them, and so do Auto-Summary and AI titles (both can be switched off in Settings, General). Searching your files and meetings for the workspace chat happens on your computer. Meetings are stored in a local database on your computer, and API keys sit in the system credential store (Windows Credential Manager, or Keychain on a Mac). Recordings and transcripts stay until you remove them or pick a period to keep them, from a year down to a day. If your network needs a proxy, NexQ can use it. | 新安装时的默认设置下不会：双方都设为 Parakeet，下载模型后它就在你的电脑上运行。如果你选了 Deepgram 或 Web Speech 这类在线引擎，你的音频会发送给该服务。使用 Parakeet 这类设备端语音引擎，并搭配通过 Ollama 或 LM Studio 运行的本地模型，音频、转录文本和回答都留在你的电脑上。云端提供商会收到你发给它的内容；Web Speech 和 Windows Speech 虽然不需要密钥，也会把你的麦克风音频发送到网上。实时笔记、简报和记忆建议会把转录文本发送给你为它们选的模型，自动摘要和 AI 标题也一样（两者都可以在“设置 → 常规”中关闭）。为工作区聊天搜索你的文件和会议，是在你的电脑上完成的。会议保存在你电脑上的本地数据库里，API 密钥放在系统凭据存储中（Windows 凭据管理器，Mac 上是钥匙串）。录音和转录文本会一直保留，直到你删除它们，或者选定保留期限（从一年到一天）。如果你的网络需要代理，NexQ 可以使用。 | Not under the default settings of a new install: both sides are set to Parakeet, which runs on your computer once the model is downloaded. If you choose an online engine such as Deepgram or Web Speech, your audio goes to that service. With an on-device speech engine such as Parakeet and a local model run through Ollama or LM Studio, audio, transcripts and answers stay on your computer. A cloud provider receives what you send it; Web Speech and Windows Speech, although they need no key, also send your microphone audio online. Live notes, the brief and memory suggestions send the transcript to the model you chose for them, and so do auto-summary and AI titles (both can be turned off under Settings → General). Searching your files and meetings for workspace chat is done on your computer. Meetings are stored in a local database on your computer, API keys in the system credential store (Windows Credential Manager, Keychain on a Mac). Recordings and transcripts are kept until you delete them or set a retention period (from a year down to a day). If your network needs a proxy, NexQ can use it. | yes |
| 21 | finalCta.lede | Free, open source, and no bot joins your call. Windows, Mac and Linux. | 免费、开源，没有机器人加入你的通话。支持 Windows、Mac 和 Linux。 | Free, open source, no bot joins your call. Supports Windows, Mac and Linux. | yes |
| 22 | hero.downloadMac | Download for Mac | 下载 Mac 版 | Download the Mac version | yes |
| 23 | hero.sampleConversation | Sample conversation | 示例对话 | Sample conversation | yes |
| 24 | hotkeys.shorten.action | Shorten | 精简 | Shorten (condense) | yes |
| 25 | madeFor.readGuideFor | for {name} | ：{name} | : {name} | no (weaker than "for {name}"; fixed, see below) |
| 26 | nav.workspaces | Workspaces | 工作区 | Workspaces | yes |
| 27 | overlay.aria.questions | Detected questions | 检测到的问题 | Detected questions | yes |
| 28 | overlay.convo.b2 | I treat speed as a design problem too. | 我也把速度当作设计问题来对待。 | I also treat speed as a design problem. | yes |
| 29 | overlay.modes.FollowUp.name | Follow-up | 追问 | Follow-up (ask a follow-up) | yes |
| 30 | overlay.services.them | THEM | 对方 | The other side | yes |
| 31 | overlay.ui.emptyTap | Tap Assist for AI assistance | 点按“协助”获取 AI 协助 | Tap "Assist" for AI assistance | yes |
| 32 | overlay.ui.them | Them | 对方 | The other side | yes |
| 33 | privacy.rows.code.link | The code on GitHub | GitHub 上的代码 | The code on GitHub | yes |
| 34 | privacy.rows.storage.h | Stored on your machine. | 存在你的机器上。 | Stored on your machine. | yes |
| 35 | providers.notes.llm.OpenCode | Beta, Windows only. Uses the provider accounts or keys you already gave OpenCode, with the models you pick. It keeps nothing of your meeting. | 测试版，仅限 Windows。使用你已提供给 OpenCode 的提供商账号或密钥，以及你选的模型。它不会保留你会议的任何内容。 | Beta, Windows only. Uses the provider accounts or keys you have already given OpenCode, and the models you pick. It keeps nothing of your meeting. | yes |
| 36 | releases.newer | Newer release | 较新的版本 | Newer version | yes |
| 37 | releases.oneLiners.2.37.0 | Click the tray icon to bring NexQ back. | 点击托盘图标就能让 NexQ 回来。 | Click the tray icon and NexQ comes back. | yes |
| 38 | releases.showFewer | Show fewer releases | 显示较少的版本 | Show fewer versions | yes |
| 39 | workspaces.lead.facts[1] | A meeting or a chat reads only its own workspace. It also reads General, or another workspace, only when you choose. <strong>Keep separate</strong> shuts a workspace off in both directions. | 会议或聊天只读取自己所在的工作区。只有你选择时，它才会读取“常规”或另一个工作区。<strong>独立保存</strong>会让一个工作区在两个方向上都被隔开。 | A meeting or chat reads only the workspace it is in. Only when you choose does it read General or another workspace. Keep separate isolates a workspace in both directions. | yes |
| 40 | workspaces.notes.facts[1] | The brief goes into your live answers while it is fresh. Recap and Follow-Up also carry a short outline of the notes. | 简报在新鲜时会进入你的实时回答。“回顾”和“追问”也会附带笔记的简短提纲。 | The brief goes into your live answers while it is fresh. Recap and Follow-up also carry a short outline of the notes. | yes |

## Docs

| # | File | English | zh-CN | Back-translation | Kept |
|---|---|---|---|---|---|
| 1 | getting-started.md | Nothing is sent to an online service unless you click it. | 除非你点击，否则不会有任何内容发送到在线服务。 | Nothing at all is sent to an online service unless you click it. | yes |
| 2 | audio-setup.md | A new recording is about 50 percent larger than one made by an earlier version. | 新录音比早先版本录的大约大 50%。 | A new recording is about 50% larger than one recorded by an earlier version. | yes |
| 3 | audio-setup.md | A voice signature is a list of numbers that describes a voice. It is not a recording and cannot be played. | 声纹是描述一个声音的一串数字。它不是录音，也无法播放。 | A voice signature is a string of numbers describing a voice. It is not a recording and cannot be played. | yes |
| 4 | ai-providers.md | Muting a channel closes its Cartesia stream, so muted time costs nothing. | 给一个通道静音会关闭它的 Cartesia 流，所以静音的时间不花钱。 | Muting a channel closes its Cartesia stream, so muted time costs no money. | yes |
| 5 | ai-providers.md | The OpenAI key is never sent to a custom server. | OpenAI 密钥绝不会发送给自定义服务器。 | The OpenAI key is never sent to a custom server. | yes |
| 6 | keyboard-shortcuts.md | They only trigger when no modifier keys (Ctrl, Alt, Meta, Shift) are held, and the same goes for the other action keys. | 它们只在没有按住修饰键（Ctrl、Alt、Meta、Shift）时触发，其他操作按键也是如此。 | They fire only when no modifier key (Ctrl, Alt, Meta, Shift) is held, and the other action keys are the same. | yes |
| 7 | keyboard-shortcuts.md | With Hide from screen share on, NexQ has no taskbar button, so the tray icon and Ctrl+B are the way back to it. | 开启**共享屏幕时隐藏**后，NexQ 没有任务栏按钮，所以托盘图标和 `Ctrl+B` 是回到它的方法。 | With Hide from screen share on, NexQ has no taskbar button, so the tray icon and Ctrl+B are the way back to it. | yes |
| 8 | troubleshooting.md | Don't delete nexq-before-workspaces.db in the app data folder. It is a copy of your data from before the upgrade, kept for 14 days. | 不要删除应用数据文件夹中的 `nexq-before-workspaces.db`。它是升级之前你的数据的副本，保留 14 天。 | Do not delete nexq-before-workspaces.db in the app data folder. It is a copy of your data from before the upgrade, kept for 14 days. | yes |
| 9 | troubleshooting.md | NexQ never picks a model for you, because the first one on OpenCode's list could be a key from your environment that bills you. | NexQ 从不替你选模型，因为 OpenCode 列表上的第一个，可能是来自你环境的、会向你计费的密钥。 | NexQ never picks a model for you, because the first one on OpenCode's list might be a key from your environment that bills you. | yes |
| 10 | README.md | New here? Read Getting started, then Audio setup and Choosing AI providers. Everything else is there when you need it. | 初次使用？请先读入门指南，再读音频设置和选择 AI 提供商。其余的内容，需要时再来查。 | First time? Read the getting started guide first, then audio setup and choosing AI providers. Look up the rest when you need it. | yes |

## Result

- Landing page: 39 of 40 kept on the first pass (97.5%).
- Docs: 10 of 10 kept (100%).
- Overall first pass: 49 of 50 (98%). After the fix below: 50 of 50.

## Fixed

- #25 `madeFor.readGuideFor`: the first version, `：{name}`, only read as a colon and a name after "Read the guide" for screen readers. It is now `（{name}场景）`, which reads "Read the guide (Interview scenario)".

## Notes

- The sample call is shown in Chinese for the "You" side and the first-person lines (the app's zh-CN catalog has no English sample), so `overlay.langs.you` is `ZH`; the two Spanish lines (`overlay.convo.a1`, `a3`) stay Spanish as the rules say.
- The old "Find speakers" and "Match voices" buttons no longer exist in the app. The docs describe 识别人员 with the zh-CN catalog strings of `meeting.json` `recognize.*` and `app.json` `jobs.*`; the version label stays "Speakers found on this PC" as the app stores it.
- Where the app catalog has two spellings (说话人 and 发言人, 人物 and 人员), the landing page and docs follow the one on the screen they name: 说话人 for the Speakers tab and card, 人物 for the People section, 识别人员 for the Recognize people button, 识别我命名过的人 for its switch.
