// pt-br: the landing page copy in this language (Brazilian Portuguese). Same keys as en.ts (the reference); see website/I18N.md for the rules.
// Translate the VALUES only. Keep {placeholders} and <b>/<a:name> markup as in English. No em dashes.
import type { Dict } from './types';

// ─── meta ───
const meta = {
  title: 'NexQ: assistente de reuniões com IA, de código aberto, para Windows, Mac e Linux',
  /** At most 160 characters (90 for Japanese and Chinese), checked at build time. */
  description:
    'Assistente de reuniões gratuito e de código aberto, com um espaço de trabalho por cliente ou turma. Ouve os dois lados da chamada e responde com suas notas.',
  /** Alt text of the social card (og:image). */
  ogAlt: 'Cartão do NexQ para redes sociais: o título "Ouve os dois lados. Responde com as suas notas." entre uma onda sonora laranja acima e uma verde abaixo.',
};

// ─── nav ───
const nav = {
  call: 'A chamada',
  workspaces: 'Espaços de trabalho',
  ai: 'Sua IA',
  after: 'Depois da chamada',
  privacy: 'Privacidade',
  /** aria-label of the logo link. */
  home: 'Página inicial do NexQ',
  /** aria-label of the main navigation. */
  main: 'Principal',
  /** aria-label of the phone menu button. */
  menu: 'Menu',
};

// ─── common ───
const common = {
  starOnGitHub: 'Dar uma estrela no GitHub',
  /** Read by screen readers after the star count: "12k stars". */
  stars: 'estrelas',
  /** The phone-width download button label (hero, final call to action). */
  getItShort: 'Baixe para Windows, Mac ou Linux',
  skipToContent: 'Ir para o conteúdo',
  /** aria-label of a release waveform (the picture of one version). {version} is e.g. 3.9.0. */
  waveform: 'Forma de onda da versão v{version}',
};

// ─── footer ───
const footer = {
  /** Heading read by screen readers only. */
  title: 'Rodapé do site',
  tagline: 'Assistente de reuniões com IA, de código aberto, para Windows, Mac e Linux.',
  /** aria-label of the project links. */
  projectLinks: 'Links do projeto',
  /** aria-label of the guides links. */
  guidesNav: 'Guias',
  links: {
    userGuide: 'Guia do usuário no GitHub',
    changelog: 'Histórico de mudanças',
    releases: 'Versões',
    github: 'GitHub',
    license: 'Licença MIT',
    contributing: 'Como contribuir',
    issues: 'Issues',
  },
  /** {year} is the current year. */
  copyright: '© {year} Vahid Alizadeh e colaboradores',
};

// ─── langPicker ───
const langPicker = {
  /** The button's accessible name, and the list's label. */
  label: 'Idioma',
};

// ─── banner ───
const banner = {
  /** One sentence: this page also exists in this language. */
  message: 'Esta página também está disponível em português do Brasil.',
  /** The link text that opens it. */
  open: 'Abrir em português',
  /** aria-label of the dismiss (x) button. */
  dismiss: 'Fechar',
  /** aria-label of the banner. */
  label: 'Sugestão de idioma',
};

// ─── docs ───
const docs = {
  /** The quiet line under the title of a translated page. */
  translatedNotice: 'Traduzido do inglês com ajuda de IA. O inglês é a referência.',
  /** Link text to the same page in English. */
  readEnglish: 'Ler a página em inglês',
  /** Link text to GitHub's "new issue" form. */
  reportProblem: 'Relatar um problema',
  /** Shown when the English page changed after the translation was made. */
  outdatedNotice: 'A página em inglês mudou depois desta tradução.',
};

