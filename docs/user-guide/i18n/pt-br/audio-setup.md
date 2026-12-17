---
sourceHash: ce84095e1123
sidebarLabel: Configuração de áudio
description: Como o NexQ captura os dois lados de uma chamada, como escolher dispositivos, ouvir só um aplicativo, distinguir falantes e resolver problemas de áudio.
---

# Guia de configuração de áudio {#audio-setup-guide}

O NexQ usa um modelo de áudio de dois lados para capturar e transcrever cada lado de uma conversa de forma independente. Este guia explica como funciona a captura de áudio, como configurar os seus dispositivos e como resolver problemas comuns de áudio.

## Como funciona o áudio de dois lados {#how-dual-party-audio-works}

O NexQ captura dois fluxos de áudio independentes:

- **Canal "Você"**: o seu microfone, que capta a sua voz
- **Canal "Outros"**: captura da saída do sistema (WASAPI no Windows, Core Audio taps no macOS 14.2 ou posterior, PipeWire no Linux), que capta os participantes remotos

Cada canal tem o seu próprio:
- Dispositivo de áudio
- Provedor de STT (você pode usar provedores diferentes em cada um)
- Controle de silenciar (pausa a transcrição sem interromper a captura de áudio)
- Medidor de nível de áudio (para monitoramento em tempo real)

Essa separação garante uma transcrição limpa, com rótulos de falante precisos.

## Configurações de dispositivos de áudio {#audio-device-settings}

![Painel de configurações de Áudio e dispositivos](../../website/public/screenshots/docs/settings-audio-devices.webp)

O painel de configurações de Áudio e dispositivos oferece controles para escolher e testar os dispositivos de entrada e de saída, configurar as opções de gravação e monitorar os níveis de áudio em tempo real.

## Escolhendo o seu microfone {#selecting-your-microphone}

### Configuração {#configuration}

1. Abra as Configurações (`Ctrl+,`) > Áudio
2. Em **"Você" (microfone)**, escolha o seu dispositivo de entrada na lista
3. Escolha a entrada do seu microfone; uma interface de áudio também pode aparecer como uma entrada de saída separada com o mesmo nome
4. Clique em **Testar** para verificar: o medidor de pico ao vivo deve reagir quando você fala

### Escolhendo o microfone certo {#choosing-the-right-microphone}

- **Microfone embutido do notebook**: serve para uso casual, mas capta o ruído do ambiente
- **Microfone de headset USB**: o melhor para reuniões. Reduz o eco e o ruído de fundo
- **Microfone USB externo**: o melhor para gravar aulas ou em ambientes silenciosos
- **Headset Bluetooth**: funciona, mas pode introduzir uma leve latência no áudio

### Verificando os níveis do microfone {#checking-microphone-levels}

Se o medidor de nível quase não se mexe quando você fala:

1. Abra **Configurações do Windows > Sistema > Som > Entrada**
2. Selecione o seu microfone e aumente o **Volume de entrada**
3. Volte ao NexQ e teste de novo
4. O medidor deve mostrar picos claros quando você fala em volume normal

## Captura do áudio do sistema {#system-audio-capture}

### Como funciona {#how-it-works}

O NexQ grava o áudio que toca pelo dispositivo de saída escolhido, incluindo Zoom, Teams, Google Meet e outros aplicativos.

- **Windows 10 e 11:** loopback WASAPI nativo.
- **macOS 14.2 e posterior:** um tap nativo do Core Audio na saída escolhida. A entrada e a saída da mesma interface de áudio continuam independentes.
- **Linux (beta):** o PipeWire grava o que toca na saída escolhida. A maioria das distribuições desde 2022 usa o PipeWire (com `pipewire-pulse` no lugar do PulseAudio). Sem ele, o NexQ recorre ao ALSA e não consegue gravar o outro lado.
- **Nenhum cabo virtual é necessário** nessas plataformas.
- **Permissões no macOS:** conceda ao NexQ acesso de gravação do microfone e do áudio do sistema em **Ajustes do Sistema > Privacidade e Segurança**. Reabra o NexQ se o macOS pedir.
- **macOS mais antigo:** a captura nativa da saída não está disponível. Em vez dela, você pode escolher um dispositivo de loopback virtual exposto como entrada.

### Configuração {#configuration-1}

1. Abra Configurações > Áudio
2. Em **"Outros"**, deixe **Ouvir** em **Som do PC** e escolha o dispositivo de saída por onde o seu aplicativo de reunião toca o áudio
3. Clique em **Testar**: o medidor deve reagir quando os participantes remotos falam ou quando qualquer áudio toca por esse dispositivo

### Qual dispositivo de saída escolher {#which-output-device-to-select}

Escolha o dispositivo que o seu aplicativo de conferência (Zoom, Teams etc.) usa para a saída de áudio:

- **Alto-falantes**: se você usa alto-falantes externos (não recomendado para reuniões, por causa do eco)
- **Fones de ouvido / headset**: a melhor escolha. O NexQ captura o fluxo de áudio mesmo que ele vá para os seus fones
- **Dispositivo de saída padrão**: se você não tem certeza, em geral é este

Você pode conferir tocando áudio pelo aplicativo de reunião e vendo se o medidor de nível de "Outros" no NexQ reage.

## Ouvir: o que "Outros" escuta {#listen-to-what-them-hears}

