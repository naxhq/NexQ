// zh-cn: the landing page copy in this language. Same keys as en.ts (the reference); see website/I18N.md for the rules.
// Translate the VALUES only. Keep {placeholders} and <b>/<a:name> markup as in English. No em dashes.
import type { Dict } from './types';

// ─── meta ───
const meta = {
  title: 'NexQ：适用于 Windows、Mac 和 Linux 的开源 AI 会议助手',
  /** At most 160 characters (90 for Japanese and Chinese), checked at build time. */
  description:
    '免费开源的会议助手，每位客户或每门课都有独立工作区。同时听到通话双方，依据你的笔记作答，无需机器人入会。',
  /** Alt text of the social card (og:image). */
  ogAlt: 'NexQ 社交卡片：标题“听到双方，依据你的笔记作答。”，上方是一条橙色声波，下方是一条绿色声波。',
};

// ─── nav ───
// The navbar. "Docs", "Guides" and "Download" come from HEADER_LABELS in data/docs-locales.mjs, so the
// site and the docs header always use the same words.
const nav = {
  call: '通话',
  workspaces: '工作区',
  ai: '你的 AI',
  after: '通话之后',
  privacy: '隐私',
  /** aria-label of the logo link. */
  home: 'NexQ 首页',
  /** aria-label of the main navigation. */
  main: '主导航',
  /** aria-label of the phone menu button. */
  menu: '菜单',
};

// ─── common ───
// Words used by more than one section. Section-specific words live in the section's own file.
// "Docs", "Guides" and "Download" in the header come from HEADER_LABELS (data/docs-locales.mjs).
const common = {
  starOnGitHub: '在 GitHub 上加星标',
  /** Read by screen readers after the star count: "12k stars". */
  stars: '个星标',
  /** The phone-width download button label (hero, final call to action). */
  getItShort: '获取 Windows、Mac 或 Linux 版',
  skipToContent: '跳到正文',
  /** aria-label of a release waveform (the picture of one version). {version} is e.g. 3.9.0. */
  waveform: 'v{version} 的版本声波',
};

// ─── footer ───
const footer = {
  /** Heading read by screen readers only. */
  title: '网站页脚',
  tagline: '适用于 Windows、Mac 和 Linux 的开源 AI 会议助手。',
  /** aria-label of the project links. */
  projectLinks: '项目链接',
  /** aria-label of the guides links. */
  guidesNav: '指南',
  links: {
    userGuide: 'GitHub 上的用户指南',
    changelog: '更新日志',
    releases: '版本发布',
    github: 'GitHub',
    license: 'MIT 许可证',
    contributing: '参与贡献',
    issues: '问题反馈',
  },
  /** {year} is the current year. */
  copyright: '© {year} Vahid Alizadeh 及贡献者',
};

// ─── langPicker ───
// The language picker in the navbar and in the docs header. Language names are written in their own
// language and live in data/docs-locales.mjs (LOCALES), not here.
const langPicker = {
  /** The button's accessible name, and the list's label. */
  label: '语言',
};

// ─── banner ───
// The suggestion shown on an English page to a visitor whose browser prefers another language, in THAT language
// (each language's file holds its own sentence: "Diese Seite gibt es auch auf Deutsch."). The English values
// below are never shown; they are the reference the other languages are checked against. Write the sentence
// without a placeholder, in the natural grammar of the language.
const banner = {
  /** One sentence: this page also exists in this language. */
  message: '本页面也有简体中文版。',
  /** The link text that opens it. */
  open: '查看简体中文版',
  /** aria-label of the dismiss (x) button. */
  dismiss: '关闭',
  /** aria-label of the banner. */
  label: '语言建议',
};

// ─── docs ───
// Notices on translated docs pages (src/docs/PageTitle.astro). The docs themselves are
// docs/user-guide/i18n/<code>/*.md; the sidebar group names are in data/docs-nav.mjs.
const docs = {
  /** The quiet line under the title of a translated page. */
  translatedNotice: '本页由 AI 辅助从英文翻译而来，以英文为准。',
  /** Link text to the same page in English. */
  readEnglish: '阅读英文页面',
  /** Link text to GitHub's "new issue" form. */
  reportProblem: '报告问题',
  /** Shown when the English page changed after the translation was made. */
  outdatedNotice: '自本翻译完成后，英文页面已有更新。',
};

