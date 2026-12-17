---
sourceHash: 33b321e73f4b
sidebarLabel: Notas ao vivo e briefing
description: Notas ao vivo e briefing do NexQ: uma página de tópicos, decisões e tarefas durante a reunião e uma folha com o que o seu espaço de trabalho sabe do assunto.
---

# Notas ao vivo e o briefing {#live-notes-and-the-brief}

Dois auxiliares podem trabalhar ao lado das respostas ao vivo durante uma reunião. Os dois ficam **desativados até você ativá-los**.

- As **notas ao vivo** escrevem uma página organizada de tópicos, decisões, tarefas e perguntas enquanto você fala.
- O **briefing** mantém uma folha curta do que o seu espaço de trabalho já sabe sobre o assunto em discussão agora, para que as respostas ao vivo possam usá-la.

Eles rodam em um modelo próprio, com o próprio limite, e nunca atrasam nem bloqueiam uma resposta ao vivo.

## Pré-requisitos {#prerequisites}

- Um provedor de LLM configurado ([Guia de provedores de IA](ai-providers.md))
- Para o briefing, um [espaço de trabalho](workspaces.md) com algo dentro: reuniões passadas, documentos, uma pasta que você permitiu, pontos de discussão

## Mostre os painéis {#show-the-panels}

Os dois são painéis na janela da reunião. Ficam ocultos no layout padrão. Escolha **Layout > Painéis > Notas ao vivo** (ou **Briefing**), ou escolha o layout **Notas**, que os coloca lado a lado à direita ([Layout da janela da reunião](meeting-layout.md)). Ocultar o painel não interrompe as notas nem o briefing.

## Notas ao vivo {#live-notes}

### Ative-as {#turn-them-on}

1. Abra o painel **Notas ao vivo** em uma reunião em andamento.
2. Em **Ativar para**, escolha **Esta reunião** ou **Todas as reuniões**.
3. Clique em **Ativar as notas**.

Antes de você ativá-las, o painel diz qual modelo elas vão usar, por exemplo **Automático, usa Ollama · llama3.2 (active model)**.

**Esta reunião** desativa as notas de novo quando a reunião termina. **Todas as reuniões** as inicia em cada reunião nova.

Você também pode usar a chave **Fazer notas ao vivo** em **Configurações > Notas ao vivo e briefing**. Para parar as notas da reunião em que você está, escolha **Parar as notas desta reunião** no menu **...** do painel.

### O que você recebe {#what-you-get}

Uma página, não um chat. Ela é organizada assim:

- **Tópicos** como títulos, cada um com a hora em que começou
- Uma linha de resumo sob um tópico, quando há uma
- Linhas de nota, **Decisão**, **Tarefa** e **Pergunta**, cada uma marcada do seu jeito (não só pela cor)
- Pessoas, lugares, organizações, datas e números em destaque. **Colorir pessoas e lugares** liga ou desliga a cor. As datas e os números aparecem em negrito de qualquer forma

Clique em um horário para ir àquele momento da transcrição.

### Deixe-as do seu jeito {#make-them-yours}

Você pode editar qualquer linha. Clique nela e pressione `Enter` (ou `F2`) para editar, `P` para fixá-la, `Delete` para removê-la. O menu **...** de uma linha tem **Editar**, **Fixar**, **Adicionar uma linha abaixo**, **Copiar como Markdown**, **Ir para ... na transcrição** e **Excluir**. Você pode mudar uma linha entre **Nota**, **Decisão**, **Tarefa** e **Pergunta**. **Desfazer**, na parte de baixo, desfaz a sua última alteração.

O NexQ nunca altera nem remove uma linha que você editou ou fixou. Ele só mexe nos dois últimos tópicos, faz no máximo 12 alterações em uma atualização e limita o tamanho de uma linha.

### Quando elas são atualizadas {#when-they-update}

Com **Atualizações** em **Automáticas** (o padrão), o NexQ atualiza as notas:

