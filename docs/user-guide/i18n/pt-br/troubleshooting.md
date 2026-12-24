---
sourceHash: 45350f01d3ac
sidebarLabel: Solução de problemas
description: Problemas comuns do NexQ e como resolvê-los: instalação, áudio, fala, IA, espaços de trabalho, sobreposição, dados e como coletar logs para um relatório.
---

# Solução de problemas {#troubleshooting}

Problemas comuns do NexQ e as soluções. Para instruções de configuração detalhadas, veja o [Guia de configuração de áudio](audio-setup.md) e o [Guia de provedores de IA](ai-providers.md).

Vai relatar um bug? Comece por [Coletando logs para um relatório de bug](#collecting-logs-for-a-bug-report).

## Problemas de instalação {#installation-issues}

### Aviso do Windows SmartScreen {#windows-smartscreen-warning}

**Problema**: O Windows mostra "O Windows protegeu seu PC" ao executar o instalador.

**Solução**: Isso acontece porque o aplicativo ainda não tem assinatura de código. É seguro continuar:

1. Clique em **"Mais informações"** (o pequeno link de texto abaixo da mensagem de aviso)
2. Clique em **"Executar assim mesmo"**

Isso só aparece na primeira vez que você instala. As aberturas seguintes não disparam o SmartScreen.

### O instalador não executa {#installer-fails-to-run}

**Problema**: O instalador não inicia ou trava de imediato.

**Solução**:
- Confirme que você baixou a arquitetura correta (x64)
- Tente clicar com o botão direito no instalador e escolher "Executar como administrador"
- Confira se a sua versão do Windows é a 10 ou posterior
- Desative o antivírus por um tempo se ele estiver bloqueando o instalador

## Problemas de áudio {#audio-issues}

### Nenhum áudio detectado {#no-audio-detected}

**Problema**: Os medidores de nível de áudio não mostram atividade, ou a transcrição não mostra nada.

**Solução**:

1. **Confira a escolha de dispositivos**: abra Configurações > Áudio e verifique se os dispositivos certos estão escolhidos para "Você" (microfone) e "Outros" (áudio do sistema)
2. **Teste os dispositivos**: clique no botão **Testar** ao lado de cada dispositivo para verificar os níveis de áudio
3. **Confira as permissões do Windows**: vá em Configurações do Windows > Privacidade > Microfone e confirme que o NexQ tem acesso ao microfone
4. **Confira o estado de silêncio**: confirme que nem "Você" nem "Outros" estão silenciados nos controles da sobreposição
5. **Reinicie o áudio**: encerre a reunião atual e inicie uma nova para reinicializar a captura de áudio

### O áudio do sistema não é capturado {#system-audio-not-capturing}

**Problema**: A transcrição de "Outros" está vazia, embora você ouça os participantes remotos.

**Solução**:

1. Confirme que o **dispositivo de saída** certo está escolhido para "Outros": deve ser o dispositivo por onde o seu aplicativo de reunião toca o áudio
2. Confirme que o áudio está mesmo tocando por esse dispositivo (o mixer de som do Windows deve mostrar atividade)
3. Abra **Configurações do Windows > Sistema > Som** e confirme que o dispositivo de saída padrão correto está definido
4. Alguns dispositivos podem não ter suporte à captura por loopback WASAPI. Tente escolher outro dispositivo de saída
5. Se você usa um cabo de áudio virtual ou um software de roteamento, confira se ele está configurado corretamente
6. Veja o [Guia de configuração de áudio](audio-setup.md) para a solução detalhada de problemas do loopback WASAPI

### Um dispositivo se desconecta no meio da reunião {#a-device-disconnects-mid-meeting}

**Problema**: Um headset é desligado, um microfone USB é desconectado ou o Windows muda o dispositivo padrão enquanto uma reunião está em andamento.

**O que o NexQ faz**:

- Reconecta esse lado sozinho em cerca de um segundo. A reunião, a gravação e o outro lado continuam, e nenhuma janela se abre
- Se o dispositivo que você escolheu sumiu, o microfone ou a saída padrão assume o lugar dele. O NexQ volta ao seu dispositivo sozinho quando ele retorna
- Se nada voltar depois de um minuto, ele avisa uma vez e continua tentando a cada poucos segundos, então um dispositivo reconectado mais tarde é reconhecido. Você também pode escolher outro dispositivo em Áudio e dispositivos
- Uma reconexão rápida ao mesmo dispositivo é silenciosa. Depois de alguns segundos, uma nota "Reconectando…" fica até o lado voltar, e uma mensagem aparece quando o dispositivo muda ou um lado não volta
- Um cabo de áudio virtual ou uma entrada compartilhada pelos dois lados não tem substituto, porque o microfone padrão captaria a sua própria voz para o outro lado. O NexQ espera o próprio dispositivo voltar
- Conta as reconexões e os problemas de áudio de cada lado na linha de estatísticas de áudio do log, que é como conferir quantas vezes aconteceu

Se um lado continuar em silêncio depois que você reconectou o dispositivo, escolha o dispositivo de novo em Áudio e dispositivos, ou encerre a reunião e inicie uma nova.

### Eco ou microfonia no microfone {#microphone-echo-or-feedback}

**Problema**: As palavras do outro lado também aparecem em "Você", a sua própria voz aparece na transcrição de "Outros", ou há eco.

**Solução**:

- Mantenha o **Cancelamento de eco** ativado em Configurações > Áudio (ativado por padrão). Ele remove o som dos alto-falantes do microfone quando "Outros" é um dispositivo de saída
- Use fones de ouvido para impedir que os alto-falantes voltem para o microfone
- Confirme que "Você" e "Outros" usam dispositivos físicos diferentes
- Confira se o seu aplicativo de reunião está com o cancelamento de eco ativado

## Problemas de reconhecimento de fala {#speech-to-text-issues}

### O STT não funciona {#stt-not-working}

**Problema**: Os níveis de áudio mostram atividade, mas nenhuma transcrição aparece. Depois de cerca de 30 segundos de áudio sem texto, a janela da reunião mostra um aviso "Sem transcrição: Você/Outros" com o nome do provedor.

**Solução**:

1. **Atualize o NexQ**: as versões anteriores à v2.26.1 não conseguiam decodificar o modelo Parakeet TDT 0.6B v3, então ele ouvia o áudio mas não devolvia texto. Atualize em Configurações > Sobre.
2. **Não use o Windows Speech para "Outros"**: o Windows Speech só escuta o seu microfone padrão. Ele não consegue transcrever o áudio que toca no computador (Zoom, Teams, YouTube). Use o Parakeet TDT, a Deepgram ou o Groq para o outro lado.
3. **Confira a configuração do provedor**: abra Configurações > Provedores de STT e verifique se o seu provedor está configurado corretamente
4. **Teste a conexão**: clique em **Testar conexão** para verificar se o provedor de STT está acessível
5. **Confira a chave de API**: para provedores na nuvem (Deepgram, Groq, Cartesia, Azure Speech e Azure MAI Streaming), confirme que a sua chave de API é válida e pertence ao recurso configurado
6. **Confira a conexão com a internet**: os provedores de STT na nuvem exigem uma conexão estável. Se a sua conexão é intermitente, a transcrição pode falhar em silêncio
7. **Experimente a Web Speech API**: troque temporariamente para a Web Speech API para verificar se o áudio chega ao pipeline de STT. Se a Web Speech funciona e o provedor que você escolheu não, o problema está na configuração do provedor
8. **Confira o Log de desenvolvimento**: pressione `Ctrl+Shift+L` na janela da reunião para ver os erros de STT, ou envie o seu log (veja [Coletando logs](#collecting-logs-for-a-bug-report))
9. Veja o [Guia de provedores de IA](ai-providers.md) para instruções de configuração específicas de cada provedor

### Azure MAI Streaming {#azure-mai-streaming}

**Problema**: **Salvar e testar** falha, o Azure informa um erro de autenticação ou de disponibilidade do modelo, ou o texto ao vivo não aparece.

**Solução**:

- **Falha de autenticação / 401 / 403**: digite de novo uma chave da página **Chaves e Ponto de extremidade** do recurso Speech. Confirme que o identificador da região configurado corresponde exatamente a esse recurso; chaves e regiões precisam combinar.
- **Modelo indisponível**: crie o recurso Speech em uma região aceita pelo Azure MAI Streaming: `swedencentral`, `centralus`, `eastus2` ou `southeastasia`. As outras regiões do Azure Speech não significam que este modelo em versão prévia esteja disponível nelas.
- **Sem transcrição, mas os medidores de áudio se mexem**: em **Configurações > Áudio e dispositivos**, confirme que o Azure MAI Streaming está escolhido no lado que você está testando. Confira se o idioma desse lado é **Detecção automática** ou um locale aceito pelo modelo. Teste "Você" e "Outros" separadamente para isolar o caminho de captura.
- **Falha de rede / conexão**: o NexQ tenta de novo automaticamente as falhas temporárias enquanto o canal está ativo. A fala durante uma queda não é reenviada ao Azure depois da reconexão. Confira o acesso à internet e se uma VPN, um proxy, uma inspeção de TLS ou um firewall bloqueia a conexão segura do SDK de fala (inclusive WebSockets pela porta de saída 443). Em uma rede gerenciada, peça à TI que libere os endpoints do serviço Azure Speech; o [guia de solução de problemas do SDK de fala](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/troubleshooting) da Microsoft tem diagnósticos atuais.
- **Aparece texto provisório, mas não o resultado final**: os provisórios são atualizações temporárias, não trechos confirmados da transcrição. Confira o Log de desenvolvimento para ver erros do SDK ou do serviço e verifique se a fala de teste está em um idioma aceito. O recurso está em versão prévia pública, então a disponibilidade e o comportamento podem mudar.

Para uma verificação prática, inicie uma reunião de teste, fale em cada lado configurado, confirme que as palavras provisórias se atualizam enquanto você fala e depois confira se os resultados finais do Azure se firmam na transcrição. Este provedor não distingue falantes; várias pessoas em um lado não recebem rótulos de falante do Azure. Veja a [configuração do Azure MAI Streaming](ai-providers.md#azure-mai-streaming-public-preview).

### A Web Speech API para de funcionar {#web-speech-api-stops-working}

**Problema**: A transcrição da Web Speech API para no meio da reunião ou deixa de responder.

**Solução**:

- A Web Speech API tem limites de sessão em alguns mecanismos de navegador. Encerrar e reiniciar a reunião reinicia a sessão
- Não troque de provedor de STT no meio da sessão sem parar antes: trocar a Web Speech API a quente quebra a sessão de reconhecimento do navegador
- Confirme que você tem uma conexão ativa com a internet (a Web Speech API pode exigi-la, dependendo do sistema)

### Problemas com a Cartesia {#cartesia-problems}

**Problema**: A Cartesia transcreve as palavras erradas, mostra "reconectando" ou usa mais créditos do que o esperado.

**Solução**:

- **Idioma**: a Cartesia só transcreve inglês, francês, hindi, japonês e espanhol. Para outros idiomas, escolha outro provedor. Configurações > Provedores de STT mostra um aviso quando o idioma escolhido não tem suporte
- **Reconectando**: se a conexão cai, o NexQ reconecta sozinho (após 1, 2, 4 e 8 segundos, depois a cada 15 segundos) e mantém a frase em andamento. A fala enquanto está offline não é transcrita
- **"A Cartesia recusou a chave de API ou a conta"**: o NexQ para de tentar. Confira a chave em Configurações > Provedores de STT e o seu saldo de créditos em [play.cartesia.ai](https://play.cartesia.ai/usage)
- **Créditos**: a Cartesia cobra cada segundo de áudio que recebe enquanto um canal não está silenciado, silêncio incluído. Um canal não silenciado usa cerca de 10.800 créditos por hora; a Cartesia em "Você" e "Outros" usa cerca de 21.600. Silenciar um canal fecha o seu fluxo da Cartesia, então o tempo silenciado não custa nada; reativar o som reconecta em uma fração de segundo e mantém as suas primeiras palavras. Em reuniões presenciais, o microfone da sala é transcrito como "Outros", então o NexQ nem inicia um provedor de "Você", e "Você" não usa créditos

### Endpoint personalizado do Whisper {#custom-whisper-endpoint}

**Problema**: A Whisper API com o seu próprio servidor falha no teste, ou a transcrição para durante uma reunião.

**Solução**: Salvar e testar mostra a mensagem do próprio servidor. As mais comuns:

- **"Não foi possível alcançar ... O servidor está em execução?"**: o servidor não está em execução, ou o endereço ou a porta estão errados. Abra o mesmo endereço em um navegador (por exemplo `http://127.0.0.1:8000/docs`) para conferir
- **"O servidor respondeu 404"**: em geral a URL não tem `/v1`, ou o servidor não tem a rota `/v1/audio/transcriptions`. Use a URL base que termina em `/v1`, não o caminho completo da transcrição
- **"O servidor respondeu 400" ou "model not found"**: o nome do **Modelo** não corresponde a um modelo que o servidor tem. Use o nome exato que ele lista
- **"Este servidor precisa de uma chave de API"**: digite a chave que o seu servidor espera em "Chave de API deste servidor". A sua chave da OpenAI nunca é enviada a um servidor personalizado
- **Ollama e LM Studio** não fazem reconhecimento de fala, então não podem ser usados aqui. Use um servidor feito para transcrição, como o faster-whisper-server (Speaches)
- **Falha no meio da reunião**: o NexQ mostra o erro uma vez e o limpa quando o segmento seguinte dá certo. A Whisper API envia o áudio em lotes de cerca de 5 segundos, então um servidor lento atrasa o texto; uma solicitação que leva mais de 30 segundos é descartada

### Modelo local do Whisper lento ou impreciso {#local-whisper-model-slow-or-inaccurate}

**Problema**: A transcrição do Whisper local tem latência alta ou precisão ruim.

**Solução**:

- **Use um modelo maior** para ter mais precisão (large-v3 > medium > small > base > tiny)
- **Use um modelo menor** para ter menos latência se a precisão for aceitável
- Para reuniões ao vivo, troque para o Parakeet TDT 0.6B v3 (local e rápido) antes de ir para a nuvem. Todo modelo do Whisper, exceto o Tiny, está marcado como **Somente arquivos na maioria dos PCs**: ele pode atrasar em uma chamada ao vivo mesmo que você ainda possa escolhê-lo. **Verificar a velocidade neste PC**, sob o modelo, mostra se o seu acompanha
- Troque para um provedor na nuvem (Deepgram, Groq) para ter o melhor equilíbrio entre velocidade e precisão
- Feche outros aplicativos que usam muita CPU para liberar recursos para o modelo

## Problemas com o LLM {#llm-issues}

### A ajuda de IA não responde {#ai-assist-not-responding}

**Problema**: Pressionar Espaço ou clicar nas ações de IA não produz resposta.

**Solução**:

1. **Confira a configuração do provedor**: abra Configurações > Provedores de LLM e verifique se o seu provedor está conectado
2. **Teste a conexão**: clique em **Testar conexão** para verificar se o provedor de LLM está acessível
3. **Confira a chave de API**: para provedores na nuvem, confirme que a sua chave de API é válida
4. **Ollama**: confirme que o Ollama está em execução (`ollama list` no terminal) e tem pelo menos um modelo baixado
5. **Confira a escolha do modelo**: confirme que um modelo está escolhido na lista das configurações de LLM
6. **Endpoint personalizado**: o erro nomeia cada caminho que o NexQ tentou (`/chat/completions`, depois `/api/chat`) e o que o endpoint respondeu. `401 Unauthorized` significa que o token ou a chave está errado: cole-o de novo em Configurações > Provedores de LLM > Personalizado, e ele vale na hora. `404` com "model not found" significa que o nome do modelo está errado. Para o Ollama Cloud, use a URL base `https://ollama.com/v1`, **Token Bearer** e um nome de modelo como `gemma4:31b`

### Ollama não detectado {#ollama-not-detected}

**Problema**: O NexQ mostra "Ollama inacessível" ou nenhum modelo aparece.

**Solução**:

1. Confirme que o Ollama está instalado e em execução: abra um terminal e execute `ollama list`
2. Se nenhum modelo aparecer, baixe um: `ollama pull llama3.2`
3. Confirme que o Ollama está servindo na porta padrão: `http://localhost:11434`
4. Reinicie o NexQ depois de iniciar o Ollama: a detecção automática roda ao iniciar

### Respostas da IA lentas {#ai-responses-slow}

**Problema**: As sugestões da IA demoram para aparecer, ou as respostas chegam muito devagar.

**Solução**:

1. **Troque para um provedor de LLM mais rápido.** O Groq dá a inferência mais rápida na nuvem, com um plano gratuito. Veja o [Guia de provedores de IA](ai-providers.md) para comparar velocidades.
2. **Use um modelo local menor.** Se você usa o Ollama, troque um modelo grande por um menor (por exemplo, llama3.2 3B em vez de 8B).
3. **Confira a sua conexão com a internet.** Os provedores na nuvem exigem uma conexão estável. Conexões lentas ou intermitentes atrasam as respostas.
4. **Reduza a janela de contexto.** Nas Configurações, reduza a quantidade de dados da transcrição enviados ao LLM. Menos entrada significa respostas mais rápidas.
5. **Feche outros aplicativos que consomem muitos recursos.** Os LLMs locais competem com outros aplicativos por CPU e RAM.
6. **As respostas automáticas começam 1,5 segundo depois da pergunta?** É a espera por silêncio dos mecanismos que podem terminar uma linha no meio da frase. Transcreva a outra parte com a Cartesia ou o Deepgram Flux (Configurações > Provedores de STT): os dois dizem quando o falante terminou, então a Resposta automática começa na hora. Com o Flux, o tempo de silêncio conta no uso da Deepgram, já que o NexQ envia silêncio a ele; o tempo silenciado não conta.

## Espaços de trabalho, chat e ajudantes ao vivo {#workspaces-chat-and-live-helpers}

### "Os espaços de trabalho não estão disponíveis no momento" {#workspaces-arent-available-right-now}

**Problema**: Uma nota na Biblioteca e no alto do espaço de trabalho diz que os espaços de trabalho não estão disponíveis, e tudo está no Geral.

**O que aconteceu**: A atualização que acrescenta os espaços de trabalho não terminou. Ela é tudo ou nada, então nada foi alterado e o NexQ funciona como antes.

**Solução**:

1. Reinicie o NexQ. Ele tenta a atualização de novo.
2. Se a nota continuar, copie o seu log (**Configurações > Sobre > Diagnóstico > Copiar log recente**) e [relate o problema](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml).
3. Não exclua o `nexq-before-workspaces.db` na pasta de dados do aplicativo. É uma cópia dos seus dados de antes da atualização, guardada por 14 dias.

### "Não foi possível abrir suas reuniões" {#your-meetings-could-not-be-opened}

O NexQ mostra uma tela no lugar dos seus espaços de trabalho quando não consegue usar o `nexq.db`: ele não pôde ser lido, foi salvo por um NexQ mais novo, a atualização dele não terminou, ou outro programa o está usando. Nada foi excluído, e a tela mostra o caminho do arquivo. Siga a tela: **Restaurar** uma cópia, **Instalar o NexQ mais novo**, **Tentar novamente** ou **Abrir pasta de dados**. Os detalhes e o que cada escolha faz estão em [Espaços de trabalho](workspaces.md#if-nexq-cant-open-your-meetings). Uma restauração ou **Começar com um banco de dados vazio** mantém os arquivos antigos de lado como `nexq.db.damaged-` e um número.

### "O arquivo das suas reuniões tem alguns danos" {#your-meetings-file-has-some-damage}

A verificação diária encontrou danos no arquivo aberto. O NexQ continua trabalhando com ele e não alterou nada. O aviso nomeia a pasta de dados do aplicativo e diz quantas cópias das suas reuniões existem ali. Confirme que você tem uma cópia em que confia e [relate o problema](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml) com o seu log se se repetir.

### Uma reunião diz que não está arquivada em um espaço de trabalho {#a-meeting-says-it-is-not-filed-in-a-workspace}

O espaço de trabalho em que você a iniciou foi arquivado, excluído ou não pôde ser lido, então o NexQ não usou outro. A reunião não usa material de nenhum espaço de trabalho. Escolha um espaço de trabalho no botão de espaço de trabalho da janela da reunião para arquivá-la, ou depois em **Sem espaço** na lista de espaços de trabalho, um por um ou todos de uma vez ([detalhes](workspaces.md#meetings-in-no-workspace)).

### Um documento não pode ser lido {#a-document-cannot-be-read}

Se um PDF individual não puder ser lido, tente exportar um PDF novo com camada de texto, ou converta-o em um arquivo TXT ou Markdown. Se documentos válidos e notas novas também não puderem ser adicionados, saia do NexQ por completo pelo menu da bandeja (Sair do NexQ), depois reabra-o e tente um pequeno arquivo de texto. Fechar só a janela pode deixar o aplicativo em execução.

### Um documento ou uma pasta aparece como "Ausente" {#a-document-or-folder-shows-missing}

O arquivo ou a pasta foi movido ou excluído. Clique em **Remover** na linha dele, ou ponha-o de volta onde estava. Se for uma pasta ou uma ferramenta, confira **Configurações > Fontes pessoais**: depois de uma [redefinição das configurações](#settings-restored-or-reset), a lista ali pode precisar ser preenchida de novo.

### Uma pasta parece desatualizada {#a-folder-doesnt-seem-up-to-date}

O NexQ vigia as pastas da Biblioteca e lê um arquivo alterado alguns segundos depois que ele para de mudar. Em uma unidade de rede isso pode não funcionar: a pasta ainda é verificada a cada 30 minutos. Abra o menu **...** da linha da pasta e escolha **Reindexar agora** para verificar na hora. Veja [Espaços de trabalho](workspaces.md#folder-text-search).

### O chat do espaço de trabalho não encontra algo {#workspace-chat-doesnt-find-something}

- Confira as fontes da resposta e abra **Contexto** para ver o que a resposta viu.
- Se ela disser "N itens não couberam", clique em **Pesquisar mais a fundo**.
- Uma reunião que você deixou de fora do chat, um documento que você removeu do espaço de trabalho e qualquer coisa de outro espaço de trabalho não são usados. Veja [O que é compartilhado entre espaços de trabalho](workspaces.md#what-is-shared-between-workspaces).
- Arquivos com mais de 2 MB, arquivos ocultos e arquivos com nomes como `.env` ou que contêm `secret` ou `password` são ignorados. A linha da pasta mostra **N arquivos ignorados**, e clicar nela lista cada arquivo com o motivo.
- Se a Biblioteca disser **Ainda indexando**, ou a resposta disser "Ainda indexando: 40 de 300 reuniões podem ser pesquisadas", as reuniões mais antigas podem estar faltando até terminar. A indexação espera enquanto uma reunião está em andamento, então uma reunião que você acabou de encerrar pode demorar um pouco.

### O chat do espaço de trabalho diz que uma ferramenta está desativada {#workspace-chat-says-a-tool-is-off}

O Codex, o Antigravity e o OpenCode ainda não podem perguntar antes de uma ferramenta que altera algo, então essas ferramentas ficam desativadas no chat. Com o Claude, atualize a ferramenta de linha de comando do Claude para a versão 2.1.328 ou mais nova. Os modelos de API e locais não podem usar ferramentas de forma alguma. Veja [Chat do espaço de trabalho](workspace-chat.md#tool-approval).

### O OpenCode diz "Escolha um modelo" {#opencode-says-pick-a-model}

O OpenCode está conectado, mas um nível ainda não tem modelo, então o NexQ não o está usando. O NexQ nunca escolhe um modelo por você, porque o primeiro da lista do OpenCode poderia ser uma chave do seu ambiente que cobra você. Abra **Configurações > Provedores de LLM > OpenCode** e escolha um modelo para **Rápido** e para **Profundo**. Os modelos são agrupados por provedor, e um provedor que está ali só por causa de uma chave neste PC é marcado como **pago por uso**. Se a lista estiver vazia, execute `opencode auth login` em um terminal e depois clique em **Verificar conexão**. Um modelo que o OpenCode deixou de oferecer também não é substituído para você: escolha outro.

### O OpenCode diz "Requer o OpenCode 1.19.x" {#opencode-says-needs-opencode-119x}

O NexQ só funciona com o OpenCode 1.19.x, porque o seu bloqueio (as configurações que impedem o OpenCode de executar comandos ou ler os seus arquivos) foi escrito para essa linha de versões, e uma diferente poderia não respeitá-lo. O NexQ nem inicia o OpenCode em outra versão, mais nova ou mais antiga. Em um terminal, execute `npm i -g opencode-ai@1.19`; isso também faz você voltar de uma versão mais nova. Depois clique em **Verificar conexão**. O OpenCode pode se atualizar sozinho além da 1.19; para ficar na 1.19, defina `"autoupdate": false` na sua própria configuração do OpenCode (`opencode.json`). Quando uma linha mais nova for testada, uma atualização do NexQ avisará.

### "Algo que esta resposta usou foi movido para fora deste espaço de trabalho" {#something-this-answer-used-was-moved-out-of-this-workspace}

Você moveu ou excluiu uma reunião, tirou um arquivo ou mudou o que o espaço de trabalho usa enquanto a resposta estava sendo escrita, ou logo depois. A resposta foi interrompida e removida, e só a sua pergunta fica. Clique em **Perguntar de novo**. Veja [Chat do espaço de trabalho](workspace-chat.md#when-something-an-answer-used-leaves-the-workspace).

### "Uma resposta ao vivo teve prioridade" {#a-live-answer-took-priority}

Uma reunião está em andamento, e a resposta ao vivo dela precisava do mesmo servidor local (Ollama, LM Studio ou um servidor personalizado local) que a resposta do seu chat. Clique em **Tentar novamente** quando a resposta ao vivo terminar, ou use outro provedor para o chat.

### A janela da reunião perdeu um painel {#the-meeting-window-lost-a-panel}

Abra **Layout** na janela da reunião e marque o painel em **Painéis**. Um painel oculto não está perdido. **Voltar ao Clássico** traz de volta a disposição padrão. Se **Layout bloqueado** estiver ativado, desbloqueie-o antes. Veja [Layout da janela da reunião](meeting-layout.md).

### Seguir a minha voz fica indisponível ou perde o ponto {#follow-my-voice-is-unavailable-or-loses-the-place}

O painel diz por quê quando fica indisponível: uma reunião presencial, um microfone silenciado ou nenhum mecanismo de fala para o seu lado. Se ele perde o seu ponto, role até onde você está e ele retoma. Veja os [limites honestos](talking-points.md#honest-limits).

### As notas ao vivo ou o briefing pausaram {#live-notes-or-the-brief-paused}

- **Continuar fazendo anotações?** ou **Continuar o briefing?** significa que o limite foi atingido. Escolha **Continuar** ou **Parar**. Veja [Notas ao vivo e o briefing](live-notes-and-brief.md#cost-and-the-limit).
- **Notas pausadas** ou **Notas paradas** (e **O briefing foi pausado** ou **O briefing parou**) com um motivo significa que o modelo não conseguiu responder: uma chave faltando, um limite do plano ou um servidor que não está em execução. Clique em **Alterar modelo**, depois em **Tentar novamente** ou **Recomeçar as notas**.
- **Não coberto: de 2:00 a 40:00** significa que parte da chamada nunca chegou às notas (as notas estavam no modo manual, ou a última atualização falhou ou ficou sem tempo). Clique em **Atualizar notas**, no painel ou na aba **Notas** da reunião: um clique cobre tudo, dentro do limite. Se as notas pararam no limite, **Continuar** o aumenta e cobre o resto. Se disser **Não atualizado**, o motivo é dado: outra reunião está ao vivo, o limite foi atingido ou não há nada de novo para acrescentar. O título das notas (por exemplo **Parou por um limite de uso**) diz como elas terminaram.
- Um botão que você espera, como **Retomar** ou **Tentar novamente**, só aparece quando pode fazer algo no estado atual.
- **As notas agora usam (provedor) (online)** significa que o seu modelo Automático passou de um modelo no seu PC (Ollama) para um provedor online, então a transcrição agora vai para a internet. Dispense o aviso, ou escolha você mesmo o modelo em **Configurações > Notas ao vivo e briefing**.
- **Não foi possível escrever o resumo** na aba Resumo de uma reunião: o resumo automático falhou (uma chave faltando, um limite do plano ou um servidor que não está em execução). Corrija a causa e depois clique em **Tentar novamente**. Nada é tentado de novo sozinho.
- O briefing diz **O briefing está desativado neste espaço de trabalho** quando a chave do espaço de trabalho está desativada. Ative-a no painel Briefing. Essa chave é a única.

## Problemas da sobreposição {#overlay-issues}

### A sobreposição não aparece {#overlay-not-showing}

**Problema**: A janela de sobreposição não aparece ao iniciar uma reunião.

**Solução**:

1. **Confirme que uma reunião está ativa.** A sobreposição só aparece durante uma reunião ativa. Pressione `Ctrl+M` para iniciar uma reunião antes.
2. Pressione `Ctrl+B` para alternar a janela de sobreposição
3. A sobreposição pode estar fora de alcance, por exemplo depois que você desconectou um monitor. Use **Configurações > Geral > Redefinir posições das janelas**, ou o item de menu da bandeja **Trazer janelas para esta tela**. Os dois colocam o painel e a janela da reunião de volta em uma só tela ([detalhes](meeting-layout.md#where-the-windows-come-back))
4. Confira se há uma segunda entrada do NexQ na barra de tarefas do Windows: a sobreposição pode estar minimizada
5. Reinicie o NexQ. A sobreposição volta para onde foi salva para os monitores que você tem agora, dentro de uma tela. Se não voltar, use a redefinição do passo 3

### A sobreposição não fica por cima {#overlay-not-staying-on-top}

**Problema**: A sobreposição some atrás de outras janelas.

**Solução**:

- A sobreposição vem configurada como sempre visível por padrão. Se ela não está ficando por cima, alguns aplicativos em tela cheia podem anular esse comportamento
- Tente executar o seu aplicativo de reunião em modo janela em vez de tela cheia
- No macOS, confira se **Manter o NexQ por cima** está ativado: a janela da reunião flutua então também sobre aplicativos em tela cheia, e o NexQ não tem ícone no Dock enquanto ela aparece
- Confira se nenhum outro aplicativo sempre visível está disputando a posição mais alta

**No Linux com Wayland** (o padrão no GNOME e no KDE Plasma), os aplicativos não conseguem se manter por cima: o Wayland não tem como um aplicativo pedir isso, então a sobreposição vai para trás da janela em que você clica. No X11 ela fica por cima. O seu desktop pode mantê-la ali em vez disso:

- **GNOME**: clique na janela da reunião, pressione `Alt+Space` e escolha **Sempre no topo**. O GNOME lembra isso para essa janela até você sair do NexQ.
- **KDE Plasma**: clique na janela da reunião, pressione `Alt+F3` e escolha **Manter acima das outras**. Para manter assim entre reuniões, abra o mesmo menu e escolha **Mais ações > Configurar opções especiais da janela…**, depois **Adicionar propriedade… > Manter acima das outras janelas** e defina como **Forçar**. A regra corresponde à classe de janela do NexQ; para limitá-la à janela da reunião, combine também o título de janela `NexQ Overlay`.

### Ocultar no compartilhamento de tela no Linux {#hide-from-screen-share-on-linux}

**Problema**: Ocultar no compartilhamento de tela fica acinzentado no Linux, ou o NexQ ainda aparece quando você compartilha a tela.

No Linux um aplicativo não consegue ocultar a própria janela de um compartilhamento de tela: o desktop decide o que entra em uma captura, então isso depende do seu. **Configurações > Geral** diz o que o seu consegue fazer.

- **KDE Plasma 6.6 ou posterior (Wayland)**: tem suporte. O NexQ pede ao KWin que mantenha as janelas dele fora de compartilhamentos de tela, gravações e capturas de tela, igual a **Ocultar das capturas de tela e gravações de tela** no menu da janela (`Alt+F3 > Mais ações`).
- **KDE Plasma anterior ao 6.6**: atualize o Plasma, ou compartilhe uma única janela em vez da tela inteira.
- **GNOME**: o GNOME ainda não oferece isso aos aplicativos. Compartilhe uma única janela (o seu navegador ou o aplicativo de reunião) em vez da tela inteira, e o NexQ fica de fora.
- **Hyprland**: adicione à sua configuração uma regra de janela para o NexQ com `no_screen_share` (Hyprland 0.52 e posteriores; `noscreenshare` nas 0.50 e 0.51). `hyprctl clients` mostra a classe a combinar. O Hyprland então desenha as janelas do NexQ como caixas pretas em um compartilhamento.
- **Sessões X11**: não é possível: qualquer aplicativo pode capturar a tela inteira no X11. Use uma sessão Wayland, ou compartilhe uma única janela.

## Problemas de desempenho {#performance-issues}

### Uso alto de CPU {#high-cpu-usage}

**Problema**: O NexQ está usando CPU demais, deixando o sistema lento.

**Solução**:

- O **STT do Whisper local** é a causa mais comum. Troque para um provedor de STT na nuvem (Web Speech API, Deepgram ou Groq) para reduzir bastante o uso de CPU
- O **LLM local** (Ollama com modelos grandes) também pode exigir muita CPU durante a geração. Considere usar um provedor de LLM na nuvem para gastar menos recursos
- Feche a barra lateral do Log de chamadas de IA se você não precisa depurar as chamadas em tempo real
- Reduza a duração da janela de contexto nas Configurações para enviar menos dados da transcrição ao LLM

### Uso alto de memória {#high-memory-usage}

**Problema**: O uso de memória do NexQ cresce com o tempo durante reuniões longas.

**Solução**:

- Reuniões longas acumulam segmentos de transcrição na memória. Isso é esperado
- Encerre e reinicie as reuniões de tempos em tempos em sessões muito longas (mais de 4 horas)
- Remova da Biblioteca dos seus espaços de trabalho os documentos de que você não precisa mais
- Se você usa RAG local, o índice de embeddings consome memória proporcional ao tamanho dos documentos

## Dados e armazenamento {#data-and-storage}

### Onde ficam os meus dados? {#where-is-my-data-stored}

O NexQ guarda todos os dados no diretório de dados do aplicativo:

```
%APPDATA%\com.nexq.app\
```

No macOS: `~/Library/Application Support/com.nexq.app/`

No Linux: `~/.local/share/com.nexq.app/`

Isso inclui:
- O banco de dados SQLite `nexq.db` (espaços de trabalho, reuniões, transcrições, chats, notas, interações com a IA)
- `nexq-before-workspaces.db`, uma cópia de segurança feita uma vez quando você atualizou pela primeira vez para os espaços de trabalho. Ela é excluída após 14 dias ([detalhes](workspaces.md#what-happens-when-you-upgrade))
- Arquivos de configurações: `config.json`, `nexq-settings.json` e `translation-config.json`, cada um com uma cópia `.bak`
- Modelos de STT baixados (subdiretório `models/`)
- Gravações de áudio, se a gravação estiver ativada (subdiretório `recordings/`)
- Cópias dos documentos que você adiciona à biblioteca (subdiretório `context/`)
- Índice de RAG e embeddings

Até a versão 3.7, o macOS e o Linux guardavam as gravações em `~/.config/com.nexq.app/recordings` e os documentos da biblioteca em `~/.nexq/context`. Uma versão mais nova os move para a pasta de dados na primeira vez que inicia. Se um arquivo não puder ser movido, ele fica onde estava e o NexQ tenta de novo na próxima vez que iniciar; até ser movido, essa gravação não pode ser reproduzida no NexQ (nada é excluído).

### Configurações restauradas ou redefinidas {#settings-restored-or-reset}

**Problema**: Depois de iniciar o NexQ, um aviso diz **Configurações restauradas** ou **Algumas configurações foram redefinidas**.

**O que aconteceu**: O NexQ confere os seus arquivos de configurações toda vez que inicia. Se um arquivo não puder ser lido (por exemplo, o PC ficou sem energia enquanto ele era gravado), o NexQ nunca o substitui em silêncio pelos padrões.

- Ele move o arquivo danificado de lado como `config.json.corrupt-` seguido de um número (o mesmo para os outros dois arquivos). Os três mais recentes são guardados.
- Se ele tem uma boa cópia (`config.json.bak`, atualizada a partir de um arquivo válido ao iniciar e a cada cerca de 10 minutos), ele a coloca de volta. O aviso diz **Configurações restauradas** e "O NexQ recolocou a última boa cópia". Você pode perder as mudanças dos últimos minutos.
- Se não há uma boa cópia, esse arquivo começa dos padrões. O aviso diz **Algumas configurações foram redefinidas** e diz quais: as suas configurações (`config.json`), as suas preferências de atualização ou as suas configurações de tradução. Você pode ver a configuração inicial de novo.

O aviso nomeia o arquivo danificado e fica até você fechá-lo.

**Solução**:

- Se as configurações foram restauradas, confira se o provedor, o mecanismo de fala e os atalhos são o que você espera.
- Se foram redefinidas, configure de novo o seu provedor e o seu mecanismo de fala. As chaves de API ficam no Gerenciador de Credenciais do Windows, não nesses arquivos, então não se perdem.
- As suas pastas de notas e ferramentas podem aparecer como **Ausente** na Biblioteca de um espaço de trabalho até você adicioná-las de novo. O lugar delas nos seus espaços de trabalho é mantido.
- Guarde o arquivo `.corrupt-` até ter certeza de que nada está faltando. Se um problema se repetir, [relate-o](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml) com o seu log.

### Chaves de API {#api-keys}

As chaves de API são guardadas no **Gerenciador de Credenciais do Windows**, não em arquivos. Você pode vê-las ou removê-las em Configurações do Windows > Gerenciador de Credenciais, ou pelo painel de Configurações do NexQ. Desinstalar o NexQ as mantém, a menos que você marque **Also delete my meetings, recordings, settings and API keys** (excluir também minhas reuniões, gravações, configurações e chaves de API) no desinstalador. Essa caixa também exclui as suas reuniões, gravações e configurações, e não dá para desfazer.

## Coletando logs para um relatório de bug {#collecting-logs-for-a-bug-report}

O NexQ (v2.27 e posteriores) grava um arquivo de log no seu computador. Ele registra o que o aplicativo fez: dispositivos de áudio abertos, conexões de STT, erros e quantas linhas de transcrição cada lado produziu. Ele nunca contém o texto da sua transcrição, e as chaves de API são removidas automaticamente.

### O jeito rápido: copie o log recente {#quick-way-copy-the-recent-log}

1. Abra **Configurações → Sobre → Diagnóstico**.
2. Clique em **Copiar log recente**.
3. Cole no campo **Logs** do [relatório de bug](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml).

### Anexe o arquivo inteiro {#attach-the-whole-file}

Clique em **Abrir pasta do log** na mesma seção e arraste o `nexq.log` para o relatório de bug. A pasta é:

| Windows | macOS | Linux |
|---|---|---|
| `%LOCALAPPDATA%\com.nexq.app\logs\` | `~/Library/Logs/com.nexq.app/` | `~/.local/share/com.nexq.app/logs/` |

Os logs mais antigos ficam como `nexq.1.log` a `nexq.4.log`; a pasta nunca passa de cerca de 20 MB.

### Para problemas difíceis de reproduzir {#for-hard-to-reproduce-problems}

1. Ative o **Log detalhado** em Configurações → Sobre → Diagnóstico.
2. Reproduza o problema (por exemplo, inicie uma reunião e fale por 30 segundos).
3. Copie o log recente ou anexe o `nexq.log` e depois desative o log detalhado de novo.

### Durante uma reunião {#during-a-meeting}

O **Log de desenvolvimento** mostra as mesmas mensagens de STT e de áudio ao vivo: pressione `Ctrl+Shift+L` na janela da reunião (ou clique no ícone de terminal). Uma captura de tela dele ajuda quando o arquivo de log não está disponível, por exemplo em versões anteriores à v2.27.

Dê uma olhada em um log antes de publicá-lo: nomes de arquivos, nomes de dispositivos e mensagens de erro dos provedores podem aparecer nele.

## Ainda precisa de ajuda? {#still-need-help}

Se o seu problema não está coberto aqui, estes guias podem ajudar:

- [Guia de configuração de áudio](audio-setup.md): configuração detalhada dos dispositivos de áudio e solução de problemas
- [Guia de provedores de IA](ai-providers.md): configuração, comparação e opções dos provedores
- [Usando o Context Intelligence (RAG)](rag-context.md): problemas de carregamento e indexação de documentos
- [Espaços de trabalho](workspaces.md): espaços de trabalho, a Biblioteca e a atualização
- [Chat do espaço de trabalho](workspace-chat.md): perguntas sobre reuniões e arquivos
- [Primeiros passos](getting-started.md): passo a passo da configuração inicial
