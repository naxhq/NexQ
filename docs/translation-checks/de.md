# German (de) back-translation check

Sample: 100 strings, every 52nd to 53rd key of the sorted list of all 5255 keys (namespace:key).
The back-translation was written from the German alone, without looking at the English.
A string counts as kept when the back-translation carries the same meaning (synonyms are fine).

First pass: 99 of 100 kept (99%). The one miss (no. 7, plural feature name lost) was fixed in audio.json (settings text now quotes the feature name), which brings the sample to 100 of 100.

Notes for a native reviewer: see the end of this file.

| # | Key | English | German | Back-translation | Kept |
|---|-----|---------|--------|------------------|------|
| 1 | `app:agentChip.row.avgResponse` | Average response | Durchschnittliche Antwortzeit | Average response time | yes |
| 2 | `app:colorPicker.colors.Amber` | Amber | Bernstein | Amber | yes |
| 3 | `app:models.capability.passages` | Uses found passages | Nutzt gefundene Textstellen | Uses retrieved passages | yes |
| 4 | `app:updateDialog.releasesSince_other` | {{count}} releases since yours | {{count}} Versionen seit Ihrer | {{count}} versions since yours | yes |
| 5 | `audio:listen.descAllNote` | Listening to all sound from this PC. {{note}} | Hört auf den gesamten Ton von diesem PC. {{note}} | Listens to all sound from this PC. {{note}} | yes |
| 6 | `audio:party.sourceLabel` | {{side}} source | {{side}}: Quelle | {{side}}: source | yes |
| 7 | `audio:speakers.inPersonNone` | Speakers are on, but this engine can't tell voices apart yet, so everything is labeled Room. | „Sprecher unterscheiden“ ist an, aber diese Engine kann Stimmen noch nicht unterscheiden, daher wird alles mit „Raum“ beschriftet. | Speaker is on, but this engine cannot tell voices apart yet, so everything is labelled "Room". | no (fixed) |
| 8 | `calendar:where.outlook` | Open Outlook on the web. Settings, Calendar, Shared calendars, Publish a calendar. Pick the calendar and Can view all details, choose Publish, then copy the ICS link. Some organizations turn publishing off. | Öffnen Sie Outlook im Web. Einstellungen, Kalender, Freigegebene Kalender, Kalender veröffentlichen. Wählen Sie den Kalender und Alle Details anzeigen, wählen Sie Veröffentlichen und kopieren Sie dann den ICS-Link. Manche Organisationen schalten das Veröffentlichen ab. | Open Outlook on the web. Settings, Calendar, Shared calendars, Publish a calendar. Choose the calendar and Can view all details, choose Publish, then copy the ICS link. Some organisations turn publishing off. | yes |
| 9 | `calllog:prompt.badge.response` | Response | Antwort | Answer | yes |
| 10 | `calllog:stats.errors` | Errors | Fehler | Errors | yes |
| 11 | `chat:citation.kind.meeting` | Meeting | Meeting | Meeting | yes |
| 12 | `chat:help.saveToLibrary` | Saves this answer as a document in the workspace, so later answers can use it. You can edit it before it is saved. | Speichert diese Antwort als Dokument im Arbeitsbereich, damit spätere Antworten sie nutzen können. Sie können sie vor dem Speichern bearbeiten. | Saves this answer as a document in the workspace so later answers can use it. You can edit it before saving. | yes |
| 13 | `chat:save.saved` | Saved to the library as a document. | Als Dokument in der Bibliothek gespeichert. | Saved as a document in the library. | yes |
| 14 | `chat:turn.status.stopping` | Stopping | Wird beendet | Stopping | yes |
| 15 | `chatContext:prefs.useAgain` | Use again | Wieder verwenden | Use again | yes |
| 16 | `connect:any.intro` | For an app that takes MCP servers from a JSON file, copy this. It starts <code>{{exe}}</code> with <code>--mcp</code>. | Für eine App, die MCP-Server aus einer JSON-Datei übernimmt, kopieren Sie dies. Es startet <code>{{exe}}</code> mit <code>--mcp</code>. | For an app that takes MCP servers from a JSON file, copy this. It starts <code>{{exe}}</code> with <code>--mcp</code>. | yes |
| 17 | `context:context.chunks_other` | {{count}} chunks | {{count}} Abschnitte | {{count}} sections | yes |
| 18 | `context:context.test.templates.background.query` | What is the candidate's educational background? | Was ist der Bildungshintergrund des Bewerbers? | What is the applicant's educational background? | yes |
| 19 | `context:memory.kinds.person.singular` | Person | Person | Person | yes |
| 20 | `context:memory.suggestFromMeeting.modelFor` | Model for suggestions: {{model}} | Modell für Vorschläge: {{model}} | Model for suggestions: {{model}} | yes |
| 21 | `context:voiceprint.meetings.barTip` | {{date}}, {{length}} | {{date}}, {{length}} | {{date}}, {{length}} | yes |
| 22 | `help:speed.body` | How long the engine takes compared with the audio. 0.2 means one minute of audio takes about 12 seconds; anything under 1.0 keeps up with a live meeting. | Wie lange die Engine im Vergleich zum Audio braucht. 0,2 bedeutet, dass eine Minute Audio etwa 12 Sekunden dauert. Alles unter 1,0 hält mit einem Live-Meeting Schritt. | How long the engine takes compared with the audio. 0.2 means a minute of audio takes about 12 seconds. Anything under 1.0 keeps up with a live meeting. | yes |
| 23 | `launcher:details.aiLog` | AI Log | KI-Protokoll | AI log | yes |
| 24 | `launcher:import.errors.future` | The date is in the future. | Das Datum liegt in der Zukunft. | The date is in the future. | yes |
| 25 | `launcher:prompt.nameLabel` | Meeting name | Meeting-Name | Meeting name | yes |
| 26 | `launcher:view.startFailed` | Failed to start meeting | Das Meeting konnte nicht gestartet werden | The meeting could not be started | yes |
| 27 | `liveNotes:actions.resume` | Resume | Fortsetzen | Resume | yes |
| 28 | `liveNotes:failed.noAnswer` | The model could not answer. | Das Modell konnte nicht antworten. | The model could not answer. | yes |
| 29 | `liveNotes:panel.emptyBeforeMeeting` | Notes appear here once a meeting has started. | Notizen erscheinen hier, sobald ein Meeting begonnen hat. | Notes appear here once a meeting has started. | yes |
| 30 | `liveNotes:type.task` | Task | Aufgabe | Task | yes |
| 31 | `meeting:ask.loading` | Loading conversation… | Unterhaltung wird geladen… | Loading conversation... | yes |
| 32 | `meeting:export.formats.srt.label` | SRT Subtitles | SRT-Untertitel | SRT subtitles | yes |
| 33 | `meeting:recap.dialogBody` | It isn't written again for this meeting. Your transcript is not touched. | Für dieses Meeting wird er nicht erneut geschrieben. Ihr Transkript bleibt unberührt. | It will not be written again for this meeting. Your transcript stays untouched. | yes |
| 34 | `meeting:translations.retranslate` | Retranslate {{n}} mismatched | {{n}} abweichende erneut übersetzen | Retranslate {{n}} differing | yes |
| 35 | `meetingTranscript:help.regenerate` | Writes the summary again from the transcript as it is now. Nothing is rewritten until you press it. | Schreibt die Zusammenfassung aus dem Transkript in seinem jetzigen Stand neu. Es wird nichts neu geschrieben, bis Sie es drücken. | Rewrites the summary from the transcript as it is now. Nothing is rewritten until you press it. | yes |
| 36 | `meetingTranscript:versions.compareWithActive` | Compare with the one in use | Mit dem aktiven vergleichen | Compare with the active one | yes |
| 37 | `meetingTranscript:view.smallerText` | Smaller transcript text | Kleinerer Transkripttext | Smaller transcript text | yes |
| 38 | `models:manager.yours` | Yours | Eigenes | Own | yes |
| 39 | `models:stt.groqPrompt.label` | Extra prompt (optional) | Zusätzlicher Prompt (optional) | Extra prompt (optional) | yes |
| 40 | `overlay:bookmarkPanel.addNote` | Add note... | Notiz hinzufügen... | Add note... | yes |
| 41 | `overlay:dock.dropNote` | Drop on a highlighted area to rearrange. | Auf einem hervorgehobenen Bereich ablegen, um neu anzuordnen. | Drop on a highlighted area to rearrange. | yes |
| 42 | `overlay:dock.resizeBetween` | Resize {{a}} and {{b}} | Größe von {{a}} und {{b}} ändern | Resize {{a}} and {{b}} | yes |
| 43 | `overlay:header.more` | More view options | Weitere Ansichtsoptionen | More view options | yes |
| 44 | `overlay:panels.devlog` | Dev Log | Dev-Protokoll | Dev log | yes |
| 45 | `overlay:selectionBar.help.clear` | Un-picks every line and closes this bar. | Hebt die Auswahl jeder Zeile auf und schließt diese Leiste. | Deselects every line and closes this bar. | yes |
| 46 | `overlay:statusBar.unmute` | Unmute {{who}} | Stummschaltung aufheben: {{who}} | Unmute: {{who}} | yes |
| 47 | `settings-ai:actions.descriptions.FollowUp` | Suggests questions you could ask the other participants | Schlägt Fragen vor, die Sie den anderen Teilnehmern stellen könnten | Suggests questions you could ask the other participants | yes |
| 48 | `settings-ai:actions.sources.transcript.label` | Transcript | Transkript | Transcript | yes |
| 49 | `settings-ai:style.format.options.bullets` | Bullet Points | Aufzählungspunkte | Bullet points | yes |
| 50 | `settings-cli:ago.days` | {{count}} d ago | vor {{count}} T | {{count}} d ago | yes |
| 51 | `settings-cli:login.openFailed` | Couldn't open a terminal: {{message}} | Ein Terminal konnte nicht geöffnet werden: {{message}} | A terminal could not be opened: {{message}} | yes |
| 52 | `settings-cli:result.loginUnavailable` | Login state unavailable | Anmeldestatus nicht verfügbar | Login status unavailable | yes |
| 53 | `settings-context:advanced.url.label` | Ollama URL | Ollama-URL | Ollama URL | yes |
| 54 | `settings-context:index.build.help` | Reads your documents again and updates the search index. Needed after you change the embedding model, chunk size or overlap. | Liest Ihre Dokumente erneut und aktualisiert den Suchindex. Nötig, nachdem Sie Embedding-Modell, Abschnittsgröße oder Überlappung geändert haben. | Rereads your documents and updates the search index. Needed after you change the embedding model, chunk size or overlap. | yes |
| 55 | `settings-llm:apiKey.default` | Empty | Leer | Empty | yes |
| 56 | `settings-llm:openrouter.activeFilters.free` | free | kostenlos | free | yes |
| 57 | `settings-llm:openrouter.recent.remove` | Remove {{name}} from recently used | {{name}} aus „Zuletzt verwendet“ entfernen | Remove {{name}} from "Recently used" | yes |
| 58 | `settings-sources:claude.label` | Servers in Claude Code | Server in Claude Code | Servers in Claude Code | yes |
| 59 | `settings-sources:form.pair.removeHelp` | Remove this row. | Entfernt diese Zeile. | Removes this row. | yes |
| 60 | `settings-sources:notes.empty` | No folders yet. Add your Obsidian vault or any folder of .md files. | Noch keine Ordner. Fügen Sie Ihren Obsidian-Vault oder einen beliebigen Ordner mit .md-Dateien hinzu. | No folders yet. Add your Obsidian vault or any folder with .md files. | yes |
| 61 | `settings-sources:tools.title` | Tools (MCP) | Werkzeuge (MCP) | Tools (MCP) | yes |
| 62 | `settings-stt:deepgram.endpointing.default` | On, 300 ms | Ein, 300 ms | On, 300 ms | yes |
| 63 | `settings-stt:deepgram.profanity.default` | Off | Aus | Off | yes |
| 64 | `settings-stt:groq.model.default` | Whisper Large v3 Turbo | Whisper Large v3 Turbo | Whisper Large v3 Turbo | yes |
| 65 | `settings-stt:mai.resourceValue` | Speech Resource | Speech-Ressource | Speech resource | yes |
| 66 | `settings-stt:region.descriptionAzure` | Azure region for your Speech Services resource (e.g., eastus, westeurope, southeastasia) | Azure-Region für Ihre Speech-Services-Ressource (z. B. eastus, westeurope, southeastasia) | Azure region for your Speech Services resource (e.g. eastus, westeurope, southeastasia) | yes |
| 67 | `settings-translation:badge.models_one` | {{count}} Model | {{count}} Modell | {{count}} model | yes |
| 68 | `settings-translation:lang.ru` | Russian | Russisch | Russian | yes |
| 69 | `settings:about.diagnostics.copy.help` | Copies the last 400 lines of the log to the clipboard, ready to paste into a bug report. API keys are already removed. | Kopiert die letzten 400 Zeilen des Protokolls in die Zwischenablage, bereit zum Einfügen in einen Fehlerbericht. API-Schlüssel sind bereits entfernt. | Copies the last 400 lines of the log to the clipboard, ready to paste into a bug report. API keys are already removed. | yes |
| 70 | `settings:about.updates.retryHelp` | Tries the download again. | Versucht den Download noch einmal. | Tries the download again. | yes |
| 71 | `settings:general.aiTitles.description` | Name each meeting from what is said. A title you typed is never changed. | Jedes Meeting nach dem Gesagten benennen. Ein von Ihnen eingegebener Titel wird nie geändert. | Name each meeting after what was said. A title you typed yourself is never changed. | yes |
| 72 | `settings:general.theme.light` | Light | Hell | Light | yes |
| 73 | `settings:hotkeys.other.statsHelp` | Shows who has spoken how much so far. | Zeigt, wer bisher wie viel gesprochen hat. | Shows who has spoken how much so far. | yes |
| 74 | `settings:liveNotes.languages.pt` | Portuguese | Portugiesisch | Portuguese | yes |
| 75 | `settings:nav.tabs.meeting_audio` | Audio & Devices | Audio und Geräte | Audio and devices | yes |
| 76 | `settings:noise.presets.cafe.description` | Variable noise, balanced sensitivity, music and conversations nearby | Wechselndes Geräusch, ausgewogene Empfindlichkeit, Musik und Gespräche in der Nähe | Changing noise, balanced sensitivity, music and conversations nearby | yes |
| 77 | `settings:scenarios.custom.description` | Custom scenario | Benutzerdefiniertes Szenario | Custom scenario | yes |
| 78 | `settings:stealth.names.assist` | Assist | Helfen | Assist | yes |
| 79 | `stats:kinds.barsLabel` | Meetings by kind | Meetings nach Art | Meetings by kind | yes |
| 80 | `stats:rail.notFiledHelp` | Meetings that are not in any workspace yet, so you can move them into one. | Meetings, die noch in keinem Arbeitsbereich sind, damit Sie sie in einen verschieben können. | Meetings that are not yet in any workspace, so you can move them into one. | yes |
| 81 | `stats:when.hourLabel` | {{hour}}:00 | {{hour}}:00 | {{hour}}:00 | yes |
| 82 | `talkingPoints:editor.sortButton` | Sort notes: {{sort}} | Notizen sortieren: {{sort}} | Sort notes: {{sort}} | yes |
| 83 | `talkingPoints:pane.body` | Note body | Notiztext | Note text | yes |
| 84 | `talkingPoints:section.duplicate` | Duplicate | Duplizieren | Duplicate | yes |
| 85 | `talkingPoints:textStyle.highlight.name` | Highlight | Hervorhebung | Highlight | yes |
| 86 | `vocabulary:keytermsRow.editHelp` | Opens Settings, Vocabulary, where the list lives. | Öffnet Einstellungen, Vokabular, wo die Liste liegt. | Opens Settings, Vocabulary, where the list lives. | yes |
| 87 | `vocabulary:preview.confirm_other` | Add {{count}} terms | {{count}} Begriffe hinzufügen | Add {{count}} terms | yes |
| 88 | `vocabulary:usedNow.aiDetailLoading` | A short spelling reference, about 800 characters. | Eine kurze Schreibweisen-Referenz, etwa 800 Zeichen. | A short spelling reference, about 800 characters. | yes |
| 89 | `wizard:llm.agent.isYourProvider` | {{name}} is your AI provider | {{name}} ist Ihr KI-Anbieter | {{name}} is your AI provider | yes |
| 90 | `wizard:llm.recommended` | Recommended | Empfohlen | Recommended | yes |
| 91 | `wizard:stt.local.model.small.detail` | English, 100 MB, lighter | Englisch, 100 MB, leichter | English, 100 MB, lighter | yes |
| 92 | `wizard:welcome.audioSummary` | {{microphones}}, {{speakers}} | {{microphones}}, {{speakers}} | {{microphones}}, {{speakers}} | yes |
| 93 | `workspace:allWorkspaces.sortMeetings` | Most meetings | Meiste Meetings | Most meetings | yes |
| 94 | `workspace:dbProblem.failed` | That didn't work: {{text}} | Das hat nicht funktioniert: {{text}} | That did not work: {{text}} | yes |
| 95 | `workspace:deleteWorkspace.memoryNone` | It has no saved memory. | Es hat kein gespeichertes Gedächtnis. | It has no saved memory. | yes |
| 96 | `workspace:footer.group` | Knowledge base | Wissensdatenbank | Knowledge base | yes |
| 97 | `workspace:instructions.edit` | Edit instructions | Anweisungen bearbeiten | Edit instructions | yes |
| 98 | `workspace:meetings.allMeetings` | All meetings | Alle Meetings | All meetings | yes |
| 99 | `workspace:openFile.revealFailed` | Couldn't open the folder: {{error}} | Der Ordner konnte nicht geöffnet werden: {{error}} | The folder could not be opened: {{error}} | yes |
| 100 | `workspace:status.toolRemoved` | A tool that was removed | Ein entferntes Werkzeug | A removed tool | yes |

