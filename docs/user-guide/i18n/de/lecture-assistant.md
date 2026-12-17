---
sourceHash: efd568efe33c
sidebarLabel: Vorlesungsassistent
description: NexQ als Vorlesungsassistent: Vorlesungen live transkribieren, Themen und Aufgaben erkennen, Lesezeichen setzen und mit KI-Hilfe lernen.
---

# NexQ als Vorlesungsassistent nutzen {#how-to-use-nexq-as-your-lecture-assistant}

![Das Overlay des NexQ-Vorlesungsassistenten](../../website/public/screenshots/Lecture.png)

NexQ transkribiert Vorlesungen in Echtzeit, erkennt Themen automatisch, extrahiert Aufgaben und lässt Sie wichtige Momente für die spätere Wiederholung mit Lesezeichen markieren.

## Voraussetzungen {#prerequisites}

- NexQ ist installiert und läuft ([Erste Schritte](getting-started.md))
- Ein STT-Anbieter ist eingerichtet ([Leitfaden KI-Anbieter](ai-providers.md))
- Ein LLM-Anbieter ist eingerichtet ([Leitfaden KI-Anbieter](ai-providers.md))

## Für Vorlesungen einrichten {#setting-up-for-lectures}

### 1. STT-Anbieter wählen {#1-choose-your-stt-provider}

Öffnen Sie die Einstellungen (`Ctrl+,`) > STT-Anbieter:

- **Web Speech API**: für Vorlesungen empfohlen. Sie ist kostenlos, kommt gut mit langen Sitzungen zurecht (ab 2 Stunden) und liefert eine durchgehende Echtzeit-Transkription ohne Sitzungslimits.
- **Groq**: genauer als die Web Speech API, mit kostenlosem Kontingent. Gut für kürzere Vorlesungen oder wenn es auf Präzision ankommt.
- **Deepgram**: höchste Genauigkeit beim Streaming in Echtzeit. Am besten, wenn Sie eine zuverlässige Transkription von Fachinhalten brauchen.

### 2. LLM-Anbieter wählen {#2-choose-your-llm-provider}

Öffnen Sie Einstellungen > LLM-Anbieter:

- **Ollama** (lokal, kostenlos): eignet sich gut zum Zusammenfassen von Vorlesungen und zum Erzeugen von Fragen
- **Jeder Cloud-Anbieter**: OpenAI, Anthropic, Groq oder Gemini funktionieren alle. Wählen Sie nach Vorliebe und Budget.

### 3. Das Szenario Vorlesung wählen {#3-select-the-lecture-scenario}

Wählen Sie in den NexQ-Einstellungen das Szenario **Vorlesung**. Damit richtet sich die KI auf Lerninhalte aus: Zusammenfassen, Herausarbeiten der Kernbegriffe und Unterstützung beim Lernen.

## Audio-Einrichtung für Vorlesungen {#audio-setup-for-lectures}

Die Audio-Einrichtung hängt davon ab, ob die Vorlesung vor Ort oder virtuell stattfindet.

### Vorlesungen vor Ort {#in-person-lectures}

