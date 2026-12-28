// fr: the landing page copy in this language. Same keys as en.ts (the reference); see website/I18N.md for the rules.
// Translate the VALUES only. Keep {placeholders} and <b>/<a:name> markup as in English. No em dashes.
import type { Dict } from './types';

// ─── meta ───
const meta = {
  title: 'NexQ : assistant de réunion IA open source pour Windows, Mac et Linux',
  /** At most 160 characters (90 for Japanese and Chinese), checked at build time. */
  description:
    'Assistant de réunion gratuit et open source, avec un espace par client ou cours. Il entend les deux côtés d’un appel et répond d’après vos notes. Aucun bot.',
  /** Alt text of the social card (og:image). */
  ogAlt: 'Carte de partage de NexQ : le slogan « Entend les deux côtés. Répond d’après vos notes. » entre une onde sonore orange au-dessus et une verte en dessous.',
};

// ─── nav ───
const nav = {
  call: 'L’appel',
  workspaces: 'Espaces de travail',
  ai: 'Votre IA',
  after: 'Après l’appel',
  privacy: 'Confidentialité',
  /** aria-label of the logo link. */
  home: 'Accueil NexQ',
  /** aria-label of the main navigation. */
  main: 'Principale',
  /** aria-label of the phone menu button. */
  menu: 'Menu',
};

// ─── common ───
const common = {
  starOnGitHub: 'Mettre une étoile sur GitHub',
  /** Read by screen readers after the star count: "12k stars". */
  stars: 'étoiles',
  /** The phone-width download button label (hero, final call to action). */
  getItShort: 'Obtenir pour Windows, Mac ou Linux',
  skipToContent: 'Aller au contenu',
  /** aria-label of a release waveform (the picture of one version). {version} is e.g. 3.9.0. */
  waveform: 'Onde de la version v{version}',
};

// ─── footer ───
const footer = {
  /** Heading read by screen readers only. */
  title: 'Pied de page',
  tagline: 'Assistant de réunion IA open source pour Windows, Mac et Linux.',
  /** aria-label of the project links. */
  projectLinks: 'Liens du projet',
  /** aria-label of the guides links. */
  guidesNav: 'Guides',
  links: {
    userGuide: 'Guide d’utilisation sur GitHub',
    changelog: 'Journal des modifications',
    releases: 'Versions',
    github: 'GitHub',
    license: 'Licence MIT',
    contributing: 'Contribuer',
    issues: 'Tickets',
  },
  /** {year} is the current year. */
  copyright: '© {year} Vahid Alizadeh et contributeurs',
};

// ─── langPicker ───
const langPicker = {
  /** The button's accessible name, and the list's label. */
  label: 'Langue',
};

// ─── banner ───
const banner = {
  /** One sentence: this page also exists in this language. */
  message: 'Cette page existe aussi en français.',
  /** The link text that opens it. */
  open: 'Ouvrir la version française',
  /** aria-label of the dismiss (x) button. */
  dismiss: 'Fermer',
  /** aria-label of the banner. */
  label: 'Suggestion de langue',
};

// ─── docs ───
const docs = {
  /** The quiet line under the title of a translated page. */
  translatedNotice: 'Traduit de l’anglais avec l’aide de l’IA. La référence reste l’anglais.',
  /** Link text to the same page in English. */
  readEnglish: 'Lire la page en anglais',
  /** Link text to GitHub's "new issue" form. */
  reportProblem: 'Signaler un problème',
  /** Shown when the English page changed after the translation was made. */
  outdatedNotice: 'La page en anglais a changé depuis cette traduction.',
};

