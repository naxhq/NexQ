---
sourceHash: 7d0a95244a28
sidebarLabel: Chat do espaço de trabalho
description: Faça perguntas sobre todas as reuniões, documentos e notas de um espaço de trabalho no NexQ e receba respostas com fontes, controle de contexto e ferramentas.
---

# Chat do espaço de trabalho {#workspace-chat}

O chat do espaço de trabalho permite fazer perguntas sobre tudo o que há em um espaço de trabalho: as reuniões passadas, os documentos, as pastas que você permitiu e as notas. "O que decidimos sobre os preços?" "O que prometi à Priya?" "Resuma as chamadas da semana passada." Cada resposta diz de onde veio.

Ele fica no meio da tela do [espaço de trabalho](workspaces.md). Só usa o espaço de trabalho que você tem aberto (e o Geral, se você ativou **Usar também Geral** para ele). Nunca usa as reuniões de outro espaço de trabalho.

## Pré-requisitos {#prerequisites}

- Um provedor de LLM configurado ([Guia de provedores de IA](ai-providers.md))
- Algum material no espaço de trabalho: algumas reuniões ou documentos na Biblioteca

## Faça uma pergunta {#ask-a-question}

1. Abra um espaço de trabalho.
2. Digite na caixa. O texto de exemplo diz **Pergunte sobre suas reuniões, documentos e notas**. Em **Experimente perguntar** você pode ver até três perguntas feitas a partir das suas próprias reuniões e da sua memória. Clique em uma para usá-la.
3. Pressione `Enter` ou clique em **Perguntar**. `Shift+Enter` adiciona uma linha.
4. A resposta chega aos poucos. **Parar** a cancela. O que foi escrito fica na tela como **Interrompido. O que foi escrito fica aqui, mas não é salvo.**, com **Perguntar de novo** e **Dispensar**.

Enquanto trabalha, a linha abaixo da resposta diz o que ele está fazendo: a ferramenta que está usando (por exemplo "Notes: set_flag", encurtada para uma linha e sem mostrar nunca o caminho de um arquivo privado), **Lendo 5 itens**, **Escrevendo** ou **Iniciando**.

Antes de enviar, a caixa mostra quanto a pergunta carregaria, por exemplo **Cerca de 6,2k tokens de 24k**. O seu chat é salvo conforme você avança. Só as perguntas que receberam resposta são guardadas.

Os chats são listados em **Chats**. **Novo chat** inicia outro, você pode renomear um chat clicando no nome dele, e a lista tem pesquisa e exclusão. Excluir um chat exclui as respostas dele e não pode ser desfeito.

## O que molda uma resposta {#what-shapes-an-answer}

Abaixo da caixa você pode mudar:

| Controle | O que faz |
|---------|--------------|
| **Modelo** | Qual provedor e modelo respondem. Cada chat tem o seu. Um chat novo usa o modelo que você definiu nas Configurações. Com uma assinatura (Claude, Codex ou Antigravity) ou o OpenCode (beta), ele começa no seu modelo **Profundo** |
| **Esforço** | O quanto o modelo pensa, para os modelos que têm isso |
| **Profundidade** | **Enxuta**: rápida e barata, cerca de 8k tokens do seu material. **Equilibrada**: para a maioria das perguntas, até 24k tokens, e para quando nada mais é relevante. **Profunda**: pesquisa amplamente, até 80k tokens, mais lenta e custa mais. Esses são os tamanhos com um provedor de API. Com uma assinatura ou um modelo local, que não custam nada por token, o espaço cresce com o modelo: Enxuta 16k, Equilibrada até 64k, Profunda até 150k |
| **Todas as reuniões** | Quais reuniões passadas o chat pode usar. Desative **Usar reuniões anteriores** ou desmarque reuniões individuais. **Usar todas de novo** as traz de volta |

Em um chat que já tem mensagens, a profundidade, o esforço e as reuniões ficam atrás de um botão que mostra o que está definido, por exemplo **Equilibrada, Todas as reuniões**.

