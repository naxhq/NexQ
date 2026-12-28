// de: the landing page copy in this language. Same keys as en.ts (the reference); see website/I18N.md for the rules.
// Translate the VALUES only. Keep {placeholders} and <b>/<a:name> markup as in English. No em dashes.
import type { Dict } from './types';

// ─── meta ───
const meta = {
  title: 'NexQ: Open-Source-KI-Meeting-Assistent für Windows, Mac und Linux',
  /** At most 160 characters (90 for Japanese and Chinese), checked at build time. */
  description:
    'Kostenloser Open-Source-Meeting-Assistent mit einem Arbeitsbereich pro Kunde oder Kurs. Hört beide Seiten eines Anrufs, antwortet aus Ihren Notizen. Kein Bot.',
  /** Alt text of the social card (og:image). */
  ogAlt: 'NexQ-Vorschaubild: die Schlagzeile „Hört beide Seiten. Antwortet aus Ihren Notizen.“ zwischen einer orangefarbenen Schallwelle oben und einer grünen unten.',
};

// ─── nav ───
// The navbar. "Docs", "Guides" and "Download" come from HEADER_LABELS in data/docs-locales.mjs, so the
// site and the docs header always use the same words.
const nav = {
  call: 'Der Anruf',
  workspaces: 'Arbeitsbereiche',
  ai: 'Ihre KI',
  after: 'Nach dem Anruf',
  privacy: 'Datenschutz',
  /** aria-label of the logo link. */
  home: 'NexQ Startseite',
  /** aria-label of the main navigation. */
  main: 'Hauptnavigation',
  /** aria-label of the phone menu button. */
  menu: 'Menü',
};

// ─── common ───
// Words used by more than one section. Section-specific words live in the section's own file.
// "Docs", "Guides" and "Download" in the header come from HEADER_LABELS (data/docs-locales.mjs).
const common = {
  starOnGitHub: 'Auf GitHub mit einem Stern markieren',
  /** Read by screen readers after the star count: "12k stars". */
  stars: 'Sterne',
  /** The phone-width download button label (hero, final call to action). */
  getItShort: 'Für Windows, Mac oder Linux holen',
  skipToContent: 'Zum Inhalt springen',
  /** aria-label of a release waveform (the picture of one version). {version} is e.g. 3.9.0. */
  waveform: 'Wellenform des Releases v{version}',
};

// ─── footer ───
const footer = {
  /** Heading read by screen readers only. */
  title: 'Fußbereich der Website',
  tagline: 'Open-Source-KI-Meeting-Assistent für Windows, Mac und Linux.',
  /** aria-label of the project links. */
  projectLinks: 'Projektlinks',
  /** aria-label of the guides links. */
  guidesNav: 'Guides',
  links: {
    userGuide: 'Benutzerhandbuch auf GitHub',
    changelog: 'Änderungsprotokoll',
    releases: 'Releases',
    github: 'GitHub',
    license: 'MIT-Lizenz',
    contributing: 'Mitwirken',
    issues: 'Issues',
  },
  /** {year} is the current year. */
  copyright: '© {year} Vahid Alizadeh und Mitwirkende',
};

// ─── langPicker ───
// The language picker in the navbar and in the docs header. Language names are written in their own
// language and live in data/docs-locales.mjs (LOCALES), not here.
const langPicker = {
  /** The button's accessible name, and the list's label. */
  label: 'Sprache',
};

// ─── banner ───
// The suggestion shown on an English page to a visitor whose browser prefers another language, in THAT language
// (each language's file holds its own sentence: "Diese Seite gibt es auch auf Deutsch."). The English values
// below are never shown; they are the reference the other languages are checked against. Write the sentence
// without a placeholder, in the natural grammar of the language.
const banner = {
  /** One sentence: this page also exists in this language. */
  message: 'Diese Seite gibt es auch auf Deutsch.',
  /** The link text that opens it. */
  open: 'Auf Deutsch öffnen',
  /** aria-label of the dismiss (x) button. */
  dismiss: 'Schließen',
  /** aria-label of the banner. */
  label: 'Sprachvorschlag',
};

// ─── docs ───
// Notices on translated docs pages (src/docs/PageTitle.astro). The docs themselves are
// docs/user-guide/i18n/<code>/*.md; the sidebar group names are in data/docs-nav.mjs.
const docs = {
  /** The quiet line under the title of a translated page. */
  translatedNotice: 'Mit KI-Hilfe aus dem Englischen übersetzt. Maßgeblich ist die englische Fassung.',
  /** Link text to the same page in English. */
  readEnglish: 'Die englische Seite lesen',
  /** Link text to GitHub's "new issue" form. */
  reportProblem: 'Problem melden',
  /** Shown when the English page changed after the translation was made. */
  outdatedNotice: 'Die englische Seite hat sich seit dieser Übersetzung geändert.',
};