- Depois de cerca de 100 palavras novas e uma pausa curta de 2 segundos, e pelo menos 20 segundos depois da última atualização
- Depois de 90 segundos sem atualização, se pelo menos 15 palavras novas estiverem esperando
- Quando você clica em **Atualizar agora** ou pressiona `N` na janela da reunião
- Quando a reunião termina, mais uma vez, até o que sobrou estar coberto ou até uns 20 segundos serem usados. Isso nunca atrasa o encerramento da reunião

Nada roda no silêncio, e só uma atualização roda por vez. Se uma resposta ao vivo está sendo escrita, as notas esperam.

**Manuais** (ou **Atualizar só quando eu pedir** no menu **...**) nunca rodam sem você pedir, e isso inclui o fim da reunião. O fim só marca o que nunca foi enviado (as notas então dizem **Não atualizado automaticamente**), e **Atualizar notas** e **Continuar** trabalham a partir da transcrição salva, como em qualquer outra reunião encerrada, em um só clique.

**Como as notas terminaram.** Quando a reunião acaba, o painel e a aba **Notas** da reunião dizem como as notas terminaram, com um título e uma frase:

| Título | Frase |
|---------|----------|
| **Concluído** | As notas cobrem a chamada inteira. |
| **Parou no limite** | As notas pararam no limite que você definiu. |
| **Parou por um erro** | As notas pararam por causa de um erro (o erro vem a seguir). |
| **Parou por um limite de uso** | As notas pararam porque o limite de uso do seu plano foi atingido. |
| **Pausado** | As notas estavam pausadas quando a reunião terminou. |
| **Não atualizado automaticamente** | As notas estavam no modo manual, então não foram atualizadas sozinhas. |
| **Parou antes do fim** | A última atualização ficou sem tempo. |
| **Parado** | Você parou as notas, ou as desativou, antes de a reunião terminar. |
| **Interrompido** | O NexQ foi fechado antes de as notas terminarem. |
| **Nada a anotar** | As notas leram a chamada inteira e não encontraram nada para anotar. (A página de notas então diz **Nada a anotar** em vez de ficar vazia.) |
| **Parou por outra reunião** | As notas pararam porque outra reunião começou (enquanto elas estavam sendo atualizadas). |

**Não coberto.** O NexQ descobre, a partir do que foi salvo, qual parte da chamada nunca chegou às notas, então isso é conhecido seja qual for o motivo do fim (mesmo que o NexQ tenha sido fechado no meio). O painel e a aba dizem isso, por exemplo **Não coberto: de 2:00 a 40:00**.

**Atualizar notas** cobre essa parte. Um clique faz quantas atualizações forem necessárias sobre a transcrição salva, até tudo estar coberto, o limite ser atingido ou uma atualização falhar (no máximo uns 10 minutos no total). Se as notas terminaram no limite, **Continuar** aumenta o limite na quantidade das suas configurações e depois cobre o resto no mesmo clique. Esses dois botões também aparecem depois da reunião, na aba **Notas**. Enquanto a atualização trabalha, entre as passadas também, o estado continua **Fazendo anotações** e nenhum botão é oferecido. Ela diz por que não pode rodar quando é o caso: outra reunião está ao vivo (ela nunca compete com uma reunião ao vivo: é recusada enquanto outra reunião está ao vivo, e uma atualização em andamento para na hora quando uma reunião nova começa, dizendo **Parou por outra reunião**), não há notas, não há nada novo para acrescentar, o limite foi atingido, ou a transcrição salva não tem nada naquela parte (o aviso **Não atualizado**). Excluir a reunião, ou parar as notas, interrompe uma atualização em andamento. No fim de uma reunião ao vivo, depois de três falhas, o NexQ faz uma última tentativa limitada, a menos que a causa não possa mudar tentando de novo (sem chave) ou seja um limite do plano.

O painel diz o que está fazendo, em palavras:

| O que ele diz | Significado |
|--------------|---------|
| **Desativado** | As notas não estão ativadas |
| **Aguardando fala** | Ativadas, ainda sem nada dito |
| **Ativado** | Ativadas, entre atualizações. No modo automático há uma contagem regressiva, por exemplo "próxima atualização em 12 s" |
| **Fazendo anotações** | Uma chamada ao modelo está em andamento |
| **Aguardando você**, clique em Atualizar agora | Modo manual |
| **Pausado** | Pausadas por você, no limite ou por um limite do plano |
| **Parado** | Paradas por você, ou depois de falhas repetidas |

