---
sourceHash: b27deae6e4b0
sidebarLabel: Configuration audio
description: Capture audio à deux voix, choix du micro et de la sortie, Écouter, intervenants, enregistrement et dépannage des problèmes audio courants dans NexQ.
---

# Guide de configuration audio {#audio-setup-guide}

NexQ utilise un modèle audio à deux parties pour capturer et transcrire séparément les deux côtés d’une conversation. Ce guide explique comment fonctionne la capture audio, comment configurer vos appareils et comment résoudre les problèmes audio courants.

## Fonctionnement de l’audio à deux parties {#how-dual-party-audio-works}

NexQ capture deux flux audio indépendants :

- **Canal « Vous »** : votre microphone, qui capte votre voix
- **Canal « Autres »** : capture de la sortie système (WASAPI sous Windows, Core Audio taps sous macOS 14.2+, PipeWire sous Linux), qui capte les participants distants

Chaque canal a ses propres :
- Sélection d’appareil audio
- Fournisseur STT (vous pouvez en utiliser un différent pour chaque canal)
- Commande de coupure du son (met la transcription en pause sans arrêter la capture audio)
- Indicateur de niveau audio (pour la surveillance en temps réel)

Cette séparation garantit une transcription propre, avec des étiquettes d’intervenants exactes.

## Paramètres des appareils audio {#audio-device-settings}

![Panneau de paramètres Audio et appareils](../../website/public/screenshots/Setting/Setting-Audio%20and%20Devices.png)

Le panneau de paramètres Audio et appareils permet de sélectionner et de tester les appareils d’entrée et de sortie, de configurer les options d’enregistrement et de surveiller les niveaux audio en temps réel.

## Sélectionner votre microphone {#selecting-your-microphone}

### Configuration {#configuration}

1. Ouvrez Paramètres (`Ctrl+,`) > Audio et appareils
2. Sous **« Vous » (microphone)**, sélectionnez votre appareil d’entrée dans la liste déroulante
3. Choisissez l’entrée correspondant à votre microphone ; une interface audio peut aussi apparaître comme une entrée de sortie distincte portant le même nom
4. Cliquez sur **Tester** pour vérifier : l’indicateur de crête en direct doit réagir quand vous parlez

### Choisir le bon microphone {#choosing-the-right-microphone}

- **Micro intégré de l’ordinateur portable** : convient à un usage occasionnel, mais capte le bruit ambiant
- **Micro de casque USB** : le meilleur choix en réunion. Réduit l’écho et le bruit de fond
- **Microphone USB externe** : idéal pour l’enregistrement de cours ou les environnements calmes
- **Casque Bluetooth** : fonctionne, mais peut introduire une légère latence audio

### Vérifier les niveaux du microphone {#checking-microphone-levels}

Si l’indicateur de niveau bouge à peine quand vous parlez :

1. Ouvrez **Paramètres Windows > Système > Son > Entrée**
2. Sélectionnez votre microphone et augmentez le **Volume d’entrée**
3. Revenez dans NexQ et testez à nouveau
4. L’indicateur doit afficher des pics nets quand vous parlez à volume normal

## Capture de l’audio système {#system-audio-capture}

### Comment ça marche {#how-it-works}

NexQ enregistre l’audio lu par l’appareil de sortie sélectionné, y compris Zoom, Teams, Google Meet et d’autres applications.

- **Windows 10 et 11 :** loopback WASAPI natif.
- **macOS 14.2 et versions ultérieures :** une capture Core Audio native sur la sortie sélectionnée. L’entrée et la sortie d’une même interface audio restent indépendantes.
- **Linux (bêta) :** PipeWire enregistre ce qui est lu sur la sortie sélectionnée. La plupart des distributions depuis 2022 utilisent PipeWire (avec `pipewire-pulse` à la place de PulseAudio). Sans lui, NexQ se rabat sur ALSA et ne peut pas enregistrer l’autre côté.
- **Aucun câble virtuel requis** sur ces plateformes.
- **Autorisations macOS :** accordez à NexQ l’accès au microphone et à l’enregistrement de l’audio système dans **Réglages Système > Confidentialité et sécurité**. Rouvrez NexQ si macOS le demande.
- **Anciennes versions de macOS :** la capture native de la sortie n’est pas disponible. Vous pouvez sélectionner à la place un appareil de loopback virtuel exposé comme entrée.

### Configuration {#configuration-1}

1. Ouvrez Paramètres > Audio et appareils
2. Sous **« Autres »**, laissez **Écouter** sur **Son du PC** et sélectionnez l’appareil de sortie sur lequel votre application de réunion lit l’audio
3. Cliquez sur **Tester** : l’indicateur doit réagir quand les participants distants parlent ou quand un son est lu sur cet appareil

### Quel appareil de sortie sélectionner {#which-output-device-to-select}

Sélectionnez l’appareil que votre application de visioconférence (Zoom, Teams, etc.) utilise pour la sortie audio :

- **Haut-parleurs** : si vous utilisez des haut-parleurs externes (déconseillé en réunion à cause de l’écho)
- **Casque / écouteurs** : le meilleur choix. NexQ capture le flux audio même s’il est envoyé dans votre casque
- **Appareil de sortie par défaut** : en cas de doute, c’est généralement le bon

