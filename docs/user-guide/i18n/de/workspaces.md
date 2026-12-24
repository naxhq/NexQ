---
sourceHash: e3d8a35ef5af
sidebarLabel: Arbeitsbereiche
description: Arbeitsbereiche in NexQ: Meetings, Chats und Dateien pro Job, Kunde oder Kurs getrennt halten, Bibliothek, Standard-Arbeitsbereich, Archivieren und Löschen.
---

# Arbeitsbereiche {#workspaces}

Ein Arbeitsbereich ist ein benannter Ort für die Meetings, Chats und Dateien eines Jobs, eines Kunden oder eines Kurses. Jeder behält seine eigenen Meetings und Chats. Was die KI in einem Meeting oder Chat lesen kann, hängt vom Arbeitsbereich ab, zu dem er gehört, sodass die Dokumente eines Kunden nicht in den Antworten eines anderen Kunden auftauchen.

## Voraussetzungen {#prerequisites}

- NexQ ist installiert und läuft ([Erste Schritte](getting-started.md))
- Sonst nichts. Einen Arbeitsbereich haben Sie schon, er heißt **Allgemein**

## Der Hauptbildschirm {#the-main-screen}

Der Launcher öffnet sich mit Ihren Arbeitsbereichen. Er hat drei Teile:

- **Die Liste links.** Ihre Arbeitsbereiche, dann die Meetings des geöffneten, mit einem Suchfeld, das **Hier** oder **Überall** sucht. Jeder Arbeitsbereich hat ein kleines Wellenform-Symbol in seiner eigenen Farbe, sodass Sie sie auf einen Blick unterscheiden können.
- **Die Mitte.** Der Name des geöffneten Arbeitsbereichs, ein Balken für jedes seiner Meetings (höher heißt ein längeres Meeting; klicken Sie auf einen Balken, um es zu öffnen; die 60 neuesten sind einzelne Balken, ältere werden pro Monat zu einem Balken zusammengefasst, benannt etwa „12 frühere Meetings“), die Schaltfläche **Meeting starten** und der [Chat im Arbeitsbereich](workspace-chat.md).
- **Die Bibliothek rechts.** Die Dokumente, Ordner und Werkzeuge, die dieser Arbeitsbereich nutzt, seine Anweisungen, seine [Gesprächspunkte](talking-points.md) und sein Gedächtnis.

Wie viel Sie sehen, hängt von der Breite des Fensters ab:

| Breite | Was Sie bekommen |
|-------|--------------|
| 1100 px oder mehr | Alle drei Teile nebeneinander |
| 820 bis 1099 px | Die Bibliothek schiebt sich ein, wenn Sie auf **Bibliothek** klicken (oder `Ctrl+Shift+Y` drücken) |
| Unter 820 px | Die Liste schrumpft auf die Symbole. Fahren Sie über ein Symbol, um den Namen zu sehen |

Der Launcher öffnet sich mit 1180 mal 740 Pixeln oder mit 92 Prozent Ihres Bildschirms, wenn der kleiner ist. Er merkt sich Größe und Position, und das Meeting-Fenster tut dasselbe.

## Frühere Meetings lesen {#read-past-meetings}

Klicken Sie auf ein früheres Meeting oder setzen Sie den Fokus auf seine Zeile und drücken Sie `Enter`. Das Meeting öffnet sich neben der Liste, und seine Zeile ist hervorgehoben. Die Bibliothek ist ausgeblendet, während Sie lesen. Wählen Sie eine andere Zeile, um das Meeting zu wechseln, oder kehren Sie mit dem Zurück-Pfeil in der Kopfzeile des Meetings zum Arbeitsbereich zurück. In Fenstern, die schmaler als 820 px sind, holen Sie die Liste mit der Meetings-Schaltfläche links hervor.

Wenn Sie die Größe des Fensters ändern oder den Trenner ziehen, behält NexQ die ausgewählte Transkriptzeile oder den aktuellen Suchtreffer nach Möglichkeit an Ort und Stelle. Ohne Auswahl nimmt es eine Zeile nahe der Mitte des sichtbaren Transkripts.

## Allgemein {#general}

Den Arbeitsbereich **Allgemein** gibt es immer. Er kann nicht gelöscht oder archiviert werden. Bevor Sie einen weiteren Arbeitsbereich anlegen, liegt alles, was Sie haben, darin.

## Einen Arbeitsbereich erstellen {#create-a-workspace}

1. Klicken Sie in der Liste neben **Arbeitsbereiche** auf **+** oder drücken Sie `Ctrl+Shift+N`. **Neuer Arbeitsbereich** auf der Seite **Alle Arbeitsbereiche** tut dasselbe.
2. Füllen Sie das Formular aus:

| Feld | Was es tut |
|-------|--------------|
| **Starten mit** | **Leer** oder ein beliebiger Arbeitsbereich, den Sie schon haben (archivierte stehen zuletzt). Wählen Sie einen, füllt sich das Formular daraus, und **Mitnehmen** erscheint (siehe [Mit einem anderen Arbeitsbereich beginnen](#start-from-another-workspace)) |
| **Name** | Bis zu 60 Zeichen. Zwei Arbeitsbereiche können nicht denselben Namen haben |
| **Farbe** | Färbt sein Symbol. Sie dient nur dazu, Arbeitsbereiche zu unterscheiden |
| **Wofür ist er da** | Eine optionale Zeile (160 Zeichen), die unter dem Namen steht |
| **Anweisungen für die KI** | Wie hier zu arbeiten ist: wer die Personen sind, worauf der Fokus liegt, der Ton. Wird in jedem Meeting und Chat dieses Arbeitsbereichs gelesen, nach Ihren allgemeinen Anweisungen |
| **Beginnt als** | Das Szenario, das Meetings nutzen, wenn Sie sie hier starten. Lassen Sie es auf **Keine Voreinstellung, meine übliche verwenden**, um Ihr übliches zu nutzen |
| **Allgemein auch verwenden** | Lässt diesen Arbeitsbereich auch die Dateien und Werkzeuge von Allgemein nutzen. Bei einem neuen Arbeitsbereich aus. Die Zeile darunter sagt, wie viele Dateien und Werkzeuge Allgemein hat |
| **Getrennt halten** | Trennt diesen Arbeitsbereich von allen anderen (siehe [Was zwischen Arbeitsbereichen geteilt wird](#what-is-shared-between-workspaces)) |
| **Als Standard festlegen** | Macht diesen zum Arbeitsbereich, in dem Meetings starten, wenn Sie keinen gewählt haben |

3. Klicken Sie auf **Arbeitsbereich erstellen**. Er öffnet sich sofort.

Um das später zu ändern, klicken Sie oben im Arbeitsbereich auf **Arbeitsbereich bearbeiten** oder öffnen Sie **Einstellungen** im Menü **...** seiner Zeile.

### Das Zeilenmenü {#the-row-menu}

Jeder Arbeitsbereich hat in der Liste und auf der Seite **Alle Arbeitsbereiche** ein Menü **...**:

- **Einstellungen**
- **Oben anheften** oder **Lösen**
- **Als Standard festlegen**
- **Duplizieren** (öffnet **Neuer Arbeitsbereich**, schon mit diesem als Ausgangspunkt)
- **Archivieren** oder **Zurückholen**
- **Löschen**

**Alle anzeigen** (über der Liste) öffnet **Alle Arbeitsbereiche**, eine Seite mit Suche, Sortierung (**Meine Reihenfolge**, **Name**, **Letzte Aktivität**, **Die meisten Meetings**), **Nach oben** und **Nach unten** bei **Meine Reihenfolge** und einem Schalter für archivierte Arbeitsbereiche.

Drücken Sie irgendwo im Launcher `Ctrl+Shift+O` oder klicken Sie oben auf den Namen des Arbeitsbereichs, um durch Eintippen eines Namensteils zu einem anderen Arbeitsbereich zu springen.

## Der Standard-Arbeitsbereich {#the-default-workspace}

Ein Arbeitsbereich ist der Standard. Anfangs ist es Allgemein. Meetings landen darin, wenn Sie sie starten, ohne einen Arbeitsbereich zu wählen:

- Die Tastenkombination `Ctrl+M`
- Das Menü des Symbols im Infobereich
- Die Meldung der Anruf-Erkennung, sofern Sie dort nicht einen anderen Arbeitsbereich wählen

Wenn Sie im Launcher auf **Meeting starten** drücken, öffnet sich zuerst ein Einrichtungsdialog. Er schlägt den geöffneten Arbeitsbereich vor. Von oben nach unten enthält er:

1. **Arbeitsbereich** und darunter **Auch verwenden** (nur wenn Sie mehr als einen Arbeitsbereich haben). Bei mehr als sechs Arbeitsbereichen ist **Arbeitsbereich** ein durchsuchbares Feld statt einer Reihe von Schaltflächen
2. **Szenario**
3. **Audiomodus**
4. **Audio aufnehmen**
5. **Diese Einstellungen für das nächste Mal merken**
6. **Meeting starten**

Haben Sie Einstellungen gemerkt, öffnet sich der Dialog kompakt: eine Zeile mit Abzeichen (Audiomodus, Arbeitsbereich, Szenario) und eine Schaltfläche **Meeting starten**, mit **Einstellungen ändern**, um die vollständige Liste zu öffnen. Das Abzeichen des Arbeitsbereichs sagt **Ändern**; ein Klick darauf öffnet die vollständige Liste. Die Meldung der Anruf-Erkennung hat aus demselben Grund eine Schaltfläche für den Arbeitsbereich.

Das Szenario kommt aus dem ersten der folgenden, das zutrifft:

1. Dem, das Sie für dieses Meeting gewählt haben
2. Dem **Beginnt als** des Arbeitsbereichs
3. Ihrem üblichen: dem Szenario, das Sie mit **Diese Einstellungen für das nächste Mal merken** gemerkt haben, oder **Starten als** in den Einstellungen der Anruf-Erkennung, wenn ein Anruf über deren Meldung startet
4. Dem **Aktiven Szenario** in den Einstellungen unter KI-Szenarien (Team-Meeting, bis Sie ein anderes wählen). Damit starten `Ctrl+M` und das Symbol im Infobereich, wenn nichts davon zutrifft

Ein Meeting zu starten ändert das **Aktive Szenario** nie: Ein als Interview gestartetes Meeting macht Interview nicht zum Standard des nächsten.

Nichts ändert das Szenario eines Meetings, das schon läuft.

Um den Standard zu ändern, wählen Sie bei einem anderen Arbeitsbereich **Als Standard festlegen**. Der Standard-Arbeitsbereich kann nicht archiviert oder gelöscht werden, bis ein anderer seinen Platz einnimmt.

## Meetings in keinem Arbeitsbereich {#meetings-in-no-workspace}

**Ein Arbeitsbereich, den es nicht mehr gibt.** Wurde der Arbeitsbereich, in dem ein Meeting starten soll, archiviert, gelöscht oder lässt sich nicht lesen, legt NexQ das Meeting nicht woanders ab, denn das würde Material nutzen, das Sie nicht gewählt haben. Das Meeting startet **in keinem Arbeitsbereich abgelegt** und nutzt kein Material von irgendjemandem. Ein Hinweis sagt das, und die Schaltfläche für den Arbeitsbereich im Meeting-Fenster zeigt **Kein Arbeitsbereich**. Wählen Sie über diese Schaltfläche einen aus, um es abzulegen. Bis dahin kann es auch keine anderen Arbeitsbereiche mitnutzen.

**Nicht abgelegt.** Meetings in keinem Arbeitsbereich werden unter **Nicht abgelegt** gesammelt: eine Zeile in der Liste links (mit ihrer Anzahl) und eine Zeile auf der Seite **Alle Arbeitsbereiche**. Beide erscheinen nur, wenn es mindestens eines gibt. Die Seite listet sie auf, die neuesten zuerst, mit einem Suchfeld, sobald es mehr als fünf sind. **Ablegen in…** bei einem Meeting verschiebt es in einen Arbeitsbereich, den Sie wählen, und **Alle ablegen in…** verschiebt alle in einen Arbeitsbereich. Das Ablegen ist der Normalfall und folgt daher [den Regeln für das Verschieben eines Meetings](#move-a-meeting).

## Was in einem Arbeitsbereich liegt {#what-is-in-a-workspace}

Der Bereich **Bibliothek** listet auf, was die KI in diesem Arbeitsbereich nutzen kann. Jede Zeile zeigt den Namen, den Sie vergeben haben, welche Art es ist (**Dokument**, **Ordner** oder **Werkzeug**) und seinen Zustand in Worten.

### Dokumente hinzufügen {#add-documents}

Klicken Sie oben in der Bibliothek auf **Hinzufügen** oder nutzen Sie **Dateien auswählen** unter der Liste. Sie können auch Dateien auf dem Fenster ablegen. NexQ liest PDF-, Text-, Markdown-, Word- und Excel-Dateien (`.xlsx`). Eine Datei, die Sie hier hinzufügen, gehört zu diesem Arbeitsbereich. **Text als Notiz einfügen** speichert das, was Sie einfügen, als Markdown-Dokument.

Nutzen Sie die lokale Wissensdatenbank (siehe [Context Intelligence nutzen](rag-context.md)), werden neue Dokumente dafür automatisch indexiert.

### Einen Ordner hinzufügen {#add-a-folder}

Wählen Sie **Hinzufügen > Ordner** und einen Ordner, zum Beispiel einen Notiz-Vault. Die KI liest ihn, ändert ihn aber nie. Ein Ordner in der Bibliothek wird genutzt: NexQ liest ihn und hält ihn selbst auf dem neuesten Stand (siehe [Ordner](#folder-text-search)). Nehmen Sie ihn aus der Bibliothek, um ihn nicht mehr zu nutzen.

### Ein Werkzeug (MCP-Server) hinzufügen {#add-a-tool-mcp-server}

Wählen Sie **Hinzufügen > Werkzeug (MCP-Server)** und folgen Sie dem Formular. Der Server kommt zur Bibliothek und zu diesem Arbeitsbereich zugleich. Schalter für Werkzeuge und geheime Werte bleiben unter **Einstellungen > Persönliche Quellen**. Nutzen Sie **In den Einstellungen verwalten** in einer Zeile, um dorthin zu gelangen.

### Etwas wiederverwenden, das Sie schon hinzugefügt haben {#reuse-something-you-already-added}

Alles gibt es nur einmal in der **Bibliothek**, und Arbeitsbereiche verweisen darauf. Um eine Datei, einen Ordner oder ein Werkzeug in einem anderen Arbeitsbereich zu nutzen, wählen Sie **Hinzufügen > Aus der Bibliothek: Dateien, Notizen, Ordner, Werkzeuge**, haken Sie an, was Sie wollen, und klicken Sie auf **Hinzufügen**. Nichts wird kopiert.

### Was Sie mit einer Zeile tun können {#what-you-can-do-with-a-row}

- **Umbenennen.** Klicken Sie auf den Namen. Ihr Name ist nur eine Bezeichnung; die Datei behält ihren eigenen. Ein Ordner oder Werkzeug, dessen Eintrag fehlt, erscheint als **Ein entfernter Ordner** oder **Ein entferntes Werkzeug**, nie als Code.
- **Ein Dokument anheften.** Ein angeheftetes Dokument wird jeder Antwort im Chat des Arbeitsbereichs zuerst angeboten, bis zu einem Viertel dessen, was eine Antwort fassen kann.
- **Aus diesem Arbeitsbereich entfernen.** Die Bibliothek behält es, und andere Arbeitsbereiche nutzen es weiter.
- **Aus der Bibliothek entfernen** (Dokumente). Es verlässt jeden Arbeitsbereich, der es nutzt, und sein Index wird entfernt. Die Datei auf Ihrer Festplatte wird nicht berührt.
- **Erneut indizieren** (Dokumente, wenn die lokale Wissensdatenbank an ist).

Der Zustand in einer Zeile ist einer der folgenden:

| Was Sie sehen | Was es bedeutet |
|--------------|---------------|
| **Bereit**, mit einer Tokenzahl | Ein Dokument, das NexQ gelesen hat |
| **Der Text wird gelesen** oder **Wird indiziert** | NexQ arbeitet noch daran |
| **Indiziert · 638 Dateien** | Ein Ordner, den NexQ gelesen hat, mit der Zahl der Dateien |
| **Wird indiziert: 120 von 638** | NexQ liest den Ordner gerade |
| **Gerade aktualisiert** | Eine Datei im Ordner hat sich geändert, und NexQ hat sie erneut gelesen |
| **Fehlt** | Die Datei oder der Ordner wurde verschoben oder gelöscht. Klicken Sie auf **Entfernen** oder legen Sie ihn zurück |
| **In den Einstellungen deaktiviert** | Sie haben es in Einstellungen > Persönliche Quellen ausgeschaltet |

### Textsuche in Ordnern {#folder-text-search}

Jeder Ordner in der Bibliothek eines Arbeitsbereichs wird genutzt. Es gibt keinen Schalter zum Einschalten. NexQ liest die Dateien darin, sodass der Chat im Arbeitsbereich, das [Briefing](live-notes-and-brief.md) und der Meeting-Assistent Passagen darin finden können. Bei einem API-Anbieter gehen die Passagen, die zu einer Frage passen, an diesen Anbieter. Um einen Ordner nicht mehr zu nutzen, entfernen Sie ihn aus der Bibliothek.

NexQ liest `.md`-, `.txt`-, `.pdf`-, `.docx`- und `.xlsx`-Dateien und überspringt:

- Versteckte und Systemordner sowie `node_modules`
- Dateien, die nach geheimen Zugangsdaten aussehen: Namen, die mit `.env` oder `id_` beginnen, auf `.pem`, `.key` oder Ähnliches enden oder `credential`, `secret`, `token` oder `password` enthalten
- Dateien über 2 MB und alles jenseits von 5.000 Dateien in einem Ordner
- Links und Junctions, denen nie gefolgt wird

Übersprungene Dateien werden aufgelistet. Ein Ordner mit übersprungenen Dateien zeigt in seiner Zeile **N Dateien übersprungen**. Klicken Sie darauf, um **Übersprungen in (Ordner)** zu öffnen, mit dem Pfad jeder Datei und dem Grund (zu groß, ein Name, der nach geheimen Zugangsdaten aussieht, versteckt, über dem Limit). Nichts wird geändert oder entfernt. Übersprungene Dateien, die keinem Ordner zugeordnet werden können, stehen unter der Bibliothek als **N Dateien übersprungen**.

NexQ überwacht jeden Ordner in der Bibliothek: Eine Datei, die Sie hinzufügen, bearbeiten, umbenennen oder löschen, wird ein paar Sekunden nach der letzten Änderung erneut gelesen. Alle 30 Minuten prüft es außerdem einmal alles, falls eine Änderung verpasst wurde (zum Beispiel bei einem Netzlaufwerk). Sieht etwas falsch aus, öffnen Sie das Menü **...** der Ordnerzeile und wählen **Jetzt neu indizieren**. Das Indizieren wartet, solange ein Meeting läuft.

Während der Index aufgebaut wird, sagt die Bibliothek **Indizierung läuft noch: 312 von 540**, und das Chatfeld und die Kontextschätzung sagen, dass Ergebnisse Dateien auslassen können, die noch nicht indiziert sind.

Mit einem Abonnement (Claude, Codex oder Antigravity) oder OpenCode (Beta) können ein Chat oder ein Meeting auch die Dateien in den Ordnern des Arbeitsbereichs selbst lesen (siehe [Persönliche Quellen](claude-subscription.md#personal-sources)).

### Zusammenfassungen und Auszüge {#summaries-and-extracts}

Ein Meeting hat eine Zusammenfassung: die, die Sie oder NexQ auf seiner Registerkarte **Zusammenfassung** geschrieben haben. Der Chat liest sie zuerst, wenn er über viele Meetings hinweg sucht. Ein Meeting ohne Zusammenfassung sendet stattdessen einen kurzen **Auszug**: seinen Titel, sein Datum, Schlüsselbegriffe und einige Zeilen seines Transkripts, auf Ihrem PC ohne KI-Aufruf erstellt.

NexQ schreibt keine separaten „Rückblicke“ mehr im Hintergrund. Standardmäßig schreibt es die normale Zusammenfassung selbst, wenn ein Meeting endet (**Nach jedem Meeting eine Zusammenfassung schreiben** unter **Einstellungen > Allgemein**, standardmäßig an; siehe [Konfiguration](configuration.md#write-a-summary-after-each-meeting)). Dabei sendet es das Transkript an Ihr KI-Modell, deshalb tut es das nie für ein Meeting, das von der KI ausgenommen ist, oder für ein sehr kurzes. Schlägt es fehl, zeigt die Registerkarte Zusammenfassung des Meetings den Fehler mit **Erneut versuchen**. Nichts wiederholt sich von selbst.

Ältere Meetings werden nicht gesammelt zusammengefasst. Um die Zusammenfassung eines Meetings zu schreiben, klicken Sie es in einer Liste mit der rechten Maustaste an und wählen **Zusammenfassen**, oder öffnen Sie es und nutzen die Registerkarte Zusammenfassung.

Haben Sie in einer früheren Version **Rückblicke mit KI vorbereiten** genutzt, werden diese Rückblicke beim Start von NexQ entfernt. Ihre eigenen Zusammenfassungen bleiben unberührt, und die Einstellung ist weg.

### Die Schaltflächen der Wissensdatenbank {#the-knowledge-base-buttons}

Ist die lokale Wissensdatenbank an, zeigt der untere Rand der Bibliothek **Wissensdatenbank aufbauen** oder **Wissensdatenbank aktualisieren**, **Eine Suche testen** und eine Warnung, wenn sich Einstellungen geändert haben und ein Neuaufbau nötig ist. Sie funktionieren wie bisher.

## Was zwischen Arbeitsbereichen geteilt wird {#what-is-shared-between-workspaces}

Arbeitsbereiche teilen **Material**: Dokumente, Ordner, Werkzeuge, Gesprächspunkte und gespeichertes Gedächtnis. Meetings oder Chats teilen sie nie. Die Meetings und Chats eines Arbeitsbereichs stammen immer nur aus diesem Arbeitsbereich.

Ein Meeting nutzt:

- Den Arbeitsbereich, in dem es abgelegt ist (sein **Ablageort**)
- **Allgemein**, wenn beim Ablageort **Allgemein auch verwenden** an ist
- Jeden Arbeitsbereich, den Sie für dieses Meeting als **Auch verwenden** gewählt haben (das heißt Ausleihen)

Die Anweisungen stammen nur aus dem Arbeitsbereich, in dem das Meeting abgelegt ist.

Ein Chat im Arbeitsbereich nutzt seinen eigenen Arbeitsbereich und, wenn **Allgemein auch verwenden** an ist, Allgemein. Das Ausleihen ist für Meetings.

### Getrennt halten {#keep-separate}

**Getrennt halten** ist für Arbeit, die sich mit nichts anderem mischen darf, zum Beispiel die eines Kunden. Ein getrennt gehaltener Arbeitsbereich:

- Nutzt nie das Material von Allgemein
- Kann keinen anderen Arbeitsbereich ausleihen
- Kann von keinem anderen Arbeitsbereich ausgeliehen werden

NexQ erklärt, warum, wenn Sie es versuchen. Wird ein Arbeitsbereich getrennt gehalten, enden alle Ausleihen, an denen er beteiligt ist.

### Während eines Meetings ändern {#changing-it-during-a-meeting}

Das Meeting-Fenster hat in seiner Kopfzeile eine Schaltfläche für den Arbeitsbereich. Ihr Menü hat Einträge **Ablegen in ...** (der Ablageort) und Schalter **Auch verwenden ...**. Die Änderung gilt ab der nächsten Antwort, und NexQ sagt das: Was schon gesagt wurde, bleibt im Gespräch. Eine Sitzung des Claude-Abonnements kann im Hintergrund neu starten, um die Änderung zu übernehmen. Nimmt eine Änderung Material weg, geht auch das, was für dieses Meeting daraus erstellt wurde: sein Briefing, seine eigenen Versionen der Gesprächspunkte und deren Häkchen.

## Ein Meeting verschieben {#move-a-meeting}

Nutzen Sie **In Arbeitsbereich verschieben** bei einem Meeting in der Liste oder in den Meeting-Details. Sie können ein Meeting nicht in einen archivierten Arbeitsbereich verschieben.

Verlässt ein Meeting einen Arbeitsbereich, vergisst dieser, was er daraus gelernt hat:

- Daraus erstellte Gedächtnisvorschläge werden entfernt. Gedächtnis, das Sie gespeichert haben, behält seinen Text, verliert aber die Verknüpfung mit dem Meeting
- Seine Chats nutzen das Meeting nicht mehr. Ihre verdichteten Zusammenfassungen werden verworfen, weil sie es zitieren könnten, und die Quellen, die darauf verwiesen, verlieren Titel und Text
- Ausleihen, die keinen Sinn mehr ergeben, enden

## Dateien, Ordner und Werkzeuge in keinem Arbeitsbereich {#files-folders-and-tools-in-no-workspace}

NexQ füllt Allgemein nur einmal, beim Upgrade. Danach wird ein Dokument, Ordner oder Werkzeug, das in die Bibliothek gelangt, ohne irgendwo abgelegt zu sein, unter **Hinzufügen > Aus der Bibliothek: Dateien, Notizen, Ordner, Werkzeuge** als **in keinem Arbeitsbereich** aufgeführt, und kein Meeting oder Chat nutzt es. Fügen Sie es aus dieser Liste einem Arbeitsbereich hinzu. Was Sie aus einem Arbeitsbereich oder aus den Einstellungen hinzufügen, wird zusammen mit dem Hinzufügen abgelegt (aus den Einstellungen im Standard-Arbeitsbereich).

## Mit einem anderen Arbeitsbereich beginnen {#start-from-another-workspace}

Jeder Arbeitsbereich kann die Vorlage für einen neuen sein. Wählen Sie ihn in **Neuer Arbeitsbereich** unter **Starten mit** (oder wählen Sie **Duplizieren** im Menü **...** eines Arbeitsbereichs, das dasselbe Formular mit schon gewähltem Arbeitsbereich öffnet).

Das Formular füllt sich aus dem Arbeitsbereich: Name (mit angefügtem „Kopie“), Farbe, wofür er da ist, Anweisungen, **Beginnt als**, **Allgemein auch verwenden** und **Getrennt halten**. Die beiden Schalter, die Sie im Formular nicht sehen, Gedächtnisvorschläge und das Live-Briefing, werden ebenfalls übernommen. Alles bleibt bearbeitbar, bevor Sie auf **Arbeitsbereich erstellen** klicken. **Als Standard festlegen** wird nie übernommen. Ändern Sie selbst ein Feld, lässt eine spätere Wahl eines anderen Arbeitsbereichs oder von **Leer** Ihre Änderung unberührt.

**Mitnehmen** listet auf, was der Arbeitsbereich enthält, mit allem angehakt:

| Art | Was geschieht |
|------|--------------|
| **Dokumente**, **Notizen**, **Ordner**, **Werkzeuge** | Verknüpft, nicht dupliziert: Beide Arbeitsbereiche nutzen dieselben Dateien, Ordner und Werkzeuge (mit Ihren Namen und Anheftungen), und nichts wird erneut gelesen oder indiziert. Eine Notiz wird geteilt, sodass ihre Bearbeitung in einem Arbeitsbereich sie auch im anderen ändert. Die Erlaubnis, den Text eines Ordners zu durchsuchen, wird nicht übernommen: Erlauben Sie sie im neuen Arbeitsbereich erneut |
| **Gesprächspunkte** | Als neue Punkte kopiert |
| **Gedächtnis** | Nur gespeicherte Einträge, als neue Einträge kopiert. Vorschläge, die Sie nicht gespeichert haben, werden nie übernommen |
| **Vokabular** | Die eigene Liste von Namen und Begriffen des Arbeitsbereichs, kopiert (Ihr globales Vokabular gilt ohnehin überall) |

Jede Art ist eine Zeile mit einem Kontrollkästchen, ihrem Symbol und **n von m**. Ein gemischtes Kontrollkästchen bedeutet, dass nur einige ihrer Einträge angehakt sind. Klicken Sie auf eine Zeile, um ihre Einträge zu öffnen und einzeln anzuhaken; eine lange Liste scrollt im Formular, und ein Filterfeld erscheint, sobald sie mehr als zwölf Einträge enthält. **Keine auswählen** bringt nur die Einrichtung mit. Fahren Sie über eine Art, um Hilfe zu sehen.

Es ist eine einmalige Kopie: Danach sind die beiden Arbeitsbereiche unabhängig. Meetings, Chats und das Ausleihen werden nie übernommen.

## Archivieren und löschen {#archive-and-delete}

**Archivieren** blendet einen Arbeitsbereich in der Liste aus. Alles bleibt, und **Archivierte anzeigen** listet ihn wieder auf. **Zurückholen** macht es rückgängig. In einem archivierten Arbeitsbereich können Sie kein Meeting starten, und Sie können ihn nicht ausleihen.

**Löschen** fragt, was mit dem geschieht, was darin liegt:

| Auswahl | Was geschieht |
|--------|--------------|
| **Nach Allgemein verschieben** (Standard) | Seine Meetings, Chats und Gesprächspunkte gehen nach Allgemein. Sein gespeichertes Gedächtnis wird mit ihm gelöscht, und der Dialog sagt, wie viele Einträge. Dateien bleiben in Ihrer Bibliothek |
| **Stattdessen archivieren** | Blendet ihn aus. Alles bleibt, auch das Gedächtnis |
| **Alles darin löschen** | Entfernt seine Meetings (mit ihren Aufnahmen), Chats, Gesprächspunkte und das Gedächtnis dauerhaft. Das lässt sich nicht rückgängig machen |

Chats anderer Arbeitsbereiche, die Material dieses Arbeitsbereichs genutzt haben, nutzen es nicht mehr, und eine Chat-Antwort, die gerade daraus geschrieben wird, bricht ab (siehe [Chat im Arbeitsbereich](workspace-chat.md#when-something-an-answer-used-leaves-the-workspace)). Dokumente werden durch das Löschen eines Arbeitsbereichs nie aus der Bibliothek gelöscht. Meetings, die den Arbeitsbereich ausgeliehen hatten, verlieren, was daher stammte.

## Was beim Upgrade geschieht {#what-happens-when-you-upgrade}

NexQ fügt Ihren vorhandenen Daten Arbeitsbereiche hinzu, und zwar auf sichere Weise:

1. **Zuerst eine Kopie.** Bevor NexQ Ihre Datenbank zum ersten Mal ändert, speichert es eine Kopie als `nexq-before-workspaces.db` im Ordner mit den App-Daten, neben `nexq.db` (unter Windows `%APPDATA%\com.nexq.app\`). Das geschieht nur, wenn Sie Meetings oder Dokumente haben, und nur einmal. Die Kopie wird beim ersten Start nach 14 Tagen gelöscht, weil sie noch Transkripte enthält, die Sie seither vielleicht gelöscht haben. Lässt sich die Kopie nicht erstellen, schreibt NexQ das in sein Protokoll und macht weiter, da das Upgrade nur Dinge hinzufügt.
2. **Alles kommt nach Allgemein.** Alle Ihre Meetings, Dokumente, Ordner und Werkzeuge sind in Allgemein, und Allgemein ist der Standard-Arbeitsbereich. Bis Sie einen weiteren Arbeitsbereich anlegen, funktionieren Antworten wie zuvor. Ein Hinweis oben sagt das, bis Sie ihn ausblenden: „Ihre Meetings und Dateien sind in Allgemein. Neue Arbeitsbereiche behalten ihre eigenen.“
3. **Das Upgrade gelingt ganz oder gar nicht.** Schlägt ein Schritt des Upgrades auf Arbeitsbereiche fehl, wird nichts geändert. NexQ zeigt „Arbeitsbereiche sind gerade nicht verfügbar. Alles ist in Allgemein, und NexQ funktioniert wie zuvor.“ und versucht es beim nächsten Start erneut.
4. **Ordner werden gelesen, sobald sie in einem Arbeitsbereich sind.** Ein Ordner in Allgemein wird im Hintergrund gelesen, ein wenig auf einmal und nie während eines Meetings.

## Wenn NexQ Ihre Meetings nicht öffnen kann {#if-nexq-cant-open-your-meetings}

NexQ erstellt, aktualisiert oder überschreibt nie eine Datenbank, die es nicht nutzen kann. Statt der Arbeitsbereiche zeigt der Launcher einen Bildschirm, der sagt, was nicht stimmt, dass nichts gelöscht wurde, und den vollständigen Pfad Ihrer Datei (`nexq.db`). Die Einstellungen und die Fußzeile funktionieren weiterhin, und von dort aus können Sie kein Meeting starten. Die vier Fälle:

| Titel | Was es bedeutet | Was Sie tun können |
|-------|---------------|-----------------|
| **NexQ konnte Ihre Meetings nicht öffnen** | Die Datei konnte nicht gelesen werden (beschädigt, abgeschnitten, leer) | **Eine Kopie wiederherstellen**, **Datenordner öffnen** oder **Mit einer leeren Datenbank beginnen** |
| **Ihre Meetings wurden von einem neueren NexQ gespeichert** | Diese Version ist älter als die, die sie zuletzt genutzt hat, und lässt sie daher unberührt | **Das neuere NexQ installieren**, **Datenordner öffnen** |
| **NexQ konnte das Aktualisieren Ihrer Daten nicht abschließen** | Das Aktualisieren Ihrer Meetings auf diese Version wurde nicht abgeschlossen | **Erneut versuchen** (startet NexQ neu), **Datenordner öffnen** |
| **Ihre Meetings sind in Verwendung** | Ein anderes NexQ oder Programm nutzt die Datei | **Erneut versuchen**, sobald Sie das andere Programm geschlossen haben, **Datenordner öffnen** |

**Kopien.** Bei einer beschädigten Datei listet **Eine Kopie wiederherstellen** die Kopien auf, die NexQ öffnen und prüfen kann, mit Datum, Uhrzeit, Zahl der Meetings und Größe. NexQ erstellt `nexq-before-workspaces.db` beim Upgrade (14 Tage aufbewahrt); eine Wiederherstellung behält auch die Dateien, die sie ersetzt, als `nexq.db.damaged-` und eine Zahl. Eine Wiederherstellung und **Mit einer leeren Datenbank beginnen** (das vorher fragt) legen die alten Dateien unter neuen Namen beiseite. Sie löschen nie etwas, und NexQ bittet Sie danach, neu zu starten. Fällt mittendrin der Strom aus, macht der nächste Start eine Wiederherstellung rückgängig, die nicht alle alten Dateien beiseitegelegt hatte, und lässt Ihre Datei, wie sie war. Waren schon alle alten Dateien beiseitegelegt, schließt er die Wiederherstellung ab. Beides funktioniert nicht, während ein Meeting oder eine Aufnahme läuft.

**Eine tägliche Prüfung.** Etwa zwei Minuten nach dem Start von NexQ und danach höchstens einmal am Tag (nie während eines Meetings oder während eine Aufnahme gespeichert wird) prüft NexQ die geöffnete Datei auf Schäden, ohne sie zu ändern. Findet es welche, sagt ein Hinweis **Ihre Meeting-Datei ist teilweise beschädigt**, dass NexQ damit weiterarbeitet und nichts geändert hat, und wo die Kopien Ihrer Meetings liegen. Das Schließen des Hinweises verbirgt ihn bis zum nächsten Start, und er kehrt zurück, solange der Schaden besteht.

## Tipps {#tips}

- **Ein Arbeitsbereich pro Kunde, Job oder Kurs.** Legen Sie die Dokumente und Anweisungen, die zusammengehören, darin ab. Je mehr Sie draußen halten, desto relevanter sind die Antworten.
- **Behalten Sie Allgemein für das, was wirklich geteilt wird.** Schalten Sie **Allgemein auch verwenden** für die Arbeitsbereiche ein, die es brauchen.
- **Nutzen Sie Getrennt halten für alles Vertrauliche.** Es ist die einzige Einstellung, die in beide Richtungen durchgesetzt wird.
- **Benennen Sie Ihre Dateien.** Ein Name wie „Preise 2026“ hilft Ihnen beim Lesen der Bibliothek und der Quellen der Antworten.

## Nächste Schritte {#next-steps}

- [Chat im Arbeitsbereich](workspace-chat.md): Fragen über die Meetings und Dateien eines Arbeitsbereichs stellen
- [Layout des Meeting-Fensters](meeting-layout.md): die Bereiche anordnen
- [Gesprächspunkte](talking-points.md): Notizen, die Sie im Gespräch lesen
- [Live-Notizen und das Briefing](live-notes-and-brief.md): Notizen, die geschrieben werden, während Sie sprechen
- [Gedächtnis](memory.md): Fakten, die der Arbeitsbereich behält
- [Die Bibliothek](library.md): Dokumente, Ordner und Werkzeuge sowie die Schaltflächen Wissen und Werkzeuge
- [Context Intelligence nutzen](rag-context.md): Dokumente und die lokale Wissensdatenbank
