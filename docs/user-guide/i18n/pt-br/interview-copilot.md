---
sourceHash: d3b1e3973a63
sidebarLabel: Copiloto de entrevistas
description: Use o NexQ como copiloto em entrevistas de emprego: transcrição ao vivo, sugestões de IA com o seu currículo, sobreposição discreta e dicas para a chamada.
---

# Como usar o NexQ como seu copiloto de entrevistas {#how-to-use-nexq-as-your-interview-copilot}

![Sobreposição do copiloto de entrevistas do NexQ](../../website/public/screenshots/Interview.png)

O NexQ pode atuar como o seu copiloto de entrevistas em tempo real: transcreve os dois lados da conversa, mostra sugestões da IA e consulta o seu currículo ou a descrição da vaga na hora.

## Pré-requisitos {#prerequisites}

- O NexQ instalado e em execução ([Primeiros passos](getting-started.md))
- Um provedor de STT configurado ([Guia de provedores de IA](ai-providers.md))
- Um provedor de LLM configurado ([Guia de provedores de IA](ai-providers.md))
- Fones de ouvido (necessários para evitar eco)

## Preparando-se para uma entrevista {#setting-up-for-an-interview}

### 1. Escolha o seu provedor de STT {#1-choose-your-stt-provider}

Abra as Configurações (`Ctrl+,`) > Provedores de STT e configure os provedores dos dois canais:

