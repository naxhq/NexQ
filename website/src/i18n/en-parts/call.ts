// "Scroll through one call": the five moments (beats) of the sample call.
// `hint` is the caption under the pinned overlay while the beat is on screen. Facts keep the product names as written.
export const call = {
  title: 'Scroll through one call.',
  lede: 'Follow one sample call and see what NexQ does at each moment of it.',
  a: {
    hint: 'Each side has its own language',
    title: 'Each side in its own language.',
    lede: 'Each side is transcribed on its own, so you can speak English while they speak Spanish and switch either language from the overlay.',
    fact1: 'Live translation shows under each line, from DeepL, Google, Microsoft, your own AI or offline OPUS-MT.',
    /** {engines} is a list of speech engines that detect the language: "A, B, C and D". */
    fact2: 'Some speech engines detect the language for you, such as {engines}.',
    also: '<b>Also:</b> echo cancellation keeps the other side out of your microphone, you can rename speakers, and NexQ’s own screens come in eight languages.',
  },
  b: {
    hint: 'A question becomes a card',
    title: 'The question, caught.',
    lede: 'A question from the other side becomes a card, and one click on it gets you an answer.',
    fact1: 'A question without a question mark is caught in English, German, Spanish, French, Brazilian Portuguese and Russian, by each side’s language. Chinese and Japanese too.',
    fact2: 'Auto-Answer is off by default and needs Question Detection.',
    fact3: 'With it on, NexQ answers after 1.5 seconds of quiet, or as soon as Cartesia or Deepgram Flux hear the speaker finish.',
  },
  c: {
    hint: 'One key for each action',
    title: 'One key.',
    /** {assist} is the Assist key, {first} and {last} the first and last number key, {actions} the actions they pick ("A, B, C or D"). */
    lede: '<kbd>{assist}</kbd> answers, and keys <kbd>{first}</kbd> to <kbd>{last}</kbd> pick {actions} while the overlay has focus.',
    /** {keys} is where the key combination goes. */
    fact1: '{keys} asks from any app, without switching windows.',
    fact2: 'The scope picker sets what the answer looks at: the last few minutes, since your last answer, or the whole call.',
    fact3: '{keys} lets you drag over the part of the screen you want and puts it into Ask on Windows, and you can paste images into Ask too. Both need your Claude subscription. Read screen text does the same with the text alone and works with any AI.',
  },
  d: {
    hint: 'Knowledge and Tools, in the answer',
    title: 'What it knows.',
    lede: 'An answer can use the documents, notes and folders of the meeting’s workspace, and on your Claude or ChatGPT plan it can also call your tools.',
    /** {version} is the release that brought workspaces. */
    badge: 'New in {version} · Scoped to a workspace',
    fact1: 'Documents you load are indexed locally with vector and keyword search, and work with any AI. Gemini can also cache them.',
    fact2: 'A notes folder, such as an Obsidian vault, is read only and kept up to date by NexQ. Tools are connectors to your apps (MCP servers), like a calendar, and tools that look like they change something (add, send, edit, delete) start off.',
    fact3: 'The Knowledge and Tools pills decide what an answer you ask for may use. Knowledge starts on and Tools start off. A lookup can add a few seconds, and automatic answers never use them.',
  },
  e: {
    hint: 'Hidden from the share, still on your screen',
    title: 'Gone from the share.',
    lede: 'Turn on Hide from screen share and the overlay stays on your screen but is left out of what you share, record or screenshot.',
    /** The switch's label: the app's own setting name. */
    toggle: 'Hide from screen share',
    statusOn: 'On. The overlay stays on your screen and is left out of what they see.',
    statusOff: 'Off. The overlay is in the share, so they see it too.',
    noJs: 'With Hide from screen share on, the overlay is in the first screen and not in the second.',
    fact1: '{keys} switches it. NexQ also leaves the taskbar on Windows (Alt+Tab still finds it) and the Dock and Cmd+Tab on macOS.',
    fact2: 'On Windows 10 version 2004 or later it works with the usual screen-share tools. On macOS 14 and later, some recorders built on ScreenCaptureKit can still capture it, so run a test share first.',
    fact3: 'It keeps your screen private, so check that using NexQ is allowed in your call.',
  },
};
