# Vocabulary

Vocabulary is a list of names, products, acronyms and jargon that speech recognition keeps getting wrong. NexQ gives the list to the speech engines that can use it, and to the AI so it spells your words the way you do.

## Prerequisites

- NexQ installed and running ([Getting Started](getting-started.md))
- A speech provider that can use a list. See [Which providers use it](#which-providers-use-it)

## Add terms

1. Open **Settings** (`Ctrl+,`) and go to **Meeting > Vocabulary**
2. Type a term under **Add a term** and press `Enter`. Paste several lines to add several terms at once
3. Remove a term with the small remove button on it, or use **Remove all**

A term can be up to 100 characters. A list holds up to 1,000 terms. Terms that differ only in capital letters count as the same term, and the first spelling you entered is kept.

Changes apply to your next meeting, not the one that is running.

Good terms are the words that get misheard: people's names, company and product names, acronyms (`SOC 2`, `Kubernetes`) and phrases from your field. Ordinary words don't need to be here.

## Every meeting or one workspace

The list picker at the top has two kinds of list:

- **Every meeting.** Used in all your meetings
- **A workspace.** Terms for meetings in that workspace only

A meeting uses both. The terms of its workspace come first, then the ones for every meeting, without repeats. Terms at the front of the list are used first, because some providers only take part of it.

## Which providers use it

The **Where it is used** section on the page shows what each provider takes, and how much of your list that is.

| Provider | What it gets | Limit |
|----------|--------------|-------|
| **Deepgram** (Nova-3 and Flux) | Sent as keyterms | The first 100 terms. Terms you typed in the Deepgram settings come first |
| **Groq Whisper** and **OpenAI-compatible Whisper** | Sent as the prompt | About 224 tokens, so a long list is cut. Your own Groq prompt text stays and comes first |
| **Local Whisper** (whisper.cpp) | Sent as the starting prompt | About 224 tokens |
| **AI answers, summaries and chat** | A short spelling reference in the instructions | About 800 characters |

Deepgram only takes keyterms on Nova-3 and Flux. If your Deepgram model is another one, the page says so. Choose Nova-3 or Flux in **STT Providers** to use the list.

If Deepgram refuses the list during a meeting, NexQ shows a notice once: "Deepgram didn't accept your vocabulary; this meeting runs without it". The meeting keeps transcribing, just without your terms.

### Not supported

These can't use a list, so adding terms changes nothing for them. The page lists them too, so you don't wonder:

- **Azure Speech**: its speech-to-text web API has no phrase list
- **Azure MAI Transcribe**: it takes no phrase list
- **Cartesia**: it takes no word list
- **Local streaming models** (Zipformer, Nemotron, Parakeet and Sherpa): they can't be given words to favour
- **Web Speech**: the browser's speech engine takes no list here
- **Windows Speech**: the Windows engine takes no list here

The AI still gets your list for answers and summaries, whatever speech provider you use. So a name can be misheard in the transcript and still be spelled right in a summary.

A list helps recognition. It doesn't force it. An engine may still mishear a term.

## Import and export a CSV

Use **Import CSV** to add many terms at once, and **Export CSV** to save or move your list. Both work on the list that is open (every meeting, or the workspace).

The file format:

- One column, named `term`. The header row is optional
- One term per row
- UTF-8 text. A byte order mark at the start is fine
- Quote a term that holds a comma, like `"Acme, Inc."`

```
term
NexQ
Acme, Inc.
```

If a file has several columns and no header, NexQ reads the first column. If it has a header, it reads the column called `term`.

Before anything is added, the import shows a preview: how many terms will be added, how many are duplicates, and how many are invalid. Duplicates ignore capital letters. Empty terms and terms over 100 characters are invalid. Click the **Add** button to confirm.

## Next steps

- [Choosing providers](ai-providers.md): which speech provider fits you
- [Configuration](configuration.md): the rest of the settings
- [Workspaces](workspaces.md): one list per client or project
