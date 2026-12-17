---
sourceHash: 33b321e73f4b
sidebarLabel: Notes en direct et briefing
description: Des notes par sujets, décisions et tâches pendant la réunion, et un briefing tiré de votre espace de travail. Activation, modèle, limite et confidentialité.
---

# Notes en direct et briefing {#live-notes-and-the-brief}

Deux assistants peuvent travailler à côté des réponses en direct pendant une réunion. Tous deux sont **désactivés tant que vous ne les activez pas**.

- Les **notes en direct** rédigent une page ordonnée de sujets, de décisions, de tâches et de questions pendant que vous parlez.
- Le **briefing** tient une courte fiche de ce que votre espace de travail sait déjà sur le sujet en cours de discussion, pour que les réponses en direct puissent s’en servir.

Ils tournent sur un modèle à eux, avec leur propre limite, et ils ne ralentissent ni ne bloquent jamais une réponse en direct.

## Prérequis {#prerequisites}

- Un fournisseur de LLM configuré ([Guide des fournisseurs d’IA](ai-providers.md))
- Pour le briefing, un [espace de travail](workspaces.md) qui contient quelque chose : des réunions passées, des documents, un dossier que vous avez autorisé, des points à aborder

## Afficher les panneaux {#show-the-panels}

Les deux sont des panneaux de la fenêtre de réunion. Ils sont masqués dans la disposition par défaut. Choisissez **Disposition > Panneaux > Notes en direct** (ou **Briefing**), ou choisissez la disposition **Notes**, qui les place côte à côte à droite ([Disposition de la fenêtre de réunion](meeting-layout.md)). Masquer le panneau n’arrête ni les notes ni le briefing.

## Notes en direct {#live-notes}

### Les activer {#turn-them-on}

1. Ouvrez le panneau **Notes en direct** dans une réunion en cours.
2. Sous **Activer pour**, choisissez **Cette réunion** ou **Chaque réunion**.
3. Cliquez sur **Activer les notes**.

Avant de les activer, le panneau indique quel modèle elles utiliseront, par exemple **Automatique, utilise Ollama · llama3.2 (active model)**.

**Cette réunion** désactive de nouveau les notes à la fin de la réunion. **Chaque réunion** les démarre dans chaque nouvelle réunion.

Vous pouvez aussi utiliser l’interrupteur **Prendre des notes en direct** dans **Paramètres > Notes en direct et briefing**. Pour arrêter les notes de la réunion en cours, choisissez **Arrêter les notes pour cette réunion** dans le menu **...** du panneau.

### Ce que vous obtenez {#what-you-get}

Une page, pas un chat. Elle est organisée ainsi :

- Des **sujets** sous forme de titres, chacun avec l’heure à laquelle il a commencé
- Une ligne de résumé sous un sujet quand il y en a une
- Des lignes **Note**, **Décision**, **Tâche** et **Question**, chacune marquée à sa façon (pas seulement par la couleur)
- Les personnes, les lieux, les organisations, les dates et les nombres mis à part. **Colorer les personnes et les lieux** active ou désactive la teinte. Les dates et les nombres sont de toute façon en caractères plus gras

Cliquez sur une heure pour aller à ce moment de la transcription.

### Les personnaliser {#make-them-yours}

Vous pouvez modifier n’importe quelle ligne. Cliquez dessus et appuyez sur `Enter` (ou `F2`) pour la modifier, sur `P` pour l’épingler, sur `Delete` pour la supprimer. Le menu **...** d’une ligne propose **Modifier**, **Épingler**, **Ajouter une ligne en dessous**, **Copier au format Markdown**, **Aller à ... dans la transcription** et **Supprimer**. Vous pouvez changer une ligne entre **Note**, **Décision**, **Tâche** et **Question**. **Annuler**, en bas, reprend votre dernière modification.

NexQ ne modifie ni ne supprime jamais une ligne que vous avez modifiée ou épinglée. Il ne touche que les deux derniers sujets, ajoute au plus 12 changements par mise à jour, et plafonne la longueur d’une ligne.

### Quand elles se mettent à jour {#when-they-update}

Avec **Mises à jour** sur **Automatique** (le réglage par défaut), NexQ met les notes à jour :

- Après environ 100 nouveaux mots et une courte pause de 2 secondes, et au moins 20 secondes après la dernière mise à jour
- Après 90 secondes sans mise à jour, si au moins 15 nouveaux mots attendent
- Quand vous cliquez sur **Mettre à jour maintenant** ou appuyez sur `N` dans la fenêtre de réunion
- À la fin de la réunion, une dernière fois, jusqu’à ce que ce qui reste soit couvert ou que 20 secondes environ soient écoulées. Cela ne retarde jamais la fin de la réunion

