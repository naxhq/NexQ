---
sourceHash: 3587ee5b146e
sidebarLabel: Erste Schritte
description: NexQ installieren, die Ersteinrichtung durchlaufen, Spracherkennung und KI-Modell wählen und das erste Meeting starten.
---

# Erste Schritte mit NexQ {#getting-started-with-nexq}

NexQ ist ein KI-Meeting-Assistent und Echtzeit-Copilot für Vorstellungsgespräche für Windows, mit einer Beta für macOS und für Linux. Die Anwendung läuft auf dem Desktop und bietet Live-Transkription, KI-Unterstützung und ein Overlay, das während Meetings immer im Vordergrund bleibt.

## Systemanforderungen {#system-requirements}

- Windows 10 oder Windows 11
- macOS (Beta, Apple Silicon): macOS 12.3 oder neuer
- Linux (Beta, x86_64): Ubuntu 24.04 oder neuer, Debian 13 oder neuer, Fedora 40 oder neuer (glibc 2.39 oder neuer), mit PipeWire für die andere Seite des Gesprächs und einem Secret Service wie GNOME Keyring oder KWallet für Ihre API-Schlüssel
- Mindestens 8 GB RAM (16 GB empfohlen für lokale STT/LLM)
- Mikrofon für die Spracherfassung
- Internetverbindung (für Cloud-STT/LLM-Anbieter) oder installierte lokale Modelle

## Installation {#installation}

### 1. Installer herunterladen {#1-download-the-installer}