Os botões seguem o estado. **Atualizar agora** (também `N`) fica esmaecido enquanto uma chamada roda. **Pausar** e **Retomar** pausam e continuam as notas. Depois de **Parar as notas desta reunião**, **Recomeçar as notas** as inicia de novo. Um botão que não pode fazer nada no momento não é mostrado. Um comando sem reunião em andamento diz isso em vez de não fazer nada.

### Modelo, detalhe e idioma {#model-detail-and-language}

Em **Configurações > Notas ao vivo e briefing**, ou em **Modelo, nível de detalhe e limite** no menu do painel:

| Configuração | Opções |
|---------|---------|
| **Modelo** | **Automático**, que nomeia o modelo que vai usar, ou qualquer provedor, modelo e esforço que você escolher |
| **Atualizações** | **Automáticas** ou **Manuais** |
| **Nível de detalhe** | **Breve**, **Padrão** ou **Detalhado** |
| **Idioma das notas** | **O idioma da reunião**, ou um de 12 idiomas |
| **Limite por reunião** | 30k, 60k, 120k, 240k ou 500k tokens |

O **Automático** funciona assim, e é calculado de novo antes de cada execução, então um provedor para o qual você troque, ou uma lista de modelos que chegue depois, vale para a próxima execução (não para uma que já esteja rodando). Com uma assinatura (Claude, Codex ou Antigravity) ou o OpenCode (beta), ele usa o nível rápido da CLI. Com a OpenAI, a Anthropic, o Gemini ou o Groq, ele pega o primeiro modelo pequeno de uma lista curta (um modelo nano, mini, Haiku, Flash ou Llama 8B, por exemplo) que a lista de modelos do próprio provedor contenha. Essa lista é buscada em segundo plano, no máximo uma vez por dia, com a sua chave, e nunca durante uma resposta ao vivo. Até ela chegar, ou quando nada da lista curta é oferecido, ele usa o seu modelo ativo e diz isso ("active model"). Com o OpenRouter, ele usa os preços que o OpenRouter lista: entre os modelos de chat de texto com pelo menos 32k tokens de espaço, ignorando os gratuitos a menos que o seu modelo ativo seja gratuito, ele pega o modelo de menor preço da lista curta, em que ler conta quatro vezes mais que escrever. Com o Ollama, o LM Studio ou um servidor personalizado, ele sempre usa o seu modelo ativo, então ali não sai mais barato. O rótulo diz **(cheapest)** só quando a escolha é o primeiro modelo da lista curta (ou, no OpenRouter, nada elegível custa menos), e **(small model)** nos outros casos. Para usar um modelo específico, escolha-o você mesmo. O briefing e as sugestões de memória seguem a mesma regra.

Se o seu modelo Automático passa do Ollama ou do LM Studio (um modelo no seu PC) para um provedor online, por exemplo porque você trocou de provedor nas Configurações, uma linha diz **As notas agora usam (provedor) (online).** com **Dispensar**, para você saber que a transcrição agora sai do seu PC. O briefing diz o mesmo. Ela aparece uma vez por mudança, até você dispensá-la.

Se o modelo não consegue responder (sem chave, limite do plano, servidor fora do ar), o NexQ não troca por outro. Um limite do plano mostra **Notas pausadas** com o motivo e **Tentar novamente**. Três falhas seguidas mostram **Notas paradas** com o motivo. Os dois oferecem **Alterar modelo**, e **Tentar novamente** ou **Recomeçar as notas**. O NexQ também consegue ler notas de um modelo local pequeno que responde em linhas simples em vez de saída estruturada, e descarta o que não consegue ler.

### Custo e limite {#cost-and-the-limit}

As notas usam os tokens do seu provedor, então custam o que o seu provedor cobra por eles. O NexQ mantém cada pedido pequeno: envia as linhas novas da transcrição e um resumo curto das notas até agora, não a reunião inteira de novo. Ele conta os tokens que o provedor informa como entrada nova mais a saída (ou uma estimativa quando o provedor não informa). O rodapé mostra isso, por exemplo **12k de 120k tokens**.

