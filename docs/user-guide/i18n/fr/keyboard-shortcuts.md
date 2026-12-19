---
sourceHash: 0c5ad3c106be
sidebarLabel: Raccourcis clavier
description: Les raccourcis clavier de NexQ : globaux, de réunion, touches de l’overlay, espaces de travail, panneaux et zone de notification, et comment les modifier.
---

# Raccourcis clavier {#keyboard-shortcuts}

NexQ propose trois types de raccourcis clavier : des **raccourcis globaux** qui fonctionnent même quand l’application n’a pas le focus, des **raccourcis de réunion** qui fonctionnent pendant une réunion active quand la fenêtre de NexQ a le focus, et des **touches d’overlay** isolées pour les panneaux de l’overlay de réunion. Chacun peut être modifié dans Paramètres > Raccourcis clavier (Échap, qui ferme les panneaux ouverts, est la seule exception). Les touches des tableaux ci-dessous sont les valeurs par défaut.

## Configuration des raccourcis {#hotkey-configuration}

![Panneau de paramètres Raccourcis clavier](../../website/public/screenshots/docs/settings-hotkeys.webp)

Paramètres > Raccourcis clavier est une liste unique de tous les raccourcis, regroupés selon leur fonction : Réunions, Fenêtres et affichage, IA et Demander, Confidentialité et Panneaux de l’overlay. Chaque ligne indique l’action, une courte description, une étiquette précisant où la touche fonctionne (Toute application, Overlay, Fenêtre de réunion ou Dans NexQ) et la touche elle-même. La zone de recherche en haut trouve une action par son nom ou par sa touche, par exemple `ctrl+m`.

- **Modifier une touche** : cliquez dessus et appuyez sur la nouvelle. `Esc` annule, et `Tab` quitte sans rien changer. Le changement prend effet aussitôt et est enregistré.
- **Non défini** : si deux actions étaient enregistrées sur la même touche (une ancienne version l’autorisait), la seconde garde sa touche par défaut quand elle est libre, et affiche sinon **Non défini**. Rien d’autre ne change. Cliquez sur la ligne pour lui donner une touche.
- **Réinitialiser** : une ligne qui n’est pas sur sa touche par défaut a un petit bouton de réinitialisation. **Tout réinitialiser** dans l’en-tête remet toutes les touches en place (les interrupteurs ci-dessous restent tels quels).
- **Où une touche fonctionne** : une touche pour **Toute application** demande Ctrl, Alt ou Cmd/Win maintenu avec une autre touche, par exemple `Ctrl+Shift+H`. Une touche **Dans NexQ** est une touche unique, avec ou sans modificateurs ; les touches des espaces de travail et la touche du Journal de développement sont des touches Dans NexQ qui demandent Ctrl, Alt ou Cmd, pour ne pas gêner la saisie. Une touche d’**Overlay** est une seule lettre ou un seul chiffre, pressé seul.
- **Une seule vérification de conflit** : une touche ne peut appartenir qu’à une seule action. Si vous en choisissez une déjà prise, NexQ indique quelle action l’utilise et garde l’ancienne touche. Les touches que NexQ se réserve (`Escape`, Ctrl+C et les autres touches d’édition, et `Ctrl+Shift+D`, qui active le mode démo, une touche de développeur qui n’est pas listée) ne peuvent pas être utilisées.
- **Une autre application a la touche** : si le système refuse une touche pour Toute application parce qu’un autre programme la détient déjà, NexQ vous le signale et vous pouvez en choisir une autre. Si cela arrive plus tard, au démarrage de NexQ, un avis nomme l’action désactivée.
- **Interrupteurs** : chaque touche Toute application a un interrupteur. Désactivez-le pour rendre la touche aux autres applications pendant que NexQ tourne ; l’action reste accessible depuis les menus et les boutons.

Les lignes Masquer lors du partage d’écran, Aider depuis n’importe quelle application et capture dans Paramètres > Général affichent leur touche et un lien **Modifier dans Raccourcis clavier** : il ouvre cette page à cette ligne et la met brièvement en surbrillance.

## Raccourcis globaux {#global-shortcuts}

Ces raccourcis sont enregistrés au niveau du système et fonctionnent quelle que soit l’application qui a le focus.

