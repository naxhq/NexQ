---
sourceHash: 3587ee5b146e
sidebarLabel: Premiers pas
description: Installez NexQ sous Windows, Mac ou Linux, suivez la configuration du premier lancement et démarrez votre première réunion avec transcription et aide de l’IA.
---

# Premiers pas avec NexQ {#getting-started-with-nexq}

NexQ est un assistant de réunion IA et un copilote d’entretien en temps réel pour Windows, avec une bêta pour macOS et une bêta pour Linux. C’est une application de bureau avec transcription en temps réel, aide de l’IA et un overlay toujours au premier plan que vous pouvez utiliser pendant les réunions.

## Configuration requise {#system-requirements}

- Windows 10 ou Windows 11
- macOS (bêta, Apple Silicon) : macOS 12.3 ou ultérieur
- Linux (bêta, x86_64) : Ubuntu 24.04 ou ultérieur, Debian 13 ou ultérieur, Fedora 40 ou ultérieur (glibc 2.39 ou plus récent), avec PipeWire pour l’autre côté de l’appel et un Secret Service comme GNOME Keyring ou KWallet pour vos clés d’API
- 8 Go de RAM au minimum (16 Go recommandés pour la reconnaissance vocale et les LLM locaux)
- Un microphone pour la capture de la voix
- Une connexion Internet (pour les fournisseurs cloud de reconnaissance vocale et de LLM) ou des modèles locaux installés

## Installation {#installation}

### 1. Télécharger l’installateur {#1-download-the-installer}