// ─── faq ───
const faq = {
  title: 'Les questions qu’on pose en premier.',
  /** {docs} is the docs home. */
  lede: 'Autre chose ? La <a:docs>documentation</a> va plus loin.',
  items: [
    {
      q: 'NexQ est-il vraiment gratuit ?',
      a: 'Oui. NexQ est open source sous licence MIT, sans abonnement ni limite de fonctionnalités. Si vous choisissez un fournisseur cloud comme OpenAI ou Deepgram, c’est ce fournisseur qui vous facture directement. Les moteurs et modèles locaux ne coûtent rien.',
    },
    {
      q: 'Un bot rejoint-il ma réunion ?',
      a: 'Non. NexQ tourne sur votre ordinateur et écoute votre microphone et l’audio de votre système. Il fonctionne donc avec Zoom, Teams, Google Meet ou n’importe quelle autre application, sans ajouter de participant. Respectez les règles d’enregistrement et de consentement qui s’appliquent à vous.',
    },
    {
      q: 'Qu’est-ce qu’un espace de travail ?',
      a: 'Un espace qui porte un nom, pour les réunions, les chats et les fichiers d’un client, d’un cours ou d’un projet. Chaque espace de travail a sa propre Bibliothèque de documents, de notes, de dossiers et d’outils, ainsi que ses propres instructions, points à aborder et mémoire. Une réunion ou un chat ne lit que son propre espace de travail, et « Général » ou un autre espace seulement si vous le choisissez. « Garder à part » coupe un espace de travail dans les deux sens. Vous commencez avec un seul espace de travail, nommé « Général ».',
    },
    {
      q: 'Mon audio quitte-t-il mon ordinateur ?',
      a: 'Pas avec les réglages d’une nouvelle installation : les deux côtés sont réglés sur Parakeet, qui tourne sur votre ordinateur une fois son modèle téléchargé. Si vous choisissez un moteur en ligne comme Deepgram ou Web Speech, votre audio part vers ce service. Avec un moteur vocal sur l’appareil comme Parakeet et un modèle local via Ollama ou LM Studio, l’audio, les transcriptions et les réponses restent sur votre machine. Un fournisseur cloud reçoit ce que vous lui envoyez, et Web Speech et Windows Speech envoient l’audio de votre microphone en ligne même s’ils n’ont pas besoin de clé. Les notes en direct, le briefing et les suggestions de mémoire envoient la transcription au modèle que vous choisissez pour eux, tout comme le résumé automatique et les titres par IA (les deux peuvent être désactivés dans Paramètres, Général). La recherche dans vos fichiers et vos réunions pour le chat de l’espace de travail se fait sur votre ordinateur. Les réunions sont stockées dans une base de données locale sur votre ordinateur, et les clés d’API se trouvent dans le coffre d’identifiants du système (le Gestionnaire d’informations d’identification de Windows, ou le Trousseau d’accès sur Mac). Les enregistrements et les transcriptions restent jusqu’à ce que vous les supprimiez ou que vous choisissiez une durée de conservation, d’un an à un jour. Si votre réseau exige un proxy, NexQ peut l’utiliser.',
    },
    {
      q: 'Combien de temps NexQ garde-t-il mes enregistrements ?',
      a: 'Pour toujours, sauf si vous choisissez autre chose. Dans Paramètres, Général, les enregistrements et les transcriptions ont chacun leur durée : 1 an, 3 mois, 1 mois, 1 semaine ou 1 jour. Un ancien enregistrement va dans la Corbeille, vous pouvez donc le restaurer. Une ancienne transcription est supprimée, et la réunion garde son titre, son résumé et ses notes. Le bouton « Conserver » d’une réunion la protège de tout cela. Avant d’enregistrer une durée plus courte, NexQ compte ce qui serait supprimé et vous demande de confirmer.',
    },
    {
      q: 'Puis-je utiliser NexQ derrière un proxy d’entreprise ?',
      a: 'Oui. Sous Paramètres, Général, Réseau, choisissez « Système » (le réglage par défaut, qui suit votre proxy Windows et les variables HTTPS_PROXY), « Aucun proxy » ou « Manuel » avec une adresse http, https ou socks5. Cela couvre les services d’IA, de reconnaissance vocale et de traduction, le téléchargement des mises à jour et les outils d’abonnement que NexQ lance, et le bouton « Tester la connexion » indique si cela fonctionne. Ollama et LM Studio sur votre propre ordinateur ne l’utilisent jamais. Web Speech, Azure MAI Streaming et les notes de mise à jour suivent uniquement le réglage de proxy de Windows, et les scripts de configuration automatique de proxy (PAC, WPAD) ne sont pas pris en charge.',
    },
    {
      q: 'Puis-je apprendre à NexQ les noms et les termes que j’utilise ?',
      a: 'Oui. Ajoutez des noms, des produits et du jargon sous Paramètres, Réunion, Vocabulaire, pour toutes les réunions ou pour un seul espace de travail, ou importez un CSV. La liste va à Deepgram (Nova-3 et Flux), Groq Whisper, Whisper API et Whisper local, et à l’IA qui écrit vos réponses et vos résumés : un nom peut donc être bien orthographié dans un résumé même quand la transcription l’a mal entendu. Azure Speech, Azure MAI Streaming, Cartesia, Web Speech, Windows Speech et les modèles de streaming sur l’appareil comme Parakeet et Sherpa ne peuvent pas l’utiliser. Une liste aide la reconnaissance sans l’imposer, et un changement s’applique dès votre prochaine réunion. Une ligne en haut, « Utilisé actuellement », indique ce que chaque côté en fait.',
    },
    {
      q: 'Claude Desktop ou Cursor peuvent-ils lire mes réunions ?',
      a: 'Oui, si vous l’activez. Un petit serveur MCP livré avec NexQ permet à Claude Desktop, Claude Code, Cursor, Codex et OpenCode de chercher dans vos réunions et de lire les résumés et les transcriptions. Il est désactivé tant que vous ne l’activez pas dans les Paramètres, il ne fait que lire, et vous pouvez le limiter aux espaces de travail que vous choisissez. Il fonctionne quand NexQ est fermé. Ce que l’application lit entre dans votre conversation avec elle, et part donc vers le service d’IA propre à cette application.',
    },
    {
      q: 'Puis-je ajouter un enregistrement fait ailleurs ?',
      a: 'Oui. Choisissez « Ajouter un enregistrement » dans la liste des réunions d’un espace de travail, ou déposez un fichier audio ou vidéo sur la fenêtre de NexQ. Il devient une réunion passée avec une transcription, un résumé et la recherche, et il se traite en arrière-plan pendant que vous travaillez. Choisissez un moteur sur votre PC ou un moteur cloud : avec un moteur sur votre PC, l’enregistrement ne le quitte jamais, et un moteur cloud reçoit le fichier entier. Un enregistrement peut durer 6 heures au maximum. Plus tard, vous pouvez le transcrire à nouveau avec un autre moteur, garder chaque version et comparer deux d’entre elles mot à mot.',
    },
    {
      q: 'NexQ peut-il savoir qui parle et se souvenir des personnes ?',
      a: 'Oui, avec deux interrupteurs dans Paramètres, Intervenants et personnes, tous deux désactivés tant que vous ne les activez pas. « Distinguer les intervenants » appelle les personnes de l’autre côté « Intervenant 1 », « Intervenant 2 » et ainsi de suite : Deepgram Nova le fait en ligne, et pour la plupart des autres moteurs un modèle vocal de 28 Mo le fait sur votre PC. « Reconnaître les personnes que j’ai nommées » va un cran plus loin. Renommez un intervenant une fois et NexQ garde une signature vocale de cette personne : lors d’une réunion ultérieure, il peut la nommer, ou proposer un nom suivi d’un point d’interrogation, comme « Jean ? », que vous confirmez ou rejetez. Un nom que vous avez saisi n’est jamais modifié. Si vous saisissez un nom que deux personnes partagent, NexQ demande laquelle vous voulez dire, par exemple « Le même Jack que dans Point hebdo ? ». Une signature vocale est une liste de nombres, pas un enregistrement, et elle ne peut pas être écoutée. Elle est stockée sur votre PC uniquement. Elle n’est jamais envoyée à Deepgram ni à un modèle d’IA, et les exports, la recherche, le chat et le serveur MCP ne l’incluent jamais. Paramètres, Intervenants et personnes, « Personnes » permet de renommer, fusionner ou oublier une personne, ou d’oublier tout le monde. Avec Deepgram comme moteur, Deepgram reçoit toujours l’audio pour écrire la transcription, et le modèle vocal sur votre PC ne fait que rapprocher ses intervenants de vos personnes. « Reconnaître les personnes » a besoin du modèle vocal, il n’est donc pas disponible avec Web Speech ni Windows Speech. La correspondance est une estimation, et une autre pièce ou un autre microphone peut donner moins de correspondances.',
    },
    {
      q: 'Puis-je obtenir les intervenants d’une réunion que j’ai déjà ?',
      a: 'Oui, si NexQ a encore son enregistrement. Avec « Reconnaître les personnes que j’ai nommées » activé, ouvrez l’onglet « Intervenants » de la réunion et appuyez sur « Reconnaître les personnes ». Si la réunion n’a pas encore d’intervenants, NexQ écoute l’enregistrement sauvegardé sur votre PC avec le modèle vocal, distingue les voix et enregistre le résultat comme une nouvelle version de la transcription appelée « Speakers found on this PC ». Il compare ensuite chaque voix aux personnes que vous avez nommées, et un écran de vérification, « Qui a parlé dans cette réunion ? », montre qui est qui selon lui. Rien n’est enregistré tant que vous n’appuyez pas sur « Enregistrer les noms », et « Annuler » défait ensuite l’enregistrement. Les mots restent les mêmes, vos propres lignes et tout intervenant que vous avez renommé ne sont pas touchés, et la version précédente reste sous « Versions » au cas où vous la voudriez. Rien ne quitte votre PC. Cela fonctionne pour une réunion enregistrée sans intervenants, un enregistrement importé, ou une réunion que vous avez transcrite à nouveau avec un moteur qui ne distingue pas les intervenants. Si « Distinguer les intervenants » est activé et que le modèle vocal est téléchargé, les intervenants démarrent aussi tout seuls après un import ou un « Transcrire à nouveau » quand la transcription n’a pas d’intervenants.',
    },
    {
      q: 'NexQ repère-t-il les questions dans d’autres langues que l’anglais ?',
      a: 'Oui. Sans point d’interrogation, NexQ reconnaît les mots interrogatifs et les tournures de question en anglais, allemand, espagnol, français, portugais brésilien et russe, et chaque côté utilise les mots de sa propre langue de transcription. Les questions en chinois et en japonais sont repérées aussi. Les cinq nouvelles listes de mots sont signalées comme préversion tant que des locuteurs natifs ne les ont pas vérifiées : attendez-vous à un oubli de temps en temps. N’importe qui peut ajouter une langue : le guide du contributeur explique comment, et aucun code Rust n’est nécessaire.',
    },
    {
      q: 'NexQ peut-il écouter une seule application ?',
      a: 'Sur Windows 11 (build 20348 ou ultérieur), oui. Dans Paramètres, Audio et appareils, la carte « Autres » a une ligne « Écouter » : « Son du PC », « Une appli » ou « Micro ». Avec « Une appli », vous choisissez l’application d’appel que NexQ trouve seul ou n’importe quelle application de la liste, de sorte que la musique et les sons de notification restent hors de la transcription. Un navigateur est capturé en entier, avec tous ses onglets. Votre microphone n’est pas concerné, et macOS ne le propose pas encore.',
    },
    {
      q: 'NexQ existe-t-il dans ma langue ?',
      a: 'Les écrans de NexQ existent en anglais, allemand, espagnol, français, portugais brésilien, chinois simplifié, japonais et russe. Tout sauf l’anglais est marqué « Préversion » : la traduction a été faite par une machine et un locuteur natif ne l’a pas encore relue, donc certaines formulations peuvent être approximatives. Choisissez-en une dans Paramètres, Général, Langue. Le changement est immédiat, sans redémarrage, et ne touche jamais une réunion en cours. Les textes de licence et de confidentialité restent en anglais. La langue que vous parlez en réunion est un réglage distinct pour chaque côté.',
    },
    {
      q: 'NexQ peut-il lire mon calendrier ?',
      a: 'Oui, à partir d’un lien de calendrier secret (ICS) que vous collez, sans vous connecter à rien. Quand vous démarrez une réunion près d’un événement, la réunion prend le titre de l’événement et retient qui était invité. L’écran d’accueil affiche votre prochaine réunion avec un bouton « Rejoindre » pour les liens Zoom, Teams, Google Meet, Webex, GoTo, Whereby et Jitsi. Vous pouvez ajouter jusqu’à 5 calendriers. NexQ ne fait que lire : il n’envoie aucun rappel et n’écrit rien dans votre calendrier. Le lien reste hors de vos fichiers de paramètres et de vos journaux, et la seule chose envoyée est la requête du fichier de calendrier, à l’adresse que vous avez collée.',
    },
    {
      q: 'Puis-je rendre Ctrl+M ou Ctrl+B à une autre application ?',
      a: 'Oui. NexQ utilise Ctrl+M (Cmd+M sur Mac) pour démarrer ou terminer une réunion, Ctrl+B pour basculer entre l’overlay et le tableau de bord, et Ctrl+, pour les Paramètres, depuis n’importe quelle application. Ces touches ne peuvent pas être changées, mais chacune a un interrupteur qui la désactive, et les autres applications récupèrent la touche.',
    },
    {
      q: 'Puis-je poser des questions sur toutes mes réunions ?',
      a: 'Oui, dans un espace de travail. Le chat de l’espace de travail cherche dans les réunions, les documents et les dossiers de cet espace sur votre ordinateur, envoie les meilleurs résultats au modèle que vous avez choisi et cite chaque source. Cliquez sur une source pour ouvrir la réunion à ce moment précis. Il ne lit jamais les réunions d’un autre espace de travail.',
    },
    {
      q: 'Les notes en direct et le briefing coûtent-ils quelque chose ?',
      a: 'Les deux sont désactivés tant que vous ne les activez pas. Chacun tourne sur son propre modèle, avec une limite par réunion (120k jetons par défaut). Avec un fournisseur d’API, cela coûte ce que facture votre fournisseur, avec un forfait Claude ou ChatGPT cela utilise votre forfait, et avec Ollama ou LM Studio cela tourne sur votre ordinateur.',
    },
    {
      q: 'Les autres peuvent-ils voir NexQ quand je partage mon écran ?',
      a: 'Avec « Masquer lors du partage d’écran » activé, l’overlay reste sur votre écran et reste hors des partages d’écran, des enregistrements et des captures d’écran. Sur Windows 10 version 2004 ou ultérieure, cela fonctionne avec les outils habituels. Sur macOS 14 et ultérieur, certains enregistreurs qui utilisent ScreenCaptureKit peuvent encore capturer NexQ : faites d’abord un partage d’essai. Vérifiez que l’usage de NexQ est autorisé dans votre appel.',
    },
    {
      q: 'Quelles plateformes sont prises en charge ?',
      a: 'Windows 10 et 11 (x64), avec un installateur par utilisateur qui n’exige aucun droit d’administrateur. macOS 12.3 ou ultérieur sur Apple Silicon et Linux (x86_64) sont disponibles en bêta. Les Mac Intel ne sont pas encore pris en charge. Les contributions sont les bienvenues. NexQ peut repérer un appel et proposer de démarrer sous Windows, sous macOS 14 ou ultérieur et sous Linux.',
    },
    {
      q: 'Ai-je besoin d’une clé d’API ?',
      a: 'Non. Web Speech et les moteurs sur l’appareil n’ont pas besoin de clé, et Ollama ou LM Studio peuvent écrire les réponses en local. Si vous payez déjà Claude ou ChatGPT, NexQ peut utiliser ce forfait via l’outil en ligne de commande du fournisseur (Claude Code ou Codex), là aussi sans clé d’API.',
    },
    {
      q: 'Puis-je utiliser mon forfait ChatGPT ?',
      a: 'Oui, en bêta. Installez Codex, connectez-vous une fois depuis les Paramètres, puis choisissez-y des modèles « Rapide » et « Approfondi ». NexQ relit la liste actuelle de ses modèles à chaque démarrage. Sur Mac, NexQ cherche Codex dans votre PATH et dans les dossiers d’installation habituels, il le trouve donc même quand vous ouvrez NexQ depuis le Finder ou le Dock. Il tourne sans commandes, sans écriture de fichiers et sans recherche web, et ne peut atteindre que les dossiers de notes et les outils que vous ajoutez : les mêmes « Sources personnelles » fonctionnent donc avec vos forfaits Claude et ChatGPT. Pour Gemini, ajoutez une clé d’API Google AI Studio. Les captures d’écran et les images collées ont encore besoin de Claude.',
    },
    {
      q: 'Comment fonctionne l’option d’abonnement Claude ?',
      a: 'NexQ lance l’outil officiel en ligne de commande claude sur votre PC, avec ses outils désactivés, dans un dossier privé vide. Vous vous connectez dans l’outil propre à Claude : NexQ ne voit donc jamais vos identifiants. Les seules choses qu’il peut atteindre sont les dossiers de notes et les outils que vous ajoutez sous « Sources personnelles », et vous choisissez à chaque réponse de les utiliser ou non. Ce qu’il lit dans vos notes et vos outils part vers Anthropic, comme la transcription. L’utilisation compte dans votre forfait. NexQ affiche à titre d’estimation les chiffres que Claude rapporte, et bascule sur un fournisseur de secours de votre choix si Claude est indisponible.',
    },
    {
      q: 'Pourquoi Windows affiche-t-il un avertissement SmartScreen ?',
      a: 'NexQ n’est pas encore signé, ce qui est courant pour les applications open source. Cliquez sur « Informations complémentaires », puis sur « Exécuter quand même ». Vous pouvez aussi le compiler à partir des sources, puisque tout le code est sur GitHub. Les mises à jour sont signées avec une clé Ed25519 et vérifiées avant leur installation.',
    },
    {
      q: 'Pourquoi mon Mac indique-t-il que NexQ ne peut pas être ouvert ?',
      a: 'La bêta pour macOS n’est pas notarisée, donc Gatekeeper bloque le premier lancement. Après avoir glissé NexQ dans Applications, exécutez une fois xattr -cr /Applications/NexQ.app, puis ouvrez-le.',
    },
    {
      q: 'Comment installer la bêta pour Linux ?',
      a: 'Il vous faut Ubuntu 24.04 ou ultérieur, Debian 13 ou ultérieur, Fedora 40 ou ultérieur, ou un autre système avec glibc 2.39 ou plus récent. Sur la page des versions, choisissez l’AppImage, le .deb ou le .rpm. Pour l’AppImage, exécutez chmod +x dessus puis lancez-la. Seule l’AppImage se met à jour toute seule ; un .deb ou un .rpm se met à jour quand vous installez le paquet plus récent. NexQ a besoin de PipeWire pour l’autre côté de l’appel et d’un trousseau de clés comme GNOME Keyring ou KWallet pour vos clés d’API. Pour lire du texte à l’écran, il faut Tesseract, que le .deb et le .rpm recommandent. Sous GNOME, un appel dans un onglet du navigateur est repéré dans Firefox, et dans les autres navigateurs seulement s’ils tournent sous XWayland. L’écoute d’une seule appli n’est pas encore disponible sous Linux. « Masquer lors du partage d’écran » fonctionne avec KDE Plasma 6.6 ou ultérieur (Wayland) ; sur les autres environnements de bureau, partagez plutôt une seule fenêtre.',
    },
    {
      q: 'Que deviennent mes réunions quand je passe à la 3.0 ?',
      a: 'NexQ met à niveau sa base de données au premier démarrage et garde une copie de l’ancienne pendant 14 jours. Vos réunions, documents, dossiers et outils vont tous dans « Général », et rien n’est supprimé. Si la mise à niveau ne peut pas aboutir, rien n’est modifié, NexQ continue de fonctionner avec tout dans « Général », et il réessaie au démarrage suivant.',
    },
    {
      q: 'Comment fonctionnent les mises à jour ?',
      a: 'NexQ consulte les versions GitHub en arrière-plan et télécharge discrètement les nouvelles versions. Quand l’une est prête, une pastille indique les nouveautés avec un bouton « Installer », ou elle s’installe à la prochaine fermeture. Elle ne s’installe jamais pendant une réunion. Vous pouvez désactiver les mises à jour automatiques ou ignorer une version dans Paramètres, À propos.',
    },
  ],
};