| Raccourci | Action | Description |
|----------|--------|-------------|
| `Ctrl+M` | Démarrer / terminer la réunion | Démarre une nouvelle réunion si aucune n’est active ; termine la réunion en cours si une est en cours |
| `Ctrl+B` | Basculer entre l’overlay et le tableau de bord | Bascule entre le launcher (tableau de bord) et la fenêtre de l’overlay (réunion). Sans réunion en cours, il ramène le tableau de bord. Dans un éditeur de texte de NexQ, comme l’éditeur de points à aborder, il met la sélection en gras à la place |
| `Ctrl+,` | Ouvrir / fermer les paramètres | Affiche ou masque le panneau de paramètres |
| `Ctrl+Shift+H` | Masquer lors du partage d’écran | Active ou désactive Masquer lors du partage d’écran |
| `Ctrl+Shift+Space` | Aider depuis n’importe quelle application | Pendant une réunion, génère Aider (IA) sans passer à NexQ. Arrête une réponse automatique en cours |
| `Ctrl+Shift+S` | Capturer l’écran dans Demander | Pendant une réunion avec Claude (abonnement) ou OpenCode, fige vos écrans pour que vous puissiez faire glisser une zone (`Enter` prend tout l’écran où se trouve votre souris, `Esc` ou un clic droit annule), puis joint une image de cette zone à la zone Demander, l’ouvre et y place le curseur ; appuyez sur Enter pour envoyer. Windows uniquement pour l’instant. Les fenêtres de NexQ elles-mêmes sont exclues de l’image. Non utilisé avec les autres fournisseurs, ni avec un modèle OpenCode qui ne peut pas voir les images, de sorte que la touche reste libre pour vos autres applications (utilisez plutôt **Lire le texte à l’écran** dans ce cas) |

**Sous Linux avec Wayland**, **Démarrer / terminer la réunion** et **Basculer entre l’overlay et le tableau de bord** (`Ctrl+M` et `Ctrl+B`, sauf si vous les avez modifiés) passent par le service de raccourcis globaux de votre bureau (GNOME 48 ou ultérieur, KDE Plasma 6), et fonctionnent donc depuis n’importe quelle application. Au premier démarrage de NexQ, le bureau vous demande de les confirmer (vous pouvez y choisir d’autres touches), et il mémorise votre choix. Le bureau possède alors les touches : Paramètres > Raccourcis clavier affiche la touche qu’il indique et vous renvoie vers les paramètres du système pour la changer (GNOME : Paramètres > Applications > NexQ ; KDE Plasma : Configuration du système > Clavier > Raccourcis). En désactiver un dans Paramètres > Raccourcis clavier rend la touche aux autres applications ; le réactiver affiche de nouveau la boîte de dialogue du bureau. Les autres raccourcis globaux (Paramètres, Masquer lors du partage d’écran, Aider depuis n’importe quelle application) passent encore par X11 pour l’instant : sous KDE Plasma et sous X11, ils fonctionnent depuis n’importe quelle application, mais sous GNOME avec Wayland, uniquement quand une application X11 (exécutée via XWayland) a le focus. Les raccourcis de réunion ci-dessous fonctionnent normalement dans les fenêtres de NexQ.

## Raccourcis de réunion {#meeting-shortcuts}

Ces raccourcis fonctionnent quand une réunion est active et que la fenêtre de NexQ (launcher ou overlay) a le focus. Ils ne se déclenchent pas pendant la saisie dans des champs de saisie, des zones de texte ou des listes déroulantes.

| Raccourci | Action | Mode IA |
|----------|--------|---------|
| `Space` | Générer Aider (IA) | Aider : analyse la conversation et apporte une aide contextuelle. Arrête une réponse automatique en cours |
| `1` | Dire | Suggère ce que vous devriez dire ensuite d’après la conversation |
| `2` | Raccourcir | Condense la discussion récente en un bref résumé |
| `3` | Suivi | Génère des questions de suivi ou des points de discussion |
| `4` | Récapitulatif | Fournit un récapitulatif de la conversation jusqu’ici |
| `5` | Demander | Ouvre la zone de saisie de question libre pour des requêtes IA personnalisées |

Ces touches d’overlay nécessitent une réunion en cours. Elles ne fonctionnent qu’en touches seules (sans Ctrl, Alt, Meta ni Shift maintenu), et chacune peut être remplacée par une autre lettre ou un autre chiffre dans Paramètres > Raccourcis clavier. `Escape` est fixe, et c’est la seule qui fonctionne aussi pendant la saisie dans un champ.

