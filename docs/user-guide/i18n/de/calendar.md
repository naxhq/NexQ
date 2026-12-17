---
sourceHash: c2a99db13690
sidebarLabel: Kalender
description: Google- oder Outlook-Kalender per geheimem Link in NexQ einbinden: Meetings erhalten den Namen des Termins, das nächste Meeting erscheint mit Teilnehmen.
---

# Kalender {#calendar}

NexQ kann Ihren Kalender lesen. Wenn ein Meeting startet, wird es nach dem Termin benannt und merkt sich, wer eingeladen war, und der Startbildschirm zeigt Ihr nächstes Meeting mit einer Schaltfläche **Teilnehmen**. Sie melden sich bei nichts an: Sie fügen den geheimen Link eines Kalenders ein.

Öffnen Sie **Einstellungen > Meeting > Kalender**. Jedes Bedienelement dort hat daneben eine Schaltfläche **i**, die erklärt, was es tut.

## Was es tut {#what-it-does}

- **Benennt das Meeting.** Starten Sie ein Meeting innerhalb von 15 Minuten vor dem Beginn eines Termins (oder während einer läuft), übernimmt das Meeting den Titel des Termins. Ein Titel, den Sie selbst eingetippt haben, wird nie ersetzt.
- **Merkt sich die Personen.** Die organisierende Person des Termins und die eingeladenen Personen werden mit dem Meeting gespeichert.
- **Zeigt, was als Nächstes ansteht.** Unter der Kopfzeile des Startbildschirms erscheint eine Zeile wie „Als Nächstes: Weekly sync um 14:00“, wenn ein Termin läuft oder innerhalb des nächsten Tages beginnt. **Teilnehmen** öffnet seinen Zoom-, Teams-, Google-Meet-, Webex-, GoTo-, Whereby- oder Jitsi-Link in Ihrem Browser. Es werden nur Links geöffnet, die aus Ihrem eigenen Kalender stammen.
- **Hilft der Meeting-Erkennung.** Wird eine Anruf-App erkannt und zeigt keinen Titel, kann die Meldung den Titel des gerade laufenden Termins anbieten.

NexQ sendet keine Erinnerungen und schreibt nicht in Ihren Kalender. Neue oder geänderte Termine erscheinen beim nächsten Lesen (siehe unten).

## Einen Kalender hinzufügen {#add-a-calendar}

1. Besorgen Sie sich den geheimen Link des Kalenders (siehe unten).
2. Fügen Sie ihn in **Kalenderlink** ein und drücken Sie **Hinzufügen** (oder die Eingabetaste).
3. NexQ liest ihn einmal, um ihn zu prüfen. Ist der Link falsch, sagt die Seite, warum, und nichts wird gespeichert. Funktioniert er, sehen Sie eine kurze maskierte Form wie `calendar.google.com/…cdef` und wann zuletzt aktualisiert wurde.

Sie können bis zu 5 Kalender hinzufügen. Um einen Link zu ändern, wählen Sie beim Kalender **Entfernen** und fügen den neuen Link ein. Die Seite zeigt einen gespeicherten Link nie wieder an.

### Google Calendar {#google-calendar}

Öffnen Sie Google Calendar im Web. Gehen Sie zu den Einstellungen, wählen Sie den Kalender unter „Einstellungen für meine Kalender“ und dann **Kalender integrieren**. Kopieren Sie die **Geheime Adresse im iCal-Format**.

### Outlook {#outlook}

Öffnen Sie Outlook im Web. Gehen Sie zu Einstellungen, Kalender, Freigegebene Kalender, **Kalender veröffentlichen**. Wählen Sie den Kalender und **Alle Details anzeigen**, wählen Sie **Veröffentlichen** und kopieren Sie dann den **ICS-Link**. Manche Organisationen schalten das Veröffentlichen ab. In diesem Fall gibt es keinen Link zum Einfügen.

Ein Link, der mit `webcal://` beginnt, funktioniert ebenfalls. NexQ liest ihn als `https://`. Einfache `http://`-Links werden abgelehnt, weil ein geheimer Link nicht im Klartext übertragen werden sollte.

## Auf dem neuesten Stand halten {#keeping-it-up-to-date}

NexQ liest jeden Link alle 15 Minuten und noch einmal, wenn Sie **Jetzt aktualisieren** drücken. Ein Lesevorgang, der nichts Neues findet, lädt nichts herunter (er fragt den Server, ob sich die Datei geändert hat). Der Zeitraum reicht von gestern bis zu den nächsten 7 Tagen. Wiederkehrende Termine (täglich, wöchentlich und so weiter), aus einer Serie entfernte Tage, verschobene Termine und Zeitzonen, auch Windows-Zonennamen wie „Eastern Standard Time“, werden alle verstanden. Eine Serie behält ihre Uhrzeit über einen Wechsel der Sommerzeit hinweg.

Schlägt ein Lesevorgang fehl, bleiben die zuletzt gültigen Termine erhalten, und die Statuszeile sagt, was passiert ist, zum Beispiel „Der Kalender ist nicht erreichbar. Zuletzt aktualisiert: 10:42“. „Der Kalenderlink funktioniert nicht mehr“ heißt, dass der Link auf Seiten des Kalenders zurückgesetzt oder entfernt wurde: Fügen Sie einen neuen ein.

## Datenschutz {#privacy}

- **Der Link ist geheim.** Wer ihn hat, kann diesen Kalender lesen. NexQ bewahrt ihn in der Windows-Anmeldeinformationsverwaltung auf (unter macOS im Schlüsselbund, unter Linux im Secret Service), nicht in Ihren Einstellungsdateien, und schreibt ihn nie in sein Protokoll oder in eine Fehlermeldung. Die Einstellungsseite zeigt immer nur eine maskierte Form.
- **Was Ihren Computer verlässt.** Nur die Anfrage nach der Kalenderdatei, über Ihre Netzwerkeinstellungen (einschließlich Proxy), an die Adresse, die Sie eingefügt haben. NexQ sendet keine Anmeldung und nichts über Sie oder Ihre Meetings.
- **Was gespeichert wird.** Die Termine werden für den oben genannten Zeitraum im Arbeitsspeicher gehalten. Ein Meeting, das nach einem Termin benannt wurde, behält Titel, Zeit, Personen und Teilnahmelink dieses Termins beim Meeting.
- **Wird der Link bekannt,** setzen Sie ihn in den Einstellungen des Kalenders zurück, entfernen Sie ihn dann hier und fügen Sie den neuen ein.

## Fehlerbehebung {#troubleshooting}

- **„Dieser Link führt nicht zu einem Kalender“.** Sie haben eine normale Seitenadresse eingefügt, nicht die geheime ICS-Adresse. Kopieren Sie den Link wie in den Schritten oben beschrieben.
- **„Die Kalenderdatei ist zu groß“.** NexQ liest Dateien bis 15 MB. Veröffentlichen Sie einen kleineren Kalender, zum Beispiel einen ohne Termine, die Jahre zurückliegen.
- **Keine Schaltfläche Teilnehmen.** Der Termin hat keinen Link, den NexQ erkennt. NexQ prüft den Ort, die Beschreibung und das Konferenzfeld des Termins.
- **Unter der Kopfzeile erscheint nichts.** Die Zeile zeigt nur einen Termin, der läuft oder innerhalb von 24 Stunden beginnt, und keine ganztägigen Termine oder Blöcke, die länger als 8 Stunden dauern.

Siehe auch [Meeting-Erkennung](meeting-detection.md) und [Erste Schritte](getting-started.md).