// ─── faq ───
// The FAQ section and its FAQPage structured data (Layout.astro) read this one list, so they always agree.
// Plain text only (the JSON-LD answer is the same string). Provenance comments say which doc each answer comes from.
const faq = {
  title: 'Die Fragen, die zuerst kommen.',
  /** {docs} is the docs home. */
  lede: 'Noch etwas? Die <a:docs>Dokumentation</a> geht tiefer.',
  items: [
    {
      q: 'Ist NexQ wirklich kostenlos?',
      a: 'Ja. NexQ ist Open Source unter der MIT-Lizenz, ohne Abo und ohne Funktionsgrenzen. Wenn Sie einen Cloud-Anbieter wie OpenAI oder Deepgram wählen, berechnet Ihnen dieser Anbieter die Kosten direkt. Lokale Engines und Modelle kosten nichts.',
    },
    {
      q: 'Tritt ein Bot meinem Meeting bei?',
      a: 'Nein. NexQ läuft auf Ihrem Computer und hört über Ihr Mikrofon und Ihr Systemaudio mit. Es funktioniert daher mit Zoom, Teams, Google Meet oder jeder anderen App, ohne dass ein Teilnehmer hinzukommt. Beachten Sie die Regeln zu Aufzeichnung und Einwilligung, die für Sie gelten.',
    },
    {
      q: 'Was ist ein Arbeitsbereich?',
      a: 'Ein benannter Ort für die Meetings, Chats und Dateien eines Kunden, Kurses oder Projekts. Jeder Arbeitsbereich hat seine eigene Bibliothek mit Dokumenten, Notizen, Ordnern und Werkzeugen sowie eigene Anweisungen, Gesprächspunkte und ein eigenes Gedächtnis. Ein Meeting oder ein Chat liest nur den eigenen Arbeitsbereich, und „Allgemein“ oder einen anderen Arbeitsbereich nur, wenn Sie das wählen. „Getrennt halten“ schottet einen Arbeitsbereich in beide Richtungen ab. Sie beginnen mit einem Arbeitsbereich namens „Allgemein“.',
    },
    // docs/user-guide/getting-started.md "The first-run setup" (local first, Parakeet for both sides), audio-setup.md "Speakers" (the voice model runs on this PC).
    {
      q: 'Verlässt mein Audio meinen Computer?',
      a: 'Nicht mit den Einstellungen, mit denen eine neue Installation startet: Beide Seiten sind auf Parakeet gestellt, das auf Ihrem Computer läuft, sobald Sie sein Modell heruntergeladen haben. Wählen Sie eine Online-Engine wie Deepgram oder Web Speech, geht Ihr Audio an diesen Dienst. Mit einer Spracherkennung auf dem Gerät wie Parakeet und einem lokalen Modell über Ollama oder LM Studio bleiben Audio, Transkripte und Antworten auf Ihrem Rechner. Ein Cloud-Anbieter erhält, was Sie ihm senden, und Web Speech und Windows Speech senden Ihr Mikrofon-Audio online, obwohl sie keinen Schlüssel brauchen. Live-Notizen, das Briefing und Gedächtnisvorschläge senden das Transkript an das Modell, das Sie dafür wählen, ebenso „Automatische Zusammenfassung“ und „KI-Titel“ (beides lässt sich in den Einstellungen unter „Allgemein“ ausschalten). Die Suche in Ihren Dateien und Meetings für den Chat im Arbeitsbereich läuft auf Ihrem Computer. Meetings liegen in einer lokalen Datenbank auf Ihrem Computer, und API-Schlüssel liegen im Anmeldespeicher des Systems (Windows-Anmeldeinformationsverwaltung oder Schlüsselbund auf dem Mac). Aufnahmen und Transkripte bleiben, bis Sie sie entfernen oder einen Aufbewahrungszeitraum wählen, von einem Jahr bis zu einem Tag. Braucht Ihr Netzwerk einen Proxy, kann NexQ ihn nutzen.',
    },
    // docs/user-guide/configuration.md "Keeping recordings and transcripts" (L100-126).
    {
      q: 'Wie lange behält NexQ meine Aufnahmen?',
      a: 'Für immer, sofern Sie nichts anderes wählen. In den Einstellungen unter „Allgemein“ haben Aufnahmen und Transkripte jeweils ihren eigenen Zeitraum: 1 Jahr, 3 Monate, 1 Monat, 1 Woche oder 1 Tag. Eine alte Aufnahme kommt in den Papierkorb und lässt sich wiederherstellen. Ein altes Transkript wird gelöscht, und das Meeting behält Titel, Zusammenfassung und Notizen. Die Schaltfläche „Behalten“ an einem Meeting schützt es vor alldem. Bevor NexQ einen kürzeren Zeitraum speichert, zählt es, was verschwinden würde, und bittet um Bestätigung.',
    },
    // docs/user-guide/configuration.md "Network and proxy" (L19-42).
    {
      q: 'Kann ich NexQ hinter einem Firmenproxy nutzen?',
      a: 'Ja. Wählen Sie unter „Einstellungen, Allgemein, Netzwerk“ die Option „System“ (die Voreinstellung, die Ihrem Windows-Proxy und den HTTPS_PROXY-Variablen folgt), „Kein Proxy“ oder „Manuell“ mit einer http-, https- oder socks5-Adresse. Das gilt für die KI-, Sprach- und Übersetzungsdienste, den Update-Download und die Abonnement-Werkzeuge, die NexQ startet, und „Verbindung testen“ zeigt, ob es funktioniert. Ollama und LM Studio auf Ihrem eigenen Computer nutzen ihn nie. Web Speech, Azure MAI Streaming und die Update-Hinweise folgen nur der Proxy-Einstellung von Windows, und Skripte zur automatischen Proxy-Konfiguration (PAC, WPAD) werden nicht unterstützt.',
    },
    // docs/user-guide/vocabulary.md "Add terms", "Which providers use it", "Not supported", "Import and export a CSV".
    {
      q: 'Kann ich NexQ die Namen und Begriffe beibringen, die ich verwende?',
      a: 'Ja. Fügen Sie Namen, Produkte und Fachjargon unter „Einstellungen, Meeting, Vokabular“ hinzu, für jedes Meeting oder für einen Arbeitsbereich, oder importieren Sie eine CSV-Datei. Die Liste geht an Deepgram (Nova-3 und Flux), Groq Whisper, Whisper API und lokales Whisper sowie an die KI, die Ihre Antworten und Zusammenfassungen schreibt, sodass ein Name in einer Zusammenfassung richtig geschrieben sein kann, auch wenn das Transkript ihn falsch verstanden hat. Azure Speech, Azure MAI Streaming, Cartesia, Web Speech, Windows Speech und die Streaming-Modelle auf dem Gerät wie Parakeet und Sherpa können sie nicht nutzen. Eine Liste hilft bei der Erkennung, erzwingt sie aber nicht, und eine Änderung gilt ab Ihrem nächsten Meeting. Die Zeile „Jetzt verwendet“ oben zeigt, was jede Seite damit macht.',
    },
    // docs/user-guide/other-ai-apps.md "What to know first", "Choose which workspaces they can read", "What the other app can do".
    {
      q: 'Können Claude Desktop oder Cursor meine Meetings lesen?',
      a: 'Ja, wenn Sie es einschalten. Ein kleiner MCP-Server, der zu NexQ gehört, lässt Claude Desktop, Claude Code, Cursor, Codex und OpenCode Ihre Meetings durchsuchen und Zusammenfassungen und Transkripte lesen. Er ist aus, bis Sie ihn in den Einstellungen einschalten, er liest nur, und Sie können ihn auf die Arbeitsbereiche beschränken, die Sie wählen. Er funktioniert auch, wenn NexQ geschlossen ist. Was die App liest, wird Teil Ihres Chats mit ihr und geht deshalb an den eigenen KI-Dienst dieser App.',
    },
    // docs/user-guide/import-recordings.md ("Add a recording", "What it reads", "Who transcribes it", "Privacy"), transcript-versions.md.
    {
      q: 'Kann ich eine Aufnahme hinzufügen, die ich woanders gemacht habe?',
      a: 'Ja. Wählen Sie „Aufnahme hinzufügen“ in der Meeting-Liste eines Arbeitsbereichs, oder ziehen Sie eine Audio- oder Videodatei auf das NexQ-Fenster. Sie wird zu einem vergangenen Meeting mit Transkript, Zusammenfassung und Suche und läuft im Hintergrund, während Sie arbeiten. Wählen Sie eine Engine auf Ihrem PC oder eine in der Cloud: Mit einer Engine auf Ihrem PC verlässt die Aufnahme ihn nie, eine Cloud-Engine erhält die ganze Datei. Eine Aufnahme darf bis zu 6 Stunden lang sein. Später können Sie sie mit einer anderen Engine erneut transkribieren, jede Version behalten und zwei davon Wort für Wort vergleichen.',
    },
    // docs/user-guide/audio-setup.md "Speakers" (Tell speakers apart, off by default), "Recognize people" (Recognize people I've named, off by default; what is stored, and where;
    // Forget; Deepgram Nova names the lines and the voice model only matches them), "Speakers in a past meeting".
    {
      q: 'Kann NexQ erkennen, wer spricht, und sich Personen merken?',
      a: 'Ja, mit zwei Schaltern in den Einstellungen unter „Sprecher und Personen“, beide aus, bis Sie sie einschalten. „Sprecher unterscheiden“ benennt die Personen auf der anderen Seite als Sprecher 1, Sprecher 2 und so weiter: Deepgram Nova macht das online, und bei den meisten anderen Engines übernimmt es ein Stimmmodell mit 28 MB auf Ihrem PC. „Von mir benannte Personen erkennen“ geht einen Schritt weiter. Benennen Sie einen Sprecher einmal um, und NexQ behält eine Stimmsignatur dieser Person, sodass es sie in einem späteren Meeting benennen oder einen Namen mit Fragezeichen vorschlagen kann, etwa „John?“, den Sie bestätigen oder ablehnen. Ein Name, den Sie eingegeben haben, wird nie geändert. Geben Sie einen Namen ein, den zwei Personen teilen, fragt NexQ, welche Sie meinen, zum Beispiel „Ist das Jack aus Weekly sync?“. Eine Stimmsignatur ist eine Liste von Zahlen, keine Aufnahme, und sie lässt sich nicht abspielen. Sie wird nur auf Ihrem PC gespeichert. Sie wird nie an Deepgram oder ein KI-Modell gesendet, und Exporte, Suche, Chat und der MCP-Server enthalten sie nie. Unter „Einstellungen, Sprecher und Personen, Personen“ können Sie eine Person umbenennen, zusammenführen oder vergessen, oder alle vergessen. Mit Deepgram als Engine erhält Deepgram weiterhin das Audio, um das Transkript zu schreiben, und das Stimmmodell auf Ihrem PC gleicht dessen Sprecher nur mit Ihren Personen ab. „Von mir benannte Personen erkennen“ braucht das Stimmmodell und ist daher mit Web Speech oder Windows Speech nicht verfügbar. Der Abgleich ist eine Schätzung, und ein anderer Raum oder ein anderes Mikrofon kann weniger Treffer bedeuten.',
    },
    // docs/user-guide/audio-setup.md "Speakers in a past meeting"; import-recordings.md "Who transcribes it"; transcript-versions.md.
    {
      q: 'Kann ich Sprecher in einem Meeting bekommen, das ich schon habe?',
      a: 'Ja, wenn NexQ die Aufnahme noch hat. Ist „Von mir benannte Personen erkennen“ eingeschaltet, öffnen Sie die Registerkarte „Sprecher“ des Meetings und klicken Sie auf „Personen erkennen“. Hat das Meeting noch keine Sprecher, hört NexQ die gespeicherte Aufnahme auf Ihrem PC mit dem Stimmmodell ab, unterscheidet die Stimmen und speichert das Ergebnis als neue Transkriptversion mit dem Namen „Speakers found on this PC“. Danach vergleicht es jede Stimme mit den Personen, die Sie benannt haben, und eine Prüfung mit dem Titel „Wer hat in diesem Meeting gesprochen?“ zeigt, wen es für wen hält. Nichts wird gespeichert, bis Sie auf „Namen speichern“ klicken, und „Rückgängig“ nimmt es danach zurück. Die Wörter bleiben gleich, Ihre eigenen Zeilen und jeder Sprecher, den Sie umbenannt haben, werden nicht angetastet, und die frühere Version bleibt unter „Versionen“, falls Sie sie zurückhaben wollen. Nichts verlässt Ihren PC. Es funktioniert bei einem Meeting, das ohne Sprecher aufgenommen wurde, bei einer importierten Aufnahme oder bei einer, die Sie mit einer Engine erneut transkribiert haben, die keine Sprecher unterscheidet. Ist „Sprecher unterscheiden“ eingeschaltet und das Stimmmodell heruntergeladen, starten die Sprecher nach einem Import oder „Erneut transkribieren“ auch von selbst, wenn das Transkript keine Sprecher hat.',
    },
    // docs/user-guide/interview-copilot.md (question detection), docs/contributing-question-detection.md; src-tauri/resources/question-packs (en stable, the other five preview).
    {
      q: 'Erkennt NexQ Fragen in anderen Sprachen als Englisch?',
      a: 'Ja. Auch ohne Fragezeichen erkennt NexQ Fragewörter und Satzanfänge auf Englisch, Deutsch, Spanisch, Französisch, brasilianischem Portugiesisch und Russisch, und jede Seite nutzt die Wörter ihrer eigenen Transkriptionssprache. Auch chinesische und japanische Fragen werden erkannt. Die fünf neuen Wortlisten sind als Vorschau markiert, bis Muttersprachler sie geprüft haben, rechnen Sie also mit gelegentlichen Fehlern. Jeder kann eine Sprache hinzufügen: Der Leitfaden für Mitwirkende erklärt, wie, und es ist kein Rust-Code nötig.',
    },
    // docs/user-guide/audio-setup.md "Listen to: what \"Them\" hears" and "One app" (3.4.0: one Listen to row; 3.3.0: the feature).
    {
      q: 'Kann NexQ nur auf eine App hören?',
      a: 'Ja, unter Windows 11 (Build 20348 oder neuer). In den Einstellungen unter „Audio und Geräte“ hat die Karte „Andere“ eine Zeile „Hören auf“ mit den Optionen „PC-Ton“, „Eine App“ und „Mikrofon“. Mit „Eine App“ wählen Sie die Meeting-App, die NexQ von selbst findet, oder eine beliebige App aus der Liste, sodass Musik und Benachrichtigungstöne aus dem Transkript draußen bleiben. Ein Browser wird als Ganzes aufgenommen, mit jedem seiner Tabs. Ihr Mikrofon ist nicht betroffen, und macOS hat das noch nicht.',
    },
    // docs/user-guide/configuration.md "Language" (L18); Russian from CHANGELOG.md 3.4.0 and src/i18n/locales/ru/language.json (Preview), not yet in the guide.
    {
      q: 'Gibt es NexQ in meiner Sprache?',
      a: 'Die Oberfläche von NexQ gibt es auf Englisch, Deutsch, Spanisch, Französisch, brasilianischem Portugiesisch, vereinfachtem Chinesisch, Japanisch und Russisch. Alles außer Englisch ist als Vorschau markiert: Die Übersetzung wurde maschinell erstellt und noch nicht von einem Muttersprachler geprüft, manche Formulierung kann also danebenliegen. Wählen Sie sie unter „Einstellungen, Allgemein, Sprache“. Der Wechsel erfolgt sofort, braucht keinen Neustart und berührt nie ein laufendes Meeting. Lizenz- und Datenschutztexte bleiben auf Englisch. Die Sprache, die Sie in einem Meeting sprechen, ist eine eigene Einstellung für jede Seite.',
    },
    // docs/user-guide/calendar.md ("What it does", "Add a calendar", "Privacy").
    {
      q: 'Kann NexQ meinen Kalender lesen?',
      a: 'Ja, über einen geheimen Kalenderlink (ICS), den Sie einfügen, sodass Sie sich nirgends anmelden. Starten Sie ein Meeting in der Nähe eines Termins, übernimmt das Meeting den Titel des Termins und merkt sich, wer eingeladen war. Der Startbildschirm zeigt Ihr nächstes Meeting mit einer Schaltfläche „Teilnehmen“ für Links von Zoom, Teams, Google Meet, Webex, GoTo, Whereby und Jitsi. Sie können bis zu 5 Kalender hinzufügen. NexQ liest nur: Es sendet keine Erinnerungen und schreibt nichts in Ihren Kalender. Der Link wird aus Ihren Einstellungsdateien und Protokollen herausgehalten, und gesendet wird nur die Anfrage nach der Kalenderdatei, an die Adresse, die Sie eingefügt haben.',
    },
    // docs/user-guide/keyboard-shortcuts.md "Hotkey Configuration" (L9); src/hooks/useGlobalShortcut.ts.
    {
      q: 'Kann ich Ctrl+M oder Ctrl+B an eine andere App zurückgeben?',
      a: 'Ja. NexQ nutzt Ctrl+M (Cmd+M auf dem Mac), um ein Meeting zu starten oder zu beenden, Ctrl+B, um zwischen Overlay und Dashboard zu wechseln, und Ctrl+, für die Einstellungen, aus jeder App heraus. Diese Tasten lassen sich nicht ändern, aber jede hat einen Schalter, der sie ausschaltet, sodass andere Apps die Taste zurückbekommen.',
    },
    {
      q: 'Kann ich Fragen über alle meine Meetings hinweg stellen?',
      a: 'Ja, innerhalb eines Arbeitsbereichs. Der Chat im Arbeitsbereich durchsucht die Meetings, Dokumente und Ordner dieses Arbeitsbereichs auf Ihrem Computer, sendet die besten Treffer an das Modell, das Sie gewählt haben, und nennt jede Quelle. Klicken Sie auf eine Quelle, um das Meeting an dieser Stelle zu öffnen. Er liest nie die Meetings eines anderen Arbeitsbereichs.',
    },
    {
      q: 'Kosten Live-Notizen und das Briefing etwas?',
      a: 'Beide sind aus, bis Sie sie einschalten. Jedes läuft auf einem eigenen Modell, mit einem Limit pro Meeting (standardmäßig 120k Tokens). Bei einem API-Anbieter zahlen Sie, was dieser berechnet, mit einem Claude- oder ChatGPT-Tarif zählt es auf Ihren Tarif, und mit Ollama oder LM Studio läuft es auf Ihrem Computer.',
    },
    {
      q: 'Können andere NexQ sehen, wenn ich meinen Bildschirm teile?',
      a: 'Ist „Bei Bildschirmfreigabe ausblenden“ eingeschaltet, bleibt das Overlay auf Ihrem Bildschirm, wird aber aus Bildschirmfreigaben, Aufnahmen und Screenshots herausgehalten. Unter Windows 10 Version 2004 oder neuer funktioniert das mit den üblichen Werkzeugen. Unter macOS 14 und neuer können manche Rekorder, die ScreenCaptureKit nutzen, NexQ trotzdem aufnehmen. Probieren Sie daher zuerst eine Testfreigabe. Bitte prüfen Sie, ob die Nutzung von NexQ in Ihrem Anruf erlaubt ist.',
    },
    {
      q: 'Welche Plattformen werden unterstützt?',
      a: 'Windows 10 und 11 (x64), mit einem Installer pro Benutzer, der keine Administratorrechte braucht. macOS 12.3 oder neuer auf Apple Silicon und Linux (x86_64) gibt es als Betas. Intel-Macs werden noch nicht unterstützt. Beiträge sind willkommen. NexQ kann unter Windows, unter macOS 14 oder neuer und unter Linux einen Anruf bemerken und anbieten zu starten.',
    },
    {
      q: 'Brauche ich einen API-Schlüssel?',
      a: 'Nein. Web Speech und die Engines auf dem Gerät brauchen keinen Schlüssel, und Ollama oder LM Studio können die Antworten lokal schreiben. Wenn Sie schon für Claude oder ChatGPT zahlen, kann NexQ diesen Tarif über das eigene Kommandozeilenwerkzeug des Anbieters (Claude Code oder Codex) nutzen, ebenfalls ohne API-Schlüssel.',
    },
    // docs/user-guide/ai-providers.md L134 (Codex on macOS: PATH, ~/.local/bin, /opt/homebrew/bin, /usr/local/bin).
    {
      q: 'Kann ich meinen ChatGPT-Tarif nutzen?',
      a: 'Ja, in der Beta. Installieren Sie Codex, melden Sie sich einmal in den Einstellungen an und wählen Sie dort die Modelle für „Schnell“ und „Gründlich“. NexQ liest die aktuelle Modellliste bei jedem Start. Auf einem Mac sucht NexQ Codex in Ihrem PATH und in den üblichen Installationsordnern, es findet es also auch, wenn Sie NexQ über den Finder oder das Dock öffnen. Es führt keine Befehle aus, schreibt keine Dateien, sucht nicht im Web und erreicht nur die Notizordner und Werkzeuge, die Sie hinzufügen, sodass Ihre „Persönlichen Quellen“ mit Claude- und ChatGPT-Tarif gleich funktionieren. Für Gemini fügen Sie einen API-Schlüssel von Google AI Studio hinzu. Screenshots und eingefügte Bilder brauchen weiterhin Claude.',
    },
    {
      q: 'Wie funktioniert die Option mit dem Claude-Abonnement?',
      a: 'NexQ startet das offizielle Kommandozeilenwerkzeug claude auf Ihrem PC, mit ausgeschalteten Werkzeugen, in einem leeren privaten Ordner. Sie melden sich im eigenen Werkzeug von Claude an, NexQ sieht Ihre Zugangsdaten also nie. Erreichen kann es nur die Notizordner und Werkzeuge, die Sie unter „Persönliche Quellen“ hinzufügen, und Sie entscheiden bei jeder Antwort, ob sie genutzt werden. Was es in Ihren Notizen und Werkzeugen liest, geht an Anthropic, so wie das Transkript. Die Nutzung wird auf Ihren Tarif angerechnet. NexQ zeigt die Zahlen, die Claude meldet, als Schätzung und wechselt zu einem Ersatzanbieter Ihrer Wahl, wenn Claude nicht verfügbar ist.',
    },
    {
      q: 'Warum zeigt Windows eine SmartScreen-Warnung?',
      a: 'NexQ ist noch nicht code-signiert, was bei Open-Source-Apps üblich ist. Klicken Sie auf „Weitere Informationen“, dann auf „Trotzdem ausführen“. Sie können es auch aus dem Quellcode bauen, da der gesamte Code auf GitHub liegt. Updates sind mit einem Ed25519-Schlüssel signiert und werden vor der Installation geprüft.',
    },
    {
      q: 'Warum sagt mein Mac, NexQ könne nicht geöffnet werden?',
      a: 'Die macOS-Beta ist nicht notarisiert, daher blockiert Gatekeeper den ersten Start. Führen Sie, nachdem Sie NexQ in den Ordner „Programme“ gezogen haben, einmal xattr -cr /Applications/NexQ.app aus und öffnen Sie es dann.',
    },
    {
      q: 'Wie installiere ich die Linux-Beta?',
      a: 'Sie brauchen Ubuntu 24.04 oder neuer, Debian 13 oder neuer, Fedora 40 oder neuer oder ein anderes System mit glibc 2.39 oder neuer. Wählen Sie auf der Release-Seite das AppImage, das .deb oder das .rpm. Machen Sie das AppImage mit chmod +x ausführbar und starten Sie es. Nur das AppImage aktualisiert sich selbst; ein .deb oder .rpm wird aktualisiert, wenn Sie das neuere Paket installieren. NexQ braucht PipeWire für die andere Seite des Anrufs und einen Schlüsselbund wie GNOME Keyring oder KWallet für Ihre API-Schlüssel. Um Text vom Bildschirm zu lesen, braucht es Tesseract, das das .deb und das .rpm empfehlen. Unter GNOME wird ein Anruf in einem Browser-Tab in Firefox bemerkt, in anderen Browsern nur, wenn sie unter XWayland laufen. Nur eine App zu hören, geht unter Linux noch nicht. „Bei Bildschirmfreigabe ausblenden“ funktioniert mit KDE Plasma 6.6 oder neuer (Wayland); geben Sie auf anderen Desktops stattdessen ein einzelnes Fenster frei.',
    },
    {
      q: 'Was passiert mit meinen Meetings, wenn ich auf 3.0 aktualisiere?',
      a: 'NexQ aktualisiert seine Datenbank beim ersten Start und behält 14 Tage lang eine Kopie der alten. Ihre Meetings, Dokumente, Ordner und Werkzeuge landen alle in „Allgemein“, und nichts wird gelöscht. Kann das Upgrade nicht abgeschlossen werden, wird nichts geändert: NexQ arbeitet weiter mit allem in „Allgemein“ und versucht es beim nächsten Start erneut.',
    },
    {
      q: 'Wie funktionieren Updates?',
      a: 'NexQ prüft GitHub Releases im Hintergrund und lädt neue Versionen unauffällig herunter. Ist eine bereit, zeigt der Chip in der Fußzeile, was neu ist, mit einer Schaltfläche „Installieren“, oder sie wird beim nächsten Beenden installiert. NexQ installiert nie während eines Meetings. Unter „Einstellungen, Info“ können Sie automatische Updates ausschalten oder eine Version überspringen.',
    },
  ],
};

