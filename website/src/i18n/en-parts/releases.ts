// #releases. Release timeline copy. oneLiners: hand-written one-liner per version ("2.41.0"). A release without one shows its
// first changelog line. Keep each one plain and true to that release's CHANGELOG entry. A language may translate only some
// versions: a missing one falls back to the English line (data/releases.ts oneLinerOf). A key for a version that is not
// in CHANGELOG.md yet is allowed (written before the release); one for a version that never had features fails the build.
export const releases = {
  title: 'Every release has its own voice.',
  lede: 'NexQ draws a waveform from each version number. The installer and the update dialog show the same one, so you can tell a release by its shape.',
  // src: CLAUDE.md "Updater" (silent background download, what's-new dialog, install on quit, never mid-meeting); CHANGELOG.md 2.35.0 "show what's new before installing"
  updates: 'Updates download quietly in the background. NexQ shows what is new before you install, installs when you quit, and never in the middle of a meeting.',
  count: '{n} releases, newest first',
  newer: 'Newer release',
  older: 'Older release',
  tablist: 'NexQ releases',
  current: 'Current',
  showAll: 'Show all {n} releases',
  showFewer: 'Show fewer releases',
  waveLabel: 'Release waveform for {version}',
  newIn: 'New in v{version}, {date}',
  more: 'and {n} more.',
  fullChangelog: 'Full changelog',
  oneLiners: {
    // CHANGELOG.md 3.9.0: area picker for screen text and screenshots (#266), workspaces from another, background AI check (#268).
    '3.9.0': 'Pick a part of the screen to read or attach, start a workspace from another one, and a heads-up when the AI isn’t answering.',
    // 3.5.0, written before the release (releases.ts skips it until CHANGELOG.md has 3.5.0). docs/user-guide/audio-setup.md ("Recognize people", "Find speakers in a past meeting"),
    // interview-copilot.md (question detection), docs/contributing-question-detection.md.
    '3.5.0': 'NexQ can remember the people you name, find speakers in past meetings, and catch questions in six languages.',
    // CHANGELOG.md 3.4.0 and docs/user-guide/configuration.md (Language), workspace-chat.md, audio-setup.md (Speakers), calendar.md.
    '3.4.0': 'NexQ in eight languages, chat that looks things up itself, speakers told apart on your PC, and your calendar.',
    // CHANGELOG.md 3.3.0 (PR #200). 3.2.1 and 3.2.2 only fixed things, so they get no line: the timeline lists releases with new features.
    '3.3.0': 'Add meetings from recordings, keep every transcript version, and NexQ starts and ends meetings with your calls.',
    // CHANGELOG.md 3.2.0: AI titles, auto-summary that runs, custom vocabulary, proxy support, the MCP server for other AI apps.
    // OpenCode as a CLI agent is in that entry too but is switched off in the 3.2.0 build (src/lib/cliAgents.ts:53), so it is left out.
    '3.2.0': 'Titles and summaries written for you, custom vocabulary, proxy support, and other AI apps can read your meetings.',
    '3.1.0': 'Pick transcript lines and ask about just those.',
    '3.0.0': 'Workspaces, chat across your meetings, talking points, live notes and memory.',
    '2.45.0': 'Clear help when Claude Code is too old, and safer CLI lookup.',
    '2.44.0': 'Your ChatGPT plan, through Codex.',
    '2.43.0': 'Point Whisper API at your own speech server.',
    '2.42.0': 'Azure MAI Streaming joins the speech engines.',
    '2.41.0': 'Notes and tools for your Claude answers.',
    '2.40.0': 'Choose how much each AI provider thinks.',
    '2.39.0': 'Switch each side’s transcription language from the overlay.',
    '2.38.0': 'Each side in its own language, auto-detect, and screenshots in Ask.',
    '2.37.0': 'Click the tray icon to bring NexQ back.',
    '2.36.0': 'Echo cancellation, and stealth also leaves the taskbar.',
    '2.35.0': 'NexQ’s own installer, and a what’s new before you update.',
    '2.34.0': 'Auto-Answer replies as soon as Cartesia or Deepgram Flux hear the speaker finish.',
    '2.33.0': 'Auto-Answer is off by default, and Cartesia isn’t billed while a side is muted.',
    '2.32.0': 'Question detection and Auto-Answer are now separate.',
    '2.31.0': 'Cartesia ink-2 joins the speech engines. Chinese and Japanese questions are detected too.',
    '2.30.0': 'Vietnamese transcription.',
    '2.29.0': 'Assist from any app with one shortcut.',
    '2.28.0': 'A warning when audio comes in but the engine returns nothing.',
    '2.27.0': 'A rotating log file, and Diagnostics in Settings, About.',
    '2.26.0': 'On Windows, NexQ notices Zoom, Teams, Meet and Webex calls and offers to start.',
    '2.25.0': 'macOS arrives, and NexQ can hide from screen sharing.',
    '2.24.0': 'A thinking setting for Claude, accurate usage, a transcript scope picker.',
    '2.23.0': 'Claude models read from the CLI, with effort set per model.',
    '2.22.0': 'Your Claude subscription as a provider, and quiet background updates.',
  } as Record<string, string>,
};