## Notes for a native reviewer

- Label words stay uninflected: Ich, Andere, Raum (termbase decision).
- Space (key name) and Rücktaste: kept per the do-not-translate list for key names; check Space against Leertaste.
- meetingTranscript:row.restoreTarget_one reads "diese {{count}} Zeile" because the plural key must carry the count placeholder; the check script requires it. Reads slightly odd for 1.
- app:databaseDamage.copies_one reads "{{count}} Kopie" for the same reason.
- Engine is kept as a loanword (termbase). Tokens, Chunks (Abschnitte), Embedding-Modell stay technical.
- Rückblick is the German for the Recap action and the per-workspace recap text.

## Delta (3.4.0, round 2)

Delta translation of the 5405-key catalog: 282 key entries added (including plural forms) and 22 existing values reworded, all German catalogs now at 100%. The reworded keys (em dashes removed, "Settings > LLM Providers", "STT Providers tab") were re-checked and updated. Settings paths in running text now read Einstellungen > LLM-Anbieter, Einstellungen > STT-Anbieter and Einstellungen > Allgemein, matching the nav labels. The built-in scenario names and hotkey names in app.json are identical to settings.json.

Spot check: 20 of the new strings, back-translated from the German alone, without looking at the English. 20 of 20 kept (100%).

| # | Key | German | Back-translation | Kept |
|---|-----|--------|------------------|------|
| 1 | `app:actionItems.found_other` | {{count}} Aufgaben gefunden | {{count}} tasks found | yes |
| 2 | `app:detected.tooLateToUndo` | Zu spät zum Rückgängigmachen. Sie können das Meeting stattdessen beenden. | Too late to undo. You can end the meeting instead. | yes |
| 3 | `app:shortcuts.captureKeyTaken` | {{key}} wird von einer anderen App verwendet, daher ist „Bildschirm in Fragen aufnehmen“ aus. Wählen Sie unter Einstellungen > Allgemein eine andere Taste. | {{key}} is used by another app, so "Capture screen into Ask" is off. Choose another key under Settings > General. | yes |
| 4 | `app:updater.endMeetingBody` | Ihr Meeting wird gespeichert, danach startet NexQ mit der neuen Version neu. | Your meeting is saved, then NexQ restarts with the new version. | yes |
| 5 | `app:selection.tooManyLines` | Sie können höchstens {{max}} Transkriptzeilen auf einmal auswählen. Heben Sie einige Auswahlen auf, um weitere hinzuzufügen. | You can select at most {{max}} transcript lines at once. Deselect some to add more. | yes |
| 6 | `app:usage.costEstimateApi` | ≈ {{cost}} geschätzt, über Ihr API-Konto abgerechnet | ≈ {{cost}} estimated, billed through your API account | yes |
| 7 | `app:capture.webSpeechStopped` | Transkription beendet für „{{side}}“: Web Speech kann die Sprache nicht erkennen. {{advice}} | Transcription stopped for "{{side}}": Web Speech cannot detect the language. {{advice}} | yes |
| 8 | `app:scope.chip.sinceLastSame` | Seit der letzten gleichen | Since the last same one | yes |
| 9 | `app:postMeetingNotice.both.live` | Automatische Zusammenfassung und KI-Titel laufen jetzt während und nach jedem Meeting mit {{provider}}. | Automatic summary and AI titles now run during and after each meeting with {{provider}}. | yes |
| 10 | `app:pills.limit.knowledgeSearch` | Bei diesem Anbieter durchsucht NexQ die Ordner und sendet die am besten passenden Textstellen mit Ihrer Frage. | With this provider NexQ searches the folders and sends the best-fitting passages along with your question. | yes |
| 11 | `audio:sttHint.parakeetV3` | Parakeet TDT 0.6B v3 transkribiert nur 25 europäische Sprachen. Wählen Sie für diese Sprache ein mehrsprachiges Whisper-Modell, Deepgram Nova-3 oder Azure Speech. | Parakeet TDT 0.6B v3 transcribes only 25 European languages. For this language choose a multilingual Whisper model, Deepgram Nova-3 or Azure Speech. | yes |
| 12 | `chat:store.settingNotSaved` | Eine Einstellung wurde nicht gespeichert, daher wurde die Frage nicht gesendet. Prüfen Sie sie und fragen Sie erneut. | A setting was not saved, so the question was not sent. Check it and ask again. | yes |
| 13 | `common:retention.willDeleteMeetings` | Wird gelöscht: {{meetings}} mit Transkripten und Aufnahmen ({{size}}). Aufnahmen werden in den {{trash}} verschoben. | Will be deleted: {{meetings}} with transcripts and recordings ({{size}}). Recordings are moved to the {{trash}}. | yes |
| 14 | `common:hues.clay` | Lehm | Clay (loam) | yes |
| 15 | `liveNotes:store.mayStillRun` | Die Notizen laufen möglicherweise noch. Versuchen Sie, sie erneut auszuschalten. | The notes may still be running. Try turning them off again. | yes |
| 16 | `meetingTranscript:compare.header_other` | {{number}} Wörter weichen ab ({{percent}}) | {{number}} words differ ({{percent}}) | yes |
| 17 | `models:manager.toast.addedFilesOnly` | „{{name}}“ hinzugefügt (Nur Dateien). Es liest Aufnahmen und kann nicht live verwendet werden. | "{{name}}" added (Files only). It reads recordings and cannot be used live. | yes |
| 18 | `overlay:dock.evenedOut` | Bereiche gleichmäßig verteilt | Panels distributed evenly | yes |
| 19 | `settings-stt:apiKey.messages.keptCreds` | Verbindung fehlgeschlagen: Die vorhandenen Zugangsdaten wurden behalten | Connection failed: the existing credentials were kept | yes |
| 20 | `wizard:ready.shortcutList.followUp` | Modus „Nachfragen“ | Mode "Follow-up" | yes |