// ─── finalCta ───
const finalCta = {
  title: 'Gehen Sie vorbereitet in Ihren nächsten Anruf.',
  lede: 'Kostenlos, Open Source und kein Bot in Ihrem Anruf. Für Windows, Mac und Linux.',
  download: 'NexQ herunterladen',
  /** After the version: v3.9.0 · MIT license. */
  license: 'MIT-Lizenz',
};

// ─── hero ───
// The top of the page: headline, download buttons, and the pinned "sample call" bar.
const hero = {
  /** `<br>` splits the headline in two lines. */
  title: 'Hört beide Seiten.<br>Antwortet aus Ihren Notizen.',
  sub: 'Ein Open-Source-Meeting-Assistent für Ihren Computer. Er transkribiert beide Seiten eines Anrufs live, und eine Taste beantwortet die Frage, die gerade gestellt wurde. Jeder Kunde, jeder Kurs und jedes Projekt bekommt einen Arbeitsbereich für Meetings, Dateien und Notizen. Es kommt kein Bot in Ihren Anruf. Nutzen Sie lokale Modelle, jede API oder Ihren Claude- oder ChatGPT-Tarif.',
  downloadWin: 'Für Windows herunterladen',
  downloadMac: 'Für Mac herunterladen',
  downloadLinux: 'Für Linux herunterladen',
  watchDemo: 'Demo ansehen',
  /** The link goes to the releases page. */
  platforms: 'Windows 10 und 11, macOS auf Apple Silicon (Beta), Linux x86_64 (Beta). <a:releases>Andere Builds</a>',
  proof: {
    ariaLabel: 'Auf einen Blick',
    /** {n} is the number of speech engines, counted from the engine list. */
    engines: '<b>{n}</b> Spracherkennungs-Engines',
    /** {n} is the number of AI providers. */
    providers: '<b>{n}</b> KI-Anbieter',
    bots: '<b>0</b> Bots in Ihrem Anruf',
    license: '<b>MIT</b>-lizenziert',
  },
  /** The bar under the pinned overlay. {version} is the release the waveform stands for. */
  waveLabel: 'Audio des Beispielanrufs, die Wellenform des Releases v{version}. Orange steht für die anderen, Grün für Sie.',
  sampleConversation: 'Beispielgespräch',
  pause: 'Das Beispiel anhalten',
  assist: 'Helfen',
  /** What the page tells you (and screen readers) as the demo moves. {question} and {text} come from the sample. */
  live: {
    wait: 'Hört dem Anruf zu',
    hold: 'Frage erkannt. Klicken Sie auf „Helfen“ oder drücken Sie Space.',
    holdTouch: 'Frage erkannt. Tippen Sie auf „Helfen“.',
    run: 'Antwortet',
    done: 'Probieren Sie eine andere Aktion oder die Tasten 1 bis 5 im Overlay.',
    doneTouch: 'Probieren Sie eine andere Aktion im Overlay.',
    questionDetected: 'Frage erkannt: {question}',
    answerSpoken: 'Antwort ({label}): {text}',
  },
};

// ─── call ───
// "Scroll through one call": the five moments (beats) of the sample call.
// `hint` is the caption under the pinned overlay while the beat is on screen. Facts keep the product names as written.
const call = {
  title: 'Ein Anruf zum Durchscrollen.',
  lede: 'Folgen Sie einem Beispielanruf und sehen Sie, was NexQ in jedem Moment tut.',
  a: {
    hint: 'Jede Seite hat ihre eigene Sprache',
    title: 'Jede Seite in ihrer eigenen Sprache.',
    lede: 'Jede Seite wird für sich transkribiert, sodass Sie Deutsch sprechen können, während die anderen Spanisch sprechen, und beide Sprachen lassen sich im Overlay wechseln.',
    fact1: 'Die Live-Übersetzung erscheint unter jeder Zeile und kommt von DeepL, Google, Microsoft, Ihrer eigenen KI oder offline von OPUS-MT.',
    /** {engines} is a list of speech engines that detect the language: "A, B, C and D". */
    fact2: 'Manche Spracherkennungs-Engines erkennen die Sprache für Sie, zum Beispiel {engines}.',
    also: '<b>Außerdem:</b> Die Echounterdrückung hält die andere Seite aus Ihrem Mikrofon heraus, Sie können Sprecher umbenennen, und die Oberfläche von NexQ gibt es in acht Sprachen.',
  },
  b: {
    hint: 'Aus einer Frage wird eine Karte',
    title: 'Die Frage, erkannt.',
    lede: 'Eine Frage von der anderen Seite wird zu einer Karte, und ein Klick darauf bringt Ihnen eine Antwort.',
    fact1: 'Eine Frage ohne Fragezeichen wird auf Englisch, Deutsch, Spanisch, Französisch, brasilianischem Portugiesisch und Russisch erkannt, jeweils in der Sprache der Seite. Auch Chinesisch und Japanisch werden erkannt.',
    fact2: 'Die Option „Automatische Antwort“ ist standardmäßig aus und setzt die „Fragenerkennung“ voraus.',
    fact3: 'Ist sie eingeschaltet, antwortet NexQ nach 1,5 Sekunden Stille oder sobald Cartesia oder Deepgram Flux erkennen, dass der Sprecher fertig ist.',
  },
  c: {
    hint: 'Eine Taste für jede Aktion',
    title: 'Eine Taste.',
    /** {assist} is the Assist key, {first} and {last} the first and last number key, {actions} the actions they pick ("A, B, C or D"). */
    lede: '<kbd>{assist}</kbd> antwortet, und die Tasten <kbd>{first}</kbd> bis <kbd>{last}</kbd> wählen {actions}, solange das Overlay den Fokus hat.',
    /** {keys} is where the key combination goes. */
    fact1: '{keys} fragt aus jeder App, ohne das Fenster zu wechseln.',
    fact2: 'Mit der Umfangsauswahl legen Sie fest, worauf sich die Antwort stützt: die letzten Minuten, die Zeit seit Ihrer letzten Antwort oder der ganze Anruf.',
    fact3: 'Mit {keys} ziehen Sie einen Bereich des Bildschirms auf und legen ihn in „Fragen“ ab, und Sie können auch Bilder in „Fragen“ einfügen. Beides braucht Ihr Claude-Abonnement. „Bildschirmtext lesen“ macht dasselbe nur mit dem Text und funktioniert mit jeder KI.',
  },
  d: {
    hint: 'Wissen und Werkzeuge, in der Antwort',
    title: 'Was es weiß.',
    lede: 'Eine Antwort kann die Dokumente, Notizen und Ordner des Arbeitsbereichs des Meetings nutzen, und mit Ihrem Claude- oder ChatGPT-Tarif kann sie auch Ihre Werkzeuge aufrufen.',
    /** {version} is the release that brought workspaces. */
    badge: 'Neu in {version} · Auf einen Arbeitsbereich begrenzt',
    fact1: 'Dokumente, die Sie laden, werden lokal mit Vektor- und Stichwortsuche indiziert und funktionieren mit jeder KI. Gemini kann sie auch zwischenspeichern.',
    fact2: 'Ein Notizordner, etwa ein Obsidian-Vault, wird nur gelesen und von NexQ aktuell gehalten. Werkzeuge sind Anbindungen an Ihre Apps (MCP-Server), etwa an einen Kalender, und Werkzeuge, die etwas zu ändern scheinen (hinzufügen, senden, bearbeiten, löschen), starten ausgeschaltet.',
    fact3: 'Die Schaltflächen „Wissen“ und „Werkzeuge“ bestimmen, was eine Antwort nutzen darf, die Sie anfordern. „Wissen“ startet eingeschaltet, „Werkzeuge“ ausgeschaltet. Ein Abruf kann ein paar Sekunden dauern, und automatische Antworten nutzen beides nie.',
  },
  e: {
    hint: 'Aus der Freigabe verborgen, auf Ihrem Bildschirm sichtbar',
    title: 'Weg aus der Freigabe.',
    lede: 'Schalten Sie „Bei Bildschirmfreigabe ausblenden“ ein, und das Overlay bleibt auf Ihrem Bildschirm, taucht aber in nichts auf, was Sie teilen, aufnehmen oder als Screenshot festhalten.',
    /** The switch's label: the app's own setting name. */
    toggle: 'Bei Bildschirmfreigabe ausblenden',
    statusOn: 'An. Das Overlay bleibt auf Ihrem Bildschirm und fehlt in dem, was die anderen sehen.',
    statusOff: 'Aus. Das Overlay ist in der Freigabe zu sehen, die anderen sehen es also auch.',
    noJs: 'Ist „Bei Bildschirmfreigabe ausblenden“ eingeschaltet, erscheint das Overlay auf dem ersten Bildschirm und nicht auf dem zweiten.',
    fact1: '{keys} schaltet es um. NexQ verschwindet unter Windows auch aus der Taskleiste (Alt+Tab findet es weiterhin) und unter macOS aus dem Dock und aus Cmd+Tab.',
    fact2: 'Unter Windows 10 Version 2004 oder neuer funktioniert es mit den üblichen Werkzeugen zur Bildschirmfreigabe. Unter macOS 14 und neuer können manche Rekorder, die auf ScreenCaptureKit aufbauen, es trotzdem aufnehmen. Machen Sie daher zuerst eine Testfreigabe.',
    fact3: 'Es hält Ihren Bildschirm privat. Prüfen Sie daher, ob die Nutzung von NexQ in Ihrem Anruf erlaubt ist.',
  },
};