Laden Sie den neuesten `.exe`-Installer von der Seite [GitHub Releases](https://github.com/naxhq/NexQ/releases) herunter. Die Datei heißt `NexQ_x.x.x_x64-setup.exe`.

### 2. Installer ausführen {#2-run-the-installer}

Doppelklicken Sie auf die heruntergeladene `.exe`-Datei. Möglicherweise erscheint eine Windows-SmartScreen-Warnung, weil die App noch nicht code-signiert ist.

**Wenn Windows SmartScreen erscheint:**

1. Klicken Sie auf **„Weitere Informationen“** (der Textlink, nicht die Schaltfläche)
2. Klicken Sie auf **„Trotzdem ausführen“**

Der Installer nutzt NSIS und installiert pro Benutzer (keine Administratorrechte nötig). Der Standardort ist `%LOCALAPPDATA%\NexQ`.

### Linux (Beta) {#linux-beta}

Laden Sie das AppImage, das `.deb` oder das `.rpm` von derselben Releases-Seite herunter. Führen Sie beim AppImage `chmod +x NexQ_*.AppImage` aus und starten Sie es dann. Nur das AppImage aktualisiert sich selbst; eine Installation per `.deb` oder `.rpm` wird aktualisiert, wenn Sie das neuere Paket installieren. Nur eine App mitzuhören, geht unter Linux noch nicht. [Screenshots und Bildschirmtext](keyboard-shortcuts.md#screenshots-and-screen-text-on-macos-and-linux) funktionieren, und zum Lesen von Text braucht es Tesseract. Was die [Meeting-Erkennung](meeting-detection.md#macos-and-linux) erkennt, hängt von Ihrem Desktop ab. NexQ bei der Bildschirmfreigabe auszublenden funktioniert unter KDE Plasma 6.6 oder neuer auf Wayland ([andere Desktops](troubleshooting.md#hide-from-screen-share-on-linux)).

### 3. Erster Start {#3-first-launch}

Nach der Installation startet NexQ automatisch. Beim ersten Mal führt Sie eine kurze Einrichtung durch Audio, Spracherkennung und KI-Modell (siehe [Die Ersteinrichtung](#the-first-run-setup)). Sie sehen:

- **Launcher-Fenster**: Ihre Arbeitsbereiche mit Meetings, einem Chat über alle Meetings, den Dateien, die die KI nutzen darf, und den Einstellungen. Es öffnet sich mit 1180x740 (kleiner auf einem kleinen Bildschirm) und merkt sich Größe und Position. Siehe [Arbeitsbereiche](workspaces.md)
- **Symbol im Infobereich**: NexQ lebt im Infobereich der Taskleiste; das Schließen des Fensters blendet es dorthin aus, statt die App zu beenden. Ein Klick auf das Symbol holt NexQ zurück

## Die Ersteinrichtung {#the-first-run-setup}

Die Einrichtung ist lokal zuerst. **Nichts wird an einen Onlinedienst gesendet, es sei denn, Sie klicken darauf.** Ohne gespeicherte Einstellungen startet NexQ mit Parakeet, einem Spracherkennungsmodell, das auf Ihrem eigenen PC läuft, sowohl für Ich (Ihr Mikrofon) als auch für Andere (die andere Seite).

1. **Willkommen.** NexQ sucht nur auf diesem PC nach Ollama und LM Studio. Nichts verlässt Ihren Computer.
2. **Audio.** Wählen Sie Ihr Mikrofon und die Lautsprecher oder den Ausgang, über den das Gespräch läuft. **Quellen intelligent erkennen** hört kurz in jedes Gerät hinein und wählt die mit Ton. Es speichert nichts.
3. **Spracherkennung.** Die oberste Karte ist **Auf diesem PC (empfohlen)**. **466 MB herunterladen** lädt Parakeet TDT 0.6B v3 (25 Sprachen, am genauesten). Die kleinere Wahl ist **Parakeet 110M** (Englisch, 100 MB). Sie sehen den Fortschritt, und **Abbrechen** stoppt den Vorgang und löscht den bereits geladenen Teil. Schlägt er fehl, startet **Erneut versuchen** von vorn. Sie können zum nächsten Schritt weitergehen, während der Download läuft. Unter der Karte listet **Oder Audio an einen Onlinedienst senden** die Online-Engines auf. Jede nennt, wohin Ihr Audio geht, auch Web Speech. Eine davon zu wählen ist ein Klick, den Sie bewusst tun.
4. **KI-Modell.** Wählen Sie Ollama oder LM Studio, wenn sie auf diesem PC laufen, eine Abo-Anmeldung wie Claude Code oder OpenCode oder einen Onlineanbieter mit Ihrem eigenen Schlüssel.
5. **Alles bereit.** Der letzte Schritt zeigt, was jede Seite verwenden wird. Wenn bei einer Seite noch **Einrichtung erforderlich** steht (zum Beispiel weil das Modell noch nicht heruntergeladen ist), ist **Meeting starten** ausgeschaltet, und ein Hinweis darunter sagt, was fehlt. **Zurück zum Schritt Spracherkennung** bringt Sie dorthin. **Überspringen** im Schritt Spracherkennung behält diesen Zustand, sodass Sie später in den Einstellungen unter „STT-Anbieter“ fertig werden können.

Einstellungen, die Sie in einer früheren Version gespeichert haben, werden von der Einrichtung oder einem Update nie geändert.

## Schnelleinrichtung {#quick-setup}

![Einstellungen, Bereich „Allgemein“](../../website/public/screenshots/docs/settings-general.webp)

Öffnen Sie die Einstellungen (Klick auf das Zahnrad oder `Ctrl+,`), um alle Konfigurationsoptionen zu erreichen. Oben sehen Sie den Bereich „Allgemein“.

### Spracherkennungsanbieter einrichten {#configure-a-speech-to-text-provider}

NexQ braucht einen STT-Anbieter, um Audio zu transkribieren. Der schnellste Einstieg:

**Option A: auf diesem PC, kostenlos und privat (empfohlen)**

1. Öffnen Sie die Einstellungen (Klick auf das Zahnrad oder `Ctrl+,`)
2. Gehen Sie zu **STT-Anbieter**, wählen Sie **Parakeet TDT**, laden Sie das Modell herunter (einmalig, 466 MB) und klicken Sie auf **Aktivieren**
3. Gehen Sie zu **Audio und Geräte > Voreinstellungen** und wählen Sie **Nur lokal (Parakeet)**. Sie ist als **Empfohlen** markiert: Parakeet für Ich und Andere, offline, sobald es heruntergeladen ist

Die Voreinstellung speichert nur die Einstellungen; sie lädt das Modell nicht für Sie herunter. **Kostenlos** ist die andere Wahl ohne Schlüssel: Web Speech für Ich (Ihr Mikrofon-Audio geht an einen Onlinedienst) und Parakeet für Andere.

Web Speech kann nur von einer Seite genutzt werden, und nur mit einem Mikrofon. Wählen Sie für „Andere“ (Systemaudio) ein lokales Modell oder einen Cloud-Anbieter wie Deepgram.

**Option B: Deepgram oder Groq (online, hohe Genauigkeit)**

Die Voreinstellung **Beste Qualität (online)** nutzt Deepgram für Andere. Ihr Audio geht an die Server von Deepgram.

1. Öffnen Sie Einstellungen > STT-Anbieter
2. Wählen Sie **Deepgram** oder **Groq**
3. Geben Sie Ihren API-Schlüssel ein (erhältlich auf [deepgram.com](https://deepgram.com) oder [groq.com](https://groq.com))
4. Klicken Sie zur Prüfung auf **Verbindung testen**

### LLM-Anbieter einrichten {#configure-an-llm-provider}

NexQ nutzt ein LLM, um während Meetings KI-Unterstützung zu erzeugen. Die einfachste lokale Option:

**Option A: Ollama (lokal, kostenlos, privat)**

1. Installieren Sie [Ollama](https://ollama.ai) auf Ihrem Rechner
2. Laden Sie ein Modell: `ollama pull llama3.2` (oder ein beliebiges Modell Ihrer Wahl)
3. NexQ erkennt Ollama beim Start automatisch: keine Konfiguration nötig
4. Öffnen Sie Einstellungen > LLM-Anbieter, um die Verbindung zu prüfen und Ihr Modell zu wählen

**Option B: OpenAI, Anthropic oder Groq (Cloud)**

1. Öffnen Sie Einstellungen > LLM-Anbieter
2. Wählen Sie Ihren Anbieter
3. Geben Sie Ihren API-Schlüssel ein
4. Wählen Sie ein Modell aus der Dropdown-Liste
5. Klicken Sie zur Prüfung auf **Verbindung testen**

## Ihr erstes Meeting starten {#start-your-first-meeting}

1. **Audiogeräte wählen**: Wählen Sie im Launcher Ihr Mikrofon (für „Ich“) und den Systemaudio-Ausgang (für „Andere“ / entfernte Teilnehmer)
2. **Klicken Sie auf Meeting starten** oder nutzen Sie die Tastenkombination `Ctrl+M`. Die Schaltfläche öffnet einen kleinen Dialog, in dem Sie Audiomodus, Arbeitsbereich und Szenario bestätigen. `Ctrl+M` startet sofort in Ihrem Standard-Arbeitsbereich
3. Das **Overlay-Fenster** erscheint (immer im Vordergrund, 500x700) und zeigt:
   - Live-Transkript mit Sprecherkennzeichnung (Ich / Andere)
   - KI-Assistenzbereich mit passenden Vorschlägen
4. **Drücken Sie die Leertaste** während des Meetings, um die KI-Hilfe für das aktuelle Gespräch auszulösen
5. **Drücken Sie erneut Ctrl+M**, um das Meeting zu beenden

Das Meeting wird automatisch mit vollständigem Transkript, KI-Interaktionen und Zusammenfassung gespeichert. Öffnen Sie es aus der Liste, um es zu lesen. Das Menü **KI** in den Meeting-Details enthält **Zusammenfassung erstellen** (**Zusammenfassung neu erstellen**, wenn es schon eine gibt), **Aufgaben extrahieren** und **Lesezeichen vorschlagen**. Sie sind abgeblendet, bis das Meeting ein Transkript hat.

In den Meeting-Details zählt **Wörter** jedes chinesische Schriftzeichen und jedes japanische Kana einzeln, da diese Sprachen keine Leerzeichen zwischen Wörtern setzen. Anderer Text, auch Koreanisch, wird nach durch Leerzeichen getrennten Wörtern gezählt. Reine Satzzeichen zählen nicht. **Sprechtempo** und die Sprecheranteile in der Kopfzeile nutzen dieselben Zählungen.

## Kalender anzeigen {#show-your-calendar}

NexQ kann Ihren Kalender lesen, sodass ein Meeting nach seinem Termin benannt wird und der Startbildschirm Ihr nächstes Meeting mit einer Schaltfläche **Teilnehmen** zeigt. Sie fügen einen geheimen Link ein, ohne sich anzumelden. Siehe [Kalender](calendar.md).

## Eigene Dateien hinzufügen {#add-your-own-files}

Um der KI Ihren Lebenslauf, Ihre Notizen oder Kursmaterial zu geben, öffnen Sie den Arbeitsbereich, den Sie nutzen werden (Sie beginnen mit **Allgemein**), und klicken Sie rechts in der **Bibliothek** auf **Hinzufügen**. Fügen Sie Dateien, einen Ordner oder ein Werkzeug hinzu oder fügen Sie Text ein. Nach ein paar Meetings können Sie im Chat im Arbeitsbereich Fragen über alle stellen. Siehe [Arbeitsbereiche](workspaces.md) und [Chat im Arbeitsbereich](workspace-chat.md).

## Nächste Schritte {#next-steps}

- [Leitfaden Interview-Copilot](interview-copilot.md): NexQ als Echtzeit-Assistent im Vorstellungsgespräch nutzen
- [Leitfaden Vorlesungsassistent](lecture-assistant.md): Vorlesungen transkribieren und daraus lernen
- [Leitfaden Audio-Einrichtung](audio-setup.md): Detaillierte Konfiguration und Fehlersuche für Audiogeräte
- [Leitfaden KI-Anbieter](ai-providers.md): Alle STT- und LLM-Anbieter vergleichen und den passenden finden
- [Arbeitsbereiche](workspaces.md): Meetings, Chats und Dateien jedes Jobs, Kunden oder Kurses getrennt halten
- [Chat im Arbeitsbereich](workspace-chat.md): Fragen über die Meetings und Dateien eines Arbeitsbereichs stellen
- [Layout des Meeting-Fensters](meeting-layout.md): Bereiche wählen und anordnen
- [Meeting-Erkennung](meeting-detection.md): Meetings starten und beenden, wenn eine Anruf-App es tut
- [Kalender](calendar.md): Meetings nach ihrem Termin benennen und sehen, was als Nächstes ansteht
- [Ein Meeting aus einer Aufnahme hinzufügen](import-recordings.md): Eine Telefon- oder Videoaufnahme in ein vergangenes Meeting verwandeln
- [Transkriptversionen](transcript-versions.md): Ein gespeichertes Meeting erneut transkribieren und die Ergebnisse vergleichen
- [Statistiken](stats.md): Stunden, geschäftige Tage, wer geredet hat und wie schnell Sie sprechen
- [Gesprächspunkte](talking-points.md): Notizen, die Sie im Gespräch lesen, mit Stimmverfolgung
- [Live-Notizen und das Briefing](live-notes-and-brief.md): Notizen, die für Sie geschrieben werden, während Sie sprechen
- [Gedächtnis](memory.md): Fakten, die ein Arbeitsbereich behält, mit einem Link zurück zum Moment
- [Die Bibliothek](library.md): Dokumente, Ordner und Werkzeuge sowie die Schaltflächen Wissen und Werkzeuge
- [Context Intelligence (RAG) nutzen](rag-context.md): Dokumente laden, damit die KI sie in Antworten nutzt
- [Konfigurationsleitfaden](configuration.md): Vollständige Anbietereinrichtung und Konfigurationsoptionen
- [Tastenkombinationen](keyboard-shortcuts.md): Vollständige Übersicht der Tastenkombinationen
- [Fehlerbehebung](troubleshooting.md): Häufige Probleme und Lösungen
