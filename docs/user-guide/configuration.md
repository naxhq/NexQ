# Configuration Guide

NexQ supports multiple STT and LLM providers, configurable audio devices, and local RAG for document context. All settings are accessible via **Settings** (`Ctrl+,`).

## Help on every setting

Every setting in Settings has a small **i** button after its name. Hover it for a moment, or press Tab to reach it, to read what the setting does, the trade-off, and its default. Click it (or press Enter or Space) to keep the note open; Esc, a second click, or a click elsewhere closes it. The note moves with you, so you can point at it to follow a "Learn more" link.

Each page also starts with a one-line summary under its title, and hovering a name in the left list shows the same line. Actions such as **Test connection**, **Reset window positions** or **Copy recent log** show their effect when you hover them. Nothing in Settings uses the plain browser tooltip, so the notes stay hidden from screen sharing together with the rest of NexQ when Hide from screen share is on.

## General Settings

![General Settings panel](../../website/public/screenshots/docs/settings-general.webp)

The General settings panel controls app-wide behavior and preferences. Here you can configure:

- **App behavior**: startup options, system tray behavior, and window preferences
- **Language**: pick the language of NexQ's own screens under **Settings > General > Language**. English is the default, even on a Windows in another language. German, Spanish, French, Brazilian Portuguese, Simplified Chinese, Japanese and Russian are there too, each marked **Preview**. Preview means the translation was made and checked by machine and a native speaker has not reviewed it yet, so some wording may be off. Switching takes effect at once, needs no restart and never touches a running meeting. License and privacy text stays in English. This is not the language you speak in a meeting: that is the transcription language under [Audio & Devices](audio-setup.md). To fix a translation or add a language, see [Adding a language](../contributing-translations.md)
- **Theme and appearance**: light/dark mode and visual customization. A theme change reaches the open meeting window at once. The default transcript and answer text colours follow the theme, so they stay readable in the light theme; a colour you picked yourself is used as chosen
- **Start on Login**: on Windows, opens NexQ in the system tray when you sign in. No window shows, meeting detection runs as usual, and NexQ never starts recording by itself. Click the tray icon, or **Open** in its menu, to see the dashboard. It starts at your sign-in only (this Windows user, no administrator rights) and always uses the NexQ you currently have installed, so an update or a move needs no change. Turn the switch off, or uninstall NexQ, and the entry is removed. You can also turn it off in Task Manager > Startup apps
- **Update preferences**: NexQ downloads updates quietly in the background and shows an "Update ready" button in the footer. Click it to see what's new and install when convenient, or it installs when you quit (never during a meeting). You always get the newest version, even if several came out since your last update. Turn this off under Settings > About > Automatic updates
- **Window positions**: NexQ remembers where the dashboard and the meeting window were, for each set of monitors. **Reset window positions** puts both back on your main screen (see [Meeting Window Layout](meeting-layout.md))
- **Keep NexQ on top**: next to **Hide from screen share**, with a pin button in the dashboard header and the meeting window header. By default only the meeting window stays above your other apps. Turn it off and no NexQ window does, so you can check another app without minimizing the meeting window. Turn it on again and the dashboard stays on top too. On macOS, NexQ leaves the Dock and `⌘Tab` while the meeting window is showing and kept on top, because macOS only lets it float over a full-screen call that way; the menu-bar icon and `⌘B` still bring NexQ up. The small card that says a meeting was detected always shows on top, so you do not miss it
- **Data management**: storage location and cleanup options