// ─── overlay ───
// Everything the overlay recreation says: the sample conversation, the answers, and the words of the app's own screens.
// The sample conversation is invented (the page labels it "Sample conversation"): translate it freely, keeping the story
// (Dana leads hiring for design, a design-system trade-off, a slow dashboard, a second round with the CTO).
// The words that mirror the APP (ui, modes, scope, services, phases, aria) must equal that language's app catalog strings in
// src/i18n/locales/<code>/*.json (the overlay's own screens: src/overlay/*.tsx).
const overlay = {
  // ── The sample conversation ──
  /** The overlay's title (the meeting's name). Also the title of the past meeting in "After the call". */
  title: 'Design-Interview mit Dana',
  convo: {
    /** The opening (00:00 to 00:38). The last line is the question the overlay catches. */
    hero1: 'Danke, dass Sie dabei sind. Ich bin Dana und leite die Einstellung im Design-Team.',
    hero2: 'Schön, Sie kennenzulernen, Dana. Ich freue mich, hier zu sein.',
    heroQuestion: 'Was war der schwierigste Kompromiss bei Ihrem letzten Projekt?',
    /** Beat a (02:10): the other side speaks Spanish (keep these two lines Spanish, they are the sample's foreign language), you speak your language. tr1/tr2 are the live translations shown under them, in your language. */
    a1: 'Perfecto. ¿Sigo en español? Me siento más cómoda.',
    a1Tr: 'Perfekt. Soll ich auf Spanisch weitermachen? Dann fühle ich mich wohler.',
    a2: 'Natürlich. Ich bleibe auf meiner Seite bei Deutsch.',
    a3: 'Cuéntame cómo trabajas con ingeniería.',
    a3Tr: 'Erzählen Sie mir, wie Sie mit der Entwicklung zusammenarbeiten.',
    /** Beat b and c (04:40, 05:35). */
    b1: 'Gut. Performance ist bei unserem Produkt sehr wichtig.',
    b2: 'Ich sehe Geschwindigkeit auch als Designaufgabe.',
    bQuestion: 'Wie würden Sie ein langsames Dashboard mit fünfzig Diagrammen schnell wirken lassen?',
    cReply: 'Zuerst etwas Nützliches zeigen. Die Zusammenfassung sofort laden, dann die Diagramme nachliefern, sobald sie da sind.',
    /** Beat d and e (08:10, 09:05). */
    d1: 'Ihr Portfolio hat uns gefallen.',
    d2: 'Danke, ich habe gern darüber gesprochen.',
    dQuestion: 'Können Sie nächste Woche eine zweite Runde mit unserem CTO machen?',
    eReply: 'Ja. Dienstag nach 14 Uhr oder Donnerstagvormittag passt beides.',
  },
  /** Answers. `**bold**` becomes a bold word. */
  answers: {
    Assist: 'Wählen Sie eine Entscheidung und sagen Sie, warum. **Wir haben das Designsystem vor dem Redesign ausgeliefert.** Es kostete zwei Wochen, danach brauchte jeder Bildschirm Tage statt Wochen. Schließen Sie damit, was Sie ändern würden.',
    WhatToSay: 'Sagen Sie es in zwei Sätzen. **„Wir haben zuerst das Designsystem ausgeliefert. Es hat uns zwei Wochen gekostet und Monate gespart.“**',
    Shorten: '**Zwei Wochen langsamer, Monate schneller.** Wir haben zuerst das System gebaut.',
    FollowUp: 'Fragen Sie Dana: **„Wie wägt das Team heute Geschwindigkeit gegen Konsistenz ab?“**',
    Recap: '**Bisher:** Dana leitet die Einstellung im Design. Sie haben sich vorgestellt. Sie hat nach Ihrem schwierigsten Kompromiss gefragt.',
    /** Beat c: a finished answer, mode Short. */
    shortDone: '**Zuerst etwas Nützliches zeigen.** Die Zusammenfassung sofort laden, dann die Diagramme nachliefern, sobald sie da sind.',
    /** Beat d: an answer that used notes and a tool. */
    notesDone: '**Ja.** Dienstag nach 14 Uhr oder Donnerstagvormittag passt beides. In Danas Notizen steht, dass Sie nach der Roadmap des Teams fragen wollten. Heben Sie sich das für die zweite Runde auf.',
  },
  /** What the answer did with the sources (src-tauri/src/sources/activity.rs L85-111). */
  activity: {
    searching: "Notizen nach 'Dana' durchsuchen",
    reading: 'Dana.md lesen',
    calendar: 'Kalender: free_slots',
  },
  /** The source chips under that answer. */
  chips: { notes: 'Dana.md', tool: 'Kalender: free_slots' },

  // ── The app's words (match the app catalog) ──
  /** The action buttons: `label` is what the button shows, `name` the full action for screen readers. */
  modes: {
    Assist: { name: 'Helfen', label: 'Helfen' },
    WhatToSay: { name: 'Sagen', label: 'Sagen' },
    Shorten: { name: 'Kürzen', label: 'Kürzen' },
    FollowUp: { name: 'Nachfragen', label: 'Nachfragen' },
    Recap: { name: 'Rückblick', label: 'Rückblick' },
    AskQuestion: { name: 'Fragen', label: 'Fragen' },
  },
  ui: {
    badge: 'ONLINE',
    /** The scenario chip (src/lib/scenarios.ts). */
    scenario: 'Interview',
    rec: 'REC',
    translate: 'Übersetzen',
    end: 'Beenden',
    transcript: 'Transkript',
    you: 'Ich',
    them: 'Andere',
    /** Read aloud before a line's live translation. */
    translation: 'Übersetzung:',
    assist: 'Helfen',
    /** Read aloud after "Assist" on the question card. */
    assistThisQuestion: 'bei dieser Frage',
    answered: 'Beantwortet',
    knowledge: 'Wissen',
    tools: 'Werkzeuge',
    idleQuestion: 'Achtet auf Fragen der anderen Seite',
    /** The Ask box (AskImages.tsx: the Claude subscription can take a pasted screenshot). */
    askPlaceholder: 'Fragen oder Screenshot einfügen',
    askLabel: 'Eine Frage stellen (Beispiel, wird nicht gesendet)',
    /** The empty answer panel: "Press [Space] for AI assistance". On a touch screen it becomes a tap hint. */
    emptyPre: 'Drücken Sie',
    emptyKey: 'Space',
    emptyPost: 'für KI-Hilfe',
    emptyTap: 'Tippen Sie auf Helfen für KI-Hilfe',
    /** The transcript scope chip, and the picker's rows. */
    scopeDefault: 'Standard der Aktion',
    scopeChosen: 'Letzte 5 min',
    scopeHeading: 'Die nächsten Antworten ausrichten auf',
    scopeOptions: {
      actionDefault: { label: 'Standard der Aktion', note: 'Claude entscheidet anhand des ganzen Meetings' },
      sinceAnswer: { label: 'Seit der letzten Antwort', note: 'Neu Gesagtes seit der letzten Antwort' },
      last5: { label: 'Letzte 5 min' },
      whole: { label: 'Ganzes Meeting', note: 'Alles, was bisher gesagt wurde' },
    },
    /** The language chip while the speech engine restarts (SideLanguagePicker.tsx). */
    restarting: 'Neustart…',
  },
  /** Language chips in the footer bar: the language codes of the sample call (you, and the other side in beat a). */
  langs: { you: 'DE', them: 'ES' },
  /** The footer bar: the AI service and the speech engine of each side. */
  services: { you: 'ICH', them: 'ANDERE' },
  /** The line under the progress row: model and provider, then what was sent. */
  sent: { fast: 'Haiku · Claude', deep: 'Sonnet · Claude', lines: '3 neue Transkriptzeilen gesendet' },
  /** The answer's progress text. */
  phases: {
    sending: 'Wird gesendet…',
    waiting: 'Warten auf die ersten Wörter…',
    thinking: 'Denkt nach…',
    writing: 'Schreibt…',
  },
  /** "1.4 s": the app's duration format. {n} is the number of seconds. */
  seconds: '{n} s',
  /** "1.4 s · first words 0.7 s" (AIResponsePanel.tsx). */
  timing: '{total} · erste Wörter {first}',

  // ── Accessible names ──
  aria: {
    group: 'Beispielgespräch, ein nachgebautes NexQ-Overlay',
    transcript: 'Transkript',
    questions: 'Erkannte Fragen',
    answer: 'KI-Antwort',
    sourcesNext: 'Persönliche Quellen für Ihre nächste Antwort',
    sourcesThis: 'Persönliche Quellen für diese Antwort',
    services: 'Dienste',
    /** Read as the overlay's description while the first moment is on. */
    keys: 'Space antwortet, die Tasten 1 bis 5 wählen die anderen Aktionen.',
    stillQuestion: 'Eine erkannte Frage',
    stillActions: 'Aktionen und Transkriptumfang',
    stillAnswer: 'Eine Antwort, die Notizen und ein Werkzeug genutzt hat',
    activity: 'Was die Antwort mit Ihren Quellen gemacht hat',
    sourcesUsed: 'Genutzte Quellen',
    /** A mode button when its label and name are the same: "Assist, key Space". */
    modeKey: '{name}, Taste {key}',
    /** ... and when they differ: "Say, What to say, key 1". */
    modeKeyLong: '{label}, {name}, Taste {key}',
  },

  // ── The "Hide from screen share" demo ──
  slide: {
    title: 'Fallstudie zum Designsystem',
    item1: '140 Bildschirme geprüft',
    item2: 'Tokens vor Seiten',
    item3: 'In sechs Wochen ausgeliefert',
  },
  panes: { yours: 'Ihr Bildschirm', theirs: 'Was die anderen sehen' },
};

