---
sourceHash: ce84095e1123
sidebarLabel: Audio-Einrichtung
description: Wie NexQ beide Seiten eines Gesprächs aufnimmt, wie Sie Geräte wählen, Sprecher unterscheiden und Personen wiedererkennen, und was bei Audioproblemen hilft.
---

# Leitfaden Audio-Einrichtung {#audio-setup-guide}

NexQ nutzt ein Audiomodell mit zwei Seiten, um beide Seiten eines Gesprächs unabhängig voneinander aufzunehmen und zu transkribieren. Dieser Leitfaden erklärt, wie die Audioaufnahme funktioniert, wie Sie Ihre Geräte einrichten und wie Sie häufige Audioprobleme beheben.

## So funktioniert Audio mit zwei Seiten {#how-dual-party-audio-works}

NexQ nimmt zwei unabhängige Audioströme auf:

- **Kanal „Ich“**: Ihr Mikrofon, das Ihre Stimme aufnimmt
- **Kanal „Andere“**: Aufnahme der Systemausgabe (WASAPI unter Windows, Core-Audio-Taps ab macOS 14.2, PipeWire unter Linux), die die entfernten Teilnehmer aufnimmt

Jeder Kanal hat seine eigene:
- Audiogeräte-Auswahl
- STT-Anbieter (für jeden Kanal kann ein anderer genutzt werden)
- Stummschaltung (pausiert die Transkription, ohne die Audioaufnahme zu stoppen)
- Pegelanzeige (zur Echtzeitkontrolle)

Diese Trennung sorgt für eine saubere Transkription mit korrekter Sprecherzuordnung.

## Einstellungen für Audiogeräte {#audio-device-settings}

![Einstellungen für Audio und Geräte](../../website/public/screenshots/docs/settings-audio-devices.webp)

Der Bereich „Audio und Geräte“ in den Einstellungen bietet Steuerelemente, um Eingabe- und Ausgabegeräte zu wählen und zu testen, Aufnahmeoptionen einzustellen und die Pegel in Echtzeit zu beobachten.

## Mikrofon wählen {#selecting-your-microphone}

### Konfiguration {#configuration}

1. Öffnen Sie die Einstellungen (`Ctrl+,`) > Audio
2. Wählen Sie unter **„Ich“ (Mikrofon)** Ihr Eingabegerät aus der Dropdown-Liste
3. Wählen Sie den Eingabeeintrag Ihres Mikrofons; ein Audio-Interface kann auch als separater Ausgabeeintrag mit demselben Namen erscheinen
4. Klicken Sie zur Prüfung auf **Test**: Die Live-Spitzenanzeige sollte reagieren, wenn Sie sprechen

### Das richtige Mikrofon wählen {#choosing-the-right-microphone}

- **Eingebautes Laptop-Mikrofon**: reicht für gelegentliche Nutzung, nimmt aber Umgebungsgeräusche auf
- **USB-Headset-Mikrofon**: am besten für Meetings. Verringert Echo und Hintergrundgeräusche
- **Externes USB-Mikrofon**: am besten für Vorlesungsaufnahmen oder ruhige Umgebungen
- **Bluetooth-Headset**: funktioniert, kann aber eine leichte Audioverzögerung verursachen

### Mikrofonpegel prüfen {#checking-microphone-levels}

Wenn die Pegelanzeige sich kaum bewegt, während Sie sprechen:

1. Öffnen Sie **Windows-Einstellungen > System > Sound > Eingabe**
2. Wählen Sie Ihr Mikrofon und erhöhen Sie die **Eingabelautstärke**
3. Kehren Sie zu NexQ zurück und testen Sie erneut
4. Die Anzeige sollte deutliche Ausschläge zeigen, wenn Sie in normaler Lautstärke sprechen

## Aufnahme des Systemaudios {#system-audio-capture}

### So funktioniert es {#how-it-works}

NexQ nimmt das Audio auf, das über Ihr gewähltes Ausgabegerät läuft, einschließlich Zoom, Teams, Google Meet und anderer Anwendungen.

- **Windows 10 und 11:** natives WASAPI-Loopback.
- **macOS 14.2 und neuer:** ein nativer Core-Audio-Tap auf der gewählten Ausgabe. Eingang und Ausgang desselben Audio-Interfaces bleiben unabhängig.
- **Linux (Beta):** PipeWire nimmt auf, was auf der gewählten Ausgabe läuft. Die meisten Distributionen seit 2022 nutzen PipeWire (mit `pipewire-pulse` anstelle von PulseAudio). Ohne PipeWire fällt NexQ auf ALSA zurück und kann die andere Seite nicht aufnehmen.
- **Kein virtuelles Kabel nötig** auf diesen Plattformen.
- **macOS-Berechtigungen:** Erlauben Sie NexQ den Zugriff auf Mikrofon und Systemaudio-Aufnahme unter **Systemeinstellungen > Datenschutz & Sicherheit**. Öffnen Sie NexQ erneut, wenn macOS dazu auffordert.
- **Ältere macOS-Versionen:** Die native Ausgabeaufnahme ist nicht verfügbar. Stattdessen kann ein virtuelles Loopback-Gerät gewählt werden, das als Eingang erscheint.

### Konfiguration {#configuration-1}

1. Öffnen Sie Einstellungen > Audio
2. Lassen Sie unter **„Andere“** **Hören auf** auf **PC-Ton** und wählen Sie das Ausgabegerät, über das Ihre Meeting-App Audio wiedergibt
3. Klicken Sie auf **Test**: Die Anzeige sollte reagieren, wenn entfernte Teilnehmer sprechen oder wenn irgendein Audio über dieses Gerät läuft

### Welches Ausgabegerät wählen {#which-output-device-to-select}

Wählen Sie das Gerät, das Ihre Konferenz-App (Zoom, Teams usw.) für die Audioausgabe nutzt:

- **Lautsprecher**: wenn Sie externe Lautsprecher nutzen (wegen Echo für Meetings nicht empfohlen)
- **Kopfhörer / Headset**: die beste Wahl. NexQ nimmt den Audiostrom auf, auch wenn er an Ihre Kopfhörer geht
- **Standard-Ausgabegerät**: im Zweifel ist das meist richtig

Sie können es prüfen, indem Sie über Ihre Meeting-App Audio abspielen und kontrollieren, ob die Pegelanzeige „Andere“ in NexQ reagiert.

## Hören auf: Was „Andere“ hört {#listen-to-what-them-hears}

In **Einstellungen > Audio und Geräte** hat die Karte „Andere“ eine Zeile **Hören auf**. Sie ist immer da, eine Zeile mit drei kurzen Wahlmöglichkeiten, und sie enthält alles darüber, was „Andere“ hört. Fahren Sie mit der Maus über eine Wahl oder über das **i** neben **Hören auf**, um die ausführlichere Erklärung zu sehen:

| Wahl | Was „Andere“ hört |
|---|---|
| **PC-Ton** (Ton von diesem PC) | Alles, was Ihr PC über die gewählte Ausgabe (Lautsprecher oder Kopfhörer) wiedergibt. Das ist die Voreinstellung und die Art, wie NexQ ein Gespräch hört. |
| **Eine App** | Nur die App, die Sie aus der Liste wählen, sodass Musik, ein Video in einem anderen Tab und Benachrichtigungstöne draußen bleiben. |
| **Mikrofon** (ein Mikrofon) | Ein Mikrofon Ihrer Wahl, für einen Raum oder ein virtuelles Kabel. Es ist nicht der Ton, den Ihr PC wiedergibt: Ein Mikrofon hört die Luft im Raum. |

Die Karten sind aufeinander abgestimmt: Die Zeilen **Spracherkennung** und **Sprache** liegen bei „Ich“ und „Andere“ auf gleicher Höhe, und der Pegelbalken jeder Karte sitzt direkt unter ihrer eigenen Quelle.

Eine Wahl stellt alles ein, was dazugehört, sodass Gerät und App nie voneinander abweichen können. Wenn Sie **Eine App** wählen, während „Andere“ auf einem Mikrofon war, wechselt „Andere“ sofort zu dieser App, und eine App, die Sie ohne laufendes Meeting wählen, ist die, die die nächsten Meetings nutzen.

### Eine App {#one-app}

Dafür brauchen Sie **Windows 11 (Build 20348 oder neuer)**. Unter einem älteren Windows ist **Eine App** abgeblendet, mit **Erfordert Windows 11** daneben, und **PC-Ton** funktioniert weiter. Unter macOS gibt es Audio pro App noch nicht. Auch in einem Meeting vor Ort wird es nicht genutzt: Der Raum ist ein Mikrofon.

Wählen Sie die App aus der Liste **App**. Die erste Zeile, **Meeting-App, automatisch gefunden**, folgt dem Gespräch, das NexQ sieht (Zoom, Teams oder der Browser, in dem ein Google Meet läuft, mithilfe der [Meeting-Erkennung](meeting-detection.md)), und nutzt den gesamten Ton, solange kein Gespräch läuft, damit die ersten Worte eines Gesprächs nicht verpasst werden. Darunter stehen die laufenden Meeting-Apps, jeder laufende Browser (Chrome, Edge, Firefox, Brave, Opera, Vivaldi und Arc, sodass ein Google Meet in Chrome einen Klick entfernt ist, auch wenn gerade niemand spricht) und jede andere App, die einen Audiostrom geöffnet hat, jeweils mit ihrem Symbol und **Wiedergabe** oder **Läuft**. Ist Ihre gespeicherte App geschlossen, bleibt sie als **Läuft nicht** in der Liste. NexQ selbst wird nie aufgeführt. Starten Sie die App zuerst, wenn sie nicht da ist.

Ihre Wahl wird gespeichert. NexQ merkt sich die App an ihrem Programmnamen, nicht an einer laufenden Instanz, und findet sie deshalb nach einem Neustart der App oder von NexQ wieder. Ein Browser wird als Ganzes aufgenommen: jeder Tab und jedes Fenster, nicht nur das Gespräch.

Mit einer lokalen Spracherkennung kann es bei **Eine App** etwas länger dauern, bis die ersten Live-Wörter eines Satzes von „Andere“ erscheinen. In Tests zeigten sich die meisten ersten Wörter nach etwa 0,5 Sekunden und der langsamste von 20 nach etwa 1,0 bis 1,3 Sekunden, gegenüber etwa 0,9 Sekunden, wenn dasselbe Audio aus einer Datei gelesen wurde. Das entspricht dem Stand in 3.3.0, und die fertige Zeile kommt wie bisher etwa 1 Sekunde nach der Sprechpause.

### Im Meeting wechseln {#switch-in-a-meeting}

Die Wahl gilt sofort, und nur „Andere“ wird geändert: Die Transkription läuft weiter, und nichts startet neu. Während eines Meetings sagt eine Zeile unter der Zeile, was „Andere“ gerade hört (zum Beispiel **Jetzt: nur Zoom**), und ein kleiner Chip im Meeting-Fenster zeigt dieselben Worte. Klicken Sie auf den Chip, um nur für dieses Meeting zu wechseln; Ihre gespeicherte Einstellung bleibt. Wenn Sie die Einstellung in den Einstellungen ändern, während ein Meeting läuft, gilt sie sofort und ersetzt die Wahl, die Sie im Meeting getroffen haben. Wenn „Andere“ auf einem Mikrofon ist, sagt der Chip das und verweist auf die Einstellungen.

### Wenn die App still ist oder nicht läuft {#if-the-app-is-quiet-or-not-running}

- Wenn die App etwa 15 Sekunden lang keinen Ton gemacht hat, zeigt das Meeting-Fenster **Kein Audio von Zoom** (mit dem Namen der App).
- Läuft sie nicht, sagt der Hinweis ein paar Sekunden nach dem Schließen auch **Zoom läuft nicht**. „Andere“ bleibt stumm, bis sie wieder startet, und NexQ verbindet sich dann von selbst wieder mit ihr.
- Der Hinweis hat **Gesamten Ton von diesem PC verwenden**, was dieses Meeting auf den gesamten Ton umstellt, und ein X zum Ausblenden. Er verschwindet, wenn der Ton zurückkehrt.
- NexQ wechselt nie von sich aus auf den gesamten Ton, damit Musik nicht ohne Ihr Zutun in Ihr Transkript gelangen kann.

### Echounterdrückung {#echo-cancellation}

