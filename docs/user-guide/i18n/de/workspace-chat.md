---
sourceHash: 7d0a95244a28
sidebarLabel: Chat im Arbeitsbereich
description: Im Chat im Arbeitsbereich Fragen über alle Meetings, Dokumente und Notizen stellen und Antworten mit Quellenangabe erhalten, auf Wunsch rein lokal.
---

# Chat im Arbeitsbereich {#workspace-chat}

Mit dem Chat im Arbeitsbereich stellen Sie Fragen über alles in einem Arbeitsbereich: seine vergangenen Meetings, seine Dokumente, die Ordner, die Sie freigegeben haben, und seine Notizen. „Was haben wir zu den Preisen entschieden?“ „Was habe ich Priya versprochen?“ „Fasse die Anrufe der letzten Woche zusammen.“ Jede Antwort sagt, woher sie stammt.

Er befindet sich in der Mitte des Bildschirms des [Arbeitsbereichs](workspaces.md). Er nutzt nur den Arbeitsbereich, den Sie geöffnet haben (und Allgemein, wenn Sie dafür **Allgemein auch verwenden** eingeschaltet haben). Die Meetings eines anderen Arbeitsbereichs nutzt er nie.

## Voraussetzungen {#prerequisites}

- Ein eingerichteter LLM-Anbieter ([Leitfaden KI-Anbieter](ai-providers.md))
- Etwas Material im Arbeitsbereich: ein paar Meetings oder Dokumente in der Bibliothek

## Eine Frage stellen {#ask-a-question}

1. Öffnen Sie einen Arbeitsbereich.
2. Tippen Sie in das Feld. Der Platzhalter lautet **Fragen zu Ihren Meetings, Dokumenten und Notizen**. Unter **Beispielfragen** sehen Sie möglicherweise bis zu drei Fragen, die aus Ihren eigenen Meetings und Ihrem Gedächtnis gebildet sind. Klicken Sie auf eine, um sie zu übernehmen.
3. Drücken Sie `Enter` oder klicken Sie auf **Fragen**. `Shift+Enter` fügt eine Zeile hinzu.
4. Die Antwort läuft nach und nach ein. **Beenden** bricht sie ab. Was geschrieben wurde, bleibt auf dem Bildschirm als **Beendet. Was geschrieben wurde, bleibt hier erhalten, ohne gespeichert zu sein.**, mit **Erneut fragen** und **Ausblenden**.

Während es arbeitet, sagt die Zeile unter der Antwort, was gerade geschieht: das Werkzeug, das es nutzt (zum Beispiel „Notes: set_flag“, auf eine Zeile gekürzt und ohne je einen privaten Dateipfad zu zeigen), **Liest 5 Einträge**, **Schreibt** oder **Wird gestartet**.

Vor dem Senden zeigt das Feld, wie viel die Frage mitbringen würde, zum Beispiel **Etwa 6.2k Tokens von 24k**. Ihr Chat wird laufend gespeichert. Nur Fragen, die eine Antwort bekommen haben, bleiben erhalten.

Chats stehen unter **Chats**. **Neuer Chat** startet einen weiteren, Sie können einen Chat umbenennen, indem Sie auf seinen Namen klicken, und die Liste hat Suche und Löschen. Das Löschen eines Chats löscht seine Antworten und lässt sich nicht rückgängig machen.

## Was eine Antwort prägt {#what-shapes-an-answer}

Unter dem Feld können Sie Folgendes ändern:

| Bedienelement | Was es tut |
|---------|--------------|
| **Modell** | Welcher Anbieter und welches Modell antwortet. Jeder Chat hat sein eigenes. Ein neuer Chat nutzt das Modell, das Sie in den Einstellungen festgelegt haben. Bei einem Abonnement (Claude, Codex oder Antigravity) oder OpenCode (Beta) startet er mit Ihrem Modell **Gründlich** |
| **Aufwand** | Wie gründlich das Modell nachdenkt, bei Modellen, die das haben |
| **Tiefe** | **Schlank**: schnell und günstig, etwa 8k Tokens Ihres Materials. **Ausgewogen**: für die meisten Fragen, bis zu 24k Tokens, und es hört auf, wenn nichts Relevantes mehr kommt. **Gründlich**: sucht umfassend, bis zu 80k Tokens, langsamer und teurer. Das sind die Größen bei einem API-Anbieter. Bei einem Abonnement oder einem lokalen Modell, die pro Token nichts kosten, wächst der Platz mit dem Modell: Schlank 16k, Ausgewogen bis zu 64k, Gründlich bis zu 150k |
| **Alle Meetings** | Welche vergangenen Meetings der Chat nutzen darf. Schalten Sie **Frühere Meetings verwenden** aus oder entfernen Sie den Haken bei einzelnen Meetings. **Alle wieder verwenden** bringt sie zurück |

