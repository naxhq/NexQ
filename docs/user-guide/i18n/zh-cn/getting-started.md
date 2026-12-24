---
sourceHash: 3587ee5b146e
sidebarLabel: 入门指南
description: 安装 NexQ，完成首次运行设置，选择语音引擎和 AI 模型，开始你的第一场会议。
---

# NexQ 入门指南 {#getting-started-with-nexq}

NexQ 是适用于 Windows 的 AI 会议助手和实时面试副驾驶，另有 macOS 和 Linux 测试版。它以桌面应用的形式运行，提供实时转录、AI 协助，以及一个会议中可以使用的始终置顶的悬浮窗。

## 系统要求 {#system-requirements}

- Windows 10 或 Windows 11
- macOS（测试版，Apple Silicon）：macOS 12.3 或更高版本
- Linux（测试版，x86_64）：Ubuntu 24.04 或更高版本、Debian 13 或更高版本、Fedora 40 或更高版本（glibc 2.39 或更高），用 PipeWire 采集通话的另一方，并需要 GNOME Keyring 或 KWallet 这样的 Secret Service 来保存你的 API 密钥
- 至少 8 GB 内存（使用本地 STT/LLM 建议 16 GB）
- 用于采集语音的麦克风
- 网络连接（使用云端 STT/LLM 提供商时），或已安装的本地模型

## 安装 {#installation}

### 1. 下载安装程序 {#1-download-the-installer}