// ─── finalCta ───
const finalCta = {
  title: 'Arrivez préparé à votre prochain appel.',
  lede: 'Gratuit, open source, et aucun bot ne rejoint votre appel. Windows, Mac et Linux.',
  download: 'Télécharger NexQ',
  /** After the version: v3.9.0 · MIT license. */
  license: 'licence MIT',
};

// ─── hero ───
const hero = {
  /** `<br>` splits the headline in two lines. */
  title: 'Entend les deux côtés.<br>Répond d’après vos notes.',
  sub: 'Un assistant de réunion open source pour votre ordinateur. Il transcrit en direct les deux côtés d’un appel, et une touche répond à la question qui vient d’être posée. Chaque client, cours ou projet a son espace de travail pour ses réunions, ses fichiers et ses notes. Aucun bot ne rejoint l’appel. Utilisez des modèles locaux, n’importe quelle API, ou votre forfait Claude ou ChatGPT.',
  downloadWin: 'Télécharger pour Windows',
  downloadMac: 'Télécharger pour Mac',
  downloadLinux: 'Télécharger pour Linux',
  watchDemo: 'Voir la démo',
  /** The link goes to the releases page. */
  platforms: 'Windows 10 et 11, macOS sur Apple Silicon (bêta), Linux x86_64 (bêta). <a:releases>Autres versions</a>',
  proof: {
    ariaLabel: 'En un coup d’œil',
    /** {n} is the number of speech engines, counted from the engine list. */
    engines: '<b>{n}</b> moteurs vocaux',
    /** {n} is the number of AI providers. */
    providers: '<b>{n}</b> fournisseurs d’IA',
    bots: '<b>0</b> bot dans votre appel',
    license: 'Licence <b>MIT</b>',
  },
  /** The bar under the pinned overlay. {version} is the release the waveform stands for. */
  waveLabel: 'Audio de l’appel d’exemple, l’onde de la version v{version}. L’orange, c’est eux ; le vert, c’est vous.',
  sampleConversation: 'Conversation d’exemple',
  pause: 'Mettre l’exemple en pause',
  assist: 'Aider',
  /** What the page tells you (and screen readers) as the demo moves. {question} and {text} come from the sample. */
  live: {
    wait: 'À l’écoute de l’appel',
    hold: 'Question repérée. Cliquez sur Aider ou appuyez sur Space.',
    holdTouch: 'Question repérée. Touchez Aider.',
    run: 'Réponse en cours',
    done: 'Essayez une autre action, ou les touches 1 à 5 dans l’overlay.',
    doneTouch: 'Essayez une autre action dans l’overlay.',
    questionDetected: 'Question détectée : {question}',
    answerSpoken: 'Réponse {label} : {text}',
  },
};

// ─── call ───
const call = {
  title: 'Parcourez un appel.',
  lede: 'Suivez un appel d’exemple et voyez ce que fait NexQ à chaque moment.',
  a: {
    hint: 'Chaque côté a sa propre langue',
    title: 'Chaque côté dans sa langue.',
    lede: 'Chaque côté est transcrit séparément : vous pouvez parler français pendant qu’ils parlent espagnol, et changer l’une ou l’autre langue depuis l’overlay.',
    fact1: 'La traduction en direct s’affiche sous chaque ligne, avec DeepL, Google, Microsoft, votre propre IA ou OPUS-MT hors ligne.',
    /** {engines} is a list of speech engines that detect the language: "A, B, C and D". */
    fact2: 'Certains moteurs vocaux détectent la langue pour vous, comme {engines}.',
    also: '<b>Aussi :</b> l’annulation d’écho garde l’autre côté hors de votre microphone, vous pouvez renommer les intervenants, et les écrans de NexQ existent en huit langues.',
  },
  b: {
    hint: 'Une question devient une carte',
    title: 'La question, repérée.',
    lede: 'Une question de l’autre côté devient une carte, et un clic dessus vous donne une réponse.',
    fact1: 'Une question sans point d’interrogation est repérée en anglais, allemand, espagnol, français, portugais brésilien et russe, selon la langue de chaque côté. En chinois et en japonais aussi.',
    fact2: '« Réponse automatique » est désactivée par défaut et a besoin de « Détection des questions ».',
    fact3: 'Une fois activée, NexQ répond après 1,5 seconde de silence, ou dès que Cartesia ou Deepgram Flux entendent l’interlocuteur finir de parler.',
  },
  c: {
    hint: 'Une touche pour chaque action',
    title: 'Une touche.',
    /** {assist} is the Assist key, {first} and {last} the first and last number key, {actions} the actions they pick ("A, B, C or D"). */
    lede: '<kbd>{assist}</kbd> répond, et les touches <kbd>{first}</kbd> à <kbd>{last}</kbd> choisissent {actions} tant que l’overlay a le focus.',
    /** {keys} is where the key combination goes. */
    fact1: '{keys} pose la question depuis n’importe quelle application, sans changer de fenêtre.',
    fact2: 'Le sélecteur de portée définit ce que regarde la réponse : les dernières minutes, depuis votre dernière réponse, ou tout l’appel.',
    fact3: '{keys} vous laisse faire glisser la souris sur la partie de l’écran voulue et la place dans « Demander », et vous pouvez aussi coller des images dans « Demander ». Les deux nécessitent votre abonnement Claude. « Lire le texte à l’écran » fait la même chose avec le texte seul et fonctionne avec n’importe quelle IA.',
  },
  d: {
    hint: 'Connaissances et Outils, dans la réponse',
    title: 'Ce qu’il sait.',
    lede: 'Une réponse peut s’appuyer sur les documents, les notes et les dossiers de l’espace de travail de la réunion, et avec votre forfait Claude ou ChatGPT elle peut aussi appeler vos outils.',
    /** {version} is the release that brought workspaces. */
    badge: 'Nouveau en {version} · Limité à un espace de travail',
    fact1: 'Les documents que vous chargez sont indexés en local avec une recherche vectorielle et par mots-clés, et fonctionnent avec n’importe quelle IA. Gemini peut aussi les mettre en cache.',
    fact2: 'Un dossier de notes, comme un coffre Obsidian, est en lecture seule et tenu à jour par NexQ. Les outils sont des connecteurs vers vos applications (serveurs MCP), comme un calendrier, et les outils qui semblent modifier quelque chose (ajouter, envoyer, modifier, supprimer) sont désactivés au départ.',
    fact3: 'Les pastilles « Connaissances » et « Outils » décident de ce que peut utiliser une réponse que vous demandez. « Connaissances » est activé au départ et « Outils » désactivé. Une recherche peut ajouter quelques secondes, et les réponses automatiques ne les utilisent jamais.',
  },
  e: {
    hint: 'Masqué du partage, toujours sur votre écran',
    title: 'Disparu du partage.',
    lede: 'Activez « Masquer lors du partage d’écran » et l’overlay reste sur votre écran mais n’apparaît ni dans ce que vous partagez, ni dans vos enregistrements, ni dans vos captures d’écran.',
    /** The switch's label: the app's own setting name. */
    toggle: 'Masquer lors du partage d’écran',
    statusOn: 'Activé. L’overlay reste sur votre écran et n’apparaît pas dans ce qu’ils voient.',
    statusOff: 'Désactivé. L’overlay est dans le partage, ils le voient donc aussi.',
    noJs: 'Avec « Masquer lors du partage d’écran » activé, l’overlay est dans le premier écran et pas dans le second.',
    fact1: '{keys} l’active ou le désactive. NexQ disparaît aussi de la barre des tâches sous Windows (Alt+Tab le trouve encore), ainsi que du Dock et de Cmd+Tab sous macOS.',
    fact2: 'Sur Windows 10 version 2004 ou ultérieure, cela fonctionne avec les outils de partage d’écran habituels. Sur macOS 14 et ultérieur, certains enregistreurs fondés sur ScreenCaptureKit peuvent encore le capturer : faites d’abord un partage d’essai.',
    fact3: 'Cela garde votre écran privé : vérifiez que l’usage de NexQ est autorisé dans votre appel.',
  },
};