// ─── after ───
// "Everything is still there afterwards": the past-meeting view. The app words (tab names, Summary, Actions, AI Log, "Ask about this
// meeting…") must equal that language's app catalog strings. The meeting is the same made-up interview as the demo above.
const after = {
  /** {duration} is the length of the meeting ("47:12"). */
  eyebrow: 'nach {duration}',
  title: 'Danach ist alles noch da.',
  lede1: 'Das Interview mit Dana endet bei {duration}, und die Arbeit ist nicht vorbei. NexQ behält die Aufnahme, mit einem Transkript, das ihr folgt, und die Notizen, die Sie sonst von Hand schreiben würden.',
  /** Two links: workspace chat and memory (the guides). */
  lede2: 'Seit 3.0 hat das Meeting auch eine Registerkarte „Notizen“ für die Live-Notizen, die Sie gemacht haben, und sein Arbeitsbereich erinnert sich daran. Fragen Sie über alle Meetings des Arbeitsbereichs hinweg mit dem <a:chat>Chat im Arbeitsbereich</a>, und bauen Sie ein <a:memory>Gedächtnis</a> auf, das zu dem Moment zurückverlinkt, aus dem es stammt.',
  lede3: 'NexQ benennt das Meeting auch nach dem, was gesagt wurde, und Sie können es umbenennen. Ein Titel, den Sie eingeben, wird nie geändert. Wenn das Meeting endet, kann es eine Kopie in einem Ordner Ihrer Wahl speichern, als Markdown, SRT, WebVTT oder JSON.',
  lede4: 'Auch eine Aufnahme von Ihrem Telefon oder aus einer anderen App kann zu einem Meeting werden: Ziehen Sie die Datei auf NexQ, und sie bekommt ein Transkript, eine Zusammenfassung und Suche. Transkribieren Sie ein Meeting mit einer anderen Engine erneut, und jede Version bleibt erhalten, sodass Sie zwei Wort für Wort vergleichen können. Bearbeiten Sie eine Zeile, und das Original bleibt daneben, mit einer Markierung an der Zeile und einer Schaltfläche, um es zurückzusetzen. Die Ansicht „Statistiken“ zählt auf Ihrem Computer zusammen, wie viele Stunden Sie aufgenommen haben, wer geredet hat, wie schnell jede Seite spricht und wie viele Aufgaben erledigt wurden.',
  lede5: 'Ist ein KI-Modell eingerichtet, beginnt NexQ 30 Sekunden nach dem Ende eines Meetings mit der Zusammenfassung, sodass noch Zeit bleibt, das Meeting zuerst von der KI fernzuhalten. Sehr kurze Meetings und Meetings, die von der KI ferngehalten werden, bekommen keine Zusammenfassung, und Sie können die automatische Zusammenfassung ausschalten. Ist „Sprecher unterscheiden“ eingeschaltet, erscheint jede Stimme auf der anderen Seite als eigener Sprecher auf der Registerkarte „Sprecher“.',
  lede6: 'Auch ein Meeting, das Sie schon haben, kann seine Sprecher bekommen. Ist „Von mir benannte Personen erkennen“ eingeschaltet, klicken Sie auf der Registerkarte „Sprecher“ des Meetings auf „Personen erkennen“: NexQ hört die gespeicherte Aufnahme auf Ihrem Computer ab, unterscheidet die Stimmen und speichert das Ergebnis als neue Version, sodass das erste Transkript erhalten bleibt. Dann zeigt es Ihnen, wen es für wen hält, und speichert nichts, bis Sie auf „Namen speichern“ klicken. Die Sprecher starten nach einem Import auch von selbst, wenn „Sprecher unterscheiden“ eingeschaltet ist, das Stimmmodell heruntergeladen wurde und das Transkript keine Sprecher hat. NexQ kann außerdem einen Sprecher benennen, den es schon gehört hat, oder einen Namen vorschlagen, etwa „John?“, den Sie bestätigen. Gedächtnisvorschläge lassen sich im Rechtsklickmenü der Meeting-Liste starten, und wenn ein automatischer Lauf nichts hinzufügt, sagt der Bereich „Gedächtnis“, warum.',

  /** The window. */
  windowLabel: 'Beispiel eines vergangenen Meetings, Design-Interview mit Dana, 47 Minuten 12 Sekunden. Dasselbe erfundene Interview wie in der Demo oben.',
  /** "2h ago" as the app writes it, then {duration} (the length) and {n} (the number of transcript segments). */
  meta: 'vor 2 Std. · {duration} · {n} Segmente',
  tabsLabel: 'Ansichten des Meetings',
  tabs: {
    transcript: 'Transkript',
    summary: 'Zusammenfassung',
    ask: 'Fragen',
    ai: 'KI-Protokoll',
    actions: 'Aufgaben',
    bookmarks: 'Lesezeichen',
  },
  transcriptLabel: 'Transkriptzeilen. Mit den Pfeiltasten nach oben und unten wechseln Sie zwischen ihnen.',
  /** The accessible name of a transcript line: "8:30 Dana: text". */
  lineLabel: '{time} {who}: {text}',
  who: { you: 'Ich', dana: 'Dana' },
  /** Transcript lines that are not on screen in the demo above (the first is You at 0:49, then the end of the call). */
  lines: {
    design: 'Wir haben das Designsystem vor dem Redesign ausgeliefert. Es hat vorab zwei Wochen gekostet, und danach brauchte jeder Bildschirm Tage.',
    wrapUp: 'Das war es von mir. Noch Fragen, bevor wir zum Schluss kommen?',
    roadmap: 'Ja, zur Roadmap des Teams. Können wir sie in der zweiten Runde besprechen?',
    invite: 'Natürlich. Die Einladung für die CTO-Runde schicke ich morgen.',
  },
  topics: {
    intro: 'Einstieg und Kompromisse',
    engineering: 'Zusammenarbeit mit der Entwicklung',
    dashboard: 'Geschwindigkeit des Dashboards',
    secondRound: 'Zweite Runde',
  },
  bookmarks: {
    tradeoff: 'Schwierigster Kompromiss: zuerst das Designsystem',
    dashboard: 'Ein langsames Dashboard mit fünfzig Diagrammen',
    secondRound: 'Zweite Runde mit dem CTO nächste Woche',
  },
  actions: {
    offer: 'Dana Dienstag nach 14 Uhr oder Donnerstagvormittag anbieten',
    roadmap: 'In der zweiten Runde nach der Roadmap des Teams fragen',
    invite: 'Die Einladung für die CTO-Runde schicken',
    /** Read aloud after a ticked action. */
    done: '(erledigt)',
    /** The button that jumps to a moment: "Jump to 8:13". */
    jump: 'Zu {time} springen',
  },
  summary: {
    p1: 'Design-Interview mit Dana, die die Einstellung im Design-Team leitet. Sie haben den schwierigsten Kompromiss Ihres letzten Projekts besprochen, wie Sie mit der Entwicklung zusammenarbeiten und wie ein langsames Dashboard schnell wirken kann. Dana hat für nächste Woche um eine zweite Runde mit dem CTO gebeten.',
    keyPoints: 'Kernpunkte',
    k1: 'Schwierigster Kompromiss: Das Designsystem kam vor dem Redesign. Zwei Wochen langsamer, dann Tage pro Bildschirm.',
    k2: 'Sie arbeiten vom ersten Tag an mit den Entwicklern zusammen.',
    k3: 'Ein langsames Dashboard: zuerst etwas Nützliches zeigen, dann die Diagramme nachliefern.',
    k4: 'Zweite Runde mit dem CTO nächste Woche: Dienstag nach 14 Uhr oder Donnerstagvormittag.',
    k5: 'Ihre Fragen zur Roadmap warten auf diese Runde.',
  },
  ask: {
    question: 'Was hat Dana zur zweiten Runde gesagt?',
    answer: 'Sie hat gefragt, ob Sie nächste Woche eine zweite Runde mit dem CTO machen können.',
    a1: 'Sie haben Dienstag nach 14 Uhr oder Donnerstagvormittag angeboten.',
    a2: 'Sie schickt die Einladung für die CTO-Runde morgen.',
    a3: 'Sie haben darum gebeten, die Roadmap des Teams in dieser Runde zu besprechen.',
    placeholder: 'Zu diesem Meeting fragen…',
  },
  log: {
    summaryLabel: 'Zusammenfassung',
    summaryTitle: 'Meeting-Zusammenfassung',
    actionsLabel: 'Aufgaben',
    actionsTitle: 'Aufgaben',
    askGroup: 'Dieses Meeting fragen',
    askLabel: 'Meeting fragen',
    askTitle: 'Was hat Dana zur zweiten Runde gesagt?',
  },
  /** The player bar. */
  play: 'Wiedergeben',
  pause: 'Anhalten',
  position: 'Wiedergabeposition',
  /** The slider's value: "8:30 of 47:12". */
  positionValue: '{now} von {total}',
  caption: 'Dasselbe erfundene Interview wie in der Demo oben. Hier gibt es keinen Ton: Der Abspielkopf läuft schnell, damit Sie sehen, wie das Transkript ihm folgt. Grüne Linien markieren Themenwechsel, bernsteinfarbene Punkte markieren Lesezeichen.',
  /** The list beside the window: each item opens the tab it is about. */
  features: {
    transcript: { title: 'Eine Aufnahme, die dem Transkript folgt', text: 'Klicken Sie auf eine Zeile, um zu diesem Moment zu springen. Ziehen Sie die Wellenform, und das Transkript scrollt mit. Neue Aufnahmen halten „Ich“ und „Andere“ auf getrennten Spuren und spielen sie als eine Mischung ab.' },
    summary: { title: 'Zusammenfassung', text: 'Wird kurz nach dem Ende des Meetings für Sie geschrieben, sobald ein KI-Anbieter eingerichtet ist. Sie können auch selbst eine erzeugen.' },
    actions: { title: 'Aufgaben', text: 'Aus dem Gespräch gezogen, mit Angabe, wer sie übernimmt. Haken Sie sie ab.' },
    bookmarks: { title: 'Lesezeichen und Themenabschnitte', text: 'Markieren Sie einen Moment selbst oder lassen Sie die KI welche vorschlagen. Die grünen Linien auf der Wellenform zeigen, wo das Thema wechselte.' },
    ask: { title: 'Ein vergangenes Meeting fragen', text: 'Chatten Sie mit dem Meeting. Fragen und Antworten werden mit ihm gespeichert.' },
    ai: { title: 'KI-Aufrufprotokoll', text: 'Jeder Prompt und die Antwort darauf, mit Zeit, Tokens und dem Modell dahinter. Auch Zusammenfassungen und Aufgaben werden protokolliert, nicht nur die Antworten, um die Sie gebeten haben.' },
  },
};

// ─── hotkeys ───
// What each shortcut does, by the ids in data/site.ts HOTKEYS. The keys themselves are not translated.
// Verified against docs/user-guide/keyboard-shortcuts.md. The action names match the overlay buttons (overlay.modes).
const hotkeys = {
  /** Between the two keys of a pair: "Ctrl or ⌘" (Windows or Mac). */
  or: 'oder',
  meeting: { action: 'Meeting starten / beenden' },
  overlay: { action: 'Zwischen Overlay und Dashboard wechseln' },
  assistAny: { action: 'Aus jeder App helfen', note: 'Antwortet, ohne zu NexQ zu wechseln.' },
  hide: { action: 'Bei Bildschirmfreigabe ausblenden' },
  capture: { action: 'Bildschirm in Fragen aufnehmen', note: 'Nur Claude-Abonnement.' },
  assist: { action: 'Helfen' },
  whatToSay: { action: 'Sagen' },
  shorten: { action: 'Kürzen' },
  followUp: { action: 'Nachfragen' },
  recap: { action: 'Rückblick' },
  ask: { action: 'Fragen' },
};

// ─── workspaces ───
// Components/Workspaces.astro. Facts and sources: see the comment at the top of that component.
// Markup: <strong>, and links as <a:name> (the URL comes from the component).
const workspaces = {
  eyebrow: 'vor 00:00',
  title: 'Ein Arbeitsbereich für jeden Kunden.',
  lede: 'Halten Sie die Meetings, Dateien und Notizen eines Kunden, Kurses oder Projekts zusammen und getrennt von allem anderen. NexQ öffnet jetzt mit Ihren Arbeitsbereichen, und ein Anruf startet im gewählten Arbeitsbereich oder in Ihrem Standard-Arbeitsbereich.',
  frame: {
    alt: 'Ein NexQ-Arbeitsbereich namens Acme renewal. Links die Liste der Arbeitsbereiche und seine 22 Meetings. In der Mitte ein Chat mit einer Antwort und Quellen. Rechts die Bibliothek, Anweisungen, Gesprächspunkte und das Gedächtnis.',
    caption: 'Ein Arbeitsbereich in NexQ 3.0, mit erfundenen Demodaten.',
  },
  lead: {
    facts: [
      'Jeder Arbeitsbereich hat seine eigenen <strong>Meetings, Chats, Bibliothek, Anweisungen, Gesprächspunkte, sein Gedächtnis und sein Vokabular</strong>. Jeder Arbeitsbereich bekommt sein eigenes Wellenzeichen, und jedes Meeting ist ein Balken: Höher heißt länger.',
      'Ein Meeting oder ein Chat liest nur den eigenen Arbeitsbereich. Es liest auch „Allgemein“ oder einen anderen Arbeitsbereich nur, wenn Sie das wählen. <strong>Getrennt halten</strong> schottet einen Arbeitsbereich in beide Richtungen ab.',
      'Aktualisieren Sie von 2.x? Ihre Meetings und Dateien landen in „Allgemein“, und NexQ behält 14 Tage lang eine Kopie Ihrer alten Datenbank.',
    ],
    link: 'So funktionieren Arbeitsbereiche',
  },
  chat: {
    title: 'Den ganzen Arbeitsbereich fragen.',
    intro: 'Fragen Sie über die Meetings, Dokumente und Ordner eines Arbeitsbereichs hinweg. Jede Antwort nennt ihre Quellen, und ein Klick öffnet das Meeting an der Stelle, aus der sie stammt.',
    facts: [
      'Die Kontextansicht zeigt, was die nächste Antwort sehen wird, schon bevor Sie fragen, und was sie nur durchsucht hat.',
      'Ein Modell, das Werkzeuge aufrufen kann, sucht selbst weiter, mit schreibgeschützten Werkzeugen, und jeder Schritt wird gezeigt. Ein Claude- oder ChatGPT-Tarif liest Ihre Meetings und Ordner selbst. Andere Modelle bekommen zuerst zusätzliche Suchbegriffe.',
      'Die Stufen „Schlank“, „Ausgewogen“ und „Gründlich“ legen fest, wie viel Material einfließt. Der Platz richtet sich nach dem Fenster des Modells und beansprucht nie mehr als 60 Prozent davon.',
      'Ein Werkzeug, das etwas ändern könnte, fragt zuerst: <strong>Einmal zulassen</strong> oder <strong>Ablehnen</strong>. Ein „Immer zulassen“ gibt es nicht.',
    ],
    link: 'Chat im Arbeitsbereich und die Kontextansicht',
    alt: 'Chat im Arbeitsbereich mit geöffneter Kontextansicht: ein Balken für jeden Eintrag, den die nächste Antwort sehen wird, gruppiert als Anweisungen und Gedächtnis, Meetings, Dokumente, Ordner und Konversation.',
  },
  talking: {
    title: 'Notizen, die Ihrer Stimme folgen.',
    intro: 'Schreiben Sie Gesprächspunkte einmal und lesen Sie sie dann im Meeting-Fenster. Wählen Sie <strong>Manuell</strong>, <strong>Auto</strong> oder <strong>Meine Stimme</strong>; Letzteres scrollt dorthin, wo Sie beim Sprechen gerade sind.',
    facts: [
      'Es hört nur Ihrer Seite zu, auf Ihrem PC, und braucht dafür keine KI-Anfrage.',
      'Zeilen, die Sie gesagt haben, werden abgehakt. <strong>Gehe zu</strong> schlägt den Punkt vor, an dem Sie vermutlich gerade sind, und Sie klicken darauf.',
      'Es ist nur so gut wie das Transkript Ihrer Spracherkennung. Es vergleicht Wörter, nicht Bedeutung. Halten Sie daher den Modus „Manuell“ einen Klick entfernt bereit.',
    ],
    link: 'Gesprächspunkte und Meine Stimme',
    alt: 'Das Meeting-Fenster im Layout „Präsentation“. Gesprächspunkte im Modus „Meine Stimme“ werden abgehakt, sobald sie gesagt werden, neben dem Assistenten mit seinen Schaltflächen „Wissen“ und „Werkzeuge“.',
  },
  notes: {
    title: 'Notizen und ein Briefing, während Sie sprechen.',
    intro: '<strong>Live-Notizen</strong> führen eine übersichtliche Seite mit Themen, Entscheidungen, Aufgaben und Fragen. Das <strong>Briefing</strong> ist ein kurzes Blatt mit dem, was der Arbeitsbereich zum aktuellen Thema schon weiß, mit einer Quelle für jeden Fakt.',
    facts: [
      'Beide sind aus, bis Sie sie einschalten, und jedes läuft auf einem eigenen Modell, mit einem Limit pro Meeting.',
      'Das Briefing fließt in Ihre Live-Antworten ein, solange es aktuell ist. „Rückblick“ und „Nachfragen“ enthalten außerdem eine kurze Gliederung der Notizen.',
      'Sie können jede Notizzeile bearbeiten. NexQ überschreibt nie eine Zeile, die Sie bearbeitet oder angeheftet haben.',
    ],
    link: 'Live-Notizen und das Briefing',
    altNotes: 'Das Meeting-Fenster im Layout „Notizen“: das Transkript über dem Assistenten und rechts Live-Notizen mit Themen, einer Entscheidung, einer Aufgabe und einer Frage.',
    altBrief: 'Der Bereich „Briefing“: das gerade besprochene Thema und drei Fakten aus dem Arbeitsbereich, jeweils mit einem Chip für das Dokument oder Meeting, aus dem sie stammen.',
  },
  memory: {
    title: 'Gedächtnis und eine Bibliothek, die der Anruf nutzen kann.',
    intro: 'Das <strong>Gedächtnis</strong> enthält Personen, Entscheidungen, offene Punkte, Fakten und Vorlieben. NexQ kann sie nach einem Meeting vorschlagen, jeweils mit einem Link zu dem Moment, aus dem sie stammen, und nichts wird behalten, bis Sie es speichern.',
    facts: [
      'Die <strong>Bibliothek</strong> enthält Dokumente, Notizen, Ordner und Werkzeuge. Ein Ordner wird gelesen und von selbst aktuell gehalten.',
      'In einem Meeting bestimmen die Schaltflächen <strong>Wissen</strong> und <strong>Werkzeuge</strong>, was eine Antwort vom Arbeitsbereich nutzen darf. „Wissen“ startet eingeschaltet, „Werkzeuge“ ausgeschaltet, und eine ausgeschaltete Schaltfläche hält alles ihrer Art heraus.',
      'Suche und Indizierung laufen auf Ihrem PC. Nur, was eine Antwort nutzt, geht an das Modell, das Sie gewählt haben.',
    ],
    linkMemory: 'Gedächtnis',
    linkLibrary: 'Die Bibliothek, Wissen und Werkzeuge',
    altLibrary: 'Die Bibliothek eines Arbeitsbereichs: ein angehefteter Vertrag, eine Notiz, ein Fragebogen, ein Notizordner mit 540 indizierten Dateien und ein verbundenes Werkzeug.',
    altMemory: 'Der Bereich „Gedächtnis“ eines Arbeitsbereichs: eine Person, eine Entscheidung, ein offener Punkt, ein Fakt und eine Vorliebe, mit eingeschalteter Option „Nach Meetings vorschlagen“.',
  },
  more: 'Mehr im Benutzerhandbuch: <a:layout>das Meeting-Fenster anordnen</a> und <a:workspaces>alles, was ein Arbeitsbereich kann</a>.',
};

