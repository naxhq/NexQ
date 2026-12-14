# German (de) back-translation check: website and docs

Sample: 40 landing strings (every 17th key, starting at the 9th, of the 684 keys in `website/src/i18n/en.ts`, in file order) and 10 sentences from the six German docs.
The back-translation was written from the German alone, without looking at the English.
A string counts as kept when the back-translation carries the same meaning (synonyms are fine).

Result: 50 of 50 kept (100%).

Notes for a native reviewer: see the end of this file.

## Landing strings

| # | Key | English | German | Back-translation | Kept |
|---|-----|---------|--------|------------------|------|
| 1 | `nav.home` | NexQ home | NexQ Startseite | NexQ home page | yes |
| 2 | `footer.links.contributing` | Contributing | Mitwirken | Contributing | yes |
| 3 | `faq.items[1].a` | No. NexQ runs on your computer and listens to your microphone and your system audio, so it works with Zoom, Teams, Google Meet or any other app without adding a participant. Follow the recording and consent rules that apply to you. | Nein. NexQ läuft auf Ihrem Computer und hört auf Ihr Mikrofon und Ihr Systemaudio. Es funktioniert daher mit Zoom, Teams, Google Meet oder jeder anderen App, ohne dass ein Teilnehmer hinzukommt. Beachten Sie die Regeln zu Aufzeichnung und Einwilligung, die für Sie gelten. | No. NexQ runs on your computer and listens to your microphone and your system audio. It therefore works with Zoom, Teams, Google Meet or any other app, without a participant being added. Observe the rules on recording and consent that apply to you. | yes |
| 4 | `faq.items[10].q` | Can I get speakers in a meeting I already have? | Kann ich Sprecher in einem Meeting bekommen, das ich schon habe? | Can I get speakers in a meeting that I already have? | yes |
| 5 | `faq.items[18].a` | With Hide from screen share on, the overlay stays on your screen and is kept out of screen shares, recordings and screenshots. On Windows 10 version 2004 or later this works with the usual tools. On macOS 14 and later, some recorders that use ScreenCaptureKit can still capture NexQ, so try a test share first. Please check that using NexQ is allowed in your call. | Bei eingeschaltetem Bei Bildschirmfreigabe ausblenden bleibt das Overlay auf Ihrem Bildschirm und wird aus Bildschirmfreigaben, Aufnahmen und Screenshots herausgehalten. Unter Windows 10 Version 2004 oder neuer funktioniert das mit den üblichen Werkzeugen. Unter macOS 14 und neuer können manche Rekorder, die ScreenCaptureKit nutzen, NexQ trotzdem aufnehmen, probieren Sie daher zuerst eine Testfreigabe. Bitte prüfen Sie, dass die Nutzung von NexQ in Ihrem Anruf erlaubt ist. | With "Hide from screen sharing" switched on, the overlay stays on your screen and is kept out of screen shares, recordings and screenshots. On Windows 10 version 2004 or newer this works with the usual tools. On macOS 14 and newer, some recorders that use ScreenCaptureKit can still record NexQ anyway, so try a test share first. Please check that using NexQ is permitted in your call. | yes |
| 6 | `faq.items[27].q` | How do updates work? | Wie funktionieren Updates? | How do updates work? | yes |
| 7 | `hero.proof.license` | `<b>MIT</b> licensed` | `<b>MIT</b>-lizenziert` | `<b>MIT</b>-licensed` | yes |
| 8 | `call.a.lede` | Each side is transcribed on its own, so you can speak English while they speak Spanish and switch either language from the overlay. | Jede Seite wird für sich transkribiert, sodass Sie Deutsch sprechen können, während die anderen Spanisch sprechen, und beide Sprachen lassen sich im Overlay wechseln. | Each side is transcribed on its own, so you can speak German while the others speak Spanish, and both languages can be switched in the overlay. | yes |
| 9 | `call.d.title` | What it knows. | Was es weiß. | What it knows. | yes |
| 10 | `overlay.convo.hero1` | Thanks for joining. I'm Dana, I lead hiring for the design team. | Danke, dass Sie dabei sind. Ich bin Dana und leite die Einstellung im Design-Team. | Thank you for being here. I'm Dana and I lead hiring on the design team. | yes |
| 11 | `overlay.answers.WhatToSay` | Say it in two sentences. **"We shipped the design system first. It slowed us by two weeks and saved us months."** | Sagen Sie es in zwei Sätzen. **„Wir haben zuerst das Designsystem ausgeliefert. Es hat uns zwei Wochen gekostet und Monate gespart.“** | Say it in two sentences. **"We shipped the design system first. It cost us two weeks and saved months."** | yes |
| 12 | `overlay.modes.FollowUp.name` | Follow-up | Nachfragen | Ask a follow-up question | yes |
| 13 | `overlay.ui.answered` | Answered | Beantwortet | Answered | yes |
| 14 | `overlay.ui.scopeOptions.last5.label` | Last 5 min | Letzte 5 min | Last 5 min | yes |
| 15 | `overlay.aria.group` | Sample conversation, a rebuilt NexQ overlay | Beispielgespräch, ein nachgebautes NexQ-Overlay | Sample conversation, a replica NexQ overlay | yes |
| 16 | `overlay.slide.item2` | Tokens before pages | Tokens vor Seiten | Tokens before pages | yes |
| 17 | `after.tabs.ask` | Ask | Fragen | Ask | yes |
| 18 | `after.bookmarks.dashboard` | A slow dashboard with fifty charts | Ein langsames Dashboard mit fünfzig Diagrammen | A slow dashboard with fifty charts | yes |
| 19 | `after.ask.a2` | She will send the invite for the CTO round tomorrow. | Sie schickt die Einladung für die CTO-Runde morgen. | She is sending the invitation for the CTO round tomorrow. | yes |
| 20 | `after.features.summary.title` | Summary | Zusammenfassung | Summary | yes |
| 21 | `hotkeys.capture.note` | Windows only, Claude subscription only. | Nur Windows, nur Claude-Abonnement. | Windows only, Claude subscription only. | yes |
| 22 | `workspaces.chat.intro` | Ask across a workspace's meetings, documents and folders. Every answer cites its sources, and a click opens the meeting at the moment it came from. | Fragen Sie über die Meetings, Dokumente und Ordner eines Arbeitsbereichs hinweg. Jede Antwort nennt ihre Quellen, und ein Klick öffnet das Meeting an der Stelle, aus der sie stammt. | Ask across the meetings, documents and folders of a workspace. Every answer names its sources, and one click opens the meeting at the spot it came from. | yes |
| 23 | `workspaces.notes.facts[1]` | The brief goes into your live answers while it is fresh. Recap and Follow-Up also carry a short outline of the notes. | Das Briefing fließt in Ihre Live-Antworten ein, solange es aktuell ist. Rückblick und Nachfragen tragen auch eine kurze Gliederung der Notizen. | The briefing flows into your live answers as long as it is current. Recap and Follow-up also carry a short outline of the notes. | yes |
| 24 | `madeFor.scenarios.interview` | Interview | Interview | Interview | yes |
| 25 | `madeFor.detect.linkDetection` | How call detection works | So funktioniert die Anruferkennung | This is how call detection works | yes |
| 26 | `compare.cells.free` | Free | Kostenlos | Free of charge | yes |
| 27 | `ai.counts.translation` | {n} translation providers | {n} Übersetzungsanbieter | {n} translation providers | yes |
| 28 | `ai.positions.keys.verdict` | Each provider gets only what you send it, and bills you directly. | Jeder Anbieter erhält nur, was Sie ihm senden, und berechnet Ihnen die Kosten direkt. | Each provider receives only what you send it, and charges you the costs directly. | yes |
| 29 | `ai.flow.audio` | audio | Audio | audio | yes |
| 30 | `ai.shortNotes.Azure MAI Streaming` | public preview | öffentliche Vorschau | public preview | yes |
| 31 | `ai.claude.tiers.fast` | Fast | Schnell | Fast | yes |
| 32 | `ai.claude.spec.thinking.label` | Thinking | Nachdenken | Thinking (reflecting) | yes |
| 33 | `ai.apps.spec.closed.text` | It reads your saved meetings, so NexQ doesn't have to be running. | Es liest Ihre gespeicherten Meetings, NexQ muss also nicht laufen. | It reads your saved meetings, so NexQ does not have to be running. | yes |
| 34 | `providers.notes.llm.Codex subscription` | OpenAI models through your ChatGPT plan, no API key. | OpenAI-Modelle über Ihren ChatGPT-Tarif, kein API-Schlüssel. | OpenAI models via your ChatGPT plan, no API key. | yes |
| 35 | `privacy.rows.people.k` | people | Personen | people | yes |
| 36 | `privacy.rows.keys.h` | Keys in the system vault. | Schlüssel im Anmeldespeicher des Systems. | Keys in the system's credential store. | yes |
| 37 | `releases.older` | Older release | Älteres Release | Older release | yes |
| 38 | `releases.oneLiners.2.44.0` | Your ChatGPT plan, through Codex. | Ihr ChatGPT-Tarif, über Codex. | Your ChatGPT plan, via Codex. | yes |
| 39 | `releases.oneLiners.2.27.0` | A rotating log file, and Diagnostics in Settings, About. | Eine rotierende Protokolldatei und Diagnose unter Einstellungen, Info. | A rotating log file and Diagnostics under Settings, About. | yes |
| 40 | `download.mac.gatekeeper` | The beta is not notarized, so Gatekeeper blocks the first launch. After you drag NexQ into Applications, clear the quarantine flag once: | Die Beta ist nicht notarisiert, daher blockiert Gatekeeper den ersten Start. Entfernen Sie, nachdem Sie NexQ in Programme gezogen haben, einmal das Quarantäne-Flag: | The beta is not notarized, so Gatekeeper blocks the first start. After you have dragged NexQ into Applications, remove the quarantine flag once: | yes |

