# Audio Setup Guide

NexQ uses a dual-party audio model to capture and transcribe both sides of a conversation independently. This guide covers how audio capture works, how to configure your devices, and how to troubleshoot common audio issues.

## How Dual-Party Audio Works

NexQ captures two independent audio streams:

- **"You" channel**: your microphone, capturing your voice
- **"Them" channel**: system output capture (WASAPI on Windows, Core Audio taps on macOS 14.2+, PipeWire on Linux), capturing remote participants

Each channel has its own:
- Audio device selection
- STT provider (can use different providers for each)
- Mute control (pauses transcription without stopping audio capture)
- Audio level meter (for real-time monitoring)

This separation ensures clean transcription with accurate speaker labels.

## Audio Device Settings

![Audio and Devices settings panel](../../website/public/screenshots/docs/settings-audio-devices.webp)

The Audio and Devices settings panel provides controls for selecting and testing both input and output devices, configuring recording options, and monitoring audio levels in real-time.

## Selecting Your Microphone

### Configuration

1. Open Settings (`Ctrl+,`) > Audio
2. Under **"You" (Microphone)**, select your input device from the dropdown
3. Choose the input entry for your microphone; an audio interface can also appear as a separate output entry with the same name
4. Click **Test** to verify: the live peak meter should respond when you speak

### Choosing the Right Microphone

- **Built-in laptop mic**: works for casual use but picks up ambient noise
- **USB headset mic**: best for meetings. Reduces echo and background noise
- **External USB microphone**: best for lecture recording or quiet environments
- **Bluetooth headset**: works, but may introduce slight audio latency

### Checking Microphone Levels

If the level meter barely moves when you speak:

1. Open **Windows Settings > System > Sound > Input**
2. Select your microphone and increase the **Input volume**
3. Return to NexQ and test again
4. The meter should show clear peaks when you speak at a normal volume

## System Audio Capture

### How It Works

NexQ records the audio playing through your selected output device, including Zoom, Teams, Google Meet, and other applications.

- **Windows 10 and 11:** native WASAPI loopback.
- **macOS 14.2 and later:** a native Core Audio tap on the selected output. The input and output of the same audio interface remain independent.
- **Linux (beta):** PipeWire records what plays to the selected output. Most distributions since 2022 run PipeWire (with `pipewire-pulse` in place of PulseAudio). Without it, NexQ falls back to ALSA and can't record the other side.
- **No virtual cable required** on these platforms.
- **macOS permissions:** grant NexQ microphone and system-audio recording access in **System Settings > Privacy & Security**. Reopen NexQ if macOS requests it.
- **Older macOS:** native output capture is unavailable. A virtual loopback device exposed as an input can be selected instead.

### Configuration

1. Open Settings > Audio
2. Under **"Them"**, leave **Listen to** on **PC sound** and select the output device your meeting app plays audio through
3. Click **Test**: the meter should respond when remote participants speak or when any audio plays through that device

### Which Output Device to Select

Select the device that your conferencing app (Zoom, Teams, etc.) uses for audio output:

- **Speakers**: if you use external speakers (not recommended for meetings due to echo)
- **Headphones / headset**: the best choice. NexQ captures the audio stream even though it goes to your headphones
- **Default output device**: if unsure, this is usually correct

You can verify by playing audio through your meeting app and checking that the "Them" level meter in NexQ responds.

## Listen to: what "Them" hears

In **Settings > Audio & Devices**, the "Them" card has one **Listen to** row. It is always there, one line of three short choices, and it holds everything about what "Them" hears. Hover a choice, or the **i** next to **Listen to**, for the longer explanation:

| Choice | What "Them" hears |
|---|---|
| **PC sound** (sound from this PC) | Everything your PC plays through the output you pick (speakers or headphones). This is the default and how NexQ hears a call. |
| **One app** | Only the app you pick from the list, so music, a video in another tab and notification sounds stay out. |
| **Mic** (a microphone) | A microphone you pick, for a room or a virtual cable. It is not the sound your PC plays: a microphone hears the air in the room. |

