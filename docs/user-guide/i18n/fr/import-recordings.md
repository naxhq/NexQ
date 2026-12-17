---
sourceHash: a33b8721d922
sidebarLabel: Ajouter un enregistrement
description: Transformez un enregistrement de téléphone, un mémo vocal ou une vidéo en réunion passée dans NexQ : transcription, intervenants, résumé et confidentialité.
---

# Ajouter une réunion à partir d’un enregistrement {#add-a-meeting-from-a-recording}

Un enregistrement de votre téléphone, d’une application de mémos vocaux ou le fichier d’enregistrement d’un appel vidéo peut devenir une réunion passée dans NexQ. Il reçoit une transcription, des intervenants, un résumé et l’audio, comme une réunion tenue dans NexQ. Vous pouvez ensuite la rechercher, poser des questions dessus dans le [chat de l’espace de travail](workspace-chat.md) et la modifier.

## Ajouter un enregistrement {#add-a-recording}

Il y a deux façons de commencer :

- **Ajouter un enregistrement** dans la liste des réunions d’un espace de travail. Cela ouvre **Ajouter une réunion à partir d’un enregistrement**.
- **Déposer un fichier** sur la fenêtre de NexQ. Un fichier audio ou vidéo ouvre la même boîte de dialogue avec ce fichier déjà choisi. Si vous en déposez plusieurs, le premier s’ouvre et NexQ vous dit d’ajouter les autres ensuite. Les documents que vous déposez vont toujours dans la [Bibliothèque](library.md) de l’espace de travail.

Dans la boîte de dialogue :

1. **Choisissez un enregistrement**, ou utilisez celui que vous avez déposé. NexQ affiche sa durée, son format et sa taille.
2. Renseignez le **Titre** (facultatif : le nom du fichier est utilisé si vous le laissez vide) et **Enregistré le**. La date vient des métadonnées du fichier, ou sinon de la date de dernière modification du fichier. Changez-la si vous connaissez la date exacte. Une date située à plus d’un jour dans le futur est refusée.
3. Choisissez l’**Espace de travail** (celui que vous avez ouvert est choisi) et la **Langue** de l’enregistrement. Elle démarre sur votre langue de transcription, ou sur **Détection automatique**.
4. Sous **Transcrire avec**, choisissez qui le transcrit. Cliquez sur **Ajouter la réunion**.

Chaque import crée une nouvelle réunion. Un enregistrement n’est jamais ajouté à une réunion que vous avez déjà. Pour transcrire à nouveau l’enregistrement d’une réunion enregistrée, voir [Versions de transcription](transcript-versions.md).

## Ce qu’il lit {#what-it-reads}

NexQ lit les formats WAV, MP3, AAC et M4A, ALAC, FLAC, Ogg Vorbis et Opus, ainsi que l’audio des fichiers vidéo MP4, MKV et WebM (la première piste audio). Le sélecteur de fichier liste aussi quelques autres extensions, comme WMA et AMR. Si un fichier ne peut pas être lu, NexQ indique ce qu’il peut lire.

Un fichier situé sur un partage réseau est refusé (« Choisissez un fichier situé sur un lecteur de ce PC, et non sur un partage réseau ou un chemin d’appareil. »). Pour l’importer, copiez-le sur ce PC, ou associez d’abord le partage à une lettre de lecteur.

La durée maximale d’un enregistrement est de **6 heures**. Il n’y a pas de limite sur la taille du fichier, seulement sur sa durée. Un enregistrement plus long est refusé avec un message.

## Qui le transcrit {#who-transcribes-it}

La boîte de dialogue liste chaque moteur qui peut recevoir un fichier. Les services qui ne fonctionnent qu’en direct, comme Web Speech, la reconnaissance vocale de Windows, Azure et Cartesia, ne sont pas listés.

| Moteur | Où va l’audio | Intervenants |
|---|---|---|
| **Deepgram** (nova-3 sauf si vous avez choisi un autre modèle dans les Paramètres) | Envoyé à Deepgram | Distingués : « Intervenant 1 », « Intervenant 2 » |
| **Groq** Whisper | Envoyé à Groq | Un seul intervenant au départ (voir ci-dessous) |
| **OpenAI** Whisper, ou votre propre serveur compatible Whisper | Envoyé à OpenAI, ou à votre serveur | Un seul intervenant au départ (voir ci-dessous) |
| **Un modèle sur ce PC** : Whisper (whisper.cpp), Parakeet, les modèles ORT en streaming, sherpa-onnx | Reste sur ce PC | Un seul intervenant au départ (voir ci-dessous) |

