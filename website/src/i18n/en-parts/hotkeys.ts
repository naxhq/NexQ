// What each shortcut does, by the ids in data/site.ts HOTKEYS. The keys themselves are not translated.
// Verified against docs/user-guide/keyboard-shortcuts.md. The action names match the overlay buttons (overlay.modes).
export const hotkeys = {
  /** Between the two keys of a pair: "Ctrl or ⌘" (Windows or Mac). */
  or: 'or',
  meeting: { action: 'Start or end a meeting' },
  overlay: { action: 'Switch between overlay and dashboard' },
  assistAny: { action: 'Assist from any app', note: 'Answers without switching to NexQ.' },
  hide: { action: 'Hide from screen share' },
  capture: { action: 'Capture the screen into Ask', note: 'Windows only, Claude subscription only.' },
  assist: { action: 'Assist' },
  whatToSay: { action: 'What to say' },
  shorten: { action: 'Shorten' },
  followUp: { action: 'Follow-up' },
  recap: { action: 'Recap' },
  ask: { action: 'Ask' },
};
