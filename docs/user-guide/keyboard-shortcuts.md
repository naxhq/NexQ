# Keyboard Shortcuts

NexQ has three kinds of keyboard shortcut: **global shortcuts** that work even when the app is not focused, **meeting shortcuts** that work during an active meeting when the NexQ window is focused, and single **overlay keys** for the panels of the meeting overlay. Every one of them can be changed in Settings > Hotkeys (Escape, which closes the open panels, is the one exception). The keys in the tables below are the defaults.

During a meeting, the overlay shows the key that works with the current focus. When you switch to another app, Assist shows its global shortcut only if the system registered it. If the shortcut is unavailable, you can still click Assist.

## Hotkey Configuration

![Hotkey settings panel](../../website/public/screenshots/docs/settings-hotkeys.webp)

Settings > Hotkeys is one list of every shortcut, grouped by what it does: Meetings, Windows and view, AI and Ask, Privacy and Overlay panels. Each row has the action, a short description, a label for where the key works (Any app, Overlay, Meeting window or In NexQ) and the key itself. The search box at the top finds an action by its name or by its key, such as `ctrl+m`.

- **Change a key**: click it and press the new one. `Esc` cancels, and `Tab` leaves without changing anything. The change takes effect at once and is saved.
- **Not set**: if two actions were saved on the same key (an older version allowed it), the second one keeps its default key when that is free, and otherwise shows **Not set**. Nothing else changes. Click the row to give it a key.
- **Reset**: a row that is not on its default key has a small reset button. **Reset all** in the header puts every key back (the switches below stay as they are).
- **Where a key works**: a key for **Any app** needs Ctrl, Alt or Cmd/Win held with another key, for example `Ctrl+Shift+H`. A key for **In NexQ** is one key, with or without modifiers; the workspace keys and the Dev log key are In NexQ keys that need Ctrl, Alt or Cmd, so they can't get in the way of typing. An **Overlay** key is a single letter or number, pressed on its own.
- **One conflict check**: a key can only belong to one action. If you pick one that is taken, NexQ says which action has it and keeps the old key. Keys NexQ keeps for itself (`Escape`, Ctrl+C and the other editing keys, and `Ctrl+Shift+D`, which switches demo mode, a developer key that isn't listed) can't be used.
- **Another app has the key**: if the system refuses a key for Any app because another program already holds it, NexQ tells you and you can pick a different one. If that happens later, when NexQ starts, a notice names the action that is off.
- **Switches**: each Any app key has a switch. Turn it off to give the key back to other apps while NexQ runs; the action still works from the menus and buttons.

The hide from screen share, Assist from any app and capture rows in Settings > General show their key and a **Change in Hotkeys** link: it opens this page at that row and lights it up for a moment.

## Global Shortcuts

These shortcuts are registered system-wide and work regardless of which application has focus.

| Shortcut | Action | Description |
|----------|--------|-------------|
| `Ctrl+M` | Start / End Meeting | Starts a new meeting if none is active; ends the current meeting if one is running |
| `Ctrl+B` | Switch between overlay and dashboard | Switches between the launcher (dashboard) and the overlay (meeting) window. With no meeting running, it brings the dashboard back. In a NexQ text editor, such as the talking points editor, it makes the selection bold instead |
| `Ctrl+,` | Open / Close Settings | Toggles the settings panel |
| `Ctrl+Shift+H` | Hide from screen share | Turns Hide from screen share on or off |
| `Ctrl+Shift+Space` | Assist from any app | During a meeting, generates AI Assist without switching to NexQ. Stops an automatic answer that's running |
| `Ctrl+Shift+S` | Capture screen into Ask | During a meeting with Claude (subscription) or OpenCode, freezes your screens so you can drag an area (`Enter` takes the whole screen your mouse is on, `Esc` or a right click cancels), then attaches a picture of that area to the Ask box, opens it and puts the cursor there; press Enter to send. NexQ's own windows are left out of the picture on Windows; [macOS and Linux](#screenshots-and-screen-text-on-macos-and-linux) depend on the system. Not used with other providers, or with an OpenCode model that can't see images, so the key stays free for your other apps (use **Read screen text** there instead) |
| `Ctrl+Shift+U` | Voice note | Off until you turn it on. Records a note from your microphone and saves it to the workspace open in the dashboard; press it again to save. See [Voice notes](#voice-notes) |

**On Linux with Wayland**, **Start / end meeting**, **Switch overlay / dashboard**, **Capture screen into Ask** and **Voice note** (`Ctrl+M`, `Ctrl+B`, `Ctrl+Shift+S` and `Ctrl+Shift+U` unless you changed them; Capture only while your AI provider takes images, Voice note only once you turn it on) go through your desktop's global shortcuts service (GNOME 48 or later, KDE Plasma 6), so they work from any app. The first time NexQ starts, the desktop asks you to confirm them (you can pick other keys there), and it remembers your choice. The desktop then owns the keys: Settings > Hotkeys shows the key it reports and sends you to the system settings to change it (GNOME: Settings > Apps > NexQ; KDE Plasma: System Settings > Keyboard > Shortcuts). Turning one off in Settings > Hotkeys gives the key back to other apps; turning it on again shows the desktop's dialog again. On Wayland the desktop holds the Capture key between meetings too, when it does nothing in NexQ: if you need `Ctrl+Shift+S` in another app, such as for Save As, turn Capture off or give it another key. The other global shortcuts (Settings, Hide from screen share, Assist from any app) still go through X11 for now: on KDE Plasma and on X11 they work from any app, but on GNOME with Wayland only while an X11 app (one running through XWayland) has focus. The meeting shortcuts below work as usual inside the NexQ windows.

## Voice notes

**Voice note** speaks a note straight into a workspace, so an idea you have between meetings is there for Ask and the next meeting. It is off until you turn on its switch in Settings > Hotkeys.

1. Press `Ctrl+Shift+U` (`Cmd+Shift+U` on a Mac) in any app. A small card at the top of the screen shows **Listening…**, how long you have been speaking, and the workspace the note goes to: the one open in the dashboard, or your default workspace. To put the note somewhere else, click the workspace's name on the card and pick another one while you speak.
2. Speak, then press the key again (or click **Save** on the card). **Cancel** drops the note.
3. The note is transcribed and saved to the workspace's Library, titled with its first words. You can edit it there like any other note.

With a speech engine on this PC, the text is worked out while you speak, so saving takes only a moment, however long the note is. A service receives nothing while you speak: the audio is sent once, after **Save**, and a cancelled note never leaves the PC.

By default the note is transcribed by the engine that transcribes you in meetings (the **You** side), in the language of that side, using its microphone. If that engine is a service you have a key for, such as Deepgram or Groq, the audio of the note is sent to it, and the card shows its name while you speak. If it can't take a recording (Web Speech, Windows Speech, Azure, Cartesia, GigaAM), or has no key or model, the best speech model downloaded to this PC is used instead. NexQ never sends a note to a service you didn't pick. If neither works, the card says so before it records anything.

You can change this under **Voice notes** in Settings > STT Providers:

- **Same as your meetings** (the default). The line under it shows which engine that is right now and where the audio goes.
- **Best model on this PC**. The audio of your notes never leaves the PC.
- One of the listed engines. If you pick a service, the audio of each note is sent to it.

You can also start a note from the dashboard: click the microphone beside the Library's **Add** (+) button. The note goes to that workspace, and this works even with the key off. Click the microphone again to stop and save.

If a note can't be transcribed or saved, it is not lost. The same goes for a note longer than a few seconds in which no words were recognized. The card stays on screen with the reason: press **Retry** (or the key) to try again, for example after you download a model or choose another engine, or **Discard** to throw the recording away. For a problem with the engine, **Open settings** takes you to Settings > STT Providers. NexQ won't restart for an update while a note is waiting. A note that couldn't be transcribed or saved is stored on this PC, so it survives closing NexQ: its card comes back the next time you open it. The same happens to a note you are still recording, or that is still being transcribed, when you quit. NexQ deletes it once it is saved or you discard it.

Voice notes are off while a meeting is running: the meeting's own transcription needs the PC's speech models then. A note you are still recording when a meeting starts stops and is saved. A note that is waiting for a retry can be hidden with **Hide**; its card comes back when the meeting ends. A note stops on its own after 10 minutes.

A note that saves right away is never written to disk as a recording: NexQ keeps its audio in memory until then. Some speech engines on this PC need each piece of speech as a short-lived temporary file, which is deleted right after.

## Meeting Shortcuts

These shortcuts work when a meeting is active and the NexQ window (launcher or overlay) is focused. They do not trigger when typing in input fields, text areas, or dropdowns.

| Shortcut | Action | AI Mode |
|----------|--------|---------|
| `Space` | Generate AI Assist | Assist: analyzes conversation and provides contextual help. Stops an automatic answer that's running |
| `1` | What to Say | Suggests what you should say next based on the conversation |
| `2` | Shorten | Condenses the recent discussion into a brief summary |
| `3` | Follow-Up | Generates follow-up questions or discussion points |
| `4` | Recap | Provides a recap of the conversation so far |
| `5` | Ask Question | Opens the free-form question input for custom AI queries |

These overlay keys need a running meeting. They work only as bare keys (no Ctrl, Alt, Meta or Shift held), and each can be changed to another single letter or number in Settings > Hotkeys. `Escape` is fixed, and is the only one that also works while typing in an input.

| Shortcut | Action |
|----------|--------|
| `B` | Add a bookmark at the current point in the meeting |
| `S` | Open or close the speaker stats panel |
| `K` | Open or close the bookmarks panel |
| `M` | Mute or unmute your microphone ("You") |
| `N` | Update the live notes now (when live notes are on and not already updating) |
| `Escape` | Clear the transcript lines you picked; with none picked, put away the panels you opened on the fly (speaker stats, bookmarks, AI Call Log, developer log) |

`Ctrl+Shift+L` shows or hides the Dev Log panel. Like the workspace keys below, it can be changed in Settings > Hotkeys.

With transcript lines picked (hover a line and click its circle, or `Ctrl`-click it; `Shift`-click for a range), the Assist, What to Say and Follow-Up keys ask about those lines instead of the whole conversation, and `5` opens the question box of the selection bar. See [Ask about lines you pick](interview-copilot.md#ask-about-lines-you-pick).

> In the Ask box, `Ctrl+V` attaches a copied screenshot (Claude subscription, or OpenCode with a model that reads images). `Ctrl+Shift+S` captures the screen for you; see [Asking about something on screen](claude-subscription.md#asking-about-something-on-screen). Screenshots can include other people's video or documents and go, with your question, to the company behind the model you chose (Anthropic for Claude, or the provider of your OpenCode model); NexQ doesn't save them.

**Read screen text** in Ask freezes your screens like the screenshot key: drag the area you want (a smaller area keeps unrelated text out), or press `Enter` for the whole screen your mouse is on, or `Esc` to cancel. NexQ recognizes the text locally, at the screen's full resolution, and only for that area. NexQ's own windows are left out of what it reads on Windows; on macOS and Linux it depends on the system (see below). It works with every model, since only the text is sent. The result appears in the editable draft (up to 2000 characters; NexQ tells you if the text was trimmed to fit). Review it before pressing Enter, since it can include text from other people's windows or documents. Sending the draft shares its text with your selected model. The captured area is discarded after recognition. Screenshots, by contrast, need a model that reads images; with any other model, use Read screen text.

> **Note:** The number keys (`1` to `5`) work with both the main keyboard and the numpad. They only trigger when no modifier keys (Ctrl, Alt, Meta, Shift) are held, and the same goes for the other action keys.

### Screenshots and screen text on macOS and Linux

The picker works the same way as on Windows. What differs is the permission, whether NexQ's own windows are in the picture, and what reads the text:

| System | Permission | NexQ's own windows | Reads the text |
|--------|------------|--------------------|----------------|
| macOS 14 or later | Screen Recording | Left out | Apple's Vision, on your Mac |
| macOS 12.3 to 13 | Screen Recording | Can show, unless **Hide from screen share** is on | Apple's Vision, on your Mac |
| KDE Plasma 6.6 or later (Wayland) | None | Left out | Tesseract, on your PC |
| GNOME and other Wayland desktops | The desktop may ask once | Can show | Tesseract, on your PC |
| X11 | None | Can show | Tesseract, on your PC |

Where NexQ's windows can show, a screenshot of an area under the meeting window includes your transcript and answers. Move the window aside first, or pick an area without it.

**macOS:** allow NexQ under **System Settings > Privacy & Security > Screen Recording**, then quit and reopen it: macOS applies the permission only after a restart. If NexQ still says it needs the permission after an update although its switch is on, remove NexQ from that list, add it again and reopen it.

**Linux:** screen text needs [Tesseract](https://github.com/tesseract-ocr/tesseract). The `.deb` and `.rpm` packages recommend it, so your package manager normally installs it with NexQ. With the AppImage, or if NexQ says it is missing, install it:

- **Ubuntu and Debian:** `sudo apt install tesseract-ocr`
- **Fedora:** `sudo dnf install tesseract`
- **openSUSE:** `sudo zypper install tesseract-ocr`
- **Arch:** `sudo pacman -S tesseract tesseract-data-eng`

It reads English, NexQ's language and your system's language, when their language packs are installed (for German, `tesseract-ocr-deu` on Ubuntu, `tesseract-langpack-deu` on Fedora).

On Wayland the picture comes from your desktop's screenshot service (`xdg-desktop-portal`). It arrives as a file, which NexQ deletes as soon as it has read it.

## Workspaces

These work in the launcher (`Cmd` replaces `Ctrl` on macOS). The keys below are the defaults; each can be changed in Settings > Hotkeys.

| Shortcut | Action |
|----------|--------|
| `Ctrl+Shift+O` | Switch workspace: type part of a name, `Up` and `Down` to move, `Enter` to open |
| `Ctrl+Shift+N` | Create a new workspace |
| `Ctrl+Shift+Y` | Show or hide the Library, when the window is too narrow to show it beside the chat |

In the [workspace chat](workspace-chat.md), `Enter` sends the question and `Shift+Enter` adds a line.

### Moving around the dashboard

Each list is one Tab stop, so you do not tab through every meeting or file to get past it. Tab lands on the row you used last.

| Shortcut | Action |
|----------|--------|
| `Up` and `Down` | Previous or next row in the workspace list, the meeting list or the Library |
| `Home` and `End` | First or last row |
| `Enter` | Open the row |
| `Right`, `Menu` key or `Shift+F10` | Move to the row's own actions (star, rename, move, delete, menu); `Right` again goes to the next one |
| `Left` or `Escape` | Back to the row |
| `F6` and `Shift+F6` | Next or previous area: workspaces and meetings, chat, Library, status bar |
| `Tab` from the top of the page | Skip links: to workspaces and meetings, to chat, to the Library |

## Meeting Window Panels

With a panel tab focused (see [Meeting window layout](meeting-layout.md)):

| Shortcut | Action |
|----------|--------|
| `Left` and `Right` | Previous or next tab |
| `Home` and `End` | First or last tab |
| `Alt+Shift+Left` and `Alt+Shift+Right` | Move the tab one place in its row |
| `Menu` key, `Shift+F10` or `Alt+Down` | Open the Move menu for the panel |
| `Escape` | Cancel a drag in progress |

With a separator between panels focused:

| Shortcut | Action |
|----------|--------|
| Arrow keys | Resize by 16 pixels |
| `Shift` and arrow keys | Resize by 64 pixels |
| `Home` and `End` | Smallest and largest size |
| `Enter` | Even out the two panels |

## Talking Points Panel

With the note focused in the Talking points panel ([Talking points](talking-points.md)):

| Shortcut | Action |
|----------|--------|
| `Space` | Play or pause auto-scroll (it doesn't start an AI answer here) |
| `Enter` | Tick the current line, or go to the suggested point |
| `Backspace` | Go back to where you were after a big jump |
| `+` and `-` | Bigger or smaller text |
| Arrow, `Page Up`, `Page Down`, `Home`, `End` | Scroll yourself |

In the editor: `Ctrl+B`, `Ctrl+I` and `Ctrl+U` for bold, italic and underline, `Ctrl+Alt+1` to `3` for headings, `Ctrl+Shift+8` and `Ctrl+Shift+7` for bullet and numbered lists.

## System Tray

NexQ lives in the Windows system tray. Interaction patterns:

| Action | Result |
|--------|--------|
| Click tray icon | Bring NexQ back: the meeting overlay during a meeting, otherwise the dashboard |
| Middle-click tray icon | Toggle microphone mute |
| Right-click tray icon | Open the context menu: Open Dashboard (and Show Overlay during a meeting) first, then start/stop meeting, quick copy, settings and quit |

With **Hide from screen share** on, NexQ has no taskbar button, so the tray icon and `Ctrl+B` are the way back to it. On macOS, clicking the menu-bar icon opens the menu.

## Tips

- **Overlay during meetings**: Use `Ctrl+B` to bring up the always-on-top overlay while your meeting app (Zoom, Teams, etc.) is in the foreground. The overlay is transparent and stays above other windows.
- **Quick AI assist**: During a meeting, press `Ctrl+Shift+Space` from any app (your meeting app included) to get an instant AI answer without switching to NexQ, which matters when you're sharing your screen. `Space` does the same while the NexQ window is focused.
- **Mute sources independently**: You can mute "You" (mic) or "Them" (system audio) STT independently from the overlay controls. This pauses transcription for that source without stopping audio capture or recording.