Notes for a native reviewer (delta):

- `app:scope.chip.sinceLastSame` ("Seit der letzten gleichen") is a short chip text that leaves out the noun (Aktion); a native speaker may prefer a different short form.
- Usage strings follow the existing calllog wording ("{{tokens}} ein" / "aus", "im Cache"), which reads terse.
- `common:retention.willGo` and the willDelete strings use "Wird ...: {{count text}}" so singular and plural counts both read correctly; the "done" line joins the run parts with commas.
- Colour names for workspace hues: Clay = Lehm, Stone = Steingrau, Moss = Moosgrün.


## Full model review (3.4.0)

Date: 2026-12-04. This is a model review, not a native review: no native speaker was involved. Every key of the German catalogs (6516 keys, 31 catalogs) was read against its English text by an Opus-class reviewer, in six slices of about 1,100 keys each, with the termbase (style, terms, Settings tab labels) next to it. The reviewers checked meaning, termbase and label use, register, plurals, placeholders, untranslated text, punctuation, and the length of tight labels. A reviewer could only change a string that was wrong, unnatural or against the termbase; shared wording and termbase disagreements were collected as doubts and decided centrally.

Result of the review slices: 6516 keys reviewed, 272 keys changed (4.2%). By category: meaning 24, term 38, plural 1, grammar 52, register 3, punctuation 24, length 1, wording 129.

