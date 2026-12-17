---
sourceHash: 33b321e73f4b
sidebarLabel: Live-Notizen und Briefing
description: Live-Notizen und Briefing in NexQ: Notizen, die sich im Meeting von selbst schreiben, und ein Blatt mit dem Wissen Ihres Arbeitsbereichs zum aktuellen Thema.
---

# Live-Notizen und das Briefing {#live-notes-and-the-brief}

Zwei Helfer können während eines Meetings neben den Live-Antworten arbeiten. Beide sind **aus, bis Sie sie einschalten**.

- **Live-Notizen** schreiben, während Sie sprechen, eine ordentliche Seite mit Themen, Entscheidungen, Aufgaben und Fragen.
- Das **Briefing** führt ein kurzes Blatt mit dem, was Ihr Arbeitsbereich schon über das gerade besprochene Thema weiß, damit Live-Antworten es nutzen können.

Sie laufen auf einem eigenen Modell, mit eigenem Limit, und bremsen oder blockieren nie eine Live-Antwort.

## Voraussetzungen {#prerequisites}

- Ein eingerichteter LLM-Anbieter ([Leitfaden KI-Anbieter](ai-providers.md))
- Für das Briefing ein [Arbeitsbereich](workspaces.md), in dem etwas liegt: vergangene Meetings, Dokumente, ein Ordner, den Sie freigegeben haben, Gesprächspunkte

## Die Bereiche anzeigen {#show-the-panels}

Beide sind Bereiche im Meeting-Fenster. Im Standardlayout sind sie verborgen. Wählen Sie **Layout > Bereiche > Live-Notizen** (oder **Briefing**) oder das Layout **Notizen**, das sie nebeneinander rechts anordnet ([Layout des Meeting-Fensters](meeting-layout.md)). Das Ausblenden des Bereichs hält die Notizen oder das Briefing nicht an.

## Live-Notizen {#live-notes}

### Einschalten {#turn-them-on}

1. Öffnen Sie in einem laufenden Meeting den Bereich **Live-Notizen**.
2. Wählen Sie unter **Einschalten für** **Dieses Meeting** oder **Jedes Meeting**.
3. Klicken Sie auf **Notizen einschalten**.

Bevor Sie sie einschalten, sagt der Bereich, welches Modell sie verwenden werden, zum Beispiel **Automatisch, verwendet Ollama · llama3.2 (active model)**.

**Dieses Meeting** schaltet die Notizen aus, wenn das Meeting endet. **Jedes Meeting** startet sie in jedem neuen Meeting.

Sie können auch den Schalter **Live-Notizen machen** unter **Einstellungen > Live-Notizen und Briefing** verwenden. Um die Notizen für das Meeting, in dem Sie sind, zu beenden, wählen Sie im Menü **...** des Bereichs **Notizen für dieses Meeting beenden**.

### Was Sie bekommen {#what-you-get}

Eine Seite, kein Chat. Sie ist so aufgebaut:

- **Themen** als Überschriften, jeweils mit der Zeit, zu der sie begannen
- Eine Zusammenfassungszeile unter einem Thema, wenn es eine gibt
- Notizen sowie Zeilen für **Entscheidung**, **Aufgabe** und **Frage**, jeweils auf eigene Weise gekennzeichnet (nicht nur durch Farbe)
- Personen, Orte, Organisationen, Daten und Zahlen sind abgesetzt. **Personen und Orte farbig hervorheben** schaltet die Tönung ein oder aus. Daten und Zahlen stehen in jedem Fall in kräftigerer Schrift

Klicken Sie auf eine Zeit, um zu diesem Moment im Transkript zu springen.

### Zu Ihren eigenen machen {#make-them-yours}

Sie können jede Zeile bearbeiten. Klicken Sie sie an und drücken Sie `Enter` (oder `F2`) zum Bearbeiten, `P` zum Anheften, `Delete` zum Entfernen. Das Menü **...** einer Zeile enthält **Bearbeiten**, **Anheften**, **Zeile darunter hinzufügen**, **Als Markdown kopieren**, **Im Transkript zu ... springen** und **Löschen**. Sie können eine Zeile zwischen **Notiz**, **Entscheidung**, **Aufgabe** und **Frage** umstellen. **Rückgängig** unten nimmt Ihre letzte Änderung zurück.

