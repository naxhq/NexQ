// "Everything is still there afterwards": the past-meeting view. The app words (tab names, Summary, Actions, AI Log, "Ask about this
// meeting…") must equal that language's app catalog strings. The meeting is the same made-up interview as the demo above.
export const after = {
  /** {duration} is the length of the meeting ("47:12"). */
  eyebrow: 'after {duration}',
  title: 'Everything is still there afterwards.',
  lede1: 'The interview with Dana ends at {duration}, and the work is not over. NexQ keeps the recording, with a transcript that follows it, and the notes you would otherwise write by hand.',
  /** Two links: workspace chat and memory (the guides). */
  lede2: 'Since 3.0 the meeting also has a Notes tab for the live notes you took, and its workspace remembers it. Ask across all of the workspace’s meetings with <a:chat>workspace chat</a>, and keep <a:memory>memory</a> that links back to the moment it came from.',
  lede3: 'NexQ also names the meeting from what was said, and you can rename it. A title you type is never changed. When the meeting ends it can save a copy to a folder you pick, as Markdown, SRT, WebVTT or JSON.',
  lede4: 'A recording from your phone or another app can become a meeting too: drop the file on NexQ and it gets a transcript, a summary and search. Transcribe a meeting again with another engine and every version is kept, so you can compare two word by word. Edit a line and the original stays beside it, with a mark on the line and a button to put it back. The Stats view adds up your hours, who talked, how fast each side speaks and how many action items got done, counted on your computer.',
  lede5: 'With an AI model set up, NexQ starts writing one summary for a meeting 30 seconds after it ends, which leaves time to keep that meeting out of AI first. Very short meetings, and meetings kept out of AI, get none, and you can turn the automatic summary off. With Tell speakers apart on, each voice on the other side shows as its own speaker in the Speakers tab.',
  lede6: 'A meeting you already have can get its speakers too. Press Find speakers on its Speakers tab and NexQ listens to the saved recording on your computer, then saves the result as a new version, so the first transcript stays. It starts by itself after an import when Tell speakers apart is on, the voice model is downloaded and the transcript has no speakers. With Recognize people I’ve named switched on, NexQ can name a speaker it has heard before, or suggest a name, such as John?, for you to confirm. Memory suggestions can start from the meeting list’s right-click menu, and when an automatic run adds nothing, the Memory section says why.',

  /** The window. */
  windowLabel: 'Sample past meeting, Design interview with Dana, 47 minutes 12 seconds. The same made-up interview as the demo above.',
  /** "2h ago" as the app writes it, then {duration} (the length) and {n} (the number of transcript segments). */
  meta: '2h ago · {duration} · {n} segments',
  tabsLabel: 'Meeting views',
  tabs: {
    transcript: 'Transcript',
    summary: 'Summary',
    ask: 'Ask',
    ai: 'AI Log',
    actions: 'Actions',
    bookmarks: 'Bookmarks',
  },
  transcriptLabel: 'Transcript lines. Up and down arrows move between them.',
  /** The accessible name of a transcript line: "8:30 Dana: text". */
  lineLabel: '{time} {who}: {text}',
  who: { you: 'You', dana: 'Dana' },
  /** Transcript lines that are not on screen in the demo above (the first is You at 0:49, then the end of the call). */
  lines: {
    design: 'We shipped the design system before the redesign. It cost two weeks up front, and every screen after that took days.',
    wrapUp: 'That’s all from me. Any questions before we wrap up?',
    roadmap: 'Yes, about the team roadmap. Can we cover it in the second round?',
    invite: 'Of course. I’ll send the invite for the CTO round tomorrow.',
  },
  topics: {
    intro: 'Intro and trade-offs',
    engineering: 'Working with engineering',
    dashboard: 'Dashboard speed',
    secondRound: 'Second round',
  },
  bookmarks: {
    tradeoff: 'Toughest trade-off: the design system first',
    dashboard: 'A slow dashboard with fifty charts',
    secondRound: 'Second round with the CTO next week',
  },
  actions: {
    offer: 'Offer Dana Tuesday after 2 pm or Thursday morning',
    roadmap: 'Ask about the team roadmap in the second round',
    invite: 'Send the invite for the CTO round',
    /** Read aloud after a ticked action. */
    done: '(done)',
    /** The button that jumps to a moment: "Jump to 8:13". */
    jump: 'Jump to {time}',
  },
  summary: {
    p1: 'Design interview with Dana, who leads hiring for the design team. You talked through the toughest trade-off on your last project, how you work with engineering and how to make a slow dashboard feel fast. Dana asked for a second round with the CTO next week.',
    keyPoints: 'Key points',
    k1: 'Toughest trade-off: the design system came before the redesign. Two weeks slower, then days per screen.',
    k2: 'You pair with engineers from day one.',
    k3: 'A slow dashboard: show something useful first, then stream the charts.',
    k4: 'Second round with the CTO next week: Tuesday after 2 pm or Thursday morning.',
    k5: 'Your roadmap questions wait for that round.',
  },
  ask: {
    question: 'What did Dana say about the second round?',
    answer: 'She asked whether you can do a second round with the CTO next week.',
    a1: 'You offered Tuesday after 2 pm or Thursday morning.',
    a2: 'She will send the invite for the CTO round tomorrow.',
    a3: 'You asked to cover the team roadmap in that round.',
    placeholder: 'Ask about this meeting…',
  },
  log: {
    summaryLabel: 'Summary',
    summaryTitle: 'Meeting summary',
    actionsLabel: 'Actions',
    actionsTitle: 'Action items',
    askGroup: 'Ask this meeting',
    askLabel: 'Ask meeting',
    askTitle: 'What did Dana say about the second round?',
  },
  /** The player bar. */
  play: 'Play',
  pause: 'Pause',
  position: 'Playback position',
  /** The slider's value: "8:30 of 47:12". */
  positionValue: '{now} of {total}',
  caption: 'The same made-up interview as the demo above. There is no sound here: the playhead runs fast so you can watch the transcript follow it. Green lines mark topic changes, amber dots mark bookmarks.',
  /** The list beside the window: each item opens the tab it is about. */
  features: {
    transcript: { title: 'A recording that follows the transcript', text: 'Click a line to jump to that moment. Drag the waveform and the transcript scrolls with you. New recordings keep You and Them on separate tracks, and play as one mix.' },
    summary: { title: 'Summary', text: 'Written for you a moment after the meeting ends, once an AI provider is set up. You can also generate one yourself.' },
    actions: { title: 'Action items', text: 'Pulled out of the conversation with who they belong to. Tick them off.' },
    bookmarks: { title: 'Bookmarks and topic sections', text: 'Mark a moment yourself or let the AI suggest them. The green lines on the waveform are where the subject changed.' },
    ask: { title: 'Ask a past meeting', text: 'Chat with the meeting. Questions and answers are saved with it.' },
    ai: { title: 'AI Call Log', text: 'Every prompt and the answer it got, with timing, tokens and the model behind it. Summaries and action items are logged too, not only the answers you asked for.' },
  },
};