**Calendar** has its own page, **Settings > Calendar**, in the Meeting group of the list on the left. So has **Settings > Speakers & People** (telling speakers apart and the people NexQ remembers by voice, see [Audio setup](audio-setup.md#speakers)). Five more settings in **Settings > General** have their own sections below: [Network](#network-and-proxy), [Write a summary after each meeting](#write-a-summary-after-each-meeting), [AI titles](#ai-titles), [Save a copy after each meeting](#save-a-copy-after-each-meeting) and [Keeping recordings and transcripts](#keeping-recordings-and-transcripts). Names and jargon that speech recognition keeps getting wrong go in [Vocabulary](vocabulary.md). To let Claude, Cursor or Codex read your meetings, see [Connect AI apps](other-ai-apps.md).

### Network and proxy

**Settings > General > Network** decides how NexQ reaches AI, speech and translation services. Use it when you are on a network that needs a proxy.

| Mode | What it does |
|------|--------------|
| **System** (default) | Uses the proxy from your Windows settings and from the `HTTPS_PROXY`, `HTTP_PROXY` and `NO_PROXY` variables. If you never set a proxy, nothing changes |
| **No proxy** | Connects directly and ignores any proxy on this computer |
| **Manual** | Sends traffic through the proxy you type |

For **Manual**:

- **Proxy address**: `http://`, `https://` or `socks5://`. Without a prefix, `http://` is used. Example: `http://proxy.company.com:8080`
- **User name** and **Password**: optional. The password is kept in the Windows credential store, not in the settings file
- **Skip the proxy for**: optional, separated by commas. Host names, `*.domain`, IP addresses and ranges work. Use it for internal servers

Press **Test connection** to check the setup. It tells you whether it connected, directly or through which proxy, and how long it took, or why it failed. A change applies to the next request. You don't need to restart.

Things to know:

- Proxy auto-config scripts (PAC and WPAD) are not supported. Choose **Manual** and enter the proxy address
- Local apps such as Ollama and LM Studio never use the proxy
- The proxy applies to what NexQ itself sends: AI, speech and translation services, the subscription tools it starts, and the update download
- Three things run inside the app's web view and follow the Windows proxy setting only, whatever you choose here: **Web Speech**, **Azure MAI Streaming** and the "what's new" notes in the update dialog. If those fail behind a proxy, set the proxy in Windows (Settings > Network & internet > Proxy)

### Write a summary after each meeting

When **Write a summary after each meeting** is on (the default), NexQ writes the summary itself a moment after a meeting ends. It uses the AI provider you set up under **LLM Providers**, with the same model and request as the Summary tab. A subscription tool such as Claude counts as a provider. An old saved setting without this switch reads as on.

It is skipped, quietly, when:

- no AI provider is set up
- the meeting is **kept out of AI**: its transcript is never sent to a model, so its summary is not written by itself (its Summary tab asks first)
- the meeting was very short: under 2 minutes, or only a few spoken lines
- nothing was said in the meeting
- the meeting already has a summary (it never overwrites one)

If it takes longer than 5 minutes or fails, the meeting's Summary tab shows the usual error with **Try again**, and you also get a notice, **Summary couldn't be written**. Nothing retries by itself. A meeting without a summary can always be summarized by hand: right-click it in a list and choose **Summarize**, or use the Summary tab. Old meetings are never summarized in bulk.

The summary is stored with the meeting, so it also goes into the copy saved to a folder (see below). Turn the switch off if you would rather write summaries only when you ask.

#### After you upgrade to 3.2.0

In earlier versions the automatic summary and **AI titles** showed as on but did not run. In 3.2.0 they do. If you upgraded and have an AI provider set up, NexQ tells you once, in a short notice (for example "Auto-Summary and AI titles now run during and after each meeting with Claude."), that they now run with that provider. With a local AI (Ollama, LM Studio or a custom server on your own machine) the notice says "after each meeting" only, because live titles need a cloud or subscription AI. The notice does not appear on a new install, when both switches are off, or when no AI provider is set up. A meeting also gets a live title while it runs (about 3 and 10 minutes in, with a cloud or subscription AI; see [AI titles](#ai-titles)). Switch either one off in **Settings > General** if you would rather not.

### AI titles

When **AI titles** is on (the default), NexQ names your meetings from what was said.

- **During the meeting.** With a cloud or subscription AI, a first title appears after about 3 minutes of talk, and it is refreshed once at 10 minutes. It waits until at least 30 words have been said
- **At the end.** A final title is made after the meeting, from the summary or the transcript
- **A title you type is yours.** Rename a meeting and NexQ never changes its title again. Meetings from before this setting existed count as named by you

Turn the switch off to keep the default names or your own.

### Save a copy after each meeting

Turn on **Save meetings to a folder** to have NexQ write each meeting to a folder when it ends. This runs after the summary and the final title, so the files have both.

1. Switch on **Save meetings to a folder**
2. Click **Choose** and pick a folder
3. Select one or more formats

| Format | File | Holds |
|--------|------|-------|
| **Markdown** (default) | `.md` | Title, summary, action items and the transcript |
| **SRT** | `.srt` | The transcript as subtitles |
| **WebVTT** | `.vtt` | The transcript as web subtitles |
| **JSON** | `.json` | The whole meeting as data |

File names look like `2026-11-30 1405 Weekly sync.md`: the date and time the meeting started, then the title. Characters Windows doesn't allow in names are removed. A file is never overwritten. If the name is taken, NexQ adds `(2)`, `(3)` and so on.

NexQ can't save into its own data folders. If the setting says "Pick the folder again", the folder was lost, so choose it once more. Saving needs a folder and at least one format.

If a copy can't be saved (the folder is gone, the disk is full, or you have no permission), NexQ shows a notice that names the meeting, the folder and the reason, with a **Choose folder** button that opens this setting.

### Keeping recordings and transcripts

**Settings > General**, next to where your data is stored, has two settings:

- **Keep audio recordings**
- **Keep transcripts**

Each can be **Forever**, **1 year**, **3 months**, **1 month**, **1 week** or **1 day**. **Forever** is the default for everyone, so nothing is removed unless you choose a period.

What happens when something is older than the period:

- **Recordings** go to the Recycle Bin. The meeting keeps its transcript, summary and everything else. You can restore the file from the Recycle Bin
- **Transcripts** are deleted, together with their search entries. The meeting stays with its title, summary, notes, action items and chapters, and says "Transcript removed after 1 month"
- **Delete the whole meeting instead** (a checkbox under the two lists) removes the whole meeting when its transcript expires: summary, notes, action items and recording. It works like the Delete button. It is off by default and unavailable while transcripts are kept forever

Age counts from the day the meeting was added to NexQ.

Before NexQ saves a shorter period, it counts what would go and asks you to confirm. The question says, for example, "3 recordings (84 MB) will go to the Recycle Bin", so you can cancel if the number surprises you. If nothing is that old yet, it says so.

Rules:

- **Keep.** The **Keep** button at the top of a meeting pins it. A kept meeting is never touched by any period, and the button then reads **Kept**
- **When it runs.** About 5 minutes after NexQ starts, then once a day. It never runs during a meeting, while a recording is being saved, or while that meeting is being worked on. It shows one quiet notice, and the counts go to the log
- **Saved copies.** Files in your save-to-a-folder folder are never touched

## Speech-to-Text (STT) Providers

![STT Providers settings panel](../../website/public/screenshots/docs/settings-stt-providers.webp)

NexQ uses a two-party audio model: **"You"** (microphone) and **"Them"** (system audio) each have independent STT providers, devices, and mute controls. See the [AI Providers Guide](ai-providers.md) for a detailed comparison of all STT providers and help choosing the right one.

**How the tab works.** Pick an engine from the three groups: **On this computer** (free, offline after a download), **Built-in** (free and no key, but your microphone audio goes online) and **Cloud** (needs an API key). The tab opens on the engine you use for "You"; "Them" is set in Settings > Audio & Devices. Hover (or Tab to) the small **i** beside any engine, setting or switch to read what it does, the trade-off and its default. Below the engine picker you will see, for the engine you picked:

- **API key.** Saved in Windows Credential Manager. **Save & Test** checks the key and saves it only if the check passes; **Clear** deletes it. Whisper API also has an **Endpoint** and a **Model** for your own OpenAI-compatible server, and then the key is optional.
- **Deepgram and Groq cards.** A **Preset** row (it shows **Custom** once you change a setting), the model, and the settings. Deepgram shows its models as cards, each with a tier badge, what it is good for and its price per minute; pick one to use it. Its rows are one flat list. Groq has an **Advanced Settings** bar for the rarely needed options. Deepgram's speaker labels are one setting for every engine, on the Speakers & People page (the **Open Speakers & People** button on the card takes you there), and its keyterms come from your [Vocabulary](vocabulary.md).
- **New Line Pause Duration.** How long a silence starts a new transcript line. It is shared by every engine; Whisper.cpp also has its own **Transcription Tuning** timings.
- **Transcription language.** Shared by both sides unless one has its own language in Audio & Devices. The tab warns when the engine cannot detect or transcribe the language you picked.
- **Test connection.** For engines that need no key. It checks that the engine can start and, for local engines, that a model is downloaded.

### Web Speech API (Built-in)

- **Setup**: None: works out of the box
- **Requires API Key**: No
- **Runs Locally**: No (your mic audio goes to the browser's cloud speech service)
- **Best For**: Quick start, low resource usage
- **Limitations**: Requires an active internet connection on some systems; accuracy varies by browser engine

### Deepgram

- **Setup**: Create an account at [deepgram.com](https://deepgram.com) and generate an API key
- **Requires API Key**: Yes
- **Runs Locally**: No (cloud)
- **Best For**: High-accuracy real-time transcription
- **Models**: nova-3 (recommended), nova-2, nova, enhanced, base; Flux and Flux Multilingual for Auto-Answer
- **Flux**: tells NexQ when a speaker has finished, so Auto-Answer replies at once. It doesn't tell speakers apart. Quiet time counts toward Deepgram usage; muted time doesn't, since muting closes the stream
- **Configuration Options** (Flux uses only numerals, the profanity filter and key terms):
  - Smart formatting, punctuation, numerals
  - Endpointing threshold (silence detection)
  - Diarization, profanity filter
  - Custom key terms

### Groq Whisper

- **Setup**: Create an account at [groq.com](https://groq.com) and generate an API key
- **Requires API Key**: Yes
- **Runs Locally**: No (cloud)
- **Best For**: Fast Whisper inference at low cost
- **Models**: whisper-large-v3, whisper-large-v3-turbo
- **Configuration Options**:
  - Language (auto-detect or specify ISO 639-1 code)
  - Temperature (0.0 to 1.0)
  - Batch segment duration
  - Response format, timestamp granularity

### Cartesia

- **Setup**: Create an account at [cartesia.ai](https://cartesia.ai) and create an API key at [play.cartesia.ai/keys](https://play.cartesia.ai/keys)
- **Requires API Key**: Yes
- **Runs Locally**: No (cloud)
- **Best For**: Real-time transcription where each line ends when the speaker finishes a thought
- **Model**: ink-2. Cartesia decides where each turn ends and detects the language on its own, so there is nothing to configure
- **Languages**: English, French, Hindi, Japanese, Spanish. Settings warns when the selected language isn't one of them
- **Cost**: Billed per second of audio while a channel is unmuted, silence included (about 3 credits per second for each channel that uses Cartesia). Muted time isn't billed: muting closes the stream

### OpenAI Live

- **Setup**: Create an API key at [platform.openai.com](https://platform.openai.com/api-keys). It is the same key Whisper API uses for OpenAI, so if you saved it there, just click **Save & Test**
- **Requires API Key**: Yes
- **Runs Locally**: No (cloud)
- **Best For**: Live text in meetings full of names and terms
- **Model**: gpt-live-transcribe. There is nothing to configure
- **Languages**: The one you pick is sent as a hint. With **Auto-detect**, the model works it out
- **Vocabulary**: The first 100 terms are sent as keywords. Terms with `<` or `>` are left out, because OpenAI refuses them
- **Cost**: Billed by OpenAI per minute, for each channel that uses it. NexQ sends only speech, and muting a channel closes its connection

### Azure MAI Streaming (public preview)

- **Provider ID**: `azure_mai_streaming` (a separate provider from `azure_speech`)
- **Model**: `mai-transcribe-2-streaming`
- **SDK**: Official Microsoft Azure Speech SDK for JavaScript, bundled with NexQ; no separate runtime or SDK installation is needed
- **Setup**: Use a Speech resource key and its matching region. The model is available in `swedencentral`, `centralus`, `eastus2`, and `southeastasia`
- **Live results**: Interim transcript updates while speaking, followed by Azure final results
- **Languages**: Multilingual auto-detection by default, or choose a supported explicit locale per side
- **Diarization**: Not supported. NexQ keeps "You" and "Them" on separate audio channels, but Azure does not label multiple speakers within one channel
- **Existing Azure Speech**: Remains a separate REST-based provider that submits short audio batches; it is not this streaming model

See [Choosing AI Providers](ai-providers.md#azure-mai-streaming-public-preview) for portal setup, the exact setup steps, and a live verification checklist.

### Local engines (Sherpa-ONNX, ORT Streaming, Parakeet TDT, Whisper.cpp)

- **Setup**: Download a model from Settings > STT Providers (each local engine has its own model list)
- **Requires API Key**: No
- **Runs Locally**: Yes
- **Best For**: Offline use, privacy-sensitive environments
- **Live engines**: Parakeet TDT and the other ORT streaming models (Sherpa-ONNX and ORT Streaming) are the local engines built for live use, for "You" and "Them" in Settings > Audio & Devices. Whisper.cpp can also be picked, with limits (next line)
- **Whisper.cpp**: It listens for speech, writes a quick first pass about every second and refines it when you pause, but it is not the live engine. **Tiny** says "May keep up on fast PCs". **Base**, **Small**, **Medium**, **Large v3 Turbo** and **Distil Large v3** (every Whisper model except Tiny) are marked **Files only on most PCs** ("Too slow for live on most PCs"), because the build uses plain CPU instructions and they decode slower than people speak. They read a finished recording well. They stay selectable for live use, in case your PC is fast, and **Check speed on this PC** (below) tells you. Parakeet is much faster for live use. Download a model first; until then the side shows "Needs setup" and a meeting won't start on it. NexQ never switches a side to another engine for you, so a saved choice stays as you made it
- **Not offered**: Qwen3-ASR. It can't stream live on a CPU, so it isn't in the lists
- **Note**: Local models require significant CPU/RAM. Smaller models are faster but less accurate; larger ones are more accurate but slower.

### Managing local models

The model lists in **Settings > STT Providers** have a few tools for choosing and keeping models.

**Live and Files only.** A **Live** model shows text as you speak. A **Files only** model reads a finished recording and can't follow a meeting, so a live picker dims it and says why. It still works for [adding a recording](import-recordings.md) and for [transcribing a meeting again](transcript-versions.md). Each model also lists its memory per side, the languages it covers, its licence, and the published accuracy (word error rate, with the dataset and a link to the source) when there is one.

**Sort and filter.** Above the list:

- **Sort**: **Recommended** (the default: models that keep up live first, then accuracy counted twice as much as speed), **Accuracy** (the rating, then the lowest published error rate), **Speed**, **Size** or **Name**.
- **Language**: **Any**, **Multilingual**, or one language.
- **Use**: **Live and Files only**, **Live**, or **Files only**.
- **Downloaded only**.

When a filter is on, the list says how many models are shown and offers **Clear filters**. Your choices are remembered.

**Check speed on this PC.** Under every downloaded model. NexQ runs the model on a 24-second sample of read English (LibriSpeech, CC BY 4.0) and times it, then says one of:

- **Keeps up live**: it decoded at no more than half the audio's length, which leaves room for a copy on each side.
- **Too slow for live here**.
- **Files only**, with how much faster or slower than real time it reads a recording.

The numbers come with it, as the real-time factor (RTF, decode time over audio time: below 1 is faster than real time) and the seconds measured. It is not available during a meeting, since the check uses the processor at full speed, and only one check or import runs at a time. SenseVoice runs through a separate program and can't be checked this way. **Check again** repeats it.

**Add your own model.** Two buttons above the list:

- **Add model file...** takes a whisper.cpp ggml `.bin` file (for example `ggml-small.bin`). A GGUF file is refused.
- **Add model folder...** takes a folder with an ONNX model: a streaming zipformer, a NeMo CTC or TDT export, or a Nemotron streaming export.

NexQ first looks at what the file says it is, without loading it, and then runs the model on a sample of about 7 seconds of English speech. A model that loads but writes nothing is refused, with the reason. Only a model that passes is copied into NexQ's models folder, so the original can stay where it is. This can take a minute. It isn't available during a meeting.

An added model shows **Yours**. Whisper, zipformer and Nemotron models are **Live**: press **Activate** to use one in meetings. NeMo CTC and TDT models are **Files only**. NexQ may not know which languages a model you added covers, and says so.

**Free models after a while.** At the bottom of the list, **Free models kept in memory between meetings after** takes **5 minutes**, **10 minutes** (the default), **30 minutes** or **Never**. The speech models of a meeting are always freed when the meeting ends. This setting is for models that stay loaded between meetings, such as the translation model. Nothing is freed during a meeting, or while a speed check or the test of an added model runs.

### Windows Native Speech

- **Setup**: Turn on "Online speech recognition" in Windows Settings > Privacy & security > Speech
- **Requires API Key**: No
- **Runs Locally**: No (dictation uses Microsoft's online speech service)
- **Best For**: No-key fallback for your mic on Windows

## LLM Providers

![LLM Providers settings panel](../../website/public/screenshots/docs/settings-llm-providers.webp)

The LLM provider powers all AI features: Assist, What to Say, Shorten, Follow-Up, Recap, Ask Question, Meeting Summary, and Action Items. See the [AI Providers Guide](ai-providers.md) for a detailed comparison of all LLM providers, including local vs cloud tradeoffs and setup instructions.

### Ollama (Local)

- **Setup**:
  1. Download and install from [ollama.ai](https://ollama.ai)
  2. Pull a model: `ollama pull llama3.2` (or `mistral`, `gemma2`, etc.)
  3. NexQ auto-detects Ollama on startup at `http://localhost:11434`
- **Requires API Key**: No
- **Runs Locally**: Yes
- **Best For**: Privacy, no usage costs, offline capability

### OpenAI

- **Setup**: Get an API key from [platform.openai.com](https://platform.openai.com)
- **Requires API Key**: Yes
- **Runs Locally**: No
- **Models**: GPT-4o, GPT-4o-mini, GPT-4-turbo, GPT-3.5-turbo, and more

### Anthropic

- **Setup**: Get an API key from [console.anthropic.com](https://console.anthropic.com)
- **Requires API Key**: Yes
- **Runs Locally**: No
- **Models**: Claude 4 Opus, Claude 4 Sonnet, Claude 3.5 Haiku, and more

### Groq

- **Setup**: Get an API key from [console.groq.com](https://console.groq.com)
- **Requires API Key**: Yes
- **Runs Locally**: No
- **Best For**: Ultra-fast inference
- **Models**: Llama 3, Mixtral, Gemma, and more

### Google Gemini

- **Setup**: Get an API key from [aistudio.google.com](https://aistudio.google.com)
- **Requires API Key**: Yes
- **Runs Locally**: No
- **Models**: Gemini 2.0 Flash, Gemini 1.5 Pro, Gemini 1.5 Flash

### LM Studio (Local)

- **Setup**:
  1. Download from [lmstudio.ai](https://lmstudio.ai)
  2. Download a model and start the local server
  3. NexQ connects to LM Studio's OpenAI-compatible API
- **Requires API Key**: No
- **Runs Locally**: Yes

### OpenRouter

- **Setup**: Get an API key from [openrouter.ai](https://openrouter.ai)
- **Requires API Key**: Yes
- **Runs Locally**: No
- **Best For**: Access to hundreds of models from multiple providers through a single API
- **Features**: Model catalog with pricing, context length, and capability info

## API Key Management

All API keys are stored securely in **Windows Credential Manager** (not in config files or plain text). NexQ uses the Windows `CredentialManager` API to:

- Store keys: `Settings > [Provider] > API Key > Save`
- Test keys: `Settings > [Provider] > Test Connection`
- Delete keys: `Settings > [Provider] > Remove API Key`

Keys are scoped to your Windows user account and persist across app updates.

## Audio Device Configuration

![Audio and Devices settings panel](../../website/public/screenshots/docs/settings-audio-devices.webp)

See the [Audio Setup Guide](audio-setup.md) for a comprehensive guide to audio configuration, including device selection, WASAPI loopback details, and troubleshooting common audio issues.

### Microphone ("You")

Select the input device used for capturing your voice. The device picker shows all available input devices with a live audio level meter for verification.

### System Audio ("Them")

Select the output device used to capture remote participants' audio via Windows loopback (WASAPI). This captures whatever audio is playing through that device, perfect for Zoom, Teams, Google Meet, or any conferencing app.

### Audio Testing

Use the **Test** button next to each device to verify audio levels before starting a meeting. The live peak meter shows real-time audio levels from the selected device.

### Recording

Enable **Recording** to save meeting audio alongside the transcript. Recordings are stored in the app data directory and can be played back from the meeting history. New recordings keep "You" and "Them" on separate tracks inside one file, but play as one mix in NexQ. They are about 50 percent larger than before. See [Audio Setup](audio-setup.md#how-recordings-are-stored).

## Context Intelligence (RAG)

![Context Strategy settings panel](../../website/public/screenshots/docs/settings-context-strategy.webp)

NexQ supports loading documents (PDF, TXT, MD, DOCX) as context for AI responses. When RAG is enabled, the AI uses relevant document chunks to provide more informed answers. See [Using Context Intelligence (RAG)](rag-context.md) for a complete guide to loading documents, best practices by use case, and optimization tips.

### Setup

1. Open Settings > Context Strategy and choose **Local RAG**
2. Configure the embedding model (requires Ollama with an embedding model like `nomic-embed-text`)
3. Add documents in the **Library** of a [workspace](workspaces.md): **Choose files**, or drop them on the window
4. Documents are automatically chunked, embedded, and indexed

### Configuration

- **Chunk size and overlap**: Control how documents are split
- **Top-K results**: Number of relevant chunks included in AI context
- **Similarity threshold**: Minimum relevance score for chunk inclusion
- **Search mode**: Semantic, keyword (FTS), or hybrid search

## Workspaces

Meetings, chats and files are kept in [workspaces](workspaces.md). Most workspace options are on the workspace itself: open it and use **Edit workspace** (name, colour, instructions for the AI, the scenario it starts as, **Also use General**, **Keep separate** and **Make default**) and the **Library** (documents, folders, tools, talking points and memory). Settings keeps the global parts:

- **Settings > Personal Sources**: the list of notes folders and tools, their on and off switches, tool permissions and secret values
- **Settings > Context Strategy**: how documents reach live answers ([Using Context Intelligence](rag-context.md))
- **Settings > Live Notes and Brief**: the model, detail and limit of the [live notes and brief](live-notes-and-brief.md)

[Workspace chat](workspace-chat.md) has its own model per chat, picked in the chat itself. By default it uses the provider and model you set under **LLM Providers**.

## AI Actions

![AI Actions settings panel](../../website/public/screenshots/docs/settings-ai-actions.webp)

The AI Actions panel configures how NexQ's AI assistance behaves during meetings. Key options include:

- **Action types**: enable or disable specific AI modes (Assist, What to Say, Shorten, Follow-Up, Recap, Ask Question)
- **Question Detection**: show questions from the other party as cards in the overlay; click a card to get an answer to that question. A question without a question mark is also found in English, German, Spanish, French, Brazilian Portuguese and Russian, by the transcription language of each side (see [Interview Copilot](interview-copilot.md))
- **Auto-Answer**: off by default. Turn it on to answer the newest detected question automatically, instead of clicking the card you need. With Cartesia or Deepgram Flux, the answer starts as soon as the speaker finishes, or earlier when they have probably finished; if they keep talking, that early answer is dropped and the full question is answered. Other engines wait for 1.5 seconds of quiet, since they can end a line mid-sentence. Asking for something yourself during an automatic answer (`Space`, a number key, a button or a question card) stops it and runs what you asked for; an automatic answer never interrupts yours
- **Response style**: adjust the tone, length, and format of AI responses
- **Context window**: control how much conversation history is sent to the LLM with each request

## AI Scenarios

![AI Scenarios settings panel](../../website/public/screenshots/docs/settings-ai-scenarios.webp)

A scenario is the kind of meeting the AI assumes. It changes the instructions behind live answers, and the summary of a meeting is written with the scenario that meeting was held with. A scenario does not change how questions are detected: that works the same in every scenario. Pick one in the **Active Scenario** list (it is also shown in the start window). It is the scenario a new meeting starts with when a workspace or the start window does not decide otherwise (`Ctrl+M` and the tray use it), and starting a meeting as another scenario never changes it. The built-in scenarios are:

- **Team Meeting** (the default): tracks decisions, action items and who said what
- **Lecture**: key concepts, definitions and audience questions
- **Interview**: questions, responses and follow-ups
- **Webinar**: presentation points and audience Q&A
- **Oral Exam Practice**: a mock oral exam with practice questions, feedback on your answers and knowledge gaps

Each scenario has two prompts you can read and edit: **System Prompt** (the AI's role and behavior during the meeting) and **Summary Prompt** (what the summary of a meeting contains and how it is laid out).

A change to the System Prompt applies from the next meeting: a meeting that is running keeps the prompt it started with. The Summary Prompt used is the one of the scenario the meeting was held with, not the scenario picked now. It is used the next time a summary is made for that meeting, by hand or automatically, so a summary that exists is not rewritten by an edit. A meeting whose custom scenario was deleted, or whose Summary Prompt is empty, gets the standard summary. NexQ asks the AI to write the summary in the language of the transcript, headings included. To always get another language, say so in the prompt, for example "Always answer in English". An edited built-in scenario is marked **Modified**, and **Reset all** puts every prompt of that scenario back to NexQ's original text.

- **Clone**: makes an editable copy of the active scenario, so you can change its prompts without touching the original. The name you give the copy cannot be changed later
- **Create Custom**: starts a new scenario of your own with plain starter prompts
- **Delete**: removes a custom scenario. Built-in scenarios cannot be deleted

Choose the scenario before you start a meeting to get the most relevant AI assistance.

## Confidence Display

![Confidence display settings panel](../../website/public/screenshots/docs/settings-confidence.webp)

The Confidence settings control how NexQ displays transcription confidence indicators. Configure:

- **Highlight Low Confidence**: underline words with uncertain recognition using a dotted line and reduced opacity
- **Confidence threshold**: words below this score (0-100%) get the dotted underline

A higher threshold marks more words. The setting only changes the transcript display; it does not hide or delete text.

## Hotkeys

![Hotkey settings panel](../../website/public/screenshots/docs/settings-hotkeys.webp)

Settings > Hotkeys is one list of every shortcut NexQ has, grouped by what it does (Meetings, Windows and view, AI and Ask, Privacy, Overlay panels) with a search box and a **Reset all** button. Every key can be changed except `Escape`, which always closes the open panels (the developer-only demo key `Ctrl+Shift+D` is not listed).

- **In NexQ**: Assist (`Space`) and the five action keys: What to Say (`1`), Shorten (`2`), Follow-Up (`3`), Recap (`4`) and Ask Question (`5`). Click a key and press the new one; a small reset button on the row brings the original back
- **Any app**: `Ctrl+M` (start or end a meeting), `Ctrl+B` (overlay or dashboard), `Ctrl+,` (Settings), `Ctrl+Shift+H` (hide from screen share), `Ctrl+Shift+Space` (Assist from any app) and `Ctrl+Shift+S` (capture the screen into Ask). They work in every app while NexQ runs and need Ctrl, Alt or Cmd/Win with another key. Each has a switch that turns it off and gives the key back to other apps (Ctrl+B is bold in Word, for example)
- **Overlay keys**: `B` (bookmark), `S` (speaker stats), `K` (bookmarks panel), `M` (mute) and `N` (update the live notes): one letter or number, pressed on its own during a meeting
- **Window keys**: `Ctrl+Shift+O` (switch workspace), `Ctrl+Shift+N` (new workspace), `Ctrl+Shift+Y` (show the Library) and `Ctrl+Shift+L` (dev log). They need Ctrl, Alt or Cmd held with another key. Only `Escape` is fixed
- **Also in General**: Hide from screen share, Assist from any app and Capture screen into Ask show their key in Settings > General with a **Change in Hotkeys** link that opens this page at that row

A key can belong to one action only: if you choose one that is taken, NexQ names the action that has it. If another program already holds a key for Any app, NexQ says so and you pick another.

See [Keyboard Shortcuts](keyboard-shortcuts.md) for the full reference and what each key does.

## Noise Preset

![Noise Preset settings panel](../../website/public/screenshots/docs/settings-noise-presets.webp)

Under **Noise Presets**, the **Noise Environment** list tunes how sensitive NexQ is to speech and how much background noise it ignores. It mainly affects in-person meetings. Pick the room you are in, or leave it on **Default** (no noise filtering, the provider defaults) if you are unsure. The presets are:

- **Quiet Office**: low noise, high sensitivity, catches soft speech
- **Classroom**: moderate noise, tolerates echo, handles shuffling and chatter
- **Conference Hall**: high noise, aggressive filtering, for large rooms and reverb
- **Café / Open Space**: variable noise, balanced sensitivity, for music and conversations nearby

A line under the list shows what the chosen preset sets: the speech sensitivity in percent and the noise gate in dB.

## Translation

![Translation settings panel](../../website/public/screenshots/docs/settings-translation.webp)

The Translation settings choose how the meeting transcript is translated as people speak. Open **Settings > Translation** for:

- **Translation provider**: one of five, then **Make Active** to use it for new translations. **Local & Offline**: **OPUS-MT** translates on this PC with small downloadable models, one per language pair (free and private), and **LLM Translation** asks your active AI provider, so it needs no extra key. **Cloud Providers** send your transcript text to the company named and need your own API key: **Microsoft Translator** (also needs an Azure region), **Google Translate** and **DeepL**
- **Test connection** (or **Save & Test** for a cloud provider): sends a small test request. It does not switch your active provider
- **Target Language**: the language the transcript is translated into. With OPUS-MT it follows the model you activate
- **Source Language**: the language being spoken. **Auto-detect (recommended)** works for most meetings; set it yourself if short or mixed-language lines are guessed wrong
- **Select-to-translate toolbar**: a small translate button appears when you select transcript text
- **Show translations in post-meeting review**: shows the translation toolbar and saved translations when you open a past meeting
- **Cache translations**: keeps translated text on this PC so the same line is not translated again. Old translations are reused if you change provider