NexQ ändert oder entfernt nie eine Zeile, die Sie bearbeitet oder angeheftet haben. Es berührt nur die letzten zwei Themen, fügt pro Aktualisierung höchstens 12 Änderungen hinzu und begrenzt die Länge einer Zeile.

### Wann sie sich aktualisieren {#when-they-update}

Steht **Aktualisierungen** auf **Automatisch** (Standard), aktualisiert NexQ die Notizen:

- Nach etwa 100 neuen Wörtern und einer kurzen Pause von 2 Sekunden, und mindestens 20 Sekunden nach der letzten Aktualisierung
- Nach 90 Sekunden ohne Aktualisierung, wenn mindestens 15 neue Wörter warten
- Wenn Sie auf **Jetzt aktualisieren** klicken oder im Meeting-Fenster `N` drücken
- Wenn das Meeting endet, noch einmal, bis das Übrige abgedeckt ist oder etwa 20 Sekunden verbraucht sind. Das Beenden des Meetings wird dadurch nie verzögert

Bei Stille läuft nichts, und es läuft immer nur eine Aktualisierung. Wird gerade eine Live-Antwort geschrieben, warten die Notizen.

**Manuell** (oder **Nur auf Anfrage aktualisieren** im Menü **...**) läuft nie ungefragt, auch nicht am Ende des Meetings. Das Ende markiert nur, was nie gesendet wurde (die Notizen zeigen dann **Nicht automatisch aktualisiert**), und **Notizen aktualisieren** und **Weitermachen** arbeiten wie bei jedem anderen beendeten Meeting mit einem Klick auf Basis des gespeicherten Transkripts.

**Wie die Notizen endeten.** Ist das Meeting vorbei, sagen der Bereich und die Registerkarte **Notizen** des Meetings mit einer Überschrift und einem Satz, wie die Notizen endeten:

| Überschrift | Satz |
|---------|----------|
| **Fertig** | Die Notizen decken das ganze Gespräch ab. |
| **Am Limit beendet** | Die Notizen wurden am von Ihnen festgelegten Limit beendet. |
| **Durch einen Fehler beendet** | Die Notizen wurden wegen eines Fehlers beendet (der Fehler folgt). |
| **Durch ein Nutzungslimit beendet** | Die Notizen wurden beendet, weil das Nutzungslimit Ihres Tarifs erreicht war. |
| **Angehalten** | Die Notizen waren angehalten, als das Meeting endete. |
| **Nicht automatisch aktualisiert** | Die Notizen standen auf manuell und wurden daher nicht von selbst aktualisiert. |
| **Vorzeitig beendet** | Bei der letzten Aktualisierung ist die Zeit abgelaufen. |
| **Beendet** | Sie haben die Notizen beendet oder ausgeschaltet, bevor das Meeting endete. |
| **Unterbrochen** | NexQ wurde geschlossen, bevor die Notizen fertig waren. |
| **Nichts zu notieren** | Die Notizen haben das ganze Gespräch gelesen und nichts zum Aufschreiben gefunden. (Die Notizseite zeigt dann **Nichts zu notieren**, statt leer zu sein.) |
| **Für ein anderes Meeting beendet** | Die Notizen wurden beendet, weil ein anderes Meeting begann (während sie aktualisiert wurden). |

**Nicht abgedeckt.** NexQ ermittelt aus dem Gespeicherten, welcher Teil des Gesprächs nie in die Notizen gelangt ist, sodass es bekannt ist, unabhängig davon, was sie beendet hat (auch wenn NexQ mittendrin geschlossen wurde). Der Bereich und die Registerkarte sagen es, zum Beispiel **Nicht abgedeckt: 2:00 bis 40:00**.

