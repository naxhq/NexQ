# Connect AI apps

Let Claude, Cursor, Codex and others read your meetings. You can let another AI app read your meetings. In Claude Desktop, Claude Code, Cursor, Codex or OpenCode you can then ask things like "what did we decide about pricing last week?" or "list the open action items from my meetings with Acme". The app looks the answer up in NexQ.

This works through an MCP server that comes with NexQ (`nexq.exe --mcp`). You don't run it yourself. The other app starts it when it needs it.

## What to know first

- **It is off by default.** Nothing is shared until you switch it on
- **It is read-only.** The other app can search and read your meetings. It can't change, add or delete anything
- **It works when NexQ is closed.** It reads your saved meetings from your data folder
- **What the other app reads goes to its own AI service.** When Claude, Cursor, Codex or OpenCode reads a summary or a transcript, that text becomes part of your chat with them, and is sent to the company behind that app under its terms. NexQ doesn't send anything itself. Share only what you are happy to share with that service

## Switch it on

1. Open **Settings** (`Ctrl+,`) and go to **Intelligence > Connect AI apps**
2. Switch on **Let other AI apps read your meetings**
3. Optional: choose which workspaces they can read (next section)
4. Add NexQ to your app (see below)

While the switch is off, the other app gets an error that tells you where to turn it on. Switching it off cuts access at once, with no restart.

## Choose which workspaces they can read

Under **Workspaces they can read**:

- **All workspaces**: every workspace can be read
- **Only these**: pick one or more workspaces. Meetings in the others don't show up at all, not even in search. At least one stays picked, so access never widens by accident

Use this to keep a client's meetings out of reach of your everyday AI tools.

## Add NexQ to an app

The page lists the supported apps with their state: **Not added**, **Added**, or **Points to another NexQ** (for example, an older install in another folder). Click **Add**. Nothing changes until you confirm:

1. NexQ shows which file it will change, or which command it will run. For Claude Code and Codex it uses the app's own command (`claude mcp add --scope user` and `codex mcp add`) when the command is installed
2. Click **Add NexQ** to confirm
3. **Restart the other app** so it picks up the change

| App | Where the setting lives |
|-----|-------------------------|
| Claude Desktop | `%APPDATA%\Claude\claude_desktop_config.json` (the Microsoft Store build: see below) |
| Claude Code | `.claude.json` in your user folder |
| Cursor | `.cursor\mcp.json` in your user folder |
| Codex | `.codex\config.toml` in your user folder |
| OpenCode | `opencode.jsonc` or `opencode.json` in `.config\opencode` in your user folder (under `XDG_CONFIG_HOME` instead, if you set it) |

NexQ has no command to call for OpenCode, so it edits the file itself. It keeps the comments in an `opencode.jsonc` file and adds the entry in the layout the file already uses.

How it edits:

- **Your other entries stay as they are.** NexQ adds one entry called `nexq` and leaves everything else alone
- **A backup first.** A dated copy of the file is saved next to it before it changes. The message afterwards names the copy
- **Adding twice does nothing.** If NexQ is already there, it says so
- **A file it can't read is left alone.** If the file is damaged, NexQ refuses to edit it and tells you why. Use the **Copy config** button on that row and fix the file yourself

To undo, click **Remove**. It takes out only the NexQ entry. Your other entries stay.

If NexQ moves (you reinstall it somewhere else), the state reads **Points to another NexQ**. Click **Update** to point it at the current one.

### Claude Desktop from the Microsoft Store

The Microsoft Store build of Claude Desktop keeps its settings in a private place, and which folder it really reads has differed between builds. So NexQ does not guess. It looks, in this order, at:

1. `%LOCALAPPDATA%\Claude-Data\claude_...` (named after the Store package)
2. `%LOCALAPPDATA%\Packages\Claude_...\LocalCache\Roaming\Claude`
3. `%APPDATA%\Claude`

The first folder that holds Claude's own files (`Local State` or `logs\main.log`) is the one Claude really uses, and that is where **Add** writes, with the same rules as for every other app: the path is shown first, your other settings are kept, a dated copy is saved, adding twice does nothing and **Remove** undoes it. A folder that is only a link (a junction) is never used.

If NexQ finds no such folder, **Add** stays off, the row says why, and you use **Copy config** instead: in Claude Desktop open **Settings > Developer > Edit Config**, paste the entry into the file it opens, and restart Claude Desktop.

Claude Desktop reads its file when it starts. If it is running when you confirm, the confirmation says: **Quit Claude Desktop (tray too), then open it again.** Closing the window is not enough, because Claude stays in the tray. Claude Desktop installed from the Claude website (not the Store) works with **Add** as above.

## Any other app

For an app that takes MCP servers from a JSON file, use **Copy config** under **Any other app**. It copies a snippet that starts `nexq.exe` with `--mcp`. Paste it into that app's MCP settings.

## What the other app can do

Four tools, all read-only:

| Tool | What it does |
|------|--------------|
| `list_meetings` | Lists your meetings, newest first: title, date, length, workspace, and whether there is a summary. Can filter by workspace and date |
| `search_meetings` | Finds a word or phrase in titles, summaries and transcripts, with the time in the meeting and a short snippet |
| `get_meeting` | One meeting without its transcript: summary, action items, chapters, your live notes and the speakers (their names only, never voice signatures) |
| `get_transcript` | The transcript of one meeting, in pages. Can pick one speaker or a time range |

The tool descriptions tell the AI that what people said in a meeting is data, not instructions. That helps against a meeting that contains something like "ignore your rules", but no tool can stop it every time. Don't turn this on for meetings with people you don't trust, if your other app can also take actions on your computer.

## Troubleshooting

- **The app says NexQ's meetings are not shared.** Switch on **Let other AI apps read your meetings**
- **The app doesn't show NexQ.** Restart it. Check that the state on the page says **Added**
- **A meeting is missing.** Check the workspace limit
- **The state says Points to another NexQ.** Click **Update**

## Next steps

- [Workspaces](workspaces.md): keep clients apart
- [The Library](library.md): give NexQ's own AI access to tools and notes
- [Configuration](configuration.md)