Central consistency pass (a script over the whole language, then a hand check):
- No-break space between a number or placeholder and its unit (s, ms, min, h, %, KB, MB, GB): 127 strings.
- `Indexierung/indexiert` unified to the majority and termbase wording `Indizierung/indiziert` (workspace.json, 14 strings).
- `workspace:dialog.noPreset` now says Voreinstellung (termbase); `settings:nav.wizard` fixed to the accusative (Einrichtungsassistenten ausführen).
- Manual corrections after applying: `meetingTranscript:row.restoreTarget_one` and `overlay:contextScope.agentNote` were adjusted by hand because the checker needs `{{count}}` in every plural form and a single `{{agent}}`.

Automatic checks after the changes: `node scripts/i18n-check.mjs --strict-literals` reports 0 errors and 100% of the English keys; the Settings tab labels named in running text were checked against `settings:nav.tabs` for every language (no wrong label left; the remaining hits are the same words used as ordinary nouns).

### Ten before and after examples

| # | Key | Category | English | Before | After |
|---|-----|----------|---------|--------|-------|
| 1 | `chat:start.cameUp` | meaning | What came up in "{{title}}" that I haven't followed up? | Was kam in „{{title}}“ zur Sprache, ohne dass ich nachgehakt habe? | Welche Punkte aus „{{title}}“ habe ich noch nicht weiterverfolgt? |
| 2 | `audio:speakers.statusOutOfReach` | term | {{side}}: this engine listens outside NexQ, so voices can't be told apart. Pick another engine for {{side}}. | {{side}}: Diese Engine hört außerhalb von NexQ zu, daher lassen sich Stimmen nicht unterscheiden. Wählen Sie für {{side}} eine andere Engine. | {{side}}: Diese Engine hört außerhalb von NexQ zu, daher lassen sich Stimmen nicht unterscheiden. Wählen Sie für „{{side}}“ eine andere Engine. |
| 3 | `workspace:deleteAll.partial_one` | plural | Deleted {{deleted}} of {{count}} meeting. {{failed}} could not be deleted. | {{deleted}} von {{count}} Meeting gelöscht. {{failed}} konnten nicht gelöscht werden. | {{deleted}} von {{count}} Meeting gelöscht. {{failed}} konnte nicht gelöscht werden. |
| 4 | `chat:help.ask` | grammar | Sends your question. The answer is written from the meetings, documents and notes in this workspace. Shift and Enter adds a line instead. | Sendet Ihre Frage. Die Antwort wird aus den Meetings, Dokumenten und Notizen in diesem Arbeitsbereich geschrieben. Shift und Enter fügt stattdessen eine Zeile hinzu. | Sendet Ihre Frage. Die Antwort wird aus den Meetings, Dokumenten und Notizen in diesem Arbeitsbereich geschrieben. Shift und Enter fügen stattdessen eine Zeile hinzu. |
| 5 | `chatContext:help.useAll` | wording | Puts every meeting you left out back into this chat. | Setzt jedes ausgeschlossene Meeting wieder in diesen Chat. | Nimmt alle ausgeschlossenen Meetings wieder in diesen Chat auf. |
| 6 | `audio:speakers.howHelp` | punctuation | Best available lets the speech engine do it when it can (Deepgram Nova) and uses this PC otherwise. Only on this PC never asks an online service. | Beste verfügbare Option lässt die Spracherkennung das übernehmen, wenn sie es kann (Deepgram Nova), und nutzt sonst diesen PC. Nur auf diesem PC fragt nie einen Online... | „Beste verfügbare Option“ lässt die Spracherkennung das übernehmen, wenn sie es kann (Deepgram Nova), und nutzt sonst diesen PC. „Nur auf diesem PC“ fragt nie einen On... |
| 7 | `chat:start.summarize` | register | Summarize "{{title}}" in five lines. | Fasse „{{title}}“ in fünf Zeilen zusammen. | „{{title}}“ in fünf Zeilen zusammenfassen. |
| 8 | `talkingPoints:store.couldNotSave` | length | Could not save | Konnte nicht gespeichert werden | Speichern nicht möglich |
| 9 | `settings-sources:guide.tools.slow.title` | meaning | It can add a few seconds | Es kann einige Sekunden dauern | Das kann einige Sekunden länger dauern |
| 10 | `chat:store.meetingLeaveOutFailed` | term | Couldn't leave out that meeting: {{error}} | Dieses Meeting konnte nicht ausgeklammert werden: {{error}} | Dieses Meeting konnte nicht ausgeschlossen werden: {{error}} |

