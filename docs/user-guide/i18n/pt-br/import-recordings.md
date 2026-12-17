---
sourceHash: a33b8721d922
sidebarLabel: Importar gravações
description: Transforme uma gravação do celular, um memo de voz ou um vídeo em uma reunião do NexQ, com transcrição, falantes, resumo e áudio, no seu PC ou na nuvem.
---

# Adicione uma reunião a partir de uma gravação {#add-a-meeting-from-a-recording}

Uma gravação do seu celular, de um aplicativo de memos de voz ou o arquivo de gravação de uma videochamada pode virar uma reunião passada no NexQ. Ela ganha transcrição, falantes, resumo e áudio, como uma reunião que você fez no NexQ. Depois você pode pesquisá-la, perguntar sobre ela no [chat do espaço de trabalho](workspace-chat.md) e editá-la.

## Adicione uma gravação {#add-a-recording}

Há duas maneiras de começar:

- **Adicionar gravação** na lista de reuniões de um espaço de trabalho. Ela abre **Adicionar uma reunião a partir de uma gravação**.
- **Solte um arquivo** na janela do NexQ. Um arquivo de áudio ou de vídeo abre a mesma caixa de diálogo com esse arquivo já escolhido. Se você soltar vários, o primeiro abre e o NexQ avisa para adicionar os outros depois dele. Os documentos que você solta continuam indo para a [Biblioteca](library.md) do espaço de trabalho.

Na caixa de diálogo:

1. **Escolha uma gravação**, ou use a que você soltou. O NexQ mostra a duração, o formato e o tamanho dela.
2. Defina o **Título** (opcional: o nome do arquivo é usado quando você o deixa vazio) e **Gravada em**. A data vem dos metadados do próprio arquivo ou, na falta deles, de quando o arquivo foi salvo pela última vez. Mude-a se você souber melhor. Uma data com mais de um dia no futuro é recusada.
3. Escolha o **Espaço de trabalho** (o que você tem aberto vem escolhido) e o **Idioma** da gravação. Ele começa com o seu idioma de transcrição ou com **Detecção automática**.
4. Em **Transcrever com**, escolha quem a transcreve. Clique em **Adicionar reunião**.

Toda importação cria uma reunião nova. Uma gravação nunca é adicionada a uma reunião que você já tem. Para transcrever de novo a gravação de uma reunião salva, veja [Versões da transcrição](transcript-versions.md).

## O que ele lê {#what-it-reads}

O NexQ lê WAV, MP3, AAC e M4A, ALAC, FLAC, Ogg Vorbis e Opus, e o áudio de arquivos de vídeo MP4, MKV e WebM (a primeira faixa de áudio). O seletor de arquivos também lista algumas outras extensões, como WMA e AMR. Se um arquivo não puder ser lido, o NexQ diz o que ele consegue ler.

Um arquivo em um compartilhamento de rede é recusado ("Escolha um arquivo de uma unidade deste PC, e não de um compartilhamento de rede ou de um caminho de dispositivo."). Para importá-lo, copie-o para este PC ou mapeie o compartilhamento para uma letra de unidade antes.

A gravação mais longa pode ter **6 horas**. Não há limite para o tamanho do arquivo, só para a duração. Uma gravação mais longa é recusada com uma mensagem.

## Quem transcreve {#who-transcribes-it}

A caixa de diálogo lista todos os mecanismos que aceitam um arquivo. Os serviços que só funcionam ao vivo, como o Web Speech, o reconhecimento de fala do Windows, o Azure e a Cartesia, não aparecem na lista.

| Mecanismo | Para onde vai o áudio | Falantes |
|---|---|---|
| **Deepgram** (nova-3, a menos que você tenha escolhido outro modelo nas Configurações) | Enviado à Deepgram | Distinguidos: "Falante 1", "Falante 2" |
| **Groq** Whisper | Enviado ao Groq | Um falante no início (veja abaixo) |
| **OpenAI** Whisper, ou o seu próprio servidor compatível com o Whisper | Enviado à OpenAI, ou ao seu servidor | Um falante no início (veja abaixo) |
| **Um modelo neste PC**: Whisper (whisper.cpp), Parakeet, os modelos de streaming ORT, sherpa-onnx | Fica neste PC | Um falante no início (veja abaixo) |