Rien ne tourne pendant les silences, et une seule mise à jour s’exécute à la fois. Si une réponse en direct est en cours de rédaction, les notes attendent.

**Manuel** (ou **Mettre à jour seulement sur demande** dans le menu **...**) ne s’exécute jamais sans demande, y compris à la fin de la réunion. La fin ne fait que marquer ce qui n’a jamais été envoyé (les notes indiquent alors **Non mises à jour automatiquement**), et **Mettre à jour les notes** et **Continuer** travaillent à partir de la transcription enregistrée comme pour n’importe quelle autre réunion terminée, en une seule pression.

**Comment les notes se sont terminées.** Quand la réunion est finie, le panneau et l’onglet **Notes** de la réunion indiquent comment les notes se sont terminées, avec un titre et une phrase :

| Titre | Phrase |
|---------|----------|
| **Terminées** | Les notes couvrent tout l’appel. |
| **Arrêtées à la limite** | Les notes se sont arrêtées à la limite que vous avez fixée. |
| **Arrêtées par une erreur** | Les notes se sont arrêtées à cause d’une erreur (l’erreur suit). |
| **Arrêtées par une limite d’utilisation** | Les notes se sont arrêtées parce que la limite d’utilisation de votre forfait a été atteinte. |
| **En pause** | Les notes étaient en pause à la fin de la réunion. |
| **Non mises à jour automatiquement** | Les notes étaient en mode manuel, elles n’ont donc pas été mises à jour d’elles-mêmes. |
| **Arrêtées prématurément** | La dernière mise à jour a manqué de temps. |
| **Arrêtées** | Vous avez arrêté les notes, ou vous les avez désactivées, avant la fin de la réunion. |
| **Interrompues** | NexQ a été fermé avant la fin des notes. |
| **Rien à noter** | Les notes ont lu tout l’appel et n’ont rien trouvé à noter. (La page des notes affiche alors **Rien à noter** au lieu d’être vide.) |
| **Arrêtées pour une autre réunion** | Les notes se sont arrêtées parce qu’une autre réunion a commencé (pendant leur mise à jour). |

**Non couvert.** NexQ détermine quelle partie de l’appel n’a jamais atteint les notes à partir de ce qui a été enregistré, donc on le sait quelle que soit la cause de l’arrêt (même si NexQ a été fermé en cours de route). Le panneau et l’onglet l’indiquent, par exemple **Non couvert : de 2:00 à 40:00**.

**Mettre à jour les notes** le couvre. Une seule pression fait autant de mises à jour que nécessaire sur la transcription enregistrée, jusqu’à ce que tout soit couvert, que la limite soit atteinte ou qu’une mise à jour échoue (10 minutes au plus en tout). Si les notes se sont terminées à la limite, **Continuer** relève la limite du montant fixé dans vos paramètres, puis couvre le reste en une seule pression. Ces deux boutons apparaissent aussi après la réunion, dans l’onglet **Notes**. Pendant que la mise à jour travaille, y compris entre ses passes, l’état reste **Prise de notes** et aucun bouton n’est proposé. Le panneau dit pourquoi elle ne peut pas s’exécuter quand c’est le cas : une autre réunion est en direct (elle n’entre jamais en concurrence avec une réunion en direct : elle est refusée tant qu’une autre réunion est en direct, et une mise à jour en cours s’arrête aussitôt quand une nouvelle réunion démarre, en indiquant **Arrêtées pour une autre réunion**), il n’y a pas de notes, rien de nouveau à ajouter, la limite est atteinte, ou la transcription enregistrée ne contient rien dans cette partie (l’avis **Non mises à jour**). Supprimer la réunion, ou arrêter les notes, arrête une mise à jour en cours. À la fin d’une réunion en direct, après trois échecs, NexQ fait un dernier essai limité, sauf si la cause ne peut pas changer en réessayant (pas de clé) ou s’il s’agit d’une limite du forfait.

Le panneau vous dit ce qu’il fait, avec des mots :

