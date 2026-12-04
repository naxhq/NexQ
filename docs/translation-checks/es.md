# Spanish (es) back-translation check

Method: 100 strings, every 54th entry of the sorted list of namespace:key paths (5,376 es strings in total, plural forms included). Each string was back-translated into English from the Spanish text alone, before the English source was looked at. The English column was filled in afterwards and compared.

Result: 100 of 100 kept (100%). Row 60 was first flagged because the back-translation was written from a truncated view of the Spanish; the full Spanish keeps the final clause, so it is kept.

| # | Key | English | Spanish | Back-translation | Kept |
|---|---|---|---|---|---|
| 1 | app:agentChip.apiBilled | This {{name}} login bills an API account, not your subscription. | Este inicio de sesión de {{name}} se factura a una cuenta de API, no a tu suscripción. | This {{name}} login is billed to an API account, not to your subscription. | yes |
| 2 | app:audioPlayer.download | Download recording | Descargar grabación | Download recording | yes |
| 3 | app:devLog.filterAll | all | todo | all | yes |
| 4 | app:storeRecovery.restored | The file with {{what}} was damaged. NexQ put back the last good copy. | El archivo con {{what}} estaba dañado. NexQ restauró la última copia buena. | The file with {{what}} was damaged. NexQ restored the last good copy. | yes |
| 5 | audio:language.autoWontWorkOne | Auto-detect won't work for {{sides}}. See its card below, or pick a language. | La detección automática no funcionará con {{sides}}. Consulta su tarjeta más abajo o elige un idioma. | Automatic detection will not work with {{sides}}. See its card below or choose a language. | yes |
| 6 | audio:listen.nowNoCall | Now: all sound, no call found | Ahora: todo el sonido, no se encontró ninguna llamada | Now: all sound, no call was found | yes |
| 7 | audio:provider.none | No providers ready: configure in STT Keys tab | No hay proveedores listos: configúralos en la pestaña Claves de STT | No providers ready: set them up in the STT Keys tab | yes |
| 8 | calendar:next.dayAt | {{day}} at {{time}} | {{day}} a las {{time}} | {{day}} at {{time}} | yes |
| 9 | calllog:panel.empty | No AI calls yet | Aún no hay llamadas de IA | No AI calls yet | yes |
| 10 | calllog:prompt.rag.query | Query: | Consulta: | Query: | yes |
| 11 | chat:approval.exactArguments | Exact arguments | Argumentos exactos | Exact arguments | yes |
| 12 | chat:depth.text.lean.withLimit | Quick and cheap. Looks at up to {{n}} tokens of your material. | Rápida y barata. Mira hasta {{n}} tokens de tu material. | Quick and cheap. Looks at up to {{n}} tokens of your material. | yes |
| 13 | chat:removed.htmlTags_many | {{count}} HTML tags | {{count}} etiquetas HTML | {{count}} HTML tags | yes |
| 14 | chat:switcher.renameName | Rename chat | Cambiar nombre del chat | Rename chat | yes |
| 15 | chatContext:help.showMore | Loads more meetings into the list. | Carga más reuniones en la lista. | Loads more meetings into the list. | yes |
| 16 | chatContext:toggle | Context | Contexto | Context | yes |
| 17 | connect:apps.removeFrom | Remove from {{app}} | Quitar de {{app}} | Remove from {{app}} | yes |
| 18 | context:context.resource.badge.new | New | Nuevo | New | yes |
| 19 | context:context.units.megabytes | {{value}} MB | {{value}} MB | {{value}} MB | yes |
| 20 | context:memory.section.add | Add to memory | Agregar a la memoria | Add to memory | yes |
| 21 | context:voiceprint.context.colLayer | Layer | Capa | Layer | yes |
| 22 | help:cliAgent.body | An AI app you installed that runs in a command window, such as Claude Code. NexQ asks it for answers using your own login. | Una aplicación de IA que instalaste y que se ejecuta en una ventana de comandos, como Claude Code. NexQ le pide respuestas usando tu propio inicio de sesión. | An AI app you installed that runs in a command window, like Claude Code. NexQ asks it for answers using your own login. | yes |
| 23 | help:vocabulary.body | Your list of names and jargon that speech recognition keeps getting wrong. NexQ sends it to every engine that can use it, and to the AI. | Tu lista de nombres y jerga que el reconocimiento de voz sigue fallando. NexQ la envía a todos los motores que pueden usarla y a la IA. | Your list of names and jargon that speech recognition keeps getting wrong. NexQ sends it to every engine that can use it and to the AI. | yes |
| 24 | launcher:details.summariesHint | Summaries are generated when meetings end | Los resúmenes se generan cuando terminan las reuniones | Summaries are generated when meetings end | yes |
| 25 | launcher:import.job.failed | It did not work. | No funcionó. | It didn't work. | yes |
| 26 | launcher:setup.changeSettings | Change settings | Cambiar configuración | Change settings | yes |
| 27 | liveBrief:age.hours | {{n}} h ago | hace {{n}} h | {{n}} h ago | yes |
| 28 | liveNotes:editor.cancel | Cancel | Cancelar | Cancel | yes |
| 29 | liveNotes:languages.ja | Japanese | japonés | Japanese | yes |
| 30 | liveNotes:run.paused | Paused | En pausa | Paused | yes |
| 31 | meeting:actions.confirmReplace_one | This will replace {{count}} existing action item. Continue? | Esto reemplazará {{count}} tarea existente. ¿Continuar? | This will replace {{count}} existing task. Continue? | yes |
| 32 | meeting:bookmarks.clickToEdit | Click to edit note | Haz clic para editar la nota | Click to edit the note | yes |
| 33 | meeting:header.stats.pace | Pace | Ritmo | Pace | yes |
| 34 | meeting:speakersTab.words_many | {{formatted}} words | {{formatted}} palabras | {{formatted}} words | yes |
| 35 | meetingTranscript:compare.neitherHasLines | Neither transcript has any lines. | Ninguna de las transcripciones tiene líneas. | Neither transcript has lines. | yes |
| 36 | meetingTranscript:retranscribe.legendAll | Transcribe with | Transcribir con | Transcribe with | yes |
| 37 | meetingTranscript:versions.metaEdited | {{when}} · {{size}} · {{count}} edited | {{when}} · {{size}} · {{count}} editadas | {{when}} · {{size}} · {{count}} edited | yes |
| 38 | models:details.filesOnly | Files only | Solo archivos | Files only | yes |
| 39 | models:opus.filter | Filter by source language | Filtrar por idioma de origen | Filter by source language | yes |
| 40 | models:toolbar.multilingual | Multilingual | Multilingüe | Multilingual | yes |
| 41 | overlay:contextScope.hint.all | Everything said so far | Todo lo dicho hasta ahora | Everything said so far | yes |
| 42 | overlay:dock.menu.layoutName | Layout name | Nombre del diseño | Layout name | yes |
| 43 | overlay:header.endMeeting | End meeting | Finalizar reunión | End meeting | yes |
| 44 | overlay:header.unmuteYou | Unmute mic (You) | Activar sonido del micrófono (Tú) | Unmute the microphone (You) | yes |
| 45 | overlay:questions.cardAssist | Question: {{text}}. Click to assist | Pregunta: {{text}}. Haz clic para recibir ayuda | Question: {{text}}. Click to get help | yes |
| 46 | overlay:speakerNaming.nameThis | Name this speaker | Poner nombre a este hablante | Give this speaker a name | yes |
| 47 | overlay:transcriptLine.selectLine | Select line by {{speaker}} at {{time}} | Seleccionar la línea de {{speaker}} a las {{time}} | Select the line from {{speaker}} at {{time}} | yes |
| 48 | settings-ai:actions.override.openTip | Show the settings that replace the global defaults for this action | Mostrar los ajustes que reemplazan los valores globales predeterminados para esta acción | Show the settings that replace the global defaults for this action | yes |
| 49 | settings-ai:context.title | Context Window | Ventana de contexto | Context window | yes |
| 50 | settings-ai:style.summary.detailed | Detailed responses. | Respuestas detalladas. | Detailed answers. | yes |
| 51 | settings-cli:fallback.loading | Loading models… | Cargando modelos… | Loading models… | yes |
| 52 | settings-cli:models.noLongerPick | No longer offered. Pick another model. | Ya no se ofrece. Elige otro modelo. | No longer offered. Choose another model. | yes |
| 53 | settings-context:advanced.batch.help | How many chunks go to Ollama per request while indexing. Bigger batches index faster but use more memory; search speed is not affected. | Cuántos fragmentos van a Ollama por solicitud al indexar. Los lotes más grandes indexan más rápido, pero usan más memoria; la velocidad de búsqueda no se ve afectada. | How many chunks go to Ollama per request when indexing. Larger batches index faster but use more memory; search speed is not affected. | yes |
| 54 | settings-context:connection.test.help | Checks that Ollama is running and answering. Embeddings are made by Ollama on this PC, so nothing is sent online. | Comprueba que Ollama se está ejecutando y responde. Los embeddings los genera Ollama en este PC, así que no se envía nada en línea. | Checks that Ollama is running and responding. Embeddings are produced by Ollama on this PC, so nothing is sent online. | yes |
| 55 | settings-context:presets.fastest.description | Keyword-only search, no embedding needed at query time | Búsqueda solo por palabras clave, sin embeddings en el momento de la consulta | Keyword-only search, no embeddings at query time | yes |
| 56 | settings-llm:custom.authType.help | How your server wants to be told who you are. Choose None for a local server that needs no key. | Cómo quiere tu servidor que le indiques quién eres. Elige Ninguna para un servidor local que no necesita clave. | How your server wants you to tell it who you are. Choose None for a local server that needs no key. | yes |
| 57 | settings-llm:openrouter.filteredBy | filtered: {{filters}} | filtrado: {{filters}} | filtered: {{filters}} | yes |
| 58 | settings-llm:providers.openrouter.description | Multi-provider gateway | Puerta de enlace multiproveedor | Multi-provider gateway | yes |
| 59 | settings-sources:form.add | Add server | Agregar servidor | Add server | yes |
| 60 | settings-sources:guide.tools.add.body | Open the server's README, copy its mcpServers JSON, choose Add server and paste it. You can also fill in a form, or import a server from Claude Code. NexQ checks it right away and shows its tools, so you can look before switching it on. | Abre el README del servidor, copia su JSON de mcpServers, elige Agregar servidor y pégalo. También puedes rellenar un formulario o importar un servidor desde Claude Code. NexQ lo comprueba al instante y muestra sus herramientas, para que puedas mirarlas antes de activarlo. | Open the server's README, copy its mcpServers JSON, choose Add server and paste it. You can also fill in a form or import a server from Claude Code. NexQ checks it instantly and shows its tools. | yes |
| 61 | settings-sources:server.ready_many | Ready with {{count}} tools | Listo con {{count}} herramientas | Ready with {{count}} tools | yes |
| 62 | settings-stt:apiKey.status.maiStored | API key configured and stored securely | Clave de API configurada y guardada de forma segura | API key set and stored securely | yes |
| 63 | settings-stt:deepgram.model.desc.whisper-tiny | Smallest, fastest Whisper | El Whisper más pequeño y rápido | The smallest and fastest Whisper | yes |
| 64 | settings-stt:dualPass.seconds | {{value}}s | {{value}} s | {{value}} s | yes |
| 65 | settings-stt:groq.word.help | Adds start and end times for every word. It gives the finest timing and returns the most data. | Agrega la hora de inicio y fin de cada palabra. Da la sincronización más fina y devuelve más datos. | Adds the start and end time of each word. Gives the finest timing and returns more data. | yes |
| 66 | settings-stt:provider.groups.device.label | On this computer | En este equipo | On this computer | yes |
| 67 | settings-translation:apiKey.clear | Clear | Borrar | Clear | yes |
| 68 | settings-translation:lang.en | English | inglés | English | yes |
| 69 | settings-translation:provider.microsoft.help | Sends transcript text to Microsoft Translator. Needs an API key and an Azure region; the free tier covers about 2 million characters a month. | Envía el texto de la transcripción a Microsoft Translator. Necesita una clave de API y una región de Azure; el nivel gratuito cubre unos 2 millones de caracteres al mes. | Sends the transcript text to Microsoft Translator. Needs an API key and an Azure region; the free tier covers about 2 million characters a month. | yes |
| 70 | settings:about.updates.checking | Checking for updates… | Buscando actualizaciones… | Checking for updates… | yes |
| 71 | settings:detection.enabled.description | When a call starts in one of these apps, a small prompt offers to start NexQ, named after the call. NexQ only checks which app is using your microphone; it never listens until you start. | Cuando empieza una llamada en una de estas aplicaciones, un pequeño aviso ofrece iniciar NexQ con el nombre de la llamada. NexQ solo comprueba qué aplicación usa tu micrófono; nunca escucha hasta que tú inicias. | When a call starts in one of these apps, a small notice offers to start NexQ with the call's name. NexQ only checks which app is using your microphone; it never listens until you start. | yes |
| 72 | settings:general.opacity.label | Overlay Transparency | Transparencia de la superposición | Overlay transparency | yes |
| 73 | settings:hotkeys.other.bookmarkHelp | Marks this moment of the meeting so you can find it later. | Marca este momento de la reunión para que puedas encontrarlo después. | Marks this moment of the meeting so you can find it later. | yes |
| 74 | settings:liveNotes.languages.ar | Arabic | árabe | Arabic | yes |
| 75 | settings:nav.tabs.about | About | Acerca de | About | yes |
| 76 | settings:network.user.label | User name (optional) | Nombre de usuario (opcional) | Username (optional) | yes |
| 77 | settings:scenarios.builtin.team_meeting.name | Team Meeting | Reunión de equipo | Team meeting | yes |
| 78 | settings:stealth.capture.label | Capture screen into Ask | Capturar la pantalla en Preguntar | Capture the screen in Ask | yes |
| 79 | stats:error.unreadable | The stats could not be read. | No se pudieron leer las estadísticas. | The statistics could not be read. | yes |
| 80 | stats:rail.heading | Workspaces | Espacios de trabajo | Workspaces | yes |
| 81 | stats:unit.hoursMinutes | {{hours}} h {{minutes}} min | {{hours}} h {{minutes}} min | {{hours}} h {{minutes}} min | yes |
| 82 | talkingPoints:editor.loadFailed | Talking points did not load | No se cargaron los puntos a tratar | The talking points were not loaded | yes |
| 83 | talkingPoints:list.reorder | Reorder {{title}}. Press the up or down arrow, or drag. | Reordenar {{title}}. Pulsa la flecha arriba o abajo, o arrastra. | Reorder {{title}}. Press the up or down arrow, or drag. | yes |
| 84 | talkingPoints:save.tryNow | Try now | Intentar ahora | Try now | yes |
| 85 | talkingPoints:textStyle.contrast.blurb | Full strength everywhere, marked by lines | Intensidad total en todas partes, marcada con líneas | Full intensity everywhere, marked with lines | yes |
| 86 | vocabulary:clear.bodyWorkspace | This empties this workspace's list. You can import a CSV again later. | Esto vacía la lista de este espacio de trabajo. Puedes volver a importar un CSV más tarde. | This empties this workspace's list. You can import a CSV again later. | yes |
| 87 | vocabulary:overflow.dismiss | Got it | Entendido | Understood | yes |
| 88 | vocabulary:scope.workspaceDescription | Used first in this workspace's meetings | Se usa primero en las reuniones de este espacio de trabajo | Used first in this workspace's meetings | yes |
| 89 | wizard:chrome.nextHelp | Save this step and go on. | Guarda este paso y continúa. | Saves this step and continues. | yes |
| 90 | wizard:llm.lmStudioRunning_other | LM Studio is running with {{count}} models. | LM Studio se está ejecutando con {{count}} modelos. | LM Studio is running with {{count}} models. | yes |
| 91 | wizard:stt.intro | Choose where your meeting audio is turned into text. Nothing is sent online unless you pick an online service below. | Elige dónde se convierte en texto el audio de tus reuniones. No se envía nada a internet salvo que elijas abajo un servicio en línea. | Choose where your meeting audio is turned into text. Nothing is sent to the internet unless you pick an online service below. | yes |
| 92 | wizard:stt.online.provider.web_speech.audio | Your microphone audio goes to an online speech service built into the browser engine. | El audio de tu micrófono va a un servicio de voz en línea integrado en el motor del navegador. | Your microphone audio goes to an online speech service built into the browser engine. | yes |
| 93 | workspace:allWorkspaces.countMeetings_other | {{count}} meetings | {{count}} reuniones | {{count}} meetings | yes |
| 94 | workspace:clone.title | Clone {{name}} | Clonar {{name}} | Clone {{name}} | yes |
| 95 | workspace:deleteAll.deleted_other | Deleted {{count}} meetings | Se eliminaron {{count}} reuniones | {{count}} meetings were deleted | yes |
| 96 | workspace:dialog.recapCount_other | {{count}} meetings have an AI recap. | {{count}} reuniones tienen una recapitulación de IA. | {{count}} meetings have an AI recap. | yes |
| 97 | workspace:header.startHint | {{mode}}, {{scenario}} | {{mode}}, {{scenario}} | {{mode}}, {{scenario}} | yes |
| 98 | workspace:library.infoLabel | About the library | Acerca de la biblioteca | About the library | yes |
| 99 | workspace:meetings.renameFailed | Couldn't rename meeting | No se pudo cambiar el nombre de la reunión | The meeting could not be renamed | yes |
| 100 | workspace:shell.rail.showArchived | Show archived ({{count}}) | Mostrar archivados ({{count}}) | Show archived ({{count}}) | yes |

