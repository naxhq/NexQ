---
sourceHash: 78f4ec1f264e
sidebarLabel: Provedores de IA
description: Compare os provedores de reconhecimento de fala e de modelos de linguagem do NexQ, locais ou na nuvem, e configure o que combina com o seu uso.
---

# Como escolher provedores de IA {#choosing-ai-providers}

O NexQ usa dois tipos de provedores de IA: **reconhecimento de fala (STT)** para a transcrição e **modelos de linguagem (LLM)** para a ajuda da IA. Este guia compara todos os provedores disponíveis e ajuda você a escolher os certos para o seu caso.

## Comparação dos provedores de STT {#stt-provider-comparison}

![Painel de configurações dos Provedores de STT](../../website/public/screenshots/docs/settings-stt-providers.webp)

O NexQ tem suporte a 13 provedores de STT. Cada canal ("Você" e "Outros") pode usar um provedor diferente.

| Provedor | Tipo | Custo | Precisão | Velocidade | Melhor para |
|----------|------|------|----------|-------|----------|
| Web Speech API | Integrado, online (sem chave) | Grátis | Boa | Tempo real | Configuração rápida, sessões longas, inglês |
| Deepgram | Nuvem | Pago por uso | Excelente | Tempo real | Uso em produção, alta precisão; o Flux sabe quando um falante termina |
| Groq Whisper | Nuvem | Plano gratuito | Muito boa | Muito rápida | Alta precisão sem custo |
| [Whisper API](#custom-whisper-endpoint-local-servers) | Nuvem ou próprio servidor | Preço da OpenAI / grátis em servidor próprio | Muito boa | Em lotes (~5 s) | OpenAI ou o seu próprio servidor compatível |
| Cartesia | Nuvem | Pago por segundo | Muito boa | Tempo real | Linhas que terminam quando o falante termina (inglês, francês, hindi, japonês, espanhol) |
| Whisper.cpp (local) | Local | Grátis | Excelente | Lenta | O Tiny pode acompanhar ao vivo em PCs rápidos. O Base e os modelos maiores aparecem como "Somente arquivos na maioria dos PCs": leem bem gravações, mas continuam selecionáveis para uso ao vivo. O Parakeet é a escolha local ao vivo |
| ONNX Runtime | Local | Grátis | Boa | Média | Opção local equilibrada |
| Sherpa-ONNX | Local | Grátis | Boa | Média | Opção local leve |
| ORT Streaming | Local | Grátis | Boa | Média | Inferência local em streaming |
| Parakeet TDT | Local | Grátis | Muito boa | Média | Opção local de alta qualidade. O Orukeet, um ajuste multilíngue do Parakeet TDT 0.6B v3 (25 idiomas europeus), é um segundo modelo dentro dele, com licença CC BY-SA 4.0 |
| GigaAM Streaming | Local | Grátis | Muito boa | Média | Texto ao vivo em russo e inglês enquanto as pessoas falam, a partir de um modelo de 250 MB por lado. Baixe em Configurações > Provedores de STT > GigaAM Streaming |
| Nemotron streaming (dentro do ORT Streaming) | Local | Grátis | Muito boa | Média | Texto ao vivo enquanto as pessoas falam, a partir de um modelo de 0,75 GB por lado; inglês, ou 28 idiomas. Limite conhecido: em uma CPU de notebook, as primeiras palavras ao vivo podem levar de 1,3 a 1,6 segundo; o Parakeet é mais rápido |
| Azure Speech | Nuvem | Pago por uso | Excelente | Em lotes (~5 s) | Transcrição existente pela API REST do Azure Speech |
| Azure MAI Streaming | Nuvem | [Preços do Azure](https://azure.microsoft.com/en-us/pricing/details/speech/) | Ainda sem nota (versão prévia) | Streaming em tempo real | Transcrição ao vivo multilíngue; atualizações provisórias e finais do Azure |
| Windows Speech | Integrado, online (sem chave) | Grátis | Razoável | Tempo real | Alternativa sem chave para o seu microfone no Windows |

O **Azure Speech** e o **Azure MAI Streaming** são provedores separados. O Azure Speech continua sendo a opção em lotes baseada em REST; o Azure MAI Streaming usa o modelo `mai-transcribe-2-streaming` da Microsoft para transcrições incrementais ao vivo. Veja a [configuração do Azure MAI Streaming](#azure-mai-streaming-public-preview) abaixo.

### Como escolher um provedor de STT {#choosing-an-stt-provider}

**Comece pela Web Speech API** se você quer uma transcrição sem configuração. Ela funciona de imediato, não custa nada e lida bem com sessões longas.

**Use a Deepgram ou o Groq** se você precisa de mais precisão. O modelo Nova-3 da Deepgram é a opção em tempo real mais precisa. O Groq oferece excelente precisão em um plano gratuito. Se você depende da **Resposta automática**, escolha o modelo **Flux** da Deepgram (Configurações > Provedores de STT > Deepgram > Modelo): o Flux decide quando um falante terminou, então o NexQ responde a uma pergunta assim que ela é feita, em vez de esperar 1,5 segundo de silêncio, e pode começar diante de um provável fim. Escolha **Flux** para inglês ou **Flux Multilingual** para inglês, espanhol, francês, alemão, hindi, russo, português, japonês, italiano e holandês. O Flux não distingue falantes, então as reuniões presenciais no Flux mostram um único falante "Sala". O NexQ envia silêncio ao Flux, que precisa dele para ouvir onde um turno termina, então o tempo de silêncio conta no seu uso da Deepgram; com a Nova, o NexQ pula os silêncios longos. Silenciar um canal fecha o seu fluxo do Flux, então o tempo silenciado não custa nada.

**Use a Cartesia** se você quer que cada linha da transcrição termine onde o falante realmente termina uma ideia. O modelo ink-2 da Cartesia decide onde cada turno termina pelo que está sendo dito, não só pelas pausas. Ele transcreve inglês, francês, hindi, japonês e espanhol, e detecta qual deles está sendo falado. A Cartesia cobra cada segundo de áudio que recebe enquanto um canal não está silenciado, silêncio incluído: cerca de 3 créditos por segundo para cada canal que a usa. Silenciar um canal fecha o seu fluxo da Cartesia, então o tempo silenciado não custa nada. Para reduzir o custo pela metade, use a Cartesia para "Outros" e o Web Speech para "Você".

**Use um provedor local** se a privacidade é essencial ou se você precisa funcionar offline. Para a transcrição ao vivo, comece pelo Parakeet TDT 0.6B v3: ele acompanha uma reunião na maioria dos PCs. Para russo ao vivo, experimente o **GigaAM Streaming**: ele escreve as palavras enquanto as pessoas falam e cuida só de russo e inglês (ele não detecta o idioma, então escolha um para aquele lado). O Whisper com o modelo large-v3 dá a melhor precisão local, mas exige bastante CPU e RAM. Ele está marcado como **Somente arquivos na maioria dos PCs**, então use-o para gravações, ou confira com **Verificar a velocidade neste PC** antes de depender dele ao vivo. Os modelos menores (tiny, base) são mais rápidos, mas menos precisos.

**Para transcrição em ucraniano**, escolha **Ucraniano** em Configurações > Provedores de STT > Idioma da transcrição. Para transcrição ao vivo offline, use o Parakeet TDT 0.6B v3 ou um modelo offline Sherpa-ONNX/ORT. Os modelos do Whisper.cpp além do Tiny estão marcados como **Somente arquivos na maioria dos PCs**, então servem melhor para gravações do que para chamadas ao vivo. As opções na nuvem incluem a Deepgram Nova-3, o Azure Speech, o Azure MAI Streaming, o Groq Whisper e a Whisper API da OpenAI. Inicie uma nova reunião depois de mudar o idioma. Um lado com idioma próprio (veja [Um idioma diferente para cada lado](#a-different-language-for-each-side)) ignora esta configuração.

**Para transcrição em vietnamita**, escolha **Vietnamita** em Configurações > Provedores de STT > Idioma da transcrição. A Deepgram Nova-3, o Azure Speech, o Azure MAI Streaming e os modelos multilíngues do Whisper têm suporte a vietnamita; escolha um modelo que aceite o idioma em cada canal. Os modelos Parakeet incluídos não têm suporte a vietnamita. Uma mudança de idioma vale quando o provedor de STT se reconecta, então inicie uma nova reunião depois de mudá-lo. Um lado com idioma próprio ignora esta configuração.

**Para detectar o idioma falado**, escolha **Detecção automática** em Configurações > Provedores de STT > Idioma da transcrição ou em Áudio e dispositivos > Idioma da transcrição. Escolha um provedor que detecte o idioma para cada lado definido como Detecção automática: Deepgram Nova-3 ou Flux Multilingual, Azure MAI Streaming, Parakeet TDT 0.6B v3, Orukeet, Nemotron 3.5 ASR Streaming (um modelo do ORT Streaming), Groq Whisper, Whisper API ou Cartesia. Os idiomas detectados dependem do modelo. Inicie uma nova reunião depois de mudar o idioma.

Estes não detectam o idioma: Web Speech, Windows Speech, Azure Speech, GigaAM Streaming, Sherpa-ONNX, os zipformers do ORT Streaming e o Nemotron Speech Streaming EN, e o Parakeet CTC 110M. Se um lado definido como Detecção automática usar um deles, o NexQ mostra um aviso nas configurações, e quando uma reunião começa esse lado não é transcrito (uma troca no meio da reunião para um deles é recusada, exceto para o Web Speech, que para com um aviso). Escolha um idioma ou mude o provedor desse lado.

**Para fala que troca de idioma no meio da frase**, como ucraniano com termos técnicos em inglês, use a **Deepgram Nova-3** com **Detecção automática**. Essa combinação ativa a [transcrição multilíngue da Nova-3](https://developers.deepgram.com/docs/nova-3-language-prompting), que a Deepgram cobra a uma taxa maior do que a Nova-3 de um só idioma (veja os [preços da Deepgram](https://deepgram.com/pricing)).

**Quais mecanismos cobrem quais idiomas:** o Parakeet TDT 0.6B v3 e o Orukeet cobrem 25 idiomas europeus (incluindo ucraniano e russo, mas não chinês, japonês, coreano, hindi, árabe nem turco). O Deepgram Flux é só em inglês; o Flux Multilingual cobre inglês, espanhol, francês, alemão, hindi, russo, português, japonês, italiano e holandês. O Azure MAI Streaming tem suporte à detecção automática multilíngue e a locales explícitos aceitos; veja a [lista de idiomas da Microsoft](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming). O Nemotron 3.5 ASR Streaming cobre 28 idiomas (inglês, espanhol, francês, italiano, português, holandês, alemão, turco, russo, árabe, hindi, japonês, coreano, vietnamita, ucraniano, polonês, sueco, tcheco, norueguês bokmål, dinamarquês, búlgaro, finlandês, croata, eslovaco, chinês, húngaro, romeno e estoniano). O GigaAM Streaming cobre só russo e inglês. O Parakeet CTC 110M, os zipformers do ORT Streaming, o Nemotron Speech Streaming EN, os zipformers em inglês do Sherpa-ONNX e os modelos `.en` e Distil do Whisper.cpp são só em inglês. Dos outros modelos do Sherpa-ONNX, o zipformer Chinês/Multilíngue cobre só chinês (não inglês) e o SenseVoice Small cobre chinês, inglês, japonês e coreano. Para chinês, use a Deepgram Nova-3, um modelo multilíngue do Whisper, o Azure Speech, o Azure MAI Streaming ou o Sherpa-ONNX SenseVoice Small.

### Endpoint personalizado do Whisper (servidores locais) {#custom-whisper-endpoint-local-servers}

O provedor **Whisper API** pode enviar o áudio a qualquer servidor que fale a API `/v1/audio/transcriptions` da OpenAI em vez de à OpenAI, por exemplo o [faster-whisper-server / Speaches](https://github.com/speaches-ai/speaches) ou um adaptador para outro modelo de fala. Só o áudio vai para o servidor que você escolher, então um servidor na sua própria máquina o mantém fora da internet.

1. Abra Configurações > Provedores de STT e escolha **Whisper API**.
2. Em **Endpoint**, digite a URL base do servidor, por exemplo `http://127.0.0.1:8000/v1`. Uma URL `.../audio/transcriptions` colada é cortada para você. Ela deve começar com `http://` ou `https://`.
3. Em **Modelo**, digite o nome do modelo que o servidor espera, por exemplo `Systran/faster-whisper-small`.
4. Deixe o campo da chave vazio se o servidor não precisar de uma, depois clique em **Salvar e testar**.

O que saber:

- **A sua chave da OpenAI fica separada.** Com um endpoint definido, o campo da chave é "Chave de API deste servidor (opcional)" e é salvo à parte. A chave da OpenAI nunca é enviada a um servidor personalizado. Limpe o campo Endpoint para voltar à OpenAI e à sua chave da OpenAI salva.
- **Vazio significa OpenAI.** Com Endpoint e Modelo vazios, o NexQ usa `https://api.openai.com/v1` e `whisper-1`, o que exige uma chave da OpenAI. Você também pode definir só o **Modelo** (por exemplo `gpt-4o-transcribe`) para ficar na OpenAI com outro modelo.
- **Não é streaming ao vivo.** A Whisper API envia o áudio em lotes de cerca de 5 segundos, então o texto aparece alguns segundos depois de ser falado. Para texto palavra por palavra, use a Deepgram, a Cartesia ou um mecanismo local de streaming.
- **Salvar e testar** envia meio segundo de silêncio ao endpoint de transcrição do servidor, então um servidor que não consegue transcrever falha no teste em vez de passar.
- **`http://` para outra máquina** envia a chave sem criptografia. O NexQ avisa quando uma chave está definida. Use `https://` ou mantenha o servidor neste computador.

### Azure MAI Streaming (versão prévia pública) {#azure-mai-streaming-public-preview}

O **Azure MAI Streaming** é um provedor separado (`azure_mai_streaming`) que usa o modelo `mai-transcribe-2-streaming` da Microsoft. Ele não é o provedor **Azure Speech** já existente (`azure_speech`), que ainda envia pequenos lotes de áudio à API REST do Azure Speech. O novo provedor usa o [SDK oficial do Azure Speech para JavaScript](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk), incluído no NexQ; você não precisa instalar o Node.js, o SDK nem outro ambiente de execução.

O modelo transmite texto **provisório** que se atualiza enquanto alguém fala, seguido dos resultados **finais** do Azure para os trechos confirmados. Por padrão usa a detecção automática multilíngue de idioma; em vez disso, você pode definir um locale aceito explícito para cada lado. Ele **não** distingue falantes. O NexQ continua mantendo o seu microfone ("Você") e o áudio do sistema ("Outros") em canais separados, mas este provedor não identifica vários falantes dentro de um canal. Este modelo está em versão prévia pública; a Microsoft observa atualmente que os recursos em versão prévia não têm SLA e não são recomendados para cargas de trabalho de produção. Consulte a [visão geral](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming) da Microsoft para ver a disponibilidade atual e os limites da versão prévia.

#### Configure o Azure MAI Streaming {#set-up-azure-mai-streaming}

1. Abra o [portal do Azure](https://portal.azure.com/) e vá para os [Recursos do Azure AI Services](https://portal.azure.com/#browse/Microsoft.CognitiveServices%2Faccounts).
2. Crie um recurso **Speech** em uma das regiões de atendimento aceitas pelo modelo: `swedencentral`, `centralus`, `eastus2` ou `southeastasia`. Veja as [informações de regiões de atendimento](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming#availability-and-regions) da Microsoft.
3. Abra a página **Chaves e Ponto de extremidade** do recurso. Copie uma chave do recurso Speech e anote o identificador da região. A chave e a região devem vir do mesmo recurso.
4. No NexQ, abra **Configurações > Provedores de STT**, selecione **Azure MAI Streaming**, digite a chave e a região e clique em **Salvar e testar**.
5. Em **Configurações > Áudio e dispositivos**, escolha **Azure MAI Streaming** para **Você**, **Outros** ou ambos. Defina o idioma de cada lado como **Detecção automática** ou como um locale aceito.

A [integração com o SDK do Azure Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk) é o caminho que o NexQ usa. A [Foundry Realtime API](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-realtime), separada, da Microsoft usa uma integração WebSocket compatível com a OpenAI e exige uma implantação de modelo do Foundry. Você **não** precisa criar uma implantação do Foundry nem configurar essa Realtime API para usar o Azure MAI Streaming no NexQ.

#### Confira a transcrição ao vivo {#verify-live-transcription}

- Em uma reunião de teste, fale no microfone escolhido e toque uma fala pelo dispositivo de áudio do sistema escolhido. Confira cada lado que você configurou.
- Confirme que as palavras provisórias se atualizam enquanto você fala e que os resultados finais do Azure se firmam na transcrição.
- Experimente a **Detecção automática** e depois um locale aceito explícito, se quiser comparar.
- Se várias pessoas dividem um canal, espere que as palavras delas apareçam sem rótulos de falante do Azure; a distinção de falantes não tem suporte.

### Um idioma diferente para cada lado {#a-different-language-for-each-side}

Quando você e os outros falam idiomas diferentes, dê a cada lado o seu. Abra **Configurações > Áudio e dispositivos** e use o menu **Idioma** de cada cartão: **Você**, **Outros** ou **Sala** em uma reunião presencial. O menu começa em **Padrão** (ele nomeia o idioma de transcrição atual), que segue o **Idioma da transcrição** compartilhado (Configurações > Provedores de STT, e no alto de Áudio e dispositivos), então nada muda até você escolher um.

Por exemplo, se você fala português e os outros falam espanhol, deixe Você em **Padrão** (português) e defina Outros como **Espanhol**. O provedor de cada lado então escuta no seu próprio idioma. Um lado também pode ser definido como **Detecção automática**, que precisa de um provedor que detecte o idioma (veja a lista acima); o outro lado mantém o seu idioma.

Mudar o idioma de um lado durante uma reunião reinicia a transcrição por um instante, como mudar de provedor, então você não precisa iniciar uma nova reunião. As dicas de idioma em cada cartão (por exemplo, o Flux não transcreve ucraniano) seguem o idioma próprio daquele lado.

## Comparação dos provedores de LLM {#llm-provider-comparison}

![Painel de configurações dos Provedores de LLM](../../website/public/screenshots/docs/settings-llm-providers.webp)

O NexQ tem suporte a 12 provedores de LLM. O LLM move todos os recursos de IA: Ajudar, Dizer, Encurtar, Acompanhamento, Recapitulação, Perguntar, Resumo da reunião e Tarefas.

| Provedor | Tipo | Custo | Velocidade | Melhor para |
|----------|------|------|-------|----------|
| Ollama | Local | Grátis | Varia conforme o modelo | Privacidade, grátis, offline |
| OpenAI | Nuvem | Pago por uso | Rápida | Melhor qualidade geral |
| Anthropic | Nuvem | Pago por uso | Rápida | Respostas com nuances e detalhadas |
| Groq | Nuvem | Plano gratuito | Muito rápida | Velocidade, plano gratuito |
| Google Gemini | Nuvem | Plano gratuito | Rápida | Contexto longo, multimodal |
| LM Studio | Local | Grátis | Varia conforme o modelo | Local com gerenciamento de modelos por interface gráfica |
| OpenRouter | Nuvem | Pago por uso | Varia | Acesso a centenas de modelos |
| Claude (assinatura, Beta) | CLI local | Incluído no seu plano do Claude | Rápida | Usar o seu próprio login do Claude Pro/Max, sem chave de API |
| Antigravity (assinatura, Beta) | CLI local | Incluído no seu plano do Google AI | Rápida | Modelos Gemini (e outros) pelo seu login do Google, sem chave de API |
| Codex (assinatura, Beta) | CLI local | Incluído no seu plano do ChatGPT | Rápida | Modelos da OpenAI pelo seu login do ChatGPT, sem chave de API |
| OpenCode (Beta, só no Windows) | CLI local | A sua própria conta ou chave de provedor | Varia conforme o modelo | Usar as contas e chaves que você já deu ao OpenCode |
| Personalizado | Configurável | Varia | Varia | Endpoints próprios ou personalizados |

### Como escolher um provedor de LLM {#choosing-an-llm-provider}

**Comece pelo Ollama** se você quer ajuda de IA grátis e privada. Instale o Ollama, baixe um modelo e o NexQ se conecta automaticamente.

**Use a OpenAI (GPT-4o)** se você quer as sugestões de melhor qualidade. O GPT-4o dá as respostas mais precisas e mais atentas ao contexto.

**Use o Groq** se você quer as respostas mais rápidas sem custo. O plano gratuito do Groq com modelos Llama dá inferência rápida e de boa qualidade.

**Use o Claude (assinatura, Beta)** se você já paga pelo Claude Pro ou Max e quer usá-lo sem uma chave de API. Veja o [guia da assinatura do Claude](claude-subscription.md).

**Use o Antigravity ou o Codex (assinatura, Beta)** do mesmo jeito se você paga pelo Google AI ou pelo ChatGPT. Instale a CLI (o Antigravity em antigravity.google, o Codex com `npm i -g @openai/codex`), entre uma vez com o botão Abrir terminal para entrar em Configurações > Provedores de LLM e depois escolha os modelos Rápido e Profundo ali. O NexQ busca a lista atual de modelos de cada CLI toda vez que inicia. As pastas de notas e os servidores MCP das Fontes pessoais funcionam com os três. O Antigravity e o Codex leem as suas notas só pela ferramenta de notas somente leitura do próprio NexQ, e não podem executar comandos, gravar arquivos nem pesquisar na web. Anexos de imagem precisam do Claude ou do OpenCode.

No macOS, o NexQ procura o Codex primeiro no seu PATH e depois em `~/.local/bin`, `/opt/homebrew/bin` e `/usr/local/bin`, então também encontra uma instalação padrão quando você abre o NexQ pelo Finder ou pelo Dock. Uma instalação por npm é iniciada pelo programa nativo do Codex dentro do pacote, então o Node também não precisa estar no PATH.

**Use o OpenCode (Beta, só no Windows)** se você já usa o [OpenCode](https://opencode.ai) com as suas próprias contas ou chaves de API de provedores.

- **Instale e entre.** O NexQ é testado com o OpenCode 1.19.x e avisa se outra versão estiver instalada, então instale esta: `npm i -g opencode-ai@1.19`. Depois execute `opencode auth login` em um terminal e escolha um provedor. Uma chave de provedor já definida neste PC, como `GEMINI_API_KEY`, também funciona, e esse provedor passa a cobrar você por uso (o NexQ diz isso ao lado dos modelos dele). As suas credenciais ficam com o OpenCode: o NexQ só olha quais provedores estão conectados, nunca as chaves. Depois abra Configurações > Provedores de LLM, escolha o OpenCode e clique em Verificar conexão. Se aparecer "Requer o OpenCode 1.19.x" ou "Escolha um modelo", veja [Solução de problemas](troubleshooting.md#opencode-says-pick-a-model).
- **Escolha os modelos você mesmo.** O NexQ lista os modelos dos provedores a que você está conectado, agrupados por provedor, toda vez que inicia. Nada é escolhido por você: escolha um modelo Rápido e um Profundo. O OpenCode roda cada modelo no seu próprio nível de esforço, então não há configuração de esforço.
- **Nenhum modelo gratuito na nuvem.** O OpenCode também oferece alguns modelos gratuitos sem login. O NexQ não os oferece: [a própria página do OpenCode sobre os seus modelos](https://opencode.ai/docs/console/models) coloca os modelos gratuitos ali para o próprio OpenCode, e diz que alguns deles guardam o que você envia para melhorar o modelo, o que não serve para transcrições de reuniões. Os modelos servidos pelo próprio OpenCode (OpenCode Zen) também ficam de fora, porque o plano gratuito deles não se distingue do pago. Eles não aparecem no NexQ mesmo quando o OpenCode os lista.
- **A sua configuração do OpenCode fica de fora.** O NexQ executa o OpenCode com configurações vazias próprias, então a sua configuração, plugins, servidores MCP, skills e sessões passadas do OpenCode não são carregados nem alterados. O OpenCode não guarda nada da sua reunião: as sessões dele vivem só na memória, então nenhum histórico delas é gravado em lugar nenhum. O NexQ desativa todas as ferramentas do OpenCode, exceto a sua própria ferramenta de notas somente leitura e os servidores MCP que você permitiu em Fontes pessoais, então o OpenCode não pode executar comandos, gravar arquivos nem abrir páginas da web para o NexQ. O NexQ presume uma janela de 128 mil para os seus modelos.
- **O que ele ainda não faz.** Ele não consegue perguntar antes de executar uma ferramenta, então as ferramentas que alteram coisas ficam desativadas, como no Codex e no Antigravity. Os anexos de imagem só funcionam quando o seu modelo Rápido lê imagens (um modelo só de texto é marcado na lista). Funciona só no Windows.

**Use a Anthropic (Claude)** se você prefere respostas com nuances e bem raciocinadas, sobretudo para assuntos complexos ou delicados.

### Como escolher um modelo para o chat, as notas e o briefing {#choosing-a-model-for-chat-notes-and-the-brief}

As respostas ao vivo usam o provedor que você definiu acima. Três recursos mais novos podem usar outro, para que um modelo lento e cuidadoso para perguntas não precise responder ao vivo:

- O **[Chat do espaço de trabalho](workspace-chat.md)** tem um seletor de **Modelo** em cada chat. Um chat novo começa no seu provedor e modelo ativos (no seu modelo **Profundo**, se o provedor for uma assinatura). A lista tem todos os provedores que você configurou, incluindo um servidor personalizado depois que a URL base dele é salva em **Configurações > Provedores de LLM > Personalizado**, qualquer que seja o provedor ativo. Se o servidor não lista os seus modelos, é oferecido o último que você usou com ele.
- As **[Notas ao vivo e o briefing](live-notes-and-brief.md)** têm o seu próprio **Modelo** em **Configurações > Notas ao vivo e briefing**. O padrão, **Automático**, nomeia o modelo que vai usar e é calculado de novo antes de cada execução, então mudar de provedor vale para a próxima execução. Com uma assinatura, é o nível rápido da CLI. Com a OpenAI, a Anthropic, o Gemini ou o Groq, é um modelo pequeno da lista do próprio provedor quando essa lista é conhecida (buscada em segundo plano), e do contrário o seu modelo ativo. Com o OpenRouter, é escolhido pelo preço listado. Com o Ollama, o LM Studio ou um servidor personalizado, é o seu modelo ativo, então escolha você mesmo um menor para gastar menos.
- As **[Sugestões de memória](talking-points.md#memory)** também têm o seu próprio modelo, **Automático** por padrão, enquanto o resumo escrito depois de cada reunião (**Escrever um resumo depois de cada reunião** em **Configurações > Geral**) usa o mesmo modelo da aba Resumo e envia a transcrição daquela reunião a ele.

Nenhum deles muda para outro provedor se o seu falhar. Eles dizem o que falhou e deixam você escolher. Uma resposta ao vivo sempre vem primeiro: em um servidor local (Ollama, LM Studio ou um servidor personalizado local), ela pode interromper uma resposta de chat ou segurar notas que usam o mesmo servidor.

Só os provedores de assinatura e o OpenCode (Claude, Codex, Antigravity, OpenCode) podem ler pastas e usar ferramentas em um chat. O Claude pergunta antes de uma ferramenta que poderia alterar algo (versão 2.1.328 ou mais nova); o Codex, o Antigravity e o OpenCode ainda não podem perguntar, então essas ferramentas ficam desativadas para eles. Os modelos de API e locais respondem a partir dos trechos que o NexQ encontra e não podem usar ferramentas.

## Local ou nuvem: o que cada um custa {#local-vs-cloud-tradeoffs}

| Fator | Local (Ollama, Whisper, LM Studio) | Nuvem (OpenAI, Deepgram, Groq) |
|--------|--------------------------------------|--------------------------------|
| **Privacidade** | Os dados nunca saem da sua máquina | Os dados vão para os servidores do provedor |
| **Custo** | Grátis | Plano gratuito ou pago por uso |
| **Configuração** | Baixar e instalar modelos | Digitar uma chave de API |
| **Precisão** | Boa a excelente (depende do modelo) | Excelente |
| **Velocidade** | Depende do hardware | Consistentemente rápida |
| **Offline** | Funciona sem internet | Exige internet |
| **Uso de recursos** | CPU/RAM altas durante a inferência | Recursos locais mínimos |

**Recomendação**: use provedores na nuvem para ter a melhor experiência. Passe para o local se a privacidade for uma exigência firme ou se você precisar funcionar offline.

## Configurando o Ollama (LLM local) {#setting-up-ollama-local-llm}

O Ollama é o jeito mais fácil de rodar um LLM local. O NexQ o detecta automaticamente ao iniciar.

1. Baixe e instale o Ollama em [ollama.ai](https://ollama.ai)
2. Abra um terminal e baixe um modelo:
   ```
   ollama pull llama3.2
   ```
3. Confira se o modelo está disponível:
   ```
   ollama list
   ```
4. Abra o NexQ. Ele detecta o Ollama automaticamente em `http://localhost:11434`
5. Abra Configurações > Provedores de LLM para verificar a conexão e escolher o seu modelo

A primeira resposta pode demorar mais enquanto o Ollama carrega o modelo ou pensa. O chat pode continuar em andamento enquanto o servidor envia dados. Se o Ollama interrompe uma resposta antes de chegar qualquer texto, o NexQ pergunta mais uma vez. Se ele interrompe depois que o texto apareceu, o NexQ mostra um erro. Os erros de conexão e de leitura continuam visíveis.

### A verificação da IA quando uma reunião começa {#the-ai-check-when-a-meeting-starts}

Alguns segundos depois que uma reunião começa, o NexQ envia à IA escolhida uma curta solicitação de teste ("Reply with OK.") em segundo plano. Ela nunca atrasa a gravação nem a transcrição, e não envia transcrição, material do espaço de trabalho nem notas. Para um modelo local no Ollama ou no LM Studio, a solicitação também carrega o modelo na memória, então a primeira resposta de verdade vem mais rápido. Para um provedor de CLI por assinatura, o NexQ verifica a conexão. Nada aparece quando a IA responde.

Se a IA não responde, uma mensagem diz por quê, por exemplo que o Ollama não está em execução, com um botão para abrir as configurações de IA. Um modelo que ainda está carregando mostra, em vez disso, um aviso mais suave de "demora para carregar". A mensagem some sozinha quando a IA responde, e você pode fechá-la a qualquer momento. Se nenhuma IA ou modelo estiver escolhido ainda, a verificação é pulada.

### Modelos recomendados do Ollama {#recommended-ollama-models}

| Modelo | Tamanho | Qualidade | Velocidade | Caso de uso |
|-------|------|---------|-------|----------|
| llama3.2 (3B) | ~2 GB | Boa | Rápida | Respostas rápidas, hardware mais modesto |
| llama3.1 (8B) | ~4,7 GB | Muito boa | Média | Melhor equilíbrio entre qualidade e velocidade |
| mistral (7B) | ~4 GB | Muito boa | Média | Bom desempenho geral |
| gemma2 (9B) | ~5,4 GB | Muito boa | Média | Bom para resumos |

## Configurando o Whisper local (STT local) {#setting-up-local-whisper-local-stt}

O Whisper local dá uma transcrição de alta precisão sem enviar áudio para a nuvem.

1. Abra Configurações > Provedores de STT
2. Escolha um mecanismo local para reuniões ao vivo: **GigaAM Streaming**, **Sherpa-ONNX**, **ORT Streaming** ou **Parakeet TDT**. O **whisper.cpp** também pode ser escolhido, mas só o modelo tiny pode acompanhar em um PC rápido. O Base e os maiores estão marcados como **Somente arquivos na maioria dos PCs**. Eles continuam selecionáveis, e **Verificar a velocidade neste PC** diz se o seu acompanha
3. Clique em **Baixar modelo** e escolha um tamanho de modelo:

| Modelo | Tamanho | Precisão | Velocidade | RAM necessária |
|-------|------|----------|-------|-------------|
| tiny | ~75 MB | Razoável | Muito rápida | ~1 GB |
| base | ~150 MB | Boa | Rápida | ~1 GB |
| small | ~500 MB | Boa | Média | ~2 GB |
| medium | ~1,5 GB | Muito boa | Lenta | ~4 GB |
| large-v3 | ~3 GB | Excelente | Muito lenta | ~8 GB |

4. Espere o download terminar
5. Escolha o modelo na lista de provedores de STT
6. Teste com os medidores de nível de áudio para verificar a transcrição

**Dica**: comece com o modelo `small` para um bom equilíbrio entre precisão e velocidade. Passe para o `large-v3` se a precisão for crítica e o seu hardware aguentar.

### GigaAM Streaming (russo e inglês) {#gigaam-streaming-russian-and-english}

O GigaAM Streaming é um mecanismo local que escreve palavras em russo e inglês enquanto as pessoas falam. O áudio dele nunca sai do seu PC.

1. Abra Configurações > Provedores de STT e escolha **GigaAM Streaming**.
2. Baixe o modelo (cerca de 250 MB, uma vez). O NexQ o confere com uma soma de verificação fixa e o guarda na sua própria pasta de modelos; o mecanismo só funciona quando os cinco arquivos dele estão lá.
3. Em Áudio e dispositivos, escolha **GigaAM Streaming** para um lado e defina o idioma desse lado como russo ou inglês. A Detecção automática não está disponível para ele, e o NexQ avisa sobre qualquer outro idioma.
4. Cada lado que usa o GigaAM tem o seu próprio **Intervalo de processamento**: 160 ms (o padrão), 320 ms ou 640 ms. Ele define quanto áudio o mecanismo lê por passo, então um intervalo maior atualiza o texto com menos frequência. O atraso real também depende da rapidez do seu PC. Mudá-lo durante uma reunião reinicia a captura de áudio.

O modelo é o GigaAM v4 da Salute Devices, sob a licença MIT, em uma exportação INT8 ONNX de terceiros (veja os [avisos de terceiros](../../THIRD_PARTY_NOTICES.md)). A linha do modelo na lista de modelos mostra a licença dele e os números de precisão que os autores publicaram.

### Como os modelos locais se saíram em áudio real {#how-the-local-models-did-on-real-audio}

Estes números foram medidos pelo NexQ em 4 de dezembro de 2026 com o pipeline ao vivo do próprio NexQ (detecção de voz, segmentos de 15 segundos, o mesmo decodificador), em um PC de mesa rápido (AMD Ryzen 9 9950X3D2, 16 núcleos), só com CPU, com os modelos que o NexQ baixa. Um notebook é mais lento, então trate os números de velocidade como o melhor caso. Eles não são os números de precisão que os autores dos modelos publicaram (esses estão na lista de modelos). O WER é a parcela das palavras de referência que estão erradas ou faltando: quanto menor, melhor.

**Inglês em estilo de reunião** do [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/) (CC BY 4.0), mistura de headsets, com as transcrições manuais do próprio corpus como referência. Os quatro falantes são avaliados, inclusive a fala sobreposta, então estes WERs são mais altos do que para fala lida e limpa.

| Modelo | WER do ES2008a (17 min) | WER do IS1009a (14 min) | Velocidade, 4 threads (tempo de decodificação / tempo de áudio) | Pico de memória |
| --- | --- | --- | --- | --- |
| Parakeet TDT 0.6B v3 | 21,7 % | 31,7 % | 0,14 a 0,18 | 1,2 GB |
| Orukeet | 19,3 % | 22,6 % | 0,09 a 0,12 | 1,2 GB |
| GigaAM Streaming (160, 320 ou 640 ms) | 15,7 %, 15,0 %, 16,0 % | não medido | 0,03 a 0,11 | 0,4 GB |

No arranjo de microfones de campo distante do ES2008a, o Parakeet v3 e o Orukeet empatam (34,4 %). Com duas threads (dois lados ao mesmo tempo), o ES2008a roda a 0,18 (Parakeet v3) e 0,14 (Orukeet), ainda muito mais rápido que o tempo real. O GigaAM foi medido só no ES2008a.

**Russo** do [FLEURS](https://huggingface.co/datasets/google/fleurs) em russo, divisão de teste (CC BY 4.0): 194 frases, cerca de 3.900 palavras, fala lida.

| Modelo | WER | Velocidade (tempo de decodificação / tempo de áudio) | Primeiro texto depois que a fala começa | Pico de memória |
| --- | --- | --- | --- | --- |
| GigaAM Streaming, 160 ms | 5,5 % | 0,10 | 0,65 s (mediana) | 0,54 GB |
| GigaAM Streaming, 320 ms | 5,0 % | 0,07 | 0,76 s | 0,54 GB |
| GigaAM Streaming, 640 ms | 4,7 % | 0,06 | 0,95 s | 0,54 GB |
| Parakeet TDT 0.6B v3 | 11,5 % | 0,13 | | 1,2 GB |
| Orukeet | 12,0 % | 0,11 | | 1,2 GB |

Os tempos do primeiro texto vêm de uma execução de 20 frases tocadas em velocidade real (ou seja, uma reunião ao vivo): primeiras palavras depois que a fala começa, com a linha concluída cerca de 0,3 a 0,5 s depois que a frase termina. Nessa execução, o GigaAM usou em média cerca de 0,7 (160 ms), 0,4 (320 ms) e 0,2 (640 ms) de um núcleo de CPU. Essa execução é pequena, então o WER dela é só uma conferência aproximada. Os números escritos em algarismos contam como erros quando a referência os escreve por extenso (cerca de 2 % das palavras).

O que isso significa na prática:

- **Orukeet ou Parakeet v3**: em áudio de reunião, o Orukeet perde menos palavras, produz menos linhas quase vazias e é cerca de 30 % mais rápido. Em russo, eles ficam próximos.
- **Texto perdido**: o NexQ corta um trecho longo de fala em pedaços de no máximo 15 segundos. Nos 15 cortes desse tipo nas duas reuniões, nenhum perdeu texto em nenhum dos modelos. Os arquivos INT8 dos dois modelos podem, de vez em quando, escrever quase nada durante alguns segundos de fala clara, qualquer que seja o corte. O NexQ agora decodifica esse pedaço de novo com um enquadramento um pouco diferente, o que reduziu o WER do Parakeet v3 em 1,2 e 0,9 ponto nas duas reuniões (medido de novo com o código da 3.4.0) e deixou o Orukeet inalterado. Só o pedaço que vira uma linha final é decodificado de novo; a linha provisória mostrada enquanto alguém ainda fala nunca é refeita. Isso não resgata todos os casos, então uma frase faltando ainda é possível.
- O **GigaAM** é o modelo mais preciso aqui para o russo, e também se saiu melhor que os modelos Parakeet na única reunião em inglês testada. Funciona só para russo e inglês.

## Configurando provedores na nuvem (chaves de API) {#setting-up-cloud-providers-api-keys}

Todos os provedores na nuvem exigem uma chave de API. Veja onde obtê-las:

| Provedor | Obter a chave de API | Painel |
|----------|-------------|-----------|
| Deepgram | [deepgram.com](https://deepgram.com) | Console > API Keys |
| Groq | [groq.com](https://groq.com) | Console > API Keys |
| Cartesia | [play.cartesia.ai](https://play.cartesia.ai/keys) | API Keys |
| OpenAI | [platform.openai.com](https://platform.openai.com) | API Keys |
| Anthropic | [console.anthropic.com](https://console.anthropic.com) | API Keys |
| Google Gemini | [aistudio.google.com](https://aistudio.google.com) | Get API Key |
| OpenRouter | [openrouter.ai](https://openrouter.ai) | Keys |
| Azure Speech | [portal.azure.com](https://portal.azure.com) | Cognitive Services > Speech |
| Azure MAI Streaming | [Portal do Azure](https://portal.azure.com/) | Recurso Speech > Chaves e Ponto de extremidade; veja as [etapas de configuração](#set-up-azure-mai-streaming) |

### Digitando as chaves de API no NexQ {#entering-api-keys-in-nexq}

1. Abra as Configurações (`Ctrl+,`)
2. Vá até a seção do provedor (STT ou LLM)
3. Escolha o provedor na lista
4. Cole a sua chave de API no campo Chave de API
5. Clique em **Testar conexão** para verificar
6. A chave é guardada com segurança no **Gerenciador de Credenciais do Windows**, não em arquivos de configuração nem em texto simples

### Segurança das chaves de API {#api-key-security}

- As chaves são guardadas no Gerenciador de Credenciais do Windows, no escopo da sua conta de usuário do Windows
- As chaves persistem entre as atualizações do aplicativo
- Para remover uma chave: Configurações > Provedor > Remover a chave de API
- Você também pode gerenciar as chaves em Configurações do Windows > Gerenciador de Credenciais
- Desinstalar o NexQ no Windows mantém as suas chaves, a menos que você marque **Also delete my meetings, recordings, settings and API keys** (excluir também minhas reuniões, gravações, configurações e chaves de API) no desinstalador

## Qualquer API compatível com a OpenAI (exemplo da DeepSeek) {#any-openai-compatible-api-deepseek-example}

O provedor Personalizado conversa com qualquer serviço que siga a API da OpenAI, não só com servidores locais. A DeepSeek é um exemplo:

1. Abra Configurações > Provedores de LLM e escolha **Personalizado**.
2. Defina a **URL base** como `https://api.deepseek.com`. O NexQ acrescenta `/chat/completions` e `/models` sozinho, então não os inclua.
3. Defina o **Tipo de autenticação** como **Token Bearer** e cole a sua chave de API no campo **Token**. As APIs na nuvem recusam solicitações sem ele (um 401 ou 403 em **Testar conexão** geralmente significa que isso está errado).
4. Clique em **Testar conexão**, depois em **Carregar modelos** e escolha um modelo na lista.
5. Clique em **Usar Personalizado nas respostas de IA**.

Os mesmos passos valem para outros serviços compatíveis com a OpenAI: use a URL base da documentação do serviço. Se você prefere usar uma só chave para muitos modelos, escolha o provedor **OpenRouter** em vez do Personalizado.

## Dicas {#tips}

- **Misture os provedores.** Você pode usar provedores de STT diferentes para os canais "Você" e "Outros", e um provedor de LLM diferente para a ajuda da IA. Por exemplo: Web Speech API para o microfone, Deepgram para o áudio do sistema e Ollama como LLM.
- **Comece com as opções gratuitas.** Web Speech API (STT) + Ollama (LLM) dá uma configuração totalmente funcional sem custo.
- **Teste a conexão antes das reuniões.** Sempre clique em Testar conexão depois de configurar um provedor novo, para pegar cedo os problemas de configuração.
- **Acompanhe o uso dos provedores pagos.** Os provedores na nuvem cobram por uso. Confira o seu painel com regularidade para evitar custos inesperados.
- **O Groq oferece planos gratuitos tanto para STT quanto para LLM.** É a melhor opção se você quer a precisão da nuvem sem pagar.

## Próximos passos {#next-steps}

- [Guia de configuração de áudio](audio-setup.md): configure os dispositivos de áudio para uma captura ideal
- [Usando o Context Intelligence (RAG)](rag-context.md): melhore as respostas da IA com os seus documentos
- [Guia de configuração](configuration.md): opções detalhadas de configuração dos provedores
- [Primeiros passos](getting-started.md): um passo a passo rápido de configuração
