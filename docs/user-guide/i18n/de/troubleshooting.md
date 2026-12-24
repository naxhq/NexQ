---
sourceHash: 45350f01d3ac
sidebarLabel: Fehlerbehebung
description: Lösungen für häufige NexQ-Probleme bei Installation, Audio, Spracherkennung, KI, Arbeitsbereichen und Overlay, plus Protokolle für einen Fehlerbericht sammeln.
---

# Fehlerbehebung {#troubleshooting}

Häufige Probleme und Lösungen für NexQ. Ausführliche Einrichtungsanleitungen finden Sie im [Leitfaden Audio-Einrichtung](audio-setup.md) und im [Leitfaden KI-Anbieter](ai-providers.md).

Sie wollen einen Fehler melden? Beginnen Sie mit [Protokolle für einen Fehlerbericht sammeln](#collecting-logs-for-a-bug-report).

## Probleme bei der Installation {#installation-issues}

### Warnung von Windows SmartScreen {#windows-smartscreen-warning}

**Problem**: Windows zeigt „Der PC wurde durch Windows geschützt“, wenn Sie den Installer ausführen.

**Lösung**: Das passiert, weil die App noch nicht code-signiert ist. Sie können bedenkenlos fortfahren:

1. Klicken Sie auf **„Weitere Informationen“** (der kleine Textlink unter der Warnmeldung)
2. Klicken Sie auf **„Trotzdem ausführen“**

Das erscheint nur bei der ersten Installation. Spätere Starts lösen SmartScreen nicht aus.

### Installer startet nicht {#installer-fails-to-run}

**Problem**: Der Installer startet nicht oder stürzt sofort ab.

**Lösung**:
- Stellen Sie sicher, dass Sie die richtige Architektur (x64) heruntergeladen haben
- Klicken Sie mit der rechten Maustaste auf den Installer und wählen Sie „Als Administrator ausführen“
- Prüfen Sie, dass Ihre Windows-Version 10 oder neuer ist
- Deaktivieren Sie Antivirensoftware vorübergehend, wenn sie den Installer blockiert

## Audioprobleme {#audio-issues}

### Kein Audio erkannt {#no-audio-detected}

**Problem**: Die Audio-Pegelanzeigen zeigen keine Aktivität, oder das Transkript zeigt nichts.

**Lösung**:

1. **Geräteauswahl prüfen**: Öffnen Sie Einstellungen > Audio und prüfen Sie, dass für „Ich“ (Mikrofon) und „Andere“ (Systemaudio) die richtigen Geräte gewählt sind
2. **Geräte testen**: Klicken Sie neben jedem Gerät auf die Schaltfläche **Test**, um die Audiopegel zu prüfen
3. **Windows-Berechtigungen prüfen**: Gehen Sie zu Windows-Einstellungen > Datenschutz > Mikrofon und stellen Sie sicher, dass NexQ Zugriff auf das Mikrofon hat
4. **Stummschaltung prüfen**: Stellen Sie sicher, dass weder „Ich“ noch „Andere“ in der Overlay-Steuerung stummgeschaltet sind
5. **Audio neu starten**: Beenden Sie das aktuelle Meeting und starten Sie ein neues, um die Audioaufnahme neu zu initialisieren

### Systemaudio wird nicht aufgenommen {#system-audio-not-capturing}

**Problem**: Das Transkript von „Andere“ ist leer, obwohl Sie die entfernten Teilnehmer hören können.

**Lösung**:

1. Prüfen Sie, dass für „Andere“ das richtige **Ausgabegerät** gewählt ist: Es sollte das Gerät sein, über das Ihre Meeting-App Audio wiedergibt
2. Prüfen Sie, dass tatsächlich Audio über dieses Gerät läuft (der Windows-Lautstärkemixer sollte Aktivität zeigen)
3. Öffnen Sie **Windows-Einstellungen > System > Sound** und bestätigen Sie, dass das richtige Standard-Ausgabegerät gesetzt ist
4. Manche Geräte unterstützen die WASAPI-Loopback-Aufnahme nicht. Versuchen Sie, ein anderes Ausgabegerät zu wählen
5. Wenn Sie ein virtuelles Audiokabel oder Routing-Software nutzen, stellen Sie sicher, dass sie richtig konfiguriert ist
6. Im [Leitfaden Audio-Einrichtung](audio-setup.md) finden Sie eine ausführliche Fehlersuche zum WASAPI-Loopback

### Ein Gerät trennt sich mitten im Meeting {#a-device-disconnects-mid-meeting}

**Problem**: Ein Headset wird ausgeschaltet, ein USB-Mikrofon wird abgesteckt, oder Windows ändert das Standardgerät, während ein Meeting läuft.

**Was NexQ tut**:

- Verbindet diese Seite innerhalb von etwa einer Sekunde von selbst wieder. Das Meeting, die Aufnahme und die andere Seite laufen weiter, und es öffnet sich kein Fenster
- Ist das gewählte Gerät weg, springt das Standardmikrofon oder die Standardausgabe ein. NexQ kehrt von selbst zu Ihrem Gerät zurück, wenn es wieder da ist
- Kommt nach einer Minute nichts zurück, sagt es Ihnen das einmal und versucht es alle paar Sekunden weiter, sodass ein später wieder eingestecktes Gerät erkannt wird. Sie können auch in Audio und Geräte ein anderes Gerät wählen
- Eine schnelle erneute Verbindung zum selben Gerät bleibt still. Nach einigen Sekunden bleibt ein Hinweis „Verbindung wird wiederhergestellt…“, bis die Seite wieder da ist, und eine Meldung erscheint, wenn sich das Gerät ändert oder eine Seite nicht zurückkommt
- Ein virtuelles Audiokabel oder ein von beiden Seiten geteilter Eingang hat keinen Ersatz, weil das Standardmikrofon Ihre eigene Stimme für die andere Seite aufnehmen würde. NexQ wartet darauf, dass dieses Gerät selbst zurückkommt
- Zählt Neuverbindungen und Audiostörungen für jede Seite in der Audiostatistik-Zeile im Protokoll, womit sich prüfen lässt, wie oft es passiert ist

Bleibt eine Seite still, nachdem Sie das Gerät wieder verbunden haben, wählen Sie das Gerät in Audio und Geräte erneut, oder beenden Sie das Meeting und starten Sie ein neues.

### Mikrofon-Echo oder Rückkopplung {#microphone-echo-or-feedback}

**Problem**: Die Worte der anderen Seite erscheinen auch unter „Ich“, Ihre eigene Stimme erscheint im Transkript von „Andere“, oder es gibt ein Echo.

**Lösung**:

- Lassen Sie die **Echounterdrückung** in Einstellungen > Audio an (standardmäßig an). Sie entfernt den Ton der Lautsprecher aus dem Mikrofon, wenn „Andere“ ein Ausgabegerät ist
- Nutzen Sie Kopfhörer, damit Ihre Lautsprecher nicht in das Mikrofon zurückkoppeln
- Stellen Sie sicher, dass „Ich“ und „Andere“ verschiedene physische Geräte nutzen
- Prüfen Sie, dass in Ihrer Meeting-App die Echounterdrückung eingeschaltet ist

## Probleme mit der Spracherkennung {#speech-to-text-issues}

### STT funktioniert nicht {#stt-not-working}

**Problem**: Die Audiopegel zeigen Aktivität, aber es erscheint kein Transkript. Nach etwa 30 Sekunden Audio ohne Text zeigt das Meeting-Fenster eine Warnung „Kein Transkript von „Ich“/„Andere“.“, die den Anbieter nennt.

**Lösung**:

1. **NexQ aktualisieren**: Versionen vor v2.26.1 konnten das Modell Parakeet TDT 0.6B v3 nicht decodieren, es hörte also Audio, lieferte aber keinen Text. Aktualisieren Sie unter Einstellungen > Info.
2. **Nutzen Sie Windows Speech nicht für „Andere“**: Windows Speech hört nur auf Ihr Standardmikrofon. Es kann kein Audio transkribieren, das auf Ihrem Computer läuft (Zoom, Teams, YouTube). Nutzen Sie Parakeet TDT, Deepgram oder Groq für die andere Seite.
3. **Anbieterkonfiguration prüfen**: Öffnen Sie Einstellungen > STT-Anbieter und prüfen Sie, dass Ihr Anbieter richtig konfiguriert ist
4. **Verbindung testen**: Klicken Sie auf **Verbindung testen**, um zu prüfen, dass der STT-Anbieter erreichbar ist
5. **API-Schlüssel prüfen**: Stellen Sie bei Cloud-Anbietern (Deepgram, Groq, Cartesia, Azure Speech und Azure MAI Streaming) sicher, dass Ihr API-Schlüssel gültig ist und zur konfigurierten Ressource gehört
6. **Internetverbindung prüfen**: Cloud-STT-Anbieter brauchen eine stabile Internetverbindung. Ist Ihre Verbindung unterbrochen, kann die Transkription unbemerkt ausfallen
7. **Web Speech API ausprobieren**: Wechseln Sie vorübergehend zur Web Speech API, um zu prüfen, ob Audio die STT-Pipeline erreicht. Funktioniert Web Speech, aber Ihr gewählter Anbieter nicht, liegt das Problem in der Anbieterkonfiguration
8. **Das Dev-Protokoll prüfen**: Drücken Sie im Meeting-Fenster `Ctrl+Shift+L` für STT-Fehler, oder senden Sie Ihr Protokoll (siehe [Protokolle sammeln](#collecting-logs-for-a-bug-report))
9. Im [Leitfaden KI-Anbieter](ai-providers.md) finden Sie anbieterspezifische Einrichtungsanleitungen

### Azure MAI Streaming {#azure-mai-streaming}

**Problem**: **Speichern und testen** schlägt fehl, Azure meldet einen Fehler bei der Authentifizierung oder der Modellverfügbarkeit, oder Live-Text erscheint nicht.

**Lösung**:

- **Authentifizierungsfehler / 401 / 403**: Geben Sie einen Schlüssel von der Seite **Schlüssel und Endpunkt** der Speech-Ressource neu ein. Stellen Sie sicher, dass der konfigurierte Regionsbezeichner genau zu dieser Ressource passt; Schlüssel und Regionen müssen zusammenpassen.
- **Modell nicht verfügbar**: Erstellen Sie die Speech-Ressource in einer unterstützten Azure-MAI-Streaming-Region: `swedencentral`, `centralus`, `eastus2` oder `southeastasia`. Andere Azure-Speech-Regionen bedeuten nicht, dass dieses Vorschaumodell dort verfügbar ist.
- **Kein Transkript, aber die Audioanzeigen bewegen sich**: Bestätigen Sie in **Einstellungen > Audio und Geräte**, dass Azure MAI Streaming auf der Seite gewählt ist, die Sie testen. Prüfen Sie, dass die Sprache der Seite **Automatisch erkennen** oder eine vom Modell unterstützte Sprachregion ist. Testen Sie „Ich“ und „Andere“ getrennt, um den Aufnahmepfad einzugrenzen.
- **Netzwerk- / Verbindungsfehler**: NexQ wiederholt vorübergehende Fehler automatisch, solange der Kanal aktiv ist. Sprache während eines Ausfalls wird nach der Wiederverbindung nicht erneut an Azure gesendet. Prüfen Sie den Internetzugang und ob ein VPN, ein Proxy, TLS-Inspektion oder eine Firewall die sichere Verbindung des Speech SDK blockiert (auch WebSockets über den ausgehenden Port 443). In einem verwalteten Netzwerk bitten Sie die IT, die Endpunkte des Azure-Speech-Dienstes zuzulassen; der [Leitfaden zur Fehlerbehebung für das Speech SDK](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/troubleshooting) von Microsoft hat aktuelle Diagnosen.
- **Zwischentext erscheint, aber ein endgültiges Ergebnis nicht**: Zwischenstände sind vorläufige Aktualisierungen, keine bestätigten Transkriptabschnitte. Prüfen Sie das Dev-Protokoll auf SDK-/Dienstfehler und kontrollieren Sie, dass die Testsprache in einer unterstützten Sprache ist. Die Funktion ist in der öffentlichen Vorschau, Verfügbarkeit und Verhalten können sich also ändern.

Für eine praktische Prüfung starten Sie ein Testmeeting, sprechen auf jeder eingerichteten Seite, prüfen, dass sich Zwischenwörter beim Sprechen aktualisieren, und dann, dass sich die endgültigen Azure-Ergebnisse im Transkript festsetzen. Dieser Anbieter unterscheidet keine Sprecher; mehrere Personen auf einer Seite erhalten keine Azure-Sprecherbeschriftungen. Siehe [Azure MAI Streaming einrichten](ai-providers.md#azure-mai-streaming-public-preview).

### Web Speech API funktioniert nicht mehr {#web-speech-api-stops-working}

**Problem**: Die Transkription über die Web Speech API stoppt mitten im Meeting oder reagiert nicht mehr.

**Lösung**:

- Die Web Speech API hat in manchen Browser-Engines Sitzungslimits. Das Meeting zu beenden und neu zu starten setzt die Sitzung zurück
- Wechseln Sie den STT-Anbieter nicht mitten in der Sitzung, ohne vorher zu stoppen: Ein Austausch der Web Speech API im laufenden Betrieb zerstört die Erkennungssitzung des Browsers
- Stellen Sie sicher, dass eine aktive Internetverbindung besteht (die Web Speech API kann sie je nach System benötigen)

### Probleme mit Cartesia {#cartesia-problems}

**Problem**: Cartesia transkribiert die falschen Wörter, zeigt „Verbindung wird wiederhergestellt“ oder verbraucht mehr Credits als erwartet.

**Lösung**:

- **Sprache**: Cartesia transkribiert nur Englisch, Französisch, Hindi, Japanisch und Spanisch. Wählen Sie für andere Sprachen einen anderen Anbieter. Einstellungen > STT-Anbieter zeigt eine Warnung, wenn die gewählte Sprache nicht unterstützt wird
- **Wiederverbindung**: Reißt die Verbindung ab, verbindet sich NexQ von selbst neu (nach 1, 2, 4 und 8 Sekunden, dann alle 15 Sekunden) und behält den Satz in Arbeit. Sprache, während Sie offline sind, wird nicht transkribiert
- **„Cartesia hat den API-Schlüssel oder das Konto abgelehnt“**: NexQ hört auf, es erneut zu versuchen. Prüfen Sie den Schlüssel in Einstellungen > STT-Anbieter und Ihr Guthaben auf [play.cartesia.ai](https://play.cartesia.ai/usage)
- **Credits**: Cartesia berechnet jede Sekunde Audio, die es empfängt, solange ein Kanal nicht stummgeschaltet ist, auch Stille. Ein nicht stummgeschalteter Kanal verbraucht etwa 10.800 Credits pro Stunde; Cartesia für „Ich“ und „Andere“ zusammen etwa 21.600. Wenn Sie einen Kanal stummschalten, wird sein Cartesia-Stream geschlossen, sodass stummgeschaltete Zeit nichts kostet; beim Aufheben der Stummschaltung verbindet es sich in einem Sekundenbruchteil neu und behält Ihre ersten Wörter. In Meetings vor Ort wird das Raummikrofon als „Andere“ transkribiert, sodass NexQ gar keinen Anbieter für „Ich“ startet und „Ich“ keine Credits verbraucht

### Eigener Whisper-Endpunkt {#custom-whisper-endpoint}

**Problem**: Whisper API mit Ihrem eigenen Server besteht den Test nicht, oder die Transkription stoppt während eines Meetings.

**Lösung**: Speichern und testen zeigt die eigene Meldung des Servers. Häufige:

- **„Die Adresse … ist nicht erreichbar. Läuft der Server?“**: Der Server läuft nicht, oder Adresse oder Port stimmen nicht. Öffnen Sie dieselbe Adresse in einem Browser (zum Beispiel `http://127.0.0.1:8000/docs`), um es zu prüfen
- **„Der Server hat mit 404 geantwortet“**: Meist fehlt der URL das `/v1`, oder der Server hat keine Route `/v1/audio/transcriptions`. Nutzen Sie die Basis-URL, die auf `/v1` endet, nicht den vollständigen Transkriptionspfad
- **„Der Server hat mit 400 geantwortet“ oder „model not found“**: Der **Modell**-Name passt zu keinem Modell, das der Server hat. Nutzen Sie den genauen Namen, den er auflistet
- **„Dieser Server braucht einen API-Schlüssel.“**: Geben Sie den Schlüssel, den Ihr Server erwartet, bei „API-Schlüssel für diesen Server“ ein. Ihr OpenAI-Schlüssel wird nie an einen eigenen Server gesendet
- **Ollama und LM Studio** machen keine Spracherkennung, können hier also nicht genutzt werden. Nutzen Sie einen Server, der für Transkription gebaut ist, etwa faster-whisper-server (Speaches)
- **Fällt mitten im Meeting aus**: NexQ zeigt den Fehler einmal und löscht ihn, wenn der nächste Abschnitt gelingt. Whisper API sendet Audio in Blöcken von etwa 5 Sekunden, ein langsamer Server verzögert also den Text; eine Anfrage, die länger als 30 Sekunden dauert, wird verworfen

### Lokales Whisper-Modell langsam oder ungenau {#local-whisper-model-slow-or-inaccurate}

**Problem**: Die lokale Whisper-Transkription hat hohe Latenz oder schlechte Genauigkeit.

**Lösung**:

- **Nutzen Sie ein größeres Modell** für bessere Genauigkeit (large-v3 > medium > small > base > tiny)
- **Nutzen Sie ein kleineres Modell** für geringere Latenz, wenn die Genauigkeit ausreicht
- Wechseln Sie für Live-Meetings zu Parakeet TDT 0.6B v3 (lokal und schnell), bevor Sie zur Cloud gehen. Jedes Whisper-Modell außer Tiny ist als **Auf den meisten PCs nur Dateien** markiert: Es kann in einem Live-Gespräch hinterherhinken, auch wenn Sie es weiter wählen können. **Geschwindigkeit auf diesem PC prüfen** unter dem Modell zeigt, ob Ihr PC mithält
- Wechseln Sie für die beste Balance aus Geschwindigkeit und Genauigkeit zu einem Cloud-Anbieter (Deepgram, Groq)
- Schließen Sie andere CPU-intensive Anwendungen, um Ressourcen für das Modell freizugeben

## LLM-Probleme {#llm-issues}

### KI-Hilfe antwortet nicht {#ai-assist-not-responding}

**Problem**: Ein Druck auf Space oder ein Klick auf KI-Aktionen erzeugt keine Antwort.

**Lösung**:

1. **Anbieterkonfiguration prüfen**: Öffnen Sie Einstellungen > LLM-Anbieter und prüfen Sie, dass Ihr Anbieter verbunden ist
2. **Verbindung testen**: Klicken Sie auf **Verbindung testen**, um zu prüfen, dass der LLM-Anbieter erreichbar ist
3. **API-Schlüssel prüfen**: Stellen Sie bei Cloud-Anbietern sicher, dass Ihr API-Schlüssel gültig ist
4. **Ollama**: Prüfen Sie, dass Ollama läuft (`ollama list` im Terminal) und mindestens ein Modell geladen ist
5. **Modellauswahl prüfen**: Stellen Sie sicher, dass in der Dropdown-Liste der LLM-Einstellungen ein Modell gewählt ist
6. **Eigener Endpunkt**: Der Fehler nennt jeden Pfad, den NexQ versucht hat (`/chat/completions`, dann `/api/chat`), und was der Endpunkt geantwortet hat. `401 Unauthorized` bedeutet, dass Token oder Schlüssel falsch sind: Fügen Sie ihn unter Einstellungen > LLM-Anbieter > Benutzerdefiniert erneut ein, er gilt sofort. `404` mit „model not found“ bedeutet, dass der Modellname falsch ist. Für Ollama Cloud nutzen Sie die Basis-URL `https://ollama.com/v1`, **Bearer-Token** und einen Modellnamen wie `gemma4:31b`

### Ollama nicht erkannt {#ollama-not-detected}

**Problem**: NexQ zeigt „Ollama nicht erreichbar“, oder es erscheinen keine Modelle.

**Lösung**:

1. Prüfen Sie, dass Ollama installiert ist und läuft: Öffnen Sie ein Terminal und führen Sie `ollama list` aus
2. Erscheinen keine Modelle, laden Sie eines: `ollama pull llama3.2`
3. Stellen Sie sicher, dass Ollama auf dem Standardport arbeitet: `http://localhost:11434`
4. Starten Sie NexQ neu, nachdem Sie Ollama gestartet haben: Die automatische Erkennung läuft beim Start

### KI-Antworten langsam {#ai-responses-slow}

**Problem**: KI-Vorschläge brauchen lange, bis sie erscheinen, oder Antworten kommen sehr langsam.

**Lösung**:

1. **Wechseln Sie zu einem schnelleren LLM-Anbieter.** Groq bietet mit einer kostenlosen Stufe die schnellste Cloud-Inferenz. Geschwindigkeitsvergleiche finden Sie im [Leitfaden KI-Anbieter](ai-providers.md).
2. **Nutzen Sie ein kleineres lokales Modell.** Wechseln Sie bei Ollama von einem großen Modell zu einem kleineren (z. B. llama3.2 3B statt 8B).
3. **Prüfen Sie Ihre Internetverbindung.** Cloud-Anbieter brauchen eine stabile Verbindung. Langsame oder unterbrochene Verbindungen verzögern Antworten.
4. **Verkleinern Sie das Kontextfenster.** Verringern Sie in den Einstellungen die Menge an Transkriptdaten, die an das LLM gesendet wird. Weniger Eingabe bedeutet schnellere Antworten.
5. **Schließen Sie andere ressourcenhungrige Anwendungen.** Lokale LLMs konkurrieren mit anderen Apps um CPU/RAM.
6. **Automatische Antworten starten 1,5 Sekunden nach der Frage?** Das ist die Wartezeit auf Stille bei Engines, die eine Zeile mitten im Satz beenden können. Transkribieren Sie die andere Seite mit Cartesia oder Deepgram Flux (Einstellungen > STT-Anbieter): Beide melden, wann der Sprecher fertig ist, sodass die Automatische Antwort sofort startet. Bei Flux zählt ruhige Zeit zur Deepgram-Nutzung, da NexQ Stille dorthin streamt; stummgeschaltete Zeit nicht.

## Arbeitsbereiche, Chat und Live-Helfer {#workspaces-chat-and-live-helpers}

### „Arbeitsbereiche sind gerade nicht verfügbar“ {#workspaces-arent-available-right-now}

**Problem**: Ein Hinweis in der Bibliothek und oben im Arbeitsbereich sagt, dass Arbeitsbereiche nicht verfügbar sind, und alles liegt in Allgemein.

**Was passiert ist**: Das Upgrade, das Arbeitsbereiche hinzufügt, wurde nicht abgeschlossen. Es gilt ganz oder gar nicht, daher wurde nichts geändert, und NexQ arbeitet wie zuvor.

**Lösung**:

1. Starten Sie NexQ neu. Es versucht das Upgrade erneut.
2. Bleibt der Hinweis, kopieren Sie Ihr Protokoll (**Einstellungen > Info > Diagnose > Aktuelles Protokoll kopieren**) und [melden Sie es](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml).
3. Löschen Sie `nexq-before-workspaces.db` im App-Datenordner nicht. Es ist eine Kopie Ihrer Daten von vor dem Upgrade, 14 Tage aufbewahrt.

### „Ihre Meetings konnten nicht geöffnet werden“ {#your-meetings-could-not-be-opened}

NexQ zeigt anstelle Ihrer Arbeitsbereiche einen Bildschirm, wenn es `nexq.db` nicht nutzen kann: Sie konnte nicht gelesen werden, sie wurde von einem neueren NexQ gespeichert, ihr Upgrade wurde nicht abgeschlossen, oder ein anderes Programm nutzt sie. Nichts wurde gelöscht, und der Bildschirm zeigt den Pfad der Datei. Folgen Sie dem Bildschirm: eine Kopie **Wiederherstellen**, **Das neuere NexQ installieren**, **Erneut versuchen** oder **Datenordner öffnen**. Einzelheiten und was jede Wahl bewirkt, stehen unter [Arbeitsbereiche](workspaces.md#if-nexq-cant-open-your-meetings). Eine Wiederherstellung oder **Mit einer leeren Datenbank beginnen** legt die alten Dateien als `nexq.db.damaged-` und eine Nummer beiseite.

### „Ihre Meeting-Datei ist teilweise beschädigt“ {#your-meetings-file-has-some-damage}

Die tägliche Prüfung hat in der geöffneten Datei einen Schaden gefunden. NexQ arbeitet damit weiter und hat nichts geändert. Der Hinweis nennt den App-Datenordner und sagt, wie viele Kopien Ihrer Meetings dort liegen. Stellen Sie sicher, dass Sie eine Kopie haben, der Sie vertrauen, und [melden Sie es](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml) mit Ihrem Protokoll, wenn es sich wiederholt.

### Ein Meeting sagt, es sei in keinem Arbeitsbereich abgelegt {#a-meeting-says-it-is-not-filed-in-a-workspace}

Der Arbeitsbereich, in dem Sie es gestartet haben, wurde archiviert, gelöscht oder konnte nicht gelesen werden, daher hat NexQ keinen anderen genutzt. Das Meeting nutzt kein Material irgendeines Arbeitsbereichs. Wählen Sie über die Schaltfläche für Arbeitsbereiche im Meeting-Fenster einen Arbeitsbereich, um es abzulegen, oder später unter **Nicht abgelegt** in der Liste der Arbeitsbereiche, einzeln oder alle auf einmal ([Einzelheiten](workspaces.md#meetings-in-no-workspace)).

### Ein Dokument kann nicht gelesen werden {#a-document-cannot-be-read}

Kann ein einzelnes PDF nicht gelesen werden, versuchen Sie, ein neues PDF mit Textebene zu exportieren, oder wandeln Sie es in eine TXT- oder Markdown-Datei um. Lassen sich auch gültige Dokumente und neue Notizen nicht hinzufügen, beenden Sie NexQ ganz über das Menü im Infobereich (NexQ beenden), öffnen Sie es erneut und probieren Sie eine kleine Textdatei. Nur das Fenster zu schließen, lässt die App eventuell weiterlaufen.

### Ein Dokument oder Ordner zeigt „Fehlt“ {#a-document-or-folder-shows-missing}

Die Datei oder der Ordner wurde verschoben oder gelöscht. Klicken Sie in seiner Zeile auf **Entfernen**, oder legen Sie ihn dorthin zurück, wo er war. Handelt es sich um einen Ordner oder ein Werkzeug, prüfen Sie **Einstellungen > Persönliche Quellen**: Nach einem [Zurücksetzen der Einstellungen](#settings-restored-or-reset) muss die Liste dort eventuell neu gefüllt werden.

### Ein Ordner scheint nicht aktuell zu sein {#a-folder-doesnt-seem-up-to-date}

NexQ beobachtet die Ordner in der Bibliothek und liest eine geänderte Datei ein paar Sekunden, nachdem sie sich nicht mehr ändert. Auf einem Netzlaufwerk funktioniert das eventuell nicht: Der Ordner wird trotzdem alle 30 Minuten geprüft. Öffnen Sie das Menü **...** der Ordnerzeile und wählen Sie **Jetzt neu indizieren**, um sofort zu prüfen. Siehe [Arbeitsbereiche](workspaces.md#folder-text-search).

### Der Chat im Arbeitsbereich findet etwas nicht {#workspace-chat-doesnt-find-something}

- Prüfen Sie die Quellen der Antwort und öffnen Sie **Kontext**, um zu sehen, was die Antwort gesehen hat.
- Steht dort „N Einträge haben nicht gepasst“, klicken Sie auf **Gründlicher suchen**.
- Ein Meeting, das Sie aus dem Chat ausgenommen haben, ein Dokument, das Sie aus dem Arbeitsbereich entfernt haben, und alles in einem anderen Arbeitsbereich werden nicht genutzt. Siehe [Was zwischen Arbeitsbereichen geteilt wird](workspaces.md#what-is-shared-between-workspaces).
- Dateien über 2 MB, versteckte Dateien und Dateien mit Namen wie `.env` oder mit `secret` oder `password` werden übersprungen. Die Zeile des Ordners zeigt **N Dateien übersprungen**, und ein Klick darauf listet jede Datei mit dem Grund auf.
- Zeigt die Bibliothek **Indizierung läuft noch** oder sagt die Antwort „Indizierung läuft noch: 40 von 300 Meetings sind durchsuchbar“, können ältere Meetings fehlen, bis es fertig ist. Das Indizieren wartet, solange ein Meeting läuft, ein gerade beendetes Meeting kann also einen Moment dauern.

### Der Chat im Arbeitsbereich sagt, ein Werkzeug sei aus {#workspace-chat-says-a-tool-is-off}

Codex, Antigravity und OpenCode können noch nicht vor einem Werkzeug nachfragen, das etwas ändert, daher sind diese Werkzeuge im Chat aus. Aktualisieren Sie bei Claude das Claude-Kommandozeilenwerkzeug auf Version 2.1.328 oder neuer. API- und lokale Modelle können gar keine Werkzeuge nutzen. Siehe [Chat im Arbeitsbereich](workspace-chat.md#tool-approval).

### OpenCode sagt „Modell auswählen“ {#opencode-says-pick-a-model}

OpenCode ist angemeldet, aber eine Stufe hat noch kein Modell, daher nutzt NexQ es nicht. NexQ wählt nie ein Modell für Sie, weil das erste auf der Liste von OpenCode ein Schlüssel aus Ihrer Umgebung sein könnte, der Ihnen Kosten verursacht. Öffnen Sie **Einstellungen > LLM-Anbieter > OpenCode** und wählen Sie ein Modell für **Schnell** und für **Gründlich**. Die Modelle sind nach Anbieter gruppiert, und ein Anbieter, der nur wegen eines Schlüssels auf diesem PC da ist, ist mit **Bezahlung pro Nutzung** markiert. Ist die Liste leer, führen Sie `opencode auth login` in einem Terminal aus und klicken Sie dann auf **Verbindung prüfen**. Ein Modell, das OpenCode nicht mehr anbietet, wird ebenfalls nicht für Sie ersetzt: Wählen Sie ein anderes.

### OpenCode sagt „Benötigt OpenCode 1.19.x“ {#opencode-says-needs-opencode-119x}

NexQ funktioniert nur mit OpenCode 1.19.x, weil seine Absicherung (die Einstellungen, die OpenCode daran hindern, Befehle auszuführen oder Ihre Dateien zu lesen) für diese Release-Linie geschrieben ist und eine andere sie eventuell nicht beachtet. NexQ startet OpenCode bei einer anderen Version, neuer oder älter, gar nicht. Führen Sie in einem Terminal `npm i -g opencode-ai@1.19` aus; das bringt Sie auch von einer neueren Version zurück. Klicken Sie dann auf **Verbindung prüfen**. OpenCode kann sich von selbst über 1.19 hinaus aktualisieren; um bei 1.19 zu bleiben, setzen Sie `"autoupdate": false` in Ihrer eigenen OpenCode-Konfiguration (`opencode.json`). Wenn eine neuere Linie getestet wurde, sagt ein NexQ-Update das.

### „Etwas, das diese Antwort genutzt hat, wurde aus diesem Arbeitsbereich verschoben“ {#something-this-answer-used-was-moved-out-of-this-workspace}

Sie haben ein Meeting verschoben oder gelöscht, eine Datei herausgenommen oder geändert, was der Arbeitsbereich nutzt, während die Antwort geschrieben wurde oder kurz danach. Die Antwort wurde gestoppt und entfernt, und nur Ihre Frage bleibt. Klicken Sie auf **Erneut fragen**. Siehe [Chat im Arbeitsbereich](workspace-chat.md#when-something-an-answer-used-leaves-the-workspace).

### „Eine Live-Antwort hatte Vorrang“ {#a-live-answer-took-priority}

Ein Meeting läuft, und seine Live-Antwort brauchte denselben lokalen Server (Ollama, LM Studio oder einen lokalen eigenen Server) wie Ihre Chat-Antwort. Klicken Sie auf **Erneut versuchen**, wenn die Live-Antwort fertig ist, oder nutzen Sie für den Chat einen anderen Anbieter.

### Dem Meeting-Fenster fehlt ein Bereich {#the-meeting-window-lost-a-panel}

Öffnen Sie **Layout** im Meeting-Fenster und haken Sie den Bereich unter **Bereiche** an. Ein verborgener Bereich ist nicht verloren. **Auf Klassisch zurücksetzen** bringt die Standardanordnung zurück. Ist **Layout gesperrt** an, entsperren Sie es zuerst. Siehe [Layout des Meeting-Fensters](meeting-layout.md).

### Meiner Stimme folgen ist nicht verfügbar oder verliert die Stelle {#follow-my-voice-is-unavailable-or-loses-the-place}

Der Bereich sagt, warum es nicht verfügbar ist: ein Meeting vor Ort, ein stummgeschaltetes Mikrofon oder keine Spracherkennung für Ihre Seite. Verliert es Ihre Stelle, scrollen Sie dorthin, wo Sie sind, und es findet wieder an. Siehe die [ehrlichen Grenzen](talking-points.md#honest-limits).

### Live-Notizen oder das Briefing angehalten {#live-notes-or-the-brief-paused}

- **Weiter Notizen machen?** oder **Das Briefing weiterlaufen lassen?** bedeutet, dass das Limit erreicht wurde. Wählen Sie **Weitermachen** oder **Beenden**. Siehe [Live-Notizen und das Briefing](live-notes-and-brief.md#cost-and-the-limit).
- **Notizen angehalten** oder **Notizen beendet** (und **Das Briefing wurde angehalten** oder **Das Briefing wurde beendet**) mit einem Grund bedeutet, dass das Modell nicht antworten konnte: ein fehlender Schlüssel, ein Tariflimit oder ein Server, der nicht läuft. Klicken Sie auf **Modell ändern**, dann auf **Erneut versuchen** oder **Notizen neu starten**.
- **Nicht abgedeckt: 2:00 bis 40:00** bedeutet, dass ein Teil des Gesprächs die Notizen nie erreicht hat (die Notizen standen auf manuell, oder die letzte Aktualisierung ist fehlgeschlagen oder hat zu lange gedauert). Klicken Sie auf **Notizen aktualisieren**, im Bereich oder auf der Registerkarte **Notizen** des Meetings: Ein Klick deckt alles ab, innerhalb des Limits. Haben die Notizen am Limit aufgehört, hebt **Weitermachen** es an und deckt den Rest ab. Steht dort **Nicht aktualisiert**, wird der Grund genannt: ein anderes Meeting läuft live, das Limit wurde erreicht, oder es gibt nichts Neues hinzuzufügen. Die Überschrift der Notizen (zum Beispiel **Wegen eines Nutzungslimits beendet**) sagt, wie sie endeten.
- Eine Schaltfläche, die Sie erwarten, etwa **Fortsetzen** oder **Erneut versuchen**, wird nur gezeigt, wenn sie im aktuellen Zustand etwas bewirken kann.
- **Die Notizen verwenden jetzt (Anbieter) (online).** bedeutet, dass Ihr Modell auf Automatisch von einem Modell auf Ihrem PC (Ollama) zu einem Onlineanbieter gewechselt ist, das Transkript also jetzt online geht. Blenden Sie es aus, oder wählen Sie das Modell selbst unter **Einstellungen > Live-Notizen und Briefing**.
- **Die Zusammenfassung konnte nicht erstellt werden** auf der Registerkarte Zusammenfassung eines Meetings: Die automatische Zusammenfassung ist fehlgeschlagen (ein fehlender Schlüssel, ein Tariflimit oder ein Server, der nicht läuft). Beheben Sie die Ursache und klicken Sie dann auf **Erneut versuchen**. Nichts wiederholt sich von selbst.
- Das Briefing sagt **Das Briefing ist in diesem Arbeitsbereich ausgeschaltet.**, wenn der Schalter des Arbeitsbereichs aus ist. Schalten Sie ihn im Bereich Briefing ein. Dieser Schalter ist der einzige.

## Overlay-Probleme {#overlay-issues}

### Overlay wird nicht angezeigt {#overlay-not-showing}

**Problem**: Das Overlay-Fenster erscheint nicht, wenn Sie ein Meeting starten.

**Lösung**:

1. **Prüfen Sie, dass ein Meeting aktiv ist.** Das Overlay erscheint nur während eines aktiven Meetings. Drücken Sie zuerst `Ctrl+M`, um ein Meeting zu starten.
2. Drücken Sie `Ctrl+B`, um das Overlay-Fenster umzuschalten
3. Das Overlay ist eventuell außer Reichweite, zum Beispiel nachdem Sie einen Monitor abgesteckt haben. Nutzen Sie **Einstellungen > Allgemein > Fensterpositionen zurücksetzen** oder den Eintrag **Fenster auf diesen Bildschirm holen** im Menü des Infobereichs. Beide legen das Dashboard und das Meeting-Fenster zurück auf einen Bildschirm ([Einzelheiten](meeting-layout.md#where-the-windows-come-back))
4. Prüfen Sie die Windows-Taskleiste auf einen zweiten NexQ-Fenstereintrag: Das Overlay ist eventuell minimiert
5. Starten Sie NexQ neu. Das Overlay kommt dorthin zurück, wo es für die Monitore, die Sie jetzt haben, gespeichert war, innerhalb eines Bildschirms. Falls nicht, nutzen Sie das Zurücksetzen aus Schritt 3

### Overlay bleibt nicht im Vordergrund {#overlay-not-staying-on-top}

**Problem**: Das Overlay verschwindet hinter anderen Fenstern.

**Lösung**:

- Das Overlay ist standardmäßig als immer im Vordergrund konfiguriert. Bleibt es nicht oben, überschreiben das manche Vollbildanwendungen eventuell
- Versuchen Sie, Ihre Meeting-Anwendung im Fenstermodus statt im Vollbild auszuführen
- Prüfen Sie unter macOS, dass **NexQ im Vordergrund halten** eingeschaltet ist: Das Meeting-Fenster schwebt dann auch über Vollbild-Apps, und NexQ hat kein Dock-Symbol, solange es angezeigt wird
- Prüfen Sie, dass keine andere Anwendung, die immer im Vordergrund bleibt, um die oberste Position konkurriert

**Unter Linux mit Wayland** (der Standard bei GNOME und KDE Plasma) können Apps sich nicht selbst im Vordergrund halten: Wayland bietet einer App keine Möglichkeit, das zu verlangen, daher rutscht das Overlay hinter das Fenster, auf das Sie klicken. Unter X11 bleibt es oben. Ihr Desktop kann es stattdessen dort halten:

- **GNOME**: Klicken Sie auf das Meeting-Fenster, drücken Sie `Alt+Space` und wählen Sie **Immer im Vordergrund**. GNOME merkt es sich für dieses Fenster, bis Sie NexQ beenden.
- **KDE Plasma**: Klicken Sie auf das Meeting-Fenster, drücken Sie `Alt+F3` und wählen Sie **Über anderen halten**. Um es über Meetings hinweg so zu halten, öffnen Sie dasselbe Menü und wählen **Weitere Aktionen > Spezielle Fenstereinstellungen konfigurieren…**, dann **Eigenschaft hinzufügen… > Über anderen Fenstern halten** und stellen es auf **Erzwingen**. Die Regel passt auf die Fensterklasse von NexQ; um sie auf das Meeting-Fenster zu beschränken, passen Sie zusätzlich auf den Fenstertitel `NexQ Overlay`.

### Bei Bildschirmfreigabe ausblenden unter Linux {#hide-from-screen-share-on-linux}

**Problem**: Bei Bildschirmfreigabe ausblenden ist unter Linux ausgegraut, oder NexQ ist trotzdem zu sehen, wenn Sie Ihren Bildschirm teilen.

Unter Linux kann eine App ihr eigenes Fenster nicht vor einer Bildschirmfreigabe verbergen: Der Desktop entscheidet, was in eine Aufnahme kommt, es hängt also von Ihrem ab. **Einstellungen > Allgemein** sagt, was Ihrer kann.

- **KDE Plasma 6.6 oder neuer (Wayland)**: unterstützt. NexQ bittet KWin, seine Fenster aus Bildschirmfreigaben, Aufnahmen und Screenshots herauszuhalten, genau wie **Von Screenshots und Bildschirmaufnahmen ausblenden** im Fenstermenü (`Alt+F3 > Weitere Aktionen`).
- **KDE Plasma vor 6.6**: Aktualisieren Sie Plasma, oder teilen Sie ein einzelnes Fenster statt des ganzen Bildschirms.
- **GNOME**: GNOME bietet das Apps noch nicht an. Teilen Sie ein einzelnes Fenster (Ihren Browser oder die Meeting-App) statt des ganzen Bildschirms, und NexQ bleibt außen vor.
- **Hyprland**: Fügen Sie Ihrer Konfiguration eine Fensterregel für NexQ mit `no_screen_share` hinzu (Hyprland 0.52 und neuer; `noscreenshare` in 0.50 und 0.51). `hyprctl clients` zeigt die Klasse, auf die Sie passen müssen. Hyprland zeichnet die Fenster von NexQ dann in einer Freigabe als schwarze Kästen.
- **X11-Sitzungen**: nicht möglich: Jede App kann unter X11 den ganzen Bildschirm aufnehmen. Nutzen Sie eine Wayland-Sitzung, oder teilen Sie ein einzelnes Fenster.

## Leistungsprobleme {#performance-issues}

### Hohe CPU-Auslastung {#high-cpu-usage}

**Problem**: NexQ nutzt übermäßig viel CPU und bremst das System.

**Lösung**:

- **Lokale Whisper-STT** ist die häufigste Ursache. Wechseln Sie zu einem Cloud-STT-Anbieter (Web Speech API, Deepgram oder Groq), um die CPU-Last deutlich zu senken
- **Lokale LLMs** (Ollama mit großen Modellen) können beim Erzeugen ebenfalls CPU-intensiv sein. Erwägen Sie einen Cloud-LLM-Anbieter für geringeren Ressourcenverbrauch
- Schließen Sie die Seitenleiste KI-Aufrufprotokoll, wenn Sie kein Echtzeit-Debugging der Aufrufe brauchen
- Verkürzen Sie in den Einstellungen die Dauer des Kontextfensters, um weniger Transkriptdaten an das LLM zu senden

### Hoher Speicherverbrauch {#high-memory-usage}

**Problem**: Der Speicherverbrauch von NexQ wächst bei langen Meetings mit der Zeit.

**Lösung**:

- Lange Meetings sammeln Transkriptabschnitte im Speicher an. Das ist erwartetes Verhalten
- Beenden und starten Sie Meetings bei sehr langen Sitzungen (über 4 Stunden) zwischendurch neu
- Entfernen Sie Dokumente, die Sie nicht mehr brauchen, aus der Bibliothek Ihrer Arbeitsbereiche
- Bei lokalem RAG verbraucht der Embedding-Index Speicher im Verhältnis zur Dokumentgröße

## Daten und Speicher {#data-and-storage}

### Wo werden meine Daten gespeichert? {#where-is-my-data-stored}

NexQ speichert alle Daten im App-Datenverzeichnis:

```
%APPDATA%\com.nexq.app\
```

Unter macOS: `~/Library/Application Support/com.nexq.app/`

Unter Linux: `~/.local/share/com.nexq.app/`

Dazu gehören:
- Die SQLite-Datenbank `nexq.db` (Arbeitsbereiche, Meetings, Transkripte, Chats, Notizen, KI-Interaktionen)
- `nexq-before-workspaces.db`, eine Sicherheitskopie, die einmal beim ersten Upgrade auf Arbeitsbereiche angelegt wurde. Sie wird nach 14 Tagen gelöscht ([Einzelheiten](workspaces.md#what-happens-when-you-upgrade))
- Einstellungsdateien: `config.json`, `nexq-settings.json` und `translation-config.json`, jeweils mit einer `.bak`-Kopie
- Heruntergeladene STT-Modelle (Unterverzeichnis `models/`)
- Audioaufnahmen, wenn die Aufnahme aktiviert ist (Unterverzeichnis `recordings/`)
- Kopien der Dokumente, die Sie der Bibliothek hinzufügen (Unterverzeichnis `context/`)
- RAG-Index und Embeddings

Bis Version 3.7 hielten macOS und Linux Aufnahmen in `~/.config/com.nexq.app/recordings` und Bibliotheksdokumente in `~/.nexq/context`. Eine neuere Version verschiebt sie beim ersten Start in den Datenordner. Lässt sich eine Datei nicht verschieben, bleibt sie, wo sie war, und NexQ versucht es beim nächsten Start erneut; bis sie verschoben ist, kann diese Aufnahme in NexQ nicht abgespielt werden (nichts wird gelöscht).

### Einstellungen wiederhergestellt oder zurückgesetzt {#settings-restored-or-reset}

**Problem**: Nach dem Start von NexQ sagt ein Hinweis **Einstellungen wiederhergestellt** oder **Einige Einstellungen wurden zurückgesetzt**.

**Was passiert ist**: NexQ prüft seine Einstellungsdateien bei jedem Start. Kann eine Datei nicht gelesen werden (zum Beispiel weil der PC beim Schreiben den Strom verlor), ersetzt NexQ sie nie stillschweigend durch Standardwerte.

- Es legt die beschädigte Datei als `config.json.corrupt-` gefolgt von einer Nummer beiseite (ebenso bei den beiden anderen Dateien). Die neuesten drei bleiben erhalten.
- Hat es eine gute Kopie (`config.json.bak`, beim Start und etwa alle 10 Minuten aus einer gültigen Datei aufgefrischt), spielt es diese zurück. Der Hinweis sagt **Einstellungen wiederhergestellt** und „NexQ hat die letzte gute Kopie zurückgelegt“. Änderungen der letzten paar Minuten können verloren gehen.
- Gibt es keine gute Kopie, beginnt diese Datei mit den Standardwerten. Der Hinweis sagt **Einige Einstellungen wurden zurückgesetzt** und nennt, welche Einstellungen: Ihre Einstellungen (`config.json`), Ihre Update-Einstellungen oder Ihre Übersetzungseinstellungen. Eventuell sehen Sie die Ersteinrichtung erneut.

Der Hinweis nennt die beschädigte Datei und bleibt, bis Sie ihn schließen.

**Lösung**:

- Wurden Einstellungen wiederhergestellt, prüfen Sie, dass Anbieter, Spracherkennung und Hotkeys Ihren Erwartungen entsprechen.
- Wurden sie zurückgesetzt, richten Sie Ihren Anbieter und Ihre Spracherkennung erneut ein. API-Schlüssel liegen in der Windows-Anmeldeinformationsverwaltung, nicht in diesen Dateien, gehen also nicht verloren.
- Ihre Notizordner und Werkzeuge werden in der Bibliothek eines Arbeitsbereichs eventuell als **Fehlt** angezeigt, bis Sie sie erneut hinzufügen. Ihr Platz in Ihren Arbeitsbereichen bleibt erhalten.
- Behalten Sie die Datei mit `.corrupt-`, bis Sie sicher sind, dass nichts fehlt. Wiederholt sich ein Problem, [melden Sie es](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml) mit Ihrem Protokoll.

### API-Schlüssel {#api-keys}

API-Schlüssel werden in der **Windows-Anmeldeinformationsverwaltung** gespeichert, nicht in Dateien. Sie können sie über Windows-Einstellungen > Anmeldeinformationsverwaltung oder über den Einstellungsbereich von NexQ einsehen oder entfernen. Beim Deinstallieren von NexQ bleiben sie erhalten, außer Sie haken im Deinstallationsprogramm **Also delete my meetings, recordings, settings and API keys** an. Dieses Kästchen löscht auch Ihre Meetings, Aufzeichnungen und Einstellungen, und das lässt sich nicht rückgängig machen.

## Protokolle für einen Fehlerbericht sammeln {#collecting-logs-for-a-bug-report}

NexQ (ab v2.27) schreibt eine Protokolldatei auf Ihren Computer. Sie hält fest, was die App getan hat: geöffnete Audiogeräte, STT-Verbindungen, Fehler und wie viele Transkriptzeilen jede Seite erzeugt hat. Sie enthält nie den Text Ihres Transkripts, und API-Schlüssel werden automatisch entfernt.

### Schneller Weg: das aktuelle Protokoll kopieren {#quick-way-copy-the-recent-log}

1. Öffnen Sie **Einstellungen → Info → Diagnose**.
2. Klicken Sie auf **Aktuelles Protokoll kopieren**.
3. Fügen Sie es in das Feld **Logs** des [Fehlerberichts](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml) ein.

### Die ganze Datei anhängen {#attach-the-whole-file}

Klicken Sie im selben Abschnitt auf **Protokollordner öffnen** und ziehen Sie `nexq.log` in den Fehlerbericht. Der Ordner ist:

| Windows | macOS | Linux |
|---|---|---|
| `%LOCALAPPDATA%\com.nexq.app\logs\` | `~/Library/Logs/com.nexq.app/` | `~/.local/share/com.nexq.app/logs/` |

Ältere Protokolle werden als `nexq.1.log` bis `nexq.4.log` aufbewahrt; der Ordner wächst nie über etwa 20 MB.

### Bei schwer reproduzierbaren Problemen {#for-hard-to-reproduce-problems}

1. Schalten Sie **Ausführliche Protokollierung** unter Einstellungen → Info → Diagnose ein.
2. Reproduzieren Sie das Problem (starten Sie zum Beispiel ein Meeting und sprechen Sie 30 Sekunden).
3. Kopieren Sie das aktuelle Protokoll oder hängen Sie `nexq.log` an und schalten Sie die ausführliche Protokollierung dann wieder aus.

### Während eines Meetings {#during-a-meeting}

Das **Dev-Protokoll** zeigt dieselben STT- und Audiomeldungen live: Drücken Sie im Meeting-Fenster `Ctrl+Shift+L` (oder klicken Sie auf das Terminal-Symbol). Ein Screenshot davon hilft, wenn die Protokolldatei nicht verfügbar ist, zum Beispiel bei Versionen vor v2.27.

Sehen Sie ein Protokoll durch, bevor Sie es öffentlich posten: Dateinamen, Gerätenamen und Fehlermeldungen von Anbietern können darin vorkommen.

## Brauchen Sie weitere Hilfe? {#still-need-help}

Wenn Ihr Problem hier nicht behandelt wird, helfen vielleicht diese Leitfäden:

- [Leitfaden Audio-Einrichtung](audio-setup.md): Detaillierte Konfiguration und Fehlersuche für Audiogeräte
- [Leitfaden KI-Anbieter](ai-providers.md): Einrichtung, Vergleich und Konfiguration von Anbietern
- [Context Intelligence (RAG) nutzen](rag-context.md): Probleme beim Laden und Indizieren von Dokumenten
- [Arbeitsbereiche](workspaces.md): Arbeitsbereiche, die Bibliothek und das Upgrade
- [Chat im Arbeitsbereich](workspace-chat.md): Fragen über Meetings und Dateien hinweg
- [Erste Schritte](getting-started.md): Anleitung zur Ersteinrichtung