// ─── faq ───
const faq = {
  title: 'As perguntas que as pessoas fazem primeiro.',
  /** {docs} is the docs home. */
  lede: 'Quer saber mais? A <a:docs>documentação</a> vai além.',
  items: [
    {
      q: 'O NexQ é mesmo gratuito?',
      a: 'Sim. O NexQ é de código aberto, sob a licença MIT, sem assinatura e sem limites de recursos. Se você escolher um provedor na nuvem, como a OpenAI ou a Deepgram, é esse provedor que cobra você diretamente. Os mecanismos e modelos locais não custam nada.',
    },
    {
      q: 'Um bot entra na minha reunião?',
      a: 'Não. O NexQ roda no seu computador e escuta o seu microfone e o áudio do sistema, então funciona com Zoom, Teams, Google Meet ou qualquer outro aplicativo sem adicionar um participante. Siga as regras de gravação e de consentimento que valem para você.',
    },
    {
      q: 'O que é um espaço de trabalho?',
      a: 'Um lugar com nome para as reuniões, os chats e os arquivos de um cliente, de uma turma ou de um projeto. Cada espaço de trabalho tem a sua própria Biblioteca de documentos, notas, pastas e ferramentas, além das suas próprias instruções, pontos de discussão e memória. Uma reunião ou um chat lê só o próprio espaço de trabalho, e o Geral ou outro espaço só se você escolher. A opção “Manter separado” isola um espaço de trabalho nos dois sentidos. Você começa com um espaço de trabalho, chamado Geral.',
    },
    {
      q: 'O meu áudio sai do meu computador?',
      a: 'Não com as configurações de uma instalação nova: os dois lados usam o Parakeet, que roda no seu computador depois que você baixa o modelo. Se você escolher um mecanismo online, como a Deepgram ou o Web Speech, o seu áudio vai para esse serviço. Com um mecanismo de fala no próprio dispositivo, como o Parakeet, e um modelo local pelo Ollama ou pelo LM Studio, o áudio, as transcrições e as respostas ficam na sua máquina. Um provedor na nuvem recebe o que você envia a ele, e o Web Speech e o Windows Speech enviam o áudio do seu microfone pela internet mesmo sem precisar de chave. As notas ao vivo, o briefing e as sugestões de memória enviam a transcrição ao modelo que você escolher para eles, e o resumo automático e os títulos por IA também (os dois podem ser desativados em Configurações, Geral). A busca nos seus arquivos e reuniões para o chat do espaço de trabalho acontece no seu computador. As reuniões ficam em um banco de dados local no seu computador, e as chaves de API ficam no armazenamento de credenciais do sistema (Gerenciador de Credenciais do Windows, ou Keychain no Mac). As gravações e as transcrições ficam até você removê-las ou escolher um período de retenção, de um ano a um dia. Se a sua rede exige proxy, o NexQ pode usá-lo.',
    },
    {
      q: 'Por quanto tempo o NexQ guarda as minhas gravações?',
      a: 'Para sempre, a menos que você escolha outra coisa. Em Configurações, Geral, as gravações e as transcrições têm cada uma o seu período: 1 ano, 3 meses, 1 mês, 1 semana ou 1 dia. Uma gravação antiga vai para a Lixeira, então você pode restaurá-la. Uma transcrição antiga é excluída, e a reunião mantém o título, o resumo e as notas. O botão Manter em uma reunião a protege de tudo isso. Antes de salvar um período mais curto, o NexQ conta o que seria removido e pede a sua confirmação.',
    },
    {
      q: 'Posso usar o NexQ atrás de um proxy da empresa?',
      a: 'Sim. Em Configurações, Geral, Rede, escolha “Sistema” (o padrão, que segue o proxy do Windows e as variáveis HTTPS_PROXY), “Sem proxy” ou “Manual”, com um endereço http, https ou socks5. Isso vale para os serviços de IA, de fala e de tradução, para o download da atualização e para as ferramentas de assinatura que o NexQ inicia, e “Testar conexão” mostra se está funcionando. O Ollama e o LM Studio no seu próprio computador nunca usam proxy. O Web Speech, o Azure MAI Streaming e as notas de atualização seguem apenas a configuração de proxy do Windows, e scripts de configuração automática de proxy (PAC, WPAD) não têm suporte.',
    },
    {
      q: 'Posso ensinar ao NexQ os nomes e termos que eu uso?',
      a: 'Sim. Adicione nomes, produtos e jargões em Configurações, Reunião, Vocabulário, para todas as reuniões ou para um espaço de trabalho, ou importe um CSV. A lista vai para a Deepgram (Nova-3 e Flux), o Groq Whisper, o Whisper API e o Whisper local, e para a IA que escreve as suas respostas e resumos, então um nome pode sair certo no resumo mesmo quando a transcrição o ouviu errado. O Azure Speech, o Azure MAI Streaming, a Cartesia, o Web Speech, o Windows Speech e os modelos de streaming no dispositivo, como o Parakeet e o Sherpa, não conseguem usá-la. Uma lista ajuda o reconhecimento, mas não o obriga, e uma mudança vale a partir da sua próxima reunião. Uma linha no topo, “Em uso agora”, diz o que cada lado faz com ela.',
    },
    {
      q: 'O Claude Desktop ou o Cursor podem ler as minhas reuniões?',
      a: 'Sim, se você ativar. Um pequeno servidor MCP que vem com o NexQ permite que o Claude Desktop, o Claude Code, o Cursor, o Codex e o OpenCode pesquisem as suas reuniões e leiam resumos e transcrições. Ele fica desativado até você ativá-lo em Configurações, só lê, e você pode limitá-lo aos espaços de trabalho que escolher. Funciona com o NexQ fechado. O que o aplicativo lê passa a fazer parte da sua conversa com ele, então vai para o serviço de IA do próprio aplicativo.',
    },
    {
      q: 'Posso adicionar uma gravação que fiz em outro lugar?',
      a: 'Sim. Escolha “Adicionar gravação” na lista de reuniões de um espaço de trabalho, ou solte um arquivo de áudio ou vídeo na janela do NexQ. Ele vira uma reunião passada, com transcrição, resumo e busca, e roda em segundo plano enquanto você trabalha. Escolha um mecanismo no seu PC ou um na nuvem: com um mecanismo no seu PC a gravação nunca sai dele, e um mecanismo na nuvem recebe o arquivo inteiro. A gravação mais longa aceita tem 6 horas. Depois você pode transcrevê-la de novo com outro mecanismo, guardar todas as versões e comparar duas delas palavra por palavra.',
    },
    {
      q: 'O NexQ sabe quem está falando e se lembra das pessoas?',
      a: 'Sim, com duas opções em Configurações, Falantes e pessoas, ambas desativadas até você ativá-las. “Distinguir falantes” dá nome às pessoas do outro lado como Falante 1, Falante 2 e assim por diante: a Deepgram Nova faz isso online, e na maioria dos outros mecanismos um modelo de voz de 28 MB faz isso no seu PC. “Reconhecer pessoas que nomeei” vai um passo além. Renomeie um falante uma vez e o NexQ guarda uma assinatura de voz dessa pessoa, então em uma reunião seguinte ele pode nomeá-la, ou sugerir um nome com ponto de interrogação, como “John?”, para você confirmar ou recusar. Um nome que você digitou nunca é alterado. Se você digitar um nome que duas pessoas compartilham, o NexQ pergunta qual delas você quer dizer, por exemplo “É o mesmo Jack de Weekly sync?”. Uma assinatura de voz é uma lista de números, não uma gravação, e não pode ser reproduzida. Ela fica guardada só no seu PC. Nunca é enviada à Deepgram nem a um modelo de IA, e as exportações, a busca, o chat e o servidor MCP nunca a incluem. Em Configurações, Falantes e pessoas, Pessoas, você pode renomear, mesclar ou esquecer uma pessoa, ou esquecer todo mundo. Com a Deepgram como mecanismo, ela ainda recebe o áudio para escrever a transcrição, e o modelo de voz no seu PC apenas associa os falantes dela às suas pessoas. “Reconhecer pessoas” precisa do modelo de voz, então não está disponível com o Web Speech nem com o Windows Speech. A correspondência é um palpite, e uma sala ou um microfone diferente pode significar menos acertos.',
    },
    {
      q: 'Posso ter os falantes em uma reunião que eu já tenho?',
      a: 'Sim, se o NexQ ainda tiver a gravação. Com “Reconhecer pessoas que nomeei” ativado, abra a aba Falantes da reunião e clique em “Reconhecer pessoas”. Se a reunião ainda não tem falantes, o NexQ ouve a gravação salva no seu PC com o modelo de voz, distingue as vozes e salva o resultado como uma nova versão da transcrição chamada “Speakers found on this PC”. Depois ele compara cada voz com as pessoas que você nomeou, e uma revisão, “Quem falou nesta reunião?”, mostra quem ele acha que é quem. Nada é salvo até você clicar em “Salvar nomes”, e “Desfazer” reverte isso depois. As palavras continuam as mesmas, as suas próprias linhas e qualquer falante que você renomeou não são tocados, e a versão anterior continua em Versões, caso você queira recuperá-la. Nada sai do seu PC. Funciona para uma reunião gravada sem falantes, uma gravação importada ou uma que você transcreveu de novo com um mecanismo que não distingue falantes. Se “Distinguir falantes” estiver ativado e o modelo de voz estiver baixado, os falantes também começam sozinhos depois de uma importação ou de “Transcrever novamente” quando a transcrição não tem falantes.',
    },
    {
      q: 'O NexQ detecta perguntas em outros idiomas além do inglês?',
      a: 'Sim. Sem ponto de interrogação, o NexQ reconhece palavras e inícios de pergunta em inglês, alemão, espanhol, francês, português do Brasil e russo, e cada lado usa as palavras do seu próprio idioma de transcrição. Perguntas em chinês e em japonês também são detectadas. As cinco listas de palavras novas estão marcadas como versão prévia até que falantes nativos as revisem, então espere uma falha ou outra. Qualquer pessoa pode adicionar um idioma: o guia para colaboradores explica como, e não é preciso código em Rust.',
    },
    {
      q: 'O NexQ consegue ouvir só um aplicativo?',
      a: 'No Windows 11 (build 20348 ou posterior), sim. Em Configurações, Áudio e dispositivos, o cartão “Outros” tem uma linha “Ouvir” com as opções “Som do PC”, “Um app” ou “Microfone”. Com “Um app”, você escolhe o aplicativo de chamada que o NexQ encontra sozinho ou qualquer aplicativo da lista, e assim músicas e sons de notificação ficam fora da transcrição. Um navegador é capturado por inteiro, com todas as abas. O seu microfone não é afetado, e o macOS ainda não tem isso.',
    },
    {
      q: 'O NexQ está disponível no meu idioma?',
      a: 'As telas do próprio NexQ vêm em inglês, alemão, espanhol, francês, português do Brasil, chinês simplificado, japonês e russo. Tudo o que não é inglês está marcado como Versão prévia: a tradução foi feita por máquina e um falante nativo ainda não a revisou, então algumas palavras podem estar fora do lugar. Escolha um em Configurações, Geral, Idioma. A troca é imediata, não precisa reiniciar e nunca afeta uma reunião em andamento. Os textos de licença e de privacidade continuam em inglês. O idioma que você fala em uma reunião é uma configuração separada para cada lado.',
    },
    {
      q: 'O NexQ consegue ler o meu calendário?',
      a: 'Sim, a partir de um link secreto do calendário (ICS) que você cola, então você não precisa fazer login em nada. Quando você inicia uma reunião perto de um evento, a reunião assume o título do evento e lembra quem foi convidado. A tela inicial mostra a sua próxima reunião com um botão Participar para links do Zoom, do Teams, do Google Meet, do Webex, do GoTo, do Whereby e do Jitsi. Você pode adicionar até 5 calendários. O NexQ só lê: não envia lembretes e não escreve nada no seu calendário. O link fica fora dos seus arquivos de configuração e dos logs, e a única coisa enviada é o pedido do arquivo do calendário, para o endereço que você colou.',
    },
    {
      q: 'Posso devolver o Ctrl+M ou o Ctrl+B a outro aplicativo?',
      a: 'Sim. O NexQ usa Ctrl+M (Cmd+M no Mac) para iniciar ou encerrar uma reunião, Ctrl+B para alternar entre a sobreposição e o painel, e Ctrl+, para as Configurações, em qualquer aplicativo. Essas teclas não podem ser alteradas, mas cada uma tem uma opção para desativá-la, e assim os outros aplicativos recuperam a tecla.',
    },
    {
      q: 'Posso fazer perguntas sobre todas as minhas reuniões?',
      a: 'Sim, dentro de um espaço de trabalho. O chat do espaço de trabalho pesquisa as reuniões, os documentos e as pastas desse espaço no seu computador, envia os melhores resultados ao modelo que você escolheu e cita cada fonte. Clique em uma fonte para abrir a reunião naquele momento. Ele nunca lê as reuniões de outro espaço de trabalho.',
    },
    {
      q: 'As notas ao vivo e o briefing custam alguma coisa?',
      a: 'Ambos ficam desativados até você ativá-los. Cada um roda em um modelo próprio, com um limite por reunião (120 mil tokens por padrão). Com um provedor de API, custa o que o seu provedor cobra; com um plano do Claude ou do ChatGPT, usa o seu plano; e com o Ollama ou o LM Studio, roda no seu computador.',
    },
    {
      q: 'As outras pessoas veem o NexQ quando eu compartilho a tela?',
      a: 'Com “Ocultar no compartilhamento de tela” ativado, a sobreposição continua na sua tela e fica de fora dos compartilhamentos de tela, das gravações e das capturas de tela. No Windows 10 versão 2004 ou posterior, isso funciona com as ferramentas habituais. No macOS 14 e posteriores, alguns gravadores que usam o ScreenCaptureKit ainda podem capturar o NexQ, então faça antes um compartilhamento de teste. Confira se o uso do NexQ é permitido na sua chamada.',
    },
    {
      q: 'Quais plataformas têm suporte?',
      a: 'Windows 10 e 11 (x64), com um instalador por usuário que não exige direitos de administrador. O macOS 12.3 ou posterior em Apple Silicon e o Linux (x86_64) estão disponíveis como betas. Os Macs com Intel ainda não têm suporte. Contribuições são bem-vindas. O NexQ consegue perceber uma chamada e se oferecer para iniciar no Windows, no macOS 14 ou posterior e no Linux.',
    },
    {
      q: 'Preciso de uma chave de API?',
      a: 'Não. O Web Speech e os mecanismos no dispositivo não precisam de chave, e o Ollama ou o LM Studio podem escrever as respostas localmente. Se você já paga pelo Claude ou pelo ChatGPT, o NexQ pode usar esse plano pela ferramenta de linha de comando do próprio provedor (Claude Code ou Codex), também sem chave de API.',
    },
    {
      q: 'Posso usar o meu plano do ChatGPT?',
      a: 'Sim, em beta. Instale o Codex, faça login uma vez em Configurações e escolha os modelos Rápido e Profundo ali. O NexQ lê a lista atual de modelos toda vez que inicia. No Mac, o NexQ procura o Codex no seu PATH e nas pastas de instalação usuais, então o encontra mesmo quando você abre o NexQ pelo Finder ou pelo Dock. Ele roda sem comandos, sem gravação de arquivos e sem busca na web, e só alcança as pastas de notas e as ferramentas que você adicionar, então as mesmas Fontes pessoais funcionam com os seus planos do Claude e do ChatGPT. Para o Gemini, adicione uma chave de API do Google AI Studio. Capturas de tela e imagens coladas ainda precisam do Claude.',
    },
    {
      q: 'Como funciona a opção da assinatura do Claude?',
      a: 'O NexQ inicia a ferramenta oficial de linha de comando claude no seu PC, com as ferramentas dela desativadas, em uma pasta privada vazia. Você faz login na própria ferramenta do Claude, então o NexQ nunca vê as suas credenciais. A única coisa que ela alcança são as pastas de notas e as ferramentas que você adiciona em Fontes pessoais, e você escolhe a cada resposta se quer usá-las. O que ela lê nas suas notas e ferramentas vai para a Anthropic, como a transcrição. O uso conta no seu plano. O NexQ mostra os números que o Claude informa como uma estimativa e passa para um provedor reserva que você escolher se o Claude estiver indisponível.',
    },
    {
      q: 'Por que o Windows mostra um aviso do SmartScreen?',
      a: 'O NexQ ainda não tem assinatura de código, o que é comum em aplicativos de código aberto. Clique em “Mais informações” e depois em “Executar assim mesmo”. Você também pode compilá-lo a partir do código-fonte, já que todo o código está no GitHub. As atualizações são assinadas com uma chave Ed25519 e verificadas antes de serem instaladas.',
    },
    {
      q: 'Por que o meu Mac diz que o NexQ não pode ser aberto?',
      a: 'A versão beta do macOS não é notarizada, então o Gatekeeper bloqueia a primeira abertura. Depois de arrastar o NexQ para Aplicativos, execute xattr -cr /Applications/NexQ.app uma vez e então abra o aplicativo.',
    },
    {
      q: 'Como instalo a versão beta para Linux?',
      a: 'Você precisa do Ubuntu 24.04 ou posterior, do Debian 13 ou posterior, do Fedora 40 ou posterior, ou de outro sistema com glibc 2.39 ou mais nova. Na página de versões, escolha o AppImage, o .deb ou o .rpm. Para o AppImage, rode chmod +x nele e inicie-o. Só o AppImage se atualiza sozinho; um .deb ou .rpm é atualizado quando você instala o pacote mais novo. O NexQ precisa do PipeWire para o outro lado da chamada e de um chaveiro, como o GNOME Keyring ou o KWallet, para as suas chaves de API. Para ler o texto da tela é preciso o Tesseract, que o .deb e o .rpm recomendam. No GNOME, uma chamada em uma aba do navegador é percebida no Firefox, e em outros navegadores só quando eles rodam no XWayland. A escuta de um único app ainda não existe no Linux. A opção “Ocultar no compartilhamento de tela” funciona no KDE Plasma 6.6 ou posterior (Wayland); em outras áreas de trabalho, compartilhe uma única janela.',
    },
    {
      q: 'O que acontece com as minhas reuniões quando eu atualizo para a 3.0?',
      a: 'O NexQ atualiza o banco de dados na primeira vez que inicia e guarda uma cópia do antigo por 14 dias. As suas reuniões, documentos, pastas e ferramentas vão todos para o Geral, e nada é excluído. Se a atualização não puder terminar, nada é alterado, o NexQ continua funcionando com tudo no Geral e tenta de novo na próxima vez que iniciar.',
    },
    {
      q: 'Como funcionam as atualizações?',
      a: 'O NexQ verifica as versões no GitHub em segundo plano e baixa as novas sem alarde. Quando uma está pronta, uma pílula mostra as novidades com um botão Instalar, ou ela é instalada na próxima vez que você sair. Nunca é instalada durante uma reunião. Você pode desativar as atualizações automáticas ou pular uma versão em Configurações, Sobre.',
    },
  ],
};