// ─── faq ───
// The FAQ section and its FAQPage structured data (Layout.astro) read this one list, so they always agree.
// Plain text only (the JSON-LD answer is the same string). Provenance comments say which doc each answer comes from.
const faq = {
  title: '大家最先会问的问题。',
  /** {docs} is the docs home. */
  lede: '还有别的问题？<a:docs>文档</a>里讲得更细。',
  items: [
    {
      q: 'NexQ 真的免费吗？',
      a: '是的。NexQ 以 MIT 许可证开源，没有订阅，也没有功能限制。如果你选用 OpenAI 或 Deepgram 这类云端提供商，由该提供商直接向你收费。本地引擎和模型不花钱。',
    },
    {
      q: '会有机器人加入我的会议吗？',
      a: '不会。NexQ 运行在你的电脑上，收听你的麦克风和系统音频，所以无论 Zoom、Teams、Google Meet 还是其他应用都能用，不会多出一个参会者。请遵守适用于你的录音和同意规定。',
    },
    {
      q: '什么是工作区？',
      a: '一个有名字的地方，专门放某位客户、某门课或某个项目的会议、聊天和文件。每个工作区都有自己的资料库（文档、笔记、文件夹和工具），以及自己的指令、谈话要点和记忆。会议或聊天只读取自己所在的工作区，只有你选择时才会读取“常规”或其他工作区。“独立保存”会让一个工作区在两个方向上都与其他工作区隔开。你一开始有一个叫“常规”的工作区。',
    },
    // docs/user-guide/getting-started.md "The first-run setup" (local first, Parakeet for both sides), audio-setup.md "Speakers" (the voice model runs on this PC).
    {
      q: '我的音频会离开我的电脑吗？',
      a: '新安装时的默认设置下不会：双方都设为 Parakeet，下载模型后它就在你的电脑上运行。如果你选了 Deepgram 或 Web Speech 这类在线引擎，你的音频会发送给该服务。使用 Parakeet 这类设备端语音引擎，并搭配通过 Ollama 或 LM Studio 运行的本地模型，音频、转录文本和回答都留在你的电脑上。云端提供商会收到你发给它的内容；Web Speech 和 Windows Speech 虽然不需要密钥，也会把你的麦克风音频发送到网上。实时笔记、简报和记忆建议会把转录文本发送给你为它们选的模型，自动摘要和 AI 标题也一样（两者都可以在“设置 → 常规”中关闭）。为工作区聊天搜索你的文件和会议，是在你的电脑上完成的。会议保存在你电脑上的本地数据库里，API 密钥放在系统凭据存储中（Windows 凭据管理器，Mac 上是钥匙串）。录音和转录文本会一直保留，直到你删除它们，或者选定保留期限（从一年到一天）。如果你的网络需要代理，NexQ 可以使用。',
    },
    // docs/user-guide/configuration.md "Keeping recordings and transcripts" (L100-126).
    {
      q: 'NexQ 会把我的录音保留多久？',
      a: '默认永久保留，除非你另行选择。在“设置 → 常规”中，录音和转录文本各有自己的期限：1 年、3 个月、1 个月、1 周或 1 天。过期的录音会移到回收站，可以还原；过期的转录文本会被删除，而会议仍保留标题、摘要和笔记。会议上的“保留”按钮可以保护它不受这些清理影响。NexQ 在保存较短的期限之前，会先统计将被清除的内容，并请你确认。',
    },
    // docs/user-guide/configuration.md "Network and proxy" (L19-42).
    {
      q: '我能在公司代理后面使用 NexQ 吗？',
      a: '可以。在“设置 → 常规 → 网络”中选择“系统”（默认，遵循你的 Windows 代理和 HTTPS_PROXY 变量）、“不使用代理”，或使用 http、https 或 socks5 地址的“手动”。它涵盖 AI、语音和翻译服务、更新下载，以及 NexQ 启动的订阅工具，“测试连接”可以显示是否可用。你自己电脑上的 Ollama 和 LM Studio 从不使用代理。Web Speech、Azure MAI Streaming 和更新说明只遵循 Windows 的代理设置，也不支持代理自动配置脚本（PAC、WPAD）。',
    },
    // docs/user-guide/vocabulary.md "Add terms", "Which providers use it", "Not supported", "Import and export a CSV".
    {
      q: '我能教 NexQ 认识我常用的名称和术语吗？',
      a: '可以。在“设置 → 会议 → 词汇表”中添加人名、产品名和行话，可用于所有会议或某一个工作区，也可以导入 CSV。这份列表会发送给 Deepgram（Nova-3 和 Flux）、Groq Whisper、Whisper API 和本地 Whisper，也会发送给撰写你的回答和摘要的 AI，所以即使转录文本听错了，摘要里的名字也能拼对。Azure Speech、Azure MAI Streaming、Cartesia、Web Speech、Windows Speech，以及 Parakeet 和 Sherpa 这类设备端流式模型无法使用它。词汇表有助于识别，但不能强制识别，改动从你的下一场会议开始生效。顶部的“当前使用情况”会说明每一方如何使用它。',
    },
    // docs/user-guide/other-ai-apps.md "What to know first", "Choose which workspaces they can read", "What the other app can do".
    {
      q: 'Claude Desktop 或 Cursor 能读取我的会议吗？',
      a: '如果你打开开关，可以。NexQ 自带一个小型 MCP 服务器，让 Claude Desktop、Claude Code、Cursor、Codex 和 OpenCode 搜索你的会议，并读取摘要和转录文本。它默认关闭，要在设置中开启；它只能读取，你还可以把范围限制在你选的工作区。NexQ 关闭时它也能工作。该应用读到的内容会成为你与它对话的一部分，因此会发送给该应用自己的 AI 服务。',
    },
    // docs/user-guide/import-recordings.md ("Add a recording", "What it reads", "Who transcribes it", "Privacy"), transcript-versions.md.
    {
      q: '我能添加在别处录好的录音吗？',
      a: '可以。在工作区的会议列表中选择“添加录音”，或把音频或视频文件拖到 NexQ 窗口上。它会成为一场带转录文本、摘要和搜索的过往会议，并在你工作时于后台运行。你可以选择电脑上的引擎或云端引擎：用电脑上的引擎，录音不会离开你的电脑；云端引擎会收到整个文件。最长可处理 6 小时的录音。之后你可以用另一个引擎重新转录，保留每一个版本，并逐词比较其中两个。',
    },
    // docs/user-guide/audio-setup.md "Speakers" (Tell speakers apart, off by default), "Recognize people" (Recognize people I've named, off by default; what is stored, and where;
    // Forget; Deepgram Nova names the lines and the voice model only matches them), "Speakers in a past meeting".
    {
      q: 'NexQ 能分辨谁在说话，并记住人吗？',
      a: '可以，靠“设置 → 说话人和人员”中的两个开关，它们默认都是关的。“区分说话人”会把对方的人标为说话人 1、说话人 2 等：Deepgram Nova 在线完成，大多数其他引擎则由一个 28 MB 的语音模型在你的电脑上完成。“识别我命名过的人”更进一步。你给一位说话人改一次名，NexQ 就会为这个人保存一份声纹，之后的会议里它可以直接叫出名字，或者给出带问号的建议名字，比如“John？”，由你确认或否定。你自己输入的名字绝不会被更改。如果你输入的名字有两个人共用，NexQ 会问你指的是哪一个，比如“和 Weekly sync 里的 Jack 是同一个人吗？”。声纹是一串数字，不是录音，也无法播放。它只保存在你的电脑上，绝不会发送给 Deepgram 或 AI 模型，导出、搜索、聊天和 MCP 服务器也都不会包含它。在“设置 → 说话人和人员 → 人物”中，你可以重命名、合并或忘掉某一个人，也可以忘掉所有人。把 Deepgram 作为引擎时，Deepgram 仍会收到音频来生成转录文本，而你电脑上的语音模型只负责把它的说话人与你的人物对应起来。“识别我命名过的人”需要语音模型，因此在 Web Speech 或 Windows Speech 下不可用。匹配只是猜测，换一个房间或麦克风可能会让匹配变少。',
    },
    // docs/user-guide/audio-setup.md "Speakers in a past meeting"; import-recordings.md "Who transcribes it"; transcript-versions.md.
    {
      q: '已有的会议也能加上说话人吗？',
      a: '可以，前提是 NexQ 还保存着它的录音。开启“识别我命名过的人”后，打开该会议的“说话人”选项卡，点击“识别人员”。如果会议还没有说话人，NexQ 会用语音模型在你的电脑上收听已保存的录音，区分各个声音，并把结果保存为名为“Speakers found on this PC”的新转录版本。然后它会把每个声音与你命名过的人比对，核对界面“这场会议里谁说过话？”会显示它认为谁是谁。在你点击“保存名称”之前不会保存任何内容，之后还可以用“撤销”撤回。文字保持不变，你自己的行和你重命名过的说话人都不会被改动，原来的版本仍在“版本”下，需要时可以找回。任何内容都不会离开你的电脑。它适用于没有说话人信息的会议、导入的录音，或用不区分说话人的引擎重新转录的会议。如果“区分说话人”已开启、语音模型已下载，而转录文本里没有说话人，导入或重新转录之后也会自动区分说话人。',
    },
    // docs/user-guide/interview-copilot.md (question detection), docs/contributing-question-detection.md; src-tauri/resources/question-packs (en stable, the other five preview).
    {
      q: 'NexQ 能识别英语以外语言的问题吗？',
      a: '可以。没有问号时，NexQ 会识别英语、德语、西班牙语、法语、巴西葡萄牙语和俄语的疑问词和句式开头，双方各按自己的转录语言所用的词来判断。中文和日语的问题同样能识别。另外五份新词表在母语者审核之前都标为预览，偶尔漏掉一个问题也不奇怪。任何人都可以添加一种语言：贡献者指南里说明了方法，不需要写 Rust 代码。',
    },
    // docs/user-guide/audio-setup.md "Listen to: what \"Them\" hears" and "One app" (3.4.0: one Listen to row; 3.3.0: the feature).
    {
      q: 'NexQ 能只收听某一个应用吗？',
      a: '在 Windows 11（版本 20348 或更高）上可以。在“设置 → 音频和设备”中，“对方”卡片有一行“收听”：电脑声音、单个应用或麦克风。选“单个应用”时，你可以选 NexQ 自动找到的通话应用，或列表中的任何应用，这样音乐和通知声就不会进入转录文本。浏览器会作为一个整体被采集，其中每个标签页都算在内。你的麦克风不受影响，macOS 上暂时还没有这个功能。',
    },
    // docs/user-guide/configuration.md "Language" (L18); Russian from CHANGELOG.md 3.4.0 and src/i18n/locales/ru/language.json (Preview), not yet in the guide.
    {
      q: 'NexQ 有我的语言版本吗？',
      a: 'NexQ 自己的界面有英语、德语、西班牙语、法语、巴西葡萄牙语、简体中文、日语和俄语版本。除英语外都标为“预览”：这些翻译由机器完成，还没有母语者审阅，所以有些措辞可能不够准确。在“设置 → 常规 → 语言”中选择即可。它会立即切换，无需重启，也不会影响正在进行的会议。许可证和隐私文本仍保持英文。你在会议中说的语言是另一项设置，双方各有各的。',
    },
    // docs/user-guide/calendar.md ("What it does", "Add a calendar", "Privacy").
    {
      q: 'NexQ 能读取我的日历吗？',
      a: '可以，通过你粘贴的日历私密链接（ICS），所以你不需要登录任何账号。当你在某个日程前后开始会议时，会议会采用该日程的标题，并记住受邀的人。主屏幕会显示你的下一场会议，带有 Zoom、Teams、Google Meet、Webex、GoTo、Whereby 和 Jitsi 链接的“加入”按钮。你最多可以添加 5 个日历。NexQ 只读取：它不发送提醒，也不会向你的日历写入任何内容。链接不会出现在你的设置文件和日志里，唯一发出的是对日历文件的请求，发往你粘贴的地址。',
    },
    // docs/user-guide/keyboard-shortcuts.md "Hotkey Configuration" (L9); src/hooks/useGlobalShortcut.ts.
    {
      q: '我能把 Ctrl+M 或 Ctrl+B 还给别的应用吗？',
      a: '可以。无论在哪个应用中，NexQ 都用 Ctrl+M（Mac 上是 Cmd+M）开始或结束会议，用 Ctrl+B 在悬浮窗和仪表板之间切换，用 Ctrl+, 打开设置。这些按键不能更改，但每个都有一个开关可以关闭，这样其他应用就能拿回这个按键。',
    },
    {
      q: '我能跨所有会议提问吗？',
      a: '可以，在一个工作区之内。工作区聊天会在你的电脑上搜索该工作区的会议、文档和文件夹，把最匹配的内容发送给你选的模型，并为每条回答标明来源。点击来源即可打开会议并定位到那一刻。它绝不会读取其他工作区的会议。',
    },
    {
      q: '实时笔记和简报要花钱吗？',
      a: '两者默认都是关的，开启后各自使用独立的模型，并对每场会议设有上限（默认 12 万 Token）。用 API 提供商时，费用由你的提供商收取；用 Claude 或 ChatGPT 套餐时，占用你的套餐额度；用 Ollama 或 LM Studio 时，在你的电脑上运行。',
    },
    {
      q: '我共享屏幕时，别人能看到 NexQ 吗？',
      a: '开启“共享屏幕时隐藏”后，悬浮窗仍显示在你的屏幕上，但不会出现在屏幕共享、录制和截图中。在 Windows 10 版本 2004 或更高版本上，常用工具都有效。在 macOS 14 及更高版本上，一些使用 ScreenCaptureKit 的录屏工具仍可能拍到 NexQ，所以请先试共享一次。请确认你所在的通话允许使用 NexQ。',
    },
    {
      q: '支持哪些平台？',
      a: 'Windows 10 和 11（x64），采用按用户安装的安装程序，不需要管理员权限。Apple Silicon 上的 macOS 12.3 或更高版本以及 Linux（x86_64）提供测试版。暂不支持 Intel Mac，欢迎贡献。在 Windows、macOS 14 或更高版本以及 Linux 上，NexQ 可以注意到通话并提示开始。',
    },
    {
      q: '我需要 API 密钥吗？',
      a: '不需要。Web Speech 和设备端引擎不需要密钥，Ollama 或 LM Studio 可以在本地写出回答。如果你已经订阅了 Claude 或 ChatGPT，NexQ 可以通过提供商自己的命令行工具（Claude Code 或 Codex）使用该套餐，同样不需要 API 密钥。',
    },
    // docs/user-guide/ai-providers.md L134 (Codex on macOS: PATH, ~/.local/bin, /opt/homebrew/bin, /usr/local/bin).
    {
      q: '我能使用我的 ChatGPT 套餐吗？',
      a: '可以，处于测试阶段。安装 Codex，在设置中登录一次，然后在那里选择“快速”和“深度”模型。NexQ 每次启动都会读取它当前的模型列表。在 Mac 上，NexQ 会在你的 PATH 和常见安装文件夹中查找 Codex，所以即使你从访达或程序坞打开 NexQ 也能找到。它运行时不执行命令、不写文件、不搜索网页，只能访问你添加的笔记文件夹和工具，因此同样的“个人来源”可以配合你的 Claude 和 ChatGPT 套餐使用。要用 Gemini，请添加 Google AI Studio 的 API 密钥。截图和粘贴的图片仍然需要 Claude。',
    },
    {
      q: 'Claude 订阅选项是怎么工作的？',
      a: 'NexQ 在你的电脑上启动官方的 claude 命令行工具，关闭它的工具，并让它在一个空的私有文件夹中运行。你在 Claude 自己的工具里登录，所以 NexQ 永远看不到你的凭据。它唯一能访问的，是你在“个人来源”下添加的笔记文件夹和工具，并且每次回答都由你决定是否使用它们。它从你的笔记和工具中读到的内容会发送给 Anthropic，和转录文本一样。用量计入你的套餐。NexQ 会把 Claude 报告的数字作为估算值显示，如果 Claude 不可用，会切换到你选定的备用提供商。',
    },
    {
      q: '为什么 Windows 会显示 SmartScreen 警告？',
      a: 'NexQ 目前还没有代码签名，这在开源应用中很常见。点击“更多信息”，再点“仍要运行”。你也可以从源代码自行构建，因为全部代码都在 GitHub 上。更新使用 Ed25519 密钥签名，安装前会先验证。',
    },
    {
      q: '为什么我的 Mac 提示无法打开 NexQ？',
      a: 'macOS 测试版没有经过公证，所以 Gatekeeper 会拦截第一次启动。把 NexQ 拖进“应用程序”后，运行一次 xattr -cr /Applications/NexQ.app，再打开它。',
    },
    {
      q: '怎样安装 Linux 测试版？',
      a: '你需要 Ubuntu 24.04 或更高版本、Debian 13 或更高版本、Fedora 40 或更高版本，或者 glibc 2.39 及以上的其他系统。在发布页选择 AppImage、.deb 或 .rpm。使用 AppImage 时，先对它运行 chmod +x，再启动。只有 AppImage 会自动更新；.deb 或 .rpm 则在你安装较新的软件包时更新。NexQ 需要 PipeWire 来采集通话的另一方，还需要 GNOME Keyring 或 KWallet 这样的密钥环来保存你的 API 密钥。从屏幕读取文字需要 Tesseract，.deb 和 .rpm 软件包将它列为推荐依赖。在 GNOME 上，浏览器标签页中的通话在 Firefox 中能被检测到，在其他浏览器中只有当它们运行在 XWayland 下时才能检测到。只收听单个应用的功能在 Linux 上还没有。“共享屏幕时隐藏”在 KDE Plasma 6.6 或更高版本（Wayland）上可用；在其他桌面环境中，请改为共享单个窗口。',
    },
    {
      q: '更新到 3.0 后，我的会议会怎样？',
      a: 'NexQ 在第一次启动时升级它的数据库，并把旧数据库的副本保留 14 天。你的会议、文档、文件夹和工具都会进入“常规”，不会删除任何内容。如果升级无法完成，不会改动任何东西，NexQ 会继续把所有内容放在“常规”中工作，并在下次启动时再试一次。',
    },
    {
      q: '更新是怎么进行的？',
      a: 'NexQ 在后台检查 GitHub Releases，并悄悄下载新版本。准备好后，会出现一个标签，显示新增内容和“安装”按钮，或者在你下次退出时自动安装。它绝不会在会议期间安装。你可以在“设置 → 关于”中关闭自动更新，或跳过某个版本。',
    },
  ],
};

