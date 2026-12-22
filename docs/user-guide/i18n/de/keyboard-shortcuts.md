---
sourceHash: 0c5ad3c106be
sidebarLabel: Tastenkombinationen
description: Alle Tastenkombinationen von NexQ: globale Kürzel, Meeting-Tasten, Overlay-Tasten, Arbeitsbereiche und Navigation, mit Hinweisen zum Ändern.
---

# Tastenkombinationen {#keyboard-shortcuts}

NexQ kennt drei Arten von Tastenkombinationen: **globale Kürzel**, die auch funktionieren, wenn die App nicht den Fokus hat, **Meeting-Kürzel**, die während eines aktiven Meetings funktionieren, wenn das NexQ-Fenster den Fokus hat, und einzelne **Overlay-Tasten** für die Bereiche des Meeting-Overlays. Jede davon lässt sich unter Einstellungen > Hotkeys ändern (Esc, das die geöffneten Bereiche schließt, ist die einzige Ausnahme). Die Tasten in den Tabellen unten sind die Standardwerte.

## Hotkeys einstellen {#hotkey-configuration}

![Einstellungen für Hotkeys](../../website/public/screenshots/docs/settings-hotkeys.webp)

Einstellungen > Hotkeys ist eine einzige Liste aller Kürzel, gruppiert nach ihrer Aufgabe: Meetings, Fenster und Ansicht, KI und Fragen, Datenschutz und Overlay-Bereiche. Jede Zeile hat die Aktion, eine kurze Beschreibung, eine Angabe, wo die Taste gilt (Jede App, Overlay, Meeting-Fenster oder In NexQ) und die Taste selbst. Das Suchfeld oben findet eine Aktion über ihren Namen oder über ihre Taste, etwa `ctrl+m`.

- **Eine Taste ändern**: Klicken Sie darauf und drücken Sie die neue. `Esc` bricht ab, und `Tab` verlässt das Feld, ohne etwas zu ändern. Die Änderung gilt sofort und wird gespeichert.
- **Nicht festgelegt**: Wurden zwei Aktionen auf derselben Taste gespeichert (eine ältere Version erlaubte das), behält die zweite ihre Standardtaste, wenn diese frei ist, und zeigt sonst **Nicht festgelegt**. Sonst ändert sich nichts. Klicken Sie auf die Zeile, um ihr eine Taste zu geben.
- **Zurücksetzen**: Eine Zeile, die nicht auf ihrer Standardtaste steht, hat eine kleine Schaltfläche zum Zurücksetzen. **Alle zurücksetzen** in der Kopfzeile stellt jede Taste wieder her (die Schalter unten bleiben, wie sie sind).
- **Wo eine Taste gilt**: Eine Taste für **Jede App** braucht Ctrl, Alt oder Cmd/Win zusammen mit einer weiteren Taste, zum Beispiel `Ctrl+Shift+H`. Eine Taste für **In NexQ** ist eine Taste, mit oder ohne Modifikatoren; die Arbeitsbereich-Tasten und die Taste für das Dev-Protokoll sind In-NexQ-Tasten, die Ctrl, Alt oder Cmd brauchen, damit sie beim Tippen nicht stören. Eine **Overlay**-Taste ist ein einzelner Buchstabe oder eine Ziffer, allein gedrückt.
- **Eine Konfliktprüfung**: Eine Taste kann nur zu einer Aktion gehören. Wählen Sie eine, die vergeben ist, sagt NexQ, welche Aktion sie hat, und behält die alte Taste. Tasten, die NexQ für sich behält (`Escape`, Ctrl+C und die anderen Bearbeitungstasten sowie `Ctrl+Shift+D`, das den Demomodus umschaltet, eine nicht aufgeführte Entwicklertaste), können nicht genutzt werden.
- **Eine andere App hat die Taste**: Lehnt das System eine Taste für Jede App ab, weil ein anderes Programm sie schon hält, sagt NexQ das, und Sie können eine andere wählen. Passiert das später, beim Start von NexQ, nennt ein Hinweis die Aktion, die aus ist.
- **Schalter**: Jede Taste für Jede App hat einen Schalter. Schalten Sie ihn aus, um die Taste anderen Apps zurückzugeben, während NexQ läuft; die Aktion funktioniert weiter über die Menüs und Schaltflächen.

