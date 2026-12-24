---
sourceHash: 78f4ec1f264e
sidebarLabel: AI 提供商
description: 比较所有语音转文字和语言模型提供商，选出适合你的，并说明本地与云端的取舍。
---

# 选择 AI 提供商 {#choosing-ai-providers}

NexQ 使用两类 AI 提供商：用于转录的**语音转文字（STT）**，以及用于 AI 协助的**大语言模型（LLM）**。本指南比较所有可用的提供商，帮助你为自己的用法选出合适的。

## STT 提供商对比 {#stt-provider-comparison}

![STT 提供商设置面板](../../website/public/screenshots/docs/settings-stt-providers.webp)

NexQ 支持 13 个 STT 提供商。每个通道（“你”和“对方”）都可以使用不同的提供商。

| 提供商 | 类型 | 费用 | 准确度 | 速度 | 最适合 |
|----------|------|------|----------|-------|----------|
| Web Speech API | 内置，在线（无需密钥） | 免费 | 良好 | 实时 | 快速设置、长时间会话、英语 |
| Deepgram | 云端 | 按用量付费 | 优秀 | 实时 | 正式使用、高准确度；Flux 知道说话人何时说完 |
| Groq Whisper | 云端 | 免费额度 | 很好 | 极快 | 不花钱也能得到高准确度 |
| [Whisper API](#custom-whisper-endpoint-local-servers) | 云端或自托管 | OpenAI 定价 / 自托管免费 | 很好 | 分批（约 5 秒） | OpenAI 或你自己的兼容服务器 |
| Cartesia | 云端 | 按秒付费 | 很好 | 实时 | 在说话人说完时结束的行（英语、法语、印地语、日语、西班牙语） |
| Whisper.cpp（本地） | 本地 | 免费 | 优秀 | 慢 | Tiny 在快的电脑上可能跟得上实时。Base 和更大的模型在大多数电脑上显示为“仅限文件”：它们读取录音效果很好，但仍可选用于实时。实时的本地首选是 Parakeet |
| ONNX Runtime | 本地 | 免费 | 良好 | 中等 | 均衡的本地选项 |
| Sherpa-ONNX | 本地 | 免费 | 良好 | 中等 | 轻量的本地选项 |
| ORT Streaming | 本地 | 免费 | 良好 | 中等 | 流式本地推理 |
| Parakeet TDT | 本地 | 免费 | 很好 | 中等 | 高质量的本地选项。Orukeet 是 Parakeet TDT 0.6B v3 的多语言微调版本（25 种欧洲语言），是它之下的第二个模型，采用 CC BY-SA 4.0 许可 |
| GigaAM Streaming | 本地 | 免费 | 很好 | 中等 | 人们说话时实时生成俄语和英语文字，每一方使用一个 250 MB 的模型。在“设置 > STT 提供商 > GigaAM Streaming”下下载 |
| Nemotron streaming（在 ORT Streaming 下） | 本地 | 免费 | 很好 | 中等 | 人们说话时实时生成文字，每一方使用一个 0.75 GB 的模型；英语，或 28 种语言。已知限制：在笔记本级 CPU 上，首批实时字词可能需要约 1.3 到 1.6 秒；Parakeet 更快 |
| Azure Speech | 云端 | 按用量付费 | 优秀 | 分批（约 5 秒） | 现有的 Azure Speech REST 转录 |
| Azure MAI Streaming | 云端 | [Azure 定价](https://azure.microsoft.com/en-us/pricing/details/speech/) | 尚未评级（预览版） | 实时流式 | 多语言实时转录；有临时更新和 Azure 最终结果 |
| Windows Speech | 内置，在线（无需密钥） | 免费 | 一般 | 实时 | Windows 上你麦克风的免密钥备用选择 |

**Azure Speech** 和 **Azure MAI Streaming** 是两个不同的提供商。Azure Speech 仍然是基于 REST 的分批选项；Azure MAI Streaming 使用 Microsoft 的 `mai-transcribe-2-streaming` 模型，生成实时的增量转录文本。见下面的 [Azure MAI Streaming 设置](#azure-mai-streaming-public-preview)。

### 选择 STT 提供商 {#choosing-an-stt-provider}

**如果你想要零设置的转录，就从 Web Speech API 开始。** 它开箱即用，不花钱，处理长时间会话也很好。

**如果你需要更高的准确度，请使用 Deepgram 或 Groq。** Deepgram 的 Nova-3 模型是最准确的实时选项。Groq 在免费额度上就有出色的准确度。如果你依赖**自动回答**，请选择 Deepgram 的 **Flux** 模型（设置 > STT 提供商 > Deepgram > 模型）：Flux 会判断说话人是否说完，所以 NexQ 在问题一被问出就作答，而不是等 1.5 秒的安静，并且可以在很可能说完时就开始。英语请选 **Flux**，英语、西班牙语、法语、德语、印地语、俄语、葡萄牙语、日语、意大利语和荷兰语请选 **Flux Multilingual**。Flux 不区分说话人，所以在 Flux 上的线下会议只显示一个“现场”说话人。NexQ 会向 Flux 持续传送静音，因为它需要借此听出一轮话在哪里结束，所以安静的时间也会计入你的 Deepgram 用量；使用 Nova 时，NexQ 会跳过长时间的静音。给一个通道静音会关闭它的 Flux 流，所以静音的时间不花钱。

**如果你希望每一行转录文本都在说话人真正说完一层意思的地方结束，请使用 Cartesia。** Cartesia 的 ink-2 模型根据所说的内容，而不只是停顿，来判断每一轮话在哪里结束。它转录英语、法语、印地语、日语和西班牙语，并检测所说的是哪一种。Cartesia 对通道未静音期间收到的每一秒音频都计费，静音也算：使用它的每个通道约每秒 3 个积分。给一个通道静音会关闭它的 Cartesia 流，所以静音的时间不花钱。要让费用减半，可以让“对方”使用 Cartesia，“你”使用 Web Speech。

**如果隐私至关重要，或者你需要离线能力，请使用本地提供商。** 实时转录请从 Parakeet TDT 0.6B v3 开始：它在大多数电脑上都能跟上一场会议。实时俄语可以试试 **GigaAM Streaming**：它在人们说话时就写出字词，只处理俄语和英语（它无法检测语言，所以要为那一方选一种）。采用 large-v3 模型的 Whisper 能提供最好的本地准确度，但需要大量 CPU/内存。它标有**在大多数电脑上仅限文件**，所以请把它用于录音，或在实时依赖它之前，先用**检查此电脑上的速度**核实。较小的模型（tiny、base）更快，但准确度较低。

**转录乌克兰语时**，请在“设置 > STT 提供商 > 转录语言”下选择**乌克兰语**。离线实时转录请使用 Parakeet TDT 0.6B v3 或离线的 Sherpa-ONNX/ORT 模型。除 Tiny 之外的 Whisper.cpp 模型都标有**在大多数电脑上仅限文件**，所以它们更适合录音，而不是实时通话。云端选项包括 Deepgram Nova-3、Azure Speech、Azure MAI Streaming、Groq Whisper 和 OpenAI Whisper API。更改语言后，请开始一场新会议。有自己语言的一方（见[为每一方使用不同的语言](#a-different-language-for-each-side)）会忽略这项设置。

**转录越南语时**，请在“设置 > STT 提供商 > 转录语言”下选择**越南语**。Deepgram Nova-3、Azure Speech、Azure MAI Streaming 和多语言 Whisper 模型支持越南语；请为每个通道选择支持该语言的模型。内置的 Parakeet 模型不支持越南语。语言的更改在 STT 提供商重新连接时生效，所以更改后请开始一场新会议。有自己语言的一方会忽略这项设置。

**要检测所说的语言**，请在“设置 > STT 提供商 > 转录语言”或“音频和设备 > 转录语言”下选择**自动检测**。请为每一个设为“自动检测”的一方选择能检测语言的提供商：Deepgram Nova-3 或 Flux Multilingual、Azure MAI Streaming、Parakeet TDT 0.6B v3、Orukeet、Nemotron 3.5 ASR Streaming（一个 ORT Streaming 模型）、Groq Whisper、Whisper API，或 Cartesia。能检测到哪些语言取决于模型。更改语言后，请开始一场新会议。

这些无法检测语言：Web Speech、Windows Speech、Azure Speech、GigaAM Streaming、Sherpa-ONNX、ORT Streaming 的 zipformer 和 Nemotron Speech Streaming EN，以及 Parakeet CTC 110M。如果设为“自动检测”的一方使用了其中之一，NexQ 会在设置中显示警告，会议开始时那一方不会被转录（会议中途切换到它们之一会被拒绝，Web Speech 除外，它会带着一条提示而停止）。请为那一方选一种语言，或更换提供商。

**对于句子中间切换语言的语音**，例如夹杂英语技术术语的乌克兰语，请把 **Deepgram Nova-3** 与**自动检测**搭配使用。这种组合会启用 [Nova-3 多语言转录](https://developers.deepgram.com/docs/nova-3-language-prompting)，Deepgram 对它的计费高于单语言的 Nova-3（见 [Deepgram 的定价](https://deepgram.com/pricing)）。

**哪些引擎涵盖哪些语言：** Parakeet TDT 0.6B v3 和 Orukeet 涵盖 25 种欧洲语言（包括乌克兰语和俄语，不含中文、日语、韩语、印地语、阿拉伯语或土耳其语）。Deepgram Flux 只有英语；Flux Multilingual 涵盖英语、西班牙语、法语、德语、印地语、俄语、葡萄牙语、日语、意大利语和荷兰语。Azure MAI Streaming 支持多语言自动检测和明确指定的受支持区域设置；见 [Microsoft 的语言列表](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming)。Nemotron 3.5 ASR Streaming 涵盖 28 种语言（英语、西班牙语、法语、意大利语、葡萄牙语、荷兰语、德语、土耳其语、俄语、阿拉伯语、印地语、日语、韩语、越南语、乌克兰语、波兰语、瑞典语、捷克语、书面挪威语、丹麦语、保加利亚语、芬兰语、克罗地亚语、斯洛伐克语、中文、匈牙利语、罗马尼亚语和爱沙尼亚语）。GigaAM Streaming 只涵盖俄语和英语。Parakeet CTC 110M、ORT Streaming 的 zipformer、Nemotron Speech Streaming EN、英语的 Sherpa-ONNX zipformer，以及 `.en` 和 Distil 的 Whisper.cpp 模型都只有英语。其他 Sherpa-ONNX 模型中，Chinese/Multilingual zipformer 只涵盖中文（不含英语），SenseVoice Small 涵盖中文、英语、日语和韩语。中文请使用 Deepgram Nova-3、多语言 Whisper 模型、Azure Speech、Azure MAI Streaming，或 Sherpa-ONNX SenseVoice Small。

### 自定义 Whisper 端点（本地服务器） {#custom-whisper-endpoint-local-servers}

**Whisper API** 提供商可以把音频发送给任何支持 OpenAI `/v1/audio/transcriptions` API 的服务器，而不是发给 OpenAI，例如 [faster-whisper-server / Speaches](https://github.com/speaches-ai/speaches)，或另一个语音模型的封装。只有音频会发送到你选的服务器，所以在你自己机器上的服务器能让音频不上互联网。

1. 打开设置 > STT 提供商，选择 **Whisper API**。
2. 在**端点**下，输入服务器的基础 URL，例如 `http://127.0.0.1:8000/v1`。粘贴的 `.../audio/transcriptions` URL 会被自动裁剪。它必须以 `http://` 或 `https://` 开头。
3. 在**模型**下，输入服务器所期望的模型名称，例如 `Systran/faster-whisper-small`。
4. 如果服务器不需要密钥，就让密钥栏留空，然后点击**保存并测试**。

需要了解的：

- **你的 OpenAI 密钥是分开的。** 设置了端点后，密钥栏就成了“此服务器的 API 密钥（可选）”，并单独保存。OpenAI 密钥绝不会发送给自定义服务器。清空“端点”栏，就会回到 OpenAI 和你已保存的 OpenAI 密钥。
- **留空就是 OpenAI。** 端点和模型都留空时，NexQ 使用 `https://api.openai.com/v1` 和 `whisper-1`，这需要 OpenAI 密钥。你也可以只设置**模型**（例如 `gpt-4o-transcribe`），继续使用 OpenAI 的另一个模型。
- **不是实时流式。** Whisper API 以约 5 秒为一批发送音频，所以文字会在说出之后几秒才出现。要逐字出现的文字，请使用 Deepgram、Cartesia 或本地流式引擎。
- **保存并测试**会向服务器的转录端点发送半秒钟的静音，所以无法转录的服务器会让测试失败，而不是通过。
- **`http://` 指向另一台机器**会以未加密的方式发送密钥。设置了密钥时，NexQ 会对此发出警告。请使用 `https://`，或让服务器留在这台电脑上。

### Azure MAI Streaming（公开预览版） {#azure-mai-streaming-public-preview}

**Azure MAI Streaming** 是一个独立的提供商（`azure_mai_streaming`），使用 Microsoft 的 `mai-transcribe-2-streaming` 模型。它不是现有的 **Azure Speech** 提供商（`azure_speech`），后者仍向 Azure Speech REST API 发送短的音频批次。新的提供商使用[官方的 Azure Speech SDK for JavaScript](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk)，它已随 NexQ 打包；你不需要安装 Node.js、SDK 或其他运行时。

模型会流式输出在有人说话时不断更新的**临时**文字，接着是已确认分段的 Azure **最终**结果。它默认使用多语言自动检测；你也可以为每一方改设一个明确的受支持区域设置。它**不**区分说话人。NexQ 仍把你的麦克风（“你”）和系统音频（“对方”）放在不同的通道上，但这个提供商不会在同一个通道里识别多个说话人。这个模型处于公开预览阶段；Microsoft 目前说明预览功能没有 SLA，也不建议用于正式的工作负载。请查看 Microsoft 的[概述](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming)，了解当前的可用性和预览限制。

#### 设置 Azure MAI Streaming {#set-up-azure-mai-streaming}

1. 打开 [Azure 门户](https://portal.azure.com/)，然后进入 [Azure AI Services 资源](https://portal.azure.com/#browse/Microsoft.CognitiveServices%2Faccounts)。
2. 在该模型支持的服务区域之一创建一个 **Speech** 资源：`swedencentral`、`centralus`、`eastus2` 或 `southeastasia`。见 Microsoft 的[服务区域信息](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming#availability-and-regions)。
3. 打开资源的**密钥和终结点**页面。复制一个 Speech 资源密钥，并记下它的区域标识符。密钥和区域必须来自同一个资源。
4. 在 NexQ 中，打开**设置 > STT 提供商**，选择 **Azure MAI Streaming**，输入密钥和区域，然后点击**保存并测试**。
5. 在**设置 > 音频和设备**中，为**你**、**对方**或两者选择 **Azure MAI Streaming**。把每一方的语言设为**自动检测**或某个受支持的区域设置。

NexQ 使用的是 [Azure Speech SDK 集成](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk)这条路径。Microsoft 另外的 [Foundry Realtime API](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-realtime) 使用兼容 OpenAI 的 WebSocket 集成，并需要一个 Foundry 模型部署。要在 NexQ 中使用 Azure MAI Streaming，你**不**需要创建 Foundry 部署，也不需要配置那个 Realtime API。

#### 验证实时转录 {#verify-live-transcription}

- 在测试会议中，对着所选的麦克风说话，并通过所选的系统音频设备播放语音。检查你配置的每一方。
- 确认临时字词在你说话时更新，Azure 的最终结果定稿进转录文本。
- 试试**自动检测**，如果想比较，再试一个明确指定的受支持区域设置。
- 如果多个人共用一个通道，他们的话会没有 Azure 的说话人标签；不支持说话人分离。

### 为每一方使用不同的语言 {#a-different-language-for-each-side}

当你和其他人说不同的语言时，请给每一方设置自己的语言。打开**设置 > 音频和设备**，在每张卡片上使用**语言**菜单：**你**、**对方**，或线下会议中的**现场**。这个菜单默认是**默认**（它会写出当前的转录语言），即跟随共享的**转录语言**（设置 > STT 提供商，以及音频和设备顶部），所以在你选择之前什么都不会变。

例如，如果你说英语而其他人说西班牙语，让“你”保持**默认**（英语），把“对方”设为**西班牙语**。每一方的提供商就会各自用自己的语言收听。一方也可以设为**自动检测**，这需要能检测语言的提供商（见上面的列表）；另一方保持自己的语言。

在会议中更改一方的语言，会让转录短暂重启，和更换提供商一样，所以你不需要开始新会议。每张卡片上的语言提示（例如 Flux 不转录乌克兰语）跟随那一方自己的语言。

## LLM 提供商对比 {#llm-provider-comparison}

![LLM 提供商设置面板](../../website/public/screenshots/docs/settings-llm-providers.webp)

NexQ 支持 12 个 LLM 提供商。LLM 驱动所有 AI 功能：协助、说什么、精简、追问、回顾、提问、会议摘要和行动项。

| 提供商 | 类型 | 费用 | 速度 | 最适合 |
|----------|------|------|-------|----------|
| Ollama | 本地 | 免费 | 因模型而异 | 隐私、免费、离线 |
| OpenAI | 云端 | 按用量付费 | 快 | 整体质量最佳 |
| Anthropic | 云端 | 按用量付费 | 快 | 细致、详尽的回答 |
| Groq | 云端 | 免费额度 | 极快 | 速度、免费额度 |
| Google Gemini | 云端 | 免费额度 | 快 | 长上下文、多模态 |
| LM Studio | 本地 | 免费 | 因模型而异 | 带图形界面管理模型的本地方案 |
| OpenRouter | 云端 | 按用量付费 | 不定 | 可使用数百个模型 |
| Claude（订阅，测试版） | 本地 CLI | 包含在你的 Claude 套餐中 | 快 | 使用你自己的 Claude Pro/Max 登录，无需 API 密钥 |
| Antigravity（订阅，测试版） | 本地 CLI | 包含在你的 Google AI 套餐中 | 快 | 通过你的 Google 登录使用 Gemini（和其他）模型，无需 API 密钥 |
| Codex（订阅，测试版） | 本地 CLI | 包含在你的 ChatGPT 套餐中 | 快 | 通过你的 ChatGPT 登录使用 OpenAI 模型，无需 API 密钥 |
| OpenCode（测试版，仅限 Windows） | 本地 CLI | 你自己的提供商账号或密钥 | 因模型而异 | 使用你已提供给 OpenCode 的账号和密钥 |
| 自定义 | 可配置 | 不定 | 不定 | 自托管或自定义端点 |

### 选择 LLM 提供商 {#choosing-an-llm-provider}

**如果你想要免费、私密的 AI 协助，就从 Ollama 开始。** 安装 Ollama，拉取一个模型，NexQ 会自动连接。

**如果你想要质量最好的建议，请使用 OpenAI（GPT-4o）。** GPT-4o 提供最准确、最有上下文感的回答。

**如果你想要不花钱的最快回答，请使用 Groq。** Groq 免费额度中的 Llama 模型，推理速度快，质量也不错。

**如果你已经为 Claude Pro 或 Max 付费，并想不用 API 密钥使用它，请使用 Claude（订阅，测试版）。** 见 [Claude 订阅指南](claude-subscription.md)。

**如果你为 Google AI 或 ChatGPT 付费，请以同样的方式使用 Antigravity 或 Codex（订阅，测试版）。** 安装 CLI（Antigravity 来自 antigravity.google，Codex 用 `npm i -g @openai/codex`），用“设置 > LLM 提供商”里的“登录”按钮登录一次，然后在那里选择“快速”和“深度”模型。NexQ 每次启动都会获取各个 CLI 当前的模型列表。“个人来源”里的笔记文件夹和 MCP 服务器，对这三者都适用。Antigravity 和 Codex 只通过 NexQ 自己的只读笔记工具读取你的笔记，它们不能运行命令、写文件或搜索网页。图片附件需要 Claude 或 OpenCode。

在 macOS 上，NexQ 会先在你的 PATH 中查找 Codex，然后在 `~/.local/bin`、`/opt/homebrew/bin` 和 `/usr/local/bin` 中查找，所以即使你从访达或程序坞打开 NexQ，也能找到标准安装。通过 npm 的安装是经由其包内的原生 Codex 程序启动的，所以 Node 也不必在 PATH 中。

**如果你已经在使用 [OpenCode](https://opencode.ai) 和你自己的提供商账号或 API 密钥，请使用 OpenCode（测试版，仅限 Windows）。**

- **安装并登录。** NexQ 用 OpenCode 1.19.x 测试过，如果安装了其他版本，它会告诉你，所以请安装这个版本：`npm i -g opencode-ai@1.19`。然后在终端中运行 `opencode auth login` 并选择一个提供商。这台电脑上已设置的提供商密钥，例如 `GEMINI_API_KEY`，同样可用，该提供商随后按用量向你计费（NexQ 会在它的模型旁边说明）。你的凭据留在 OpenCode 手里：NexQ 只查看哪些提供商已登录，从不看密钥。然后打开设置 > LLM 提供商，选择 OpenCode 并点击“检查连接”。如果它说“需要 OpenCode 1.19.x”或“选择模型”，请见[故障排查](troubleshooting.md#opencode-says-pick-a-model)。
- **自己选模型。** NexQ 每次启动时，会按提供商分组，列出你已连接的提供商的模型。不会替你选任何东西：请选一个“快速”和一个“深度”模型。OpenCode 以每个模型自己的强度运行，所以没有强度设置。
- **没有免费的云端模型。** OpenCode 还提供一些无需登录的免费模型。NexQ 不提供它们：[OpenCode 自己关于其模型的页面](https://opencode.ai/docs/console/models)把它的免费模型放在那里供 OpenCode 自己使用，并说明其中一些会保留你发送的内容来改进模型，这不适合会议转录文本。由 OpenCode 自己提供的模型（OpenCode Zen）也被排除在外，因为无法把它的免费档和付费档区分开。即使 OpenCode 列出了它们，它们也不会出现在 NexQ 中。
- **你的 OpenCode 设置不受影响。** NexQ 用它自己的空设置运行 OpenCode，所以你的 OpenCode 配置、插件、MCP 服务器、技能和过往会话都不会被加载，也不会被改动。OpenCode 不保留你会议的任何内容：它的会话只存在于内存中，所以不会在任何地方写下它们的历史。NexQ 会关闭每一个 OpenCode 工具，只保留它自己的只读笔记工具和你在“个人来源”下允许的 MCP 服务器，所以 OpenCode 不能为 NexQ 运行命令、写文件或打开网页。NexQ 假定它的模型有 128k 的窗口。
- **目前还不能做的。** 它还不能在运行工具之前询问，所以会更改内容的工具是关闭的，和 Codex、Antigravity 一样。只有当你的“快速”模型能读图片时，图片附件才能用（纯文本模型在列表中有标记）。它只在 Windows 上可用。

**如果你更喜欢细致、推理周到的回答，尤其是对复杂或敏感的话题，请使用 Anthropic（Claude）。**

### 为聊天、笔记和简报选择模型 {#choosing-a-model-for-chat-notes-and-the-brief}

实时回答使用你在上面设置的提供商。三个较新的功能可以用另一个，这样为提问而用的又慢又细致的模型，就不必承担实时回答：

- **[工作区聊天](workspace-chat.md)** 在每个聊天里都有一个**模型**选择器。新聊天从你当前的提供商和模型开始（如果提供商是订阅，则从你的**深度**模型开始）。列表包含你设置好的每一个提供商，也包括自定义服务器（只要它的基础 URL 已保存在**设置 > LLM 提供商 > 自定义**下），无论当前启用的是哪个提供商。如果服务器不列出它的模型，则提供你上次在它上面使用的模型。
- **[实时笔记和简报](live-notes-and-brief.md)** 在**设置 > 实时笔记和简报**中有自己的**模型**。默认的**自动**会写出它将使用的模型，并在每次运行之前重新计算，所以切换提供商会在下一次运行时生效。使用订阅时，它是 CLI 的快速档。使用 OpenAI、Anthropic、Gemini 或 Groq 时，在已知你的提供商自己的列表后（在后台获取），它是该列表中的一个小模型，否则就是你当前的模型。使用 OpenRouter 时，按标价来选择。使用 Ollama、LM Studio 或自定义服务器时，它就是你当前的模型，所以想少花点资源，请自己选一个更小的。
- **[记忆建议](talking-points.md#memory)** 同样有自己的模型，默认是**自动**，而每场会议之后写的摘要（**设置 > 常规**中的**每场会议结束后生成摘要**）使用与“摘要”选项卡相同的模型，并把那场会议的转录文本发送给它。

它们都不会在你的提供商失败时切换到另一个提供商。它们会说明哪里失败了，让你来选择。实时回答始终优先：在本地服务器（Ollama、LM Studio 或本地自定义服务器）上，它可能会停止一个聊天回答，或者暂缓使用同一台服务器的笔记。

只有订阅类提供商和 OpenCode（Claude、Codex、Antigravity、OpenCode）能在聊天中读取文件夹和使用工具。Claude 在使用可能更改内容的工具之前会询问（2.1.328 或更高版本）；Codex、Antigravity 和 OpenCode 还不能询问，所以它们的这类工具是关闭的。API 和本地模型根据 NexQ 找到的段落作答，不能使用工具。

## 本地与云端的取舍 {#local-vs-cloud-tradeoffs}

| 因素 | 本地（Ollama、Whisper、LM Studio） | 云端（OpenAI、Deepgram、Groq） |
|--------|--------------------------------------|--------------------------------|
| **隐私** | 数据从不离开你的机器 | 数据发送到提供商的服务器 |
| **费用** | 免费 | 免费额度或按用量付费 |
| **设置** | 下载并安装模型 | 输入 API 密钥 |
| **准确度** | 良好到优秀（取决于模型） | 优秀 |
| **速度** | 取决于硬件 | 始终很快 |
| **离线** | 无需联网即可使用 | 需要联网 |
| **资源占用** | 推理时 CPU/内存占用高 | 本地资源占用极少 |

**建议**：要获得最好的体验，请使用云端提供商。如果隐私是硬性要求，或者你需要离线能力，再切换到本地。

## 设置 Ollama（本地 LLM） {#setting-up-ollama-local-llm}

Ollama 是运行本地 LLM 最简单的方式。NexQ 启动时会自动检测它。

1. 从 [ollama.ai](https://ollama.ai) 下载并安装 Ollama
2. 打开终端并拉取一个模型：
   ```
   ollama pull llama3.2
   ```
3. 确认模型可用：
   ```
   ollama list
   ```
4. 启动 NexQ。它会在 `http://localhost:11434` 自动检测 Ollama
5. 打开设置 > LLM，确认连接并选择你的模型

在 Ollama 加载模型或思考时，第一次回复可能需要更长时间。服务器还在发送数据时，聊天可以继续运行。如果 Ollama 在任何文字出现之前就中止了回复，NexQ 会再问一次。如果它在文字出现之后才中止，NexQ 会显示错误。连接错误和读取错误会一直显示。

### 会议开始时的 AI 检查 {#the-ai-check-when-a-meeting-starts}

会议开始几秒后，NexQ 会在后台向所选的 AI 发送一个简短的测试请求（“Reply with OK.”）。它从不拖慢录制或转录，也不发送任何转录文本、工作区内容或笔记。对于 Ollama 或 LM Studio 中的本地模型，这个请求同时会把模型加载到内存中，所以第一次真正的回答来得更快。对于订阅类 CLI 提供商，NexQ 改为检查连接。AI 回答时不会显示任何内容。

如果 AI 没有回答，会有一条消息说明原因，例如 Ollama 没有运行，并带有一个打开 AI 设置的按钮。仍在加载的模型则显示较温和的“加载较慢”提示。AI 一旦回答，这条消息就会自己消失，你也可以随时关闭它。如果还没有选择 AI 或模型，就会跳过这项检查。

### 推荐的 Ollama 模型 {#recommended-ollama-models}

| 模型 | 大小 | 质量 | 速度 | 用途 |
|-------|------|---------|-------|----------|
| llama3.2 (3B) | ~2 GB | 良好 | 快 | 快速响应、较低端的硬件 |
| llama3.1 (8B) | ~4.7 GB | 很好 | 中等 | 质量和速度的最佳平衡 |
| mistral (7B) | ~4 GB | 很好 | 中等 | 出色的通用表现 |
| gemma2 (9B) | ~5.4 GB | 很好 | 中等 | 适合做摘要 |

## 设置本地 Whisper（本地 STT） {#setting-up-local-whisper-local-stt}

本地 Whisper 提供高准确度的转录，而不把音频发送到云端。

1. 打开设置 > 语音转文字
2. 为实时会议选择一个本地引擎：**GigaAM Streaming**、**Sherpa-ONNX**、**ORT Streaming** 或 **Parakeet TDT**。也可以选 **whisper.cpp**，但在快的电脑上也只有它的 tiny 模型可能跟得上。Base 和更大的模型标有**在大多数电脑上仅限文件**。它们仍可选用，而**检查此电脑上的速度**会告诉你你的电脑是否跟得上
3. 点击**下载模型**，选择一个模型大小：

| 模型 | 大小 | 准确度 | 速度 | 所需内存 |
|-------|------|----------|-------|-------------|
| tiny | ~75 MB | 一般 | 极快 | ~1 GB |
| base | ~150 MB | 良好 | 快 | ~1 GB |
| small | ~500 MB | 良好 | 中等 | ~2 GB |
| medium | ~1.5 GB | 很好 | 慢 | ~4 GB |
| large-v3 | ~3 GB | 优秀 | 极慢 | ~8 GB |

4. 等待下载完成
5. 在 STT 提供商下拉列表中选择该模型
6. 用音频电平表测试，确认转录正常

**提示**：先用 `small` 模型，它在准确度和速度之间取得了不错的平衡。如果准确度至关重要，而你的硬件能承受，再换到 `large-v3`。

### GigaAM Streaming（俄语和英语） {#gigaam-streaming-russian-and-english}

GigaAM Streaming 是一个本地引擎，在人们说话时就写出俄语和英语的字词。它的音频从不离开你的电脑。

1. 打开设置 > STT 提供商，选择 **GigaAM Streaming**。
2. 下载模型（约 250 MB，一次）。NexQ 会按固定的校验和检查它，并把它保存在自己的模型文件夹里；只有它的五个文件全部到位，引擎才会工作。
3. 在“音频和设备”中，为一方选择 **GigaAM Streaming**，并把那一方的语言设为俄语或英语。它不提供自动检测，对任何其他语言，NexQ 都会向你发出警告。
4. 每个使用 GigaAM 的一方都有自己的**处理间隔**：160 毫秒（默认）、320 毫秒或 640 毫秒。它决定引擎每一步读取多少音频，所以间隔越长，文字更新得越不频繁。实际延迟还取决于你的电脑有多快。在会议中更改它会让音频采集重新启动。

这个模型是 Salute Devices 的 GigaAM v4，采用 MIT 许可，是第三方的 INT8 ONNX 导出版本（见[第三方声明](../../THIRD_PARTY_NOTICES.md)）。模型列表中该模型所在的行会显示它的许可证和它的作者公布的准确率数据。

### 本地模型在真实音频上的表现 {#how-the-local-models-did-on-real-audio}

这些数字由 NexQ 于 2026 年 12 月 4 日测得，使用 NexQ 自己的实时流水线（语音检测、15 秒分段、同一个解码器），在一台快的台式电脑（AMD Ryzen 9 9950X3D2，16 核）上，只用 CPU，使用 NexQ 下载的模型。笔记本会更慢，所以请把速度数字视为最好的情况。它们不是模型作者公布的准确率数据（那些在模型列表里）。WER 是参考文本中出错或缺失的词所占的比例：越低越好。

**会议风格的英语**，来自 [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/)（CC BY 4.0），头戴式麦克风混音，以语料库自己的人工转录文本作为参考。四位说话人都计入评分，包括重叠的语音，所以这些 WER 比干净的朗读语音要高。

| 模型 | ES2008a（17 分钟）WER | IS1009a（14 分钟）WER | 速度，4 线程（解码时间 / 音频时长） | 峰值内存 |
| --- | --- | --- | --- | --- |
| Parakeet TDT 0.6B v3 | 21.7 % | 31.7 % | 0.14 到 0.18 | 1.2 GB |
| Orukeet | 19.3 % | 22.6 % | 0.09 到 0.12 | 1.2 GB |
| GigaAM Streaming（160、320 或 640 毫秒） | 15.7 %、15.0 %、16.0 % | 未测量 | 0.03 到 0.11 | 0.4 GB |

在 ES2008a 的远场麦克风阵列上，Parakeet v3 和 Orukeet 相同（34.4 %）。使用两个线程（两方同时）时，ES2008a 的速度是 0.18（Parakeet v3）和 0.14（Orukeet），仍然远快于实时。GigaAM 只在 ES2008a 上测过。

**俄语**来自 [FLEURS](https://huggingface.co/datasets/google/fleurs) 俄语测试集（CC BY 4.0）：194 个句子，约 3,900 个词，朗读语音。

| 模型 | WER | 速度（解码时间 / 音频时长） | 语音开始后出现首批文字 | 峰值内存 |
| --- | --- | --- | --- | --- |
| GigaAM Streaming，160 毫秒 | 5.5 % | 0.10 | 0.65 秒（中位数） | 0.54 GB |
| GigaAM Streaming，320 毫秒 | 5.0 % | 0.07 | 0.76 秒 | 0.54 GB |
| GigaAM Streaming，640 毫秒 | 4.7 % | 0.06 | 0.95 秒 | 0.54 GB |
| Parakeet TDT 0.6B v3 | 11.5 % | 0.13 | | 1.2 GB |
| Orukeet | 12.0 % | 0.11 | | 1.2 GB |

首批文字的时间来自以真实速度播放的 20 句测试（所以相当于实时会议）：语音开始后出现首批字词，完成的一行在句子结束后约 0.3 到 0.5 秒出现。在那次测试中，GigaAM 平均占用一个 CPU 核心的约 0.7（160 毫秒）、0.4（320 毫秒）和 0.2（640 毫秒）。那次测试规模很小，所以它的 WER 只是粗略的检查。当参考文本把数字拼写出来时，用数字写出的数字会算作错误（约占词数的 2 %）。

这在实际中意味着：

- **Orukeet 与 Parakeet v3**：在会议音频上，Orukeet 漏掉的词更少，产生的近乎空白的行更少，并且快约 30 %。在俄语上两者接近。
- **丢失的文字**：NexQ 会把一长段语音切成最长 15 秒的片段。在两场会议上的这 15 次切分中，两个模型都没有丢失文字。两个模型的 INT8 文件偶尔会在一段清晰语音的几秒内几乎什么都写不出来，无论怎么切。NexQ 现在会用略有不同的取帧方式再次解码这样的片段，这让 Parakeet v3 在两场会议上的 WER 分别降低了 1.2 和 0.9 个百分点（在 3.4.0 的代码上重新测得），Orukeet 则没有变化。只有成为最终行的那一段会被再次解码；有人仍在说话时显示的临时行永远不会重试。它并不能挽救每一种情况，所以仍然可能缺一句话。
- **GigaAM** 是这里俄语最准确的模型，在测试的那一场英语会议上也比 Parakeet 模型表现更好。它只适用于俄语和英语。

## 设置云端提供商（API 密钥） {#setting-up-cloud-providers-api-keys}

所有云端提供商都需要 API 密钥。获取地址如下：

| 提供商 | 获取 API 密钥 | 控制台 |
|----------|-------------|-----------|
| Deepgram | [deepgram.com](https://deepgram.com) | Console > API Keys |
| Groq | [groq.com](https://groq.com) | Console > API Keys |
| Cartesia | [play.cartesia.ai](https://play.cartesia.ai/keys) | API Keys |
| OpenAI | [platform.openai.com](https://platform.openai.com) | API Keys |
| Anthropic | [console.anthropic.com](https://console.anthropic.com) | API Keys |
| Google Gemini | [aistudio.google.com](https://aistudio.google.com) | Get API Key |
| OpenRouter | [openrouter.ai](https://openrouter.ai) | Keys |
| Azure Speech | [portal.azure.com](https://portal.azure.com) | Cognitive Services > Speech |
| Azure MAI Streaming | [Azure 门户](https://portal.azure.com/) | Speech resource > Keys and Endpoint；见[设置步骤](#set-up-azure-mai-streaming) |

### 在 NexQ 中输入 API 密钥 {#entering-api-keys-in-nexq}

1. 打开设置（`Ctrl+,`）
2. 进入提供商部分（STT 或 LLM）
3. 从下拉列表中选择提供商
4. 把你的 API 密钥粘贴到 API 密钥栏
5. 点击**测试连接**进行验证
6. 密钥安全地保存在 **Windows 凭据管理器**中，不在配置文件或明文里

### API 密钥安全 {#api-key-security}

- 密钥保存在 Windows 凭据管理器中，范围限定在你的 Windows 用户账户
- 密钥在应用更新后依然保留
- 要移除密钥：设置 > 提供商 > 移除 API 密钥
- 你也可以通过 Windows 设置 > 凭据管理器来管理密钥
- 在 Windows 上卸载 NexQ 会保留你的密钥，除非你在卸载程序中勾选 **Also delete my meetings, recordings, settings and API keys**（同时删除我的会议、录音、设置和 API 密钥）

## 任何兼容 OpenAI 的 API（以 DeepSeek 为例） {#any-openai-compatible-api-deepseek-example}

“自定义”提供商可以与任何遵循 OpenAI API 的服务通信，而不只是本地服务器。DeepSeek 就是一个例子：

1. 打开设置 > LLM 提供商，选择**自定义**。
2. 把**基础 URL** 设为 `https://api.deepseek.com`。NexQ 会自己加上 `/chat/completions` 和 `/models`，所以不要包含它们。
3. 把**认证类型**设为 **Bearer 令牌**，并把你的 API 密钥粘贴到**令牌**栏。云端 API 会拒绝没有它的请求（**测试连接**返回 401 或 403，通常说明这一项有误）。
4. 点击**测试连接**，然后点击**加载模型**，从列表中选一个模型。
5. 点击**使用自定义生成 AI 回答**。

同样的步骤也适用于其他兼容 OpenAI 的服务：使用该服务文档中的基础 URL。如果你更想用一个密钥访问多个模型，请改选 **OpenRouter** 提供商，而不是“自定义”。

## 小提示 {#tips}

- **混合搭配提供商。** 你可以为“你”和“对方”通道使用不同的 STT 提供商，并为 AI 协助使用另一个 LLM 提供商。例如：麦克风用 Web Speech API，系统音频用 Deepgram，LLM 用 Ollama。
- **从免费选项开始。** Web Speech API（STT）加 Ollama（LLM），能让你不花一分钱就拥有一套完整可用的设置。
- **会议前先测试连接。** 设置新提供商之后，一定要点击“测试连接”，及早发现配置问题。
- **留意付费提供商的用量。** 云端提供商按用量收费。请定期查看你的控制台，避免意外的费用。
- **Groq 的 STT 和 LLM 都有免费额度。** 如果你想要云端的准确度又不想付费，这是最好的选择。

## 下一步 {#next-steps}

- [音频设置指南](audio-setup.md)：配置音频设备，以获得最佳采集效果
- [使用上下文智能（RAG）](rag-context.md)：用你的文档增强 AI 回答
- [配置指南](configuration.md)：详细的提供商配置选项
- [入门指南](getting-started.md)：快速设置演练
