---
sourceHash: e3d8a35ef5af
sidebarLabel: Espaces de travail
description: Un espace de travail réunit les réunions, chats et fichiers d’un travail, d’un client ou d’un cours : création, Bibliothèque, partage, archivage et mise à jour.
---

# Espaces de travail {#workspaces}

Un espace de travail est un lieu nommé pour les réunions, les chats et les fichiers d’un travail, d’un client ou d’un cours. Chacun garde ses propres réunions et ses propres chats. Ce que l’IA peut lire dans une réunion ou un chat dépend de l’espace de travail auquel il appartient, donc les documents d’un client n’apparaissent pas dans les réponses d’un autre client.

## Prérequis {#prerequisites}

- NexQ installé et lancé ([Premiers pas](getting-started.md))
- Rien d’autre. Vous avez déjà un espace de travail, nommé **Général**

## L’écran principal {#the-main-screen}

Le lanceur s’ouvre sur vos espaces de travail. Il comporte trois parties :

- **La liste à gauche.** Vos espaces de travail, puis les réunions de celui qui est ouvert, avec une zone de recherche qui cherche **Ici** ou **Partout**. Chaque espace de travail a une petite marque en forme d’onde, de sa propre couleur, pour les distinguer d’un coup d’œil.
- **Le milieu.** Le nom de l’espace de travail ouvert, une barre pour chacune de ses réunions (plus la barre est haute, plus la réunion est longue ; cliquez sur une barre pour l’ouvrir ; les 60 plus récentes sont des barres individuelles, et les plus anciennes sont regroupées en une barre par mois, nommée par exemple « 12 réunions précédentes »), le bouton **Démarrer la réunion**, et le [chat de l’espace de travail](workspace-chat.md).
- **La Bibliothèque à droite.** Les documents, les dossiers et les outils que cet espace de travail utilise, ses instructions, ses [points à aborder](talking-points.md) et sa mémoire.

Ce que vous voyez dépend de la largeur de la fenêtre :

| Largeur | Ce que vous obtenez |
|-------|--------------|
| 1100 px ou plus | Les trois parties côte à côte |
| 820 à 1099 px | La Bibliothèque glisse quand vous cliquez sur **Bibliothèque** (ou appuyez sur `Ctrl+Shift+Y`) |
| Moins de 820 px | La liste se réduit aux seules marques. Survolez une marque pour voir le nom |

Le lanceur s’ouvre en 1180 sur 740 pixels, ou 92 pour cent de votre écran si c’est plus petit. Il mémorise sa taille et son emplacement, et la fenêtre de réunion fait de même.

## Lire les réunions passées {#read-past-meetings}

Cliquez sur une réunion passée, ou donnez le focus à sa ligne et appuyez sur `Enter`. La réunion s’ouvre à côté de la liste, et sa ligne est mise en surbrillance. La Bibliothèque est masquée pendant la lecture. Choisissez une autre ligne pour changer de réunion, ou utilisez la flèche de retour dans l’en-tête de la réunion pour revenir à l’espace de travail. Dans les fenêtres de moins de 820 px de large, utilisez le bouton des réunions à gauche pour faire apparaître la liste.

Si vous redimensionnez la fenêtre ou faites glisser le séparateur, NexQ garde en place, quand c’est possible, la ligne de transcription sélectionnée ou le résultat de recherche actuel. Sans sélection, il prend une ligne proche du milieu de la transcription visible.

## Général {#general}

**Général** existe toujours. Il ne peut être ni supprimé ni archivé. Avant que vous ne créiez un autre espace de travail, tout ce que vous avez s’y trouve.

## Créer un espace de travail {#create-a-workspace}

1. Cliquez sur **+** à côté de **Espaces de travail** dans la liste, ou appuyez sur `Ctrl+Shift+N`. **Nouvel espace de travail** sur la page **Tous les espaces de travail** fait la même chose.
2. Remplissez le formulaire :