Die Zeilen für Bei Bildschirmfreigabe ausblenden, Aus jeder App helfen und Bildschirm in Fragen aufnehmen in Einstellungen > Allgemein zeigen ihre Taste und einen Link **In Hotkeys ändern**: Er öffnet diese Seite bei der Zeile und hebt sie kurz hervor.

## Globale Kürzel {#global-shortcuts}

Diese Kürzel sind systemweit registriert und funktionieren unabhängig davon, welche Anwendung den Fokus hat.

| Kürzel | Aktion | Beschreibung |
|----------|--------|-------------|
| `Ctrl+M` | Meeting starten / beenden | Startet ein neues Meeting, wenn keines aktiv ist; beendet das aktuelle Meeting, wenn eines läuft |
| `Ctrl+B` | Zwischen Overlay und Dashboard wechseln | Wechselt zwischen dem Launcher (Dashboard) und dem Overlay-Fenster (Meeting). Läuft kein Meeting, holt es das Dashboard zurück. In einem Texteditor von NexQ, etwa dem Editor für Gesprächspunkte, macht es stattdessen die Auswahl fett |
| `Ctrl+,` | Einstellungen öffnen / schließen | Schaltet den Einstellungsbereich um |
| `Ctrl+Shift+H` | Bei Bildschirmfreigabe ausblenden | Schaltet Bei Bildschirmfreigabe ausblenden ein oder aus |
| `Ctrl+Shift+Space` | Aus jeder App helfen | Erzeugt während eines Meetings KI-Hilfe, ohne zu NexQ zu wechseln. Stoppt eine laufende automatische Antwort |
| `Ctrl+Shift+S` | Bildschirm in Fragen aufnehmen | Friert während eines Meetings mit Claude (Abonnement) oder OpenCode Ihre Bildschirme ein, damit Sie einen Bereich aufziehen können (`Enter` nimmt den ganzen Bildschirm, auf dem Ihre Maus ist, `Esc` oder ein Rechtsklick bricht ab), hängt dann ein Bild dieses Bereichs an das Feld Fragen an, öffnet es und setzt den Cursor dorthin; drücken Sie Enter zum Senden. Vorerst nur unter Windows. Die eigenen Fenster von NexQ bleiben aus dem Bild draußen. Wird bei anderen Anbietern nicht genutzt, auch nicht bei einem OpenCode-Modell, das keine Bilder sehen kann, sodass die Taste für Ihre anderen Apps frei bleibt (nutzen Sie dort **Bildschirmtext lesen**) |

**Unter Linux mit Wayland** laufen **Meeting starten / beenden** und **Zwischen Overlay und Dashboard wechseln** (`Ctrl+M` und `Ctrl+B`, sofern Sie sie nicht geändert haben) über den Dienst für globale Kürzel Ihres Desktops (GNOME 48 oder neuer, KDE Plasma 6), sodass sie aus jeder App funktionieren. Beim ersten Start von NexQ bittet der Desktop Sie, sie zu bestätigen (Sie können dort andere Tasten wählen), und merkt sich Ihre Wahl. Der Desktop besitzt die Tasten dann: Einstellungen > Hotkeys zeigt die Taste, die er meldet, und schickt Sie zu den Systemeinstellungen, um sie zu ändern (GNOME: Einstellungen > Apps > NexQ; KDE Plasma: Systemeinstellungen > Tastatur > Kürzel). Eine in Einstellungen > Hotkeys auszuschalten gibt die Taste anderen Apps zurück; sie wieder einzuschalten zeigt den Dialog des Desktops erneut. Die anderen globalen Kürzel (Einstellungen, Bei Bildschirmfreigabe ausblenden, Aus jeder App helfen) laufen vorerst weiter über X11: Unter KDE Plasma und unter X11 funktionieren sie aus jeder App, unter GNOME mit Wayland aber nur, solange eine X11-App (eine, die über XWayland läuft) den Fokus hat. Die Meeting-Kürzel unten funktionieren wie gewohnt in den NexQ-Fenstern.