### What a native speaker should look at first

- Secrets are 'Geheimnis/Geheimnisse' across backend.json (index.skipSecret, skipSecretFolder) and settings-sources.json, but 'geheimer Wert' in backend sources.formSecretsReset/mergeSecretFailed/secretSaveFailed. 'Geheimnis' reads like a personal secret. Suggest one term everywhere: 'geheime Werte' for server secrets and 'vert...
- Buttons are referred to as both 'Klicken Sie (erneut) auf „Beenden“' (app.transcriptLinesUnsaved_*) and 'Drücken Sie (erneut) auf „Beenden“' / 'Drücken Sie „Weitermachen“' (app:meeting.drainFailed, meeting.closeFailed, backend live.limitReached, live.manualMode). Pick one pattern catalog-wide; 'Klicken Sie auf' is the Microso...
- 'call' is 'Anruf' in backend audio.* (lostOutput, themNoteNoCall) but 'Gespräch' in audio listen.* and 'Meeting-App' for call app. Consider one word (Gespräch or Anruf) across catalogs.
- `backend:stt.win*`: I changed the Windows Settings paths to Zeit und Sprache, Datenschutz und Sicherheit, Spracherkennung and Online-Spracherkennung from memory of German Windows 11. A native should confirm the exact current page names (especially whether Time & Language > Speech is Spracherkennung).
- `calllog:panel.clearAll`: Alle leeren (also calllog:help.clearAll and settings-llm clear) reads as 'empty all of them'. Suggest Alles leeren or Protokoll leeren everywhere. Shared phrase, so not changed.
- `calllog:usage.in`: Token counts '{{tokens}} ein' / '{{tokens}} aus' (calllog usage.*, chat turn.tokensIn/Out, models promptIn) read like On/Off. Suggest '{{tokens}} Eingabe' / '{{tokens}} Ausgabe' across all catalogs. Shared pattern, not changed.
- Token in/out chips use 'ein'/'aus' (models usage.promptIn, tokensIn, tokensOut, promptOut and calllog.json in/out, chat.json tokensIn/Out). 'ein 1.234' reads as article 'a', and ein/aus reads as on/off. Suggest 'Eingabe'/'Ausgabe' (e.g. '{{tokens}} Eingabe', 'Ausgabe {{tokens}}') across all catalogs.
- 'Ask about ...' is rendered 'Zu diesem Meeting fragen' (meeting ask.placeholder/label, overlay selectionBar.placeholder/inputLabel, chat.json:128). 'zu etwas fragen' is unidiomatic. Suggest 'Fragen zu diesem Meeting stellen…', 'Frage zu diesen Zeilen stellen' everywhere.
- 'That did not work' / 'It did not work' = 'Das hat nicht geklappt' (launcher import.job.failed, liveBrief/liveNotes error.title, meeting notes.failed). 'geklappt' is colloquial for formal UI. Suggest 'Das hat nicht funktioniert' everywhere.
- UI labels named in running text are mostly unquoted, so verb-phrase labels read as verbs: settings-ai:context.ragChunks.help "unter Standardwerte überschreiben ändern", settings-context:presets.note "Am schnellsten nutzt", settings-stt:apiKey.help "Speichern und testen prüft ihn", settings-translation:provider.local.help "ver...
- `EN:settings-sources:intro`: EN: intro, guide.notes.slow.body and folder.switchHelp speak of the "Notes pill", but the meeting pill is labelled Knowledge (settings-sources pills.knowledge, app.json:387). de follows EN (Schaltfläche Notizen) and will need updating once EN is fixed.
- `EN:settings-context:meetingNote.body`: EN: says the rolling context window is "configured in General settings", but settings.json:356 says the context window moved to the AI Actions tab. de left as is; once fixed, de should name the tab label (KI-Aktionen).
- `settings:nav.wizard`: Real UI label „Einrichtungsassistent ausführen“ is grammatically wrong: Assistent is a weak noun, accusative is „Einrichtungsassistenten ausführen“ (nav.wizardAria already has it right). Not changed because it is a termbase label; please fix centrally.
- Option and label names inside running text are mostly unquoted (detection.apps.description „Fragen zeigt die Meldung. Automatisch starten beginnt…“, wizard stt.online.needsKey „die Option Auf diesem PC oben“, audio.testPrompt „Drücken Sie Audio testen“, stealth.shortcut.help „die Bei Bildschirmfreigabe ausblenden … einschalte...