O limite padrão é de **120k tokens** por reunião. Quando as notas o atingem, elas pausam e o painel pergunta:

> **Continuar fazendo anotações?** As notas usaram 120k tokens, o limite que você definiu. Continuar acrescenta mais 120k.

Escolha **Continuar** para seguir (ele acrescenta a mesma quantidade de novo) ou **Parar** para ficar com as notas que você tem. Nada mais é enviado até você escolher. Escolha um limite menor em **Limite por reunião** se quiser um teto mais apertado. Um limite novo vale na hora: aumentá-lo acima do que foi usado deixa as notas que pararam no limite continuarem, e diminuí-lo abaixo as para.

Com uma assinatura do Claude, do Codex ou do Antigravity, as notas usam o seu plano em vez de dinheiro, e um limite do plano as pausa com o motivo. O OpenCode (beta) usa a conta ou a chave do provedor que você escolheu nele.

### Capítulos {#chapters}

Os **tópicos** das suas notas também são os **capítulos** da reunião. Os capítulos não precisam de nenhuma chamada extra ao modelo nem de configuração: eles seguem os títulos de tópico das notas ao vivo. Com as notas desativadas, uma reunião não tem capítulos.

- **Na transcrição ao vivo**, um capítulo aparece como uma linha fina com o horário de início e o título, antes da primeira linha dita depois que ele começou. Um tópico renomeado nas notas é renomeado aqui, e um que você exclui das notas some da transcrição.
- **Em uma reunião salva**, os capítulos são marcados na forma de onda do áudio como linhas tracejadas e, nas exportações por cenário, viram seções com as linhas ditas em cada uma: **Topics Covered** nas Notas de estudo (Aula) e **Agenda Items** na Ata da reunião (Reunião de equipe). Eles são salvos quando as notas terminam, no fim da reunião, então uma reunião cujas notas foram interrompidas (NexQ fechado no meio) não guarda nenhum.
- **Para outros aplicativos**, a ferramenta `get_meeting` de [Conectar aplicativos de IA](other-ai-apps.md) lista os capítulos de uma reunião com os horários de início e fim.

