// Everything the overlay recreation says: the sample conversation, the answers, and the words of the app's own screens.
// The sample conversation is invented (the page labels it "Sample conversation"): translate it freely, keeping the story
// (Dana leads hiring for design, a design-system trade-off, a slow dashboard, a second round with the CTO).
// The words that mirror the APP (ui, modes, scope, services, phases, aria) must equal that language's app catalog strings in
// src/i18n/locales/<code>/*.json (the overlay's own screens: src/overlay/*.tsx).
export const overlay = {
  // ── The sample conversation ──
  /** The overlay's title (the meeting's name). Also the title of the past meeting in "After the call". */
  title: 'Design interview with Dana',
  convo: {
    /** The opening (00:00 to 00:38). The last line is the question the overlay catches. */
    hero1: 'Thanks for joining. I’m Dana, I lead hiring for the design team.',
    hero2: 'Great to meet you, Dana. Happy to be here.',
    heroQuestion: 'What was the toughest trade-off on your last project?',
    /** Beat a (02:10): the other side speaks Spanish (keep these two lines Spanish, they are the sample's foreign language), you speak your language. tr1/tr2 are the live translations shown under them, in your language. */
    a1: 'Perfecto. ¿Sigo en español? Me siento más cómoda.',
    a1Tr: 'Perfect. Shall I go on in Spanish? I feel more comfortable.',
    a2: 'Of course. I’ll keep my side in English.',
    a3: 'Cuéntame cómo trabajas con ingeniería.',
    a3Tr: 'Tell me how you work with engineering.',
    /** Beat b and c (04:40, 05:35). */
    b1: 'Good. Performance matters a lot on our product.',
    b2: 'I treat speed as a design problem too.',
    bQuestion: 'How would you make a slow dashboard with fifty charts feel fast?',
    cReply: 'Show something useful first. Load the summary at once, then stream the charts as they arrive.',
    /** Beat d and e (08:10, 09:05). */
    d1: 'We loved the portfolio.',
    d2: 'Thank you, I enjoyed talking it through.',
    dQuestion: 'Can you do a second round with our CTO next week?',
    eReply: 'Yes. Tuesday after 2 pm or Thursday morning both work.',
  },
  /** Answers. `**bold**` becomes a bold word. */
  answers: {
    Assist: 'Pick one decision and say why. **We shipped the design system before the redesign.** It cost two weeks, then every screen took days, not weeks. Close with what you would change.',
    WhatToSay: 'Say it in two sentences. **“We shipped the design system first. It slowed us by two weeks and saved us months.”**',
    Shorten: '**Two weeks slower, months faster.** We built the system first.',
    FollowUp: 'Ask Dana: **“How does the team weigh speed against consistency today?”**',
    Recap: '**So far:** Dana leads hiring for design. You introduced yourself. She asked for your toughest trade-off.',
    /** Beat c: a finished answer, mode Short. */
    shortDone: '**Show something useful first.** Load the summary at once, then stream the charts as they arrive.',
    /** Beat d: an answer that used notes and a tool. */
    notesDone: '**Yes.** Tuesday after 2 pm or Thursday morning both work. Dana’s notes say you wanted to ask about the team roadmap, so save that for round two.',
  },
  /** What the answer did with the sources (src-tauri/src/sources/activity.rs L85-111). */
  activity: {
    searching: "Searching notes for 'Dana'",
    reading: 'Reading Dana.md',
    calendar: 'Calendar: free_slots',
  },
  /** The source chips under that answer. */
  chips: { notes: 'Dana.md', tool: 'Calendar: free_slots' },

  // ── The app's words (match the app catalog) ──
  /** The action buttons: `label` is what the button shows, `name` the full action for screen readers. */
  modes: {
    Assist: { name: 'Assist', label: 'Assist' },
    WhatToSay: { name: 'What to say', label: 'Say' },
    Shorten: { name: 'Shorten', label: 'Short' },
    FollowUp: { name: 'Follow-up', label: 'F/U' },
    Recap: { name: 'Recap', label: 'Recap' },
    AskQuestion: { name: 'Ask', label: 'Ask' },
  },
  ui: {
    badge: 'ONLINE',
    /** The scenario chip (src/lib/scenarios.ts). */
    scenario: 'Interview',
    rec: 'REC',
    translate: 'Translate',
    end: 'End',
    transcript: 'Transcript',
    you: 'You',
    them: 'Them',
    /** Read aloud before a line's live translation. */
    translation: 'Translation:',
    assist: 'Assist',
    /** Read aloud after "Assist" on the question card. */
    assistThisQuestion: 'this question',
    answered: 'Answered',
    knowledge: 'Knowledge',
    tools: 'Tools',
    idleQuestion: 'Listening for questions from the other party',
    /** The Ask box (AskImages.tsx: the Claude subscription can take a pasted screenshot). */
    askPlaceholder: 'Ask or paste a screenshot',
    askLabel: 'Ask a question (sample, does not send)',
    /** The empty answer panel: "Press [Space] for AI assistance". On a touch screen it becomes a tap hint. */
    emptyPre: 'Press',
    emptyKey: 'Space',
    emptyPost: 'for AI assistance',
    emptyTap: 'Tap Assist for AI assistance',
    /** The transcript scope chip, and the picker's rows. */
    scopeDefault: 'Action default',
    scopeChosen: 'Last 5 min',
    scopeHeading: 'Focus the next answers on',
    scopeOptions: {
      actionDefault: { label: 'Action default', note: 'Claude decides from the whole meeting' },
      sinceAnswer: { label: 'Since last answer', note: 'New talk since any answer' },
      last5: { label: 'Last 5 min' },
      whole: { label: 'Whole meeting', note: 'Everything said so far' },
    },
    /** The language chip while the speech engine restarts (SideLanguagePicker.tsx). */
    restarting: 'Restarting…',
  },
  /** Language chips in the footer bar: the language codes of the sample call (you, and the other side in beat a). */
  langs: { you: 'EN', them: 'ES' },
  /** The footer bar: the AI service and the speech engine of each side. */
  services: { you: 'YOU', them: 'THEM' },
  /** The line under the progress row: model and provider, then what was sent. */
  sent: { fast: 'Haiku · Claude', deep: 'Sonnet · Claude', lines: '3 new transcript lines sent' },
  /** The answer's progress text. */
  phases: {
    sending: 'Sending…',
    waiting: 'Waiting for the first words…',
    thinking: 'Thinking…',
    writing: 'Writing…',
  },
  /** "1.4 s": the app's duration format. {n} is the number of seconds. */
  seconds: '{n} s',
  /** "1.4 s · first words 0.7 s" (AIResponsePanel.tsx). */
  timing: '{total} · first words {first}',

  // ── Accessible names ──
  aria: {
    group: 'Sample conversation, a rebuilt NexQ overlay',
    transcript: 'Transcript',
    questions: 'Detected questions',
    answer: 'AI answer',
    sourcesNext: 'Personal sources for your next answer',
    sourcesThis: 'Personal sources for this answer',
    services: 'Services',
    /** Read as the overlay's description while the first moment is on. */
    keys: 'Space answers, keys 1 to 5 pick the other actions.',
    stillQuestion: 'A detected question',
    stillActions: 'Actions and transcript scope',
    stillAnswer: 'An answer that used notes and a tool',
    activity: 'What the answer did with your sources',
    sourcesUsed: 'Sources used',
    /** A mode button when its label and name are the same: "Assist, key Space". */
    modeKey: '{name}, key {key}',
    /** ... and when they differ: "Say, What to say, key 1". */
    modeKeyLong: '{label}, {name}, key {key}',
  },

  // ── The "Hide from screen share" demo ──
  slide: {
    title: 'Design system case study',
    item1: 'Audited 140 screens',
    item2: 'Tokens before pages',
    item3: 'Shipped in six weeks',
  },
  panes: { yours: 'Your screen', theirs: 'What they see' },
};