// ─── finalCta ───
const finalCta = {
  title: '带着准备走进你的下一场通话。',
  lede: '免费、开源，没有机器人加入你的通话。支持 Windows、Mac 和 Linux。',
  download: '下载 NexQ',
  /** After the version: v3.9.0 · MIT license. */
  license: 'MIT 许可证',
};

// ─── hero ───
// The top of the page: headline, download buttons, and the pinned "sample call" bar.
const hero = {
  /** `<br>` splits the headline in two lines. */
  title: '听到双方，<br>依据你的笔记作答。',
  sub: '一款运行在你电脑上的开源会议助手。它实时转录通话双方的话，按一下键就回答刚刚被问到的问题。每位客户、每门课或每个项目都有一个工作区，放它的会议、文件和笔记。没有机器人入会。可以用本地模型、任何 API，或你的 Claude 或 ChatGPT 套餐。',
  downloadWin: '下载 Windows 版',
  downloadMac: '下载 Mac 版',
  downloadLinux: '下载 Linux 版',
  watchDemo: '观看演示',
  /** The link goes to the releases page. */
  platforms: 'Windows 10 和 11、Apple Silicon 上的 macOS（测试版）、Linux x86_64（测试版）。<a:releases>其他版本</a>',
  proof: {
    ariaLabel: '概览',
    /** {n} is the number of speech engines, counted from the engine list. */
    engines: '<b>{n}</b> 个语音引擎',
    /** {n} is the number of AI providers. */
    providers: '<b>{n}</b> 个 AI 提供商',
    bots: '通话里有 <b>0</b> 个机器人',
    license: '<b>MIT</b> 许可证',
  },
  /** The bar under the pinned overlay. {version} is the release the waveform stands for. */
  waveLabel: '示例通话的音频，即 v{version} 的版本声波。橙色是对方，绿色是你。',
  sampleConversation: '示例对话',
  pause: '暂停示例',
  assist: '协助',
  /** What the page tells you (and screen readers) as the demo moves. {question} and {text} come from the sample. */
  live: {
    wait: '正在收听通话',
    hold: '已捕捉到问题。点击“协助”或按空格键。',
    holdTouch: '已捕捉到问题。点按“协助”。',
    run: '正在回答',
    done: '试试其他操作，或在悬浮窗中按数字键 1 到 5。',
    doneTouch: '在悬浮窗中试试其他操作。',
    questionDetected: '检测到问题：{question}',
    answerSpoken: '{label}回答：{text}',
  },
};

// ─── call ───
// "Scroll through one call": the five moments (beats) of the sample call.
// `hint` is the caption under the pinned overlay while the beat is on screen. Facts keep the product names as written.
const call = {
  title: '顺着一场通话往下看。',
  lede: '跟着一场示例通话，看看 NexQ 在每个时刻做了什么。',
  a: {
    hint: '双方各用自己的语言',
    title: '双方各用自己的语言。',
    lede: '双方分别转录，所以你可以说中文，对方说西班牙语，并随时在悬浮窗中切换任何一方的语言。',
    fact1: '实时翻译显示在每一行下方，来自 DeepL、Google、Microsoft、你自己的 AI，或离线的 OPUS-MT。',
    /** {engines} is a list of speech engines that detect the language: "A, B, C and D". */
    fact2: '部分语音引擎会替你检测语言，例如 {engines}。',
    also: '<b>另外：</b>回声消除能避免对方的声音进入你的麦克风，你可以重命名说话人，NexQ 自己的界面也提供八种语言。',
  },
  b: {
    hint: '问题变成一张卡片',
    title: '问题，被捕捉到了。',
    lede: '对方提出的问题会变成一张卡片，点一下就能得到回答。',
    fact1: '没有问号的问题也能被捕捉，支持英语、德语、西班牙语、法语、巴西葡萄牙语和俄语，按各方的语言判断。中文和日语同样可以。',
    fact2: '“自动回答”默认关闭，并且需要“问题检测”。',
    fact3: '开启后，NexQ 会在安静 1.5 秒后作答，或者在 Cartesia 或 Deepgram Flux 听到说话人说完时立即作答。',
  },
  c: {
    hint: '每个操作一个按键',
    title: '一个按键。',
    /** {assist} is the Assist key, {first} and {last} the first and last number key, {actions} the actions they pick ("A, B, C or D"). */
    lede: '<kbd>{assist}</kbd> 回答，悬浮窗处于焦点时，按键 <kbd>{first}</kbd> 到 <kbd>{last}</kbd> 选择{actions}。',
    /** {keys} is where the key combination goes. */
    fact1: '{keys} 可在任何应用中提问，无需切换窗口。',
    fact2: '范围选择器决定回答参考哪些内容：最近几分钟、自上次回答以来，或整场通话。',
    fact3: '{keys} 让你拖出想要的屏幕区域并放进“提问”，你也可以把图片粘贴进“提问”。两者都需要你的 Claude 订阅。“读取屏幕文字”只取其中的文字，适用于任何 AI。',
  },
  d: {
    hint: '回答中的知识和工具',
    title: '它知道什么。',
    lede: '回答可以用到这场会议所在工作区的文档、笔记和文件夹；在你的 Claude 或 ChatGPT 套餐上，它还能调用你的工具。',
    /** {version} is the release that brought workspaces. */
    badge: '{version} 新增 · 限定在工作区内',
    fact1: '你载入的文档会在本地用向量和关键词搜索建立索引，适用于任何 AI。Gemini 还可以缓存它们。',
    fact2: '笔记文件夹（例如 Obsidian 库）是只读的，由 NexQ 保持更新。工具是连接你的应用（MCP 服务器）的连接器，例如日历；看起来会修改内容的工具（添加、发送、编辑、删除）默认关闭。',
    fact3: '“知识”和“工具”这两个标签决定你发起的回答可以用什么。“知识”默认开启，“工具”默认关闭。查找可能多花几秒，自动回答从不使用它们。',
  },
  e: {
    hint: '共享里看不到，你屏幕上仍在',
    title: '共享中消失。',
    lede: '开启“共享屏幕时隐藏”后，悬浮窗仍留在你的屏幕上，但不会出现在你共享、录制或截图的内容里。',
    /** The switch's label: the app's own setting name. */
    toggle: '共享屏幕时隐藏',
    statusOn: '已开启。悬浮窗留在你的屏幕上，对方看不到。',
    statusOff: '已关闭。悬浮窗在共享画面里，对方也能看到。',
    noJs: '开启“共享屏幕时隐藏”后，悬浮窗出现在第一个画面里，不出现在第二个画面里。',
    fact1: '{keys} 可切换它。在 Windows 上 NexQ 还会离开任务栏（Alt+Tab 仍能找到它），在 macOS 上则离开程序坞和 Cmd+Tab。',
    fact2: '在 Windows 10 版本 2004 或更高版本上，常用的屏幕共享工具都有效。在 macOS 14 及更高版本上，一些基于 ScreenCaptureKit 的录屏工具仍可能拍到它，所以请先试共享一次。',
    fact3: '它保护的是你屏幕的隐私，请确认你所在的通话允许使用 NexQ。',
  },
};

