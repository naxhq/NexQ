---
sourceHash: 0c5ad3c106be
sidebarLabel: Atalhos de teclado
description: Todos os atalhos de teclado do NexQ: globais, da reunião, da sobreposição, dos espaços de trabalho e dos painéis, e como alterar cada tecla.
---

# Atalhos de teclado {#keyboard-shortcuts}

O NexQ tem três tipos de atalho de teclado: **atalhos globais**, que funcionam mesmo quando o aplicativo não está em foco, **atalhos da reunião**, que funcionam durante uma reunião ativa quando a janela do NexQ está em foco, e **teclas da sobreposição** avulsas, para os painéis da sobreposição da reunião. Todos podem ser alterados em Configurações > Atalhos (o Esc, que fecha os painéis abertos, é a única exceção). As teclas das tabelas abaixo são as padrão.

## Configuração dos atalhos {#hotkey-configuration}

![Painel de configurações de atalhos](../../website/public/screenshots/docs/settings-hotkeys.webp)

Configurações > Atalhos é uma lista única de todos os atalhos, agrupados pelo que fazem: Reuniões, Janelas e visualização, IA e Perguntar, Privacidade e Painéis da sobreposição. Cada linha tem a ação, uma descrição curta, um rótulo de onde a tecla funciona (Qualquer app, Sobreposição, Janela da reunião ou No NexQ) e a própria tecla. A caixa de busca no alto encontra uma ação pelo nome ou pela tecla, como `ctrl+m`.

- **Alterar uma tecla**: clique nela e pressione a nova. `Esc` cancela, e `Tab` sai sem alterar nada. A mudança vale na hora e é salva.
- **Não definido**: se duas ações foram salvas na mesma tecla (uma versão antiga permitia isso), a segunda mantém a sua tecla padrão quando ela está livre e, caso contrário, mostra **Não definido**. Mais nada muda. Clique na linha para dar uma tecla a ela.
- **Redefinir**: uma linha que não está na tecla padrão tem um pequeno botão de redefinir. **Redefinir tudo** no cabeçalho devolve todas as teclas (as chaves abaixo continuam como estão).
- **Onde uma tecla funciona**: uma tecla para **Qualquer app** precisa de Ctrl, Alt ou Cmd/Win pressionada junto com outra tecla, por exemplo `Ctrl+Shift+H`. Uma tecla para **No NexQ** é uma só tecla, com ou sem modificadores; as teclas dos espaços de trabalho e a tecla do Log de desenvolvimento são teclas No NexQ que precisam de Ctrl, Alt ou Cmd, para não atrapalhar a digitação. Uma tecla da **Sobreposição** é uma única letra ou número, pressionada sozinha.
- **Uma verificação de conflito**: uma tecla só pode pertencer a uma ação. Se você escolher uma que já está em uso, o NexQ diz qual ação a tem e mantém a tecla antiga. As teclas que o NexQ reserva para si (`Escape`, Ctrl+C e as outras teclas de edição, e `Ctrl+Shift+D`, que liga o modo de demonstração, uma tecla de desenvolvedor que não aparece na lista) não podem ser usadas.
- **Outro aplicativo tem a tecla**: se o sistema recusar uma tecla para Qualquer app porque outro programa já a tem, o NexQ avisa e você pode escolher outra. Se isso acontecer depois, quando o NexQ iniciar, um aviso nomeia a ação que está desativada.
- **Chaves**: cada tecla de Qualquer app tem uma chave. Desative-a para devolver a tecla a outros aplicativos enquanto o NexQ roda; a ação continua funcionando pelos menus e botões.

As linhas de ocultar no compartilhamento de tela, de Ajuda de qualquer aplicativo e de captura em Configurações > Geral mostram a sua tecla e um link **Alterar em Atalhos**: ele abre esta página naquela linha e a destaca por um instante.

## Atalhos globais {#global-shortcuts}

Estes atalhos são registrados em todo o sistema e funcionam qualquer que seja o aplicativo em foco.