Em **Configurações > Áudio e dispositivos**, o cartão "Outros" tem uma linha **Ouvir**. Ela está sempre ali, uma linha com três escolhas curtas, e reúne tudo sobre o que "Outros" escuta. Passe o mouse sobre uma escolha, ou sobre o **i** ao lado de **Ouvir**, para ver a explicação mais longa:

| Escolha | O que "Outros" escuta |
|---|---|
| **Som do PC** (o som deste PC) | Tudo o que o seu PC toca pela saída que você escolher (alto-falantes ou fones). É o padrão e o jeito de o NexQ ouvir uma chamada. |
| **Um app** | Só o aplicativo que você escolher na lista, então músicas, um vídeo em outra aba e sons de notificação ficam de fora. |
| **Microfone** | Um microfone que você escolher, para uma sala ou um cabo virtual. Não é o som que o seu PC toca: um microfone ouve o ar da sala. |

Os cartões se alinham: as linhas **Reconhecimento de fala** e **Idioma** ficam no mesmo nível em "Você" e "Outros", e a barra de nível de cada cartão fica logo abaixo da sua própria fonte.

Escolher uma opção define tudo o que vem com ela, então o dispositivo e o aplicativo nunca discordam. Se você escolher **Um app** enquanto "Outros" estava em um microfone, "Outros" passa para esse aplicativo na hora, e um aplicativo escolhido sem reunião em andamento é o que as próximas reuniões vão usar.

### Um app {#one-app}

Isso exige o **Windows 11 (build 20348 ou posterior)**. Em um Windows mais antigo, **Um app** fica esmaecido com **Requer o Windows 11** ao lado, e **Som do PC** continua funcionando. No macOS o áudio por aplicativo ainda não está disponível. Também não é usado em uma reunião presencial: a sala é um só microfone.

Escolha o aplicativo na lista **Aplicativo**. A primeira linha, **Aplicativo de chamada, encontrado automaticamente**, segue a chamada que o NexQ vê (Zoom, Teams ou o navegador em que roda um Google Meet, usando a [detecção de reuniões](meeting-detection.md)) e usa todo o som enquanto não há chamada, para que as primeiras palavras de uma chamada não se percam. Abaixo dela estão os aplicativos de chamada em execução, todos os navegadores em execução (Chrome, Edge, Firefox, Brave, Opera, Vivaldi e Arc, então um Google Meet no Chrome está a um clique de distância mesmo quando ninguém está falando) e qualquer outro aplicativo que abriu um fluxo de áudio, cada um com o seu ícone e **Tocando** ou **Em execução**. Se o aplicativo que você salvou estiver fechado, ele continua na lista como **Não está em execução**. O próprio NexQ nunca aparece. Inicie o aplicativo antes, se ele não estiver ali.

A sua escolha é salva. O NexQ lembra do aplicativo pelo nome do programa, não por uma cópia em execução, então o encontra de novo depois que o aplicativo reinicia ou depois que você reinicia o NexQ. Um navegador é capturado por inteiro: todas as abas e janelas dele, não só a chamada.

Com um mecanismo de fala local, as primeiras palavras ao vivo de uma frase de "Outros" podem demorar um pouco mais com **Um app**. Nos testes, a maioria das primeiras palavras apareceu após cerca de 0,5 segundo, e a 1 de cada 20 mais lenta após cerca de 1,0 a 1,3 segundo, contra cerca de 0,9 segundo quando o mesmo áudio era lido de um arquivo. Isso é igual ao que acontecia na 3.3.0, e a linha concluída vem cerca de 1 segundo depois que a pessoa faz uma pausa, como antes.

### Trocar durante uma reunião {#switch-in-a-meeting}

A escolha vale na hora, e só "Outros" muda: a transcrição continua e nada reinicia. Durante uma reunião, uma linha sob a escolha diz o que "Outros" escuta agora (por exemplo **Agora: somente Zoom**), e um pequeno chip na janela da reunião mostra as mesmas palavras. Clique no chip para trocar só nesta reunião; a sua configuração salva continua. Mudar a configuração em Configurações enquanto uma reunião roda vale na hora e substitui a escolha que você fez na reunião. Se "Outros" estiver em um microfone, o chip diz isso e aponta para as Configurações.

### Se o aplicativo estiver quieto ou não estiver em execução {#if-the-app-is-quiet-or-not-running}

- Se o aplicativo não fez nenhum som por cerca de 15 segundos, a janela da reunião mostra **Sem áudio de Zoom** (com o nome do próprio aplicativo).
- Se ele não está em execução, o aviso diz **Zoom não está em execução**, alguns segundos depois que ele fechou. "Outros" fica em silêncio até ele iniciar de novo, e o NexQ se conecta a ele sozinho quando isso acontece.
- O aviso tem **Usar todo o som deste PC**, que passa esta reunião para todo o som, e um X para dispensá-lo. Ele some quando o som volta.
- O NexQ nunca muda para todo o som por conta própria, então nenhuma música entra na sua transcrição sem a sua decisão.

### Cancelamento de eco {#echo-cancellation}