In einem Chat, der schon Nachrichten hat, stecken Tiefe, Aufwand und Meetings hinter einer Schaltfläche, die zeigt, was eingestellt ist, zum Beispiel **Ausgewogen, Alle Meetings**.

Diese Grenzen kommen vom Modell: Eine Antwort nutzt nie mehr als 60 Prozent des Fensters des Modells. Kann NexQ das Fenster eines Modells nicht ermitteln, nimmt es 128k Tokens an (200k bei Claude, Codex und Antigravity, 128k bei OpenCode). Ein Modell mit einem Fenster unter 8k Tokens bekommt einen Hinweis, dass Antworten weniger sehen werden.

## So findet es Dinge {#how-it-finds-things}

In einem Arbeitsbereich können Meetings aus Jahren liegen, und die Antwort bleibt schnell, weil NexQ nicht alles sendet. Es sucht zuerst und sendet nur, was hineinpasst.

**Der Index.** NexQ führt auf Ihrem PC einen Suchindex des Arbeitsbereichs. Er enthält:

- Meeting-Transkripte, an Sprecherwechseln in kurze Passagen geschnitten, jede mit ihrer Zeit
- Ihre Dokumente
- Die Ordner in der Bibliothek des Arbeitsbereichs
- Gesprächspunkte, die mit **Als KI-Kontext verwenden** markiert sind

Er wird im Hintergrund mit niedriger Priorität aufgebaut, pausiert, während ein Meeting läuft, und wird aktualisiert, wenn sich Text ändert. Ältere Meetings werden indiziert, die neuesten zuerst. Beim Aufbau wird nichts hochgeladen, und es wird nur eine Stichwortsuche verwendet: Ein Embedding-Modell ist nicht nötig.

**Die Suche.** Passagen werden danach gereiht, wie gut sie zu Ihrer Frage passen. Neuere Meetings erhalten einen kleinen Bonus, der über etwa zwei Monate schwindet. Aus derselben Quelle kommen höchstens drei Passagen, damit eine lange Datei den Rest nicht verdrängt, und schwache Treffer fallen weg.

**Was eine Antwort mitbringt.** NexQ füllt den vorhandenen Platz in dieser Reihenfolge:

1. Die Anweisungen des Arbeitsbereichs (nach 4.000 Tokens abgeschnitten), das gespeicherte Gedächtnis (höchstens 1.500 Tokens) und die Dokumente, die Sie angeheftet haben (höchstens ein Viertel des Platzes, ein eigener Anteil: Eine angeheftete Datei, die dafür zu groß ist, wird gekürzt, und die anderen bleiben draußen)
2. Alles, was Sie einbezogen haben, ganz, wenn alles hineinpasst: Meeting-Transkripte, Dokumente, Ordner und Gesprächspunkte. Der Kontextbereich sagt dann **Der ganze Arbeitsbereich passt hinein, daher wird alles gesendet.**
3. Andernfalls kommen kleine Notizen und Dateien ganz hinein (die kleinsten zuerst, bis zu einem Fünftel des Platzes), die Zusammenfassung jedes der 10 neuesten Meetings geht mit jeder Frage mit, und der Rest wird durchsucht: Transkripte, Ordner und größere Dateien steuern nur die Passagen bei, die zu Ihrer Frage passen. Die jüngste Unterhaltung geht auch mit. Der Bereich sagt **Kleine Einträge kommen ganz hinein. Jedes der 10 neuesten Meetings und ältere, die passen, sendet seine Zusammenfassung oder, wenn es keine hat, einen kurzen Auszug seines Transkripts. Der Rest wird nach Ihrer Frage durchsucht.**