// ─── madeFor ───
// Components/MadeFor.astro. Facts and sources: see the comment at the top of that component.
// Markup: <kbd> (rendered with the .kbd style), and links as <a:name> (the URL comes from the component).
const madeFor = {
  title: 'Gemacht für die Anrufe, die Sie haben.',
  lede: 'Wählen Sie vor dem Anruf ein Szenario. Es prägt die Live-Antworten der KI und die Zusammenfassung, die nach dem Meeting geschrieben wird.',
  // The scenario names, by id (ids live in data/site.ts SCENARIOS). Names and purpose: src/lib/scenarios.ts.
  scenarios: {
    interview: 'Interview',
    meeting: 'Team-Meeting',
    lecture: 'Vorlesung',
    webinar: 'Webinar',
    custom: 'Ihr eigenes',
  },
  // One line per scenario: what NexQ does there.
  details: {
    interview: 'Hilft Ihnen, jede Frage zu beantworten, mit dem Lebenslauf und den Notizen, die Sie geladen haben, und hält die Nachfragen fest. Die Zusammenfassung listet jede Frage mit ihrer Antwort.',
    meeting: 'Verfolgt Entscheidungen, Aufgaben und offene Fragen und wer was gesagt hat, damit Sie das Meeting mit der Liste in der Hand verlassen.',
    lecture: 'Zieht Kernbegriffe, Definitionen, Beispiele und die gestellten Fragen heraus und schreibt Lernnotizen zum späteren Wiederholen.',
    webinar: 'Hält die Hauptpunkte der Präsentation und die Fragen des Publikums fest, während Sie zusehen, und endet mit den wichtigsten Erkenntnissen.',
    custom: 'Schreiben Sie eigene Anweisungen für die Live-Antworten der KI und für die Zusammenfassung und wählen Sie das Szenario dann für jedes Meeting. Neu in 2.32.',
  },
  readGuide: 'Den Leitfaden lesen',
  /** Read by screen readers after "Read the guide": "Read the guide for Interview". */
  readGuideFor: 'für {name}',
  detect: {
    label: 'Anruferkennung',
    title: 'Zoom, Teams, Meet, Webex und mehr bieten an, NexQ zu starten',
    p1: 'Beginnt eine Anruf-App, Ihr Mikrofon zu nutzen, fragt ein kleiner Hinweis, ob Sie anfangen wollen. <kbd>Enter</kbd> startet, <kbd>Esc</kbd> schließt. Für jede App können Sie NexQ stattdessen ohne Nachfrage starten lassen oder nie fragen. Ein Chip „Meeting gestartet“ bietet in der ersten Minute die Option „Rückgängig“, und wenn der Anruf endet, endet auch das Meeting, nach einem Countdown von 30 Sekunden, den Sie abbrechen können.',
    p2: 'NexQ prüft standardmäßig alle 3 Sekunden und hört nie auf Audio, bevor ein Meeting startet: Es liest nur, welche App das Mikrofon geöffnet hat, und die Titel der Fenster dieser App. GoTo, RingCentral, Whereby und Jitsi werden ebenfalls erkannt. Slack Huddles, Discord, WhatsApp, Gather und Element lassen sich einschalten. Das funktioniert unter Windows, unter macOS 14 oder neuer und unter Linux, wo es von Ihrem Desktop abhängt, was in einem Browser bemerkt werden kann.',
    p3: 'Fügen Sie einen Kalenderlink von Google Calendar oder Outlook hinzu, und ein Meeting, das Sie in der Nähe eines Termins starten, übernimmt dessen Titel. Der Startbildschirm zeigt Ihr nächstes Meeting mit einer Schaltfläche „Teilnehmen“. NexQ liest den Kalender nur, und Sie melden sich nirgends an.',
    linkDetection: 'So funktioniert die Anruferkennung',
    linkCalendar: 'Ihren Kalender hinzufügen',
  },
};

// ─── compare ───
// Components/Compare.astro. src: README.md "How NexQ compares". Competitor cells: each vendor's own pages, read on 24 Nov 2026.
// Vendor names (Otter.ai, Granola, Krisp) and the NexQ counts are facts and are passed in as {a} {b} {c} {nexq} {stt} {llm}.
const compare = {
  title: 'Ihre Anrufe sollten kein Abo sein.',
  lede: '{a}, {b} und {c} bringen jeweils ihre eigene Engine mit. Bei NexQ wählen Sie Ihre Spracherkennungs- und KI-Anbieter selbst und können alles auf Ihrem eigenen Computer ausführen.',
  regionLabel: 'Vergleich von {nexq} mit {a}, {b} und {c}',
  caption: 'Geprüft im Nov. 2026',
  featureHeader: 'Funktion',
  yes: 'Ja',
  no: 'Nein',
  note: 'Die Angaben zu den Mitbewerbern stammen vom 24. November 2026 von den eigenen Seiten der jeweiligen Anbieter und ändern sich mit der Zeit, prüfen Sie sie also auf der Seite des jeweiligen Anbieters. „Vollständig lokale Option“ bedeutet bei NexQ, eine Spracherkennung auf dem Gerät und ein lokales Modell zu wählen.',
  // Row labels, in table order.
  rows: {
    price: 'Preis',
    openSource: 'Open Source',
    noBot: 'Funktioniert ohne Meeting-Bot',
    local: 'Vollständig lokale Option',
    providers: 'Spracherkennungs-Engines / KI-Anbieter',
    localLlm: 'Lokales LLM',
    documents: 'Eigene Dokumente als Kontext',
  },
  // Cells that are words, not Yes/No. Which cell of which row uses which is set in the component.
  cells: {
    free: 'Kostenlos',
    freePlan: 'Kostenloser Tarif, dann kostenpflichtig',
    freeTrial: 'Kostenlose Testphase, dann kostenpflichtig',
    desktopApp: 'Desktop-App',
    paidPlan: 'Kostenpflichtiger Tarif',
    fixed: 'Fest vorgegeben',
    aiFromList: 'KI aus einer Liste',
    connectors: 'Anbindungen',
    inChat: 'Im Chat',
  },
};

// ─── demo ───
// Components/Demo.astro and scripts/demo-video.ts (the script reads the labels from data attributes).
const demo = {
  title: 'Die echte App in einem Anruf sehen.',
  // {version} is the app version the video was recorded on.
  lede: 'Das ist der integrierte Demomodus von NexQ in v{version}, der ein vorgegebenes Interview abspielt. Die Antwort ist verlangsamt, damit Sie sie lesen können, und die Aufnahme hat keinen Ton.',
  /** The play button. */
  play: 'Das Demovideo abspielen (ohne Ton)',
  /** The player once it is playing. */
  videoLabel: 'NexQ-Demomodus, ein vorgegebenes Gespräch. Kein Ton.',
};

// ─── ai ───
// "Your AI, your call" (#ai). Facts the section also shows (provider names, model names Haiku and Sonnet, counts) come from data/site.ts
// and the component. Where a source note exists it is in the header comment of components/YourAI.astro.
const ai = {
  title: 'Ihre KI, Ihre Entscheidung.',
  lede: 'NexQ wählt weder eine Spracherkennung noch ein Modell für Sie aus, und es steht nie zwischen Ihnen und Ihrem Anbieter. Sie entscheiden, wohin Ihre Worte gehen.',
  counts: {
    stt: '{n} Spracherkennungs-Engines',
    llm: '{n} KI-Anbieter',
    translation: '{n} Übersetzungsanbieter',
  },

  /** The dial that switches between the three panels. */
  dialLabel: 'Wohin Ihre Worte gehen',
  /** Heading of one panel. {position} is that position's `labelInline`. */
  panelTitle: 'Wohin Ihre Worte gehen: {position}',
  /** aria-label of the data path figure. {position} is `labelInline`, {verdict} the position's verdict. */
  flowLabel: 'Datenweg, {position}: {verdict}',
  /** "7 of 13" next to a list title: how many of the engines or providers belong in this position. */
  rowCount: '{n} von {total}',

  positions: {
    local: {
      label: 'Alles auf diesem Computer',
      /** The label inside a sentence (lowercase in English). */
      labelInline: 'alles auf diesem Computer',
      tag: 'Bleibt hier',
      verdict: 'Ihr Audio und Ihre Worte bleiben auf diesem Computer.',
      detail:
        'Laden Sie die Modelle einmal herunter, und alles funktioniert offline. Die Modellliste zeigt Lizenz, Sprachen und veröffentlichte Genauigkeit jedes Modells und kann die Geschwindigkeit eines Modells auf Ihrem PC messen.',
      speechNode: { title: 'Spracherkennung', sub: 'auf diesem Computer' },
      aiNode: { title: 'KI-Modell', sub: 'auf diesem Computer' },
    },
    keys: {
      label: 'Ihre Cloud-Schlüssel',
      labelInline: 'Ihre Cloud-Schlüssel',
      tag: 'Sie bringen die Schlüssel mit',
      verdict: 'Jeder Anbieter erhält nur, was Sie ihm senden, und berechnet Ihnen die Kosten direkt.',
      detail:
        'Audio geht an Ihren Spracherkennungsanbieter, Transkripttext an Ihren KI-Anbieter. Mischen Sie frei: Eine Spracherkennung auf dem Gerät mit einer Cloud-KI hält Ihr Audio zu Hause. Schlüssel liegen im Anmeldespeicher des Systems.',
      speechNode: { title: 'Spracherkennung', sub: 'geht an: Ihren Spracherkennungsanbieter' },
      aiNode: { title: 'KI-Anbieter', sub: 'geht an: Ihren KI-Anbieter' },
    },
    plan: {
      label: 'Ihr KI-Tarif',
      labelInline: 'Ihr KI-Tarif',
      tag: 'Kein Schlüssel in NexQ',
      verdict: 'Text geht über das eigene Werkzeug des Anbieters an Ihren Anbieter, unter Ihrem Konto.',
      detail:
        'Claude, ChatGPT oder die Anbieter, die Sie in OpenCode nutzen. Die Spracherkennung wählen Sie weiterhin frei, halten Sie sie also auf dem Gerät, wenn das Audio zu Hause bleiben soll. Sie melden sich im eigenen Werkzeug jedes Anbieters an.',
      speechNode: { title: 'Spracherkennung', sub: 'Ihre Wahl, hier oder in der Cloud' },
      aiNode: { title: 'Ihr Tarif', sub: 'geht an: den Anbieter, über seine eigene CLI' },
    },
  },

  /** The data path figure. */
  flow: {
    microphone: 'Ihr Mikrofon',
    theirAudio: 'Audio der anderen',
    audio: 'Audio',
    text: 'Text',
    answer: 'Antwort',
    youTitle: 'Sie',
    youSub: 'das Overlay, auf diesem Computer',
  },

  rows: {
    speech: 'Sprache',
    ai: 'KI',
    translation: 'Übersetzung',
  },
  /** The speech row of "Your AI plan": any engine will do. */
  anySpeech: { name: 'Jede Spracherkennung', note: 'auf diesem Computer oder in der Cloud' },

  /** Short notes shown next to a provider's name in the lists, keyed by the provider's exact name (the long ones are providers.notes). */
  shortNotes: {
    Parakeet: 'enthält Orukeet',
    GigaAM: 'Russisch und Englisch',
    'ORT Streaming': 'enthält Nemotron und Cohere Transcribe',
    'Whisper.cpp': 'nur Aufnahmen',
    'Windows Speech': 'kein Schlüssel, aber online, Windows, nur Ihr Mikrofon',
    'Web Speech': 'kein Schlüssel, aber Cloud, nur Ihr Mikrofon',
    'Whisper API': 'OpenAI oder Ihr eigener Server',
    'Azure MAI Streaming': 'öffentliche Vorschau',
    'Custom endpoint': 'jeder OpenAI-kompatible Server',
    'OPUS-MT': 'Offline-Modelle, einmal heruntergeladen',
    'Your AI provider': 'welchen Sie auch eingerichtet haben',
    'Claude subscription': 'Pro oder Max, kein API-Schlüssel',
    'Codex subscription': 'ChatGPT-Tarif, kein API-Schlüssel',
    OpenCode: 'Ihre OpenCode-Konten, Windows, Beta',
  },

  /** Claude subscription spotlight. Facts: docs/user-guide/claude-subscription.md (see the component header). */
  claude: {
    label: 'Ihr Claude-Tarif, aus der Nähe',
    title: 'Sie zahlen schon für Claude? Nutzen Sie das.',
    intro: 'Pro oder Max, über das offizielle Kommandozeilenwerkzeug Claude Code auf Ihrem PC. Kein API-Schlüssel.',
    beta: 'Beta',
    /** The big figure, as drawn (hidden from screen readers) and as read aloud. */
    statShort: '<1 s',
    statSpoken: 'Weniger als 1 Sekunde',
    statLabel: 'in der Regel bis zu den ersten Wörtern, mit ausgeschaltetem Nachdenken (Standard bei Schnell)',
    guideLink: 'Leitfaden zum Claude-Abonnement',
    providersLink: 'Anbieter wählen',
    tableCaption: 'Standardwerte der Stufen Schnell und Gründlich für das Claude-Abonnement',
    tiers: {
      fast: 'Schnell',
      deep: 'Gründlich',
      usedFor: 'Genutzt für',
      model: 'Modell',
      effort: 'Aufwand',
      thinking: 'Nachdenken',
      fastFor: 'Live-Antworten: Helfen, Sagen, Kürzen, Nachfragen, Fragen',
      deepFor: 'Rückblicke, Zusammenfassungen, Aufgaben, Dieses Meeting fragen',
      fastEffort: 'Niedrig',
      deepEffort: 'Mittel',
      fastThinking: 'Aus',
      deepThinking: 'An',
    },
    /** {models} is the list of model names, as written. */
    tiersNote: 'Standardwerte. Jeder Stufe können Sie jedes Modell ({models}) und einen höheren Aufwand zuweisen, auf Kosten langsamerer Antworten.',
    spec: {
      signIn: { label: 'Anmeldung', text: 'Im eigenen Werkzeug von Claude. NexQ sieht Ihre Zugangsdaten nie.' },
      sessions: { label: 'Sitzungen', text: 'Warm für jedes Meeting. Nach der ersten Anfrage sendet NexQ nur das Transkript, das neu ist.' },
      thinking: { label: 'Nachdenken', text: 'Hier ein Schalter pro Stufe. Bei jedem anderen Anbieter wählen Sie „Auto“, „Aus“, „Niedrig“ oder „Hoch“.' },
      numbers: { label: 'Zahlen', text: 'Echte Tokens, Kosten und Zeit für jede Anfrage, wie Claude sie meldet. Eine Schätzung, da Ihr Tarif die Kosten deckt.' },
      reach: { label: 'Reichweite', text: 'Werkzeuge aus, in einem leeren privaten Ordner. Die Ausnahmen sind die Notizordner und Werkzeuge, die Sie hinzufügen.' },
      fallback: { label: 'Ersatz', text: 'Ist Claude nicht verfügbar, antwortet NexQ mit dem Anbieter, den Sie gewählt haben, und wechselt zurück, wenn sich Claude erholt.' },
    },
  },

  /** "Other AI apps": the MCP server that comes with NexQ (docs/user-guide/other-ai-apps.md). */
  apps: {
    label: 'Andere KI-Apps',
    title: 'Fragen Sie Claude Desktop zu Ihren Meetings.',
    intro:
      'Claude Desktop, Claude Code, Cursor, Codex und OpenCode können Ihre Meetings durchsuchen und Zusammenfassungen und Transkripte lesen, über einen kleinen MCP-Server, der zu NexQ gehört. „Was haben wir letzte Woche zur Preisgestaltung entschieden?“',
    link: 'NexQ in anderen KI-Apps nutzen',
    spec: {
      off: { label: 'Aus', text: 'Bis Sie es in den Einstellungen einschalten. Wenn Sie es ausschalten, endet der Zugriff sofort.' },
      readOnly: { label: 'Nur lesen', text: 'Die andere App kann Ihre Meetings auflisten, durchsuchen und lesen. Sie kann nichts ändern, hinzufügen oder löschen.' },
      closed: { label: 'Geschlossen', text: 'Es liest Ihre gespeicherten Meetings, NexQ muss also nicht laufen.' },
      workspaces: { label: 'Arbeitsbereiche', text: 'Alle oder nur die, die Sie wählen. Die anderen tauchen nicht auf, nicht einmal in der Suche.' },
      setup: { label: 'Einrichtung', text: 'NexQ trägt sich nach Ihrer Bestätigung selbst in die Einstellungen der App ein und speichert vorher eine datierte Kopie der Datei.' },
      reach: { label: 'Reichweite', text: 'Was die App liest, wird Teil Ihres Chats mit ihr und geht an den eigenen KI-Dienst dieser App. NexQ sendet selbst nichts.' },
    },
  },
};