// ─── overlay ───
// Everything the overlay recreation says: the sample conversation, the answers, and the words of the app's own screens.
// The sample conversation is invented (the page labels it "Sample conversation"): translate it freely, keeping the story
// (Dana leads hiring for design, a design-system trade-off, a slow dashboard, a second round with the CTO).
// The words that mirror the APP (ui, modes, scope, services, phases, aria) must equal that language's app catalog strings in
// src/i18n/locales/<code>/*.json (the overlay's own screens: src/overlay/*.tsx).
const overlay = {
  // ── The sample conversation ──
  /** The overlay's title (the meeting's name). Also the title of the past meeting in "After the call". */
  title: '与 Dana 的设计岗面试',
  convo: {
    /** The opening (00:00 to 00:38). The last line is the question the overlay catches. */
    hero1: '感谢你来。我是 Dana，负责设计团队的招聘。',
    hero2: '很高兴认识你，Dana。我很乐意来聊聊。',
    heroQuestion: '你上一个项目里，最艰难的取舍是什么？',
    /** Beat a (02:10): the other side speaks Spanish (keep these two lines Spanish, they are the sample's foreign language), you speak your language. tr1/tr2 are the live translations shown under them, in your language. */
    a1: 'Perfecto. ¿Sigo en español? Me siento más cómoda.',
    a1Tr: '好的。我继续说西班牙语可以吗？我这样更自在。',
    a2: '当然。我这边继续说中文。',
    a3: 'Cuéntame cómo trabajas con ingeniería.',
    a3Tr: '跟我说说你是怎么和工程团队合作的。',
    /** Beat b and c (04:40, 05:35). */
    b1: '好。我们的产品很看重性能。',
    b2: '我也把速度当作设计问题来对待。',
    bQuestion: '你会怎样让一个有五十张图表的慢仪表板用起来感觉很快？',
    cReply: '先展示有用的内容。立刻加载摘要，图表随后逐个流式加载。',
    /** Beat d and e (08:10, 09:05). */
    d1: '我们很喜欢你的作品集。',
    d2: '谢谢，我很高兴能把它讲给你听。',
    dQuestion: '下周你能和我们的 CTO 再进行第二轮面试吗？',
    eReply: '可以。周二下午 2 点以后或周四上午都行。',
  },
  /** Answers. `**bold**` becomes a bold word. */
  answers: {
    Assist: '选一个决定并说明原因。**我们先做了设计系统，再做改版。** 这花了两周，但之后每个页面只需几天，而不是几周。最后说说你会改变什么。',
    WhatToSay: '用两句话说。**“我们先做了设计系统。它让我们慢了两周，却省下了几个月。”**',
    Shorten: '**慢两周，快几个月。** 我们先把系统建好。',
    FollowUp: '问问 Dana：**“团队现在怎样权衡速度和一致性？”**',
    Recap: '**目前为止：**Dana 负责设计招聘。你做了自我介绍。她问了你最艰难的取舍。',
    /** Beat c: a finished answer, mode Short. */
    shortDone: '**先展示有用的内容。** 立刻加载摘要，图表随后逐个流式加载。',
    /** Beat d: an answer that used notes and a tool. */
    notesDone: '**可以。** 周二下午 2 点以后或周四上午都行。Dana 的笔记里写着你想问团队路线图的事，留到第二轮再问吧。',
  },
  /** What the answer did with the sources (src-tauri/src/sources/activity.rs L85-111). */
  activity: {
    searching: '在笔记中搜索“Dana”',
    reading: '正在读取：Dana.md',
    calendar: '日历：free_slots',
  },
  /** The source chips under that answer. */
  chips: { notes: 'Dana.md', tool: '日历：free_slots' },

  // ── The app's words (match the app catalog) ──
  /** The action buttons: `label` is what the button shows, `name` the full action for screen readers. */
  modes: {
    Assist: { name: '协助', label: '协助' },
    WhatToSay: { name: '说什么', label: '说什么' },
    Shorten: { name: '精简', label: '精简' },
    FollowUp: { name: '追问', label: '追问' },
    Recap: { name: '回顾', label: '回顾' },
    AskQuestion: { name: '提问', label: '提问' },
  },
  ui: {
    badge: '在线',
    /** The scenario chip (src/lib/scenarios.ts). */
    scenario: '面试',
    rec: 'REC',
    translate: '翻译',
    end: '结束',
    transcript: '转录文本',
    you: '你',
    them: '对方',
    /** Read aloud before a line's live translation. */
    translation: '翻译：',
    assist: '协助',
    /** Read aloud after "Assist" on the question card. */
    assistThisQuestion: '这个问题',
    answered: '已回答',
    knowledge: '知识',
    tools: '工具',
    idleQuestion: '正在聆听对方的问题',
    /** The Ask box (AskImages.tsx: the Claude subscription can take a pasted screenshot). */
    askPlaceholder: '提问或粘贴截图',
    askLabel: '提出问题（示例，不会发送）',
    /** The empty answer panel: "Press [Space] for AI assistance". On a touch screen it becomes a tap hint. */
    emptyPre: '按',
    emptyKey: 'Space',
    emptyPost: '获取 AI 协助',
    emptyTap: '点按“协助”获取 AI 协助',
    /** The transcript scope chip, and the picker's rows. */
    scopeDefault: '操作默认',
    scopeChosen: '最近 5 分钟',
    scopeHeading: '让接下来的回答聚焦于',
    scopeOptions: {
      actionDefault: { label: '操作默认', note: 'Claude 根据整场会议自行决定' },
      sinceAnswer: { label: '自上次回答起', note: '自任何回答以来的新发言' },
      last5: { label: '最近 5 分钟' },
      whole: { label: '整场会议', note: '到目前为止说过的所有内容' },
    },
    /** The language chip while the speech engine restarts (SideLanguagePicker.tsx). */
    restarting: '正在重启…',
  },
  /** Language chips in the footer bar: the language codes of the sample call (you, and the other side in beat a). */
  langs: { you: 'ZH', them: 'ES' },
  /** The footer bar: the AI service and the speech engine of each side. */
  services: { you: '你', them: '对方' },
  /** The line under the progress row: model and provider, then what was sent. */
  sent: { fast: 'Haiku · Claude', deep: 'Sonnet · Claude', lines: '已发送 3 行新的转录文本' },
  /** The answer's progress text. */
  phases: {
    sending: '正在发送…',
    waiting: '正在等待首字…',
    thinking: '思考中…',
    writing: '正在撰写…',
  },
  /** "1.4 s": the app's duration format. {n} is the number of seconds. */
  seconds: '{n} 秒',
  /** "1.4 s · first words 0.7 s" (AIResponsePanel.tsx). */
  timing: '{total} · 首字 {first}',

  // ── Accessible names ──
  aria: {
    group: '示例对话，重建的 NexQ 悬浮窗',
    transcript: '转录文本',
    questions: '检测到的问题',
    answer: 'AI 回答',
    sourcesNext: '用于你下一个回答的个人来源',
    sourcesThis: '用于这个回答的个人来源',
    services: '服务',
    /** Read as the overlay's description while the first moment is on. */
    keys: '空格键回答，数字键 1 到 5 选择其他操作。',
    stillQuestion: '一个检测到的问题',
    stillActions: '操作和转录文本范围',
    stillAnswer: '一个用到了笔记和工具的回答',
    activity: '回答对你的来源做了什么',
    sourcesUsed: '用到的来源',
    /** A mode button when its label and name are the same: "Assist, key Space". */
    modeKey: '{name}，按键 {key}',
    /** ... and when they differ: "Say, What to say, key 1". */
    modeKeyLong: '{label}，{name}，按键 {key}',
  },

  // ── The "Hide from screen share" demo ──
  slide: {
    title: '设计系统案例研究',
    item1: '审查了 140 个页面',
    item2: '先有设计令牌，再有页面',
    item3: '六周内上线',
  },
  panes: { yours: '你的屏幕', theirs: '对方看到的' },
};

