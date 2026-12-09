# Getting Started with NexQ

NexQ is an AI Meeting Assistant and Real-Time Interview Copilot for Windows, with a macOS and a Linux beta. It runs as a desktop application with real-time transcription, AI-powered assistance, and an always-on-top overlay you can use during meetings.

## System Requirements

- Windows 10 or Windows 11
- Linux (beta, x86_64): Ubuntu 24.04 or later, Debian 13 or later, Fedora 40 or later (glibc 2.39 or newer), with PipeWire for the other side of the call and a Secret Service such as GNOME Keyring or KWallet for your API keys
- 8 GB RAM minimum (16 GB recommended for local STT/LLM)
- Microphone for voice capture
- Internet connection (for cloud STT/LLM providers) or local models installed

## Installation

### 1. Download the Installer

Download the latest `.exe` installer from the [GitHub Releases](https://github.com/naxhq/NexQ/releases) page. The file is named `NexQ_x.x.x_x64-setup.exe`.

### 2. Run the Installer

Double-click the downloaded `.exe` file. You may see a Windows SmartScreen warning since the app is not yet code-signed.

**If Windows SmartScreen appears:**

1. Click **"More info"** (the text link, not the button)
2. Click **"Run anyway"**

The installer uses NSIS and installs per-user (no admin rights required). The default location is `%LOCALAPPDATA%\NexQ`.

### Linux (beta)

Download the AppImage, the `.deb` or the `.rpm` from the same releases page. For the AppImage, run `chmod +x NexQ_*.AppImage`, then start it. Only the AppImage updates itself; a `.deb` or `.rpm` install updates when you install the newer package. Meeting detection, listening to one app only and capturing the screen into Ask are not on Linux yet. Hiding NexQ from screen share works on KDE Plasma 6.6 or later on Wayland ([other desktops](troubleshooting.md#hide-from-screen-share-on-linux)).

### 3. First Launch

After installation, NexQ starts automatically. The first time, a short setup walks you through the audio, the speech engine and the AI model (see [The first-run setup](#the-first-run-setup)). You will see:

- **Launcher window** -- your workspaces: meetings, a chat across them, the files the AI can use, and settings. It opens at 1180x740 (smaller on a small screen) and remembers its size and place. See [Workspaces](workspaces.md)
- **System tray icon** -- NexQ lives in your taskbar tray; closing the window hides it to tray rather than quitting. Click the icon to bring NexQ back

## The first-run setup

The setup is local first. **Nothing is sent to an online service unless you click it.** With no saved settings, NexQ starts with Parakeet, a speech model that runs on your own PC, for both You (your microphone) and Them (the other side).

1. **Welcome.** NexQ looks only on this PC for Ollama and LM Studio. Nothing leaves your computer.
2. **Audio.** Pick your microphone and the speakers or output the call comes out of. **Smart detect sources** listens briefly to each device and picks the ones with sound. It keeps nothing.
3. **Speech to text.** The top card is **On this PC (recommended)**. **Download 465 MB** fetches Parakeet TDT 0.6B v3 (25 languages, most accurate). The smaller choice is **Parakeet 110M** (English, 100 MB). You see the progress, and **Cancel** stops it and deletes the part that came in. If it fails, **Try again** starts over. You can move on to the next step while it downloads. Below the card, **Or send audio to an online service** lists the online engines. Each one says where your audio goes, Web Speech included. Choosing one is a click you make on purpose.
4. **AI model.** Pick Ollama or LM Studio if they run on this PC, a subscription login such as Claude Code or OpenCode, or an online provider with your own key.
5. **All set.** The last step shows what each side will use. If a side still **Needs setup** (for example the model is not downloaded yet), **Start meeting** is off, and a note under it says what is missing. **Go back to the speech step** takes you there. **Skip** on the speech step keeps this state, so you can finish later in Settings > STT Providers.

Settings you saved in an earlier version are never changed by the setup or by an update.

## Quick Setup

![General Settings panel](../../website/public/screenshots/Setting/Setting-General.png)

Open Settings (click the gear icon or press `Ctrl+,`) to access all configuration options. The General settings panel is shown above.

### Configure a Speech-to-Text Provider

NexQ needs an STT provider to transcribe audio. The fastest way to get started:

**Option A: on this PC, free and private (recommended)**

1. Open Settings (click the gear icon or press `Ctrl+,`)
2. Go to **STT Providers**, select **Parakeet TDT**, download the model (one-time, 465 MB) and click **Activate**
3. Go to **Audio & Devices > Presets** and choose **Local only (Parakeet)**. It is marked **Recommended**: Parakeet for both You and Them, offline once downloaded

The preset only saves the settings; it doesn't download the model for you. **Free** is the other no-key choice: Web Speech for You (your microphone audio goes to an online service) and Parakeet for Them.

Web Speech can only be used by one party, and only with a microphone. For "Them" (system audio) pick a local model or a cloud provider such as Deepgram.

**Option B: Deepgram or Groq (online, high accuracy)**

The **Best quality (online)** preset uses Deepgram for Them. Your audio goes to Deepgram's servers.

1. Open Settings > STT Providers
2. Select **Deepgram** or **Groq**
3. Enter your API key (get one from [deepgram.com](https://deepgram.com) or [groq.com](https://groq.com))
4. Click **Test Connection** to verify

### Configure an LLM Provider

NexQ uses an LLM to generate AI assistance during meetings. The easiest local option:

**Option A: Ollama (local, free, private)**

1. Install [Ollama](https://ollama.ai) on your machine
2. Pull a model: `ollama pull llama3.2` (or any model you prefer)
3. NexQ auto-detects Ollama on startup -- no configuration needed
4. Open Settings > LLM to verify the connection and select your model

**Option B: OpenAI, Anthropic, or Groq (cloud)**

1. Open Settings > LLM
2. Select your provider
3. Enter your API key
4. Select a model from the dropdown
5. Click **Test Connection** to verify

## Start Your First Meeting

You can turn on **Check audio and AI before starting** under Settings > General. NexQ checks the selected audio devices and online transcription and sends one short test request to the selected AI provider before creating the meeting. It checks the connection instead for subscription CLI providers. The check is off by default and uses no meeting transcript or workspace material.

1. **Select audio devices** -- In the launcher, choose your microphone (for "You") and system audio output (for "Them" / remote participants)
2. **Press Start meeting**, or use the keyboard shortcut `Ctrl+M`. The button opens a small dialog where you confirm the audio mode, the workspace and the scenario. `Ctrl+M` starts at once in your default workspace
3. The **overlay window** appears (always-on-top, 500x700) showing:
   - Live transcript with speaker labels (You / Them)
   - AI assist panel with contextual suggestions
4. **Press Space** during the meeting to trigger AI Assist on the current conversation
5. **Press Ctrl+M** again to end the meeting

The meeting is saved automatically with full transcript, AI interactions, and summary. Open it from the list to read it. The **AI** menu in the meeting details has **Generate summary** (**Regenerate summary** when there is one), **Extract action items** and **Suggest bookmarks**. They are dimmed until the meeting has a transcript.

In meeting details, **Words** counts each Chinese character and Japanese kana individually, since those languages don't put spaces between words. Other text, including Korean, is counted by whitespace-separated words. Punctuation alone is not counted. **Pace** and the header's speaker percentages use the same counts.

## Show your calendar

NexQ can read your calendar so a meeting is named after its event and the home screen shows your next meeting with a **Join** button. You paste a secret link, with no sign-in. See [Calendar](calendar.md).

## Add Your Own Files

To give the AI your resume, notes or course material, open the workspace you will use (you start with **General**) and click **Add** in the **Library** on the right. Add files, a folder or a tool, or paste text. After a few meetings you can ask questions across them in the workspace chat. See [Workspaces](workspaces.md) and [Workspace chat](workspace-chat.md).

## Next Steps

- [Interview Copilot Guide](interview-copilot.md) -- Use NexQ as your real-time interview assistant
- [Lecture Assistant Guide](lecture-assistant.md) -- Transcribe and study from lectures
- [Audio Setup Guide](audio-setup.md) -- Detailed audio device configuration and troubleshooting
- [AI Providers Guide](ai-providers.md) -- Compare all STT and LLM providers to find the best fit
- [Workspaces](workspaces.md) -- Keep the meetings, chats and files of each job, client or course apart
- [Workspace Chat](workspace-chat.md) -- Ask questions across a workspace's meetings and files
- [Meeting Window Layout](meeting-layout.md) -- Choose and arrange the panels
- [Meeting Detection](meeting-detection.md) -- Start and end meetings when a call app does
- [Calendar](calendar.md) -- Name meetings after their event and see what is next
- [Add a Meeting from a Recording](import-recordings.md) -- Turn a phone or video recording into a past meeting
- [Transcript Versions](transcript-versions.md) -- Transcribe a saved meeting again and compare the results
- [Stats](stats.md) -- Hours, busy days, who talked and how fast you speak
- [Talking Points](talking-points.md) -- Notes you read during a call, with voice-following
- [Live Notes and the Brief](live-notes-and-brief.md) -- Notes written for you while you talk
- [Memory](memory.md) -- Facts a workspace keeps, with a link back to the moment
- [The Library](library.md) -- Documents, folders and tools, and the Knowledge and Tools pills
- [Using Context Intelligence (RAG)](rag-context.md) -- Load documents for AI-enhanced responses
- [Configuration Guide](configuration.md) -- Full provider setup and configuration options
- [Keyboard Shortcuts](keyboard-shortcuts.md) -- Full shortcuts reference
- [Troubleshooting](troubleshooting.md) -- Common issues and solutions