**Notizen aktualisieren** holt das nach. Ein Klick macht über das gespeicherte Transkript so viele Aktualisierungen wie nötig, bis alles abgedeckt ist, das Limit erreicht ist oder eine Aktualisierung fehlschlägt (insgesamt höchstens etwa 10 Minuten). Endeten die Notizen am Limit, hebt **Weitermachen** das Limit um den Betrag in Ihren Einstellungen an und deckt dann im selben Klick den Rest ab. Diese beiden Schaltflächen erscheinen auch nach dem Meeting auf der Registerkarte **Notizen**. Während die Aktualisierung arbeitet, auch zwischen ihren Durchgängen, bleibt der Zustand **Notizen werden gemacht**, und es wird keine Schaltfläche angeboten. Kann sie nicht laufen, sagt sie, warum: Ein anderes Meeting läuft live (sie konkurriert nie mit einem Live-Meeting: Sie wird abgelehnt, solange ein anderes Meeting live ist, und eine laufende Aktualisierung hält sofort an, wenn ein neues Meeting startet, mit der Meldung **Für ein anderes Meeting beendet**), es gibt keine Notizen, es gibt nichts Neues hinzuzufügen, das Limit ist erreicht oder das gespeicherte Transkript hat in diesem Teil nichts (der Hinweis **Nicht aktualisiert**). Das Löschen des Meetings oder das Beenden der Notizen hält eine laufende Aktualisierung an. Am Ende eines Live-Meetings unternimmt NexQ nach drei Fehlschlägen einen letzten begrenzten Versuch, es sei denn, die Ursache lässt sich durch Wiederholen nicht ändern (kein Schlüssel) oder es ist ein Tariflimit.

Der Bereich sagt in Worten, was er gerade tut:

| Was er sagt | Bedeutung |
|--------------|---------|
| **Aus** | Notizen sind nicht eingeschaltet |
| **Wartet auf Sprache** | Ein, noch nichts gesagt |
| **Ein** | Ein, zwischen zwei Aktualisierungen. Im automatischen Modus zählt er herunter, zum Beispiel „nächste Aktualisierung in 12 s“ |
| **Notizen werden gemacht** | Ein Modellaufruf läuft |
| **Wartet auf Sie**, „Jetzt aktualisieren“ drücken | Manueller Modus |
| **Angehalten** | Von Ihnen angehalten, am Limit oder durch ein Tariflimit |
| **Beendet** | Von Ihnen beendet oder nach wiederholten Fehlschlägen |

Die Schaltflächen folgen dem Zustand. **Jetzt aktualisieren** (auch `N`) ist abgeblendet, während ein Aufruf läuft. **Notizen anhalten** und **Fortsetzen** halten die Notizen an und setzen sie fort. Nach **Notizen für dieses Meeting beenden** startet **Notizen neu starten** sie wieder. Eine Schaltfläche, die gerade nichts bewirken kann, wird nicht angezeigt. Ein Befehl ohne laufendes Meeting sagt das, statt nichts zu tun.

### Modell, Detailgrad und Sprache {#model-detail-and-language}

Unter **Einstellungen > Live-Notizen und Briefing** oder **Modell, Detailgrad und Limit** im Menü des Bereichs:

| Einstellung | Auswahl |
|---------|---------|
| **Modell** | **Automatisch** (nennt das Modell, das es verwenden wird) oder jeder Anbieter, jedes Modell und jede Aufwandsstufe, die Sie wählen |
| **Aktualisierungen** | **Automatisch** oder **Manuell** |
| **Detailgrad** | **Kurz**, **Standard** oder **Ausführlich** |
| **Sprache der Notizen** | **Sprache des Meetings** oder eine von 12 Sprachen |
| **Limit pro Meeting** | 30k, 60k, 120k, 240k oder 500k Tokens |

**Automatisch** funktioniert so, und es wird vor jedem Lauf neu ermittelt, sodass ein Anbieter, zu dem Sie wechseln, oder eine Modellliste, die später eintrifft, für den nächsten Lauf gilt (nicht für einen, der schon läuft). Bei einem Abonnement (Claude, Codex oder Antigravity) oder OpenCode (Beta) nutzt es die schnelle Stufe der CLI. Bei OpenAI, Anthropic, Gemini oder Groq nimmt es das erste kleine Modell aus einer kurzen Liste (zum Beispiel ein Nano-, Mini-, Haiku-, Flash- oder Llama-8B-Modell), das in der eigenen Modellliste Ihres Anbieters enthalten ist. Diese Liste wird im Hintergrund abgerufen, höchstens einmal am Tag, mit Ihrem Schlüssel und nie während einer Live-Antwort. Bis sie eintrifft oder wenn nichts von der kurzen Liste angeboten wird, nutzt es Ihr aktives Modell und sagt das („active model“). Bei OpenRouter nutzt es die Preise, die OpenRouter auflistet: Unter den Chat-Modellen für Text mit mindestens 32k Tokens Platz, ohne kostenlose Modelle, es sei denn, Ihr aktives Modell ist kostenlos, nimmt es das günstigste Modell der kurzen Liste, wobei Lesen viermal so viel zählt wie Schreiben. Bei Ollama, LM Studio oder einem eigenen Server nutzt es immer Ihr aktives Modell und ist dort daher nicht günstiger. Die Bezeichnung sagt **(cheapest)** nur, wenn die Wahl das erste Modell der kurzen Liste ist (oder bei OpenRouter nichts Passendes weniger kostet), und sonst **(small model)**. Um ein bestimmtes Modell zu nutzen, wählen Sie es selbst. Das Briefing und die Gedächtnisvorschläge folgen derselben Regel.