// ─── after ───
// "Everything is still there afterwards": the past-meeting view. The app words (tab names, Summary, Actions, AI Log, "Ask about this
// meeting…") must equal that language's app catalog strings. The meeting is the same made-up interview as the demo above.
const after = {
  /** {duration} is the length of the meeting ("47:12"). */
  eyebrow: '{duration} 之后',
  title: '之后，一切都还在。',
  lede1: '与 Dana 的面试在 {duration} 时结束，但工作还没完。NexQ 保留录音和随录音走的转录文本，也保留你本来要手写的笔记。',
  /** Two links: workspace chat and memory (the guides). */
  lede2: '从 3.0 起，会议还有一个“笔记”选项卡，放你做的实时笔记，它所在的工作区也会记住这场会议。用<a:chat>工作区聊天</a>跨该工作区的所有会议提问，并保存<a:memory>记忆</a>，每条记忆都会链接回它来自的那一刻。',
  lede3: 'NexQ 还会根据所说的内容为会议命名，你也可以重命名。你输入的标题绝不会被更改。会议结束时，它可以把一份副本保存到你选的文件夹，格式可以是 Markdown、SRT、WebVTT 或 JSON。',
  lede4: '来自手机或其他应用的录音也能成为会议：把文件拖到 NexQ 上，它就有了转录文本、摘要和搜索。用另一个引擎重新转录会议，每个版本都会保留，你可以逐词比较其中两个。编辑一行，原文仍在它旁边，该行有一个标记和一个还原按钮。“统计”视图会汇总你的时长、谁说了话、双方的语速，以及完成了多少行动项，这些都在你的电脑上统计。',
  lede5: '设置好 AI 模型后，NexQ 在会议结束 30 秒后开始为它写一份摘要，这段时间足够你先把这场会议设为不让 AI 使用。很短的会议和已设为不让 AI 使用的会议不会生成摘要，你也可以关闭自动摘要。开启“区分说话人”后，对方的每个声音都会在“说话人”选项卡中显示为各自独立的说话人。',
  lede6: '已有的会议也能加上说话人。开启“识别我命名过的人”后，在它的“说话人”选项卡里点击“识别人员”，NexQ 就会在你的电脑上收听已保存的录音，区分各个声音，并把结果保存为新版本（所以第一份转录文本仍然保留），然后向你显示它认为谁是谁，在你点击“保存名称”之前不会保存任何内容。当“区分说话人”已开启、语音模型已下载，而转录文本里没有说话人时，导入之后也会自动区分说话人。NexQ 还可以叫出它以前听过的说话人的名字，或给出建议名字（例如“John？”）供你确认。记忆建议可以从会议列表的右键菜单中开始；自动运行没有添加任何内容时，“记忆”部分会说明原因。',

  /** The window. */
  windowLabel: '示例过往会议，与 Dana 的设计岗面试，47 分 12 秒。与上面演示相同的虚构面试。',
  /** "2h ago" as the app writes it, then {duration} (the length) and {n} (the number of transcript segments). */
  meta: '2 小时前 · {duration} · {n} 段',
  tabsLabel: '会议视图',
  tabs: {
    transcript: '转录文本',
    summary: '摘要',
    ask: '提问',
    ai: 'AI 日志',
    actions: '行动项',
    bookmarks: '书签',
  },
  transcriptLabel: '转录文本的各行。用上下方向键在行之间移动。',
  /** The accessible name of a transcript line: "8:30 Dana: text". */
  lineLabel: '{time} {who}：{text}',
  who: { you: '你', dana: 'Dana' },
  /** Transcript lines that are not on screen in the demo above (the first is You at 0:49, then the end of the call). */
  lines: {
    design: '我们先做了设计系统，再做改版。前期多花了两周，但之后每个页面只需要几天。',
    wrapUp: '我这边说完了。结束之前，你还有什么问题吗？',
    roadmap: '有，关于团队路线图。我们能放到第二轮再聊吗？',
    invite: '当然可以。我明天会发 CTO 那一轮的邀请。',
  },
  topics: {
    intro: '开场与取舍',
    engineering: '与工程团队合作',
    dashboard: '仪表板速度',
    secondRound: '第二轮',
  },
  bookmarks: {
    tradeoff: '最艰难的取舍：先做设计系统',
    dashboard: '有五十张图表的慢仪表板',
    secondRound: '下周与 CTO 的第二轮',
  },
  actions: {
    offer: '告诉 Dana 周二下午 2 点以后或周四上午都行',
    roadmap: '在第二轮问团队路线图的事',
    invite: '发出 CTO 那一轮的邀请',
    /** Read aloud after a ticked action. */
    done: '（已完成）',
    /** The button that jumps to a moment: "Jump to 8:13". */
    jump: '跳到 {time}',
  },
  summary: {
    p1: '与负责设计团队招聘的 Dana 进行的设计岗面试。你谈了上一个项目里最艰难的取舍、你如何与工程团队合作，以及怎样让一个慢仪表板用起来感觉很快。Dana 提出下周与 CTO 进行第二轮。',
    keyPoints: '要点',
    k1: '最艰难的取舍：设计系统先于改版。慢了两周，之后每个页面只需几天。',
    k2: '你从第一天起就与工程师结对工作。',
    k3: '慢仪表板：先展示有用的内容，再流式加载图表。',
    k4: '下周与 CTO 的第二轮：周二下午 2 点以后或周四上午。',
    k5: '你关于路线图的问题留到那一轮再问。',
  },
  ask: {
    question: 'Dana 对第二轮说了什么？',
    answer: '她问你下周能不能与 CTO 进行第二轮。',
    a1: '你提出周二下午 2 点以后或周四上午都行。',
    a2: '她明天会发 CTO 那一轮的邀请。',
    a3: '你要求在那一轮里谈团队路线图。',
    placeholder: '询问有关这场会议的问题…',
  },
  log: {
    summaryLabel: '摘要',
    summaryTitle: '会议摘要',
    actionsLabel: '行动项',
    actionsTitle: '行动项',
    askGroup: '询问这场会议',
    askLabel: '询问会议',
    askTitle: 'Dana 对第二轮说了什么？',
  },
  /** The player bar. */
  play: '播放',
  pause: '暂停',
  position: '播放位置',
  /** The slider's value: "8:30 of 47:12". */
  positionValue: '{now} / {total}',
  caption: '与上面演示相同的虚构面试。这里没有声音：播放头会快速移动，让你看着转录文本跟着它走。绿线标出话题的切换，琥珀色圆点标出书签。',
  /** The list beside the window: each item opens the tab it is about. */
  features: {
    transcript: { title: '跟着转录文本走的录音', text: '点击一行即可跳到那一刻。拖动波形，转录文本会跟着你滚动。新录音把你和对方保存在不同的音轨上，播放时混合成一路。' },
    summary: { title: '摘要', text: '设置好 AI 提供商后，会议结束片刻就会为你写好。你也可以自己生成。' },
    actions: { title: '行动项', text: '从对话中提取，并标明归属于谁。做完就勾掉。' },
    bookmarks: { title: '书签和话题分段', text: '自己标记一个时刻，或让 AI 来建议。波形上的绿线是话题发生变化的地方。' },
    ask: { title: '询问一场过往会议', text: '与这场会议对话。问题和回答会随它一起保存。' },
    ai: { title: 'AI 调用日志', text: '每一条提示词和它得到的回答，带有耗时、Token 和背后的模型。摘要和行动项也会被记录，不只是你主动提出的问题。' },
  },
};

// ─── hotkeys ───
// What each shortcut does, by the ids in data/site.ts HOTKEYS. The keys themselves are not translated.
// Verified against docs/user-guide/keyboard-shortcuts.md. The action names match the overlay buttons (overlay.modes).
const hotkeys = {
  /** Between the two keys of a pair: "Ctrl or ⌘" (Windows or Mac). */
  or: '或',
  meeting: { action: '开始 / 结束会议' },
  overlay: { action: '在悬浮窗和仪表板之间切换' },
  assistAny: { action: '在任意应用中协助', note: '无需切换到 NexQ 就能得到回答。' },
  hide: { action: '共享屏幕时隐藏' },
  capture: { action: '把屏幕截图放入提问框', note: '仅限 Claude 订阅。' },
  assist: { action: '协助' },
  whatToSay: { action: '说什么' },
  shorten: { action: '精简' },
  followUp: { action: '追问' },
  recap: { action: '回顾' },
  ask: { action: '提问' },
};

// ─── workspaces ───
// Components/Workspaces.astro. Facts and sources: see the comment at the top of that component.
// Markup: <strong>, and links as <a:name> (the URL comes from the component).
const workspaces = {
  eyebrow: '00:00 之前',
  title: '每位客户一个工作区。',
  lede: '把某位客户、某门课或某个项目的会议、文件和笔记放在一起，并与其他一切分开。NexQ 现在从你的工作区打开，通话会在你选的工作区或你的默认工作区中开始。',
  frame: {
    alt: '一个名为 Acme renewal 的 NexQ 工作区。左侧是工作区列表和它的 22 场会议。中间是一段带回答和来源的聊天。右侧是资料库、指令、谈话要点和记忆。',
    caption: 'NexQ 3.0 中的一个工作区，使用的是虚构的演示数据。',
  },
  lead: {
    facts: [
      '每个工作区都有自己的<strong>会议、聊天、资料库、指令、谈话要点、记忆和词汇表</strong>。每个工作区都有自己的声波标记，每场会议是一根竖条：越高表示越长。',
      '会议或聊天只读取自己所在的工作区。只有你选择时，它才会读取“常规”或另一个工作区。<strong>独立保存</strong>会让一个工作区在两个方向上都被隔开。',
      '从 2.x 升级？你的会议和文件会进入“常规”，NexQ 会把你旧数据库的副本保留 14 天。',
    ],
    link: '工作区如何运作',
  },
  chat: {
    title: '向整个工作区提问。',
    intro: '跨一个工作区的会议、文档和文件夹提问。每条回答都会标明来源，点击一下就能打开会议并定位到它的出处。',
    facts: [
      '上下文视图会显示下一个回答将看到什么（甚至在你提问之前），以及它只是搜索过什么。',
      '能调用工具的模型会自己用只读工具进一步查找，它走的每一步都会显示出来。Claude 或 ChatGPT 套餐会自己读取你的会议和文件夹。其他模型会先得到一些额外的搜索词。',
      '“轻量”“均衡”和“深入”决定放进多少材料。空间随模型的窗口而定，最多占用其中的 60%。',
      '可能会更改内容的工具会先询问：<strong>允许一次</strong>或<strong>拒绝</strong>。没有“始终允许”。',
    ],
    link: '工作区聊天和上下文视图',
    alt: '打开了上下文视图的工作区聊天：下一个回答将看到的每一项各有一根条，按指令和记忆、会议、文档、文件夹和对话分组。',
  },
  talking: {
    title: '跟着你声音走的笔记。',
    intro: '一次写好谈话要点，然后在会议窗口里读。选择<strong>手动</strong>、<strong>自动</strong>或<strong>我的声音</strong>，后者会随你说话滚动到你所在的位置。',
    facts: [
      '它只收听你这一方，在你的电脑上完成，不发出任何 AI 请求。',
      '你说过的行会被勾掉。<strong>跳到</strong>会提示你似乎正说到的那一条，由你点击确认。',
      '它的好坏取决于你的语音引擎给出的转录文本。它比较的是字词，不是含义，所以要让“手动”随时一点就到。',
    ],
    link: '谈话要点和“我的声音”',
    alt: '演讲者布局下的会议窗口。“我的声音”模式下的谈话要点随着你说出而被勾掉，旁边是带有“知识”和“工具”标签的助手。',
  },
  notes: {
    title: '边说边记的笔记和简报。',
    intro: '<strong>实时笔记</strong>把主题、决定、任务和问题整理成清晰的一页。<strong>简报</strong>则保存一页简短的内容，写着工作区对当前话题已经知道的事，每个事实都有来源。',
    facts: [
      '两者默认都是关的，开启后各自使用独立的模型，并对每场会议设有上限。',
      '简报在新鲜时会进入你的实时回答。“回顾”和“追问”也会附带笔记的简短提纲。',
      '你可以编辑任何一行笔记。NexQ 绝不会覆盖你编辑过或固定的行。',
    ],
    link: '实时笔记和简报',
    altNotes: '笔记布局下的会议窗口：转录文本在助手上方，右侧是实时笔记，有主题、一个决定、一个任务和一个问题。',
    altBrief: '“简报”面板：正在讨论的话题和来自工作区的三个事实，每个事实都带有一个标签，指向它所来自的文档或会议。',
  },
  memory: {
    title: '记忆，以及通话可以用的资料库。',
    intro: '<strong>记忆</strong>保存人物、决定、未决事项、事实和偏好。NexQ 可以在会议后提出建议，每条建议都带有指向它来源时刻的链接，在你保存之前不会保留任何内容。',
    facts: [
      '<strong>资料库</strong>保存文档、笔记、文件夹和工具。文件夹会自行读取并保持更新。',
      '会议中，<strong>知识</strong>和<strong>工具</strong>这两个标签决定回答可以用到工作区的什么内容。“知识”默认开启，“工具”默认关闭，关闭的标签会把它那一类的所有内容都挡在外面。',
      '搜索和建立索引都在你的电脑上完成。只有回答用到的内容才会发送给你选的模型。',
    ],
    linkMemory: '记忆',
    linkLibrary: '资料库、知识和工具',
    altLibrary: '一个工作区的资料库：一份固定的合同、一条笔记、一份问卷、一个已索引 540 个文件的笔记文件夹，以及一个已连接的工具。',
    altMemory: '一个工作区的“记忆”部分：一个人物、一个决定、一个未决事项、一个事实和一个偏好，“会议后提出建议”已开启。',
  },
  more: '用户指南中还有：<a:layout>安排会议窗口</a>，以及<a:workspaces>工作区能做的一切</a>。',
};

