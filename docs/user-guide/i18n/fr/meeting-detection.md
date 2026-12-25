---
sourceHash: 94b1d9f135b5
sidebarLabel: Détection des réunions
description: NexQ repère un appel Zoom, Teams, Meet ou Webex et propose de démarrer la réunion, la démarre seul ou l’ignore, et la termine à la fin de l’appel.
---

# Détection des réunions {#meeting-detection}

Quand un appel démarre dans Zoom, Microsoft Teams, Google Meet, Webex ou une autre application d’appel, NexQ le remarque. Pour chaque application, vous choisissez ce qui se passe : NexQ vous demande, démarre une réunion tout seul, ou laisse cette application tranquille. Quand l’appel se termine, NexQ peut aussi terminer la réunion.

La détection des réunions fonctionne sous Windows, sous macOS 14 (Sonoma) ou une version ultérieure, et sous Linux avec PipeWire. Ce qu’elle peut reconnaître sur un Mac ou sous Linux dépend de votre système : voir [macOS et Linux](#macos-and-linux). Là où elle ne peut pas fonctionner, l’interrupteur est désactivé et indique pourquoi.

## Comment ça marche {#how-it-works}

NexQ vérifie toutes les 3 secondes quelle application utilise votre microphone (vous pouvez changer cette fréquence, de toutes les secondes à toutes les 10 secondes). Chaque vérification prend quelques millisecondes. Quand une application d’appel garde le microphone pendant quelques secondes, NexQ y voit une réunion. **Il n’écoute jamais l’audio avant le début d’une réunion** : il lit seulement quel processus a le microphone ouvert, et les titres des fenêtres de cette application.

- **Applications de bureau.** Une application d’appel compte dès qu’elle utilise le microphone.
- **Navigateurs.** Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc et, sur un Mac, Safari ne comptent que lorsque leur onglet actif est un appel. Les navigateurs utilisent aussi le microphone pour d’autres choses, comme la dictée vocale et les enregistreurs.
- **Une invite par appel.** Si vous ignorez l’invite, elle ne reviendra pas pour le même appel. Un appel est considéré comme terminé environ 10 secondes après que l’application a libéré le microphone.
- **Jamais pendant un enregistrement.** Aucune invite n’apparaît tant qu’une réunion NexQ est déjà en cours.

## Quelles applications sont détectées {#which-apps-are-detected}

| Application | Application de bureau | Dans un navigateur (le titre de l’onglet) | Par défaut |
|---|---|---|---|
| Zoom | Zoom | « Zoom Meeting » ou « Zoom Webinar » | Demander |
| Microsoft Teams | Teams | « ... \| Microsoft Teams » | Demander |
| Google Meet | aucune | « Meet - ... » ou « Google Meet » | Demander |
| Webex | Webex | « Webex » | Demander |
| GoTo | GoTo, GoToMeeting | « GoTo Meeting », « GoToMeeting », « GoTo Webinar », « GoToWebinar » | Demander |
| RingCentral | RingCentral, RingCentral Meetings | « RingCentral » | Demander |
| Whereby | aucune | « Whereby » | Demander |
| Jitsi | Jitsi Meet | « Jitsi » dans le titre, y compris pour une instance auto-hébergée | Demander |
| Gather | Gather | « Gather » ou « Gather Town » | Ne pas demander |
| Element | Element | « Element » | Ne pas demander |
| Slack huddles | Slack | une page ou une fenêtre contextuelle Slack qui indique « huddle » | Ne pas demander |
| Discord | Discord | « Discord » | Ne pas demander |
| WhatsApp | WhatsApp | « WhatsApp » | Ne pas demander |

Les applications de messagerie sont désactivées par défaut, car un appel y est une fonction secondaire, et un message vocal occupe lui aussi le microphone. Activez-en une dans les Paramètres si vous y tenez des réunions.

Une application qui ne figure pas dans cette liste n’est pas détectée. Pour l’enregistrer quand même, démarrez la réunion vous-même.

## macOS et Linux {#macos-and-linux}

Les applications d’appel de bureau sont reconnues sur tous les systèmes pris en charge. Pour un appel dans un onglet du navigateur, NexQ doit lire les titres des fenêtres du navigateur, et tous les systèmes ne le permettent pas :

| Système | Appels dans un onglet du navigateur |
|---|---|
| macOS 14 ou ultérieur | Une fois que vous avez autorisé NexQ sous **Réglages Système > Confidentialité et sécurité > Accessibilité**. L’accès à l’enregistrement de l’écran convient aussi. |
| Linux sous X11 | Oui |
| Linux sous KDE Plasma (Wayland) | Oui |
| Linux sous un autre bureau Wayland, comme GNOME | Dans Firefox. Dans les autres navigateurs seulement s’ils tournent sous XWayland. |

Quand il manque quelque chose, **Paramètres > Général > Détecter les réunions** le dit. Sur un Mac, **Autoriser dans les Réglages Système** y demande l’accès. Si NexQ dit toujours que l’accès manque après une mise à jour alors que son interrupteur est activé, retirez NexQ de la liste Accessibilité et ajoutez-le de nouveau.

Si une application d’appel libère le microphone pendant que votre son est coupé, NexQ peut y voir la fin de l’appel. Cliquez sur **Continuer** quand le compte à rebours apparaît, ou désactivez [la fin de la réunion avec l’appel](#ending-the-meeting-when-the-call-ends).

## Choisir ce qui se passe pour chaque application {#choose-what-happens-for-each-app}

Ouvrez **Paramètres > Général > Détecter les réunions**. Sous **Quand un appel démarre dans**, chaque application propose trois choix :

| Choix | Ce que fait NexQ |
|---|---|
| **Demander** | Affiche l’invite en haut de votre écran. Cliquez sur **Démarrer NexQ** pour commencer. |
| **Démarrage auto** (Démarrer automatiquement) | Démarre une réunion sans demander. Le démarrage est discret : la fenêtre de la réunion ne prend ni l’écran ni le clavier à l’appel. |
| **Ne pas demander** | Laisse l’application tranquille. |

Les applications de réunion démarrent sur **Demander**. Les applications de messagerie (Gather, Element, Slack huddles, Discord, WhatsApp) démarrent sur **Ne pas demander**.

Une réunion démarrée automatiquement porte le nom de l’appel (ou celui de l’application quand l’appel n’a pas de titre), est classée dans votre espace de travail par défaut et démarre avec le scénario de cet espace de travail, ou avec **Démarrer comme** quand l’espace de travail n’en a pas.

### Si vous utilisiez une version antérieure {#if-you-used-an-earlier-version}

Les versions antérieures avaient un interrupteur marche/arrêt pour chacun de Zoom, Teams, Google Meet, Webex, Slack et Discord. NexQ conserve vos choix : une application qui était activée passe sur **Demander**, et une application désactivée sur **Ne pas demander**. Slack et Discord, qui étaient désactivés au départ, restent donc sur **Ne pas demander** sauf si vous les avez modifiés. Les applications nouvelles dans la version 3.3.0 prennent les valeurs par défaut ci-dessus. Rien n’est passé sur **Démarrage auto** à votre place.

## Le nom de la réunion {#the-meeting-name}

L’invite remplit le titre de l’appel quand l’application en affiche un :

| Application | Source du titre |
|---|---|
| Microsoft Teams | Le titre de la fenêtre de la réunion (`Weekly sync \| Microsoft Teams` donne « Weekly sync ») |
| Google Meet | Le titre de l’onglet quand Meet affiche le nom de l’événement du calendrier. Un simple code de réunion (`abc-defg-hij`) signifie qu’il n’y a pas de titre. |
| Zoom | La fenêtre de réunion de Zoom s’intitule en général simplement « Zoom Meeting », donc le nom est souvent vide. |
| Webex | Le titre de la fenêtre de la réunion, quand elle en a un |
| GoTo, RingCentral, Whereby, Jitsi | Dans un navigateur, ce qui reste du titre de l’onglet après le nom de l’application. Leurs applications de bureau n’affichent aucun titre. |
| Slack, Discord, WhatsApp, Element, Gather | Aucun. Un appel y porte le nom d’une personne ou d’un salon, donc NexQ utilise le nom de l’application. |

Cliquez sur le nom dans l’invite pour saisir le vôtre. NexQ le place devant le nom habituel et relie les deux par un tiret. Si vous saisissez `Weekly sync`, la réunion s’appelle `Weekly sync`, un tiret, puis `Meeting 2026-10-23 15:02`. Sans titre, c’est le nom de l’application qui vient en premier, par exemple `Zoom`, un tiret, puis `Meeting 2026-10-23 15:02`.

Le chevron à côté de **Démarrer NexQ** choisit le type de réunion (Réunion d’équipe, Entretien, Cours…) pour cet appel, et le bouton de l’espace de travail choisit l’espace de travail.

## La pastille {#the-pill}

Une fois qu’une réunion a démarré à partir d’un appel, que vous ayez appuyé sur **Démarrer NexQ** ou que l’application soit sur **Démarrage auto**, l’invite se transforme en une petite pastille en haut de votre écran : **Réunion démarrée · Zoom**. Elle a deux boutons :

- **Annuler** termine la réunion et la supprime. Il n’est là que pendant les 60 premières secondes de la réunion. Ensuite, le bouton devient **Terminer**, qui arrête la réunion et la conserve.
- **Ouvrir** fait apparaître la fenêtre de la réunion. Une réunion démarrée automatiquement reste à l’écart tant que vous n’appuyez pas dessus.

La pastille disparaît d’elle-même après environ 4 secondes. Placez la souris dessus, ou donnez-lui le focus au clavier, pour la garder ouverte jusqu’à 15 secondes. Après cela, elle se ferme quand même, de sorte qu’une souris oubliée dessus ne peut pas la retenir. **Esc** la ferme.

## Terminer la réunion quand l’appel se termine {#ending-the-meeting-when-the-call-ends}

**Terminer la réunion à la fin de l’appel** est activé par défaut, et le reste en cas de mise à jour. Cela ne concerne qu’une réunion démarrée à partir d’un appel détecté. Une réunion que vous avez démarrée vous-même, ou une réunion en présentiel, n’est jamais terminée de cette façon.

Quand l’appel se termine, une pastille apparaît : **Appel terminé · Fin dans 30 s**.

- **Continuer** l’annule. Cette réunion n’est plus terminée automatiquement.
- **Terminer maintenant** termine la réunion aussitôt, comme si vous aviez appuyé sur Arrêter.
- Ne faites rien, et la réunion se termine au bout des 30 secondes. Si l’appel revient avant (vous l’avez rejoint de nouveau), le compte à rebours est annulé.

Rejoindre de nouveau et changer d’appareil audio sont assez brefs pour ne pas compter : le compte à rebours ne démarre qu’après environ 10 secondes sans appel. Si un autre appel prend le relais, par exemple si vous quittez un appel Zoom et rejoignez un appel dans Teams, la première réunion se termine aussitôt et le nouvel appel est traité selon le choix de son application (une invite, un démarrage automatique, ou rien).

Désactivez l’interrupteur sous **Paramètres > Général > Détecter les réunions** et aucune réunion ne se termine toute seule.

## Autres paramètres {#other-settings}

**Paramètres > Général > Détecter les réunions** comporte aussi :

- **Activé/désactivé.** La détection est activée par défaut.
- **Démarrer comme.** Le type de réunion avec lequel démarre une invite.
- **Masquer l’invite après.** 30 secondes, 1 minute (par défaut), 2 minutes, ou jusqu’à la fin de l’appel. Le minuteur est suspendu tant que votre souris est sur l’invite.
- **Rechercher les appels.** La fréquence des vérifications de NexQ : toutes les 1, 2, 3 (par défaut), 5 ou 10 secondes.

Clavier : **Entrée** démarre la réunion et **Esc** ignore l’invite. Quand [Masquer lors du partage d’écran](../../README.md#privacy) est activé, l’invite et la pastille sont aussi masquées lors du partage d’écran.

Prévenez toujours les autres participants que la réunion est transcrite.