Die Echounterdrückung nutzt weiterhin den gesamten Ton von diesem PC, welche Wahl Sie auch treffen. Ihr Mikrofon bleibt sauber, auch wenn „Andere“ nur auf eine App hört. Sie ist nicht auf der Karte, wenn „Andere“ ein Mikrofon ist. Siehe [Echo oder Rückkopplung](#echo-or-feedback).

### Pegel {#levels}

Das Feld **Pegel** (früher Live Monitor) zeigt Live-Anzeigen, sodass Sie vor und während eines Meetings sehen können, dass das richtige Gerät oder die richtige App Ton macht. Es hat oben rechts die Schaltfläche zum Aktualisieren und zwei Listen:

- **Geräte** (links): jedes Mikrofon und jede Ausgabe an diesem PC mit einer Live-Anzeige. Jede Zeile hat einen kleinen Umschalter **Ich | Andere**. **Ich** macht dieses Gerät zur Quelle für „Ich“. **Andere** macht es zur Quelle für „Andere“: Ein Mikrofon setzt **Hören auf** auf **Mikrofon**, eine Ausgabe setzt es auf **PC-Ton** an dieser Ausgabe.
- **Apps** (rechts): die Apps, die laufen oder Ton abspielen, Browser eingeschlossen, jeweils mit einer Live-Anzeige und einem Umschalter **Andere**. **Andere** setzt **Hören auf** auf **Eine App** mit dieser App. Solange „Andere“ **Meeting-App, automatisch gefunden** folgt, sagt eine Zeile das, und die verfolgte App wird markiert, sobald ein Gespräch gefunden ist.

Die Felder und die Karten oben stimmen immer überein: Ändern Sie eines, folgt das andere. Markiert wird nur, was wirklich im Einsatz ist, jeweils mit einem Häkchen und dem Namen der Seite: „Ich“ an seinem Gerät, und „Andere“ an seinem Mikrofon, an seiner Ausgabe (PC-Ton) oder an seiner App. Bei **Eine App** ist die Ausgabe, die Sie vorher genutzt haben, nicht markiert, weil sie nur die Echo-Referenz trägt. Der Pegelbalken „Andere“ auf der Karte folgt in diesem Fall der eigenen Anzeige der App, auch wenn die App auf einer anderen Ausgabe spielt.

## Meetings vor Ort {#in-person-meetings}

Wählen Sie **Vor Ort**, wenn Sie ein Meeting in einem Raum starten. Ein Mikrofon nimmt alle auf, und das Transkript beschriftet es mit **Raum** ([Sprecher](#speakers) können die Stimmen unterscheiden). „Ich“ und „Andere“ werden nicht genutzt.

Unter den beiden Karten wählt **Mikrofon für den Raum** dieses Mikrofon. Es startet mit:

- dem Mikrofon von „Andere“, wenn **Hören auf** auf **Mikrofon** steht (ein Raum- oder Konferenzmikrofon, das Sie dafür eingerichtet haben)
- sonst Ihrem Mikrofon für **Ich**

Die Wahl gilt nur für dieses Meeting. Ihre Einrichtung für Online-Meetings ändert sich nicht, sodass **Andere** im nächsten Gespräch weiter diesen PC hört. Ein Meeting, das über die Tastenkombination oder das Symbol im Infobereich gestartet wird, nutzt die Voreinstellung.

Während des Meetings zeigt die Karte **Andere** in **Einstellungen > Audio und Geräte** das Raummikrofon. Wenn Sie dort oder in **Pegel** ein anderes Mikrofon wählen, nimmt NexQ den Raum sofort damit auf. **PC-Ton** und **Eine App** sind abgeblendet: Ein Raum hat keinen PC-Ton, den man aufnehmen könnte.

## Transkription unter macOS {#transcription-on-macos}

Audioaufnahme und Spracherkennung sind getrennt. Wählen Sie einen Anbieter für **jede** Seite:

- **Lokales Parakeet TDT:** Laden Sie das Modell einmal herunter und wählen Sie es dann für „Ich“ und „Andere“. Es verarbeitet jeden gewählten nativen Audiostrom ohne API-Schlüssel.
- **Cloud-Anbieter:** Richten Sie deren API-Schlüssel ein, bevor Sie die Aufnahme starten.
- **Web Speech:** hängt vom Spracherkennungsdienst des eingebetteten Browsers ab und kann unter macOS `service-not-allowed` zurückgeben. Es ist kein Ersatz für die Aufnahme der gewählten Ausgabe.

Parakeet zeigt Wörter, während Sie sprechen, als Live-Teilergebnisse, die sich zu einer Zeile festigen. Eine Zeile endet bei einer kurzen Pause von etwa 0,6 Sekunden (etwas weniger, wenn eine Zeile schon lang ist), und keine Zeile dauert länger als 15 Sekunden. Die Modellverarbeitung erzeugt Latenz; eine aktive Pegelanzeige bedeutet nicht, dass sofort ein Transkript da ist.

## Sprache für jede Seite {#language-for-each-side}

Jede Karte in **Einstellungen > Audio und Geräte** hat ein Menü **Sprache**. Es startet auf **Standard**, was der Transkriptionssprache folgt; wählen Sie eine andere, um diese Seite („Ich“, „Andere“ oder Raum) in ihrer eigenen Sprache zu transkribieren, zum Beispiel Sie auf Englisch und die anderen auf Spanisch. Siehe [Eine andere Sprache für jede Seite](ai-providers.md#a-different-language-for-each-side).

## Sprecher {#speakers}

**Einstellungen > Sprecher und Personen** (in der Gruppe Meeting, direkt nach Kalender) hat eine Karte **Sprecher** mit dem Schalter **Sprecher unterscheiden** (standardmäßig aus). Ein zweiter Schalter darunter, [Von mir benannte Personen erkennen](#recognize-people), ist ebenfalls standardmäßig aus. Er benennt die Personen auf der anderen Seite eines Gesprächs oder im Raum bei einem Meeting vor Ort als **Sprecher 1**, **Sprecher 2** und so weiter. Ihre eigene Stimme ist immer **Ich**. Es gibt keinen zweiten Sprecher-Schalter in den Spracheinstellungen: Dieser steuert beide Wege.

Unter dem Schalter bestimmt **Wie**, wer die Arbeit macht:

- **Beste verfügbare Option**: Deepgram übernimmt es, wenn „Andere“ (oder der Raum) Deepgram Nova nutzt. Bei jeder anderen Engine, auch Deepgram Flux, Groq und den lokalen Engines, übernimmt es das eigene Stimmmodell von NexQ auf diesem PC.
- **Nur auf diesem PC**: fragt nie einen Onlinedienst; das Stimmmodell auf diesem PC übernimmt es für jede Engine.

Wenn Deepgram es übernimmt, wird eine Zeile dort getrennt, wo sein Sprecher wechselt. Wie bei einer importierten Aufnahme bleibt ein einzelnes Wort oder eine Wendung unter einer halben Sekunde mitten im Satz einer Person in deren Zeile. Während eines Meetings gehen auch bis zu drei Wörter, die mitten im Satz jemand anderem zugeordnet wurden, in diese Zeile zurück, sobald die erste Person weiterspricht.

Eine Zeile darunter sagt, was für „Andere“ gerade passiert, zum Beispiel **Andere: Deepgram unterscheidet Sprecher**, **Andere: dieser PC** oder **Benötigt das Stimmmodell (28 MB)** mit einer Schaltfläche **Herunterladen**. Wenn Sie den Schalter für eine Seite einschalten, die dieser PC übernimmt, wird das Modell einmal heruntergeladen. Während eines Meetings benennt nur eines der beiden die Zeilen einer Seite. Wenn Deepgram es übernimmt und das Stimmmodell ebenfalls auf diesem PC liegt, hört NexQ währenddessen auf die Stimmen und prüft die Sprecher von Deepgram einmal, direkt nach dem Meeting: Eine Zeile, die nach einer anderen Person aus dem Meeting klingt, geht an diese Person, und ein Sprecher, der nur aus den Wörtern anderer besteht, verschwindet. Eine Zeile, die Sie selbst jemandem gegeben haben, bleibt, ebenso jeder Name, den Sie eingegeben haben. Gibt es auf dieser Seite nur eine Stimme, wird nichts geprüft. Wenn Sie während des Meetings zu einer Engine wechseln, deren Sprecher auf andere Weise unterschieden werden, beginnen die Sprechernummern von vorn: Dann wird nichts geprüft, und für die andere Seite wird keine Stimme aus diesem Meeting gelernt. Kann NexQ nicht prüfen, ob das Stimmmodell auf Ihrem PC liegt, sagt die Zeile das, und eine Schaltfläche **Erneut versuchen** fragt noch einmal (sie lädt nichts herunter).

Eine Einrichtung ohne gespeicherte Spracherkennung (eine neue Installation oder eine alte, die nie eine gewählt hat) startet auf diesem PC: Parakeet auf beiden Seiten, angezeigt als **Einrichtung erforderlich**, bis Sie das Modell herunterladen oder eine andere Engine wählen. NexQ startet nie mit Web Speech oder einer Online-Engine, die Sie nicht gewählt haben.

Das Stimmmodell ist CAM++ (Apache-2.0, trainiert mit VoxCeleb) und braucht etwa 4 % eines Kerns. Es läuft auf Ihrem PC: Kein Audio verlässt ihn. Es kann nicht mit Web Speech oder Windows Speech genutzt werden, die außerhalb von NexQ zuhören; die Zeile sagt das.

- Benennen Sie einen Sprecher in einer Transkriptzeile um. Der Name gilt für das ganze Meeting.
- Steht eine Zeile unter der falschen Person, klicken Sie auf ihre Sprecherbezeichnung (oder klicken Sie mit der rechten Maustaste auf die Zeile und wählen Sie **Sprecher ändern**) und dann auf die richtige Person. NexQ fragt dann, was verschoben werden soll: **Nur diese Zeile** oder **Alle Zeilen von Sprecher 2**. Alle Zeilen umfasst auch, was diese Person später sagt. Gehört also jede Zeile von „Sprecher 2“ in Wirklichkeit zu Alice, genügt ein Schritt. Geben Sie den Namen einer Person ein, die schon im Meeting ist, und klicken Sie auf **Überall umbenennen** (oder drücken Sie Enter), werden ebenfalls alle Zeilen verschoben, statt dass zwei Personen mit demselben Namen entstehen. Um nur eine Zeile zu verschieben, auch zu einer neuen Person, geben Sie den Namen ein und klicken Sie auf **Nur diese Zeile**. **Rückgängig** setzt in dieser Zeile wieder den erkannten Sprecher ein, und **Für alle Zeilen rückgängig** nimmt die ganze Verschiebung zurück. Wenn Sie während des Meetings die Spracherkennung oder ihre Sprache ändern oder die Verbindung zu Deepgram abbricht, kann die Nummerierung der Sprecher neu beginnen: Bereits verschobene Zeilen bleiben, wo sie sind, neue Zeilen werden aber nicht mehr verschoben. Das gespeicherte Meeting und die KI verwenden die Person, die Sie gewählt haben. Zeilen von **Ich** und **Raum** können nicht geändert werden.
- Wenn das Meeting endet, sieht NexQ sich das ganze Meeting noch einmal an und führt Sprecher zusammen, die es zuerst fälschlich getrennt hat. Ein Sprecher, den Sie umbenannt haben, wird nie mit einem anderen zusammengeführt.
- Zwei Personen, die gleichzeitig sprechen, sehr kurze Antworten („ja“, „genau“) und ähnliche Stimmen sind die schwierigen Fälle: Rechnen Sie damit, dass hin und wieder eine Zeile unter dem falschen Sprecher steht.
- Ihr eigenes Mikrofon („Ich“) wird in einem Online-Meeting nie analysiert. In einem Meeting vor Ort sind alle auf dem Raummikrofon, daher wird jede Stimme analysiert, und es wird die Engine genutzt, die für „Andere“ eingestellt ist (angezeigt als Raum).
- Meetings, die Sie schon haben, werden nicht von selbst geändert, außer direkt nach einem Import oder nach **Erneut transkribieren** (nächster Abschnitt). Um einem Meeting selbst Sprecher hinzuzufügen, klicken Sie darauf auf **Personen erkennen**.

### Sprecher in einem vergangenen Meeting {#speakers-in-a-past-meeting}

Ein Meeting, das ohne Sprecher aufgenommen, aus einer Datei importiert oder mit einer Engine erneut transkribiert wurde, die keine Sprecher unterscheidet, hat alle auf der anderen Seite als einen **Sprecher**. NexQ kann die gespeicherte Aufnahme auf diesem PC mit demselben Stimmmodell abhören, die Stimmen unterscheiden und den Zeilen der anderen Personen einen Sprecher geben. Nichts verlässt Ihren PC. Es startet auf zwei Wegen:

- Von selbst, nach einem Import oder nach **Erneut transkribieren** mit einer Engine ohne Sprecher, wenn der Schalter **Sprecher unterscheiden** an ist, das Stimmmodell auf diesem PC liegt und das Transkript keine Sprecher hat. Schalten Sie den Schalter aus, um das zu verhindern.
- Wenn Sie im Meeting auf **Personen erkennen** klicken (siehe [Vergangene und importierte Meetings](#past-and-imported-meetings)). Es braucht **Von mir benannte Personen erkennen** eingeschaltet. Ist dieser Schalter aus, gibt es dafür keine Schaltfläche, nur den automatischen Lauf.

In beiden Fällen:

- Es braucht die gespeicherte Aufnahme und das Stimmmodell auf diesem PC (die Schaltfläche **Herunterladen** oben).
- Es läuft im Hintergrund, ein Meeting nach dem anderen, und erscheint bei den Aufträgen oben in der Meeting-Liste. Wie andere Aufträge, die Ihren Prozessor nutzen, wartet es, solange ein Meeting läuft.
- Das Ergebnis ist eine **neue Transkriptversion** mit dem Namen **Speakers found on this PC**. Die Wörter sind die, die Sie hatten; nur die Sprecher sind neu. Ist das Transkript, das Sie genutzt haben, dasjenige, von dem es ausging, wird das neue zum aktiven, und das frühere bleibt unter **Versionen**, sodass Sie mit **Dieses Transkript verwenden** dorthin zurückkehren können. Änderungen, die Sie an den Zeilen vorgenommen haben, werden übernommen.
- Nie geändert werden: Ihre eigenen Zeilen (**Ich**), eine Zeile, die Sie einem anderen Sprecher zugewiesen haben, und jeder Sprecher, den Sie umbenannt oder mit einer Person verknüpft haben (er behält seine Zeilen und seine Nummer).
- Eine Aufnahme aus einem Gespräch wird nur auf der Spur der anderen Seite gelesen. Eine gemischte Aufnahme oder eine mit allen auf einer Spur wird ganz gelesen, und ein Meeting vor Ort wird vom Raum gelesen.
- Ein Meeting, das live mit einer Spracherkennung auf diesem PC aufgenommen wurde, hat Zeilenzeiten, die dem Audio nur nahekommen. NexQ ermittelt, wo jede Zeile gesagt wurde, und gibt ihr nur dann einen Sprecher, wenn eine Stimme diesen Abschnitt klar abdeckt. Eine Zeile, die es nicht zuordnen kann, bleibt, wie sie war.
- Wird nur eine Stimme gefunden, ändert sich nichts, und es entsteht keine Version.
- Ein Meeting, das schon Sprecher von seinem Spracherkennungsdienst hat, zum Beispiel Deepgram, behält sie: Der automatische Lauf lässt es in Ruhe, und **Personen erkennen** ermittelt nur ihre Stimmen, ohne das Transkript zu ändern.
- Startet es von selbst bei eingeschaltetem **Von mir benannte Personen erkennen**, werden die Stimmen in der neuen Version gespeichert und mit den Personen abgeglichen, die Sie kennen, nach denselben Regeln wie bei einem Live-Meeting (eine nahe Übereinstimmung benennt den Sprecher, eine mittlere zeigt **John?**, ein Name, den Sie eingegeben haben, wird nie geändert).
- Um selbst zu ändern, wer eine Zeile gesagt hat, klicken Sie bei einer Zeile der Gegenseite auf den Namen des Sprechers (oder klicken Sie mit der rechten Maustaste auf die Zeile und wählen Sie **Sprecher ändern**) und dann auf die richtige Person dieses Meetings. NexQ fragt, was sie bekommen soll: **Nur diese Zeile** oder **Alle Zeilen von Sprecher 2 (9)**, mit der Anzahl der Zeilen. Bei einer Zeile ganz ohne Sprecher steht dort **Alle Zeilen ohne Sprecher (97)**. So lässt sich ein Meeting, das mit einer Engine ohne Sprechertrennung erneut transkribiert wurde, in einem Schritt korrigieren, sofern das Meeting schon eine Person mit Zeilen hat, der Sie sie geben können. Hat keine Zeile einen Sprecher (etwa bei ausgeschalteter Sprechererkennung), gibt es niemanden zur Auswahl, und **Sprecher ändern** wird nicht angeboten. Die Änderung wird wie jede andere Bearbeitung neben der Originalzeile gespeichert, Ihre bearbeiteten Wörter bleiben also erhalten, und **Rückgängig** oder **Alle Bearbeitungen wiederherstellen** nimmt sie zurück. Ein Sprecher ohne Zeilen verschwindet aus dem Transkript und aus dem Tab **Sprecher**, und die Zahlen dort folgen den Zeilen. **Personen erkennen** lässt diese Zeilen, wo Sie sie hingesetzt haben. Zeilen von **Ich** lassen sich nicht ändern, und bei eingeschaltetem **Original anzeigen** wird es nicht angeboten. Um stattdessen die Person umzubenennen, nutzen Sie **Sprecher 2 umbenennen** im selben Feld.

### Personen erkennen {#recognize-people}

Unter dem Schalter **Sprecher unterscheiden** gibt es einen zweiten, **Von mir benannte Personen erkennen** (standardmäßig aus). Ist er an, merkt sich NexQ die Stimme jeder Person, die Sie benennen, sodass spätere Meetings diese Person für Sie benennen. Er braucht das Stimmmodell auf diesem PC (die Einstellungen zeigen **Benötigt das Stimmmodell (28 MB)** und eine Schaltfläche **Herunterladen**, bis es da ist) und eine Engine, auf die NexQ hört, ist also mit Web Speech oder Windows Speech nicht verfügbar. Er funktioniert auch, wenn Deepgram Nova die Zeilen benennt: Während des Meetings hört das Stimmmodell dann nur auf Stimmen.

So funktioniert es:

- Benennen Sie einen Sprecher (auf der Registerkarte Sprecher oder im Overlay während des Meetings). In einem Live-Meeting legt NexQ diese Person an und behält eine Stimmsignatur für sie, wenn das Meeting gespeichert wird. Bei einem Meeting, das Sie schon haben, fragt NexQ zuerst (siehe [Vergangene und importierte Meetings](#past-and-imported-meetings)). Ein Sprecher braucht etwa 10 Sekunden Sprache im Meeting, um eine zu haben.
- In einem späteren Meeting vergleicht NexQ die Stimme mit den Personen, die es kennt, sobald ein Sprecher etwa 10 Sekunden klare Sprache gesprochen hat, und schaut etwa alle 10 Sekunden erneut nach. Eine nahe Übereinstimmung benennt den Sprecher im Live-Transkript und in der Sprecherliste, mit einem kleinen Zeichen, das sagt, dass der Name von einer Stimme stammt, die NexQ sich gemerkt hat. Eine mittlere Übereinstimmung zeigt einen Namen mit Fragezeichen, zum Beispiel **John?**, mit einem Haken zum Bestätigen und einem Kreuz zum Ablehnen (auch auf einer Karte unten im Overlay). Alles Schwächere bleibt **Sprecher 1**.
- Ein Name, der schon angezeigt wird, ändert sich nur, wenn bei zwei Prüfungen hintereinander eine andere Person eindeutig besser passt. Das Meeting legt nie von selbst Personen oder Stimmsignaturen an: Eine Stimme wird erst gespeichert, nachdem das Meeting gespeichert wurde, und eine Übereinstimmung, die Sie nicht bestätigt haben, bringt NexQ nichts bei.
- Wenn das Meeting endet, prüft NexQ jede Stimme noch einmal an der ganzen Aufnahme. Was Sie während des Meetings entschieden haben (ein Name, den Sie eingegeben haben, ein **John?**, das Sie bestätigt oder abgelehnt haben), hat immer Vorrang vor dieser letzten Prüfung.
- Ein Name, den Sie eingegeben haben, wird nie durch eine Übereinstimmung geändert, weder live noch nach dem Meeting. Jede Person wird pro Meeting einmal genutzt. Wenn Sie bei **John?** Nein sagen, lernt NexQ, dass diese Stimme nicht John ist.
- Wenn Sie in einem vergangenen Meeting einen Namen eingeben, der schon jemandem gehört (ein zweiter **Jack**), prüft NexQ die Stimme. Klingt ein bekannter Jack eindeutig ähnlich, fragt es **Stimme von Jack mit diesem Meeting aktualisieren?**. Sonst fragt es **Ist das Jack aus Weekly sync?** mit einer Schaltfläche pro Person und **Neue Person**. Personen mit demselben Namen erscheinen als **Jack** und **Jack · 2**.
- Eine Person behält in jedem Meeting eine Farbe. Steht die Person in der Kalendereinladung des Meetings, macht das eine Übereinstimmung etwas wahrscheinlicher.
- Meetings, die bei eingeschaltetem Schalter stattfinden, werden automatisch abgeglichen. Für Meetings, die Sie schon haben, oder importierte nutzen Sie **Personen erkennen** (nächster Abschnitt).
- Der Abgleich ist eine Schätzung. In unseren Tests mit Meeting-Aufnahmen benannte er bei der von NexQ genutzten Einstellung niemanden falsch, aber diese Aufnahmen entstanden auf denselben Mikrofonen; erwarten Sie in anderen Räumen und mit anderen Geräten weniger Treffer, nicht mehr Fehler.

#### Vergangene und importierte Meetings {#past-and-imported-meetings}

Sie können NexQ Stimmen aus einem Meeting beibringen, das Sie schon haben, nicht nur aus Meetings, die nach dem Einschalten des Schalters aufgenommen wurden. Es braucht das Stimmmodell auf diesem PC und, solange die Stimmen des Meetings nicht schon gespeichert sind, die gespeicherte Aufnahme. Alles läuft auf diesem PC.

**Personen erkennen.** Klicken Sie oben auf der Registerkarte Sprecher des Meetings auf **Personen erkennen**, neben der Anzahl seiner Sprecher (zum Beispiel **11 Sprecher, 4 benannt** oder **Noch keine Sprecher**). Sie können es auch im Menü **KI** des Meetings wählen (Abschnitt **Gedächtnis und Personen**) oder in der Liste mit der rechten Maustaste auf das Meeting klicken und **Personen erkennen** wählen. Ist **Von mir benannte Personen erkennen** aus, ist es überall aus: Die Registerkarte Sprecher sagt, dass Sie den Schalter in den Einstellungen einschalten sollen, und hat eine Schaltfläche **Einstellungen öffnen**, und die Menüs sagen dasselbe. Bei eingeschaltetem Schalter ist es ebenfalls aus, und sein Hilfetext sagt, warum, solange das Meeting noch aufgenommen wird oder für es schon ein anderer Sprecher-Auftrag läuft und, wenn Stimmen noch gelesen werden müssen, wenn das Stimmmodell oder die Aufnahme fehlt.

- NexQ liest die Stimme jedes Sprechers aus der Aufnahme. Hat das Meeting noch keine Sprecher, unterscheidet es zuerst die Stimmen und speichert das als neues Transkript mit dem Namen **Speakers found on this PC** unter **Versionen**, nach den Regeln aus [Sprecher in einem vergangenen Meeting](#speakers-in-a-past-meeting). Ein Meeting, das schon Sprecher hat, zum Beispiel von Deepgram, behält sein Transkript, wie es ist. Sind die Stimmen des Meetings schon gespeichert (es wurde bei eingeschaltetem Schalter aufgenommen), wird die Aufnahme nicht noch einmal gelesen. Sprecher, die Sie schon benannt haben, stehen ebenfalls in der Prüfung, mit den Personen, deren Name passt.
- Es läuft im Hintergrund. Anstelle der Schaltfläche zeigt ein Fortschrittsbalken den Schritt (**Stimmen werden getrennt**, **Stimmen werden gelesen 4/11**, **Abgleich läuft**) und einen Prozentwert, mit **Abbrechen** daneben, und die Meeting-Liste zeigt den Auftrag ebenfalls. Bricht es mit einem Fehler ab, sagt die Registerkarte Sprecher **Das Erkennen von Personen wurde angehalten** und warum, mit **Erneut versuchen** und **Entfernen**.
- Wenn es fertig ist, öffnet sich die Prüfung **Wer hat in diesem Meeting gesprochen?**, sofern Sie dieses Meeting ansehen. Anderswo sagt eine Meldung **„Personen erkennen“ ist für „Weekly sync“ fertig. Prüfen Sie, wer gesprochen hat.** mit **Prüfen**, was das Meeting und die Prüfung öffnet. Gibt es nichts zu prüfen, sagt die Meldung **In „Weekly sync“ gibt es nichts zu prüfen.** **Überspringen** schließt die Prüfung, ohne etwas zu ändern, und **Ergebnisse prüfen** neben **Personen erkennen** öffnet sie wieder.
- Die Prüfung hat eine Zeile pro Sprecher, den mit den meisten Redeanteilen zuerst, und eine Zeile wie **Erkannt: 3 · Neue Stimmen: 2 · Zu prüfen: 1**. Jede Zeile kann eine kurze Hörprobe der Stimme abspielen und fragt **Wer ist es?**: eine Person, nach der die Stimme für NexQ klingt, mit einem Prozentwert, **Neue Person** oder **Jemand anderes**. Klingen zwei Personen ähnlich, sagt es das, und Sie wählen eine. Gehört ein Name schon jemandem, fragt es **Dieselbe Person** oder **Eine andere Person**. Eine Stimme mit zu wenig sauberer Sprache sagt das. Ihre eigene Stimme erscheint als **Sie**, und Sprecher, die Sie schon bestätigt haben, warten unter **Bereits bestätigt (2)**.
- Zwei Sprecher, die wie dieselbe Person klingen, bekommen **Mit Jack zusammenführen**: Beim Speichern wandern ihre Zeilen zu diesem Sprecher, und ihre Stimmen werden kombiniert. **Zusammenführen rückgängig** nimmt das vorher zurück.
- Nichts wird benannt, angelegt oder gespeichert, bis Sie **Namen speichern** drücken, und nur die angehakten Zeilen werden gespeichert. Eine gespeicherte Zeile verknüpft den Sprecher mit der Person, benennt ihn nach der Person um und bringt der Person die Stimme dieses Meetings bei; **Neue Person** legt die Person an.
- Nach dem Speichern sagt eine Meldung **Namen gespeichert.** mit **Rückgängig**, was die Personen, Namen und Stimmen zurücknimmt, die die Prüfung hinzugefügt hat. Das gilt nur für das neueste Speichern: Nach einem neueren Speichern oder nachdem sich das Meeting geändert hat, wird es abgelehnt.

**Einen Sprecher in einem Meeting umbenennen, das Sie schon haben.** Bei eingeschaltetem Schalter wird der neue Name sofort gespeichert. Hat der Sprecher in diesem Meeting eine Stimmsignatur, erscheint unter dem Namen eine kurze Frage, ohne Fenster:

- Ein Name, den niemand hat: **Stimme von Jill merken?** mit **Merken** und **Jetzt nicht**. **Merken** legt Jill als Person mit dieser Stimme an.
- Der Name einer Person, die NexQ kennt, und die Stimme passt: **Stimme von Jill mit diesem Meeting aktualisieren?** mit **Aktualisieren** und **Jetzt nicht**. **Aktualisieren** fügt die Stimme dieses Meetings zu Jill hinzu. NexQ behält bis zu 8 Stimmen pro Person, und die ersten 2 werden nie verworfen.
- Ein Name, den mehrere Personen teilen, fragt zuerst weiter **Ist das Jack aus Weekly sync?**.
- **Jetzt nicht** behält den Namen und lernt nichts.
- Hat der Sprecher in diesem Meeting noch keine Stimmsignatur, lautet die Frage **Diese Stimme finden**, was **Personen erkennen** für dieses Meeting ausführt und, wenn es fertig ist, die Prüfung öffnet.

Bei ausgeschaltetem Schalter ist ein Umbenennen nur ein Umbenennen, und nichts wird gefragt oder gespeichert.

#### Ihre eigene Stimme {#your-own-voice}

NexQ lernt auch Ihre eigene Stimme, über Ihr Mikrofon in Online-Meetings. Sobald Sie in einem Online-Meeting mindestens 10 Sekunden klare Sprache gesprochen haben, fügt dieses Meeting eine Stimmprobe von Ihnen hinzu. Genutzt wird nur das Mikrofon, und nur solange niemand auf der anderen Seite spricht, damit die Stimme der anderen Seite, die in Ihr Mikrofon dringt, nicht für Ihre gehalten wird. Meetings vor Ort tragen nie dazu bei, weil dort ein Mikrofon alle hört.

In einem Meeting vor Ort wird ein Sprecher, dessen Stimme zu Ihrer passt, als **Ich** angezeigt, live und nach dem Meeting, mit denselben Regeln wie bei anderen Personen (eine nahe Übereinstimmung benennt den Sprecher, eine mittlere fragt **Ich?**). In der Sprecherliste des Meetings wird die Übereinstimmung als Person **Ich** gespeichert; die Transkriptzeilen behalten ihre normalen Sprecherbeschriftungen.

In **Personen** steht **Ich** an erster Stelle mit einem eigenen Qualitätsbalken (er wächst mit jedem Online-Meeting, in dem man Sie gehört hat). Sie können es nicht einzeln umbenennen, zusammenführen oder vergessen. **Alle vergessen** entfernt es ebenfalls, und NexQ lernt es mit Ihrem nächsten Online-Meeting neu. NexQ lernt und nutzt es nur, solange **Von mir benannte Personen erkennen** an ist.

**Einstellungen > Sprecher und Personen** hat unter der Karte Sprecher einen Abschnitt **Personen**. Er listet alle auf, an die NexQ sich erinnert, mit ihren Meetings, wann sie zuletzt gehört wurden und wie gut ihre Stimme bekannt ist. Sie können eine Person umbenennen, zwei Einträge zusammenführen, die dieselbe Person sind, ihre Meetings ansehen, eine Person vergessen oder **Alle vergessen**. Wenn Sie den Schalter ausschalten, bleibt das Gemerkte erhalten, und es wird gefragt, ob es auch vergessen werden soll.

Was gespeichert wird, und wo:

- Pro Person: ein Name, eine Farbe und bis zu 8 Stimmsignaturen (plus bis zu 8 Signaturen „das ist sie nicht“). Pro Sprecher eines Meetings: eine Stimmsignatur dieses Meetings. Eine Stimmsignatur ist eine Liste von Zahlen, die eine Stimme beschreibt. Sie ist keine Aufnahme und kann nicht abgespielt werden.
- Alles liegt in der Datenbank von NexQ auf diesem PC. Es wird nie an Deepgram, an einen KI-Anbieter oder an sonst jemanden gesendet. Exporte, die Suche, der Chat „Dieses Meeting fragen“, der Chat im Arbeitsbereich und der MCP-Server enthalten nie Stimmsignaturen oder die Liste der Personen. Sie sehen nur die Sprechernamen, die in ein Meeting geschrieben wurden.
- NexQ legt lokale Sicherheitskopien seiner Datenbankdatei an (zum Beispiel vor einem Upgrade, und Wiederherstellungskopien). Sie liegen neben der Datenbank auf diesem PC und enthalten diese Signaturen ebenfalls.
- Wird ein Meeting gelöscht, werden seine eigenen Stimmsignaturen gelöscht. Signaturen, die eine Person daraus gelernt hat, bleiben bei dieser Person, bis Sie die Person vergessen.
- **Vergessen** entfernt die Person und alle ihre Signaturen. Namen, die schon in Meetings geschrieben wurden, bleiben, sind aber mit niemandem mehr verknüpft und haben ihre normale Farbe.

## Aufnahme {#recording}

NexQ kann das Meeting-Audio zusammen mit dem Live-Transkript aufnehmen.

### Aufnahme einschalten {#enabling-recording}

1. Öffnen Sie Einstellungen > Audio
2. Schalten Sie **In Datei aufnehmen** ein
3. Aufnahmen werden im App-Datenverzeichnis gespeichert (`%APPDATA%\com.nexq.app\`)

### Wie Aufnahmen gespeichert werden {#how-recordings-are-stored}

Neue Aufnahmen halten Ihr Mikrofon („Ich“) und die andere Seite („Andere“) auf zwei getrennten Spuren in einer Datei. In NexQ werden sie als eine Mischung abgespielt, sodass Sie das ganze Gespräch hören. Dass die Seiten getrennt bleiben, lässt NexQ später jede einzeln bearbeiten. Der Preis ist die Größe: Eine neue Aufnahme ist etwa 50 Prozent größer als eine aus einer früheren Version. Eine Aufnahme, bei der nur eine Seite zu hören war, bleibt eine einzelne Spur. Aufnahmen, die vor dieser Änderung entstanden sind, funktionieren weiter und werden nicht verändert.

Um alte Aufnahmen automatisch zu entfernen, siehe [Aufnahmen und Transkripte aufbewahren](configuration.md#keeping-recordings-and-transcripts).

### Wiedergabe {#playback}

- Öffnen Sie ein vergangenes Meeting über den Meeting-Verlauf im Launcher
- Mit den Wiedergabesteuerungen spielen Sie das Audio mit dem synchronen Transkript erneut ab
- Springen Sie mit Lesezeichen oder Themenabschnitten zu bestimmten Momenten

## Häufige Audioprobleme {#common-audio-issues}

### Kein Systemaudio erkannt {#no-system-audio-detected}

**Problem**: Die Pegelanzeige „Andere“ zeigt keine Aktivität, obwohl Sie die entfernten Teilnehmer hören können.

**Lösung**:

1. Prüfen Sie, dass Sie in NexQ das richtige **Ausgabegerät** gewählt haben: Es muss das Gerät sein, über das Ihre Meeting-App Audio wiedergibt
2. Prüfen Sie die von Ihrer Meeting-App genutzte Ausgabe unter **Windows-Einstellungen > System > Sound** oder **macOS Systemeinstellungen > Ton > Ausgabe**
3. Prüfen Sie unter macOS die Berechtigungen für Mikrofon und Systemaudio-Aufnahme unter **Systemeinstellungen > Datenschutz & Sicherheit**
4. Schlägt der Start fehl, lesen Sie die Fehlermeldung; NexQ ersetzt eine nicht verfügbare Ausgabe nicht stillschweigend durch das Mikrofon

### Mikrofon zu leise {#microphone-too-quiet}

**Problem**: Die Pegelanzeige „Ich“ bewegt sich kaum, oder bei der Transkription fehlen Wörter.

**Lösung**:

1. Öffnen Sie **Windows-Einstellungen > System > Sound > Eingabe**
2. Wählen Sie Ihr Mikrofon und erhöhen Sie den Regler **Eingabelautstärke**
3. Steht der Regler schon am Maximum, prüfen Sie die physische Verstärkungsregelung Ihres Mikrofons (falls es eine hat)
4. Rücken Sie näher an das Mikrofon
5. Wechseln Sie zu einem USB-Headset oder externen Mikrofon für bessere Empfindlichkeit

### Echo oder Rückkopplung {#echo-or-feedback}

**Problem**: Die Worte der anderen Seite erscheinen auch unter „Ich“, Ihre eigene Stimme erscheint im Transkript von „Andere“, oder Sie hören ein Echo.

**Lösung**:

- **Lassen Sie die Echounterdrückung an** (Einstellungen > Audio, standardmäßig an). Mit Lautsprechern hört Ihr Mikrofon auch die andere Seite; NexQ entfernt das, was es über die Ausgabe „Andere“ wiedergibt, aus dem Mikrofon, bevor es transkribiert. Das funktioniert, wenn „Andere“ ein Ausgabegerät ist.
- **Nutzen Sie Kopfhörer.** Das ist die wirksamste Abhilfe. Lautsprecher speisen Ihre Stimme in das Systemaudio-Loopback zurück.
- Wählen Sie einen **Eingang** für „Ich“ und eine **Ausgabe** für „Andere“. Beide können zum selben Audio-Interface gehören; wenn Sie dessen Eingang zweimal wählen, wird das Mikrofon absichtlich verdoppelt.
- Schalten Sie die Echounterdrückung in Ihrer Meeting-App ein (Zoom, Teams usw.)

### Falsches Audiogerät gewählt {#wrong-audio-device-selected}

**Problem**: NexQ nimmt Audio vom falschen Gerät auf.

**Lösung**:

1. Öffnen Sie Einstellungen > Audio
2. Prüfen Sie die Geräteauswahl für „Ich“ und „Andere“
3. Nutzen Sie die Schaltfläche **Test** bei jedem Gerät, um zu prüfen, welches auf Audio reagiert
4. Wenn Sie vor Kurzem Audiogeräte ein- oder ausgesteckt haben, muss die Geräteliste eventuell aktualisiert werden: Schließen Sie die Einstellungen und öffnen Sie sie erneut

### Audio setzt bei langen Meetings aus {#audio-cuts-out-during-long-meetings}

**Problem**: Die Transkription stoppt oder die Audioaufnahme pausiert in langen Sitzungen.

**Lösung**:

- Prüfen Sie, dass Ihr System während des Meetings nicht in den Ruhezustand wechselt (Windows-Einstellungen > System > Netz- und Energiesparmodus)
- Deaktivieren Sie bei USB-Audiogeräten das selektive USB-Energiesparen in den Energieoptionen
- Die Web Speech API kommt mit langen Sitzungen am besten zurecht: Erwägen Sie den Wechsel dorthin für lange Meetings
- Besteht das Problem weiter, beenden Sie das Meeting und starten Sie es neu, um die Audioaufnahme neu zu initialisieren

## Rauschen und Audioqualität {#noise-and-audio-quality}

![Einstellungen für Geräusch-Voreinstellungen](../../website/public/screenshots/docs/settings-noise-presets.webp)

NexQ lässt sich an den Raum anpassen, in dem Sie sind. Unter **Einstellungen > Geräusch-Voreinstellungen** legt die Liste **Geräuschumgebung** fest, wie empfindlich NexQ auf Sprache reagiert und wie viel Hintergrundgeräusch es ignoriert. Wählen Sie **Ruhiges Büro**, **Klassenzimmer**, **Konferenzsaal** oder **Café / Großraum**, oder lassen Sie **Standard** (keine Geräuschfilterung), wenn Sie unsicher sind. Es wirkt sich vor allem bei Präsenz-Meetings aus. Was jede Option bewirkt, steht unter [Geräusch-Voreinstellungen](configuration.md#noise-preset).

## Tipps {#tips}

- **Testen Sie immer vor wichtigen Meetings.** Nutzen Sie die Test-Schaltflächen in Einstellungen > Audio, um beide Kanäle vor dem Start zu prüfen.
- **Nutzen Sie Kopfhörer für Meetings.** Das verhindert Echo und liefert eine sauberere Transkription des Kanals „Andere“.
- **Prüfen Sie die Geräteauswahl, nachdem Sie neue Geräte angeschlossen haben.** Windows kann das Standardgerät ändern, was die Audioaufnahme von NexQ beeinflussen kann.
- **Bei virtuellen Meetings** nimmt NexQ das Systemaudio jeder App auf: Zoom, Teams, Google Meet, Discord oder sogar einen Anruf, der über Lautsprecher läuft.
- **Einen Kanal stummzuschalten** pausiert die STT-Transkription für diese Quelle, stoppt aber weder die Audioaufnahme noch die Aufzeichnung. Nutzen Sie das, wenn Sie die Transkription vorübergehend anhalten wollen, ohne das Meeting zu beenden.

## Nächste Schritte {#next-steps}

- [Leitfaden KI-Anbieter](ai-providers.md): Den besten STT-Anbieter für Ihre Audio-Einrichtung wählen
- [Leitfaden Interview-Copilot](interview-copilot.md): Audio für Vorstellungsgespräche optimieren
- [Leitfaden Vorlesungsassistent](lecture-assistant.md): Audio-Einrichtung für Vorlesungsaufnahmen
- [Fehlerbehebung](troubleshooting.md): Weitere Lösungen für Audio- und andere Probleme
