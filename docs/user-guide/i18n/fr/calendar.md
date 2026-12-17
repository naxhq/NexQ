---
sourceHash: c2a99db13690
sidebarLabel: Calendrier
description: Ajoutez votre calendrier Google ou Outlook à NexQ avec un lien secret ICS, sans connexion : réunions nommées d’après l’événement et prochaine réunion.
---

# Calendrier {#calendar}

NexQ peut lire votre calendrier. Quand une réunion démarre, elle porte le nom de l’événement et mémorise qui était invité, et l’écran d’accueil affiche votre prochaine réunion avec un bouton **Rejoindre**. Vous ne vous connectez à rien : vous collez le lien secret d’un calendrier.

Ouvrez **Paramètres > Réunion > Calendrier**. Chaque commande y est accompagnée d’un bouton **i** qui explique à quoi elle sert.

## Ce qu’il fait {#what-it-does}

- **Nomme la réunion.** Quand vous démarrez une réunion dans les 15 minutes qui précèdent le début d’un événement (ou pendant qu’il se déroule), la réunion prend le titre de l’événement. Un titre que vous avez saisi vous-même n’est jamais remplacé.
- **Mémorise les personnes.** L’organisateur et les personnes invitées à l’événement sont enregistrés avec la réunion.
- **Montre la suite.** Sous l’en-tête de l’écran d’accueil, une ligne comme « Suivant : Weekly sync à 14:00 » apparaît quand un événement est en cours ou commence dans le jour qui suit. **Rejoindre** ouvre son lien Zoom, Teams, Google Meet, Webex, GoTo, Whereby ou Jitsi dans votre navigateur. Seuls les liens issus de votre propre calendrier sont ouverts.
- **Aide la détection des réunions.** Quand une application d’appel est détectée et n’affiche aucun titre, l’invite peut proposer le titre de l’événement en cours.

Il n’envoie pas de rappels et n’écrit pas dans votre calendrier. Les événements nouveaux ou modifiés apparaissent à la lecture suivante (voir ci-dessous).

## Ajouter un calendrier {#add-a-calendar}

1. Obtenez le lien secret du calendrier (voir ci-dessous).
2. Collez-le dans **Lien du calendrier** et appuyez sur **Ajouter** (ou sur Entrée).
3. NexQ le lit une fois pour le vérifier. Si le lien est incorrect, la page dit pourquoi et rien n’est enregistré. S’il fonctionne, vous voyez une courte forme masquée comme `calendar.google.com/…cdef` et la date de sa dernière mise à jour.

Vous pouvez ajouter jusqu’à 5 calendriers. Pour changer un lien, **Retirez** le calendrier et collez le nouveau. La page n’affiche plus jamais un lien enregistré.

### Google Calendar {#google-calendar}

Ouvrez Google Calendar sur le web. Allez dans Paramètres, choisissez le calendrier sous « Paramètres de mes calendriers », puis **Intégrer le calendrier**. Copiez l’**Adresse secrète au format iCal**.

### Outlook {#outlook}

Ouvrez Outlook sur le web. Allez dans Paramètres, Calendrier, Calendriers partagés, **Publier un calendrier**. Choisissez le calendrier et **Peut afficher tous les détails**, sélectionnez **Publier**, puis copiez le **lien ICS**. Certaines organisations désactivent la publication. Dans ce cas, il n’y a pas de lien à coller.

Un lien qui commence par `webcal://` fonctionne aussi. NexQ le lit comme `https://`. Les liens `http://` simples sont refusés, car un lien secret ne doit pas circuler en clair.

## Le garder à jour {#keeping-it-up-to-date}

NexQ lit chaque lien toutes les 15 minutes, et de nouveau quand vous appuyez sur **Actualiser**. Une lecture qui ne trouve rien de nouveau ne télécharge rien (elle demande au serveur si le fichier a changé). La fenêtre va de la veille aux 7 jours suivants. Les événements récurrents (quotidiens, hebdomadaires, etc.), les jours retirés d’une série, les occurrences déplacées et les fuseaux horaires, y compris les noms de fuseau de Windows comme « Eastern Standard Time », sont tous compris. Une série conserve son heure locale lors d’un changement d’heure.

Si une lecture échoue, les derniers bons événements restent et la ligne d’état dit ce qui s’est passé, par exemple « Impossible de joindre le calendrier. Dernière mise à jour : 10:42 ». « Le lien du calendrier ne fonctionne plus » signifie que le lien a été réinitialisé ou supprimé du côté du calendrier : collez-en un nouveau.

## Confidentialité {#privacy}

- **Le lien est secret.** Toute personne qui l’a peut lire ce calendrier. NexQ le conserve dans le gestionnaire d’informations d’identification de Windows (le Trousseau macOS ou le Secret Service de Linux sur ces systèmes), pas dans vos fichiers de paramètres, et ne l’écrit jamais dans son journal ni dans un message d’erreur. La page des paramètres n’en montre jamais qu’une forme masquée.
- **Ce qui quitte votre ordinateur.** Seulement la demande du fichier du calendrier, via vos paramètres réseau (proxy compris), vers l’adresse que vous avez collée. NexQ n’envoie aucun identifiant de connexion ni rien sur vous ou vos réunions.
- **Ce qui est conservé.** Les événements sont gardés en mémoire pour la fenêtre ci-dessus. Une réunion nommée d’après un événement conserve avec elle le titre, l’heure, les personnes et le lien de participation de cet événement.
- **Si le lien est divulgué,** réinitialisez-le dans les paramètres du calendrier lui-même, puis retirez-le ici et collez le nouveau.

## Dépannage {#troubleshooting}

- **« Ce lien ne mène pas à un calendrier ».** Vous avez collé une adresse de page ordinaire, pas l’adresse ICS secrète. Copiez le lien en suivant les étapes ci-dessus.
- **« Le fichier du calendrier est trop volumineux ».** NexQ lit des fichiers de 15 Mo maximum. Publiez un calendrier plus petit, par exemple sans des années d’anciens événements.
- **Pas de bouton Rejoindre.** L’événement n’a pas de lien que NexQ reconnaît. Il examine le lieu, la description et le champ de conférence de l’événement.
- **Rien n’apparaît sous l’en-tête.** La ligne n’affiche qu’un événement en cours ou qui commence dans les 24 heures, pas les événements de toute la journée ni les blocs de plus de 8 heures.

Voir aussi [Détection des réunions](meeting-detection.md) et [Premiers pas](getting-started.md).