## Meeting-Kürzel {#meeting-shortcuts}

Diese Kürzel funktionieren, wenn ein Meeting aktiv ist und das NexQ-Fenster (Launcher oder Overlay) den Fokus hat. Sie lösen nichts aus, wenn Sie in Eingabefeldern, Textbereichen oder Dropdown-Listen tippen.

| Kürzel | Aktion | KI-Modus |
|----------|--------|---------|
| `Space` | KI-Hilfe erzeugen | Helfen: analysiert das Gespräch und liefert passende Hilfe. Stoppt eine laufende automatische Antwort |
| `1` | Sagen | Schlägt vor, was Sie als Nächstes sagen sollten, anhand des Gesprächs |
| `2` | Kürzen | Verdichtet die jüngste Diskussion zu einer kurzen Zusammenfassung |
| `3` | Nachfragen | Erzeugt Nachfragen oder Gesprächspunkte |
| `4` | Rückblick | Liefert einen Rückblick auf das bisherige Gespräch |
| `5` | Fragen | Öffnet das freie Eingabefeld für eigene KI-Anfragen |

Diese Overlay-Tasten brauchen ein laufendes Meeting. Sie funktionieren nur als einzelne Tasten (ohne gehaltenes Ctrl, Alt, Meta oder Shift), und jede lässt sich in Einstellungen > Hotkeys auf einen anderen einzelnen Buchstaben oder eine Ziffer ändern. `Escape` ist fest und die einzige, die auch beim Tippen in einem Eingabefeld funktioniert.

| Kürzel | Aktion |
|----------|--------|
| `B` | Ein Lesezeichen an der aktuellen Stelle des Meetings setzen |
| `S` | Den Bereich mit der Sprecherstatistik öffnen oder schließen |
| `K` | Den Lesezeichenbereich öffnen oder schließen |
| `M` | Ihr Mikrofon („Ich“) stumm- oder wieder einschalten |
| `N` | Die Live-Notizen jetzt aktualisieren (wenn die Live-Notizen an sind und sich nicht schon aktualisieren) |
| `Escape` | Die ausgewählten Transkriptzeilen aufheben; ist nichts ausgewählt, die Bereiche wegräumen, die Sie spontan geöffnet haben (Sprecherstatistik, Lesezeichen, KI-Aufrufprotokoll, Dev-Protokoll) |

`Ctrl+Shift+L` zeigt oder verbirgt den Bereich Dev-Protokoll. Wie die Arbeitsbereich-Tasten unten lässt es sich in Einstellungen > Hotkeys ändern.

