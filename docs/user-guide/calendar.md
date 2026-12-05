# Calendar

NexQ can read your calendar. When a meeting starts, it is named after the event and remembers who was invited, and the home screen shows your next meeting with a **Join** button. You do not sign in to anything: you paste a calendar's secret link.

Open **Settings > Meeting > Calendar**. Every control there has an **i** button next to it that explains what it does.

## What it does

- **Names the meeting.** When you start a meeting within 15 minutes of an event's start (or while one is running), the meeting takes the event's title. A title you typed yourself is never replaced.
- **Remembers the people.** The event's organizer and invited people are saved with the meeting.
- **Shows what is next.** Under the header on the home screen, a line such as "Next: Weekly sync at 14:00" appears when an event is running or starts within the next day. **Join** opens its Zoom, Teams, Google Meet, Webex, GoTo, Whereby or Jitsi link in your browser. Only links that came from your own calendar are ever opened.
- **Helps meeting detection.** When a call app is detected and shows no title, the prompt can offer the title of the event that is running.

It does not send reminders and does not write to your calendar. New or changed events show up at the next read (see below).

## Add a calendar

1. Get the secret link of the calendar (see below).
2. Paste it into **Calendar link** and press **Add** (or Enter).
3. NexQ reads it once to check it. If the link is wrong, the page says why and nothing is saved. If it works, you see a short masked form such as `calendar.google.com/…cdef` and when it was last updated.

You can add up to 5 calendars. To change a link, **Remove** the calendar and paste the new one. The page never shows a saved link again.

### Google Calendar

Open Google Calendar on the web. Go to Settings, pick the calendar under "Settings for my calendars", then **Integrate calendar**. Copy the **Secret address in iCal format**.

### Outlook

Open Outlook on the web. Go to Settings, Calendar, Shared calendars, **Publish a calendar**. Pick the calendar and **Can view all details**, choose **Publish**, then copy the **ICS link**. Some organizations turn publishing off. In that case there is no link to paste.

A link starting with `webcal://` works too. NexQ reads it as `https://`. Plain `http://` links are refused, because a secret link should not travel in the clear.

## Keeping it up to date

NexQ reads each link every 15 minutes, and again when you press **Update now**. A read that finds nothing new downloads nothing (it asks the server whether the file changed). The window is from yesterday to the next 7 days. Repeating events (daily, weekly and so on), days removed from a series, moved occurrences and time zones, including Windows zone names such as "Eastern Standard Time", are all understood. A series keeps its wall-clock time across a daylight saving change.

If a read fails, the last good events stay and the status line says what happened, for example "Couldn't reach the calendar. Last updated 10:42". "The calendar link no longer works" means the link was reset or removed on the calendar's side: paste a new one.

## Privacy

- **The link is a secret.** Anyone who has it can read that calendar. NexQ keeps it in the Windows Credential Manager (the macOS Keychain or the Linux Secret Service on those systems), not in your settings files, and never writes it to its log or to an error message. The settings page only ever shows a masked form.
- **What leaves your computer.** Only the request for the calendar file, through your network settings (proxy included), to the address you pasted. NexQ sends no sign-in and nothing about you or your meetings.
- **What is kept.** The events are held in memory for the window above. A meeting that was named from an event keeps that event's title, time, people and join link with the meeting.
- **If the link gets out,** reset it in the calendar's own settings, then remove it here and paste the new one.

## Troubleshooting

- **"That link doesn't lead to a calendar".** You pasted a normal page address, not the secret ICS address. Copy the link from the steps above.
- **"The calendar file is too large".** NexQ reads files up to 15 MB. Publish a smaller calendar, for example one without years of old events.
- **No Join button.** The event has no link NexQ recognizes. It looks at the event's location, description and its conference field.
- **Nothing appears under the header.** The line shows only an event that is running or starts within 24 hours, and not all-day events or blocks longer than 8 hours.

See also [Meeting detection](meeting-detection.md) and [Getting started](getting-started.md).
