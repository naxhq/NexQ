---
sourceHash: efd568efe33c
sidebarLabel: Assistente de aulas
description: Transcreva aulas em tempo real com o NexQ: marcadores, tópicos, tarefas, perguntas de estudo com IA e exportação de notas, em aulas presenciais ou online.
---

# Como usar o NexQ como seu assistente de aulas {#how-to-use-nexq-as-your-lecture-assistant}

![Sobreposição do assistente de aulas do NexQ](../../website/public/screenshots/Lecture.png)

O NexQ pode transcrever aulas em tempo real, detectar tópicos e extrair tarefas automaticamente, e deixar você marcar momentos importantes para revisar depois.

## Pré-requisitos {#prerequisites}

- O NexQ instalado e em execução ([Primeiros passos](getting-started.md))
- Um provedor de STT configurado ([Guia de provedores de IA](ai-providers.md))
- Um provedor de LLM configurado ([Guia de provedores de IA](ai-providers.md))

## Preparando-se para as aulas {#setting-up-for-lectures}

### 1. Escolha o seu provedor de STT {#1-choose-your-stt-provider}

Abra as Configurações (`Ctrl+,`) > Provedores de STT:

- **Web Speech API**: recomendada para aulas. É grátis, lida bem com sessões longas (mais de 2 horas) e oferece transcrição contínua em tempo real, sem limites de sessão.
- **Groq**: mais precisão que a Web Speech API, com um plano gratuito. Bom para aulas mais curtas ou quando a precisão importa.
- **Deepgram**: a maior precisão em streaming em tempo real. O melhor quando você precisa de uma transcrição confiável de conteúdo técnico.

### 2. Escolha o seu provedor de LLM {#2-choose-your-llm-provider}

Abra as Configurações > Provedores de LLM:

- **Ollama** (local, grátis): funciona bem para resumir aulas e gerar perguntas
- **Qualquer provedor na nuvem**: OpenAI, Anthropic, Groq ou Gemini funcionam. Escolha conforme a sua preferência e o seu orçamento.

### 3. Selecione o cenário de aula {#3-select-the-lecture-scenario}

Nas Configurações do NexQ, selecione o cenário **Aula**. Isso ajusta a IA para o conteúdo educacional: resumos, extração de conceitos-chave e ajuda voltada ao estudo.

## Configuração de áudio para aulas {#audio-setup-for-lectures}

A configuração de áudio depende de a aula ser presencial ou virtual.

### Aulas presenciais {#in-person-lectures}

- Inicie a reunião como **Presencial** e escolha o microfone em **Microfone da sala** (o microfone do seu notebook ou um externo). Veja [Reuniões presenciais](audio-setup.md#in-person-meetings)
- A sua configuração para reuniões online continua como está
- Sente-se perto o bastante para o microfone captar bem o professor
- Um microfone USB externo melhora muito a qualidade da captação em salas grandes

### Aulas virtuais (Zoom, Teams, Google Meet) {#virtual-lectures-zoom-teams-google-meet}

- O NexQ captura o áudio do sistema automaticamente por loopback do WASAPI
- Defina o **canal "Outros"** como o dispositivo de saída de áudio que o seu aplicativo de reunião usa
- O áudio do professor é captado pelo áudio do sistema: nenhuma configuração extra
- Defina o canal "Você" como o seu microfone se quiser captar as suas próprias perguntas

Veja o [Guia de configuração de áudio](audio-setup.md) para a configuração detalhada dos dispositivos.

## Durante a aula {#during-the-lecture}

### Transcrição em tempo real {#real-time-transcription}

Inicie a reunião com `Ctrl+M` antes de a aula começar. O NexQ transcreve continuamente, com rótulos de falante ("Você" e "Outros").

### Marcando momentos importantes {#bookmarking-key-moments}

Quando o professor diz algo importante:

- Clique no **botão de marcador** na sobreposição para marcar o momento atual
- Os marcadores têm horário e ficam ligados à posição na transcrição
- Use os marcadores para destacar definições importantes, datas, dicas de prova ou qualquer coisa que você queira rever

### Detecção de tópicos {#topic-detection}

O NexQ divide a aula automaticamente em tópicos conforme a conversa avança. Cada seção de tópico recebe um rótulo baseado no conteúdo discutido, o que facilita navegar pela transcrição depois.

### Extração de tarefas {#action-item-extraction}

O NexQ identifica o que exige uma ação e extrai isso automaticamente:

- Deveres de casa
- Leituras
- Prazos de projetos
- Datas e conteúdos de provas
- Recomendações de estudo

### Ajuda da IA durante a aula {#ai-assistance-during-the-lecture}

- Pressione **Space** para obter na hora um resumo da IA do que acabou de ser discutido
- Pressione **4** (Recapitulação) para um resumo contínuo de toda a aula até agora
- Pressione **3** (Acompanhamento) para gerar perguntas de estudo com base no conteúdo
- Pressione **5** (Perguntar) para perguntar à IA qualquer coisa sobre o conteúdo da aula

## Depois da aula {#after-the-lecture}

### Revise a transcrição {#review-the-transcript}

Abra o lançador para acessar o registro completo da reunião:

1. **Navegue pelos momentos marcados**: vá direto às partes que você destacou como importantes
2. **Navegue por tópico**: use as seções de tópico geradas automaticamente para encontrar um conteúdo específico
3. **Revise as tarefas**: confira a lista extraída de deveres de casa, prazos e tarefas

### Use a IA para estudar {#use-ai-for-study}

- Selecione uma seção da transcrição e peça à IA para **resumi-la**
- Use **Perguntar** para se testar sobre o material
- Gere **perguntas de acompanhamento** para aprofundar o seu entendimento

### Exporte as notas {#export-notes}

- Copie a transcrição completa ou seções selecionadas
- As tarefas e os marcadores são incluídos na exportação
- Use as notas exportadas como um guia de estudo

Os nomes de arquivo sugeridos na exportação preservam o texto Unicode do título da sua reunião, inclusive chinês, japonês e coreano. Os caracteres inválidos em nomes de arquivo são removidos; se o resultado ficar vazio, usa-se `meeting`.

## Dicas {#tips}

- **Para aulas longas (mais de 2 horas)**, use a Web Speech API. Ela lida com sessões longas sem tempo limite de sessão nem preocupação com custo de API.
- **Marque à vontade.** É mais fácil revisar marcadores demais do que perder algo importante. Você sempre pode excluir os irrelevantes depois.
- **Carregue o material do curso via RAG.** Antes da aula, carregue o seu plano de ensino, trechos do livro ou notas de aulas anteriores na Biblioteca de um [espaço de trabalho](workspaces.md) para o curso. A IA então pode consultá-los ao responder às suas perguntas. Depois de algumas aulas, o [chat do espaço de trabalho](workspace-chat.md) pode responder sobre todas elas. Veja [Usando a Context Intelligence (RAG)](rag-context.md).
- **Revise no mesmo dia.** As transcrições são mais úteis quando revisadas com o conteúdo ainda fresco. Use o resumo da IA para criar notas de estudo condensadas.
- **Para aulas presenciais**, um microfone USB externo colocado perto da frente da sala capta um áudio muito melhor do que o microfone de um notebook.

## Próximos passos {#next-steps}

- [Guia de configuração de áudio](audio-setup.md): otimize a captação do microfone e do áudio do sistema
- [Usando a Context Intelligence (RAG)](rag-context.md): carregue o material do curso para dar contexto à IA
- [Guia de provedores de IA](ai-providers.md): compare provedores para a melhor transcrição de aulas
- [Atalhos de teclado](keyboard-shortcuts.md): referência completa de atalhos
