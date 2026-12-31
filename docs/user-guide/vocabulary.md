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

A meeting uses its workspace's terms first, then your global list, without repeats. The Deepgram keyterms you had before 3.4.0 now sit at the top of the global list, so a workspace's own terms still come before them. With more than 100 terms, Deepgram gets the first 100.

## One list for every engine

There is one list. The Deepgram settings no longer have a keyterm box of their own: they show a line like "Keyterms come from your Vocabulary: 37 sent (first 100)" and a button that opens this page.

If you had keyterms saved in the Deepgram settings, NexQ moved them to the top of the list for every meeting the first time you opened version 3.4.0, with repeats removed (capital letters ignored). Deepgram is sent the same terms in the same order as before. A notice tells you how many moved, and that the AI and the engines that take a word list now use them too. If some did not fit in the list (it holds 1,000), the notice names them and you can copy them.

## What is used now

The top of the page, **Used now**, says what each side of a meeting does with the list, for the engines you have chosen. For example "Them: Deepgram Nova-3: 37 keyterms (first 100)" or "You: Parakeet can't take a word list, so NexQ corrects close misspellings of your terms in its text". In a meeting in person only the room is transcribed, so that side is called Room and You is not transcribed.

## Which providers use it

Under **All providers** on the page (it starts folded) is the full table of what each provider takes, and how much of your list that is.

| Provider | What it gets | Limit |
|----------|--------------|-------|
| **Deepgram** (Nova-3 and Flux) | Sent as keyterms | The first 100 terms of the merged list |
| **Groq Whisper** and **OpenAI-compatible Whisper** | Sent as the prompt | About 224 tokens, so a long list is cut. Your **Extra prompt (optional)** text in the Groq settings stays and comes first, then the list |
| **Local Whisper** (whisper.cpp) | Sent as the starting prompt | About 224 tokens |
| **Local streaming models** (Zipformer, Nemotron, Parakeet, Sherpa and GigaAM) | Nothing. NexQ corrects your terms in the text they write, see [below](#local-models) | None |
| **AI answers, summaries and chat** | A short spelling reference in the instructions | About 800 characters |

Deepgram only takes keyterms on Nova-3 and Flux. If your Deepgram model is another one, the page says so. Choose Nova-3 or Flux in **STT Providers** to use the list.

If Deepgram refuses the list during a meeting, NexQ shows a notice once: "Deepgram didn't accept your vocabulary; this meeting runs without it". The meeting keeps transcribing, just without your terms.

### Local models

Zipformer, Nemotron, Parakeet, Sherpa and GigaAM can't be told which words to favour. They often hear a name right and spell it their own way, so NexQ looks for your terms in their text and writes them the way you did. This happens on your PC, in live transcripts, in recordings you add and in voice notes.

NexQ corrects:

- Capitals and accents: "ramon" becomes "Ramón"
- A small slip in a word of 6 letters or more that sounds the same: a first "h" ("arpias", "Harpias"), a doubled letter ("Marcello", "Marcelo"), "e" for "i" or "o" for "u" ("Ilísio", "Elísio")
- In a word of 7 letters or more, an "r" or "l" and the vowel next to it swapped ("Alastro", "Alastor")

It leaves these alone:

- Any other difference, because one letter often makes another word: "martelo" is not "Marcelo"
- Single words of fewer than 5 letters, unless they have a digit or a capital inside, like `NexQ`. Otherwise "it" would become "IT"
- A slip that could be two of your terms

If a term is also an everyday word, such as `Notion`, the everyday word gets the term's capitals too.

### Not supported

These can't use a list, so adding terms changes nothing for them. The page lists them too, so you don't wonder:

- **Azure Speech**: its speech-to-text web API has no phrase list
- **Azure MAI Transcribe**: it takes no phrase list
- **Cartesia**: it takes no word list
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