| Atalho | Ação | Descrição |
|----------|--------|-------------|
| `Ctrl+M` | Iniciar / encerrar reunião | Inicia uma nova reunião se nenhuma estiver ativa; encerra a reunião atual se uma estiver em andamento |
| `Ctrl+B` | Alternar entre sobreposição e painel | Alterna entre a janela do lançador (painel) e a da sobreposição (reunião). Sem reunião em andamento, traz o painel de volta. Em um editor de texto do NexQ, como o editor de pontos de discussão, deixa a seleção em negrito |
| `Ctrl+,` | Abrir / fechar as Configurações | Liga e desliga o painel de configurações |
| `Ctrl+Shift+H` | Ocultar no compartilhamento de tela | Liga ou desliga Ocultar no compartilhamento de tela |
| `Ctrl+Shift+Space` | Ajuda de qualquer aplicativo | Durante uma reunião, gera a ajuda de IA sem passar para o NexQ. Interrompe uma resposta automática que esteja em andamento |
| `Ctrl+Shift+S` | Capturar a tela para Perguntar | Durante uma reunião com o Claude (assinatura) ou o OpenCode, congela as suas telas para você arrastar uma área (`Enter` pega a tela inteira em que o mouse está, `Esc` ou um clique com o botão direito cancela), depois anexa uma imagem dessa área à caixa Perguntar, abre-a e coloca o cursor ali; pressione Enter para enviar. Só no Windows por enquanto. As janelas do próprio NexQ ficam fora da imagem. Não é usada com outros provedores, nem com um modelo do OpenCode que não vê imagens, então a tecla continua livre para os seus outros aplicativos (use **Ler o texto da tela** nesses casos) |

**No Linux com Wayland**, **Iniciar / encerrar reunião** e **Alternar entre sobreposição e painel** (`Ctrl+M` e `Ctrl+B`, a menos que você as tenha alterado) passam pelo serviço de atalhos globais do seu desktop (GNOME 48 ou posterior, KDE Plasma 6), então funcionam em qualquer aplicativo. Na primeira vez que o NexQ inicia, o desktop pede que você as confirme (você pode escolher outras teclas ali) e lembra da sua escolha. O desktop passa a ser o dono das teclas: Configurações > Atalhos mostra a tecla que ele informa e leva você às configurações do sistema para alterá-la (GNOME: Configurações > Aplicativos > NexQ; KDE Plasma: Configurações do Sistema > Teclado > Atalhos). Desativar uma em Configurações > Atalhos devolve a tecla a outros aplicativos; ativá-la de novo mostra de novo a janela do desktop. Os outros atalhos globais (Configurações, Ocultar no compartilhamento de tela, Ajuda de qualquer aplicativo) ainda passam pelo X11 por enquanto: no KDE Plasma e no X11 funcionam em qualquer aplicativo, mas no GNOME com Wayland só enquanto um aplicativo X11 (que roda pelo XWayland) está em foco. Os atalhos da reunião abaixo funcionam normalmente dentro das janelas do NexQ.

## Atalhos da reunião {#meeting-shortcuts}

Estes atalhos funcionam quando há uma reunião ativa e a janela do NexQ (lançador ou sobreposição) está em foco. Eles não disparam ao digitar em campos de entrada, áreas de texto ou listas.

| Atalho | Ação | Modo de IA |
|----------|--------|---------|
| `Space` | Gerar a ajuda de IA | Ajudar: analisa a conversa e dá uma ajuda contextual. Interrompe uma resposta automática que esteja em andamento |
| `1` | Dizer | Sugere o que você deveria dizer em seguida com base na conversa |
| `2` | Encurtar | Condensa a discussão recente em um resumo breve |
| `3` | Acompanhamento | Gera perguntas de acompanhamento ou pontos de discussão |
| `4` | Recapitulação | Faz uma recapitulação da conversa até agora |
| `5` | Perguntar | Abre o campo de pergunta livre para consultas personalizadas à IA |

Estas teclas da sobreposição precisam de uma reunião em andamento. Elas só funcionam como teclas avulsas (sem Ctrl, Alt, Meta ou Shift pressionadas), e cada uma pode ser trocada por outra letra ou número em Configurações > Atalhos. `Escape` é fixa e é a única que também funciona enquanto você digita em um campo.