从 [GitHub Releases](https://github.com/naxhq/NexQ/releases) 页面下载最新的 `.exe` 安装程序。文件名为 `NexQ_x.x.x_x64-setup.exe`。

### 2. 运行安装程序 {#2-run-the-installer}

双击下载的 `.exe` 文件。由于应用还没有代码签名，你可能会看到 Windows SmartScreen 警告。

**如果出现 Windows SmartScreen：**

1. 点击 **“更多信息”**（是文字链接，不是按钮）
2. 点击 **“仍要运行”**

安装程序使用 NSIS，按用户安装（不需要管理员权限）。默认位置是 `%LOCALAPPDATA%\NexQ`。

### Linux（测试版） {#linux-beta}

从同一个发布页下载 AppImage、`.deb` 或 `.rpm`。使用 AppImage 时，先运行 `chmod +x NexQ_*.AppImage`，再启动它。只有 AppImage 会自动更新；`.deb` 或 `.rpm` 则在你安装较新的软件包时更新。只收听一个应用的功能在 Linux 上还没有。[截图和屏幕文字](keyboard-shortcuts.md#screenshots-and-screen-text-on-macos-and-linux)可以使用，读取文字需要 Tesseract。[会议检测](meeting-detection.md#macos-and-linux)能识别什么取决于你的桌面环境。在 Wayland 上的 KDE Plasma 6.6 或更高版本中，可以把 NexQ 从屏幕共享中隐藏（[其他桌面环境](troubleshooting.md#hide-from-screen-share-on-linux)）。

### 3. 首次启动 {#3-first-launch}

安装完成后，NexQ 会自动启动。第一次启动时，一段简短的设置会带你完成音频、语音引擎和 AI 模型的设置（见[首次运行设置](#the-first-run-setup)）。你会看到：

- **启动器窗口**：你的工作区：会议、跨会议的聊天、AI 可以使用的文件，以及设置。它以 1180x740 打开（小屏幕上会更小），并记住自己的大小和位置。见[工作区](workspaces.md)
- **系统托盘图标**：NexQ 常驻在任务栏托盘中；关闭窗口只会把它隐藏到托盘，而不是退出。点击图标即可让 NexQ 回来

## 首次运行设置 {#the-first-run-setup}

这套设置以本地优先。**除非你点击，否则不会有任何内容发送到在线服务。** 在没有已保存设置时，NexQ 对“你”（你的麦克风）和“对方”（通话的另一方）都从 Parakeet 开始，这是一个在你自己电脑上运行的语音模型。

1. **欢迎。** NexQ 只在这台电脑上查找 Ollama 和 LM Studio。不会有任何内容离开你的电脑。
2. **音频。** 选择你的麦克风，以及通话声音输出到的扬声器或输出设备。**智能检测来源**会对每个设备各听一会儿，并选出有声音的设备。它不保留任何内容。
3. **语音转文字。** 最上面的卡片是**在此电脑上（推荐）**。**下载 466 MB** 会获取 Parakeet TDT 0.6B v3（25 种语言，最准确）。较小的选择是 **Parakeet 110M**（英语，100 MB）。你可以看到进度，**取消**会停止下载并删除已下载的部分。如果失败，**重试**会从头开始。下载期间你可以进入下一步。卡片下方的**或者把音频发送到在线服务**列出了在线引擎。每一个都会说明你的音频去向，Web Speech 也不例外。选用其中一个，是你有意去点的一下。
4. **AI 模型。** 如果 Ollama 或 LM Studio 在这台电脑上运行，就选它们；也可以选订阅登录，例如 Claude Code 或 OpenCode，或者用你自己密钥的在线提供商。
5. **一切就绪。** 最后一步会显示每一方将使用什么。如果某一方仍然**需要设置**（例如模型还没有下载），**开始会议**不可用，下方有一行说明缺少什么。**回到语音步骤**会带你回去。语音步骤上的**跳过**会保持这个状态，所以你可以稍后在“设置 > STT 提供商”中完成。

你在早先版本中保存的设置，绝不会被这套设置或更新改动。

## 快速设置 {#quick-setup}

![常规设置面板](../../website/public/screenshots/docs/settings-general.webp)

打开设置（点击齿轮图标，或按 `Ctrl+,`）即可使用所有配置选项。上图是“常规”设置面板。

### 配置语音转文字提供商 {#configure-a-speech-to-text-provider}

NexQ 需要一个 STT 提供商来转录音频。最快的上手方法：

**选项 A：在这台电脑上，免费且私密（推荐）**

1. 打开设置（点击齿轮图标，或按 `Ctrl+,`）
2. 进入 **STT 提供商**，选择 **Parakeet TDT**，下载模型（一次性，466 MB），然后点击**启用**
3. 进入**音频和设备 > 预设**，选择**仅本地（Parakeet）**。它标有**推荐**：“你”和“对方”都用 Parakeet，下载后可离线使用

预设只是保存设置，不会替你下载模型。**免费**是另一个无需密钥的选择：“你”用 Web Speech（你的麦克风音频会发送到在线服务），“对方”用 Parakeet。

Web Speech 只能由一方使用，而且只能用于麦克风。对于“对方”（系统音频），请选本地模型或 Deepgram 这样的云端提供商。

**选项 B：Deepgram 或 Groq（在线，高准确度）**

**最佳质量（在线）** 预设让“对方”使用 Deepgram。你的音频会发送到 Deepgram 的服务器。

1. 打开设置 > STT 提供商
2. 选择 **Deepgram** 或 **Groq**
3. 输入你的 API 密钥（可在 [deepgram.com](https://deepgram.com) 或 [groq.com](https://groq.com) 获取）
4. 点击**测试连接**进行验证

### 配置 LLM 提供商 {#configure-an-llm-provider}

NexQ 用 LLM 在会议中生成 AI 协助。最简单的本地选项：

**选项 A：Ollama（本地，免费，私密）**

1. 在你的机器上安装 [Ollama](https://ollama.ai)
2. 拉取一个模型：`ollama pull llama3.2`（或任何你喜欢的模型）
3. NexQ 启动时会自动检测 Ollama：无需配置
4. 打开设置 > LLM，确认连接并选择你的模型

**选项 B：OpenAI、Anthropic 或 Groq（云端）**

1. 打开设置 > LLM
2. 选择你的提供商
3. 输入你的 API 密钥
4. 从下拉列表中选择一个模型
5. 点击**测试连接**进行验证

## 开始你的第一场会议 {#start-your-first-meeting}

1. **选择音频设备**：在启动器中，选择你的麦克风（用于“你”）和系统音频输出（用于“对方” / 远程参与者）
2. **点击开始会议**，或使用键盘快捷键 `Ctrl+M`。按钮会打开一个小对话框，供你确认音频模式、工作区和场景。`Ctrl+M` 则立即在你的默认工作区开始
3. **悬浮窗**出现（始终置顶，500x700），显示：
   - 带说话人标签（你 / 对方）的实时转录文本
   - 提供情境化建议的 AI 协助面板
4. 会议中**按空格键**，对当前的对话触发 AI 协助
5. 再按 **Ctrl+M** 结束会议

会议会自动保存，包含完整的转录文本、AI 互动和摘要。从列表中打开它即可阅读。会议详情中的 **AI** 菜单有**生成摘要**（已有摘要时为**重新生成摘要**）、**提取行动项**和**建议书签**。在会议有转录文本之前，它们是灰色的。

在会议详情中，**字数**会把每个汉字和日语假名单独计数，因为这些语言的词与词之间没有空格。其他文字（包括韩语）按以空白分隔的词计数。单独的标点不计数。**语速**和标题处的说话人百分比使用同样的计数。

## 显示你的日历 {#show-your-calendar}

NexQ 可以读取你的日历，这样会议就会以其日程命名，主屏幕也会显示你的下一场会议和**加入**按钮。你只需粘贴一个私密链接，无需登录。见[日历](calendar.md)。

## 添加你自己的文件 {#add-your-own-files}

要让 AI 用到你的简历、笔记或课程资料，请打开你要使用的工作区（你一开始有**常规**），点击右侧**资料库**里的**添加**。可以添加文件、文件夹或工具，也可以粘贴文本。几场会议之后，你就可以在工作区聊天中跨它们提问。见[工作区](workspaces.md)和[工作区聊天](workspace-chat.md)。

## 下一步 {#next-steps}

- [面试副驾驶指南](interview-copilot.md)：把 NexQ 用作你的实时面试助手
- [讲座助手指南](lecture-assistant.md)：转录讲座并从中学习
- [音频设置指南](audio-setup.md)：详细的音频设备配置和故障排查
- [AI 提供商指南](ai-providers.md)：比较所有 STT 和 LLM 提供商，找到最合适的
- [工作区](workspaces.md)：把每份工作、每位客户或每门课的会议、聊天和文件分开
- [工作区聊天](workspace-chat.md)：跨一个工作区的会议和文件提问
- [会议窗口布局](meeting-layout.md)：选择并安排面板
- [会议检测](meeting-detection.md)：在通话应用开始和结束时，自动开始和结束会议
- [日历](calendar.md)：用日程为会议命名，并查看接下来是什么
- [用录音添加会议](import-recordings.md)：把手机或视频录音变成一场过往会议
- [转录版本](transcript-versions.md)：重新转录一场已保存的会议并比较结果
- [统计](stats.md)：时长、繁忙的日子、谁说了话，以及你的语速
- [谈话要点](talking-points.md)：通话中阅读的笔记，可跟随你的声音
- [实时笔记和简报](live-notes-and-brief.md)：你说话时为你写好的笔记
- [记忆](memory.md)：工作区保存的事实，带有指回那个时刻的链接
- [资料库](library.md)：文档、文件夹和工具，以及“知识”和“工具”标签
- [使用上下文智能（RAG）](rag-context.md)：载入文档，获得 AI 增强的回答
- [配置指南](configuration.md)：完整的提供商设置和配置选项
- [键盘快捷键](keyboard-shortcuts.md)：完整的快捷键参考
- [故障排查](troubleshooting.md)：常见问题和解决方法