Pour vérifier, lisez un son dans votre application de réunion et regardez si l’indicateur de niveau « Autres » de NexQ réagit.

## Écouter : ce qu’entend « Autres » {#listen-to-what-them-hears}

Dans **Paramètres > Audio et appareils**, la carte « Autres » comporte une seule ligne **Écouter**. Elle est toujours présente, tient sur une ligne de trois choix courts, et regroupe tout ce qui concerne ce qu’entend « Autres ». Survolez un choix, ou le **i** à côté de **Écouter**, pour obtenir l’explication complète :

| Choix | Ce qu’entend « Autres » |
|---|---|
| **Son du PC** (son provenant de ce PC) | Tout ce que votre PC lit sur la sortie que vous choisissez (haut-parleurs ou casque). C’est le choix par défaut, et c’est ainsi que NexQ entend un appel. |
| **Une appli** | Uniquement l’application que vous choisissez dans la liste ; la musique, une vidéo dans un autre onglet et les sons de notification restent donc exclus. |
| **Micro** (un microphone) | Un microphone que vous choisissez, pour une salle ou un câble virtuel. Ce n’est pas le son lu par votre PC : un microphone capte l’air de la pièce. |

Les cartes sont alignées : les lignes **Reconnaissance vocale** et **Langue** sont au même niveau pour « Vous » et « Autres », et la barre de niveau de chaque carte se trouve juste sous sa propre source.

Choisir une option règle tout ce qui va avec, de sorte que l’appareil et l’application ne peuvent jamais être en désaccord. Si vous choisissez **Une appli** alors que « Autres » était sur un microphone, « Autres » passe aussitôt sur cette application, et une application choisie sans réunion en cours est celle qu’utiliseront les prochaines réunions.

### Une appli {#one-app}

Cette option nécessite **Windows 11 (build 20348 ou ultérieure)**. Sous une version plus ancienne de Windows, **Une appli** est grisé, avec **Nécessite Windows 11** à côté, et **Son du PC** continue de fonctionner. Sous macOS, l’audio par application n’est pas encore disponible. Il n’est pas non plus utilisé dans une réunion en présentiel : la salle est un seul microphone.

Choisissez l’application dans la liste **Application**. La première ligne, **Application d’appel, détectée automatiquement**, suit l’appel que NexQ voit (Zoom, Teams, ou le navigateur dans lequel tourne un Google Meet, grâce à la [détection des réunions](meeting-detection.md)) et utilise tout le son tant qu’il n’y a pas d’appel, afin de ne pas manquer les premiers mots d’un appel. En dessous se trouvent les applications d’appel en cours d’exécution, tous les navigateurs en cours d’exécution (Chrome, Edge, Firefox, Brave, Opera, Vivaldi et Arc, de sorte qu’un Google Meet dans Chrome est à un clic, même quand personne ne parle) et toute autre application qui a ouvert un flux audio, chacune avec son icône et la mention **En lecture** ou **En cours**. Si l’application enregistrée est fermée, elle reste dans la liste avec **Non lancée**. NexQ lui-même n’est jamais listé. Lancez d’abord l’application si elle n’y figure pas.

Votre choix est enregistré. NexQ mémorise l’application par le nom de son programme, et non par une copie en cours d’exécution, et la retrouve donc après un redémarrage de l’application ou de NexQ. Un navigateur est capturé dans son ensemble : tous ses onglets et toutes ses fenêtres, pas seulement l’appel.

Avec un moteur vocal local, les premiers mots en direct d’une phrase de « Autres » peuvent mettre un peu plus de temps à apparaître avec **Une appli**. Lors des tests, la plupart des premiers mots sont apparus après environ 0,5 seconde, et le 1 sur 20 le plus lent après environ 1,0 à 1,3 seconde, contre environ 0,9 seconde quand le même audio était lu depuis un fichier. C’est identique à la version 3.3.0, et la ligne terminée arrive environ 1 seconde après la pause de l’intervenant, comme avant.

### Changer en cours de réunion {#switch-in-a-meeting}

Le choix s’applique immédiatement, et seul « Autres » est modifié : la transcription continue et rien ne redémarre. Pendant une réunion, une ligne sous la ligne de choix indique ce qu’entend « Autres » à présent (par exemple **Actuellement : Zoom uniquement**), et une petite pastille dans la fenêtre de réunion affiche la même chose. Cliquez sur la pastille pour changer pour cette réunion uniquement ; votre réglage enregistré reste inchangé. Si vous modifiez le réglage dans Paramètres pendant une réunion, il s’applique immédiatement et remplace le choix que vous avez fait dans la réunion. Si « Autres » est sur un microphone, la pastille l’indique et renvoie vers Paramètres.

### Si l’application est silencieuse ou n’est pas lancée {#if-the-app-is-quiet-or-not-running}