// ─── providers ───
// What each provider is, in one sentence, keyed by the provider's exact name in src/data/site.ts (names are not translated).
// Only providers with something to say have a note. The Your AI section shows the short versions (ai.shortNotes).
const providers = {
  notes: {
    stt: {
    'Parakeet': 'Enthält Orukeet, ein mehrsprachiges Modell für 25 europäische Sprachen.',
    'ORT Streaming': 'Enthält Nemotron Streaming, Englisch oder 28 Sprachen, und Cohere Transcribe 2 Nano, 14 Sprachen.',
    'Whisper.cpp': 'Transkribiert nur Aufnahmen, keine Live-Anrufe.',
    'GigaAM': 'Streaming für Russisch und Englisch.',
    'Windows Speech': 'Kein Schlüssel, aber das Audio geht an den Online-Spracherkennungsdienst von Microsoft. Nur Windows, und nur Ihre Seite (das Mikrofon).',
    'Web Speech': 'Kein Schlüssel, aber das Audio geht an einen Cloud-Dienst. Nur Ihre Seite (das Mikrofon).',
    'Whisper API': 'OpenAI oder Ihr eigener OpenAI-kompatibler Server (zum Beispiel faster-whisper auf Ihrem Rechner).',
    'Azure MAI Streaming': 'Live-Transkription mit Microsoft MAI-Transcribe-2-Streaming (öffentliche Vorschau).',
    },
    llm: {
    'Custom endpoint': 'Jeder OpenAI-kompatible Server.',
    'Claude subscription': 'Ihr Claude-Pro- oder -Max-Tarif, kein API-Schlüssel.',
    'Codex subscription': 'OpenAI-Modelle über Ihren ChatGPT-Tarif, kein API-Schlüssel.',
    'OpenCode': 'Beta, nur Windows. Nutzt die Anbieterkonten oder Schlüssel, die Sie OpenCode schon gegeben haben, mit den Modellen, die Sie wählen. Es behält nichts von Ihrem Meeting.',
    },
    translation: {
    'Your AI provider': 'Nutzt den KI-Anbieter, den Sie schon eingerichtet haben.',
    'OPUS-MT': 'Offline-Modelle, die Sie einmal herunterladen.',
    },
  },
};

// ─── privacy ───
// #privacy. Each row's lead word (k), headline (h) and paragraph (p); the link rows add the link text.
// The claims and their sources are listed at the top of components/Privacy.astro.
const privacy = {
  title: 'Sie wählen, was Ihren Computer verlässt.',
  lede: 'Ihre Anrufe gehören Ihnen, und der Code ist offen, sodass Sie das prüfen können, statt uns beim Wort zu nehmen.',
  note: 'Bitte sagen Sie den anderen Personen im Anruf, dass Sie ihn transkribieren. Vielerorts ist das vorgeschrieben.',
  rows: {
    capture: {
      k: 'Aufnahme',
      h: 'Kein Bot in Ihrem Anruf.',
      p: 'NexQ nimmt Audio auf Ihrem eigenen Gerät auf, von Ihrem Mikrofon und Ihrem Systemaudio. Niemand wird dem Meeting hinzugefügt, es funktioniert also mit jeder Meeting-App. Unter Windows 11 kann die andere Seite von einer App kommen statt von allem, was Ihr PC wiedergibt.',
    },
    choice: {
      k: 'Wahl',
      h: 'Sie entscheiden, wohin Ihre Worte gehen.',
      p: 'Eine neue Installation startet auf Ihrem Computer: Parakeet für beide Seiten, und nichts geht an einen Onlinedienst, es sei denn, Sie klicken darauf. Wählen Sie eine Online-Engine wie Deepgram, geht Ihr Audio an diesen Anbieter. Halten Sie beide Seiten auf einer Engine auf dem Gerät und antworten Sie mit Ollama oder LM Studio, bleiben Ihr Audio und Ihre Worte auf Ihrem Computer. Eine Aufnahme, die Sie hinzufügen, wird nur dann weggeschickt, wenn Sie dafür eine Cloud-Engine wählen.',
      link: 'So halten Sie alles lokal',
    },
    speakers: {
      k: 'Sprecher',
      h: 'Sprecher werden auf Ihrem PC unterschieden.',
      p: '„Sprecher unterscheiden“ ist aus, bis Sie es einschalten. Deepgram Nova kann die Personen auf der anderen Seite selbst benennen. Bei jeder anderen Engine außer Web Speech und Windows Speech übernimmt das ein Stimmmodell mit 28 MB (CAM++) auf Ihrem PC, und dabei wird nichts irgendwohin gesendet. „Nur auf diesem PC“ bittet nie einen Onlinedienst, Sprecher zu unterscheiden. Bei einem Meeting, das Sie schon haben, geschieht dasselbe aus seiner gespeicherten Aufnahme, auf Ihrem PC. Die gewählte Spracherkennung ist davon getrennt: Eine Online-Engine erhält weiterhin das Audio, um das Transkript zu schreiben.',
    },
    people: {
      k: 'Personen',
      h: 'Stimmen, die Sie benennen, bleiben auf Ihrem PC.',
      p: '„Von mir benannte Personen erkennen“ ist aus, bis Sie es einschalten. Ist es an, behält NexQ für jede Person, die Sie benennen, eine Stimmsignatur, sodass ein späteres Meeting sie benennen oder einen Namen zur Bestätigung vorschlagen kann. Eine Stimmsignatur ist eine Liste von Zahlen, keine Aufnahme, und sie lässt sich nicht abspielen. Sie wird auf Ihrem PC gespeichert und nie an Deepgram, an ein KI-Modell oder an sonst jemanden gesendet, und Exporte, Suche, Chat und der MCP-Server enthalten sie nie. Die Sicherheitskopien der Datenbank von NexQ auf Ihrem PC enthalten die Signaturen ebenfalls. Um jemanden zu vergessen, öffnen Sie „Einstellungen, Sprecher und Personen, Personen“: „Vergessen“ entfernt eine Person und ihre Signaturen, „Alle vergessen“ entfernt alle. Wird ein Meeting gelöscht, werden die Signaturen gelöscht, die es enthält, aber was eine Person daraus gelernt hat, bleibt bei dieser Person, bis Sie sie vergessen. Mit Deepgram als Engine erhält Deepgram weiterhin das Audio, um das Transkript zu schreiben, und das Stimmmodell auf Ihrem PC gleicht dessen Sprecher nur mit Ihren Personen ab.',
    },
    private: {
      k: 'privat',
      h: 'Ein Meeting von der KI fernhalten.',
      p: 'Schalten Sie es für ein beliebiges Meeting ein, und dieses Meeting wird nie von selbst an ein KI-Modell gesendet. Starten Sie etwas, das KI braucht, fragt NexQ zuerst. Chats im Arbeitsbereich und automatische Zusammenfassungen nutzen es nie. Sie können es einschalten, nachdem das Meeting beendet ist, sodass die automatische Zusammenfassung, der Titel und die Gedächtnisvorschläge 30 Sekunden warten, bevor sie es lesen.',
    },
    storage: {
      k: 'Speicher',
      h: 'Auf Ihrem Rechner gespeichert.',
      p: 'Meetings, Transkripte, Aufnahmen, Modelle, Gedächtnis und der Suchindex liegen in einer lokalen Datenbank und einem Ordner auf Ihrem Computer. Es gibt keine NexQ-Cloud und kein Konto. Sie wählen, wie lange Aufnahmen und Transkripte aufbewahrt werden, von einem Tag bis für immer, und nichts wird entfernt, solange Sie keinen Zeitraum wählen.',
    },
    network: {
      k: 'Netzwerk',
      h: 'Funktioniert hinter Ihrem Proxy.',
      p: 'In einem Netzwerk, das einen Proxy braucht, kann NexQ den aus Ihrem System oder den von Ihnen eingegebenen nutzen. Das gilt für die KI-, Sprach- und Übersetzungsdienste, den Update-Download und die Abonnement-Werkzeuge, die NexQ startet. Ollama und LM Studio auf Ihrem eigenen Computer laufen nie darüber. Web Speech und Azure MAI Streaming folgen nur der Proxy-Einstellung von Windows, egal was Sie in NexQ wählen.',
    },
    workspaces: {
      k: 'Arbeitsbereiche',
      h: 'Arbeitsbereiche halten Material getrennt.',
      p: 'Ein Meeting oder ein Chat liest nur den eigenen Arbeitsbereich, und „Allgemein“ oder einen anderen Arbeitsbereich nur, wenn Sie das wählen. „Getrennt halten“ schottet einen Arbeitsbereich in beide Richtungen ab. Suche und Indizierung laufen auf Ihrem Computer, und nur, was eine Antwort nutzt, geht an das Modell, das Sie gewählt haben. Live-Notizen und das Briefing sind aus, bis Sie sie einschalten, und sie senden das Transkript an das Modell, das Sie dafür wählen.',
      link: 'So halten Arbeitsbereiche Dinge getrennt',
    },
    keys: {
      k: 'Schlüssel',
      h: 'Schlüssel im Anmeldespeicher des Systems.',
      p: 'API-Schlüssel und die Geheimnisse Ihrer „Persönlichen Quellen“ gehen in die Windows-Anmeldeinformationsverwaltung, den macOS-Schlüsselbund oder den Linux Secret Service. Sie werden nie in die Einstellungsdatei von NexQ geschrieben.',
    },
    updates: {
      k: 'Updates',
      h: 'Signierte Updates, geprüfte Modelle.',
      p: 'Jedes Update wird vor der Installation mit einer Ed25519-Signatur geprüft. Updates werden unauffällig heruntergeladen, beim Beenden von NexQ installiert und starten nie während eines Meetings. Jedes eingebaute Spracherkennungsmodell, das Sie herunterladen, wird gegen eine SHA-256-Prüfsumme geprüft, und eine beschädigte Datei wird gelöscht.',
    },
    code: {
      k: 'Code',
      h: 'Open Source, MIT.',
      p: 'Lesen Sie den Code, prüfen Sie jede Aussage auf dieser Seite oder bauen Sie ihn selbst. Kein Konto und keine Nutzungsgrenzen.',
      link: 'Der Code auf GitHub',
    },
    tracking: {
      k: 'Tracking',
      h: 'Kein Tracking.',
      p: 'NexQ hat weder Telemetrie noch Analysen. Außer den Anbietern, die Sie einrichten, und den Modellen, die Sie herunterladen, kontaktiert es nur GitHub, um nach Updates zu suchen und ihre Release Notes anzuzeigen. Auch diese Website hat keine Analysen.',
    },
  },
};

