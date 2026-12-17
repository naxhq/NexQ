---
sourceHash: efd568efe33c
sidebarLabel: 讲座助手
description: 用 NexQ 实时转录课堂和讲座，自动划分主题、提取行动项，并给重点时刻加书签。
---

# 如何把 NexQ 用作你的讲座助手 {#how-to-use-nexq-as-your-lecture-assistant}

![NexQ 讲座助手悬浮窗](../../website/public/screenshots/Lecture.png)

NexQ 可以实时转录讲座，自动检测主题并提取行动项，还能让你给重点时刻加书签，方便之后复习。

## 前提条件 {#prerequisites}

- 已安装并运行 NexQ（[入门指南](getting-started.md)）
- 已配置 STT 提供商（[AI 提供商指南](ai-providers.md)）
- 已配置 LLM 提供商（[AI 提供商指南](ai-providers.md)）

## 为讲座做准备 {#setting-up-for-lectures}

### 1. 选择你的 STT 提供商 {#1-choose-your-stt-provider}

打开设置（`Ctrl+,`）> STT 提供商：

- **Web Speech API**：推荐用于讲座。它免费，能很好地应对长时间的讲座（2 小时以上），并提供不受会话限制的连续实时转录。
- **Groq**：准确度比 Web Speech API 更高，有免费额度。适合较短的讲座，或对精确度有要求的场合。
- **Deepgram**：实时流式转录中准确度最高。需要可靠转录技术内容时最合适。

### 2. 选择你的 LLM 提供商 {#2-choose-your-llm-provider}

打开设置 > LLM 提供商：

- **Ollama**（本地，免费）：很适合做讲座摘要和生成问题
- **任何云端提供商**：OpenAI、Anthropic、Groq 或 Gemini 都可以。根据你的偏好和预算选择。

### 3. 选择讲座场景 {#3-select-the-lecture-scenario}

在 NexQ 设置中，选择**讲座**场景。这会让 AI 专注于教学内容：摘要、关键概念提取，以及和学习相关的协助。

## 讲座的音频设置 {#audio-setup-for-lectures}

音频设置取决于讲座是线下的还是线上的。

### 线下讲座 {#in-person-lectures}

- 以**线下**方式开始会议，并在**现场麦克风**下选择麦克风（你笔记本电脑的麦克风或外接麦克风）。见[线下会议](audio-setup.md#in-person-meetings)
- 你为在线会议所做的设置保持不变
- 坐得离麦克风足够近，让它能清楚地拾取讲课人的声音
- 在大教室里，外接 USB 麦克风能显著提升采集质量

### 线上讲座（Zoom、Teams、Google Meet） {#virtual-lectures-zoom-teams-google-meet}

- NexQ 通过 WASAPI 回环自动采集系统音频
- 把 **“对方”声道**设为你的会议应用所使用的音频输出设备
- 讲课人的音频通过系统音频采集：无需额外配置
- 如果你想录下自己的提问，请把“你”声道设为你的麦克风

详细的设备配置见[音频设置指南](audio-setup.md)。

## 讲座期间 {#during-the-lecture}

### 实时转录 {#real-time-transcription}

讲座开始前，用 `Ctrl+M` 开始会议。NexQ 会持续转录，并带有说话人标签（“你”和“对方”）。

### 给重点时刻加书签 {#bookmarking-key-moments}

当讲课人说到重要内容时：

- 点击悬浮窗中的**书签按钮**，标记当前时刻
- 书签带有时间戳，并链接到转录文本中的位置
- 用书签标记关键定义、重要日期、考试提示，或任何你想回头再看的内容

### 主题检测 {#topic-detection}

随着对话的进展，NexQ 会自动把讲座划分成不同主题。每个主题部分都会根据所讨论的内容得到一个标签，方便你之后在转录文本中浏览。

### 行动项提取 {#action-item-extraction}

NexQ 会留意可执行的内容并自动提取：

- 家庭作业
- 阅读作业
- 项目截止日期
- 考试日期和主题
- 学习建议

### 讲座期间的 AI 协助 {#ai-assistance-during-the-lecture}

- 按**空格键**，立即得到 AI 对刚刚讨论内容的摘要
- 按 **4**（回顾），得到到目前为止整场讲座的滚动摘要
- 按 **3**（追问），根据内容生成学习用的问题
- 按 **5**（提问），向 AI 询问关于讲座内容的任何问题

## 讲座之后 {#after-the-lecture}

### 回顾转录文本 {#review-the-transcript}

打开启动器，查看完整的会议记录：

1. **浏览加了书签的时刻**：直接跳到你标记为重要的部分
2. **按主题导航**：用自动生成的主题部分找到特定内容
3. **查看行动项**：检查提取出的家庭作业、截止日期和任务列表

### 用 AI 学习 {#use-ai-for-study}

- 选中转录文本的一部分，让 AI **总结**它
- 用**提问**来检验自己对材料的掌握
- 生成**追问**，加深你的理解

### 导出笔记 {#export-notes}

- 复制完整的转录文本或选中的部分
- 行动项和书签包含在导出内容里
- 把导出的笔记当作学习指南使用

建议的导出文件名会保留你会议标题中的 Unicode 文字，包括中文、日语和韩语。文件名中无效的字符会被移除；结果为空时使用 `meeting`。

## 小提示 {#tips}

- **长时间讲座（2 小时以上）** 请使用 Web Speech API。它能应对长时间的会话，没有会话超时，也不用担心 API 费用。
- **多加书签。** 书签多了也比漏掉重要内容更容易复习。无关的书签之后随时可以删除。
- **用 RAG 载入课程资料。** 讲座之前，把你的教学大纲、教科书节选或以前的讲座笔记，载入这门课的[工作区](workspaces.md)的资料库。这样 AI 回答你的问题时就可以参考它们。上过几次讲座之后，[工作区聊天](workspace-chat.md)可以跨它们全部作答。见[使用上下文智能（RAG）](rag-context.md)。
- **当天复习。** 内容记忆犹新时复习转录文本最有用。用 AI 摘要来生成浓缩的学习笔记。
- **线下讲座**中，放在教室前部附近的外接 USB 麦克风，采集到的音频明显好于笔记本电脑的麦克风。

## 下一步 {#next-steps}

- [音频设置指南](audio-setup.md)：优化麦克风和系统音频的采集
- [使用上下文智能（RAG）](rag-context.md)：载入课程资料作为 AI 的上下文
- [AI 提供商指南](ai-providers.md)：比较各提供商，找到最适合讲座转录的
- [键盘快捷键](keyboard-shortcuts.md)：完整的快捷键参考