The cards line up: the **Speech to text** and **Language** rows sit level across "You" and "Them", and each card's level bar sits right under its own source.

Picking one choice sets everything that goes with it, so the device and the app can never disagree. Choosing **One app** while "Them" was on a microphone moves "Them" to that app right away, and an app picked with no meeting running is the one the next meetings use.

### One app

This needs **Windows 11 (build 20348 or later)**. On an older Windows **One app** is dimmed with **Needs Windows 11** beside it, and **PC sound** keeps working. On macOS per-app audio isn't available yet. It isn't used in an in-person meeting either: the room is one microphone.

Pick the app from the **App** list. The first row, **Call app, found automatically**, follows the call NexQ sees (Zoom, Teams, or the browser a Google Meet runs in, using [meeting detection](meeting-detection.md)) and uses all sound while there is no call, so the first words of a call are not missed. Below it are the call apps that are running, every browser that is running (Chrome, Edge, Firefox, Brave, Opera, Vivaldi and Arc, so a Google Meet in Chrome is one click away even while nobody is talking), and any other app that has opened an audio stream, each with its icon and **Playing** or **Running**. If your saved app is closed, it stays in the list as **Not running**. NexQ itself is never listed. Start the app first if it isn't there.

Your choice is saved. NexQ remembers the app by its program name, not by a running copy, so it finds it again after the app restarts or after you restart NexQ. A browser is captured as a whole: every tab and window of it, not only the call.

With a local speech engine, the first live words of a "Them" sentence can take a little longer with **One app**. In tests most first words showed after about 0.5 seconds, and the slowest 1 in 20 after about 1.0 to 1.3 seconds, against about 0.9 seconds when the same audio was read from a file. This is the same as in 3.3.0, and the finished line comes about 1 second after the speaker pauses, as before.

### Switch in a meeting

The choice applies at once, and only "Them" is changed: transcription keeps running and nothing restarts. During a meeting a line under the row says what "Them" hears now (for example **Now: Zoom only**), and a small chip in the meeting window shows the same words. Click the chip to switch for this meeting only; your saved setting stays. Changing the setting in Settings while a meeting runs applies at once and replaces the choice you made in the meeting. If "Them" is on a microphone the chip says so and points to Settings.

### If the app is quiet or not running