// ─── releases ───
// #releases. Release timeline copy. oneLiners: hand-written one-liner per version ("2.41.0"). A release without one shows its
// first changelog line. Keep each one plain and true to that release's CHANGELOG entry. A language may translate only some
// versions: a missing one falls back to the English line (data/releases.ts oneLinerOf). A key for a version that is not
// in CHANGELOG.md yet is allowed (written before the release); one for a version that never had features fails the build.
const releases = {
  title: 'Jedes Release hat seine eigene Stimme.',
  lede: 'NexQ zeichnet aus jeder Versionsnummer eine Wellenform. Der Installer und der Update-Dialog zeigen dieselbe, sodass Sie ein Release an seiner Form erkennen.',
  // src: CLAUDE.md "Updater" (silent background download, what's-new dialog, install on quit, never mid-meeting); CHANGELOG.md 2.35.0 "show what's new before installing"
  updates: 'Updates werden unauffällig im Hintergrund heruntergeladen. NexQ zeigt, was neu ist, bevor Sie installieren, installiert beim Beenden und nie mitten in einem Meeting.',
  count: '{n} Releases, das neueste zuerst',
  newer: 'Neueres Release',
  older: 'Älteres Release',
  tablist: 'NexQ-Releases',
  current: 'Aktuell',
  showAll: 'Alle {n} Releases zeigen',
  showFewer: 'Weniger Releases zeigen',
  waveLabel: 'Wellenform des Releases {version}',
  newIn: 'Neu in v{version}, {date}',
  more: 'und {n} weitere.',
  fullChangelog: 'Vollständiges Änderungsprotokoll',
  oneLiners: {
    // CHANGELOG.md 3.10.0: voice notes (#319), screen capture and call detection on macOS and Linux (#316, #317), the list beside a past meeting (#318).
    '3.10.0': 'Sprechen Sie eine Notiz in jeden Arbeitsbereich, und Bildschirmaufnahme und Anruferkennung kommen auf Mac und Linux.',
    // CHANGELOG.md 3.9.0: area picker for screen text and screenshots (#266), workspaces from another, background AI check (#268).
    '3.9.1': 'Live-Notizen bleiben in der Sprache des Meetings, und Tastenkürzel nehmen Symbol-, Pfeil- und Bildtasten an.',
    '3.9.0': 'Wählen Sie einen Bildschirmbereich zum Lesen oder Anhängen, starten Sie einen Arbeitsbereich aus einem anderen und erhalten Sie einen Hinweis, wenn die KI nicht antwortet.',
    // 3.5.0, written before the release (releases.ts skips it until CHANGELOG.md has 3.5.0). docs/user-guide/audio-setup.md ("Recognize people", "Speakers in a past meeting"),
    // interview-copilot.md (question detection), docs/contributing-question-detection.md.
    '3.5.0': 'NexQ kann sich die Personen merken, die Sie benennen, Sprecher in vergangenen Meetings finden und Fragen in sechs Sprachen erkennen.',
    // CHANGELOG.md 3.4.0 and docs/user-guide/configuration.md (Language), workspace-chat.md, audio-setup.md (Speakers), calendar.md.
    '3.4.0': 'NexQ in acht Sprachen, ein Chat, der selbst nachschlägt, Sprecher, die auf Ihrem PC unterschieden werden, und Ihr Kalender.',
    // CHANGELOG.md 3.3.0 (PR #200). 3.2.1 and 3.2.2 only fixed things, so they get no line: the timeline lists releases with new features.
    '3.3.0': 'Meetings aus Aufnahmen hinzufügen, jede Transkriptversion behalten, und NexQ startet und beendet Meetings mit Ihren Anrufen.',
    // CHANGELOG.md 3.2.0: AI titles, auto-summary that runs, custom vocabulary, proxy support, the MCP server for other AI apps.
    // OpenCode as a CLI agent is in that entry too but is switched off in the 3.2.0 build (src/lib/cliAgents.ts:53), so it is left out.
    '3.2.0': 'Titel und Zusammenfassungen, die für Sie geschrieben werden, eigenes Vokabular, Proxy-Unterstützung, und andere KI-Apps können Ihre Meetings lesen.',
    '3.1.0': 'Wählen Sie Transkriptzeilen aus und fragen Sie nur zu diesen.',
    '3.0.0': 'Arbeitsbereiche, Chat über Ihre Meetings hinweg, Gesprächspunkte, Live-Notizen und Gedächtnis.',
    '2.45.0': 'Klare Hilfe, wenn Claude Code zu alt ist, und eine sicherere CLI-Suche.',
    '2.44.0': 'Ihr ChatGPT-Tarif, über Codex.',
    '2.43.0': 'Richten Sie Whisper API auf Ihren eigenen Sprachserver.',
    '2.42.0': 'Azure MAI Streaming kommt zu den Spracherkennungs-Engines.',
    '2.41.0': 'Notizen und Werkzeuge für Ihre Claude-Antworten.',
    '2.40.0': 'Wählen Sie, wie viel jeder KI-Anbieter nachdenkt.',
    '2.39.0': 'Wechseln Sie die Transkriptionssprache jeder Seite im Overlay.',
    '2.38.0': 'Jede Seite in ihrer eigenen Sprache, automatische Erkennung und Screenshots in Fragen.',
    '2.37.0': 'Mit einem Klick auf das Symbol im Infobereich holen Sie NexQ zurück.',
    '2.36.0': 'Echounterdrückung, und Stealth verschwindet auch aus der Taskleiste.',
    '2.35.0': 'Der eigene Installer von NexQ und eine Übersicht, was neu ist, vor dem Update.',
    '2.34.0': 'Die Automatische Antwort antwortet sofort, sobald Cartesia oder Deepgram Flux hören, dass der Sprecher fertig ist.',
    '2.33.0': 'Die Automatische Antwort ist standardmäßig aus, und Cartesia wird nicht berechnet, solange eine Seite stummgeschaltet ist.',
    '2.32.0': 'Fragenerkennung und Automatische Antwort sind jetzt getrennt.',
    '2.31.0': 'Cartesia ink-2 kommt zu den Spracherkennungs-Engines. Auch chinesische und japanische Fragen werden erkannt.',
    '2.30.0': 'Transkription auf Vietnamesisch.',
    '2.29.0': 'Aus jeder App mit einem Kürzel helfen.',
    '2.28.0': 'Eine Warnung, wenn Audio ankommt, aber die Engine nichts liefert.',
    '2.27.0': 'Eine rotierende Protokolldatei und Diagnose unter Einstellungen, Info.',
    '2.26.0': 'Unter Windows bemerkt NexQ Anrufe in Zoom, Teams, Meet und Webex und bietet an zu starten.',
    '2.25.0': 'macOS kommt, und NexQ kann sich vor der Bildschirmfreigabe verbergen.',
    '2.24.0': 'Eine Einstellung zum Nachdenken für Claude, genaue Nutzungsangaben, eine Auswahl des Transkriptumfangs.',
    '2.23.0': 'Claude-Modelle werden aus der CLI gelesen, mit pro Modell festgelegtem Aufwand.',
    '2.22.0': 'Ihr Claude-Abonnement als Anbieter und unauffällige Hintergrund-Updates.',
  } as Record<string, string>,
};

// ─── download ───
// #download. File names (x64-setup.exe, .dmg, .AppImage), the commands and the OS names are facts and stay in the component.
// Markup in a string: <code> for a file name, <strong> for a button the visitor clicks.
const download = {
  title: 'NexQ herunterladen',
  lede: 'Kostenlos und Open Source. Wählen Sie Ihr System, führen Sie den Installer aus und starten Sie Ihren nächsten Anruf mit geöffnetem NexQ.',
  /** After the lede, when GitHub reports a count: "12k installer downloads so far." */
  installerDownloads: 'Bisher {count} Installer-Downloads.',
  yourSystem: 'Ihr System',
  beta: 'Beta',
  windows: {
    // src: README.md "Quick start" (the x64-setup.exe installer, SmartScreen, not code-signed); docs/user-guide/getting-started.md L16-27 (per-user NSIS installer, no admin rights, More info then Run anyway)
    spec: 'Windows 10 und 11, x64',
    pick: 'Wählen Sie auf der Release-Seite die Datei, die auf <code>x64-setup.exe</code> endet. Es ist ein Installer pro Benutzer, es sind also keine Administratorrechte nötig.',
    smartscreen: 'Windows zeigt eventuell eine SmartScreen-Warnung, weil der Installer noch nicht code-signiert ist. Wählen Sie <strong>Weitere Informationen</strong>, dann <strong>Trotzdem ausführen</strong>.',
    button: 'Für Windows herunterladen',
  },
  mac: {
    // src: README.md "Quick start" (Apple Silicon beta, the .dmg on the releases page, not notarized so Gatekeeper blocks it, xattr -cr, mic access); site FAQ "Which platforms are supported?"
    spec: 'macOS 12.3 oder neuer auf Apple Silicon. Intel-Macs werden noch nicht unterstützt.',
    pick: 'Wählen Sie auf der Release-Seite die Datei, die auf <code>.dmg</code> endet.',
    gatekeeper: 'Die Beta ist nicht notarisiert, daher blockiert Gatekeeper den ersten Start. Entfernen Sie, nachdem Sie NexQ in den Ordner „Programme“ gezogen haben, einmal die Quarantänemarkierung:',
    microphone: 'Erlauben Sie den Mikrofonzugriff, wenn macOS fragt.',
    button: 'Für Mac herunterladen',
  },
  linux: {
    // src: README.md "Quick start" (Linux x86_64 beta: glibc 2.39 or newer, AppImage, .deb, .rpm, only the AppImage updates itself, PipeWire and a Secret Service); docs/user-guide/getting-started.md "Linux (beta)"
    spec: 'x86_64. Ubuntu 24.04+, Debian 13+, Fedora 40+ (glibc 2.39 oder neuer).',
    pick: 'Wählen Sie auf der Release-Seite das <code>.AppImage</code>, das <code>.deb</code> (Debian, Ubuntu) oder das <code>.rpm</code> (Fedora, openSUSE).',
    appimageRun: 'Machen Sie das AppImage ausführbar und starten Sie es:',
    appimageUpdates: 'Nur das AppImage aktualisiert sich selbst. Ein .deb oder .rpm wird aktualisiert, wenn Sie das neuere Paket installieren.',
    needs: 'NexQ braucht PipeWire für die andere Seite des Anrufs und einen Schlüsselbund (GNOME Keyring oder KWallet) für Ihre API-Schlüssel. Um Text vom Bildschirm zu lesen, braucht es Tesseract. Nur eine App zu hören, geht unter Linux noch nicht. „Bei Bildschirmfreigabe ausblenden“ funktioniert mit KDE Plasma 6.6 oder neuer (Wayland).',
    button: 'Für Linux herunterladen',
  },
  // src: src/components/UpdateDialog.tsx L16-33 (the release wave doubles as the progress bar), scripts/nsis-release-info.mjs L60 (the installer draws releaseWave(version, 72))
  waveLine: 'Ihr Installer zeigt diese Wellenform.',
  waveNote: 'Sie füllt sich, während NexQ installiert wird, und der Update-Dialog zeichnet dieselbe.',
  otherBuilds: 'Andere Builds und Prüfsummen',
  buildFromSource: 'Aus dem Quellcode bauen',
};

const de: Dict = {
  meta,
  nav,
  common,
  footer,
  langPicker,
  banner,
  docs,
  faq,
  finalCta,
  hero,
  call,
  overlay,
  after,
  hotkeys,
  workspaces,
  madeFor,
  compare,
  demo,
  ai,
  providers,
  privacy,
  releases,
  download,
};
export default de;
