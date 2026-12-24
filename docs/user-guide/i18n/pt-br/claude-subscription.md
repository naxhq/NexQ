---
sourceHash: b1e093ea69c5
sidebarLabel: Assinatura do Claude
description: Use a sua assinatura Claude Pro ou Max no NexQ, sem chave de API: instalação do Claude Code, login, modelos rápido e profundo, sessões, privacidade e problemas.
---

# Usando a sua assinatura do Claude (beta) {#using-your-claude-subscription-beta}

O NexQ pode usar a sua própria assinatura do Claude (Pro ou Max) como provedor de IA, sem chave de API. O NexQ inicia a ferramenta oficial de linha de comando `claude`, instalada no seu PC, e conversa com ela localmente.

> **Beta.** Usa o seu próprio login do Claude neste PC. O NexQ nunca vê as suas credenciais.

## Configuração {#setup}

1. **Instale o Claude Code.** Siga as instruções oficiais em [code.claude.com/docs/en/setup](https://code.claude.com/docs/en/setup). O NexQ encontra o comando `claude` automaticamente depois de instalado.
2. **Faça login no seu próprio terminal.** Abra um terminal, execute `claude` e entre com a sua conta do Claude quando solicitado (`/login`). Você só precisa fazer isso uma vez.
3. **Escolha o Claude no NexQ.** Abra as Configurações (`Ctrl+,`) > Provedores de LLM > **Assinatura (CLI local)** > **Claude** e clique em **Verificar conexão**. Um ponto verde mostra o caminho detectado, a versão e a conta com a qual você entrou.

Se o NexQ avisar que você não fez login, clique em **Abrir terminal para entrar**. Isso abre uma janela de terminal comum executando `claude`. Você entra ali, não dentro do NexQ.

## Modelos rápido e profundo {#fast-and-deep-models}

Você escolhe um modelo e um nível de esforço para dois tipos de trabalho:

| Nível | Usado para | Padrão |
|------|----------|---------|
| **Rápido** | Respostas ao vivo na reunião: Ajudar, Dizer, Encurtar, Acompanhamento, Perguntar | Haiku · Baixo |
| **Profundo** | Recapitulação e trabalho com reuniões passadas: resumos, tarefas, Perguntar sobre esta reunião | Sonnet · Médio |

O Haiku é o mais rápido e o mais leve para os seus limites de uso. O Sonnet raciocina com mais cuidado. Você pode escolher qualquer modelo disponível (Haiku, Sonnet, Opus, Fable) e um nível de esforço mais alto para qualquer um dos níveis, ao custo de respostas mais lentas e de mais uso. As mudanças valem para a próxima sessão; uma sessão em andamento mostra "Vale para a próxima sessão".

Cada nível também tem uma chave de **Pensamento estendido**. Com o pensamento desativado (o padrão do Rápido), o Claude responde na hora: as primeiras palavras costumam chegar em menos de um segundo. Com o pensamento ativado (o padrão do Profundo), ele raciocina antes de responder, o que ajuda em pedidos mais difíceis, mas demora mais e consome mais dos seus limites.

## Escolhendo o que a IA olha {#choosing-what-the-ai-looks-at}

O **chip de contexto** ao lado dos botões de ação na tela da reunião define em qual parte da transcrição uma ação trabalha: o padrão da própria ação, tudo desde a última resposta, desde a última resposta da mesma ação, os últimos 2, 5, 10 ou 15 minutos (ou um número personalizado) ou a reunião inteira. Ative **Manter para as próximas ações** para manter a sua escolha; caso contrário, ela volta ao padrão depois de uma ação. Uma sessão do Claude já tem a reunião inteira, então cada pedido envia só a transcrição nova desde o anterior, mais uma nota sobre o alcance que você escolheu.

## Perguntando sobre algo na tela {#asking-about-something-on-screen}

Quando aquilo em que você precisa de ajuda só aparece na tela (um exercício, uma pergunta em um chat ou slide, um diagrama), envie uma imagem em vez de digitar de novo:

1. Copie uma captura só da parte de que você precisa, por exemplo com `Win+Shift+S`.
2. Abra **Perguntar** na tela da reunião.
3. Pressione `Ctrl+V` na caixa Perguntar. A imagem aparece como uma miniatura.
4. Pressione Enter.

**Ou capture uma área da tela com uma tecla.** Durante uma reunião, pressione `Ctrl+Shift+S` em qualquer aplicativo ou clique no botão de câmera na caixa Perguntar. As suas telas congelam e escurecem, com um seletor por monitor, então funciona com a reunião em um segundo monitor:

- **Arraste** um retângulo em qualquer tela. Ele aparece sem escurecer, com o tamanho em pixels, e soltar o botão faz a captura.
- **Enter** captura a tela inteira em que está o ponteiro do mouse.
- **Esc**, um clique com o botão direito ou 60 segundos sem resposta cancelam. Nada é capturado e a caixa Perguntar fica como estava.
- Um arrasto menor que cerca de 8 por 8 pixels é ignorado, então um clique sem querer não captura nada.

Em seguida, o NexQ traz a sobreposição para a frente, abre a caixa Perguntar, anexa a imagem da área e coloca o cursor na caixa Perguntar; pressione Enter para enviar. Nada é enviado até você fazer isso. Mude a tecla em Configurações > Atalhos. Encerrar a reunião fecha um seletor aberto.

- As capturas de tela precisam de um modelo que leia imagens (**Claude (assinatura)**, ou o OpenCode com um modelo com visão). Com qualquer outro modelo, o botão de captura na caixa Perguntar fica acinzentado e diz o motivo, e o `Ctrl+Shift+S` fica livre para os seus outros aplicativos (as Configurações dizem por que o atalho está desativado). Use **Ler o texto da tela** nesse caso.
- No Windows, as janelas do próprio NexQ ficam fora da imagem, com **Ocultar no compartilhamento de tela** ativado ou não. Elas não são ocultadas nem movidas: no instante em que as telas são copiadas para o seletor, o Windows é instruído a ignorá-las, e depois a configuração habitual volta. As próprias janelas do seletor seguem **Ocultar no compartilhamento de tela** como qualquer outra janela do NexQ. No macOS e no Linux isso [depende do sistema](keyboard-shortcuts.md#screenshots-and-screen-text-on-macos-and-linux), e o macOS pede uma permissão antes.
- Se a captura falhar (por exemplo, a tela está bloqueada ou mostra um vídeo protegido), uma mensagem curta avisa.
- Você pode anexar até 3 imagens (PNG, JPEG, GIF ou WebP). O NexQ reduz as grandes antes de enviar, então uma captura de tela inteira funciona. Clique no **x** de uma miniatura para removê-la.
- Com a caixa vazia, a própria imagem é a pergunta: o Claude a lê e responde ou resolve, em vez de descrevê-la.
- Isso funciona com o **Claude (assinatura)** e com o **OpenCode** quando o modelo Rápido dele lê imagens (um modelo que não lê é marcado como "somente texto" na lista, e o NexQ recusa a imagem). Com outro provedor, o NexQ não anexa a imagem e diz quais provedores aceitam imagens. Quando o Claude está indisponível e o NexQ responderia com o provedor alternativo, ele pede que você tente de novo ou remova a imagem, em vez de responder sem ela.
- Se o envio falhar, o seu texto e as suas imagens ficam na caixa Perguntar para você enviar de novo.
- As imagens não são reenviadas se o NexQ precisar reiniciar a sessão do Claude; só o texto é.

## Como as sessões funcionam {#how-sessions-work}

O NexQ mantém uma sessão do Claude aberta e envia a ela só o que é novo, então as respostas continuam rápidas e você não paga para reenviar a reunião inteira toda vez.

- **Reunião ao vivo.** Quando você inicia uma reunião, o NexQ inicia uma sessão Rápida em segundo plano. Ela guarda o prompt do seu cenário, as instruções personalizadas e os seus documentos de contexto (até cerca de 100.000 tokens; acima disso, o NexQ volta à busca normal de documentos a cada pergunta). Cada vez que você usa uma ação de IA, o NexQ envia só a transcrição desde o pedido anterior mais a pergunta. O rodapé mostra "Sessão pronta" quando ela está aquecida. A Recapitulação usa uma sessão Profunda separada, iniciada na primeira vez que você a usa. As sessões se encerram quando a reunião termina.
- **Reunião passada.** Abrir uma reunião passada inicia uma sessão Profunda já carregada com a transcrição (falantes e horários) e o resumo, se houver. Os documentos de contexto não são incluídos. A sessão se encerra quando você sai da reunião ou após 15 minutos de inatividade. Reabrir a reinicia rapidamente.
- **Perguntar sobre esta reunião.** Em uma reunião passada, a aba **Perguntar** permite conversar com a reunião. As perguntas e respostas são salvas com a reunião, restauradas quando você a reabre e listadas no Log de IA, então as perguntas de acompanhamento mantêm o contexto.
- **Outros usos.** O que não está ligado a uma reunião (como a tradução por LLM e o teste da sua base de conhecimento) usa a própria sessão Rápida pequena, então nunca se mistura com uma reunião.

Algumas opções por ação não se aplicam no modo Claude (janela de transcrição, temperatura, busca na web), porque a sessão já tem a reunião inteira. Elas aparecem desativadas com "Não usado com o Claude CLI" nas configurações de Ações de IA.

## Se o Claude estiver indisponível {#if-claude-is-unavailable}

Se o Claude não puder responder (não instalado, sem login, limite de taxa atingido ou travando repetidamente), o NexQ passa para o seu **provedor alternativo** e mostra um aviso como "Claude indisponível (sem login): usando Groq". Escolha o provedor alternativo no mesmo grupo de configurações; por padrão é o último provedor de API ou Ollama que você usou, ou nenhum. Enquanto o Claude está indisponível, o NexQ o verifica de novo a cada minuto e volta a ele quando estiver saudável. Depois de um limite de taxa ou de uso, ele espera cerca de 15 minutos antes de verificar de novo.

## Indicador de uso {#usage-indicator}

Passar o mouse sobre o chip do Claude no rodapé mostra os modelos, o número de pedidos nesta reunião, quando o último foi executado e quanto tempo levou, o tempo médio de resposta e até as primeiras palavras, os tokens de entrada (incluindo a entrada em cache) e de saída (incluindo o pensamento) e o custo informado pelo Claude. O cabeçalho do Log de IA mostra os mesmos totais, e cada entrada do log mostra os tokens e o custo reais daquele pedido. Trate isso como uma **estimativa**: com um login de assinatura, ele está incluído no seu plano, e o Claude não expõe a sua cota restante real, então o NexQ não pode mostrá-la. Se o Claude informar um limite de taxa ou de uso, o NexQ avisa você e usa o provedor alternativo.

## Fontes pessoais {#personal-sources}

Deixe a IA consultar as suas próprias notas e ferramentas enquanto responde a você. Abra **Configurações > Fontes pessoais** ou adicione-as pela **Biblioteca** de um [espaço de trabalho](workspaces.md). As duas formas usam a mesma lista. Uma reunião ou um [chat do espaço de trabalho](workspace-chat.md) só usa as pastas e ferramentas que pertencem ao seu espaço de trabalho (mais o Geral, quando o espaço de trabalho também o usa, e os espaços de trabalho que você escolheu usar também em uma reunião), e uma pasta ou ferramenta desativada nas Configurações fica desativada em todo lugar. As ferramentas só funcionam com os provedores de assinatura. Com um provedor de API ou local, as respostas de uma reunião ainda usam os documentos e as notas do espaço de trabalho, e o NexQ pesquisa as pastas dele e envia os trechos que mais combinam ([Provedores de IA](ai-providers.md)).

- **Pastas de notas.** Adicione uma pasta de arquivos `.md`, como um cofre do Obsidian. A IA pode pesquisá-la e lê-la, mas nunca alterá-la. Uma pasta que contenha toda a sua pasta de usuário, os seus arquivos de login do Claude ou os arquivos privados do próprio NexQ é recusada.
- **Ferramentas (servidores MCP).** Escolha **Adicionar servidor**, cole o JSON `mcpServers` do README do servidor (ou preencha um formulário, ou importe um servidor do Claude Code). O NexQ verifica o novo servidor na hora e mostra as ferramentas dele, para você olhar antes de ativá-lo. Cada ferramenta tem a sua própria chave; as ferramentas cujos nomes sugerem que alteram algo (adicionar, enviar, editar, excluir) começam desativadas.
- **Por resposta.** Em uma reunião e no chat de reuniões passadas, as pílulas **Conhecimento** e **Ferramentas** decidem o que a resposta que você pede pode usar do espaço de trabalho daquela reunião. **Conhecimento** é a Biblioteca dele: documentos, notas e pastas, e funciona com todos os provedores. **Ferramentas** são os servidores de ferramentas dele e exigem uma assinatura. O Conhecimento começa ativado em toda reunião. As Ferramentas começam desativadas até você ativá-las. Uma pílula desativada deixa tudo do seu tipo fora da resposta. Passe o mouse sobre uma pílula para ver o que ela cobre. As respostas automáticas (resumos, tarefas) nunca usam as suas pastas nem ferramentas. Consultar essas fontes pode acrescentar alguns segundos.
- **Links nas respostas.** Um link em uma resposta nunca abre sozinho. Clicar nele mostra o endereço completo e só abre o seu navegador depois que você confirma.

### Se a Verificação de um servidor falhar {#if-a-servers-check-fails}

O cartão mostra o motivo, mais a última mensagem do próprio servidor quando ele tem uma.

| O que você vê | O que significa e o que fazer |
|---|---|
| "Ele não conseguiu iniciar npx: ..." | O comando não está instalado ou não foi encontrado. Servidores escritos como `npx ...` precisam do [Node.js](https://nodejs.org/); `uvx ...` precisa do [uv](https://docs.astral.sh/uv/). Instale-o, abra um novo NexQ para que ele veja o PATH atualizado e Verifique de novo. |
| "O servidor não conseguiu iniciar" e "Ele parou logo de início (código de saída N). Última mensagem dele: ..." | O servidor iniciou e saiu. Leia a mensagem: em geral é uma chave ausente ou errada, um caminho errado ou um argumento errado. Edite o servidor (o lápis no cartão dele) e Verifique de novo. |
| "O servidor não respondeu a tempo" | Na primeira execução, um servidor `npx` ou `uvx` é baixado, o que pode levar quase um minuto. Uma Verificação espera até 60 segundos; tente Verificar de novo quando o download terminar. As respostas da reunião esperam só 20 segundos, então Verifique um servidor novo uma vez antes de depender dele. |
| "O servidor respondeu 401 Unauthorized" (ou 403) em um servidor por URL | O endereço ou o valor do cabeçalho (por exemplo, um token) está errado ou expirou. |
| "Precisa de login, ainda sem suporte" | O servidor quer um login OAuth em um navegador. O NexQ ainda não oferece isso; só funcionam servidores que aceitam uma chave ou um token em um cabeçalho ou variável. |

No Windows, escreva o servidor exatamente como o README dele faz, por exemplo `{"command":"npx","args":["-y","some-package"]}`: a ferramenta do Claude que o NexQ executa encontra o `npx` sozinha, e a verificação do NexQ também. `{"command":"cmd","args":["/c","npx","-y","some-package"]}` também funciona. Os valores secretos (chaves, tokens) ficam no armazenamento de credenciais do Windows, não no arquivo de configurações do NexQ.

## Privacidade {#privacy}

- O NexQ nunca lê a sua pasta `~/.claude`, as suas credenciais nem nenhum token. O login acontece só na própria ferramenta do Claude.
- O NexQ executa o programa `claude` sem modificações, com todas as ferramentas desativadas, em uma pasta privada vazia. O Claude não pode ler os seus arquivos, executar comandos nem navegar em nome do NexQ. A única exceção são as pastas de notas e os servidores de ferramentas que você adiciona em [Fontes pessoais](#personal-sources): uma sessão que pode usá-los pode ler essas pastas e chamar as ferramentas que você ativou, e nada além disso. O que ela lê ali vai para a Anthropic como a transcrição.
- As variáveis de ambiente da API do Claude (como `ANTHROPIC_API_KEY`) são removidas do processo, então o NexQ nunca passa uma chave de API ao Claude. A sessão usa a conta com a qual você entrou: se esse login cobra de uma conta de API em vez de um plano Pro ou Max, as Configurações e o rodapé mostram "Este login do Claude cobra de uma conta de API, e não da sua assinatura." (em âmbar, nunca "Conectado"). Ainda funciona, a preços de API; entre com a sua conta do Claude para usar a sua assinatura.
- As imagens que você cola ou captura no Perguntar vão com a sua pergunta, como a transcrição, para a empresa por trás do modelo que você escolheu (a Anthropic para o Claude, ou o provedor do seu modelo do OpenCode). Uma captura de tela pode incluir o vídeo ou os documentos de outras pessoas. O NexQ não as salva; o Log de IA guarda só o texto.
- O texto da transcrição e do contexto que você envia é processado pela Anthropic nos termos da sua conta do Claude, como qualquer conversa com o Claude. Escolha um provedor local (Ollama, Whisper local) se o áudio e o texto precisarem ficar na sua máquina.

## Solução de problemas {#troubleshooting}

| Problema | Solução |
|---------|-----|
| "Claude não encontrado" | Instale o Claude Code ([guia de instalação](https://code.claude.com/docs/en/setup)) e clique em **Verificar conexão**. |
| "Foi encontrada uma instalação do Claude Code via npm" | O NexQ precisa do instalador nativo (`claude.exe`), não do pacote npm. Instale-o pelo [guia de instalação](https://code.claude.com/docs/en/setup). |
| "Cobra de uma conta de API" | O seu login do Claude é um login de API (Console). Execute `claude` e depois `/login` com a sua conta do Claude. |
| "Sem login" | Clique em **Abrir terminal para entrar**, entre e verifique de novo. |
| Primeira resposta lenta | A primeira resposta de uma sessão é mais lenta enquanto ela aquece; as seguintes são mais rápidas. |
| Limite de taxa ou de uso | Espere o seu limite ser redefinido ou use o provedor alternativo. |

Veja também: [Escolhendo provedores de IA](ai-providers.md), [Guia de configuração](configuration.md), [Solução de problemas](troubleshooting.md).