| Ce qu’il indique | Signification |
|--------------|---------|
| **Désactivé** | Les notes ne sont pas activées |
| **En attente de parole** | Activées, rien n’a encore été dit |
| **Activées** | Activées, entre deux mises à jour. En mode automatique, il affiche un compte à rebours, par exemple « prochaine mise à jour dans 12 s » |
| **Prise de notes** | Un appel au modèle est en cours |
| **En attente de votre action**, appuyez sur Mettre à jour maintenant | Mode manuel |
| **En pause** | Mises en pause par vous, à la limite, ou par une limite du forfait |
| **Arrêtées** | Arrêtées par vous, ou après des échecs répétés |

Les boutons suivent l’état. **Mettre à jour maintenant** (aussi `N`) est grisé pendant qu’un appel s’exécute. **Mettre en pause** et **Reprendre** mettent les notes en pause et les relancent. Après **Arrêter les notes pour cette réunion**, **Relancer les notes** les redémarre. Un bouton qui ne peut rien faire pour le moment n’est pas affiché. Une commande sans réunion en cours le dit au lieu de ne rien faire.

### Modèle, niveau de détail et langue {#model-detail-and-language}

Dans **Paramètres > Notes en direct et briefing**, ou **Modèle, niveau de détail et limite** dans le menu du panneau :

| Réglage | Choix |
|---------|---------|
| **Modèle** | **Automatique**, qui nomme le modèle qu’il utilisera, ou n’importe quel fournisseur, modèle et niveau d’effort que vous choisissez |
| **Mises à jour** | **Automatique** ou **Manuel** |
| **Niveau de détail** | **Bref**, **Standard** ou **Détaillé** |
| **Langue des notes** | **La langue de la réunion**, ou l’une des 12 langues |
| **Limite par réunion** | 30k, 60k, 120k, 240k ou 500k jetons |

**Automatique** fonctionne ainsi, et il est recalculé avant chaque exécution, donc un fournisseur vers lequel vous passez, ou une liste de modèles qui arrive plus tard, s’applique à l’exécution suivante (pas à une exécution déjà en cours). Avec un abonnement (Claude, Codex ou Antigravity) ou OpenCode (bêta), il utilise le niveau rapide de la CLI. Avec OpenAI, Anthropic, Gemini ou Groq, il prend le premier petit modèle d’une courte liste (un modèle nano, mini, Haiku, Flash ou Llama 8B, par exemple) que contient la liste de modèles de votre fournisseur. Cette liste est récupérée en arrière-plan, au plus une fois par jour, avec votre clé, et jamais pendant une réponse en direct. Tant qu’elle n’est pas arrivée, ou quand rien de la courte liste n’est proposé, il utilise votre modèle actif et le dit (« active model »). Avec OpenRouter, il utilise les prix qu’OpenRouter affiche : parmi les modèles de chat texte avec au moins 32k jetons de marge, en écartant les modèles gratuits sauf si votre modèle actif est gratuit, il prend le modèle le moins cher de la courte liste, où la lecture compte quatre fois plus que l’écriture. Avec Ollama, LM Studio ou un serveur personnalisé, il utilise toujours votre modèle actif, donc il n’est pas moins cher là. L’étiquette indique **(cheapest)** seulement quand le choix est le premier modèle de la courte liste (ou, sur OpenRouter, que rien d’éligible ne coûte moins), et **(small model)** sinon. Pour utiliser un modèle précis, choisissez-le vous-même. Le briefing et les suggestions de mémoire suivent la même règle.

Si votre modèle Automatique passe d’Ollama ou de LM Studio (un modèle sur votre PC) à un fournisseur en ligne, par exemple parce que vous avez changé de fournisseur dans les Paramètres, une ligne indique **Les notes utilisent maintenant (fournisseur) (en ligne).** avec **Ignorer**, pour que vous sachiez que la transcription quitte désormais votre PC. Le briefing dit la même chose. Elle s’affiche une fois par changement, jusqu’à ce que vous l’ignoriez.

Si le modèle ne peut pas répondre (pas de clé, limite du forfait, serveur arrêté), NexQ ne passe pas à un autre. Une limite du forfait affiche **Notes en pause** avec la raison et **Réessayer**. Trois échecs de suite affichent **Notes arrêtées** avec la raison. Les deux proposent **Changer de modèle**, ainsi que **Réessayer** ou **Relancer les notes**. NexQ peut aussi lire des notes venant d’un petit modèle local qui répond en lignes simples au lieu d’une sortie structurée, et il écarte tout ce qu’il ne peut pas lire.

### Coût et limite {#cost-and-the-limit}

