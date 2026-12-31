# Add a meeting from a recording

A recording from your phone, a voice memo app, or a video call's own recording file can become a past meeting in NexQ. It gets a transcript, speakers, a summary and the audio, like a meeting you held in NexQ. You can then search it, ask about it in [workspace chat](workspace-chat.md), and edit it.

## Add a recording

There are two ways to start:

- **Add recording** in the meetings list of a workspace. It opens **Add a meeting from a recording**.
- **Drop a file** on the NexQ window. An audio or video file opens the same dialog with that file already chosen. If you drop several, the first one opens and NexQ says to add the others after it. Documents you drop still go to the workspace's [Library](library.md).

In the dialog:

1. **Choose a recording**, or use the one you dropped. NexQ shows its length, format and size.
2. Set the **Title** (optional: the file's name is used when you leave it empty) and **Recorded on**. The date comes from the file's own metadata, or else from when the file was last saved. Change it if you know better. A date more than a day in the future is refused.
3. Pick the **Workspace** (the one you have open is chosen) and the **Language** of the recording. It starts on your transcription language, or on **Auto-detect**.
4. Under **Transcribe with**, pick who transcribes it. Click **Add meeting**.

Every import makes a new meeting. A recording is never added to a meeting you already have. To transcribe the recording of a saved meeting again, see [Transcript versions](transcript-versions.md).

## What it reads

NexQ reads WAV, MP3, AAC and M4A, ALAC, FLAC, Ogg Vorbis and Opus, and the audio of MP4, MKV and WebM video files (the first audio track). The file picker also lists a few other extensions, such as WMA and AMR. If a file can't be read, NexQ says what it can read.

A file on a network share is refused ("Pick a file from a drive on this PC, not a network share or device path."). To import it, copy it to this PC, or map the share to a drive letter first.

The longest recording is **6 hours**. There is no limit on the file's size, only on its length. A longer one is refused with a message.

## Who transcribes it

The dialog lists every engine that can take a file. Services that only work live, such as Web Speech, Windows speech, Azure, Cartesia and OpenAI Live, are not listed.

| Engine | Where the audio goes | Speakers |
|---|---|---|
| **Deepgram** (nova-3 unless you chose another model in Settings) | Sent to Deepgram | Told apart: "Speaker 1", "Speaker 2" |
| **Groq** Whisper | Sent to Groq | One speaker at first (see below) |
| **OpenAI** Whisper, or your own Whisper-compatible server | Sent to OpenAI, or to your server | One speaker at first (see below) |
| **A model on this PC**: Whisper (whisper.cpp), Parakeet, the ORT streaming models, sherpa-onnx | Stays on this PC | One speaker at first (see below) |

Each row says whether it keeps the audio on this PC or sends it away, and a note under the list says it again once you pick a cloud engine. A cloud engine needs its key in Settings, a local one needs its model downloaded. A row that can't be used says why, for example **Add a Deepgram key in Settings**. A local model that does not cover the language you chose is dimmed too ("Doesn't cover French (English only)"). Some sherpa-onnx models, such as SenseVoice, also need the offline speech program, which you download in Settings.

NexQ suggests one for you: the engine you use for "Them" in Settings > Audio when it can take a file, otherwise the best model downloaded to this PC, otherwise the first cloud engine that is set up. Your last choice is remembered. The names and terms in your [vocabulary](vocabulary.md) are passed on to the engines that take them.

When the engine can't tell speakers apart, everything is one speaker named **Speaker**. Rename it in the meeting's Speakers tab, or let NexQ tell the voices apart on this PC: with **Tell speakers apart** on in Settings > Speakers & People and the voice model downloaded, it starts by itself as soon as the import is saved (a second job in the list, **Telling speakers apart**), and the result is a new transcript version named **Speakers found on this PC**. With **Recognize people I've named** on, you can also press **Recognize people** on the meeting's Speakers tab whenever you like: it tells the voices apart first when there are none, then you check who is who before anything is saved. See [Speakers in a past meeting](audio-setup.md#speakers-in-a-past-meeting).

With Deepgram, a line ends where the speaker changes, even in the middle of what Deepgram calls one utterance. A single word, or a short phrase of under half a second, that Deepgram attributes to someone else in the middle of a person's sentence stays in that person's line, because it is far more often a wrong label than a real turn.

## Progress and jobs

An import is a background job. You can keep working, and close the dialog right after you start it. The top of the meetings list shows one row for each recording in progress, imports and recordings being transcribed again:

- **Reading the file**, then **Transcribing... 42%**, then **Saving the meeting**. **Cancel** stops it.
- Jobs run one at a time, in the order you added them.
- If it fails, the row says why and has **Retry**. The X removes it from the list. A recording with no speech in it fails with a message saying so.
- If NexQ was closed while a job ran, the row says **Interrupted**. Press **Retry** to start it again. A job that had not started yet goes on by itself.

The meeting appears in the list when the job is done. The title, summary and other after-meeting steps then run as they do after any meeting, following your settings.

The audio is kept too, so the meeting plays back with its transcript. Its transcript is the **Imported** version. [Retention](configuration.md#keeping-recordings-and-transcripts) counts the meeting's age from the day you added it, not from the day it was recorded.

### During a live meeting

An engine on this PC uses the processor heavily, so it **waits while a meeting is running**. The row says **Waiting for your meeting to end**. If one was already running when you started a meeting, it steps aside, and starts again from the beginning afterwards. An import that uses a cloud engine carries on during a meeting, since the transcribing happens elsewhere.

## Privacy

With a local engine the recording never leaves your PC. With a cloud engine the whole recording is sent to that service to be transcribed (Deepgram gets it in one piece; Groq and OpenAI get it in pieces under 20 MB). Check that you have the right to send it, and tell the people on it if they would expect to be told.

## Next Steps

- [Transcript versions](transcript-versions.md): transcribe a saved meeting again, and compare
- [Edit a transcript](edit-transcripts.md): fix lines of the imported transcript
- [Choosing providers](ai-providers.md): set up the engines
