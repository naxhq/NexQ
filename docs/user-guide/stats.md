# Stats

The Stats view shows what your meetings add up to over a month, a quarter or a year: how many hours, which days, who did the talking, how fast you speak, how many action items got done, and how much disk your recordings take. Everything is counted on your PC from the meetings you already have. Nothing is sent anywhere and no AI model is used.

This is not the **Stats** panel inside a running meeting. That panel shows the speakers of one meeting (see [Speaker stats in a meeting](#speaker-stats-in-a-meeting)).

## Open it

Open a workspace. Under the row of meeting bars, a quiet line says what this month looks like, for example:

> This month: 14 meetings · 11.2 h · 9 open action items

Click it to open the Stats view. The line is not shown for a workspace with no meetings yet. **Back to** (the workspace name) at the top returns you to the workspace.

## Scope and period

At the top right, two switches decide what is counted:

- **Scope**: the workspace you came from, or **All workspaces**.
- **Period**: **Month**, **Quarter** or **Year**. These are calendar periods that end today: this month so far, this quarter so far (for example "Q4 2026"), or this year so far. Days and weeks follow your own time zone.

Under the hours, a line says what the numbers are for, for example "in 14 meetings, December 2026". With no meetings in the period, it says so. The heatmap, which covers the whole year, and **Recordings on disk** still show. **Who talked**, **Your pace** and **Follow-through** need at least one meeting in the period.

## What it shows

**Hours.** The time you spent in meetings in the period, and how many meetings that was. Next to it, a small chart of the last 12 weeks. That chart always shows 12 weeks, whichever period you picked.

**When.** A heatmap with a square for each day of the last year. The darker the square, the more time you spent in meetings that day. Point at a square to see the day, the number of meetings and the hours.

**Who talked.** The share of words said by **You** (your microphone) and by **Them** (the other side) in the period. It uses the transcript as it reads now: lines you edited count with their edited words, and lines you removed don't count. A Chinese or Japanese character counts as one word. Lines that come from neither your microphone nor the other side are left out of the share.

**Your pace.** Your speaking speed in words per minute, with a weekly chart. It is an estimate: NexQ takes the time from when one of your lines begins to when the next line begins, and counts at most 20 seconds for a line, so a long silence does not slow you down. A meeting needs at least 30 of your words to count. Without enough, the view says so.

**Follow-through.** The action items from the period's meetings: how many are done and how many are still open.

**Recordings on disk.** How many recordings are kept and how much space they take. This counts all the recordings of the scope, whatever the period, because it is disk space. **Change how long recordings are kept** opens the setting ([Keeping recordings and transcripts](configuration.md#keeping-recordings-and-transcripts)).

A meeting you [added from a recording](import-recordings.md) counts like any other, on the date you gave it.

## Speaker stats in a meeting

The **Speaker stats** panel of the meeting window (the chart button in the header, or `S`) is a different thing. It works on the meeting you are in, and for each speaker it shows a bar, their share of the words, their word count, and when they last spoke. Click a speaker's name to rename them. See [Meeting window layout](meeting-layout.md#the-panels).

| | Stats view | Speaker stats panel |
|---|---|---|
| Where | The workspace, from the line under the meeting bars | The meeting window, with `S` |
| Covers | Many meetings, over a month, quarter or year | The one meeting you are in |
| Shows | Hours, days, who talked, pace, action items, recordings | Each speaker's share, words and last spoken |

## Next Steps

- [Meeting window layout](meeting-layout.md): the panels of a running meeting
- [Workspaces](workspaces.md): what a workspace holds
- [Configuration](configuration.md#keeping-recordings-and-transcripts): how long recordings are kept