// ─── overlay ───
const overlay = {
  // ── The sample conversation ──
  /** The overlay's title (the meeting's name). Also the title of the past meeting in "After the call". */
  title: 'Entretien de design avec Dana',
  convo: {
    /** The opening (00:00 to 00:38). The last line is the question the overlay catches. */
    hero1: 'Merci de nous avoir rejoints. Je suis Dana, je dirige le recrutement de l’équipe design.',
    hero2: 'Enchanté, Dana. C’est un plaisir d’être là.',
    heroQuestion: 'Quel a été le compromis le plus difficile sur votre dernier projet ?',
    /** Beat a (02:10): the other side speaks Spanish. */
    a1: 'Perfecto. ¿Sigo en español? Me siento más cómoda.',
    a1Tr: 'Parfait. Je continue en espagnol ? Je suis plus à l’aise.',
    a2: 'Bien sûr. Je garderai mon côté en français.',
    a3: 'Cuéntame cómo trabajas con ingeniería.',
    a3Tr: 'Dites-moi comment vous travaillez avec l’ingénierie.',
    /** Beat b and c (04:40, 05:35). */
    b1: 'Bien. La performance compte beaucoup sur notre produit.',
    b2: 'Je considère la vitesse comme un problème de design aussi.',
    bQuestion: 'Comment feriez-vous paraître rapide un tableau de bord lent avec cinquante graphiques ?',
    cReply: 'Montrer d’abord quelque chose d’utile. Charger tout de suite le résumé, puis afficher les graphiques au fur et à mesure.',
    /** Beat d and e (08:10, 09:05). */
    d1: 'Nous avons adoré le portfolio.',
    d2: 'Merci, j’ai apprécié d’en parler.',
    dQuestion: 'Pouvez-vous faire un deuxième entretien avec notre CTO la semaine prochaine ?',
    eReply: 'Oui. Mardi après 14 h ou jeudi matin, les deux me conviennent.',
  },
  /** Answers. `**bold**` becomes a bold word. */
  answers: {
    Assist: 'Choisissez une décision et dites pourquoi. **Nous avons livré le design system avant la refonte.** Cela a coûté deux semaines, puis chaque écran a pris des jours, pas des semaines. Terminez par ce que vous changeriez.',
    WhatToSay: 'Dites-le en deux phrases. **« Nous avons d’abord livré le design system. Cela nous a ralentis de deux semaines et fait gagner des mois. »**',
    Shorten: '**Deux semaines de retard, des mois gagnés.** Nous avons d’abord construit le système.',
    FollowUp: 'Demandez à Dana : **« Comment l’équipe arbitre-t-elle aujourd’hui entre rapidité et cohérence ? »**',
    Recap: '**Jusqu’ici :** Dana dirige le recrutement du design. Vous avez fait les présentations. Elle a demandé votre compromis le plus difficile.',
    /** Beat c: a finished answer, mode Short. */
    shortDone: '**Montrer d’abord quelque chose d’utile.** Charger tout de suite le résumé, puis afficher les graphiques au fur et à mesure.',
    /** Beat d: an answer that used notes and a tool. */
    notesDone: '**Oui.** Mardi après 14 h ou jeudi matin, les deux conviennent. Les notes sur Dana disent que vous vouliez poser une question sur la feuille de route de l’équipe : gardez-la pour le deuxième entretien.',
  },
  /** What the answer did with the sources. */
  activity: {
    searching: 'Recherche dans les notes de « Dana »',
    reading: 'Lecture de Dana.md',
    calendar: 'Calendrier : free_slots',
  },
  /** The source chips under that answer. */
  chips: { notes: 'Dana.md', tool: 'Calendrier : free_slots' },

  // ── The app's words (match the app catalog) ──
  /** The action buttons: `label` is what the button shows, `name` the full action for screen readers. */
  modes: {
    Assist: { name: 'Aider', label: 'Aider' },
    WhatToSay: { name: 'Dire', label: 'Dire' },
    Shorten: { name: 'Raccourcir', label: 'Raccourcir' },
    FollowUp: { name: 'Suivi', label: 'Suivi' },
    Recap: { name: 'Récapitulatif', label: 'Récapitulatif' },
    AskQuestion: { name: 'Demander', label: 'Demander' },
  },
  ui: {
    badge: 'EN LIGNE',
    /** The scenario chip (src/lib/scenarios.ts). */
    scenario: 'Entretien',
    rec: 'REC',
    translate: 'Traduire',
    end: 'Terminer',
    transcript: 'Transcription',
    you: 'Vous',
    them: 'Autres',
    /** Read aloud before a line's live translation. */
    translation: 'Traduction :',
    assist: 'Aider',
    /** Read aloud after "Assist" on the question card. */
    assistThisQuestion: 'cette question',
    answered: 'Répondu',
    knowledge: 'Connaissances',
    tools: 'Outils',
    idleQuestion: 'À l’écoute des questions de l’autre partie',
    /** The Ask box. */
    askPlaceholder: 'Posez une question ou collez une capture d’écran',
    askLabel: 'Poser une question (exemple, n’envoie rien)',
    /** The empty answer panel: "Press [Space] for AI assistance". On a touch screen it becomes a tap hint. */
    emptyPre: 'Appuyez sur',
    emptyKey: 'Space',
    emptyPost: 'pour obtenir l’aide de l’IA',
    emptyTap: 'Touchez Aider pour obtenir l’aide de l’IA',
    /** The transcript scope chip, and the picker's rows. */
    scopeDefault: 'Valeur par défaut de l’action',
    scopeChosen: '5 dernières min',
    scopeHeading: 'Centrer les prochaines réponses sur',
    scopeOptions: {
      actionDefault: { label: 'Valeur par défaut de l’action', note: 'Claude décide d’après toute la réunion' },
      sinceAnswer: { label: 'Depuis la dernière réponse', note: 'Nouvelles paroles depuis n’importe quelle réponse' },
      last5: { label: '5 dernières min' },
      whole: { label: 'Toute la réunion', note: 'Tout ce qui a été dit jusqu’ici' },
    },
    /** The language chip while the speech engine restarts (SideLanguagePicker.tsx). */
    restarting: 'Redémarrage…',
  },
  /** Language chips in the footer bar: the language codes of the sample call (you, and the other side in beat a). */
  langs: { you: 'FR', them: 'ES' },
  /** The footer bar: the AI service and the speech engine of each side. */
  services: { you: 'VOUS', them: 'AUTRES' },
  /** The line under the progress row: model and provider, then what was sent. */
  sent: { fast: 'Haiku · Claude', deep: 'Sonnet · Claude', lines: '3 nouvelles lignes de transcription envoyées' },
  /** The answer's progress text. */
  phases: {
    sending: 'Envoi…',
    waiting: 'En attente des premiers mots…',
    thinking: 'Réflexion…',
    writing: 'Rédaction…',
  },
  /** "1.4 s": the app's duration format. {n} is the number of seconds. */
  seconds: '{n} s',
  /** "1.4 s · first words 0.7 s" (AIResponsePanel.tsx). */
  timing: '{total} · premiers mots {first}',

  // ── Accessible names ──
  aria: {
    group: 'Conversation d’exemple, une reconstitution de l’overlay NexQ',
    transcript: 'Transcription',
    questions: 'Questions détectées',
    answer: 'Réponse de l’IA',
    sourcesNext: 'Sources personnelles pour votre prochaine réponse',
    sourcesThis: 'Sources personnelles pour cette réponse',
    services: 'Services',
    /** Read as the overlay's description while the first moment is on. */
    keys: 'Space répond, les touches 1 à 5 choisissent les autres actions.',
    stillQuestion: 'Une question détectée',
    stillActions: 'Actions et portée de la transcription',
    stillAnswer: 'Une réponse qui a utilisé des notes et un outil',
    activity: 'Ce que la réponse a fait avec vos sources',
    sourcesUsed: 'Sources utilisées',
    /** A mode button when its label and name are the same: "Assist, key Space". */
    modeKey: '{name}, touche {key}',
    /** ... and when they differ: "Say, What to say, key 1". */
    modeKeyLong: '{label}, {name}, touche {key}',
  },

  // ── The "Hide from screen share" demo ──
  slide: {
    title: 'Étude de cas : design system',
    item1: '140 écrans audités',
    item2: 'Des tokens avant les pages',
    item3: 'Livré en six semaines',
  },
  panes: { yours: 'Votre écran', theirs: 'Ce qu’ils voient' },
};

