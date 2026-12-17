---
sourceHash: a33b8721d922
sidebarLabel: Aufnahme importieren
description: Eine Aufnahme vom Handy oder aus einem Videoanruf in NexQ importieren und als Meeting mit Transkript, Sprechern und Zusammenfassung speichern.
---

# Ein Meeting aus einer Aufnahme hinzufügen {#add-a-meeting-from-a-recording}

Eine Aufnahme von Ihrem Handy, aus einer Sprachmemo-App oder die eigene Aufnahmedatei eines Videoanrufs kann in NexQ zu einem vergangenen Meeting werden. Es bekommt ein Transkript, Sprecher, eine Zusammenfassung und das Audio, wie ein Meeting, das Sie in NexQ abgehalten haben. Sie können es dann durchsuchen, im [Chat im Arbeitsbereich](workspace-chat.md) danach fragen und es bearbeiten.

## Eine Aufnahme hinzufügen {#add-a-recording}

Es gibt zwei Wege zu beginnen:

- **Aufnahme hinzufügen** in der Meeting-Liste eines Arbeitsbereichs. Das öffnet **Meeting aus einer Aufnahme hinzufügen**.
- **Eine Datei ablegen** auf dem NexQ-Fenster. Eine Audio- oder Videodatei öffnet denselben Dialog mit bereits gewählter Datei. Legen Sie mehrere ab, öffnet sich die erste, und NexQ sagt, dass Sie die anderen danach hinzufügen sollen. Dokumente, die Sie ablegen, gehen weiterhin in die [Bibliothek](library.md) des Arbeitsbereichs.

Im Dialog:

1. Klicken Sie auf **Aufnahme auswählen** oder nutzen Sie die, die Sie abgelegt haben. NexQ zeigt ihre Länge, ihr Format und ihre Größe.
2. Legen Sie den **Titel** fest (optional: Bleibt er leer, wird der Dateiname verwendet) und **Aufgenommen am**. Das Datum stammt aus den Metadaten der Datei oder sonst aus dem Zeitpunkt, an dem die Datei zuletzt gespeichert wurde. Ändern Sie es, wenn Sie es besser wissen. Ein Datum, das mehr als einen Tag in der Zukunft liegt, wird abgelehnt.
3. Wählen Sie den **Arbeitsbereich** (der geöffnete ist vorgewählt) und die **Sprache** der Aufnahme. Sie startet mit Ihrer Transkriptionssprache oder mit **Automatisch erkennen**.
4. Wählen Sie unter **Transkribieren mit**, wer transkribiert. Klicken Sie auf **Meeting hinzufügen**.

Jeder Import erzeugt ein neues Meeting. Eine Aufnahme wird nie zu einem Meeting hinzugefügt, das Sie schon haben. Um die Aufnahme eines gespeicherten Meetings erneut zu transkribieren, siehe [Transkriptversionen](transcript-versions.md).

## Was gelesen wird {#what-it-reads}

NexQ liest WAV, MP3, AAC und M4A, ALAC, FLAC, Ogg Vorbis und Opus sowie das Audio von MP4-, MKV- und WebM-Videodateien (die erste Tonspur). Die Dateiauswahl listet auch einige weitere Endungen, etwa WMA und AMR. Lässt sich eine Datei nicht lesen, sagt NexQ, was es lesen kann.

Eine Datei auf einer Netzwerkfreigabe wird abgelehnt („Wählen Sie eine Datei von einem Laufwerk dieses PCs, nicht von einer Netzwerkfreigabe oder einem Gerätepfad.“). Um sie zu importieren, kopieren Sie sie auf diesen PC oder ordnen Sie die Freigabe zuerst einem Laufwerksbuchstaben zu.

Die längste Aufnahme ist **6 Stunden**. Es gibt keine Grenze für die Dateigröße, nur für die Länge. Eine längere wird mit einer Meldung abgelehnt.

## Wer transkribiert {#who-transcribes-it}

Der Dialog listet jede Engine auf, die eine Datei annehmen kann. Dienste, die nur live funktionieren, etwa Web Speech, Windows Speech, Azure und Cartesia, werden nicht aufgeführt.

| Engine | Wohin das Audio geht | Sprecher |
|---|---|---|
| **Deepgram** (nova-3, sofern Sie in den Einstellungen kein anderes Modell gewählt haben) | Wird an Deepgram gesendet | Unterschieden: „Sprecher 1“, „Sprecher 2“ |
| **Groq** Whisper | Wird an Groq gesendet | Zunächst ein Sprecher (siehe unten) |
| **OpenAI** Whisper oder Ihr eigener Whisper-kompatibler Server | Wird an OpenAI oder an Ihren Server gesendet | Zunächst ein Sprecher (siehe unten) |
| **Ein Modell auf diesem PC**: Whisper (whisper.cpp), Parakeet, die ORT-Streaming-Modelle, sherpa-onnx | Bleibt auf diesem PC | Zunächst ein Sprecher (siehe unten) |

Jede Zeile sagt, ob das Audio auf diesem PC bleibt oder weggesendet wird, und ein Hinweis unter der Liste sagt es noch einmal, sobald Sie eine Cloud-Engine wählen. Eine Cloud-Engine braucht ihren Schlüssel in den Einstellungen, eine lokale ihr heruntergeladenes Modell. Eine Zeile, die sich nicht nutzen lässt, sagt, warum, zum Beispiel **Deepgram-Schlüssel in den Einstellungen hinzufügen**. Ein lokales Modell, das die gewählte Sprache nicht abdeckt, ist ebenfalls abgeblendet („Deckt Französisch nicht ab: Dieses Modell unterstützt nur Englisch.“). Einige sherpa-onnx-Modelle, etwa SenseVoice, brauchen außerdem das Offline-Spracherkennungsprogramm, das Sie in den Einstellungen herunterladen.