Um capítulo termina onde o próximo começa. Se você remove a transcrição de uma reunião com a [retenção](configuration.md#keeping-recordings-and-transcripts), os capítulos dela continuam.

### Guarde e exporte {#keep-and-export}

As notas são salvas conforme você avança, com a reunião. Abra uma reunião passada e use a aba **Notas**: ela mostra a mesma página, editável, com **Copiar como Markdown** e **Salvar como arquivo** (um arquivo `.md`). No painel ao vivo, **Copiar tudo como Markdown** está no menu **...**.

### Notas nas suas respostas {#notes-in-your-answers}

As respostas de **Recapitulação** e **Acompanhamento** levam um resumo curto das notas até agora, de uns 700 tokens no máximo, como dados de referência. As outras ações não. Uma resposta ao vivo nunca espera pelas notas.

### O que as notas veem {#what-notes-see}

As notas ao vivo leem **só a transcrição**: as linhas novas com o horário e o falante, e as notas até agora. Elas nunca leem os seus documentos, pastas, ferramentas, memória nem pontos de discussão, e não usam o espaço de trabalho de forma alguma. A transcrição vai para o modelo que você escolheu para as notas. Um modelo local a mantém no seu PC.

## O briefing {#the-brief}

### Ative-o {#turn-it-on}

O briefing é ativado **por espaço de trabalho**, e essa é a única chave dele. No painel **Briefing**, clique em **Ativar o briefing**. Antes de você fazer isso, o painel diz qual modelo ele vai usar. Daí em diante ele começa em toda reunião desse espaço de trabalho. **Desativar o briefing**, no menu **...** do painel, o desativa para o espaço de trabalho. O briefing fica desativado em um espaço de trabalho até você fazer isso. Não é uma chave de ativar e desativar nas Configurações: **Configurações > Notas ao vivo e briefing** só guarda o modelo e o limite dele.

### O que você recebe {#what-you-get-1}

Uma folha curta que acompanha a conversa:

- **Em discussão agora**: o assunto em discussão e a idade da folha (por exemplo "há 12 s"). Abaixo dele, uma linha com o ponto a lembrar, quando há um.
- Até **3 fatos** do seu espaço de trabalho. Cada fato tem uma cor e um ícone para a origem: uma reunião passada (azul), um documento (violeta), um arquivo da sua pasta (âmbar) ou um ponto de discussão (verde). Valores, datas e porcentagens aparecem em negrito, e também uma pequena introdução antes de dois-pontos.
- Sob cada fato, um **chip de fonte**. Clique nele para abrir de onde o fato veio, na janela principal:
  - uma **reunião** abre no momento citado (o chip mostra o horário, como 1:05)
  - um **documento** abre a Biblioteca com a linha dele marcada
  - um **arquivo em uma pasta** mostra esse arquivo, com um botão para abrir a pasta dele
  - um **ponto de discussão** abre no editor de pontos de discussão
- **Perguntar sobre isto**, para perguntar ao assistente sobre o assunto com os fatos dele, e **Fixar**, para manter o assunto no topo e aberto depois que a conversa segue adiante
- **Assuntos anteriores**: cada assunto que já acabou, recolhido em uma linha. Clique nela para abri-lo. Os últimos 30 ficam guardados durante a reunião.

Nada é cortado na tela: um fato, assunto ou nome de fonte longo quebra em mais linhas, e a folha guarda o texto inteiro. Só um texto de cerca de 1.000 caracteres ou mais é cortado, e então termina com reticências (...); passar o mouse diz isso, e a fonte dele tem o resto. (As respostas ao vivo recebem uma forma mais curta de cada linha, então o tamanho do que você vê não muda o que elas custam.) Passe o mouse sobre um chip de fonte para ver o nome completo, o que ela é e o que um clique faz.

Uma fonte da qual o NexQ não guardou a origem aparece como um rótulo simples tracejado, não como um botão, e a ajuda ao passar o mouse diz por quê.

Abrir uma fonte traz a janela principal e oculta a janela da reunião; o botão **Voltar para a reunião** no topo da janela principal traz a reunião de volta. Com **Ocultar no compartilhamento de tela** ativado durante uma reunião, a janela principal nunca é mostrada a partir do briefing: a fonte fica pronta ali, você recebe uma mensagem e pode abri-la depois da reunião.

Se a folha está antiga demais para as respostas, a idade dela diz isso ao passar o mouse e o botão **Atualizar** no topo ganha destaque.

Se nada no espaço de trabalho combina, o painel diz "Ainda não há nada sobre isso no seu espaço de trabalho".

Um fato só aparece se citar um trecho que realmente foi enviado ao modelo e se os nomes e números dele estiverem nesse trecho. Quando o assunto muda, a folha antiga é ocultada na hora ("A folha antiga está oculta para que as respostas não a usem.") e uma nova é preparada.

**As respostas ao vivo a usam.** Toda resposta ao vivo leva a folha mais nova quando ela tem menos de 4 minutos e pertence à configuração atual do espaço de trabalho. As respostas nunca esperam por ela. O painel diz **As respostas usam este briefing enquanto ele estiver recente**, ou **Antigo demais para as respostas. Atualize para usá-lo de novo.** Se você muda o que a reunião usa, a folha é limpa.

### Como funciona {#how-it-works}

1. A cada cerca de 30 segundos de fala, o NexQ pesquisa o espaço de trabalho **no seu PC**. É uma busca por palavras-chave nas reuniões passadas, nos documentos, nas pastas da Biblioteca ([Pastas](workspaces.md#folder-text-search)), nos pontos de discussão marcados como contexto de IA e na memória salva do espaço de trabalho. Ela não faz nenhuma chamada ao modelo.
2. Ele pede uma folha nova ao modelo só quando metade dos principais trechos mudou, o assunto mudou ou você clica em **Atualizar**, e nunca com mais frequência que a cada 45 segundos. Envia cerca de 2.500 tokens de trechos, a transcrição recente, a sua memória salva, as instruções do espaço de trabalho e as notas ao vivo da reunião, se houver.
3. O modelo escreve a folha em no máximo 350 tokens.

**Pausar** e **Retomar** pausam e continuam o briefing, e **Atualizar** faz uma folha nova agora (esmaecido enquanto uma está sendo feita). Se ele parou, **Recomeçar** o inicia. Um botão que não pode fazer nada no momento não é mostrado. O estado é dito em palavras: **Desativado**, **Aguardando fala**, **Ativado** (com "próxima atualização em 12 s" entre as chamadas), **Verificando o espaço de trabalho** (uma chamada em andamento), **Pausado** ou **Parado**. Enquanto ainda não há folha, o painel diz **Ainda não há nada para mostrar**.

### Modelo e limite {#model-and-the-limit}

**Modelo e limite**, no menu **...** do painel, ou **Configurações > Notas ao vivo e briefing**, definem o modelo (**Automático** nomeia o modelo que usa, pela [mesma regra das notas](#model-detail-and-language)) e o **Limite por reunião**: 30k, 60k, 120k (o padrão) ou 240k tokens. Um limite novo vale na hora. Um briefing usa uns 60k tokens por hora de conversa, então o padrão cobre cerca de duas horas.

Quando o limite é atingido, o briefing pausa e diz **Limite de tokens atingido**, com **Continuar** (acrescenta a mesma quantidade) ou **Parar**. Se o modelo falhar, o painel dá o motivo e oferece **Alterar modelo** e, quando possível, **Tentar novamente**. Ele nunca troca por outro provedor por conta própria.

O briefing não pode ser exportado, já que existe só para o momento ao vivo.

### O que o briefing envia {#what-the-brief-sends}

A transcrição recente, os trechos encontrados no espaço de trabalho para este assunto, a sua memória salva, as instruções do espaço de trabalho e as notas ao vivo da reunião vão para o modelo que você escolheu para o briefing. Só o espaço de trabalho da própria reunião, e o que ele também usa, é pesquisado. O briefing nunca abre arquivos por conta própria. Os arquivos que parecem segredos (nomes como `.env`, `*.key`, ou que contenham `credential`, `secret`, `token` ou `password`) nem chegam a ser indexados.

## Privacidade num relance {#privacy-at-a-glance}

| | Notas | Briefing |
|---|-------|-------|
| Envia ao modelo | As linhas da transcrição e as notas até agora | A transcrição, trechos do espaço de trabalho, a memória salva, as instruções do espaço de trabalho, as notas ao vivo |
| Lê o espaço de trabalho | **Nunca** | Sim, só o espaço de trabalho da reunião e o que ele usa |
| Roda | No modelo que você escolher, com a sua chave ou o seu plano | O mesmo |
| Desativado por padrão | Sim | Sim |
| Pode usar um modelo local | Sim | Sim |

## Dicas {#tips}

- **Comece com Automático e Padrão.** Com uma assinatura, esse é o nível rápido. Com os principais provedores de API, é um modelo pequeno assim que a lista do seu provedor é conhecida, e com servidores locais é o seu modelo ativo. O painel nomeia o modelo antes de você ativar qualquer coisa, então você vê quanto vai custar.
- **Use um modelo local para as notas** se você não quer que a conversa saia do seu PC. Ele pode ser mais lento em uma reunião longa.
- **Ative o briefing nos espaços de trabalho que têm muito material**, como um cliente com quem você já conversou muitas vezes.
- **Pressione N antes do fim** se quiser as notas até o último minuto. No modo automático, uma atualização final roda de qualquer jeito quando você encerra a reunião. No modo manual, não.

## Próximos passos {#next-steps}

- [Layout da janela da reunião](meeting-layout.md): coloque os painéis onde quiser
- [Espaços de trabalho](workspaces.md): o que o briefing pesquisa
- [Chat do espaço de trabalho](workspace-chat.md): faça perguntas depois da reunião
- [Guia de provedores de IA](ai-providers.md): escolha o modelo para as notas e o briefing