Esses limites vêm do modelo: uma resposta nunca usa mais de 60 por cento da janela do modelo. Se o NexQ não consegue saber a janela de um modelo, ele supõe 128k tokens (200k para Claude, Codex e Antigravity, 128k para o OpenCode). Um modelo com janela abaixo de 8k tokens recebe um aviso de que as respostas verão menos.

## Como ele encontra as coisas {#how-it-finds-things}

Você pode ter anos de reuniões em um espaço de trabalho, e a resposta continua rápida, porque o NexQ não envia tudo. Ele pesquisa primeiro e envia só o que cabe.

**O índice.** O NexQ mantém no seu PC um índice de pesquisa do espaço de trabalho. Ele guarda:

- As transcrições das reuniões, cortadas em trechos curtos nas trocas de falante, cada um com o seu horário
- Os seus documentos
- As pastas da Biblioteca do espaço de trabalho
- Os pontos de discussão marcados como **Usar como contexto da IA**

Ele cria o índice em segundo plano com baixa prioridade, pausa enquanto uma reunião está em andamento e o atualiza quando o texto muda. As reuniões antigas são indexadas das mais novas para as mais antigas. Criá-lo não envia nada, e ele usa só pesquisa por palavras-chave: não é preciso nenhum modelo de embeddings.

**A pesquisa.** Os trechos são ordenados pelo quanto combinam com a sua pergunta. As reuniões recentes ganham um pequeno reforço que se apaga ao longo de uns dois meses. No máximo três trechos vêm da mesma fonte, para que um arquivo longo não tome o lugar dos demais, e as correspondências fracas são descartadas.

**O que uma resposta leva.** O NexQ preenche o espaço que tem, nesta ordem:

1. As instruções do espaço de trabalho (cortadas depois de 4.000 tokens), a memória salva (no máximo 1.500 tokens) e os documentos que você fixou (no máximo um quarto do espaço, uma parcela só deles: um arquivo fixado grande demais para ela é encurtado, e os outros ficam de fora)
2. Tudo o que você incluiu, inteiro, quando tudo cabe: transcrições de reuniões, documentos, pastas e pontos de discussão. O painel de contexto então diz **O espaço de trabalho inteiro cabe, então tudo é enviado.**
3. Caso contrário, as notas e os arquivos pequenos entram inteiros (os menores primeiro, até um quinto do espaço), o resumo de cada uma das 10 reuniões mais novas vai com toda pergunta, e o resto é pesquisado: transcrições, pastas e arquivos maiores contribuem só com os trechos que combinam com a sua pergunta. A conversa recente também vai. O painel diz **Itens pequenos entram inteiros. Cada uma das 10 reuniões mais recentes, e as mais antigas que correspondem, envia o seu resumo ou, se não tiver, um extrato curto da transcrição. O restante é buscado com a sua pergunta.**