## Delta (3.4.0)

Added 282 keys that English gained since the first pass (app, audio, chat, common, liveNotes, meetingTranscript, models, overlay, settings-translation, talkingPoints, vocabulary, wizard, workspace) and re-checked the 27 keys whose English was reworded (em dashes removed, "Settings > LLM" now "Settings > LLM Providers", "STT Keys tab" now "STT Providers tab"). Spanish now reads "Configuración > Proveedores de LLM" and "pestaña Proveedores de STT", the same as the nav labels in settings:tabs. Built-in scenario names and hotkey names are identical in app and settings.

Method: 20 of the new strings, spread over the namespaces. Each was back-translated into English from the Spanish text alone, then compared with the English source.

Result: 20 of 20 kept (100%).

| # | Key | English | Spanish | Back-translation | Kept |
|---|---|---|---|---|---|
| 1 | app:actionItems.found_other | Found {{count}} action items | Se encontraron {{count}} tareas | {{count}} tasks were found | yes |
| 2 | app:updater.endMeetingBody | Your meeting will be saved, then NexQ restarts on the new version. | Tu reunión se guardará y después NexQ se reiniciará con la nueva versión. | Your meeting will be saved and then NexQ will restart with the new version. | yes |
| 3 | app:selection.tooManyLines | You can pick up to {{max}} transcript lines at a time. Clear some to add more. | Puedes elegir hasta {{max}} líneas de la transcripción a la vez. Quita algunas para agregar más. | You can choose up to {{max}} transcript lines at once. Remove some to add more. | yes |
| 4 | app:usage.lastAnswerFirst | Last answer: {{total}} total, first words after {{first}} | Última respuesta: {{total}} en total, primeras palabras tras {{first}} | Last answer: {{total}} in total, first words after {{first}} | yes |
| 5 | app:capture.webSpeechStopped | Stopped transcribing {{side}}: Web Speech can't detect the language. {{advice}} | Se dejó de transcribir "{{side}}": Web Speech no puede detectar el idioma. {{advice}} | Transcribing "{{side}}" was stopped: Web Speech cannot detect the language. {{advice}} | yes |
| 6 | app:scope.wholeFirstAction | Whole meeting (first {{action}}) | Toda la reunión (primera acción: {{action}}) | Whole meeting (first action: {{action}}) | yes |
| 7 | app:pills.limit.knowledgeSearch | With this provider NexQ searches the folders and sends the best matching passages with your question. | Con este proveedor, NexQ busca en las carpetas y envía con tu pregunta los pasajes que mejor coinciden. | With this provider, NexQ searches the folders and sends the best-matching passages along with your question. | yes |
| 8 | app:postMeetingNotice.titles.live | AI titles now run during and after each meeting with {{provider}}. | Los títulos de IA ahora se generan durante y después de cada reunión con {{provider}}. | AI titles are now generated during and after each meeting with {{provider}}. | yes |
| 9 | app:agentFallback.limitUsing | {{agent}} usage limit reached: using {{provider}} | Se alcanzó el límite de uso de {{agent}}: se usa {{provider}} | The usage limit of {{agent}} was reached: {{provider}} is used | yes |
| 10 | audio:sttHint.parakeetV3 | Parakeet TDT 0.6B v3 transcribes 25 European languages only. Choose a multilingual Whisper model, Deepgram Nova-3, or Azure Speech for this language. | Parakeet TDT 0.6B v3 solo transcribe 25 idiomas europeos. Para este idioma, elige un modelo Whisper multilingüe, Deepgram Nova-3 o Azure Speech. | Parakeet TDT 0.6B v3 only transcribes 25 European languages. For this language, choose a multilingual Whisper model, Deepgram Nova-3 or Azure Speech. | yes |
| 11 | chat:store.settingNotSaved | A setting didn't save, so the question wasn't sent. Check it and ask again. | Un ajuste no se guardó, así que no se envió la pregunta. Revísalo y vuelve a preguntar. | A setting was not saved, so the question was not sent. Review it and ask again. | yes |
| 12 | common:retention.willDeleteTranscripts | {{transcripts}} ({{lines}}) will be deleted. The meetings stay with their summary, notes and action items. | Se eliminará: {{transcripts}} ({{lines}}). Las reuniones se conservan con su resumen, notas y tareas. | To be deleted: {{transcripts}} ({{lines}}). The meetings are kept with their summary, notes and tasks. | yes |
| 13 | common:hues.teal | Teal | Verde azulado | Bluish green | yes |
| 14 | liveNotes:store.offUnconfirmed | Could not confirm whether the notes are off. Check again before you rely on it. | No se pudo confirmar si las notas están desactivadas. Compruébalo de nuevo antes de fiarte de ello. | It could not be confirmed whether the notes are turned off. Check again before trusting it. | yes |
| 15 | meetingTranscript:compare.header_other | {{number}} words differ ({{percent}}) | Difieren {{number}} palabras ({{percent}}) | {{number}} words differ ({{percent}}) | yes |
| 16 | models:manager.toast.addedFilesOnly | Added "{{name}}" (Files only). It reads recordings; it cannot be used live. | Se agregó "{{name}}" (Solo archivos). Lee grabaciones; no se puede usar en vivo. | "{{name}}" was added (Files only). It reads recordings; it cannot be used live. | yes |
| 17 | overlay:dock.evenedOut | Panels evened out | Paneles igualados | Panels equalized | yes |
| 18 | talkingPoints:store.deletedElsewhere | This note was deleted in another window | Esta nota se eliminó en otra ventana | This note was deleted in another window | yes |
| 19 | wizard:ready.shortcutList.followUp | Follow-up mode | Modo Seguimiento | Follow-up mode | yes |
| 20 | images:needProvider | Images work with Claude (subscription) or OpenCode. Choose one in Settings > LLM Providers. | Las imágenes funcionan con Claude (suscripción) u OpenCode. Elige uno en Configuración > Proveedores de LLM. | Images work with Claude (subscription) or OpenCode. Choose one in Settings > LLM Providers. | yes |