// ─── madeFor ───
// Components/MadeFor.astro. Facts and sources: see the comment at the top of that component.
// Markup: <kbd> (rendered with the .kbd style), and links as <a:name> (the URL comes from the component).
const madeFor = {
  title: '为你要开的通话而做。',
  lede: '通话前选一个场景。它决定 AI 的实时回答，以及会议结束后写出的摘要。',
  // The scenario names, by id (ids live in data/site.ts SCENARIOS). Names and purpose: src/lib/scenarios.ts.
  scenarios: {
    interview: '面试',
    meeting: '团队会议',
    lecture: '讲座',
    webinar: '网络研讨会',
    custom: '你自己的',
  },
  // One line per scenario: what NexQ does there.
  details: {
    interview: '借助你载入的简历和笔记，帮你回答每个问题，并记下追问。摘要会列出每个问题和对应的回答。',
    meeting: '记录决定、行动项和未解决的问题，以及谁说了什么，让你带着清单离开。',
    lecture: '提取关键概念、定义、示例和被问到的问题，并写成学习笔记，方便之后复习。',
    webinar: '你观看时，保留演示的要点和听众的问答，最后列出要点总结。',
    custom: '为 AI 的实时回答和摘要写下你自己的指令，然后在任何会议中选用这个场景。2.32 新增。',
  },
  readGuide: '阅读指南',
  /** Read by screen readers after "Read the guide": "Read the guide for Interview". */
  readGuideFor: '（{name}场景）',
  detect: {
    label: '通话检测',
    title: 'Zoom、Teams、Meet、Webex 等会提示启动 NexQ',
    p1: '当某个通话应用开始使用你的麦克风时，会弹出一个小提示问你是否要开始。<kbd>Enter</kbd> 开始，<kbd>Esc</kbd> 忽略。对每个应用，你也可以让 NexQ 不询问直接开始，或者永不询问。“会议已开始”标签在第一分钟内有“撤销”，通话结束时会议也会随之结束，之前有 30 秒倒计时，你可以取消。',
    p2: 'NexQ 默认每 3 秒检查一次，会议开始之前从不收听音频：它只读取哪个应用打开了麦克风，以及该应用窗口的标题。GoTo、RingCentral、Whereby 和 Jitsi 也会被检测到。Slack 通话、Discord、WhatsApp、Gather 和 Element 可以手动开启。它适用于 Windows、macOS 14 或更高版本以及 Linux；在 Linux 上，能在浏览器中检测到什么取决于你的桌面环境。',
    p3: '添加 Google 日历或 Outlook 的日历链接后，你在某个日程前后开始的会议会采用它的标题。主屏幕会显示你的下一场会议，带有“加入”按钮。NexQ 只读取日历，你不需要登录任何账号。',
    linkDetection: '通话检测如何运作',
    linkCalendar: '添加你的日历',
  },
};

// ─── compare ───
// Components/Compare.astro. src: README.md "How NexQ compares". Competitor cells: each vendor's own pages, read on 24 Nov 2026.
// Vendor names (Otter.ai, Granola, Krisp) and the NexQ counts are facts and are passed in as {a} {b} {c} {nexq} {stt} {llm}.
const compare = {
  title: '你的通话不该变成一份订阅。',
  lede: '{a}、{b} 和 {c} 各自带着自己的引擎。NexQ 让你自己选语音和 AI 提供商，并且可以全部在你自己的电脑上运行。',
  regionLabel: '{nexq} 与 {a}、{b} 和 {c} 的对比',
  caption: '2026 年 11 月核对',
  featureHeader: '功能',
  yes: '是',
  no: '否',
  note: '竞品的细节来自各厂商自己的页面，时间为 2026 年 11 月 24 日，之后可能变化，请以各厂商自己的页面为准。NexQ 的“可完全本地运行”指选择设备端语音引擎和本地模型。',
  // Row labels, in table order.
  rows: {
    price: '价格',
    openSource: '开源',
    noBot: '无需会议机器人',
    local: '可完全本地运行',
    providers: '语音引擎 / AI 提供商',
    localLlm: '本地 LLM',
    documents: '把你自己的文档作为上下文',
  },
  // Cells that are words, not Yes/No. Which cell of which row uses which is set in the component.
  cells: {
    free: '免费',
    freePlan: '免费套餐，之后付费',
    freeTrial: '免费试用，之后付费',
    desktopApp: '桌面应用',
    paidPlan: '付费套餐',
    fixed: '固定',
    aiFromList: '从列表中选 AI',
    connectors: '连接器',
    inChat: '在聊天中',
  },
};

// ─── demo ───
// Components/Demo.astro and scripts/demo-video.ts (the script reads the labels from data attributes).
const demo = {
  title: '看看真实的应用在通话中的样子。',
  // {version} is the app version the video was recorded on.
  lede: '这是 NexQ 在 v{version} 上的内置演示模式，播放的是一场预先写好的面试。回答被放慢了速度，方便你阅读，录像没有声音。',
  /** The play button. */
  play: '播放演示视频（无声音）',
  /** The player once it is playing. */
  videoLabel: 'NexQ 演示模式，一段预先写好的对话。没有声音。',
};

// ─── ai ───
// "Your AI, your call" (#ai). Facts the section also shows (provider names, model names Haiku and Sonnet, counts) come from data/site.ts
// and the component. Where a source note exists it is in the header comment of components/YourAI.astro.
const ai = {
  title: '你的 AI，你说了算。',
  lede: 'NexQ 不会替你选语音引擎或模型，也从不挡在你和你的提供商之间。你的话去哪里，由你决定。',
  counts: {
    stt: '{n} 个语音引擎',
    llm: '{n} 个 AI 提供商',
    translation: '{n} 个翻译提供商',
  },

  /** The dial that switches between the three panels. */
  dialLabel: '你的话去哪里',
  /** Heading of one panel. {position} is that position's `labelInline`. */
  panelTitle: '你的话去哪里：{position}',
  /** aria-label of the data path figure. {position} is `labelInline`, {verdict} the position's verdict. */
  flowLabel: '数据路径，{position}：{verdict}',
  /** "7 of 13" next to a list title: how many of the engines or providers belong in this position. */
  rowCount: '{n} / {total}',

  positions: {
    local: {
      label: '全部在这台电脑上',
      /** The label inside a sentence (lowercase in English). */
      labelInline: '全部在这台电脑上',
      tag: '留在这里',
      verdict: '你的音频和话语都留在这台电脑上。',
      detail:
        '模型只需下载一次，之后全部可以离线使用。模型列表会显示每个模型的许可证、语言和公布的准确率，还能在你的电脑上给模型计时。',
      speechNode: { title: '语音引擎', sub: '在这台电脑上' },
      aiNode: { title: 'AI 模型', sub: '在这台电脑上' },
    },
    keys: {
      label: '你自己的云端密钥',
      labelInline: '你自己的云端密钥',
      tag: '密钥由你提供',
      verdict: '每个提供商只收到你发给它的内容，并直接向你收费。',
      detail:
        '音频发送给你的语音提供商，转录文本发送给你的 AI 提供商。可以随意搭配：设备端语音引擎加云端 AI，能让你的音频留在本地。密钥保存在系统保管库中。',
      speechNode: { title: '语音引擎', sub: '离开：你的语音提供商' },
      aiNode: { title: 'AI 提供商', sub: '离开：你的 AI 提供商' },
    },
    plan: {
      label: '你的 AI 套餐',
      labelInline: '你的 AI 套餐',
      tag: 'NexQ 中没有密钥',
      verdict: '文字通过提供商自己的工具，在你的账号下发送给你的提供商。',
      detail:
        'Claude、ChatGPT，或你在 OpenCode 中使用的提供商。语音引擎仍可任选，所以如果音频要留在本地，就用设备端引擎。你在每个提供商自己的工具里登录。',
      speechNode: { title: '语音引擎', sub: '由你选，本地或云端' },
      aiNode: { title: '你的套餐', sub: '离开：提供商，经其自己的 CLI' },
    },
  },

  /** The data path figure. */
  flow: {
    microphone: '你的麦克风',
    theirAudio: '对方的音频',
    audio: '音频',
    text: '文字',
    answer: '回答',
    youTitle: '你',
    youSub: '悬浮窗，在这台电脑上',
  },

  rows: {
    speech: '语音',
    ai: 'AI',
    translation: '翻译',
  },
  /** The speech row of "Your AI plan": any engine will do. */
  anySpeech: { name: '任何语音引擎', note: '在这台电脑上或在云端' },

  /** Short notes shown next to a provider's name in the lists, keyed by the provider's exact name (the long ones are providers.notes). */
  shortNotes: {
    Parakeet: '含 Orukeet',
    GigaAM: '俄语和英语',
    'ORT Streaming': '含 Nemotron 和 Cohere Transcribe',
    'Whisper.cpp': '仅限录音',
    'Windows Speech': '无需密钥，但在线，仅限 Windows 和你的麦克风',
    'Web Speech': '无需密钥，但在云端，仅限你的麦克风',
    'Whisper API': 'OpenAI 或你自己的服务器',
    'Azure MAI Streaming': '公开预览版',
    'Custom endpoint': '任何兼容 OpenAI 的服务器',
    'OPUS-MT': '离线模型，只需下载一次',
    'Your AI provider': '你设置的任何一个',
    'Claude subscription': 'Pro 或 Max，无需 API 密钥',
    'Codex subscription': 'ChatGPT 套餐，无需 API 密钥',
    OpenCode: '你的 OpenCode 账号，Windows，测试版',
  },

  /** Claude subscription spotlight. Facts: docs/user-guide/claude-subscription.md (see the component header). */
  claude: {
    label: '你的 Claude 套餐，近看',
    title: '已经在为 Claude 付费？那就用它。',
    intro: 'Pro 或 Max，通过你电脑上官方的 Claude Code 命令行工具。无需 API 密钥。',
    beta: '测试版',
    /** The big figure, as drawn (hidden from screen readers) and as read aloud. */
    statShort: '<1 秒',
    statSpoken: '不到 1 秒',
    statLabel: '通常到首字的时间，关闭思考时（“快速”的默认设置）',
    guideLink: 'Claude 订阅指南',
    providersLink: '选择提供商',
    tableCaption: 'Claude 订阅的“快速”和“深度”档位默认值',
    tiers: {
      fast: '快速',
      deep: '深度',
      usedFor: '用于',
      model: '模型',
      effort: '强度',
      thinking: '思考',
      fastFor: '实时回答：协助、说什么、精简、追问、提问',
      deepFor: '回顾、摘要、行动项、询问这场会议',
      fastEffort: '低',
      deepEffort: '中',
      fastThinking: '关',
      deepThinking: '开',
    },
    /** {models} is the list of model names, as written. */
    tiersNote: '默认值。每个档位都可以选任何模型（{models}）和更高的强度，代价是回答更慢。',
    spec: {
      signIn: { label: '登录', text: '在 Claude 自己的工具里。NexQ 永远看不到你的凭据。' },
      sessions: { label: '会话', text: '每场会议保持预热。第一次请求之后，NexQ 只发送新增的转录文本。' },
      thinking: { label: '思考', text: '这里每个档位一个开关。其他每个提供商各有自己的“自动”“关”“低”或“高”。' },
      numbers: { label: '数字', text: '每次请求真实的 Token、费用和时间，按 Claude 报告的数字显示。这是估算值，因为费用由你的套餐承担。' },
      reach: { label: '访问范围', text: '工具关闭，在一个空的私有文件夹中运行。例外是你添加的笔记文件夹和工具。' },
      fallback: { label: '备用', text: '如果 Claude 不可用，NexQ 会用你选的提供商回答，并在 Claude 恢复后切换回来。' },
    },
  },

  /** "Other AI apps": the MCP server that comes with NexQ (docs/user-guide/other-ai-apps.md). */
  apps: {
    label: '其他 AI 应用',
    title: '用 Claude Desktop 询问你的会议。',
    intro:
      'Claude Desktop、Claude Code、Cursor、Codex 和 OpenCode 可以通过 NexQ 自带的一个小型 MCP 服务器，搜索你的会议并读取摘要和转录文本。“上周我们对定价做了什么决定？”',
    link: '在其他 AI 应用中使用 NexQ',
    spec: {
      off: { label: '关闭', text: '在设置中打开之前一直关闭。关闭它会立即切断访问。' },
      readOnly: { label: '只读', text: '另一个应用可以列出、搜索和读取你的会议。它不能更改、添加或删除任何内容。' },
      closed: { label: '关闭时', text: '它读取你已保存的会议，所以 NexQ 不必在运行。' },
      workspaces: { label: '工作区', text: '全部，或只限你选的。其他的不会出现，连搜索里也不会。' },
      setup: { label: '设置', text: '你确认之后，NexQ 会把自己加入该应用的设置，并先保存一份带日期的文件副本。' },
      reach: { label: '访问范围', text: '该应用读到的内容会成为你与它对话的一部分，并发送给该应用自己的 AI 服务。NexQ 自己不发送任何内容。' },
    },
  },
};

