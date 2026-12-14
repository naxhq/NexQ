// Components/MadeFor.astro. Facts and sources: see the comment at the top of that component.
// Markup: <kbd> (rendered with the .kbd style), and links as <a:name> (the URL comes from the component).
export const madeFor = {
  title: 'Made for the calls you have.',
  lede: 'Pick a scenario before the call. It tunes what the AI listens for and how it answers.',
  // The scenario names, by id (ids live in data/site.ts SCENARIOS). Names and purpose: src/lib/scenarios.ts.
  scenarios: {
    interview: 'Interview',
    meeting: 'Team meeting',
    lecture: 'Lecture',
    webinar: 'Webinar',
    custom: 'Your own',
  },
  // One line per scenario: what NexQ does there.
  details: {
    interview: 'Catches each question as it is asked, then helps you answer and follow up, using the resume and notes you loaded.',
    meeting: 'Tracks decisions and action items, and who said what, so you can leave with the list.',
    lecture: 'Pulls out key concepts, definitions and the questions asked, so you can follow now and review later.',
    webinar: 'Keeps the presentation’s main points and the audience Q&A while you watch.',
    custom: 'Write a scenario with your own instructions for the AI, then pick it for any meeting. New in 2.32.',
  },
  readGuide: 'Read the guide',
  /** Read by screen readers after "Read the guide": "Read the guide for Interview". */
  readGuideFor: 'for {name}',
  detect: {
    label: 'Call detection',
    title: 'Zoom, Teams, Meet, Webex and more offer to start NexQ',
    p1: 'When a call app starts using your microphone, a small prompt asks if you want to begin. <kbd>Enter</kbd> starts, <kbd>Esc</kbd> dismisses. For each app you can instead let NexQ start without asking, or never ask. A “Meeting started” pill has an Undo for the first minute, and when the call ends the meeting ends too, after a 30 second countdown you can cancel.',
    p2: 'NexQ checks every 3 seconds by default, and never listens to audio before a meeting starts: it only reads which app has the microphone open, and the titles of that app’s windows. GoTo, RingCentral, Whereby and Jitsi are detected too. Slack huddles, Discord, WhatsApp, Gather and Element can be switched on. Windows only for now.',
    p3: 'Add a calendar link from Google Calendar or Outlook, and a meeting you start near an event takes its title. The home screen shows your next meeting with a Join button. NexQ only reads the calendar, and you sign in to nothing.',
    linkDetection: 'How call detection works',
    linkCalendar: 'Add your calendar',
  },
};