Sind Transkriptzeilen ausgewählt (fahren Sie über eine Zeile und klicken Sie auf ihren Kreis, oder `Ctrl`-Klick darauf; `Shift`-Klick für einen Bereich), fragen die Tasten Helfen, Sagen und Nachfragen zu diesen Zeilen statt zum ganzen Gespräch, und `5` öffnet das Fragefeld der Auswahlleiste. Siehe [Zu ausgewählten Zeilen fragen](interview-copilot.md#ask-about-lines-you-pick).

> Im Feld Fragen hängt `Ctrl+V` einen kopierten Screenshot an (Claude-Abonnement, oder OpenCode mit einem Modell, das Bilder liest). `Ctrl+Shift+S` nimmt den Bildschirm für Sie auf; siehe [Zu etwas auf dem Bildschirm fragen](claude-subscription.md#asking-about-something-on-screen). Screenshots können Videos oder Dokumente anderer Personen enthalten und gehen mit Ihrer Frage an das Unternehmen hinter dem gewählten Modell (Anthropic bei Claude oder der Anbieter Ihres OpenCode-Modells); NexQ speichert sie nicht.

Unter Windows friert **Bildschirmtext lesen** in Fragen Ihre Bildschirme ein wie die Screenshot-Taste: Ziehen Sie den gewünschten Bereich auf (ein kleinerer Bereich hält fremden Text fern), oder drücken Sie `Enter` für den ganzen Bildschirm, auf dem Ihre Maus ist, oder `Esc` zum Abbrechen. NexQ erkennt den Text lokal, in der vollen Auflösung des Bildschirms und nur für diesen Bereich. Die eigenen Fenster von NexQ bleiben aus dem heraus, was es liest. Es funktioniert mit jedem Modell, da nur der Text gesendet wird. Das Ergebnis erscheint im bearbeitbaren Entwurf (bis zu 2000 Zeichen; NexQ sagt Ihnen, wenn der Text gekürzt wurde, damit er passt). Prüfen Sie ihn, bevor Sie Enter drücken, da er Text aus Fenstern oder Dokumenten anderer Personen enthalten kann. Das Senden des Entwurfs teilt seinen Text mit Ihrem gewählten Modell. Der aufgenommene Bereich wird nach der Erkennung verworfen. Screenshots dagegen brauchen ein Modell, das Bilder liest; bei jedem anderen Modell nutzen Sie Bildschirmtext lesen.

> **Hinweis:** Die Zifferntasten (`1` bis `5`) funktionieren mit der Haupttastatur und dem Ziffernblock. Sie lösen nur aus, wenn keine Modifikatortasten (Ctrl, Alt, Meta, Shift) gehalten werden, und dasselbe gilt für die anderen Aktionstasten.

## Arbeitsbereiche {#workspaces}

Diese funktionieren im Launcher (unter macOS ersetzt `Cmd` die Taste `Ctrl`). Die Tasten unten sind die Standardwerte; jede lässt sich in Einstellungen > Hotkeys ändern.

| Kürzel | Aktion |
|----------|--------|
| `Ctrl+Shift+O` | Arbeitsbereich wechseln: einen Teil des Namens eingeben, mit `Up` und `Down` bewegen, mit `Enter` öffnen |
| `Ctrl+Shift+N` | Einen neuen Arbeitsbereich anlegen |
| `Ctrl+Shift+Y` | Die Bibliothek zeigen oder verbergen, wenn das Fenster zu schmal ist, um sie neben dem Chat zu zeigen |

Im [Chat im Arbeitsbereich](workspace-chat.md) sendet `Enter` die Frage und `Shift+Enter` fügt eine Zeile hinzu.

### Im Dashboard navigieren {#moving-around-the-dashboard}

Jede Liste ist ein Tab-Stopp, sodass Sie nicht durch jedes Meeting oder jede Datei tabben müssen, um daran vorbeizukommen. Tab landet auf der Zeile, die Sie zuletzt genutzt haben.

| Kürzel | Aktion |
|----------|--------|
| `Up` und `Down` | Vorherige oder nächste Zeile in der Liste der Arbeitsbereiche, der Meeting-Liste oder der Bibliothek |
| `Home` und `End` | Erste oder letzte Zeile |
| `Enter` | Die Zeile öffnen |
| `Right`, `Menu`-Taste oder `Shift+F10` | Zu den eigenen Aktionen der Zeile wechseln (Stern, Umbenennen, Verschieben, Löschen, Menü); `Right` erneut geht zur nächsten |
| `Left` oder `Escape` | Zurück zur Zeile |
| `F6` und `Shift+F6` | Nächster oder vorheriger Bereich: Arbeitsbereiche und Meetings, Chat, Bibliothek, Statusleiste |
| `Tab` vom Seitenanfang | Sprunglinks: zu Arbeitsbereichen und Meetings, zum Chat, zur Bibliothek |

## Bereiche des Meeting-Fensters {#meeting-window-panels}

Mit fokussiertem Bereichs-Tab (siehe [Layout des Meeting-Fensters](meeting-layout.md)):

| Kürzel | Aktion |
|----------|--------|
| `Left` und `Right` | Vorheriger oder nächster Tab |
| `Home` und `End` | Erster oder letzter Tab |
| `Alt+Shift+Left` und `Alt+Shift+Right` | Den Tab eine Stelle in seiner Reihe verschieben |
| `Menu`-Taste, `Shift+F10` oder `Alt+Down` | Das Menü Verschieben für den Bereich öffnen |
| `Escape` | Ein laufendes Ziehen abbrechen |

Mit fokussiertem Trenner zwischen Bereichen:

| Kürzel | Aktion |
|----------|--------|
| Pfeiltasten | Größe um 16 Pixel ändern |
| `Shift` und Pfeiltasten | Größe um 64 Pixel ändern |
| `Home` und `End` | Kleinste und größte Größe |
| `Enter` | Die beiden Bereiche angleichen |

## Bereich Gesprächspunkte {#talking-points-panel}

Mit fokussierter Notiz im Bereich Gesprächspunkte ([Gesprächspunkte](talking-points.md)):

| Kürzel | Aktion |
|----------|--------|
| `Space` | Automatisches Scrollen abspielen oder pausieren (startet hier keine KI-Antwort) |
| `Enter` | Die aktuelle Zeile abhaken oder zum vorgeschlagenen Punkt gehen |
| `Backspace` | Nach einem großen Sprung dorthin zurückgehen, wo Sie waren |
| `+` und `-` | Größerer oder kleinerer Text |
| Pfeil, `Page Up`, `Page Down`, `Home`, `End` | Selbst scrollen |

Im Editor: `Ctrl+B`, `Ctrl+I` und `Ctrl+U` für fett, kursiv und unterstrichen, `Ctrl+Alt+1` bis `3` für Überschriften, `Ctrl+Shift+8` und `Ctrl+Shift+7` für Aufzählungs- und nummerierte Listen.

## Symbol im Infobereich {#system-tray}

NexQ lebt im Infobereich der Windows-Taskleiste. Bedienung:

| Aktion | Ergebnis |
|--------|--------|
| Klick auf das Symbol im Infobereich | NexQ zurückholen: das Meeting-Overlay während eines Meetings, sonst das Dashboard |
| Mittelklick auf das Symbol im Infobereich | Mikrofon stumm- oder wieder einschalten |
| Rechtsklick auf das Symbol im Infobereich | Das Kontextmenü öffnen: zuerst Dashboard öffnen (und während eines Meetings Overlay anzeigen), dann Meeting starten/beenden, schnelles Kopieren, Einstellungen und Beenden |

Ist **Bei Bildschirmfreigabe ausblenden** an, hat NexQ keine Schaltfläche in der Taskleiste, sodass das Symbol im Infobereich und `Ctrl+B` der Weg zurück sind. Unter macOS öffnet ein Klick auf das Symbol in der Menüleiste das Menü.

## Tipps {#tips}

- **Overlay während Meetings**: Nutzen Sie `Ctrl+B`, um das immer im Vordergrund stehende Overlay hervorzuholen, während Ihre Meeting-App (Zoom, Teams usw.) im Vordergrund ist. Das Overlay ist transparent und bleibt über anderen Fenstern.
- **Schnelle KI-Hilfe**: Drücken Sie während eines Meetings `Ctrl+Shift+Space` aus jeder App (auch Ihrer Meeting-App), um sofort eine KI-Antwort zu bekommen, ohne zu NexQ zu wechseln, was wichtig ist, wenn Sie Ihren Bildschirm teilen. `Space` tut dasselbe, solange das NexQ-Fenster den Fokus hat.
- **Quellen unabhängig stummschalten**: Sie können die STT von „Ich“ (Mikrofon) oder „Andere“ (Systemaudio) über die Overlay-Steuerung unabhängig stummschalten. Das pausiert die Transkription für diese Quelle, ohne die Audioaufnahme oder Aufzeichnung zu stoppen.