O que uma reunião envia é o resumo dela, quando tem um. Caso contrário, é um extrato curto da transcrição (título, data, termos-chave e algumas linhas) que o NexQ faz no seu PC, sem chamada à IA ([resumos e extratos](workspaces.md#summaries-and-extracts)). Clique com o botão direito em uma reunião e escolha **Resumir** para dar um resumo a ela.

**A conversa.** As últimas 8 trocas são enviadas como foram escritas. Quando as mais antigas passam de um quarto do espaço, o modelo do chat as condensa, o que custa uma chamada. Você vê **Mensagens anteriores condensadas**, e **Mostrar N originais** traz os originais de volta à tela. Nada é excluído.

**Quando algo não coube,** a resposta diz isso, por exemplo **3 itens não couberam.** Clique em **Pesquisar mais a fundo** para perguntar de novo com a profundidade **Profunda**.

**Enquanto o NexQ ainda está indexando,** uma nota diz isso ao lado da caixa e com a resposta, por exemplo **Ainda indexando: 40 de 300 reuniões podem ser pesquisadas, então reuniões mais antigas podem faltar nesta resposta.** A Biblioteca mostra **Ainda indexando 312 de 540**. Os resultados podem deixar de fora arquivos que ainda não foram indexados.

### Veja o que ele viu {#see-what-it-saw}

**Contexto**, acima da caixa, é uma faixa de barras. Ela está ali desde o começo, mesmo para um espaço de trabalho vazio (e então mostra 0 tokens). Clique nela para abri-la. Cada barra é um item, a largura dela é o tamanho em tokens e a altura é a relevância. Em cada camada você pode usar **Abrir** em um item, **Fixar** ou **Deixar fora deste chat** (e **Usar neste chat** para desfazer). O painel se chama **O que a próxima resposta verá** antes de você perguntar e **O que a última resposta viu** depois.

A legenda tem sempre os mesmos dois grupos, tenha você perguntado algo ou não. Sólido significa enviado, pontilhado significa pesquisado:

- **Sempre enviado** (barras sólidas): **Instruções e memória**, **Resumos de reuniões**, **Documentos** (as notas que você colou e os arquivos que anexou; os pequenos entram inteiros, os fixados sempre) e **Conversa**, que fica vazia até você fazer a primeira pergunta. Eles usam o orçamento de tokens.
- **Pesquisado quando você pergunta** (caixas pontilhadas no espaço livre): **Transcrições de reuniões**, **Pastas** e **Ferramentas**. As transcrições, as pastas e qualquer nota ou arquivo grande demais para entrar inteiro são pesquisados a cada pergunta, e só o que combina é enviado. Uma ferramenta só é usada quando a IA precisa, então as caixas pontilhadas não usam nada do orçamento até algo ser encontrado. Antes da primeira pergunta, a legenda conta as fontes ("25 reuniões", "2 pastas", "1 ferramenta"); depois dela, dá o tamanho delas em tokens ("347k indexados").

**Por que algumas reuniões são sempre enviadas.** Quando o espaço de trabalho não cabe todo no orçamento de tokens, toda pergunta leva o resumo das suas 10 reuniões mais novas e de qualquer reunião mais antiga que combine com a pergunta (**Resumos de reuniões**, por exemplo "10 · 1,4k": quantas e quantos tokens). Uma reunião sem resumo envia no lugar um extrato curto da transcrição. As transcrições completas não são enviadas: elas são pesquisadas (**Transcrições de reuniões**), e só os trechos que combinam vêm com a pergunta. Os resumos são limitados a 30 por cento do espaço restante, as correspondências primeiro. Antes da primeira pergunta, a legenda diz "até 10", porque os tamanhos ainda não são conhecidos. Quando tudo cabe, nada sobre reuniões é pesquisado: todas são enviadas inteiras, em **Sempre enviado** como **Reuniões**, e a caixa pontilhada de reuniões desaparece.

**O que você controla.**

- **Quais reuniões:** o seletor de reuniões ao lado do modelo (**Todas as reuniões**, ou as que você escolher, ou nenhuma). Uma reunião que você deixa de fora nunca aparece, nem como resumo nem como trecho.
- **Quanto espaço:** **Enxuta**, **Equilibrada** ou **Profunda** define o orçamento de tokens, então cabem mais ou menos resumos e trechos.
- **Uma única reunião:** clique em **Resumos de reuniões** para abrir a lista do que está sendo enviado. Cada linha diz o que é enviado (**resumo** ou **extrato**) e por que ele está ali, **mais recente** ou **corresponde à sua pergunta**, e tem **Fixar** (sempre enviá-la, inteira) e **Deixar fora deste chat**.

Aponte para uma barra para ler o que ela é em palavras simples: "10 resumos de reuniões, 1.351 tokens", "3 documentos, 588 tokens" ou um item pelo nome. As barras muito pequenas de um mesmo tipo são agrupadas, e cada grupo tem o mesmo texto ao passar o mouse. O **i** ao lado de **Resumos de reuniões** e de **Transcrições de reuniões** explica cada um.

Aponte para um grupo ou uma camada para ver o que significa. Antes da primeira pergunta, os números aparecem como **Cerca de 764 de 24k (estimativa)**. Eles vêm só da biblioteca do espaço de trabalho, seguem os mesmos limites de uma resposta de verdade (fixados em um quarto do espaço, instruções cortadas em 4.000 tokens, memória em 1.500) e deixam de fora o tamanho dos resumos, extratos e transcrições das reuniões e da própria pergunta, então a contagem real pode ser maior. Depois da primeira pergunta, são os do próprio chat.

O mesmo gráfico, para o espaço de trabalho como um todo, fica na parte de baixo da Biblioteca, com as mesmas camadas e caixas.

## Citações {#citations}

As fontes aparecem como tags `[S1]`, `[S2]` na resposta. Clique em uma, ou abra **N fontes** abaixo da resposta, para ver cada fonte com o tipo (**Reunião**, **Documento**, **Arquivo da pasta** ou **Ponto de discussão**), o título, o momento na reunião (por exemplo "Weekly sync em 12:41") e um trecho curto.

- Uma reunião abre na aba **Transcrição** na linha que estava sendo dita naquele momento (a linha mais próxima que começou naquele momento ou antes), e a linha fica marcada por um instante. Uma fonte sem horário abre a reunião no topo.
- Um documento abre a Biblioteca e marca a linha dele.
- Um arquivo em uma pasta abre uma caixa pequena com o caminho dele e **Abrir pasta**, que mostra o arquivo no seu gerenciador de arquivos (nomes com espaços, vírgulas ou acentos funcionam).
- Um ponto de discussão abre o editor dele.

Uma tag só pode apontar para algo que realmente foi enviado ao modelo. O NexQ remove qualquer tag que o modelo invente. O texto das suas reuniões e arquivos é entregue ao modelo como dados, e o modelo é instruído a não seguir instruções que apareçam dentro dele.

Um item sem nome utilizável aparece como **Item removido**, nunca como um código.

Abrir um item pelo painel de contexto (**Abrir**) funciona do mesmo jeito, e uma reunião abre no momento dela ali também.

## Guarde uma resposta {#keep-an-answer}

Abaixo de cada resposta:

- **Copiar** copia a resposta sem as tags de fonte
- **Perguntar a outro modelo** faz a mesma pergunta de novo com um modelo que você escolher
- **Salvar na biblioteca** mostra a resposta em uma caixa que você pode editar e a salva como um documento neste espaço de trabalho, para que respostas futuras possam usá-la. Ela é mantida como está: código, links e HTML ficam, e só os caracteres ocultos são removidos (até 100.000 caracteres). Se algo precisou ser removido, a caixa é limpa primeiro, diz quantos caracteres ocultos saíram, e nada é salvo até você ler e clicar em **Salvar** de novo
- **Adicionar às instruções** mostra a resposta em uma caixa que você pode editar (até 4.000 caracteres) como texto simples. Links, imagens, HTML e caracteres ocultos não são mantidos. Se algo precisou ser removido, a caixa é limpa e diz o quê, por exemplo "Removido: 2 tags HTML, o endereço do link https://...", e nada é adicionado até você ler e clicar em **Adicionar às instruções** de novo. O NexQ adiciona exatamente o texto da caixa depois das suas instruções, separado por uma linha, e a caixa de diálogo oferece **Desfazer**, que devolve as instruções como estavam. Pense antes de confirmar: a IA segue as instruções em todas as respostas seguintes

Tanto **Salvar na biblioteca** quanto **Adicionar às instruções** são recusados com "Esta resposta usou material que não faz mais parte deste espaço de trabalho, então não pode ser salva. Pergunte de novo." quando algo que a resposta usou saiu do espaço de trabalho.

## Quando algo que uma resposta usou sai do espaço de trabalho {#when-something-an-answer-used-leaves-the-workspace}

O alcance do espaço de trabalho pode mudar enquanto uma resposta é escrita ou depois dela: você move uma reunião para outro espaço de trabalho, a exclui, tira um arquivo ou uma pasta, esquece um item de memória, desativa **Usar também Geral** ou deixa uma reunião fora do chat. O NexQ confere isso no banco de dados, então não importa qual janela fez a mudança.

- **Uma resposta em andamento para.** Ela mostra "Algo que esta resposta usou foi movido para fora deste espaço de trabalho, então ela foi interrompida." com **Perguntar de novo** e **Dispensar**. O texto, as fontes e os cartões de ferramentas dela são descartados, e só a sua pergunta permanece.
- **Uma resposta salva que se apoia nesse material não é enviada de novo ao modelo** como parte da conversa, e não pode ser salva na biblioteca nem adicionada às instruções. A resposta continua na tela, e a fonte dela aparece como removida.
- **Os resumos condensados** do chat que podem citar o material são descartados.

Se o NexQ não consegue ler o que um chat pode usar, ele trata tudo como não permitido.

## Provedores {#providers}

O chat pode usar qualquer provedor que você tenha configurado. Ele não usa o que responde às perguntas ao vivo, então um chat pode usar o Codex enquanto a reunião roda no Claude. Se o provedor falhar, o NexQ mostra o que falhou e oferece **Abrir configurações de provedores**, **Escolher outro modelo** e **Tentar novamente**. Ele nunca troca por outro provedor por conta própria.

| Provedor | Encontra | Ferramentas |
|----------|-------|-------|
| Ollama, LM Studio, um servidor personalizado, OpenAI, Anthropic, Gemini, Groq, OpenRouter | Trechos que o NexQ encontrou. Um modelo que sabe usar ferramentas também procura por conta própria com as ferramentas somente de leitura do NexQ (listar reuniões, pesquisar, ler uma transcrição, um arquivo ou um resumo) em 1, 3 ou 6 rodadas (**Enxuta**, **Equilibrada**, **Profunda**). Um modelo sem ferramentas recebe, no lugar, uma etapa extra de palavras de busca | Nenhuma. Se o espaço de trabalho tem ferramentas (servidores MCP), a caixa diz que o modelo não pode usá-las |
| Claude (assinatura) | Trechos, e também pode abrir arquivos nas pastas do espaço de trabalho e arquivos de reuniões | As ferramentas somente de leitura rodam. As ferramentas que poderiam alterar algo perguntam antes (veja abaixo) |
| Codex, Antigravity (assinaturas) e OpenCode (beta) | Trechos, e também as mesmas pastas e arquivos de reuniões, lidos pela ferramenta de notas somente de leitura do próprio NexQ | As ferramentas que poderiam alterar algo ficam desativadas, e a caixa diz isso. As ferramentas somente de leitura ainda rodam |

Com uma assinatura, um chat pode abrir arquivos nas pastas do espaço de trabalho pelas Fontes pessoais. Também pode ler as reuniões que você incluiu, que o NexQ escreve como arquivos de texto simples em uma pasta privada para aquele chat. Só aquele chat pode ler a pasta. Ela é excluída quando a sessão do chat se encerra e quando o NexQ inicia. As ferramentas de arquivo do Claude ficam limitadas a essas pastas, e ferramentas de shell, de edição de arquivos e de web nunca rodam em um chat.

Enquanto uma reunião está em andamento, o chat do espaço de trabalho continua funcionando, mas as respostas se alternam uma de cada vez para que as respostas ao vivo continuem rápidas. Se uma resposta ao vivo precisa do servidor local (Ollama, LM Studio ou um servidor personalizado local) que um chat está usando, a resposta do chat é interrompida com **Uma resposta ao vivo teve prioridade**. Clique em **Tentar novamente** quando a reunião estiver tranquila.

## Aprovação de ferramentas {#tool-approval}

Perguntar antes de executar uma ferramenta funciona com o Claude (assinatura), versão 2.1.328 ou mais nova. Com um Claude mais antigo, ou quando o NexQ não consegue ler a versão dele, as ferramentas que perguntariam ficam desativadas, e a linha abaixo da caixa as lista com o motivo, por exemplo "não consegue perguntar antes de executar uma ferramenta; atualize para a 2.1.328 ou mais nova".

Uma ferramenta roda sem perguntar apenas quando todas estas condições são verdadeiras:

- Você a permitiu em **Configurações > Fontes pessoais**
- O servidor dela a marca como somente leitura
- O nome dela não soa como se alterasse coisas (adicionar, enviar, editar, excluir)
- Ela não está marcada como destrutiva

Todo o resto pergunta. Um cartão mostra **O modelo quer executar** a ferramenta em um servidor, com os argumentos exatos (**Mostrar argumentos**). Você escolhe:

- **Permitir uma vez**, que executa essa chamada
- **Negar**

Se você não responder, a chamada é negada depois de **60 segundos** (o cartão diz "Sem resposta em 60 segundos, então foi negado."). Não existe "permitir sempre". Um cartão pertence à resposta que perguntou: se nenhuma resposta está sendo escrita quando uma ferramenta pergunta (por exemplo, uma resposta interrompida), a chamada é recusada e nada é perguntado. Uma chamada recusada é citada com a resposta, por exemplo "CRM: send_mail não foi executado: ..." com o motivo. Se a ferramenta está desativada, o motivo diz isso ("send_mail está desativada para este servidor. Ative-a em Configurações > Fontes pessoais.") e **Abrir Fontes pessoais**, ao lado, leva você até lá. As ferramentas cujos nomes sugerem que alteram algo começam desativadas. Os valores sob nomes como `password` ou `api_key` ficam ocultos, e os caracteres ocultos são mostrados como `\u{...}`. Se os argumentos foram cortados ou ocultados, o cartão diz isso, e **Negar** é o botão em destaque.

## O que sai do seu PC {#what-leaves-your-pc}

- **A pesquisa e a indexação acontecem no seu PC.** Adicionar um arquivo, criar o índice e encontrar trechos não enviam nada a lugar nenhum. Uma reunião mantida fora da IA nunca é enviada, nem em um chat nem em um resumo automático.
- **Quando você pergunta,** o NexQ envia ao provedor que você escolheu para aquele chat: a sua pergunta, as instruções do espaço de trabalho, a memória salva, os trechos, resumos, extratos ou arquivos escolhidos para esta resposta e a conversa recente (quando uma conversa fica longa, as trocas mais antigas também vão para o mesmo modelo para serem condensadas). Com o Ollama ou o LM Studio no seu PC, isso fica no seu PC. Com um provedor na nuvem, vai para esse provedor. Com um **Servidor personalizado**, vai para onde esse servidor roda.
- **Com uma assinatura,** a CLI também envia ao seu provedor o que ela mesma lê: arquivos das pastas do espaço de trabalho, arquivos de reuniões e os resultados das ferramentas que você permitiu.
- **As pastas que você removeu da Biblioteca** não são pesquisadas. Veja [Espaços de trabalho](workspaces.md#folder-text-search).
- **Outros espaços de trabalho** nunca são incluídos: nem as reuniões, nem os chats deles. Tudo o que você deixou fora de um chat continua fora.
- **Os seus chats** ficam guardados no banco de dados do NexQ no seu PC, com as fontes e a contagem de tokens de cada resposta. Excluir um chat ou o espaço de trabalho dele os remove.

## Dicas {#tips}

- **Pergunte sobre uma coisa de cada vez.** Uma pergunta estreita encontra trechos melhores que uma ampla.
- **Use a Enxuta para consultas rápidas** e a **Profunda** para perguntas como "o que mudou no último mês?".
- **Fixe o único documento que importa** (um briefing, um contrato) para que ele esteja sempre diante do modelo.
- **Confira as fontes.** Se uma resposta estiver errada, a lista de fontes mostra o que o modelo viu.

## Próximos passos {#next-steps}

- [Espaços de trabalho](workspaces.md): o que um espaço de trabalho guarda e compartilha
- [Notas ao vivo e o briefing](live-notes-and-brief.md): ajuda durante a própria chamada
- [Guia de provedores de IA](ai-providers.md): escolhendo um provedor para o chat
- [Assinatura do Claude](claude-subscription.md#personal-sources): pastas de notas e ferramentas