// ─── after ───
const after = {
  /** {duration} is the length of the meeting ("47:12"). */
  eyebrow: 'après {duration}',
  title: 'Tout est encore là ensuite.',
  lede1: 'L’entretien avec Dana se termine à {duration}, et le travail n’est pas fini. NexQ garde l’enregistrement, avec une transcription qui le suit, et les notes que vous écririez sinon à la main.',
  /** Two links: workspace chat and memory (the guides). */
  lede2: 'Depuis la 3.0, la réunion a aussi un onglet Notes pour les notes en direct que vous avez prises, et son espace de travail s’en souvient. Posez vos questions sur toutes les réunions de l’espace de travail avec le <a:chat>chat de l’espace de travail</a>, et gardez une <a:memory>mémoire</a> qui renvoie au moment d’où elle vient.',
  lede3: 'NexQ nomme aussi la réunion d’après ce qui s’est dit, et vous pouvez la renommer. Un titre que vous saisissez n’est jamais modifié. À la fin de la réunion, NexQ peut enregistrer une copie dans un dossier de votre choix, en Markdown, SRT, WebVTT ou JSON.',
  lede4: 'Un enregistrement de votre téléphone ou d’une autre application peut aussi devenir une réunion : déposez le fichier sur NexQ et il obtient une transcription, un résumé et la recherche. Transcrivez une réunion à nouveau avec un autre moteur et chaque version est conservée, de sorte que vous pouvez en comparer deux mot à mot. Modifiez une ligne et l’original reste à côté, avec une marque sur la ligne et un bouton pour le remettre. La vue Statistiques additionne vos heures, qui a parlé, la vitesse de parole de chaque côté et le nombre de tâches terminées, le tout calculé sur votre ordinateur.',
  lede5: 'Avec un modèle d’IA configuré, NexQ commence à écrire un seul résumé pour une réunion 30 secondes après sa fin, ce qui laisse le temps de tenir d’abord cette réunion à l’écart de l’IA. Les réunions très courtes et celles tenues à l’écart de l’IA n’en reçoivent aucun, et vous pouvez désactiver le résumé automatique. Avec « Distinguer les intervenants » activé, chaque voix de l’autre côté apparaît comme un intervenant distinct dans l’onglet « Intervenants ».',
  lede6: 'Une réunion que vous avez déjà peut aussi avoir ses intervenants. Avec « Reconnaître les personnes que j’ai nommées » activé, appuyez sur « Reconnaître les personnes » dans son onglet « Intervenants » : NexQ écoute l’enregistrement sauvegardé sur votre ordinateur, distingue les voix et enregistre le résultat comme une nouvelle version, la première transcription est donc conservée, puis vous montre qui est qui selon lui et n’enregistre rien tant que vous n’appuyez pas sur « Enregistrer les noms ». Les intervenants démarrent aussi tout seuls après un import quand « Distinguer les intervenants » est activé, que le modèle vocal est téléchargé et que la transcription n’a pas d’intervenants. NexQ peut aussi nommer un intervenant déjà entendu, ou proposer un nom, comme « Jean ? », que vous confirmez. Les suggestions de mémoire peuvent démarrer depuis le menu contextuel (clic droit) de la liste des réunions, et quand une exécution automatique n’ajoute rien, la section « Mémoire » en donne la raison.',

  /** The window. */
  windowLabel: 'Exemple de réunion passée, Entretien de design avec Dana, 47 minutes 12 secondes. Le même entretien inventé que la démo ci-dessus.',
  /** "2h ago" as the app writes it, then {duration} (the length) and {n} (the number of transcript segments). */
  meta: 'il y a 2 h · {duration} · {n} segments',
  tabsLabel: 'Vues de la réunion',
  tabs: {
    transcript: 'Transcription',
    summary: 'Résumé',
    ask: 'Demander',
    ai: 'Journal IA',
    actions: 'Tâches',
    bookmarks: 'Signets',
  },
  transcriptLabel: 'Lignes de la transcription. Les flèches haut et bas permettent de passer de l’une à l’autre.',
  /** The accessible name of a transcript line: "8:30 Dana: text". */
  lineLabel: '{time} {who} : {text}',
  who: { you: 'Vous', dana: 'Dana' },
  /** Transcript lines that are not on screen in the demo above (the first is You at 0:49, then the end of the call). */
  lines: {
    design: 'Nous avons livré le design system avant la refonte. Cela a coûté deux semaines au départ, et ensuite chaque écran a pris des jours.',
    wrapUp: 'C’est tout pour moi. Des questions avant de conclure ?',
    roadmap: 'Oui, sur la feuille de route de l’équipe. Peut-on en parler au deuxième entretien ?',
    invite: 'Bien sûr. J’enverrai demain l’invitation pour l’entretien avec le CTO.',
  },
  topics: {
    intro: 'Introduction et compromis',
    engineering: 'Travailler avec l’ingénierie',
    dashboard: 'Rapidité du tableau de bord',
    secondRound: 'Deuxième entretien',
  },
  bookmarks: {
    tradeoff: 'Compromis le plus difficile : le design system d’abord',
    dashboard: 'Un tableau de bord lent avec cinquante graphiques',
    secondRound: 'Deuxième entretien avec le CTO la semaine prochaine',
  },
  actions: {
    offer: 'Proposer à Dana mardi après 14 h ou jeudi matin',
    roadmap: 'Poser la question sur la feuille de route de l’équipe au deuxième entretien',
    invite: 'Envoyer l’invitation pour l’entretien avec le CTO',
    /** Read aloud after a ticked action. */
    done: '(fait)',
    /** The button that jumps to a moment: "Jump to 8:13". */
    jump: 'Aller à {time}',
  },
  summary: {
    p1: 'Entretien de design avec Dana, qui dirige le recrutement de l’équipe design. Vous avez parlé du compromis le plus difficile de votre dernier projet, de votre façon de travailler avec l’ingénierie et de la manière de faire paraître rapide un tableau de bord lent. Dana a demandé un deuxième entretien avec le CTO la semaine prochaine.',
    keyPoints: 'Points clés',
    k1: 'Compromis le plus difficile : le design system est passé avant la refonte. Deux semaines de retard, puis des jours par écran.',
    k2: 'Vous travaillez avec les ingénieurs dès le premier jour.',
    k3: 'Un tableau de bord lent : montrer d’abord quelque chose d’utile, puis afficher les graphiques au fur et à mesure.',
    k4: 'Deuxième entretien avec le CTO la semaine prochaine : mardi après 14 h ou jeudi matin.',
    k5: 'Vos questions sur la feuille de route attendent cet entretien.',
  },
  ask: {
    question: 'Qu’a dit Dana à propos du deuxième entretien ?',
    answer: 'Elle a demandé si vous pouviez faire un deuxième entretien avec le CTO la semaine prochaine.',
    a1: 'Vous avez proposé mardi après 14 h ou jeudi matin.',
    a2: 'Elle enverra demain l’invitation pour l’entretien avec le CTO.',
    a3: 'Vous avez demandé à aborder la feuille de route de l’équipe lors de cet entretien.',
    placeholder: 'Posez une question sur cette réunion…',
  },
  log: {
    summaryLabel: 'Résumé',
    summaryTitle: 'Résumé de la réunion',
    actionsLabel: 'Tâches',
    actionsTitle: 'Tâches à faire',
    askGroup: 'Interroger cette réunion',
    askLabel: 'Interroger la réunion',
    askTitle: 'Qu’a dit Dana à propos du deuxième entretien ?',
  },
  /** The player bar. */
  play: 'Lire',
  pause: 'Mettre en pause',
  position: 'Position de lecture',
  /** The slider's value: "8:30 of 47:12". */
  positionValue: '{now} sur {total}',
  caption: 'Le même entretien inventé que la démo ci-dessus. Il n’y a pas de son ici : la tête de lecture avance vite pour que vous voyiez la transcription la suivre. Les lignes vertes marquent les changements de sujet, les points ambre marquent les signets.',
  /** The list beside the window: each item opens the tab it is about. */
  features: {
    transcript: { title: 'Un enregistrement qui suit la transcription', text: 'Cliquez sur une ligne pour aller à ce moment. Faites glisser l’onde et la transcription défile avec vous. Les nouveaux enregistrements gardent « Vous » et « Autres » sur des pistes séparées, et se lisent comme un seul mixage.' },
    summary: { title: 'Résumé', text: 'Rédigé pour vous peu après la fin de la réunion, une fois un fournisseur d’IA configuré. Vous pouvez aussi en générer un vous-même.' },
    actions: { title: 'Tâches à faire', text: 'Extraites de la conversation avec la personne concernée. Cochez-les.' },
    bookmarks: { title: 'Signets et sections par sujet', text: 'Marquez un moment vous-même ou laissez l’IA en suggérer. Les lignes vertes sur l’onde indiquent où le sujet a changé.' },
    ask: { title: 'Interroger une réunion passée', text: 'Discutez avec la réunion. Les questions et les réponses sont enregistrées avec elle.' },
    ai: { title: 'Journal des appels IA', text: 'Chaque requête et la réponse obtenue, avec la durée, les jetons et le modèle utilisé. Les résumés et les tâches sont aussi consignés, pas seulement les réponses que vous avez demandées.' },
  },
};

// ─── hotkeys ───
const hotkeys = {
  /** Between the two keys of a pair: "Ctrl or ⌘" (Windows or Mac). */
  or: 'ou',
  meeting: { action: 'Démarrer ou terminer une réunion' },
  overlay: { action: 'Basculer entre l’overlay et le tableau de bord' },
  assistAny: { action: 'Aider depuis n’importe quelle application', note: 'Obtenez la réponse sans passer à NexQ.' },
  hide: { action: 'Masquer lors du partage d’écran' },
  capture: { action: 'Capturer l’écran dans Demander', note: 'Abonnement Claude uniquement.' },
  assist: { action: 'Aider' },
  whatToSay: { action: 'Dire' },
  shorten: { action: 'Raccourcir' },
  followUp: { action: 'Suivi' },
  recap: { action: 'Récapitulatif' },
  ask: { action: 'Demander' },
};

// ─── workspaces ───
const workspaces = {
  eyebrow: 'avant 00:00',
  title: 'Un espace de travail pour chaque client.',
  lede: 'Gardez ensemble les réunions, les fichiers et les notes d’un client, d’un cours ou d’un projet, à part de tout le reste. NexQ s’ouvre désormais sur vos espaces de travail, et un appel démarre dans celui que vous choisissez, ou dans votre espace par défaut.',
  frame: {
    alt: 'Un espace de travail NexQ nommé Acme renewal. À gauche, la liste des espaces de travail et ses 22 réunions. Au milieu, un chat avec une réponse et des sources. À droite, la Bibliothèque, les instructions, les points à aborder et la mémoire.',
    caption: 'Un espace de travail dans NexQ 3.0, avec des données de démonstration inventées.',
  },
  lead: {
    facts: [
      'Chaque espace de travail a ses propres <strong>réunions, chats, Bibliothèque, instructions, points à aborder, mémoire et vocabulaire</strong>. Chaque espace de travail reçoit sa propre marque en forme d’onde, et chaque réunion est une barre : plus elle est haute, plus elle est longue.',
      'Une réunion ou un chat ne lit que son propre espace de travail. Il ne lit « Général » ou un autre espace de travail que lorsque vous le choisissez. <strong>Garder à part</strong> coupe un espace de travail dans les deux sens.',
      'Vous passez de la 2.x ? Vos réunions et vos fichiers vont dans « Général », et NexQ garde une copie de votre ancienne base de données pendant 14 jours.',
    ],
    link: 'Comment fonctionnent les espaces de travail',
  },
  chat: {
    title: 'Interrogez tout l’espace de travail.',
    intro: 'Posez vos questions sur les réunions, les documents et les dossiers d’un espace de travail. Chaque réponse cite ses sources, et un clic ouvre la réunion au moment d’où elle vient.',
    facts: [
      'La vue du contexte montre ce que verra la prochaine réponse, avant même que vous posiez la question, et ce qu’elle a seulement parcouru.',
      'Un modèle capable d’appeler des outils cherche plus loin lui-même, avec des outils en lecture seule, et chaque étape qu’il franchit est affichée. Un forfait Claude ou ChatGPT lit lui-même vos réunions et vos dossiers. Les autres modèles reçoivent d’abord des mots de recherche supplémentaires.',
      '« Léger », « Équilibré » et « Approfondi » fixent la quantité de contenu envoyée. Cette part suit la fenêtre du modèle et n’en prend jamais plus de 60 %.',
      'Un outil qui pourrait modifier quelque chose demande d’abord : <strong>Autoriser une fois</strong> ou <strong>Refuser</strong>. Il n’y a pas de « toujours autoriser ».',
    ],
    link: 'Le chat de l’espace de travail et la vue du contexte',
    alt: 'Le chat de l’espace de travail avec la vue du contexte ouverte : une barre pour chaque élément que verra la prochaine réponse, regroupés en instructions et mémoire, réunions, documents, dossiers et conversation.',
  },
  talking: {
    title: 'Des notes qui suivent votre voix.',
    intro: 'Écrivez vos points à aborder une fois, puis lisez-les dans la fenêtre de la réunion. Choisissez <strong>Manuel</strong>, <strong>Auto</strong> ou <strong>Ma voix</strong>, qui défile jusqu’à l’endroit où vous en êtes pendant que vous parlez.',
    facts: [
      'Il n’écoute que votre côté, sur votre PC, et ne fait aucune requête à une IA pour cela.',
      'Les lignes que vous avez dites sont cochées. <strong>Aller à</strong> propose le point où vous semblez en être, et vous cliquez dessus.',
      'Il vaut ce que vaut la transcription de votre moteur vocal. Il compare des mots, pas du sens : gardez donc « Manuel » à portée de clic.',
    ],
    link: 'Les points à aborder et Ma voix',
    alt: 'La fenêtre de la réunion dans la disposition Présentateur. Les points à aborder en mode Ma voix sont cochés au fur et à mesure qu’ils sont dits, à côté de l’assistant avec ses pastilles Connaissances et Outils.',
  },
  notes: {
    title: 'Des notes et un briefing, pendant que vous parlez.',
    intro: 'Les <strong>notes en direct</strong> tiennent une page ordonnée de sujets, de décisions, de tâches et de questions. Le <strong>briefing</strong> tient une courte fiche de ce que l’espace de travail sait déjà du sujet, avec une source pour chaque fait.',
    facts: [
      'Les deux sont désactivés tant que vous ne les activez pas, et chacun tourne sur son propre modèle, avec une limite par réunion.',
      'Le briefing entre dans vos réponses en direct tant qu’il est récent. « Récapitulatif » et « Suivi » portent aussi un court plan des notes.',
      'Vous pouvez modifier n’importe quelle ligne de note. NexQ n’écrase jamais une ligne que vous avez modifiée ou épinglée.',
    ],
    link: 'Notes en direct et briefing',
    altNotes: 'La fenêtre de la réunion dans la disposition Notes : la transcription au-dessus de l’assistant, et les notes en direct à droite avec des sujets, une décision, une tâche et une question.',
    altBrief: 'Le panneau Briefing : le sujet en cours de discussion et trois faits de l’espace de travail, chacun avec une pastille pour le document ou la réunion d’où il vient.',
  },
  memory: {
    title: 'Une mémoire, et une Bibliothèque que l’appel peut utiliser.',
    intro: 'La <strong>Mémoire</strong> contient des personnes, des décisions, des points ouverts, des faits et des préférences. NexQ peut les suggérer après une réunion, chacun avec un lien vers le moment d’où il vient, et rien n’est conservé tant que vous ne l’enregistrez pas.',
    facts: [
      'La <strong>Bibliothèque</strong> contient des documents, des notes, des dossiers et des outils. Un dossier est lu et tenu à jour automatiquement.',
      'Pendant une réunion, les pastilles <strong>Connaissances</strong> et <strong>Outils</strong> décident de ce qu’une réponse peut utiliser de l’espace de travail. « Connaissances » est activé au départ, « Outils » désactivé, et une pastille désactivée garde hors de la réponse tout ce qu’elle couvre.',
      'La recherche et l’indexation se font sur votre PC. Seul ce qu’une réponse utilise part vers le modèle que vous avez choisi.',
    ],
    linkMemory: 'Mémoire',
    linkLibrary: 'La Bibliothèque, Connaissances et Outils',
    altLibrary: 'La Bibliothèque d’un espace de travail : un contrat épinglé, une note, un questionnaire, un dossier de notes indexé avec 540 fichiers, et un outil connecté.',
    altMemory: 'La section Mémoire d’un espace de travail : une personne, une décision, un point ouvert, un fait et une préférence, avec « Suggérer après les réunions » activé.',
  },
  more: 'Plus dans le guide d’utilisation : <a:layout>organiser la fenêtre de la réunion</a>, et <a:workspaces>tout ce qu’un espace de travail peut faire</a>.',
};