| Champ | Ce qu’il fait |
|-------|--------------|
| **Partir de** | **Vide**, ou n’importe quel espace de travail que vous avez déjà (les archivés sont listés en dernier). En choisir un remplit le formulaire à partir de lui et affiche **Reprendre** (voir [Partir d’un autre espace de travail](#start-from-another-workspace)) |
| **Nom** | 60 caractères au plus. Deux espaces de travail ne peuvent pas avoir le même nom |
| **Couleur** | Colore sa marque. Elle sert seulement à distinguer les espaces de travail |
| **Objectif** | Une ligne facultative (160 caractères) affichée sous le nom |
| **Instructions pour l’IA** | Comment travailler ici : qui sont les personnes, sur quoi se concentrer, le ton. Lues dans chaque réunion et chaque chat de cet espace de travail, après vos instructions générales |
| **Démarre comme** | Le scénario que les réunions utilisent quand vous les démarrez ici. Laissez **Aucun préréglage, utiliser mes paramètres habituels** pour utiliser votre scénario habituel |
| **Utiliser aussi Général** | Permet à cet espace de travail d’utiliser aussi les fichiers et les outils de Général. Désactivé pour un nouvel espace de travail. La ligne dessous indique combien de fichiers et d’outils Général contient |
| **Garder à part** | Coupe cet espace de travail de tous les autres (voir [Ce qui est partagé](#what-is-shared-between-workspaces)) |
| **Définir par défaut** | Fait de celui-ci l’espace de travail où démarrent les réunions quand vous n’en avez pas choisi |

3. Cliquez sur **Créer l’espace de travail**. Il s’ouvre aussitôt.

Pour modifier tout cela plus tard, cliquez sur **Modifier l’espace de travail** en haut de l’espace de travail, ou ouvrez **Paramètres** depuis le menu **...** de sa ligne.

### Le menu de la ligne {#the-row-menu}

Chaque espace de travail a un menu **...** dans la liste et sur la page **Tous les espaces de travail** :

- **Paramètres**
- **Épingler en haut** ou **Désépingler**
- **Définir par défaut**
- **Dupliquer** (ouvre **Nouvel espace de travail** déjà préparé à partir de celui-ci)
- **Archiver** ou **Rétablir**
- **Supprimer**

**Tout voir** (au-dessus de la liste) ouvre **Tous les espaces de travail**, une page avec recherche, tri (**Ordre personnalisé**, **Nom**, **Dernière activité**, **Nombre de réunions**), **Monter** et **Descendre** dans **Ordre personnalisé**, et un interrupteur pour les espaces de travail archivés.

Appuyez sur `Ctrl+Shift+O` n’importe où dans le lanceur, ou cliquez sur le nom de l’espace de travail en haut, pour passer à un autre espace de travail en saisissant une partie de son nom.

## L’espace de travail par défaut {#the-default-workspace}

Un espace de travail est l’espace par défaut. Au départ, c’est Général. Les réunions y vont quand vous les démarrez sans choisir d’espace de travail :

- Le raccourci `Ctrl+M`
- Le menu de l’icône de la zone de notification
- L’invite de détection d’appel, sauf si vous y choisissez un autre espace de travail

Quand vous appuyez sur **Démarrer la réunion** dans le lanceur, une boîte de dialogue de configuration s’ouvre d’abord. Elle propose l’espace de travail qui est ouvert. De haut en bas, elle comporte :

1. **Espace de travail**, et dessous **Utiliser aussi** (seulement quand vous avez plus d’un espace de travail). Avec plus de six espaces de travail, **Espace de travail** est un champ où l’on peut chercher, au lieu d’une rangée de boutons
2. **Scénario**
3. **Mode audio**
4. **Enregistrer l’audio**
5. **Mémoriser ces paramètres pour la prochaine fois**
6. **Démarrer la réunion**

Quand vous avez des paramètres mémorisés, la boîte de dialogue s’ouvre en version compacte : une ligne de badges (mode audio, espace de travail, scénario) et un bouton **Démarrer la réunion**, avec **Modifier les paramètres** pour ouvrir la liste complète. Le badge de l’espace de travail indique **Changer** ; cliquer dessus ouvre la liste complète. L’invite de détection d’appel a un bouton d’espace de travail pour la même raison.

Le scénario vient du premier de ceux-ci qui s’applique :

1. Celui que vous avez choisi pour cette réunion
2. Le **Démarre comme** de l’espace de travail
3. Votre scénario habituel : celui que vous avez mémorisé avec **Mémoriser ces paramètres pour la prochaine fois**, ou **Démarrer comme** dans les paramètres de détection d’appel quand un appel démarre depuis l’invite de détection
4. Le **Scénario actif** dans Paramètres, sous Scénarios IA (Réunion d’équipe tant que vous n’en choisissez pas un autre). C’est avec lui que démarrent `Ctrl+M` et la zone de notification quand rien de ce qui précède ne s’applique

Démarrer une réunion ne change jamais le **Scénario actif** : une réunion démarrée en Entretien ne fait pas d’Entretien le scénario par défaut de la suivante.

Rien ne change le scénario d’une réunion déjà en cours.

Pour changer l’espace de travail par défaut, choisissez **Définir par défaut** sur un autre espace de travail. L’espace de travail par défaut ne peut être ni archivé ni supprimé tant qu’un autre n’a pas pris sa place.

## Réunions dans aucun espace de travail {#meetings-in-no-workspace}

**Un espace de travail qui a disparu.** Si l’espace de travail dans lequel on demande de démarrer une réunion a été archivé, supprimé ou ne peut pas être lu, NexQ ne classe pas la réunion ailleurs, car cela utiliserait du contenu que vous n’avez pas choisi. La réunion démarre **non classée dans un espace de travail** et n’utilise le contenu de personne. Un avis le dit, et le bouton de l’espace de travail dans la fenêtre de réunion indique **Aucun espace de travail**. Choisissez-en un depuis ce bouton pour la classer. D’ici là, elle ne peut pas non plus utiliser d’autres espaces de travail.

**Non classées.** Les réunions dans aucun espace de travail sont réunies sous **Non classées** : une ligne dans la liste à gauche (avec leur nombre), et une ligne sur la page **Tous les espaces de travail**. Les deux n’apparaissent que s’il y en a au moins une. La page les liste, les plus récentes d’abord, avec une zone de recherche dès qu’il y en a plus de cinq. **Classer dans…** sur une réunion la déplace vers un espace de travail que vous choisissez, et **Tout classer dans…** les déplace toutes vers un seul espace de travail. Classer est le geste normal, donc il suit [les règles de déplacement d’une réunion](#move-a-meeting).

## Ce qu’il y a dans un espace de travail {#what-is-in-a-workspace}

Le panneau **Bibliothèque** liste ce que l’IA peut utiliser dans cet espace de travail. Chaque ligne indique le nom que vous lui avez donné, son type (**Document**, **Dossier** ou **Outil**) et son état en toutes lettres.

### Ajouter des documents {#add-documents}

Cliquez sur **Ajouter** en haut de la Bibliothèque, ou utilisez **Choisir des fichiers** sous la liste. Vous pouvez aussi déposer des fichiers sur la fenêtre. NexQ lit les fichiers PDF, texte, Markdown, Word et Excel (`.xlsx`). Un fichier que vous ajoutez ici appartient à cet espace de travail. **Coller du texte comme note** enregistre ce que vous collez sous forme de document Markdown.

Si vous utilisez la base de connaissances locale (voir [Utiliser Context Intelligence](rag-context.md)), les nouveaux documents y sont indexés automatiquement.

### Ajouter un dossier {#add-a-folder}

Choisissez **Ajouter > Dossier** et sélectionnez un dossier, par exemple un coffre de notes. L’IA le lit mais ne le modifie jamais. Un dossier de la Bibliothèque est utilisé : NexQ le lit et le tient à jour tout seul (voir [Dossiers](#folder-text-search)). Retirez-le de la Bibliothèque pour cesser de l’utiliser.

### Ajouter un outil (serveur MCP) {#add-a-tool-mcp-server}

Choisissez **Ajouter > Outil (serveur MCP)** et suivez le formulaire. Le serveur rejoint la bibliothèque et cet espace de travail ensemble. Les interrupteurs des outils et les valeurs secrètes restent dans **Paramètres > Sources personnelles**. Utilisez **Gérer dans les paramètres** sur une ligne pour y aller.

### Réutiliser quelque chose que vous avez déjà ajouté {#reuse-something-you-already-added}

Tout n’existe qu’une fois dans la **bibliothèque**, et les espaces de travail y renvoient. Pour utiliser un fichier, un dossier ou un outil dans un autre espace de travail, choisissez **Ajouter > Depuis la bibliothèque : fichiers, notes, dossiers, outils**, cochez ce que vous voulez et cliquez sur **Ajouter**. Rien n’est copié.

### Ce que vous pouvez faire avec une ligne {#what-you-can-do-with-a-row}

- **La renommer.** Cliquez sur le nom. Votre nom n’est qu’une étiquette ; le fichier garde le sien. Un dossier ou un outil dont l’enregistrement a disparu s’affiche comme **Un dossier qui a été retiré** ou **Un outil qui a été retiré**, jamais comme un code.
- **Épingler un document.** Un document épinglé est proposé en premier à chaque réponse du chat de l’espace de travail, jusqu’à un quart de ce qu’une réponse peut contenir.
- **Retirer de cet espace de travail.** La bibliothèque le garde, et les autres espaces de travail continuent de l’utiliser.
- **Retirer de la bibliothèque** (documents). Il quitte chaque espace de travail qui l’utilise et son index est supprimé. Le fichier sur votre disque n’est pas touché.
- **Réindexer** (documents, quand la base de connaissances locale est activée).

L’état d’une ligne est l’un de ceux-ci :

| Ce que vous voyez | Ce que cela signifie |
|--------------|---------------|
| **Prêt**, avec un nombre de jetons | Un document que NexQ a lu |
| **Lecture de son texte** ou **Indexation** | NexQ y travaille encore |
| **Indexé · 638 fichiers** | Un dossier que NexQ a lu, avec le nombre de fichiers |
| **Indexation : 120 sur 638** | NexQ est en train de lire le dossier |
| **Mis à jour à l’instant** | Un fichier du dossier a changé et NexQ l’a relu |
| **Introuvable** | Le fichier ou le dossier a été déplacé ou supprimé. Cliquez sur **Retirer**, ou remettez-le |
| **Désactivé dans les paramètres** | Vous l’avez désactivé dans Paramètres > Sources personnelles |

### Recherche de texte dans les dossiers {#folder-text-search}

Chaque dossier de la Bibliothèque d’un espace de travail est utilisé. Il n’y a aucun interrupteur à activer. NexQ lit les fichiers qu’il contient, donc le chat de l’espace de travail, le [briefing](live-notes-and-brief.md) et l’assistant de réunion peuvent y trouver des passages. Avec un fournisseur d’API, les passages qui correspondent à une question vont à ce fournisseur. Pour cesser d’utiliser un dossier, retirez-le de la Bibliothèque.

NexQ lit les fichiers `.md`, `.txt`, `.pdf`, `.docx` et `.xlsx` et ignore :

- Les dossiers cachés et système, et `node_modules`
- Les fichiers qui ressemblent à des secrets : noms commençant par `.env` ou `id_`, se terminant par `.pem`, `.key` ou similaire, ou contenant `credential`, `secret`, `token` ou `password`
- Les fichiers de plus de 2 Mo, et tout ce qui dépasse 5 000 fichiers dans un dossier
- Les liens et les jonctions, qui ne sont jamais suivis

Les fichiers ignorés sont listés. Un dossier avec des fichiers ignorés affiche **N fichiers ignorés** dans sa ligne. Cliquez dessus pour ouvrir **Ignorés dans (dossier)**, avec le chemin de chaque fichier et la raison (trop volumineux, nom qui ressemble à un secret, caché, au-delà de la limite). Rien n’est modifié ni retiré. Les fichiers ignorés qu’on ne peut pas rattacher à un dossier sont listés sous la Bibliothèque comme **N fichiers ignorés**.

NexQ surveille chaque dossier de la Bibliothèque : un fichier que vous ajoutez, modifiez, renommez ou supprimez est relu quelques secondes après avoir cessé de changer. Toutes les 30 minutes, il vérifie aussi tout une fois, au cas où un changement aurait été manqué (un lecteur réseau, par exemple). Si quelque chose semble anormal, ouvrez le menu **...** de la ligne du dossier et choisissez **Réindexer maintenant**. L’indexation attend pendant qu’une réunion est en cours.

Pendant la construction de l’index, la Bibliothèque indique **Indexation en cours : 312 sur 540**, et la zone de chat et l’estimation du contexte précisent que les résultats peuvent omettre des fichiers pas encore indexés.

Avec un abonnement (Claude, Codex ou Antigravity) ou OpenCode (bêta), un chat ou une réunion peut aussi lire les fichiers des dossiers de l’espace de travail lui-même (voir [Sources personnelles](claude-subscription.md#personal-sources)).

### Résumés et extraits {#summaries-and-extracts}

Une réunion a un seul résumé : celui que vous ou NexQ avez rédigé dans son onglet **Résumé**. Le chat le lit en premier quand il parcourt de nombreuses réunions. Une réunion sans résumé envoie à la place un court **extrait** : son titre, sa date, des termes clés et quelques lignes de sa transcription, produits sur votre PC sans aucun appel à l’IA.

NexQ n’écrit plus de « récapitulatifs » séparés en arrière-plan. Par défaut, il rédige lui-même le résumé normal à la fin d’une réunion (**Rédiger un résumé après chaque réunion** dans **Paramètres > Général**, activé par défaut ; voir [Configuration](configuration.md#write-a-summary-after-each-meeting)). Il envoie la transcription à votre modèle d’IA, donc il ne le fait jamais pour une réunion tenue à l’écart de l’IA ni pour une réunion très courte. En cas d’échec, l’onglet Résumé de la réunion affiche l’erreur avec **Réessayer**. Rien ne réessaie tout seul.

Les réunions plus anciennes ne sont pas résumées en masse. Pour rédiger le résumé de l’une d’elles, faites un clic droit dessus dans une liste et choisissez **Résumer**, ou ouvrez-la et utilisez l’onglet Résumé.

Si vous utilisiez **Préparer des récapitulatifs avec l’IA** dans une version antérieure, ces récapitulatifs sont supprimés au démarrage de NexQ. Vos propres résumés ne sont pas touchés, et le paramètre a disparu.

### Les boutons de la base de connaissances {#the-knowledge-base-buttons}

Quand la base de connaissances locale est activée, le bas de la Bibliothèque affiche **Construire la base de connaissances** ou **Mettre à jour la base de connaissances**, **Tester une recherche**, et un avertissement quand des paramètres ont changé et qu’une reconstruction est nécessaire. Ils fonctionnent comme toujours.

## Ce qui est partagé entre les espaces de travail {#what-is-shared-between-workspaces}

Les espaces de travail partagent du **contenu** : documents, dossiers, outils, points à aborder et mémoire enregistrée. Ils ne partagent jamais les réunions ni les chats. Les réunions et les chats d’un espace de travail ne viennent que de cet espace de travail.

Une réunion utilise :

- L’espace de travail dans lequel elle est classée (son **espace d’origine**)
- **Général**, quand l’espace d’origine a **Utiliser aussi Général** activé
- Tout espace de travail que vous avez choisi dans **Utiliser aussi** pour cette réunion (cela s’appelle emprunter)

Les instructions viennent uniquement de l’espace de travail d’origine.

Un chat d’espace de travail utilise son propre espace de travail et, si **Utiliser aussi Général** est activé, Général. L’emprunt est réservé aux réunions.

### Garder à part {#keep-separate}

**Garder à part** sert au travail qui ne doit se mélanger à rien d’autre, par exemple celui d’un client. Un espace de travail gardé à part :

- N’utilise jamais le contenu de Général
- Ne peut pas emprunter un autre espace de travail
- Ne peut pas être emprunté par un autre espace de travail

NexQ explique pourquoi quand vous essayez. Si un espace de travail devient gardé à part, tous les emprunts qui le concernent prennent fin.

### Le changer pendant une réunion {#changing-it-during-a-meeting}

La fenêtre de réunion a un bouton d’espace de travail dans son en-tête. Son menu propose des choix **Classer dans …** (l’espace d’origine) et des interrupteurs **Utiliser aussi …**. Le changement s’applique à partir de la prochaine réponse, et NexQ le dit : ce qui a déjà été dit reste dans l’appel. Une session d’abonnement Claude peut redémarrer en arrière-plan pour prendre le changement en compte. Si un changement retire du contenu, ce qui a été produit à partir de ce contenu pour cette réunion disparaît aussi : son briefing, ses propres versions des points à aborder et leurs coches.

## Déplacer une réunion {#move-a-meeting}

Utilisez **Déplacer vers un espace de travail** sur une réunion dans la liste ou dans les détails de la réunion. Vous ne pouvez pas déplacer une réunion vers un espace de travail archivé.

Quand une réunion quitte un espace de travail, cet espace de travail oublie ce qu’il en avait appris :

- Les suggestions de mémoire qui en venaient sont supprimées. La mémoire que vous avez enregistrée garde son texte mais perd son lien avec la réunion
- Ses chats cessent d’utiliser la réunion. Leurs résumés condensés sont abandonnés, car ils peuvent la citer, et les sources qui y renvoyaient perdent leur titre et leur texte
- Les emprunts qui n’ont plus de sens prennent fin

## Fichiers, dossiers et outils dans aucun espace de travail {#files-folders-and-tools-in-no-workspace}

NexQ ne remplit Général qu’une seule fois, lors de la mise à niveau. Ensuite, un document, un dossier ou un outil qui arrive dans la bibliothèque sans être classé nulle part est listé comme **dans aucun espace de travail** dans **Ajouter > Depuis la bibliothèque : fichiers, notes, dossiers, outils**, et aucune réunion ni aucun chat ne l’utilise. Ajoutez-le à un espace de travail depuis cette liste. Ce que vous ajoutez depuis un espace de travail, ou depuis les Paramètres, est classé en même temps que l’ajout (depuis les Paramètres, cela va dans l’espace de travail par défaut).

## Partir d’un autre espace de travail {#start-from-another-workspace}

N’importe quel espace de travail peut servir de modèle pour un nouveau. Dans **Nouvel espace de travail**, choisissez-le sous **Partir de** (ou choisissez **Dupliquer** dans le menu **...** d’un espace de travail, ce qui ouvre le même formulaire avec cet espace de travail déjà choisi).

Le formulaire se remplit à partir de l’espace de travail : nom (avec « copie » ajouté), couleur, objectif, instructions, **Démarre comme**, **Utiliser aussi Général** et **Garder à part**. Les deux interrupteurs que vous ne voyez pas dans le formulaire, les suggestions de mémoire et le briefing en direct, suivent aussi. Tout reste modifiable avant que vous ne cliquiez sur **Créer l’espace de travail**. **Définir par défaut** ne suit jamais. Si vous changez un champ vous-même, choisir ensuite un autre espace de travail ou **Vide** laisse votre changement tranquille.

**Reprendre** liste ce que l’espace de travail contient, tout étant coché :

| Type | Ce qui se passe |
|------|--------------|
| **Documents**, **Notes**, **Dossiers**, **Outils** | Liés, pas dupliqués : les deux espaces de travail utilisent les mêmes fichiers, dossiers et outils (avec vos noms et vos épinglages), et rien n’est relu ni réindexé. Une note est partagée, donc la modifier dans l’un la modifie dans l’autre. L’autorisation de chercher dans le texte d’un dossier n’est pas reprise : autorisez-la de nouveau dans le nouvel espace de travail |
| **Points de discussion** | Copiés comme nouveaux points |
| **Mémoire** | Seulement les entrées enregistrées, copiées comme nouvelles entrées. Les suggestions que vous n’avez pas enregistrées ne suivent jamais |
| **Vocabulaire** | La liste propre de noms et de termes de l’espace de travail, copiée (votre vocabulaire global s’applique de toute façon partout) |

Chaque type est une ligne avec une case à cocher, son icône et **n sur m**. Une case mixte signifie que seuls certains de ses éléments sont cochés. Cliquez sur une ligne pour ouvrir ses éléments et les cocher un par un ; une liste qui devient longue défile dans le formulaire, et une zone de filtre apparaît dès qu’elle contient plus de douze éléments. **Ne rien sélectionner** ne reprend que la configuration. Survolez un type pour obtenir de l’aide.

C’est une copie ponctuelle : ensuite, les deux espaces de travail sont indépendants. Les réunions, les chats et l’emprunt ne suivent jamais.

## Archiver et supprimer {#archive-and-delete}

**Archiver** masque un espace de travail de la liste. Tout est conservé, et **Afficher les archivés** le liste de nouveau. **Rétablir** l’annule. Vous ne pouvez pas démarrer une réunion dans un espace de travail archivé ni en emprunter un.

**Supprimer** demande ce qu’il advient de ce qu’il contient :

| Choix | Ce qui se passe |
|--------|--------------|
| **Déplacer vers Général** (par défaut) | Ses réunions, ses chats et ses points à aborder passent dans Général. Sa mémoire enregistrée est supprimée avec lui, et la boîte de dialogue indique combien d’éléments. Les fichiers restent dans votre bibliothèque |
| **L’archiver plutôt** | Le masque. Tout est conservé, mémoire comprise |
| **Supprimer tout son contenu** | Supprime définitivement ses réunions (avec leurs enregistrements), ses chats, ses points à aborder et sa mémoire. Cette action est irréversible |

Les chats des autres espaces de travail qui utilisaient du contenu de celui-ci cessent de l’utiliser, et une réponse de chat en cours de rédaction à partir de lui s’arrête (voir [Chat de l’espace de travail](workspace-chat.md#when-something-an-answer-used-leaves-the-workspace)). Supprimer un espace de travail ne supprime jamais de documents de la bibliothèque. Les réunions qui avaient emprunté l’espace de travail perdent ce qui en venait.

## Ce qui se passe quand vous mettez à jour {#what-happens-when-you-upgrade}

NexQ ajoute les espaces de travail à vos données existantes, et le fait en toute sécurité :

1. **Une copie d’abord.** Avant de modifier votre base de données pour la première fois, NexQ en enregistre une copie sous le nom `nexq-before-workspaces.db` dans le dossier de données de l’application, à côté de `nexq.db` (`%APPDATA%\com.nexq.app\` sous Windows). Il ne le fait que si vous avez des réunions ou des documents, et une seule fois. La copie est supprimée au premier démarrage après 14 jours, car elle contient encore des transcriptions que vous avez pu supprimer depuis. Si la copie ne peut pas être faite, NexQ l’écrit dans son journal et continue, puisque la mise à niveau ne fait qu’ajouter des choses.
2. **Tout va dans Général.** Toutes vos réunions, tous vos documents, dossiers et outils sont dans Général, et Général est l’espace de travail par défaut. Tant que vous ne créez pas un autre espace de travail, les réponses fonctionnent comme avant. Une note en haut le dit jusqu’à ce que vous l’ignoriez : « Vos réunions et vos fichiers sont dans Général. Les nouveaux espaces de travail gardent les leurs. »
3. **La mise à niveau se fait en tout ou rien.** Si une étape de la mise à niveau vers les espaces de travail échoue, rien n’est modifié. NexQ affiche « Les espaces de travail ne sont pas disponibles pour le moment. Tout est dans Général et NexQ fonctionne comme avant. » et réessaie au prochain démarrage.
4. **Les dossiers sont lus une fois dans un espace de travail.** Un dossier de Général est lu en arrière-plan, petit à petit, et jamais pendant une réunion.

## Si NexQ ne peut pas ouvrir vos réunions {#if-nexq-cant-open-your-meetings}

NexQ ne crée, ne met à niveau ni n’écrase jamais une base de données qu’il ne peut pas utiliser. À la place des espaces de travail, le lanceur affiche un écran qui dit ce qui ne va pas, que rien n’a été supprimé, et le chemin complet de votre fichier (`nexq.db`). Les Paramètres et le pied de page fonctionnent toujours, et vous ne pouvez pas démarrer de réunion depuis cet écran. Les quatre cas :

| Titre | Ce que cela signifie | Ce que vous pouvez faire |
|-------|---------------|-----------------|
| **NexQ n’a pas pu ouvrir vos réunions** | Le fichier n’a pas pu être lu (endommagé, tronqué, vide) | **Restaurer une copie**, **Ouvrir le dossier de données**, ou **Démarrer avec une base de données vide** |
| **Vos réunions ont été enregistrées par une version plus récente de NexQ** | Cette version est plus ancienne que celle qui les a utilisées en dernier, donc elle les laisse intactes | **Installer la version plus récente de NexQ**, **Ouvrir le dossier de données** |
| **NexQ n’a pas pu terminer la mise à jour de vos données** | La mise à niveau de vos réunions vers cette version n’a pas abouti | **Réessayer** (redémarre NexQ), **Ouvrir le dossier de données** |
| **Vos réunions sont en cours d’utilisation** | Un autre NexQ ou un autre programme utilise le fichier | **Réessayer** une fois l’autre programme fermé, **Ouvrir le dossier de données** |

**Copies.** Pour un fichier endommagé, **Restaurer une copie** liste les copies que NexQ peut ouvrir et vérifier, avec la date, l’heure, le nombre de réunions et la taille. NexQ crée `nexq-before-workspaces.db` lors de la mise à niveau (conservé 14 jours) ; une restauration conserve aussi les fichiers qu’elle remplace, sous les noms `nexq.db.damaged-` suivis d’un nombre. Une restauration, et **Démarrer avec une base de données vide** (qui demande d’abord confirmation), mettent les anciens fichiers de côté sous de nouveaux noms. Elles ne suppriment jamais rien, et NexQ vous demande de redémarrer ensuite. Si le courant est coupé en plein milieu, le démarrage suivant annule une récupération qui n’avait pas mis de côté tous les anciens fichiers, et laisse votre fichier tel qu’il était. Si tous les anciens fichiers étaient déjà de côté, il termine la récupération. Aucune des deux n’est possible pendant qu’une réunion ou un enregistrement est en cours.

**Une vérification quotidienne.** Environ deux minutes après le démarrage de NexQ, puis au plus une fois par jour (jamais pendant une réunion ni pendant qu’un enregistrement est en cours de sauvegarde), NexQ vérifie le fichier ouvert à la recherche de dommages, sans le modifier. S’il en trouve, un avis indique **Votre fichier de réunions est endommagé**, que NexQ continue de travailler avec lui et n’a rien modifié, et où se trouvent les copies de vos réunions. Fermer l’avis le masque jusqu’au prochain démarrage, et il revient tant que les dommages sont là.

## Conseils {#tips}

- **Un espace de travail par client, travail ou cours.** Mettez-y les documents et les instructions qui vont ensemble. Plus vous gardez de choses à l’écart, plus les réponses sont pertinentes.
- **Gardez Général pour ce qui est vraiment partagé.** Activez **Utiliser aussi Général** pour les espaces de travail qui en ont besoin.
- **Utilisez Garder à part pour tout ce qui est confidentiel.** C’est le seul réglage appliqué dans les deux sens.
- **Nommez vos fichiers.** Un nom comme « Tarifs 2026 » vous aide à lire la Bibliothèque et les sources des réponses.

## Étapes suivantes {#next-steps}

- [Chat de l’espace de travail](workspace-chat.md) : posez des questions sur les réunions et les fichiers d’un espace de travail
- [Disposition de la fenêtre de réunion](meeting-layout.md) : organisez les panneaux
- [Points à aborder](talking-points.md) : des notes que vous lisez pendant un appel
- [Notes en direct et briefing](live-notes-and-brief.md) : des notes écrites pendant que vous parlez
- [Mémoire](memory.md) : des faits que l’espace de travail garde
- [La Bibliothèque](library.md) : documents, dossiers et outils, et les pastilles Connaissances et Outils
- [Utiliser Context Intelligence](rag-context.md) : documents et base de connaissances locale