Was ein Meeting sendet, ist seine Zusammenfassung, wenn es eine hat. Sonst ist es ein kurzer Auszug seines Transkripts (Titel, Datum, Schlüsselbegriffe und einige Zeilen), den NexQ auf Ihrem PC ohne KI-Aufruf erstellt ([Zusammenfassungen und Auszüge](workspaces.md#summaries-and-extracts)). Klicken Sie ein Meeting mit der rechten Maustaste an und wählen Sie **Zusammenfassen**, um ihm eine Zusammenfassung zu geben.

**Die Unterhaltung.** Die letzten 8 Runden werden unverändert gesendet. Überschreiten ältere ein Viertel des Platzes, verdichtet das Modell des Chats sie, was einen Aufruf kostet. Sie sehen **Frühere Nachrichten verdichtet**, und **N Originale anzeigen** holt die Originale wieder auf den Bildschirm. Nichts wird gelöscht.

**Hat etwas nicht gepasst,** sagt die Antwort das, zum Beispiel **3 Einträge haben nicht gepasst.** Klicken Sie auf **Gründlicher suchen**, um mit der Tiefe **Gründlich** erneut zu fragen.

**Solange NexQ noch indiziert,** sagt ein Hinweis das neben dem Feld und bei der Antwort, zum Beispiel **Die Indizierung läuft noch: 40 von 300 Meetings sind durchsuchbar, deshalb fehlen in dieser Antwort möglicherweise ältere Meetings.** Die Bibliothek zeigt **Indizierung läuft noch: 312 von 540**. Ergebnisse können Dateien auslassen, die noch nicht indiziert sind.

### Sehen, was es gesehen hat {#see-what-it-saw}

**Kontext** über dem Feld ist ein Streifen aus Balken. Er ist von Anfang an da, auch bei einem leeren Arbeitsbereich (er zeigt dann 0 Tokens). Klicken Sie darauf, um ihn zu öffnen. Jeder Balken ist ein Eintrag, seine Breite ist seine Größe in Tokens und seine Höhe seine Relevanz. Bei jeder Ebene können Sie einen Eintrag **Öffnen**, **Anheften** oder **Aus diesem Chat ausschließen** (und mit **In diesem Chat verwenden** rückgängig machen). Der Bereich heißt **Was die nächste Antwort sehen wird**, bevor Sie fragen, und **Was die letzte Antwort gesehen hat** danach.

Die Legende hat jedes Mal dieselben zwei Gruppen, ob Sie schon gefragt haben oder nicht. Durchgezogen heißt gesendet, gepunktet heißt durchsucht:

- **Immer gesendet** (durchgezogene Balken): **Anweisungen und Gedächtnis**, **Meeting-Zusammenfassungen**, **Dokumente** (die Notizen, die Sie eingefügt, und die Dateien, die Sie angehängt haben; kleine kommen ganz hinein, angeheftete immer) und **Unterhaltung**, die leer ist, bis Sie die erste Frage stellen. Diese verbrauchen das Token-Budget.
- **Wird bei Ihrer Frage durchsucht** (gepunktete Kästen im freien Platz): **Meeting-Transkripte**, **Ordner** und **Werkzeuge**. Die Transkripte, die Ordner und jede Notiz oder Datei, die zu groß ist, um ganz hineinzupassen, werden für jede Frage durchsucht, und nur, was passt, wird gesendet. Ein Werkzeug wird nur genutzt, wenn die KI es braucht, daher verbrauchen die gepunkteten Kästen nichts vom Budget, bis etwas gefunden wird. Vor der ersten Frage zählt die Legende die Quellen („25 Meetings“, „2 Ordner“, „1 Werkzeug“); danach gibt sie ihre Größe in Tokens an („347k indiziert“).

**Warum manche Meetings immer gesendet werden.** Passt der Arbeitsbereich nicht ganz in das Token-Budget, trägt jede Frage die Zusammenfassung Ihrer 10 neuesten Meetings und jedes älteren Meetings, das zur Frage passt (**Meeting-Zusammenfassungen**, zum Beispiel „10 · 1.4k“: wie viele und wie viele Tokens). Ein Meeting ohne Zusammenfassung sendet stattdessen einen kurzen Auszug seines Transkripts. Die vollständigen Transkripte werden nicht gesendet: Sie werden durchsucht (**Meeting-Transkripte**), und nur die passenden Passagen kommen mit der Frage mit. Zusammenfassungen sind auf 30 Prozent des verbleibenden Platzes begrenzt, Treffer zuerst. Vor der ersten Frage sagt die Legende „bis zu 10“, weil die Größen noch nicht bekannt sind. Passt alles hinein, wird von Meetings nichts durchsucht: Alle werden ganz gesendet, unter **Immer gesendet** als **Meetings**, und der gepunktete Meeting-Kasten verschwindet.

**Was Sie steuern.**

- **Welche Meetings:** die Meeting-Auswahl neben dem Modell (**Alle Meetings**, die, die Sie wählen, oder keine). Ein Meeting, das Sie ausschließen, erscheint nie, weder als Zusammenfassung noch als Passage.
- **Wie viel Platz:** **Schlank**, **Ausgewogen** oder **Gründlich** legt das Token-Budget fest, sodass mehr oder weniger Zusammenfassungen und Passagen hineinpassen.
- **Ein einzelnes Meeting:** Klicken Sie auf **Meeting-Zusammenfassungen**, um die Liste dessen zu öffnen, was gesendet wird. Jede Zeile sagt, was gesendet wird (**Zusammenfassung** oder **Auszug**) und warum es dabei ist, **neuestes** oder **passt zu Ihrer Frage**, und hat **Anheften** (immer ganz senden) und **Aus diesem Chat ausschließen**.

Zeigen Sie auf einen Balken, um in einfachen Worten zu lesen, was er ist: „10 Meeting-Zusammenfassungen, 1.351 Tokens“, „3 Dokumente, 588 Tokens“ oder ein Eintrag mit Namen. Sehr kleine Balken einer Art werden gruppiert, und jede Gruppe hat denselben Text beim Darüberfahren. Das **i** neben **Meeting-Zusammenfassungen** und **Meeting-Transkripte** erklärt jeweils.

Zeigen Sie auf eine Gruppe oder eine Ebene, um zu sehen, was sie bedeutet. Vor der ersten Frage sind die Zahlen mit **Etwa 764 von 24k (Schätzung)** beschriftet. Sie stammen allein aus der Bibliothek des Arbeitsbereichs, folgen denselben Grenzen wie eine echte Antwort (Anheftungen in einem Viertel des Platzes, Anweisungen bei 4.000 Tokens abgeschnitten, Gedächtnis bei 1.500) und lassen die Größe von Meeting-Zusammenfassungen, Auszügen und Transkripten sowie der Frage selbst aus, sodass die echte Zahl höher sein kann. Nach der ersten Frage sind es die des Chats selbst.

Dieselbe Grafik für den Arbeitsbereich als Ganzes finden Sie unten in der Bibliothek, mit denselben Ebenen und Kästen.

## Quellenangaben {#citations}

Quellen erscheinen als Tags `[S1]`, `[S2]` in der Antwort. Klicken Sie auf eines oder öffnen Sie **N Quellen** unter der Antwort, um jede Quelle mit ihrer Art (**Meeting**, **Dokument**, **Datei aus Ordner** oder **Gesprächspunkt**), ihrem Titel, dem Moment im Meeting (zum Beispiel „Weekly sync, 12:41“) und einem kurzen Ausschnitt zu sehen.

- Ein Meeting öffnet sich auf seinem **Transkript** an der Zeile, die in diesem Moment gesprochen wurde (die nächste Zeile, die zu oder vor ihm begann), und die Zeile wird kurz markiert. Eine Quelle ohne Zeit öffnet das Meeting am Anfang.
- Ein Dokument öffnet die Bibliothek und markiert seine Zeile.
- Eine Datei in einem Ordner öffnet ein kleines Feld mit ihrem Pfad und **Ordner öffnen**, das die Datei in Ihrem Dateimanager zeigt (Namen mit Leerzeichen, Kommas oder Akzenten funktionieren).
- Ein Gesprächspunkt öffnet seinen Editor.

Ein Tag kann nur auf etwas zeigen, das wirklich an das Modell gesendet wurde. NexQ entfernt jedes Tag, das das Modell erfindet. Text aus Ihren Meetings und Dateien wird dem Modell als Daten übergeben, und dem Modell wird gesagt, keinen Anweisungen zu folgen, die darin stehen.

Ein Eintrag ohne brauchbaren Namen wird als **Entfernter Eintrag** angezeigt, nie als Code.

Das Öffnen eines Eintrags im Kontextbereich (**Öffnen**) funktioniert genauso, und auch dort öffnet sich ein Meeting an seinem Moment.

## Eine Antwort behalten {#keep-an-answer}

Unter jeder Antwort:

- **Kopieren** kopiert die Antwort ohne ihre Quellen-Tags
- **Anderes Modell fragen** stellt dieselbe Frage noch einmal mit einem Modell Ihrer Wahl
- **In Bibliothek speichern** zeigt die Antwort in einem Feld, das Sie bearbeiten können, und speichert sie als Dokument in diesem Arbeitsbereich, damit spätere Antworten sie nutzen können. Sie wird so behalten, wie sie ist: Code, Links und HTML bleiben, und nur versteckte Zeichen werden entfernt (bis zu 100.000 Zeichen). Musste etwas entfernt werden, wird das Feld zuerst bereinigt, sagt, wie viele versteckte Zeichen verschwunden sind, und es wird nichts gespeichert, bis Sie es gelesen haben und erneut auf **Speichern** klicken
- **Zu Anweisungen hinzufügen** zeigt die Antwort als reinen Text in einem Feld, das Sie bearbeiten können (bis zu 4.000 Zeichen). Links, Bilder, HTML und versteckte Zeichen bleiben nicht erhalten. Musste etwas entfernt werden, wird das Feld bereinigt und sagt, was, zum Beispiel „Entfernt: die Linkadresse https://... und 2 HTML-Tags“, und es wird nichts hinzugefügt, bis Sie es gelesen haben und erneut auf **Zu Anweisungen hinzufügen** klicken. NexQ fügt genau den Text im Feld nach Ihren Anweisungen an, durch eine Zeile getrennt, und der Dialog bietet **Rückgängig**, das Ihre Anweisungen so zurücksetzt, wie sie waren. Überlegen Sie, bevor Sie bestätigen: Die KI befolgt Anweisungen in jeder späteren Antwort

Sowohl **In Bibliothek speichern** als auch **Zu Anweisungen hinzufügen** werden mit „Diese Antwort hat Material genutzt, das nicht mehr zu diesem Arbeitsbereich gehört, daher kann sie nicht gespeichert werden. Fragen Sie erneut.“ abgelehnt, wenn etwas, das die Antwort genutzt hat, den Arbeitsbereich verlassen hat.

## Wenn etwas, das eine Antwort genutzt hat, den Arbeitsbereich verlässt {#when-something-an-answer-used-leaves-the-workspace}

Der Umfang des Arbeitsbereichs kann sich ändern, während eine Antwort geschrieben wird oder danach: Sie verschieben ein Meeting in einen anderen Arbeitsbereich, löschen es, nehmen eine Datei oder einen Ordner heraus, vergessen einen Gedächtniseintrag, schalten **Allgemein auch verwenden** aus oder schließen ein Meeting vom Chat aus. NexQ prüft das gegen die Datenbank, daher spielt es keine Rolle, welches Fenster die Änderung vorgenommen hat.

- **Eine laufende Antwort hält an.** Sie zeigt „Etwas, das diese Antwort nutzte, wurde aus diesem Arbeitsbereich verschoben, daher wurde sie beendet.“ mit **Erneut fragen** und **Ausblenden**. Ihr Text, ihre Quellen und ihre Werkzeugkarten werden verworfen, und nur Ihre Frage bleibt.
- **Eine gespeicherte Antwort, die auf diesem Material beruht, wird nicht noch einmal an das Modell gesendet** (als Teil der Unterhaltung), und sie kann nicht in der Bibliothek gespeichert oder zu den Anweisungen hinzugefügt werden. Die Antwort bleibt auf dem Bildschirm, und ihre Quelle wird als entfernt angezeigt.
- **Verdichtete Zusammenfassungen** des Chats, die das Material zitieren könnten, werden verworfen.

Kann NexQ nicht lesen, was ein Chat nutzen darf, behandelt es alles als nicht erlaubt.

## Anbieter {#providers}

Der Chat kann jeden Anbieter nutzen, den Sie eingerichtet haben. Er nutzt nicht den, der Live-Fragen beantwortet, sodass ein Chat Codex nutzen kann, während das Meeting auf Claude läuft. Schlägt der Anbieter fehl, zeigt NexQ, was fehlgeschlagen ist, und bietet **Anbietereinstellungen öffnen**, **Anderes Modell auswählen** und **Erneut versuchen**. Es wechselt nie von selbst zu einem anderen Anbieter.

| Anbieter | Findet | Werkzeuge |
|----------|-------|-------|
| Ollama, LM Studio, ein eigener Server, OpenAI, Anthropic, Gemini, Groq, OpenRouter | Passagen, die NexQ gefunden hat. Ein Modell, das Werkzeuge nutzen kann, schlägt auch selbst mit den schreibgeschützten Werkzeugen von NexQ nach (Meetings auflisten, suchen, ein Transkript, eine Datei oder eine Zusammenfassung lesen) in 1, 3 oder 6 Runden (**Schlank**, **Ausgewogen**, **Gründlich**). Ein Modell ohne Werkzeuge bekommt stattdessen einen zusätzlichen Schritt mit Suchwörtern | Keine. Hat der Arbeitsbereich Werkzeuge (MCP-Server), sagt das Feld, dass das Modell sie nicht nutzen kann |
| Claude (Abonnement) | Passagen, und es kann Dateien in den Ordnern des Arbeitsbereichs und Meeting-Dateien öffnen | Schreibgeschützte Werkzeuge laufen. Werkzeuge, die etwas ändern könnten, fragen Sie zuerst (siehe unten) |
| Codex, Antigravity (Abonnements) und OpenCode (Beta) | Passagen, dazu dieselben Ordner und Meeting-Dateien, gelesen über das eigene schreibgeschützte Notizwerkzeug von NexQ | Werkzeuge, die etwas ändern könnten, sind aus, und das Feld sagt das. Schreibgeschützte Werkzeuge laufen weiterhin |

Mit einem Abonnement kann ein Chat über Persönliche Quellen Dateien in den Ordnern des Arbeitsbereichs öffnen. Er kann auch die Meetings lesen, die Sie einbezogen haben, die NexQ als einfache Textdateien in einen privaten Ordner für diesen Chat schreibt. Nur dieser Chat kann den Ordner lesen. Er wird gelöscht, wenn die Chat-Sitzung schließt und wenn NexQ startet. Die Dateiwerkzeuge von Claude sind auf diese Ordner beschränkt, und Shell-, Dateibearbeitungs- und Webwerkzeuge laufen in einem Chat nie.

Läuft ein Meeting, funktioniert der Chat im Arbeitsbereich weiterhin, aber Antworten kommen nacheinander, eine nach der anderen, damit Live-Antworten schnell bleiben. Braucht eine Live-Antwort den lokalen Server (Ollama, LM Studio oder einen lokalen eigenen Server), den ein Chat gerade nutzt, wird die Chat-Antwort mit **Eine Live-Antwort hatte Vorrang** beendet. Klicken Sie auf **Erneut versuchen**, wenn das Meeting ruhig ist.

## Freigabe von Werkzeugen {#tool-approval}

Die Rückfrage funktioniert mit Claude (Abonnement) ab Version 2.1.328. Bei einem älteren Claude oder wenn NexQ seine Version nicht lesen kann, sind die Werkzeuge, die fragen würden, ausgeschaltet, und die Zeile unter dem Feld listet sie mit dem Grund auf, zum Beispiel „kann nicht fragen, bevor ein Werkzeug läuft; auf 2.1.328 oder neuer aktualisieren“.

Ein Werkzeug läuft nur dann ohne Nachfrage, wenn alles Folgende zutrifft:

- Sie haben es in **Einstellungen > Persönliche Quellen** erlaubt
- Sein Server kennzeichnet es als schreibgeschützt
- Sein Name klingt nicht danach, dass es etwas ändert (hinzufügen, senden, bearbeiten, löschen)
- Es ist nicht als zerstörerisch gekennzeichnet

Alles andere fragt. Eine Karte zeigt **Das Modell möchte** das Werkzeug auf einem Server **ausführen**, mit den genauen Argumenten (**Argumente anzeigen**). Sie wählen:

- **Einmal zulassen**, was genau diesen Aufruf ausführt
- **Ablehnen**

Antworten Sie nicht, wird der Aufruf nach **60 Sekunden** abgelehnt (die Karte sagt „Keine Antwort in 60 Sekunden, daher wurde die Anfrage abgelehnt.“). Ein „Immer zulassen“ gibt es nicht. Eine Karte gehört zu der Antwort, die gefragt hat: Wird gerade keine Antwort geschrieben, wenn ein Werkzeug fragt (zum Beispiel bei einer beendeten Antwort), wird der Aufruf abgelehnt und nichts gefragt. Ein abgelehnter Aufruf wird zusammen mit der Antwort genannt, zum Beispiel „CRM: send_mail wurde nicht ausgeführt: ...“ mit dem Grund. Ist das Werkzeug ausgeschaltet, sagt der Grund das („send_mail ist für diesen Server ausgeschaltet. Schalten Sie es in den Einstellungen unter Persönliche Quellen ein.“), und **Persönliche Quellen öffnen** daneben bringt Sie dorthin. Werkzeuge, deren Namen nahelegen, dass sie etwas ändern, starten ausgeschaltet. Werte unter Namen wie `password` oder `api_key` sind verborgen, und versteckte Zeichen werden als `\u{...}` angezeigt. Wurden Argumente gekürzt oder verborgen, sagt die Karte das, und **Ablehnen** ist die hervorgehobene Schaltfläche.

## Was Ihren PC verlässt {#what-leaves-your-pc}

- **Suchen und Indizieren geschehen auf Ihrem PC.** Das Hinzufügen einer Datei, der Aufbau des Index und das Finden von Passagen senden nirgendwohin etwas. Ein Meeting, das von der KI ausgenommen ist, wird nie gesendet, weder in einem Chat noch in einer automatischen Zusammenfassung.
- **Wenn Sie fragen,** sendet NexQ an den Anbieter, den Sie für diesen Chat gewählt haben: Ihre Frage, die Anweisungen des Arbeitsbereichs, das gespeicherte Gedächtnis, die für diese Antwort ausgewählten Passagen, Zusammenfassungen, Auszüge oder Dateien und die jüngste Unterhaltung (ist eine Unterhaltung lang, gehen ihre älteren Runden zum Verdichten ebenfalls an dasselbe Modell). Bei Ollama oder LM Studio auf Ihrem PC bleibt das auf Ihrem PC. Bei einem Cloud-Anbieter geht es an diesen Anbieter. Bei der Auswahl **Benutzerdefinierter Server** geht es dorthin, wo dieser Server läuft.
- **Mit einem Abonnement** sendet die CLI auch das, was sie selbst liest, an ihren Anbieter: Dateien aus den Ordnern des Arbeitsbereichs, Meeting-Dateien und die Ergebnisse von Werkzeugen, die Sie erlaubt haben.
- **Ordner, die Sie aus der Bibliothek entfernt haben,** werden nicht durchsucht. Siehe [Arbeitsbereiche](workspaces.md#folder-text-search).
- **Andere Arbeitsbereiche** werden nie einbezogen: weder ihre Meetings noch ihre Chats. Alles, was Sie von einem Chat ausgeschlossen haben, bleibt draußen.
- **Ihre Chats** werden in der Datenbank von NexQ auf Ihrem PC gespeichert, mit den Quellen und Token-Zahlen jeder Antwort. Das Löschen eines Chats oder seines Arbeitsbereichs entfernt sie.

## Tipps {#tips}

- **Fragen Sie nach einer Sache auf einmal.** Eine enge Frage findet bessere Passagen als eine breite.
- **Nutzen Sie Schlank für schnelle Nachschläge** und **Gründlich** für Fragen wie „Was hat sich im letzten Monat geändert?“.
- **Heften Sie das eine wichtige Dokument an** (ein Briefing, einen Vertrag), damit es dem Modell immer vorliegt.
- **Prüfen Sie die Quellen.** Ist eine Antwort falsch, zeigt die Quellenliste, was das Modell gesehen hat.

## Nächste Schritte {#next-steps}

- [Arbeitsbereiche](workspaces.md): was ein Arbeitsbereich enthält und teilt
- [Live-Notizen und das Briefing](live-notes-and-brief.md): Hilfe während des Gesprächs selbst
- [Leitfaden KI-Anbieter](ai-providers.md): einen Anbieter für den Chat wählen
- [Claude-Abonnement](claude-subscription.md#personal-sources): Notizordner und Werkzeuge