## Full model review (3.4.0)

Date: 2026-12-04. This is a model review, not a native review: no native speaker was involved. Every key of the Spanish catalogs (6660 keys, 31 catalogs) was read against its English text by an Opus-class reviewer, in six slices of about 1,100 keys each, with the termbase (style, terms, Settings tab labels) next to it. The reviewers checked meaning, termbase and label use, register, plurals, placeholders, untranslated text, punctuation, and the length of tight labels. A reviewer could only change a string that was wrong, unnatural or against the termbase; shared wording and termbase disagreements were collected as doubts and decided centrally.

Result of the review slices: 6660 keys reviewed, 266 keys changed (4.0%). By category: meaning 24, term 36, plural 125, grammar 15, punctuation 2, length 8, wording 56.

Central consistency pass (a script over the whole language, then a hand check):
- No-break space between a number or placeholder and its unit: 128 strings.
- workspace.json aligned with the termbase: Fijar/Fijados/Desfijar became Anclar/Anclados/Desanclar, Clonar/Clonando became Duplicar/Duplicando (termbase `clone`).
- `meeting:summary.tryAgain` Intentar de nuevo became Reintentar (termbase `retry`, same as the 16 other buttons).

Automatic checks after the changes: `node scripts/i18n-check.mjs --strict-literals` reports 0 errors and 100% of the English keys; the Settings tab labels named in running text were checked against `settings:nav.tabs` for every language (no wrong label left; the remaining hits are the same words used as ordinary nouns).

