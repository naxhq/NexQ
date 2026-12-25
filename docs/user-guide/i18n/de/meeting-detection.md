---
sourceHash: 94b1d9f135b5
sidebarLabel: Meeting-Erkennung
description: NexQ erkennt Anrufe in Zoom, Teams und Google Meet, startet und beendet Meetings automatisch und legt pro App fest, ob es vorher fragt.
---

# Meeting-Erkennung {#meeting-detection}

Beginnt ein Anruf in Zoom, Microsoft Teams, Google Meet, Webex oder einer anderen Anruf-App, bemerkt NexQ das. Für jede App legen Sie fest, was geschieht: NexQ fragt Sie, startet ein Meeting von selbst oder lässt diese App in Ruhe. Wenn der Anruf endet, kann NexQ auch das Meeting beenden.

Die Meeting-Erkennung funktioniert unter Windows, unter macOS 14 (Sonoma) oder neuer und unter Linux mit PipeWire. Was sie auf einem Mac oder unter Linux erkennen kann, hängt von Ihrem System ab: siehe [macOS und Linux](#macos-and-linux). Wo sie nicht funktionieren kann, ist der Schalter aus und sagt, warum.

## So funktioniert es {#how-it-works}

NexQ prüft alle 3 Sekunden, welche App Ihr Mikrofon nutzt (das lässt sich von jeder Sekunde bis alle 10 Sekunden ändern). Jede Prüfung dauert einige Millisekunden. Hält eine Anruf-App das Mikrofon einige Sekunden lang, wertet NexQ das als Meeting. **NexQ hört nie Audio, bevor ein Meeting beginnt**: Es liest nur, welcher Prozess das Mikrofon geöffnet hat, und die Titel der Fenster dieser App.

- **Desktop-Apps.** Eine Anruf-App zählt, sobald sie das Mikrofon nutzt.
- **Browser.** Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc und, auf einem Mac, Safari zählen nur, wenn ihr aktiver Tab ein Anruf ist. Browser nutzen das Mikrofon auch für anderes, etwa Spracheingabe und Rekorder.
- **Eine Meldung pro Anruf.** Wenn Sie die Meldung schließen, kommt sie für denselben Anruf nicht wieder. Ein Anruf gilt etwa 10 Sekunden, nachdem die App das Mikrofon freigegeben hat, als beendet.
- **Nie während einer Aufnahme.** Solange schon ein NexQ-Meeting läuft, erscheint keine Meldung.

## Welche Apps erkannt werden {#which-apps-are-detected}

| App | Desktop-App | In einem Browser (der Titel des Tabs) | Standard |
|---|---|---|---|
| Zoom | Zoom | „Zoom Meeting“ oder „Zoom Webinar“ | Fragen |
| Microsoft Teams | Teams | „... \| Microsoft Teams“ | Fragen |
| Google Meet | keine | „Meet - ...“ oder „Google Meet“ | Fragen |
| Webex | Webex | „Webex“ | Fragen |
| GoTo | GoTo, GoToMeeting | „GoTo Meeting“, „GoToMeeting“, „GoTo Webinar“, „GoToWebinar“ | Fragen |
| RingCentral | RingCentral, RingCentral Meetings | „RingCentral“ | Fragen |
| Whereby | keine | „Whereby“ | Fragen |
| Jitsi | Jitsi Meet | „Jitsi“ im Titel, auch bei einer selbst gehosteten Instanz | Fragen |
| Gather | Gather | „Gather“ oder „Gather Town“ | Nicht fragen |
| Element | Element | „Element“ | Nicht fragen |
| Slack-Huddles | Slack | eine Slack-Seite oder ein Pop-out, auf dem „huddle“ steht | Nicht fragen |
| Discord | Discord | „Discord“ | Nicht fragen |
| WhatsApp | WhatsApp | „WhatsApp“ | Nicht fragen |

Die Chat-Apps sind standardmäßig aus, weil ein Anruf dort eine Nebenfunktion ist und auch eine Sprachnachricht das Mikrofon belegt. Schalten Sie eine in den Einstellungen ein, wenn Sie dort Meetings abhalten.

Eine App, die nicht in dieser Liste steht, wird nicht erkannt. Um sie trotzdem aufzunehmen, starten Sie das Meeting selbst.

## macOS und Linux {#macos-and-linux}

Anruf-Apps auf dem Desktop werden auf jedem unterstützten System erkannt. Für einen Anruf in einem Browser-Tab muss NexQ die Titel der Browserfenster lesen, und nicht jedes System lässt das zu:

| System | Anrufe in einem Browser-Tab |
|---|---|
| macOS 14 oder neuer | Sobald Sie NexQ unter **Systemeinstellungen > Datenschutz & Sicherheit > Bedienungshilfen** erlauben. Der Zugriff auf die Bildschirmaufnahme genügt auch. |
| Linux unter X11 | Ja |
| Linux unter KDE Plasma (Wayland) | Ja |
| Linux unter einem anderen Wayland-Desktop, etwa GNOME | In Firefox. In anderen Browsern nur, wenn sie unter XWayland laufen. |

Fehlt etwas, sagt **Einstellungen > Allgemein > Meetings erkennen** das. Auf einem Mac fragt **In den Systemeinstellungen erlauben** dort nach dem Zugriff. Sagt NexQ nach einem Update immer noch, dass der Zugriff fehlt, obwohl sein Schalter an ist, entfernen Sie NexQ aus der Liste der Bedienungshilfen und fügen Sie es erneut hinzu.

Gibt eine Anruf-App das Mikrofon frei, während Sie stummgeschaltet sind, kann NexQ das für das Ende des Anrufs halten. Klicken Sie auf **Weitermachen**, wenn der Countdown erscheint, oder schalten Sie [das Beenden des Meetings mit dem Anruf](#ending-the-meeting-when-the-call-ends) aus.

## Pro App festlegen, was geschieht {#choose-what-happens-for-each-app}

Öffnen Sie **Einstellungen > Allgemein > Meetings erkennen**. Unter **Wenn ein Anruf beginnt in** hat jede App drei Möglichkeiten:

| Auswahl | Was NexQ tut |
|---|---|
| **Fragen** | Zeigt die Meldung oben auf Ihrem Bildschirm. Klicken Sie auf **NexQ starten**, um zu beginnen. |
| **Automatisch starten** | Startet ein Meeting ohne Nachfrage. Es startet leise: Das Meeting-Fenster nimmt dem Anruf weder den Bildschirm noch die Tastatur weg. |
| **Nicht fragen** | Lässt die App in Ruhe. |

Meeting-Apps starten auf **Fragen**. Die Chat-Apps (Gather, Element, Slack-Huddles, Discord, WhatsApp) starten auf **Nicht fragen**.

Ein automatisch gestartetes Meeting wird nach dem Anruf benannt (oder nach der App, wenn der Anruf keinen Titel hat), in Ihrem Standard-Arbeitsbereich abgelegt und startet mit dem Szenario dieses Arbeitsbereichs, oder mit **Starten als**, wenn der Arbeitsbereich keines hat.

### Wenn Sie eine frühere Version genutzt haben {#if-you-used-an-earlier-version}

Frühere Versionen hatten für Zoom, Teams, Google Meet, Webex, Slack und Discord je einen Ein/Aus-Schalter. NexQ behält Ihre Auswahl: Eine App, die an war, steht jetzt auf **Fragen**, eine, die aus war, auf **Nicht fragen**. Slack und Discord, die aus starteten, bleiben also auf **Nicht fragen**, sofern Sie das nicht geändert haben. Die in Version 3.3.0 neuen Apps übernehmen die oben genannten Standards. Nichts wird für Sie auf **Automatisch starten** gestellt.

## Der Meeting-Name {#the-meeting-name}

Die Meldung übernimmt den Titel des Anrufs, wenn die App einen anzeigt:

| App | Quelle des Titels |
|---|---|
| Microsoft Teams | Der Titel des Meeting-Fensters (`Weekly sync \| Microsoft Teams` ergibt „Weekly sync“) |
| Google Meet | Der Tab-Titel, wenn Meet den Namen des Kalendertermins anzeigt. Ein bloßer Meeting-Code (`abc-defg-hij`) bedeutet: kein Titel. |
| Zoom | Das Meeting-Fenster von Zoom heißt meist nur „Zoom Meeting“, daher ist der Name oft leer. |
| Webex | Der Titel des Meeting-Fensters, wenn es einen hat |
| GoTo, RingCentral, Whereby, Jitsi | In einem Browser das, was vom Tab-Titel nach dem Namen der App übrig bleibt. Ihre Desktop-Apps zeigen keinen Titel. |
| Slack, Discord, WhatsApp, Element, Gather | Keine. Ein Anruf dort wird nach einer Person oder einem Raum benannt, daher nimmt NexQ den Namen der App. |

Klicken Sie in der Meldung auf den Namen, um einen eigenen einzutippen. NexQ stellt ihn vor den üblichen Namen und verbindet beide mit einem Bindestrich. Tippen Sie `Weekly sync` ein, heißt das Meeting `Weekly sync`, ein Bindestrich, dann `Meeting 2026-10-23 15:02`. Ohne Titel steht stattdessen der Name der App vorn, zum Beispiel `Zoom`, ein Bindestrich, dann `Meeting 2026-10-23 15:02`.

Der Pfeil neben **NexQ starten** wählt für diesen Anruf die Meeting-Art (Team-Meeting, Interview, Vorlesung …), und die Schaltfläche für den Arbeitsbereich wählt den Arbeitsbereich.

## Die kleine Anzeige {#the-pill}

Sobald ein Meeting aus einem Anruf gestartet wurde, egal ob Sie auf **NexQ starten** gedrückt haben oder die App auf **Automatisch starten** stand, wird die Meldung zu einer kleinen Anzeige oben auf Ihrem Bildschirm: **Meeting gestartet · Zoom**. Sie hat zwei Schaltflächen:

- **Rückgängig** beendet das Meeting und löscht es. Es gibt sie nur in den ersten 60 Sekunden des Meetings. Danach heißt die Schaltfläche **Beenden**, die das Meeting stoppt und behält.
- **Öffnen** holt das Meeting-Fenster nach vorn. Ein automatisch gestartetes Meeting bleibt Ihnen aus dem Weg, bis Sie **Öffnen** drücken.

Die Anzeige verschwindet nach etwa 4 Sekunden von selbst. Halten Sie die Maus darüber oder fokussieren Sie sie mit der Tastatur, bleibt sie bis zu 15 Sekunden offen. Danach schließt sie sich trotzdem, sodass eine auf ihr liegen gelassene Maus sie nicht festhalten kann. **Esc** schließt sie.

## Das Meeting beenden, wenn der Anruf endet {#ending-the-meeting-when-the-call-ends}

**Meeting beenden, wenn der Anruf endet** ist standardmäßig an und bleibt es auch bei einem Upgrade. Es gilt nur für ein Meeting, das aus einem erkannten Anruf gestartet wurde. Ein Meeting, das Sie selbst gestartet haben, oder eines vor Ort wird auf diese Weise nie beendet.

Endet der Anruf, erscheint eine kleine Anzeige: **Anruf beendet · Endet in 30 s**.

- **Weitermachen** bricht den Countdown ab. Dieses Meeting wird nicht mehr automatisch beendet.
- **Jetzt beenden** beendet das Meeting sofort, als hätten Sie Stopp gedrückt.
- Tun Sie nichts, endet das Meeting nach den 30 Sekunden. Kommt der Anruf vorher zurück (Sie sind wieder beigetreten), wird der Countdown abgebrochen.

Wiederbeitreten und das Wechseln von Audiogeräten sind kurz genug, um nicht zu zählen: Der Countdown beginnt erst, nachdem der Anruf etwa 10 Sekunden lang weg war. Übernimmt ein anderer Anruf, zum Beispiel wenn Sie einen Zoom-Anruf verlassen und einem in Teams beitreten, endet das erste Meeting sofort, und der neue Anruf wird nach der Wahl seiner App behandelt (eine Meldung, ein automatischer Start oder nichts).

Schalten Sie den Schalter unter **Einstellungen > Allgemein > Meetings erkennen** aus, und kein Meeting endet von selbst.

## Weitere Einstellungen {#other-settings}

**Einstellungen > Allgemein > Meetings erkennen** enthält außerdem:

- **Ein/Aus.** Die Erkennung ist standardmäßig an.
- **Starten als.** Die Meeting-Art, mit der eine Meldung startet.
- **Meldung ausblenden nach.** 30 Sekunden, 1 Minute (Standard), 2 Minuten oder bis der Anruf endet. Der Timer pausiert, solange Ihre Maus über der Meldung ist.
- **Nach Anrufen suchen.** Wie oft NexQ prüft: jede Sekunde oder alle 2, 3 (Standard), 5 oder 10 Sekunden.

Tastatur: **Enter** startet das Meeting, und **Esc** schließt die Meldung. Ist [Bei Bildschirmfreigabe ausblenden](../../README.md#privacy) an, sind die Meldung und die kleine Anzeige auch in der Bildschirmfreigabe verborgen.

Bitte sagen Sie den anderen Teilnehmenden immer, dass das Meeting transkribiert wird.
