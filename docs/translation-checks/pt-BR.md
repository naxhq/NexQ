# pt-BR back-translation check

Method: 100 strings sampled across all 31 namespaces (sorted key list, every Nth string of at least 12 characters with a space). The Portuguese text was back-translated into English without looking at the English source, then compared with it.

Score: 100 of 100 kept the meaning (100%). Target is 95% or more.

Notes on rows where the wording drifted but the meaning held:
- 88 `wizard:chrome.steps.stt`: "Speech to text" came back as "Speech recognition". Same feature, standard Brazilian term.
- 94 `workspace:dbProblem.noCopies`: "No copies" came back as "No copy" because "Nenhuma cópia" is number-neutral.
- 100 `workspace:skip.main`: "Skip to chat" came back as "Go to the chat". "Ir para" is the usual wording for skip links and matches the sibling strings "Ir para a Biblioteca" and "Links de salto".

| # | Key | English | pt-BR | Back-translation | Kept |
|---|---|---|---|---|---|
| 1 | app:agentChip.apiBilled | This {{name}} login bills an API account, not your subscription. | Este login do {{name}} cobra de uma conta de API, não da sua assinatura. | This {{name}} login charges an API account, not your subscription. | yes |
| 2 | app:audioPlayer.help.play | Play the recording. | Reproduz a gravação. | Plays the recording. | yes |
| 3 | app:models.capability.passages | Uses found passages | Usa trechos encontrados | Uses passages that were found | yes |
| 4 | app:updateDialog.released | Released {{date}} | Lançada em {{date}} | Released on {{date}} | yes |
| 5 | audio:listen.chipHelp | What Them hears right now. Pick another source for this meeting only; your saved choice in Settings stays. | O que "Outros" ouve agora. Escolha outra fonte só para esta reunião; sua escolha salva nas Configurações continua valendo. | What "Others" hears now. Choose another source just for this meeting; your choice saved in Settings stays in effect. | yes |
| 6 | audio:listen.switchFailed | Couldn't switch the audio: {{error}} | Não foi possível trocar o áudio: {{error}} | Couldn't switch the audio: {{error}} | yes |
| 7 | audio:record.on | Audio recording enabled | Gravação de áudio ativada | Audio recording on | yes |
| 8 | calendar:refresh.label | Check for new events | Verificar novos eventos | Check for new events | yes |
| 9 | calllog:prompt.budget.sessionPromptNote | (sent once when the session started) | (enviado uma vez quando a sessão começou) | (sent once when the session started) | yes |
| 10 | chat:approval.deniedIn | Denied automatically in {{seconds}} s | Negado automaticamente em {{seconds}} s | Automatically denied in {{seconds}} s | yes |
| 11 | chat:errors.title.auth | The provider didn't accept your sign-in | O provedor não aceitou o seu login | The provider did not accept your login | yes |
| 12 | chat:prose.sourceWhere | Source {{tag}}: {{where}} | Fonte {{tag}}: {{where}} | Source {{tag}}: {{where}} | yes |
| 13 | chat:switcher.deleteBody | "{{title}}" and its answers are deleted. This can't be undone. | "{{title}}" e as respostas dele serão excluídos. Isso não pode ser desfeito. | "{{title}}" and its answers will be deleted. This can't be undone. | yes |
| 14 | chatContext:heading.live | What this answer is seeing | O que esta resposta está vendo | What this answer is seeing | yes |
| 15 | chatContext:scope.noMatch | No meeting matches. | Nenhuma reunião corresponde. | No meeting matches. | yes |
| 16 | connect:apps.fileExists | The file as it is now is copied first. | O arquivo como está agora é copiado primeiro. | The file as it is now is copied first. | yes |
| 17 | context:context.instructions.placeholder | Add custom instructions for AI responses... | Adicione instruções personalizadas para as respostas da IA... | Add custom instructions for the AI's answers... | yes |
| 18 | context:context.upload.aboutAdding | About adding files | Sobre a adição de arquivos | About adding files | yes |
| 19 | context:memory.section.none | Nothing new to remember was found in that meeting. | Nada novo para lembrar foi encontrado nessa reunião. | Nothing new to remember was found in that meeting. | yes |
| 20 | context:voiceprint.context.searchedLabel | Searched when you ask | Pesquisado quando você pergunta | Searched when you ask | yes |
| 21 | help:liveVsFiles.term | Live and Files only | Ao vivo e Somente arquivos | Live and Files only | yes |
| 22 | images:ask.remove | Remove image {{n}} | Remover imagem {{n}} | Remove image {{n}} | yes |
| 23 | launcher:import.dialog.choose | Choose a recording | Escolher uma gravação | Choose a recording | yes |
| 24 | launcher:import.provider.looking | Looking for what can transcribe a recording | Procurando o que pode transcrever uma gravação | Looking for what can transcribe a recording | yes |
| 25 | launcher:stealth.visible | Visible in screen share — click to hide ({{shortcut}}) | Visível no compartilhamento de tela: clique para ocultar ({{shortcut}}) | Visible in screen sharing: click to hide ({{shortcut}}) | yes |
| 26 | liveBrief:sheet.facts | Facts about this topic | Fatos sobre este assunto | Facts about this subject | yes |
| 27 | liveNotes:ended.sentence.manual | The notes were on manual, so they were not updated by themselves. | As notas estavam no modo manual, então não foram atualizadas sozinhas. | The notes were in manual mode, so they were not updated by themselves. | yes |
| 28 | liveNotes:page.newLines_other | {{count}} new lines | {{count}} linhas novas | {{count}} new lines | yes |
| 29 | meeting:actions.deleteFailed | Failed to delete | Falha ao excluir | Failed to delete | yes |
| 30 | meeting:bookmarks.count_one | {{count}} bookmark | {{count}} marcador | {{count}} bookmark | yes |
| 31 | meeting:help.ask | Send your question about this meeting to your AI model. The answer is saved with the meeting. | Envia sua pergunta sobre esta reunião ao seu modelo de IA. A resposta é salva com a reunião. | Sends your question about this meeting to your AI model. The answer is saved with the meeting. | yes |
| 32 | meeting:summary.aiGenerated | AI Generated | Gerado por IA | Generated by AI | yes |
| 33 | meetingTranscript:editBar.restoreTitle | Restore every original line? | Restaurar todas as linhas originais? | Restore all original lines? | yes |
| 34 | meetingTranscript:retranscribe.separateLabel | Use another provider for my microphone | Usar outro provedor para o meu microfone | Use another provider for my microphone | yes |
| 35 | meetingTranscript:versions.originAgainWith | Transcribed again with {{who}} | Transcrita novamente com {{who}} | Transcribed again with {{who}} | yes |
| 36 | models:details.languagesUnknown | Languages: Unknown | Idiomas: desconhecidos | Languages: unknown | yes |
| 37 | models:opus.downloadFailedFor | Download failed for {{model}} | Falha no download de {{model}} | Download failed for {{model}} | yes |
| 38 | models:toolbar.group | Sort and filter models | Ordenar e filtrar modelos | Sort and filter models | yes |
| 39 | overlay:contextScope.hint.default | Each action's own transcript window | A janela de transcrição própria de cada ação | The transcript window of each action itself | yes |
| 40 | overlay:dock.menu.help.button | Opens the layout menu: pick a layout, save your own, and show or hide panels. | Abre o menu de layout: escolha um layout, salve o seu e mostre ou oculte painéis. | Opens the layout menu: choose a layout, save your own, and show or hide panels. | yes |
| 41 | overlay:header.help.bookmarks | Shows the lines you bookmarked. Press B to bookmark the latest line. | Mostra as linhas que você marcou. Pressione B para marcar a última linha. | Shows the lines you bookmarked. Press B to bookmark the last line. | yes |
| 42 | overlay:header.translateAllAria | Translate all past transcript segments | Traduzir todos os segmentos anteriores da transcrição | Translate all previous transcript segments | yes |
| 43 | overlay:pointsPanel.region | Talking points: {{title}} | Pontos de discussão: {{title}} | Talking points: {{title}} | yes |
| 44 | overlay:sideLanguage.name | {{label}} language | Idioma de {{label}} | Language of {{label}} | yes |
| 45 | overlay:statusBar.using | Using {{name}} | Usando {{name}} | Using {{name}} | yes |
| 46 | settings-ai:actions.descriptions.Assist | Auto-responds when a question is detected from other participants | Responde sozinha quando uma pergunta é detectada de outros participantes | Answers on its own when a question from other participants is detected | yes |
| 47 | settings-ai:actions.sources.customInstructions.label | Custom Instructions | Instruções personalizadas | Custom instructions | yes |
| 48 | settings-ai:style.format.options.numbered | Numbered List | Lista numerada | Numbered list | yes |
| 49 | settings-cli:apiBilled.hint.codex_cli | It still works, at API prices. To use your subscription, log in with your {{name}} account in a terminal and choose Sign in with ChatGPT. | Ainda funciona, a preços de API. Para usar sua assinatura, entre com a sua conta do {{name}} em um terminal e escolha Sign in with ChatGPT. | It still works, at API prices. To use your subscription, sign in with your {{name}} account in a terminal and choose Sign in with ChatGPT. | yes |
| 50 | settings-cli:models.deep.effort.description | How hard it thinks before answering | O quanto ele raciocina antes de responder | How much it reasons before answering | yes |
| 51 | settings-cli:outdated.noteNewer | NexQ needs a newer Claude Code. Update it, then check the connection. | O NexQ precisa de um Claude Code mais novo. Atualize-o e depois verifique a conexão. | NexQ needs a newer Claude Code. Update it and then check the connection. | yes |
| 52 | settings-context:advanced.reset.button | Reset to Defaults | Redefinir para os padrões | Reset to defaults | yes |
| 53 | settings-context:gemini.cleared | Gemini cache cleared | Cache do Gemini limpo | Gemini cache cleared | yes |
| 54 | settings-context:presets.note | Latency = query embedding + chunk search. Fastest uses keyword-only (no embedding). Accurate presets produce smaller chunks and retrieve more, which requires an index rebuild. | Latência = embedding da consulta + pesquisa de trechos. A mais rápida usa só palavras-chave (sem embedding). As predefinições precisas geram trechos menores e recuperam mais, o que exige recriar o índice. | Latency = query embedding + chunk search. The fastest uses only keywords (no embedding). Accurate presets produce smaller chunks and retrieve more, which requires rebuilding the index. | yes |
| 55 | settings-llm:custom.authType.bearer | Bearer Token | Token Bearer | Bearer token | yes |
| 56 | settings-llm:openrouter.filters.sort.newest | Newest first | Mais recentes primeiro | Newest first | yes |
| 57 | settings-llm:toast.switchFailed | Couldn't switch the AI provider: {{error}} | Não foi possível trocar o provedor de IA: {{error}} | Couldn't switch the AI provider: {{error}} | yes |
| 58 | settings-sources:form.args.help | What to pass to the command, one item per line, for example the script file. | O que passar ao comando, um item por linha, por exemplo o arquivo de script. | What to pass to the command, one item per line, for example the script file. | yes |
| 59 | settings-sources:guide.tools.add.title | How to add one | Como adicionar um | How to add one | yes |
| 60 | settings-sources:server.remove | Remove {{name}} | Remover {{name}} | Remove {{name}} | yes |
| 61 | settings-stt:apiKey.show | Show API key | Mostrar chave de API | Show API key | yes |
| 62 | settings-stt:deepgram.model.desc.nova | Previous generation | Geração anterior | Previous generation | yes |
| 63 | settings-stt:dualPass.fast.label | Fast pass interval | Intervalo do passo rápido | Fast pass interval | yes |
| 64 | settings-stt:groq.temperature.low | 0 (deterministic) | 0 (determinístico) | 0 (deterministic) | yes |
| 65 | settings-stt:provider.deepgram.help | Streams your audio to Deepgram and gets words back as people speak. The best live quality here, but it needs an API key and is billed per minute. | Envia seu áudio em streaming ao Deepgram e recebe as palavras conforme as pessoas falam. A melhor qualidade ao vivo daqui, mas precisa de uma chave de API e é cobrado por minuto. | Streams your audio to Deepgram and receives the words as people speak. The best live quality here, but it needs an API key and is charged per minute. | yes |
| 66 | settings-stt:setup.item | {{side}} ({{provider}}): {{issue}} | {{side}} ({{provider}}): {{issue}} | {{side}} ({{provider}}): {{issue}} | yes |
| 67 | settings-translation:connection.label | Test connection | Testar conexão | Test connection | yes |
| 68 | settings-translation:status.connectedLanguages | Connected, {{languages}} languages ({{ms}}ms) | Conectado, {{languages}} idiomas ({{ms}} ms) | Connected, {{languages}} languages ({{ms}} ms) | yes |
| 69 | settings:about.updates.installsOnQuit | Installs when you quit NexQ | Instala quando você sair do NexQ | Installs when you quit NexQ | yes |
| 70 | settings:detection.enabled.help | Watches which apps use your microphone and offers to start a meeting when a call app does. It never records or listens until you say start. | Observa quais aplicativos usam o seu microfone e oferece iniciar uma reunião quando um aplicativo de chamada o faz. Ele nunca grava nem escuta até você dizer iniciar. | Watches which apps use your microphone and offers to start a meeting when a call app does. It never records or listens until you say start. | yes |
| 71 | settings:general.startOnLogin.description | Launch NexQ automatically when you log in | Iniciar o NexQ automaticamente quando você entrar | Start NexQ automatically when you sign in | yes |
| 72 | settings:hotkeys.other.capture | Capture screen into Ask (change in General) | Capturar a tela para Perguntar (altere em Geral) | Capture the screen into Ask (change in General) | yes |
| 73 | settings:liveNotes.colors.description | Dates and numbers are set in heavier type either way. | Datas e números aparecem em negrito de qualquer forma. | Dates and numbers appear in bold either way. | yes |
| 74 | settings:nav.navLabel | Settings navigation | Navegação das configurações | Settings navigation | yes |
| 75 | settings:network.user.label | User name (optional) | Nome de usuário (opcional) | User name (optional) | yes |
| 76 | settings:scenarios.builtin.oral_exam.description | Mock oral exam: practice questions, feedback on your answers, knowledge gaps | Prova oral simulada: perguntas de prática, feedback sobre suas respostas e lacunas de conhecimento | Simulated oral exam: practice questions, feedback on your answers and knowledge gaps | yes |
| 77 | settings:shortcut.changeLabel | Change shortcut, currently {{keys}} | Alterar atalho, atualmente {{keys}} | Change shortcut, currently {{keys}} | yes |
| 78 | stats:count.meetings_one | {{formatted}} meeting | {{formatted}} reunião | {{formatted}} meeting | yes |
| 79 | stats:pace.help | Words per minute, worked out the same way for You and Them: a line lasts until the next one begins, within limits. A meeting counts for a side only when that side said at least 30 words in it. | Palavras por minuto, calculadas do mesmo jeito para "Você" e "Outros": uma linha dura até a próxima começar, dentro de limites. Uma reunião só conta para um lado quando esse lado disse pelo menos 30 palavras nela. | Words per minute, calculated the same way for "You" and "Others": a line lasts until the next one starts, within limits. A meeting only counts for a side when that side said at least 30 words in it. | yes |
| 80 | stats:talk.help | Words said by You (your microphone) and by Them (the other side, and every remote voice told apart). Meetings held in person have no You or Them, so they are left out. | Palavras ditas por "Você" (seu microfone) e por "Outros" (o outro lado e todas as vozes remotas distinguidas). As reuniões presenciais não têm "Você" nem "Outros", então ficam de fora. | Words said by "You" (your microphone) and by "Others" (the other side and all the distinguished remote voices). In-person meetings have no "You" or "Others", so they are left out. | yes |
| 81 | talkingPoints:delete.title | Delete "{{title}}"? | Excluir "{{title}}"? | Delete "{{title}}"? | yes |
| 82 | talkingPoints:import.willImport_one | {{count}} word will be imported. | {{count}} palavra será importada. | {{count}} word will be imported. | yes |
| 83 | talkingPoints:reader.startAuto | Start auto-scroll | Iniciar a rolagem automática | Start automatic scrolling | yes |
| 84 | talkingPoints:sort.short.manual | Manual order | Ordem manual | Manual order | yes |
| 85 | vocabulary:list.chooseFile | Choose a CSV file to import | Escolha um arquivo CSV para importar | Choose a CSV file to import | yes |
| 86 | vocabulary:preview.label | Import preview | Prévia da importação | Import preview | yes |
| 87 | vocabulary:terms_other | {{count}} terms | {{count}} termos | {{count}} terms | yes |
| 88 | wizard:chrome.steps.stt | Speech to text | Reconhecimento de fala | Speech recognition | yes |
| 89 | wizard:llm.lmStudioRunning_one | LM Studio is running with {{count}} model. | O LM Studio está em execução com {{count}} modelo. | LM Studio is running with {{count}} model. | yes |
| 90 | wizard:ready.startHelp | Start your first meeting now with the audio set above. | Inicia agora sua primeira reunião com o áudio definido acima. | Starts your first meeting now with the audio set above. | yes |
| 91 | wizard:stt.online.headingHelp | Online services can be a little faster or better with some accents, and you pay them or use their free allowance. The trade-off is that your audio leaves this PC. | Os serviços online podem ser um pouco mais rápidos ou melhores com alguns sotaques, e você os paga ou usa a cota gratuita deles. Em troca, seu áudio sai deste PC. | Online services can be a bit faster or better with some accents, and you pay for them or use their free quota. In exchange, your audio leaves this PC. | yes |
| 92 | workspace:actions.fail.default | Couldn't change the default: {{error}} | Não foi possível alterar o padrão: {{error}} | Couldn't change the default: {{error}} | yes |
| 93 | workspace:chip.filedIn | Filed in {{name}} | Arquivada em {{name}} | Filed in {{name}} | yes |
| 94 | workspace:dbProblem.noCopies | No copies were found. Your own file is untouched, and you can still open its folder. | Nenhuma cópia foi encontrada. Seu próprio arquivo não foi tocado, e você ainda pode abrir a pasta dele. | No copy was found. Your own file was not touched, and you can still open its folder. | yes |
| 95 | workspace:deleteWorkspace.moveTitle | Move to General | Mover para Geral | Move to General | yes |
| 96 | workspace:footer.build | Build the knowledge base | Criar a base de conhecimento | Create the knowledge base | yes |
| 97 | workspace:help.testSearch | Try a search against your knowledge base to see what the AI would find. | Experimente uma pesquisa na sua base de conhecimento para ver o que a IA encontraria. | Try a search in your knowledge base to see what the AI would find. | yes |
| 98 | workspace:library.removeFromLibrary | Remove from library | Remover da biblioteca | Remove from the library | yes |
| 99 | workspace:move.moved | Moved to {{name}} | Movida para {{name}} | Moved to {{name}} | yes |
| 100 | workspace:skip.main | Skip to chat | Ir para o chat | Go to the chat | yes |


