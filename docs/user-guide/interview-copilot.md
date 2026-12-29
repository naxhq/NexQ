# How to Use NexQ as Your Interview Copilot

![NexQ Interview Copilot overlay](../../website/public/screenshots/Interview.png)

NexQ can act as your real-time interview copilot: transcribing both sides of the conversation, surfacing AI-powered suggestions, and referencing your resume or job description on the fly.

## Prerequisites

- NexQ installed and running ([Getting Started](getting-started.md))
- An STT provider configured ([AI Providers Guide](ai-providers.md))
- An LLM provider configured ([AI Providers Guide](ai-providers.md))
- Headphones (required to prevent echo)

## Setting Up for an Interview

### 1. Choose Your STT Provider

Open Settings (`Ctrl+,`) > Speech-to-Text and configure providers for both channels:

- **Web Speech API**: zero setup, free, good for English. Best for getting started quickly.
- **Deepgram**: higher accuracy, real-time streaming. Requires an API key from [deepgram.com](https://deepgram.com).
- **Groq**: very fast, free tier available. Requires an API key from [groq.com](https://groq.com).

Set the "You" channel (mic) and the "Them" channel (system audio) independently. For interviews, using the same provider for both channels works well.

### 2. Choose Your LLM Provider

Open Settings > LLM and configure one of these:

- **Ollama with llama3.2**: local, private, free. Your conversation data never leaves your machine. Best for privacy-sensitive interviews.
- **OpenAI GPT-4o**: cloud, highest quality suggestions. Best when you want the most accurate and nuanced AI assistance.

### 3. Select the Interview Scenario

![AI Scenarios settings panel](../../website/public/screenshots/docs/settings-ai-scenarios.webp)

In NexQ Settings, select the **Interview** scenario. This configures the AI prompts to focus on interview-specific assistance: follow-up suggestions, answer framing, and conversational guidance.

### 4. Load Your Resume and Job Description

Use Context Intelligence (RAG) to give the AI background about you and the role:

1. Open the [workspace](workspaces.md) you will start the interview in. A workspace just for the job search keeps these files apart from your other meetings
2. In the **Library** on the right, click **Choose files**
3. Select your resume PDF, the job description, and any company research notes
4. Wait for indexing to complete (progress is shown in the Library)
5. The AI now has context about your background and the role you are interviewing for

After the interview, ask the [workspace chat](workspace-chat.md) things like "What did they ask about my last job?" across all your interviews. Your own [talking points](talking-points.md) can sit in the meeting window as a panel.

See [Using Context Intelligence (RAG)](rag-context.md) for more details on document loading.

## Positioning the Overlay

When the meeting starts, the overlay window (500x700, always-on-top, transparent) appears. Position it carefully:

- Place it **near your webcam** but slightly to the side
- Resize it to a comfortable reading size: you should be able to read suggestions without squinting
- The overlay shows in screen shares like any other window until you turn on **Hide from screen share**, and hiding does not make NexQ undetectable. Some interviews forbid AI help: check that yours allows it
- Turn on **Hide from screen share** (`Ctrl+Shift+H`, `⌘⇧H` on macOS) before the call. Besides keeping NexQ out of the share, the overlay's cursor stays a plain arrow, and NexQ leaves the taskbar (Windows) or the Dock and Cmd+Tab (macOS). On macOS 14 and later, run a test share first: some recorders can still capture NexQ. Turn it off afterwards from the dashboard header
- Use `Ctrl+B` to toggle between the launcher and overlay windows

## During the Interview

1. **Start the meeting** with `Ctrl+M` before the interview begins
2. NexQ transcribes both sides in real-time: your mic captures your voice, and system audio captures the interviewer
3. **AI suggestions appear automatically** as the conversation flows. The AI analyzes the dialogue and provides contextual help
4. Press **Space** to manually trigger AI Assist at any moment for an instant analysis of the current conversation
5. Use the number keys for specific AI modes:
   - `1`: What to Say (suggests your next response)
   - `2`: Shorten (condenses the discussion)
   - `3`: Follow-Up (generates follow-up questions)
   - `4`: Recap (summarizes the conversation so far)
   - `5`: Ask Question (free-form query)

Question detection recognizes `?` and `？`. A question without a question mark is common in live speech, because lines are often cut mid-sentence. For English, German, Spanish, French, Brazilian Portuguese and Russian, NexQ also reads question words ("warum", "cómo", "pourquoi", "почему"), verbs that open a question ("Können Sie", "Pouvez-vous", "Você pode") and interview prompts ("Erzählen Sie", "cuéntame sobre", "parlez-moi de", "fale sobre", "расскажите о"). Each side uses the words of its transcription language, the one picked for that side or else the shared transcription language. On **Auto-detect** it uses the language the speech engine reports, when it reports one; otherwise it reads English plus only the words of the other languages that no other supported language uses as everyday words, so "It was fine" is never taken for a German question. A language without word lists of its own uses the English ones. Anyone can add a language: see [Adding a language to question detection](../contributing-question-detection.md). Phrases that mean "whatever" ("was auch immer", "lo que sea", "quoi que", "o que quer que", "что бы ни") and bare tags ("Right?", "Oder?", "¿Verdad?", "Да?") are not treated as questions. Chinese and Japanese are always recognized: common Chinese question words (such as 什么 / 什麼, 怎么 / 怎麼 and 哪), Chinese sentence endings 吗 / 嗎 and 呢, and Japanese question endings such as ですか, ますか and でしょうか. Suggestions ending in 吧 ("let's…") and phrases such as 没什么 or 无论如何 are not treated as questions. These are heuristic signals: an ambiguous phrase can still be marked as a question.

Detected questions appear as cards in the overlay. Click the card you need to get an answer. To have the newest question answered automatically, turn on **Auto-Answer** in Settings > AI Actions.

In **Settings → AI Actions → AI Behavior**, **Skip connection checks** filters common English and Russian phrases such as “Can you hear me?”. In **Phrases to ignore**, enter one complete phrase per line. For example, “Ready to start?” will still let “Ready to start the migration?” through. Matching ignores case and sentence punctuation. These lines remain in the transcript without triggering a question card or Auto-Answer. Turn off the built-in filter to use just your own list. Clear the field to remove your list.

### Who asked

When you have named the person who asked, the card says so above the question, for example **Alice asked**, with that person's color dot. The name follows the speaker: rename them in the transcript, or let NexQ recognize them from a person you named before ([Speakers](audio-setup.md#speakers)), and the card changes with it, even if the question was asked earlier. When several people speak on the other side and nobody is named yet, the card says **Speaker 2 asked**, so you can tell them apart. With one unnamed voice (a one-to-one interview) it says nothing extra. Older questions in the list show the same person as a color dot with a hover.

When you click a question card, or Auto-Answer answers it, the answer knows who asked too. NexQ adds a line such as `Asked by: Alice` next to the question. If your workspace [memory](memory.md) has a fact that names that person (for example "Alice Chen is the CFO"), up to three of those facts ride along as `About Alice:`, so the answer can fit their role. A name is matched as whole words, ignoring case, and only the name and those facts are sent: never a voice signature or anything else about the person. A meeting kept out of AI is handled as before, and an answer about a finished meeting, about lines you picked, or to a question you typed yourself carries no asker. With an online AI provider the name and those facts go to it like the rest of the live prompt.

For the fastest automatic answers, transcribe the interviewer with Cartesia or Deepgram Flux. Both tell NexQ when the interviewer has finished, so the answer starts right away instead of after 1.5 seconds of quiet. If the interviewer keeps going after a pause, NexQ drops the answer it started and answers the complete question. Press `Space`, or click a question or an action, at any time to get your own answer instead.

### Ask about lines you pick

A question may not show up as a card, or it may run across several lines, or you may want to go back to something said a minute ago. Pick the lines in the transcript and ask about exactly those.

- **Pick a line**: hover it and click the small circle at its left edge (it is also reachable with `Tab`), or `Ctrl`-click (`Cmd`-click on macOS) the line. `Shift`-click picks everything from the last line you picked to this one; `Ctrl+Shift`-click adds that range. A plain click or drag still selects text for copying.
- **Ask at once**: double-click a line to pick it and run Assist on it.
- **Choose the action**: once something is picked, a bar appears at the bottom of the transcript with the count and **Assist**, **Say**, **F/U** and **Ask**. In Ask, type your own question about the lines. The Assist, Say and F/U keys (`Space`, `1`, `3` by default) and the assistant's own buttons do the same, and so does the Assist-from-any-app shortcut. `Esc` or the close button clears the pick.
- **What the AI sees**: the lines you picked, quoted as what was said (not as instructions), together with the usual meeting context, your transcript scope, and your Knowledge and Tools pills. The answer carries an **About 3 selected lines** chip; click it to scroll back to those lines.
- **Limits**: up to 40 lines and about 8,000 characters per question. NexQ tells you when you reach them. New speech never joins a picked line, and lines you picked stay picked while the conversation moves on. A line that is still being transcribed can't be picked yet.

**Important**: use NexQ in an interview only where AI help is allowed, and tell the interviewer you are transcribing.

## After the Interview

1. Press `Ctrl+M` to end the meeting
2. **Review the full transcript** in the Launcher: every word from both sides is saved
3. Check the **AI Call Log** sidebar for all AI suggestions that were generated during the session
4. **Export or copy** the transcript for your notes or follow-up preparation
5. The meeting summary includes key discussion points, questions asked, and action items. If something is missing, the **AI** menu in the meeting details can **Generate summary**, **Extract action items** or **Suggest bookmarks**

## Tips

- **Do a dry run first.** Test your full setup (audio, STT, LLM, overlay position) before the real interview. Run a mock session with a friend or a YouTube video.
- **Mute desktop notifications.** Turn on Windows Focus Assist or Do Not Disturb mode to prevent popups during the interview.
- **Use headphones.** This is not optional: speakers cause echo that feeds your voice back into the "Them" channel, confusing transcription.
- **Load focused documents.** A 2-page resume and a 1-page job description work better than dumping 50 pages of content. Smaller, relevant documents produce better AI context.
- **Test your audio devices.** Use the Test button in Settings > Audio to verify both mic and system audio are working before the interview starts.

## Next Steps

- [Audio Setup Guide](audio-setup.md): Detailed audio device configuration
- [AI Providers Guide](ai-providers.md): Compare all STT and LLM providers
- [Using Context Intelligence (RAG)](rag-context.md): Advanced document loading
- [Keyboard Shortcuts](keyboard-shortcuts.md): Full shortcut reference