Wechselt Ihr automatisches Modell von Ollama oder LM Studio (ein Modell auf Ihrem PC) zu einem Online-Anbieter, zum Beispiel weil Sie in den Einstellungen den Anbieter gewechselt haben, steht dort eine Zeile **Die Notizen verwenden jetzt (Anbieter) (online).** mit **Ausblenden**, damit Sie wissen, dass das Transkript jetzt Ihren PC verlässt. Das Briefing sagt dasselbe. Sie erscheint einmal pro Wechsel, bis Sie sie ausblenden.

Kann das Modell nicht antworten (kein Schlüssel, Tariflimit, Server läuft nicht), wechselt NexQ nicht zu einem anderen. Ein Tariflimit zeigt **Notizen angehalten** mit dem Grund und **Erneut versuchen**. Drei Fehlschläge hintereinander zeigen **Notizen beendet** mit dem Grund. Beide bieten **Modell ändern** und **Erneut versuchen** oder **Notizen neu starten** an. NexQ kann auch Notizen eines kleinen lokalen Modells lesen, das in einfachen Zeilen statt in strukturierter Ausgabe antwortet, und verwirft alles, was es nicht lesen kann.

### Kosten und das Limit {#cost-and-the-limit}

Notizen verbrauchen die Tokens Ihres Anbieters und kosten daher, was Ihr Anbieter dafür berechnet. NexQ hält jede Anfrage klein: Es sendet die neuen Zeilen des Transkripts und eine kurze Gliederung der bisherigen Notizen, nicht noch einmal das ganze Meeting. Es zählt die Tokens, die der Anbieter als neue Eingabe meldet, plus die Ausgabe (oder eine Schätzung, wenn der Anbieter es nicht sagt). Die Fußzeile zeigt es, zum Beispiel **12k von 120k Tokens**.

Das Standardlimit sind **120k Tokens** pro Meeting. Erreichen die Notizen es, halten sie an, und der Bereich fragt:

> **Weiter Notizen machen?** Die Notizen haben 120k Tokens verbraucht, das von Ihnen festgelegte Limit. Mit „Weitermachen“ kommen 120k weitere hinzu.

Wählen Sie **Weitermachen**, um fortzufahren (es fügt noch einmal denselben Betrag hinzu), oder **Beenden**, um die vorhandenen Notizen zu behalten. Bis Sie wählen, wird nichts mehr gesendet. Wählen Sie unter **Limit pro Meeting** ein kleineres Limit, wenn Sie eine engere Obergrenze wollen. Ein neues Limit gilt sofort: Heben Sie es über das Verbrauchte, können Notizen, die am Limit angehalten haben, weitermachen, und senken Sie es darunter, halten sie an.

Bei einem Abonnement von Claude, Codex oder Antigravity verbrauchen die Notizen Ihren Tarif statt Geld, und ein Tariflimit hält sie mit dem Grund an. OpenCode (Beta) nutzt das Konto oder den Schlüssel des Anbieters, den Sie darin gewählt haben.

### Kapitel {#chapters}

Die **Themen** Ihrer Notizen sind zugleich die **Kapitel** des Meetings. Kapitel brauchen keinen zusätzlichen Modellaufruf und keine Einstellung: Sie folgen den Themenüberschriften der Live-Notizen. Sind die Notizen aus, hat ein Meeting keine Kapitel.

- **Im Live-Transkript** erscheint ein Kapitel als dünne Linie mit seiner Startzeit und seinem Titel, vor der ersten Zeile, die nach seinem Beginn gesagt wurde. Ein Thema, das in den Notizen umbenannt wird, wird hier umbenannt, und eines, das Sie aus den Notizen löschen, verschwindet aus dem Transkript.
- **In einem gespeicherten Meeting** sind die Kapitel in der Audio-Wellenform als gestrichelte Linien markiert, und in den Szenario-Exporten werden sie zu Abschnitten mit den jeweils gesagten Zeilen: **Topics Covered** in den Lernnotizen (Vorlesung) und **Agenda Items** im Meeting-Protokoll (Team-Meeting). Sie werden gespeichert, wenn die Notizen fertig sind, am Ende des Meetings, daher behält ein Meeting, dessen Notizen unterbrochen wurden (NexQ mittendrin geschlossen), keine.
- **Für andere Apps** listet das Werkzeug `get_meeting` von [KI-Apps verbinden](other-ai-apps.md) die Kapitel eines Meetings mit ihren Start- und Endzeiten auf.