- Si l’application n’a produit aucun son depuis environ 15 secondes, la fenêtre de réunion affiche **Aucun son de Zoom** (avec le nom de l’application elle-même).
- Si elle n’est pas lancée, l’avis indique aussi **Zoom n’est pas en cours d’exécution**, quelques secondes après sa fermeture. « Autres » reste silencieux jusqu’à son redémarrage, et NexQ s’y rattache tout seul à ce moment-là.
- L’avis propose **Utiliser tout le son de ce PC**, qui fait passer cette réunion sur tout le son, et une croix pour le fermer. Il disparaît quand le son revient.
- NexQ ne passe jamais tout seul sur tout le son, afin que la musique ne s’invite pas dans votre transcription sans votre accord.

### Annulation d’écho {#echo-cancellation}

L’annulation d’écho utilise toujours tout le son de ce PC, quel que soit votre choix. Votre microphone reste propre même si « Autres » écoute une seule application. Elle n’apparaît plus sur la carte quand « Autres » est un microphone. Voir [Écho ou rétroaction](#echo-or-feedback).

### Niveaux {#levels}

La zone **Niveaux** (anciennement Live Monitor) affiche des indicateurs en direct, pour que vous puissiez vérifier que le bon appareil ou la bonne application émet du son, avant une réunion comme pendant. Elle comporte le bouton d’actualisation en haut à droite et deux listes :

- **Appareils** (à gauche) : chaque microphone et chaque sortie de ce PC avec un indicateur en direct. Chaque ligne a un petit sélecteur **Vous | Autres**. **Vous** fait de cet appareil la source de « Vous ». **Autres** en fait la source de « Autres » : un microphone règle **Écouter** sur **Micro**, une sortie le règle sur **Son du PC** avec cette sortie.
- **Applications** (à droite) : les applications en cours d’exécution ou qui émettent du son, navigateurs compris, chacune avec un indicateur en direct et un bouton **Autres**. **Autres** règle **Écouter** sur **Une appli** avec cette application. Tant que « Autres » suit **Application d’appel, détectée automatiquement**, une ligne l’indique et l’application suivie est marquée dès qu’un appel est trouvé.

Les zones et les cartes ci-dessus sont toujours d’accord : modifiez l’une et l’autre suit. Seul ce qui est réellement utilisé est marqué, avec une coche et le nom du côté : « Vous » sur son appareil, et « Autres » sur son microphone, sur sa sortie (Son du PC) ou sur son application. Avec **Une appli**, la sortie que vous utilisiez auparavant n’est pas marquée, car elle ne sert que de référence d’écho. La barre de niveau « Autres » de la carte suit alors l’indicateur propre à l’application, même si celle-ci joue sur une autre sortie.

## Réunions en présentiel {#in-person-meetings}

Choisissez **En présentiel** quand vous démarrez une réunion dans une salle. Un seul microphone enregistre tout le monde, et la transcription l’étiquette **Salle** ([Intervenants](#speakers) permet de distinguer les voix). « Vous » et « Autres » ne sont pas utilisés.

Sous les deux cartes, **Microphone de la salle** choisit ce microphone. Il démarre sur :

- le microphone de « Autres », quand **Écouter** est réglé sur **Micro** (un microphone de salle ou de conférence que vous avez configuré pour cela)
- sinon votre microphone **Vous**

Le choix vaut pour cette réunion uniquement. Votre configuration pour les réunions en ligne ne change pas : **Autres** entend donc toujours ce PC lors de l’appel suivant. Une réunion démarrée depuis le raccourci ou la zone de notification utilise le réglage par défaut.

Pendant la réunion, la carte **Autres** dans **Paramètres > Audio et appareils** affiche le microphone de la salle. Si vous en choisissez un autre là, ou dans **Niveaux**, la salle est aussitôt enregistrée avec lui. **Son du PC** et **Une appli** sont grisés : une salle n’a pas de son de PC à enregistrer.

## Transcription sous macOS {#transcription-on-macos}

La capture audio et la reconnaissance vocale sont deux choses distinctes. Choisissez un fournisseur pour **chaque** partie :

- **Parakeet TDT local :** téléchargez le modèle une fois, puis sélectionnez-le pour « Vous » et pour « Autres ». Il traite chaque flux audio natif sélectionné sans clé d’API.
- **Fournisseurs cloud :** configurez leur clé d’API avant de démarrer la capture.
- **Web Speech :** dépend du service vocal du navigateur intégré et peut renvoyer `service-not-allowed` sous macOS. Il ne remplace pas la capture de la sortie sélectionnée.

Parakeet affiche les mots au fur et à mesure que vous parlez, sous forme de résultats partiels en direct qui se figent en une ligne. Une ligne se termine après une courte pause d’environ 0,6 seconde (un peu moins quand la ligne est longue), et aucune ligne ne dépasse 15 secondes. Le traitement du modèle ajoute de la latence ; un indicateur de niveau actif n’implique pas une transcription immédiate.

## Langue de chaque côté {#language-for-each-side}

Chaque carte de **Paramètres > Audio et appareils** a un menu **Langue**. Il démarre sur **Par défaut**, qui suit la langue de transcription ; choisissez-en une autre pour transcrire ce côté (Vous, Autres ou Salle) dans sa propre langue, par exemple vous en anglais et les autres en espagnol. Voir [Une langue différente pour chaque côté](ai-providers.md#a-different-language-for-each-side).

## Intervenants {#speakers}

**Paramètres > Intervenants et personnes** (dans le groupe Réunion, juste après Calendrier) comporte une carte **Intervenants** avec l’interrupteur **Distinguer les intervenants** (désactivé par défaut). Un second interrupteur en dessous, [Reconnaître les personnes que j’ai nommées](#recognize-people), est lui aussi désactivé par défaut. Il nomme les personnes de l’autre côté d’un appel, ou présentes dans la salle lors d’une réunion en présentiel, **Intervenant 1**, **Intervenant 2**, et ainsi de suite. Votre propre voix est toujours **Vous**. Il n’y a pas de second interrupteur d’intervenants dans les paramètres vocaux : celui-ci pilote les deux façons de procéder.

Sous l’interrupteur, **Méthode** choisit qui fait le travail :

- **Meilleure disponible** : Deepgram s’en charge quand « Autres » (ou la Salle) utilise Deepgram Nova. Pour tous les autres moteurs, y compris Deepgram Flux, Groq et les moteurs locaux, c’est le modèle vocal propre à NexQ, sur ce PC, qui s’en charge.
- **Uniquement sur ce PC** : ne sollicite jamais de service en ligne ; le modèle vocal de ce PC s’en charge pour tous les moteurs.

Quand Deepgram s’en charge, une ligne est coupée là où son intervenant change. Comme dans un enregistrement importé, un mot isolé ou une expression de moins d’une demi-seconde au milieu de la phrase de quelqu’un reste dans sa ligne.

Une ligne en dessous indique ce qui se passe pour « Autres » en ce moment, par exemple **Autres : Deepgram distingue les intervenants**, **Autres : ce PC** ou **Nécessite le modèle vocal de 28 MB** avec un bouton **Télécharger**. Activer l’interrupteur pour un côté géré par ce PC télécharge le modèle une seule fois. Les deux méthodes ne sont jamais combinées sur un même côté, de sorte que le résultat propre de Deepgram n’est jamais modifié. Si NexQ ne peut pas vérifier si le modèle vocal est présent sur votre PC, la ligne l’indique et un bouton **Réessayer** relance la vérification (rien n’est téléchargé).

Une configuration sans moteur vocal enregistré (une nouvelle installation, ou une ancienne qui n’en a jamais choisi) démarre sur ce PC : Parakeet des deux côtés, affiché **Configuration requise** jusqu’à ce que vous téléchargiez le modèle ou choisissiez un autre moteur. NexQ ne démarre jamais sur Web Speech ni sur un moteur en ligne que vous n’avez pas choisi.

Le modèle vocal est CAM++ (Apache-2.0, entraîné sur VoxCeleb) et consomme environ 4 % d’un cœur. Il s’exécute sur votre PC : aucun audio n’en sort. Il ne peut pas être utilisé avec Web Speech ni avec la reconnaissance vocale de Windows, qui écoutent en dehors de NexQ ; la ligne l’indique.

- Renommez un intervenant sur une ligne de la transcription. Le nom est conservé pour toute la réunion.
- À la fin de la réunion, NexQ examine une dernière fois l’ensemble de la réunion et réunit les intervenants qu’il avait distingués par erreur. Un intervenant que vous avez renommé n’est jamais réuni à un autre.
- Deux personnes qui parlent en même temps, les réponses très courtes (« oui », « d’accord ») et les voix proches sont les cas difficiles : attendez-vous à voir de temps en temps une ligne attribuée au mauvais intervenant.
- Votre propre microphone (« Vous ») n’est jamais analysé dans une réunion en ligne. Dans une réunion en présentiel, tout le monde est sur le microphone de la salle, donc toutes les voix le sont, et le moteur utilisé est celui réglé pour « Autres » (affiché comme Salle).
- Les réunions que vous avez déjà ne sont pas modifiées d’elles-mêmes. Utilisez **Trouver les intervenants** (section suivante) pour en ajouter à l’une d’elles.

### Trouver les intervenants dans une réunion passée {#find-speakers-in-a-past-meeting}

Une réunion enregistrée sans intervenants, importée depuis un fichier, ou transcrite à nouveau avec un moteur qui ne distingue pas les intervenants, regroupe tous les participants de l’autre côté sous un seul **Intervenant**. Ouvrez l’onglet **Intervenants** de la réunion et appuyez sur **Trouver les intervenants**. NexQ écoute l’enregistrement sauvegardé sur ce PC avec le même modèle vocal, distingue les voix et attribue un intervenant aux lignes des autres personnes. Rien ne quitte votre PC.

- Il faut l’enregistrement sauvegardé et le modèle vocal sur ce PC (le bouton **Télécharger** ci-dessus). Le bouton reste en place quand il ne peut pas s’exécuter, et son texte au survol en donne la raison : pas d’enregistrement, pas de modèle vocal, la réunion est encore en cours d’enregistrement, ou une autre tâche d’intervenants est déjà en cours pour cette réunion.
- Il s’exécute en arrière-plan, une réunion à la fois, et affiche sa progression avec **Annuler** dans l’onglet Intervenants et dans les tâches en haut de la liste des réunions. Comme les autres tâches qui sollicitent votre processeur, il attend la fin d’une réunion en cours.
- Le résultat est une **nouvelle version de la transcription** nommée **Intervenants trouvés sur ce PC**. Les mots sont ceux que vous aviez ; seuls les intervenants sont nouveaux. Si la transcription que vous utilisiez est celle dont il est parti, la nouvelle devient celle en cours d’utilisation, et la précédente reste sous **Versions**, ce qui permet d’y revenir avec **Utiliser cette transcription**. Les modifications que vous avez apportées aux lignes sont conservées.
- Jamais modifiés : vos propres lignes (**Vous**), une ligne que vous avez attribuée à un autre intervenant, et tout intervenant que vous avez renommé ou lié à une personne (il garde ses lignes et son numéro).
- Un enregistrement d’appel est lu uniquement sur la piste de l’autre côté. Un enregistrement mixé, ou dont tout le monde est sur une seule piste, est lu en entier, et une réunion en présentiel est lue depuis la salle.
- Une réunion enregistrée en direct avec un moteur vocal sur ce PC a des horaires de lignes seulement proches de l’audio. NexQ détermine où chaque ligne a été dite et ne lui attribue un intervenant que lorsqu’une seule voix couvre clairement ce passage. Une ligne qu’il ne peut pas placer reste telle quelle.
- Si une seule voix est trouvée, rien n’est modifié et aucune version n’est créée. NexQ le signale.
- Une réunion qui a déjà des intervenants issus de son service vocal, par exemple Deepgram, les conserve. Avec **Reconnaître les personnes que j’ai nommées** activé, le bouton affiche **Associer les voix** : NexQ détermine la voix de chaque intervenant à partir de l’enregistrement pour pouvoir l’associer aux personnes que vous avez nommées, sans modifier la transcription. Avec l’interrupteur désactivé, le bouton est inactif et son texte au survol indique d’activer cet interrupteur.
- Avec **Reconnaître les personnes que j’ai nommées** activé, les voix de la nouvelle version sont enregistrées et associées aux personnes que vous connaissez, selon les mêmes règles que pour une réunion en direct (une correspondance proche nomme l’intervenant, une correspondance moyenne affiche **John ?**, un nom que vous avez saisi n’est jamais modifié).
- Il démarre tout seul après une importation, ou après **Transcrire à nouveau** avec un moteur sans intervenants, lorsque l’interrupteur **Distinguer les intervenants** est activé, que le modèle vocal est sur ce PC et que la transcription n’a pas d’intervenants. Désactivez l’interrupteur pour l’empêcher. Vous pouvez toujours appuyer vous-même sur le bouton.

### Reconnaître les personnes {#recognize-people}

Sous l’interrupteur **Distinguer les intervenants** se trouve un second interrupteur, **Reconnaître les personnes que j’ai nommées** (désactivé par défaut). Une fois activé, NexQ mémorise la voix de chaque personne que vous nommez, afin que les réunions suivantes nomment cette personne pour vous. Il faut le modèle vocal sur ce PC (Paramètres affiche **Nécessite le modèle vocal de 28 MB** et un bouton **Télécharger** tant qu’il n’est pas là) et un moteur que NexQ écoute, il est donc indisponible avec Web Speech ou la reconnaissance vocale de Windows. Il fonctionne aussi quand Deepgram Nova nomme les lignes : le modèle vocal se contente alors d’écouter les voix et ne modifie jamais les étiquettes de Deepgram.

Comment ça marche :

- Nommez un intervenant (dans l’onglet Intervenants, ou dans l’overlay pendant la réunion). Pendant une réunion en direct, NexQ ajoute cette personne et conserve une signature vocale pour elle à l’enregistrement de la réunion. Dans une réunion que vous avez déjà, NexQ demande d’abord (voir [Réunions passées et importées](#past-and-imported-meetings)). Il faut environ 10 secondes de parole d’un intervenant dans la réunion pour en avoir une.
- Pendant une réunion ultérieure, dès qu’un intervenant a parlé pendant environ 10 secondes de parole claire, NexQ compare la voix aux personnes qu’il connaît, puis revérifie toutes les 10 secondes environ. Une correspondance proche nomme l’intervenant dans la transcription en direct et dans la liste des intervenants, avec une petite marque indiquant que le nom provient d’une voix que NexQ mémorise. Une correspondance moyenne affiche un nom suivi d’un point d’interrogation, par exemple **John ?**, avec une coche pour confirmer et une croix pour dire non (aussi sur une carte en bas de l’overlay). Tout ce qui est plus faible reste **Intervenant 1**.
- Un nom déjà affiché ne change que si une autre personne correspond nettement mieux lors de deux vérifications de suite. La réunion ne crée jamais de personnes ni de signatures vocales d’elle-même : une voix n’est enregistrée qu’une fois la réunion sauvegardée, et une correspondance que vous n’avez pas confirmée n’apprend rien à NexQ.
- À la fin de la réunion, NexQ revérifie chaque voix une dernière fois sur l’ensemble de l’enregistrement. Ce que vous avez décidé pendant la réunion (un nom que vous avez saisi, un **John ?** que vous avez confirmé ou rejeté) l’emporte toujours sur cette dernière vérification.
- Un nom que vous avez saisi n’est jamais modifié par une correspondance, en direct ou après la réunion. Chaque personne n’est utilisée qu’une fois par réunion. Dire non à **John ?** apprend à NexQ que cette voix n’est pas John.
- Si vous saisissez, dans une réunion passée, un nom qui appartient déjà à quelqu’un (un second **Jack**), NexQ vérifie la voix. Quand un Jack connu lui ressemble nettement, il demande **Mettre à jour la voix de Jack avec cette réunion ?**. Sinon, il demande **Le même Jack que dans Point hebdo ?** avec un bouton par personne et **Nouvelle personne**. Les personnes qui portent le même nom s’affichent comme **Jack** et **Jack · 2**.
- Une personne garde la même couleur dans toutes les réunions. Si une réunion compte la personne dans son invitation de calendrier, une correspondance devient légèrement plus probable.
- Les réunions tenues alors que l’interrupteur est activé sont associées automatiquement. Pour les réunions que vous avez déjà, ou importées, utilisez **Reconnaître les personnes** (section suivante).
- L’association est une estimation. Lors de nos tests sur des enregistrements de réunions, elle n’a nommé personne à tort au réglage utilisé par NexQ, mais ces enregistrements avaient été faits avec les mêmes microphones ; attendez-vous à moins d’associations, et non à plus d’erreurs, d’une salle ou d’un appareil à l’autre.

#### Réunions passées et importées {#past-and-imported-meetings}

Vous pouvez apprendre des voix à NexQ à partir d’une réunion que vous avez déjà, et pas seulement des réunions enregistrées après l’activation de l’interrupteur. Il faut l’enregistrement sauvegardé et le modèle vocal, et tout s’exécute sur ce PC.

**Reconnaître les personnes.** Faites un clic droit sur une réunion de la liste et choisissez **Reconnaître les personnes** (à côté de **Résumer** et **Suggérer pour la mémoire**), ou appuyez sur **Reconnaître les personnes** dans l’onglet Intervenants de la réunion. Avec **Reconnaître les personnes que j’ai nommées** désactivé, l’élément de menu est inactif, son texte au survol indique d’activer l’interrupteur dans Paramètres, et **Ouvrir Réglages** dans le même menu l’ouvre.

- NexQ détermine la voix de chaque intervenant à partir de l’enregistrement et associe les voix aux personnes que vous avez nommées, selon les mêmes règles qu’après une réunion en direct : une correspondance proche nomme l’intervenant, une correspondance moyenne affiche **John ?**, et un nom que vous avez saisi n’est jamais modifié. Les voix des intervenants que vous avez déjà nommés sont aussi enregistrées, pour que vous puissiez les apprendre à NexQ.
- Si la réunion n’a pas encore d’intervenants, NexQ commence par les distinguer comme le fait **Trouver les intervenants** et enregistre le résultat comme une nouvelle transcription sous **Versions**. Si la réunion a déjà ses voix enregistrées (elle a été enregistrée avec l’interrupteur activé), l’enregistrement n’est pas relu.
- Il s’exécute en arrière-plan. L’onglet Intervenants affiche une barre de progression avec **Annuler**, et la liste des réunions affiche aussi la tâche. Une fois terminé, un message indique **2 personnes reconnues dans « Point hebdo »** (ou qu’aucune personne que vous avez nommée n’a été reconnue), avec **Voir les personnes** pour ouvrir la liste Personnes. Les intervenants de la réunion se mettent à jour d’eux-mêmes.
- Si la réunion n’a pas d’enregistrement, ou si le modèle vocal n’est pas sur ce PC, le bouton est inactif et son texte au survol en donne la raison.

**Renommer un intervenant dans une réunion que vous avez déjà.** Avec l’interrupteur activé, le nouveau nom est enregistré aussitôt. Si l’intervenant a une signature vocale dans cette réunion, une courte question apparaît sous le nom, sans fenêtre :

- Un nom que personne n’a : **Retenir la voix de Jill ?** avec **Retenir** et **Pas maintenant**. **Retenir** ajoute Jill comme personne avec cette voix.
- Le nom d’une personne que NexQ connaît, avec une voix concordante : **Mettre à jour la voix de Jill avec cette réunion ?** avec **Mettre à jour** et **Pas maintenant**. **Mettre à jour** ajoute la voix de cette réunion à Jill. NexQ conserve jusqu’à 8 voix par personne, et les 2 premières ne sont jamais supprimées.
- Un nom que plusieurs personnes partagent demande d’abord **Le même Jack que dans Point hebdo ?**.
- **Pas maintenant** conserve le nom et n’apprend rien.
- Si l’intervenant n’a pas encore de signature vocale dans cette réunion, la question est **Trouver cette voix**, qui exécute **Reconnaître les personnes** pour cette réunion, puis pose à nouveau la question.

Avec l’interrupteur désactivé, un renommage n’est qu’un renommage : rien n’est demandé ni enregistré.

#### Votre propre voix {#your-own-voice}

NexQ apprend aussi votre propre voix, à partir de votre microphone dans les réunions en ligne. Dès que vous avez parlé pendant au moins 10 secondes de parole claire dans une réunion en ligne, cette réunion ajoute un échantillon de votre voix. Seul le microphone est utilisé, et seulement quand personne de l’autre côté ne parle, afin que la voix de l’autre partie qui fuit dans votre microphone ne soit pas prise pour la vôtre. Les réunions en présentiel n’y contribuent jamais, car un seul microphone y entend tout le monde.

Dans une réunion en présentiel, un intervenant dont la voix correspond à la vôtre s’affiche comme **Vous**, en direct et après la réunion, selon les mêmes règles que pour les autres personnes (une correspondance proche nomme l’intervenant, une correspondance moyenne demande **Vous ?**). Dans la liste des intervenants de la réunion, la correspondance est enregistrée comme la personne **Vous** ; les lignes de la transcription gardent leurs étiquettes d’intervenant habituelles.

Dans **Personnes**, **Vous** figure en premier avec sa propre barre de qualité (elle augmente à chaque réunion en ligne où vous avez été entendu). Vous ne pouvez pas la renommer, la fusionner ni l’oublier séparément. **Tout oublier** la supprime aussi, et NexQ la réapprend lors de votre prochaine réunion en ligne. NexQ ne l’apprend et ne l’utilise que lorsque **Reconnaître les personnes que j’ai nommées** est activé.

**Paramètres > Intervenants et personnes**, sous la carte Intervenants, comporte une section **Personnes**. Elle liste toutes les personnes que NexQ mémorise, avec leurs réunions, la date à laquelle elles ont été entendues pour la dernière fois et la qualité de connaissance de leur voix. Vous pouvez renommer une personne, fusionner deux entrées qui sont la même personne, voir ses réunions, oublier une personne, ou **Tout oublier**. Désactiver l’interrupteur conserve ce qui est mémorisé et demande s’il faut aussi l’oublier.

Ce qui est stocké, et où :

- Pour chaque personne : un nom, une couleur et jusqu’à 8 signatures vocales (plus jusqu’à 8 signatures « ce n’est pas elle »). Pour chaque intervenant d’une réunion : une signature vocale de cette réunion. Une signature vocale est une liste de nombres qui décrit une voix. Ce n’est pas un enregistrement et elle ne peut pas être lue.
- Tout est stocké dans la base de données de NexQ sur ce PC. Rien n’est envoyé à Deepgram, à un fournisseur d’IA ou à qui que ce soit d’autre. Les exports, la recherche, le chat Interroger la réunion, le chat de l’espace de travail et le serveur MCP n’incluent jamais les signatures vocales ni la liste des personnes. Ils ne voient que les noms d’intervenants écrits dans une réunion.
- NexQ conserve des copies de sécurité locales de son fichier de base de données (par exemple avant une mise à niveau, et des copies de récupération). Elles se trouvent à côté de la base de données sur ce PC et contiennent aussi ces signatures.
- Supprimer une réunion supprime ses propres signatures vocales. Les signatures qu’une personne en a apprises restent à cette personne jusqu’à ce que vous l’oubliiez.
- **Oublier** supprime la personne et toutes ses signatures. Les noms déjà inscrits dans des réunions restent, mais ne sont plus liés à personne et reprennent leur couleur habituelle.

## Enregistrement {#recording}

NexQ peut enregistrer l’audio de la réunion en parallèle de la transcription en direct.

### Activer l’enregistrement {#enabling-recording}

1. Ouvrez Paramètres > Audio et appareils
2. Activez **Enregistrer dans un fichier**
3. Les enregistrements sont sauvegardés dans le répertoire de données de l’application (`%APPDATA%\com.nexq.app\`)

### Comment les enregistrements sont stockés {#how-recordings-are-stored}

Les nouveaux enregistrements conservent votre microphone (« Vous ») et l’autre côté (« Autres ») sur deux pistes distinctes dans un même fichier. Dans NexQ, ils sont lus comme un seul mixage, afin d’entendre tout l’appel. Garder les côtés séparés permet à NexQ de travailler plus tard sur chacun indépendamment. Le coût est la taille : un nouvel enregistrement est environ 50 pour cent plus volumineux qu’un enregistrement réalisé avec une version antérieure. Un enregistrement où un seul côté a été entendu reste sur une seule piste. Les enregistrements faits avant ce changement continuent de fonctionner et ne sont pas modifiés.

Pour supprimer automatiquement les anciens enregistrements, voir [Conserver les enregistrements et les transcriptions](configuration.md#keeping-recordings-and-transcripts).

### Lecture {#playback}

- Ouvrez une réunion passée depuis l’historique des réunions dans le Launcher
- Utilisez les commandes de lecture pour réécouter l’audio avec la transcription synchronisée
- Accédez à des moments précis grâce aux signets ou aux sections par sujet

## Problèmes audio courants {#common-audio-issues}

### Aucun audio système détecté {#no-system-audio-detected}

**Problème** : l’indicateur de niveau « Autres » n’affiche aucune activité, alors que vous entendez les participants distants.

**Solution** :

1. Vérifiez que vous avez sélectionné le bon **appareil de sortie** dans NexQ : il doit correspondre à l’appareil sur lequel votre application de réunion lit l’audio
2. Vérifiez la sortie utilisée par votre application de réunion dans **Paramètres Windows > Système > Son** ou **Réglages Système macOS > Son > Sortie**
3. Sous macOS, vérifiez les autorisations d’accès au microphone et à l’enregistrement de l’audio système dans **Réglages Système > Confidentialité et sécurité**
4. Si le démarrage échoue, lisez la notification d’erreur ; NexQ ne remplace pas silencieusement une sortie indisponible par le microphone

### Microphone trop faible {#microphone-too-quiet}

**Problème** : l’indicateur de niveau « Vous » bouge à peine, ou la transcription manque des mots.

**Solution** :

1. Ouvrez **Paramètres Windows > Système > Son > Entrée**
2. Sélectionnez votre microphone et augmentez le curseur **Volume d’entrée**
3. Si le curseur est déjà au maximum, vérifiez la commande de gain physique de votre microphone (s’il en a une)
4. Essayez de vous rapprocher du microphone
5. Passez à un casque USB ou à un microphone externe pour une meilleure sensibilité

### Écho ou rétroaction {#echo-or-feedback}

**Problème** : les paroles de l’autre côté apparaissent aussi sous « Vous », votre propre voix apparaît dans la transcription de « Autres », ou vous entendez de l’écho.

**Solution** :

- **Gardez l’Annulation d’écho activée** (Paramètres > Audio et appareils, activée par défaut). Avec des haut-parleurs, votre microphone entend aussi l’autre côté ; NexQ retire du microphone ce qu’il lit sur la sortie « Autres » avant de le transcrire. Cela fonctionne quand « Autres » est un appareil de sortie.
- **Utilisez un casque.** C’est la solution la plus efficace. Les haut-parleurs renvoient votre voix dans le loopback audio du système.
- Sélectionnez une **entrée** pour « Vous » et une **sortie** pour « Autres ». Les deux peuvent appartenir à la même interface audio ; choisir deux fois son entrée duplique volontairement le microphone.
- Activez l’annulation d’écho dans votre application de réunion (Zoom, Teams, etc.)

### Mauvais appareil audio sélectionné {#wrong-audio-device-selected}

**Problème** : NexQ capture l’audio du mauvais appareil.

**Solution** :

1. Ouvrez Paramètres > Audio et appareils
2. Vérifiez les sélections d’appareil de « Vous » et de « Autres »
3. Utilisez le bouton **Tester** de chaque appareil pour vérifier lequel réagit à l’audio
4. Si vous avez récemment branché ou débranché des appareils audio, la liste des appareils peut avoir besoin d’être actualisée : fermez et rouvrez Paramètres

### L’audio se coupe pendant les longues réunions {#audio-cuts-out-during-long-meetings}

**Problème** : la transcription s’arrête ou la capture audio se met en pause pendant les longues sessions.

**Solution** :

- Vérifiez que votre système n’entre pas en veille pendant la réunion (Paramètres Windows > Système > Alimentation et mise en veille)
- Pour les appareils audio USB, désactivez la suspension sélective USB dans les Options d’alimentation
- L’API Web Speech gère le mieux les longues sessions : envisagez de l’utiliser pour les réunions prolongées
- Si le problème persiste, terminez puis redémarrez la réunion pour réinitialiser la capture audio

## Bruit et qualité audio {#noise-and-audio-quality}

![Panneau de paramètres Préréglages de bruit](../../website/public/screenshots/Setting/Setting-Noise%20Preset.png)

NexQ inclut des préréglages de bruit pour optimiser la qualité audio en vue de la transcription. Choisissez un préréglage d’environnement qui correspond aux conditions de votre réunion (salle calme, bureau, café) pour améliorer la précision de la reconnaissance vocale. La réduction du bruit et les paramètres de détection d’activité vocale aident à filtrer le bruit de fond et garantissent qu’un audio propre parvienne au moteur de transcription.

## Conseils {#tips}

- **Testez toujours avant une réunion importante.** Utilisez les boutons Tester dans Paramètres > Audio et appareils pour vérifier les deux canaux avant de démarrer.
- **Utilisez un casque en réunion.** Cela évite l’écho et donne une transcription plus propre du canal « Autres ».
- **Vérifiez la sélection des appareils après avoir branché de nouveaux appareils.** Windows peut changer l’appareil par défaut, ce qui peut affecter la capture audio de NexQ.
- **Pour les réunions virtuelles**, NexQ capture l’audio système de n’importe quelle application : Zoom, Teams, Google Meet, Discord, ou même un appel téléphonique diffusé par des haut-parleurs.
- **Couper un canal** met en pause la transcription STT de cette source, mais n’arrête ni la capture audio ni l’enregistrement. Utilisez-le si vous voulez arrêter temporairement la transcription sans terminer la réunion.

## Étapes suivantes {#next-steps}

- [Guide des fournisseurs d’IA](ai-providers.md) : choisissez le meilleur fournisseur STT pour votre configuration audio
- [Guide du copilote d’entretien](interview-copilot.md) : optimisez l’audio pour les entretiens
- [Guide de l’assistant de cours](lecture-assistant.md) : configuration audio pour l’enregistrement de cours
- [Dépannage](troubleshooting.md) : d’autres solutions pour les problèmes audio et autres
