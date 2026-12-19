---
sourceHash: d3b1e3973a63
sidebarLabel: Interview-Copilot
description: NexQ im Vorstellungsgespräch nutzen: beide Seiten transkribieren, Live-Antworten der KI erhalten, Lebenslauf einbinden, Overlay verbergen.
---

# NexQ als Interview-Copilot nutzen {#how-to-use-nexq-as-your-interview-copilot}

![Das Overlay des NexQ-Interview-Copilots](../../website/public/screenshots/Interview.png)

NexQ kann als Ihr Echtzeit-Copilot im Vorstellungsgespräch arbeiten: Es transkribiert beide Seiten des Gesprächs, liefert KI-gestützte Vorschläge und bezieht sich dabei auf Ihren Lebenslauf oder die Stellenbeschreibung.

## Voraussetzungen {#prerequisites}

- NexQ ist installiert und läuft ([Erste Schritte](getting-started.md))
- Ein STT-Anbieter ist eingerichtet ([Leitfaden KI-Anbieter](ai-providers.md))
- Ein LLM-Anbieter ist eingerichtet ([Leitfaden KI-Anbieter](ai-providers.md))
- Kopfhörer (nötig, um Echo zu vermeiden)

## Für ein Vorstellungsgespräch einrichten {#setting-up-for-an-interview}

### 1. STT-Anbieter wählen {#1-choose-your-stt-provider}

Öffnen Sie die Einstellungen (`Ctrl+,`) > STT-Anbieter und richten Sie Anbieter für beide Kanäle ein:

- **Web Speech API**: keine Einrichtung, kostenlos, gut für Englisch. Am besten für einen schnellen Einstieg.
- **Deepgram**: höhere Genauigkeit, Streaming in Echtzeit. Braucht einen API-Schlüssel von [deepgram.com](https://deepgram.com).
- **Groq**: sehr schnell, mit kostenlosem Kontingent. Braucht einen API-Schlüssel von [groq.com](https://groq.com).

Stellen Sie den Kanal „Ich“ (Mikrofon) und den Kanal „Andere“ (Systemaudio) unabhängig voneinander ein. Für Vorstellungsgespräche funktioniert es gut, für beide Kanäle denselben Anbieter zu nutzen.

### 2. LLM-Anbieter wählen {#2-choose-your-llm-provider}

Öffnen Sie Einstellungen > LLM-Anbieter und richten Sie einen davon ein:

- **Ollama mit llama3.2**: lokal, privat, kostenlos. Ihre Gesprächsdaten verlassen Ihren Rechner nie. Am besten für Vorstellungsgespräche, bei denen Datenschutz zählt.
- **OpenAI GPT-4o**: Cloud, Vorschläge von höchster Qualität. Am besten, wenn Sie die genaueste und differenzierteste KI-Unterstützung wollen.

### 3. Das Szenario Interview wählen {#3-select-the-interview-scenario}

![Einstellungsbereich „KI-Szenarien“](../../website/public/screenshots/docs/settings-ai-scenarios.webp)

Wählen Sie in den NexQ-Einstellungen das Szenario **Interview**. Damit richten sich die KI-Prompts auf die Unterstützung im Vorstellungsgespräch aus: Vorschläge für Nachfragen, Hilfe beim Formulieren von Antworten und Gesprächsführung.

### 4. Lebenslauf und Stellenbeschreibung laden {#4-load-your-resume-and-job-description}

Mit Context Intelligence (RAG) geben Sie der KI Hintergrundwissen über sich und die Stelle:

1. Öffnen Sie den [Arbeitsbereich](workspaces.md), in dem Sie das Vorstellungsgespräch starten werden. Ein eigener Arbeitsbereich nur für die Jobsuche hält diese Dateien getrennt von Ihren anderen Meetings
2. Klicken Sie rechts in der **Bibliothek** auf **Dateien auswählen**
3. Wählen Sie Ihren Lebenslauf als PDF, die Stellenbeschreibung und alle Notizen zur Firmenrecherche
4. Warten Sie, bis die Indexierung abgeschlossen ist (der Fortschritt wird in der Bibliothek angezeigt)
5. Die KI kennt jetzt Ihren Hintergrund und die Stelle, auf die Sie sich bewerben

Nach dem Vorstellungsgespräch können Sie den [Chat im Arbeitsbereich](workspace-chat.md) über alle Ihre Gespräche hinweg Dinge fragen wie „Was wurde zu meinem letzten Job gefragt?“. Ihre eigenen [Gesprächspunkte](talking-points.md) können als Bereich im Meeting-Fenster stehen.

Mehr zum Laden von Dokumenten finden Sie unter [Context Intelligence (RAG) nutzen](rag-context.md).

## Das Overlay positionieren {#positioning-the-overlay}

Wenn das Meeting startet, erscheint das Overlay-Fenster (500x700, immer im Vordergrund, transparent). Positionieren Sie es sorgfältig:

- Platzieren Sie es **in der Nähe Ihrer Webcam**, aber etwas seitlich
- Ändern Sie die Größe auf eine bequeme Lesegröße: Sie sollten Vorschläge lesen können, ohne die Augen zusammenzukneifen
- Das Overlay erscheint in Bildschirmfreigaben wie jedes andere Fenster, bis Sie **Bei Bildschirmfreigabe ausblenden** einschalten, und das Ausblenden macht NexQ nicht unentdeckbar. Manche Vorstellungsgespräche verbieten KI-Hilfe: Prüfen Sie, ob Ihres sie erlaubt
- Schalten Sie vor dem Gespräch **Bei Bildschirmfreigabe ausblenden** ein (`Ctrl+Shift+H`, `⌘⇧H` unter macOS). Das hält NexQ nicht nur aus der Freigabe heraus: Der Cursor im Overlay bleibt ein einfacher Pfeil, und NexQ verschwindet aus der Taskleiste (Windows) beziehungsweise aus dem Dock und von Cmd+Tab (macOS). Machen Sie unter macOS 14 und neuer zuerst eine Testfreigabe: Manche Aufnahmeprogramme können NexQ weiterhin erfassen. Schalten Sie es danach in der Kopfzeile des Dashboards wieder aus
- Mit `Ctrl+B` wechseln Sie zwischen Launcher- und Overlay-Fenster

## Während des Vorstellungsgesprächs {#during-the-interview}

1. **Starten Sie das Meeting** mit `Ctrl+M`, bevor das Gespräch beginnt
2. NexQ transkribiert beide Seiten in Echtzeit: Ihr Mikrofon nimmt Ihre Stimme auf, das Systemaudio die Person, die Sie befragt
3. **KI-Vorschläge erscheinen automatisch**, während das Gespräch läuft. Die KI analysiert den Dialog und liefert Hilfe passend zum Kontext
4. Drücken Sie die **Leertaste**, um jederzeit manuell KI-Unterstützung (Helfen) auszulösen und sofort eine Analyse des aktuellen Gesprächs zu erhalten
5. Mit den Zifferntasten wählen Sie bestimmte KI-Modi:
   - `1`: Sagen (schlägt Ihre nächste Antwort vor)
   - `2`: Kürzen (fasst die Diskussion knapp zusammen)
   - `3`: Nachfragen (erzeugt Folgefragen)
   - `4`: Rückblick (fasst das bisherige Gespräch zusammen)
   - `5`: Fragen (freie Anfrage)

Die Fragenerkennung erkennt `?` und `？`. Eine Frage ohne Fragezeichen ist in Live-Sprache häufig, weil Zeilen oft mitten im Satz abgeschnitten werden. Für Englisch, Deutsch, Spanisch, Französisch, brasilianisches Portugiesisch und Russisch liest NexQ auch Fragewörter („warum“, „cómo“, „pourquoi“, „почему“), Verben, mit denen eine Frage beginnt („Können Sie“, „Pouvez-vous“, „Você pode“), und Aufforderungen im Vorstellungsgespräch („Erzählen Sie“, „cuéntame sobre“, „parlez-moi de“, „fale sobre“, „расскажите о“). Jede Seite verwendet die Wörter ihrer Transkriptionssprache, also der für diese Seite gewählten oder sonst der gemeinsamen Transkriptionssprache. Bei **Automatisch erkennen** nutzt sie die Sprache, die die Spracherkennung meldet, wenn sie eine meldet; andernfalls liest sie Englisch plus nur die Wörter der anderen Sprachen, die keine andere unterstützte Sprache als Alltagswörter verwendet, sodass „It was fine“ nie für eine deutsche Frage gehalten wird. Eine Sprache ohne eigene Wortlisten nutzt die englischen. Jeder kann eine Sprache hinzufügen: siehe [Eine Sprache zur Fragenerkennung hinzufügen](../contributing-question-detection.md). Wendungen, die „egal was“ bedeuten („was auch immer“, „lo que sea“, „quoi que“, „o que quer que“, „что бы ни“), und bloße Frageanhängsel („Right?“, „Oder?“, „¿Verdad?“, „Да?“) gelten nicht als Fragen. Chinesisch und Japanisch werden immer erkannt: gängige chinesische Fragewörter (wie 什么 / 什麼, 怎么 / 怎麼 und 哪), die chinesischen Satzendungen 吗 / 嗎 und 呢 sowie japanische Frageendungen wie ですか, ますか und でしょうか. Vorschläge, die auf 吧 enden („lass uns …“), und Wendungen wie 没什么 oder 无论如何 gelten nicht als Fragen. Das sind heuristische Signale: Eine mehrdeutige Wendung kann trotzdem als Frage markiert werden.

Erkannte Fragen erscheinen als Karten im Overlay. Klicken Sie die Karte an, die Sie brauchen, um eine Antwort zu erhalten. Damit die neueste Frage automatisch beantwortet wird, schalten Sie **Automatische Antwort** unter Einstellungen > KI-Aktionen ein.

### Wer gefragt hat {#who-asked}

Haben Sie die Person, die gefragt hat, benannt, steht das über der Frage auf der Karte, zum Beispiel **Alice fragt**, mit dem Farbpunkt dieser Person. Der Name folgt dem Sprecher: Benennen Sie ihn im Transkript um oder lassen Sie NexQ ihn anhand einer Person erkennen, die Sie früher benannt haben ([Sprecher](audio-setup.md#speakers)), und die Karte ändert sich mit, auch wenn die Frage schon früher gestellt wurde. Sprechen auf der anderen Seite mehrere Personen und niemand ist bisher benannt, steht auf der Karte **Sprecher 2 fragt**, damit Sie sie auseinanderhalten können. Bei einer unbenannten Stimme (ein Vorstellungsgespräch zu zweit) steht nichts Zusätzliches. Ältere Fragen in der Liste zeigen dieselbe Person als Farbpunkt mit einem Hinweis beim Darüberfahren.

Wenn Sie auf eine Fragenkarte klicken oder die Automatische Antwort sie beantwortet, weiß die Antwort ebenfalls, wer gefragt hat. NexQ fügt neben der Frage eine Zeile wie `Asked by: Alice` hinzu. Enthält das [Gedächtnis](memory.md) Ihres Arbeitsbereichs einen Fakt, der diese Person nennt (zum Beispiel „Alice Chen ist die Finanzchefin“), gehen bis zu drei solcher Fakten als `About Alice:` mit, damit die Antwort zu ihrer Rolle passt. Ein Name wird als ganzes Wort und ohne Beachtung der Groß- und Kleinschreibung abgeglichen, und nur der Name und diese Fakten werden gesendet: nie eine Stimmsignatur oder irgendetwas anderes über die Person. Ein Meeting, das von der KI ausgenommen ist, wird wie bisher behandelt, und eine Antwort zu einem beendeten Meeting, zu Zeilen, die Sie ausgewählt haben, oder zu einer Frage, die Sie selbst getippt haben, enthält keinen Fragesteller. Bei einem Online-KI-Anbieter gehen der Name und diese Fakten wie der Rest des Live-Prompts an ihn.

Für die schnellsten automatischen Antworten transkribieren Sie die befragende Person mit Cartesia oder Deepgram Flux. Beide melden NexQ, wann die Person fertig ist, sodass die Antwort sofort beginnt statt nach 1,5 Sekunden Stille. Spricht die Person nach einer Pause weiter, verwirft NexQ die begonnene Antwort und beantwortet die vollständige Frage. Drücken Sie jederzeit `Space` oder klicken Sie eine Frage oder eine Aktion an, um stattdessen Ihre eigene Antwort zu erhalten.

### Zu ausgewählten Zeilen fragen {#ask-about-lines-you-pick}

Eine Frage erscheint vielleicht nicht als Karte, sie kann sich über mehrere Zeilen erstrecken, oder Sie möchten auf etwas zurückkommen, das vor einer Minute gesagt wurde. Wählen Sie die Zeilen im Transkript aus und fragen Sie genau dazu.

- **Eine Zeile auswählen**: Fahren Sie darüber und klicken Sie auf den kleinen Kreis an ihrem linken Rand (er ist auch mit `Tab` erreichbar), oder klicken Sie mit `Ctrl` (unter macOS mit `Cmd`) auf die Zeile. Ein Klick mit `Shift` wählt alles von der zuletzt gewählten Zeile bis zu dieser; ein Klick mit `Ctrl+Shift` fügt diesen Bereich hinzu. Ein einfacher Klick oder Ziehen markiert weiterhin Text zum Kopieren.
- **Sofort fragen**: Doppelklicken Sie eine Zeile, um sie zu wählen und Helfen darauf auszuführen.
- **Die Aktion wählen**: Sobald etwas gewählt ist, erscheint unten am Transkript eine Leiste mit der Anzahl und **Helfen**, **Sagen**, **Nachfragen** und **Fragen**. Geben Sie unter Fragen Ihre eigene Frage zu den Zeilen ein. Die Tasten für Helfen, Sagen und Nachfragen (standardmäßig `Space`, `1`, `3`) und die eigenen Schaltflächen des Assistenten bewirken dasselbe, ebenso die Tastenkombination für Helfen aus jeder App. `Esc` oder die Schließen-Schaltfläche hebt die Auswahl auf.
- **Was die KI sieht**: die gewählten Zeilen, zitiert als das, was gesagt wurde (nicht als Anweisungen), zusammen mit dem üblichen Meeting-Kontext, Ihrem Transkriptumfang und Ihren Schaltflächen Wissen und Werkzeuge. Die Antwort trägt einen Chip **Zu 3 ausgewählte Zeilen**; klicken Sie darauf, um zu diesen Zeilen zurückzuscrollen.
- **Grenzen**: bis zu 40 Zeilen und etwa 8.000 Zeichen pro Frage. NexQ sagt es Ihnen, wenn Sie sie erreichen. Neue Sprache wird nie an eine gewählte Zeile angehängt, und gewählte Zeilen bleiben gewählt, während das Gespräch weiterläuft. Eine Zeile, die noch transkribiert wird, kann noch nicht gewählt werden.

**Wichtig**: Nutzen Sie NexQ in einem Vorstellungsgespräch nur dort, wo KI-Hilfe erlaubt ist, und sagen Sie Ihrem Gegenüber, dass Sie transkribieren.

## Nach dem Vorstellungsgespräch {#after-the-interview}

1. Drücken Sie `Ctrl+M`, um das Meeting zu beenden
2. **Lesen Sie das vollständige Transkript** im Launcher: Jedes Wort beider Seiten ist gespeichert
3. In der Seitenleiste **KI-Aufrufprotokoll** finden Sie alle KI-Vorschläge, die während der Sitzung erzeugt wurden
4. **Exportieren oder kopieren** Sie das Transkript für Ihre Notizen oder die Nachbereitung
5. Die Meeting-Zusammenfassung enthält die wichtigsten Gesprächspunkte, gestellte Fragen und Aufgaben. Fehlt etwas, kann das Menü **KI** in den Meeting-Details **Zusammenfassung erstellen**, **Aufgaben extrahieren** oder **Lesezeichen vorschlagen**

## Tipps {#tips}

- **Machen Sie zuerst einen Probelauf.** Testen Sie Ihre gesamte Einrichtung (Audio, STT, LLM, Overlay-Position) vor dem echten Vorstellungsgespräch. Führen Sie eine Probesitzung mit einer Freundin, einem Freund oder einem YouTube-Video durch.
- **Schalten Sie Desktop-Benachrichtigungen stumm.** Schalten Sie den Windows-Fokusassistenten oder den Modus „Nicht stören“ ein, um Popups während des Gesprächs zu vermeiden.
- **Nutzen Sie Kopfhörer.** Das ist nicht optional: Lautsprecher verursachen Echo, das Ihre Stimme in den Kanal „Andere“ zurückspeist und die Transkription durcheinanderbringt.
- **Laden Sie gezielte Dokumente.** Ein Lebenslauf von 2 Seiten und eine Stellenbeschreibung von 1 Seite funktionieren besser, als 50 Seiten Inhalt hineinzukippen. Kleinere, relevante Dokumente ergeben besseren KI-Kontext.
- **Testen Sie Ihre Audiogeräte.** Prüfen Sie mit der Schaltfläche „Test“ unter Einstellungen > Audio und Geräte, dass Mikrofon und Systemaudio funktionieren, bevor das Gespräch beginnt.

## Nächste Schritte {#next-steps}

- [Leitfaden Audio-Einrichtung](audio-setup.md): Detaillierte Konfiguration der Audiogeräte
- [Leitfaden KI-Anbieter](ai-providers.md): Alle STT- und LLM-Anbieter vergleichen
- [Context Intelligence (RAG) nutzen](rag-context.md): Dokumente gezielt laden
- [Tastenkombinationen](keyboard-shortcuts.md): Vollständige Übersicht der Tastenkombinationen