// ─── madeFor ───
const madeFor = {
  title: 'Pensé pour les appels que vous avez.',
  lede: 'Choisissez un scénario avant l’appel. Il façonne les réponses en direct de l’IA et le résumé rédigé après la réunion.',
  scenarios: {
    interview: 'Entretien',
    meeting: 'Réunion d’équipe',
    lecture: 'Cours',
    webinar: 'Webinaire',
    custom: 'Le vôtre',
  },
  // One line per scenario: what NexQ does there.
  details: {
    interview: 'Vous aide à répondre à chaque question, à partir du CV et des notes que vous avez chargés, et note les relances. Le résumé liste chaque question avec sa réponse.',
    meeting: 'Suit les décisions, les tâches et les questions en suspens, et qui a dit quoi, pour que vous repartiez avec la liste.',
    lecture: 'Extrait les concepts clés, les définitions, les exemples et les questions posées, puis rédige des notes de révision pour plus tard.',
    webinar: 'Garde les points principaux de la présentation et les questions-réponses du public pendant que vous regardez, et finit par les points à retenir.',
    custom: 'Écrivez vos propres instructions pour les réponses en direct de l’IA et pour le résumé, puis choisissez le scénario pour n’importe quelle réunion. Nouveau en 2.32.',
  },
  readGuide: 'Lire le guide',
  /** Read by screen readers after "Read the guide": "Read the guide for Interview". */
  readGuideFor: 'pour {name}',
  detect: {
    label: 'Détection des appels',
    title: 'Zoom, Teams, Meet, Webex et d’autres proposent de démarrer NexQ',
    p1: 'Quand une application d’appel commence à utiliser votre microphone, une petite invite demande si vous voulez commencer. <kbd>Enter</kbd> démarre, <kbd>Esc</kbd> ferme. Pour chaque application, vous pouvez à la place laisser NexQ démarrer sans demander, ou ne jamais demander. Une pastille « Réunion démarrée » propose « Annuler » pendant la première minute, et quand l’appel se termine la réunion aussi, après un compte à rebours de 30 secondes que vous pouvez annuler.',
    p2: 'NexQ vérifie toutes les 3 secondes par défaut, et n’écoute jamais l’audio avant le début d’une réunion : il lit seulement quelle application a le microphone ouvert, et les titres des fenêtres de cette application. GoTo, RingCentral, Whereby et Jitsi sont détectés aussi. Les huddles Slack, Discord, WhatsApp, Gather et Element peuvent être activés. Cela fonctionne sous Windows, sous macOS 14 ou ultérieur et sous Linux, où ce qu’il peut repérer dans un navigateur dépend de votre bureau.',
    p3: 'Ajoutez un lien de calendrier depuis Google Agenda ou Outlook, et une réunion que vous démarrez près d’un événement prend son titre. L’écran d’accueil affiche votre prochaine réunion avec un bouton « Rejoindre ». NexQ ne fait que lire le calendrier, et vous ne vous connectez à rien.',
    linkDetection: 'Comment fonctionne la détection des appels',
    linkCalendar: 'Ajouter votre calendrier',
  },
};

// ─── compare ───
const compare = {
  title: 'Vos appels ne devraient pas être un abonnement.',
  lede: '{a}, {b} et {c} sont chacun livrés avec leur propre moteur. NexQ vous laisse choisir vos fournisseurs de reconnaissance vocale et d’IA, et tout faire tourner sur votre propre ordinateur.',
  regionLabel: 'Comparaison de {nexq} avec {a}, {b} et {c}',
  caption: 'Vérifié en nov. 2026',
  featureHeader: 'Fonctionnalité',
  yes: 'Oui',
  no: 'Non',
  note: 'Les informations sur les concurrents viennent des pages de chaque éditeur au 24 novembre 2026 et évoluent avec le temps : consultez donc la page de chaque éditeur. « Option entièrement locale » pour NexQ signifie choisir un moteur vocal sur l’appareil et un modèle local.',
  // Row labels, in table order.
  rows: {
    price: 'Prix',
    openSource: 'Open source',
    noBot: 'Fonctionne sans bot de réunion',
    local: 'Option entièrement locale',
    providers: 'Moteurs vocaux / fournisseurs d’IA',
    localLlm: 'LLM local',
    documents: 'Vos propres documents comme contexte',
  },
  // Cells that are words, not Yes/No.
  cells: {
    free: 'Gratuit',
    freePlan: 'Offre gratuite, puis payante',
    freeTrial: 'Essai gratuit, puis payant',
    desktopApp: 'Application de bureau',
    paidPlan: 'Offre payante',
    fixed: 'Fixe',
    aiFromList: 'IA dans une liste',
    connectors: 'Connecteurs',
    inChat: 'Dans le chat',
  },
};

// ─── demo ───
const demo = {
  title: 'Voyez la vraie application pendant un appel.',
  // {version} is the app version the video was recorded on.
  lede: 'Voici le mode démo intégré de NexQ en v{version}, qui joue un entretien scénarisé. La réponse est ralentie pour que vous puissiez la lire, et l’enregistrement n’a pas de son.',
  /** The play button. */
  play: 'Lancer la vidéo de démo (sans son)',
  /** The player once it is playing. */
  videoLabel: 'Mode démo de NexQ, une conversation scénarisée. Sans son.',
};

