---
sourceHash: 78f4ec1f264e
sidebarLabel: Fournisseurs d’IA
description: Comparez les fournisseurs STT et LLM de NexQ, locaux ou cloud, et configurez Ollama, Whisper en local, les clés d’API et les API compatibles OpenAI.
---

# Choisir ses fournisseurs d’IA {#choosing-ai-providers}

NexQ utilise deux types de fournisseurs d’IA : la **reconnaissance vocale (STT)** pour la transcription et les **grands modèles de langage (LLM)** pour l’aide de l’IA. Ce guide compare tous les fournisseurs disponibles et vous aide à choisir ceux qui conviennent à votre usage.

## Comparatif des fournisseurs STT {#stt-provider-comparison}

![Panneau de paramètres des fournisseurs STT](../../website/public/screenshots/docs/settings-stt-providers.webp)

NexQ prend en charge 13 fournisseurs STT. Chaque canal (« Vous » et « Autres ») peut utiliser un fournisseur différent.

| Fournisseur | Type | Coût | Précision | Vitesse | Idéal pour |
|----------|------|------|----------|-------|----------|
| Web Speech API | Intégré, en ligne (sans clé) | Gratuit | Bonne | Temps réel | Mise en route rapide, longues sessions, anglais |
| Deepgram | Cloud | Paiement à l’usage | Excellente | Temps réel | Usage en production, grande précision ; Flux sait quand un intervenant a fini de parler |
| Groq Whisper | Cloud | Offre gratuite | Très bonne | Très rapide | Grande précision sans frais |
| [Whisper API](#custom-whisper-endpoint-local-servers) | Cloud ou auto-hébergé | Tarifs OpenAI / gratuit en auto-hébergé | Très bonne | Par lots (~5 s) | OpenAI ou votre propre serveur compatible |
| Cartesia | Cloud | Paiement à la seconde | Très bonne | Temps réel | Des lignes qui se terminent quand l’intervenant a fini (anglais, français, hindi, japonais, espagnol) |
| Whisper.cpp (local) | Local | Gratuit | Excellente | Lente | Tiny peut suivre en direct sur les PC rapides. Base et les modèles plus grands s’affichent comme « Fichiers uniquement sur la plupart des PC » : ils lisent bien les enregistrements mais restent sélectionnables pour un usage en direct. Parakeet est le choix local pour le direct |
| ONNX Runtime | Local | Gratuit | Bonne | Moyenne | Option locale équilibrée |
| Sherpa-ONNX | Local | Gratuit | Bonne | Moyenne | Option locale légère |
| ORT Streaming | Local | Gratuit | Bonne | Moyenne | Inférence locale en flux continu |
| Parakeet TDT | Local | Gratuit | Très bonne | Moyenne | Option locale de haute qualité. Orukeet, un affinage multilingue de Parakeet TDT 0.6B v3 (25 langues européennes), est un second modèle sous Parakeet TDT, sous licence CC BY-SA 4.0 |
| GigaAM Streaming | Local | Gratuit | Très bonne | Moyenne | Du texte en direct en russe et en anglais pendant que les gens parlent, à partir d’un modèle de 250 Mo par côté. Téléchargez-le sous Paramètres > Fournisseurs STT > GigaAM Streaming |
| Nemotron streaming (sous ORT Streaming) | Local | Gratuit | Très bonne | Moyenne | Du texte en direct pendant que les gens parlent, à partir d’un modèle de 0,75 Go par côté ; anglais, ou 28 langues. Limite connue : sur un processeur de portable, les premiers mots en direct peuvent prendre environ 1,3 à 1,6 seconde ; Parakeet est plus rapide |
| Azure Speech | Cloud | Paiement à l’usage | Excellente | Par lots (~5 s) | Transcription REST Azure Speech existante |
| Azure MAI Streaming | Cloud | [Tarifs Azure](https://azure.microsoft.com/en-us/pricing/details/speech/) | Pas encore évaluée (préversion) | Streaming en temps réel | Transcription multilingue en direct ; mises à jour provisoires et résultats finaux Azure |
| Windows Speech | Intégré, en ligne (sans clé) | Gratuit | Moyenne | Temps réel | Solution de repli sans clé pour votre micro sous Windows |

**Azure Speech** et **Azure MAI Streaming** sont deux fournisseurs distincts. Azure Speech reste l’option par lots basée sur REST ; Azure MAI Streaming utilise le modèle `mai-transcribe-2-streaming` de Microsoft pour des transcriptions incrémentales en direct. Voir la [configuration d’Azure MAI Streaming](#azure-mai-streaming-public-preview) plus bas.

### Choisir un fournisseur STT {#choosing-an-stt-provider}

**Commencez avec Web Speech API** si vous voulez une transcription sans aucune configuration. Elle fonctionne dès l’installation, ne coûte rien et gère bien les longues sessions.

**Utilisez Deepgram ou Groq** si vous avez besoin de plus de précision. Le modèle Nova-3 de Deepgram est l’option en temps réel la plus précise. Groq offre une excellente précision avec une offre gratuite. Si vous comptez sur la **Réponse automatique**, choisissez le modèle **Flux** de Deepgram (Paramètres > Fournisseurs STT > Deepgram > Modèle) : Flux décide quand un intervenant a fini, si bien que NexQ répond à une question dès qu’elle est posée au lieu d’attendre 1,5 seconde de silence, et peut commencer sur une fin probable. Choisissez **Flux** pour l’anglais ou **Flux Multilingual** pour l’anglais, l’espagnol, le français, l’allemand, l’hindi, le russe, le portugais, le japonais, l’italien et le néerlandais. Flux ne distingue pas les intervenants : lors de réunions en personne, Flux affiche donc un seul intervenant « Salle ». NexQ envoie le silence à Flux, qui en a besoin pour entendre où se termine un tour de parole ; le temps de silence compte donc dans votre consommation Deepgram, alors qu’avec Nova, NexQ ignore les longs silences. Couper le son d’un canal ferme son flux Flux, donc le temps coupé ne coûte rien.

**Utilisez Cartesia** si vous voulez que chaque ligne de transcription se termine là où l’intervenant finit réellement une idée. Le modèle ink-2 de Cartesia décide où chaque tour se termine d’après ce qui est dit, et pas seulement d’après les pauses. Il transcrit l’anglais, le français, l’hindi, le japonais et l’espagnol, et détecte celui qui est parlé. Cartesia facture chaque seconde d’audio reçue tant qu’un canal n’est pas en sourdine, silence compris : environ 3 crédits par seconde pour chaque canal qui l’utilise. Couper le son d’un canal ferme son flux Cartesia, donc le temps coupé ne coûte rien. Pour diviser le coût par deux, utilisez Cartesia pour « Autres » et Web Speech pour « Vous ».

**Utilisez un fournisseur local** si la confidentialité est essentielle ou si vous avez besoin de travailler hors ligne. Pour la transcription en direct, commencez avec Parakeet TDT 0.6B v3 : il suit une réunion sur la plupart des PC. Pour le russe en direct, essayez **GigaAM Streaming** : il écrit les mots pendant que les gens parlent et ne gère que le russe et l’anglais (il ne peut pas détecter la langue, choisissez-en donc une pour ce côté). Whisper avec le modèle large-v3 offre la meilleure précision en local, mais demande beaucoup de CPU et de RAM. Il est marqué **Fichiers uniquement sur la plupart des PC** : utilisez-le donc pour des enregistrements, ou testez-le avec **Vérifier la vitesse sur ce PC** avant de compter sur lui en direct. Les modèles plus petits (tiny, base) sont plus rapides mais moins précis.

**Pour la transcription en ukrainien**, sélectionnez **ukrainien** sous Paramètres > Fournisseurs STT > Langue de transcription. Pour une transcription en direct hors ligne, utilisez Parakeet TDT 0.6B v3 ou un modèle Sherpa-ONNX/ORT hors ligne. Les modèles Whisper.cpp autres que Tiny sont marqués **Fichiers uniquement sur la plupart des PC** : ils conviennent donc mieux aux enregistrements qu’aux appels en direct. Côté cloud, les options sont Deepgram Nova-3, Azure Speech, Azure MAI Streaming, Groq Whisper et l’API Whisper d’OpenAI. Démarrez une nouvelle réunion après avoir changé la langue. Un côté qui a sa propre langue (voir [Une langue différente pour chaque côté](#a-different-language-for-each-side)) ignore ce réglage.

**Pour la transcription en vietnamien**, sélectionnez **vietnamien** sous Paramètres > Fournisseurs STT > Langue de transcription. Deepgram Nova-3, Azure Speech, Azure MAI Streaming et les modèles Whisper multilingues prennent en charge le vietnamien ; choisissez pour chaque canal un modèle qui prend la langue en charge. Les modèles Parakeet inclus ne prennent pas en charge le vietnamien. Un changement de langue prend effet quand le fournisseur STT se reconnecte : démarrez donc une nouvelle réunion après l’avoir modifié. Un côté qui a sa propre langue ignore ce réglage.

**Pour détecter la langue parlée**, choisissez **Détection automatique** sous Paramètres > Fournisseurs STT > Langue de transcription ou Audio et appareils > Langue de transcription. Choisissez, pour chaque côté réglé sur Détection automatique, un fournisseur capable de détecter la langue : Deepgram Nova-3 ou Flux Multilingual, Azure MAI Streaming, Parakeet TDT 0.6B v3, Orukeet, Nemotron 3.5 ASR Streaming (un modèle ORT Streaming), Groq Whisper, Whisper API ou Cartesia. Les langues détectées dépendent du modèle. Démarrez une nouvelle réunion après avoir changé la langue.

Ceux-ci ne peuvent pas détecter la langue : Web Speech, Windows Speech, Azure Speech, GigaAM Streaming, Sherpa-ONNX, les zipformers ORT Streaming et Nemotron Speech Streaming EN, ainsi que Parakeet CTC 110M. Si un côté réglé sur Détection automatique en utilise un, NexQ affiche un avertissement dans les paramètres, et au démarrage d’une réunion ce côté n’est pas transcrit (un passage à l’un d’eux en cours de réunion est refusé, sauf pour Web Speech, qui s’arrête avec un avis). Choisissez une langue ou changez de fournisseur pour ce côté.

**Pour une parole qui change de langue en pleine phrase**, comme l’ukrainien avec des termes techniques anglais, utilisez **Deepgram Nova-3** avec **Détection automatique**. Cette combinaison active la [transcription multilingue de Nova-3](https://developers.deepgram.com/docs/nova-3-language-prompting), que Deepgram facture à un tarif plus élevé que Nova-3 monolingue (voir les [tarifs de Deepgram](https://deepgram.com/pricing)).

**Quels moteurs couvrent quelles langues :** Parakeet TDT 0.6B v3 et Orukeet couvrent 25 langues européennes (dont l’ukrainien et le russe, mais pas le chinois, le japonais, le coréen, l’hindi, l’arabe ni le turc). Deepgram Flux ne gère que l’anglais ; Flux Multilingual couvre l’anglais, l’espagnol, le français, l’allemand, l’hindi, le russe, le portugais, le japonais, l’italien et le néerlandais. Azure MAI Streaming prend en charge la détection automatique multilingue et des paramètres régionaux explicites pris en charge ; voir la [liste des langues de Microsoft](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming). Nemotron 3.5 ASR Streaming couvre 28 langues (anglais, espagnol, français, italien, portugais, néerlandais, allemand, turc, russe, arabe, hindi, japonais, coréen, vietnamien, ukrainien, polonais, suédois, tchèque, norvégien bokmål, danois, bulgare, finnois, croate, slovaque, chinois, hongrois, roumain et estonien). GigaAM Streaming ne couvre que le russe et l’anglais. Parakeet CTC 110M, les zipformers ORT Streaming, Nemotron Speech Streaming EN, les zipformers Sherpa-ONNX anglais et les modèles Whisper.cpp `.en` et Distil ne gèrent que l’anglais. Parmi les autres modèles Sherpa-ONNX, le zipformer chinois/multilingue ne couvre que le chinois (pas l’anglais) et SenseVoice Small couvre le chinois, l’anglais, le japonais et le coréen. Pour le chinois, utilisez Deepgram Nova-3, un modèle Whisper multilingue, Azure Speech, Azure MAI Streaming ou Sherpa-ONNX SenseVoice Small.

### Point de terminaison Whisper personnalisé (serveurs locaux) {#custom-whisper-endpoint-local-servers}

Le fournisseur **Whisper API** peut envoyer l’audio à n’importe quel serveur qui parle l’API `/v1/audio/transcriptions` d’OpenAI, à la place d’OpenAI, par exemple [faster-whisper-server / Speaches](https://github.com/speaches-ai/speaches) ou une surcouche autour d’un autre modèle vocal. Seul l’audio part vers le serveur que vous choisissez : un serveur sur votre propre machine le garde hors d’internet.

1. Ouvrez Paramètres > Fournisseurs STT et choisissez **Whisper API**.
2. Sous **Point de terminaison**, saisissez l’URL de base du serveur, par exemple `http://127.0.0.1:8000/v1`. Une URL collée qui se termine par `.../audio/transcriptions` est raccourcie pour vous. Elle doit commencer par `http://` ou `https://`.
3. Sous **Modèle**, saisissez le nom de modèle attendu par le serveur, par exemple `Systran/faster-whisper-small`.
4. Laissez le champ de la clé vide si le serveur n’en demande pas, puis cliquez sur **Enregistrer et tester**.

À savoir :

- **Votre clé OpenAI reste à part.** Quand un point de terminaison est défini, le champ de la clé devient « Clé d’API pour ce serveur (facultative) » et elle est enregistrée séparément. La clé OpenAI n’est jamais envoyée à un serveur personnalisé. Videz le champ Point de terminaison pour revenir à OpenAI et à votre clé OpenAI enregistrée.
- **Vide signifie OpenAI.** Si le point de terminaison et le modèle sont vides, NexQ utilise `https://api.openai.com/v1` et `whisper-1`, ce qui demande une clé OpenAI. Vous pouvez aussi ne définir que le **Modèle** (par exemple `gpt-4o-transcribe`) pour rester chez OpenAI avec un autre modèle.
- **Pas de streaming en direct.** Whisper API envoie l’audio par lots d’environ 5 secondes : le texte apparaît donc quelques secondes après avoir été prononcé. Pour du texte mot à mot, utilisez Deepgram, Cartesia ou un moteur local en streaming.
- **Enregistrer et tester** envoie une demi-seconde de silence au point de terminaison de transcription du serveur : un serveur incapable de transcrire échoue donc au test au lieu de le réussir.
- **`http://` vers une autre machine** envoie la clé sans chiffrement. NexQ vous en avertit quand une clé est définie. Utilisez `https://` ou gardez le serveur sur cet ordinateur.

### Azure MAI Streaming (préversion publique) {#azure-mai-streaming-public-preview}

**Azure MAI Streaming** est un fournisseur distinct (`azure_mai_streaming`) qui utilise le modèle `mai-transcribe-2-streaming` de Microsoft. Ce n’est pas le fournisseur **Azure Speech** existant (`azure_speech`), qui envoie encore de courts lots audio à l’API REST Azure Speech. Le nouveau fournisseur utilise le [SDK Azure Speech officiel pour JavaScript](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk), fourni avec NexQ ; vous n’avez pas besoin d’installer Node.js, le SDK ni un autre environnement d’exécution.

Le modèle diffuse du texte **provisoire** qui se met à jour pendant que quelqu’un parle, suivi des résultats **finaux** Azure pour les segments confirmés. Par défaut, il détecte automatiquement la langue en multilingue ; vous pouvez à la place définir des paramètres régionaux pris en charge pour chaque côté. Il n’identifie **pas** les intervenants (pas de diarisation). NexQ garde toujours votre microphone (« Vous ») et l’audio du système (« Autres ») sur des canaux séparés, mais ce fournisseur n’identifiera pas plusieurs intervenants au sein d’un même canal. Ce modèle est en préversion publique ; Microsoft précise actuellement que les fonctionnalités en préversion n’ont pas de SLA et ne sont pas recommandées pour des charges de travail en production. Consultez la [présentation](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming) de Microsoft pour connaître la disponibilité actuelle et les limites de la préversion.

#### Configurer Azure MAI Streaming {#set-up-azure-mai-streaming}

1. Ouvrez le [portail Azure](https://portal.azure.com/), puis allez dans les [ressources Azure AI Services](https://portal.azure.com/#browse/Microsoft.CognitiveServices%2Faccounts).
2. Créez une ressource **Speech** dans l’une des régions de service prises en charge par le modèle : `swedencentral`, `centralus`, `eastus2` ou `southeastasia`. Voir les [informations sur les régions de service](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming#availability-and-regions) de Microsoft.
3. Ouvrez la page **Clés et point de terminaison** de la ressource. Copiez une clé de la ressource Speech et notez l’identifiant de sa région. La clé et la région doivent provenir de la même ressource.
4. Dans NexQ, ouvrez **Paramètres > Fournisseurs STT**, sélectionnez **Azure MAI Streaming**, saisissez la clé et la région, puis cliquez sur **Enregistrer et tester**.
5. Dans **Paramètres > Audio et appareils**, choisissez **Azure MAI Streaming** pour **Vous**, **Autres**, ou les deux. Réglez la langue de chaque côté sur **Détection automatique** ou sur des paramètres régionaux pris en charge.

L’[intégration du SDK Azure Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk) est la voie qu’utilise NexQ. L’[API Foundry Realtime](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-realtime) de Microsoft, distincte, repose sur une intégration WebSocket compatible OpenAI et nécessite un déploiement de modèle Foundry. Vous n’avez **pas** besoin de créer un déploiement Foundry ni de configurer cette API Realtime pour utiliser Azure MAI Streaming dans NexQ.

#### Vérifier la transcription en direct {#verify-live-transcription}

- Dans une réunion de test, parlez dans le microphone sélectionné et diffusez de la parole par l’appareil audio système sélectionné. Vérifiez chaque côté que vous avez configuré.
- Confirmez que les mots provisoires se mettent à jour pendant que vous parlez et que les résultats finaux Azure se fixent dans la transcription.
- Essayez **Détection automatique**, puis des paramètres régionaux explicites pris en charge si vous voulez comparer.
- Si plusieurs personnes partagent un canal, attendez-vous à ce que leurs mots apparaissent sans étiquettes d’intervenant Azure ; la diarisation n’est pas prise en charge.

### Une langue différente pour chaque côté {#a-different-language-for-each-side}

Quand vous et vos interlocuteurs parlez des langues différentes, donnez à chaque côté la sienne. Ouvrez **Paramètres > Audio et appareils** et utilisez le menu **Langue** de chaque carte : **Vous**, **Autres**, ou **Salle** dans une réunion en personne. Le menu démarre sur **Par défaut** (il indique la langue de transcription actuelle), qui suit la **Langue de transcription** partagée (Paramètres > Fournisseurs STT, et en haut de Audio et appareils) : rien ne change donc tant que vous n’en choisissez pas une.

Par exemple, si vous parlez anglais et que vos interlocuteurs parlent espagnol, laissez Vous sur **Par défaut** (anglais) et réglez Autres sur **espagnol**. Le fournisseur de chaque côté écoute alors dans sa propre langue. Un côté peut aussi être réglé sur **Détection automatique**, ce qui demande un fournisseur capable de détecter la langue (voir la liste plus haut) ; l’autre côté garde sa propre langue.

Changer la langue d’un côté pendant une réunion redémarre brièvement la transcription, comme un changement de fournisseur : vous n’avez donc pas besoin de démarrer une nouvelle réunion. Les indications de langue sur chaque carte (par exemple, Flux ne transcrit pas l’ukrainien) suivent la langue propre à ce côté.

## Comparatif des fournisseurs LLM {#llm-provider-comparison}

![Panneau de paramètres des fournisseurs LLM](../../website/public/screenshots/docs/settings-llm-providers.webp)

NexQ prend en charge 12 fournisseurs LLM. Le LLM alimente toutes les fonctions d’IA : Aider, Dire, Raccourcir, Suivi, Récapitulatif, Demander, Résumé de la réunion et Tâches.

| Fournisseur | Type | Coût | Vitesse | Idéal pour |
|----------|------|------|-------|----------|
| Ollama | Local | Gratuit | Variable selon le modèle | Confidentialité, gratuité, hors ligne |
| OpenAI | Cloud | Paiement à l’usage | Rapide | Meilleure qualité globale |
| Anthropic | Cloud | Paiement à l’usage | Rapide | Réponses nuancées et détaillées |
| Groq | Cloud | Offre gratuite | Très rapide | Vitesse, offre gratuite |
| Google Gemini | Cloud | Offre gratuite | Rapide | Long contexte, multimodal |
| LM Studio | Local | Gratuit | Variable selon le modèle | Local avec gestion des modèles par interface graphique |
| OpenRouter | Cloud | Paiement à l’usage | Variable | Accès à des centaines de modèles |
| Claude (abonnement, Bêta) | CLI local | Inclus dans votre forfait Claude | Rapide | Utiliser votre propre connexion Claude Pro/Max, sans clé d’API |
| Antigravity (abonnement, Bêta) | CLI local | Inclus dans votre forfait Google AI | Rapide | Les modèles Gemini (et d’autres) via votre connexion Google, sans clé d’API |
| Codex (abonnement, Bêta) | CLI local | Inclus dans votre forfait ChatGPT | Rapide | Les modèles OpenAI via votre connexion ChatGPT, sans clé d’API |
| OpenCode (Bêta, Windows uniquement) | CLI local | Votre propre compte ou clé de fournisseur | Variable selon le modèle | Utiliser les comptes et les clés que vous avez déjà donnés à OpenCode |
| Personnalisé | Configurable | Variable | Variable | Serveurs auto-hébergés ou points de terminaison personnalisés |

### Choisir un fournisseur LLM {#choosing-an-llm-provider}

**Commencez avec Ollama** si vous voulez une aide de l’IA gratuite et privée. Installez Ollama, téléchargez un modèle, et NexQ s’y connecte automatiquement.

**Utilisez OpenAI (GPT-4o)** si vous voulez les suggestions de la meilleure qualité. GPT-4o fournit les réponses les plus précises et les mieux adaptées au contexte.

**Utilisez Groq** si vous voulez les réponses les plus rapides sans frais. L’offre gratuite de Groq avec des modèles Llama offre une inférence rapide et de bonne qualité.

**Utilisez Claude (abonnement, Bêta)** si vous payez déjà Claude Pro ou Max et voulez l’utiliser sans clé d’API. Voir le [guide de l’abonnement Claude](claude-subscription.md).

**Utilisez Antigravity ou Codex (abonnement, Bêta)** de la même façon si vous payez Google AI ou ChatGPT. Installez le CLI (Antigravity depuis antigravity.google, Codex avec `npm i -g @openai/codex`), connectez-vous une fois avec le bouton « Ouvrir un terminal pour se connecter » dans Paramètres > Fournisseurs LLM, puis choisissez-y des modèles Rapide et Approfondi. NexQ récupère la liste actuelle des modèles de chaque CLI à chaque démarrage. Les dossiers de notes et les serveurs MCP des Sources personnelles fonctionnent avec les trois. Antigravity et Codex ne lisent vos notes que par l’outil de notes en lecture seule de NexQ, et ils ne peuvent ni exécuter de commandes, ni écrire de fichiers, ni chercher sur le web. Les images jointes nécessitent Claude ou OpenCode.

Sous macOS, NexQ cherche Codex d’abord dans votre PATH, puis dans `~/.local/bin`, `/opt/homebrew/bin` et `/usr/local/bin` : il trouve donc aussi une installation standard quand vous ouvrez NexQ depuis le Finder ou le Dock. Une installation npm est lancée via le programme Codex natif contenu dans son paquet, si bien que Node n’a pas besoin non plus d’être dans le PATH.

**Utilisez OpenCode (Bêta, Windows uniquement)** si vous utilisez déjà [OpenCode](https://opencode.ai) avec vos propres comptes de fournisseur ou clés d’API.

- **Installer et se connecter.** NexQ est testé avec OpenCode 1.19.x et vous prévient si une autre version est installée : installez donc celle-là : `npm i -g opencode-ai@1.19`. Exécutez ensuite `opencode auth login` dans un terminal et choisissez un fournisseur. Une clé de fournisseur déjà définie sur ce PC, comme `GEMINI_API_KEY`, fonctionne aussi, et ce fournisseur vous facture alors à l’usage (NexQ l’indique à côté de ses modèles). Vos identifiants restent chez OpenCode : NexQ regarde seulement quels fournisseurs sont connectés, jamais les clés. Ouvrez ensuite Paramètres > Fournisseurs LLM, choisissez OpenCode et cliquez sur Vérifier la connexion. S’il affiche « OpenCode 1.19.x requis » ou « Choisir un modèle », voir [Dépannage](troubleshooting.md#opencode-says-pick-a-model).
- **Choisissez vous-même les modèles.** NexQ liste, à chaque démarrage, les modèles des fournisseurs auxquels vous êtes connecté, regroupés par fournisseur. Rien n’est choisi à votre place : choisissez un modèle Rapide et un modèle Approfondi. OpenCode exécute chaque modèle à son propre niveau d’effort : il n’y a donc aucun réglage d’effort.
- **Aucun modèle cloud gratuit.** OpenCode propose aussi quelques modèles gratuits sans connexion. NexQ ne les propose pas : [la page d’OpenCode sur ses modèles](https://opencode.ai/docs/console/models) réserve ses modèles gratuits à OpenCode lui-même, et indique que certains conservent ce que vous envoyez pour améliorer le modèle, ce qui ne convient pas à des transcriptions de réunions. Les modèles servis par OpenCode lui-même (OpenCode Zen) sont aussi exclus, car on ne peut pas distinguer leur offre gratuite de l’offre payante. Ils n’apparaissent pas dans NexQ même quand OpenCode les liste.
- **Votre configuration OpenCode reste à l’écart.** NexQ exécute OpenCode avec ses propres paramètres vides : votre configuration OpenCode, vos plugins, serveurs MCP, skills et sessions passées ne sont donc ni chargés ni modifiés. OpenCode ne conserve rien de votre réunion : ses sessions n’existent qu’en mémoire, donc aucun historique n’en est écrit nulle part. NexQ désactive tous les outils d’OpenCode, sauf son propre outil de notes en lecture seule et les serveurs MCP que vous avez autorisés sous Sources personnelles : OpenCode ne peut donc ni exécuter de commandes, ni écrire de fichiers, ni ouvrir de pages web pour NexQ. NexQ suppose une fenêtre de 128k pour ses modèles.
- **Ce qu’il ne peut pas encore faire.** Il ne peut pas demander avant d’exécuter un outil : les outils qui modifient des choses sont donc désactivés, comme avec Codex et Antigravity. Les images jointes ne fonctionnent que si votre modèle Rapide lit les images (un modèle texte seul est signalé dans la liste). Il ne fonctionne que sous Windows.

**Utilisez Anthropic (Claude)** si vous préférez des réponses nuancées et bien raisonnées, surtout pour des sujets complexes ou sensibles.

### Choisir un modèle pour le chat, les notes et le briefing {#choosing-a-model-for-chat-notes-and-the-brief}

Les réponses en direct utilisent le fournisseur que vous avez défini ci-dessus. Trois fonctions plus récentes peuvent en utiliser un autre : un modèle lent et soigneux pour les questions n’a ainsi pas à répondre en direct :

- Le **[chat de l’espace de travail](workspace-chat.md)** a un sélecteur **Modèle** dans chaque chat. Un nouveau chat démarre sur votre fournisseur et votre modèle actifs (sur votre modèle **Approfondi** si le fournisseur est un abonnement). La liste contient tous les fournisseurs que vous avez configurés, y compris un serveur personnalisé dès que son URL de base est enregistrée sous **Paramètres > Fournisseurs LLM > Personnalisé**, quel que soit le fournisseur actif. Si le serveur ne liste pas ses modèles, celui que vous avez utilisé en dernier avec lui est proposé.
- Les **[notes en direct et le briefing](live-notes-and-brief.md)** ont leur propre **Modèle** dans **Paramètres > Notes en direct et briefing**. Le choix par défaut, **Automatique**, nomme le modèle qu’il va utiliser et est recalculé avant chaque exécution : changer de fournisseur s’applique donc à l’exécution suivante. Avec un abonnement, c’est le niveau rapide du CLI. Avec OpenAI, Anthropic, Gemini ou Groq, c’est un petit modèle de la liste de votre fournisseur dès que cette liste est connue (récupérée en arrière-plan), sinon votre modèle actif. Avec OpenRouter, il est choisi selon le prix affiché. Avec Ollama, LM Studio ou un serveur personnalisé, c’est votre modèle actif : choisissez vous-même un modèle plus petit pour dépenser moins.
- Les **[suggestions de la mémoire](talking-points.md#memory)** ont aussi leur propre modèle, **Automatique** par défaut, tandis que le résumé rédigé après chaque réunion (**Rédiger un résumé après chaque réunion** dans **Paramètres > Général**) utilise le même modèle que l’onglet Résumé et lui envoie la transcription de cette réunion.

Aucune de ces fonctions ne bascule vers un autre fournisseur si le vôtre échoue. Elles indiquent ce qui a échoué et vous laissent choisir. Une réponse en direct passe toujours en premier : sur un serveur local (Ollama, LM Studio ou un serveur personnalisé local), elle peut interrompre une réponse de chat ou retenir des notes qui utilisent le même serveur.

Seuls les fournisseurs par abonnement et OpenCode (Claude, Codex, Antigravity, OpenCode) peuvent lire des dossiers et utiliser des outils dans un chat. Claude demande avant un outil qui pourrait modifier quelque chose (version 2.1.328 ou plus récente) ; Codex, Antigravity et OpenCode ne peuvent pas encore demander : ces outils sont donc désactivés pour eux. Les modèles par API et les modèles locaux répondent à partir des passages que NexQ trouve et ne peuvent pas utiliser d’outils.

## Local ou cloud : les compromis {#local-vs-cloud-tradeoffs}

| Critère | Local (Ollama, Whisper, LM Studio) | Cloud (OpenAI, Deepgram, Groq) |
|--------|--------------------------------------|--------------------------------|
| **Confidentialité** | Les données ne quittent jamais votre machine | Données envoyées aux serveurs du fournisseur |
| **Coût** | Gratuit | Offre gratuite ou paiement à l’usage |
| **Mise en place** | Télécharger et installer des modèles | Saisir une clé d’API |
| **Précision** | Bonne à excellente (selon le modèle) | Excellente |
| **Vitesse** | Dépend du matériel | Constamment rapide |
| **Hors ligne** | Fonctionne sans internet | Nécessite internet |
| **Ressources utilisées** | CPU/RAM élevés pendant l’inférence | Ressources locales minimales |

**Recommandation** : utilisez des fournisseurs cloud pour la meilleure expérience. Passez au local si la confidentialité est une exigence absolue ou si vous avez besoin de travailler hors ligne.

## Configurer Ollama (LLM local) {#setting-up-ollama-local-llm}

Ollama est le moyen le plus simple d’exécuter un LLM en local. NexQ le détecte automatiquement au démarrage.

1. Téléchargez et installez Ollama depuis [ollama.ai](https://ollama.ai)
2. Ouvrez un terminal et téléchargez un modèle :
   ```
   ollama pull llama3.2
   ```
3. Vérifiez que le modèle est disponible :
   ```
   ollama list
   ```
4. Lancez NexQ. Il détecte automatiquement Ollama à l’adresse `http://localhost:11434`
5. Ouvrez Paramètres > Fournisseurs LLM pour vérifier la connexion et sélectionner votre modèle

La première réponse peut prendre plus de temps pendant qu’Ollama charge le modèle ou réfléchit. Le chat peut continuer à tourner pendant que le serveur envoie des données. Si Ollama interrompt une réponse avant l’arrivée de tout texte, NexQ redemande une fois. S’il l’interrompt après l’apparition de texte, NexQ affiche une erreur. Les erreurs de connexion et de lecture restent visibles.

### La vérification de l’IA au démarrage d’une réunion {#the-ai-check-when-a-meeting-starts}

Quelques secondes après le début d’une réunion, NexQ envoie à l’IA sélectionnée une courte requête de test (« Reply with OK. ») en arrière-plan. Elle ne retarde jamais l’enregistrement ni la transcription, et n’envoie ni transcription, ni contenu de l’espace de travail, ni notes. Pour un modèle local dans Ollama ou LM Studio, la requête charge aussi le modèle en mémoire : la première vraie réponse arrive donc plus vite. Pour un fournisseur CLI par abonnement, NexQ vérifie la connexion à la place. Rien ne s’affiche quand l’IA répond.

Si l’IA ne répond pas, un message en donne la raison, par exemple qu’Ollama n’est pas lancé, avec un bouton pour ouvrir les paramètres de l’IA. Un modèle encore en cours de chargement affiche à la place une note plus discrète indiquant un chargement lent. Le message disparaît tout seul dès que l’IA répond, et vous pouvez le fermer à tout moment. Si aucune IA ni aucun modèle n’est encore choisi, la vérification est ignorée.

### Modèles Ollama recommandés {#recommended-ollama-models}

| Modèle | Taille | Qualité | Vitesse | Cas d’usage |
|-------|------|---------|-------|----------|
| llama3.2 (3B) | ~2 Go | Bonne | Rapide | Réponses rapides, matériel d’entrée de gamme |
| llama3.1 (8B) | ~4,7 Go | Très bonne | Moyenne | Meilleur équilibre entre qualité et vitesse |
| mistral (7B) | ~4 Go | Très bonne | Moyenne | Bonnes performances généralistes |
| gemma2 (9B) | ~5,4 Go | Très bonne | Moyenne | Bien pour le résumé |

## Configurer Whisper en local (STT local) {#setting-up-local-whisper-local-stt}

Whisper en local offre une transcription très précise sans envoyer d’audio dans le cloud.

1. Ouvrez Paramètres > Fournisseurs STT
2. Sélectionnez un moteur local pour les réunions en direct : **GigaAM Streaming**, **Sherpa-ONNX**, **ORT Streaming** ou **Parakeet TDT**. **whisper.cpp** peut aussi être choisi, mais seul son modèle tiny peut suivre sur un PC rapide. Base et les plus grands sont marqués **Fichiers uniquement sur la plupart des PC**. Ils restent sélectionnables, et **Vérifier la vitesse sur ce PC** vous dit si le vôtre suit
3. Cliquez sur **Télécharger le modèle** et choisissez une taille de modèle :

| Modèle | Taille | Précision | Vitesse | RAM requise |
|-------|------|----------|-------|-------------|
| tiny | ~75 Mo | Moyenne | Très rapide | ~1 Go |
| base | ~150 Mo | Bonne | Rapide | ~1 Go |
| small | ~500 Mo | Bonne | Moyenne | ~2 Go |
| medium | ~1,5 Go | Très bonne | Lente | ~4 Go |
| large-v3 | ~3 Go | Excellente | Très lente | ~8 Go |

4. Attendez la fin du téléchargement
5. Sélectionnez le modèle dans la liste déroulante du fournisseur STT
6. Testez avec les indicateurs de niveau audio pour vérifier la transcription

**Astuce** : commencez avec le modèle `small` pour un bon équilibre entre précision et vitesse. Passez à `large-v3` si la précision est critique et que votre matériel peut le supporter.

### GigaAM Streaming (russe et anglais) {#gigaam-streaming-russian-and-english}

GigaAM Streaming est un moteur local qui écrit des mots en russe et en anglais pendant que les gens parlent. Son audio ne quitte jamais votre PC.

1. Ouvrez Paramètres > Fournisseurs STT et sélectionnez **GigaAM Streaming**.
2. Téléchargez le modèle (environ 250 Mo, une seule fois). NexQ le vérifie à l’aide d’une somme de contrôle fixe et le garde dans son propre dossier de modèles ; le moteur ne fonctionne que lorsque ses cinq fichiers sont tous présents.
3. Dans Audio et appareils, choisissez **GigaAM Streaming** pour un côté et réglez la langue de ce côté sur le russe ou l’anglais. La détection automatique n’est pas disponible pour lui, et NexQ vous avertit pour toute autre langue.
4. Chaque côté qui utilise GigaAM a son propre **Intervalle de traitement** : 160 ms (par défaut), 320 ms ou 640 ms. Il détermine la quantité d’audio que le moteur lit à chaque étape : un intervalle plus long met donc le texte à jour moins souvent. Le délai réel dépend aussi de la vitesse de votre PC. Le modifier pendant une réunion redémarre la capture audio.

Le modèle est GigaAM v4 de Salute Devices sous licence MIT, dans un export ONNX INT8 tiers (voir les [mentions tierces](../../THIRD_PARTY_NOTICES.md)). La ligne du modèle dans la liste des modèles indique sa licence et les chiffres de précision publiés par ses auteurs.

### Les résultats des modèles locaux sur de l’audio réel {#how-the-local-models-did-on-real-audio}

Ces chiffres ont été mesurés par NexQ le 4 décembre 2026 avec le propre pipeline en direct de NexQ (détection de voix, segments de 15 secondes, même décodeur), sur un PC de bureau rapide (AMD Ryzen 9 9950X3D2, 16 cœurs), CPU seul, avec les modèles que NexQ télécharge. Un portable est plus lent : considérez donc les chiffres de vitesse comme le meilleur cas. Ce ne sont pas les chiffres de précision publiés par les auteurs des modèles (ceux-ci figurent dans la liste des modèles). Le WER est la part des mots de référence qui sont faux ou manquants : plus il est bas, mieux c’est.

**Anglais de type réunion** issu de l’[AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/) (CC BY 4.0), mixage des casques, avec les transcriptions manuelles du corpus comme référence. Les quatre intervenants sont évalués, y compris la parole qui se chevauche : ces WER sont donc plus élevés que pour de la parole lue et propre.

| Modèle | WER ES2008a (17 min) | WER IS1009a (14 min) | Vitesse, 4 threads (temps de décodage / durée de l’audio) | Mémoire max. |
| --- | --- | --- | --- | --- |
| Parakeet TDT 0.6B v3 | 21,7 % | 31,7 % | 0,14 à 0,18 | 1,2 Go |
| Orukeet | 19,3 % | 22,6 % | 0,09 à 0,12 | 1,2 Go |
| GigaAM Streaming (160, 320 ou 640 ms) | 15,7 %, 15,0 %, 16,0 % | non mesuré | 0,03 à 0,11 | 0,4 Go |

Sur le réseau de microphones à champ lointain d’ES2008a, Parakeet v3 et Orukeet sont à égalité (34,4 %). Avec deux threads (deux côtés en même temps), ES2008a tourne à 0,18 (Parakeet v3) et 0,14 (Orukeet), toujours bien plus vite que le temps réel. GigaAM n’a été mesuré que sur ES2008a.

**Russe** issu de [FLEURS](https://huggingface.co/datasets/google/fleurs) russe, jeu de test (CC BY 4.0) : 194 phrases, environ 3 900 mots, parole lue.

| Modèle | WER | Vitesse (temps de décodage / durée de l’audio) | Premier texte après le début de la parole | Mémoire max. |
| --- | --- | --- | --- | --- |
| GigaAM Streaming, 160 ms | 5,5 % | 0,10 | 0,65 s (médiane) | 0,54 Go |
| GigaAM Streaming, 320 ms | 5,0 % | 0,07 | 0,76 s | 0,54 Go |
| GigaAM Streaming, 640 ms | 4,7 % | 0,06 | 0,95 s | 0,54 Go |
| Parakeet TDT 0.6B v3 | 11,5 % | 0,13 | | 1,2 Go |
| Orukeet | 12,0 % | 0,11 | | 1,2 Go |

Les temps du premier texte proviennent d’une exécution de 20 phrases jouées à vitesse réelle (donc une réunion en direct) : premiers mots après le début de la parole, avec la ligne terminée environ 0,3 à 0,5 s après la fin de la phrase. Dans cette exécution, GigaAM a utilisé en moyenne environ 0,7 (160 ms), 0,4 (320 ms) et 0,2 (640 ms) d’un cœur de CPU. Cette exécution est petite : son WER n’est donc qu’une vérification approximative. Les nombres écrits en chiffres comptent comme des erreurs quand la référence les écrit en lettres (environ 2 % des mots).

Ce que cela signifie en pratique :

- **Orukeet face à Parakeet v3** : sur de l’audio de réunion, Orukeet manque moins de mots, produit moins de lignes presque vides et est environ 30 % plus rapide. Sur le russe, ils sont proches.
- **Texte perdu** : NexQ découpe une longue période de parole en morceaux de 15 secondes au plus. Sur les 15 découpes de ce type des deux réunions, aucune n’a perdu de texte pour l’un ou l’autre modèle. Les fichiers INT8 des deux modèles peuvent parfois écrire presque rien pendant quelques secondes de parole claire, quel que soit le découpage. NexQ décode désormais à nouveau un tel morceau avec un cadrage légèrement différent, ce qui a réduit le WER de Parakeet v3 de 1,2 et 0,9 point sur les deux réunions (mesuré à nouveau sur le code 3.4.0) et n’a rien changé pour Orukeet. Seul le morceau qui devient une ligne finale est décodé à nouveau ; la ligne provisoire affichée pendant que quelqu’un parle encore n’est jamais retentée. Cela ne rattrape pas tous les cas : une phrase manquante reste donc possible.
- **GigaAM** est le modèle le plus précis ici pour le russe, et a aussi fait mieux que les modèles Parakeet sur l’unique réunion en anglais testée. Il ne fonctionne que pour le russe et l’anglais.

## Configurer les fournisseurs cloud (clés d’API) {#setting-up-cloud-providers-api-keys}

Tous les fournisseurs cloud demandent une clé d’API. Voici où les obtenir :

| Fournisseur | Obtenir une clé d’API | Tableau de bord |
|----------|-------------|-----------|
| Deepgram | [deepgram.com](https://deepgram.com) | Console > API Keys |
| Groq | [groq.com](https://groq.com) | Console > API Keys |
| Cartesia | [play.cartesia.ai](https://play.cartesia.ai/keys) | API Keys |
| OpenAI | [platform.openai.com](https://platform.openai.com) | API Keys |
| Anthropic | [console.anthropic.com](https://console.anthropic.com) | API Keys |
| Google Gemini | [aistudio.google.com](https://aistudio.google.com) | Get API Key |
| OpenRouter | [openrouter.ai](https://openrouter.ai) | Keys |
| Azure Speech | [portal.azure.com](https://portal.azure.com) | Cognitive Services > Speech |
| Azure MAI Streaming | [Portail Azure](https://portal.azure.com/) | Ressource Speech > Clés et point de terminaison ; voir les [étapes de configuration](#set-up-azure-mai-streaming) |

### Saisir les clés d’API dans NexQ {#entering-api-keys-in-nexq}

1. Ouvrez les Paramètres (`Ctrl+,`)
2. Allez à la section du fournisseur (STT ou LLM)
3. Sélectionnez le fournisseur dans la liste déroulante
4. Collez votre clé d’API dans le champ Clé d’API
5. Cliquez sur **Tester la connexion** pour vérifier
6. La clé est stockée de façon sécurisée dans le **Gestionnaire d’informations d’identification de Windows**, pas dans des fichiers de configuration ni en clair

### Sécurité des clés d’API {#api-key-security}

- Les clés sont stockées dans le Gestionnaire d’informations d’identification de Windows, limitées à votre compte utilisateur Windows
- Les clés persistent d’une mise à jour de l’application à l’autre
- Pour supprimer une clé : Paramètres > Fournisseur > Supprimer la clé d’API
- Vous pouvez aussi gérer les clés via Paramètres Windows > Gestionnaire d’informations d’identification
- Désinstaller NexQ sous Windows conserve vos clés, sauf si vous cochez **Also delete my meetings, recordings, settings and API keys** dans le désinstalleur

## Toute API compatible OpenAI (exemple de DeepSeek) {#any-openai-compatible-api-deepseek-example}

Le fournisseur Personnalisé fonctionne avec tout service qui suit l’API OpenAI, pas seulement avec des serveurs locaux. DeepSeek en est un exemple :

1. Ouvrez Paramètres > Fournisseurs LLM et choisissez **Personnalisé**.
2. Réglez l’**URL de base** sur `https://api.deepseek.com`. NexQ ajoute lui-même `/chat/completions` et `/models` : ne les incluez pas.
3. Réglez **Type d’authentification** sur **Jeton Bearer** et collez votre clé d’API dans le champ **Jeton**. Les API cloud refusent les requêtes sans lui (un 401 ou 403 renvoyé par **Tester la connexion** signifie en général que ce réglage est incorrect).
4. Cliquez sur **Tester la connexion**, puis sur **Charger les modèles** et choisissez un modèle dans la liste.
5. Cliquez sur **Utiliser Personnalisé pour les réponses de l’IA**.

Les mêmes étapes valent pour d’autres services compatibles OpenAI : utilisez l’URL de base indiquée dans la documentation du service. Si vous préférez une seule clé pour de nombreux modèles, choisissez plutôt le fournisseur **OpenRouter** au lieu de Personnalisé.

## Conseils {#tips}

- **Mélangez les fournisseurs.** Vous pouvez utiliser des fournisseurs STT différents pour les canaux « Vous » et « Autres », et un autre fournisseur LLM pour l’aide de l’IA. Par exemple : Web Speech API pour le micro, Deepgram pour l’audio du système, et Ollama pour le LLM.
- **Commencez avec les options gratuites.** Web Speech API (STT) + Ollama (LLM) donne une configuration pleinement fonctionnelle sans aucun coût.
- **Testez la connexion avant les réunions.** Cliquez toujours sur Tester la connexion après avoir configuré un nouveau fournisseur pour repérer tôt les problèmes de configuration.
- **Surveillez la consommation des fournisseurs payants.** Les fournisseurs cloud facturent à l’usage. Consultez régulièrement votre tableau de bord pour éviter les coûts imprévus.
- **Groq propose des offres gratuites pour le STT comme pour le LLM.** C’est la meilleure option si vous voulez la précision du cloud sans payer.

## Étapes suivantes {#next-steps}

- [Guide de configuration audio](audio-setup.md) : configurer les appareils audio pour une capture optimale
- [Utiliser Context Intelligence (RAG)](rag-context.md) : enrichir les réponses de l’IA avec vos documents
- [Guide de configuration](configuration.md) : options détaillées de configuration des fournisseurs
- [Premiers pas](getting-started.md) : parcours de configuration rapide
