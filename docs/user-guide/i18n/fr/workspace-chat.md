---
sourceHash: 7d0a95244a28
sidebarLabel: Chat de l’espace de travail
description: Posez des questions sur les réunions, documents et notes d’un espace de travail, avec sources citées. Profondeur, contexte envoyé, outils et confidentialité.
---

# Chat de l’espace de travail {#workspace-chat}

Le chat de l’espace de travail vous permet de poser des questions sur tout ce que contient un espace de travail : ses réunions passées, ses documents, les dossiers que vous avez autorisés et ses notes. « Qu’avons-nous décidé sur les tarifs ? » « Qu’ai-je promis à Priya ? » « Résumez les appels de la semaine dernière. » Chaque réponse indique d’où elle vient.

Il se trouve au milieu de l’écran de l’[espace de travail](workspaces.md). Il n’utilise que l’espace de travail que vous avez ouvert (et Général, si vous avez activé **Utiliser aussi Général** pour lui). Il n’utilise jamais les réunions d’un autre espace de travail.

## Prérequis {#prerequisites}

- Un fournisseur de LLM configuré ([Guide des fournisseurs d’IA](ai-providers.md))
- Du contenu dans l’espace de travail : quelques réunions, ou des documents dans la Bibliothèque

## Poser une question {#ask-a-question}

1. Ouvrez un espace de travail.
2. Saisissez votre question dans la zone. Le texte d’invite est **Posez une question sur vos réunions, documents et notes**. Sous **Essayez de demander**, vous pouvez voir jusqu’à trois questions composées à partir de vos propres réunions et de votre mémoire. Cliquez sur l’une d’elles pour l’utiliser.
3. Appuyez sur `Enter`, ou cliquez sur **Demander**. `Shift+Enter` ajoute une ligne.
4. La réponse arrive au fil de l’eau. **Arrêter** l’interrompt. Ce qui a été rédigé reste à l’écran sous la forme **Arrêtée. Ce qui a été rédigé est conservé ici, pas enregistré.**, avec **Redemander** et **Ignorer**.

Pendant qu’il travaille, la ligne sous la réponse dit ce qu’il fait : l’outil qu’il utilise (par exemple « Notes: set_flag », raccourci sur une ligne et sans jamais montrer le chemin d’un fichier privé), **Lecture de 5 éléments**, **Rédaction**, ou **Démarrage**.

Avant l’envoi, la zone indique ce que la question transporterait, par exemple **Environ 6,2k jetons sur 24k**. Votre chat est enregistré au fur et à mesure. Seules les questions qui ont reçu une réponse sont conservées.

Les chats sont listés sous **Chats**. **Nouveau chat** en démarre un autre, vous pouvez renommer un chat en cliquant sur son nom, et la liste propose la recherche et la suppression. Supprimer un chat supprime ses réponses et est irréversible.

## Ce qui façonne une réponse {#what-shapes-an-answer}

Sous la zone, vous pouvez modifier :

| Commande | Ce qu’elle fait |
|---------|--------------|
| **Modèle** | Quel fournisseur et quel modèle répondent. Chaque chat a le sien. Un nouveau chat utilise le modèle que vous avez réglé dans les Paramètres. Avec un abonnement (Claude, Codex ou Antigravity) ou OpenCode (bêta), il démarre sur votre modèle **Approfondi** |
| **Effort** | L’intensité de réflexion du modèle, pour les modèles qui en ont une |
| **Profondeur** | **Léger** : rapide et économique, environ 8k jetons de votre contenu. **Équilibré** : pour la plupart des questions, jusqu’à 24k jetons, et il s’arrête quand plus rien n’est pertinent. **Approfondi** : cherche largement, jusqu’à 80k jetons, plus lent et plus coûteux. Ce sont les tailles avec un fournisseur d’API. Avec un abonnement ou un modèle local, qui ne coûtent rien par jeton, la place augmente avec le modèle : Léger 16k, Équilibré jusqu’à 64k, Approfondi jusqu’à 150k |
| **Toutes les réunions** | Quelles réunions passées le chat peut utiliser. Désactivez **Utiliser les réunions passées**, ou décochez des réunions une à une. **Tout réutiliser** les ramène |

Dans un chat qui contient déjà des messages, la profondeur, l’effort et les réunions se trouvent derrière un seul bouton qui montre ce qui est réglé, par exemple **Équilibré, Toutes les réunions**.