// ─── finalCta ───
const finalCta = {
  title: 'Entre na sua próxima chamada preparado.',
  lede: 'Gratuito, de código aberto, e nenhum bot entra na sua chamada. Windows, Mac e Linux.',
  download: 'Baixar o NexQ',
  /** After the version: v3.9.0 · MIT license. */
  license: 'licença MIT',
};

// ─── hero ───
const hero = {
  /** `<br>` splits the headline in two lines. */
  title: 'Ouve os dois lados.<br>Responde com as suas notas.',
  sub: 'Um assistente de reuniões de código aberto para o seu computador. Ele transcreve os dois lados de uma chamada ao vivo, e uma tecla responde à pergunta que acabou de ser feita. Cada cliente, turma ou projeto ganha um espaço de trabalho para as suas reuniões, arquivos e notas. Nenhum bot entra. Use modelos locais, qualquer API, ou o seu plano do Claude ou do ChatGPT.',
  downloadWin: 'Baixar para Windows',
  downloadMac: 'Baixar para Mac',
  downloadLinux: 'Baixar para Linux',
  watchDemo: 'Ver a demonstração',
  /** The link goes to the releases page. */
  platforms: 'Windows 10 e 11, macOS em Apple Silicon (beta), Linux x86_64 (beta). <a:releases>Outras versões</a>',
  proof: {
    ariaLabel: 'Em resumo',
    /** {n} is the number of speech engines, counted from the engine list. */
    engines: '<b>{n}</b> mecanismos de fala',
    /** {n} is the number of AI providers. */
    providers: '<b>{n}</b> provedores de IA',
    bots: '<b>0</b> bots na sua chamada',
    license: 'licença <b>MIT</b>',
  },
  /** The bar under the pinned overlay. {version} is the release the waveform stands for. */
  waveLabel: 'Áudio da chamada de exemplo, a forma de onda da versão v{version}. O laranja são os outros e o verde é você.',
  sampleConversation: 'Conversa de exemplo',
  pause: 'Pausar o exemplo',
  assist: 'Ajudar',
  /** What the page tells you (and screen readers) as the demo moves. {question} and {text} come from the sample. */
  live: {
    wait: 'Ouvindo a chamada',
    hold: 'Pergunta detectada. Clique em Ajudar ou pressione Espaço.',
    holdTouch: 'Pergunta detectada. Toque em Ajudar.',
    run: 'Respondendo',
    done: 'Experimente outra ação, ou as teclas 1 a 5 na sobreposição.',
    doneTouch: 'Experimente outra ação na sobreposição.',
    questionDetected: 'Pergunta detectada: {question}',
    answerSpoken: 'Resposta de {label}: {text}',
  },
};

// ─── call ───
const call = {
  title: 'Acompanhe uma chamada.',
  lede: 'Siga uma chamada de exemplo e veja o que o NexQ faz em cada momento dela.',
  a: {
    hint: 'Cada lado tem o seu idioma',
    title: 'Cada lado no seu idioma.',
    lede: 'Cada lado é transcrito separadamente, então você pode falar português enquanto o outro lado fala espanhol, e trocar qualquer um dos idiomas pela sobreposição.',
    fact1: 'A tradução ao vivo aparece sob cada linha, pelo DeepL, pelo Google, pela Microsoft, pela sua própria IA ou pelo OPUS-MT offline.',
    /** {engines} is a list of speech engines that detect the language: "A, B, C and D". */
    fact2: 'Alguns mecanismos de fala detectam o idioma por você, como {engines}.',
    also: '<b>Também:</b> o cancelamento de eco mantém o outro lado fora do seu microfone, você pode renomear falantes, e as telas do próprio NexQ vêm em oito idiomas.',
  },
  b: {
    hint: 'Uma pergunta vira um cartão',
    title: 'A pergunta, detectada.',
    lede: 'Uma pergunta do outro lado vira um cartão, e um clique nele traz uma resposta.',
    fact1: 'Uma pergunta sem ponto de interrogação é detectada em inglês, alemão, espanhol, francês, português do Brasil e russo, conforme o idioma de cada lado. Em chinês e japonês também.',
    fact2: 'A Resposta automática vem desativada e precisa da Detecção de perguntas.',
    fact3: 'Ativada, o NexQ responde depois de 1,5 segundo de silêncio, ou assim que a Cartesia ou o Deepgram Flux percebem que a pessoa terminou de falar.',
  },
  c: {
    hint: 'Uma tecla para cada ação',
    title: 'Uma tecla.',
    /** {assist} is the Assist key, {first} and {last} the first and last number key, {actions} the actions they pick ("A, B, C or D"). */
    lede: '<kbd>{assist}</kbd> responde, e as teclas <kbd>{first}</kbd> a <kbd>{last}</kbd> escolhem {actions} enquanto a sobreposição está em foco.',
    /** {keys} is where the key combination goes. */
    fact1: '{keys} pergunta de qualquer aplicativo, sem trocar de janela.',
    fact2: 'O seletor de escopo define o que a resposta olha: os últimos minutos, desde a sua última resposta, ou a chamada inteira.',
    fact3: '{keys} deixa você arrastar o mouse sobre a parte da tela que quiser e a coloca em Perguntar, e você também pode colar imagens em Perguntar. Os dois precisam da sua assinatura do Claude. “Ler o texto da tela” faz o mesmo só com o texto e funciona com qualquer IA.',
  },
  d: {
    hint: 'Conhecimento e Ferramentas, na resposta',
    title: 'O que ele sabe.',
    lede: 'Uma resposta pode usar os documentos, as notas e as pastas do espaço de trabalho da reunião, e no seu plano do Claude ou do ChatGPT ela também pode chamar as suas ferramentas.',
    /** {version} is the release that brought workspaces. */
    badge: 'Novo na {version} · Limitado a um espaço de trabalho',
    fact1: 'Os documentos que você carrega são indexados localmente com busca vetorial e por palavras-chave, e funcionam com qualquer IA. O Gemini também pode guardá-los em cache.',
    fact2: 'Uma pasta de notas, como um cofre do Obsidian, é somente leitura e mantida em dia pelo NexQ. Ferramentas são conectores para os seus aplicativos (servidores MCP), como um calendário, e as ferramentas que parecem alterar algo (adicionar, enviar, editar, excluir) vêm desativadas.',
    fact3: 'Os botões Conhecimento e Ferramentas decidem o que uma resposta que você pede pode usar. O Conhecimento começa ativado e as Ferramentas começam desativadas. Uma consulta pode somar alguns segundos, e as respostas automáticas nunca as usam.',
  },
  e: {
    hint: 'Oculta do compartilhamento, ainda na sua tela',
    title: 'Fora do compartilhamento.',
    lede: 'Ative “Ocultar no compartilhamento de tela” e a sobreposição continua na sua tela, mas fica de fora do que você compartilha, grava ou captura.',
    /** The switch's label: the app's own setting name. */
    toggle: 'Ocultar no compartilhamento de tela',
    statusOn: 'Ativado. A sobreposição continua na sua tela e fica de fora do que os outros veem.',
    statusOff: 'Desativado. A sobreposição está no compartilhamento, então os outros também a veem.',
    noJs: 'Com “Ocultar no compartilhamento de tela” ativado, a sobreposição aparece na primeira tela e não na segunda.',
    fact1: '{keys} liga e desliga. O NexQ também sai da barra de tarefas no Windows (o Alt+Tab ainda o encontra) e do Dock e do Cmd+Tab no macOS.',
    fact2: 'No Windows 10 versão 2004 ou posterior, funciona com as ferramentas habituais de compartilhamento de tela. No macOS 14 e posteriores, alguns gravadores baseados no ScreenCaptureKit ainda podem capturá-lo, então faça antes um compartilhamento de teste.',
    fact3: 'Isso mantém a sua tela privada, então confira se o uso do NexQ é permitido na sua chamada.',
  },
};

