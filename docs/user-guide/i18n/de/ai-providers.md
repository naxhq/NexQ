---
sourceHash: 78f4ec1f264e
sidebarLabel: KI-Anbieter
description: Spracherkennungs- und Sprachmodell-Anbieter im Vergleich, lokal oder in der Cloud, mit Einrichtung für Ollama, Whisper, GigaAM, Azure und API-Schlüssel.
---

# KI-Anbieter wählen {#choosing-ai-providers}

NexQ nutzt zwei Arten von KI-Anbietern: **Spracherkennung (STT)** für die Transkription und **große Sprachmodelle (LLM)** für die KI-Unterstützung. Dieser Leitfaden vergleicht alle verfügbaren Anbieter und hilft Ihnen, die passenden für Ihren Einsatz zu wählen.

## Vergleich der STT-Anbieter {#stt-provider-comparison}

![Einstellungen für STT-Anbieter](../../website/public/screenshots/docs/settings-stt-providers.webp)

NexQ unterstützt 13 STT-Anbieter. Jeder Kanal („Ich“ und „Andere“) kann einen anderen Anbieter nutzen.

| Anbieter | Art | Kosten | Genauigkeit | Geschwindigkeit | Am besten für |
|----------|------|------|----------|-------|----------|
| Web Speech API | Integriert, online (kein Schlüssel) | Kostenlos | Gut | Echtzeit | Schnelle Einrichtung, lange Sitzungen, Englisch |
| Deepgram | Cloud | Zahlung nach Nutzung | Ausgezeichnet | Echtzeit | Produktiver Einsatz, hohe Genauigkeit; Flux weiß, wann ein Sprecher fertig ist |
| Groq Whisper | Cloud | Kostenlose Stufe | Sehr gut | Sehr schnell | Hohe Genauigkeit ohne Kosten |
| [Whisper API](#custom-whisper-endpoint-local-servers) | Cloud oder selbst gehostet | OpenAI-Preise / kostenlos bei Selbsthosting | Sehr gut | In Blöcken (ca. 5 s) | OpenAI oder Ihr eigener kompatibler Server |
| Cartesia | Cloud | Zahlung pro Sekunde | Sehr gut | Echtzeit | Zeilen, die enden, wenn der Sprecher fertig ist (Englisch, Französisch, Hindi, Japanisch, Spanisch) |
| Whisper.cpp (lokal) | Lokal | Kostenlos | Ausgezeichnet | Langsam | Tiny kommt auf schnellen PCs live eventuell mit. Base und die größeren Modelle erscheinen auf den meisten PCs als „Auf den meisten PCs nur Dateien“: Sie lesen Aufnahmen gut, bleiben aber für Live wählbar. Parakeet ist die lokale Live-Wahl |
| ONNX Runtime | Lokal | Kostenlos | Gut | Mittel | Ausgewogene lokale Option |
| Sherpa-ONNX | Lokal | Kostenlos | Gut | Mittel | Schlanke lokale Option |
| ORT Streaming | Lokal | Kostenlos | Gut | Mittel | Lokale Streaming-Inferenz |
| Parakeet TDT | Lokal | Kostenlos | Sehr gut | Mittel | Hochwertige lokale Option. Orukeet, ein mehrsprachiges Fine-Tuning von Parakeet TDT 0.6B v3 (25 europäische Sprachen), ist ein zweites Modell darunter, lizenziert unter CC BY-SA 4.0 |
| GigaAM Streaming | Lokal | Kostenlos | Sehr gut | Mittel | Live-Text auf Russisch und Englisch, während Leute sprechen, aus einem 250-MB-Modell pro Seite. Laden Sie es unter Einstellungen > STT-Anbieter > GigaAM Streaming herunter |
| Nemotron Streaming (unter ORT Streaming) | Lokal | Kostenlos | Sehr gut | Mittel | Live-Text, während Leute sprechen, aus einem 0,75-GB-Modell pro Seite; Englisch oder 28 Sprachen. Bekannte Grenze: Auf einer CPU der Laptop-Klasse können die ersten Live-Wörter etwa 1,3 bis 1,6 Sekunden dauern; Parakeet ist schneller |
| Azure Speech | Cloud | Zahlung nach Nutzung | Ausgezeichnet | In Blöcken (ca. 5 s) | Bestehende Azure-Speech-REST-Transkription |
| Azure MAI Streaming | Cloud | [Azure-Preise](https://azure.microsoft.com/en-us/pricing/details/speech/) | Noch nicht bewertet (Vorschau) | Echtzeit-Streaming | Mehrsprachige Live-Transkription; Zwischenstände und endgültige Azure-Ergebnisse |
| Windows Speech | Integriert, online (kein Schlüssel) | Kostenlos | Mittelmäßig | Echtzeit | Ausweichlösung ohne Schlüssel für Ihr Mikrofon unter Windows |

**Azure Speech** und **Azure MAI Streaming** sind getrennte Anbieter. Azure Speech bleibt die REST-basierte Option mit Blöcken; Azure MAI Streaming nutzt das Modell `mai-transcribe-2-streaming` von Microsoft für laufende Live-Transkripte. Siehe [Azure MAI Streaming einrichten](#azure-mai-streaming-public-preview) weiter unten.

### Einen STT-Anbieter wählen {#choosing-an-stt-provider}

**Beginnen Sie mit der Web Speech API**, wenn Sie eine Transkription ohne Einrichtung wollen. Sie funktioniert sofort, kostet nichts und kommt gut mit langen Sitzungen zurecht.

**Nutzen Sie Deepgram oder Groq**, wenn Sie höhere Genauigkeit brauchen. Das Modell Nova-3 von Deepgram ist die genaueste Echtzeit-Option. Groq bietet in einer kostenlosen Stufe ausgezeichnete Genauigkeit. Wenn Sie auf die **Automatische Antwort** setzen, wählen Sie das Modell **Flux** von Deepgram (Einstellungen > STT-Anbieter > Deepgram > Modell): Flux entscheidet, wann ein Sprecher fertig ist, sodass NexQ eine Frage beantwortet, sobald sie gestellt ist, statt 1,5 Sekunden Stille abzuwarten, und bei einem wahrscheinlichen Ende schon starten kann. Wählen Sie **Flux** für Englisch oder **Flux Multilingual** für Englisch, Spanisch, Französisch, Deutsch, Hindi, Russisch, Portugiesisch, Japanisch, Italienisch und Niederländisch. Flux unterscheidet keine Sprecher, daher zeigen Meetings vor Ort mit Flux nur einen einzigen Sprecher „Raum“. NexQ streamt Stille zu Flux, das sie braucht, um das Ende eines Redebeitrags zu hören, sodass auch ruhige Zeit auf Ihre Deepgram-Nutzung angerechnet wird; mit Nova überspringt NexQ lange Stille. Wenn Sie einen Kanal stummschalten, wird sein Flux-Stream geschlossen, sodass stummgeschaltete Zeit nichts kostet.

**Nutzen Sie Cartesia**, wenn jede Transkriptzeile dort enden soll, wo der Sprecher tatsächlich einen Gedanken beendet. Das Modell ink-2 von Cartesia entscheidet anhand dessen, was gesagt wird, und nicht nur anhand von Pausen, wo ein Redebeitrag endet. Es transkribiert Englisch, Französisch, Hindi, Japanisch und Spanisch und erkennt, welche davon gesprochen wird. Cartesia berechnet jede Sekunde Audio, die es empfängt, solange ein Kanal nicht stummgeschaltet ist, auch Stille: etwa 3 Credits pro Sekunde für jeden Kanal, der es nutzt. Wenn Sie einen Kanal stummschalten, wird sein Cartesia-Stream geschlossen, sodass stummgeschaltete Zeit nichts kostet. Um die Kosten zu halbieren, nutzen Sie Cartesia für „Andere“ und Web Speech für „Ich“.

**Nutzen Sie einen lokalen Anbieter**, wenn Datenschutz entscheidend ist oder Sie Offline-Fähigkeit brauchen. Beginnen Sie für die Live-Transkription mit Parakeet TDT 0.6B v3: Es hält auf den meisten PCs mit einem Meeting Schritt. Für Live-Russisch probieren Sie **GigaAM Streaming**: Es schreibt Wörter, während Leute sprechen, und beherrscht nur Russisch und Englisch (es kann die Sprache nicht erkennen, wählen Sie also auf dieser Seite eine). Whisper mit dem Modell large-v3 bietet die beste lokale Genauigkeit, braucht aber erhebliche CPU- und RAM-Leistung. Es ist als **Auf den meisten PCs nur Dateien** markiert, nutzen Sie es also für Aufnahmen, oder prüfen Sie es mit **Geschwindigkeit auf diesem PC prüfen**, bevor Sie sich live darauf verlassen. Kleinere Modelle (tiny, base) sind schneller, aber weniger genau.

**Für die Transkription von Ukrainisch** wählen Sie **Ukrainisch** unter Einstellungen > STT-Anbieter > Transkriptionssprache. Für Offline-Live-Transkription nutzen Sie Parakeet TDT 0.6B v3 oder ein Offline-Modell von Sherpa-ONNX/ORT. Whisper.cpp-Modelle außer Tiny sind als **Auf den meisten PCs nur Dateien** markiert, eignen sich also besser für Aufnahmen als für Live-Gespräche. Cloud-Optionen sind unter anderem Deepgram Nova-3, Azure Speech, Azure MAI Streaming, Groq Whisper und die OpenAI Whisper API. Starten Sie nach dem Ändern der Sprache ein neues Meeting. Eine Seite mit eigener Sprache (siehe [Eine andere Sprache für jede Seite](#a-different-language-for-each-side)) ignoriert diese Einstellung.

**Für die Transkription von Vietnamesisch** wählen Sie **Vietnamesisch** unter Einstellungen > STT-Anbieter > Transkriptionssprache. Deepgram Nova-3, Azure Speech, Azure MAI Streaming und mehrsprachige Whisper-Modelle unterstützen Vietnamesisch; wählen Sie für jeden Kanal ein Modell, das die Sprache unterstützt. Die mitgelieferten Parakeet-Modelle unterstützen Vietnamesisch nicht. Eine Sprachänderung wirkt, wenn der STT-Anbieter sich neu verbindet, starten Sie also nach dem Ändern ein neues Meeting. Eine Seite mit eigener Sprache ignoriert diese Einstellung.

**Um die gesprochene Sprache zu erkennen**, wählen Sie **Automatisch erkennen** unter Einstellungen > STT-Anbieter > Transkriptionssprache oder Audio und Geräte > Transkriptionssprache. Wählen Sie für jede Seite, die auf „Automatisch erkennen“ steht, einen Anbieter, der die Sprache erkennen kann: Deepgram Nova-3 oder Flux Multilingual, Azure MAI Streaming, Parakeet TDT 0.6B v3, Orukeet, Nemotron 3.5 ASR Streaming (ein ORT-Streaming-Modell), Groq Whisper, Whisper API oder Cartesia. Welche Sprachen erkannt werden, hängt vom Modell ab. Starten Sie nach dem Ändern der Sprache ein neues Meeting.

Diese können die Sprache nicht erkennen: Web Speech, Windows Speech, Azure Speech, GigaAM Streaming, Sherpa-ONNX, die ORT-Streaming-Zipformer und Nemotron Speech Streaming EN sowie Parakeet CTC 110M. Nutzt eine Seite, die auf „Automatisch erkennen“ steht, eines davon, zeigt NexQ in den Einstellungen eine Warnung, und beim Start eines Meetings wird diese Seite nicht transkribiert (ein Wechsel zu einem davon mitten im Meeting wird abgelehnt, außer bei Web Speech, das mit einem Hinweis stoppt). Wählen Sie eine Sprache oder ändern Sie den Anbieter für diese Seite.

**Für Sprache, die mitten im Satz die Sprache wechselt**, etwa Ukrainisch mit englischen Fachbegriffen, nutzen Sie **Deepgram Nova-3** mit **Automatisch erkennen**. Diese Kombination aktiviert die [mehrsprachige Transkription von Nova-3](https://developers.deepgram.com/docs/nova-3-language-prompting), die Deepgram höher berechnet als Nova-3 mit einer Sprache (siehe [Preise von Deepgram](https://deepgram.com/pricing)).

**Welche Engines welche Sprachen abdecken:** Parakeet TDT 0.6B v3 und Orukeet decken 25 europäische Sprachen ab (einschließlich Ukrainisch und Russisch, nicht aber Chinesisch, Japanisch, Koreanisch, Hindi, Arabisch oder Türkisch). Deepgram Flux gibt es nur für Englisch; Flux Multilingual deckt Englisch, Spanisch, Französisch, Deutsch, Hindi, Russisch, Portugiesisch, Japanisch, Italienisch und Niederländisch ab. Azure MAI Streaming unterstützt mehrsprachige automatische Erkennung und ausdrücklich unterstützte Sprachregionen; siehe die [Sprachliste von Microsoft](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming). Nemotron 3.5 ASR Streaming deckt 28 Sprachen ab (Englisch, Spanisch, Französisch, Italienisch, Portugiesisch, Niederländisch, Deutsch, Türkisch, Russisch, Arabisch, Hindi, Japanisch, Koreanisch, Vietnamesisch, Ukrainisch, Polnisch, Schwedisch, Tschechisch, Norwegisch Bokmål, Dänisch, Bulgarisch, Finnisch, Kroatisch, Slowakisch, Chinesisch, Ungarisch, Rumänisch und Estnisch). GigaAM Streaming deckt nur Russisch und Englisch ab. Parakeet CTC 110M, die ORT-Streaming-Zipformer, Nemotron Speech Streaming EN, die englischen Sherpa-ONNX-Zipformer und die Whisper.cpp-Modelle `.en` und Distil gibt es nur für Englisch. Von den anderen Sherpa-ONNX-Modellen deckt der Zipformer Chinesisch/Mehrsprachig nur Chinesisch ab (nicht Englisch), und SenseVoice Small deckt Chinesisch, Englisch, Japanisch und Koreanisch ab. Für Chinesisch nutzen Sie Deepgram Nova-3, ein mehrsprachiges Whisper-Modell, Azure Speech, Azure MAI Streaming oder Sherpa-ONNX SenseVoice Small.

### Eigener Whisper-Endpunkt (lokale Server) {#custom-whisper-endpoint-local-servers}

Der Anbieter **Whisper API** kann Audio statt an OpenAI an jeden Server senden, der die API `/v1/audio/transcriptions` von OpenAI spricht, zum Beispiel [faster-whisper-server / Speaches](https://github.com/speaches-ai/speaches) oder einen Wrapper um ein anderes Spracherkennungsmodell. Nur das Audio geht an den Server, den Sie wählen, sodass ein Server auf Ihrem eigenen Rechner es aus dem Internet heraushält.

1. Öffnen Sie Einstellungen > STT-Anbieter und wählen Sie **Whisper API**.
2. Geben Sie unter **Endpunkt** die Basis-URL des Servers ein, zum Beispiel `http://127.0.0.1:8000/v1`. Eine eingefügte URL mit `.../audio/transcriptions` wird für Sie gekürzt. Sie muss mit `http://` oder `https://` beginnen.
3. Geben Sie unter **Modell** den Modellnamen ein, den der Server erwartet, zum Beispiel `Systran/faster-whisper-small`.
4. Lassen Sie das Schlüsselfeld leer, wenn der Server keinen braucht, und klicken Sie dann auf **Speichern und testen**.

Gut zu wissen:

- **Ihr OpenAI-Schlüssel bleibt getrennt.** Ist ein Endpunkt gesetzt, heißt das Schlüsselfeld „API-Schlüssel für diesen Server (optional)“ und wird für sich gespeichert. Der OpenAI-Schlüssel wird nie an einen eigenen Server gesendet. Leeren Sie das Feld Endpunkt, um zu OpenAI und Ihrem gespeicherten OpenAI-Schlüssel zurückzukehren.
- **Leer heißt OpenAI.** Sind Endpunkt und Modell leer, nutzt NexQ `https://api.openai.com/v1` und `whisper-1`, was einen OpenAI-Schlüssel braucht. Sie können auch nur das **Modell** setzen (zum Beispiel `gpt-4o-transcribe`), um bei OpenAI mit einem anderen Modell zu bleiben.
- **Kein Live-Streaming.** Whisper API sendet das Audio in Blöcken von etwa 5 Sekunden, sodass der Text einige Sekunden nach dem Sprechen erscheint. Für Text Wort für Wort nutzen Sie Deepgram, Cartesia oder eine lokale Streaming-Engine.
- **Speichern und testen** sendet eine halbe Sekunde Stille an den Transkriptions-Endpunkt des Servers, sodass ein Server, der nicht transkribieren kann, den Test nicht besteht.
- **`http://` zu einem anderen Rechner** sendet den Schlüssel unverschlüsselt. NexQ warnt davor, wenn ein Schlüssel gesetzt ist. Nutzen Sie `https://` oder lassen Sie den Server auf diesem Computer laufen.

### Azure MAI Streaming (öffentliche Vorschau) {#azure-mai-streaming-public-preview}

**Azure MAI Streaming** ist ein eigener Anbieter (`azure_mai_streaming`), der das Modell `mai-transcribe-2-streaming` von Microsoft nutzt. Es ist nicht der bisherige Anbieter **Azure Speech** (`azure_speech`), der weiterhin kurze Audioblöcke an die Azure-Speech-REST-API sendet. Der neue Anbieter nutzt das [offizielle Azure Speech SDK für JavaScript](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk), das mit NexQ gebündelt ist; Sie müssen weder Node.js noch das SDK oder eine andere Laufzeitumgebung installieren.

Das Modell streamt **Zwischen**-Text, der sich aktualisiert, während jemand spricht, gefolgt von **endgültigen** Azure-Ergebnissen für bestätigte Abschnitte. Es nutzt standardmäßig die mehrsprachige automatische Spracherkennung; Sie können stattdessen für jede Seite eine ausdrücklich unterstützte Sprachregion festlegen. Es unterscheidet **keine** Sprecher. NexQ hält Ihr Mikrofon („Ich“) und das Systemaudio („Andere“) weiter auf getrennten Kanälen, aber dieser Anbieter erkennt nicht mehrere Sprecher innerhalb eines Kanals. Das Modell ist in der öffentlichen Vorschau; Microsoft weist derzeit darauf hin, dass Vorschaufunktionen kein SLA haben und für Produktionslasten nicht empfohlen werden. Aktuelle Verfügbarkeit und Einschränkungen der Vorschau finden Sie in der [Übersicht](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming) von Microsoft.

#### Azure MAI Streaming einrichten {#set-up-azure-mai-streaming}

1. Öffnen Sie das [Azure-Portal](https://portal.azure.com/) und gehen Sie zu [Azure AI Services Resources](https://portal.azure.com/#browse/Microsoft.CognitiveServices%2Faccounts).
2. Erstellen Sie eine **Speech**-Ressource in einer der unterstützten Bereitstellungsregionen des Modells: `swedencentral`, `centralus`, `eastus2` oder `southeastasia`. Siehe die [Informationen zu Bereitstellungsregionen](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming#availability-and-regions) von Microsoft.
3. Öffnen Sie die Seite **Schlüssel und Endpunkt** der Ressource. Kopieren Sie einen Schlüssel der Speech-Ressource und notieren Sie sich ihren Regionsbezeichner. Schlüssel und Region müssen von derselben Ressource stammen.
4. Öffnen Sie in NexQ **Einstellungen > STT-Anbieter**, wählen Sie **Azure MAI Streaming**, geben Sie Schlüssel und Region ein und klicken Sie auf **Speichern und testen**.
5. Wählen Sie in **Einstellungen > Audio und Geräte** **Azure MAI Streaming** für **Ich**, **Andere** oder beide. Stellen Sie die Sprache jeder Seite auf **Automatisch erkennen** oder auf eine unterstützte Sprachregion.

Die [Integration über das Azure Speech SDK](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk) ist der Weg, den NexQ nutzt. Die davon getrennte [Foundry Realtime API](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-realtime) von Microsoft nutzt eine OpenAI-kompatible WebSocket-Integration und erfordert eine Foundry-Modellbereitstellung. Sie müssen **keine** Foundry-Bereitstellung erstellen und diese Realtime API nicht konfigurieren, um Azure MAI Streaming in NexQ zu nutzen.

#### Live-Transkription prüfen {#verify-live-transcription}

- Sprechen Sie in einem Testmeeting in das gewählte Mikrofon und spielen Sie Sprache über das gewählte Systemaudio-Gerät ab. Prüfen Sie jede Seite, die Sie eingerichtet haben.
- Bestätigen Sie, dass sich Zwischenwörter aktualisieren, während Sie sprechen, und dass sich die endgültigen Azure-Ergebnisse im Transkript festsetzen.
- Probieren Sie **Automatisch erkennen** und dann eine ausdrücklich unterstützte Sprachregion, wenn Sie vergleichen wollen.
- Teilen sich mehrere Personen einen Kanal, erscheinen ihre Wörter ohne Azure-Sprecherbeschriftungen; die Sprechertrennung wird nicht unterstützt.

### Eine andere Sprache für jede Seite {#a-different-language-for-each-side}

Wenn Sie und die anderen verschiedene Sprachen sprechen, geben Sie jeder Seite ihre eigene. Öffnen Sie **Einstellungen > Audio und Geräte** und nutzen Sie das Menü **Sprache** auf jeder Karte: **Ich**, **Andere** oder **Raum** bei einem Meeting vor Ort. Das Menü startet auf **Standard** (es nennt die aktuelle Transkriptionssprache), was der gemeinsamen **Transkriptionssprache** folgt (Einstellungen > STT-Anbieter, und oben in Audio und Geräte), sodass sich nichts ändert, bis Sie eine wählen.

Wenn Sie zum Beispiel Englisch sprechen und die anderen Spanisch, lassen Sie Ich auf **Standard** (Englisch) und setzen Sie Andere auf **Spanisch**. Der Anbieter jeder Seite hört dann in ihrer eigenen Sprache zu. Eine Seite kann auch auf **Automatisch erkennen** gestellt werden, was einen Anbieter braucht, der die Sprache erkennen kann (siehe die Liste oben); die andere Seite behält ihre eigene Sprache.

Das Ändern der Sprache einer Seite während eines Meetings startet die Transkription kurz neu, genau wie das Ändern eines Anbieters, Sie müssen also kein neues Meeting starten. Die Sprachhinweise auf jeder Karte (zum Beispiel, dass Flux kein Ukrainisch transkribiert) folgen der eigenen Sprache dieser Seite.

## Vergleich der LLM-Anbieter {#llm-provider-comparison}

![Einstellungen für LLM-Anbieter](../../website/public/screenshots/docs/settings-llm-providers.webp)

NexQ unterstützt 12 LLM-Anbieter. Das LLM treibt alle KI-Funktionen an: Helfen, Sagen, Kürzen, Nachfragen, Rückblick, Fragen, Meeting-Zusammenfassung und Aufgaben.

| Anbieter | Art | Kosten | Geschwindigkeit | Am besten für |
|----------|------|------|-------|----------|
| Ollama | Lokal | Kostenlos | Je nach Modell | Datenschutz, kostenlos, offline |
| OpenAI | Cloud | Zahlung nach Nutzung | Schnell | Beste Gesamtqualität |
| Anthropic | Cloud | Zahlung nach Nutzung | Schnell | Nuancierte, ausführliche Antworten |
| Groq | Cloud | Kostenlose Stufe | Sehr schnell | Geschwindigkeit, kostenlose Stufe |
| Google Gemini | Cloud | Kostenlose Stufe | Schnell | Langer Kontext, multimodal |
| LM Studio | Lokal | Kostenlos | Je nach Modell | Lokal mit grafischer Modellverwaltung |
| OpenRouter | Cloud | Zahlung nach Nutzung | Unterschiedlich | Zugang zu Hunderten von Modellen |
| Claude (Abonnement, Beta) | Lokale CLI | In Ihrem Claude-Tarif enthalten | Schnell | Ihre eigene Anmeldung bei Claude Pro/Max nutzen, kein API-Schlüssel |
| Antigravity (Abonnement, Beta) | Lokale CLI | In Ihrem Google-AI-Tarif enthalten | Schnell | Gemini- (und andere) Modelle über Ihre Google-Anmeldung, kein API-Schlüssel |
| Codex (Abonnement, Beta) | Lokale CLI | In Ihrem ChatGPT-Tarif enthalten | Schnell | OpenAI-Modelle über Ihre ChatGPT-Anmeldung, kein API-Schlüssel |
| OpenCode (Beta, nur Windows) | Lokale CLI | Ihr eigenes Anbieterkonto oder Ihr Schlüssel | Je nach Modell | Die Konten und Schlüssel nutzen, die Sie OpenCode schon gegeben haben |
| Benutzerdefiniert | Konfigurierbar | Unterschiedlich | Unterschiedlich | Selbst gehostete oder eigene Endpunkte |

### Einen LLM-Anbieter wählen {#choosing-an-llm-provider}

**Beginnen Sie mit Ollama**, wenn Sie kostenlose, private KI-Unterstützung wollen. Installieren Sie Ollama, laden Sie ein Modell, und NexQ verbindet sich automatisch.

**Nutzen Sie OpenAI (GPT-4o)**, wenn Sie die besten Vorschläge wollen. GPT-4o liefert die genauesten und kontextbewusstesten Antworten.

**Nutzen Sie Groq**, wenn Sie die schnellsten Antworten ohne Kosten wollen. Die kostenlose Stufe von Groq mit Llama-Modellen liefert schnelle Inferenz bei guter Qualität.

**Nutzen Sie Claude (Abonnement, Beta)**, wenn Sie schon für Claude Pro oder Max zahlen und es ohne API-Schlüssel nutzen wollen. Siehe den [Leitfaden zum Claude-Abonnement](claude-subscription.md).

**Nutzen Sie Antigravity oder Codex (Abonnement, Beta)** auf dieselbe Weise, wenn Sie für Google AI oder ChatGPT zahlen. Installieren Sie die CLI (Antigravity von antigravity.google, Codex mit `npm i -g @openai/codex`), melden Sie sich einmal mit der Schaltfläche zum Anmelden in Einstellungen > LLM-Anbieter an und wählen Sie dort die Modelle Schnell und Gründlich. NexQ ruft die aktuelle Modellliste jeder CLI bei jedem Start ab. Notizordner und MCP-Server aus den Persönlichen Quellen funktionieren mit allen dreien. Antigravity und Codex lesen Ihre Notizen nur über das eigene schreibgeschützte Notizwerkzeug von NexQ, und sie können weder Befehle ausführen noch Dateien schreiben oder im Web suchen. Bildanhänge brauchen Claude oder OpenCode.

Unter macOS sucht NexQ Codex zuerst in Ihrem PATH und dann in `~/.local/bin`, `/opt/homebrew/bin` und `/usr/local/bin`, sodass es auch eine Standardinstallation findet, wenn Sie NexQ über den Finder oder das Dock öffnen. Eine npm-Installation wird über das native Codex-Programm im Paket gestartet, sodass auch Node nicht im PATH sein muss.

**Nutzen Sie OpenCode (Beta, nur Windows)**, wenn Sie [OpenCode](https://opencode.ai) schon mit Ihren eigenen Anbieterkonten oder API-Schlüsseln nutzen.

- **Installieren und anmelden.** NexQ ist mit OpenCode 1.19.x getestet und sagt Ihnen, wenn eine andere Version installiert ist, installieren Sie also diese: `npm i -g opencode-ai@1.19`. Führen Sie dann `opencode auth login` in einem Terminal aus und wählen Sie einen Anbieter. Ein Anbieterschlüssel, der schon auf diesem PC gesetzt ist, etwa `GEMINI_API_KEY`, funktioniert ebenfalls, und dieser Anbieter berechnet Ihnen dann die Nutzung (NexQ sagt das neben seinen Modellen). Ihre Zugangsdaten bleiben bei OpenCode: NexQ sieht nur, bei welchen Anbietern Sie angemeldet sind, nie die Schlüssel. Öffnen Sie dann Einstellungen > LLM-Anbieter, wählen Sie OpenCode und klicken Sie auf Verbindung prüfen. Steht dort „Benötigt OpenCode 1.19.x“ oder „Modell auswählen“, siehe [Fehlerbehebung](troubleshooting.md#opencode-says-pick-a-model).
- **Wählen Sie die Modelle selbst.** NexQ listet bei jedem Start die Modelle der Anbieter auf, mit denen Sie verbunden sind, nach Anbieter gruppiert. Nichts wird für Sie gewählt: Wählen Sie ein Modell für Schnell und eines für Gründlich. OpenCode führt jedes Modell mit seiner eigenen Anstrengungsstufe aus, daher gibt es keine Einstellung dafür.
- **Keine kostenlosen Cloud-Modelle.** OpenCode bietet auch einige kostenlose Modelle ohne Anmeldung an. NexQ bietet sie nicht an: [Die eigene Seite von OpenCode zu seinen Modellen](https://opencode.ai/docs/console/models) nennt seine kostenlosen Modelle dort für OpenCode selbst und sagt, dass manche davon behalten, was Sie senden, um das Modell zu verbessern, was für Meeting-Transkripte nicht geeignet ist. Von OpenCode selbst bereitgestellte Modelle (OpenCode Zen) sind ebenfalls ausgenommen, weil sich ihre kostenlose Stufe nicht von der bezahlten unterscheiden lässt. Sie erscheinen in NexQ nicht, auch wenn OpenCode sie auflistet.
- **Ihre OpenCode-Einrichtung bleibt außen vor.** NexQ führt OpenCode mit eigenen leeren Einstellungen aus, sodass Ihre OpenCode-Konfiguration, Plugins, MCP-Server, Skills und früheren Sitzungen weder geladen noch geändert werden. OpenCode behält nichts von Ihrem Meeting: Seine Sitzungen liegen nur im Arbeitsspeicher, sodass nirgends ein Verlauf davon geschrieben wird. NexQ schaltet jedes OpenCode-Werkzeug aus, außer seinem eigenen schreibgeschützten Notizwerkzeug und den MCP-Servern, die Sie unter Persönliche Quellen erlaubt haben, sodass OpenCode für NexQ keine Befehle ausführen, Dateien schreiben oder Webseiten öffnen kann. NexQ nimmt für seine Modelle ein Fenster von 128k an.
- **Was es noch nicht kann.** Es kann nicht nachfragen, bevor es ein Werkzeug ausführt, daher sind Werkzeuge, die etwas ändern, aus, wie bei Codex und Antigravity. Bildanhänge funktionieren nur, wenn Ihr Schnell-Modell Bilder liest (ein reines Textmodell ist in der Liste markiert). Es funktioniert nur unter Windows.

**Nutzen Sie Anthropic (Claude)**, wenn Sie nuancierte, gut durchdachte Antworten bevorzugen, besonders bei komplexen oder heiklen Themen.

### Ein Modell für Chat, Notizen und Briefing wählen {#choosing-a-model-for-chat-notes-and-the-brief}

Live-Antworten nutzen den Anbieter, den Sie oben eingestellt haben. Drei neuere Funktionen können einen anderen nutzen, damit ein langsames, sorgfältiges Modell für Fragen nicht live antworten muss:

- Der **[Chat im Arbeitsbereich](workspace-chat.md)** hat in jedem Chat eine Auswahl **Modell**. Ein neuer Chat startet mit Ihrem aktiven Anbieter und Modell (mit Ihrem Modell **Gründlich**, wenn der Anbieter ein Abonnement ist). Die Liste enthält jeden Anbieter, den Sie eingerichtet haben, auch einen eigenen Server, sobald seine Basis-URL unter **Einstellungen > LLM-Anbieter > Benutzerdefiniert** gespeichert ist, egal welcher Anbieter aktiv ist. Listet der Server seine Modelle nicht auf, wird das zuletzt mit ihm genutzte angeboten.
- **[Live-Notizen und das Briefing](live-notes-and-brief.md)** haben ihr eigenes **Modell** unter **Einstellungen > Live-Notizen und Briefing**. Die Voreinstellung **Automatisch** nennt das Modell, das sie nutzen wird, und wird vor jedem Lauf neu bestimmt, sodass ein Wechsel Ihres Anbieters beim nächsten Lauf wirkt. Bei einem Abonnement ist es die schnelle Stufe der CLI. Bei OpenAI, Anthropic, Gemini oder Groq ist es ein kleines Modell aus der eigenen Liste Ihres Anbieters, sobald diese Liste bekannt ist (im Hintergrund abgerufen), sonst Ihr aktives Modell. Bei OpenRouter wird es nach dem gelisteten Preis gewählt. Bei Ollama, LM Studio oder einem eigenen Server ist es Ihr aktives Modell, wählen Sie also selbst ein kleineres, um weniger auszugeben.
- **[Gedächtnisvorschläge](talking-points.md#memory)** haben ebenfalls ein eigenes Modell, standardmäßig **Automatisch**, während die Zusammenfassung nach jedem Meeting (**Nach jedem Meeting eine Zusammenfassung schreiben** unter **Einstellungen > Allgemein**) dasselbe Modell wie die Registerkarte Zusammenfassung nutzt und das Transkript dieses Meetings dorthin sendet.

Keines davon wechselt zu einem anderen Anbieter, wenn Ihrer ausfällt. Sie sagen, was fehlgeschlagen ist, und lassen Sie wählen. Eine Live-Antwort hat immer Vorrang: Auf einem lokalen Server (Ollama, LM Studio oder ein lokaler eigener Server) kann sie eine Chat-Antwort stoppen oder Notizen zurückhalten, die denselben Server nutzen.

Nur die Abonnement-Anbieter und OpenCode (Claude, Codex, Antigravity, OpenCode) können in einem Chat Ordner lesen und Werkzeuge nutzen. Claude fragt vor einem Werkzeug nach, das etwas ändern könnte (Version 2.1.328 oder neuer); Codex, Antigravity und OpenCode können noch nicht nachfragen, daher sind diese Werkzeuge für sie aus. API- und lokale Modelle antworten aus den Textstellen, die NexQ findet, und können keine Werkzeuge nutzen.

## Lokal oder Cloud: die Abwägungen {#local-vs-cloud-tradeoffs}

| Faktor | Lokal (Ollama, Whisper, LM Studio) | Cloud (OpenAI, Deepgram, Groq) |
|--------|--------------------------------------|--------------------------------|
| **Datenschutz** | Daten verlassen Ihren Rechner nie | Daten gehen an die Server des Anbieters |
| **Kosten** | Kostenlos | Kostenlose Stufe oder Zahlung nach Nutzung |
| **Einrichtung** | Modelle herunterladen und installieren | API-Schlüssel eingeben |
| **Genauigkeit** | Gut bis ausgezeichnet (je nach Modell) | Ausgezeichnet |
| **Geschwindigkeit** | Hängt von der Hardware ab | Durchgehend schnell |
| **Offline** | Funktioniert ohne Internet | Braucht Internet |
| **Ressourcenbedarf** | Hohe CPU-/RAM-Last bei der Inferenz | Minimale lokale Ressourcen |

**Empfehlung**: Nutzen Sie Cloud-Anbieter für die beste Erfahrung. Wechseln Sie zu lokal, wenn Datenschutz eine harte Anforderung ist oder Sie Offline-Fähigkeit brauchen.

## Ollama einrichten (lokales LLM) {#setting-up-ollama-local-llm}

Ollama ist der einfachste Weg, ein lokales LLM zu betreiben. NexQ erkennt es beim Start automatisch.

1. Laden Sie Ollama von [ollama.ai](https://ollama.ai) herunter und installieren Sie es
2. Öffnen Sie ein Terminal und laden Sie ein Modell:
   ```
   ollama pull llama3.2
   ```
3. Prüfen Sie, dass das Modell verfügbar ist:
   ```
   ollama list
   ```
4. Starten Sie NexQ. Es erkennt Ollama automatisch unter `http://localhost:11434`
5. Öffnen Sie Einstellungen > LLM-Anbieter, um die Verbindung zu prüfen und Ihr Modell zu wählen

Die erste Antwort kann länger dauern, während Ollama das Modell lädt oder nachdenkt. Der Chat kann weiterlaufen, während der Server Daten sendet. Beendet Ollama eine Antwort, bevor Text ankommt, fragt NexQ einmal noch einmal nach. Hört es auf, nachdem Text erschienen ist, zeigt NexQ einen Fehler. Verbindungs- und Lesefehler bleiben sichtbar.

### Die KI-Prüfung beim Start eines Meetings {#the-ai-check-when-a-meeting-starts}

Ein paar Sekunden nach dem Start eines Meetings sendet NexQ der gewählten KI im Hintergrund eine kurze Testanfrage („Reply with OK.“). Sie verzögert nie die Aufnahme oder Transkription und sendet kein Transkript, kein Material aus dem Arbeitsbereich und keine Notizen. Bei einem lokalen Modell in Ollama oder LM Studio lädt die Anfrage das Modell auch in den Speicher, sodass die erste echte Antwort schneller kommt. Bei einem CLI-Anbieter mit Abonnement prüft NexQ stattdessen die Verbindung. Antwortet die KI, wird nichts angezeigt.

Antwortet die KI nicht, sagt eine Meldung, warum, zum Beispiel dass Ollama nicht läuft, mit einer Schaltfläche, die die KI-Einstellungen öffnet. Ein Modell, das noch lädt, zeigt stattdessen einen sanfteren Hinweis „lädt langsam“. Die Meldung verschwindet von selbst, sobald die KI antwortet, und Sie können sie jederzeit schließen. Ist noch keine KI und kein Modell gewählt, wird die Prüfung übersprungen.

### Empfohlene Ollama-Modelle {#recommended-ollama-models}

| Modell | Größe | Qualität | Geschwindigkeit | Einsatzzweck |
|-------|------|---------|-------|----------|
| llama3.2 (3B) | ~2 GB | Gut | Schnell | Schnelle Antworten, schwächere Hardware |
| llama3.1 (8B) | ~4,7 GB | Sehr gut | Mittel | Beste Balance aus Qualität und Geschwindigkeit |
| mistral (7B) | ~4 GB | Sehr gut | Mittel | Starke Allround-Leistung |
| gemma2 (9B) | ~5,4 GB | Sehr gut | Mittel | Gut für Zusammenfassungen |

## Lokales Whisper einrichten (lokale STT) {#setting-up-local-whisper-local-stt}

Lokales Whisper liefert hochgenaue Transkription, ohne Audio in die Cloud zu senden.

1. Öffnen Sie Einstellungen > STT-Anbieter
2. Wählen Sie eine lokale Engine für Live-Meetings: **GigaAM Streaming**, **Sherpa-ONNX**, **ORT Streaming** oder **Parakeet TDT**. **whisper.cpp** kann auch gewählt werden, aber nur sein Modell tiny hält auf einem schnellen PC eventuell mit. Base und größere sind als **Auf den meisten PCs nur Dateien** markiert. Sie bleiben wählbar, und **Geschwindigkeit auf diesem PC prüfen** sagt Ihnen, ob Ihr PC mithält
3. Klicken Sie auf **Modell herunterladen** und wählen Sie eine Modellgröße:

| Modell | Größe | Genauigkeit | Geschwindigkeit | Benötigter RAM |
|-------|------|----------|-------|-------------|
| tiny | ~75 MB | Mittelmäßig | Sehr schnell | ~1 GB |
| base | ~150 MB | Gut | Schnell | ~1 GB |
| small | ~500 MB | Gut | Mittel | ~2 GB |
| medium | ~1,5 GB | Sehr gut | Langsam | ~4 GB |
| large-v3 | ~3 GB | Ausgezeichnet | Sehr langsam | ~8 GB |

4. Warten Sie, bis der Download abgeschlossen ist
5. Wählen Sie das Modell in der Dropdown-Liste der STT-Anbieter
6. Testen Sie mit den Audio-Pegelanzeigen, ob die Transkription funktioniert

**Tipp**: Beginnen Sie mit dem Modell `small` für eine gute Balance aus Genauigkeit und Geschwindigkeit. Wechseln Sie zu `large-v3`, wenn Genauigkeit entscheidend ist und Ihre Hardware es verkraftet.

### GigaAM Streaming (Russisch und Englisch) {#gigaam-streaming-russian-and-english}

GigaAM Streaming ist eine lokale Engine, die russische und englische Wörter schreibt, während Leute sprechen. Ihr Audio verlässt Ihren PC nie.

1. Öffnen Sie Einstellungen > STT-Anbieter und wählen Sie **GigaAM Streaming**.
2. Laden Sie das Modell herunter (etwa 250 MB, einmalig). NexQ prüft es gegen eine feste Prüfsumme und legt es in seinem eigenen Modellordner ab; die Engine funktioniert erst, wenn alle fünf ihrer Dateien da sind.
3. Wählen Sie in Audio und Geräte für eine Seite **GigaAM Streaming** und stellen Sie die Sprache dieser Seite auf Russisch oder Englisch. „Automatisch erkennen“ ist dafür nicht verfügbar, und NexQ warnt Sie bei jeder anderen Sprache.
4. Jede Seite, die GigaAM nutzt, hat ihr eigenes **Verarbeitungsintervall**: 160 ms (Standard), 320 ms oder 640 ms. Es legt fest, wie viel Audio die Engine pro Schritt liest, ein längeres Intervall aktualisiert den Text also seltener. Die tatsächliche Verzögerung hängt auch davon ab, wie schnell Ihr PC ist. Eine Änderung während eines Meetings startet die Audioaufnahme neu.

Das Modell ist GigaAM v4 von Salute Devices unter der MIT-Lizenz, in einem INT8-ONNX-Export eines Dritten (siehe [Hinweise zu Drittanbietern](../../THIRD_PARTY_NOTICES.md)). Die Zeile des Modells in der Modellliste zeigt seine Lizenz und die Genauigkeitswerte, die seine Autoren veröffentlicht haben.

### Wie die lokalen Modelle bei echtem Audio abgeschnitten haben {#how-the-local-models-did-on-real-audio}

Diese Zahlen hat NexQ am 4. Dezember 2026 mit der eigenen Live-Pipeline von NexQ gemessen (Spracherkennung, Segmente von 15 Sekunden, derselbe Decoder), auf einem schnellen Desktop-PC (AMD Ryzen 9 9950X3D2, 16 Kerne), nur CPU, mit den Modellen, die NexQ herunterlädt. Ein Laptop ist langsamer, betrachten Sie die Geschwindigkeitswerte also als besten Fall. Es sind nicht die Genauigkeitswerte, die die Modellautoren veröffentlicht haben (die stehen in der Modellliste). WER ist der Anteil der Referenzwörter, die falsch sind oder fehlen: je niedriger, desto besser.

**Englisch im Meeting-Stil** aus dem [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/) (CC BY 4.0), Headset-Mix, mit den eigenen manuellen Transkripten des Korpus als Referenz. Alle vier Sprecher werden bewertet, auch überlappende Sprache, sodass diese WER höher sind als bei sauberer vorgelesener Sprache.

| Modell | ES2008a (17 Min.) WER | IS1009a (14 Min.) WER | Geschwindigkeit, 4 Threads (Decodierzeit / Audiozeit) | Spitzenspeicher |
| --- | --- | --- | --- | --- |
| Parakeet TDT 0.6B v3 | 21,7 % | 31,7 % | 0,14 bis 0,18 | 1,2 GB |
| Orukeet | 19,3 % | 22,6 % | 0,09 bis 0,12 | 1,2 GB |
| GigaAM Streaming (160, 320 oder 640 ms) | 15,7 %, 15,0 %, 16,0 % | nicht gemessen | 0,03 bis 0,11 | 0,4 GB |

Beim Fernfeld-Mikrofonarray von ES2008a sind Parakeet v3 und Orukeet gleich (34,4 %). Mit zwei Threads (zwei Seiten gleichzeitig) läuft ES2008a mit 0,18 (Parakeet v3) und 0,14 (Orukeet), also immer noch weit schneller als in Echtzeit. GigaAM wurde nur bei ES2008a gemessen.

**Russisch** aus [FLEURS](https://huggingface.co/datasets/google/fleurs) Russisch, Testsplit (CC BY 4.0): 194 Sätze, etwa 3.900 Wörter, vorgelesene Sprache.

| Modell | WER | Geschwindigkeit (Decodierzeit / Audiozeit) | Erster Text nach Sprechbeginn | Spitzenspeicher |
| --- | --- | --- | --- | --- |
| GigaAM Streaming, 160 ms | 5,5 % | 0,10 | 0,65 s (Median) | 0,54 GB |
| GigaAM Streaming, 320 ms | 5,0 % | 0,07 | 0,76 s | 0,54 GB |
| GigaAM Streaming, 640 ms | 4,7 % | 0,06 | 0,95 s | 0,54 GB |
| Parakeet TDT 0.6B v3 | 11,5 % | 0,13 | | 1,2 GB |
| Orukeet | 12,0 % | 0,11 | | 1,2 GB |

Die Zeiten bis zum ersten Text stammen aus einem Lauf mit 20 Sätzen, der in Echtzeit abgespielt wurde (also wie ein Live-Meeting): erste Wörter nach Sprechbeginn, die fertige Zeile etwa 0,3 bis 0,5 s nach Satzende. In diesem Lauf nutzte GigaAM im Mittel etwa 0,7 (160 ms), 0,4 (320 ms) und 0,2 (640 ms) eines CPU-Kerns. Dieser Lauf ist klein, seine WER ist also nur eine grobe Prüfung. Zahlen, die als Ziffern geschrieben sind, zählen als Fehler, wenn die Referenz sie ausschreibt (etwa 2 % der Wörter).

Was das in der Praxis bedeutet:

- **Orukeet gegen Parakeet v3**: Bei Meeting-Audio verpasst Orukeet weniger Wörter, erzeugt weniger fast leere Zeilen und ist etwa 30 % schneller. Bei Russisch liegen sie dicht beieinander.
- **Verlorener Text**: NexQ schneidet eine lange Sprechstrecke in Stücke von höchstens 15 Sekunden. Bei den 15 solchen Schnitten in den beiden Meetings ging bei keinem der beiden Modelle Text verloren. Die INT8-Dateien beider Modelle können gelegentlich bei einigen Sekunden klarer Sprache fast nichts schreiben, unabhängig vom Schnitt. NexQ decodiert ein solches Stück jetzt mit etwas anderer Rahmung noch einmal, was die WER von Parakeet v3 bei den beiden Meetings um 1,2 und 0,9 Punkte senkte (mit dem Code von 3.4.0 erneut gemessen) und Orukeet unverändert ließ. Nur das Stück, das zu einer endgültigen Zeile wird, wird noch einmal decodiert; die Zwischenzeile, die angezeigt wird, während jemand noch spricht, wird nie wiederholt. Es rettet nicht jeden Fall, ein fehlender Satz ist also weiterhin möglich.
- **GigaAM** ist hier das genaueste Modell für Russisch und schnitt auch bei dem einen getesteten englischen Meeting besser ab als die Parakeet-Modelle. Es funktioniert nur für Russisch und Englisch.

## Cloud-Anbieter einrichten (API-Schlüssel) {#setting-up-cloud-providers-api-keys}

Alle Cloud-Anbieter brauchen einen API-Schlüssel. Hier bekommen Sie sie:

| Anbieter | API-Schlüssel holen | Dashboard |
|----------|-------------|-----------|
| Deepgram | [deepgram.com](https://deepgram.com) | Console > API Keys |
| Groq | [groq.com](https://groq.com) | Console > API Keys |
| Cartesia | [play.cartesia.ai](https://play.cartesia.ai/keys) | API Keys |
| OpenAI | [platform.openai.com](https://platform.openai.com) | API Keys |
| Anthropic | [console.anthropic.com](https://console.anthropic.com) | API Keys |
| Google Gemini | [aistudio.google.com](https://aistudio.google.com) | Get API Key |
| OpenRouter | [openrouter.ai](https://openrouter.ai) | Keys |
| Azure Speech | [portal.azure.com](https://portal.azure.com) | Cognitive Services > Speech |
| Azure MAI Streaming | [Azure-Portal](https://portal.azure.com/) | Speech-Ressource > Schlüssel und Endpunkt; siehe die [Einrichtungsschritte](#set-up-azure-mai-streaming) |

### API-Schlüssel in NexQ eingeben {#entering-api-keys-in-nexq}

1. Öffnen Sie die Einstellungen (`Ctrl+,`)
2. Gehen Sie zum Bereich des Anbieters (STT oder LLM)
3. Wählen Sie den Anbieter aus der Dropdown-Liste
4. Fügen Sie Ihren API-Schlüssel in das Feld API-Schlüssel ein
5. Klicken Sie zur Prüfung auf **Verbindung testen**
6. Der Schlüssel wird sicher in der **Windows-Anmeldeinformationsverwaltung** gespeichert, nicht in Konfigurationsdateien oder als Klartext

### Sicherheit der API-Schlüssel {#api-key-security}

- Schlüssel werden in der Windows-Anmeldeinformationsverwaltung gespeichert, begrenzt auf Ihr Windows-Benutzerkonto
- Schlüssel bleiben über App-Updates hinweg erhalten
- Um einen Schlüssel zu entfernen: Einstellungen > Anbieter > API-Schlüssel entfernen
- Sie können Schlüssel auch über Windows-Einstellungen > Anmeldeinformationsverwaltung verwalten
- Wenn Sie NexQ unter Windows deinstallieren, bleiben Ihre Schlüssel erhalten, außer Sie haken im Deinstallationsprogramm **Also delete my meetings, recordings, settings and API keys** an

## Jede OpenAI-kompatible API (Beispiel DeepSeek) {#any-openai-compatible-api-deepseek-example}

Der Anbieter Benutzerdefiniert spricht mit jedem Dienst, der der OpenAI-API folgt, nicht nur mit lokalen Servern. DeepSeek ist ein Beispiel:

1. Öffnen Sie Einstellungen > LLM-Anbieter und wählen Sie **Benutzerdefiniert**.
2. Setzen Sie die **Basis-URL** auf `https://api.deepseek.com`. NexQ fügt `/chat/completions` und `/models` selbst hinzu, nehmen Sie sie also nicht auf.
3. Setzen Sie die **Authentifizierungsart** auf **Bearer-Token** und fügen Sie Ihren API-Schlüssel in das Feld **Token** ein. Cloud-APIs lehnen Anfragen ohne ihn ab (ein 401 oder 403 bei **Verbindung testen** bedeutet meist, dass das falsch ist).
4. Klicken Sie auf **Verbindung testen**, dann auf **Modelle laden** und wählen Sie ein Modell aus der Liste.
5. Klicken Sie auf **Benutzerdefiniert für KI-Antworten verwenden**.

Dieselben Schritte funktionieren für andere OpenAI-kompatible Dienste: Nutzen Sie die Basis-URL aus der Dokumentation des Dienstes. Wenn Sie lieber einen Schlüssel für viele Modelle nutzen wollen, wählen Sie statt Benutzerdefiniert den Anbieter **OpenRouter**.

## Tipps {#tips}

- **Kombinieren Sie Anbieter frei.** Sie können für die Kanäle „Ich“ und „Andere“ verschiedene STT-Anbieter nutzen und einen anderen LLM-Anbieter für die KI-Unterstützung. Zum Beispiel: Web Speech API für das Mikrofon, Deepgram für das Systemaudio und Ollama als LLM.
- **Beginnen Sie mit kostenlosen Optionen.** Web Speech API (STT) + Ollama (LLM) ergibt eine voll funktionsfähige Einrichtung ohne Kosten.
- **Testen Sie die Verbindung vor Meetings.** Klicken Sie nach der Einrichtung eines neuen Anbieters immer auf Verbindung testen, um Konfigurationsprobleme früh zu erkennen.
- **Behalten Sie die Nutzung bei bezahlten Anbietern im Blick.** Cloud-Anbieter berechnen die Nutzung. Prüfen Sie regelmäßig Ihr Dashboard, um unerwartete Kosten zu vermeiden.
- **Groq bietet kostenlose Stufen für STT und LLM.** Das ist die beste Option, wenn Sie Cloud-Genauigkeit ohne Bezahlung wollen.

## Nächste Schritte {#next-steps}

- [Leitfaden Audio-Einrichtung](audio-setup.md): Audiogeräte für optimale Aufnahme einrichten
- [Context Intelligence (RAG) nutzen](rag-context.md): KI-Antworten mit Ihren Dokumenten verbessern
- [Konfigurationsleitfaden](configuration.md): Detaillierte Optionen zur Anbieterkonfiguration
- [Erste Schritte](getting-started.md): Kurze Einrichtungsanleitung