Chaque ligne indique si l’audio reste sur ce PC ou s’il est envoyé ailleurs, et une note sous la liste le redit quand vous choisissez un moteur cloud. Un moteur cloud a besoin de sa clé dans les Paramètres, un moteur local a besoin que son modèle soit téléchargé. Une ligne inutilisable dit pourquoi, par exemple **Ajoutez votre clé Deepgram dans Paramètres, Fournisseurs STT**. Un modèle local qui ne couvre pas la langue que vous avez choisie est lui aussi grisé (« Langue non couverte (français) : ce modèle est réservé à l’anglais. »). Certains modèles sherpa-onnx, comme SenseVoice, nécessitent aussi le programme vocal hors ligne, que vous téléchargez dans les Paramètres.

NexQ en suggère un pour vous : le moteur que vous utilisez pour « Autres » dans Paramètres > Audio et appareils quand il peut recevoir un fichier, sinon le meilleur modèle téléchargé sur ce PC, sinon le premier moteur cloud configuré. Votre dernier choix est mémorisé. Les noms et les termes de votre [vocabulaire](vocabulary.md) sont transmis aux moteurs qui les acceptent.

Quand le moteur ne peut pas distinguer les intervenants, tout est attribué à un seul intervenant nommé **Intervenant**. Renommez-le dans l’onglet Intervenants de la réunion, ou laissez NexQ distinguer les voix sur ce PC : avec **Distinguer les intervenants** activé dans Paramètres > Intervenants et personnes et le modèle vocal téléchargé, cela démarre tout seul dès que l’import est enregistré (une seconde tâche dans la liste, **Distinction des intervenants**), et le résultat est une nouvelle version de transcription nommée **Speakers found on this PC**. Avec **Reconnaître les personnes que j’ai nommées** activé, vous pouvez aussi appuyer sur **Reconnaître les personnes** dans l’onglet Intervenants de la réunion quand vous le voulez : cela distingue d’abord les voix s’il n’y en a pas, puis vous vérifiez qui est qui avant que rien ne soit enregistré. Voir [Intervenants dans une réunion passée](audio-setup.md#speakers-in-a-past-meeting).

Avec Deepgram, une ligne se termine là où l’intervenant change, même au milieu de ce que Deepgram appelle une seule prise de parole. Un seul mot, ou une courte expression de moins d’une demi-seconde, que Deepgram attribue à quelqu’un d’autre au milieu de la phrase d’une personne reste dans la ligne de cette personne, car c’est beaucoup plus souvent une mauvaise étiquette qu’un vrai changement de tour.

## Progression et tâches {#progress-and-jobs}

Un import est une tâche d’arrière-plan. Vous pouvez continuer à travailler et fermer la boîte de dialogue juste après l’avoir lancé. Le haut de la liste des réunions affiche une ligne pour chaque enregistrement en cours, imports et enregistrements transcrits à nouveau :

- **Lecture du fichier**, puis **Transcription en cours… 42 %**, puis **Enregistrement de la réunion**. **Annuler** l’arrête.
- Les tâches s’exécutent une à la fois, dans l’ordre où vous les avez ajoutées.
- En cas d’échec, la ligne dit pourquoi et propose **Réessayer**. La croix la retire de la liste. Un enregistrement sans parole échoue avec un message qui le dit.
- Si NexQ était fermé pendant l’exécution d’une tâche, la ligne indique **Interrompu**. Appuyez sur **Réessayer** pour la relancer. Une tâche qui n’avait pas encore démarré reprend toute seule.

La réunion apparaît dans la liste quand la tâche est terminée. Le titre, le résumé et les autres étapes d’après-réunion s’exécutent ensuite comme après n’importe quelle réunion, selon vos paramètres.

L’audio est conservé lui aussi, donc la réunion se lit avec sa transcription. Sa transcription est la version **Imported**. La [conservation](configuration.md#keeping-recordings-and-transcripts) compte l’âge de la réunion à partir du jour où vous l’avez ajoutée, pas du jour où elle a été enregistrée.

### Pendant une réunion en direct {#during-a-live-meeting}

Un moteur sur ce PC sollicite fortement le processeur, donc il **attend pendant qu’une réunion est en cours**. La ligne indique **En attente de la fin de votre réunion**. Si l’un d’eux tournait déjà quand vous avez démarré une réunion, il s’efface et repart du début ensuite. Un import qui utilise un moteur cloud continue pendant une réunion, puisque la transcription se fait ailleurs.

## Confidentialité {#privacy}

Avec un moteur local, l’enregistrement ne quitte jamais votre PC. Avec un moteur cloud, tout l’enregistrement est envoyé à ce service pour être transcrit (Deepgram le reçoit d’un seul bloc ; Groq et OpenAI le reçoivent par morceaux de moins de 20 Mo). Vérifiez que vous avez le droit de l’envoyer, et prévenez les personnes concernées si elles s’attendent à l’être.

## Étapes suivantes {#next-steps}

- [Versions de transcription](transcript-versions.md) : transcrivez à nouveau une réunion enregistrée et comparez
- [Modifier une transcription](edit-transcripts.md) : corrigez les lignes de la transcription importée
- [Choisir ses fournisseurs](ai-providers.md) : configurez les moteurs