Les notes utilisent les jetons de votre fournisseur, donc elles coûtent ce que votre fournisseur facture pour eux. NexQ garde chaque requête petite : il envoie les nouvelles lignes de la transcription et un court plan des notes jusqu’ici, pas toute la réunion de nouveau. Il compte les jetons que le fournisseur indique comme nouvelle entrée plus la sortie (ou une estimation quand le fournisseur ne le dit pas). Le pied de page l’affiche, par exemple **12k sur 120k jetons**.

La limite par défaut est de **120k jetons** par réunion. Quand les notes l’atteignent, elles se mettent en pause et le panneau demande :

> **Continuer à prendre des notes ?** Les notes ont utilisé 120k jetons, la limite que vous avez fixée. Continuer en ajoute 120k de plus.

Choisissez **Continuer** pour poursuivre (cela ajoute de nouveau le même montant) ou **Arrêter** pour garder les notes que vous avez. Rien de plus n’est envoyé tant que vous n’avez pas choisi. Choisissez une limite plus petite sous **Limite par réunion** si vous voulez un plafond plus serré. Une nouvelle limite s’applique aussitôt : la relever au-dessus de ce qui a été utilisé laisse reprendre les notes arrêtées à la limite, et l’abaisser en dessous les arrête.

Avec un abonnement Claude, Codex ou Antigravity, les notes utilisent votre forfait plutôt que de l’argent, et une limite du forfait les met en pause avec la raison. OpenCode (bêta) utilise le compte ou la clé du fournisseur que vous y avez choisi.

### Chapitres {#chapters}

Les **sujets** de vos notes sont aussi les **chapitres** de la réunion. Les chapitres ne demandent aucun appel de modèle supplémentaire ni aucun réglage : ils suivent les titres de sujets des notes en direct. Sans les notes, une réunion n’a pas de chapitres.

- **Dans la transcription en direct**, un chapitre apparaît sous forme d’un fin trait avec son heure de début et son titre, avant la première ligne prononcée après son début. Un sujet renommé dans les notes est renommé ici, et un sujet que vous supprimez des notes disparaît de la transcription.
- **Dans une réunion enregistrée**, les chapitres sont marqués sur la forme d’onde de l’audio par des lignes pointillées, et dans les exports par scénario ils deviennent des sections avec les lignes prononcées dans chacune : **Topics Covered** dans Notes d’étude (Cours) et **Agenda Items** dans Compte rendu de réunion (Réunion d’équipe). Ils sont enregistrés quand les notes se terminent, à la fin de la réunion, donc une réunion dont les notes ont été interrompues (NexQ fermé en cours de route) n’en garde aucun.
- **Pour d’autres applications**, l’outil `get_meeting` de [Connecter des applications d’IA](other-ai-apps.md) liste les chapitres d’une réunion avec leurs heures de début et de fin.

