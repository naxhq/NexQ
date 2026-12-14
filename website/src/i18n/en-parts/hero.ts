// The top of the page: headline, download buttons, and the pinned "sample call" bar.
export const hero = {
  /** `<br>` splits the headline in two lines. */
  title: 'Hears both sides.<br>Answers from your notes.',
  sub: 'An open-source meeting assistant for your computer. It transcribes both sides of a call live, and one key answers the question that was just asked. Each client, class or project gets a workspace for its meetings, files and notes. No bot joins. Use local models, any API, or your Claude or ChatGPT plan.',
  downloadWin: 'Download for Windows',
  downloadMac: 'Download for Mac',
  downloadLinux: 'Download for Linux',
  watchDemo: 'Watch the demo',
  /** The link goes to the releases page. */
  platforms: 'Windows 10 and 11, macOS on Apple Silicon (beta), Linux x86_64 (beta). <a:releases>Other builds</a>',
  proof: {
    ariaLabel: 'At a glance',
    /** {n} is the number of speech engines, counted from the engine list. */
    engines: '<b>{n}</b> speech engines',
    /** {n} is the number of AI providers. */
    providers: '<b>{n}</b> AI providers',
    bots: '<b>0</b> bots in your call',
    license: '<b>MIT</b> licensed',
  },
  /** The bar under the pinned overlay. {version} is the release the waveform stands for. */
  waveLabel: 'Audio of the sample call, the release waveform for v{version}. Orange is them and green is you.',
  sampleConversation: 'Sample conversation',
  pause: 'Pause the sample',
  assist: 'Assist',
  /** What the page tells you (and screen readers) as the demo moves. {question} and {text} come from the sample. */
  live: {
    wait: 'Listening to the call',
    hold: 'Question caught. Click Assist or press Space.',
    holdTouch: 'Question caught. Tap Assist.',
    run: 'Answering',
    done: 'Try another action, or keys 1 to 5 in the overlay.',
    doneTouch: 'Try another action in the overlay.',
    questionDetected: 'Question detected: {question}',
    answerSpoken: '{label} answer: {text}',
  },
};