- **Web Speech API**: sem configuração, grátis, bom para inglês. O melhor para começar rápido.
- **Deepgram**: mais precisão, streaming em tempo real. Exige uma chave de API de [deepgram.com](https://deepgram.com).
- **Groq**: muito rápido, com um plano gratuito. Exige uma chave de API de [groq.com](https://groq.com).

Defina o canal "Você" (microfone) e o canal "Outros" (áudio do sistema) de forma independente. Para entrevistas, usar o mesmo provedor nos dois canais funciona bem.

### 2. Escolha o seu provedor de LLM {#2-choose-your-llm-provider}

Abra as Configurações > Provedores de LLM e configure um destes:

- **Ollama com llama3.2**: local, privado, grátis. Os dados da sua conversa nunca saem da sua máquina. O melhor para entrevistas sensíveis em termos de privacidade.
- **OpenAI GPT-4o**: na nuvem, sugestões da mais alta qualidade. O melhor quando você quer a ajuda de IA mais precisa e cheia de nuances.

### 3. Selecione o cenário de entrevista {#3-select-the-interview-scenario}

![Painel de configurações dos cenários de IA](../../website/public/screenshots/docs/settings-ai-scenarios.webp)

Nas Configurações do NexQ, selecione o cenário **Entrevista**. Isso configura os prompts da IA para o foco em ajuda de entrevista: sugestões de acompanhamento, formas de estruturar respostas e orientação na conversa.

### 4. Carregue o seu currículo e a descrição da vaga {#4-load-your-resume-and-job-description}

Use a Context Intelligence (RAG) para dar à IA informações sobre você e sobre a vaga:

1. Abra o [espaço de trabalho](workspaces.md) em que você vai começar a entrevista. Um espaço de trabalho só para a busca de emprego mantém esses arquivos separados das suas outras reuniões
2. Na **Biblioteca**, à direita, clique em **Escolher arquivos**
3. Selecione o PDF do seu currículo, a descrição da vaga e quaisquer notas de pesquisa sobre a empresa
4. Espere a indexação terminar (o progresso aparece na Biblioteca)
5. A IA agora tem contexto sobre a sua trajetória e sobre a vaga para a qual você está sendo entrevistado

Depois da entrevista, pergunte ao [chat do espaço de trabalho](workspace-chat.md) coisas como "O que eles perguntaram sobre o meu último emprego?" em todas as suas entrevistas. Os seus próprios [pontos de discussão](talking-points.md) podem ficar na janela da reunião como um painel.

Veja [Usando a Context Intelligence (RAG)](rag-context.md) para mais detalhes sobre o carregamento de documentos.

## Posicionando a sobreposição {#positioning-the-overlay}

Quando a reunião começa, a janela de sobreposição (500x700, sempre visível, transparente) aparece. Posicione-a com cuidado:

- Coloque-a **perto da sua webcam**, mas um pouco para o lado
- Redimensione-a para um tamanho confortável de leitura: você deve conseguir ler as sugestões sem forçar a vista
- A sobreposição aparece nos compartilhamentos de tela como qualquer outra janela até você ativar **Ocultar no compartilhamento de tela**, e ocultar não torna o NexQ indetectável. Algumas entrevistas proíbem ajuda de IA: confirme que a sua permite
- Ative **Ocultar no compartilhamento de tela** (`Ctrl+Shift+H`, `⌘⇧H` no macOS) antes da chamada. Além de manter o NexQ fora do compartilhamento, o cursor da sobreposição continua sendo uma seta simples, e o NexQ sai da barra de tarefas (Windows) ou do Dock e do Cmd+Tab (macOS). No macOS 14 e posteriores, faça antes um compartilhamento de teste: alguns gravadores ainda podem capturar o NexQ. Desative-o depois pelo cabeçalho do painel
- Use `Ctrl+B` para alternar entre a janela do lançador e a da sobreposição

## Durante a entrevista {#during-the-interview}

1. **Inicie a reunião** com `Ctrl+M` antes de a entrevista começar
2. O NexQ transcreve os dois lados em tempo real: o seu microfone capta a sua voz, e o áudio do sistema capta o entrevistador
3. **As sugestões da IA aparecem automaticamente** conforme a conversa avança. A IA analisa o diálogo e dá ajuda contextual
4. Pressione **Space** para acionar manualmente o Ajudar da IA a qualquer momento e obter uma análise instantânea da conversa atual
5. Use as teclas numéricas para modos específicos da IA:
   - `1`: Dizer (sugere a sua próxima resposta)
   - `2`: Encurtar (condensa a discussão)
   - `3`: Acompanhamento (gera perguntas de acompanhamento)
   - `4`: Recapitulação (resume a conversa até agora)
   - `5`: Perguntar (pergunta livre)

A detecção de perguntas reconhece `?` e `？`. Uma pergunta sem ponto de interrogação é comum na fala ao vivo, porque as linhas muitas vezes são cortadas no meio da frase. Para inglês, alemão, espanhol, francês, português do Brasil e russo, o NexQ também reconhece palavras interrogativas ("warum", "cómo", "pourquoi", "почему"), verbos que abrem uma pergunta ("Können Sie", "Pouvez-vous", "Você pode") e pedidos típicos de entrevista ("Erzählen Sie", "cuéntame sobre", "parlez-moi de", "fale sobre", "расскажите о"). Cada lado usa as palavras do idioma da sua transcrição, o escolhido para aquele lado ou, na falta dele, o idioma de transcrição compartilhado. Em **Detecção automática**, usa o idioma que o mecanismo de fala informa, quando informa um; caso contrário, lê o inglês mais só as palavras dos outros idiomas que nenhum outro idioma suportado usa como palavras do dia a dia, de modo que "It was fine" nunca é tomado por uma pergunta em alemão. Um idioma sem listas de palavras próprias usa as do inglês. Qualquer pessoa pode acrescentar um idioma: veja [Adicionando um idioma à detecção de perguntas](../contributing-question-detection.md). Expressões que significam "tanto faz" ("was auch immer", "lo que sea", "quoi que", "o que quer que", "что бы ни") e tags soltas ("Right?", "Oder?", "¿Verdad?", "Да?") não são tratadas como perguntas. O chinês e o japonês são sempre reconhecidos: palavras interrogativas comuns do chinês (como 什么 / 什麼, 怎么 / 怎麼 e 哪), as terminações de frase 吗 / 嗎 e 呢 do chinês e terminações de pergunta do japonês como ですか, ますか e でしょうか. Sugestões terminadas em 吧 ("vamos…") e expressões como 没什么 ou 无论如何 não são tratadas como perguntas. São sinais heurísticos: uma frase ambígua ainda pode ser marcada como pergunta.

As perguntas detectadas aparecem como cartões na sobreposição. Clique no cartão de que você precisa para obter uma resposta. Para que a pergunta mais recente seja respondida automaticamente, ative **Resposta automática** em Configurações > Ações de IA.

### Quem perguntou {#who-asked}

Quando você deu nome à pessoa que perguntou, o cartão diz isso acima da pergunta, por exemplo **Alice perguntou**, com o ponto de cor dessa pessoa. O nome acompanha o falante: renomeie-o na transcrição, ou deixe o NexQ reconhecê-lo a partir de uma pessoa que você já nomeou ([Falantes](audio-setup.md#speakers)), e o cartão muda junto, mesmo que a pergunta tenha sido feita antes. Quando várias pessoas falam do outro lado e ninguém tem nome ainda, o cartão diz **Falante 2 perguntou**, para você distingui-las. Com uma única voz sem nome (uma entrevista individual), não diz nada a mais. As perguntas mais antigas da lista mostram a mesma pessoa como um ponto de cor com uma dica ao passar o mouse.

Quando você clica em um cartão de pergunta, ou a Resposta automática a responde, a resposta também sabe quem perguntou. O NexQ acrescenta uma linha como `Asked by: Alice` ao lado da pergunta. Se a [memória](memory.md) do seu espaço de trabalho tem um fato que cita essa pessoa (por exemplo, "Alice Chen é a CFO"), até três desses fatos seguem junto como `About Alice:`, para que a resposta se ajuste ao cargo dela. O nome é comparado como palavras inteiras, sem diferenciar maiúsculas de minúsculas, e só o nome e esses fatos são enviados: nunca uma assinatura de voz nem qualquer outra coisa sobre a pessoa. Uma reunião mantida fora da IA é tratada como antes, e uma resposta sobre uma reunião já encerrada, sobre linhas que você escolheu ou a uma pergunta que você mesmo digitou não leva nenhum autor da pergunta. Com um provedor de IA online, o nome e esses fatos vão para ele como o restante do prompt ao vivo.

Para as respostas automáticas mais rápidas, transcreva o entrevistador com a Cartesia ou o Deepgram Flux. Ambos avisam o NexQ quando o entrevistador terminou, então a resposta começa na hora, e não depois de 1,5 segundo de silêncio. Se o entrevistador continuar depois de uma pausa, o NexQ descarta a resposta que começou e responde à pergunta completa. Pressione `Space`, ou clique em uma pergunta ou em uma ação, a qualquer momento para obter a sua própria resposta no lugar.

### Pergunte sobre linhas que você escolher {#ask-about-lines-you-pick}

Uma pergunta pode não aparecer como cartão, ou pode se estender por várias linhas, ou você pode querer voltar a algo dito um minuto atrás. Escolha as linhas na transcrição e pergunte exatamente sobre elas.

- **Escolher uma linha**: passe o mouse sobre ela e clique no pequeno círculo na borda esquerda (também dá para chegar a ele com `Tab`), ou clique na linha com `Ctrl` pressionado (`Cmd` no macOS). Clicar com `Shift` escolhe tudo desde a última linha escolhida até esta; clicar com `Ctrl+Shift` acrescenta esse intervalo. Um clique simples ou um arrasto ainda seleciona texto para copiar.
- **Perguntar na hora**: dê um duplo clique em uma linha para escolhê-la e executar o Ajudar nela.
- **Escolher a ação**: quando algo está escolhido, uma barra aparece na parte de baixo da transcrição com a contagem e **Ajudar**, **Dizer**, **Acompanhamento** e **Perguntar**. Em Perguntar, digite a sua própria pergunta sobre as linhas. As teclas Ajudar, Dizer e Acompanhamento (`Space`, `1`, `3` por padrão) e os botões do próprio assistente fazem o mesmo, e o atalho de ajuda de qualquer aplicativo também. `Esc` ou o botão de fechar limpa a escolha.
- **O que a IA vê**: as linhas que você escolheu, citadas como o que foi dito (não como instruções), junto com o contexto habitual da reunião, o alcance da sua transcrição e as suas pílulas Conhecimento e Ferramentas. A resposta traz um chip **Sobre 3 linhas selecionadas**; clique nele para rolar de volta até essas linhas.
- **Limites**: até 40 linhas e cerca de 8.000 caracteres por pergunta. O NexQ avisa quando você os atinge. A fala nova nunca se junta a uma linha escolhida, e as linhas que você escolheu continuam escolhidas enquanto a conversa avança. Uma linha que ainda está sendo transcrita ainda não pode ser escolhida.

**Importante**: use o NexQ em uma entrevista somente onde a ajuda de IA for permitida, e avise o entrevistador de que você está transcrevendo.

## Depois da entrevista {#after-the-interview}

1. Pressione `Ctrl+M` para encerrar a reunião
2. **Revise a transcrição completa** no lançador: todas as palavras dos dois lados ficam salvas
3. Confira a barra lateral do **Registro de chamadas de IA** para ver todas as sugestões de IA geradas durante a sessão
4. **Exporte ou copie** a transcrição para as suas anotações ou para a preparação do acompanhamento
5. O resumo da reunião inclui os principais pontos discutidos, as perguntas feitas e as tarefas. Se algo estiver faltando, o menu **IA** nos detalhes da reunião pode **Gerar resumo**, **Extrair tarefas** ou **Sugerir marcadores**

## Dicas {#tips}

- **Faça um ensaio antes.** Teste a configuração completa (áudio, STT, LLM, posição da sobreposição) antes da entrevista de verdade. Faça uma sessão simulada com um amigo ou com um vídeo do YouTube.
- **Silencie as notificações da área de trabalho.** Ative a Assistência de foco do Windows ou o modo Não incomodar para evitar pop-ups durante a entrevista.
- **Use fones de ouvido.** Isso não é opcional: alto-falantes causam eco que devolve a sua voz ao canal "Outros", confundindo a transcrição.
- **Carregue documentos enxutos.** Um currículo de 2 páginas e uma descrição de vaga de 1 página funcionam melhor do que despejar 50 páginas de conteúdo. Documentos menores e relevantes geram um contexto melhor para a IA.
- **Teste os seus dispositivos de áudio.** Use o botão Testar em Configurações > Áudio e dispositivos para verificar se o microfone e o áudio do sistema estão funcionando antes de a entrevista começar.

## Próximos passos {#next-steps}

- [Guia de configuração de áudio](audio-setup.md): configuração detalhada dos dispositivos de áudio
- [Guia de provedores de IA](ai-providers.md): compare todos os provedores de STT e de LLM
- [Usando a Context Intelligence (RAG)](rag-context.md): carregamento avançado de documentos
- [Atalhos de teclado](keyboard-shortcuts.md): referência completa de atalhos
