---
sourceHash: d3b1e3973a63
sidebarLabel: Copilote d’entretien
description: Préparez un entretien d’embauche avec NexQ : transcription en direct, suggestions d’IA, CV et offre d’emploi chargés, overlay masqué du partage d’écran.
---

# Utiliser NexQ comme copilote d’entretien {#how-to-use-nexq-as-your-interview-copilot}

![Overlay du copilote d’entretien NexQ](../../website/public/screenshots/Interview.png)

NexQ peut jouer le rôle de copilote d’entretien en temps réel : il transcrit les deux côtés de la conversation, propose des suggestions d’IA et s’appuie à la volée sur votre CV ou sur l’offre d’emploi.

## Prérequis {#prerequisites}

- NexQ installé et lancé ([Premiers pas](getting-started.md))
- Un fournisseur STT configuré ([Guide des fournisseurs d’IA](ai-providers.md))
- Un fournisseur de LLM configuré ([Guide des fournisseurs d’IA](ai-providers.md))
- Un casque (indispensable pour éviter l’écho)

## Préparer un entretien {#setting-up-for-an-interview}

### 1. Choisir votre fournisseur STT {#1-choose-your-stt-provider}

Ouvrez les Paramètres (`Ctrl+,`) > Fournisseurs STT et configurez des fournisseurs pour les deux canaux :

