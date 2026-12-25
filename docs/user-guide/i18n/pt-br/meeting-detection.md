---
sourceHash: 94b1d9f135b5
sidebarLabel: Detecção de reuniões
description: O NexQ percebe quando uma chamada começa no Zoom, Teams, Meet ou Webex e pergunta, inicia sozinho ou ignora. Escolha por aplicativo e encerre com a chamada.
---

# Detecção de reuniões {#meeting-detection}

Quando uma chamada começa no Zoom, no Microsoft Teams, no Google Meet, no Webex ou em outro aplicativo de chamadas, o NexQ percebe. Para cada aplicativo, você escolhe o que acontece: o NexQ pergunta a você, inicia uma reunião sozinho ou deixa aquele aplicativo de lado. Quando a chamada termina, o NexQ também pode encerrar a reunião.

A detecção de reuniões funciona no Windows, no macOS 14 (Sonoma) ou posterior e no Linux com PipeWire. O que ela consegue reconhecer em um Mac ou no Linux depende do seu sistema: veja [macOS e Linux](#macos-and-linux). Onde não pode funcionar, a chave fica desativada e diz por quê.

## Como funciona {#how-it-works}

O NexQ verifica qual aplicativo está usando o seu microfone a cada 3 segundos (você pode ajustar esse intervalo, de um segundo a 10 segundos). Cada verificação leva alguns milissegundos. Quando um aplicativo de chamadas mantém o microfone por alguns segundos, o NexQ trata isso como uma reunião. **Ele nunca escuta o áudio antes de uma reunião começar**: só lê qual processo está com o microfone aberto e os títulos das janelas desse aplicativo.

- **Aplicativos de desktop.** Um aplicativo de chamadas conta assim que usa o microfone.
- **Navegadores.** Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc e, em um Mac, Safari só contam quando a aba ativa é uma chamada. Os navegadores usam o microfone para outras coisas também, como digitação por voz e gravadores.
- **Um aviso por chamada.** Se você dispensa o aviso, ele não volta para a mesma chamada. Uma chamada conta como encerrada cerca de 10 segundos depois que o aplicativo libera o microfone.
- **Nunca durante a gravação.** Nenhum aviso aparece enquanto uma reunião do NexQ já está em andamento.

## Quais aplicativos são detectados {#which-apps-are-detected}

| Aplicativo | Aplicativo de desktop | Em um navegador (o título da aba) | Padrão |
|---|---|---|---|
| Zoom | Zoom | "Zoom Meeting" ou "Zoom Webinar" | Perguntar |
| Microsoft Teams | Teams | "... \| Microsoft Teams" | Perguntar |
| Google Meet | nenhum | "Meet - ..." ou "Google Meet" | Perguntar |
| Webex | Webex | "Webex" | Perguntar |
| GoTo | GoTo, GoToMeeting | "GoTo Meeting", "GoToMeeting", "GoTo Webinar", "GoToWebinar" | Perguntar |
| RingCentral | RingCentral, RingCentral Meetings | "RingCentral" | Perguntar |
| Whereby | nenhum | "Whereby" | Perguntar |
| Jitsi | Jitsi Meet | "Jitsi" no título, de um servidor próprio também | Perguntar |
| Gather | Gather | "Gather" ou "Gather Town" | Não perguntar |
| Element | Element | "Element" | Não perguntar |
| Huddles do Slack | Slack | uma página ou janela do Slack que diz "huddle" | Não perguntar |
| Discord | Discord | "Discord" | Não perguntar |
| WhatsApp | WhatsApp | "WhatsApp" | Não perguntar |

Os aplicativos de chat ficam desativados por padrão porque uma chamada neles é um recurso secundário, e uma mensagem de voz também ocupa o microfone. Ative um nas Configurações se você faz reuniões ali.

Um aplicativo que não está nesta lista não é detectado. Para gravá-lo mesmo assim, inicie a reunião você mesmo.

## macOS e Linux {#macos-and-linux}

Os aplicativos de chamada para desktop são reconhecidos em todos os sistemas compatíveis. Para uma chamada em uma aba do navegador, o NexQ precisa ler os títulos das janelas do navegador, e nem todo sistema permite isso:

| Sistema | Chamadas em uma aba do navegador |
|---|---|
| macOS 14 ou posterior | Depois que você permite o NexQ em **Ajustes do Sistema > Privacidade e Segurança > Acessibilidade**. O acesso de Gravação de Tela também funciona. |
| Linux no X11 | Sim |
| Linux no KDE Plasma (Wayland) | Sim |
| Linux em outro ambiente Wayland, como o GNOME | No Firefox. Em outros navegadores, só quando eles rodam no XWayland. |

Quando falta alguma coisa, **Configurações > Geral > Detectar reuniões** avisa. Em um Mac, **Permitir nos Ajustes do Sistema**, ali, pede o acesso. Se depois de uma atualização o NexQ ainda disser que falta o acesso, mesmo com a chave dele ativada, remova o NexQ da lista de Acessibilidade e adicione-o de novo.

Se um aplicativo de chamada soltar o microfone enquanto você está no mudo, o NexQ pode entender isso como o fim da chamada. Clique em **Continuar** quando a contagem regressiva aparecer, ou desative [encerrar a reunião com a chamada](#ending-the-meeting-when-the-call-ends).

## Escolha o que acontece em cada aplicativo {#choose-what-happens-for-each-app}

Abra **Configurações > Geral > Detectar reuniões**. Em **Quando uma chamada começa em**, cada aplicativo tem três opções:

| Opção | O que o NexQ faz |
|---|---|
| **Perguntar** | Mostra o aviso no topo da tela. Clique em **Iniciar o NexQ** para começar. |
| **Iniciar sozinho** (Iniciar automaticamente) | Inicia uma reunião sem perguntar. Ela começa em silêncio: a janela da reunião não toma a tela nem o teclado da chamada. |
| **Não perguntar** | Deixa o aplicativo de lado. |

Os aplicativos de reunião começam em **Perguntar**. Os aplicativos de chat (Gather, Element, huddles do Slack, Discord, WhatsApp) começam em **Não perguntar**.

Uma reunião iniciada automaticamente recebe o nome da chamada (ou o do aplicativo, quando a chamada não tem título), é arquivada no seu espaço de trabalho padrão e começa com o cenário desse espaço de trabalho, ou com **Iniciar como** quando o espaço de trabalho não tem um.

### Se você usava uma versão anterior {#if-you-used-an-earlier-version}

As versões anteriores tinham uma chave de ativar/desativar para cada um de Zoom, Teams, Google Meet, Webex, Slack e Discord. O NexQ mantém as suas escolhas: um aplicativo que estava ativado agora está em **Perguntar**, e um que estava desativado está em **Não perguntar**. Assim, o Slack e o Discord, que começavam desativados, continuam em **Não perguntar**, a menos que você os tenha alterado. Os aplicativos novos na 3.3.0 usam os padrões acima. Nada é mudado para **Iniciar sozinho** por você.

## O nome da reunião {#the-meeting-name}

O aviso preenche o título da chamada quando o aplicativo mostra um:

| Aplicativo | Origem do título |
|---|---|
| Microsoft Teams | O título da janela da reunião (`Weekly sync \| Microsoft Teams` dá "Weekly sync") |
| Google Meet | O título da aba, quando o Meet mostra o nome do evento da agenda. Um código de reunião sozinho (`abc-defg-hij`) significa que não há título. |
| Zoom | A janela da reunião do Zoom costuma ter só o título "Zoom Meeting", então o nome muitas vezes fica em branco. |
| Webex | O título da janela da reunião, quando ela tem um |
| GoTo, RingCentral, Whereby, Jitsi | Em um navegador, o que sobra do título da aba depois do nome do aplicativo. Os aplicativos de desktop deles não mostram título. |
| Slack, Discord, WhatsApp, Element, Gather | Nenhum. Uma chamada ali recebe o nome de uma pessoa ou de uma sala, então o NexQ usa o nome do aplicativo. |

Clique no nome no aviso para digitar o seu. O NexQ o coloca na frente do nome habitual e une os dois com um hífen. Se você digitar `Weekly sync`, a reunião se chama `Weekly sync`, um hífen e depois `Meeting 2026-10-23 15:02`. Sem título, o nome do aplicativo vem primeiro, por exemplo `Zoom`, um hífen e depois `Meeting 2026-10-23 15:02`.

A seta ao lado de **Iniciar o NexQ** escolhe o tipo de reunião (Reunião de equipe, Entrevista, Aula…) para esta chamada, e o botão do espaço de trabalho escolhe o espaço de trabalho.

## A pílula {#the-pill}

Depois que uma reunião começou a partir de uma chamada, quer você tenha pressionado **Iniciar o NexQ**, quer o aplicativo estivesse em **Iniciar sozinho**, o aviso se transforma em uma pequena pílula no topo da tela: **Reunião iniciada · Zoom**. Ela tem dois botões:

- **Desfazer** encerra a reunião e a exclui. Ele só aparece nos primeiros 60 segundos da reunião. Depois disso, o botão é **Encerrar**, que para a reunião e a mantém.
- **Abrir** traz a janela da reunião. Uma reunião que começou automaticamente fica fora do seu caminho até você pressionar este botão.

A pílula some sozinha depois de cerca de 4 segundos. Mantenha o mouse sobre ela, ou dê foco a ela com o teclado, para mantê-la aberta por até 15 segundos. Depois disso ela se fecha de qualquer jeito, então um mouse esquecido sobre ela não consegue mantê-la ali. **Esc** a fecha.

## Encerrando a reunião quando a chamada termina {#ending-the-meeting-when-the-call-ends}

**Encerrar a reunião quando a chamada terminar** vem ativado por padrão e continua ativado se você está atualizando. Só vale para uma reunião que começou a partir de uma chamada detectada. Uma reunião que você mesmo iniciou, ou uma presencial, nunca é encerrada assim.

Quando a chamada termina, uma pílula aparece: **Chamada encerrada · Terminando em 30 s**.

- **Continuar** a cancela. Esta reunião não é mais encerrada automaticamente.
- **Encerrar agora** encerra a reunião na hora, como se você tivesse pressionado Parar.
- Se você não fizer nada, a reunião termina depois dos 30 segundos. Se a chamada voltar antes disso (você entrou de novo), a contagem regressiva é cancelada.

Entrar de novo e trocar de dispositivo de áudio são curtos demais para contar: a contagem regressiva só começa depois que a chamada ficou ausente por cerca de 10 segundos. Se outra chamada assume, por exemplo você sai de uma chamada do Zoom e entra em uma no Teams, a primeira reunião termina na hora e a nova chamada é tratada pela escolha do aplicativo dela (um aviso, um início automático ou nada).

Desative a chave em **Configurações > Geral > Detectar reuniões** e nenhuma reunião termina sozinha.

## Outras configurações {#other-settings}

**Configurações > Geral > Detectar reuniões** também tem:

- **Ativado/desativado.** A detecção vem ativada por padrão.
- **Iniciar como.** O tipo de reunião com que um aviso começa.
- **Ocultar o aviso após.** 30 segundos, 1 minuto (padrão), 2 minutos ou até a chamada terminar. O cronômetro pausa enquanto o mouse está sobre o aviso.
- **Verificar chamadas.** Com que frequência o NexQ verifica: a cada 1, 2, 3 (padrão), 5 ou 10 segundos.

Teclado: **Enter** inicia a reunião e **Esc** dispensa o aviso. Quando [Ocultar no compartilhamento de tela](../../README.md#privacy) está ativado, o aviso e a pílula também ficam ocultos no compartilhamento de tela.

Avise sempre os outros participantes de que a reunião está sendo transcrita.