// ─── ai ───
const ai = {
  title: 'Votre IA, votre choix.',
  lede: 'NexQ ne choisit pas un moteur vocal ni un modèle à votre place, et ne s’interpose jamais entre vous et votre fournisseur. C’est vous qui décidez où vont vos mots.',
  counts: {
    stt: '{n} moteurs vocaux',
    llm: '{n} fournisseurs d’IA',
    translation: '{n} fournisseurs de traduction',
  },

  /** The dial that switches between the three panels. */
  dialLabel: 'Où vont vos mots',
  /** Heading of one panel. {position} is that position's `labelInline`. */
  panelTitle: 'Où vont vos mots : {position}',
  /** aria-label of the data path figure. {position} is `labelInline`, {verdict} the position's verdict. */
  flowLabel: 'Chemin des données, {position} : {verdict}',
  /** "7 of 13" next to a list title. */
  rowCount: '{n} sur {total}',

  positions: {
    local: {
      label: 'Tout sur cet ordinateur',
      /** The label inside a sentence. */
      labelInline: 'tout sur cet ordinateur',
      tag: 'Reste ici',
      verdict: 'Votre audio et vos mots restent sur cet ordinateur.',
      detail:
        'Téléchargez les modèles une fois, et tout fonctionne hors ligne. La liste des modèles montre la licence, les langues et la précision publiée de chacun, et peut chronométrer un modèle sur votre PC.',
      speechNode: { title: 'Moteur vocal', sub: 'sur cet ordinateur' },
      aiNode: { title: 'Modèle d’IA', sub: 'sur cet ordinateur' },
    },
    keys: {
      label: 'Vos clés cloud',
      labelInline: 'vos clés cloud',
      tag: 'Vous apportez les clés',
      verdict: 'Chaque fournisseur ne reçoit que ce que vous lui envoyez, et vous facture directement.',
      detail:
        'L’audio va à votre fournisseur vocal, le texte de la transcription à votre fournisseur d’IA. Mélangez librement : un moteur vocal sur l’appareil avec une IA cloud garde votre audio chez vous. Les clés restent dans le coffre du système.',
      speechNode: { title: 'Moteur vocal', sub: 'part : votre fournisseur vocal' },
      aiNode: { title: 'Fournisseur d’IA', sub: 'part : votre fournisseur d’IA' },
    },
    plan: {
      label: 'Votre forfait d’IA',
      labelInline: 'votre forfait d’IA',
      tag: 'Aucune clé dans NexQ',
      verdict: 'Le texte va à votre fournisseur par son propre outil, sous votre compte.',
      detail:
        'Claude, ChatGPT, ou les fournisseurs que vous utilisez dans OpenCode. Vous choisissez toujours n’importe quel moteur vocal : gardez-le sur l’appareil si l’audio doit rester chez vous. Vous vous connectez dans l’outil propre à chaque fournisseur.',
      speechNode: { title: 'Moteur vocal', sub: 'votre choix, ici ou cloud' },
      aiNode: { title: 'Votre forfait', sub: 'part : le fournisseur, via son propre CLI' },
    },
  },

  /** The data path figure. */
  flow: {
    microphone: 'Votre microphone',
    theirAudio: 'Leur audio',
    audio: 'audio',
    text: 'texte',
    answer: 'réponse',
    youTitle: 'Vous',
    youSub: 'l’overlay, sur cet ordinateur',
  },

  rows: {
    speech: 'Reconnaissance vocale',
    ai: 'IA',
    translation: 'Traduction',
  },
  /** The speech row of "Your AI plan": any engine will do. */
  anySpeech: { name: 'N’importe quel moteur vocal', note: 'sur cet ordinateur ou dans le cloud' },

  /** Short notes shown next to a provider's name in the lists, keyed by the provider's exact name. */
  shortNotes: {
    Parakeet: 'inclut Orukeet',
    GigaAM: 'russe et anglais',
    'ORT Streaming': 'inclut Nemotron et Cohere Transcribe',
    'Whisper.cpp': 'enregistrements uniquement',
    'Windows Speech': 'sans clé, mais en ligne, Windows, votre micro seulement',
    'Web Speech': 'sans clé, mais cloud, votre micro seulement',
    'Whisper API': 'OpenAI ou votre propre serveur',
    'Azure MAI Streaming': 'préversion publique',
    'Custom endpoint': 'tout serveur compatible OpenAI',
    'OPUS-MT': 'modèles hors ligne, téléchargés une fois',
    'Your AI provider': 'celui que vous avez configuré',
    'Claude subscription': 'Pro ou Max, sans clé d’API',
    'Codex subscription': 'forfait ChatGPT, sans clé d’API',
    OpenCode: 'vos comptes OpenCode, Windows, bêta',
  },

  /** Claude subscription spotlight. */
  claude: {
    label: 'Votre forfait Claude, de près',
    title: 'Vous payez déjà Claude ? Utilisez-le.',
    intro: 'Pro ou Max, via l’outil officiel en ligne de commande Claude Code sur votre PC. Sans clé d’API.',
    beta: 'Bêta',
    /** The big figure, as drawn (hidden from screen readers) and as read aloud. */
    statShort: '<1 s',
    statSpoken: 'Moins d’1 seconde',
    statLabel: 'en général, jusqu’aux premiers mots, avec la réflexion désactivée (le réglage Rapide par défaut)',
    guideLink: 'Guide de l’abonnement Claude',
    providersLink: 'Choisir des fournisseurs',
    tableCaption: 'Réglages par défaut des niveaux Rapide et Approfondi pour l’abonnement Claude',
    tiers: {
      fast: 'Rapide',
      deep: 'Approfondi',
      usedFor: 'Utilisé pour',
      model: 'Modèle',
      effort: 'Effort',
      thinking: 'Réflexion',
      fastFor: 'Réponses en direct : Aider, Dire, Raccourcir, Suivi, Demander',
      deepFor: 'Récapitulatifs, résumés, tâches, Interroger cette réunion',
      fastEffort: 'Faible',
      deepEffort: 'Moyen',
      fastThinking: 'Désactivée',
      deepThinking: 'Activée',
    },
    /** {models} is the list of model names, as written. */
    tiersNote: 'Réglages par défaut. Chaque niveau accepte n’importe quel modèle ({models}) et un effort plus élevé, au prix de réponses plus lentes.',
    spec: {
      signIn: { label: 'Connexion', text: 'Dans l’outil propre à Claude. NexQ ne voit jamais vos identifiants.' },
      sessions: { label: 'Sessions', text: 'Prête pour chaque réunion. Après la première requête, NexQ n’envoie que ce qui s’est ajouté à la transcription.' },
      thinking: { label: 'Réflexion', text: 'Un interrupteur par niveau ici. Chaque autre fournisseur a son propre réglage : Auto, Désactivé, Faible ou Élevé.' },
      numbers: { label: 'Chiffres', text: 'Jetons, coût et durée réels de chaque requête, tels que Claude les rapporte. Une estimation, puisque votre forfait couvre le coût.' },
      reach: { label: 'Portée', text: 'Outils désactivés, dans un dossier privé vide. Les exceptions sont les dossiers de notes et les outils que vous ajoutez.' },
      fallback: { label: 'Secours', text: 'Si Claude est indisponible, NexQ répond avec le fournisseur que vous avez choisi, et revient dès que Claude est rétabli.' },
    },
  },

  /** "Other AI apps": the MCP server that comes with NexQ. */
  apps: {
    label: 'Autres applications d’IA',
    title: 'Interrogez Claude Desktop sur vos réunions.',
    intro:
      'Claude Desktop, Claude Code, Cursor, Codex et OpenCode peuvent chercher dans vos réunions et lire les résumés et les transcriptions, via un petit serveur MCP livré avec NexQ. « Qu’avons-nous décidé sur les tarifs la semaine dernière ? »',
    link: 'Utiliser NexQ dans d’autres applications d’IA',
    spec: {
      off: { label: 'Désactivé', text: 'Tant que vous ne l’activez pas dans les Paramètres. Le désactiver coupe l’accès immédiatement.' },
      readOnly: { label: 'Lecture seule', text: 'L’autre application peut lister, chercher et lire vos réunions. Elle ne peut rien modifier, ajouter ni supprimer.' },
      closed: { label: 'Fermé', text: 'Il lit vos réunions enregistrées : NexQ n’a donc pas besoin d’être lancé.' },
      workspaces: { label: 'Espaces de travail', text: 'Tous, ou seulement ceux que vous choisissez. Les autres n’apparaissent pas, même dans la recherche.' },
      setup: { label: 'Configuration', text: 'NexQ s’ajoute lui-même aux réglages de l’application après votre confirmation, et enregistre d’abord une copie datée du fichier.' },
      reach: { label: 'Portée', text: 'Ce que l’application lit entre dans votre conversation avec elle, et part vers le service d’IA propre à cette application. NexQ n’envoie rien lui-même.' },
    },
  },
};

// ─── providers ───
const providers = {
  notes: {
    stt: {
    'Parakeet': 'Inclut Orukeet, un modèle multilingue pour 25 langues européennes.',
    'ORT Streaming': 'Inclut le streaming Nemotron, en anglais ou en 28 langues, et Cohere Transcribe 2 Nano, en 14 langues.',
    'Whisper.cpp': 'Transcrit uniquement des enregistrements, pas les appels en direct.',
    'GigaAM': 'Streaming en russe et en anglais.',
    'Windows Speech': 'Sans clé, mais l’audio part vers le service vocal en ligne de Microsoft. Windows uniquement, et seulement votre côté (le microphone).',
    'Web Speech': 'Sans clé, mais l’audio part vers un service cloud. Votre côté (le microphone) uniquement.',
    'Whisper API': 'OpenAI, ou votre propre serveur compatible OpenAI (par exemple faster-whisper sur votre machine).',
    'Azure MAI Streaming': 'Transcription en direct avec Microsoft MAI-Transcribe-2-Streaming (préversion publique).',
    },
    llm: {
    'Custom endpoint': 'Tout serveur compatible OpenAI.',
    'Claude subscription': 'Votre forfait Claude Pro ou Max, sans clé d’API.',
    'Codex subscription': 'Les modèles OpenAI via votre forfait ChatGPT, sans clé d’API.',
    'OpenCode': 'Bêta, Windows uniquement. Utilise les comptes ou les clés de fournisseur que vous avez déjà donnés à OpenCode, avec les modèles que vous choisissez. Il ne garde rien de votre réunion.',
    },
    translation: {
    'Your AI provider': 'Utilise le fournisseur d’IA que vous avez déjà configuré.',
    'OPUS-MT': 'Des modèles hors ligne que vous téléchargez une fois.',
    },
  },
};

// ─── privacy ───
const privacy = {
  title: 'Vous choisissez ce qui quitte votre ordinateur.',
  lede: 'Vos appels sont à vous, et le code est ouvert : vous pouvez donc le vérifier au lieu de nous croire sur parole.',
  note: 'Prévenez les autres participants de l’appel que vous le transcrivez. De nombreux pays l’exigent.',
  rows: {
    capture: {
      k: 'capture',
      h: 'Aucun bot dans votre appel.',
      p: 'NexQ capture l’audio sur votre propre appareil, depuis votre microphone et l’audio de votre système. Personne n’est ajouté à la réunion, donc cela fonctionne avec n’importe quelle application de réunion. Sous Windows 11, l’autre côté peut provenir d’une seule application au lieu de tout ce que joue votre PC.',
    },
    choice: {
      k: 'choice',
      h: 'Vous décidez où vont vos mots.',
      p: 'Une nouvelle installation démarre sur votre ordinateur : Parakeet pour les deux côtés, et rien ne part vers un service en ligne tant que vous ne cliquez pas dessus. Choisissez un moteur en ligne comme Deepgram et votre audio part chez ce fournisseur. Gardez les deux côtés sur un moteur sur l’appareil et répondez avec Ollama ou LM Studio, et votre audio et vos mots restent sur votre ordinateur. Un enregistrement que vous ajoutez n’est envoyé ailleurs que si vous choisissez un moteur cloud pour lui.',
      link: 'Comment tout garder en local',
    },
    speakers: {
      k: 'speakers',
      h: 'Intervenants distingués sur votre PC.',
      p: '« Distinguer les intervenants » est désactivé tant que vous ne l’activez pas. Deepgram Nova peut nommer lui-même les personnes de l’autre côté. Pour tous les autres moteurs sauf Web Speech et Windows Speech, un modèle vocal de 28 Mo (CAM++) le fait sur votre PC, et distinguer les voix n’envoie rien nulle part. « Uniquement sur ce PC » ne demande jamais à un service en ligne de distinguer les intervenants. Pour une réunion que vous avez déjà, il en va de même à partir de son enregistrement sauvegardé, sur votre PC. Le moteur vocal que vous avez choisi est un sujet à part : un moteur en ligne reçoit toujours l’audio pour écrire la transcription.',
    },
    people: {
      k: 'people',
      h: 'Les voix que vous nommez restent sur votre PC.',
      p: '« Reconnaître les personnes que j’ai nommées » est désactivé tant que vous ne l’activez pas. Une fois activé, NexQ garde une signature vocale de chaque personne que vous nommez, pour qu’une réunion ultérieure puisse la nommer ou proposer un nom que vous confirmez. Une signature vocale est une liste de nombres, pas un enregistrement, et elle ne peut pas être écoutée. Elle est stockée sur votre PC et n’est jamais envoyée à Deepgram, à un modèle d’IA ni à personne d’autre, et les exports, la recherche, le chat et le serveur MCP ne l’incluent jamais. Les copies de sécurité de la base de données de NexQ sur votre PC contiennent aussi les signatures. Pour oublier quelqu’un, utilisez Paramètres, Intervenants et personnes, « Personnes » : « Oublier » supprime une personne et ses signatures, et « Tout oublier » les supprime toutes. Supprimer une réunion supprime les signatures qu’elle contient, mais ce qu’une personne en a appris reste attaché à cette personne jusqu’à ce que vous l’oubliiez. Avec Deepgram comme moteur, Deepgram reçoit toujours l’audio pour écrire la transcription, et le modèle vocal sur votre PC ne fait que rapprocher ses intervenants de vos personnes.',
    },
    private: {
      k: 'private',
      h: 'Tenez une réunion à l’écart de l’IA.',
      p: 'Activez-le pour n’importe quelle réunion et cette réunion n’est jamais envoyée d’elle-même à un modèle d’IA. Si vous lancez quelque chose qui a besoin de l’IA, NexQ demande d’abord. Les chats d’espace de travail et les résumés automatiques ne l’utilisent jamais. Vous pouvez l’activer une fois la réunion terminée : le résumé automatique, le titre et les suggestions de mémoire attendent donc 30 secondes avant de la lire.',
    },
    storage: {
      k: 'storage',
      h: 'Stocké sur votre machine.',
      p: 'Les réunions, les transcriptions, les enregistrements, les modèles, la mémoire et l’index de recherche se trouvent dans une base de données et un dossier locaux sur votre ordinateur. Il n’y a pas de cloud NexQ ni de compte. Vous choisissez combien de temps les enregistrements et les transcriptions sont conservés, d’un jour à toujours, et rien n’est supprimé tant que vous ne choisissez pas une durée.',
    },
    network: {
      k: 'network',
      h: 'Fonctionne derrière votre proxy.',
      p: 'Sur un réseau qui exige un proxy, NexQ peut utiliser celui de votre système ou celui que vous saisissez. Cela couvre les services d’IA, de reconnaissance vocale et de traduction, le téléchargement des mises à jour et les outils d’abonnement que NexQ lance. Ollama et LM Studio sur votre propre ordinateur n’y passent jamais. Web Speech et Azure MAI Streaming suivent uniquement le réglage de proxy de Windows, quoi que vous choisissiez dans NexQ.',
    },
    workspaces: {
      k: 'workspaces',
      h: 'Les espaces de travail séparent les contenus.',
      p: 'Une réunion ou un chat ne lit que son propre espace de travail, et « Général » ou un autre espace de travail seulement si vous le choisissez. « Garder à part » coupe un espace de travail dans les deux sens. La recherche et l’indexation se font sur votre ordinateur, et seul ce qu’une réponse utilise part vers le modèle que vous avez choisi. Les notes en direct et le briefing sont désactivés tant que vous ne les activez pas, et ils envoient la transcription au modèle que vous choisissez pour eux.',
      link: 'Comment les espaces de travail séparent les contenus',
    },
    keys: {
      k: 'keys',
      h: 'Clés dans le coffre du système.',
      p: 'Les clés d’API, et les secrets de vos sources personnelles, vont dans le Gestionnaire d’informations d’identification de Windows, le Trousseau d’accès de macOS ou le Secret Service de Linux. Ils ne sont jamais écrits dans le fichier de réglages de NexQ.',
    },
    updates: {
      k: 'updates',
      h: 'Mises à jour signées, modèles vérifiés.',
      p: 'Chaque mise à jour est vérifiée avec une signature Ed25519 avant son installation. Les mises à jour se téléchargent discrètement, s’installent à la fermeture et ne démarrent jamais pendant une réunion. Chaque modèle vocal intégré que vous téléchargez est vérifié par une somme de contrôle SHA-256, et un fichier endommagé est supprimé.',
    },
    code: {
      k: 'code',
      h: 'Open source, MIT.',
      p: 'Lisez le code, vérifiez chaque affirmation de cette page, ou compilez-le vous-même. Sans compte et sans plafond d’utilisation.',
      link: 'Le code sur GitHub',
    },
    tracking: {
      k: 'tracking',
      h: 'Aucun suivi.',
      p: 'NexQ n’a ni télémétrie ni outil d’analyse. En dehors des fournisseurs que vous configurez et des modèles que vous choisissez de télécharger, il ne contacte que GitHub, pour chercher les mises à jour et afficher leurs notes de version. Ce site n’a pas d’outil d’analyse non plus.',
    },
  },
};