## Doc sentences

| # | File | English | German | Back-translation | Kept |
|---|------|---------|--------|------------------|------|
| 41 | `getting-started.md` | The installer uses NSIS and installs per-user (no admin rights required). The default location is `%LOCALAPPDATA%\NexQ`. | Der Installer nutzt NSIS und installiert pro Benutzer (keine Administratorrechte nötig). Der Standardort ist `%LOCALAPPDATA%\NexQ`. | The installer uses NSIS and installs per user (no administrator rights needed). The default location is `%LOCALAPPDATA%\NexQ`. | yes |
| 42 | `audio-setup.md` | NexQ records the audio playing through your selected output device, including Zoom, Teams, Google Meet, and other applications. | NexQ nimmt das Audio auf, das über Ihr gewähltes Ausgabegerät läuft, einschließlich Zoom, Teams, Google Meet und anderer Anwendungen. | NexQ records the audio that plays through your chosen output device, including Zoom, Teams, Google Meet and other applications. | yes |
| 43 | `audio-setup.md` | With the switch off, a rename is just a rename, and nothing is asked or stored. | Bei ausgeschaltetem Schalter ist ein Umbenennen nur ein Umbenennen, und nichts wird gefragt oder gespeichert. | With the switch turned off, a rename is only a rename, and nothing is asked or saved. | yes |
| 44 | `ai-providers.md` | Ollama is the easiest way to run a local LLM. NexQ auto-detects it on startup. | Ollama ist der einfachste Weg, ein lokales LLM zu betreiben. NexQ erkennt es beim Start automatisch. | Ollama is the simplest way to run a local LLM. NexQ detects it automatically at startup. | yes |
| 45 | `keyboard-shortcuts.md` | These shortcuts work when a meeting is active and the NexQ window (launcher or overlay) is focused. They do not trigger when typing in input fields, text areas, or dropdowns. | Diese Kürzel funktionieren, wenn ein Meeting aktiv ist und das NexQ-Fenster (Launcher oder Overlay) den Fokus hat. Sie lösen nichts aus, wenn Sie in Eingabefeldern, Textbereichen oder Dropdown-Listen tippen. | These shortcuts work when a meeting is active and the NexQ window (launcher or overlay) has focus. They trigger nothing when you type in input fields, text areas or dropdown lists. | yes |
| 46 | `troubleshooting.md` | This only appears the first time you install. Subsequent launches will not trigger SmartScreen. | Das erscheint nur bei der ersten Installation. Spätere Starts lösen SmartScreen nicht aus. | This only appears at the first installation. Later starts do not trigger SmartScreen. | yes |
| 47 | `troubleshooting.md` | If the device you chose is gone, the default microphone or output stands in for it. NexQ goes back to your device by itself when it returns. | Ist das gewählte Gerät weg, springt das Standardmikrofon oder die Standardausgabe ein. NexQ kehrt von selbst zu Ihrem Gerät zurück, wenn es wieder da ist. | If the chosen device is gone, the default microphone or default output steps in. NexQ goes back to your device on its own once it is there again. | yes |
| 48 | `troubleshooting.md` | 1. Restart NexQ. It tries the upgrade again. | Starten Sie NexQ neu. Es versucht das Upgrade erneut. | Restart NexQ. It tries the upgrade again. | yes |
| 49 | `troubleshooting.md` | Glance over a log before posting it publicly: file names, device names and provider error messages can appear in it. | Sehen Sie ein Protokoll durch, bevor Sie es öffentlich posten: Dateinamen, Gerätenamen und Fehlermeldungen von Anbietern können darin vorkommen. | Look through a log before you post it publicly: file names, device names and error messages from providers can appear in it. | yes |
| 50 | `README.md` | Short how-to articles, one question each, are in the [guides](https://getnexq.com/guides/). | Kurze Anleitungen, jeweils zu einer Frage, finden Sie in den [Guides](https://getnexq.com/guides/). | Short instructions, each on one question, can be found in the [guides](https://getnexq.com/guides/). | yes |

## Notes for a native reviewer

- Register: formal "Sie" throughout, like the app's German catalog. Names on the app's screens (Helfen, Sagen, Kürzen, Nachfragen, Rückblick, Fragen, Wissen, Werkzeuge, Arbeitsbereich, Bibliothek, Gedächtnis, Live-Notizen, Briefing, Getrennt halten, Einmal zulassen, Ablehnen, Schnell, Gründlich) are taken from `src/i18n/locales/de/*.json`.
- Where the English docs and the German app catalog disagree, the doc follows the catalog's wording for the control name: "Record to file" (docs say "Recording") is "In Datei aufnehmen", and the tab "STT Providers" (docs say "Speech-to-Text" or "STT") is "STT-Anbieter".
- The Recognize people passages (the action, progress steps, review dialog, messages, Undo) use the German catalog strings of `meeting.json` `recognize.*` and `app.json` `jobs.*`. The buttons "Find speakers", "Match voices" and "View People" no longer exist in the app.
- The overlay lines `overlay.convo.a1` and `a3` stay Spanish on purpose (the sample call's foreign language); only their translations are German.
- The banner texts are written for a visitor with a German browser on the English page.
- No misses were found in the sample, so nothing had to be fixed after the first pass.
