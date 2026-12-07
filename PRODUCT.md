# Product

## Register

product

## Users
Professionals, students and job candidates on Windows, macOS and Linux who sit in online or in-person meetings, interviews and classes. They work alone, often under time pressure, often while sharing their screen. The job is to follow both sides of a conversation, get answers from their own notes, and come back to meetings later (transcript, summary, speakers, people) without a bot joining the call.

## Product Purpose
NexQ is a free, open-source desktop AI meeting assistant. It transcribes both sides of a call live, keeps a workspace per client, class or project, and answers from the user's own material with local models or the AI they already use. Success: the user trusts it during a live call, finds past meetings and people quickly, and stays in control of what is stored and sent.

## Brand Personality
Precise, calm, capable. An expert tool that guides without shouting: clear states, short plain text, one explanation per thing, the important action obvious. References: Linear (dense but calm, sharp hierarchy, keyboard-first), Raycast (compact grouped lists, shortcut handling), Notion and Arc (friendly, guided moments), VS Code and JetBrains (searchable, well-categorized settings).

## Anti-references
- Generic AI-generated admin UI: one big card per item stacked down a narrow column, wide empty gutters, gray-on-gray rows.
- Banner cards that stretch a title on the far left and its button on the far right of a wide screen.
- Duplicate hover help: an info icon and a button tooltip that say the same thing in different words.
- Flows that end in a toast the user may miss, when the user should review and decide.
- Expanding rows that push the page around; prefer a focused modal.
- Browser-default menus, tooltips or `title=` popups.

## Design Principles
1. Guide, then let the user decide: long-running AI work ends in a clear review step the user confirms, never a silent change.
2. One place for one thing: every shortcut on the Hotkeys page, one action per job, one help text per element.
3. Use the space: settings and lists adapt to the window width (multi-column where it helps), no narrow column with empty margins.
4. Show the numbers behind a judgement: percentages and counts that visibly change as the app learns.
5. Consistent building blocks: the shared UI kit (Dialog, Menu, Tooltip, HelpTip, Select, Switch, TruncatedText) everywhere, so every new feature looks like the rest.

## Accessibility & Inclusion
WCAG 2.2 AA: 4.5:1 text contrast in light and dark themes, full keyboard use with visible focus, screen-reader names on icon buttons, reduced-motion alternatives for every animation, color never the only signal (pair with text or icon). UI in 8 languages (en, de, es, fr, ja, pt-BR, ru, zh-CN), so layouts must survive longer German and French strings.