## Delta (3.4.0 new and changed strings)

Method: 5,405 English keys are now at 100%. 271 keys were added (293 entries counting plural forms) and 27 changed keys were re-checked (17 values updated) against the reworded English (em dashes removed; "Settings > LLM" became "Settings > Provedores de LLM"; the STT tab is now named "Provedores de STT" like the real tab). 20 of the new strings were sampled evenly across the sorted key list and back-translated into English without looking at the English source, then compared.

Score: 20 of 20 kept the meaning (100%). Settings paths in running text now use the real nav labels (Geral, Provedores de LLM, Provedores de STT, Ações de IA). Built-in scenario names and hotkey names in app.json match settings.json word for word.

| # | Key | English | pt-BR | Back-translation | Kept |
|---|---|---|---|---|---|
| 1 | app:agentFallback.limitUsing | {{agent}} usage limit reached: using {{provider}} | Limite de uso do {{agent}} atingido: usando {{provider}} | Usage limit of {{agent}} reached: using {{provider}} | yes |
| 2 | app:capture.webSpeechNotStarted | {{side}} won't be transcribed: Web Speech can't detect the language. {{advice}} | "{{side}}" não será transcrito: o Web Speech não consegue detectar o idioma. {{advice}} | "{{side}}" will not be transcribed: Web Speech cannot detect the language. {{advice}} | yes |
| 3 | app:hotkeys.names.bookmark | Add bookmark | Adicionar marcador | Add bookmark | yes |
| 4 | app:liveBriefStore.mayStillRun | The brief may still be running. Try turning it off again. | O briefing pode ainda estar em execução. Tente desativá-lo de novo. | The brief may still be running. Try turning it off again. | yes |
| 5 | app:pills.limit.tools | Tools work with a Claude, Codex or Antigravity subscription. Switch provider in Settings to use them. | As ferramentas funcionam com uma assinatura do Claude, do Codex ou do Antigravity. Troque de provedor em Configurações para usá-las. | Tools work with a Claude, Codex or Antigravity subscription. Switch provider in Settings to use them. | yes |
| 6 | app:scope.chip.sinceLastSame | Since last same | Desde a última igual | Since the last same one | yes |
| 7 | app:postMeetingNotice.both.live | Auto-Summary and AI titles now run during and after each meeting with {{provider}}. | O Resumo automático e os títulos de IA agora são feitos durante e depois de cada reunião com {{provider}}. | Auto Summary and AI titles are now done during and after each meeting with {{provider}}. | yes |
| 8 | app:rag.ollamaUnreachable | Ollama is not reachable | Não foi possível acessar o Ollama | Could not reach Ollama | yes |
| 9 | app:scenarios.builtin.lecture.description | Key concepts, definitions, Q&A extraction | Conceitos-chave, definições e extração de perguntas e respostas | Key concepts, definitions and extraction of questions and answers | yes |
| 10 | app:scope.hint.minutes | last {{minutes}} min | últimos {{minutes}} min | last {{minutes}} min | yes |
| 11 | app:selection.tooMuchText | That is more text than one request can carry. Pick fewer lines. | Isso é mais texto do que um pedido consegue levar. Escolha menos linhas. | That is more text than one request can carry. Choose fewer lines. | yes |
| 12 | app:updater.endMeetingTitle | End meeting and update? | Encerrar a reunião e atualizar? | End the meeting and update? | yes |
| 13 | app:usage.duration.minutesSeconds | {{min}} min {{sec}} s | {{min}} min {{sec}} s | {{min}} min {{sec}} s | yes |
| 14 | app:usage.tokensOut | out {{tokens}} | saída {{tokens}} | output {{tokens}} | yes |
| 15 | audio:sttHint.parakeetCtcEnglish | Parakeet CTC 110M is English-only. Choose Parakeet TDT 0.6B v3 for multilingual transcription. | O Parakeet CTC 110M é somente em inglês. Escolha o Parakeet TDT 0.6B v3 para transcrição multilíngue. | Parakeet CTC 110M is English only. Choose Parakeet TDT 0.6B v3 for multilingual transcription. | yes |
| 16 | chat:store.settingNotSaved | A setting didn't save, so the question wasn't sent. Check it and ask again. | Uma configuração não foi salva, então a pergunta não foi enviada. Verifique e pergunte de novo. | A setting was not saved, so the question was not sent. Check and ask again. | yes |
| 17 | settings-translation:provider.opusMt.withCounts | {{models}} models · {{languages}} langs · Fully offline · Private | {{models}} modelos · {{languages}} idiomas · Totalmente offline · Privado | {{models}} models · {{languages}} languages · Fully offline · Private | yes |
| 18 | liveNotes:store.noMeeting | No meeting is running, so there is nothing to change. | Nenhuma reunião está em andamento, então não há nada para alterar. | No meeting is in progress, so there is nothing to change. | yes |
| 19 | models:manager.toast.addedFilesOnly | Added "{{name}}" (Files only). It reads recordings; it cannot be used live. | "{{name}}" adicionado (Somente arquivos). Ele lê gravações; não pode ser usado ao vivo. | "{{name}}" added (Files only). It reads recordings; it cannot be used live. | yes |
| 20 | vocabulary:engine.nemotronLocal | Nemotron on this PC | Nemotron neste PC | Nemotron on this PC | yes |