// ─── overlay ───
const overlay = {
  // ── The sample conversation ──
  /** The overlay's title (the meeting's name). Also the title of the past meeting in "After the call". */
  title: 'Entrevista de design com a Dana',
  convo: {
    /** The opening (00:00 to 00:38). The last line is the question the overlay catches. */
    hero1: 'Obrigada por vir. Eu sou a Dana, lidero a contratação da equipe de design.',
    hero2: 'Prazer em conhecer você, Dana. Estou feliz de estar aqui.',
    heroQuestion: 'Qual foi a decisão mais difícil do seu último projeto?',
    /** Beat a (02:10): the other side speaks Spanish (keep these two lines Spanish, they are the sample's foreign language), you speak your language. tr1/tr2 are the live translations shown under them, in your language. */
    a1: 'Perfecto. ¿Sigo en español? Me siento más cómoda.',
    a1Tr: 'Perfeito. Posso continuar em espanhol? Me sinto mais à vontade.',
    a2: 'Claro. Eu continuo do meu lado em português.',
    a3: 'Cuéntame cómo trabajas con ingeniería.',
    a3Tr: 'Conte-me como você trabalha com a engenharia.',
    /** Beat b and c (04:40, 05:35). */
    b1: 'Ótimo. O desempenho importa muito no nosso produto.',
    b2: 'Eu também trato a velocidade como um problema de design.',
    bQuestion: 'Como você faria um painel lento, com cinquenta gráficos, parecer rápido?',
    cReply: 'Mostrando primeiro algo útil. Carregue o resumo na hora e depois traga os gráficos aos poucos, conforme chegam.',
    /** Beat d and e (08:10, 09:05). */
    d1: 'Nós adoramos o portfólio.',
    d2: 'Obrigado, gostei de conversar sobre ele.',
    dQuestion: 'Você consegue fazer uma segunda rodada com o nosso CTO na semana que vem?',
    eReply: 'Sim. Terça depois das 14h ou quinta de manhã, os dois dias servem.',
  },
  /** Answers. `**bold**` becomes a bold word. */
  answers: {
    Assist: 'Escolha uma decisão e diga por quê. **Entregamos o sistema de design antes da repaginação.** Custou duas semanas, e depois cada tela levou dias, não semanas. Feche com o que você mudaria.',
    WhatToSay: 'Diga em duas frases. **“Entregamos primeiro o sistema de design. Isso nos atrasou duas semanas e nos poupou meses.”**',
    Shorten: '**Duas semanas mais devagar, meses mais rápido.** Construímos primeiro o sistema.',
    FollowUp: 'Pergunte à Dana: **“Como a equipe pesa hoje a velocidade contra a consistência?”**',
    Recap: '**Até agora:** a Dana lidera a contratação do design. Você se apresentou. Ela pediu a sua decisão mais difícil.',
    /** Beat c: a finished answer, mode Short. */
    shortDone: '**Mostre primeiro algo útil.** Carregue o resumo na hora e depois traga os gráficos aos poucos, conforme chegam.',
    /** Beat d: an answer that used notes and a tool. */
    notesDone: '**Sim.** Terça depois das 14h ou quinta de manhã, os dois dias servem. As notas da Dana dizem que você queria perguntar sobre o roteiro da equipe, então deixe isso para a segunda rodada.',
  },
  /** What the answer did with the sources (src-tauri/src/sources/activity.rs L85-111). */
  activity: {
    searching: "Pesquisando 'Dana' nas notas",
    reading: 'Lendo Dana.md',
    calendar: 'Calendário: free_slots',
  },
  /** The source chips under that answer. */
  chips: { notes: 'Dana.md', tool: 'Calendário: free_slots' },

  // ── The app's words (match the app catalog) ──
  /** The action buttons: `label` is what the button shows, `name` the full action for screen readers. */
  modes: {
    Assist: { name: 'Ajudar', label: 'Ajudar' },
    WhatToSay: { name: 'Dizer', label: 'Dizer' },
    Shorten: { name: 'Encurtar', label: 'Encurtar' },
    FollowUp: { name: 'Acompanhamento', label: 'Acompanhamento' },
    Recap: { name: 'Recapitulação', label: 'Recapitulação' },
    AskQuestion: { name: 'Perguntar', label: 'Perguntar' },
  },
  ui: {
    badge: 'ONLINE',
    /** The scenario chip (src/lib/scenarios.ts). */
    scenario: 'Entrevista',
    rec: 'REC',
    translate: 'Traduzir',
    end: 'Encerrar',
    transcript: 'Transcrição',
    you: 'Você',
    them: 'Outros',
    /** Read aloud before a line's live translation. */
    translation: 'Tradução:',
    assist: 'Ajudar',
    /** Read aloud after "Assist" on the question card. */
    assistThisQuestion: 'com esta pergunta',
    answered: 'Respondida',
    knowledge: 'Conhecimento',
    tools: 'Ferramentas',
    idleQuestion: 'Ouvindo perguntas do outro lado',
    /** The Ask box (AskImages.tsx: the Claude subscription can take a pasted screenshot). */
    askPlaceholder: 'Pergunte ou cole uma captura de tela',
    askLabel: 'Fazer uma pergunta (exemplo, não envia)',
    /** The empty answer panel: "Press [Space] for AI assistance". On a touch screen it becomes a tap hint. */
    emptyPre: 'Pressione',
    emptyKey: 'Espaço',
    emptyPost: 'para obter ajuda da IA',
    emptyTap: 'Toque em Ajudar para obter ajuda da IA',
    /** The transcript scope chip, and the picker's rows. */
    scopeDefault: 'Padrão da ação',
    scopeChosen: 'Últimos 5 min',
    scopeHeading: 'Focar as próximas respostas em',
    scopeOptions: {
      actionDefault: { label: 'Padrão da ação', note: 'O Claude decide com base na reunião inteira' },
      sinceAnswer: { label: 'Desde a última resposta', note: 'Conversa nova desde qualquer resposta' },
      last5: { label: 'Últimos 5 min' },
      whole: { label: 'Reunião inteira', note: 'Tudo o que foi dito até agora' },
    },
    /** The language chip while the speech engine restarts (SideLanguagePicker.tsx). */
    restarting: 'Reiniciando…',
  },
  /** Language chips in the footer bar: the language codes of the sample call (you, and the other side in beat a). */
  langs: { you: 'PT', them: 'ES' },
  /** The footer bar: the AI service and the speech engine of each side. */
  services: { you: 'VOCÊ', them: 'OUTROS' },
  /** The line under the progress row: model and provider, then what was sent. */
  sent: { fast: 'Haiku · Claude', deep: 'Sonnet · Claude', lines: '3 linhas novas da transcrição enviadas' },
  /** The answer's progress text. */
  phases: {
    sending: 'Enviando…',
    waiting: 'Aguardando as primeiras palavras…',
    thinking: 'Pensando…',
    writing: 'Escrevendo…',
  },
  /** "1.4 s": the app's duration format. {n} is the number of seconds. */
  seconds: '{n} s',
  /** "1.4 s · first words 0.7 s" (AIResponsePanel.tsx). */
  timing: '{total} · primeiras palavras em {first}',

  // ── Accessible names ──
  aria: {
    group: 'Conversa de exemplo, uma sobreposição do NexQ recriada',
    transcript: 'Transcrição',
    questions: 'Perguntas detectadas',
    answer: 'Resposta da IA',
    sourcesNext: 'Fontes pessoais para a sua próxima resposta',
    sourcesThis: 'Fontes pessoais para esta resposta',
    services: 'Serviços',
    /** Read as the overlay's description while the first moment is on. */
    keys: 'Espaço responde, as teclas 1 a 5 escolhem as outras ações.',
    stillQuestion: 'Uma pergunta detectada',
    stillActions: 'Ações e escopo da transcrição',
    stillAnswer: 'Uma resposta que usou notas e uma ferramenta',
    activity: 'O que a resposta fez com as suas fontes',
    sourcesUsed: 'Fontes usadas',
    /** A mode button when its label and name are the same: "Assist, key Space". */
    modeKey: '{name}, tecla {key}',
    /** ... and when they differ: "Say, What to say, key 1". */
    modeKeyLong: '{label}, {name}, tecla {key}',
  },

  // ── The "Hide from screen share" demo ──
  slide: {
    title: 'Estudo de caso de um sistema de design',
    item1: '140 telas auditadas',
    item2: 'Tokens antes das páginas',
    item3: 'Entregue em seis semanas',
  },
  panes: { yours: 'A sua tela', theirs: 'O que os outros veem' },
};