Téléchargez le dernier installateur `.exe` depuis la page [GitHub Releases](https://github.com/naxhq/NexQ/releases). Le fichier s’appelle `NexQ_x.x.x_x64-setup.exe`.

### 2. Lancer l’installateur {#2-run-the-installer}

Double-cliquez sur le fichier `.exe` téléchargé. Un avertissement Windows SmartScreen peut s’afficher, car l’application n’est pas encore signée.

**Si Windows SmartScreen s’affiche :**

1. Cliquez sur **« Informations complémentaires »** (le lien texte, pas le bouton)
2. Cliquez sur **« Exécuter quand même »**

L’installateur utilise NSIS et s’installe par utilisateur (aucun droit d’administrateur n’est requis). L’emplacement par défaut est `%LOCALAPPDATA%\NexQ`.

### Linux (bêta) {#linux-beta}

Téléchargez l’AppImage, le `.deb` ou le `.rpm` depuis la même page des versions. Pour l’AppImage, exécutez `chmod +x NexQ_*.AppImage`, puis lancez-la. Seule l’AppImage se met à jour toute seule ; une installation `.deb` ou `.rpm` se met à jour quand vous installez le paquet plus récent. L’écoute d’une seule application n’est pas encore disponible sous Linux. Les [captures d’écran et le texte à l’écran](keyboard-shortcuts.md#screenshots-and-screen-text-on-macos-and-linux) fonctionnent, et la lecture de texte nécessite Tesseract. Ce que la [détection des réunions](meeting-detection.md#macos-and-linux) reconnaît dépend de votre bureau. Masquer NexQ du partage d’écran fonctionne sur KDE Plasma 6.6 ou ultérieur sous Wayland ([autres bureaux](troubleshooting.md#hide-from-screen-share-on-linux)).

### 3. Premier lancement {#3-first-launch}

Après l’installation, NexQ démarre automatiquement. La première fois, une courte configuration vous guide pour l’audio, le moteur vocal et le modèle d’IA (voir [La configuration du premier lancement](#the-first-run-setup)). Vous verrez :

- **La fenêtre du lanceur** : vos espaces de travail : réunions, un chat qui les couvre, les fichiers que l’IA peut utiliser, et les paramètres. Elle s’ouvre en 1180x740 (plus petite sur un petit écran) et retient sa taille et son emplacement. Voir [Espaces de travail](workspaces.md)
- **L’icône de la zone de notification** : NexQ vit dans la zone de notification de votre barre des tâches ; fermer la fenêtre la masque dans cette zone au lieu de quitter. Cliquez sur l’icône pour ramener NexQ

## La configuration du premier lancement {#the-first-run-setup}

La configuration est d’abord locale. **Rien n’est envoyé à un service en ligne tant que vous ne cliquez pas dessus.** Sans réglages enregistrés, NexQ démarre avec Parakeet, un modèle vocal qui tourne sur votre propre PC, pour Vous (votre microphone) comme pour Autres (l’autre côté).

1. **Bienvenue.** NexQ cherche Ollama et LM Studio uniquement sur ce PC. Rien ne quitte votre ordinateur.
2. **Audio.** Choisissez votre microphone et les haut-parleurs ou la sortie par laquelle l’appel sort. **Détecter les sources automatiquement** écoute brièvement chaque appareil et choisit ceux qui ont du son. Il ne garde rien.
3. **Reconnaissance vocale.** La carte du haut est **Sur ce PC (recommandé)**. **Télécharger 466 Mo** récupère Parakeet TDT 0.6B v3 (25 langues, le plus précis). Le choix plus petit est **Parakeet 110M** (anglais, 100 Mo). Vous voyez la progression, et **Annuler** l’arrête et supprime la partie déjà reçue. En cas d’échec, **Réessayer** repart de zéro. Vous pouvez passer à l’étape suivante pendant le téléchargement. Sous la carte, **Ou envoyer l’audio à un service en ligne** liste les moteurs en ligne. Chacun indique où va votre audio, Web Speech compris. En choisir un est un clic que vous faites volontairement.
4. **Modèle d’IA.** Choisissez Ollama ou LM Studio s’ils tournent sur ce PC, une connexion par abonnement comme Claude Code ou OpenCode, ou un fournisseur en ligne avec votre propre clé.
5. **Prêt.** La dernière étape montre ce que chaque côté utilisera. Si un côté est encore en **Configuration requise** (par exemple le modèle n’est pas encore téléchargé), **Démarrer la réunion** est désactivé, et une note dessous dit ce qui manque. **Retourner à l’étape vocale** vous y ramène. **Passer** à l’étape vocale garde cet état, pour que vous puissiez terminer plus tard dans Paramètres > Fournisseurs STT.

Les réglages que vous avez enregistrés dans une version antérieure ne sont jamais modifiés par la configuration ni par une mise à jour.

## Configuration rapide {#quick-setup}

![Panneau des paramètres généraux](../../website/public/screenshots/docs/settings-general.webp)

Ouvrez les Paramètres (cliquez sur l’icône d’engrenage ou appuyez sur `Ctrl+,`) pour accéder à toutes les options de configuration. Le panneau des paramètres généraux est affiché ci-dessus.

### Configurer un fournisseur de reconnaissance vocale {#configure-a-speech-to-text-provider}

NexQ a besoin d’un fournisseur STT pour transcrire l’audio. Le moyen le plus rapide de commencer :

**Option A : sur ce PC, gratuit et privé (recommandé)**

1. Ouvrez les Paramètres (cliquez sur l’icône d’engrenage ou appuyez sur `Ctrl+,`)
2. Allez dans **Fournisseurs STT**, sélectionnez **Parakeet TDT**, téléchargez le modèle (une seule fois, 466 Mo) et cliquez sur **Activer**
3. Allez dans **Audio et appareils > Préréglages** et choisissez **Local uniquement (Parakeet)**. Il est marqué **Recommandé** : Parakeet pour Vous et pour Autres, hors ligne une fois téléchargé

Le préréglage ne fait qu’enregistrer les réglages ; il ne télécharge pas le modèle à votre place. **Gratuit** est l’autre choix sans clé : Web Speech pour Vous (l’audio de votre microphone part vers un service en ligne) et Parakeet pour Autres.

Web Speech ne peut être utilisé que par une seule partie, et seulement avec un microphone. Pour « Autres » (l’audio du système), choisissez un modèle local ou un fournisseur cloud comme Deepgram.

**Option B : Deepgram ou Groq (en ligne, grande précision)**

Le préréglage **Meilleure qualité (en ligne)** utilise Deepgram pour Autres. Votre audio part vers les serveurs de Deepgram.

1. Ouvrez Paramètres > Fournisseurs STT
2. Sélectionnez **Deepgram** ou **Groq**
3. Saisissez votre clé d’API (obtenez-en une sur [deepgram.com](https://deepgram.com) ou [groq.com](https://groq.com))
4. Cliquez sur **Tester la connexion** pour vérifier

### Configurer un fournisseur de LLM {#configure-an-llm-provider}

NexQ utilise un LLM pour générer l’aide de l’IA pendant les réunions. L’option locale la plus simple :

**Option A : Ollama (local, gratuit, privé)**

1. Installez [Ollama](https://ollama.ai) sur votre machine
2. Téléchargez un modèle : `ollama pull llama3.2` (ou n’importe quel modèle de votre choix)
3. NexQ détecte Ollama automatiquement au démarrage : aucune configuration nécessaire
4. Ouvrez Paramètres > LLM pour vérifier la connexion et sélectionner votre modèle

**Option B : OpenAI, Anthropic ou Groq (cloud)**

1. Ouvrez Paramètres > LLM
2. Sélectionnez votre fournisseur
3. Saisissez votre clé d’API
4. Sélectionnez un modèle dans la liste déroulante
5. Cliquez sur **Tester la connexion** pour vérifier

## Démarrer votre première réunion {#start-your-first-meeting}

1. **Sélectionnez les appareils audio** : dans le lanceur, choisissez votre microphone (pour « Vous ») et la sortie audio du système (pour « Autres » / les participants distants)
2. **Appuyez sur Démarrer la réunion**, ou utilisez le raccourci clavier `Ctrl+M`. Le bouton ouvre une petite boîte de dialogue où vous confirmez le mode audio, l’espace de travail et le scénario. `Ctrl+M` démarre aussitôt dans votre espace de travail par défaut
3. La **fenêtre overlay** apparaît (toujours au premier plan, 500x700) et affiche :
   - La transcription en direct avec les étiquettes des intervenants (Vous / Autres)
   - Le panneau d’aide de l’IA avec des suggestions contextuelles
4. **Appuyez sur Space** pendant la réunion pour déclencher Aider sur la conversation en cours
5. **Appuyez de nouveau sur Ctrl+M** pour terminer la réunion

La réunion est enregistrée automatiquement avec la transcription complète, les interactions avec l’IA et le résumé. Ouvrez-la depuis la liste pour la lire. Le menu **IA** des détails de la réunion propose **Générer le résumé** (**Régénérer le résumé** quand il y en a un), **Extraire les tâches** et **Suggérer des signets**. Ils sont grisés tant que la réunion n’a pas de transcription.

Dans les détails de la réunion, **Mots** compte chaque caractère chinois et chaque kana japonais individuellement, car ces langues ne mettent pas d’espaces entre les mots. Les autres textes, y compris le coréen, sont comptés en mots séparés par des espaces. La ponctuation seule n’est pas comptée. **Débit** et les pourcentages d’intervenants de l’en-tête utilisent les mêmes décomptes.

## Afficher votre calendrier {#show-your-calendar}

NexQ peut lire votre calendrier pour qu’une réunion porte le nom de son événement et que l’écran d’accueil affiche votre prochaine réunion avec un bouton **Rejoindre**. Vous collez un lien secret, sans connexion. Voir [Calendrier](calendar.md).

## Ajouter vos propres fichiers {#add-your-own-files}

Pour donner à l’IA votre CV, vos notes ou votre support de cours, ouvrez l’espace de travail que vous utiliserez (vous commencez avec **Général**) et cliquez sur **Ajouter** dans la **Bibliothèque** à droite. Ajoutez des fichiers, un dossier ou un outil, ou collez du texte. Après quelques réunions, vous pouvez poser des questions sur l’ensemble dans le chat de l’espace de travail. Voir [Espaces de travail](workspaces.md) et [Chat de l’espace de travail](workspace-chat.md).

## Étapes suivantes {#next-steps}

- [Guide du copilote d’entretien](interview-copilot.md) : utilisez NexQ comme assistant d’entretien en temps réel
- [Guide de l’assistant de cours](lecture-assistant.md) : transcrivez et étudiez à partir de cours
- [Guide de configuration audio](audio-setup.md) : configuration détaillée des appareils audio et dépannage
- [Guide des fournisseurs d’IA](ai-providers.md) : comparez tous les fournisseurs STT et LLM pour trouver le meilleur choix
- [Espaces de travail](workspaces.md) : gardez à part les réunions, les chats et les fichiers de chaque emploi, client ou cours
- [Chat de l’espace de travail](workspace-chat.md) : posez des questions sur les réunions et les fichiers d’un espace de travail
- [Disposition de la fenêtre de réunion](meeting-layout.md) : choisissez et organisez les panneaux
- [Détection des réunions](meeting-detection.md) : démarrez et terminez les réunions quand une application d’appel le fait
- [Calendrier](calendar.md) : nommez les réunions d’après leur événement et voyez la suivante
- [Ajouter une réunion à partir d’un enregistrement](import-recordings.md) : transformez un enregistrement de téléphone ou de vidéo en réunion passée
- [Versions de transcription](transcript-versions.md) : transcrivez à nouveau une réunion enregistrée et comparez les résultats
- [Statistiques](stats.md) : heures, jours chargés, qui a parlé et à quelle vitesse vous parlez
- [Points à aborder](talking-points.md) : des notes que vous lisez pendant un appel, avec suivi de la voix
- [Notes en direct et briefing](live-notes-and-brief.md) : des notes écrites pour vous pendant que vous parlez
- [Mémoire](memory.md) : des faits qu’un espace de travail garde, avec un lien vers le moment d’origine
- [La Bibliothèque](library.md) : documents, dossiers et outils, et les pastilles Connaissances et Outils
- [Utiliser Context Intelligence (RAG)](rag-context.md) : chargez des documents pour des réponses enrichies par l’IA
- [Guide de configuration](configuration.md) : configuration complète des fournisseurs et options de réglage
- [Raccourcis clavier](keyboard-shortcuts.md) : référence complète des raccourcis
- [Dépannage](troubleshooting.md) : problèmes courants et solutions