- If the app has made no sound for about 15 seconds, the meeting window shows **No audio from Zoom** (with the app's own name).
- If it isn't running, the notice says **Zoom isn't running** as well, a few seconds after it closed. "Them" stays silent until it starts again, and NexQ attaches to it by itself when it does.
- The notice has **Use all sound from this PC**, which switches this meeting to all sound, and an X to dismiss it. It goes away when sound returns.
- NexQ never switches to all sound on its own, so music can't slip into your transcript without your say.

### Echo cancellation

Echo cancellation still uses all sound from this PC, whichever you choose. Your microphone stays clean even if "Them" listens to one app. It is off the card when "Them" is a microphone. See [Echo or Feedback](#echo-or-feedback).

### Levels

The **Levels** box (formerly Live Monitor) shows live meters, so you can see that the right device or app is making sound, before a meeting and during one. It has the refresh button at the top right and two lists:

- **Devices** (left): every microphone and output on this PC with a live meter. Each row has a small **You | Them** toggle. **You** makes that device the source for "You". **Them** makes it the source for "Them": a microphone sets **Listen to** to **Mic**, an output sets it to **PC sound** on that output.
- **Apps** (right): the apps that are running or playing sound, browsers included, each with a live meter and a **Them** toggle. **Them** sets **Listen to** to **One app** with that app. While "Them" follows **Call app, found automatically**, a line says so and the app being followed is marked once a call is found.

The boxes and the cards above always agree: change one and the other follows. Only what is really in use is marked, each with a check and the side's name: "You" on its device, and "Them" on its microphone, on its output (PC sound) or on its app. With **One app**, the output you used before is not marked, because it only carries the echo reference. The "Them" level bar on the card follows the app's own meter in that case, even if the app plays on another output.

## In-person meetings

Choose **In-Person** when you start a meeting in a room. One microphone records everyone, and the transcript labels it **Room** ([Speakers](#speakers) can tell the voices apart). You and Them are not used.

Under the two cards, **Room microphone** picks that microphone. It starts on:

- Them's microphone, when **Listen to** is set to **Mic** (a room or conference microphone you set up for this)
- otherwise your **You** microphone

The choice is for that meeting only. Your setup for online meetings does not change, so **Them** still hears this PC in the next call. A meeting started from the shortcut or the tray uses the default.

During the meeting, the **Them** card in **Settings > Audio & Devices** shows the room microphone. Picking another microphone there, or in **Levels**, records the room with it at once. **PC sound** and **One app** are dimmed: a room has no PC sound to record.

## Transcription on macOS

Audio capture and speech recognition are separate. Choose a provider for **each** party:

- **Local Parakeet TDT:** download the model once, then select it for both "You" and "Them". It consumes each selected native audio stream without an API key.
- **Cloud providers:** configure their API key before starting capture.
- **Web Speech:** depends on the embedded browser's speech service and may return `service-not-allowed` on macOS. It is not a replacement for selected-output capture.

Parakeet shows words as you speak, as live partials that settle into a line. A line ends at a short pause of about 0.6 seconds (a little less once a line is long), and no line runs longer than 15 seconds. Model processing adds latency; an active level meter does not imply an immediate transcript.

## Language for Each Side

Each card in **Settings > Audio & Devices** has a **Language** menu. It starts on **Default**, which follows the transcription language; pick another to transcribe that side (You, Them, or Room) in its own language, for example you in English and the others in Spanish. See [A different language for each side](ai-providers.md#a-different-language-for-each-side).

## Speakers

**Settings > Speakers & People** (in the Meeting group, right after Calendar) has a **Speakers** card with the switch **Tell speakers apart** (off by default). A second switch under it, [Recognize people I've named](#recognize-people), is off by default too. It names the people on the other side of a call, or in the room at an in-person meeting, as **Speaker 1**, **Speaker 2** and so on. Your own voice is always **You**. There is no second speaker switch in the speech settings: this one drives both ways of doing it.

Under the switch, **How** picks who does the work:

- **Best available**: Deepgram does it when "Them" (or the Room) uses Deepgram Nova. For every other engine, including Deepgram Flux, Groq and the local engines, NexQ's own voice model on this PC does it.
- **Only on this PC**: never asks an online service; the voice model on this PC does it for every engine.

When Deepgram does it, a line is cut where its speaker changes. As in an imported recording, a single word or a phrase under half a second inside someone's sentence stays in their line. During a meeting, up to three words given to someone else in the middle of a sentence also go back into that line once the first person goes on.

A line under it says what happens for "Them" now, for example **Them: Deepgram tells speakers apart**, **Them: this PC**, or **Needs the 28 MB voice model** with a **Download** button. Turning the switch on for a side this PC handles downloads the model once. During a meeting only one of the two names the lines of a side. When Deepgram does and the voice model is also on this PC, NexQ listens for the voices meanwhile and checks Deepgram's speakers once, right after the meeting: a line that sounds like someone else in the meeting moves to that person, and a speaker made only of other people's words disappears. A line you gave to someone yourself stays, and so does every name you typed. With only one voice on that side nothing is checked. Switching to an engine whose speakers are told apart another way during the meeting starts the speaker numbers again: nothing is checked then, and no voice from that meeting is learned for the other side. If NexQ cannot check whether the voice model is on your PC, the line says so and a **Try again** button asks again (it downloads nothing).

A setup with no saved speech engine (a new install, or an old one that never picked) starts on this PC: Parakeet on both sides, shown as **Needs setup** until you download the model or pick another engine. NexQ never starts on Web Speech or an online engine you did not choose.

The voice model is CAM++ (Apache-2.0, trained on VoxCeleb) and costs about 4% of one core. It runs on your PC: no audio leaves it. It cannot be used with Web Speech or Windows speech, which listen outside NexQ; the line says so.

- Rename a speaker on a transcript line. The name sticks for the whole meeting.
- If one line is under the wrong person, click its speaker label (or right-click the line and choose **Change speaker**) and click the right person. NexQ then asks what to move: **Only this line** or **All lines of Speaker 2**. All lines includes what that person says later, so when every line of "Speaker 2" is really Alice, one step fixes them all. Typing the name of someone who is already in the meeting and pressing **Rename everywhere** (or Enter) moves all lines too, instead of making two people with one name. To move just one line, also to a new person, type the name and press **Only this line**. **Undo** puts the detected speaker back on that line, and **Undo for all lines** takes the whole move back. If you change the speech engine or its language during the meeting, or the connection to Deepgram drops, speaker numbers can start again: lines already moved stay where they are, but new lines are no longer moved. The saved meeting and the AI use the person you chose. Lines of **You** and **Room** cannot be changed.
- When the meeting ends, NexQ looks at the whole meeting once more and joins speakers it first told apart by mistake. A speaker you renamed is never joined to another.
- Two people talking at once, very short answers ("yes", "right") and similar voices are the hard cases: expect a line now and then under the wrong speaker.
- Your own microphone ("You") is never analysed in an online meeting. In an in-person meeting everyone is on the room microphone, so every voice is, and the engine used is the one set for "Them" (shown as Room).
- Meetings you already have are not changed on their own, except right after an import or **Transcribe again** (next section). To add speakers to one yourself, press **Recognize people** on it.

### Speakers in a past meeting

A meeting that was recorded without speakers, imported from a file, or transcribed again with an engine that does not tell speakers apart has everyone on the other side as one **Speaker**. NexQ can listen to the saved recording on this PC with the same voice model, tell the voices apart, and give the lines of the other people a speaker. Nothing leaves your PC. It starts in one of two ways:

- By itself, after an import or after **Transcribe again** with an engine that has no speakers, when the **Tell speakers apart** switch is on, the voice model is on this PC and the transcript has no speakers. Turn the switch off to stop that.
- When you press **Recognize people** on the meeting (see [Past and imported meetings](#past-and-imported-meetings)). It needs **Recognize people I've named** on. With that switch off there is no button for this, only the automatic run.

Either way:

- It needs the saved recording and the voice model on this PC (the **Download** button above).
- It runs in the background, one meeting at a time, and shows in the jobs at the top of the meetings list. Like other jobs that use your processor, it waits while a meeting is running.
- The result is a **new transcript version** named **Speakers found on this PC**. The words are the ones you had; only the speakers are new. If the transcript you were using is the one it started from, the new one becomes the one in use, and the earlier one stays under **Versions**, so you can go back to it with **Use this transcript**. Edits you made to the lines carry over.
- Never changed: your own lines (**You**), a line you gave to another speaker, and any speaker you renamed or linked to a person (it keeps its lines and its number).
- A recording from a call is read on the other side's track only. A mixed recording, or one with everyone on one track, is read whole, and an in-person meeting is read from the room.
- A meeting recorded live with a speech engine on this PC has line times that are only close to the audio. NexQ works out where each line was said and gives it a speaker only when one voice clearly covers that stretch. A line it can't place stays as it was.
- One voice found means nothing is changed and no version is made.
- A meeting that already has speakers from its speech service, for example Deepgram, keeps them: the automatic run leaves it alone, and **Recognize people** only works out their voices, without changing the transcript.
- When it starts by itself with **Recognize people I've named** on, the voices in the new version are stored and matched with the people you know, with the same rules as for a live meeting (a close match names the speaker, a fair one shows **John?**, a name you typed is never changed).
- To change who said a line yourself, click the speaker's name on a line from the other side (or right-click the line and choose **Change speaker**), then click the right person of this meeting. NexQ asks what to give them: **Only this line** or **All lines of Speaker 2 (9)**, with the number of lines. A line with no speaker at all offers **All lines without a speaker (97)**, so a meeting transcribed again with an engine that does not tell speakers apart can be fixed in one step, as long as the meeting already has a person with lines to give them to. If no line has a speaker at all (for example when speaker detection is off), there is nobody to choose and **Change speaker** is not offered. The change is saved beside the original line like any other edit, so the words you edited stay, and **Undo** or **Restore all edits** takes it back. A speaker left with no lines drops out of the transcript and the **Speakers** tab, and the numbers there follow the lines. **Recognize people** leaves these lines where you put them. Lines of **You** cannot be changed, and it is not offered while **Show original** is on. To rename the person instead, use **Rename Speaker 2** in the same box.

### Recognize people

Under the **Tell speakers apart** switch there is a second one, **Recognize people I've named** (off by default). With it on, NexQ remembers the voice of each person you name, so later meetings name that person for you. It needs the voice model on this PC (Settings shows **Needs the 28 MB voice model** and a **Download** button until it is there) and an engine NexQ listens to, so it is unavailable with Web Speech or Windows speech. It also works when Deepgram Nova names the lines: during the meeting the voice model then only listens for voices.

How it works:

- Name a speaker (on the Speakers tab, or in the overlay during the meeting). During a live meeting, NexQ adds that person and keeps a voice signature for them when the meeting is saved. In a meeting you already have, NexQ asks first (see [Past and imported meetings](#past-and-imported-meetings)). A speaker needs about 10 seconds of speech in the meeting to have one.
- During a later meeting, once a speaker has talked for about 10 seconds of clear speech, NexQ compares the voice with the people it knows, and looks again every 10 seconds or so. A close match names the speaker in the live transcript and the speaker list, with a small mark that says the name came from a voice NexQ remembers. A fair match shows a name with a question mark, for example **John?**, with a check to confirm and a cross to say no (also on a card at the bottom of the overlay). Anything weaker stays **Speaker 1**.
- A name that is already shown only changes when a different person is clearly a better match on two checks in a row. The meeting never creates people or voice signatures by itself: a voice is stored only after the meeting is saved, and a match you did not confirm teaches NexQ nothing.
- When the meeting ends NexQ checks every voice once more on the whole recording. What you decided during the meeting (a name you typed, a **John?** you confirmed or rejected) always wins over that final check.
- A name you typed is never changed by a match, live or after the meeting. Each person is used once per meeting. Saying no to **John?** teaches NexQ that this voice is not John.
- If you type a name that already belongs to someone (a second **Jack**) in a past meeting, NexQ checks the voice. When one known Jack clearly sounds like it, it asks **Update Jack's voice with this meeting?**. Otherwise it asks **Same Jack as in Weekly sync?** with one button per person and **New person**. People who share a name show as **Jack** and **Jack · 2**.
- A person keeps one color in every meeting. If a meeting has the person on its calendar invite, that makes a match slightly more likely.
- Meetings held while the switch is on are matched automatically. For meetings you already have, or imported ones, use **Recognize people** (next section).
- Matching is a guess. In our tests on meeting recordings it named nobody wrongly at the setting NexQ uses, but those recordings were made on the same microphones; expect fewer matches, not more mistakes, across different rooms and devices.

#### Past and imported meetings

You can teach NexQ voices from a meeting you already have, not only from meetings recorded after you turned the switch on. It needs the voice model on this PC and, unless the meeting's voices are already stored, its saved recording. Everything runs on this PC.

**Recognize people.** Press **Recognize people** at the top of the meeting's Speakers tab, next to the count of its speakers (for example **11 speakers, 4 named**, or **No speakers yet**). You can also choose it in the meeting's **AI** menu (section **Memory and people**), or right-click the meeting in the list and choose **Recognize people**. With **Recognize people I've named** off it is off everywhere: the Speakers tab says to turn the switch on in Settings and has an **Open Settings** button, and the menus say the same. With the switch on it is also off, and its hover text says why, while the meeting is still being recorded or another speakers job is running on it, and, when voices still have to be read, when the voice model or the recording is missing.

- NexQ reads the voice of each speaker from the recording. If the meeting has no speakers yet, it first tells the voices apart and saves that as a new transcript named **Speakers found on this PC** under **Versions**, with the rules of [Speakers in a past meeting](#speakers-in-a-past-meeting). A meeting that already has speakers, for example from Deepgram, keeps its transcript as it is. If the voices of the meeting are already stored (it was recorded with the switch on), the recording is not read again. Speakers you already named are in the review too, with the people whose name matches.
- It runs in the background. In place of the button a progress bar shows the step (**Separating voices**, **Reading voices 4/11**, **Matching**) and a percentage, with **Cancel** next to it, and the meeting list shows the job too. If it stops with an error, the Speakers tab says **Recognizing people stopped** and why, with **Retry** and **Remove**.
- When it is done, the review **Who spoke in this meeting?** opens if you are looking at that meeting. Anywhere else a message says **Recognize people is done for "Weekly sync". Check who spoke.** with **Review**, which opens the meeting and the review. If there is nothing to review, the message says **Nothing to review in "Weekly sync".** **Skip** closes the review without changing anything, and **Review results** next to **Recognize people** opens it again.
- The review has one row per speaker, the one who talked most first, and a line such as **Recognized: 3 · New voices: 2 · To check: 1**. Each row can play a short sample of the voice and says **Who is it?**: a person NexQ thinks it sounds like, with a percentage, **New person**, or **Someone else**. When two people sound close it says so and you pick one. When a name already belongs to someone it asks **Same person** or **Different person**. A voice with too little clean speech says so. Your own voice shows as **You**, and speakers you already confirmed wait under **Already confirmed (2)**.
- Two speakers that sound like the same person get **Merge into Jack**: when you save, their lines move to that speaker and their voices are combined. **Undo merge** takes it back before that.
- Nothing is named, created or saved until you press **Save names**, and only the rows that are checked are saved. A saved row links the speaker to the person, renames it to the person's name and teaches the person this meeting's voice; **New person** makes the person.
- After saving, a message says **Names saved.** with **Undo**, which takes back the people, names and voices the review added. It works for the newest save only: it is refused after a newer save, or after the meeting changed.

**Renaming a speaker in a meeting you already have.** With the switch on, the new name is saved at once. If the speaker has a voice signature in that meeting, a short question appears under the name, with no window:

- A name nobody has: **Remember Jill's voice?** with **Remember** and **Not now**. **Remember** adds Jill as a person with this voice.
- The name of a person NexQ knows, and the voice agrees: **Update Jill's voice with this meeting?** with **Update** and **Not now**. **Update** adds this meeting's voice to Jill. NexQ keeps up to 8 voices per person, and the first 2 are never dropped.
- A name several people share still asks **Same Jack as in Weekly sync?** first.
- **Not now** keeps the name and learns nothing.
- If the speaker has no voice signature in this meeting yet, the question is **Find this voice**, which runs **Recognize people** for this meeting and, when it ends, opens the review.

With the switch off, a rename is just a rename, and nothing is asked or stored.

#### Your own voice

NexQ also learns your own voice, from your microphone in online meetings. Once you have spoken for at least 10 seconds of clear speech in an online meeting, that meeting adds one voice sample of yours. Only the microphone is used, and only while nobody on the other side is talking, so the other party's voice leaking into your microphone is not mistaken for yours. In-person meetings never add to it, because one microphone there hears everyone.

In an in-person meeting, a speaker whose voice matches yours is shown as **You**, live and after the meeting, with the same rules as for other people (a close match names the speaker, a fair one asks **You?**). In the meeting's speaker list the match is saved as the person **You**; the transcript lines keep their normal speaker labels.

In **People**, **You** is listed first with its own quality bar (it grows with each online meeting you were heard in). You can't rename, merge or forget it on its own. **Forget everyone** removes it too, and NexQ learns it again from your next online meeting. NexQ learns and uses it only while **Recognize people I've named** is on.

**Settings > Speakers & People**, under the Speakers card, has a **People** section. It lists everyone NexQ remembers, with their meetings, when they were last heard and how well their voice is known. You can rename a person, merge two entries that are the same person, see their meetings, forget one person, or **Forget everyone**. Turning the switch off keeps what is remembered and asks whether to forget it too.

What is stored, and where:

- For each person: a name, a color, and up to 8 voice signatures (plus up to 8 "this is not them" signatures). For each speaker of a meeting: one voice signature of that meeting. A voice signature is a list of numbers that describes a voice. It is not a recording and cannot be played.
- Everything is stored in NexQ's database on this PC. It is never sent to Deepgram, to an AI provider or to anyone else. Exports, search, the Ask meeting chat, workspace chat and the MCP server never include voice signatures or the list of people. They only see the speaker names written into a meeting.
- NexQ keeps local safety copies of its database file (for example before an upgrade, and recovery copies). They sit next to the database on this PC and contain these signatures too.
- Deleting a meeting deletes its own voice signatures. Signatures a person learned from it stay with that person until you forget the person.
- **Forget** removes the person and all their signatures. Names already written into meetings stay, but are no longer linked to anyone and use their normal color.

## Recording

NexQ can record meeting audio alongside the live transcript.

### Enabling Recording

1. Open Settings > Audio
2. Toggle **Recording** on
3. Recordings are saved in the app data directory (`%APPDATA%\com.nexq.app\`)

### How recordings are stored

New recordings keep your microphone ("You") and the other side ("Them") on two separate tracks inside one file. In NexQ they play as one mix, so you hear the whole call. Keeping the sides apart lets NexQ work on each one on its own later. The cost is size: a new recording is about 50 percent larger than one made by an earlier version. A recording where only one side was heard stays a single track. Recordings made before this change keep working and are not changed.

To remove old recordings automatically, see [Keeping recordings and transcripts](configuration.md#keeping-recordings-and-transcripts).

### Playback

- Open a past meeting from the meeting history in the Launcher
- Use the playback controls to replay audio with the synced transcript
- Jump to specific moments using bookmarks or topic sections

## Common Audio Issues

### No System Audio Detected

**Problem**: The "Them" level meter shows no activity, even though you can hear remote participants.

**Solution**:

1. Verify you selected the correct **output device** in NexQ: it must match the device your meeting app plays audio through
2. Check the output used by your meeting app in **Windows Settings > System > Sound** or **macOS System Settings > Sound > Output**
3. On macOS, check microphone and system-audio recording permissions in **System Settings > Privacy & Security**
4. If startup fails, read the error notification; NexQ does not silently substitute the microphone for an unavailable output

### Microphone Too Quiet

**Problem**: The "You" level meter barely moves, or transcription misses words.

**Solution**:

1. Open **Windows Settings > System > Sound > Input**
2. Select your microphone and increase the **Input volume** slider
3. If the slider is already at maximum, check your microphone's physical gain control (if it has one)
4. Try moving closer to the microphone
5. Switch to a USB headset or external microphone for better sensitivity

### Echo or Feedback

**Problem**: The other side's words also appear under "You", your own voice appears in the "Them" transcript, or you hear echo.

**Solution**:

- **Keep Echo cancellation on** (Settings > Audio, on by default). With speakers, your microphone also hears the other side; NexQ removes what it plays through the "Them" output from the microphone before transcribing it. It works when "Them" is an output device.
- **Use headphones.** This is the most effective fix. Speakers feed your voice back into the system audio loopback.
- Select an **input** for "You" and an **output** for "Them". Both may belong to the same audio interface; choosing its input twice intentionally duplicates the microphone.
- Enable echo cancellation in your meeting app (Zoom, Teams, etc.)

### Wrong Audio Device Selected

**Problem**: NexQ is capturing audio from the wrong device.

**Solution**:

1. Open Settings > Audio
2. Review both the "You" and "Them" device selections
3. Use the **Test** button for each device to verify which one responds to audio
4. If you recently plugged in or unplugged audio devices, the device list may need to refresh: close and reopen Settings

### Audio Cuts Out During Long Meetings

**Problem**: Transcription stops or audio capture pauses during extended sessions.

**Solution**:

- Check that your system is not entering sleep mode during the meeting (Windows Settings > System > Power & Sleep)
- For USB audio devices, disable USB selective suspend in Power Options
- Web Speech API handles long sessions best: consider switching to it for extended meetings
- If the issue persists, end and restart the meeting to reinitialize audio capture

## Noise and Audio Quality

![Noise Preset settings panel](../../website/public/screenshots/docs/settings-noise-presets.webp)

NexQ can match the room you are in. Under **Settings > Noise Presets**, the **Noise Environment** list sets how sensitive NexQ is to speech and how much background noise it ignores. Choose **Quiet Office**, **Classroom**, **Conference Hall** or **Café / Open Space**, or leave it on **Default** (no noise filtering) if you are unsure. It mainly affects in-person meetings. See [Noise Preset](configuration.md#noise-preset) for what each one does.

## Tips

- **Always test before important meetings.** Use the Test buttons in Settings > Audio to verify both channels before starting.
- **Use headphones for meetings.** This prevents echo and gives you cleaner "Them" channel transcription.
- **Check device selection after plugging in new devices.** Windows may change the default device, which can affect NexQ's audio capture.
- **For virtual meetings**, NexQ captures system audio from any app: Zoom, Teams, Google Meet, Discord, or even a phone call played through speakers.
- **Muting a channel** pauses STT transcription for that source but does not stop audio capture or recording. Use this if you want to temporarily stop transcription without ending the meeting.

## Next Steps

- [AI Providers Guide](ai-providers.md): Choose the best STT provider for your audio setup
- [Interview Copilot Guide](interview-copilot.md): Optimize audio for interviews
- [Lecture Assistant Guide](lecture-assistant.md): Audio setup for lecture recording
- [Troubleshooting](troubleshooting.md): More solutions for audio and other issues


### Google transcription

Google transcribes English and Amharic in the language spoken, without translation. It cuts audio at the speaker’s pauses with Silero VAD and sends each piece to `gemini-3.5-transcribe`. While someone speaks for longer than a few seconds, it also sends what was said so far, to show a live preview. Amharic lines can be corrected afterwards by `gemini-4-argon` on the same line. Choose Auto-detect, English or Amharic for a Google side; the provider detects English, Amharic and mixed speech automatically.

Select Google transcription for the desired side in Audio & Devices. In Settings, Speech-to-text, paste service account JSON into its credential field and choose Save & Test. A successful test saves it in the system credential store. A failed replacement keeps the previous account. Clear removes the stored account. Stored service account JSON is not read back into the settings window.

Use a Google Cloud project with both transcription models available and a service account allowed to use them. The project comes from the supplied account. The provider uses the public global endpoint and the app proxy setting. Google receives the audio and your vocabulary words, and may charge for their use.