// ─── after ───
const after = {
  /** {duration} is the length of the meeting ("47:12"). */
  eyebrow: 'depois de {duration}',
  title: 'Tudo continua lá depois.',
  lede1: 'A entrevista com a Dana termina em {duration}, e o trabalho não acabou. O NexQ guarda a gravação, com uma transcrição que a acompanha, e as notas que você escreveria à mão.',
  /** Two links: workspace chat and memory (the guides). */
  lede2: 'Desde a 3.0 a reunião também tem uma aba Notas para as notas ao vivo que você fez, e o seu espaço de trabalho se lembra dela. Pergunte sobre todas as reuniões do espaço de trabalho com o <a:chat>chat do espaço de trabalho</a>, e guarde uma <a:memory>memória</a> que leva de volta ao momento de onde veio.',
  lede3: 'O NexQ também dá nome à reunião a partir do que foi dito, e você pode renomeá-la. Um título que você digitou nunca é alterado. Quando a reunião termina, ele pode salvar uma cópia em uma pasta que você escolher, em Markdown, SRT, WebVTT ou JSON.',
  lede4: 'Uma gravação do seu celular ou de outro aplicativo também pode virar uma reunião: solte o arquivo no NexQ e ele ganha transcrição, resumo e busca. Transcreva uma reunião de novo com outro mecanismo e todas as versões são guardadas, para você comparar duas palavra por palavra. Edite uma linha e o original fica ao lado dela, com uma marca na linha e um botão para colocá-lo de volta. A visão Estatísticas soma as suas horas, quem falou, a velocidade de fala de cada lado e quantas tarefas foram concluídas, tudo contado no seu computador.',
  lede5: 'Com um modelo de IA configurado, o NexQ começa a escrever o resumo de uma reunião 30 segundos depois que ela termina, o que deixa tempo para manter essa reunião fora da IA antes. Reuniões muito curtas, e reuniões mantidas fora da IA, não recebem resumo, e você pode desativar o resumo automático. Com “Distinguir falantes” ativado, cada voz do outro lado aparece como um falante próprio na aba Falantes.',
  lede6: 'Uma reunião que você já tem também pode ganhar os seus falantes. Com “Reconhecer pessoas que nomeei” ativado, clique em “Reconhecer pessoas” na aba Falantes dela: o NexQ ouve a gravação salva no seu computador, distingue as vozes e salva o resultado como uma nova versão, então a primeira transcrição continua lá, e depois mostra quem ele acha que é quem e não salva nada até você clicar em “Salvar nomes”. Os falantes também começam sozinhos depois de uma importação quando “Distinguir falantes” está ativado, o modelo de voz está baixado e a transcrição não tem falantes. O NexQ também pode nomear um falante que já ouviu antes, ou sugerir um nome, como “John?”, para você confirmar. As sugestões de memória podem começar pelo menu de clique com o botão direito da lista de reuniões, e quando uma execução automática não acrescenta nada, a seção Memória diz por quê.',

  /** The window. */
  windowLabel: 'Exemplo de reunião passada, Entrevista de design com a Dana, 47 minutos e 12 segundos. A mesma entrevista inventada da demonstração acima.',
  /** "2h ago" as the app writes it, then {duration} (the length) and {n} (the number of transcript segments). */
  meta: 'há 2 h · {duration} · {n} segmentos',
  tabsLabel: 'Visões da reunião',
  tabs: {
    transcript: 'Transcrição',
    summary: 'Resumo',
    ask: 'Perguntar',
    ai: 'Log de IA',
    actions: 'Tarefas',
    bookmarks: 'Marcadores',
  },
  transcriptLabel: 'Linhas da transcrição. As setas para cima e para baixo passam de uma a outra.',
  /** The accessible name of a transcript line: "8:30 Dana: text". */
  lineLabel: '{time} {who}: {text}',
  who: { you: 'Você', dana: 'Dana' },
  /** Transcript lines that are not on screen in the demo above (the first is You at 0:49, then the end of the call). */
  lines: {
    design: 'Entregamos o sistema de design antes da repaginação. Custou duas semanas de início, e cada tela depois disso levou dias.',
    wrapUp: 'Era isso da minha parte. Alguma pergunta antes de encerrarmos?',
    roadmap: 'Sim, sobre o roteiro da equipe. Podemos falar disso na segunda rodada?',
    invite: 'Claro. Eu envio amanhã o convite para a rodada com o CTO.',
  },
  topics: {
    intro: 'Introdução e decisões difíceis',
    engineering: 'Trabalhando com a engenharia',
    dashboard: 'Velocidade do painel',
    secondRound: 'Segunda rodada',
  },
  bookmarks: {
    tradeoff: 'Decisão mais difícil: o sistema de design primeiro',
    dashboard: 'Um painel lento com cinquenta gráficos',
    secondRound: 'Segunda rodada com o CTO na semana que vem',
  },
  actions: {
    offer: 'Oferecer à Dana terça depois das 14h ou quinta de manhã',
    roadmap: 'Perguntar sobre o roteiro da equipe na segunda rodada',
    invite: 'Enviar o convite para a rodada com o CTO',
    /** Read aloud after a ticked action. */
    done: '(concluída)',
    /** The button that jumps to a moment: "Jump to 8:13". */
    jump: 'Ir para {time}',
  },
  summary: {
    p1: 'Entrevista de design com a Dana, que lidera a contratação da equipe de design. Você falou da decisão mais difícil do seu último projeto, de como trabalha com a engenharia e de como fazer um painel lento parecer rápido. A Dana pediu uma segunda rodada com o CTO na semana que vem.',
    keyPoints: 'Pontos principais',
    k1: 'Decisão mais difícil: o sistema de design veio antes da repaginação. Duas semanas mais devagar, depois dias por tela.',
    k2: 'Você trabalha junto com os engenheiros desde o primeiro dia.',
    k3: 'Um painel lento: mostrar primeiro algo útil e depois trazer os gráficos aos poucos.',
    k4: 'Segunda rodada com o CTO na semana que vem: terça depois das 14h ou quinta de manhã.',
    k5: 'As suas perguntas sobre o roteiro esperam por essa rodada.',
  },
  ask: {
    question: 'O que a Dana disse sobre a segunda rodada?',
    answer: 'Ela perguntou se você consegue fazer uma segunda rodada com o CTO na semana que vem.',
    a1: 'Você ofereceu terça depois das 14h ou quinta de manhã.',
    a2: 'Ela vai enviar amanhã o convite para a rodada com o CTO.',
    a3: 'Você pediu para tratar do roteiro da equipe nessa rodada.',
    placeholder: 'Pergunte sobre esta reunião…',
  },
  log: {
    summaryLabel: 'Resumo',
    summaryTitle: 'Resumo da reunião',
    actionsLabel: 'Ações',
    actionsTitle: 'Tarefas',
    askGroup: 'Perguntar sobre esta reunião',
    askLabel: 'Perguntar à reunião',
    askTitle: 'O que a Dana disse sobre a segunda rodada?',
  },
  /** The player bar. */
  play: 'Reproduzir',
  pause: 'Pausar',
  position: 'Posição da reprodução',
  /** The slider's value: "8:30 of 47:12". */
  positionValue: '{now} de {total}',
  caption: 'A mesma entrevista inventada da demonstração acima. Aqui não há som: o cursor corre rápido para você ver a transcrição acompanhá-lo. As linhas verdes marcam mudanças de assunto e os pontos âmbar marcam os marcadores.',
  /** The list beside the window: each item opens the tab it is about. */
  features: {
    transcript: { title: 'Uma gravação que acompanha a transcrição', text: 'Clique em uma linha para ir àquele momento. Arraste a forma de onda e a transcrição rola junto com você. As gravações novas mantêm Você e Outros em faixas separadas e tocam como uma mistura só.' },
    summary: { title: 'Resumo', text: 'Escrito para você logo depois que a reunião termina, assim que um provedor de IA está configurado. Você também pode gerar um por conta própria.' },
    actions: { title: 'Tarefas', text: 'Extraídas da conversa, com quem é responsável por cada uma. Marque como concluídas.' },
    bookmarks: { title: 'Marcadores e seções por assunto', text: 'Marque um momento você mesmo ou deixe a IA sugerir. As linhas verdes na forma de onda mostram onde o assunto mudou.' },
    ask: { title: 'Pergunte a uma reunião passada', text: 'Converse com a reunião. As perguntas e as respostas ficam salvas com ela.' },
    ai: { title: 'Log de chamadas de IA', text: 'Cada prompt e a resposta que ele recebeu, com tempo, tokens e o modelo por trás. Resumos e tarefas também ficam registrados, não só as respostas que você pediu.' },
  },
};

// ─── hotkeys ───
const hotkeys = {
  /** Between the two keys of a pair: "Ctrl or ⌘" (Windows or Mac). */
  or: 'ou',
  meeting: { action: 'Iniciar ou encerrar uma reunião' },
  overlay: { action: 'Alternar entre sobreposição e painel' },
  assistAny: { action: 'Ajuda de qualquer aplicativo', note: 'Responde sem você trocar para o NexQ.' },
  hide: { action: 'Ocultar no compartilhamento de tela' },
  capture: { action: 'Capturar a tela para Perguntar', note: 'Só com a assinatura do Claude.' },
  assist: { action: 'Ajudar' },
  whatToSay: { action: 'Dizer' },
  shorten: { action: 'Encurtar' },
  followUp: { action: 'Acompanhamento' },
  recap: { action: 'Recapitulação' },
  ask: { action: 'Perguntar' },
};

// ─── workspaces ───
const workspaces = {
  eyebrow: 'antes das 00:00',
  title: 'Um espaço de trabalho para cada cliente.',
  lede: 'Mantenha juntas as reuniões, os arquivos e as notas de um cliente, de uma turma ou de um projeto, e separadas de todo o resto. O NexQ agora abre nos seus espaços de trabalho, e uma chamada começa naquele que você escolher, ou no seu padrão.',
  frame: {
    alt: 'Um espaço de trabalho do NexQ chamado Renovação da Acme. À esquerda, a lista de espaços de trabalho e as suas 22 reuniões. No meio, um chat com uma resposta e fontes. À direita, a Biblioteca, as instruções, os pontos de discussão e a memória.',
    caption: 'Um espaço de trabalho no NexQ 3.0, com dados de demonstração inventados.',
  },
  lead: {
    facts: [
      'Cada espaço de trabalho tem as suas próprias <strong>reuniões, chats, Biblioteca, instruções, pontos de discussão, memória e vocabulário</strong>. Cada espaço de trabalho ganha a sua própria marca de forma de onda, e cada reunião é uma barra: quanto mais alta, mais longa.',
      'Uma reunião ou um chat lê só o próprio espaço de trabalho. Ele também lê o Geral, ou outro espaço de trabalho, apenas quando você escolhe. <strong>Manter separado</strong> isola um espaço de trabalho nos dois sentidos.',
      'Atualizando da versão 2.x? As suas reuniões e arquivos vão para o Geral, e o NexQ guarda uma cópia do seu banco de dados antigo por 14 dias.',
    ],
    link: 'Como funcionam os espaços de trabalho',
  },
  chat: {
    title: 'Pergunte ao espaço de trabalho inteiro.',
    intro: 'Pergunte sobre as reuniões, os documentos e as pastas de um espaço de trabalho. Toda resposta cita as suas fontes, e um clique abre a reunião no momento de onde ela veio.',
    facts: [
      'A visão de contexto mostra o que a próxima resposta vai ver, mesmo antes de você perguntar, e o que ela só pesquisou.',
      'Um modelo que pode chamar ferramentas procura mais fundo por conta própria, com ferramentas somente leitura, e cada passo que ele dá é mostrado. Um plano do Claude ou do ChatGPT lê as suas reuniões e pastas sozinho. Os outros modelos recebem antes palavras de busca extras.',
      'Enxuta, Equilibrada e Profunda definem quanto material entra. O espaço acompanha a janela do modelo e nunca ocupa mais de 60 por cento dela.',
      'Uma ferramenta que poderia alterar algo pergunta antes: <strong>Permitir uma vez</strong> ou <strong>Negar</strong>. Não existe “sempre permitir”.',
    ],
    link: 'O chat do espaço de trabalho e a visão de contexto',
    alt: 'O chat do espaço de trabalho com a visão de contexto aberta: uma barra para cada item que a próxima resposta vai ver, agrupados como instruções e memória, reuniões, documentos, pastas e conversa.',
  },
  talking: {
    title: 'Notas que acompanham a sua voz.',
    intro: 'Escreva os pontos de discussão uma vez e leia-os na janela da reunião. Escolha <strong>Manual</strong>, <strong>Automático</strong> ou <strong>Minha voz</strong>, que rola até onde você está enquanto fala.',
    facts: [
      'Ela escuta só o seu lado, no seu PC, e não faz nenhuma solicitação de IA para isso.',
      'As linhas que você já disse são marcadas. <strong>Ir para</strong> oferece o ponto em que você parece estar, e você clica nele.',
      'Ela só é tão boa quanto a transcrição do seu mecanismo de fala. Compara palavras, não sentido, então deixe o Manual a um clique de distância.',
    ],
    link: 'Pontos de discussão e Minha voz',
    alt: 'A janela da reunião no layout Apresentador. Os pontos de discussão no modo Minha voz são marcados à medida que são ditos, ao lado do assistente com os botões Conhecimento e Ferramentas.',
  },
  notes: {
    title: 'Notas e um briefing, enquanto você fala.',
    intro: 'As <strong>notas ao vivo</strong> mantêm uma página organizada de tópicos, decisões, tarefas e perguntas. O <strong>briefing</strong> mantém uma folha curta do que o espaço de trabalho já sabe sobre o assunto, com uma fonte para cada fato.',
    facts: [
      'Ambos ficam desativados até você ativá-los, e cada um roda em um modelo próprio, com um limite por reunião.',
      'O briefing entra nas suas respostas ao vivo enquanto está recente. Recapitulação e Acompanhamento também levam um breve resumo das notas.',
      'Você pode editar qualquer linha das notas. O NexQ nunca sobrescreve uma linha que você editou ou fixou.',
    ],
    link: 'Notas ao vivo e o briefing',
    altNotes: 'A janela da reunião no layout Notas: a transcrição acima do assistente, e as notas ao vivo à direita com tópicos, uma decisão, uma tarefa e uma pergunta.',
    altBrief: 'O painel Briefing: o assunto em discussão e três fatos do espaço de trabalho, cada um com uma etiqueta do documento ou da reunião de onde veio.',
  },
  memory: {
    title: 'Memória, e uma Biblioteca que a chamada pode usar.',
    intro: 'A <strong>Memória</strong> guarda pessoas, decisões, itens em aberto, fatos e preferências. O NexQ pode sugeri-los depois de uma reunião, cada um com um link para o momento de onde veio, e nada é guardado até você salvar.',
    facts: [
      'A <strong>Biblioteca</strong> guarda documentos, notas, pastas e ferramentas. Uma pasta é lida e mantida em dia sozinha.',
      'Em uma reunião, os botões <strong>Conhecimento</strong> e <strong>Ferramentas</strong> decidem o que uma resposta pode usar do espaço de trabalho. O Conhecimento começa ativado, as Ferramentas começam desativadas, e um botão desativado deixa de fora tudo do seu tipo.',
      'A busca e a indexação acontecem no seu PC. Só o que uma resposta usa vai para o modelo que você escolheu.',
    ],
    linkMemory: 'Memória',
    linkLibrary: 'A Biblioteca, o Conhecimento e as Ferramentas',
    altLibrary: 'A Biblioteca de um espaço de trabalho: um contrato fixado, uma nota, um questionário, uma pasta de notas indexada com 540 arquivos e uma ferramenta conectada.',
    altMemory: 'A seção Memória de um espaço de trabalho: uma pessoa, uma decisão, um item em aberto, um fato e uma preferência, com “Sugerir após as reuniões” ativado.',
  },
  more: 'Mais no guia do usuário: <a:layout>como organizar a janela da reunião</a> e <a:workspaces>tudo o que um espaço de trabalho pode fazer</a>.',
};

