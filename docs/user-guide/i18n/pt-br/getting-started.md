---
sourceHash: 3587ee5b146e
sidebarLabel: Primeiros passos
description: Instale o NexQ, faça a configuração inicial, escolha um mecanismo de fala e um modelo de IA, e inicie a sua primeira reunião.
---

# Primeiros passos com o NexQ {#getting-started-with-nexq}

O NexQ é um assistente de reuniões com IA e copiloto de entrevistas em tempo real para Windows, com uma beta para macOS e uma para Linux. Ele roda como um aplicativo de computador, com transcrição em tempo real, ajuda de IA e uma sobreposição sempre visível que você pode usar durante as reuniões.

## Requisitos do sistema {#system-requirements}

- Windows 10 ou Windows 11
- macOS (beta, Apple Silicon): macOS 12.3 ou posterior
- Linux (beta, x86_64): Ubuntu 24.04 ou posterior, Debian 13 ou posterior, Fedora 40 ou posterior (glibc 2.39 ou mais nova), com PipeWire para o outro lado da chamada e um Secret Service, como o GNOME Keyring ou o KWallet, para as suas chaves de API
- 8 GB de RAM no mínimo (16 GB recomendados para STT/LLM local)
- Microfone para captar a voz
- Conexão com a internet (para provedores de STT/LLM na nuvem) ou modelos locais instalados

## Instalação {#installation}

### 1. Baixe o instalador {#1-download-the-installer}

