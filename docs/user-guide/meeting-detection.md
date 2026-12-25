# Meeting detection

When a call starts in Zoom, Microsoft Teams, Google Meet, Webex or another call app, NexQ notices. For each app you choose what happens: NexQ asks you, starts a meeting by itself, or leaves that app alone. When the call ends, NexQ can end the meeting too.

Meeting detection works on Windows, on macOS 14 (Sonoma) or later, and on Linux with PipeWire. What it can recognize on a Mac or on Linux depends on your system: see [macOS and Linux](#macos-and-linux). Where it can't work, the switch is off and says why.

## How it works

NexQ checks which app is using your microphone every 3 seconds (you can change this from every second to every 10 seconds). Each check takes a few milliseconds. When a call app holds the microphone for a few seconds, NexQ treats that as a meeting. **It never listens to audio before a meeting starts**: it only reads which process has the microphone open, and the titles of that app's windows.

- **Desktop apps.** A call app counts as soon as it uses the microphone.
- **Browsers.** Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc and, on a Mac, Safari count only when their active tab is a call. Browsers use the microphone for other things too, such as voice typing and recorders.
- **One prompt per call.** If you dismiss the prompt, it won't come back for the same call. A call counts as ended about 10 seconds after the app releases the microphone.
- **Never while recording.** No prompt appears while a NexQ meeting is already running.

## Which apps are detected

| App | Desktop app | In a browser (the tab's title) | Default |
|---|---|---|---|
| Zoom | Zoom | "Zoom Meeting" or "Zoom Webinar" | Ask |
| Microsoft Teams | Teams | "... \| Microsoft Teams" | Ask |
| Google Meet | none | "Meet - ..." or "Google Meet" | Ask |
| Webex | Webex | "Webex" | Ask |
| GoTo | GoTo, GoToMeeting | "GoTo Meeting", "GoToMeeting", "GoTo Webinar", "GoToWebinar" | Ask |
| RingCentral | RingCentral, RingCentral Meetings | "RingCentral" | Ask |
| Whereby | none | "Whereby" | Ask |
| Jitsi | Jitsi Meet | "Jitsi" in the title, a self-hosted one too | Ask |
| Gather | Gather | "Gather" or "Gather Town" | Don't ask |
| Element | Element | "Element" | Don't ask |
| Slack huddles | Slack | a Slack page or pop-out that says "huddle" | Don't ask |
| Discord | Discord | "Discord" | Don't ask |
| WhatsApp | WhatsApp | "WhatsApp" | Don't ask |

The chat apps are off by default because a call there is a side feature, and a voice message holds the microphone too. Turn one on in Settings if you hold meetings there.

An app that is not in this list is not detected. To record it anyway, start the meeting yourself.

## macOS and Linux

Desktop call apps are recognized on every supported system. For a call in a browser tab, NexQ has to read the titles of the browser's windows, and not every system lets it:

| System | Calls in a browser tab |
|---|---|
| macOS 14 or later | Once you allow NexQ under **System Settings > Privacy & Security > Accessibility**. Screen Recording access works too. |
| Linux on X11 | Yes |
| Linux on KDE Plasma (Wayland) | Yes |
| Linux on another Wayland desktop, such as GNOME | In Firefox. In other browsers only when they run under XWayland. |

When something is missing, **Settings > General > Detect meetings** says so. On a Mac, **Allow in System Settings** there asks for the access. If NexQ still says the access is missing after an update although its switch is on, remove NexQ from the Accessibility list and add it again.

If a call app lets go of the microphone while you are muted, NexQ can take that for the end of the call. Click **Keep going** when the countdown appears, or turn off [ending the meeting with the call](#ending-the-meeting-when-the-call-ends).

## Choose what happens for each app

Open **Settings > General > Detect meetings**. Under **When a call starts in**, each app has three choices:

| Choice | What NexQ does |
|---|---|
| **Ask** | Shows the prompt at the top of your screen. Click **Start NexQ** to begin. |
| **Auto-start** (Start automatically) | Starts a meeting without asking. It starts quietly: the meeting window doesn't take the screen or the keyboard from the call. |
| **Don't ask** | Leaves the app alone. |

Meeting apps start on **Ask**. The chat apps (Gather, Element, Slack huddles, Discord, WhatsApp) start on **Don't ask**.

A meeting started automatically is named after the call (or after the app when the call has no title), filed in your default workspace, and starts with that workspace's scenario, or with **Start as** when the workspace has none.

### If you used an earlier version

Earlier versions had one on/off switch for each of Zoom, Teams, Google Meet, Webex, Slack and Discord. NexQ keeps your choices: an app that was on is now **Ask**, and one that was off is **Don't ask**. So Slack and Discord, which started off, stay on **Don't ask** unless you changed them. The apps that are new in 3.3.0 take the defaults above. Nothing is switched to **Auto-start** for you.

## The meeting name

The prompt fills in the call's title when the app shows one:

| App | Title source |
|---|---|
| Microsoft Teams | The meeting window's title (`Weekly sync \| Microsoft Teams` gives "Weekly sync") |
| Google Meet | The tab title when Meet shows the calendar event's name. A bare meeting code (`abc-defg-hij`) means no title. |
| Zoom | Zoom's meeting window is usually titled just "Zoom Meeting", so the name is often blank. |
| Webex | The meeting window's title, when it has one |
| GoTo, RingCentral, Whereby, Jitsi | In a browser, what is left of the tab's title after the app's name. Their desktop apps show no title. |
| Slack, Discord, WhatsApp, Element, Gather | None. A call there is named after a person or a room, so NexQ uses the app's name. |

Click the name in the prompt to type your own. NexQ puts it in front of the usual name and joins the two with a dash. If you type `Weekly sync`, the meeting is named `Weekly sync`, a dash, then `Meeting 2026-10-23 15:02`. With no title, the app's name comes first instead, for example `Zoom`, a dash, then `Meeting 2026-10-23 15:02`.

The chevron next to **Start NexQ** picks the meeting type (Team Meeting, Interview, Lecture…) for this call, and the workspace button picks the workspace.

## The pill

Once a meeting has started from a call, whether you pressed **Start NexQ** or the app was on **Auto-start**, the prompt turns into a small pill at the top of your screen: **Meeting started · Zoom**. It has two buttons:

- **Undo** ends the meeting and deletes it. It is only there during the first 60 seconds of the meeting. After that the button is **End**, which stops the meeting and keeps it.
- **Open** brings up the meeting window. A meeting that started automatically stays out of your way until you press this.

The pill goes away on its own after about 4 seconds. Hold the mouse over it, or focus it with the keyboard, to keep it open for up to 15 seconds. After that it closes anyway, so a mouse left on it can't keep it there. **Esc** closes it.

## Ending the meeting when the call ends

**End the meeting when the call ends** is on by default, and stays on if you are upgrading. It only applies to a meeting that started from a detected call. A meeting you started yourself, or an in-person one, is never ended this way.

When the call ends, a pill appears: **Call ended · Ending in 30 s**.

- **Keep going** cancels it. This meeting is not ended automatically any more.
- **End now** ends the meeting at once, as if you had pressed Stop.
- Do nothing, and the meeting ends after the 30 seconds. If the call comes back before then (you rejoined), the countdown is cancelled.

Rejoining and switching audio devices are short enough not to count: the countdown starts only after the call has been gone for about 10 seconds. If another call takes over, for example you leave a Zoom call and join one in Teams, the first meeting ends at once and the new call is handled by its app's choice (a prompt, an automatic start, or nothing).

Turn the switch off under **Settings > General > Detect meetings** and no meeting ends by itself.

## Other settings

**Settings > General > Detect meetings** also has:

- **On/off.** Detection is on by default.
- **Start as.** The meeting type a prompt starts with.
- **Hide the prompt after.** 30 seconds, 1 minute (default), 2 minutes, or until the call ends. The timer pauses while your mouse is over the prompt.
- **Check for calls.** How often NexQ checks: every 1, 2, 3 (default), 5 or 10 seconds.

Keyboard: **Enter** starts the meeting and **Esc** dismisses the prompt. When [Hide from screen share](../../README.md#privacy) is on, the prompt and the pill are hidden from screen sharing too.

Please always let the other participants know that the meeting is being transcribed.