Ces limites viennent du modèle : une réponse n’utilise jamais plus de 60 pour cent de la fenêtre du modèle. Si NexQ ne peut pas connaître la fenêtre d’un modèle, il suppose 128k jetons (200k pour Claude, Codex et Antigravity, 128k pour OpenCode). Un modèle dont la fenêtre est inférieure à 8k jetons reçoit un avis indiquant que les réponses verront moins de contenu.

## Comment il trouve les choses {#how-it-finds-things}

Vous pouvez avoir des années de réunions dans un espace de travail, et la réponse reste rapide, car NexQ n’envoie pas tout. Il cherche d’abord et n’envoie que ce qui tient.

**L’index.** NexQ garde sur votre PC un index de recherche de l’espace de travail. Il contient :

- Les transcriptions de réunions, découpées en courts passages aux changements d’intervenant, chacun avec son heure
- Vos documents
- Les dossiers de la Bibliothèque de l’espace de travail
- Les points à aborder marqués **Utiliser comme contexte IA**

Il construit l’index en arrière-plan avec une faible priorité, fait une pause pendant qu’une réunion se déroule, et le met à jour quand le texte change. Les anciennes réunions sont indexées en commençant par les plus récentes. La construction n’envoie rien, et elle n’utilise que la recherche par mots-clés : aucun modèle d’embeddings n’est nécessaire.

**La recherche.** Les passages sont classés selon leur correspondance avec votre question. Les réunions récentes reçoivent un petit bonus qui s’estompe sur quelques mois. Pas plus de trois passages ne viennent d’une même source, pour qu’un long fichier n’écrase pas le reste, et les correspondances faibles sont écartées.

**Ce qu’une réponse transporte.** NexQ remplit la place dont il dispose, dans cet ordre :

1. Les instructions de l’espace de travail (coupées après 4 000 jetons), la mémoire enregistrée (1 500 jetons au plus) et les documents que vous avez épinglés (au plus un quart de la place, une part qui leur est propre : un fichier épinglé trop gros pour elle est raccourci, et les autres sont laissés de côté)
2. Tout ce que vous avez inclus, en entier, quand tout tient : transcriptions de réunions, documents, dossiers et points à aborder. Le panneau de contexte indique alors **Tout l’espace de travail tient, donc tout est envoyé.**
3. Sinon, les petites notes et les petits fichiers sont inclus en entier (les plus petits d’abord, jusqu’à un cinquième de la place), le résumé de chacune des 10 réunions les plus récentes accompagne chaque question, et le reste fait l’objet d’une recherche : les transcriptions, les dossiers et les fichiers plus gros n’apportent que les passages qui correspondent à votre question. La conversation récente est envoyée aussi. Le panneau indique **Les petits éléments sont inclus en entier. Chacune des 10 réunions les plus récentes, et les plus anciennes qui correspondent, envoie son résumé ou, à défaut, un court extrait de sa transcription. Le reste est recherché pour votre question.**

