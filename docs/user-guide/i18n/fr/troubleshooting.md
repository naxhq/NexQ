---
sourceHash: 45350f01d3ac
sidebarLabel: Dépannage
description: Solutions aux problèmes courants de NexQ : installation, audio, STT, LLM, overlay, performances, données, et journaux pour un rapport de bug.
---

# Dépannage {#troubleshooting}

Problèmes courants de NexQ et leurs solutions. Pour des instructions de configuration détaillées, consultez le [Guide de configuration audio](audio-setup.md) et le [Guide des fournisseurs d’IA](ai-providers.md).

Vous signalez un bug ? Commencez par [Collecter les journaux pour un rapport de bug](#collecting-logs-for-a-bug-report).

## Problèmes d’installation {#installation-issues}

### Avertissement Windows SmartScreen {#windows-smartscreen-warning}

**Problème** : Windows affiche « Windows a protégé votre ordinateur » au lancement de l’installateur.

**Solution** : cela se produit parce que l’application n’est pas encore signée numériquement. Vous pouvez continuer sans risque :

1. Cliquez sur **« Informations complémentaires »** (le petit lien sous le message d’avertissement)
2. Cliquez sur **« Exécuter quand même »**

Cela n’apparaît qu’à la première installation. Les lancements suivants ne déclenchent pas SmartScreen.

### L’installateur ne se lance pas {#installer-fails-to-run}

**Problème** : l’installateur ne démarre pas ou plante immédiatement.

**Solution** :
- Vérifiez que vous avez téléchargé la bonne architecture (x64)
- Essayez de faire un clic droit sur l’installateur et de choisir « Exécuter en tant qu’administrateur »
- Vérifiez que votre version de Windows est 10 ou plus récente
- Désactivez temporairement l’antivirus s’il bloque l’installateur

## Problèmes audio {#audio-issues}

### Aucun audio détecté {#no-audio-detected}

**Problème** : les indicateurs de niveau audio n’affichent aucune activité, ou la transcription n’affiche rien.

**Solution** :

1. **Vérifiez le choix des appareils** : ouvrez Paramètres > Audio et appareils et vérifiez que les bons appareils sont sélectionnés pour « Vous » (micro) et « Autres » (audio du système)
2. **Testez les appareils** : cliquez sur le bouton **Tester** à côté de chaque appareil pour vérifier les niveaux audio
3. **Vérifiez les autorisations Windows** : allez dans Paramètres Windows > Confidentialité > Microphone et assurez-vous que NexQ a accès au microphone
4. **Vérifiez l’état du son** : assurez-vous que ni la source « Vous » ni la source « Autres » n’est en sourdine dans les commandes de l’overlay
5. **Redémarrez l’audio** : terminez la réunion en cours et démarrez-en une nouvelle pour réinitialiser la capture audio

### L’audio du système n’est pas capturé {#system-audio-not-capturing}

**Problème** : la transcription « Autres » est vide alors que vous entendez les participants à distance.

**Solution** :

1. Vérifiez que le bon **appareil de sortie** est sélectionné pour « Autres » : ce doit être l’appareil par lequel votre application de réunion diffuse l’audio
2. Vérifiez que de l’audio passe réellement par cet appareil (le mélangeur de sons de Windows doit afficher de l’activité)
3. Ouvrez **Paramètres Windows > Système > Son** et confirmez que le bon appareil de sortie par défaut est défini
4. Certains appareils peuvent ne pas prendre en charge la capture en boucle WASAPI. Essayez de sélectionner un autre appareil de sortie
5. Si vous utilisez un câble audio virtuel ou un logiciel de routage, assurez-vous qu’il est correctement configuré
6. Consultez le [Guide de configuration audio](audio-setup.md) pour le dépannage détaillé de la capture en boucle WASAPI

### Un appareil se déconnecte en pleine réunion {#a-device-disconnects-mid-meeting}

**Problème** : un casque est éteint, un microphone USB est débranché ou Windows change l’appareil par défaut pendant qu’une réunion est en cours.

**Ce que fait NexQ** :

- Reconnecte ce côté tout seul en environ une seconde. La réunion, l’enregistrement et l’autre côté continuent, et aucune fenêtre ne s’ouvre
- Si l’appareil que vous avez choisi a disparu, le microphone ou la sortie par défaut le remplace. NexQ revient tout seul à votre appareil quand il réapparaît
- Si rien ne revient après une minute, il vous le dit une fois et continue d’essayer toutes les quelques secondes : un appareil rebranché plus tard est donc repris. Vous pouvez aussi choisir un autre appareil dans Audio et appareils
- Une reconnexion rapide au même appareil est silencieuse. Au-delà de quelques secondes, une note « Reconnexion… » reste affichée jusqu’au retour du côté, et un message apparaît quand l’appareil change ou qu’un côté ne revient pas
- Un câble audio virtuel ou une entrée partagée par les deux côtés n’a pas de remplaçant, car le microphone par défaut capterait votre propre voix pour l’autre côté. NexQ attend le retour de cet appareil lui-même
- Compte les reconnexions et les parasites audio de chaque côté dans la ligne de statistiques audio du journal, ce qui permet de vérifier combien de fois cela s’est produit

Si un côté reste silencieux après la reconnexion de l’appareil, choisissez à nouveau l’appareil dans Audio et appareils, ou terminez la réunion et démarrez-en une nouvelle.

### Écho ou larsen du microphone {#microphone-echo-or-feedback}

**Problème** : les paroles de l’autre côté apparaissent aussi sous « Vous », votre propre voix apparaît dans la transcription « Autres », ou il y a de l’écho.

**Solution** :

- Gardez l’**Annulation d’écho** activée dans Paramètres > Audio et appareils (activée par défaut). Elle retire des microphones le son des haut-parleurs quand « Autres » est un appareil de sortie
- Utilisez un casque pour éviter que vos haut-parleurs ne retournent dans le microphone
- Assurez-vous que « Vous » et « Autres » utilisent des appareils physiques différents
- Vérifiez que l’annulation d’écho est activée dans votre application de réunion

## Problèmes de reconnaissance vocale {#speech-to-text-issues}

### Le STT ne fonctionne pas {#stt-not-working}

**Problème** : les niveaux audio montrent de l’activité mais aucune transcription n’apparaît. Après environ 30 secondes d’audio sans texte, la fenêtre de la réunion affiche un avertissement « Aucune transcription : Vous/Autres » qui nomme le fournisseur.

**Solution** :

1. **Mettez NexQ à jour** : les versions antérieures à v2.26.1 ne pouvaient pas décoder le modèle Parakeet TDT 0.6B v3 : il entendait l’audio mais ne renvoyait aucun texte. Mettez à jour depuis Paramètres > À propos.
2. **N’utilisez pas Windows Speech pour « Autres »** : Windows Speech n’écoute que votre microphone par défaut. Il ne peut pas transcrire l’audio lu sur votre ordinateur (Zoom, Teams, YouTube). Utilisez Parakeet TDT, Deepgram ou Groq pour l’autre côté.
3. **Vérifiez la configuration du fournisseur** : ouvrez Paramètres > Fournisseurs STT et vérifiez que votre fournisseur est correctement configuré
4. **Testez la connexion** : cliquez sur **Tester la connexion** pour vérifier que le fournisseur STT est joignable
5. **Vérifiez la clé d’API** : pour les fournisseurs cloud (Deepgram, Groq, Cartesia, Azure Speech et Azure MAI Streaming), assurez-vous que votre clé d’API est valide et appartient à la ressource configurée
6. **Vérifiez la connexion internet** : les fournisseurs STT cloud demandent une connexion internet stable. Si votre connexion est intermittente, la transcription peut échouer sans bruit
7. **Essayez Web Speech API** : passez temporairement à Web Speech API pour vérifier que l’audio atteint bien le pipeline STT. Si Web Speech fonctionne mais pas le fournisseur que vous avez choisi, le problème vient de la configuration du fournisseur
8. **Consultez le Journal de développement** : appuyez sur `Ctrl+Shift+L` dans la fenêtre de la réunion pour voir les erreurs STT, ou envoyez votre journal (voir [Collecter les journaux](#collecting-logs-for-a-bug-report))
9. Consultez le [Guide des fournisseurs d’IA](ai-providers.md) pour des instructions de configuration propres à chaque fournisseur

### Azure MAI Streaming {#azure-mai-streaming}

**Problème** : **Enregistrer et tester** échoue, Azure signale une erreur d’authentification ou de disponibilité du modèle, ou le texte en direct n’apparaît pas.

**Solution** :

- **Échec d’authentification / 401 / 403** : saisissez à nouveau une clé de la page **Clés et point de terminaison** de la ressource Speech. Assurez-vous que l’identifiant de région configuré correspond exactement à cette ressource ; les clés et les régions doivent correspondre.
- **Modèle indisponible** : créez la ressource Speech dans une région prise en charge par Azure MAI Streaming : `swedencentral`, `centralus`, `eastus2` ou `southeastasia`. Les autres régions Azure Speech n’impliquent pas que ce modèle en préversion y soit disponible.
- **Aucune transcription, mais les indicateurs audio bougent** : dans **Paramètres > Audio et appareils**, confirmez qu’Azure MAI Streaming est sélectionné sur le côté que vous testez. Vérifiez que la langue de ce côté est **Détection automatique** ou des paramètres régionaux pris en charge par le modèle. Testez « Vous » et « Autres » séparément pour isoler le chemin de capture.
- **Échec réseau / de connexion** : NexQ réessaie automatiquement les échecs temporaires tant que le canal est actif. La parole pendant une panne n’est pas rejouée vers Azure après la reconnexion. Vérifiez l’accès à internet et si un VPN, un proxy, une inspection TLS ou un pare-feu bloque la connexion sécurisée du SDK Speech (y compris les WebSockets sur le port sortant 443). Sur un réseau géré, demandez à l’informatique d’autoriser les points de terminaison du service Azure Speech ; le [guide de dépannage du SDK Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/troubleshooting) de Microsoft contient les diagnostics à jour.
- **Du texte provisoire apparaît, mais pas de résultat final** : les textes provisoires sont des mises à jour temporaires, pas des segments de transcription confirmés. Consultez le Journal de développement pour les erreurs du SDK ou du service et vérifiez que la parole de test est dans une langue prise en charge. La fonctionnalité est en préversion publique : sa disponibilité et son comportement peuvent changer.

Pour une vérification pratique, démarrez une réunion de test, parlez de chaque côté configuré, vérifiez que les mots provisoires se mettent à jour pendant que vous parlez, puis que les résultats finaux Azure se fixent dans la transcription. Ce fournisseur n’identifie pas les intervenants ; plusieurs personnes d’un même côté ne recevront pas d’étiquettes d’intervenant Azure. Voir la [configuration d’Azure MAI Streaming](ai-providers.md#azure-mai-streaming-public-preview).

### Web Speech API cesse de fonctionner {#web-speech-api-stops-working}

**Problème** : la transcription Web Speech API s’arrête en pleine réunion ou ne répond plus.

**Solution** :

- Web Speech API a des limites de session dans certains moteurs de navigateur. Terminer puis redémarrer la réunion réinitialise la session
- Ne changez pas de fournisseur STT en cours de session sans arrêter d’abord : remplacer Web Speech API à chaud casse la session de reconnaissance du navigateur
- Assurez-vous de disposer d’une connexion internet active (Web Speech API peut en avoir besoin selon le système)

### Problèmes avec Cartesia {#cartesia-problems}

**Problème** : Cartesia transcrit de mauvais mots, affiche « reconnexion », ou consomme plus de crédits que prévu.

**Solution** :

- **Langue** : Cartesia ne transcrit que l’anglais, le français, l’hindi, le japonais et l’espagnol. Pour les autres langues, choisissez un autre fournisseur. Paramètres > Fournisseurs STT affiche un avertissement quand la langue sélectionnée n’est pas prise en charge
- **Reconnexion** : si la connexion tombe, NexQ se reconnecte tout seul (après 1, 2, 4 et 8 secondes, puis toutes les 15 secondes) et conserve la phrase en cours. La parole hors ligne n’est pas transcrite
- **« Cartesia a refusé la clé d’API ou le compte »** : NexQ cesse de réessayer. Vérifiez la clé dans Paramètres > Fournisseurs STT et votre solde de crédits sur [play.cartesia.ai](https://play.cartesia.ai/usage)
- **Crédits** : Cartesia facture chaque seconde d’audio reçue tant qu’un canal n’est pas en sourdine, silence compris. Un canal sans sourdine consomme environ 10 800 crédits par heure ; Cartesia sur « Vous » et « Autres » en consomme environ 21 600. Couper le son d’un canal ferme son flux Cartesia, donc le temps coupé ne coûte rien ; réactiver le son reconnecte en une fraction de seconde et garde vos premiers mots. Dans les réunions en personne, le micro de la salle est transcrit comme « Autres » : NexQ ne démarre donc aucun fournisseur « Vous », et « Vous » ne consomme aucun crédit

### Point de terminaison Whisper personnalisé {#custom-whisper-endpoint}

**Problème** : Whisper API avec votre propre serveur échoue au test, ou la transcription s’arrête pendant une réunion.

**Solution** : Enregistrer et tester affiche le message propre au serveur. Les plus courants :

- **« Impossible de joindre ... Le serveur est-il en marche ? »** : le serveur n’est pas lancé, ou l’adresse ou le port est incorrect. Ouvrez la même adresse dans un navigateur (par exemple `http://127.0.0.1:8000/docs`) pour vérifier
- **« Le serveur a répondu 404 »** : en général il manque `/v1` dans l’URL, ou le serveur n’a pas de route `/v1/audio/transcriptions`. Utilisez l’URL de base qui se termine par `/v1`, pas le chemin complet de transcription
- **« Le serveur a répondu 400 » ou « model not found »** : le nom du **Modèle** ne correspond à aucun modèle du serveur. Utilisez le nom exact qu’il liste
- **« Ce serveur nécessite une clé d’API »** : saisissez la clé que votre serveur attend dans « Clé d’API pour ce serveur ». Votre clé OpenAI n’est jamais envoyée à un serveur personnalisé
- **Ollama et LM Studio** ne font pas de reconnaissance vocale : on ne peut donc pas les utiliser ici. Utilisez un serveur conçu pour la transcription, comme faster-whisper-server (Speaches)
- **Échec en pleine réunion** : NexQ affiche l’erreur une fois et l’efface quand le segment suivant réussit. Whisper API envoie l’audio par lots d’environ 5 secondes : un serveur lent retarde donc le texte ; une requête qui prend plus de 30 secondes est abandonnée

### Modèle Whisper local lent ou imprécis {#local-whisper-model-slow-or-inaccurate}

**Problème** : la transcription Whisper locale a une latence élevée ou une mauvaise précision.

**Solution** :

- **Utilisez un modèle plus grand** pour plus de précision (large-v3 > medium > small > base > tiny)
- **Utilisez un modèle plus petit** pour une latence plus faible si la précision est acceptable
- Pour les réunions en direct, passez à Parakeet TDT 0.6B v3 (local et rapide) avant de vous tourner vers le cloud. Tous les modèles Whisper sauf Tiny sont marqués **Fichiers uniquement sur la plupart des PC** : ils peuvent traîner pendant un appel en direct même si vous pouvez toujours les choisir. **Vérifier la vitesse sur ce PC**, sous le modèle, montre si le vôtre suit
- Passez à un fournisseur cloud (Deepgram, Groq) pour le meilleur équilibre entre vitesse et précision
- Fermez les autres applications gourmandes en CPU pour libérer des ressources pour le modèle

## Problèmes de LLM {#llm-issues}

### L’aide de l’IA ne répond pas {#ai-assist-not-responding}

**Problème** : appuyer sur Espace ou cliquer sur les actions d’IA ne produit aucune réponse.

**Solution** :

1. **Vérifiez la configuration du fournisseur** : ouvrez Paramètres > Fournisseurs LLM et vérifiez que votre fournisseur est connecté
2. **Testez la connexion** : cliquez sur **Tester la connexion** pour vérifier que le fournisseur LLM est joignable
3. **Vérifiez la clé d’API** : pour les fournisseurs cloud, assurez-vous que votre clé d’API est valide
4. **Ollama** : vérifiez qu’Ollama est lancé (`ollama list` dans le terminal) et qu’au moins un modèle est téléchargé
5. **Vérifiez le choix du modèle** : assurez-vous qu’un modèle est sélectionné dans la liste déroulante des paramètres LLM
6. **Point de terminaison personnalisé** : l’erreur nomme chaque chemin que NexQ a essayé (`/chat/completions`, puis `/api/chat`) et ce que le point de terminaison a répondu. `401 Unauthorized` signifie que le jeton ou la clé est incorrect : collez-le à nouveau sous Paramètres > Fournisseurs LLM > Personnalisé, et il s’applique aussitôt. `404` avec « model not found » signifie que le nom du modèle est incorrect. Pour Ollama Cloud, utilisez l’URL de base `https://ollama.com/v1`, **Jeton Bearer** et un nom de modèle tel que `gemma4:31b`

### Ollama n’est pas détecté {#ollama-not-detected}

**Problème** : NexQ affiche « Ollama est inaccessible » ou aucun modèle n’apparaît.

**Solution** :

1. Vérifiez qu’Ollama est installé et lancé : ouvrez un terminal et exécutez `ollama list`
2. Si aucun modèle n’apparaît, téléchargez-en un : `ollama pull llama3.2`
3. Assurez-vous qu’Ollama sert sur le port par défaut : `http://localhost:11434`
4. Redémarrez NexQ après avoir lancé Ollama : la détection automatique s’exécute au démarrage

### Réponses de l’IA lentes {#ai-responses-slow}

**Problème** : les suggestions de l’IA mettent longtemps à apparaître, ou les réponses s’affichent très lentement.

**Solution** :

1. **Passez à un fournisseur LLM plus rapide.** Groq offre l’inférence cloud la plus rapide avec une offre gratuite. Consultez le [Guide des fournisseurs d’IA](ai-providers.md) pour les comparatifs de vitesse.
2. **Utilisez un modèle local plus petit.** Avec Ollama, passez d’un grand modèle à un plus petit (par ex. llama3.2 3B au lieu de 8B).
3. **Vérifiez votre connexion internet.** Les fournisseurs cloud demandent une connexion stable. Une connexion lente ou intermittente retarde les réponses.
4. **Réduisez la fenêtre de contexte.** Dans les Paramètres, réduisez la quantité de transcription envoyée au LLM. Moins d’entrée veut dire des réponses plus rapides.
5. **Fermez les autres applications gourmandes en ressources.** Les LLM locaux se disputent le CPU et la RAM avec les autres applications.
6. **Les réponses automatiques démarrent 1,5 seconde après la question ?** C’est l’attente silencieuse pour les moteurs qui peuvent terminer une ligne en pleine phrase. Transcrivez l’interlocuteur avec Cartesia ou Deepgram Flux (Paramètres > Fournisseurs STT) : tous deux indiquent quand l’intervenant a fini, donc la Réponse automatique démarre aussitôt. Avec Flux, le temps de silence compte dans la consommation Deepgram, puisque NexQ lui envoie le silence ; le temps en sourdine, non.

## Espaces de travail, chat et assistants en direct {#workspaces-chat-and-live-helpers}

### « Les espaces de travail ne sont pas disponibles pour le moment » {#workspaces-arent-available-right-now}

**Problème** : une note dans la Bibliothèque et en haut de l’espace de travail indique que les espaces de travail ne sont pas disponibles, et tout est dans Général.

**Ce qui s’est passé** : la mise à niveau qui ajoute les espaces de travail ne s’est pas terminée. C’est tout ou rien : rien n’a donc été modifié et NexQ fonctionne comme avant.

**Solution** :

1. Redémarrez NexQ. Il réessaie la mise à niveau.
2. Si la note reste, copiez votre journal (**Paramètres > À propos > Diagnostics > Copier le journal récent**) et [signalez-le](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml).
3. Ne supprimez pas `nexq-before-workspaces.db` dans le dossier de données de l’application. C’est une copie de vos données d’avant la mise à niveau, conservée 14 jours.

### « Vos réunions n’ont pas pu être ouvertes » {#your-meetings-could-not-be-opened}

NexQ affiche un écran à la place de vos espaces de travail quand il ne peut pas utiliser `nexq.db` : il n’a pas pu être lu, il a été enregistré par un NexQ plus récent, sa mise à niveau ne s’est pas terminée, ou un autre programme l’utilise. Rien n’a été supprimé, et l’écran indique le chemin du fichier. Suivez l’écran : **Restaurer** une copie, **Installer la version plus récente de NexQ**, **Réessayer** ou **Ouvrir le dossier de données**. Les détails et ce que fait chaque choix se trouvent dans [Espaces de travail](workspaces.md#if-nexq-cant-open-your-meetings). Une restauration ou **Démarrer avec une base de données vide** conserve les anciens fichiers de côté sous le nom `nexq.db.damaged-` suivi d’un numéro.

### « Votre fichier de réunions est endommagé » {#your-meetings-file-has-some-damage}

La vérification quotidienne a trouvé des dommages dans le fichier ouvert. NexQ continue de travailler avec lui et n’a rien modifié. L’avis nomme le dossier de données de l’application et indique combien de copies de vos réunions s’y trouvent. Assurez-vous d’avoir une copie de confiance, et [signalez-le](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml) avec votre journal si cela se répète.

### Une réunion indique qu’elle n’est classée dans aucun espace de travail {#a-meeting-says-it-is-not-filed-in-a-workspace}

L’espace de travail dans lequel vous l’aviez démarrée a été archivé, supprimé ou n’a pas pu être lu : NexQ n’en a donc pas utilisé un autre. La réunion n’utilise le contenu d’aucun espace de travail. Choisissez un espace de travail avec le bouton d’espace de travail dans la fenêtre de la réunion pour la classer, ou plus tard depuis **Non classées** dans la liste des espaces de travail, une par une ou toutes à la fois ([détails](workspaces.md#meetings-in-no-workspace)).

### Un document est illisible {#a-document-cannot-be-read}

Si un PDF en particulier est illisible, essayez d’exporter un nouveau PDF avec une couche de texte, ou convertissez-le en fichier TXT ou Markdown. Si des documents valides et de nouvelles notes ne peuvent pas non plus être ajoutés, quittez complètement NexQ depuis son menu de la zone de notification (Quitter NexQ), puis rouvrez-le et essayez un petit fichier texte. Fermer seulement la fenêtre peut laisser l’application tourner.

### Un document ou un dossier affiche « Manquant » {#a-document-or-folder-shows-missing}

Le fichier ou le dossier a été déplacé ou supprimé. Cliquez sur **Retirer** sur sa ligne, ou remettez-le où il était. S’il s’agit d’un dossier ou d’un outil, vérifiez **Paramètres > Sources personnelles** : après une [réinitialisation des paramètres](#settings-restored-or-reset), la liste peut devoir être de nouveau remplie.

### Un dossier ne semble pas à jour {#a-folder-doesnt-seem-up-to-date}

NexQ surveille les dossiers de la Bibliothèque et relit un fichier modifié quelques secondes après qu’il a cessé de changer. Sur un lecteur réseau, cela peut ne pas fonctionner : le dossier est tout de même vérifié toutes les 30 minutes. Ouvrez le menu **...** de la ligne du dossier et choisissez **Réindexer maintenant** pour vérifier tout de suite. Voir [Espaces de travail](workspaces.md#folder-text-search).

### Le chat de l’espace de travail ne trouve pas quelque chose {#workspace-chat-doesnt-find-something}

- Vérifiez les sources de la réponse, et ouvrez **Contexte** pour voir ce que la réponse a vu.
- S’il indique « N éléments n’ont pas tenu », cliquez sur **Chercher plus en profondeur**.
- Une réunion que vous avez exclue du chat, un document que vous avez retiré de l’espace de travail et tout ce qui se trouve dans un autre espace de travail ne sont pas utilisés. Voir [Ce qui est partagé entre les espaces de travail](workspaces.md#what-is-shared-between-workspaces).
- Les fichiers de plus de 2 Mo, les fichiers cachés et les fichiers dont le nom ressemble à `.env` ou contient `secret` ou `password` sont ignorés. La ligne du dossier affiche **N fichiers ignorés**, et un clic dessus liste chaque fichier avec la raison.
- Si la Bibliothèque indique **Indexation en cours**, ou que la réponse indique « Indexation en cours : 40 réunions sur 300 sont consultables », des réunions plus anciennes peuvent manquer jusqu’à la fin. L’indexation attend pendant qu’une réunion est en cours : une réunion que vous venez de terminer peut donc prendre un moment.

### Le chat de l’espace de travail indique qu’un outil est désactivé {#workspace-chat-says-a-tool-is-off}

Codex, Antigravity et OpenCode ne peuvent pas encore demander avant un outil qui modifie quelque chose : ces outils sont donc désactivés dans le chat. Avec Claude, mettez à jour l’outil en ligne de commande de Claude vers la version 2.1.328 ou plus récente. Les modèles par API et les modèles locaux ne peuvent pas du tout utiliser d’outils. Voir [Chat de l’espace de travail](workspace-chat.md#tool-approval).

### OpenCode indique « Choisir un modèle » {#opencode-says-pick-a-model}

OpenCode est connecté mais un niveau n’a pas encore de modèle : NexQ ne l’utilise donc pas. NexQ ne choisit jamais de modèle à votre place, car le premier de la liste d’OpenCode pourrait être une clé de votre environnement qui vous facture. Ouvrez **Paramètres > Fournisseurs LLM > OpenCode** et choisissez un modèle pour **Rapide** et pour **Approfondi**. Les modèles sont regroupés par fournisseur, et un fournisseur qui n’est là qu’à cause d’une clé présente sur ce PC est marqué **paiement à l’usage**. Si la liste est vide, exécutez `opencode auth login` dans un terminal, puis cliquez sur **Vérifier la connexion**. Un modèle qu’OpenCode ne propose plus n’est pas non plus remplacé à votre place : choisissez-en un autre.

### OpenCode indique « OpenCode 1.19.x requis » {#opencode-says-needs-opencode-119x}

NexQ ne fonctionne qu’avec OpenCode 1.19.x, car son verrouillage (les réglages qui empêchent OpenCode d’exécuter des commandes ou de lire vos fichiers) est écrit pour cette ligne de versions, et une autre pourrait ne pas le respecter. NexQ ne démarre pas du tout OpenCode sur une autre version, plus récente ou plus ancienne. Dans un terminal, exécutez `npm i -g opencode-ai@1.19` ; cela vous ramène aussi d’une version plus récente. Cliquez ensuite sur **Vérifier la connexion**. OpenCode peut se mettre à jour tout seul au-delà de 1.19 ; pour rester sur 1.19, définissez `"autoupdate": false` dans votre propre configuration OpenCode (`opencode.json`). Quand une ligne plus récente aura été testée, une mise à jour de NexQ le dira.

### « Un élément utilisé par cette réponse a été déplacé hors de cet espace de travail » {#something-this-answer-used-was-moved-out-of-this-workspace}

Vous avez déplacé ou supprimé une réunion, retiré un fichier, ou changé ce que l’espace de travail utilise pendant que la réponse était rédigée, ou juste après. La réponse a été arrêtée et supprimée, et seule votre question reste. Cliquez sur **Redemander**. Voir [Chat de l’espace de travail](workspace-chat.md#when-something-an-answer-used-leaves-the-workspace).

### « Une réponse en direct a pris la priorité » {#a-live-answer-took-priority}

Une réunion est en cours, et sa réponse en direct avait besoin du même serveur local (Ollama, LM Studio ou un serveur personnalisé local) que votre réponse de chat. Cliquez sur **Réessayer** quand la réponse en direct est terminée, ou utilisez un autre fournisseur pour le chat.

### La fenêtre de la réunion a perdu un panneau {#the-meeting-window-lost-a-panel}

Ouvrez **Disposition** dans la fenêtre de la réunion et cochez le panneau sous **Panneaux**. Un panneau masqué n’est pas perdu. **Revenir à Classique** rétablit la disposition par défaut. Si **Disposition verrouillée** est activé, déverrouillez-la d’abord. Voir [Disposition de la fenêtre de réunion](meeting-layout.md).

### Suivre ma voix est indisponible ou perd la position {#follow-my-voice-is-unavailable-or-loses-the-place}

Le panneau en donne la raison quand il est indisponible : une réunion en personne, un microphone en sourdine, ou aucun moteur vocal pour votre côté. S’il perd votre position, faites défiler jusqu’à l’endroit où vous en êtes et il reprend. Voir les [limites assumées](talking-points.md#honest-limits).

### Notes en direct ou briefing en pause {#live-notes-or-the-brief-paused}

- **Continuer à prendre des notes ?** ou **Continuer le briefing ?** signifie que la limite a été atteinte. Choisissez **Continuer** ou **Arrêter**. Voir [Notes en direct et briefing](live-notes-and-brief.md#cost-and-the-limit).
- **Notes en pause** ou **Notes arrêtées** (et **Briefing en pause** ou **Briefing arrêté**) avec une raison signifie que le modèle n’a pas pu répondre : une clé manquante, une limite de forfait ou un serveur qui n’est pas lancé. Cliquez sur **Changer de modèle**, puis sur **Réessayer** ou **Relancer les notes**.
- **Non couvert : de 2:00 à 40:00** signifie qu’une partie de l’appel n’est jamais arrivée dans les notes (les notes étaient en manuel, ou la dernière mise à jour a échoué ou a dépassé le délai). Cliquez sur **Mettre à jour les notes**, dans le panneau ou dans l’onglet **Notes** de la réunion : un seul clic couvre tout, dans la limite fixée. Si les notes se sont arrêtées à la limite, **Continuer** la relève et couvre le reste. Si l’on indique **Non mises à jour**, la raison est donnée : une autre réunion est en direct, la limite a été atteinte, ou il n’y a rien de nouveau à ajouter. Le titre des notes (par exemple **Arrêtées par une limite d’utilisation**) indique comment elles se sont terminées.
- Un bouton que vous attendez, comme **Reprendre** ou **Réessayer**, n’est affiché que s’il peut servir dans l’état actuel.
- **Les notes utilisent maintenant (fournisseur) (en ligne)** signifie que votre modèle Automatique est passé d’un modèle sur votre PC (Ollama) à un fournisseur en ligne : la transcription part donc maintenant en ligne. Fermez l’avis, ou choisissez vous-même le modèle dans **Paramètres > Notes en direct et briefing**.
- **Le résumé n’a pas pu être rédigé** dans l’onglet Résumé d’une réunion : le résumé automatique a échoué (une clé manquante, une limite de forfait ou un serveur qui n’est pas lancé). Corrigez la cause, puis cliquez sur **Réessayer**. Rien ne réessaie tout seul.
- Le briefing indique **Le briefing est désactivé dans cet espace de travail** quand l’interrupteur de l’espace de travail est désactivé. Activez-le dans le panneau Briefing. Cet interrupteur est le seul.

## Problèmes d’overlay {#overlay-issues}

### L’overlay ne s’affiche pas {#overlay-not-showing}

**Problème** : la fenêtre de l’overlay n’apparaît pas au démarrage d’une réunion.

**Solution** :

1. **Vérifiez qu’une réunion est active.** L’overlay n’apparaît que pendant une réunion active. Appuyez d’abord sur `Ctrl+M` pour démarrer une réunion.
2. Appuyez sur `Ctrl+B` pour afficher ou masquer la fenêtre de l’overlay
3. L’overlay peut être hors de portée, par exemple après avoir débranché un moniteur. Utilisez **Paramètres > Général > Réinitialiser les positions des fenêtres**, ou l’élément de menu de la zone de notification **Amener les fenêtres sur cet écran**. Les deux remettent le tableau de bord et la fenêtre de la réunion sur un seul écran ([détails](meeting-layout.md#where-the-windows-come-back))
4. Vérifiez dans la barre des tâches de Windows s’il y a une seconde entrée de fenêtre NexQ : l’overlay est peut-être réduit
5. Redémarrez NexQ. L’overlay revient là où il avait été enregistré pour les moniteurs que vous avez maintenant, à l’intérieur d’un écran. Sinon, utilisez la réinitialisation de l’étape 3

### L’overlay ne reste pas au premier plan {#overlay-not-staying-on-top}

**Problème** : l’overlay disparaît derrière d’autres fenêtres.

**Solution** :

- L’overlay est configuré par défaut pour rester toujours au premier plan. S’il ne reste pas au premier plan, certaines applications en plein écran peuvent contourner ce comportement
- Essayez d’exécuter votre application de réunion en mode fenêtré plutôt qu’en plein écran
- Sous macOS, vérifiez que **Garder NexQ au premier plan** est activé : la fenêtre de réunion flotte alors aussi au-dessus des applications en plein écran, et NexQ n’a pas d’icône dans le Dock tant qu’elle est affichée
- Vérifiez qu’aucune autre application toujours au premier plan ne se dispute la position la plus haute

**Sous Linux avec Wayland** (la valeur par défaut sur GNOME et KDE Plasma), les applications ne peuvent pas se maintenir au premier plan : Wayland ne permet pas à une application de le demander, et l’overlay passe donc derrière la fenêtre sur laquelle vous cliquez. Sous X11, il reste au premier plan. Votre bureau peut l’y maintenir à la place :

- **GNOME** : cliquez sur la fenêtre de la réunion, appuyez sur `Alt+Space` et choisissez **Toujours au premier plan**. GNOME s’en souvient pour cette fenêtre jusqu’à ce que vous quittiez NexQ.
- **KDE Plasma** : cliquez sur la fenêtre de la réunion, appuyez sur `Alt+F3` et choisissez **Garder au-dessus des autres**. Pour la garder ainsi d’une réunion à l’autre, ouvrez le même menu et choisissez **Plus d’actions > Configurer les paramètres spéciaux de la fenêtre…**, puis **Ajouter une propriété… > Garder au-dessus des autres fenêtres** et réglez-la sur **Forcer**. La règle correspond à la classe de fenêtre de NexQ ; pour la limiter à la fenêtre de la réunion, faites aussi correspondre le titre de fenêtre `NexQ Overlay`.

### Masquer lors du partage d’écran sous Linux {#hide-from-screen-share-on-linux}

**Problème** : Masquer lors du partage d’écran est grisé sous Linux, ou NexQ s’affiche encore quand vous partagez votre écran.

Sous Linux, une application ne peut pas masquer sa propre fenêtre d’un partage d’écran : c’est le bureau qui décide de ce qui entre dans une capture, donc cela dépend du vôtre. **Paramètres > Général** indique ce que le vôtre peut faire.

- **KDE Plasma 6.6 ou plus récent (Wayland)** : pris en charge. NexQ demande à KWin de garder ses fenêtres hors du partage d’écran, des enregistrements et des captures d’écran, comme **Masquer des captures d’écran et des enregistrements d’écran** dans le menu de la fenêtre (`Alt+F3 > Plus d'actions`).
- **KDE Plasma avant 6.6** : mettez Plasma à jour, ou partagez une seule fenêtre au lieu de tout l’écran.
- **GNOME** : GNOME ne propose pas encore cela aux applications. Partagez une seule fenêtre (votre navigateur ou l’application de réunion) au lieu de tout l’écran, et NexQ reste à l’écart.
- **Hyprland** : ajoutez à votre configuration une règle de fenêtre pour NexQ avec `no_screen_share` (Hyprland 0.52 et plus récent ; `noscreenshare` dans les versions 0.50 et 0.51). `hyprctl clients` montre la classe à cibler. Hyprland dessine alors les fenêtres de NexQ comme des rectangles noirs dans un partage.
- **Sessions X11** : impossible : toute application peut capturer tout l’écran sous X11. Utilisez une session Wayland, ou partagez une seule fenêtre.

## Problèmes de performances {#performance-issues}

### Utilisation élevée du CPU {#high-cpu-usage}

**Problème** : NexQ utilise trop de CPU et ralentit le système.

**Solution** :

- **Le STT Whisper local** est la cause la plus courante. Passez à un fournisseur STT cloud (Web Speech API, Deepgram ou Groq) pour réduire nettement l’usage du CPU
- **Un LLM local** (Ollama avec de grands modèles) peut aussi solliciter fortement le CPU pendant la génération. Envisagez un fournisseur LLM cloud pour une consommation de ressources plus faible
- Fermez la barre latérale du Journal des appels IA si vous n’avez pas besoin du débogage des appels en temps réel
- Réduisez la durée de la fenêtre de contexte dans les Paramètres pour envoyer moins de transcription au LLM

### Utilisation élevée de la mémoire {#high-memory-usage}

**Problème** : l’utilisation mémoire de NexQ augmente avec le temps pendant les longues réunions.

**Solution** :

- Les longues réunions accumulent des segments de transcription en mémoire. C’est un comportement attendu
- Terminez et redémarrez les réunions de temps en temps pour les très longues sessions (4 heures et plus)
- Retirez de la Bibliothèque de vos espaces de travail les documents dont vous n’avez plus besoin
- Si vous utilisez le RAG local, l’index d’embeddings consomme de la mémoire proportionnellement à la taille des documents

## Données et stockage {#data-and-storage}

### Où sont stockées mes données ? {#where-is-my-data-stored}

NexQ stocke toutes ses données dans le dossier de données de l’application :

```
%APPDATA%\com.nexq.app\
```

Sous macOS : `~/Library/Application Support/com.nexq.app/`

Sous Linux : `~/.local/share/com.nexq.app/`

Cela comprend :
- La base de données SQLite `nexq.db` (espaces de travail, réunions, transcriptions, chats, notes, interactions avec l’IA)
- `nexq-before-workspaces.db`, une copie de sécurité faite une seule fois lors de votre première mise à niveau vers les espaces de travail. Elle est supprimée après 14 jours ([détails](workspaces.md#what-happens-when-you-upgrade))
- Les fichiers de paramètres : `config.json`, `nexq-settings.json` et `translation-config.json`, chacun avec une copie `.bak`
- Les modèles STT téléchargés (sous-dossier `models/`)
- Les enregistrements audio, si l’enregistrement est activé (sous-dossier `recordings/`)
- Les copies des documents que vous ajoutez à la bibliothèque (sous-dossier `context/`)
- L’index RAG et les embeddings

Jusqu’à la version 3.7, macOS et Linux conservaient les enregistrements dans `~/.config/com.nexq.app/recordings` et les documents de la bibliothèque dans `~/.nexq/context`. Une version plus récente les déplace dans le dossier de données au premier démarrage. Si un fichier ne peut pas être déplacé, il reste où il était et NexQ réessaie au démarrage suivant ; tant qu’il n’est pas déplacé, cet enregistrement ne peut pas être lu dans NexQ (rien n’est supprimé).

### Paramètres restaurés ou réinitialisés {#settings-restored-or-reset}

**Problème** : après le démarrage de NexQ, un avis indique **Paramètres restaurés** ou **Certains paramètres ont été réinitialisés**.

**Ce qui s’est passé** : NexQ vérifie ses fichiers de paramètres à chaque démarrage. Si un fichier ne peut pas être lu (par exemple si le PC a perdu le courant pendant son écriture), NexQ ne le remplace jamais en silence par les valeurs par défaut.

- Il met le fichier endommagé de côté sous le nom `config.json.corrupt-` suivi d’un numéro (de même pour les deux autres fichiers). Les trois plus récents sont conservés.
- S’il a une bonne copie (`config.json.bak`, rafraîchie à partir d’un fichier valide au démarrage et environ toutes les 10 minutes), il la remet en place. L’avis indique **Paramètres restaurés** et « NexQ a remis en place la dernière bonne copie ». Vous pouvez perdre les modifications des dernières minutes.
- S’il n’y a pas de bonne copie, ce fichier repart des valeurs par défaut. L’avis indique **Certains paramètres ont été réinitialisés**, et précise lesquels : vos paramètres (`config.json`), vos préférences de mise à jour ou vos paramètres de traduction. Il se peut que vous revoyiez la configuration du premier lancement.

L’avis nomme le fichier endommagé et reste jusqu’à ce que vous le fermiez.

**Solution** :

- Si les paramètres ont été restaurés, vérifiez que le fournisseur, le moteur vocal et les raccourcis clavier sont ceux que vous attendez.
- S’ils ont été réinitialisés, reconfigurez votre fournisseur et votre moteur vocal. Les clés d’API sont conservées dans le Gestionnaire d’informations d’identification de Windows, pas dans ces fichiers : elles ne sont donc pas perdues.
- Vos dossiers de notes et vos outils peuvent s’afficher comme **Manquant** dans la Bibliothèque d’un espace de travail jusqu’à ce que vous les ajoutiez de nouveau. Leur place dans vos espaces de travail est conservée.
- Gardez le fichier `.corrupt-` jusqu’à ce que vous soyez sûr que rien ne manque. Si un problème se répète, [signalez-le](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml) avec votre journal.

### Clés d’API {#api-keys}

Les clés d’API sont stockées dans le **Gestionnaire d’informations d’identification de Windows**, pas dans des fichiers. Vous pouvez les consulter ou les supprimer via Paramètres Windows > Gestionnaire d’informations d’identification, ou via le panneau Paramètres de NexQ. Désinstaller NexQ les conserve, sauf si vous cochez **Also delete my meetings, recordings, settings and API keys** dans le désinstalleur. Cette case supprime aussi vos réunions, vos enregistrements et vos paramètres, et c’est irréversible.

## Collecter les journaux pour un rapport de bug {#collecting-logs-for-a-bug-report}

NexQ (v2.27 et suivantes) écrit un fichier journal sur votre ordinateur. Il enregistre ce que l’application a fait : appareils audio ouverts, connexions STT, erreurs, et le nombre de lignes de transcription produites par chaque côté. Il ne contient jamais le texte de votre transcription, et les clés d’API en sont retirées automatiquement.

### Méthode rapide : copier le journal récent {#quick-way-copy-the-recent-log}

1. Ouvrez **Paramètres → À propos → Diagnostics**.
2. Cliquez sur **Copier le journal récent**.
3. Collez-le dans le champ **Logs** du [rapport de bug](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml).

### Joindre le fichier entier {#attach-the-whole-file}

Cliquez sur **Ouvrir le dossier des journaux** dans la même section, puis faites glisser `nexq.log` dans le rapport de bug. Le dossier est :

| Windows | macOS | Linux |
|---|---|---|
| `%LOCALAPPDATA%\com.nexq.app\logs\` | `~/Library/Logs/com.nexq.app/` | `~/.local/share/com.nexq.app/logs/` |

Les anciens journaux sont conservés sous les noms `nexq.1.log` à `nexq.4.log` ; le dossier ne dépasse jamais environ 20 Mo.

### Pour les problèmes difficiles à reproduire {#for-hard-to-reproduce-problems}

1. Activez **Journalisation détaillée** dans Paramètres → À propos → Diagnostics.
2. Reproduisez le problème (par exemple, démarrez une réunion et parlez pendant 30 secondes).
3. Copiez le journal récent ou joignez `nexq.log`, puis désactivez à nouveau la journalisation détaillée.

### Pendant une réunion {#during-a-meeting}

Le **Journal de développement** affiche en direct les mêmes messages STT et audio : appuyez sur `Ctrl+Shift+L` dans la fenêtre de la réunion (ou cliquez sur l’icône de terminal). Une capture d’écran de ce journal aide quand le fichier journal n’est pas disponible, par exemple sur les versions antérieures à v2.27.

Parcourez un journal avant de le publier : des noms de fichiers, des noms d’appareils et des messages d’erreur de fournisseurs peuvent y figurer.

## Besoin d’aide supplémentaire ? {#still-need-help}

Si votre problème n’est pas traité ici, ces guides peuvent vous aider :

- [Guide de configuration audio](audio-setup.md) : configuration et dépannage détaillés des appareils audio
- [Guide des fournisseurs d’IA](ai-providers.md) : configuration, comparatif et paramétrage des fournisseurs
- [Utiliser Context Intelligence (RAG)](rag-context.md) : problèmes de chargement et d’indexation des documents
- [Espaces de travail](workspaces.md) : espaces de travail, Bibliothèque et mise à niveau
- [Chat de l’espace de travail](workspace-chat.md) : questions à travers les réunions et les fichiers
- [Premiers pas](getting-started.md) : parcours de configuration initiale
