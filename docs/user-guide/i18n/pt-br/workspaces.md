---
sourceHash: e3d8a35ef5af
sidebarLabel: Espaços de trabalho
description: Espaços de trabalho do NexQ: um lugar para as reuniões, chats e arquivos de cada trabalho, cliente ou curso. Crie, duplique, arquive e controle o que a IA lê.
---

# Espaços de trabalho {#workspaces}

Um espaço de trabalho é um lugar com nome para as reuniões, os chats e os arquivos de um trabalho, cliente ou curso. Cada um mantém as próprias reuniões e os próprios chats. O que a IA pode ler em uma reunião ou em um chat depende do espaço de trabalho a que ele pertence, então os documentos de um cliente não aparecem nas respostas de outro.

## Pré-requisitos {#prerequisites}

- O NexQ instalado e em execução ([Primeiros passos](getting-started.md))
- Mais nada. Você já tem um espaço de trabalho, chamado **Geral**

## A tela principal {#the-main-screen}

O lançador abre nos seus espaços de trabalho. Ele tem três partes:

- **A lista à esquerda.** Seus espaços de trabalho e, depois, as reuniões do que está aberto, com uma caixa de pesquisa que procura **Aqui** ou **Em todo lugar**. Cada espaço de trabalho tem uma pequena marca de forma de onda na própria cor, para você distingui-los de relance.
- **O meio.** O nome do espaço de trabalho aberto, uma barra para cada reunião dele (mais alta significa uma reunião mais longa; clique em uma barra para abri-la; as 60 mais novas são barras individuais, e as mais antigas ficam reunidas em uma barra por mês, com um nome como "12 reuniões anteriores"), o botão **Iniciar reunião** e o [chat do espaço de trabalho](workspace-chat.md).
- **A Biblioteca à direita.** Os documentos, pastas e ferramentas que este espaço de trabalho usa, as instruções dele, os [pontos de discussão](talking-points.md) e a memória.

O quanto você vê depende da largura da janela:

| Largura | O que você vê |
|-------|--------------|
| 1100 px ou mais | As três partes lado a lado |
| 820 a 1099 px | A Biblioteca desliza para dentro quando você clica em **Biblioteca** (ou pressiona `Ctrl+Shift+Y`) |
| Menos de 820 px | A lista encolhe e mostra só as marcas. Passe o mouse sobre uma marca para ver o nome |

O lançador abre com 1180 por 740 pixels, ou 92 por cento da sua tela se ela for menor. Ele lembra o tamanho e o lugar, e a janela da reunião faz o mesmo.

## Leia reuniões passadas {#read-past-meetings}

Clique em uma reunião passada, ou coloque o foco na linha dela e pressione `Enter`. A reunião abre ao lado da lista, com a linha dela destacada. A Biblioteca fica oculta enquanto você lê. Escolha outra linha para trocar de reunião, ou use a seta de voltar no cabeçalho da reunião para retornar ao espaço de trabalho. Em janelas com menos de 820 px de largura, use o botão de reuniões à esquerda para trazer a lista.

Se você redimensionar a janela ou arrastar o divisor, o NexQ mantém no lugar, quando possível, a linha da transcrição selecionada ou o resultado de busca atual. Sem nada selecionado, ele usa uma linha perto do meio da transcrição visível.

## Geral {#general}

O **Geral** sempre existe. Ele não pode ser excluído nem arquivado. Antes de você criar outro espaço de trabalho, tudo o que você tem está nele.

## Crie um espaço de trabalho {#create-a-workspace}

1. Clique em **+** ao lado de **Espaços de trabalho** na lista, ou pressione `Ctrl+Shift+N`. **Novo espaço de trabalho**, na página **Todos os espaços de trabalho**, faz o mesmo.
2. Preencha o formulário:

| Campo | O que faz |
|-------|--------------|
| **Começar de** | **Em branco**, ou qualquer espaço de trabalho que você já tem (os arquivados vêm por último na lista). Escolher um preenche o formulário a partir dele e mostra **Trazer** (veja [Comece de outro espaço de trabalho](#start-from-another-workspace)) |
| **Nome** | Até 60 caracteres. Dois espaços de trabalho não podem ter o mesmo nome |
| **Cor** | Dá cor à marca dele. Serve só para distinguir os espaços de trabalho |
| **Para que serve** | Uma linha opcional (160 caracteres) mostrada abaixo do nome |
| **Instruções para a IA** | Como trabalhar aqui: quem são as pessoas, no que focar, o tom. Lidas em toda reunião e chat deste espaço de trabalho, depois das suas instruções gerais |
| **Inicia como** | O cenário que as reuniões usam quando você as inicia aqui. Deixe em **Nenhuma predefinição, usar a de costume** para usar o seu de costume |
| **Usar também Geral** | Deixa este espaço de trabalho usar também os arquivos e ferramentas do Geral. Desativado em um espaço de trabalho novo. A linha abaixo diz quantos arquivos e ferramentas o Geral tem |
| **Manter separado** | Isola este espaço de trabalho de todos os outros (veja [O que é compartilhado](#what-is-shared-between-workspaces)) |
| **Tornar padrão** | Faz deste o espaço de trabalho em que as reuniões começam quando você não escolheu um |

3. Clique em **Criar espaço de trabalho**. Ele abre na hora.

Para mudar qualquer um desses itens depois, clique em **Editar espaço de trabalho** no topo do espaço de trabalho, ou abra as **Configurações** pelo menu **...** da linha dele.

### O menu da linha {#the-row-menu}

Todo espaço de trabalho tem um menu **...** na lista e na página **Todos os espaços de trabalho**:

- **Configurações**
- **Fixar no topo** ou **Desafixar**
- **Tornar padrão**
- **Duplicar** (abre **Novo espaço de trabalho** já começado a partir deste)
- **Arquivar** ou **Trazer de volta**
- **Excluir**

**Ver todos** (acima da lista) abre **Todos os espaços de trabalho**, uma página com pesquisa, ordenação (**Minha ordem**, **Nome**, **Última atividade**, **Mais reuniões**), **Mover para cima** e **Mover para baixo** em **Minha ordem**, e uma chave para os espaços de trabalho arquivados.

Pressione `Ctrl+Shift+O` em qualquer lugar do lançador, ou clique no nome do espaço de trabalho no topo, para ir a outro espaço de trabalho digitando parte do nome.

## O espaço de trabalho padrão {#the-default-workspace}

Um espaço de trabalho é o padrão. Ele começa como o Geral. As reuniões vão para ele quando você as inicia sem escolher um espaço de trabalho:

- O atalho `Ctrl+M`
- O menu do ícone da bandeja
- O aviso de detecção de chamadas, a menos que você escolha outro espaço de trabalho ali

Quando você pressiona **Iniciar reunião** no lançador, uma caixa de diálogo de configuração abre primeiro. Ela sugere o espaço de trabalho que está aberto. De cima para baixo, ela tem:

1. **Espaço de trabalho** e, abaixo dele, **Usar também** (só quando você tem mais de um espaço de trabalho). Com mais de seis espaços de trabalho, **Espaço de trabalho** é um campo em que você pode pesquisar, em vez de uma fileira de botões
2. **Cenário**
3. **Modo de áudio**
4. **Gravar áudio**
5. **Lembrar estas configurações para a próxima vez**
6. **Iniciar reunião**

Quando você tem configurações lembradas, a caixa de diálogo abre compacta: uma linha de emblemas (o modo de áudio, o espaço de trabalho, o cenário) e um botão **Iniciar reunião**, com **Alterar configurações** para abrir a lista completa. O emblema do espaço de trabalho diz **Alterar**; clicar nele abre a lista completa. O aviso de detecção de chamadas tem um botão de espaço de trabalho pelo mesmo motivo.

O cenário vem do primeiro destes que se aplicar:

1. O que você escolheu para esta reunião
2. O **Inicia como** do espaço de trabalho
3. O seu de costume: o cenário que você lembrou com **Lembrar estas configurações para a próxima vez**, ou **Iniciar como** nas configurações de detecção de chamadas quando uma chamada começa a partir do aviso de detecção
4. O **Cenário ativo** nas Configurações, em Cenários de IA (Reunião de equipe até você escolher outro). É com ele que o `Ctrl+M` e a bandeja iniciam quando nada acima se aplica

Iniciar uma reunião nunca muda o **Cenário ativo**: uma reunião iniciada como Entrevista não faz da Entrevista o padrão da próxima.

Nada muda o cenário de uma reunião que já está em andamento.

Para mudar o padrão, escolha **Tornar padrão** em outro espaço de trabalho. O espaço de trabalho padrão não pode ser arquivado nem excluído até outro ocupar o lugar dele.

## Reuniões sem espaço de trabalho {#meetings-in-no-workspace}

**Um espaço de trabalho que não existe mais.** Se o espaço de trabalho em que uma reunião deve começar foi arquivado, excluído ou não pode ser lido, o NexQ não arquiva a reunião em outro lugar, porque isso usaria material que você não escolheu. A reunião começa **sem estar em nenhum espaço de trabalho** e não usa material de ninguém. Um aviso diz isso, e o botão de espaço de trabalho na janela da reunião mostra **Nenhum espaço de trabalho**. Escolha um nesse botão para arquivá-la. Até lá, ela também não pode usar outros espaços de trabalho.

**Sem espaço.** As reuniões sem espaço de trabalho ficam reunidas em **Sem espaço**: uma linha na lista à esquerda (com o número delas) e uma linha na página **Todos os espaços de trabalho**. As duas só aparecem quando há pelo menos uma. A página as lista, da mais nova para a mais antiga, com uma caixa de pesquisa quando há mais de cinco. **Arquivar em…** em uma reunião a move para um espaço de trabalho que você escolher, e **Arquivar todas em…** move todas para um espaço de trabalho. Arquivar é o movimento normal, então segue [as regras para mover uma reunião](#move-a-meeting).

## O que há em um espaço de trabalho {#what-is-in-a-workspace}

O painel **Biblioteca** lista o que a IA pode usar neste espaço de trabalho. Cada linha mostra o nome que você deu, o tipo (**Documento**, **Pasta** ou **Ferramenta**) e o estado em palavras.

### Adicione documentos {#add-documents}

Clique em **Adicionar** no topo da Biblioteca, ou use **Escolher arquivos** abaixo da lista. Você também pode soltar arquivos na janela. O NexQ lê arquivos PDF, de texto, Markdown, Word e Excel (`.xlsx`). Um arquivo que você adiciona aqui pertence a este espaço de trabalho. **Colar texto como nota** salva o que você cola como um documento Markdown.

Se você usa a base de conhecimento local (veja [Usando a Context Intelligence](rag-context.md)), os documentos novos são indexados para ela automaticamente.

### Adicione uma pasta {#add-a-folder}

Escolha **Adicionar > Pasta** e escolha uma pasta, por exemplo um cofre de notas. A IA a lê, mas nunca a altera. Uma pasta na Biblioteca é usada: o NexQ a lê e a mantém atualizada sozinho (veja [Pastas](#folder-text-search)). Tire-a da Biblioteca para deixar de usá-la.

### Adicione uma ferramenta (servidor MCP) {#add-a-tool-mcp-server}

Escolha **Adicionar > Ferramenta (servidor MCP)** e siga o formulário. O servidor entra na biblioteca e neste espaço de trabalho juntos. As chaves das ferramentas e os valores secretos ficam em **Configurações > Fontes pessoais**. Use **Gerenciar nas Configurações** em uma linha para chegar lá.

### Reutilize algo que você já adicionou {#reuse-something-you-already-added}

Tudo existe uma só vez na **biblioteca**, e os espaços de trabalho apontam para ela. Para usar um arquivo, pasta ou ferramenta em outro espaço de trabalho, escolha **Adicionar > Da biblioteca: arquivos, notas, pastas, ferramentas**, marque o que quiser e clique em **Adicionar**. Nada é copiado.

### O que você pode fazer com uma linha {#what-you-can-do-with-a-row}

- **Renomeá-la.** Clique no nome. O seu nome é só um rótulo; o arquivo mantém o dele. Uma pasta ou ferramenta cujo registro não existe mais aparece como **Uma pasta que foi removida** ou **Uma ferramenta que foi removida**, nunca como um código.
- **Fixar um documento.** Um documento fixado é oferecido primeiro a toda resposta do chat do espaço de trabalho, até um quarto do que uma resposta comporta.
- **Remover deste espaço de trabalho.** A biblioteca o mantém, e os outros espaços de trabalho continuam usando-o.
- **Remover da biblioteca** (documentos). Ele sai de todo espaço de trabalho que o usa e o índice dele é removido. O arquivo no seu disco não é tocado.
- **Indexar de novo** (documentos, quando a base de conhecimento local está ativada).

O estado em uma linha é um destes:

| O que você vê | O que significa |
|--------------|---------------|
| **Pronto**, com uma contagem de tokens | Um documento que o NexQ leu |
| **Lendo o texto** ou **Indexando** | O NexQ ainda está trabalhando nele |
| **Indexado · 638 arquivos** | Uma pasta que o NexQ leu, com o número de arquivos |
| **Indexando 120 de 638** | O NexQ está lendo a pasta agora |
| **Atualizado agora mesmo** | Um arquivo da pasta mudou e o NexQ o leu de novo |
| **Ausente** | O arquivo ou a pasta foi movido ou excluído. Clique em **Remover**, ou ponha-o de volta |
| **Desativado nas Configurações** | Você o desativou em Configurações > Fontes pessoais |

### Pesquisa de texto em pastas {#folder-text-search}

Toda pasta na Biblioteca de um espaço de trabalho é usada. Não há chave para ativar. O NexQ lê os arquivos dela, então o chat do espaço de trabalho, o [briefing](live-notes-and-brief.md) e o assistente da reunião podem encontrar trechos nela. Com um provedor de API, os trechos que combinam com uma pergunta vão para esse provedor. Para deixar de usar uma pasta, remova-a da Biblioteca.

O NexQ lê arquivos `.md`, `.txt`, `.pdf`, `.docx` e `.xlsx` e ignora:

- Pastas ocultas e de sistema, e `node_modules`
- Arquivos que parecem segredos: nomes que começam com `.env` ou `id_`, terminam em `.pem`, `.key` ou parecido, ou contêm `credential`, `secret`, `token` ou `password`
- Arquivos com mais de 2 MB, e tudo além de 5.000 arquivos em uma pasta
- Links e junções, que nunca são seguidos

Os arquivos ignorados são listados. Uma pasta com arquivos ignorados mostra **N arquivos ignorados** na linha dela. Clique nele para abrir **Ignorados em (pasta)**, com o caminho de cada arquivo e o motivo (grande demais, um nome que parece um segredo, oculto, acima do limite). Nada é alterado nem removido. Os arquivos ignorados que não podem ser ligados a uma pasta são listados abaixo da Biblioteca como **N arquivos ignorados**.

O NexQ vigia todas as pastas da Biblioteca: um arquivo que você adiciona, edita, renomeia ou exclui é lido de novo alguns segundos depois de parar de mudar. A cada 30 minutos ele também confere tudo uma vez, caso uma mudança tenha passado despercebida (uma unidade de rede, por exemplo). Se algo parecer errado, abra o menu **...** da linha da pasta e escolha **Reindexar agora**. A indexação espera enquanto uma reunião está em andamento.

Enquanto o índice está sendo criado, a Biblioteca diz **Ainda indexando 312 de 540**, e a caixa do chat e a estimativa de contexto dizem que os resultados podem deixar de fora arquivos que ainda não foram indexados.

Com uma assinatura (Claude, Codex ou Antigravity) ou o OpenCode (beta), um chat ou uma reunião também pode ler os arquivos das pastas do próprio espaço de trabalho (veja [Fontes pessoais](claude-subscription.md#personal-sources)).

### Resumos e extratos {#summaries-and-extracts}

Uma reunião tem um resumo: o que você ou o NexQ escreveu na aba **Resumo** dela. O chat o lê primeiro quando olha várias reuniões. Uma reunião sem resumo envia no lugar um **extrato** curto: o título, a data, os termos-chave e algumas linhas da transcrição, feito no seu PC sem nenhuma chamada à IA.

O NexQ não escreve mais "recapitulações" separadas em segundo plano. Por padrão, ele escreve o resumo normal sozinho quando uma reunião termina (**Escrever um resumo depois de cada reunião** em **Configurações > Geral**, ativado por padrão; veja [Configuração](configuration.md#write-a-summary-after-each-meeting)). Ele envia a transcrição ao seu modelo de IA, então nunca faz isso em uma reunião mantida fora da IA nem em uma muito curta. Se falhar, a aba Resumo da reunião mostra o erro com **Tentar novamente**. Nada tenta de novo sozinho.

As reuniões mais antigas não são resumidas em massa. Para escrever o resumo de uma, clique nela com o botão direito em uma lista e escolha **Resumir**, ou abra-a e use a aba Resumo.

Se você usava **Preparar recapitulações com IA** em uma versão anterior, essas recapitulações são removidas quando o NexQ inicia. Os seus próprios resumos não são tocados, e a configuração deixou de existir.

### Os botões da base de conhecimento {#the-knowledge-base-buttons}

Quando a base de conhecimento local está ativada, a parte de baixo da Biblioteca mostra **Criar a base de conhecimento** ou **Atualizar a base de conhecimento**, **Testar uma pesquisa** e um aviso quando as configurações mudaram e ela precisa ser recriada. Eles funcionam como sempre funcionaram.

## O que é compartilhado entre espaços de trabalho {#what-is-shared-between-workspaces}

Os espaços de trabalho compartilham **material**: documentos, pastas, ferramentas, pontos de discussão e memória salva. Eles nunca compartilham reuniões nem chats. As reuniões e os chats de um espaço de trabalho vêm sempre só dele.

Uma reunião usa:

- O espaço de trabalho em que está arquivada (a **origem** dela)
- O **Geral**, quando a origem tem **Usar também Geral** ativado
- Qualquer espaço de trabalho que você escolheu em **Usar também** para esta reunião (isso se chama emprestar)

As instruções vêm só do espaço de trabalho de origem.

Um chat do espaço de trabalho usa o próprio espaço de trabalho e, se **Usar também Geral** estiver ativado, o Geral. Emprestar é para reuniões.

### Manter separado {#keep-separate}

**Manter separado** é para o trabalho que não pode se misturar com mais nada, por exemplo o de um cliente. Um espaço de trabalho mantido separado:

- Nunca usa o material do Geral
- Não pode emprestar outro espaço de trabalho
- Não pode ser emprestado por outro espaço de trabalho

O NexQ explica o motivo quando você tenta. Se um espaço de trabalho passa a ser mantido separado, todo empréstimo que o envolve termina.

### Mudando durante uma reunião {#changing-it-during-a-meeting}

A janela da reunião tem um botão de espaço de trabalho no cabeçalho. O menu dele tem opções **Arquivar em ...** (a origem) e chaves **Usar também ...**. A mudança vale a partir da próxima resposta, e o NexQ avisa: o que já foi dito continua na chamada. Uma sessão da assinatura do Claude pode reiniciar em segundo plano para assumir a mudança. Se uma mudança retira material, o que foi feito com esse material para esta reunião também sai: o briefing, as suas próprias versões dos pontos de discussão e as marcas deles.

## Mova uma reunião {#move-a-meeting}

Use **Mover para o espaço de trabalho** em uma reunião na lista ou nos detalhes da reunião. Você não pode mover uma reunião para um espaço de trabalho arquivado.

Quando uma reunião sai de um espaço de trabalho, ele esquece o que aprendeu com ela:

- As sugestões de memória feitas a partir dela são removidas. A memória que você salvou mantém o texto, mas perde o vínculo com a reunião
- Os chats dele deixam de usar a reunião. Os resumos condensados deles são descartados, porque podem citá-la, e as fontes que apontavam para ela perdem o título e o texto
- Os empréstimos que deixam de fazer sentido terminam

## Arquivos, pastas e ferramentas sem espaço de trabalho {#files-folders-and-tools-in-no-workspace}

O NexQ só preenche o Geral uma vez, na atualização. Depois disso, um documento, pasta ou ferramenta que chega à biblioteca sem ser arquivado em lugar nenhum aparece como **fora de qualquer espaço de trabalho** em **Adicionar > Da biblioteca: arquivos, notas, pastas, ferramentas**, e nenhuma reunião nem chat o usa. Adicione-o a um espaço de trabalho a partir dessa lista. O que você adiciona a partir de um espaço de trabalho, ou das Configurações, é arquivado junto com a adição (a partir das Configurações vai para o espaço de trabalho padrão).

## Comece de outro espaço de trabalho {#start-from-another-workspace}

Qualquer espaço de trabalho pode ser o modelo de um novo. Em **Novo espaço de trabalho**, escolha-o em **Começar de** (ou escolha **Duplicar** no menu **...** de um espaço de trabalho, que abre o mesmo formulário com esse espaço de trabalho já escolhido).

O formulário é preenchido a partir do espaço de trabalho: nome (com "(cópia)" acrescentado), cor, para que serve, instruções, **Inicia como**, **Usar também Geral** e **Manter separado**. As duas chaves que você não vê no formulário, as sugestões de memória e o briefing ao vivo, também passam. Tudo continua editável antes de você clicar em **Criar espaço de trabalho**. **Tornar padrão** nunca passa. Se você muda um campo por conta própria, escolher depois outro espaço de trabalho ou **Em branco** não mexe na sua mudança.

**Trazer** lista o que o espaço de trabalho contém, com tudo marcado:

| Tipo | O que acontece |
|------|--------------|
| **Documentos**, **Notas**, **Pastas**, **Ferramentas** | Vinculados, não duplicados: os dois espaços de trabalho usam os mesmos arquivos, pastas e ferramentas (com os seus nomes e fixações), e nada é lido nem indexado de novo. Uma nota é compartilhada, então editá-la em um a altera no outro. A permissão para pesquisar o texto de uma pasta não passa: permita de novo no espaço de trabalho novo |
| **Pontos de conversa** | Copiados como pontos novos |
| **Memória** | Só as entradas salvas, copiadas como entradas novas. As sugestões que você não salvou nunca passam |
| **Vocabulário** | A lista própria de nomes e termos do espaço de trabalho, copiada (o seu vocabulário global vale em todo lugar de qualquer forma) |

Cada tipo é uma linha com uma caixa de seleção, o ícone dele e **n de m**. Uma caixa mista significa que só alguns itens dele estão marcados. Clique em uma linha para abrir os itens dela e marcá-los um a um; uma lista que fica longa rola dentro do formulário, e uma caixa de filtro aparece quando ela tem mais de doze itens. **Não selecionar nada** traz só a configuração. Passe o mouse sobre um tipo para ver a ajuda.

É uma cópia única: depois, os dois espaços de trabalho são independentes. As reuniões, os chats e os empréstimos nunca passam.

## Arquive e exclua {#archive-and-delete}

**Arquivar** oculta um espaço de trabalho da lista. Tudo permanece, e **Mostrar arquivados** o lista de novo. **Trazer de volta** desfaz isso. Você não pode iniciar uma reunião em um espaço de trabalho arquivado nem emprestá-lo.

**Excluir** pergunta o que acontece com o que há nele:

| Opção | O que acontece |
|--------|--------------|
| **Mover para Geral** (o padrão) | As reuniões, os chats e os pontos de discussão dele vão para o Geral. A memória salva dele é excluída com ele, e a caixa de diálogo diz quantos itens. Os arquivos continuam na sua biblioteca |
| **Arquivar em vez disso** | Oculta-o. Tudo permanece, memória inclusive |
| **Excluir tudo o que há nele** | Remove em definitivo as reuniões dele (com as gravações), os chats, os pontos de discussão e a memória. Isso não pode ser desfeito |

Os chats de outros espaços de trabalho que usavam material deste deixam de usá-lo, e uma resposta de chat que está sendo escrita a partir dele para (veja [Chat do espaço de trabalho](workspace-chat.md#when-something-an-answer-used-leaves-the-workspace)). Excluir um espaço de trabalho nunca exclui documentos da biblioteca. As reuniões que emprestaram o espaço de trabalho perdem o que veio dele.

## O que acontece quando você atualiza {#what-happens-when-you-upgrade}

O NexQ acrescenta espaços de trabalho aos seus dados existentes, e faz isso com segurança:

1. **Primeiro, uma cópia.** Antes de alterar o seu banco de dados pela primeira vez, o NexQ salva uma cópia dele como `nexq-before-workspaces.db` na pasta de dados do aplicativo, ao lado de `nexq.db` (`%APPDATA%\com.nexq.app\` no Windows). Isso só acontece se você tem reuniões ou documentos, e só uma vez. A cópia é excluída na primeira inicialização depois de 14 dias, porque ela ainda guarda transcrições que você pode ter excluído desde então. Se a cópia não puder ser feita, o NexQ registra isso no log e segue em frente, já que a atualização só acrescenta coisas.
2. **Tudo vai para o Geral.** Todas as suas reuniões, documentos, pastas e ferramentas estão no Geral, e o Geral é o espaço de trabalho padrão. Até você criar outro espaço de trabalho, as respostas funcionam como antes. Uma nota no topo diz isso até você dispensá-la: "Suas reuniões e arquivos estão em Geral. Os novos espaços de trabalho guardam os próprios."
3. **A atualização é tudo ou nada.** Se uma etapa da atualização para espaços de trabalho falhar, nada é alterado. O NexQ mostra "Os espaços de trabalho não estão disponíveis no momento. Tudo está em Geral, e o NexQ funciona como antes." e tenta de novo na próxima vez que iniciar.
4. **As pastas são lidas quando estão em um espaço de trabalho.** Uma pasta no Geral é lida em segundo plano, um pouco de cada vez, e nunca durante uma reunião.

## Se o NexQ não conseguir abrir as suas reuniões {#if-nexq-cant-open-your-meetings}

O NexQ nunca cria, atualiza nem sobrescreve um banco de dados que ele não consegue usar. Em vez dos espaços de trabalho, o lançador mostra uma tela que diz o que está errado, que nada foi excluído e o caminho completo do seu arquivo (`nexq.db`). As Configurações e o rodapé continuam funcionando, e você não pode iniciar uma reunião a partir dela. Os quatro casos:

| Título | O que significa | O que você pode fazer |
|-------|---------------|-----------------|
| **O NexQ não conseguiu abrir suas reuniões** | Não foi possível ler o arquivo (danificado, cortado, vazio) | **Restaurar uma cópia**, **Abrir pasta de dados** ou **Começar com um banco de dados vazio** |
| **Suas reuniões foram salvas por um NexQ mais novo** | Esta versão é mais antiga que a que as usou por último, então ela não mexe nelas | **Instalar o NexQ mais novo**, **Abrir pasta de dados** |
| **O NexQ não conseguiu terminar de atualizar seus dados** | A atualização das suas reuniões para esta versão não foi concluída | **Tentar novamente** (reinicia o NexQ), **Abrir pasta de dados** |
| **Suas reuniões estão em uso** | Outro NexQ ou programa está usando o arquivo | **Tentar novamente** depois de fechar o outro programa, **Abrir pasta de dados** |

**Cópias.** Para um arquivo danificado, **Restaurar uma cópia** lista as cópias que o NexQ consegue abrir e verificar, com a data, a hora, o número de reuniões e o tamanho. O NexQ cria `nexq-before-workspaces.db` na atualização (mantido por 14 dias); uma restauração também mantém os arquivos que ela substitui, como `nexq.db.damaged-` e um número. Uma restauração, e **Começar com um banco de dados vazio** (que pergunta antes), põem os arquivos antigos de lado com nomes novos. Elas nunca excluem nada, e o NexQ pede que você reinicie depois. Se a energia cair no meio, a próxima inicialização desfaz uma recuperação que não tinha posto de lado todos os arquivos antigos e deixa o seu arquivo como estava. Se todos os arquivos antigos já estavam de lado, ela termina a recuperação. Nenhuma das duas funciona enquanto uma reunião ou uma gravação está em andamento.

**Uma verificação diária.** Cerca de dois minutos depois de o NexQ iniciar, e depois no máximo uma vez por dia (nunca durante uma reunião nem enquanto uma gravação está sendo salva), o NexQ verifica o arquivo aberto em busca de danos sem alterá-lo. Se encontrar algum, um aviso diz **O arquivo das suas reuniões tem alguns danos**, que o NexQ continua funcionando com ele e não alterou nada, e onde estão as cópias das suas reuniões. Fechar o aviso o oculta até a próxima inicialização, e ele volta enquanto o dano existir.

## Dicas {#tips}

- **Um espaço de trabalho por cliente, trabalho ou curso.** Coloque nele os documentos e as instruções que andam juntos. Quanto mais você deixa de fora, mais relevantes ficam as respostas.
- **Reserve o Geral para o que é realmente compartilhado.** Ative **Usar também Geral** nos espaços de trabalho que precisam dele.
- **Use Manter separado para tudo o que é confidencial.** É a única configuração aplicada nos dois sentidos.
- **Dê nomes aos seus arquivos.** Um nome como "Pricing 2026" ajuda você a ler a Biblioteca e as fontes das respostas.

## Próximos passos {#next-steps}

- [Chat do espaço de trabalho](workspace-chat.md): faça perguntas sobre as reuniões e os arquivos de um espaço de trabalho
- [Layout da janela da reunião](meeting-layout.md): organize os painéis
- [Pontos de discussão](talking-points.md): notas que você lê durante uma chamada
- [Notas ao vivo e o briefing](live-notes-and-brief.md): notas escritas enquanto você fala
- [Memória](memory.md): fatos que o espaço de trabalho guarda
- [A Biblioteca](library.md): documentos, pastas e ferramentas, e as pílulas Conhecimento e Ferramentas
- [Usando a Context Intelligence](rag-context.md): documentos e a base de conhecimento local