Un chapitre se termine là où commence le suivant. Si vous supprimez la transcription d’une réunion avec la [conservation](configuration.md#keeping-recordings-and-transcripts), ses chapitres restent.

### Conserver et exporter {#keep-and-export}

Les notes sont enregistrées au fur et à mesure, avec la réunion. Ouvrez une réunion passée et utilisez l’onglet **Notes** : il affiche la même page, modifiable, avec **Copier au format Markdown** et **Enregistrer dans un fichier** (un fichier `.md`). Dans le panneau en direct, **Tout copier en Markdown** se trouve dans le menu **...**.

### Les notes dans vos réponses {#notes-in-your-answers}

Les réponses **Récapitulatif** et **Suivi** contiennent un court plan des notes jusqu’ici, environ 700 jetons au plus, comme donnée de référence. Les autres actions n’en contiennent pas. Une réponse en direct n’attend jamais les notes.

### Ce que voient les notes {#what-notes-see}

Les notes en direct ne lisent **que la transcription** : les nouvelles lignes avec leur heure et leur intervenant, et les notes jusqu’ici. Elles ne lisent jamais vos documents, dossiers, outils, mémoire ni points à aborder, et elles n’utilisent pas du tout l’espace de travail. La transcription va au modèle que vous avez choisi pour les notes. Un modèle local la garde sur votre PC.

## Le briefing {#the-brief}

### L’activer {#turn-it-on}

Le briefing s’active **par espace de travail**, et c’est son seul interrupteur. Dans le panneau **Briefing**, cliquez sur **Activer le briefing**. Avant cela, le panneau indique quel modèle il utilisera. À partir de là, il démarre dans chaque réunion de cet espace de travail. **Désactiver le briefing** dans le menu **...** du panneau le désactive pour l’espace de travail. Le briefing est désactivé dans un espace de travail tant que vous ne faites pas cela. Ce n’est pas un interrupteur marche/arrêt dans les Paramètres : **Paramètres > Notes en direct et briefing** ne contient que son modèle et sa limite.

### Ce que vous obtenez {#what-you-get-1}

Une courte fiche qui suit la conversation :

- **Sujet en cours** : le sujet en cours de discussion, et l’ancienneté de la fiche (par exemple « il y a 12 s »). Dessous, une ligne avec le point à retenir, quand il y en a un.
- Jusqu’à **3 faits** tirés de votre espace de travail. Chaque fait a une couleur et une icône selon son origine : une réunion passée (bleu), un document (violet), un fichier de votre dossier (ambre) ou un point à aborder (vert). Les montants, les dates et les pourcentages sont en gras, ainsi qu’une courte amorce avant un deux-points.
- Sous chaque fait, une **pastille de source**. Cliquez dessus pour ouvrir l’origine du fait, dans la fenêtre principale :
  - une **réunion** s’ouvre au moment cité (la pastille indique l’heure, comme 1:05)
  - un **document** ouvre la Bibliothèque avec sa ligne marquée
  - un **fichier d’un dossier** affiche ce fichier, avec un bouton pour ouvrir son dossier
  - un **point à aborder** l’ouvre dans l’éditeur des points à aborder
- **Poser une question**, pour interroger l’assistant sur le sujet avec ses faits, et **Épingler**, pour garder le sujet en haut et ouvert après que la conversation est passée à autre chose
- **Sujets précédents** : chaque sujet terminé, replié en une seule ligne. Cliquez dessus pour l’ouvrir. Les 30 derniers sont conservés pour la réunion.

Rien n’est tronqué à l’écran : un long fait, sujet ou nom de source passe sur plusieurs lignes, et la fiche garde tout le texte. Seul un texte d’environ 1 000 caractères ou plus est coupé, et il se termine alors par des points de suspension (...) ; le survol le dit, et sa source contient le reste. (Les réponses en direct reçoivent une forme plus courte de chaque ligne, donc la longueur de ce que vous voyez ne change pas ce qu’elles coûtent.) Survolez une pastille de source pour voir son nom complet, ce qu’elle est et ce que fait un clic.

Une source dont NexQ n’a pas conservé l’origine s’affiche comme une simple étiquette en pointillés, pas comme un bouton, et son aide au survol dit pourquoi.

Ouvrir une source fait apparaître la fenêtre principale et masque la fenêtre de réunion ; le bouton **Revenir à la réunion** en haut de la fenêtre principale ramène la réunion. Avec **Masquer lors du partage d’écran** activé pendant une réunion, la fenêtre principale n’est jamais affichée depuis le briefing : la source y est préparée, vous recevez un message, et vous pouvez l’ouvrir après la réunion.

Si la fiche est trop ancienne pour les réponses, son ancienneté l’indique au survol et le bouton **Actualiser** en haut ressort.

Si rien dans l’espace de travail ne correspond, le panneau indique « Rien dans votre espace de travail sur ce sujet pour l’instant ».

Un fait n’apparaît que s’il cite un passage réellement envoyé au modèle, et si ses noms et ses nombres figurent dans ce passage. Quand le sujet change, l’ancienne fiche est masquée aussitôt (« L’ancienne fiche est masquée pour que les réponses ne l’utilisent pas. ») et une nouvelle est préparée.

**Les réponses en direct l’utilisent.** Chaque réponse en direct reçoit la fiche la plus récente quand elle a moins de 4 minutes et correspond à la configuration actuelle de l’espace de travail. Les réponses ne l’attendent jamais. Le panneau indique **Les réponses utilisent ce briefing tant qu’il est récent**, ou **Trop ancienne pour les réponses. Actualisez pour la réutiliser.** Si vous changez ce que la réunion utilise, la fiche est effacée.

### Comment ça marche {#how-it-works}

1. Toutes les 30 secondes de parole environ, NexQ cherche dans l’espace de travail **sur votre PC**. C’est une recherche par mots-clés parmi les réunions passées de l’espace de travail, les documents, les dossiers de sa Bibliothèque ([Dossiers](workspaces.md#folder-text-search)), les points à aborder marqués comme contexte d’IA et la mémoire enregistrée. Elle ne fait aucun appel au modèle.
2. Il ne demande une nouvelle fiche au modèle que lorsque la moitié des meilleurs passages a changé, que le sujet a changé, ou que vous cliquez sur **Actualiser**, et jamais plus souvent que toutes les 45 secondes. Il envoie environ 2 500 jetons de passages, la transcription récente, votre mémoire enregistrée, les instructions de l’espace de travail et les notes en direct de la réunion, s’il y en a.
3. Le modèle rédige la fiche en 350 jetons au plus.

**Mettre en pause** et **Reprendre** le mettent en pause et le relancent, et **Actualiser** crée une nouvelle fiche tout de suite (grisé pendant qu’une fiche est en cours de création). S’il s’est arrêté, **Recommencer** le redémarre. Un bouton qui ne peut rien faire pour le moment n’est pas affiché. L’état est dit avec des mots : **Désactivé**, **En attente de parole**, **Activées** (avec « prochaine mise à jour dans 12 s » entre deux appels), **Vérification de l’espace de travail** (un appel est en cours), **En pause** ou **Arrêtées**. Tant qu’il n’y a pas encore de fiche, le panneau indique **Rien à afficher pour l’instant**.

### Modèle et limite {#model-and-the-limit}

**Modèle et limite** dans le menu **...** du panneau, ou **Paramètres > Notes en direct et briefing**, règlent le modèle (**Automatique** nomme le modèle utilisé, selon la [même règle que les notes](#model-detail-and-language)) et la **Limite par réunion** : 30k, 60k, 120k (par défaut) ou 240k jetons. Une nouvelle limite s’applique aussitôt. Un briefing utilise environ 60k jetons par heure de conversation, donc la valeur par défaut couvre environ deux heures.

Quand la limite est atteinte, le briefing se met en pause et indique **Limite de jetons atteinte**, avec **Continuer** (ajoute le même montant) ou **Arrêter**. Si le modèle échoue, le panneau donne la raison et propose **Changer de modèle** et, quand c’est possible, **Réessayer**. Il ne passe jamais de lui-même à un autre fournisseur.

Le briefing ne peut pas être exporté, puisqu’il n’existe que pour le moment en direct.

### Ce que le briefing envoie {#what-the-brief-sends}

La transcription récente, les passages trouvés dans l’espace de travail pour ce sujet, votre mémoire enregistrée, les instructions de l’espace de travail et les notes en direct de la réunion vont au modèle que vous avez choisi pour le briefing. Seul l’espace de travail de la réunion, et ce qu’il utilise aussi, est consulté. Le briefing n’ouvre jamais de fichiers de lui-même. Les fichiers qui ressemblent à des secrets (des noms comme `.env`, `*.key`, ou contenant `credential`, `secret`, `token` ou `password`) ne sont même pas indexés.

## La confidentialité en un coup d’œil {#privacy-at-a-glance}

| | Notes | Briefing |
|---|-------|-------|
| Envoie au modèle | Les lignes de la transcription et les notes jusqu’ici | La transcription, des passages de l’espace de travail, la mémoire enregistrée, les instructions de l’espace de travail, les notes en direct |
| Lit l’espace de travail | **Jamais** | Oui, seulement l’espace de travail de la réunion et ce qu’il utilise |
| Tourne | Sur le modèle que vous choisissez, avec votre clé ou votre forfait | Pareil |
| Désactivé par défaut | Oui | Oui |
| Peut utiliser un modèle local | Oui | Oui |

## Conseils {#tips}

- **Commencez avec Automatique et Standard.** Avec un abonnement, c’est le niveau rapide. Avec les principaux fournisseurs d’API, c’est un petit modèle une fois que la liste de votre fournisseur est connue, et avec des serveurs locaux, c’est votre modèle actif. Le panneau nomme le modèle avant que vous n’activiez quoi que ce soit, pour que vous voyiez ce qu’il coûtera.
- **Utilisez un modèle local pour les notes** si vous ne voulez pas que la conversation quitte votre PC. Il peut être plus lent sur une longue réunion.
- **Activez le briefing dans les espaces de travail qui ont beaucoup de matière**, comme un client avec qui vous avez beaucoup parlé.
- **Appuyez sur N avant la fin** si vous voulez les notes jusqu’à la dernière minute. En mode automatique, une dernière mise à jour s’exécute de toute façon quand vous terminez la réunion. En mode manuel, non.

## Étapes suivantes {#next-steps}

- [Disposition de la fenêtre de réunion](meeting-layout.md) : placez les panneaux où vous voulez
- [Espaces de travail](workspaces.md) : ce que le briefing consulte
- [Chat de l’espace de travail](workspace-chat.md) : posez des questions après la réunion
- [Guide des fournisseurs d’IA](ai-providers.md) : choisissez le modèle des notes et du briefing
