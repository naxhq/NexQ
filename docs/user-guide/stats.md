# Stats

The Stats page shows what your meetings add up to over a month, a quarter or a year: how many hours, when you meet, how long meetings run, who did the talking, how fast you and the other side speak, how long a turn lasts, how many action items got done, and how much disk your recordings take. Everything is counted on your PC from the meetings you already have. Nothing is sent anywhere and no AI model is used.

This is not the **Stats** panel inside a running meeting. That panel shows the speakers of one meeting (see [Speaker stats in a meeting](#speaker-stats-in-a-meeting)).

## Open it

There are two ways in:

- **Stats** in the left rail of the launcher. It is a plain link under a rule at the bottom of the workspace list, so it is never mistaken for a workspace. When the window is narrow and the rail shrinks to icons, it is the bar-chart icon; its name and what it holds show when you point at it or tab to it.
- The stats line of a workspace, under the meeting bars of its header: the number of meetings, the hours of this month, a small chart of the last 12 weeks and a **Stats** link, for example "14 meetings · 11.2 h this month". The chart and the link are one button; point at it to read this month's meetings, hours and open action items. For a workspace with no meetings this month, the line is just the count and the **Stats** link.

**Back to** (the workspace name) at the top returns you to the workspace.

## Scope and period

At the top right, two switches decide what is counted. NexQ remembers both, so the page opens the way you left it:

- **Scope**: the workspace that is open, or **All workspaces**. Opening Stats from a workspace's stats line starts on that workspace.
- **Period**: **Month**, **Quarter** or **Year**. These are calendar periods that end today: this month so far, this quarter so far (for example "Q4 2026"), or this year so far. Days, weeks and hours follow your own time zone.

Under the hours, a line says what the numbers are for, for example "in 14 meetings, December 2026". With no meetings in the period it says so. The chart of the year and **Recordings on disk** still show. The other sections need at least one meeting in the period.

Every section has a small **i** next to its title. It says how that section is counted.

## What it shows

**Hours.** The time you spent in meetings in the period, and how many meetings that was. Next to it, a small chart of the last 12 weeks. That chart always shows 12 weeks, whichever period you picked.

**Meeting time by day.** A square for each day of the last year. The darker the square, the more time you spent in meetings that day. It always covers the last 12 months.

**When you meet.** The weekday across and the hour a meeting started down, from 7:00 to 21:00, in your own time zone. Starts before 7:00 are in the **Early** row and starts from 21:00 are in the **Late** row. The darker the square, the more meetings started then. Tab to the grid, then use the arrow keys to move from square to square. Each square says its weekday, hour, meetings and hours.

**Meeting length.** The average, the median (the middle meeting) and the longest, then how many meetings were under 15 minutes, 15 to under 30, 30 up to 60, and over 60. A meeting with no length on record is left out. **Open that meeting** opens the longest one.

**Kinds of meeting.** How many were online (two sides), in person (the room) and imported (added from a recording).

**Who talked.** The share of words said by **You** (your microphone) and by **Them** (the other side) in the period. Under the bar, a chart shows your share week by week for the last 12 weeks, with a dashed line at half. Every remote voice that NexQ told apart counts as Them. It uses the transcript as it reads now: lines you edited count with their edited words, lines you removed don't count, and a line you moved to another speaker counts for that speaker. A Chinese or Japanese character counts as one word. Lines that come from neither your microphone nor the other side are left out of the share.

**Pace.** How fast you and the other side speak, in words per minute, on one chart. The headline says it plainly, for example "You 142 · Them 128 words per minute". You are the round points and the solid line, Them are the square points and the dashed line, so the two are told apart without colors. NexQ works both out the same way: a line lasts from when it begins until the next line begins, at most 20 seconds, so a long silence does not slow anyone down. A meeting counts for a side only when that side said at least 30 words in it. Without enough, the page says so.

**Turns.** A turn is a run of lines by one side before the other side speaks. You see the average turn length for You and for Them, and your longest stretch of speaking, with **Open that meeting** to jump to it. A turn is timed like pace, and the last line of a meeting has nothing after it to measure against, so it adds no time.

**Follow-through.** The action items from the period's meetings: how many are done and how many are still open.

**Recordings on disk.** How many recordings are kept and how much space they take. This counts all the recordings of the scope, whatever the period, because it is disk space. **Change how long recordings are kept** opens the setting ([Keeping recordings and transcripts](configuration.md#keeping-recordings-and-transcripts)).

A meeting you [added from a recording](import-recordings.md) counts like any other, on the date you gave it.

### Meetings held in person

An in-person meeting records the room with one microphone, so there is no You and no Them. These meetings count in hours, when, length and kinds, but they are left out of who talked, pace and turns.

## Keyboard and screen readers

- Every chart has a text alternative: a sentence that says what it shows, and for the charts over time a table by week that a screen reader can step through.
- The year chart and the **When you meet** grid are grids with one Tab stop. Use the arrow keys to move, `Home` and `End` to jump along a row, and `Page Up` and `Page Down` to jump four.
- Colors are never the only cue: the two sides also differ in shape, and every figure is written out as text.

## Speaker stats in a meeting

The **Speaker stats** panel of the meeting window (the chart button in the header, or `S`) is a different thing. It works on the meeting you are in, and for each speaker it shows a bar, their share of the words, their word count, and when they last spoke. Click a speaker's name to rename them. See [Meeting window layout](meeting-layout.md#the-panels).

| | Stats page | Speaker stats panel |
|---|---|---|
| Where | **Stats** in the left rail, or the **Stats** link in a workspace's header | The meeting window, with `S` |
| Covers | Many meetings, over a month, quarter or year | The one meeting you are in |
| Shows | Hours, when you meet, length, kinds, who talked, pace, turns, action items, recordings | Each speaker's share, words and last spoken |

## Next Steps

- [Meeting window layout](meeting-layout.md): the panels of a running meeting
- [Workspaces](workspaces.md): what a workspace holds
- [Configuration](configuration.md#keeping-recordings-and-transcripts): how long recordings are kept