- Starten Sie das Meeting als **Vor Ort** und wählen Sie das Mikrofon unter **Mikrofon für den Raum** (das Mikrofon Ihres Laptops oder ein externes). Siehe [Meetings vor Ort](audio-setup.md#in-person-meetings)
- Ihre Einrichtung für Online-Meetings bleibt unverändert
- Sitzen Sie nah genug, dass das Mikrofon die dozierende Person deutlich aufnimmt
- Ein externes USB-Mikrofon verbessert die Aufnahmequalität in großen Räumen deutlich

### Virtuelle Vorlesungen (Zoom, Teams, Google Meet) {#virtual-lectures-zoom-teams-google-meet}

- NexQ nimmt das Systemaudio automatisch über WASAPI-Loopback auf
- Stellen Sie den **Kanal „Andere“** auf das Audioausgabegerät ein, das Ihre Meeting-App nutzt
- Das Audio der dozierenden Person wird über das Systemaudio aufgenommen: keine zusätzliche Konfiguration nötig
- Stellen Sie den Kanal „Ich“ auf Ihr Mikrofon, wenn Sie Ihre eigenen Fragen aufnehmen möchten

Details zur Gerätekonfiguration finden Sie im [Leitfaden Audio-Einrichtung](audio-setup.md).

## Während der Vorlesung {#during-the-lecture}

### Transkription in Echtzeit {#real-time-transcription}

Starten Sie das Meeting mit `Ctrl+M`, bevor die Vorlesung beginnt. NexQ transkribiert durchgehend mit Sprecherkennzeichnung („Ich“ und „Andere“).

### Wichtige Momente mit Lesezeichen markieren {#bookmarking-key-moments}

Wenn die dozierende Person etwas Wichtiges sagt:

- Klicken Sie im Overlay auf die **Lesezeichen-Schaltfläche**, um den aktuellen Moment zu markieren
- Lesezeichen haben einen Zeitstempel und sind mit der Position im Transkript verknüpft
- Nutzen Sie Lesezeichen für wichtige Definitionen, wichtige Termine, Prüfungshinweise oder alles, worauf Sie zurückkommen möchten

### Themenerkennung {#topic-detection}

NexQ gliedert die Vorlesung im Verlauf des Gesprächs automatisch in Themen. Jeder Themenabschnitt erhält eine Bezeichnung nach dem besprochenen Inhalt, sodass Sie das Transkript später leicht durchsuchen können.

### Aufgaben extrahieren {#action-item-extraction}

NexQ hört auf Inhalte, aus denen sich Aufgaben ergeben, und extrahiert sie automatisch:

- Hausaufgaben
- Leseaufgaben
- Abgabetermine für Projekte
- Prüfungstermine und -themen
- Lernempfehlungen

### KI-Unterstützung während der Vorlesung {#ai-assistance-during-the-lecture}

- Drücken Sie die **Leertaste**, um sofort eine KI-Zusammenfassung dessen zu erhalten, was gerade besprochen wurde
- Drücken Sie **4** (Rückblick) für eine fortlaufende Zusammenfassung der gesamten Vorlesung bis jetzt
- Drücken Sie **3** (Nachfragen), um Lernfragen zum Inhalt zu erzeugen
- Drücken Sie **5** (Fragen), um der KI alles zum Inhalt der Vorlesung zu fragen

## Nach der Vorlesung {#after-the-lecture}

### Das Transkript durchsehen {#review-the-transcript}

Öffnen Sie den Launcher, um die vollständige Meeting-Aufzeichnung aufzurufen:

1. **Lesezeichen durchsehen**: springen Sie direkt zu den Stellen, die Sie als wichtig markiert haben
2. **Nach Themen navigieren**: finden Sie mit den automatisch erzeugten Themenabschnitten bestimmte Inhalte
3. **Aufgaben prüfen**: sehen Sie die extrahierte Liste der Hausaufgaben, Abgabetermine und To-dos durch

### KI zum Lernen nutzen {#use-ai-for-study}

- Wählen Sie einen Abschnitt des Transkripts aus und bitten Sie die KI, ihn **zusammenzufassen**
- Nutzen Sie **Fragen**, um sich selbst zum Stoff abzufragen
- Erzeugen Sie **Folgefragen**, um Ihr Verständnis zu vertiefen

### Notizen exportieren {#export-notes}

- Kopieren Sie das vollständige Transkript oder ausgewählte Abschnitte
- Aufgaben und Lesezeichen sind im Export enthalten
- Nutzen Sie die exportierten Notizen als Lernleitfaden

Vorgeschlagene Exportdateinamen behalten den Unicode-Text Ihres Meeting-Titels bei, auch Chinesisch, Japanisch und Koreanisch. Zeichen, die in Dateinamen ungültig sind, werden entfernt; ist das Ergebnis leer, wird `meeting` verwendet.

## Tipps {#tips}

- **Für lange Vorlesungen (ab 2 Stunden)** nutzen Sie die Web Speech API. Sie kommt mit langen Sitzungen ohne Sitzungs-Timeouts und ohne Gedanken an API-Kosten zurecht.
- **Setzen Sie großzügig Lesezeichen.** Es ist leichter, zu viele Lesezeichen durchzusehen, als etwas Wichtiges zu verpassen. Unwichtige können Sie später immer löschen.
- **Laden Sie Kursmaterial über RAG.** Laden Sie vor der Vorlesung Ihren Lehrplan, Auszüge aus dem Lehrbuch oder Notizen früherer Vorlesungen in die Bibliothek eines [Arbeitsbereichs](workspaces.md) für den Kurs. Die KI kann sich dann beim Beantworten Ihrer Fragen darauf beziehen. Nach einigen Vorlesungen kann der [Chat im Arbeitsbereich](workspace-chat.md) über alle hinweg antworten. Siehe [Context Intelligence (RAG) nutzen](rag-context.md).
- **Wiederholen Sie noch am selben Tag.** Transkripte sind am nützlichsten, wenn Sie sie durchsehen, solange der Inhalt frisch ist. Erstellen Sie mit der KI-Zusammenfassung kompakte Lernnotizen.
- **Bei Vorlesungen vor Ort** nimmt ein externes USB-Mikrofon vorn im Raum deutlich besseres Audio auf als ein Laptop-Mikrofon.

## Nächste Schritte {#next-steps}

- [Leitfaden Audio-Einrichtung](audio-setup.md): Mikrofon- und Systemaudio-Aufnahme optimieren
- [Context Intelligence (RAG) nutzen](rag-context.md): Kursmaterial als KI-Kontext laden
- [Leitfaden KI-Anbieter](ai-providers.md): Anbieter für die beste Vorlesungstranskription vergleichen
- [Tastenkombinationen](keyboard-shortcuts.md): Vollständige Übersicht der Tastenkombinationen