Ce qu’une réunion envoie, c’est son résumé quand elle en a un. Sinon, c’est un court extrait de sa transcription (titre, date, termes clés et quelques lignes) que NexQ produit sur votre PC, sans appel à l’IA ([résumés et extraits](workspaces.md#summaries-and-extracts)). Faites un clic droit sur une réunion et choisissez **Résumer** pour lui donner un résumé.

**La conversation.** Les 8 derniers tours sont envoyés tels qu’ils ont été écrits. Quand les plus anciens dépassent un quart de la place, le modèle du chat les condense, ce qui coûte un appel. Vous voyez **Messages précédents condensés**, et **Afficher N originaux** remet les originaux à l’écran. Rien n’est supprimé.

**Quand quelque chose n’a pas tenu,** la réponse le dit, par exemple **3 éléments n’ont pas tenu.** Cliquez sur **Chercher plus en profondeur** pour redemander avec la profondeur **Approfondi**.

**Tant que NexQ indexe encore,** une note le dit à côté de la zone et avec la réponse, par exemple **Indexation en cours : 40 réunions sur 300 sont consultables, des réunions plus anciennes peuvent donc manquer dans cette réponse.** La Bibliothèque affiche **Indexation en cours : 312 sur 540**. Les résultats peuvent omettre des fichiers pas encore indexés.

### Voir ce qu’il a vu {#see-what-it-saw}

**Contexte** au-dessus de la zone est une bande de barres. Elle est là dès le départ, même pour un espace de travail vide (elle affiche alors 0 jeton). Cliquez dessus pour l’ouvrir. Chaque barre est un élément, sa largeur est sa taille en jetons et sa hauteur est sa pertinence. Pour chaque couche, vous pouvez **Ouvrir** un élément, l’**Épingler**, ou l’**Exclure de ce chat** (et **Utiliser dans ce chat** pour annuler). Le panneau s’intitule **Ce que verra la prochaine réponse** avant que vous ne posiez une question et **Ce qu’a vu la dernière réponse** ensuite.

La légende comporte toujours les deux mêmes groupes, que vous ayez déjà posé une question ou non. Plein signifie envoyé, pointillé signifie recherché :

- **Toujours envoyé** (barres pleines) : **Instructions et mémoire**, **Résumés de réunions**, **Documents** (les notes que vous avez collées et les fichiers que vous avez joints ; les petits sont inclus en entier, les épinglés toujours) et **Conversation**, qui est vide tant que vous n’avez pas posé la première question. Ils utilisent le budget de jetons.
- **Recherché à la demande** (cases pointillées dans la place libre) : **Transcriptions de réunions**, **Dossiers** et **Outils**. Les transcriptions, les dossiers et toute note ou tout fichier trop gros pour être inclus en entier font l’objet d’une recherche pour chaque question, et seul ce qui correspond est envoyé. Un outil n’est utilisé que lorsque l’IA en a besoin, donc les cases pointillées n’utilisent rien du budget tant que rien n’est trouvé. Avant la première question, la légende compte les sources (« 25 réunions », « 2 dossiers », « 1 outil ») ; après, elle donne leur taille en jetons (« 347k indexés »).

**Pourquoi certaines réunions sont toujours envoyées.** Quand l’espace de travail ne tient pas tout entier dans le budget de jetons, chaque question transporte le résumé de vos 10 réunions les plus récentes et de toute réunion plus ancienne qui correspond à la question (**Résumés de réunions**, par exemple « 10 · 1,4k » : combien, et combien de jetons). Une réunion sans résumé envoie à la place un court extrait de sa transcription. Les transcriptions complètes ne sont pas envoyées : elles font l’objet d’une recherche (**Transcriptions de réunions**), et seuls les passages qui correspondent accompagnent la question. Les résumés sont plafonnés à 30 pour cent de la place restante, les correspondances en premier. Avant la première question, la légende indique « jusqu’à 10 », car les tailles ne sont pas encore connues. Quand tout tient, aucune recherche n’est faite sur les réunions : toutes sont envoyées en entier, sous **Toujours envoyé** comme **Réunions**, et la case pointillée des réunions disparaît.

**Ce que vous contrôlez.**

- **Quelles réunions :** le sélecteur de réunions à côté du modèle (**Toutes les réunions**, ou celles que vous choisissez, ou aucune). Une réunion que vous excluez n’apparaît jamais, ni comme résumé ni comme passage.
- **Combien de place :** **Léger**, **Équilibré** ou **Approfondi** règle le budget de jetons, donc davantage ou moins de résumés et de passages tiennent.
- **Une seule réunion :** cliquez sur **Résumés de réunions** pour ouvrir la liste de ce qui est envoyé. Chaque ligne indique ce qui est envoyé (**résumé** ou **extrait**) et pourquoi il est là, **récente** ou **correspond à votre question**, et propose **Épingler** (l’envoyer toujours, en entier) et **Exclure de ce chat**.

Pointez une barre pour lire ce qu’elle est en langage clair : « 10 résumés de réunions, 1 351 jetons », « 3 documents, 588 jetons », ou un élément par son nom. Les très petites barres d’un même type sont regroupées, et chaque groupe a le même texte au survol. Le **i** à côté de **Résumés de réunions** et de **Transcriptions de réunions** explique chacun.

Pointez un groupe ou une couche pour savoir ce que cela signifie. Avant la première question, les nombres sont étiquetés **Environ 764 sur 24k (estimation)**. Ils viennent de la seule bibliothèque de l’espace de travail, suivent les mêmes limites qu’une vraie réponse (épinglés dans un quart de la place, instructions coupées à 4 000 jetons, mémoire à 1 500), et laissent de côté la taille des résumés de réunions, des extraits et des transcriptions ainsi que de la question elle-même, donc le vrai nombre peut être plus élevé. Après la première question, ce sont ceux du chat.

Le même graphique, pour l’espace de travail dans son ensemble, se trouve en bas de la Bibliothèque, avec les mêmes couches et les mêmes cases.

## Citations {#citations}

Les sources apparaissent sous forme de balises `[S1]`, `[S2]` dans la réponse. Cliquez sur l’une d’elles, ou ouvrez **N sources** sous la réponse, pour voir chaque source avec son type (**Réunion**, **Document**, **Fichier du dossier** ou **Point à aborder**), son titre, le moment de la réunion (par exemple « Weekly sync à 12:41 ») et un court extrait.

- Une réunion s’ouvre sur sa **Transcription** à la ligne qui était prononcée à ce moment (la ligne la plus proche qui avait commencé à ce moment ou avant), et la ligne est marquée un instant. Une source sans heure ouvre la réunion en haut.
- Un document ouvre la Bibliothèque et marque sa ligne.
- Un fichier d’un dossier ouvre une petite boîte avec son chemin et **Ouvrir le dossier**, qui montre le fichier dans votre gestionnaire de fichiers (les noms avec des espaces, des virgules ou des accents fonctionnent).
- Un point à aborder ouvre son éditeur.

Une balise ne peut pointer que vers quelque chose qui a réellement été envoyé au modèle. NexQ supprime toute balise que le modèle invente. Le texte de vos réunions et de vos fichiers est remis au modèle comme donnée, et il lui est dit de ne pas suivre les instructions qui y figurent.

Un élément sans nom utilisable est affiché comme **Élément retiré**, jamais comme un code.

Ouvrir un élément depuis le panneau de contexte (**Ouvrir**) fonctionne de la même façon, et une réunion s’y ouvre aussi à son moment.

## Conserver une réponse {#keep-an-answer}

Sous chaque réponse :

- **Copier** copie la réponse sans ses balises de source
- **Demander à un autre modèle** repose la même question avec un modèle que vous choisissez
- **Enregistrer dans la bibliothèque** affiche la réponse dans une boîte que vous pouvez modifier et l’enregistre comme document de cet espace de travail, pour que les réponses suivantes puissent l’utiliser. Elle est conservée telle quelle : le code, les liens et le HTML restent, et seuls les caractères masqués sont retirés (jusqu’à 100 000 caractères). Si quelque chose a dû être retiré, la boîte est d’abord nettoyée, indique combien de caractères masqués sont partis, et rien n’est enregistré tant que vous ne l’avez pas relue et que vous n’avez pas cliqué de nouveau sur **Enregistrer**
- **Ajouter aux instructions** affiche la réponse dans une boîte que vous pouvez modifier (jusqu’à 4 000 caractères) sous forme de texte brut. Les liens, les images, le HTML et les caractères masqués ne sont pas conservés. Si quelque chose a dû être retiré, la boîte est nettoyée et dit quoi, par exemple « Retiré : 2 balises HTML, l’adresse du lien https://... », et rien n’est ajouté tant que vous ne l’avez pas relue et que vous n’avez pas cliqué de nouveau sur **Ajouter aux instructions**. NexQ ajoute exactement le texte de la boîte après vos instructions, séparé par une ligne, et la boîte de dialogue propose **Annuler**, qui remet les instructions comme elles étaient. Réfléchissez avant de confirmer : l’IA suit les instructions dans chaque réponse suivante

**Enregistrer dans la bibliothèque** et **Ajouter aux instructions** sont tous deux refusés avec « Cette réponse s’appuyait sur des éléments qui ne font plus partie de cet espace de travail, elle ne peut donc pas être enregistrée. Posez à nouveau la question. » quand quelque chose que la réponse a utilisé a quitté l’espace de travail.

## Quand quelque chose qu’une réponse a utilisé quitte l’espace de travail {#when-something-an-answer-used-leaves-the-workspace}

Le périmètre de l’espace de travail peut changer pendant la rédaction d’une réponse ou après elle : vous déplacez une réunion vers un autre espace de travail, vous la supprimez, vous retirez un fichier ou un dossier, vous oubliez un élément de mémoire, vous désactivez **Utiliser aussi Général**, ou vous excluez une réunion du chat. NexQ vérifie cela dans la base de données, donc peu importe quelle fenêtre a fait le changement.

- **Une réponse en cours s’arrête.** Elle affiche « Un élément utilisé par cette réponse a été déplacé hors de cet espace de travail, elle a donc été arrêtée. » avec **Redemander** et **Ignorer**. Son texte, ses sources et ses cartes d’outils sont abandonnés, et seule votre question reste.
- **Une réponse enregistrée qui repose sur ce contenu n’est plus renvoyée au modèle** dans la conversation, et elle ne peut être ni enregistrée dans la bibliothèque ni ajoutée aux instructions. La réponse reste à l’écran, et sa source s’affiche comme retirée.
- **Les résumés condensés** du chat qui peuvent citer ce contenu sont abandonnés.

Si NexQ ne peut pas lire ce qu’un chat peut utiliser, il considère que rien n’est autorisé.

## Fournisseurs {#providers}

Le chat peut utiliser n’importe quel fournisseur que vous avez configuré. Il n’utilise pas celui qui répond aux questions en direct, donc un chat peut utiliser Codex pendant que la réunion tourne sur Claude. Si le fournisseur échoue, NexQ montre ce qui a échoué et vous propose **Ouvrir les paramètres du fournisseur**, **Choisir un autre modèle** et **Réessayer**. Il ne passe jamais de lui-même à un autre fournisseur.

| Fournisseur | Trouve | Outils |
|----------|-------|-------|
| Ollama, LM Studio, un serveur personnalisé, OpenAI, Anthropic, Gemini, Groq, OpenRouter | Les passages que NexQ a trouvés. Un modèle qui peut utiliser des outils cherche aussi lui-même avec les outils en lecture seule de NexQ (lister les réunions, chercher, lire une transcription, un fichier ou un résumé) en 1, 3 ou 6 tours (**Léger**, **Équilibré**, **Approfondi**). Un modèle sans outils reçoit à la place une étape supplémentaire de mots de recherche | Aucun. Si l’espace de travail a des outils (serveurs MCP), la zone indique que le modèle ne peut pas les utiliser |
| Claude (abonnement) | Les passages, et il peut ouvrir des fichiers dans les dossiers de l’espace de travail et les fichiers de réunion | Les outils en lecture seule s’exécutent. Les outils qui pourraient modifier quelque chose vous demandent d’abord (voir ci-dessous) |
| Codex, Antigravity (abonnements) et OpenCode (bêta) | Les passages, et les mêmes dossiers et fichiers de réunion, lus via l’outil de notes en lecture seule propre à NexQ | Les outils qui pourraient modifier quelque chose sont désactivés, et la zone le dit. Les outils en lecture seule s’exécutent toujours |

Avec un abonnement, un chat peut ouvrir des fichiers dans les dossiers de l’espace de travail via les Sources personnelles. Il peut aussi lire les réunions que vous avez incluses, que NexQ écrit sous forme de fichiers texte brut dans un dossier privé propre à ce chat. Seul ce chat peut lire le dossier. Il est supprimé à la fermeture de la session du chat et au démarrage de NexQ. Les outils de fichiers de Claude sont limités à ces dossiers, et les outils de shell, de modification de fichiers et du web ne s’exécutent jamais dans un chat.

Pendant qu’une réunion est en cours, le chat de l’espace de travail fonctionne toujours, mais les réponses passent à tour de rôle, une à la fois, pour que les réponses en direct restent rapides. Si une réponse en direct a besoin du serveur local (Ollama, LM Studio ou un serveur personnalisé local) qu’un chat utilise, la réponse du chat est arrêtée avec **Une réponse en direct a pris la priorité**. Cliquez sur **Réessayer** quand la réunion est calme.

## Approbation des outils {#tool-approval}

La demande d’autorisation fonctionne avec Claude (abonnement), version 2.1.328 ou plus récente. Avec un Claude plus ancien, ou quand NexQ ne peut pas lire sa version, les outils qui demanderaient sont désactivés, et la ligne sous la zone les liste avec la raison, par exemple « ne peut pas demander avant l’exécution d’un outil ; mettez à jour vers 2.1.328 ou plus récent ».

Un outil s’exécute sans demander seulement si toutes ces conditions sont réunies :

- Vous l’avez autorisé dans **Paramètres > Sources personnelles**
- Son serveur le marque comme lecture seule
- Son nom ne laisse pas penser qu’il modifie des choses (ajouter, envoyer, modifier, supprimer)
- Il n’est pas marqué comme destructeur

Tout le reste demande votre accord. Une carte affiche **Le modèle veut exécuter** l’outil sur un serveur, avec les arguments exacts (**Afficher les arguments**). Vous choisissez :

- **Autoriser une fois**, qui exécute cet appel
- **Refuser**

Si vous ne répondez pas, l’appel est refusé au bout de **60 secondes** (la carte indique « Aucune réponse en 60 secondes, la demande a donc été refusée. »). Il n’y a pas de « toujours autoriser ». Une carte appartient à la réponse qui a demandé : si aucune réponse n’est en cours de rédaction quand un outil demande (par exemple une réponse arrêtée), l’appel est refusé et rien n’est demandé. Un appel refusé est nommé avec la réponse, par exemple « CRM : send_mail n’a pas été exécuté : ... » avec la raison. Si l’outil est désactivé, la raison le dit (« send_mail est désactivé pour ce serveur. Activez-le dans Paramètres > Sources personnelles. ») et **Ouvrir les sources personnelles** à côté vous y emmène. Les outils dont le nom laisse penser qu’ils modifient quelque chose sont désactivés au départ. Les valeurs sous des noms comme `password` ou `api_key` sont masquées, et les caractères masqués sont affichés sous la forme `\u{...}`. Si des arguments ont été coupés ou masqués, la carte le dit, et **Refuser** est le bouton mis en avant.

## Ce qui quitte votre PC {#what-leaves-your-pc}

- **La recherche et l’indexation se font sur votre PC.** Ajouter un fichier, construire l’index et trouver des passages n’envoient rien nulle part. Une réunion tenue à l’écart de l’IA n’est jamais envoyée, ni dans un chat ni dans un résumé automatique.
- **Quand vous posez une question,** NexQ envoie au fournisseur que vous avez choisi pour ce chat : votre question, les instructions de l’espace de travail, la mémoire enregistrée, les passages, résumés, extraits ou fichiers choisis pour cette réponse, et la conversation récente (quand une conversation est longue, ses tours plus anciens vont aussi au même modèle pour être condensés). Avec Ollama ou LM Studio sur votre PC, cela reste sur votre PC. Avec un fournisseur cloud, cela va à ce fournisseur. Avec un **Serveur personnalisé**, cela va là où ce serveur tourne.
- **Avec un abonnement,** la CLI envoie aussi à son fournisseur ce qu’elle lit elle-même : les fichiers des dossiers de l’espace de travail, les fichiers de réunion et les résultats des outils que vous avez autorisés.
- **Les dossiers que vous avez retirés de la Bibliothèque** ne sont pas consultés. Voir [Espaces de travail](workspaces.md#folder-text-search).
- **Les autres espaces de travail** ne sont jamais inclus : ni leurs réunions, ni leurs chats. Tout ce que vous avez exclu d’un chat reste exclu.
- **Vos chats** sont stockés dans la base de données de NexQ sur votre PC, avec les sources et le nombre de jetons de chaque réponse. Supprimer un chat ou son espace de travail les supprime.

## Conseils {#tips}

- **Posez une question sur une seule chose à la fois.** Une question ciblée trouve de meilleurs passages qu’une question large.
- **Utilisez Léger pour des recherches rapides** et **Approfondi** pour des questions comme « qu’est-ce qui a changé au cours du dernier mois ? ».
- **Épinglez le seul document qui compte** (un briefing, un contrat) pour qu’il soit toujours sous les yeux du modèle.
- **Vérifiez les sources.** Si une réponse est fausse, la liste des sources montre ce que le modèle a vu.

## Étapes suivantes {#next-steps}

- [Espaces de travail](workspaces.md) : ce qu’un espace de travail contient et partage
- [Notes en direct et briefing](live-notes-and-brief.md) : de l’aide pendant l’appel lui-même
- [Guide des fournisseurs d’IA](ai-providers.md) : choisir un fournisseur pour le chat
- [Abonnement Claude](claude-subscription.md#personal-sources) : dossiers de notes et outils
