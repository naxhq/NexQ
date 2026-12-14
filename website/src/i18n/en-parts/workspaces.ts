// Components/Workspaces.astro. Facts and sources: see the comment at the top of that component.
// Markup: <strong>, and links as <a:name> (the URL comes from the component).
export const workspaces = {
  eyebrow: 'before 00:00',
  title: 'A workspace for every client.',
  lede: 'Keep the meetings, files and notes of one client, class or project together, and apart from everything else. NexQ now opens on your workspaces, and a call starts in the one you pick, or in your default.',
  frame: {
    alt: 'A NexQ workspace called Acme renewal. On the left, the list of workspaces and its 22 meetings. In the middle, a chat with an answer and sources. On the right, the Library, instructions, talking points and memory.',
    caption: 'A workspace in NexQ 3.0, with invented demo data.',
  },
  lead: {
    facts: [
      'Each workspace has its own <strong>meetings, chats, Library, instructions, talking points, memory and vocabulary</strong>. Every workspace gets its own waveform mark, and each meeting is a bar: taller is longer.',
      'A meeting or a chat reads only its own workspace. It also reads General, or another workspace, only when you choose. <strong>Keep separate</strong> shuts a workspace off in both directions.',
      'Updating from 2.x? Your meetings and files go into General, and NexQ keeps a copy of your old database for 14 days.',
    ],
    link: 'How workspaces work',
  },
  chat: {
    title: 'Ask the whole workspace.',
    intro: 'Ask across a workspace’s meetings, documents and folders. Every answer cites its sources, and a click opens the meeting at the moment it came from.',
    facts: [
      'The context view shows what the next answer will see, even before you ask, and what it only searched.',
      'A model that can call tools looks further itself, with read-only tools, and every step it takes is shown. A Claude or ChatGPT plan reads your meetings and folders itself. Other models get extra search words first.',
      'Lean, Balanced and Deep set how much material goes in. The room follows the model’s window and never takes more than 60 percent of it.',
      'A tool that could change something asks first: <strong>Allow once</strong> or <strong>Deny</strong>. There is no “always allow”.',
    ],
    link: 'Workspace chat and the context view',
    alt: 'Workspace chat with the context view open: a bar for each item the next answer will see, grouped as instructions and memory, meetings, documents, folders and conversation.',
  },
  talking: {
    title: 'Notes that follow your voice.',
    intro: 'Write talking points once, then read them in the meeting window. Choose <strong>Manual</strong>, <strong>Auto</strong>, or <strong>My voice</strong>, which scrolls to where you are as you speak.',
    facts: [
      'It listens only to your side, on your PC, and makes no AI request to do it.',
      'Lines you have said are ticked off. <strong>Go to</strong> offers the point you seem to be on, and you click it.',
      'It is only as good as your speech engine’s transcript. It compares words, not meaning, so keep Manual one click away.',
    ],
    link: 'Talking points and My voice',
    alt: 'The meeting window in the Presenter layout. Talking points in My voice mode are ticked as they are said, beside the assistant with its Knowledge and Tools pills.',
  },
  notes: {
    title: 'Notes and a brief, while you talk.',
    intro: '<strong>Live notes</strong> keep a tidy page of topics, decisions, tasks and questions. The <strong>brief</strong> keeps a short sheet of what the workspace already knows about the topic, with a source for each fact.',
    facts: [
      'Both are off until you turn them on, and each runs on a model of its own, with a limit per meeting.',
      'The brief goes into your live answers while it is fresh. Recap and Follow-Up also carry a short outline of the notes.',
      'You can edit any note line. NexQ never overwrites a line you edited or pinned.',
    ],
    link: 'Live notes and the brief',
    altNotes: 'The meeting window in the Notes layout: the transcript above the assistant, and live notes on the right with topics, a decision, a task and a question.',
    altBrief: 'The Brief panel: the topic being discussed and three facts from the workspace, each with a chip for the document or meeting it came from.',
  },
  memory: {
    title: 'Memory, and a Library the call can use.',
    intro: '<strong>Memory</strong> holds people, decisions, open items, facts and preferences. NexQ can suggest them after a meeting, each with a link to the moment it came from, and nothing is kept until you save it.',
    facts: [
      'The <strong>Library</strong> holds documents, notes, folders and tools. A folder is read and kept up to date on its own.',
      'In a meeting, the <strong>Knowledge</strong> and <strong>Tools</strong> pills decide what an answer may use of the workspace. Knowledge starts on, Tools start off, and a pill that is off keeps everything of its kind out.',
      'Searching and indexing happen on your PC. Only what an answer uses goes to the model you chose.',
    ],
    linkMemory: 'Memory',
    linkLibrary: 'The Library, Knowledge and Tools',
    altLibrary: 'The Library of a workspace: a pinned contract, a note, a questionnaire, a notes folder indexed with 540 files, and a connected tool.',
    altMemory: 'The Memory section of a workspace: a person, a decision, an open item, a fact and a preference, with Suggest after meetings turned on.',
  },
  more: 'More in the user guide: <a:layout>arranging the meeting window</a>, and <a:workspaces>everything a workspace can do</a>.',
};