## Full model review (3.4.0)

Date: 2026-12-04. This is a model review, not a native review: no native speaker was involved. Every key of the Brazilian Portuguese catalogs (6660 keys, 31 catalogs) was read against its English text by an Opus-class reviewer, in six slices of about 1,100 keys each, with the termbase (style, terms, Settings tab labels) next to it. The reviewers checked meaning, termbase and label use, register, plurals, placeholders, untranslated text, punctuation, and the length of tight labels. A reviewer could only change a string that was wrong, unnatural or against the termbase; shared wording and termbase disagreements were collected as doubts and decided centrally.

Result of the review slices: 6660 keys reviewed, 275 keys changed (4.1%). By category: meaning 19, term 16, plural 125, grammar 26, register 7, punctuation 17, length 2, wording 63.

Central consistency pass (a script over the whole language, then a hand check):
- No-break space between a number or placeholder and its unit (the termbase keeps `50%` without a space): 106 strings.
- `row.restoreTarget_one` keeps `{{count}}` (checker rule).

Automatic checks after the changes: `node scripts/i18n-check.mjs --strict-literals` reports 0 errors and 100% of the English keys; the Settings tab labels named in running text were checked against `settings:nav.tabs` for every language (no wrong label left; the remaining hits are the same words used as ordinary nouns).