// ─── releases ───
const releases = {
  title: 'Chaque version a sa propre voix.',
  lede: 'NexQ dessine une onde à partir de chaque numéro de version. L’installateur et la fenêtre de mise à jour montrent la même, pour que vous reconnaissiez une version à sa forme.',
  updates: 'Les mises à jour se téléchargent discrètement en arrière-plan. NexQ montre les nouveautés avant l’installation, s’installe à la fermeture, et jamais au milieu d’une réunion.',
  count: '{n} versions, les plus récentes d’abord',
  newer: 'Version plus récente',
  older: 'Version plus ancienne',
  tablist: 'Versions de NexQ',
  current: 'Actuelle',
  showAll: 'Afficher les {n} versions',
  showFewer: 'Afficher moins de versions',
  waveLabel: 'Onde de la version {version}',
  newIn: 'Nouveau en v{version}, {date}',
  more: 'et {n} de plus.',
  fullChangelog: 'Journal complet des modifications',
  oneLiners: {
    '3.10.0': 'Dictez une note dans n’importe quel espace de travail, et la capture d’écran et la détection des appels arrivent sur Mac et Linux.',
    '3.9.1': 'Les notes en direct restent dans la langue de la réunion, et les raccourcis acceptent les touches de symbole, fléchées et de page.',
    '3.9.0': 'Choisissez une partie de l’écran à lire ou à joindre, démarrez un espace de travail à partir d’un autre et soyez averti quand l’IA ne répond pas.',
    '3.5.0': 'NexQ peut se souvenir des personnes que vous nommez, trouver les intervenants dans des réunions passées, et repérer les questions en six langues.',
    '3.4.0': 'NexQ en huit langues, un chat qui cherche tout seul, des intervenants distingués sur votre PC, et votre calendrier.',
    '3.3.0': 'Ajoutez des réunions à partir d’enregistrements, gardez chaque version de transcription, et NexQ démarre et termine les réunions avec vos appels.',
    '3.2.0': 'Des titres et des résumés écrits pour vous, un vocabulaire personnalisé, la prise en charge du proxy, et d’autres applications d’IA peuvent lire vos réunions.',
    '3.1.0': 'Choisissez des lignes de transcription et posez des questions sur celles-là seulement.',
    '3.0.0': 'Espaces de travail, chat sur vos réunions, points à aborder, notes en direct et mémoire.',
    '2.45.0': 'Une aide claire quand Claude Code est trop ancien, et une recherche du CLI plus sûre.',
    '2.44.0': 'Votre forfait ChatGPT, via Codex.',
    '2.43.0': 'Pointez Whisper API vers votre propre serveur vocal.',
    '2.42.0': 'Azure MAI Streaming rejoint les moteurs vocaux.',
    '2.41.0': 'Des notes et des outils pour vos réponses Claude.',
    '2.40.0': 'Choisissez à quel point chaque fournisseur d’IA réfléchit.',
    '2.39.0': 'Changez la langue de transcription de chaque côté depuis l’overlay.',
    '2.38.0': 'Chaque côté dans sa propre langue, détection automatique, et captures d’écran dans Demander.',
    '2.37.0': 'Cliquez sur l’icône de la zone de notification pour ramener NexQ.',
    '2.36.0': 'Annulation d’écho, et le mode discret quitte aussi la barre des tâches.',
    '2.35.0': 'L’installateur propre à NexQ, et un aperçu des nouveautés avant la mise à jour.',
    '2.34.0': 'La réponse automatique répond dès que Cartesia ou Deepgram Flux entendent l’interlocuteur finir de parler.',
    '2.33.0': 'La réponse automatique est désactivée par défaut, et Cartesia n’est pas facturé tant qu’un côté est coupé.',
    '2.32.0': 'La détection des questions et la réponse automatique sont désormais séparées.',
    '2.31.0': 'Cartesia ink-2 rejoint les moteurs vocaux. Les questions en chinois et en japonais sont aussi détectées.',
    '2.30.0': 'Transcription en vietnamien.',
    '2.29.0': 'Aider depuis n’importe quelle application avec un seul raccourci.',
    '2.28.0': 'Un avertissement quand l’audio arrive mais que le moteur ne renvoie rien.',
    '2.27.0': 'Un fichier journal tournant, et Diagnostics dans Paramètres, À propos.',
    '2.26.0': 'Sous Windows, NexQ repère les appels Zoom, Teams, Meet et Webex et propose de démarrer.',
    '2.25.0': 'macOS arrive, et NexQ peut se masquer du partage d’écran.',
    '2.24.0': 'Un réglage de réflexion pour Claude, des chiffres d’utilisation exacts, un sélecteur de portée de la transcription.',
    '2.23.0': 'Les modèles Claude lus depuis le CLI, avec l’effort réglé par modèle.',
    '2.22.0': 'Votre abonnement Claude comme fournisseur, et des mises à jour discrètes en arrière-plan.',
  } as Record<string, string>,
};

// ─── download ───
const download = {
  title: 'Télécharger NexQ',
  lede: 'Gratuit et open source. Choisissez votre système, lancez l’installateur, et démarrez votre prochain appel avec NexQ ouvert.',
  /** After the lede, when GitHub reports a count: "12k installer downloads so far." */
  installerDownloads: '{count} téléchargements de l’installateur à ce jour.',
  yourSystem: 'Votre système',
  beta: 'Bêta',
  windows: {
    spec: 'Windows 10 et 11, x64',
    pick: 'Sur la page des versions, choisissez le fichier qui se termine par <code>x64-setup.exe</code>. C’est un installateur par utilisateur : aucun droit d’administrateur n’est nécessaire.',
    smartscreen: 'Windows peut afficher un avertissement SmartScreen, car l’installateur n’est pas encore signé. Choisissez <strong>Informations complémentaires</strong>, puis <strong>Exécuter quand même</strong>.',
    button: 'Télécharger pour Windows',
  },
  mac: {
    spec: 'macOS 12.3 ou ultérieur sur Apple Silicon. Les Mac Intel ne sont pas encore pris en charge.',
    pick: 'Sur la page des versions, choisissez le fichier qui se termine par <code>.dmg</code>.',
    gatekeeper: 'La bêta n’est pas notarisée, donc Gatekeeper bloque le premier lancement. Après avoir glissé NexQ dans Applications, retirez une fois l’indicateur de quarantaine :',
    microphone: 'Autorisez l’accès au microphone quand macOS le demande.',
    button: 'Télécharger pour Mac',
  },
  linux: {
    spec: 'x86_64. Ubuntu 24.04+, Debian 13+, Fedora 40+ (glibc 2.39 ou plus récent).',
    pick: 'Sur la page des versions, choisissez l’<code>.AppImage</code>, le <code>.deb</code> (Debian, Ubuntu) ou le <code>.rpm</code> (Fedora, openSUSE).',
    appimageRun: 'Pour l’AppImage, rendez-la exécutable puis lancez-la :',
    appimageUpdates: 'Seule l’AppImage se met à jour toute seule. Un .deb ou un .rpm se met à jour quand vous installez le paquet plus récent.',
    needs: 'NexQ a besoin de PipeWire pour l’autre côté de l’appel et d’un trousseau de clés (GNOME Keyring ou KWallet) pour vos clés d’API. Pour lire du texte à l’écran, il faut Tesseract. Pas encore sous Linux : l’écoute d’une seule appli. « Masquer lors du partage d’écran » fonctionne avec KDE Plasma 6.6 ou ultérieur (Wayland).',
    button: 'Télécharger pour Linux',
  },
  waveLine: 'Votre installateur affiche cette onde.',
  waveNote: 'Elle se remplit pendant l’installation de NexQ, et la fenêtre de mise à jour dessine la même.',
  otherBuilds: 'Autres versions et sommes de contrôle',
  buildFromSource: 'Compiler à partir des sources',
};

const fr: Dict = {
  meta,
  nav,
  common,
  footer,
  langPicker,
  banner,
  docs,
  faq,
  finalCta,
  hero,
  call,
  overlay,
  after,
  hotkeys,
  workspaces,
  madeFor,
  compare,
  demo,
  ai,
  providers,
  privacy,
  releases,
  download,
};
export default fr;
