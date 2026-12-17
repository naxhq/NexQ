---
sourceHash: efd568efe33c
sidebarLabel: Assistant de cours
description: Transcrivez un cours en direct avec NexQ : signets, sujets, tâches extraites, révision avec l’IA et export de vos notes, en présentiel ou en visio.
---

# Utiliser NexQ comme assistant de cours {#how-to-use-nexq-as-your-lecture-assistant}

![Overlay de l’assistant de cours NexQ](../../website/public/screenshots/Lecture.png)

NexQ peut transcrire des cours en temps réel, détecter automatiquement les sujets et extraire les tâches, et vous laisser marquer les moments clés avec des signets pour les revoir plus tard.

## Prérequis {#prerequisites}

- NexQ installé et lancé ([Premiers pas](getting-started.md))
- Un fournisseur STT configuré ([Guide des fournisseurs d’IA](ai-providers.md))
- Un fournisseur de LLM configuré ([Guide des fournisseurs d’IA](ai-providers.md))

## Préparer les cours {#setting-up-for-lectures}

### 1. Choisir votre fournisseur STT {#1-choose-your-stt-provider}

Ouvrez Paramètres (`Ctrl+,`) > Fournisseurs STT :

- **Web Speech API** : recommandé pour les cours. Il est gratuit, gère bien les longues sessions (plus de 2 heures) et offre une transcription continue en temps réel sans limite de session.
- **Groq** : plus précis que Web Speech API, offre gratuite disponible. Convient aux cours plus courts ou quand la précision compte.
- **Deepgram** : la plus grande précision en streaming temps réel. Idéal quand vous avez besoin d’une transcription fiable d’un contenu technique.

### 2. Choisir votre fournisseur de LLM {#2-choose-your-llm-provider}

Ouvrez Paramètres > Fournisseurs LLM :

- **Ollama** (local, gratuit) : fonctionne bien pour résumer un cours et générer des questions
- **N’importe quel fournisseur cloud** : OpenAI, Anthropic, Groq ou Gemini conviennent tous. Choisissez selon vos préférences et votre budget.

### 3. Sélectionner le scénario Cours {#3-select-the-lecture-scenario}

Dans les Paramètres de NexQ, sélectionnez le scénario **Cours**. Il règle l’IA sur le contenu pédagogique : résumé, extraction des concepts clés et aide utile pour les études.

## Configuration audio pour les cours {#audio-setup-for-lectures}

La configuration audio dépend de la nature du cours : en présentiel ou virtuel.

### Cours en présentiel {#in-person-lectures}