| Raccourci | Action |
|----------|--------|
| `B` | Ajouter un signet au point actuel de la réunion |
| `S` | Ouvrir ou fermer le panneau des statistiques des intervenants |
| `K` | Ouvrir ou fermer le panneau des signets |
| `M` | Couper ou rétablir le son de votre microphone (« Vous ») |
| `N` | Mettre à jour les notes en direct maintenant (quand les notes en direct sont activées et ne sont pas déjà en cours de mise à jour) |
| `Escape` | Désélectionner les lignes de transcription choisies ; si aucune n’est choisie, ranger les panneaux que vous avez ouverts à la volée (statistiques des intervenants, signets, Journal des appels IA, journal de développement) |

`Ctrl+Shift+L` affiche ou masque le panneau Journal de développement. Comme les touches des espaces de travail ci-dessous, il peut être modifié dans Paramètres > Raccourcis clavier.

Quand des lignes de transcription sont choisies (survolez une ligne et cliquez sur son cercle, ou `Ctrl`-clic ; `Shift`-clic pour une plage), les touches Aider, Dire et Suivi interrogent ces lignes plutôt que toute la conversation, et `5` ouvre la zone de question de la barre de sélection. Voir [Interroger les lignes que vous choisissez](interview-copilot.md#ask-about-lines-you-pick).

> Dans la zone Demander, `Ctrl+V` joint une capture d’écran copiée (abonnement Claude, ou OpenCode avec un modèle qui lit les images). `Ctrl+Shift+S` capture l’écran pour vous ; voir [Interroger à propos de ce qui est à l’écran](claude-subscription.md#asking-about-something-on-screen). Les captures d’écran peuvent inclure la vidéo ou les documents d’autres personnes et sont envoyées, avec votre question, à l’entreprise qui est derrière le modèle que vous avez choisi (Anthropic pour Claude, ou le fournisseur de votre modèle OpenCode) ; NexQ ne les enregistre pas.

Sous Windows, **Lire le texte à l’écran** dans Demander fige vos écrans comme la touche de capture d’écran : faites glisser la zone voulue (une zone plus petite écarte le texte sans rapport), ou appuyez sur `Enter` pour tout l’écran où se trouve votre souris, ou sur `Esc` pour annuler. NexQ reconnaît le texte localement, à la pleine résolution de l’écran, et uniquement pour cette zone. Les fenêtres de NexQ elles-mêmes sont exclues de ce qu’il lit. Cela fonctionne avec tous les modèles, puisque seul le texte est envoyé. Le résultat apparaît dans le brouillon modifiable (jusqu’à 2000 caractères ; NexQ vous indique si le texte a été raccourci pour tenir). Relisez-le avant d’appuyer sur Enter, car il peut inclure du texte provenant des fenêtres ou des documents d’autres personnes. Envoyer le brouillon partage son texte avec le modèle sélectionné. La zone capturée est supprimée après la reconnaissance. Les captures d’écran, en revanche, nécessitent un modèle qui lit les images ; avec tout autre modèle, utilisez Lire le texte à l’écran.

> **Remarque :** les touches numériques (`1` à `5`) fonctionnent avec le clavier principal comme avec le pavé numérique. Elles ne se déclenchent que si aucune touche de modification (Ctrl, Alt, Meta, Shift) n’est maintenue, et il en va de même pour les autres touches d’action.

## Espaces de travail {#workspaces}

Ces raccourcis fonctionnent dans le launcher (`Cmd` remplace `Ctrl` sous macOS). Les touches ci-dessous sont les valeurs par défaut ; chacune peut être modifiée dans Paramètres > Raccourcis clavier.

| Raccourci | Action |
|----------|--------|
| `Ctrl+Shift+O` | Changer d’espace de travail : saisissez une partie du nom, `Up` et `Down` pour vous déplacer, `Enter` pour ouvrir |
| `Ctrl+Shift+N` | Créer un nouvel espace de travail |
| `Ctrl+Shift+Y` | Afficher ou masquer la Bibliothèque, quand la fenêtre est trop étroite pour l’afficher à côté du chat |

Dans le [chat de l’espace de travail](workspace-chat.md), `Enter` envoie la question et `Shift+Enter` ajoute une ligne.

### Se déplacer dans le tableau de bord {#moving-around-the-dashboard}

Chaque liste est un seul arrêt de tabulation, ce qui évite de tabuler à travers chaque réunion ou fichier pour la dépasser. Tab atterrit sur la ligne que vous avez utilisée en dernier.

| Raccourci | Action |
|----------|--------|
| `Up` et `Down` | Ligne précédente ou suivante dans la liste des espaces de travail, la liste des réunions ou la Bibliothèque |
| `Home` et `End` | Première ou dernière ligne |
| `Enter` | Ouvrir la ligne |
| `Right`, touche `Menu` ou `Shift+F10` | Passer aux actions propres à la ligne (étoile, renommer, déplacer, supprimer, menu) ; `Right` de nouveau passe à la suivante |
| `Left` ou `Escape` | Retour à la ligne |
| `F6` et `Shift+F6` | Zone suivante ou précédente : espaces de travail et réunions, chat, Bibliothèque, barre d’état |
| `Tab` depuis le haut de la page | Liens d’accès rapide : vers les espaces de travail et les réunions, vers le chat, vers la Bibliothèque |

## Panneaux de la fenêtre de réunion {#meeting-window-panels}

Avec un onglet de panneau ayant le focus (voir [Disposition de la fenêtre de réunion](meeting-layout.md)) :

| Raccourci | Action |
|----------|--------|
| `Left` et `Right` | Onglet précédent ou suivant |
| `Home` et `End` | Premier ou dernier onglet |
| `Alt+Shift+Left` et `Alt+Shift+Right` | Déplacer l’onglet d’une place dans sa rangée |
| Touche `Menu`, `Shift+F10` ou `Alt+Down` | Ouvrir le menu Déplacer du panneau |
| `Escape` | Annuler un glisser en cours |

Avec un séparateur entre deux panneaux ayant le focus :

| Raccourci | Action |
|----------|--------|
| Touches fléchées | Redimensionner de 16 pixels |
| `Shift` et touches fléchées | Redimensionner de 64 pixels |
| `Home` et `End` | Plus petite et plus grande taille |
| `Enter` | Égaliser les deux panneaux |

## Panneau Points à aborder {#talking-points-panel}

Avec la note ayant le focus dans le panneau Points à aborder ([Points à aborder](talking-points.md)) :

| Raccourci | Action |
|----------|--------|
| `Space` | Lancer ou mettre en pause le défilement automatique (il ne lance pas de réponse IA ici) |
| `Enter` | Cocher la ligne en cours, ou aller au point suggéré |
| `Backspace` | Revenir où vous étiez après un grand saut |
| `+` et `-` | Texte plus grand ou plus petit |
| Flèche, `Page Up`, `Page Down`, `Home`, `End` | Faire défiler vous-même |

Dans l’éditeur : `Ctrl+B`, `Ctrl+I` et `Ctrl+U` pour le gras, l’italique et le souligné, `Ctrl+Alt+1` à `3` pour les titres, `Ctrl+Shift+8` et `Ctrl+Shift+7` pour les listes à puces et numérotées.

## Zone de notification {#system-tray}

NexQ vit dans la zone de notification de Windows. Modes d’interaction :

| Action | Résultat |
|--------|--------|
| Clic sur l’icône de la zone de notification | Ramener NexQ : l’overlay de réunion pendant une réunion, sinon le tableau de bord |
| Clic du milieu sur l’icône de la zone de notification | Couper ou rétablir le son du microphone |
| Clic droit sur l’icône de la zone de notification | Ouvrir le menu contextuel : Ouvrir le tableau de bord (et Afficher l’overlay pendant une réunion) en premier, puis démarrer/arrêter la réunion, copie rapide, paramètres et quitter |

Avec **Masquer lors du partage d’écran** activé, NexQ n’a pas de bouton dans la barre des tâches : l’icône de la zone de notification et `Ctrl+B` sont donc le moyen d’y revenir. Sous macOS, un clic sur l’icône de la barre des menus ouvre le menu.

## Conseils {#tips}

- **Overlay pendant les réunions** : utilisez `Ctrl+B` pour faire apparaître l’overlay toujours au premier plan pendant que votre application de réunion (Zoom, Teams, etc.) est au premier plan. L’overlay est transparent et reste au-dessus des autres fenêtres.
- **Aide IA rapide** : pendant une réunion, appuyez sur `Ctrl+Shift+Space` depuis n’importe quelle application (y compris votre application de réunion) pour obtenir une réponse IA instantanée sans passer à NexQ, ce qui compte quand vous partagez votre écran. `Space` fait la même chose quand la fenêtre de NexQ a le focus.
- **Couper les sources indépendamment** : vous pouvez couper la transcription STT de « Vous » (micro) ou de « Autres » (audio système) indépendamment depuis les commandes de l’overlay. Cela met en pause la transcription de cette source sans arrêter la capture audio ni l’enregistrement.