| Atalho | Ação |
|----------|--------|
| `B` | Adicionar um marcador no ponto atual da reunião |
| `S` | Abrir ou fechar o painel de estatísticas de falantes |
| `K` | Abrir ou fechar o painel de marcadores |
| `M` | Silenciar ou reativar o seu microfone ("Você") |
| `N` | Atualizar as notas ao vivo agora (quando as notas ao vivo estão ativadas e não estão se atualizando) |
| `Escape` | Limpar as linhas da transcrição que você escolheu; sem nenhuma escolhida, guardar os painéis que você abriu na hora (estatísticas de falantes, marcadores, Log de chamadas de IA, log de desenvolvimento) |

`Ctrl+Shift+L` mostra ou oculta o painel do Log de desenvolvimento. Como as teclas dos espaços de trabalho abaixo, ele pode ser alterado em Configurações > Atalhos.

Com linhas da transcrição escolhidas (passe o mouse sobre uma linha e clique no círculo dela, ou clique nela com `Ctrl`; `Shift`+clique para um intervalo), as teclas Ajudar, Dizer e Acompanhamento perguntam sobre essas linhas em vez de sobre a conversa inteira, e `5` abre a caixa de pergunta da barra de seleção. Veja [Pergunte sobre linhas que você escolher](interview-copilot.md#ask-about-lines-you-pick).

> Na caixa Perguntar, `Ctrl+V` anexa uma captura de tela copiada (assinatura do Claude, ou OpenCode com um modelo que lê imagens). `Ctrl+Shift+S` captura a tela para você; veja [Perguntando sobre algo na tela](claude-subscription.md#asking-about-something-on-screen). As capturas de tela podem incluir o vídeo ou os documentos de outras pessoas e vão, com a sua pergunta, para a empresa por trás do modelo que você escolheu (a Anthropic para o Claude, ou o provedor do seu modelo do OpenCode); o NexQ não as guarda.

No Windows, **Ler o texto da tela** em Perguntar congela as suas telas como a tecla de captura de tela: arraste a área que você quer (uma área menor deixa de fora o texto que não interessa), ou pressione `Enter` para a tela inteira em que o mouse está, ou `Esc` para cancelar. O NexQ reconhece o texto localmente, na resolução total da tela e só daquela área. As janelas do próprio NexQ ficam fora do que ele lê. Funciona com qualquer modelo, já que só o texto é enviado. O resultado aparece no rascunho editável (até 2000 caracteres; o NexQ avisa se o texto foi cortado para caber). Revise-o antes de pressionar Enter, pois ele pode incluir texto das janelas ou dos documentos de outras pessoas. Enviar o rascunho compartilha o texto dele com o modelo escolhido. A área capturada é descartada depois do reconhecimento. Já as capturas de tela precisam de um modelo que leia imagens; com qualquer outro modelo, use Ler o texto da tela.

> **Nota:** As teclas numéricas (`1` a `5`) funcionam tanto no teclado principal quanto no teclado numérico. Elas só disparam quando nenhuma tecla modificadora (Ctrl, Alt, Meta, Shift) está pressionada, e o mesmo vale para as outras teclas de ação.

## Espaços de trabalho {#workspaces}

Estes funcionam no lançador (`Cmd` substitui `Ctrl` no macOS). As teclas abaixo são as padrão; cada uma pode ser alterada em Configurações > Atalhos.

| Atalho | Ação |
|----------|--------|
| `Ctrl+Shift+O` | Alternar espaço de trabalho: digite parte de um nome, `Up` e `Down` para mover, `Enter` para abrir |
| `Ctrl+Shift+N` | Criar um novo espaço de trabalho |
| `Ctrl+Shift+Y` | Mostrar ou ocultar a Biblioteca, quando a janela é estreita demais para mostrá-la ao lado do chat |

No [chat do espaço de trabalho](workspace-chat.md), `Enter` envia a pergunta e `Shift+Enter` acrescenta uma linha.

### Movendo-se pelo painel {#moving-around-the-dashboard}

Cada lista é uma única parada do Tab, então você não precisa passar por todas as reuniões ou arquivos para sair dela. O Tab cai na linha que você usou por último.

| Atalho | Ação |
|----------|--------|
| `Up` e `Down` | Linha anterior ou seguinte na lista de espaços de trabalho, na lista de reuniões ou na Biblioteca |
| `Home` e `End` | Primeira ou última linha |
| `Enter` | Abrir a linha |
| `Right`, tecla `Menu` ou `Shift+F10` | Ir para as ações da própria linha (estrela, renomear, mover, excluir, menu); `Right` de novo vai para a seguinte |
| `Left` ou `Escape` | Voltar à linha |
| `F6` e `Shift+F6` | Área seguinte ou anterior: espaços de trabalho e reuniões, chat, Biblioteca, barra de status |
| `Tab` a partir do alto da página | Links de salto: para os espaços de trabalho e reuniões, para o chat, para a Biblioteca |

## Painéis da janela da reunião {#meeting-window-panels}

Com a aba de um painel em foco (veja [Layout da janela da reunião](meeting-layout.md)):

| Atalho | Ação |
|----------|--------|
| `Left` e `Right` | Aba anterior ou seguinte |
| `Home` e `End` | Primeira ou última aba |
| `Alt+Shift+Left` e `Alt+Shift+Right` | Mover a aba uma posição na sua fileira |
| Tecla `Menu`, `Shift+F10` ou `Alt+Down` | Abrir o menu Mover do painel |
| `Escape` | Cancelar um arrasto em andamento |

Com um separador entre painéis em foco:

| Atalho | Ação |
|----------|--------|
| Teclas de seta | Redimensionar em 16 pixels |
| `Shift` e teclas de seta | Redimensionar em 64 pixels |
| `Home` e `End` | Menor e maior tamanho |
| `Enter` | Igualar os dois painéis |

## Painel de pontos de discussão {#talking-points-panel}

Com a nota em foco no painel Pontos de discussão ([Pontos de discussão](talking-points.md)):

| Atalho | Ação |
|----------|--------|
| `Space` | Iniciar ou pausar a rolagem automática (aqui ele não inicia uma resposta de IA) |
| `Enter` | Marcar a linha atual, ou ir para o ponto sugerido |
| `Backspace` | Voltar ao lugar onde você estava depois de um grande salto |
| `+` e `-` | Texto maior ou menor |
| Seta, `Page Up`, `Page Down`, `Home`, `End` | Rolar por conta própria |

No editor: `Ctrl+B`, `Ctrl+I` e `Ctrl+U` para negrito, itálico e sublinhado, `Ctrl+Alt+1` a `3` para títulos, `Ctrl+Shift+8` e `Ctrl+Shift+7` para listas com marcadores e numeradas.

## Bandeja do sistema {#system-tray}

O NexQ vive na bandeja do sistema do Windows. Formas de interagir:

| Ação | Resultado |
|--------|--------|
| Clicar no ícone da bandeja | Traz o NexQ de volta: a sobreposição da reunião durante uma reunião, caso contrário o painel |
| Clicar com o botão do meio no ícone da bandeja | Liga ou desliga o silêncio do microfone |
| Clicar com o botão direito no ícone da bandeja | Abre o menu de contexto: Abrir painel (e Mostrar sobreposição durante uma reunião) primeiro, depois iniciar/parar a reunião, cópia rápida, configurações e sair |

Com **Ocultar no compartilhamento de tela** ativado, o NexQ não tem botão na barra de tarefas, então o ícone da bandeja e `Ctrl+B` são o caminho de volta a ele. No macOS, clicar no ícone da barra de menus abre o menu.

## Dicas {#tips}

- **Sobreposição durante as reuniões**: use `Ctrl+B` para trazer a sobreposição sempre visível enquanto o seu aplicativo de reunião (Zoom, Teams etc.) está em primeiro plano. A sobreposição é transparente e fica acima das outras janelas.
- **Ajuda de IA rápida**: durante uma reunião, pressione `Ctrl+Shift+Space` em qualquer aplicativo (o seu aplicativo de reunião inclusive) para ter uma resposta de IA instantânea sem passar para o NexQ, o que importa quando você está compartilhando a tela. `Space` faz o mesmo enquanto a janela do NexQ está em foco.
- **Silencie as fontes de forma independente**: você pode silenciar o STT de "Você" (microfone) ou de "Outros" (áudio do sistema) de forma independente pelos controles da sobreposição. Isso pausa a transcrição daquela fonte sem interromper a captura de áudio nem a gravação.