Baixe o instalador `.exe` mais recente na página do [GitHub Releases](https://github.com/naxhq/NexQ/releases). O arquivo se chama `NexQ_x.x.x_x64-setup.exe`.

### 2. Execute o instalador {#2-run-the-installer}

Dê um duplo clique no arquivo `.exe` baixado. Você pode ver um aviso do Windows SmartScreen, já que o aplicativo ainda não tem assinatura de código.

**Se o Windows SmartScreen aparecer:**

1. Clique em **"Mais informações"** (o link de texto, não o botão)
2. Clique em **"Executar assim mesmo"**

O instalador usa o NSIS e instala por usuário (não exige direitos de administrador). O local padrão é `%LOCALAPPDATA%\NexQ`.

### Linux (beta) {#linux-beta}

Baixe o AppImage, o `.deb` ou o `.rpm` na mesma página de versões. Para o AppImage, execute `chmod +x NexQ_*.AppImage` e depois inicie-o. Só o AppImage se atualiza sozinho; uma instalação `.deb` ou `.rpm` é atualizada quando você instala o pacote mais novo. Ouvir só um aplicativo ainda não existe no Linux. As [capturas de tela e o texto da tela](keyboard-shortcuts.md#screenshots-and-screen-text-on-macos-and-linux) funcionam, e ler texto exige o Tesseract. O que a [detecção de reuniões](meeting-detection.md#macos-and-linux) reconhece depende do seu ambiente de desktop. Ocultar o NexQ no compartilhamento de tela funciona no KDE Plasma 6.6 ou posterior com Wayland ([outros ambientes de desktop](troubleshooting.md#hide-from-screen-share-on-linux)).

### 3. Primeira abertura {#3-first-launch}

Depois da instalação, o NexQ inicia automaticamente. Na primeira vez, uma configuração curta guia você pelo áudio, pelo mecanismo de fala e pelo modelo de IA (veja [A configuração inicial](#the-first-run-setup)). Você verá:

- **Janela do lançador**: os seus espaços de trabalho: reuniões, um chat entre elas, os arquivos que a IA pode usar e as configurações. Ela abre em 1180x740 (menor em uma tela pequena) e lembra do tamanho e do lugar. Veja [Espaços de trabalho](workspaces.md)
- **Ícone na bandeja do sistema**: o NexQ vive na bandeja da barra de tarefas; fechar a janela a oculta na bandeja em vez de sair. Clique no ícone para trazer o NexQ de volta

## A configuração inicial {#the-first-run-setup}

A configuração começa pelo que é local. **Nada é enviado a um serviço online a menos que você clique nele.** Sem configurações salvas, o NexQ começa com o Parakeet, um modelo de fala que roda no seu próprio PC, tanto para Você (o seu microfone) quanto para Outros (o outro lado).

1. **Boas-vindas.** O NexQ procura o Ollama e o LM Studio apenas neste PC. Nada sai do seu computador.
2. **Áudio.** Escolha o seu microfone e os alto-falantes ou a saída por onde a chamada toca. **Detectar fontes** escuta rapidamente cada dispositivo e escolhe os que têm som. Ele não guarda nada.
3. **Reconhecimento de fala.** O cartão de cima é **Neste PC (recomendado)**. **Baixar 466 MB** busca o Parakeet TDT 0.6B v3 (25 idiomas, o mais preciso). A opção menor é o **Parakeet 110M** (inglês, 100 MB). Você vê o progresso, e **Cancelar** interrompe e exclui a parte que chegou. Se falhar, **Tentar novamente** recomeça. Você pode passar para a próxima etapa enquanto ele baixa. Abaixo do cartão, **Ou envie o áudio a um serviço online** lista os mecanismos online. Cada um diz para onde o seu áudio vai, o Web Speech inclusive. Escolher um é um clique que você faz de propósito.
4. **Modelo de IA.** Escolha o Ollama ou o LM Studio se rodarem neste PC, um login de assinatura como o Claude Code ou o OpenCode, ou um provedor online com a sua própria chave.
5. **Pronto.** A última etapa mostra o que cada lado vai usar. Se um lado ainda **Requer configuração** (por exemplo, o modelo ainda não foi baixado), **Iniciar reunião** fica desativado, e uma nota abaixo dele diz o que falta. **Voltar para a etapa de fala** leva você até lá. **Pular** na etapa de fala mantém esse estado, então você pode terminar depois em Configurações > Provedores de STT.

As configurações que você salvou em uma versão anterior nunca são alteradas pela configuração inicial nem por uma atualização.

## Configuração rápida {#quick-setup}

![Painel de configurações Geral](../../website/public/screenshots/docs/settings-general.webp)

Abra as Configurações (clique no ícone de engrenagem ou pressione `Ctrl+,`) para acessar todas as opções de configuração. O painel Geral das configurações aparece acima.

### Configure um provedor de reconhecimento de fala {#configure-a-speech-to-text-provider}

O NexQ precisa de um provedor de STT para transcrever o áudio. O jeito mais rápido de começar:

**Opção A: neste PC, grátis e privado (recomendado)**

1. Abra as Configurações (clique no ícone de engrenagem ou pressione `Ctrl+,`)
2. Vá em **Provedores de STT**, selecione **Parakeet TDT**, baixe o modelo (uma única vez, 466 MB) e clique em **Ativar**
3. Vá em **Áudio e dispositivos > Predefinições** e escolha **Somente local (Parakeet)**. Ela está marcada como **Recomendado**: Parakeet para Você e para Outros, offline depois de baixado

A predefinição só salva as configurações; ela não baixa o modelo para você. **Grátis** é a outra escolha sem chave: Web Speech para Você (o áudio do seu microfone vai para um serviço online) e Parakeet para Outros.

O Web Speech só pode ser usado por um dos lados, e só com um microfone. Para "Outros" (áudio do sistema), escolha um modelo local ou um provedor na nuvem, como a Deepgram.

**Opção B: Deepgram ou Groq (online, alta precisão)**

A predefinição **Melhor qualidade (online)** usa a Deepgram para Outros. O seu áudio vai para os servidores da Deepgram.

1. Abra Configurações > Provedores de STT
2. Selecione **Deepgram** ou **Groq**
3. Digite a sua chave de API (obtenha uma em [deepgram.com](https://deepgram.com) ou [groq.com](https://groq.com))
4. Clique em **Testar conexão** para verificar

### Configure um provedor de LLM {#configure-an-llm-provider}

O NexQ usa um LLM para gerar a ajuda de IA durante as reuniões. A opção local mais fácil:

**Opção A: Ollama (local, grátis, privado)**

1. Instale o [Ollama](https://ollama.ai) na sua máquina
2. Baixe um modelo: `ollama pull llama3.2` (ou qualquer modelo que você preferir)
3. O NexQ detecta o Ollama automaticamente ao iniciar: nenhuma configuração é necessária
4. Abra Configurações > Provedores de LLM para verificar a conexão e escolher o seu modelo

**Opção B: OpenAI, Anthropic ou Groq (nuvem)**

1. Abra Configurações > Provedores de LLM
2. Selecione o seu provedor
3. Digite a sua chave de API
4. Escolha um modelo na lista
5. Clique em **Testar conexão** para verificar

## Inicie a sua primeira reunião {#start-your-first-meeting}

1. **Escolha os dispositivos de áudio**: no lançador, escolha o seu microfone (para "Você") e a saída de áudio do sistema (para "Outros" / participantes remotos)
2. **Clique em Iniciar reunião**, ou use o atalho de teclado `Ctrl+M`. O botão abre uma pequena janela onde você confirma o modo de áudio, o espaço de trabalho e o cenário. `Ctrl+M` inicia na hora no seu espaço de trabalho padrão
3. A **janela de sobreposição** aparece (sempre visível, 500x700) mostrando:
   - Transcrição ao vivo com os rótulos dos falantes (Você / Outros)
   - Painel de ajuda de IA com sugestões contextuais
4. **Pressione Espaço** durante a reunião para acionar a ajuda de IA na conversa atual
5. **Pressione Ctrl+M** de novo para encerrar a reunião

A reunião é salva automaticamente com a transcrição completa, as interações com a IA e o resumo. Abra-a pela lista para lê-la. O menu **IA** nos detalhes da reunião tem **Gerar resumo** (**Gerar resumo de novo** quando já existe um), **Extrair tarefas** e **Sugerir marcadores**. Eles ficam esmaecidos até a reunião ter uma transcrição.

Nos detalhes da reunião, **Palavras** conta cada caractere chinês e cada kana japonês individualmente, já que esses idiomas não põem espaços entre as palavras. Os outros textos, o coreano inclusive, são contados por palavras separadas por espaço em branco. A pontuação sozinha não é contada. O **Ritmo** e as porcentagens de falantes no cabeçalho usam as mesmas contagens.

## Mostre o seu calendário {#show-your-calendar}

O NexQ pode ler o seu calendário para que uma reunião receba o nome do evento e a tela inicial mostre a sua próxima reunião com um botão **Participar**. Você cola um link secreto, sem fazer login. Veja [Calendário](calendar.md).

## Adicione os seus próprios arquivos {#add-your-own-files}

Para dar à IA o seu currículo, as suas notas ou o material de um curso, abra o espaço de trabalho que você vai usar (você começa com o **Geral**) e clique em **Adicionar** na **Biblioteca**, à direita. Adicione arquivos, uma pasta ou uma ferramenta, ou cole um texto. Depois de algumas reuniões, você pode fazer perguntas sobre elas no chat do espaço de trabalho. Veja [Espaços de trabalho](workspaces.md) e [Chat do espaço de trabalho](workspace-chat.md).

## Próximos passos {#next-steps}

- [Guia do copiloto de entrevistas](interview-copilot.md): use o NexQ como o seu assistente de entrevistas em tempo real
- [Guia do assistente de aulas](lecture-assistant.md): transcreva e estude a partir de aulas
- [Guia de configuração de áudio](audio-setup.md): configuração detalhada dos dispositivos de áudio e solução de problemas
- [Guia de provedores de IA](ai-providers.md): compare todos os provedores de STT e de LLM para achar o que serve melhor
- [Espaços de trabalho](workspaces.md): mantenha separados as reuniões, os chats e os arquivos de cada trabalho, cliente ou curso
- [Chat do espaço de trabalho](workspace-chat.md): faça perguntas sobre as reuniões e os arquivos de um espaço de trabalho
- [Layout da janela da reunião](meeting-layout.md): escolha e organize os painéis
- [Detecção de reuniões](meeting-detection.md): inicie e encerre reuniões quando um aplicativo de chamada o fizer
- [Calendário](calendar.md): dê às reuniões o nome do evento e veja o que vem a seguir
- [Adicionar uma reunião a partir de uma gravação](import-recordings.md): transforme uma gravação do celular ou de uma chamada de vídeo em uma reunião passada
- [Versões da transcrição](transcript-versions.md): transcreva de novo uma reunião salva e compare os resultados
- [Estatísticas](stats.md): horas, dias mais cheios, quem falou e a que velocidade você fala
- [Pontos de discussão](talking-points.md): notas que você lê durante uma chamada, com acompanhamento pela voz
- [Notas ao vivo e o briefing](live-notes-and-brief.md): notas escritas para você enquanto você fala
- [Memória](memory.md): fatos que um espaço de trabalho guarda, com um link de volta ao momento
- [A Biblioteca](library.md): documentos, pastas e ferramentas, e os botões Conhecimento e Ferramentas
- [Usando o Context Intelligence (RAG)](rag-context.md): carregue documentos para respostas de IA mais completas
- [Guia de configuração](configuration.md): configuração completa dos provedores e opções de configuração
- [Atalhos de teclado](keyboard-shortcuts.md): referência completa dos atalhos
- [Solução de problemas](troubleshooting.md): problemas comuns e soluções