Ein Kapitel endet dort, wo das nächste beginnt. Entfernen Sie das Transkript eines Meetings mit der [Aufbewahrung](configuration.md#keeping-recordings-and-transcripts), bleiben seine Kapitel erhalten.

### Behalten und exportieren {#keep-and-export}

Notizen werden laufend mit dem Meeting gespeichert. Öffnen Sie ein vergangenes Meeting und nutzen Sie die Registerkarte **Notizen**: Sie zeigt dieselbe Seite, bearbeitbar, mit **Als Markdown kopieren** und **Als Datei speichern** (eine `.md`-Datei). Im Live-Bereich finden Sie **Alles als Markdown kopieren** im Menü **...**.

### Notizen in Ihren Antworten {#notes-in-your-answers}

Die Antworten von **Rückblick** und **Nachfragen** tragen eine kurze Gliederung der bisherigen Notizen, höchstens etwa 700 Tokens, als Referenzdaten. Die anderen Aktionen nicht. Eine Live-Antwort wartet nie auf die Notizen.

### Was die Notizen sehen {#what-notes-see}

Live-Notizen lesen **nur das Transkript**: die neuen Zeilen mit Zeit und Sprecher und die bisherigen Notizen. Sie lesen nie Ihre Dokumente, Ordner, Werkzeuge, Ihr Gedächtnis oder Ihre Gesprächspunkte und nutzen den Arbeitsbereich überhaupt nicht. Das Transkript geht an das Modell, das Sie für die Notizen gewählt haben. Ein lokales Modell behält es auf Ihrem PC.

## Das Briefing {#the-brief}

### Einschalten {#turn-it-on}

Das Briefing wird **pro Arbeitsbereich** eingeschaltet, und das ist sein einziger Schalter. Klicken Sie im Bereich **Briefing** auf **Briefing einschalten**. Bevor Sie das tun, sagt der Bereich, welches Modell er verwenden wird. Danach startet es in jedem Meeting dieses Arbeitsbereichs. **Briefing ausschalten** im Menü **...** des Bereichs schaltet es für den Arbeitsbereich aus. Das Briefing ist in einem Arbeitsbereich aus, bis Sie das tun. Es ist kein Ein/Aus-Schalter in den Einstellungen: **Einstellungen > Live-Notizen und Briefing** enthält nur sein Modell und sein Limit.

### Was Sie bekommen {#what-you-get-1}

Ein kurzes Blatt, das dem Gespräch folgt:

- **Gerade im Gespräch**: das besprochene Thema und das Alter des Blattes (zum Beispiel „vor 12 s“). Darunter eine Zeile mit dem Punkt, den man sich merken sollte, wenn es einen gibt.
- Bis zu **3 Fakten** aus Ihrem Arbeitsbereich. Jeder Fakt hat eine Farbe und ein Symbol dafür, woher er stammt: ein vergangenes Meeting (blau), ein Dokument (violett), eine Datei in Ihrem Ordner (bernsteinfarben) oder ein Gesprächspunkt (grün). Beträge, Daten und Prozentwerte stehen fett, ebenso ein kurzer Anfang vor einem Doppelpunkt.
- Unter jedem Fakt ein **Quellen-Chip**. Klicken Sie darauf, um im Hauptfenster zu öffnen, woher der Fakt stammt:
  - ein **Meeting** öffnet sich an dem zitierten Moment (der Chip zeigt die Zeit, etwa 1:05)
  - ein **Dokument** öffnet die Bibliothek mit markierter Zeile
  - eine **Datei in einem Ordner** zeigt diese Datei, mit einer Schaltfläche zum Öffnen ihres Ordners
  - ein **Gesprächspunkt** öffnet sich im Editor für Gesprächspunkte
- **Dazu fragen**, um den Assistenten zum Thema samt seinen Fakten zu fragen, und **Anheften**, um das Thema oben und geöffnet zu halten, nachdem das Gespräch weitergezogen ist
- **Frühere Themen**: jedes abgeschlossene Thema, auf eine Zeile eingeklappt. Klicken Sie darauf, um es zu öffnen. Die letzten 30 bleiben für das Meeting erhalten.

Auf dem Bildschirm wird nichts abgeschnitten: Ein langer Fakt, ein langes Thema oder ein langer Quellenname bricht auf mehrere Zeilen um, und das Blatt behält den ganzen Text. Nur ein Text von etwa 1.000 Zeichen oder mehr wird gekürzt und endet dann mit einem Auslassungszeichen (...); beim Darüberfahren steht das dort, und seine Quelle hat den Rest. (Live-Antworten erhalten eine kürzere Form jeder Zeile, sodass die Länge dessen, was Sie sehen, nicht ändert, was sie kosten.) Fahren Sie über einen Quellen-Chip, um seinen vollen Namen, was er ist und was ein Klick bewirkt zu sehen.

Eine Quelle, deren Herkunft NexQ nicht behalten hat, wird als schlichte gestrichelte Bezeichnung angezeigt, nicht als Schaltfläche, und ihre Hilfe beim Darüberfahren sagt, warum.

Das Öffnen einer Quelle holt das Hauptfenster nach vorn und verbirgt das Meeting-Fenster; die Schaltfläche **Zum Meeting zurückkehren** oben im Hauptfenster bringt das Meeting zurück. Ist während eines Meetings **Bei Bildschirmfreigabe ausblenden** an, wird das Hauptfenster vom Briefing aus nie gezeigt: Die Quelle wird dort bereitgestellt, Sie erhalten eine Meldung und können sie nach dem Meeting öffnen.

Ist das Blatt für Antworten zu alt, sagt das sein Alter beim Darüberfahren, und die Schaltfläche **Aktualisieren** oben hebt sich ab.

Passt im Arbeitsbereich nichts, sagt der Bereich „Dazu gibt es in Ihrem Arbeitsbereich noch nichts“.

Ein Fakt erscheint nur, wenn er eine Passage zitiert, die wirklich an das Modell gesendet wurde, und wenn seine Namen und Zahlen in dieser Passage stehen. Wechselt das Thema, wird das alte Blatt sofort ausgeblendet („Das alte Blatt ist ausgeblendet, damit Antworten es nicht verwenden.“) und ein neues vorbereitet.

**Live-Antworten nutzen es.** Jede Live-Antwort trägt das neueste Blatt, wenn es weniger als 4 Minuten alt ist und zur aktuellen Einrichtung des Arbeitsbereichs gehört. Antworten warten nie darauf. Der Bereich sagt **Antworten nutzen dieses Briefing, solange es aktuell ist.** oder **Zu alt für Antworten. Aktualisieren Sie es, um es wieder zu nutzen.** Ändern Sie, was das Meeting nutzt, wird das Blatt geleert.

### So funktioniert es {#how-it-works}

1. Etwa alle 30 Sekunden Sprache durchsucht NexQ den Arbeitsbereich **auf Ihrem PC**. Das ist eine Stichwortsuche über die vergangenen Meetings, Dokumente, Ordner in seiner Bibliothek ([Ordner](workspaces.md#folder-text-search)), als KI-Kontext markierte Gesprächspunkte und das gespeicherte Gedächtnis des Arbeitsbereichs. Sie ruft kein Modell auf.
2. Es bittet das Modell nur dann um ein neues Blatt, wenn sich die Hälfte der besten Passagen geändert hat, das Thema gewechselt hat oder Sie auf **Aktualisieren** klicken, und nie öfter als alle 45 Sekunden. Es sendet etwa 2.500 Tokens an Passagen, das jüngste Transkript, Ihr gespeichertes Gedächtnis, die Anweisungen des Arbeitsbereichs und, falls es welche gibt, die Live-Notizen des Meetings.
3. Das Modell schreibt das Blatt in höchstens 350 Tokens.

**Briefing anhalten** und **Fortsetzen** halten es an und setzen es fort, und **Aktualisieren** erstellt sofort ein neues Blatt (abgeblendet, solange eines entsteht). Wurde es beendet, startet die Schaltfläche **Neu starten** es wieder. Eine Schaltfläche, die gerade nichts bewirken kann, wird nicht angezeigt. Der Zustand wird in Worten gesagt: **Aus**, **Wartet auf Sprache**, **Ein** (mit „nächste Aktualisierung in 12 s“ zwischen den Aufrufen), **Arbeitsbereich wird geprüft** (ein Aufruf läuft), **Angehalten** oder **Beendet**. Solange es noch kein Blatt gibt, sagt der Bereich **Noch nichts anzuzeigen**.

### Modell und das Limit {#model-and-the-limit}

**Modell und Limit** im Menü **...** des Bereichs oder **Einstellungen > Live-Notizen und Briefing** legen das Modell fest (**Automatisch** nennt das Modell, das es nutzt, nach der [gleichen Regel wie die Notizen](#model-detail-and-language)) und das **Limit pro Meeting**: 30k, 60k, 120k (Standard) oder 240k Tokens. Ein neues Limit gilt sofort. Ein Briefing verbraucht grob 60k Tokens pro Stunde Gespräch, daher deckt der Standard etwa zwei Stunden ab.

Ist das Limit erreicht, hält das Briefing an und sagt **Token-Limit erreicht**, mit **Weitermachen** (fügt denselben Betrag hinzu) oder **Beenden**. Schlägt das Modell fehl, nennt der Bereich den Grund und bietet **Modell ändern** und, wenn möglich, **Erneut versuchen** an. Es wechselt nie von selbst zu einem anderen Anbieter.

Das Briefing lässt sich nicht exportieren, da es nur für den Live-Moment da ist.

### Was das Briefing sendet {#what-the-brief-sends}

Das jüngste Transkript, die im Arbeitsbereich zu diesem Thema gefundenen Passagen, Ihr gespeichertes Gedächtnis, die Anweisungen des Arbeitsbereichs und die Live-Notizen des Meetings gehen an das Modell, das Sie für das Briefing gewählt haben. Durchsucht wird nur der Arbeitsbereich des Meetings selbst und was er außerdem nutzt. Das Briefing öffnet nie von selbst Dateien. Dateien, die nach geheimen Zugangsdaten aussehen (Namen wie `.env`, `*.key` oder solche, die `credential`, `secret`, `token` oder `password` enthalten), werden gar nicht erst indexiert.

## Datenschutz auf einen Blick {#privacy-at-a-glance}

| | Notizen | Briefing |
|---|-------|-------|
| Sendet an das Modell | Die Transkriptzeilen und die bisherigen Notizen | Das Transkript, Passagen aus dem Arbeitsbereich, gespeichertes Gedächtnis, die Anweisungen des Arbeitsbereichs, die Live-Notizen |
| Liest den Arbeitsbereich | **Nie** | Ja, nur den Arbeitsbereich des Meetings und was er nutzt |
| Läuft | Auf dem Modell, das Sie wählen, mit Ihrem Schlüssel oder Tarif | Ebenso |
| Standardmäßig aus | Ja | Ja |
| Kann ein lokales Modell nutzen | Ja | Ja |

## Tipps {#tips}

- **Beginnen Sie mit Automatisch und Standard.** Bei einem Abonnement ist das die schnelle Stufe. Bei den wichtigsten API-Anbietern ist es ein kleines Modell, sobald die Liste Ihres Anbieters bekannt ist, und bei lokalen Servern Ihr aktives Modell. Der Bereich nennt das Modell, bevor Sie etwas einschalten, sodass Sie sehen, was es kosten wird.
- **Nutzen Sie ein lokales Modell für Notizen**, wenn das Gespräch Ihren PC nicht verlassen soll. Bei einem langen Meeting kann es langsamer sein.
- **Schalten Sie das Briefing in den Arbeitsbereichen ein, die viel Material haben**, etwa bei einem Kunden, mit dem Sie schon oft gesprochen haben.
- **Drücken Sie vor dem Ende N**, wenn Sie die Notizen bis zur letzten Minute wollen. Im automatischen Modus läuft beim Beenden des Meetings ohnehin eine letzte Aktualisierung. Im manuellen Modus nicht.

## Nächste Schritte {#next-steps}

- [Layout des Meeting-Fensters](meeting-layout.md): die Bereiche dorthin legen, wo Sie sie wollen
- [Arbeitsbereiche](workspaces.md): was das Briefing durchsucht
- [Chat im Arbeitsbereich](workspace-chat.md): nach dem Meeting Fragen stellen
- [Leitfaden KI-Anbieter](ai-providers.md): das Modell für Notizen und Briefing wählen
