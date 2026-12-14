# Transcript versions and compare

A meeting's transcript is not set in stone. You can transcribe the saved recording again with another engine, keep every result, switch between them, and compare any two to see where the words differ. Nothing is overwritten: the transcript you had stays until you choose another one.

This page is about whole transcripts. To fix single lines, see [Edit a transcript](edit-transcripts.md).

## Where the versions are

Open a saved meeting and look above the transcript. The **Versions** button shows the transcript in use and, when there is more than one, how many there are, for example **Live · 2**. It opens the **Transcript versions** panel. The button is there once the meeting has a saved transcript.

Every meeting starts with one version:

- **Live**: made while the meeting ran.
- **Imported**: made when you [added the recording](import-recordings.md).

A version you make with **Transcribe again** is named after the engine, for example **Transcribed again · Deepgram nova-3**. A version made when NexQ tells the speakers apart from the recording, by itself after an import or when **Recognize people** finds a meeting has none, is named **Speakers found on this PC**: the same words, with speakers told apart (see [Speakers in a past meeting](audio-setup.md#speakers-in-a-past-meeting)).

Each version in the panel shows its name, **In use** if it is the one the meeting uses, where it came from (**Made while the meeting ran**, **Made when the recording was added**, or **Transcribed again with** the engine), when it was made, and its size in lines and words. A version with edits says how many lines are edited.

**The version in use is the one everything reads.** Search, the AI, summaries, exports and the speakers tab all use it. The others are kept beside it.

## Transcribe again

**Transcribe again**, at the top of the panel, sends the saved recording through speech-to-text once more, in the background. The result is a new version. The transcript in use does not change until you switch.

1. Pick the **Language** of the meeting.
2. Under **Transcribe with**, pick an engine. The list is the same as when you [add a recording](import-recordings.md#who-transcribes-it): Deepgram, Groq, OpenAI or your own Whisper server, and the models downloaded to this PC. Each row says whether the audio stays on this PC or is sent away.
3. Click **Transcribe again**.

The panel shows the job while it runs ("Transcribing again"), and the new version appears when it is done. One meeting can have one such job at a time.

**Two tracks or one.** A recording made by NexQ 3.2.0 or later keeps your microphone and the other people on separate tracks, and each is transcribed on its own. A switch, **Use another provider for my microphone**, lets you pick a different engine for your side. A track with no speech in it is skipped, so no model invents words for it. An older recording has everyone on one track. It is transcribed as one stream, and each new line takes the speaker of the original line it overlaps most in time (or **Unknown**). That version is named **Speakers matched by time**.

**Where the audio goes.** A cloud engine receives the recording. A model on this PC keeps it here, and the job waits while a meeting is running (it shows **Waiting for your meeting to end**). A job that uses a local engine for either side waits.

**When it can't run.** The button is off, with the reason under it, when the meeting has no recording ("This meeting has no recording to transcribe again.") or the file is gone ("The recording of this meeting is gone, so it can not be transcribed again."). If you [delete recordings automatically](configuration.md#keeping-recordings-and-transcripts), old meetings lose this option along with their audio.

It is also off while the last try is still on the list. A job that is running or waiting gives "This meeting is already being transcribed again." One that failed gives "The last try failed. Retry or remove it first." and one that was interrupted (NexQ closed while it ran) gives "The last try was interrupted. Retry or remove it first." The panel row for that job shows the error with **Retry** and **Remove**, and **Cancel** while the job is waiting or running. Retry it or remove it, and the button comes back.

## Switch to another version

Click **Use this transcript** on a version. Search and the AI read it from then on, and NexQ offers to regenerate the summary, since it was written from the other transcript. Nothing is written again by itself.

Edits belong to their version. A new version starts clean, and when you switch back to a version, its edits are still there.

## Compare two versions

**Compare with the one in use**, on any other version, opens **Compare transcripts**. The two transcripts sit side by side, lined up by when things were said, one row for each stretch of time.

- **Left** and **Right** choose which two versions you are looking at. Pick any pair, not only the one in use.
- Words that differ are marked in three ways, and never by colour alone: struck through is only on the left, underlined is only on the right, and a wavy underline is a word that was replaced.
- The header counts them, for example "312 words differ (4.1%)". Capitals and punctuation do not count as differences.
- **Next difference** and **Previous difference** jump from one differing row to the next, so you can read only the places that changed.

Use it to see whether another engine got names, numbers and technical terms right before you switch.

## Delete a version

**Delete** on a version removes it, with any edits made to it. NexQ asks first. The recording and the transcript in use are not touched. You can't delete the version in use: switch to another one first.

When a meeting's transcript is removed, by [retention](configuration.md#keeping-recordings-and-transcripts) or because you delete the meeting, every version goes with it.

## Next Steps

- [Add a meeting from a recording](import-recordings.md)
- [Edit a transcript](edit-transcripts.md)
- [Choosing providers](ai-providers.md)