NexQ schlägt Ihnen eine Engine vor: die Engine, die Sie in Einstellungen > Audio und Geräte für „Andere“ nutzen, wenn sie eine Datei annehmen kann, sonst das beste auf diesen PC heruntergeladene Modell, sonst die erste eingerichtete Cloud-Engine. Ihre letzte Wahl wird gemerkt. Die Namen und Begriffe in Ihrem [Vokabular](vocabulary.md) werden an die Engines weitergegeben, die sie annehmen.

Kann die Engine Sprecher nicht unterscheiden, ist alles ein Sprecher mit dem Namen **Sprecher**. Benennen Sie ihn auf der Registerkarte „Sprecher“ des Meetings um oder lassen Sie NexQ die Stimmen auf diesem PC unterscheiden: Ist **Sprecher unterscheiden** unter Einstellungen > Sprecher und Personen an und das Stimmmodell heruntergeladen, startet es von selbst, sobald der Import gespeichert ist (ein zweiter Auftrag in der Liste, **Sprecher unterscheiden**), und das Ergebnis ist eine neue Transkriptversion namens **Speakers found on this PC**. Ist **Von mir benannte Personen erkennen** an, können Sie auf der Registerkarte „Sprecher“ des Meetings auch jederzeit **Personen erkennen** drücken: Es unterscheidet zuerst die Stimmen, wenn es noch keine gibt, und dann prüfen Sie, wer wer ist, bevor etwas gespeichert wird. Siehe [Sprecher in einem vergangenen Meeting](audio-setup.md#speakers-in-a-past-meeting).

Bei Deepgram endet eine Zeile dort, wo der Sprecher wechselt, auch mitten in dem, was Deepgram eine Äußerung nennt. Ein einzelnes Wort oder eine kurze Wendung unter einer halben Sekunde, die Deepgram mitten im Satz einer Person jemand anderem zuordnet, bleibt in der Zeile dieser Person, weil es weit öfter eine falsche Zuordnung als ein echter Sprecherwechsel ist.

## Fortschritt und Aufträge {#progress-and-jobs}

Ein Import ist ein Hintergrundauftrag. Sie können weiterarbeiten und den Dialog gleich nach dem Start schließen. Oben in der Meeting-Liste steht für jede laufende Aufnahme eine Zeile, für Importe und für erneut transkribierte Aufnahmen:

- **Die Datei wird gelesen**, dann **Wird transkribiert... 42 %**, dann **Meeting wird gespeichert**. **Abbrechen** stoppt es.
- Aufträge laufen nacheinander, in der Reihenfolge, in der Sie sie hinzugefügt haben.
- Schlägt er fehl, sagt die Zeile, warum, und hat **Erneut versuchen**. Das X entfernt sie aus der Liste. Eine Aufnahme ohne Sprache schlägt mit einer Meldung fehl, die das sagt.
- Wurde NexQ geschlossen, während ein Auftrag lief, steht in der Zeile **Unterbrochen**. Drücken Sie **Erneut versuchen**, um ihn neu zu starten. Ein Auftrag, der noch nicht begonnen hatte, läuft von selbst weiter.

Das Meeting erscheint in der Liste, wenn der Auftrag fertig ist. Titel, Zusammenfassung und die anderen Schritte nach dem Meeting laufen dann wie nach jedem Meeting, entsprechend Ihren Einstellungen.

Das Audio wird ebenfalls behalten, sodass das Meeting mit seinem Transkript abgespielt werden kann. Sein Transkript ist die Version **Imported**. Die [Aufbewahrung](configuration.md#keeping-recordings-and-transcripts) rechnet das Alter des Meetings ab dem Tag, an dem Sie es hinzugefügt haben, nicht ab dem Tag der Aufnahme.

### Während eines Live-Meetings {#during-a-live-meeting}

Eine Engine auf diesem PC belastet den Prozessor stark und **wartet deshalb, solange ein Meeting läuft**. Die Zeile sagt **Wartet auf das Ende Ihres Meetings**. Lief schon eine, als Sie ein Meeting gestartet haben, tritt sie beiseite und beginnt danach von vorn. Ein Import mit einer Cloud-Engine läuft während eines Meetings weiter, da das Transkribieren woanders stattfindet.

## Datenschutz {#privacy}

Bei einer lokalen Engine verlässt die Aufnahme Ihren PC nie. Bei einer Cloud-Engine wird die ganze Aufnahme zum Transkribieren an diesen Dienst gesendet (Deepgram bekommt sie in einem Stück; Groq und OpenAI bekommen sie in Stücken unter 20 MB). Prüfen Sie, ob Sie sie senden dürfen, und sagen Sie den Personen darauf Bescheid, wenn diese erwarten würden, informiert zu werden.

## Nächste Schritte {#next-steps}

- [Transkriptversionen](transcript-versions.md): ein gespeichertes Meeting erneut transkribieren und vergleichen
- [Ein Transkript bearbeiten](edit-transcripts.md): Zeilen des importierten Transkripts korrigieren
- [Anbieter wählen](ai-providers.md): die Engines einrichten