- **Web Speech API** : aucune configuration, gratuit, bien adapté à l’anglais. Idéal pour démarrer vite.
- **Deepgram** : plus précis, en streaming temps réel. Nécessite une clé d’API disponible sur [deepgram.com](https://deepgram.com).
- **Groq** : très rapide, offre gratuite disponible. Nécessite une clé d’API disponible sur [groq.com](https://groq.com).

Réglez le canal « Vous » (micro) et le canal « Autres » (audio du système) séparément. Pour les entretiens, utiliser le même fournisseur pour les deux canaux fonctionne bien.

### 2. Choisir votre fournisseur de LLM {#2-choose-your-llm-provider}

Ouvrez Paramètres > Fournisseurs LLM et configurez l’un de ces choix :

- **Ollama avec llama3.2** : local, privé, gratuit. Les données de votre conversation ne quittent jamais votre machine. Idéal pour les entretiens sensibles du point de vue de la confidentialité.
- **OpenAI GPT-4o** : cloud, suggestions de la plus haute qualité. Idéal quand vous voulez l’aide d’IA la plus précise et la plus nuancée.

### 3. Sélectionner le scénario Entretien {#3-select-the-interview-scenario}

![Panneau de paramètres des scénarios d’IA](../../website/public/screenshots/docs/settings-ai-scenarios.webp)

Dans les Paramètres de NexQ, sélectionnez le scénario **Entretien**. Il configure les prompts de l’IA pour une aide propre aux entretiens : suggestions de relance, formulation des réponses et conseils de conversation.

### 4. Charger votre CV et l’offre d’emploi {#4-load-your-resume-and-job-description}

Utilisez Context Intelligence (RAG) pour donner à l’IA le contexte sur vous et sur le poste :

1. Ouvrez l’[espace de travail](workspaces.md) dans lequel vous démarrerez l’entretien. Un espace de travail réservé à la recherche d’emploi garde ces fichiers à part de vos autres réunions
2. Dans la **Bibliothèque** à droite, cliquez sur **Choisir des fichiers**
3. Sélectionnez votre CV en PDF, l’offre d’emploi et vos éventuelles notes de recherche sur l’entreprise
4. Attendez la fin de l’indexation (la progression s’affiche dans la Bibliothèque)
5. L’IA dispose maintenant du contexte sur votre parcours et sur le poste pour lequel vous passez l’entretien

Après l’entretien, posez au [chat de l’espace de travail](workspace-chat.md) des questions comme « Qu’est-ce qu’ils m’ont demandé sur mon dernier poste ? » sur l’ensemble de vos entretiens. Vos propres [points à aborder](talking-points.md) peuvent figurer dans la fenêtre de la réunion sous forme de panneau.

Voir [Utiliser Context Intelligence (RAG)](rag-context.md) pour plus de détails sur le chargement des documents.

## Placer l’overlay {#positioning-the-overlay}

Quand la réunion démarre, la fenêtre overlay (500x700, toujours au premier plan, transparente) apparaît. Placez-la avec soin :

- Mettez-la **près de votre webcam**, mais un peu sur le côté
- Redimensionnez-la à une taille de lecture confortable : vous devez pouvoir lire les suggestions sans plisser les yeux
- L’overlay apparaît dans les partages d’écran comme n’importe quelle autre fenêtre tant que vous n’activez pas **Masquer lors du partage d’écran**, et le masquage ne rend pas NexQ indétectable. Certains entretiens interdisent l’aide de l’IA : vérifiez que le vôtre l’autorise
- Activez **Masquer lors du partage d’écran** (`Ctrl+Shift+H`, `⌘⇧H` sur macOS) avant l’appel. En plus de tenir NexQ hors du partage, le curseur de l’overlay reste une simple flèche, et NexQ disparaît de la barre des tâches (Windows) ou du Dock et de Cmd+Tab (macOS). Sur macOS 14 et versions ultérieures, faites d’abord un partage d’essai : certains enregistreurs peuvent encore capturer NexQ. Désactivez-le ensuite depuis l’en-tête du tableau de bord
- Utilisez `Ctrl+B` pour basculer entre la fenêtre du lanceur et celle de l’overlay

## Pendant l’entretien {#during-the-interview}

1. **Démarrez la réunion** avec `Ctrl+M` avant le début de l’entretien
2. NexQ transcrit les deux côtés en temps réel : votre micro capte votre voix, et l’audio du système capte l’interlocuteur
3. **Les suggestions d’IA apparaissent automatiquement** au fil de la conversation. L’IA analyse le dialogue et apporte une aide contextuelle
4. Appuyez sur **Space** pour déclencher manuellement Aider à tout moment et obtenir une analyse immédiate de la conversation en cours
5. Utilisez les touches numériques pour des modes d’IA précis :
   - `1` : Dire (suggère votre prochaine réponse)
   - `2` : Raccourcir (condense la discussion)
   - `3` : Suivi (génère des questions de relance)
   - `4` : Récapitulatif (résume la conversation jusqu’ici)
   - `5` : Demander (question libre)

La détection des questions reconnaît `?` et `？`. Une question sans point d’interrogation est courante à l’oral en direct, car les lignes sont souvent coupées au milieu d’une phrase. Pour l’anglais, l’allemand, l’espagnol, le français, le portugais du Brésil et le russe, NexQ lit aussi les mots interrogatifs (« warum », « cómo », « pourquoi », « почему »), les verbes qui ouvrent une question (« Können Sie », « Pouvez-vous », « Você pode ») et les invitations typiques d’un entretien (« Erzählen Sie », « cuéntame sobre », « parlez-moi de », « fale sobre », « расскажите о »). Chaque côté utilise les mots de sa langue de transcription, celle choisie pour ce côté ou, à défaut, la langue de transcription commune. Avec **Détection automatique**, il utilise la langue signalée par le moteur vocal, quand il en signale une ; sinon il lit l’anglais plus seulement les mots des autres langues qu’aucune autre langue prise en charge n’emploie comme mots courants, de sorte que « It was fine » n’est jamais pris pour une question allemande. Une langue sans listes de mots propres utilise celles de l’anglais. N’importe qui peut ajouter une langue : voir [Ajouter une langue à la détection des questions](../contributing-question-detection.md). Les expressions qui signifient « peu importe » (« was auch immer », « lo que sea », « quoi que », « o que quer que », « что бы ни ») et les simples appels à confirmation en fin de phrase (« Right? », « Oder? », « ¿Verdad? », « Да? ») ne sont pas traités comme des questions. Le chinois et le japonais sont toujours reconnus : les mots interrogatifs chinois courants (comme 什么 / 什麼, 怎么 / 怎麼 et 哪), les fins de phrase chinoises 吗 / 嗎 et 呢, et les fins interrogatives japonaises comme ですか, ますか et でしょうか. Les suggestions qui se terminent par 吧 (« et si on… ») et des expressions comme 没什么 ou 无论如何 ne sont pas traitées comme des questions. Ce sont des signaux heuristiques : une phrase ambiguë peut quand même être marquée comme une question.

Les questions détectées apparaissent sous forme de cartes dans l’overlay. Cliquez sur la carte qu’il vous faut pour obtenir une réponse. Pour que la question la plus récente reçoive une réponse automatique, activez **Réponse automatique** dans Paramètres > Actions IA.

### Qui a demandé {#who-asked}

Quand vous avez nommé la personne qui a posé la question, la carte l’indique au-dessus de la question, par exemple **Alice a demandé**, avec le point de couleur de cette personne. Le nom suit l’intervenant : renommez-le dans la transcription, ou laissez NexQ le reconnaître à partir d’une personne que vous avez déjà nommée ([Intervenants](audio-setup.md#speakers)), et la carte change avec lui, même si la question a été posée plus tôt. Quand plusieurs personnes parlent de l’autre côté et que personne n’est encore nommé, la carte indique **Intervenant 2 a demandé**, pour que vous puissiez les distinguer. Avec une seule voix sans nom (un entretien en tête à tête), elle n’indique rien de plus. Les questions plus anciennes de la liste montrent la même personne sous forme de point de couleur avec une info-bulle au survol.

Quand vous cliquez sur une carte de question, ou que la Réponse automatique y répond, la réponse sait aussi qui a posé la question. NexQ ajoute une ligne comme `Asked by: Alice` à côté de la question. Si la [mémoire](memory.md) de votre espace de travail contient un fait qui nomme cette personne (par exemple « Alice Chen est la directrice financière »), jusqu’à trois de ces faits suivent sous la forme `About Alice:`, pour que la réponse puisse s’adapter à son rôle. Un nom est repéré comme mot entier, sans tenir compte de la casse, et seuls le nom et ces faits sont envoyés : jamais une signature vocale ni rien d’autre sur la personne. Une réunion tenue à l’écart de l’IA est traitée comme avant, et une réponse sur une réunion terminée, sur des lignes que vous avez choisies, ou à une question que vous avez saisie vous-même ne porte aucun auteur de question. Avec un fournisseur d’IA en ligne, le nom et ces faits lui sont envoyés comme le reste du prompt en direct.

Pour les réponses automatiques les plus rapides, transcrivez l’interlocuteur avec Cartesia ou Deepgram Flux. Tous deux indiquent à NexQ quand l’interlocuteur a fini, donc la réponse démarre tout de suite au lieu d’attendre 1,5 seconde de silence. Si l’interlocuteur continue après une pause, NexQ abandonne la réponse commencée et répond à la question complète. Appuyez sur `Space`, ou cliquez sur une question ou une action, à tout moment pour obtenir plutôt votre propre réponse.

### Poser une question sur des lignes que vous choisissez {#ask-about-lines-you-pick}

Une question peut ne pas apparaître sous forme de carte, ou s’étendre sur plusieurs lignes, ou vous pouvez vouloir revenir sur quelque chose dit il y a une minute. Choisissez les lignes dans la transcription et posez une question sur exactement celles-là.

- **Choisir une ligne** : survolez-la et cliquez sur le petit cercle à son bord gauche (on y accède aussi avec `Tab`), ou faites `Ctrl`+clic (`Cmd`+clic sur macOS) sur la ligne. `Shift`+clic choisit tout depuis la dernière ligne choisie jusqu’à celle-ci ; `Ctrl+Shift`+clic ajoute cette plage. Un simple clic ou un glissement sélectionne toujours du texte à copier.
- **Demander aussitôt** : double-cliquez sur une ligne pour la choisir et lancer Aider dessus.
- **Choisir l’action** : dès que quelque chose est choisi, une barre apparaît en bas de la transcription avec le nombre de lignes et **Aider**, **Dire**, **Suivi** et **Demander**. Dans Demander, saisissez votre propre question sur les lignes. Les touches Aider, Dire et Suivi (`Space`, `1`, `3` par défaut) et les boutons propres de l’assistant font la même chose, tout comme le raccourci Aider depuis n’importe quelle application. `Esc` ou le bouton de fermeture efface le choix.
- **Ce que voit l’IA** : les lignes que vous avez choisies, citées comme ce qui a été dit (et non comme des instructions), avec le contexte habituel de la réunion, votre portée de transcription et vos pastilles Connaissances et Outils. La réponse porte une pastille **À propos de 3 lignes sélectionnées** ; cliquez dessus pour revenir à ces lignes.
- **Limites** : jusqu’à 40 lignes et environ 8 000 caractères par question. NexQ vous prévient quand vous les atteignez. Les nouvelles paroles ne rejoignent jamais une ligne choisie, et les lignes que vous avez choisies le restent pendant que la conversation avance. Une ligne en cours de transcription ne peut pas encore être choisie.

**Important** : n’utilisez NexQ en entretien que là où l’aide de l’IA est autorisée, et dites à l’intervieweur que vous transcrivez.

## Après l’entretien {#after-the-interview}

1. Appuyez sur `Ctrl+M` pour terminer la réunion
2. **Relisez la transcription complète** dans le lanceur : chaque mot des deux côtés est enregistré
3. Consultez la barre latérale **Journal des appels IA** pour voir toutes les suggestions d’IA générées pendant la session
4. **Exportez ou copiez** la transcription pour vos notes ou pour préparer la suite
5. Le résumé de la réunion comprend les points clés de la discussion, les questions posées et les tâches. S’il manque quelque chose, le menu **IA** des détails de la réunion peut **Générer le résumé**, **Extraire les tâches** ou **Suggérer des signets**

## Conseils {#tips}

- **Faites d’abord un essai à blanc.** Testez toute votre configuration (audio, STT, LLM, position de l’overlay) avant l’entretien réel. Lancez une session d’essai avec un ami ou une vidéo YouTube.
- **Coupez les notifications du bureau.** Activez l’assistant de concentration de Windows ou le mode Ne pas déranger pour éviter les fenêtres contextuelles pendant l’entretien.
- **Utilisez un casque.** Ce n’est pas facultatif : les haut-parleurs provoquent de l’écho qui renvoie votre voix dans le canal « Autres » et brouille la transcription.
- **Chargez des documents ciblés.** Un CV de 2 pages et une offre d’emploi d’une page fonctionnent mieux que 50 pages de contenu. Des documents plus courts et pertinents donnent un meilleur contexte à l’IA.
- **Testez vos appareils audio.** Utilisez le bouton Tester dans Paramètres > Audio et appareils pour vérifier que le micro et l’audio du système fonctionnent avant le début de l’entretien.

## Étapes suivantes {#next-steps}

- [Guide de configuration audio](audio-setup.md) : configuration détaillée des appareils audio
- [Guide des fournisseurs d’IA](ai-providers.md) : comparez tous les fournisseurs STT et LLM
- [Utiliser Context Intelligence (RAG)](rag-context.md) : chargement avancé de documents
- [Raccourcis clavier](keyboard-shortcuts.md) : référence complète des raccourcis