// ─── madeFor ───
const madeFor = {
  title: 'Feito para as chamadas que você tem.',
  lede: 'Escolha um cenário antes da chamada. Ele molda as respostas ao vivo da IA e o resumo escrito depois da reunião.',
  scenarios: {
    interview: 'Entrevista',
    meeting: 'Reunião de equipe',
    lecture: 'Aula',
    webinar: 'Webinar',
    custom: 'O seu próprio',
  },
  // One line per scenario: what NexQ does there.
  details: {
    interview: 'Ajuda você a responder cada pergunta, usando o currículo e as notas que você carregou, e anota os desdobramentos. O resumo lista cada pergunta com a resposta.',
    meeting: 'Acompanha decisões, tarefas e pendências, e quem disse o quê, para você sair com a lista.',
    lecture: 'Extrai conceitos-chave, definições, exemplos e as perguntas feitas, e escreve anotações de estudo para revisar depois.',
    webinar: 'Guarda os pontos principais da apresentação e as perguntas e respostas do público enquanto você assiste, e termina com as conclusões.',
    custom: 'Escreva as suas próprias instruções para as respostas ao vivo da IA e para o resumo, e escolha o cenário em qualquer reunião. Novo na 2.32.',
  },
  readGuide: 'Ler o guia',
  /** Read by screen readers after "Read the guide": "Read the guide for Interview". */
  readGuideFor: 'sobre {name}',
  detect: {
    label: 'Detecção de chamadas',
    title: 'Zoom, Teams, Meet, Webex e outros se oferecem para iniciar o NexQ',
    p1: 'Quando um aplicativo de chamada começa a usar o seu microfone, um pequeno aviso pergunta se você quer começar. <kbd>Enter</kbd> inicia, <kbd>Esc</kbd> dispensa. Para cada aplicativo, você pode em vez disso deixar o NexQ iniciar sem perguntar, ou nunca perguntar. Uma pílula “Reunião iniciada” tem um Desfazer no primeiro minuto, e quando a chamada termina a reunião termina também, após uma contagem regressiva de 30 segundos que você pode cancelar.',
    p2: 'O NexQ verifica a cada 3 segundos por padrão e nunca escuta o áudio antes de uma reunião começar: ele só lê qual aplicativo está com o microfone aberto e os títulos das janelas desse aplicativo. GoTo, RingCentral, Whereby e Jitsi também são detectados. Slack huddles, Discord, WhatsApp, Gather e Element podem ser ativados. Funciona no Windows, no macOS 14 ou posterior e no Linux, onde o que ele consegue perceber em um navegador depende do seu ambiente de desktop.',
    p3: 'Adicione um link de calendário do Google Agenda ou do Outlook, e uma reunião que você inicia perto de um evento assume o título dele. A tela inicial mostra a sua próxima reunião com um botão Participar. O NexQ só lê o calendário, e você não precisa fazer login em nada.',
    linkDetection: 'Como funciona a detecção de chamadas',
    linkCalendar: 'Adicione o seu calendário',
  },
};

// ─── compare ───
const compare = {
  title: 'As suas chamadas não deveriam ser uma assinatura.',
  lede: '{a}, {b} e {c} vêm cada um com o seu próprio mecanismo. O NexQ deixa você escolher os seus provedores de fala e de IA, e rodar tudo no seu próprio computador.',
  regionLabel: 'Comparação do {nexq} com {a}, {b} e {c}',
  caption: 'Verificado em nov. de 2026',
  featureHeader: 'Recurso',
  yes: 'Sim',
  no: 'Não',
  note: 'Os detalhes dos concorrentes vêm das páginas de cada fornecedor em 24 de novembro de 2026 e mudam com o tempo, então confira a página de cada um. “Opção totalmente local” no NexQ significa escolher um mecanismo de fala no dispositivo e um modelo local.',
  // Row labels, in table order.
  rows: {
    price: 'Preço',
    openSource: 'Código aberto',
    noBot: 'Funciona sem um bot de reunião',
    local: 'Opção totalmente local',
    providers: 'Mecanismos de fala / provedores de IA',
    localLlm: 'LLM local',
    documents: 'Os seus próprios documentos como contexto',
  },
  // Cells that are words, not Yes/No. Which cell of which row uses which is set in the component.
  cells: {
    free: 'Gratuito',
    freePlan: 'Plano gratuito, depois pago',
    freeTrial: 'Teste gratuito, depois pago',
    desktopApp: 'Aplicativo para computador',
    paidPlan: 'Plano pago',
    fixed: 'Fixo',
    aiFromList: 'IA de uma lista',
    connectors: 'Conectores',
    inChat: 'No chat',
  },
};

// ─── demo ───
const demo = {
  title: 'Veja o aplicativo de verdade em uma chamada.',
  // {version} is the app version the video was recorded on.
  lede: 'Este é o modo de demonstração do próprio NexQ na v{version}, reproduzindo uma entrevista roteirizada. A resposta foi desacelerada para você conseguir ler, e a gravação não tem som.',
  /** The play button. */
  play: 'Reproduzir o vídeo de demonstração (sem som)',
  /** The player once it is playing. */
  videoLabel: 'Modo de demonstração do NexQ, uma conversa roteirizada. Sem som.',
};