### Ten before and after examples

| # | Key | Category | English | Before | After |
|---|-----|----------|---------|--------|-------|
| 1 | `audio:listen.help` | meaning | What Them hears. A change in a meeting applies at once, and transcription keeps running. | Lo que escucha la otra parte. Si lo cambias durante una reunión, se aplica al instante y la transcripción sigue funcionando. | Lo que NexQ oye de la otra parte. Si lo cambias durante una reunión, se aplica al instante y la transcripción sigue funcionando. |
| 2 | `backend:rag.embedRequestFailed` | term | Couldn't ask Ollama to embed the text: {{reason}} | No se pudo pedir a Ollama que incrustara el texto: {{reason}} | No se pudo pedir a Ollama que generara el embedding del texto: {{reason}} |
| 3 | `chat:removed.linkReferences_many` | plural | {{count}} link references | {{count}} referencias de enlace | {{count}} de referencias de enlace |
| 4 | `backend:model.importRejected` | grammar | This {{kind}} did not pass the check, so it was not added. {{reason}} | Este {{kind}} no pasó la comprobación, así que no se agregó. {{reason}} | Este modelo ({{kind}}) no pasó la comprobación, así que no se agregó. {{reason}} |
| 5 | `backend:stt.autoDetect.needsSeparateSetup` | wording | Auto-detect needs You and Them to be set up separately. Open Audio & Devices, choose a speech-to-text provider for each side, then start again. | La detección automática necesita que Tú y Otros estén configurados por separado. Abre Audio y dispositivos, elige un proveedor de reconocimiento de voz para cada lado ... | La detección automática necesita que "Tú" y "Otros" se configuren por separado. Abre Audio y dispositivos, elige un proveedor de reconocimiento de voz para cada lado y... |
| 6 | `backend:audio.micReplaced` | punctuation | Your microphone '{{device}}' isn't available, so NexQ is using the default microphone. | Tu micrófono '{{device}}' no está disponible, así que NexQ usa el micrófono predeterminado. | Tu micrófono "{{device}}" no está disponible, así que NexQ usa el micrófono predeterminado. |
| 7 | `app:scope.chip.default` | length | Action default | Predeterminado de la acción | Según la acción |
| 8 | `models:manager.idle.label` | meaning | Free models kept in memory after | Liberar modelos gratuitos de la memoria tras | Liberar de la memoria los modelos tras |
| 9 | `launcher:card.help.rename` | term | Changes the title of this meeting. Press Enter to save, or Escape to cancel. | Cambia el título de esta reunión. Pulsa Intro para guardar o Escape para cancelar. | Cambia el título de esta reunión. Pulsa Enter para guardar o Escape para cancelar. |
| 10 | `meetingTranscript:versions.words_many` | plural | {{n}} words | {{n}} palabras | {{n}} de palabras |