O cancelamento de eco continua usando todo o som deste PC, qualquer que seja a sua escolha. O seu microfone continua limpo mesmo que "Outros" ouça um só aplicativo. Ele não aparece no cartão quando "Outros" é um microfone. Veja [Eco ou microfonia](#echo-or-feedback).

### Níveis {#levels}

A caixa **Níveis** (antes chamada Monitor ao vivo) mostra medidores ao vivo, para você ver se o dispositivo ou o aplicativo certo está fazendo som, antes de uma reunião e durante ela. Ela tem o botão de atualizar no canto superior direito e duas listas:

- **Dispositivos** (à esquerda): todos os microfones e saídas deste PC, com um medidor ao vivo. Cada linha tem uma pequena chave **Você | Outros**. **Você** faz desse dispositivo a fonte de "Você". **Outros** faz dele a fonte de "Outros": um microfone define **Ouvir** como **Microfone**, uma saída define como **Som do PC** nessa saída.
- **Aplicativos** (à direita): os aplicativos que estão em execução ou tocando som, navegadores inclusive, cada um com um medidor ao vivo e uma chave **Outros**. **Outros** define **Ouvir** como **Um app** com esse aplicativo. Enquanto "Outros" segue **Aplicativo de chamada, encontrado automaticamente**, uma linha diz isso e o aplicativo seguido é marcado quando uma chamada é encontrada.

As caixas e os cartões acima sempre concordam: mude um e o outro acompanha. Só o que está realmente em uso é marcado, cada um com um visto e o nome do lado: "Você" no seu dispositivo, e "Outros" no seu microfone, na sua saída (Som do PC) ou no seu aplicativo. Com **Um app**, a saída usada antes não é marcada, porque ela só carrega a referência do eco. A barra de nível de "Outros" no cartão acompanha o medidor do próprio aplicativo nesse caso, mesmo que o aplicativo toque em outra saída.

## Reuniões presenciais {#in-person-meetings}

Escolha **Presencial** ao iniciar uma reunião em uma sala. Um microfone grava todo mundo, e a transcrição o rotula como **Sala** ([Falantes](#speakers) podem distinguir as vozes). Você e Outros não são usados.

Sob os dois cartões, **Microfone da sala** escolhe esse microfone. Ele começa em:

- o microfone de Outros, quando **Ouvir** está em **Microfone** (um microfone de sala ou de conferência que você configurou para isso)
- caso contrário, o seu microfone de **Você**

A escolha vale só para aquela reunião. A sua configuração para reuniões online não muda, então **Outros** ainda ouve este PC na próxima chamada. Uma reunião iniciada pelo atalho ou pela bandeja usa o padrão.

Durante a reunião, o cartão **Outros** em **Configurações > Áudio e dispositivos** mostra o microfone da sala. Escolher outro microfone ali, ou em **Níveis**, grava a sala com ele na hora. **Som do PC** e **Um app** ficam esmaecidos: uma sala não tem som de PC para gravar.

## Transcrição no macOS {#transcription-on-macos}

A captura de áudio e o reconhecimento de fala são separados. Escolha um provedor para **cada** lado:

- **Parakeet TDT local:** baixe o modelo uma vez e depois escolha-o para "Você" e "Outros". Ele consome cada fluxo de áudio nativo escolhido sem chave de API.
- **Provedores na nuvem:** configure a chave de API deles antes de iniciar a captura.
- **Web Speech:** depende do serviço de fala do navegador embutido e pode devolver `service-not-allowed` no macOS. Não substitui a captura da saída escolhida.

O Parakeet mostra as palavras enquanto você fala, como parciais ao vivo que se firmam em uma linha. Uma linha termina em uma pausa curta de cerca de 0,6 segundo (um pouco menos quando a linha já é longa), e nenhuma linha passa de 15 segundos. O processamento do modelo acrescenta latência; um medidor de nível ativo não significa uma transcrição imediata.

## Idioma de cada lado {#language-for-each-side}

Cada cartão em **Configurações > Áudio e dispositivos** tem um menu **Idioma**. Ele começa em **Padrão**, que segue o idioma da transcrição; escolha outro para transcrever esse lado (Você, Outros ou Sala) no próprio idioma, por exemplo você em português e os outros em espanhol. Veja [Um idioma diferente para cada lado](ai-providers.md#a-different-language-for-each-side).

## Falantes {#speakers}

**Configurações > Falantes e pessoas** (no grupo Reunião, logo depois de Calendário) tem um cartão **Falantes** com a chave **Distinguir falantes** (desativada por padrão). Uma segunda chave embaixo dela, [Reconhecer pessoas que nomeei](#recognize-people), também vem desativada. Ela dá nome às pessoas do outro lado de uma chamada, ou da sala em uma reunião presencial, como **Falante 1**, **Falante 2** e assim por diante. A sua própria voz é sempre **Você**. Não existe uma segunda chave de falantes nas configurações de fala: esta comanda as duas formas de fazer isso.

Sob a chave, **Como** escolhe quem faz o trabalho:

- **Melhor disponível**: a Deepgram faz isso quando "Outros" (ou a Sala) usa a Deepgram Nova. Para todos os outros mecanismos, incluindo o Deepgram Flux, o Groq e os mecanismos locais, o próprio modelo de voz do NexQ neste PC faz isso.
- **Somente neste PC**: nunca pede a um serviço online; o modelo de voz neste PC faz isso para todos os mecanismos.

Quando a Deepgram faz isso, uma linha é cortada onde o falante dela muda. Como em uma gravação importada, uma única palavra ou uma frase de menos de meio segundo dentro da frase de alguém fica na linha dessa pessoa. Durante uma reunião, até três palavras atribuídas a outra pessoa no meio de uma frase também voltam para essa linha assim que a primeira pessoa continua.

Uma linha embaixo diz o que acontece agora com "Outros", por exemplo **Outros: o Deepgram distingue os falantes**, **Outros: este PC** ou **Requer o modelo de voz de 28 MB** com um botão **Baixar**. Ativar a chave para um lado que este PC atende baixa o modelo uma vez. Durante uma reunião, só um dos dois dá nome às linhas de um lado. Quando é a Deepgram e o modelo de voz também está neste PC, o NexQ escuta as vozes enquanto isso e verifica os falantes da Deepgram uma vez, logo depois da reunião: uma linha que soa como outra pessoa da reunião passa para essa pessoa, e um falante feito só de palavras de outras pessoas desaparece. Uma linha que você mesmo deu a alguém fica como está, assim como todo nome que você digitou. Com uma única voz nesse lado, nada é verificado. Trocar, durante a reunião, para um mecanismo cujos falantes são distinguidos de outra forma recomeça os números dos falantes: nesse caso nada é verificado, e nenhuma voz dessa reunião é aprendida para o outro lado. Se o NexQ não conseguir verificar se o modelo de voz está no seu PC, a linha diz isso e um botão **Tentar novamente** pergunta de novo (ele não baixa nada).

Uma configuração sem mecanismo de fala salvo (uma instalação nova, ou uma antiga que nunca escolheu) começa neste PC: Parakeet nos dois lados, mostrado como **Requer configuração** até você baixar o modelo ou escolher outro mecanismo. O NexQ nunca começa no Web Speech nem em um mecanismo online que você não escolheu.

O modelo de voz é o CAM++ (Apache-2.0, treinado com a VoxCeleb) e custa cerca de 4% de um núcleo. Ele roda no seu PC: nenhum áudio sai dele. Não pode ser usado com o Web Speech nem com o Windows Speech, que escutam fora do NexQ; a linha diz isso.

- Renomeie um falante em uma linha da transcrição. O nome vale para a reunião inteira.
- Se uma linha está na pessoa errada, clique no rótulo do falante dela (ou clique com o botão direito na linha e escolha **Mudar o falante**) e depois na pessoa certa. O NexQ então pergunta o que mover: **Só esta linha** ou **Todas as linhas de Falante 2**. Todas as linhas inclui o que essa pessoa disser depois, então, se cada linha de "Falante 2" é na verdade da Alice, um único passo corrige todas. Se você digitar o nome de alguém que já está na reunião e clicar em **Renomear em todas** (ou pressionar Enter), todas as linhas também são movidas, em vez de criar duas pessoas com o mesmo nome. Para mover só uma linha, inclusive para uma pessoa nova, digite o nome e clique em **Só esta linha**. **Desfazer** põe de volta o falante detectado nessa linha, e **Desfazer para todas as linhas** desfaz a mudança inteira. Se você trocar o mecanismo de fala ou o idioma dele durante a reunião, ou se a conexão com o Deepgram cair, os números dos falantes podem recomeçar: as linhas já movidas ficam onde estão, mas as novas não são mais movidas. A reunião salva e a IA usam a pessoa que você escolheu. As linhas de **Você** e **Sala** não podem ser alteradas.
- Quando a reunião termina, o NexQ olha a reunião inteira mais uma vez e junta falantes que ele distinguiu por engano no início. Um falante que você renomeou nunca é juntado a outro.
- Duas pessoas falando ao mesmo tempo, respostas muito curtas ("sim", "certo") e vozes parecidas são os casos difíceis: espere uma linha ou outra sob o falante errado.
- O seu próprio microfone ("Você") nunca é analisado em uma reunião online. Em uma reunião presencial todos estão no microfone da sala, então toda voz é analisada, e o mecanismo usado é o definido para "Outros" (mostrado como Sala).
- As reuniões que você já tem não são alteradas sozinhas, exceto logo depois de uma importação ou de **Transcrever novamente** (próxima seção). Para acrescentar falantes a uma delas por conta própria, clique em **Reconhecer pessoas** nela.

### Falantes em uma reunião passada {#speakers-in-a-past-meeting}

Uma reunião que foi gravada sem falantes, importada de um arquivo ou transcrita de novo com um mecanismo que não distingue falantes tem todos do outro lado como um só **Falante**. O NexQ pode ouvir a gravação salva neste PC com o mesmo modelo de voz, distinguir as vozes e dar um falante às linhas das outras pessoas. Nada sai do seu PC. Ele começa de duas maneiras:

- Sozinho, depois de uma importação ou de **Transcrever novamente** com um mecanismo sem falantes, quando a chave **Distinguir falantes** está ativada, o modelo de voz está neste PC e a transcrição não tem falantes. Desative a chave para evitar isso.
- Quando você clica em **Reconhecer pessoas** na reunião (veja [Reuniões passadas e importadas](#past-and-imported-meetings)). Isso exige **Reconhecer pessoas que nomeei** ativado. Com essa chave desativada, não há botão para isso, só a execução automática.

Nos dois casos:

- Ele precisa da gravação salva e do modelo de voz neste PC (o botão **Baixar** acima).
- Ele roda em segundo plano, uma reunião de cada vez, e aparece nos trabalhos no topo da lista de reuniões. Como outros trabalhos que usam o seu processador, ele espera enquanto uma reunião está em andamento.
- O resultado é uma **nova versão da transcrição** chamada **Speakers found on this PC**. As palavras são as que você tinha; só os falantes são novos. Se a transcrição que você estava usando for aquela de onde ele partiu, a nova passa a ser a que está em uso, e a anterior continua em **Versões**, então você pode voltar a ela com **Usar esta transcrição**. As edições que você fez nas linhas são mantidas.
- Nunca são alterados: as suas próprias linhas (**Você**), uma linha que você deu a outro falante, e qualquer falante que você renomeou ou vinculou a uma pessoa (ele mantém as suas linhas e o seu número).
- Uma gravação de uma chamada é lida só na faixa do outro lado. Uma gravação mista, ou com todos em uma só faixa, é lida inteira, e uma reunião presencial é lida a partir da sala.
- Uma reunião gravada ao vivo com um mecanismo de fala neste PC tem tempos de linha que só se aproximam do áudio. O NexQ calcula onde cada linha foi dita e só dá um falante a ela quando uma voz cobre claramente aquele trecho. Uma linha que ele não consegue situar continua como estava.
- Se só uma voz for encontrada, nada é alterado e nenhuma versão é criada.
- Uma reunião que já tem falantes do seu serviço de fala, por exemplo a Deepgram, os mantém: a execução automática a deixa como está, e **Reconhecer pessoas** só calcula as vozes deles, sem alterar a transcrição.
- Quando ele começa sozinho com **Reconhecer pessoas que nomeei** ativado, as vozes da nova versão são guardadas e comparadas com as pessoas que você conhece, com as mesmas regras de uma reunião ao vivo (uma correspondência próxima nomeia o falante, uma razoável mostra **John?**, e um nome que você digitou nunca é alterado).
- Para mudar você mesmo quem disse uma linha, clique no nome do falante em uma linha do outro lado (ou clique com o botão direito na linha e escolha **Mudar o falante**) e depois na pessoa certa desta reunião. O NexQ pergunta o que dar a ela: **Só esta linha** ou **Todas as linhas de Falante 2 (9)**, com o número de linhas. Uma linha sem nenhum falante oferece **Todas as linhas sem falante (97)**, então uma reunião transcrita de novo com um mecanismo que não distingue falantes se corrige em um só passo, desde que a reunião já tenha uma pessoa com linhas para receber essas linhas. Se nenhuma linha tiver falante (por exemplo, com a detecção de falantes desativada), não há ninguém para escolher e **Mudar o falante** não é oferecido. A mudança é salva ao lado da linha original como qualquer outra edição, então as palavras que você editou ficam, e **Desfazer** ou **Restaurar todas as edições** a desfaz. Um falante que fica sem linhas some da transcrição e da aba **Falantes**, e os números dali acompanham as linhas. **Reconhecer pessoas** deixa essas linhas onde você as colocou. As linhas de **Você** não podem ser mudadas, e a opção não aparece enquanto **Mostrar original** está ativado. Para renomear a pessoa, use **Renomear Falante 2** na mesma caixa.

### Reconhecer pessoas {#recognize-people}

Sob a chave **Distinguir falantes** há uma segunda, **Reconhecer pessoas que nomeei** (desativada por padrão). Ativada, o NexQ lembra a voz de cada pessoa que você nomeia, e assim as reuniões seguintes dão o nome dessa pessoa para você. Ela precisa do modelo de voz neste PC (as Configurações mostram **Requer o modelo de voz de 28 MB** e um botão **Baixar** até ele estar lá) e de um mecanismo que o NexQ escute, então não está disponível com o Web Speech nem com o Windows Speech. Também funciona quando a Deepgram Nova nomeia as linhas: durante a reunião, o modelo de voz então só escuta as vozes.

Como funciona:

- Dê nome a um falante (na aba Falantes, ou na sobreposição durante a reunião). Em uma reunião ao vivo, o NexQ adiciona essa pessoa e guarda uma assinatura de voz dela quando a reunião é salva. Em uma reunião que você já tem, o NexQ pergunta antes (veja [Reuniões passadas e importadas](#past-and-imported-meetings)). Um falante precisa de cerca de 10 segundos de fala na reunião para ter uma assinatura.
- Em uma reunião seguinte, quando um falante já falou por cerca de 10 segundos de fala clara, o NexQ compara a voz com as pessoas que conhece, e olha de novo a cada 10 segundos ou perto disso. Uma correspondência próxima dá nome ao falante na transcrição ao vivo e na lista de falantes, com uma pequena marca que diz que o nome veio de uma voz que o NexQ lembra. Uma correspondência razoável mostra um nome com ponto de interrogação, por exemplo **John?**, com um visto para confirmar e um X para dizer que não (também em um cartão na parte de baixo da sobreposição). Qualquer coisa mais fraca continua como **Falante 1**.
- Um nome que já aparece só muda quando outra pessoa é claramente uma correspondência melhor em duas verificações seguidas. A reunião nunca cria pessoas nem assinaturas de voz por conta própria: uma voz só é guardada depois que a reunião é salva, e uma correspondência que você não confirmou não ensina nada ao NexQ.
- Quando a reunião termina, o NexQ confere cada voz mais uma vez na gravação inteira. O que você decidiu durante a reunião (um nome que você digitou, um **John?** que você confirmou ou recusou) sempre vale mais do que essa conferência final.
- Um nome que você digitou nunca é alterado por uma correspondência, ao vivo ou depois da reunião. Cada pessoa é usada uma vez por reunião. Dizer não a **John?** ensina ao NexQ que essa voz não é do John.
- Se você digitar, em uma reunião passada, um nome que já pertence a alguém (um segundo **Jack**), o NexQ confere a voz. Quando um Jack conhecido claramente soa como ela, ele pergunta **Atualizar a voz de Jack com esta reunião?**. Caso contrário, pergunta **É o mesmo Jack de Weekly sync?** com um botão por pessoa e **Nova pessoa**. As pessoas que dividem um nome aparecem como **Jack** e **Jack · 2**.
- Uma pessoa mantém uma cor em todas as reuniões. Se uma reunião tem a pessoa no convite do calendário, isso torna uma correspondência um pouco mais provável.
- As reuniões feitas com a chave ativada são comparadas automaticamente. Para as reuniões que você já tem, ou importadas, use **Reconhecer pessoas** (próxima seção).
- A correspondência é um palpite. Nos nossos testes em gravações de reuniões, ela não nomeou ninguém errado na configuração que o NexQ usa, mas essas gravações foram feitas nos mesmos microfones; espere menos correspondências, e não mais erros, em salas e dispositivos diferentes.

#### Reuniões passadas e importadas {#past-and-imported-meetings}

Você pode ensinar vozes ao NexQ a partir de uma reunião que já tem, não só das reuniões gravadas depois de você ativar a chave. Ele precisa do modelo de voz neste PC e, a menos que as vozes da reunião já estejam guardadas, da gravação salva. Tudo roda neste PC.

**Reconhecer pessoas.** Clique em **Reconhecer pessoas** no topo da aba Falantes da reunião, ao lado da contagem de falantes (por exemplo **11 falantes, 4 com nome**, ou **Ainda não há falantes**). Você também pode escolhê-lo no menu **IA** da reunião (seção **Memória e pessoas**), ou clicar com o botão direito na reunião da lista e escolher **Reconhecer pessoas**. Com **Reconhecer pessoas que nomeei** desativado, ele fica desativado em todo lugar: a aba Falantes diz para ativar a chave em Configurações e tem um botão **Abrir Configurações**, e os menus dizem o mesmo. Com a chave ativada ele também fica desativado, e o texto ao passar o cursor diz por quê, enquanto a reunião ainda está sendo gravada ou outro trabalho de falantes está rodando nela e, quando ainda é preciso ler vozes, quando faltam o modelo de voz ou a gravação.

- O NexQ lê a voz de cada falante a partir da gravação. Se a reunião ainda não tem falantes, ele primeiro distingue as vozes e salva isso como uma nova transcrição chamada **Speakers found on this PC** em **Versões**, com as regras de [Falantes em uma reunião passada](#speakers-in-a-past-meeting). Uma reunião que já tem falantes, por exemplo da Deepgram, mantém a transcrição como está. Se as vozes da reunião já estão guardadas (ela foi gravada com a chave ativada), a gravação não é lida de novo. Falantes que você já nomeou também aparecem na revisão, com as pessoas cujo nome corresponde.
- Ele roda em segundo plano. No lugar do botão, uma barra de progresso mostra a etapa (**Separando as vozes**, **Lendo as vozes 4/11**, **Comparando**) e uma porcentagem, com **Cancelar** ao lado, e a lista de reuniões também mostra o trabalho. Se ele parar com um erro, a aba Falantes diz **O reconhecimento de pessoas parou** e por quê, com **Tentar de novo** e **Remover**.
- Quando termina, a revisão **Quem falou nesta reunião?** se abre se você estiver vendo essa reunião. Em qualquer outro lugar, uma mensagem diz **Reconhecer pessoas terminou em “Weekly sync”. Confira quem falou.** com **Revisar**, que abre a reunião e a revisão. Se não há nada para revisar, a mensagem diz **Nada para conferir em “Weekly sync”.** **Pular** fecha a revisão sem alterar nada, e **Revisar resultados**, ao lado de **Reconhecer pessoas**, a abre de novo.
- A revisão tem uma linha por falante, primeiro o que mais falou, e uma linha como **Reconhecidas: 3 · Vozes novas: 2 · Para conferir: 1**. Cada linha pode tocar uma amostra curta da voz e pergunta **Quem é?**: uma pessoa com quem o NexQ acha que a voz se parece, com uma porcentagem, **Nova pessoa** ou **Outra pessoa**. Quando duas pessoas soam parecidas, ele diz isso e você escolhe uma. Quando um nome já pertence a alguém, ele pergunta **A mesma pessoa** ou **Outra pessoa**. Uma voz com pouca fala limpa diz isso. A sua própria voz aparece como **Você**, e os falantes que você já confirmou ficam esperando em **Já confirmados (2)**.
- Dois falantes que soam como a mesma pessoa recebem **Juntar com Jack**: ao salvar, as linhas deles passam para esse falante e as vozes são combinadas. **Desfazer junção** reverte isso antes disso.
- Nada é nomeado, criado ou salvo até você clicar em **Salvar nomes**, e só as linhas marcadas são salvas. Uma linha salva vincula o falante à pessoa, renomeia o falante com o nome da pessoa e ensina à pessoa a voz desta reunião; **Nova pessoa** cria a pessoa.
- Depois de salvar, uma mensagem diz **Nomes salvos.** com **Desfazer**, que reverte as pessoas, os nomes e as vozes que a revisão acrescentou. Isso vale só para o último salvamento: é recusado depois de um salvamento mais recente, ou depois que a reunião mudou.

**Renomear um falante em uma reunião que você já tem.** Com a chave ativada, o novo nome é salvo na hora. Se o falante tem uma assinatura de voz nessa reunião, uma pergunta curta aparece sob o nome, sem janela:

- Um nome que ninguém tem: **Lembrar a voz de Jill?** com **Lembrar** e **Agora não**. **Lembrar** adiciona a Jill como uma pessoa com essa voz.
- O nome de uma pessoa que o NexQ conhece, e a voz concorda: **Atualizar a voz de Jill com esta reunião?** com **Atualizar** e **Agora não**. **Atualizar** adiciona a voz desta reunião à Jill. O NexQ guarda até 8 vozes por pessoa, e as 2 primeiras nunca são descartadas.
- Um nome que várias pessoas dividem ainda pergunta antes **É o mesmo Jack de Weekly sync?**.
- **Agora não** mantém o nome e não aprende nada.
- Se o falante ainda não tem assinatura de voz nesta reunião, a pergunta é **Encontrar esta voz**, que executa **Reconhecer pessoas** para esta reunião e, quando termina, abre a revisão.

Com a chave desativada, renomear é só renomear, e nada é perguntado nem guardado.

#### A sua própria voz {#your-own-voice}

O NexQ também aprende a sua própria voz, a partir do seu microfone em reuniões online. Depois que você falou por pelo menos 10 segundos de fala clara em uma reunião online, essa reunião acrescenta uma amostra da sua voz. Só o microfone é usado, e só enquanto ninguém do outro lado está falando, para que a voz da outra parte vazando para o seu microfone não seja confundida com a sua. As reuniões presenciais nunca acrescentam nada, porque um só microfone ali ouve todo mundo.

Em uma reunião presencial, um falante cuja voz combina com a sua é mostrado como **Você**, ao vivo e depois da reunião, com as mesmas regras das outras pessoas (uma correspondência próxima dá nome ao falante, uma razoável pergunta **Você?**). Na lista de falantes da reunião, a correspondência é salva como a pessoa **Você**; as linhas da transcrição mantêm os seus rótulos normais de falante.

Em **Pessoas**, **Você** aparece primeiro, com a sua própria barra de qualidade (ela cresce a cada reunião online em que você foi ouvido). Você não pode renomeá-lo, mesclá-lo nem esquecê-lo sozinho. **Esquecer todos** o remove também, e o NexQ o aprende de novo na sua próxima reunião online. O NexQ só o aprende e o usa enquanto **Reconhecer pessoas que nomeei** está ativado.

**Configurações > Falantes e pessoas**, sob o cartão Falantes, tem uma seção **Pessoas**. Ela lista todos que o NexQ lembra, com as reuniões deles, quando foram ouvidos pela última vez e o quanto a voz deles é conhecida. Você pode renomear uma pessoa, mesclar duas entradas que são a mesma pessoa, ver as reuniões dela, esquecer uma pessoa ou **Esquecer todos**. Desativar a chave mantém o que foi lembrado e pergunta se você quer esquecer isso também.

O que é guardado, e onde:

- Para cada pessoa: um nome, uma cor e até 8 assinaturas de voz (mais até 8 assinaturas de "esta não é a pessoa"). Para cada falante de uma reunião: uma assinatura de voz daquela reunião. Uma assinatura de voz é uma lista de números que descreve uma voz. Não é uma gravação e não pode ser reproduzida.
- Tudo é guardado no banco de dados do NexQ neste PC. Nunca é enviado à Deepgram, a um provedor de IA nem a mais ninguém. As exportações, a busca, o chat Perguntar à reunião, o chat do espaço de trabalho e o servidor MCP nunca incluem assinaturas de voz nem a lista de pessoas. Eles só veem os nomes de falantes escritos em uma reunião.
- O NexQ guarda cópias de segurança locais do arquivo do seu banco de dados (por exemplo antes de uma atualização, e cópias de recuperação). Elas ficam ao lado do banco de dados neste PC e também contêm essas assinaturas.
- Excluir uma reunião exclui as suas próprias assinaturas de voz. As assinaturas que uma pessoa aprendeu com ela continuam com essa pessoa até você esquecê-la.
- **Esquecer** remove a pessoa e todas as suas assinaturas. Os nomes já escritos nas reuniões ficam, mas deixam de estar vinculados a alguém e usam a cor normal.

## Gravação {#recording}

O NexQ pode gravar o áudio da reunião junto com a transcrição ao vivo.

### Ativando a gravação {#enabling-recording}

1. Abra Configurações > Áudio
2. Ative **Gravar em arquivo**
3. As gravações são salvas no diretório de dados do aplicativo (`%APPDATA%\com.nexq.app\`)

### Como as gravações são guardadas {#how-recordings-are-stored}

As gravações novas mantêm o seu microfone ("Você") e o outro lado ("Outros") em duas faixas separadas dentro de um só arquivo. No NexQ elas tocam como uma mistura só, então você ouve a chamada inteira. Manter os lados separados permite que o NexQ trabalhe em cada um deles separadamente depois. O custo é o tamanho: uma gravação nova é cerca de 50 por cento maior do que uma feita por uma versão anterior. Uma gravação em que só um lado foi ouvido continua com uma só faixa. As gravações feitas antes dessa mudança continuam funcionando e não são alteradas.

Para remover gravações antigas automaticamente, veja [Guardar gravações e transcrições](configuration.md#keeping-recordings-and-transcripts).

### Reprodução {#playback}

- Abra uma reunião passada pelo histórico de reuniões no lançador
- Use os controles de reprodução para tocar de novo o áudio com a transcrição sincronizada
- Vá a momentos específicos usando marcadores ou seções por assunto

## Problemas comuns de áudio {#common-audio-issues}

### Nenhum áudio do sistema detectado {#no-system-audio-detected}

**Problema**: O medidor de nível de "Outros" não mostra atividade, embora você ouça os participantes remotos.

**Solução**:

1. Confirme que você escolheu o **dispositivo de saída** certo no NexQ: ele deve ser o mesmo por onde o seu aplicativo de reunião toca o áudio
2. Confira a saída usada pelo seu aplicativo de reunião em **Configurações do Windows > Sistema > Som** ou em **Ajustes do Sistema do macOS > Som > Saída**
3. No macOS, confira as permissões de gravação do microfone e do áudio do sistema em **Ajustes do Sistema > Privacidade e Segurança**
4. Se a inicialização falhar, leia a notificação de erro; o NexQ não troca em silêncio por um microfone quando uma saída não está disponível

### Microfone baixo demais {#microphone-too-quiet}

**Problema**: O medidor de nível de "Você" quase não se mexe, ou a transcrição perde palavras.

**Solução**:

1. Abra **Configurações do Windows > Sistema > Som > Entrada**
2. Selecione o seu microfone e aumente o controle deslizante **Volume de entrada**
3. Se o controle já estiver no máximo, confira o controle físico de ganho do seu microfone (se ele tiver um)
4. Tente chegar mais perto do microfone
5. Troque por um headset USB ou um microfone externo para ter mais sensibilidade

### Eco ou microfonia {#echo-or-feedback}

**Problema**: As palavras do outro lado também aparecem em "Você", a sua própria voz aparece na transcrição de "Outros", ou você ouve eco.

**Solução**:

- **Mantenha o Cancelamento de eco ativado** (Configurações > Áudio, ativado por padrão). Com alto-falantes, o seu microfone também ouve o outro lado; o NexQ remove do microfone o que ele toca pela saída de "Outros" antes de transcrevê-lo. Funciona quando "Outros" é um dispositivo de saída.
- **Use fones de ouvido.** É a correção mais eficaz. Os alto-falantes devolvem a sua voz ao loopback do áudio do sistema.
- Escolha uma **entrada** para "Você" e uma **saída** para "Outros". Ambas podem ser da mesma interface de áudio; escolher a entrada dela duas vezes duplica o microfone de propósito.
- Ative o cancelamento de eco no seu aplicativo de reunião (Zoom, Teams etc.)

### Dispositivo de áudio errado escolhido {#wrong-audio-device-selected}

**Problema**: O NexQ está capturando o áudio do dispositivo errado.

**Solução**:

1. Abra Configurações > Áudio
2. Revise as escolhas de dispositivo de "Você" e de "Outros"
3. Use o botão **Testar** de cada dispositivo para ver qual deles responde ao áudio
4. Se você conectou ou desconectou dispositivos de áudio há pouco, a lista de dispositivos pode precisar atualizar: feche e reabra as Configurações

### O áudio falha durante reuniões longas {#audio-cuts-out-during-long-meetings}

**Problema**: A transcrição para ou a captura de áudio faz uma pausa durante sessões longas.

**Solução**:

- Confira se o seu sistema não está entrando em suspensão durante a reunião (Configurações do Windows > Sistema > Energia e suspensão)
- Para dispositivos de áudio USB, desative a suspensão seletiva de USB nas Opções de Energia
- A Web Speech API lida melhor com sessões longas: considere trocar para ela em reuniões prolongadas
- Se o problema continuar, encerre a reunião e inicie de novo para reinicializar a captura de áudio

## Ruído e qualidade do áudio {#noise-and-audio-quality}

![Painel de configurações das predefinições de ruído](../../website/public/screenshots/docs/settings-noise-presets.webp)

O NexQ pode se ajustar à sala em que você está. Em **Configurações > Predefinições de ruído**, a lista **Ambiente de ruído** define a sensibilidade do NexQ à fala e quanto ruído de fundo ele ignora. Escolha **Escritório silencioso**, **Sala de aula**, **Salão de conferências** ou **Café / Espaço aberto**, ou deixe em **Padrão** (sem filtragem de ruído) se estiver em dúvida. Isso afeta principalmente reuniões presenciais. Veja [Predefinições de ruído](configuration.md#noise-preset) para saber o que cada uma faz.

## Dicas {#tips}

- **Sempre teste antes de reuniões importantes.** Use os botões Testar em Configurações > Áudio para verificar os dois canais antes de começar.
- **Use fones de ouvido nas reuniões.** Isso evita o eco e dá uma transcrição mais limpa do canal "Outros".
- **Confira a escolha de dispositivos depois de conectar dispositivos novos.** O Windows pode mudar o dispositivo padrão, o que pode afetar a captura de áudio do NexQ.
- **Em reuniões virtuais**, o NexQ captura o áudio do sistema de qualquer aplicativo: Zoom, Teams, Google Meet, Discord ou até uma ligação de telefone tocada nos alto-falantes.
- **Silenciar um canal** pausa a transcrição de STT daquela fonte, mas não interrompe a captura de áudio nem a gravação. Use isso se quiser parar a transcrição por um tempo sem encerrar a reunião.

## Próximos passos {#next-steps}

- [Guia de provedores de IA](ai-providers.md): escolha o melhor provedor de STT para a sua configuração de áudio
- [Guia do copiloto de entrevistas](interview-copilot.md): otimize o áudio para entrevistas
- [Guia do assistente de aulas](lecture-assistant.md): configuração de áudio para gravar aulas
- [Solução de problemas](troubleshooting.md): mais soluções para problemas de áudio e outros