Cada linha diz se o áudio fica neste PC ou é enviado para fora, e uma nota abaixo da lista repete isso quando você escolhe um mecanismo na nuvem. Um mecanismo na nuvem precisa da chave dele nas Configurações, e um local precisa do modelo baixado. Uma linha que não pode ser usada diz por quê, por exemplo **Adicione uma chave da Deepgram nas Configurações**. Um modelo local que não cobre o idioma que você escolheu também fica esmaecido ("Não cobre francês (somente inglês)"). Alguns modelos sherpa-onnx, como o SenseVoice, também precisam do programa de fala offline, que você baixa nas Configurações.

O NexQ sugere um para você: o mecanismo que você usa para "Outros" em Configurações > Áudio e dispositivos, quando ele aceita um arquivo; senão, o melhor modelo baixado neste PC; senão, o primeiro mecanismo na nuvem que estiver configurado. A sua última escolha é lembrada. Os nomes e termos do seu [vocabulário](vocabulary.md) são repassados aos mecanismos que os aceitam.

Quando o mecanismo não consegue distinguir os falantes, tudo vira um único falante chamado **Falante**. Renomeie-o na aba Falantes da reunião, ou deixe o NexQ distinguir as vozes neste PC: com **Distinguir falantes** ativado em Configurações > Falantes e pessoas e o modelo de voz baixado, ele começa sozinho assim que a importação é salva (um segundo trabalho na lista, **Distinguindo falantes**), e o resultado é uma nova versão da transcrição chamada **Speakers found on this PC**. Com **Reconhecer pessoas que nomeei** ativado, você também pode pressionar **Reconhecer pessoas** na aba Falantes da reunião quando quiser: ele distingue as vozes primeiro quando não há nenhuma, e depois você confere quem é quem antes de qualquer coisa ser salva. Veja [Falantes em uma reunião passada](audio-setup.md#speakers-in-a-past-meeting).

Com a Deepgram, uma linha termina onde o falante muda, mesmo no meio do que a Deepgram chama de uma única fala. Uma palavra isolada, ou uma frase curta de menos de meio segundo, que a Deepgram atribui a outra pessoa no meio da frase de alguém continua na linha dessa pessoa, porque isso é muito mais frequentemente um rótulo errado do que uma troca real de falante.

## Progresso e trabalhos {#progress-and-jobs}

Uma importação é um trabalho em segundo plano. Você pode continuar trabalhando e fechar a caixa de diálogo logo depois de iniciá-la. O topo da lista de reuniões mostra uma linha para cada gravação em andamento, importações e gravações sendo transcritas de novo:

- **Lendo o arquivo**, depois **Transcrevendo... 42%**, depois **Salvando a reunião**. **Cancelar** o interrompe.
- Os trabalhos rodam um de cada vez, na ordem em que você os adicionou.
- Se falhar, a linha diz por quê e tem **Tentar novamente**. O X a remove da lista. Uma gravação sem fala falha com uma mensagem que diz isso.
- Se o NexQ foi fechado enquanto um trabalho rodava, a linha diz **Interrompido**. Pressione **Tentar novamente** para começá-lo de novo. Um trabalho que ainda não tinha começado continua sozinho.

A reunião aparece na lista quando o trabalho termina. O título, o resumo e as outras etapas de depois da reunião então rodam como depois de qualquer reunião, seguindo as suas configurações.

O áudio também é mantido, então a reunião pode ser reproduzida com a transcrição. A transcrição dela é a versão **Imported**. A [retenção](configuration.md#keeping-recordings-and-transcripts) conta a idade da reunião a partir do dia em que você a adicionou, não do dia em que foi gravada.

### Durante uma reunião ao vivo {#during-a-live-meeting}

Um mecanismo neste PC usa muito o processador, então ele **espera enquanto uma reunião está em andamento**. A linha diz **Aguardando o fim da sua reunião**. Se um já estava rodando quando você iniciou uma reunião, ele sai da frente e recomeça do início depois. Uma importação que usa um mecanismo na nuvem continua durante uma reunião, já que a transcrição acontece em outro lugar.

## Privacidade {#privacy}

Com um mecanismo local, a gravação nunca sai do seu PC. Com um mecanismo na nuvem, a gravação inteira é enviada a esse serviço para ser transcrita (a Deepgram a recebe de uma só vez; o Groq e a OpenAI a recebem em partes de menos de 20 MB). Confirme que você tem o direito de enviá-la e avise as pessoas que aparecem nela, se elas esperariam ser avisadas.

## Próximos passos {#next-steps}

- [Versões da transcrição](transcript-versions.md): transcreva de novo uma reunião salva e compare
- [Edite uma transcrição](edit-transcripts.md): corrija as linhas da transcrição importada
- [Escolhendo provedores](ai-providers.md): configure os mecanismos