### Ten before and after examples

| # | Key | Category | English | Before | After |
|---|-----|----------|---------|--------|-------|
| 1 | `connect:apps.copyHelp` | meaning | Copies the JSON to paste into this app yourself. Nothing is written for you. | Copia o JSON para você colar neste aplicativo. Nada é gravado por você. | Copia o JSON para você colar neste aplicativo. Nada é gravado automaticamente. |
| 2 | `audio:autoDetect.thisProvider` | term | this speech-to-text provider | este provedor de fala para texto | este provedor de reconhecimento de fala |
| 3 | `chat:removed.linkReferences_many` | plural | {{count}} link references | {{count}} referências de link | {{count}} de referências de link |
| 4 | `chatContext:help.search` | grammar | Filters the list by meeting title. It only narrows the list, it does not change what is used. | Filtra a lista pelo título da reunião. Ela só reduz a lista e não muda o que é usado. | Filtra a lista pelo título da reunião. Isso só reduz a lista e não muda o que é usado. |
| 5 | `help:mcp.body` | wording | A standard way for AI apps to connect to tools and data. NexQ can share your meetings with an AI app that supports it. | Uma forma padrão de aplicativos de IA se conectarem a ferramentas e dados. O NexQ pode compartilhar suas reuniões com um aplicativo de IA que a ofereça. | Uma forma padrão de aplicativos de IA se conectarem a ferramentas e dados. O NexQ pode compartilhar suas reuniões com um aplicativo de IA compatível. |
| 6 | `audio:party.sourceLabel` | punctuation | {{side}} source | Fonte de {{side}} | Fonte de "{{side}}" |
| 7 | `settings-ai:actions.new.openTip` | register | Create your own action with its own prompt | Crie sua própria ação com o próprio prompt | Criar sua própria ação, com um prompt próprio |
| 8 | `settings-context:gemini.create.button` | length | Create Cache from Context Docs | Criar cache a partir dos documentos de contexto | Criar cache dos documentos de contexto |
| 9 | `models:manager.idle.help` | meaning | A model stays loaded after a meeting so the next one starts fast. Longer uses more memory; Never keeps it until you quit. | Um modelo continua carregado depois de uma reunião para a próxima começar rápido. Mais tempo usa mais memória; Nunca o mantém até você sair. | Um modelo continua carregado depois de uma reunião para a próxima começar rápido. Mais tempo usa mais memória; com Nunca, ele fica carregado até você sair. |
| 10 | `overlay:sideLanguage.speaks` | term | {{label}} speaks | {{label}} fala | Idioma falado por "{{label}}" |