// ─── providers ───
// What each provider is, in one sentence, keyed by the provider's exact name in src/data/site.ts (names are not translated).
// Only providers with something to say have a note. The Your AI section shows the short versions (ai.shortNotes).
const providers = {
  notes: {
    stt: {
    'Parakeet': '含 Orukeet，一个支持 25 种欧洲语言的多语言模型。',
    'ORT Streaming': '含 Nemotron 流式模型（支持英语或 28 种语言）和 Cohere Transcribe 2 Nano（支持 14 种语言）。',
    'Whisper.cpp': '只转录录音，不转录实时通话。',
    'GigaAM': '流式俄语和英语。',
    'Windows Speech': '无需密钥，但音频会发送到 Microsoft 的在线语音服务。仅限 Windows，且仅限你这一方（麦克风）。',
    'Web Speech': '无需密钥，但音频会发送到云服务。仅限你这一方（麦克风）。',
    'Whisper API': 'OpenAI，或你自己的兼容 OpenAI 的服务器（例如你机器上的 faster-whisper）。',
    'Azure MAI Streaming': '使用 Microsoft MAI-Transcribe-2-Streaming 进行实时转录（公开预览版）。',
    },
    llm: {
    'Custom endpoint': '任何兼容 OpenAI 的服务器。',
    'Claude subscription': '你的 Claude Pro 或 Max 套餐，无需 API 密钥。',
    'Codex subscription': '通过你的 ChatGPT 套餐使用 OpenAI 模型，无需 API 密钥。',
    'OpenCode': '测试版，仅限 Windows。使用你已提供给 OpenCode 的提供商账号或密钥，以及你选的模型。它不会保留你会议的任何内容。',
    },
    translation: {
    'Your AI provider': '使用你已设置好的任何一个 AI 提供商。',
    'OPUS-MT': '只需下载一次的离线模型。',
    },
  },
};

// ─── privacy ───
// #privacy. Each row's lead word (k), headline (h) and paragraph (p); the link rows add the link text.
// The claims and their sources are listed at the top of components/Privacy.astro.
const privacy = {
  title: '哪些内容离开你的电脑，由你选择。',
  lede: '你的通话属于你，代码也是开放的，所以你可以自己核实，而不必只听我们说。',
  note: '请告知通话中的其他人，你正在转录这场通话。许多地方有这样的要求。',
  rows: {
    capture: {
      k: '采集',
      h: '你的通话里没有机器人。',
      p: 'NexQ 在你自己的设备上采集音频，来自你的麦克风和系统音频。不会有人被加入会议，所以任何会议应用都能用。在 Windows 11 上，对方的声音可以只取自一个应用，而不是你电脑播放的全部声音。',
    },
    choice: {
      k: '选择',
      h: '你的话去哪里，由你决定。',
      p: '新安装从你的电脑开始：双方都用 Parakeet，除非你点击，否则不会有任何内容发送到在线服务。选择 Deepgram 这类在线引擎，你的音频就会发送给该提供商。让双方都用设备端引擎，并用 Ollama 或 LM Studio 回答，你的音频和话语就留在你的电脑上。你添加的录音，只有在你为它选了云端引擎时才会发送出去。',
      link: '如何让它留在本地',
    },
    speakers: {
      k: '说话人',
      h: '在你的电脑上区分说话人。',
      p: '“区分说话人”在你打开之前是关闭的。Deepgram Nova 可以自己叫出对方人员的名字。对于除 Web Speech 和 Windows Speech 之外的所有其他引擎，由一个 28 MB 的语音模型（CAM++）在你的电脑上完成，区分声音不会向任何地方发送任何内容。选择“仅在此电脑上”时，绝不会请在线服务来区分说话人。对你已有的会议同样如此：根据它已保存的录音，在你的电脑上完成。你选的语音引擎是另一回事：在线引擎仍会收到音频来生成转录文本。',
    },
    people: {
      k: '人物',
      h: '你命名的声音留在你的电脑上。',
      p: '“识别我命名过的人”在你打开之前是关闭的。开启后，NexQ 会为你命名的每个人保存一份声纹，这样之后的会议可以叫出他们的名字，或给出建议名字供你确认。声纹是一串数字，不是录音，也无法播放。它保存在你的电脑上，绝不会发送给 Deepgram、AI 模型或任何其他人，导出、搜索、聊天和 MCP 服务器也都不会包含它。NexQ 数据库在你电脑上的备份中也包含声纹。要忘记某个人，请用“设置 → 说话人和人员 → 人物”：“忘掉”会移除一个人和他的声纹，“忘掉所有人”会移除全部。删除一场会议会删除它所含的声纹，但一个人从中学到的内容会一直留在这个人身上，直到你忘掉他。把 Deepgram 作为引擎时，Deepgram 仍会收到音频来生成转录文本，而你电脑上的语音模型只负责把它的说话人与你的人物对应起来。',
    },
    private: {
      k: '私密',
      h: '让一场会议不被 AI 使用。',
      p: '为任何一场会议开启它，这场会议就绝不会自动发送给 AI 模型。如果你发起了需要 AI 的操作，NexQ 会先询问。工作区聊天和自动摘要从不使用它。会议结束后你也可以再开启它，所以自动摘要、标题和记忆建议会等 30 秒再读取内容。',
    },
    storage: {
      k: '存储',
      h: '存在你的机器上。',
      p: '会议、转录文本、录音、模型、记忆和搜索索引都保存在你电脑上的本地数据库和文件夹中。没有 NexQ 云，也没有账号。录音和转录文本保留多久由你决定，从一天到永久，除非你选定期限，否则不会删除任何内容。',
    },
    network: {
      k: '网络',
      h: '在你的代理后面也能用。',
      p: '在需要代理的网络上，NexQ 可以使用系统里的代理，或你自己输入的代理。它涵盖 AI、语音和翻译服务、更新下载，以及 NexQ 启动的订阅工具。你自己电脑上的 Ollama 和 LM Studio 从不经过它。无论你在 NexQ 里选什么，Web Speech 和 Azure MAI Streaming 都只遵循 Windows 的代理设置。',
    },
    workspaces: {
      k: '工作区',
      h: '工作区把内容隔开。',
      p: '会议或聊天只读取自己所在的工作区，只有你选择时才会读取“常规”或另一个工作区。“独立保存”会让一个工作区在两个方向上都被隔开。搜索和建立索引在你的电脑上完成，只有回答用到的内容才会发送给你选的模型。实时笔记和简报在你打开之前是关闭的，开启后它们会把转录文本发送给你为它们选的模型。',
      link: '工作区如何把内容隔开',
    },
    keys: {
      k: '密钥',
      h: '密钥放在系统保管库中。',
      p: 'API 密钥和你个人来源的机密信息，保存到 Windows 凭据管理器、macOS 钥匙串或 Linux Secret Service。它们绝不会写入 NexQ 的设置文件。',
    },
    updates: {
      k: '更新',
      h: '签名的更新，校验过的模型。',
      p: '每次更新在安装前都会用 Ed25519 签名验证。更新在后台悄悄下载，在你退出时安装，绝不会在会议期间开始。你下载的每个内置语音模型都会按 SHA-256 校验和检查，损坏的文件会被删除。',
    },
    code: {
      k: '代码',
      h: '开源，MIT。',
      p: '读代码，核对本页的每一条说法，或者自己构建。没有账号，也没有用量上限。',
      link: 'GitHub 上的代码',
    },
    tracking: {
      k: '追踪',
      h: '没有追踪。',
      p: 'NexQ 没有遥测，也没有分析。除了你设置的提供商和你选择下载的模型，它只联系 GitHub，用来检查更新和显示更新说明。这个网站同样没有分析。',
    },
  },
};

