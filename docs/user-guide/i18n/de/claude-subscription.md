---
sourceHash: b1e093ea69c5
sidebarLabel: Claude-Abonnement
description: Claude Pro oder Max in NexQ ohne API-Schlüssel nutzen: Claude Code installieren, anmelden, Modelle wählen, Screenshots senden und Probleme beheben.
---

# Ihr Claude-Abonnement nutzen (Beta) {#using-your-claude-subscription-beta}

NexQ kann Ihr eigenes Claude-Abonnement (Pro oder Max) als KI-Anbieter verwenden, ohne API-Schlüssel. NexQ startet dazu das offizielle Kommandozeilenwerkzeug `claude`, das auf Ihrem PC installiert ist, und spricht lokal mit ihm.

> **Beta.** Verwendet Ihre eigene Claude-Anmeldung auf diesem PC. NexQ sieht Ihre Zugangsdaten nie.

## Einrichtung {#setup}

1. **Claude Code installieren.** Folgen Sie der offiziellen Anleitung unter [code.claude.com/docs/en/setup](https://code.claude.com/docs/en/setup). Sobald es installiert ist, findet NexQ den Befehl `claude` automatisch.
2. **In Ihrem eigenen Terminal anmelden.** Öffnen Sie ein Terminal, führen Sie `claude` aus und melden Sie sich bei der Aufforderung mit Ihrem Claude-Konto an (`/login`). Das ist nur einmal nötig.
3. **Claude in NexQ wählen.** Öffnen Sie die Einstellungen (`Ctrl+,`) > LLM-Anbieter > **Abonnement (lokale CLI)** > **Claude** und klicken Sie dann auf **Verbindung prüfen**. Ein grüner Punkt zeigt den gefundenen Pfad, die Version und das Konto, mit dem Sie angemeldet sind.

Meldet NexQ, dass Sie nicht angemeldet sind, klicken Sie auf **Terminal zum Anmelden öffnen**. Das öffnet ein normales Terminalfenster, in dem `claude` läuft. Sie melden sich dort an, nicht in NexQ.

## Schnelle und gründliche Modelle {#fast-and-deep-models}

Sie wählen ein Modell und eine Aufwandsstufe für zwei Arten von Arbeit:

| Stufe | Verwendet für | Standard |
|------|----------|---------|
| **Schnell** | Live-Antworten im Meeting: Helfen, Sagen, Kürzen, Nachfragen, Fragen | Haiku · Niedrig |
| **Gründlich** | Rückblick und Arbeit an früheren Meetings: Zusammenfassungen, Aufgaben, Dieses Meeting fragen | Sonnet · Mittel |

Haiku ist am schnellsten und schont Ihre Nutzungslimits am meisten. Sonnet überlegt sorgfältiger. Für beide Stufen können Sie jedes verfügbare Modell (Haiku, Sonnet, Opus, Fable) und eine höhere Aufwandsstufe wählen, auf Kosten langsamerer Antworten und höherer Nutzung. Änderungen gelten für die nächste Sitzung; eine laufende Sitzung zeigt „Gilt für die nächste Sitzung“.

Jede Stufe hat außerdem einen Schalter **Erweitertes Denken**. Ist das Denken aus (Standard bei Schnell), antwortet Claude sofort: Die ersten Wörter kommen meist in unter einer Sekunde. Ist das Denken an (Standard bei Gründlich), überlegt es vor dem Antworten, was bei schwierigeren Anfragen hilft, aber länger dauert und mehr von Ihren Limits verbraucht.

## Wählen, was die KI betrachtet {#choosing-what-the-ai-looks-at}

Der Chip **Transkriptumfang** neben den Aktionsschaltflächen in der Meeting-Ansicht legt fest, auf welchen Teil des Transkripts sich eine Aktion bezieht: der Standard der Aktion, alles seit der letzten Antwort, seit der letzten Antwort derselben Aktion, die letzten 2, 5, 10 oder 15 Minuten (oder eine eigene Zahl) oder das ganze Meeting. Schalten Sie **Für nächste Aktionen beibehalten** ein, um Ihre Wahl zu behalten; sonst kehrt sie nach einer Aktion zum Standard zurück. Eine Claude-Sitzung enthält das ganze Meeting bereits, deshalb sendet jede Anfrage nur das Transkript, das seit der vorherigen neu ist, plus einen Hinweis auf den gewählten Umfang.

## Etwas auf dem Bildschirm erfragen {#asking-about-something-on-screen}

Wenn das, wobei Sie Hilfe brauchen, nur auf dem Bildschirm zu sehen ist (eine Aufgabe, eine Frage in einem Chat oder auf einer Folie, ein Diagramm), senden Sie ein Bild davon, statt es abzutippen:

1. Kopieren Sie einen Screenshot genau des Teils, den Sie brauchen, zum Beispiel mit `Win+Shift+S`.
2. Öffnen Sie **Fragen** in der Meeting-Ansicht.
3. Drücken Sie `Ctrl+V` im Feld „Fragen“. Das Bild erscheint als kleine Vorschau.
4. Drücken Sie die Eingabetaste.

**Oder nehmen Sie einen Bildschirmbereich mit einer Taste auf.** Drücken Sie während eines Meetings aus jeder App heraus `Ctrl+Shift+S` oder klicken Sie im Feld „Fragen“ auf die Kamera-Schaltfläche. Ihre Bildschirme frieren ein und werden abgedunkelt, mit einer Auswahl pro Monitor, sodass es auch funktioniert, wenn das Meeting auf einem zweiten Monitor läuft:

- **Ziehen** Sie auf einem beliebigen Bildschirm ein Rechteck auf. Es erscheint ohne Abdunklung mit seiner Größe in Pixeln, und beim Loslassen wird es aufgenommen.
- **Enter** nimmt den ganzen Bildschirm auf, auf dem sich Ihr Mauszeiger befindet.
- **Esc**, ein Rechtsklick oder 60 Sekunden ohne Eingabe brechen ab. Es wird nichts aufgenommen, und das Feld „Fragen“ bleibt, wie es war.
- Ein Rechteck, das kleiner als etwa 8 mal 8 Pixel ist, wird ignoriert, sodass ein versehentlicher Klick nichts aufnimmt.

NexQ holt dann das Overlay nach vorn, öffnet das Feld „Fragen“, hängt das Bild des Bereichs an und setzt den Cursor ins Feld „Fragen“; drücken Sie die Eingabetaste zum Senden. Vorher wird nichts gesendet. Die Taste ändern Sie unter Einstellungen > Hotkeys. Beendet das Meeting, schließt sich eine offene Auswahl.

- Screenshots brauchen ein Modell, das Bilder lesen kann (**Claude (Abonnement)** oder OpenCode mit einem Vision-Modell). Bei jedem anderen Modell ist die Screenshot-Schaltfläche im Feld „Fragen“ ausgegraut und sagt Ihnen, warum, und `Ctrl+Shift+S` bleibt für Ihre anderen Apps frei (die Einstellungen sagen, warum die Tastenkombination aus ist). Nutzen Sie dort stattdessen **Bildschirmtext lesen**.
- Unter Windows bleiben die eigenen Fenster von NexQ im Bild außen vor, egal ob **Bei Bildschirmfreigabe ausblenden** an ist oder nicht. Sie werden nicht ausgeblendet oder verschoben: Für den Moment, in dem die Bildschirme für die Auswahl kopiert werden, wird Windows angewiesen, sie zu überspringen, danach gilt wieder ihre übliche Einstellung. Die Auswahlfenster selbst folgen wie jedes andere NexQ-Fenster der Einstellung **Bei Bildschirmfreigabe ausblenden**. Unter macOS und Linux [hängt es vom System ab](keyboard-shortcuts.md#screenshots-and-screen-text-on-macos-and-linux), und macOS fragt vorher nach einer Berechtigung.
- Schlägt die Aufnahme fehl (zum Beispiel weil der Bildschirm gesperrt ist oder geschütztes Video zeigt), sagt das eine kurze Meldung.
- Sie können bis zu 3 Bilder anhängen (PNG, JPEG, GIF oder WebP). NexQ verkleinert große Bilder vor dem Senden, sodass auch ein Vollbild-Screenshot funktioniert. Klicken Sie auf das **x** an einer Vorschau, um sie zu entfernen.
- Bei leerem Feld ist das Bild selbst die Frage: Claude liest es und beantwortet oder löst es, statt es zu beschreiben.
- Das funktioniert mit **Claude (Abonnement)** und mit **OpenCode**, wenn dessen schnelles Modell Bilder lesen kann (ein Modell, das das nicht kann, ist in der Liste mit „nur Text“ markiert, und NexQ lehnt das Bild ab). Bei einem anderen Anbieter hängt NexQ das Bild nicht an und sagt Ihnen, welche Anbieter Bilder annehmen. Ist Claude nicht verfügbar und NexQ würde mit dem Ersatzanbieter antworten, bittet es Sie, es erneut zu versuchen oder das Bild zu entfernen, statt ohne das Bild zu antworten.
- Schlägt das Senden fehl, bleiben Ihr Text und Ihre Bilder im Feld „Fragen“, sodass Sie erneut senden können.
- Bilder werden nicht erneut gesendet, wenn NexQ die Claude-Sitzung neu starten muss; nur der Text wird es.

## So funktionieren Sitzungen {#how-sessions-work}

NexQ hält eine Claude-Sitzung offen und sendet ihr nur, was neu ist. So bleiben Antworten schnell, und Sie bezahlen nicht dafür, jedes Mal das ganze Meeting erneut zu senden.

- **Live-Meeting.** Wenn Sie ein Meeting starten, startet NexQ im Hintergrund eine Sitzung der Stufe Schnell. Sie enthält Ihren Szenario-Prompt, Ihre eigenen Anweisungen und Ihre Kontextdokumente (bis zu etwa 100.000 Tokens; darüber greift NexQ für jede Frage auf die normale Dokumentsuche zurück). Jedes Mal, wenn Sie eine KI-Aktion nutzen, sendet NexQ nur das Transkript seit Ihrer vorherigen Anfrage plus die Frage. Die Fußzeile zeigt „Sitzung bereit“, sobald sie aufgewärmt ist. Rückblick nutzt eine eigene Sitzung der Stufe Gründlich, die beim ersten Gebrauch startet. Sitzungen schließen sich, wenn das Meeting endet.
- **Früheres Meeting.** Das Öffnen eines früheren Meetings startet eine Sitzung der Stufe Gründlich, in die das Transkript (Sprecher und Zeitstempel) und, falls vorhanden, die Zusammenfassung vorgeladen sind. Kontextdokumente sind nicht enthalten. Die Sitzung schließt sich, wenn Sie das Meeting verlassen oder nach 15 Minuten Inaktivität. Beim erneuten Öffnen startet sie schnell neu.
- **Dieses Meeting fragen.** In einem früheren Meeting können Sie auf der Registerkarte **Fragen** mit dem Meeting chatten. Fragen und Antworten werden mit dem Meeting gespeichert, beim erneuten Öffnen wiederhergestellt und im KI-Protokoll aufgeführt, sodass Folgefragen ihren Kontext behalten.
- **Andere Nutzung.** Dinge, die nicht an ein Meeting gebunden sind (etwa die LLM-Übersetzung und das Testen Ihrer Wissensdatenbank), nutzen ihre eigene kleine Sitzung der Stufe Schnell, sodass sie sich nie mit einem Meeting vermischen.

Einige Optionen pro Aktion gelten im Claude-Modus nicht (Transkriptfenster, Temperatur, Websuche), weil die Sitzung das ganze Meeting schon enthält. In den Einstellungen unter KI-Aktionen erscheinen sie deaktiviert mit „Wird mit Claude CLI nicht verwendet“.

## Wenn Claude nicht verfügbar ist {#if-claude-is-unavailable}

Kann Claude nicht antworten (nicht installiert, abgemeldet, durch ein Limit gebremst oder es stürzt immer wieder ab), wechselt NexQ zu Ihrem **Ersatzanbieter** und zeigt eine Meldung wie „Claude nicht verfügbar (nicht angemeldet): Groq wird verwendet“. Den Ersatzanbieter wählen Sie in derselben Einstellungsgruppe; standardmäßig ist es der zuletzt genutzte API- oder Ollama-Anbieter, oder keiner. Solange Claude nicht verfügbar ist, prüft NexQ es jede Minute erneut und wechselt zurück, sobald es wieder in Ordnung ist. Nach einem Rate- oder Nutzungslimit wartet es etwa 15 Minuten, bevor es erneut prüft.

## Nutzungsanzeige {#usage-indicator}

Fahren Sie mit der Maus über den Claude-Chip in der Fußzeile, sehen Sie die Modelle, die Anzahl der Anfragen in diesem Meeting, wann die letzte lief und wie lange sie dauerte, die durchschnittliche Antwortzeit und die Zeit bis zu den ersten Wörtern, die eingehenden Tokens (einschließlich zwischengespeicherter Eingabe) und die ausgehenden (einschließlich Denken) sowie die von Claude gemeldeten Kosten. Der Kopf des KI-Protokolls zeigt dieselben Summen, und jeder Protokolleintrag zeigt die tatsächlichen Tokens und Kosten dieser Anfrage. Verstehen Sie das als **Schätzung**: Bei einer Abo-Anmeldung ist es in Ihrem Tarif enthalten, und Claude gibt Ihr tatsächliches Restkontingent nicht preis, daher kann NexQ es nicht anzeigen. Meldet Claude ein Rate- oder Nutzungslimit, warnt NexQ Sie und nutzt den Ersatzanbieter.

## Persönliche Quellen {#personal-sources}

Lassen Sie die KI beim Antworten in Ihren eigenen Notizen und Werkzeugen nachschlagen. Öffnen Sie **Einstellungen > Persönliche Quellen** oder fügen Sie sie über die **Bibliothek** eines [Arbeitsbereichs](workspaces.md) hinzu. Beide nutzen dieselbe Liste. Ein Meeting oder ein [Chat im Arbeitsbereich](workspace-chat.md) nutzt nur die Ordner und Werkzeuge, die zu seinem Arbeitsbereich gehören (plus Allgemein, wenn der Arbeitsbereich es ebenfalls nutzt, und Arbeitsbereiche, die Sie zusätzlich für ein Meeting gewählt haben), und ein Ordner oder Werkzeug, das in den Einstellungen ausgeschaltet ist, bleibt überall aus. Werkzeuge funktionieren nur mit den Abonnement-Anbietern. Bei einem API- oder lokalen Anbieter nutzen die Antworten eines Meetings weiterhin die Dokumente und Notizen des Arbeitsbereichs, und NexQ durchsucht dessen Ordner und sendet die am besten passenden Abschnitte ([KI-Anbieter](ai-providers.md)).

- **Notizordner.** Fügen Sie einen Ordner mit `.md`-Dateien hinzu, etwa einen Obsidian-Vault. Die KI kann ihn durchsuchen und lesen, aber nie ändern. Ein Ordner, der Ihren ganzen Benutzerordner, Ihre Claude-Anmeldedateien oder die privaten Dateien von NexQ enthält, wird abgelehnt.
- **Werkzeuge (MCP-Server).** Wählen Sie **Server hinzufügen**, fügen Sie das `mcpServers`-JSON aus der README des Servers ein (oder füllen Sie ein Formular aus oder importieren Sie einen Server aus Claude Code). NexQ prüft den neuen Server sofort und zeigt seine Werkzeuge, sodass Sie nachsehen können, bevor Sie ihn einschalten. Jedes Werkzeug hat einen eigenen Schalter; Werkzeuge, deren Namen nahelegen, dass sie etwas ändern (hinzufügen, senden, bearbeiten, löschen), starten ausgeschaltet.
- **Pro Antwort.** In einem Meeting und im Chat zu früheren Meetings legen die Schaltflächen **Wissen** und **Werkzeuge** fest, was die Antwort, die Sie anfordern, vom Arbeitsbereich dieses Meetings nutzen darf. **Wissen** ist seine Bibliothek: Dokumente, Notizen und Ordner, und es funktioniert mit jedem Anbieter. **Werkzeuge** sind seine Werkzeugserver und brauchen ein Abonnement. Wissen ist in jedem Meeting zunächst an. Werkzeuge sind zunächst aus, bis Sie sie einschalten. Eine ausgeschaltete Schaltfläche hält alles ihrer Art aus der Antwort heraus. Fahren Sie über eine Schaltfläche, um zu sehen, was sie umfasst. Automatische Antworten (Zusammenfassungen, Aufgaben) nutzen nie Ihre Ordner oder Werkzeuge. Das Nachschlagen kann einige Sekunden länger dauern.
- **Links in Antworten.** Ein Link in einer Antwort öffnet sich nie von selbst. Ein Klick zeigt die vollständige Adresse und öffnet Ihren Browser erst, nachdem Sie bestätigt haben.

### Wenn die Prüfung eines Servers fehlschlägt {#if-a-servers-check-fails}

Die Karte zeigt, warum, dazu die letzte Meldung des Servers selbst, wenn er eine hat.

| Was Sie sehen | Was es bedeutet und was zu tun ist |
|---|---|
| „npx konnte nicht gestartet werden: ...“ | Der Befehl ist nicht installiert oder wird nicht gefunden. Server, die als `npx ...` geschrieben sind, brauchen [Node.js](https://nodejs.org/); `uvx ...` braucht [uv](https://docs.astral.sh/uv/). Installieren Sie es, öffnen Sie NexQ neu, damit es den aktualisierten PATH sieht, und prüfen Sie erneut. |
| „Der Server konnte nicht gestartet werden“ und „Er wurde sofort beendet (Exitcode N). Seine letzte Meldung: ...“ | Der Server hat gestartet und sich beendet. Lesen Sie die Meldung: meist ein fehlender oder falscher Schlüssel, ein falscher Pfad oder ein falsches Argument. Bearbeiten Sie den Server (der Stift auf seiner Karte) und prüfen Sie erneut. |
| „Der Server hat nicht rechtzeitig geantwortet“ | Beim ersten Lauf wird ein `npx`- oder `uvx`-Server heruntergeladen, was fast eine Minute dauern kann. Eine Prüfung wartet bis zu 60 Sekunden; prüfen Sie erneut, sobald der Download fertig ist. Antworten im Meeting warten nur 20 Sekunden, prüfen Sie einen neuen Server also einmal, bevor Sie sich auf ihn verlassen. |
| „Der Server hat mit 401 Unauthorized geantwortet“ (oder 403) bei einem URL-Server | Die Adresse oder der Wert des Headers (zum Beispiel ein Token) ist falsch oder abgelaufen. |
| „Erfordert Anmeldung, noch nicht unterstützt“ | Der Server verlangt eine OAuth-Anmeldung in einem Browser. NexQ unterstützt das noch nicht; es funktionieren nur Server, die einen Schlüssel oder ein Token in einem Header oder einer Variablen annehmen. |

Schreiben Sie unter Windows den Server genau so, wie es seine README zeigt, zum Beispiel `{"command":"npx","args":["-y","some-package"]}`: Das Claude-Werkzeug, das NexQ ausführt, findet `npx` selbst, ebenso die Prüfung von NexQ. `{"command":"cmd","args":["/c","npx","-y","some-package"]}` funktioniert auch. Geheime Werte (Schlüssel, Tokens) werden im Windows-Anmeldeinformationsspeicher abgelegt, nicht in der Einstellungsdatei von NexQ.

## Datenschutz {#privacy}

- NexQ liest nie Ihren Ordner `~/.claude`, Ihre Zugangsdaten oder irgendwelche Tokens. Die Anmeldung geschieht nur im eigenen Werkzeug von Claude.
- NexQ führt das unveränderte Programm `claude` mit allen deaktivierten Werkzeugen in einem leeren privaten Ordner aus. Claude kann im Auftrag von NexQ weder Ihre Dateien lesen noch Befehle ausführen oder im Web surfen. Die einzige Ausnahme sind die Notizordner und Werkzeugserver, die Sie unter [Persönliche Quellen](#personal-sources) hinzufügen: Eine Sitzung, die sie nutzen darf, kann diese Ordner lesen und die Werkzeuge aufrufen, die Sie eingeschaltet haben, sonst nichts. Was sie dort liest, geht wie das Transkript an Anthropic.
- Claude-API-Umgebungsvariablen (etwa `ANTHROPIC_API_KEY`) werden aus dem Prozess entfernt, sodass NexQ nie einen API-Schlüssel an Claude weitergibt. Die Sitzung nutzt das Konto, mit dem Sie angemeldet sind: Wird mit dieser Anmeldung ein API-Konto statt eines Pro- oder Max-Tarifs abgerechnet, zeigen die Einstellungen und die Fußzeile „Diese Claude-Anmeldung wird über ein API-Konto abgerechnet, nicht über Ihr Abonnement.“ (bernsteinfarben, nie „Verbunden“). Es funktioniert trotzdem, zu API-Preisen; melden Sie sich mit Ihrem Claude-Konto an, um stattdessen Ihr Abonnement zu nutzen.
- Bilder, die Sie in „Fragen“ einfügen oder aufnehmen, gehen wie das Transkript zusammen mit Ihrer Frage an das Unternehmen hinter dem gewählten Modell (Anthropic bei Claude oder der Anbieter Ihres OpenCode-Modells). Ein Screenshot kann Videos oder Dokumente anderer Personen enthalten. NexQ speichert sie nicht; das KI-Protokoll behält nur den Text.
- Das Transkript und der Kontexttext, die Sie senden, werden von Anthropic nach den Bedingungen Ihres Claude-Kontos verarbeitet, wie bei jeder Claude-Unterhaltung. Wählen Sie einen lokalen Anbieter (Ollama, lokales Whisper), wenn Audio und Text auf Ihrem Rechner bleiben müssen.

## Fehlerbehebung {#troubleshooting}

| Problem | Lösung |
|---------|-----|
| „Claude nicht gefunden“ | Installieren Sie Claude Code ([Einrichtungsanleitung](https://code.claude.com/docs/en/setup)) und klicken Sie dann auf **Verbindung prüfen**. |
| „Es wurde eine npm-Installation von Claude Code gefunden“ | NexQ braucht das native Installationsprogramm (`claude.exe`), nicht das npm-Paket. Installieren Sie es über die [Einrichtungsanleitung](https://code.claude.com/docs/en/setup). |
| „Wird über ein API-Konto abgerechnet“ | Ihre Claude-Anmeldung ist eine API-Anmeldung (Console). Führen Sie `claude` aus und dann `/login` mit Ihrem Claude-Konto. |
| „Nicht angemeldet“ | Klicken Sie auf **Terminal zum Anmelden öffnen**, melden Sie sich an und prüfen Sie dann erneut. |
| Erste Antwort langsam | Die erste Antwort einer Sitzung ist langsamer, solange sie sich aufwärmt; spätere Antworten sind schneller. |
| Rate- oder Nutzungslimit | Warten Sie, bis Ihr Limit zurückgesetzt wird, oder nutzen Sie den Ersatzanbieter. |

Siehe auch: [KI-Anbieter wählen](ai-providers.md), [Konfigurationsleitfaden](configuration.md), [Fehlerbehebung](troubleshooting.md).