### What a native speaker should look at first

- Quotation marks are mixed across es catalogs: about 194 straight "..." vs 45 «...» (backend.json mostly «», audio.json levels.* uses «Tú»/«Otros» while callout.body and other files use "Tú"). Pick one style language-wide; side labels are mostly "Tú"/"Otros", so my new quotes use straight quotes.
- Almost every es _many plural in the catalogs lacks "de" (e.g. "{{count}} fragmentos", "Quedan {{count}} segundos"). I fixed the 10 in this chunk; the rest of the language needs the same fix ("{{count}} de fragmentos").
- Generic "settings" is rendered both as configuración and ajustes (backend:import.jobSettings "la configuración de este trabajo" vs backend:retranscribe.jobSettings "los ajustes de este trabajo" for the identical EN sentence; app:storeRecovery.titleReset "algunos ajustes"). Decide one word for individual settings language-wide...
- `backend:stt.autoDetect.refused / refusedBoth / notTranscribed / notTranscribedWhisper, audio:autoDetect.refusal / notTranscribed`: Sibling keys outside this chunk use {{side}} bare as subject or object ("{{side}} no se transcribirá", "para {{side}} y {{otherSide}}"), against the termbase label rule. I quoted it in the two keys of my chunk; the siblings should match (e.g. ""{{side}}" no se transcribirá").
- añadir appears about 14 times against about 181 for agregar (termbase Add = Agregar). Help text such as context:voiceprint.layerHelp.meetings (se añaden) and layerHelp.tools (no añade nada) still use añadir. Suggest replacing centrally with agregar/sumar.
- Termbase other_side is 'la otra parte', but 'el/del otro lado' remains in other catalogs (audio, help, stats, wizard). I fixed only my slice; align the rest centrally.
- `meeting:summary.tryAgain`: Button 'Try again' is 'Intentar de nuevo'; termbase retry = 'Reintentar'. settings.json auto-summary help quotes 'Intentar de nuevo', so change both together. Left unchanged.
- 'Prueba a + infinitive' (Spain usage) in app, chat, liveNotes (store.mayStillRun), workspace. Neutral alternative: 'Intenta desactivarlas de nuevo'. Left unchanged.
- `settings-sources:intro`: EN: intro, guide.notes.slow.body, guide.tools.slow.body and folder.switchHelp/server.switchHelp speak of the 'Notes pill', but the real pill label is 'Knowledge' (settings-sources:pills.knowledge, es Conocimiento). If EN is fixed to Knowledge, es should read 'el botón Conocimiento' in those strings.
- Plural _many forms without 'de' exist across the whole es catalog (e.g. meeting found_many 'Se encontraron {{count}} tareas', documents_many, segments_many). I fixed only my slice; a catalog-wide pass is needed for consistency.
- Quotation marks: es catalogs mix straight quotes (about 97 pairs) and «» (about 39). Termbase has no es rule. Pick one (« » is the RAE-preferred form; straight quotes are dominant now) and normalise centrally.
- Ellipsis is mixed: about 61 strings end in three dots '...' and 50 in '…' (e.g. stats:counting, wizard:stt.local.status.*, wizard:audio.scanning use '...'). Suggest normalising to '…' centrally.
- Running text 'el otro lado' still appears about 12 times outside my slice (audio, overlay, AI actions help) while termbase other_side 'la otra parte' is the majority (31). I fixed the 4 in this chunk; the rest should follow.
- es _many plural forms: only 16 of 144 _many values across es catalogs use '{{count}} de <noun>'. This chunk was fixed; the rest need the same pass centrally.
