# Edit a transcript, keep versions, transcribe again

A saved meeting's transcript can be corrected without losing what was actually said, kept in more than one version, and made again from the recording with another provider or model.

## Edit a line

Open a saved meeting and hover a line in the Transcript tab (or Tab to it).

- **Edit** (pencil): change the text in place. Enter saves, Esc cancels, Shift+Enter starts a new line. Saving a line empty removes it.
- **Remove** (eye): the line folds into "1 line removed · Restore". It is left out of exports, summaries, search and the AI.
- **Restore**: puts the original of one line back.

An edited line shows a small "edited" mark. The words you changed are underlined (a dotted line, never colour alone), and hovering the mark shows the original. **Show original** at the top of the transcript reads the whole transcript as it was said. **Restore all edits** puts every original back (it asks first). **Ctrl+Z** undoes your last change.

The original text and times are never changed; an edit is kept beside them. A line made of several saved lines becomes one when you edit it.

Search, summaries, exports and the AI use the edited text. Search and the AI read the transcript again a moment after you stop editing. If a summary is older than your last edit, a banner says "Transcript edited since this summary" with a **Regenerate** button. Nothing is written again by itself.

Editing is for saved meetings, not one that is running.

## Versions

Every meeting has a **Live** transcript, made while it ran (or **Imported**, for a recording added from a file). **Versions** (above the transcript) lists every transcript the meeting has had.

- **Use this transcript** makes another version the one the meeting uses. Search and the AI read it from then on, and NexQ offers to regenerate the summary.
- **Compare with the one in use** shows two transcripts side by side, lined up by when things were said, with the words that differ marked (struck through: only in the left; underlined: only in the right; wavy underline: replaced). The header says how many words differ, for example "312 words differ (4.1%)". **Next difference** and **Previous difference** move through them from the keyboard.
- **Delete** removes a version you do not use, with its edits. The version in use can not be deleted.

Edits belong to their version. A new version starts clean.

## Transcribe again

**Versions > Transcribe again** sends the saved recording through speech-to-text once more, with a provider you pick, in the background. The result is a new version; your current transcript stays as it is until you switch.

- A recording that kept your microphone and the other people apart is transcribed one side at a time, and each side can have its own provider.
- An older recording has everyone on one track. It is transcribed as one stream, and each new line takes the speaker of the original line it overlaps most in time (else "Unknown"). That version is labelled "Speakers matched by time".
- A cloud provider receives the audio; a model on this PC keeps it here and waits while a meeting is running.
- If the recording was deleted, the button is off and says why.