// ─── ai ───
const ai = {
  title: 'A sua IA, a sua escolha.',
  lede: 'O NexQ não escolhe um mecanismo de fala nem um modelo por você, e nunca fica entre você e o seu provedor. Você decide para onde as suas palavras vão.',
  counts: {
    stt: '{n} mecanismos de fala',
    llm: '{n} provedores de IA',
    translation: '{n} provedores de tradução',
  },

  /** The dial that switches between the three panels. */
  dialLabel: 'Para onde vão as suas palavras',
  /** Heading of one panel. {position} is that position's `labelInline`. */
  panelTitle: 'Para onde vão as suas palavras: {position}',
  /** aria-label of the data path figure. {position} is `labelInline`, {verdict} the position's verdict. */
  flowLabel: 'Caminho dos dados, {position}: {verdict}',
  /** "7 of 13" next to a list title: how many of the engines or providers belong in this position. */
  rowCount: '{n} de {total}',

  positions: {
    local: {
      label: 'Tudo neste computador',
      /** The label inside a sentence (lowercase in English). */
      labelInline: 'tudo neste computador',
      tag: 'Fica aqui',
      verdict: 'O seu áudio e as suas palavras ficam neste computador.',
      detail:
        'Baixe os modelos uma vez e tudo funciona offline. A lista de modelos mostra a licença, os idiomas e a precisão publicada de cada um, e pode medir o tempo de um modelo no seu PC.',
      speechNode: { title: 'Mecanismo de fala', sub: 'neste computador' },
      aiNode: { title: 'Modelo de IA', sub: 'neste computador' },
    },
    keys: {
      label: 'As suas chaves na nuvem',
      labelInline: 'as suas chaves na nuvem',
      tag: 'Você traz as chaves',
      verdict: 'Cada provedor recebe só o que você envia a ele e cobra você diretamente.',
      detail:
        'O áudio vai para o seu provedor de fala, o texto da transcrição para o seu provedor de IA. Misture à vontade: um mecanismo de fala no dispositivo com uma IA na nuvem mantém o seu áudio em casa. As chaves ficam no cofre do sistema.',
      speechNode: { title: 'Mecanismo de fala', sub: 'sai: o seu provedor de fala' },
      aiNode: { title: 'Provedor de IA', sub: 'sai: o seu provedor de IA' },
    },
    plan: {
      label: 'O seu plano de IA',
      labelInline: 'o seu plano de IA',
      tag: 'Nenhuma chave no NexQ',
      verdict: 'O texto vai para o seu provedor pela ferramenta dele, na sua conta.',
      detail:
        'Claude, ChatGPT ou os provedores que você usa no OpenCode. Você ainda escolhe qualquer mecanismo de fala, então mantenha-o no dispositivo se o áudio deve ficar em casa. Você faz login na ferramenta de cada provedor.',
      speechNode: { title: 'Mecanismo de fala', sub: 'a sua escolha, aqui ou na nuvem' },
      aiNode: { title: 'O seu plano', sub: 'sai: o provedor, pela própria CLI' },
    },
  },

  /** The data path figure. */
  flow: {
    microphone: 'O seu microfone',
    theirAudio: 'O áudio deles',
    audio: 'áudio',
    text: 'texto',
    answer: 'resposta',
    youTitle: 'Você',
    youSub: 'a sobreposição, neste computador',
  },

  rows: {
    speech: 'Fala',
    ai: 'IA',
    translation: 'Tradução',
  },
  /** The speech row of "Your AI plan": any engine will do. */
  anySpeech: { name: 'Qualquer mecanismo de fala', note: 'neste computador ou na nuvem' },

  /** Short notes shown next to a provider's name in the lists, keyed by the provider's exact name (the long ones are providers.notes). */
  shortNotes: {
    Parakeet: 'inclui o Orukeet',
    GigaAM: 'russo e inglês',
    'ORT Streaming': 'inclui o Nemotron e o Cohere Transcribe',
    'Whisper.cpp': 'só gravações',
    'Windows Speech': 'sem chave, mas online, Windows, só o seu microfone',
    'Web Speech': 'sem chave, mas na nuvem, só o seu microfone',
    'Whisper API': 'OpenAI ou o seu próprio servidor',
    'Azure MAI Streaming': 'versão prévia pública',
    'Custom endpoint': 'qualquer servidor compatível com a OpenAI',
    'OPUS-MT': 'modelos offline, baixados uma vez',
    'Your AI provider': 'o que você configurou',
    'Claude subscription': 'Pro ou Max, sem chave de API',
    'Codex subscription': 'plano do ChatGPT, sem chave de API',
    OpenCode: 'as suas contas do OpenCode, Windows, beta',
  },

  /** Claude subscription spotlight. Facts: docs/user-guide/claude-subscription.md (see the component header). */
  claude: {
    label: 'O seu plano do Claude, de perto',
    title: 'Já paga pelo Claude? Use esse plano.',
    intro: 'Pro ou Max, pela ferramenta oficial de linha de comando Claude Code no seu PC. Sem chave de API.',
    beta: 'Beta',
    /** The big figure, as drawn (hidden from screen readers) and as read aloud. */
    statShort: '<1 s',
    statSpoken: 'Menos de 1 segundo',
    statLabel: 'normalmente, até as primeiras palavras, com o raciocínio desativado (o padrão Rápido)',
    guideLink: 'Guia da assinatura do Claude',
    providersLink: 'Como escolher provedores',
    tableCaption: 'Padrões dos níveis Rápido e Profundo para a assinatura do Claude',
    tiers: {
      fast: 'Rápido',
      deep: 'Profundo',
      usedFor: 'Usado para',
      model: 'Modelo',
      effort: 'Esforço',
      thinking: 'Raciocínio',
      fastFor: 'Respostas ao vivo: Ajudar, Dizer, Encurtar, Acompanhamento, Perguntar',
      deepFor: 'Recapitulações, resumos, tarefas, Perguntar à reunião',
      fastEffort: 'Baixo',
      deepEffort: 'Médio',
      fastThinking: 'Desativado',
      deepThinking: 'Ativado',
    },
    /** {models} is the list of model names, as written. */
    tiersNote: 'Padrões. Cada nível aceita qualquer modelo ({models}) e um esforço maior, ao custo de respostas mais lentas.',
    spec: {
      signIn: { label: 'Login', text: 'Na ferramenta do próprio Claude. O NexQ nunca vê as suas credenciais.' },
      sessions: { label: 'Sessões', text: 'Aquecidas para cada reunião. Depois da primeira solicitação, o NexQ envia só a transcrição que é nova.' },
      thinking: { label: 'Raciocínio', text: 'Um interruptor por nível aqui. Todos os outros provedores têm o seu próprio Automático, Desativado, Baixo ou Alto.' },
      numbers: { label: 'Números', text: 'Tokens, custo e tempo reais de cada solicitação, como o Claude os informa. Uma estimativa, já que o seu plano cobre o custo.' },
      reach: { label: 'Alcance', text: 'Ferramentas desativadas, em uma pasta privada vazia. As exceções são as pastas de notas e as ferramentas que você adiciona.' },
      fallback: { label: 'Reserva', text: 'Se o Claude estiver indisponível, o NexQ responde com o provedor que você escolheu e volta quando o Claude se recupera.' },
    },
  },

  /** "Other AI apps": the MCP server that comes with NexQ (docs/user-guide/other-ai-apps.md). */
  apps: {
    label: 'Outros aplicativos de IA',
    title: 'Pergunte ao Claude Desktop sobre as suas reuniões.',
    intro:
      'O Claude Desktop, o Claude Code, o Cursor, o Codex e o OpenCode podem pesquisar as suas reuniões e ler resumos e transcrições, por meio de um pequeno servidor MCP que vem com o NexQ. “O que decidimos sobre preços na semana passada?”',
    link: 'Use o NexQ em outros aplicativos de IA',
    spec: {
      off: { label: 'Desativado', text: 'Até você ativá-lo em Configurações. Desativá-lo corta o acesso na hora.' },
      readOnly: { label: 'Somente leitura', text: 'O outro aplicativo pode listar, pesquisar e ler as suas reuniões. Ele não pode alterar, adicionar nem excluir nada.' },
      closed: { label: 'Fechado', text: 'Ele lê as suas reuniões salvas, então o NexQ não precisa estar em execução.' },
      workspaces: { label: 'Espaços de trabalho', text: 'Todos eles, ou só os que você escolher. Os outros não aparecem, nem na busca.' },
      setup: { label: 'Configuração', text: 'O NexQ se adiciona às configurações do aplicativo depois que você confirma, e antes salva uma cópia datada do arquivo.' },
      reach: { label: 'Alcance', text: 'O que o aplicativo lê passa a fazer parte da sua conversa com ele e vai para o serviço de IA do próprio aplicativo. O NexQ não envia nada por conta própria.' },
    },
  },
};

// ─── providers ───
const providers = {
  notes: {
    stt: {
    'Parakeet': 'Inclui o Orukeet, um modelo multilíngue para 25 idiomas europeus.',
    'ORT Streaming': 'Inclui o streaming Nemotron, em inglês ou em 28 idiomas, e o Cohere Transcribe 2 Nano, em 14 idiomas.',
    'Whisper.cpp': 'Transcreve só gravações, não chamadas ao vivo.',
    'GigaAM': 'Streaming em russo e inglês.',
    'Windows Speech': 'Sem chave, mas o áudio vai para o serviço online de fala da Microsoft. Só no Windows, e só o seu lado (o microfone).',
    'Web Speech': 'Sem chave, mas o áudio vai para um serviço na nuvem. Só o seu lado (o microfone).',
    'Whisper API': 'A OpenAI, ou o seu próprio servidor compatível com a OpenAI (por exemplo o faster-whisper na sua máquina).',
    'Azure MAI Streaming': 'Transcrição ao vivo com o Microsoft MAI-Transcribe-2-Streaming (versão prévia pública).',
    },
    llm: {
    'Custom endpoint': 'Qualquer servidor compatível com a OpenAI.',
    'Claude subscription': 'O seu plano Claude Pro ou Max, sem chave de API.',
    'Codex subscription': 'Modelos da OpenAI pelo seu plano do ChatGPT, sem chave de API.',
    'OpenCode': 'Beta, só no Windows. Usa as contas ou chaves de provedores que você já deu ao OpenCode, com os modelos que você escolher. Ele não guarda nada da sua reunião.',
    },
    translation: {
    'Your AI provider': 'Usa o provedor de IA que você já configurou.',
    'OPUS-MT': 'Modelos offline que você baixa uma vez.',
    },
  },
};

// ─── privacy ───
const privacy = {
  title: 'Você escolhe o que sai do seu computador.',
  lede: 'As suas chamadas são suas, e o código é aberto, então você pode conferir em vez de acreditar na nossa palavra.',
  note: 'Avise as outras pessoas da chamada de que você está transcrevendo. Muitos lugares exigem isso.',
  rows: {
    capture: {
      k: 'captura',
      h: 'Nenhum bot na sua chamada.',
      p: 'O NexQ captura o áudio no seu próprio dispositivo, a partir do seu microfone e do áudio do sistema. Ninguém é adicionado à reunião, então funciona com qualquer aplicativo de reunião. No Windows 11, o outro lado pode vir de um só aplicativo em vez de tudo o que o seu PC reproduz.',
    },
    choice: {
      k: 'escolha',
      h: 'Você decide para onde as suas palavras vão.',
      p: 'Uma instalação nova começa no seu computador: Parakeet para os dois lados, e nada vai para um serviço online a menos que você clique nele. Escolha um mecanismo online, como a Deepgram, e o seu áudio vai para esse provedor. Mantenha os dois lados em um mecanismo no dispositivo e responda com o Ollama ou o LM Studio, e o seu áudio e as suas palavras ficam no seu computador. Uma gravação que você adiciona só é enviada para fora se você escolher um mecanismo na nuvem para ela.',
      link: 'Como manter tudo local',
    },
    speakers: {
      k: 'falantes',
      h: 'Falantes distinguidos no seu PC.',
      p: '“Distinguir falantes” fica desativado até você ativá-lo. A Deepgram Nova pode nomear sozinha as pessoas do outro lado. Em todos os outros mecanismos, exceto o Web Speech e o Windows Speech, um modelo de voz de 28 MB (CAM++) faz isso no seu PC, e distinguir vozes não envia nada para lugar nenhum. “Somente neste PC” nunca pede a um serviço online que distinga falantes. Em uma reunião que você já tem, acontece o mesmo, a partir da gravação salva, no seu PC. O mecanismo de fala que você escolheu é outra coisa: um mecanismo online ainda recebe o áudio para escrever a transcrição.',
    },
    people: {
      k: 'pessoas',
      h: 'As vozes que você nomeia ficam no seu PC.',
      p: '“Reconhecer pessoas que nomeei” fica desativado até você ativá-lo. Ativado, o NexQ guarda uma assinatura de voz de cada pessoa que você nomeia, para que uma reunião seguinte possa nomeá-la ou sugerir um nome para você confirmar. Uma assinatura de voz é uma lista de números, não uma gravação, e não pode ser reproduzida. Ela fica guardada no seu PC e nunca é enviada à Deepgram, a um modelo de IA nem a mais ninguém, e as exportações, a busca, o chat e o servidor MCP nunca a incluem. As cópias de segurança do banco de dados do NexQ no seu PC também guardam as assinaturas. Para esquecer alguém, use Configurações, Falantes e pessoas, Pessoas: “Esquecer” remove uma pessoa e as assinaturas dela, e “Esquecer todos” remove todas. Excluir uma reunião exclui as assinaturas que ela contém, mas o que uma pessoa aprendeu com ela continua com essa pessoa até você esquecê-la. Com a Deepgram como mecanismo, ela ainda recebe o áudio para escrever a transcrição, e o modelo de voz no seu PC apenas associa os falantes dela às suas pessoas.',
    },
    private: {
      k: 'privado',
      h: 'Mantenha uma reunião fora da IA.',
      p: 'Ative para qualquer reunião e essa reunião nunca é enviada sozinha a um modelo de IA. Se você iniciar algo que precisa de IA, o NexQ pergunta antes. Os chats do espaço de trabalho e os resumos automáticos nunca a usam. Você pode ativá-lo depois que a reunião terminou, então o resumo automático, o título e as sugestões de memória esperam 30 segundos antes de lê-la.',
    },
    storage: {
      k: 'armazenamento',
      h: 'Guardado na sua máquina.',
      p: 'Reuniões, transcrições, gravações, modelos, memória e o índice de busca ficam em um banco de dados e em uma pasta locais no seu computador. Não existe uma nuvem do NexQ nem conta. Você escolhe por quanto tempo as gravações e as transcrições são guardadas, de um dia até para sempre, e nada é removido a menos que você escolha um período.',
    },
    network: {
      k: 'rede',
      h: 'Funciona atrás do seu proxy.',
      p: 'Em uma rede que exige proxy, o NexQ pode usar o do seu sistema ou o que você digitar. Isso vale para os serviços de IA, de fala e de tradução, para o download da atualização e para as ferramentas de assinatura que o NexQ inicia. O Ollama e o LM Studio no seu próprio computador nunca passam por ele. O Web Speech e o Azure MAI Streaming seguem apenas a configuração de proxy do Windows, seja qual for a sua escolha no NexQ.',
    },
    workspaces: {
      k: 'espaços de trabalho',
      h: 'Os espaços de trabalho mantêm o material separado.',
      p: 'Uma reunião ou um chat lê só o próprio espaço de trabalho, e o Geral ou outro espaço de trabalho apenas quando você escolhe. A opção “Manter separado” isola um espaço de trabalho nos dois sentidos. A busca e a indexação acontecem no seu computador, e só o que uma resposta usa vai para o modelo que você escolheu. As notas ao vivo e o briefing ficam desativados até você ativá-los, e enviam a transcrição ao modelo que você escolher para eles.',
      link: 'Como os espaços de trabalho mantêm tudo separado',
    },
    keys: {
      k: 'chaves',
      h: 'Chaves no cofre do sistema.',
      p: 'As chaves de API, e os segredos das suas fontes pessoais, vão para o Gerenciador de Credenciais do Windows, o Keychain do macOS ou o Secret Service do Linux. Elas nunca são escritas no arquivo de configurações do NexQ.',
    },
    updates: {
      k: 'atualizações',
      h: 'Atualizações assinadas, modelos verificados.',
      p: 'Toda atualização é verificada com uma assinatura Ed25519 antes de ser instalada. As atualizações são baixadas sem alarde, instaladas quando você sai e nunca começam durante uma reunião. Cada modelo de fala integrado que você baixa é conferido com uma soma de verificação SHA-256, e um arquivo danificado é excluído.',
    },
    code: {
      k: 'código',
      h: 'Código aberto, MIT.',
      p: 'Leia o código, confira cada afirmação desta página ou compile você mesmo. Sem conta e sem limites de uso.',
      link: 'O código no GitHub',
    },
    tracking: {
      k: 'rastreamento',
      h: 'Sem rastreamento.',
      p: 'O NexQ não tem telemetria nem análise de uso. Além dos provedores que você configura e dos modelos que você escolhe baixar, ele só entra em contato com o GitHub, para verificar atualizações e mostrar as notas de versão. Este site também não tem análise de uso.',
    },
  },
};