// ─── releases ───
// #releases. Release timeline copy. oneLiners: hand-written one-liner per version ("2.41.0"). A release without one shows its
// first changelog line. Keep each one plain and true to that release's CHANGELOG entry. A language may translate only some
// versions: a missing one falls back to the English line (data/releases.ts oneLinerOf). A key for a version that is not
// in CHANGELOG.md yet is allowed (written before the release); one for a version that never had features fails the build.
const releases = {
  title: '每个版本都有自己的声音。',
  lede: 'NexQ 根据每个版本号画出一条声波。安装程序和更新窗口显示的是同一条，所以你可以凭它的形状认出一个版本。',
  // src: CLAUDE.md "Updater" (silent background download, what's-new dialog, install on quit, never mid-meeting); CHANGELOG.md 2.35.0 "show what's new before installing"
  updates: '更新在后台悄悄下载。NexQ 会在你安装之前显示新增内容，在你退出时安装，绝不会在会议进行中安装。',
  count: '{n} 个版本，最新的在前',
  newer: '较新的版本',
  older: '较旧的版本',
  tablist: 'NexQ 版本',
  current: '当前',
  showAll: '显示全部 {n} 个版本',
  showFewer: '显示较少的版本',
  waveLabel: '{version} 的版本声波',
  newIn: 'v{version} 新增，{date}',
  more: '另有 {n} 项。',
  fullChangelog: '完整更新日志',
  oneLiners: {
    // CHANGELOG.md 3.10.0: voice notes (#319), screen capture and call detection on macOS and Linux (#316, #317), the list beside a past meeting (#318).
    '3.10.0': '对着任意工作区说出一条笔记；屏幕截取和通话检测也来到了 Mac 和 Linux。',
    // CHANGELOG.md 3.9.0: area picker for screen text and screenshots (#266), workspaces from another, background AI check (#268).
    '3.9.1': '实时笔记使用会议的语言，快捷键支持符号键、方向键和翻页键。',
    '3.9.0': '选择屏幕的一部分来读取或附加，从一个工作区创建另一个工作区，并在 AI 不回答时收到提醒。',
    // 3.5.0, written before the release (releases.ts skips it until CHANGELOG.md has 3.5.0). docs/user-guide/audio-setup.md ("Recognize people", "Speakers in a past meeting"),
    // interview-copilot.md (question detection), docs/contributing-question-detection.md.
    '3.5.0': 'NexQ 能记住你命名过的人，在过往会议中查找说话人，并识别六种语言的问题。',
    // CHANGELOG.md 3.4.0 and docs/user-guide/configuration.md (Language), workspace-chat.md, audio-setup.md (Speakers), calendar.md.
    '3.4.0': 'NexQ 有八种语言版本，聊天能自己查资料，在你的电脑上区分说话人，还有你的日历。',
    // CHANGELOG.md 3.3.0 (PR #200). 3.2.1 and 3.2.2 only fixed things, so they get no line: the timeline lists releases with new features.
    '3.3.0': '用录音添加会议，保留每一个转录版本，NexQ 随你的通话开始和结束会议。',
    // CHANGELOG.md 3.2.0: AI titles, auto-summary that runs, custom vocabulary, proxy support, the MCP server for other AI apps.
    // OpenCode as a CLI agent is in that entry too but is switched off in the 3.2.0 build (src/lib/cliAgents.ts:53), so it is left out.
    '3.2.0': '自动写标题和摘要，自定义词汇表，支持代理，其他 AI 应用可以读取你的会议。',
    '3.1.0': '选出转录文本中的几行，只针对它们提问。',
    '3.0.0': '工作区、跨会议聊天、谈话要点、实时笔记和记忆。',
    '2.45.0': 'Claude Code 太旧时给出清晰提示，CLI 查找也更安全。',
    '2.44.0': '通过 Codex 使用你的 ChatGPT 套餐。',
    '2.43.0': '把 Whisper API 指向你自己的语音服务器。',
    '2.42.0': 'Azure MAI Streaming 加入语音引擎。',
    '2.41.0': '为你的 Claude 回答提供笔记和工具。',
    '2.40.0': '选择每个 AI 提供商思考多少。',
    '2.39.0': '在悬浮窗中切换每一方的转录语言。',
    '2.38.0': '双方各用自己的语言，自动检测，以及在“提问”中使用截图。',
    '2.37.0': '点击托盘图标就能让 NexQ 回来。',
    '2.36.0': '回声消除，隐身模式也会离开任务栏。',
    '2.35.0': 'NexQ 自己的安装程序，以及更新前先看新增内容。',
    '2.34.0': 'Cartesia 或 Deepgram Flux 听到说话人说完时，“自动回答”立即作答。',
    '2.33.0': '“自动回答”默认关闭，一方静音时 Cartesia 不计费。',
    '2.32.0': '“问题检测”和“自动回答”现在是分开的。',
    '2.31.0': 'Cartesia ink-2 加入语音引擎。中文和日语的问题也能检测到。',
    '2.30.0': '越南语转录。',
    '2.29.0': '用一个快捷键在任何应用中协助。',
    '2.28.0': '有音频进来但引擎没有返回内容时会发出警告。',
    '2.27.0': '轮转的日志文件，以及“设置 → 关于”中的“诊断”。',
    '2.26.0': '在 Windows 上，NexQ 会注意到 Zoom、Teams、Meet 和 Webex 的通话，并提示开始。',
    '2.25.0': 'macOS 版到来，NexQ 还能在屏幕共享时隐藏。',
    '2.24.0': 'Claude 的思考设置，准确的用量，以及转录文本范围选择器。',
    '2.23.0': '从 CLI 读取 Claude 模型，并为每个模型设置强度。',
    '2.22.0': '把你的 Claude 订阅作为提供商，以及后台静默更新。',
  } as Record<string, string>,
};

// ─── download ───
// #download. File names (x64-setup.exe, .dmg, .AppImage), the commands and the OS names are facts and stay in the component.
// Markup in a string: <code> for a file name, <strong> for a button the visitor clicks.
const download = {
  title: '下载 NexQ',
  lede: '免费开源。选好你的系统，运行安装程序，然后带着它开始你的下一场通话。',
  /** After the lede, when GitHub reports a count: "12k installer downloads so far." */
  installerDownloads: '安装程序已下载 {count} 次。',
  yourSystem: '你的系统',
  beta: '测试版',
  windows: {
    // src: README.md "Quick start" (the x64-setup.exe installer, SmartScreen, not code-signed); docs/user-guide/getting-started.md L16-27 (per-user NSIS installer, no admin rights, More info then Run anyway)
    spec: 'Windows 10 和 11，x64',
    pick: '在发布页选择以 <code>x64-setup.exe</code> 结尾的文件。它是按用户安装的安装程序，不需要管理员权限。',
    smartscreen: '由于安装程序还没有代码签名，Windows 可能会显示 SmartScreen 警告。请选择<strong>更多信息</strong>，再选择<strong>仍要运行</strong>。',
    button: '下载 Windows 版',
  },
  mac: {
    // src: README.md "Quick start" (Apple Silicon beta, the .dmg on the releases page, not notarized so Gatekeeper blocks it, xattr -cr, mic access); site FAQ "Which platforms are supported?"
    spec: 'Apple Silicon 上的 macOS 12.3 或更高版本。暂不支持 Intel Mac。',
    pick: '在发布页选择以 <code>.dmg</code> 结尾的文件。',
    gatekeeper: '测试版没有经过公证，所以 Gatekeeper 会拦截第一次启动。把 NexQ 拖进“应用程序”后，运行一次下面的命令清除隔离标记：',
    microphone: 'macOS 询问时，请允许麦克风访问。',
    button: '下载 Mac 版',
  },
  linux: {
    // src: README.md "Quick start" (Linux x86_64 beta: glibc 2.39 or newer, AppImage, .deb, .rpm, only the AppImage updates itself, PipeWire and a Secret Service); docs/user-guide/getting-started.md "Linux (beta)"
    spec: 'x86_64。Ubuntu 24.04+、Debian 13+、Fedora 40+（glibc 2.39 或更高）。',
    pick: '在发布页选择 <code>.AppImage</code>、<code>.deb</code>（Debian、Ubuntu）或 <code>.rpm</code>（Fedora、openSUSE）。',
    appimageRun: '使用 AppImage 时，先让它可执行，再启动：',
    appimageUpdates: '只有 AppImage 会自动更新。.deb 或 .rpm 在你安装较新的软件包时更新。',
    needs: 'NexQ 需要 PipeWire 来采集通话的另一方，还需要密钥环（GNOME Keyring 或 KWallet）来保存你的 API 密钥。从屏幕读取文字需要 Tesseract。Linux 上目前还没有：只收听单个应用。“共享屏幕时隐藏”在 KDE Plasma 6.6 或更高版本（Wayland）上可用。',
    button: '下载 Linux 版',
  },
  // src: src/components/UpdateDialog.tsx L16-33 (the release wave doubles as the progress bar), scripts/nsis-release-info.mjs L60 (the installer draws releaseWave(version, 72))
  waveLine: '你的安装程序会显示这条声波。',
  waveNote: '它随 NexQ 的安装逐渐填满，更新窗口画的是同一条。',
  otherBuilds: '其他版本和校验和',
  buildFromSource: '从源代码构建',
};

const zhCn: Dict = {
  meta,
  nav,
  common,
  footer,
  langPicker,
  banner,
  docs,
  faq,
  finalCta,
  hero,
  call,
  overlay,
  after,
  hotkeys,
  workspaces,
  madeFor,
  compare,
  demo,
  ai,
  providers,
  privacy,
  releases,
  download,
};
export default zhCn;
