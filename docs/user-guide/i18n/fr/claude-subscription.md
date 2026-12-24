---
sourceHash: b1e093ea69c5
sidebarLabel: Abonnement Claude
description: Utilisez votre abonnement Claude Pro ou Max dans NexQ sans clé d’API : installation de Claude Code, connexion, modèles Rapide et Approfondi, confidentialité.
---

# Utiliser votre abonnement Claude (bêta) {#using-your-claude-subscription-beta}

NexQ peut utiliser votre propre abonnement Claude (Pro ou Max) comme fournisseur d’IA, sans clé d’API. NexQ lance l’outil officiel en ligne de commande `claude` installé sur votre PC et dialogue avec lui en local.

> **Bêta.** Utilise votre propre connexion Claude sur ce PC. NexQ ne voit jamais vos identifiants.

## Configuration {#setup}

1. **Installez Claude Code.** Suivez les instructions officielles sur [code.claude.com/docs/en/setup](https://code.claude.com/docs/en/setup). NexQ trouve automatiquement la commande `claude` une fois qu’elle est installée.
2. **Connectez-vous, dans votre propre terminal.** Ouvrez un terminal, exécutez `claude` et connectez-vous avec votre compte Claude quand on vous le demande (`/login`). Vous n’avez à le faire qu’une seule fois.
3. **Choisissez Claude dans NexQ.** Ouvrez les Paramètres (`Ctrl+,`) > Fournisseurs LLM > **Abonnement (CLI local)** > **Claude**, puis cliquez sur **Vérifier la connexion**. Un point vert indique le chemin détecté, la version et le compte avec lequel vous êtes connecté.

Si NexQ indique que vous n’êtes pas connecté, cliquez sur **Ouvrir un terminal pour se connecter**. Cela ouvre une fenêtre de terminal ordinaire qui exécute `claude`. Vous vous connectez là, pas dans NexQ.

## Modèles Rapide et Approfondi {#fast-and-deep-models}

Vous choisissez un modèle et un niveau d’effort pour deux types de travail :

| Niveau | Utilisé pour | Par défaut |
|------|----------|---------|
| **Rapide** | Réponses pendant la réunion : Aider, Dire, Raccourcir, Suivi, Demander | Haiku · Faible |
| **Approfondi** | Récapitulatif et travail sur les réunions passées : résumés, tâches, Interroger cette réunion | Sonnet · Moyen |

Haiku est le plus rapide et le plus léger pour vos limites d’utilisation. Sonnet raisonne avec plus de soin. Vous pouvez choisir n’importe quel modèle disponible (Haiku, Sonnet, Opus, Fable) et un niveau d’effort plus élevé pour l’un ou l’autre niveau, au prix de réponses plus lentes et d’une consommation plus importante. Les changements s’appliquent à la prochaine session ; une session en cours affiche « S’applique à la prochaine session ».

Chaque niveau a aussi un interrupteur **Réflexion étendue**. Sans réflexion (le réglage par défaut de Rapide), Claude répond tout de suite : les premiers mots arrivent en général en moins d’une seconde. Avec la réflexion (le réglage par défaut d’Approfondi), il raisonne avant de répondre, ce qui aide pour les demandes plus difficiles mais prend plus de temps et consomme davantage de vos limites.

## Choisir ce que l’IA regarde {#choosing-what-the-ai-looks-at}

La **pastille de portée de la transcription** placée à côté des boutons d’action dans la vue de la réunion détermine la partie de la transcription sur laquelle une action travaille : la valeur par défaut de l’action, tout ce qui suit la dernière réponse, ce qui suit la dernière réponse de la même action, les 2, 5, 10 ou 15 dernières minutes (ou un nombre personnalisé), ou toute la réunion. Activez **Conserver pour les prochaines actions** pour garder votre choix ; sinon, il revient à la valeur par défaut après une action. Une session Claude contient déjà toute la réunion, donc chaque requête n’envoie que la transcription nouvelle depuis la précédente, plus une note sur la portée que vous avez choisie.

## Poser une question sur ce qui est à l’écran {#asking-about-something-on-screen}

Quand ce dont vous avez besoin n’est visible qu’à l’écran (un exercice, une question dans un chat ou une diapositive, un schéma), envoyez-en une image plutôt que de le retaper :

1. Copiez une capture d’écran de la seule partie qui vous intéresse, par exemple avec `Win+Shift+S`.
2. Ouvrez **Demander** dans la vue de la réunion.
3. Appuyez sur `Ctrl+V` dans la zone Demander. L’image s’affiche sous forme de petite vignette.
4. Appuyez sur Entrée.

**Ou capturez une zone de l’écran avec une seule touche.** Pendant une réunion, appuyez sur `Ctrl+Shift+S` depuis n’importe quelle application, ou cliquez sur le bouton en forme d’appareil photo dans la zone Demander. Vos écrans se figent et s’assombrissent, avec un sélecteur par moniteur, de sorte que cela fonctionne avec la réunion sur un second moniteur :

- **Faites glisser** un rectangle sur n’importe quel écran. Il s’affiche sans assombrissement, avec sa taille en pixels, et relâcher le bouton le capture.
- **Entrée** capture tout l’écran où se trouve votre pointeur.
- **Échap**, un clic droit ou 60 secondes sans réponse annulent. Rien n’est capturé et la zone Demander reste comme elle était.
- Un glissement inférieur à environ 8 sur 8 pixels est ignoré, pour qu’un clic accidentel ne capture rien.

NexQ fait ensuite apparaître l’overlay, ouvre la zone Demander, y joint l’image de la zone et place le curseur dans la zone Demander ; appuyez sur Entrée pour envoyer. Rien n’est envoyé tant que vous ne le faites pas. Changez la touche dans Paramètres > Raccourcis clavier. Terminer la réunion ferme un sélecteur ouvert.

- Les captures d’écran nécessitent un modèle qui lit les images (**Claude (abonnement)**, ou OpenCode avec un modèle de vision). Avec tout autre modèle, le bouton de capture dans la zone Demander est grisé et vous en donne la raison, et `Ctrl+Shift+S` reste libre pour vos autres applications (les Paramètres expliquent pourquoi le raccourci est désactivé). Utilisez plutôt **Lire le texte à l’écran** dans ce cas.
- Sous Windows, les fenêtres de NexQ sont exclues de l’image, que **Masquer lors du partage d’écran** soit activé ou non. Elles ne sont ni masquées ni déplacées : pendant l’instant où les écrans sont copiés pour le sélecteur, Windows reçoit l’instruction de les ignorer, puis leur réglage habituel revient. Les fenêtres du sélecteur elles-mêmes suivent **Masquer lors du partage d’écran** comme toute autre fenêtre de NexQ. Sous macOS et Linux, [cela dépend du système](keyboard-shortcuts.md#screenshots-and-screen-text-on-macos-and-linux), et macOS demande d’abord une autorisation.
- Si la capture échoue (par exemple parce que l’écran est verrouillé ou affiche une vidéo protégée), un court message l’indique.
- Vous pouvez joindre jusqu’à 3 images (PNG, JPEG, GIF ou WebP). NexQ réduit les grandes images avant l’envoi, donc une capture plein écran fonctionne. Cliquez sur le **x** d’une vignette pour la retirer.
- Avec une zone vide, c’est l’image elle-même qui est la question : Claude la lit et y répond ou la résout, au lieu de la décrire.
- Cela fonctionne avec **Claude (abonnement)** et avec **OpenCode** quand son modèle Rapide lit les images (un modèle qui ne le peut pas est marqué « texte seul » dans la liste, et NexQ refuse l’image). Avec un autre fournisseur, NexQ ne joint pas l’image et vous dit quels fournisseurs acceptent les images. Quand Claude est indisponible et que NexQ répondrait avec le fournisseur de secours, il vous demande de réessayer ou de retirer l’image, au lieu de répondre sans elle.
- Si l’envoi échoue, votre texte et vos images restent dans la zone Demander pour que vous puissiez les renvoyer.
- Les images ne sont pas rejouées si NexQ doit redémarrer la session Claude ; seul le texte l’est.

## Comment fonctionnent les sessions {#how-sessions-work}

NexQ garde une session Claude ouverte et ne lui envoie que ce qui est nouveau, de sorte que les réponses restent rapides et que vous ne payez pas pour renvoyer toute la réunion à chaque fois.

- **Réunion en direct.** Quand vous démarrez une réunion, NexQ lance une session Rapide en arrière-plan. Elle contient votre prompt de scénario, vos instructions personnalisées et vos documents de contexte (jusqu’à environ 100 000 jetons ; au-delà, NexQ revient à la recherche normale dans les documents pour chaque question). Chaque fois que vous utilisez une action d’IA, NexQ n’envoie que la transcription depuis votre requête précédente, plus la question. Le pied de page affiche « Session prête » quand elle est préchauffée. Le récapitulatif utilise une session Approfondie distincte, lancée la première fois que vous l’utilisez. Les sessions se ferment à la fin de la réunion.
- **Réunion passée.** Ouvrir une réunion passée lance une session Approfondie préchargée avec la transcription (intervenants et horodatages) et le résumé s’il y en a un. Les documents de contexte n’y figurent pas. La session se ferme quand vous quittez la réunion ou après 15 minutes d’inactivité. La rouvrir la relance rapidement.
- **Interroger cette réunion.** Dans une réunion passée, l’onglet **Demander** vous permet de discuter avec la réunion. Les questions et les réponses sont enregistrées avec la réunion, rétablies quand vous la rouvrez et listées dans le Journal IA, de sorte que les questions de suivi gardent leur contexte.
- **Autres usages.** Ce qui n’est pas lié à une réunion (comme la traduction par LLM et le test de votre base de connaissances) utilise sa propre petite session Rapide, afin de ne jamais se mélanger à une réunion.

Certaines options par action ne s’appliquent pas en mode Claude (fenêtre de transcription, température, recherche web), car la session contient déjà toute la réunion. Elles apparaissent désactivées avec « Non utilisé avec Claude CLI » dans les paramètres Actions IA.

## Si Claude est indisponible {#if-claude-is-unavailable}

Si Claude ne peut pas répondre (non installé, déconnecté, limite de débit atteinte, ou plantages répétés), NexQ passe à votre **fournisseur de secours** et affiche une notification du type « Claude indisponible (non connecté) : passage à Groq ». Choisissez le fournisseur de secours dans le même groupe de paramètres ; par défaut, c’est le dernier fournisseur d’API ou Ollama que vous avez utilisé, ou aucun. Tant que Claude est indisponible, NexQ le vérifie à nouveau chaque minute et repasse dessus quand il fonctionne. Après une limite de débit ou d’utilisation, il attend environ 15 minutes avant de vérifier à nouveau.

## Indicateur d’utilisation {#usage-indicator}

Survoler la pastille Claude dans le pied de page affiche les modèles, le nombre de requêtes de cette réunion, le moment de la dernière et sa durée, le temps de réponse moyen et le délai avant les premiers mots, les jetons en entrée (y compris l’entrée en cache) et en sortie (y compris la réflexion), ainsi que le coût indiqué par Claude. L’en-tête du Journal IA affiche les mêmes totaux, et chaque entrée du journal indique les jetons et le coût réels de cette requête. Considérez cela comme une **estimation** : avec une connexion par abonnement, il est inclus dans votre formule, et Claude n’expose pas votre quota restant réel, donc NexQ ne peut pas l’afficher. Si Claude signale une limite de débit ou d’utilisation, NexQ vous prévient et utilise le fournisseur de secours.

## Sources personnelles {#personal-sources}

Laissez l’IA chercher dans vos propres notes et outils pendant qu’elle vous répond. Ouvrez **Paramètres > Sources personnelles**, ou ajoutez-les depuis la **Bibliothèque** d’un [espace de travail](workspaces.md). Les deux utilisent la même liste. Une réunion ou un [chat de l’espace de travail](workspace-chat.md) n’utilise que les dossiers et les outils qui appartiennent à son espace de travail (plus Général, quand l’espace de travail l’utilise aussi, et les espaces de travail que vous avez choisi d’utiliser aussi pour une réunion), et un dossier ou un outil désactivé dans les Paramètres reste désactivé partout. Les outils ne fonctionnent qu’avec les fournisseurs par abonnement. Avec un fournisseur d’API ou local, les réponses d’une réunion utilisent toujours les documents et les notes de l’espace de travail, et NexQ cherche dans ses dossiers et envoie les passages qui correspondent le mieux ([Fournisseurs d’IA](ai-providers.md)).

- **Dossiers de notes.** Ajoutez un dossier de fichiers `.md`, comme un coffre Obsidian. L’IA peut le parcourir et le lire, mais jamais le modifier. Un dossier qui contient tout votre dossier utilisateur, vos fichiers de connexion Claude ou les fichiers privés de NexQ est refusé.
- **Outils (serveurs MCP).** Choisissez **Ajouter un serveur**, collez le JSON `mcpServers` du README du serveur (ou remplissez un formulaire, ou importez un serveur depuis Claude Code). NexQ vérifie aussitôt le nouveau serveur et affiche ses outils, pour que vous puissiez regarder avant de l’activer. Chaque outil a son propre interrupteur ; les outils dont le nom suggère qu’ils modifient quelque chose (ajouter, envoyer, modifier, supprimer) sont désactivés au départ.
- **Par réponse.** Dans une réunion et dans le chat d’une réunion passée, les pastilles **Connaissances** et **Outils** déterminent ce que la réponse que vous demandez peut utiliser dans l’espace de travail de cette réunion. **Connaissances** est sa Bibliothèque : documents, notes et dossiers, et fonctionne avec tous les fournisseurs. **Outils** désigne ses serveurs d’outils et nécessite un abonnement. Connaissances est activé au départ dans chaque réunion. Outils est désactivé jusqu’à ce que vous l’activiez. Une pastille désactivée garde tout ce qui est de son type hors de la réponse. Survolez une pastille pour voir ce qu’elle couvre. Les réponses automatiques (résumés, tâches) n’utilisent jamais vos dossiers ni vos outils. Chercher peut ajouter quelques secondes.
- **Liens dans les réponses.** Un lien dans une réponse ne s’ouvre jamais tout seul. Cliquer dessus affiche l’adresse complète et n’ouvre votre navigateur qu’après votre confirmation.

### Si la vérification d’un serveur échoue {#if-a-servers-check-fails}

La carte indique pourquoi, plus le dernier message du serveur quand il en a un.

| Ce que vous voyez | Ce que cela signifie et que faire |
|---|---|
| « Impossible de démarrer npx : ... » | La commande n’est pas installée ou est introuvable. Les serveurs écrits `npx ...` nécessitent [Node.js](https://nodejs.org/) ; `uvx ...` nécessite [uv](https://docs.astral.sh/uv/). Installez-le, ouvrez un nouveau NexQ pour qu’il voie le PATH mis à jour, et relancez la vérification. |
| « Le serveur n’a pas pu démarrer » et « Il s’est arrêté aussitôt (code de sortie N). Son dernier message : ... » | Le serveur a démarré, puis s’est arrêté. Lisez le message : en général une clé manquante ou incorrecte, un mauvais chemin ou un mauvais argument. Modifiez le serveur (le crayon sur sa carte) et relancez la vérification. |
| « Le serveur n’a pas répondu à temps » | Le premier lancement d’un serveur `npx` ou `uvx` le télécharge, ce qui peut prendre près d’une minute. Une vérification attend jusqu’à 60 secondes ; relancez-la une fois le téléchargement terminé. Les réponses d’une réunion n’attendent que 20 secondes, donc vérifiez un nouveau serveur une fois avant de vous y fier. |
| « Le serveur a répondu 401 Unauthorized » (ou 403) pour un serveur à URL | L’adresse ou la valeur de l’en-tête (par exemple un jeton) est incorrecte ou expirée. |
| « Connexion requise, non prise en charge pour l’instant » | Le serveur veut une connexion OAuth dans un navigateur. NexQ ne la prend pas encore en charge ; seuls les serveurs qui acceptent une clé ou un jeton dans un en-tête ou une variable fonctionnent. |

Sous Windows, écrivez le serveur exactement comme son README, par exemple `{"command":"npx","args":["-y","some-package"]}` : l’outil Claude que NexQ exécute trouve `npx` lui-même, et la vérification de NexQ aussi. `{"command":"cmd","args":["/c","npx","-y","some-package"]}` fonctionne également. Les valeurs secrètes (clés, jetons) sont conservées dans le gestionnaire d’informations d’identification de Windows, pas dans le fichier de paramètres de NexQ.

## Confidentialité {#privacy}

- NexQ ne lit jamais votre dossier `~/.claude`, vos identifiants ni aucun jeton. La connexion se fait uniquement dans l’outil propre à Claude.
- NexQ exécute le programme `claude` non modifié, avec tous les outils désactivés, dans un dossier privé vide. Claude ne peut pas lire vos fichiers, exécuter des commandes ni naviguer pour le compte de NexQ. La seule exception est constituée des dossiers de notes et des serveurs d’outils que vous ajoutez sous [Sources personnelles](#personal-sources) : une session qui peut les utiliser peut lire ces dossiers et appeler les outils que vous avez activés, rien d’autre. Ce qu’elle y lit part chez Anthropic comme la transcription.
- Les variables d’environnement de l’API Claude (comme `ANTHROPIC_API_KEY`) sont retirées du processus, donc NexQ ne transmet jamais de clé d’API à Claude. La session utilise le compte avec lequel vous vous êtes connecté : si cette connexion facture un compte d’API plutôt qu’une formule Pro ou Max, les Paramètres et le pied de page affichent « Cette connexion Claude facture un compte API, et non votre abonnement. » (en orange, jamais « Connecté »). Cela fonctionne quand même, aux tarifs de l’API ; connectez-vous avec votre compte Claude pour utiliser plutôt votre abonnement.
- Les images que vous collez ou capturez dans Demander partent avec votre question, comme la transcription, vers l’entreprise derrière le modèle que vous avez choisi (Anthropic pour Claude, ou le fournisseur de votre modèle OpenCode). Une capture d’écran peut contenir la vidéo ou les documents d’autres personnes. NexQ ne les enregistre pas ; le Journal IA ne garde que le texte.
- La transcription et le texte de contexte que vous envoyez sont traités par Anthropic selon les conditions de votre compte Claude, comme n’importe quelle conversation Claude. Choisissez un fournisseur local (Ollama, Whisper local) si l’audio et le texte doivent rester sur votre machine.

## Dépannage {#troubleshooting}

| Problème | Solution |
|---------|-----|
| « Claude introuvable » | Installez Claude Code ([guide d’installation](https://code.claude.com/docs/en/setup)), puis cliquez sur **Vérifier la connexion**. |
| « Installation npm de Claude Code détectée » | NexQ a besoin du programme d’installation natif (`claude.exe`), pas du paquet npm. Installez-le depuis le [guide d’installation](https://code.claude.com/docs/en/setup). |
| « Compte API » | Votre connexion Claude est une connexion d’API (Console). Exécutez `claude`, puis `/login` avec votre compte Claude. |
| « Non connecté » | Cliquez sur **Ouvrir un terminal pour se connecter**, connectez-vous, puis vérifiez à nouveau. |
| Première réponse lente | La première réponse d’une session est plus lente, le temps que la session se prépare ; les suivantes sont plus rapides. |
| Limite de débit ou d’utilisation | Attendez que votre limite se réinitialise, ou utilisez le fournisseur de secours. |

Voir aussi : [Choisir ses fournisseurs d’IA](ai-providers.md), [Guide de configuration](configuration.md), [Dépannage](troubleshooting.md).
