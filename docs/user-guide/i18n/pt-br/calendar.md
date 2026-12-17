---
sourceHash: c2a99db13690
sidebarLabel: Calendário
description: Conecte o Google Calendar ou o Outlook ao NexQ com um link ICS secreto: a reunião ganha o nome do evento e a próxima reunião aparece com o botão Participar.
---

# Calendário {#calendar}

O NexQ pode ler o seu calendário. Quando uma reunião começa, ela recebe o nome do evento e lembra quem foi convidado, e a tela inicial mostra a sua próxima reunião com um botão **Participar**. Você não faz login em nada: basta colar o link secreto de um calendário.

Abra **Configurações > Reunião > Calendário**. Cada controle ali tem um botão **i** ao lado que explica o que ele faz.

## O que ele faz {#what-it-does}

- **Dá nome à reunião.** Quando você inicia uma reunião a até 15 minutos do começo de um evento (ou enquanto um está em andamento), a reunião recebe o título do evento. Um título que você digitou nunca é substituído.
- **Lembra as pessoas.** O organizador do evento e as pessoas convidadas são salvos com a reunião.
- **Mostra o que vem a seguir.** Abaixo do cabeçalho da tela inicial, aparece uma linha como "Próxima: Weekly sync às 14:00" quando um evento está em andamento ou começa dentro do próximo dia. **Participar** abre no seu navegador o link do Zoom, do Teams, do Google Meet, do Webex, do GoTo, do Whereby ou do Jitsi. Só são abertos links que vieram do seu próprio calendário.
- **Ajuda a detecção de reuniões.** Quando um aplicativo de chamadas é detectado e não mostra título, o aviso pode oferecer o título do evento em andamento.

Ele não envia lembretes e não grava nada no seu calendário. Os eventos novos ou alterados aparecem na próxima leitura (veja abaixo).

## Adicione um calendário {#add-a-calendar}

1. Obtenha o link secreto do calendário (veja abaixo).
2. Cole-o em **Link do calendário** e pressione **Adicionar** (ou Enter).
3. O NexQ o lê uma vez para conferir. Se o link estiver errado, a página diz por quê e nada é salvo. Se funcionar, você vê uma forma curta e mascarada, como `calendar.google.com/…cdef`, e quando ele foi atualizado pela última vez.

Você pode adicionar até 5 calendários. Para trocar um link, use **Remover** no calendário e cole o novo. A página nunca mostra de novo um link salvo.

### Google Calendar {#google-calendar}

Abra o Google Calendar na web. Vá em Configurações, escolha o calendário em "Configurações dos meus calendários" e depois **Integrar calendário**. Copie o **Endereço secreto no formato iCal**.

### Outlook {#outlook}

Abra o Outlook na web. Vá em Configurações, Calendário, Calendários compartilhados, **Publicar um calendário**. Escolha o calendário e **Pode exibir todos os detalhes**, selecione **Publicar** e copie o **link ICS**. Algumas organizações desativam a publicação. Nesse caso, não há link para colar.

Um link que começa com `webcal://` também funciona. O NexQ o lê como `https://`. Links `http://` simples são recusados, porque um link secreto não deve trafegar às claras.

## Mantendo tudo atualizado {#keeping-it-up-to-date}

O NexQ lê cada link a cada 15 minutos e de novo quando você pressiona **Atualizar agora**. Uma leitura que não encontra nada novo não baixa nada (ela pergunta ao servidor se o arquivo mudou). A janela vai de ontem até os próximos 7 dias. Eventos recorrentes (diários, semanais etc.), dias removidos de uma série, ocorrências movidas e fusos horários, inclusive nomes de fuso do Windows como "Eastern Standard Time", são todos compreendidos. Uma série mantém o horário do relógio quando muda o horário de verão.

Se uma leitura falhar, os últimos eventos bons permanecem e a linha de status diz o que aconteceu, por exemplo "Não foi possível acessar o calendário. Última atualização: 10:42". "O link do calendário não funciona mais" significa que o link foi redefinido ou removido no próprio calendário: cole um novo.

## Privacidade {#privacy}

- **O link é um segredo.** Quem tem o link pode ler esse calendário. O NexQ o guarda no Gerenciador de Credenciais do Windows (no Chaveiro do macOS ou no Secret Service do Linux, nesses sistemas), não nos seus arquivos de configurações, e nunca o grava no log nem em uma mensagem de erro. A página de configurações só mostra uma forma mascarada.
- **O que sai do seu computador.** Só o pedido do arquivo do calendário, pelas suas configurações de rede (proxy incluído), para o endereço que você colou. O NexQ não envia login nem nada sobre você ou as suas reuniões.
- **O que é guardado.** Os eventos ficam na memória durante a janela acima. Uma reunião que recebeu nome de um evento guarda com ela o título, o horário, as pessoas e o link para participar desse evento.
- **Se o link vazar,** redefina-o nas configurações do próprio calendário, depois remova-o aqui e cole o novo.

## Solução de problemas {#troubleshooting}

- **"Esse link não leva a um calendário".** Você colou o endereço de uma página comum, não o endereço ICS secreto. Copie o link seguindo os passos acima.
- **"O arquivo do calendário é grande demais".** O NexQ lê arquivos de até 15 MB. Publique um calendário menor, por exemplo um sem anos de eventos antigos.
- **Sem botão Participar.** O evento não tem um link que o NexQ reconheça. Ele olha o local do evento, a descrição e o campo de conferência.
- **Nada aparece abaixo do cabeçalho.** A linha só mostra um evento em andamento ou que começa em até 24 horas, e não eventos de dia inteiro nem blocos com mais de 8 horas.

Veja também [Detecção de reuniões](meeting-detection.md) e [Primeiros passos](getting-started.md).