### What a native speaker should look at first

- "Request" is translated three ways in backend: pedido (ai.*, chat.*), requisição (mcpCheck.*, import.*), solicitação (network.test*). Pick one across the language; suggest solicitação (Microsoft) or requisição for network/API errors.
- "Try again" / "again" alternates between "novamente" and "de novo" (e.g. app.transcriptLinesUnsaved "Clique em Encerrar novamente" vs meeting.drainFailed "Pressione Encerrar de novo"). Also "Clique em" vs "Pressione" for the same End button. Decide one style centrally.
- CLI is masculine ("o CLI de {{agent}}", "O Claude CLI"). Brazilian usage and Microsoft docs usually say "a CLI" (interface). Native check; change centrally if agreed.
- "File a meeting in a workspace" is translated with Arquivar/arquivada across catalogs (backend:workspace.meetingNeedsHome, backend:workspace.meetingNotFiledHere, context:memory.suggestFromMeeting.fileFirst, launcher fileIn, workspace chip.filedIn/fileIn/filed_*, settings detection description). The same verb is the action Arq...
- `calllog:filter.followUp`: Termbase action_followup "Acompanhamento" (and recap "Recapitulação") are 3-4x the English chips F/U and Recap (calllog filter/mode, common:actionNames). "Acompanhamento" also reads as monitoring, not follow-up questions. Native reviewer could consider "Follow-up" (common loan in pt-BR) or "Seguimento", and "Resumo rápido"/"R...
- `common:retention.run.transcripts`: "Excluído: {{transcripts}}" and "Movido para a {{trash}}: {{recordings}}" use masculine singular before feminine plural nouns (transcrições, gravações). Label-colon style keeps it readable, but "Excluídas:"/"Movidas" or a neutral "Exclusão concluída:" may read better. Same for retention.run.meetings.
- Quotation marks are mixed in pt-BR: straight "..." in most strings (e.g. launcher:setup.archivedNote, meetingTranscript:versions.deleteBody) but curly “...” in meeting:container.privateAsk.export.body and meeting:header.aiPrivateFailed. Pick one style for the whole language (Brazilian UI usually uses “ ”) and apply it centrally.
- Running-text retry is split between 'Tente de novo' (backend 13, app 4, liveNotes store.unreadable/stopFailed...) and 'Tente novamente'. Termbase retry = 'Tentar novamente'; suggest 'Tente novamente' everywhere in one central pass.
- Most other pt-BR plural _many keys across the catalogs also lack 'de' ({{count}} linhas...). I fixed the 25 in this chunk; the rest should be fixed the same way centrally.
- 'Devolve/Devolver ... ao padrão/ao texto' is the shared pt-BR rendering of 'puts back/reset' (settings-ai actions.prompt.help and resetTip, settings-context advanced.reset.description and help, settings hotkeys.reset.help and the scenario reset helps, chatContext, liveNotes, meetingTranscript). Native UI usually says 'Restaur...
- `settings-sources:intro`: EN: intro, guide.notes.slow.body and folder.switchHelp say 'Notes pill', but the meeting pill is titled 'Knowledge' (app.json pills.knowledge.title, settings-sources pills.knowledge). pt-BR copies EN as 'botão Notas'. Once EN is fixed, pt-BR should say 'botão Conhecimento'.
- 'pill' is rendered as 'botão' in settings-sources (botão Notas, botão Ferramentas). No other pt-BR word for pill exists in the catalogs. Acceptable, but owner may prefer 'seletor' or keep 'botão' everywhere.
- Shared clash: 'File (a meeting into a workspace)' is translated Arquivar everywhere (workspace.json fileIn, unfiled.*, launcher fileIn, backend, settings detection.startAs.description 'são arquivadas'), but Archive (a workspace) is also Arquivar/Arquivado (workspace.json:345, showArchived). Users cannot tell filing from archi...
- `meeting:summary.tryAgain`: Summary tab button is 'Tentar de novo' while termbase retry and every other catalog use 'Tentar novamente'. settings:general.autoSummary.help quotes 'Tentar de novo' to match the button, so I left it. Suggest changing the button to 'Tentar novamente' and the help text with it.