// ─── releases ───
const releases = {
  title: 'Cada versão tem a sua própria voz.',
  lede: 'O NexQ desenha uma forma de onda a partir do número de cada versão. O instalador e a janela de atualização mostram a mesma, então você reconhece uma versão pelo seu formato.',
  updates: 'As atualizações são baixadas sem alarde em segundo plano. O NexQ mostra as novidades antes de você instalar, instala quando você sai e nunca no meio de uma reunião.',
  count: '{n} versões, da mais nova para a mais antiga',
  newer: 'Versão mais nova',
  older: 'Versão mais antiga',
  tablist: 'Versões do NexQ',
  current: 'Atual',
  showAll: 'Mostrar todas as {n} versões',
  showFewer: 'Mostrar menos versões',
  waveLabel: 'Forma de onda da versão {version}',
  newIn: 'Novo na v{version}, {date}',
  more: 'e mais {n}.',
  fullChangelog: 'Histórico de mudanças completo',
  oneLiners: {
    '3.10.0': 'Dite uma nota para qualquer espaço de trabalho, e a captura de tela e a detecção de chamadas chegam ao Mac e ao Linux.',
    '3.9.1': 'As notas ao vivo seguem o idioma da reunião, e os atalhos aceitam teclas de símbolo, seta e página.',
    '3.9.0': 'Escolha uma parte da tela para ler ou anexar, comece um espaço de trabalho a partir de outro e receba um aviso quando a IA não estiver respondendo.',
    '3.5.0': 'O NexQ pode se lembrar das pessoas que você nomeia, encontrar falantes em reuniões passadas e detectar perguntas em seis idiomas.',
    '3.4.0': 'O NexQ em oito idiomas, um chat que pesquisa sozinho, falantes distinguidos no seu PC e o seu calendário.',
    '3.3.0': 'Adicione reuniões a partir de gravações, guarde todas as versões da transcrição, e o NexQ inicia e encerra reuniões junto com as suas chamadas.',
    '3.2.0': 'Títulos e resumos escritos para você, vocabulário personalizado, suporte a proxy e outros aplicativos de IA podem ler as suas reuniões.',
    '3.1.0': 'Escolha linhas da transcrição e pergunte só sobre elas.',
    '3.0.0': 'Espaços de trabalho, chat entre as suas reuniões, pontos de discussão, notas ao vivo e memória.',
    '2.45.0': 'Ajuda clara quando o Claude Code é antigo demais, e uma busca mais segura da CLI.',
    '2.44.0': 'O seu plano do ChatGPT, pelo Codex.',
    '2.43.0': 'Aponte o Whisper API para o seu próprio servidor de fala.',
    '2.42.0': 'O Azure MAI Streaming entra nos mecanismos de fala.',
    '2.41.0': 'Notas e ferramentas para as suas respostas do Claude.',
    '2.40.0': 'Escolha quanto cada provedor de IA raciocina.',
    '2.39.0': 'Troque o idioma de transcrição de cada lado pela sobreposição.',
    '2.38.0': 'Cada lado no seu idioma, detecção automática e capturas de tela em Perguntar.',
    '2.37.0': 'Clique no ícone da bandeja para trazer o NexQ de volta.',
    '2.36.0': 'Cancelamento de eco, e o modo furtivo também sai da barra de tarefas.',
    '2.35.0': 'O instalador próprio do NexQ, e as novidades antes de você atualizar.',
    '2.34.0': 'A Resposta automática responde assim que a Cartesia ou o Deepgram Flux percebem que a pessoa terminou de falar.',
    '2.33.0': 'A Resposta automática vem desativada, e a Cartesia não é cobrada enquanto um lado está silenciado.',
    '2.32.0': 'A Detecção de perguntas e a Resposta automática agora são separadas.',
    '2.31.0': 'A Cartesia ink-2 entra nos mecanismos de fala. Perguntas em chinês e em japonês também são detectadas.',
    '2.30.0': 'Transcrição em vietnamita.',
    '2.29.0': 'Ajuda de qualquer aplicativo com um só atalho.',
    '2.28.0': 'Um aviso quando o áudio chega mas o mecanismo não devolve nada.',
    '2.27.0': 'Um arquivo de log rotativo, e Diagnóstico em Configurações, Sobre.',
    '2.26.0': 'No Windows, o NexQ percebe chamadas do Zoom, Teams, Meet e Webex e se oferece para iniciar.',
    '2.25.0': 'O macOS chega, e o NexQ pode se ocultar no compartilhamento de tela.',
    '2.24.0': 'Uma configuração de raciocínio para o Claude, uso preciso e um seletor de escopo da transcrição.',
    '2.23.0': 'Modelos do Claude lidos pela CLI, com o esforço definido por modelo.',
    '2.22.0': 'A sua assinatura do Claude como provedor, e atualizações discretas em segundo plano.',
  } as Record<string, string>,
};

// ─── download ───
const download = {
  title: 'Baixar o NexQ',
  lede: 'Gratuito e de código aberto. Escolha o seu sistema, execute o instalador e comece a sua próxima chamada com ele aberto.',
  /** After the lede, when GitHub reports a count: "12k installer downloads so far." */
  installerDownloads: '{count} downloads do instalador até agora.',
  yourSystem: 'O seu sistema',
  beta: 'Beta',
  windows: {
    spec: 'Windows 10 e 11, x64',
    pick: 'Na página de versões, escolha o arquivo que termina em <code>x64-setup.exe</code>. É um instalador por usuário, então não são necessários direitos de administrador.',
    smartscreen: 'O Windows pode mostrar um aviso do SmartScreen, porque o instalador ainda não tem assinatura de código. Escolha <strong>Mais informações</strong> e depois <strong>Executar assim mesmo</strong>.',
    button: 'Baixar para Windows',
  },
  mac: {
    spec: 'macOS 12.3 ou posterior em Apple Silicon. Os Macs com Intel ainda não têm suporte.',
    pick: 'Na página de versões, escolha o arquivo que termina em <code>.dmg</code>.',
    gatekeeper: 'A versão beta não é notarizada, então o Gatekeeper bloqueia a primeira abertura. Depois de arrastar o NexQ para Aplicativos, limpe uma vez o sinalizador de quarentena:',
    microphone: 'Permita o acesso ao microfone quando o macOS perguntar.',
    button: 'Baixar para Mac',
  },
  linux: {
    spec: 'x86_64. Ubuntu 24.04+, Debian 13+, Fedora 40+ (glibc 2.39 ou mais nova).',
    pick: 'Na página de versões, escolha o <code>.AppImage</code>, o <code>.deb</code> (Debian, Ubuntu) ou o <code>.rpm</code> (Fedora, openSUSE).',
    appimageRun: 'Para o AppImage, torne-o executável e inicie-o:',
    appimageUpdates: 'Só o AppImage se atualiza sozinho. Um .deb ou .rpm é atualizado quando você instala o pacote mais novo.',
    needs: 'O NexQ precisa do PipeWire para o outro lado da chamada e de um chaveiro (GNOME Keyring ou KWallet) para as suas chaves de API. Para ler o texto da tela é preciso o Tesseract. Ainda não existe no Linux: a escuta de um único app. A opção “Ocultar no compartilhamento de tela” funciona no KDE Plasma 6.6 ou posterior (Wayland).',
    button: 'Baixar para Linux',
  },
  waveLine: 'O seu instalador mostra esta onda.',
  waveNote: 'Ela se enche conforme o NexQ é instalado, e a janela de atualização desenha a mesma.',
  otherBuilds: 'Outras versões e somas de verificação',
  buildFromSource: 'Compilar a partir do código-fonte',
};

const ptBr: Dict = {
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
export default ptBr;