- Démarrez la réunion en mode **En présentiel** et choisissez le microphone sous **Microphone de la salle** (le microphone de votre ordinateur portable ou un microphone externe). Voir [Réunions en présentiel](audio-setup.md#in-person-meetings)
- Votre configuration pour les réunions en ligne reste inchangée
- Asseyez-vous assez près pour que le microphone capte clairement l’enseignant
- Un microphone USB externe améliore nettement la qualité de capture dans les grandes salles

### Cours virtuels (Zoom, Teams, Google Meet) {#virtual-lectures-zoom-teams-google-meet}

- NexQ capture automatiquement l’audio du système via le loopback WASAPI
- Réglez le **canal « Autres »** sur le périphérique de sortie audio qu’utilise votre application de réunion
- L’audio de l’enseignant est capturé via l’audio du système : aucune configuration supplémentaire n’est nécessaire
- Réglez le canal « Vous » sur votre micro si vous voulez capturer vos propres questions

Voir le [Guide de configuration audio](audio-setup.md) pour la configuration détaillée des appareils.

## Pendant le cours {#during-the-lecture}

### Transcription en temps réel {#real-time-transcription}

Démarrez la réunion avec `Ctrl+M` avant le début du cours. NexQ transcrit en continu avec des étiquettes d’intervenant (« Vous » et « Autres »).

### Marquer les moments clés avec des signets {#bookmarking-key-moments}

Quand l’enseignant dit quelque chose d’important :

- Cliquez sur le **bouton de signet** dans l’overlay pour marquer le moment présent
- Les signets sont horodatés et liés à la position dans la transcription
- Utilisez les signets pour repérer les définitions clés, les dates importantes, les indications sur l’examen ou tout ce que vous voulez revoir

### Détection des sujets {#topic-detection}

NexQ découpe automatiquement le cours en sujets au fil de la conversation. Chaque section de sujet reçoit un titre fondé sur le contenu abordé, ce qui facilite la navigation dans la transcription par la suite.

### Extraction des tâches {#action-item-extraction}

NexQ guette le contenu qui appelle une action et l’extrait automatiquement :

- Devoirs à rendre
- Lectures à faire
- Échéances de projets
- Dates et sujets d’examen
- Recommandations d’étude

### Aide de l’IA pendant le cours {#ai-assistance-during-the-lecture}

- Appuyez sur **Space** pour obtenir un résumé instantané de l’IA sur ce qui vient d’être discuté
- Appuyez sur **4** (Récapitulatif) pour un résumé continu de tout le cours jusqu’ici
- Appuyez sur **3** (Suivi) pour générer des questions de révision à partir du contenu
- Appuyez sur **5** (Demander) pour poser à l’IA n’importe quelle question sur le contenu du cours

## Après le cours {#after-the-lecture}

### Relire la transcription {#review-the-transcript}

Ouvrez le lanceur pour accéder au compte rendu complet de la réunion :

1. **Parcourez les moments avec signet** : allez directement aux passages que vous avez jugés importants
2. **Naviguez par sujet** : utilisez les sections de sujets générées automatiquement pour retrouver un contenu précis
3. **Relisez les tâches** : consultez la liste extraite des devoirs, des échéances et des tâches

### Utiliser l’IA pour étudier {#use-ai-for-study}

- Sélectionnez une section de la transcription et demandez à l’IA de la **résumer**
- Utilisez **Demander** pour vous interroger sur la matière
- Générez des **questions de suivi** pour approfondir votre compréhension

### Exporter les notes {#export-notes}

- Copiez la transcription complète ou des sections choisies
- Les tâches et les signets sont inclus dans l’export
- Utilisez les notes exportées comme guide d’étude

Les noms de fichier d’export suggérés conservent le texte Unicode du titre de votre réunion, y compris le chinois, le japonais et le coréen. Les caractères invalides dans un nom de fichier sont supprimés ; un résultat vide utilise `meeting`.

## Conseils {#tips}

- **Pour les longs cours (plus de 2 heures)**, utilisez Web Speech API. Il gère les sessions prolongées sans expiration de session ni souci de coût d’API.
- **Ajoutez beaucoup de signets.** Il est plus facile de revoir trop de signets que de manquer quelque chose d’important. Vous pouvez toujours supprimer ceux qui ne servent à rien plus tard.
- **Chargez les supports de cours via le RAG.** Avant le cours, chargez votre programme, des extraits du manuel ou les notes des cours précédents dans la Bibliothèque d’un [espace de travail](workspaces.md) dédié au cours. L’IA peut alors s’y référer pour répondre à vos questions. Après quelques cours, le [chat de l’espace de travail](workspace-chat.md) peut répondre sur l’ensemble. Voir [Utiliser Context Intelligence (RAG)](rag-context.md).
- **Relisez le jour même.** Les transcriptions sont plus utiles quand on les relit pendant que le contenu est encore frais. Utilisez le résumé de l’IA pour créer des notes d’étude condensées.
- **Pour les cours en présentiel**, un microphone USB externe placé à l’avant de la salle capte un son nettement meilleur que le micro d’un ordinateur portable.

## Étapes suivantes {#next-steps}

- [Guide de configuration audio](audio-setup.md) : optimisez la capture du micro et de l’audio du système
- [Utiliser Context Intelligence (RAG)](rag-context.md) : chargez les supports de cours comme contexte pour l’IA
- [Guide des fournisseurs d’IA](ai-providers.md) : comparez les fournisseurs pour la meilleure transcription de cours
- [Raccourcis clavier](keyboard-shortcuts.md) : référence complète des raccourcis
