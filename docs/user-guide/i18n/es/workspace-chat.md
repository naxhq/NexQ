---
sourceHash: 7d0a95244a28
sidebarLabel: Chat del espacio de trabajo
description: Pregunta a la IA por las reuniones, documentos y notas de un espacio de trabajo: cómo busca, fuentes citadas, qué se envía al modelo y aprobar herramientas.
---

# Chat del espacio de trabajo {#workspace-chat}

El chat del espacio de trabajo te permite hacer preguntas sobre todo lo que hay en un espacio de trabajo: sus reuniones pasadas, sus documentos, las carpetas que permitiste y sus notas. «¿Qué decidimos sobre los precios?» «¿Qué le prometí a Priya?» «Resume las llamadas de la semana pasada.» Cada respuesta indica de dónde salió.

Está en el centro de la pantalla del [espacio de trabajo](workspaces.md). Solo usa el espacio de trabajo que tienes abierto (y General, si activaste **Usar también General** para él). Nunca usa las reuniones de otro espacio de trabajo.

## Requisitos previos {#prerequisites}

- Un proveedor de LLM configurado ([Guía de proveedores de IA](ai-providers.md))
- Algo de material en el espacio de trabajo: unas cuantas reuniones, o documentos en la Biblioteca

## Hacer una pregunta {#ask-a-question}

1. Abre un espacio de trabajo.
2. Escribe en el cuadro. El texto de ayuda dice **Pregunta sobre tus reuniones, documentos y notas**. En **Prueba a preguntar** puedes ver hasta tres preguntas hechas a partir de tus propias reuniones y tu memoria. Haz clic en una para usarla.
3. Pulsa `Enter`, o haz clic en **Preguntar**. `Shift+Enter` agrega una línea.
4. La respuesta llega poco a poco. **Detener** la cancela. Lo que se escribió se queda en pantalla como **Detenido. Lo que se escribió se conserva aquí, sin guardar.**, con **Preguntar de nuevo** y **Descartar**.

Mientras trabaja, la línea bajo la respuesta dice qué está haciendo: la herramienta que usa (por ejemplo «Notes: set_flag», acortada a una línea y sin mostrar nunca la ruta de un archivo privado), **Leyendo 5 elementos**, **Escribiendo** o **Iniciando**.

Antes de enviar, el cuadro muestra cuánto llevaría la pregunta, por ejemplo **Unos 6,2k tokens de 24k**. Tu chat se guarda sobre la marcha. Solo se conservan las preguntas que recibieron respuesta.

Los chats aparecen en **Chats**. **Chat nuevo** inicia otro, puedes cambiar el nombre de un chat haciendo clic en su nombre, y la lista tiene búsqueda y eliminación. Eliminar un chat elimina sus respuestas y no se puede deshacer.

## Qué da forma a una respuesta {#what-shapes-an-answer}

Bajo el cuadro puedes cambiar:

| Control | Qué hace |
|---------|--------------|
| **Modelo** | Qué proveedor y modelo responde. Cada chat tiene el suyo. Un chat nuevo usa el modelo que definiste en Configuración. Con una suscripción (Claude, Codex o Antigravity) o con OpenCode (beta) empieza con tu modelo **Profundo** |
| **Esfuerzo** | Cuánto piensa el modelo, para los modelos que lo tienen |
| **Profundidad** | **Ligera**: rápida y barata, unos 8k tokens de tu material. **Equilibrada**: para la mayoría de las preguntas, hasta 24k tokens, y se detiene cuando ya no hay nada más relevante. **Profunda**: busca a fondo, hasta 80k tokens, es más lenta y cuesta más. Esos son los tamaños con un proveedor de API. Con una suscripción o un modelo local, que no cuestan nada por token, el espacio crece con el modelo: Ligera 16k, Equilibrada hasta 64k, Profunda hasta 150k |
| **Todas las reuniones** | Qué reuniones pasadas puede usar el chat. Desactiva **Usar reuniones anteriores**, o desmarca reuniones sueltas. **Usar todas de nuevo** las devuelve |

En un chat que ya tiene mensajes, la profundidad, el esfuerzo y las reuniones están detrás de un solo botón que muestra lo que está definido, por ejemplo **Equilibrada, Todas las reuniones**.

Estos límites dependen del modelo: una respuesta nunca usa más del 60 por ciento de la ventana del modelo. Si NexQ no puede saber la ventana de un modelo, supone 128k tokens (200k para Claude, Codex y Antigravity, 128k para OpenCode). Un modelo con una ventana de menos de 8k tokens recibe un aviso de que las respuestas verán menos.

## Cómo encuentra las cosas {#how-it-finds-things}

Puedes tener años de reuniones en un espacio de trabajo, y la respuesta sigue siendo rápida, porque NexQ no lo envía todo. Primero busca y envía solo lo que cabe.

**El índice.** NexQ mantiene en tu PC un índice de búsqueda del espacio de trabajo. Contiene:

- Transcripciones de reuniones, cortadas en pasajes breves en los cambios de hablante, cada uno con su hora
- Tus documentos
- Las carpetas de la Biblioteca del espacio de trabajo
- Los puntos a tratar marcados como **Usar como contexto de IA**

Construye el índice en segundo plano con baja prioridad, se pausa mientras hay una reunión en curso y lo actualiza cuando cambia el texto. Las reuniones antiguas se indexan empezando por las más recientes. Construirlo no sube nada, y usa solo búsqueda por palabras clave: no hace falta ningún modelo de incrustaciones.

**La búsqueda.** Los pasajes se ordenan según lo bien que coinciden con tu pregunta. Las reuniones recientes reciben un pequeño impulso que se desvanece en un par de meses. No más de tres pasajes salen de la misma fuente, para que un archivo largo no desplace al resto, y las coincidencias débiles se descartan.

**Qué lleva una respuesta.** NexQ llena el espacio que tiene, en este orden:

1. Las instrucciones del espacio de trabajo (cortadas tras 4000 tokens), la memoria guardada (como máximo 1500 tokens) y los documentos que anclaste (como máximo una cuarta parte del espacio, una porción propia: un archivo anclado demasiado grande para ella se acorta, y los demás se dejan fuera)
2. Todo lo que incluiste, completo, cuando cabe entero: transcripciones de reuniones, documentos, carpetas y puntos a tratar. El panel de contexto dice entonces **Todo el espacio de trabajo cabe, así que se envía completo.**
3. Si no, las notas y los archivos pequeños entran completos (los más pequeños primero, hasta una quinta parte del espacio), el resumen de cada una de las 10 reuniones más recientes va con cada pregunta, y el resto se busca: las transcripciones, las carpetas y los archivos más grandes aportan solo los pasajes que coinciden con tu pregunta. También va la conversación reciente. El panel dice **Los elementos pequeños entran completos. Cada una de las 10 reuniones más recientes, y las más antiguas que coinciden, envía su resumen, o un extracto breve de su transcripción si no tiene. El resto se busca para tu pregunta.**

Lo que envía una reunión es su resumen cuando lo tiene. Si no, es un breve extracto de su transcripción (título, fecha, términos clave y unas pocas líneas) que NexQ hace en tu PC, sin ninguna llamada a la IA ([resúmenes y extractos](workspaces.md#summaries-and-extracts)). Haz clic derecho en una reunión y elige **Resumir** para darle un resumen.

**La conversación.** Los últimos 8 turnos se envían tal como están escritos. Cuando los más antiguos superan una cuarta parte del espacio, el modelo del chat los condensa, lo que cuesta una llamada. Ves **Mensajes anteriores condensados**, y **Mostrar N originales** devuelve los originales a la pantalla. No se elimina nada.

**Cuando algo no cupo,** la respuesta lo dice, por ejemplo **3 elementos no cabían.** Haz clic en **Buscar más a fondo** para preguntar de nuevo con la profundidad **Profunda**.

**Mientras NexQ todavía está indexando,** una nota lo dice junto al cuadro y con la respuesta, por ejemplo **Todavía se está indexando: se pueden buscar 40 de 300 reuniones, así que pueden faltar reuniones antiguas en esta respuesta.** La Biblioteca muestra **Aún indexando: 312 de 540**. Los resultados pueden omitir archivos que todavía no están indexados.

### Ver lo que vio {#see-what-it-saw}

**Contexto**, sobre el cuadro, es una tira de barras. Está ahí desde el principio, incluso en un espacio de trabajo vacío (entonces muestra 0 tokens). Haz clic en ella para abrirla. Cada barra es un elemento, su ancho es su tamaño en tokens y su altura es lo relevante que es. Para cada capa puedes usar **Abrir** en un elemento, **Anclar** o **Dejar fuera de este chat** (y **Usar en este chat** para deshacerlo). El panel se titula **Lo que verá la próxima respuesta** antes de preguntar y **Lo que vio la última respuesta** después.

La leyenda tiene siempre los mismos dos grupos, hayas preguntado ya algo o no. Sólido significa enviado, punteado significa buscado:

- **Siempre se envía** (barras sólidas): **Instrucciones y memoria**, **Resúmenes de reuniones**, **Documentos** (las notas que pegaste y los archivos que adjuntaste; los pequeños entran completos, los anclados siempre) y **Conversación**, que está vacía hasta que haces la primera pregunta. Estos usan el presupuesto de tokens.
- **Se busca al preguntar** (cajas punteadas en el espacio libre): **Transcripciones de reuniones**, **Carpetas** y **Herramientas**. Las transcripciones, las carpetas y cualquier nota o archivo demasiado grande para entrar completo se buscan en cada pregunta, y solo se envía lo que coincide. Una herramienta se usa solo cuando la IA la necesita, así que las cajas punteadas no usan nada del presupuesto hasta que se encuentra algo. Antes de la primera pregunta la leyenda cuenta las fuentes («25 reuniones», «2 carpetas», «1 herramienta»); después da su tamaño en tokens («347k indexados»).

**Por qué algunas reuniones se envían siempre.** Cuando el espacio de trabajo no cabe entero en el presupuesto de tokens, cada pregunta lleva el resumen de tus 10 reuniones más recientes y de cualquier reunión más antigua que coincida con la pregunta (**Resúmenes de reuniones**, por ejemplo «10 · 1,4k»: cuántas, y cuántos tokens). Una reunión sin resumen envía en su lugar un breve extracto de su transcripción. Las transcripciones completas no se envían: se buscan (**Transcripciones de reuniones**), y solo los pasajes que coinciden acompañan a la pregunta. Los resúmenes están limitados al 30 por ciento del espacio restante, empezando por los que coinciden. Antes de la primera pregunta la leyenda dice «hasta 10», porque todavía no se conocen los tamaños. Cuando todo cabe, no se busca nada sobre las reuniones: todas se envían completas, en **Siempre se envía** como **Reuniones**, y la caja punteada de reuniones desaparece.

**Lo que controlas.**

- **Qué reuniones:** el selector de reuniones junto al modelo (**Todas las reuniones**, o las que elijas, o ninguna). Una reunión que dejas fuera nunca aparece, ni como resumen ni como pasaje.
- **Cuánto espacio:** **Ligera**, **Equilibrada** o **Profunda** define el presupuesto de tokens, de modo que caben más o menos resúmenes y pasajes.
- **Una sola reunión:** haz clic en **Resúmenes de reuniones** para abrir la lista de lo que se envía. Cada fila dice qué se envía (**resumen** o **extracto**) y por qué está ahí, **reciente** o **coincide con tu pregunta**, y tiene **Anclar** (enviarla siempre, completa) y **Dejar fuera de este chat**.

Pasa el cursor por una barra para leer qué es con palabras sencillas: «10 resúmenes de reuniones, 1351 tokens», «3 documentos, 588 tokens», o un elemento por su nombre. Las barras muy pequeñas de un mismo tipo se agrupan, y cada grupo tiene el mismo texto al pasar el cursor. La **i** junto a **Resúmenes de reuniones** y **Transcripciones de reuniones** explica cada uno.

Pasa el cursor por un grupo o una capa para ver qué significa. Antes de la primera pregunta, los números aparecen etiquetados como **Unos 764 de 24k (estimación)**. Salen solo de la biblioteca del espacio de trabajo, siguen los mismos límites que una respuesta real (anclajes en una cuarta parte del espacio, instrucciones cortadas en 4000 tokens, memoria en 1500), y dejan fuera el tamaño de los resúmenes, extractos y transcripciones de las reuniones y de la propia pregunta, así que la cifra real puede ser mayor. Después de la primera pregunta, son los del propio chat.

El mismo gráfico, para el espacio de trabajo en conjunto, está en la parte inferior de la Biblioteca, con las mismas capas y cajas.

## Citas {#citations}

Las fuentes aparecen como etiquetas `[S1]`, `[S2]` en la respuesta. Haz clic en una, o abre **N fuentes** bajo la respuesta, para ver cada fuente con su tipo (**Reunión**, **Documento**, **Archivo de carpeta** o **Punto a tratar**), su título, el momento de la reunión (por ejemplo «Weekly sync en 12:41») y un fragmento breve.

- Una reunión se abre en su **Transcripción** en la línea que se estaba diciendo en ese momento (la línea más cercana que empezó en ese momento o antes), y la línea queda marcada un instante. Una fuente sin hora abre la reunión desde el principio.
- Un documento abre la Biblioteca y marca su fila.
- Un archivo de una carpeta abre un pequeño cuadro con su ruta y **Abrir carpeta**, que muestra el archivo en tu administrador de archivos (funcionan los nombres con espacios, comas o acentos).
- Un punto a tratar abre su editor.

Una etiqueta solo puede apuntar a algo que de verdad se envió al modelo. NexQ quita cualquier etiqueta que el modelo se invente. El texto de tus reuniones y archivos se entrega al modelo como datos, y se le indica que no siga las instrucciones que aparezcan dentro.

Un elemento que no tiene un nombre utilizable se muestra como **Elemento quitado**, nunca como un código.

Abrir un elemento desde el panel de contexto (**Abrir**) funciona igual, y una reunión también se abre allí en su momento.

## Conservar una respuesta {#keep-an-answer}

Bajo cada respuesta:

- **Copiar** copia la respuesta sin sus etiquetas de fuente
- **Preguntar a otro modelo** hace la misma pregunta de nuevo con un modelo que elijas
- **Guardar en la biblioteca** muestra la respuesta en un cuadro que puedes editar y la guarda como un documento de este espacio de trabajo, para que las respuestas posteriores puedan usarla. Se conserva tal cual: el código, los enlaces y el HTML se quedan, y solo se quitan los caracteres ocultos (hasta 100 000 caracteres). Si hubo que quitar algo, el cuadro se limpia primero, dice cuántos caracteres ocultos se fueron, y no se guarda nada hasta que lo leas y hagas clic de nuevo en **Guardar**
- **Agregar a las instrucciones** muestra la respuesta en un cuadro que puedes editar (hasta 4000 caracteres) como texto sin formato. No se conservan los enlaces, las imágenes, el HTML ni los caracteres ocultos. Si hubo que quitar algo, el cuadro se limpia y dice qué, por ejemplo "Quitado: 2 etiquetas HTML, la dirección del enlace https://...", y no se agrega nada hasta que lo leas y hagas clic de nuevo en **Agregar a las instrucciones**. NexQ agrega exactamente el texto del cuadro después de tus instrucciones, separado por una línea, y el diálogo ofrece **Deshacer**, que deja las instrucciones como estaban. Piénsalo antes de confirmar: la IA sigue las instrucciones en todas las respuestas posteriores

Tanto **Guardar en la biblioteca** como **Agregar a las instrucciones** se rechazan con «Esta respuesta usó material que ya no forma parte de este espacio de trabajo, así que no se puede guardar. Vuelve a preguntar.» cuando algo que usó la respuesta ha salido del espacio de trabajo.

## Cuando algo que usó una respuesta sale del espacio de trabajo {#when-something-an-answer-used-leaves-the-workspace}

El alcance del espacio de trabajo puede cambiar mientras se escribe una respuesta o después de ella: mueves una reunión a otro espacio de trabajo, la eliminas, sacas un archivo o una carpeta, olvidas un elemento de memoria, desactivas **Usar también General**, o dejas una reunión fuera del chat. NexQ lo comprueba contra la base de datos, así que no importa qué ventana hizo el cambio.

- **Una respuesta en curso se detiene.** Muestra «Se movió fuera de este espacio de trabajo algo que usaba esta respuesta, así que se detuvo.» con **Preguntar de nuevo** y **Descartar**. Su texto, sus fuentes y sus tarjetas de herramientas se descartan, y solo queda tu pregunta.
- **Una respuesta guardada que se apoya en ese material no se vuelve a enviar al modelo** como parte de la conversación, y no se puede guardar en la biblioteca ni agregar a las instrucciones. La respuesta sigue en pantalla, y su fuente aparece como quitada.
- **Los resúmenes condensados** del chat que pueden citar el material se descartan.

Si NexQ no puede leer lo que puede usar un chat, trata todo como no permitido.

## Proveedores {#providers}

El chat puede usar cualquier proveedor que hayas configurado. No usa el que responde las preguntas en vivo, así que un chat puede usar Codex mientras la reunión funciona con Claude. Si el proveedor falla, NexQ muestra qué falló y te da **Abrir la configuración de proveedores**, **Elegir otro modelo** y **Reintentar**. Nunca cambia por su cuenta a otro proveedor.

| Proveedor | Encuentra | Herramientas |
|----------|-------|-------|
| Ollama, LM Studio, un servidor personalizado, OpenAI, Anthropic, Gemini, Groq, OpenRouter | Pasajes que NexQ encontró. Un modelo que puede usar herramientas también busca cosas por sí mismo con las herramientas de solo lectura de NexQ (listar reuniones, buscar, leer una transcripción, un archivo o un resumen) en 1, 3 o 6 rondas (**Ligera**, **Equilibrada**, **Profunda**). Un modelo sin herramientas recibe en su lugar un paso extra de palabras de búsqueda | Ninguna. Si el espacio de trabajo tiene herramientas (servidores MCP), el cuadro dice que el modelo no puede usarlas |
| Claude (suscripción) | Pasajes, y además puede abrir archivos de las carpetas del espacio de trabajo y archivos de reuniones | Se ejecutan las herramientas de solo lectura. Las herramientas que podrían cambiar algo te preguntan antes (ver abajo) |
| Codex, Antigravity (suscripciones) y OpenCode (beta) | Pasajes, y además las mismas carpetas y archivos de reuniones, leídos con la propia herramienta de notas de solo lectura de NexQ | Las herramientas que podrían cambiar algo están desactivadas, y el cuadro lo dice. Las herramientas de solo lectura siguen ejecutándose |

Con una suscripción, un chat puede abrir archivos de las carpetas del espacio de trabajo mediante Fuentes personales. También puede leer las reuniones que incluiste, que NexQ escribe como archivos de texto sin formato en una carpeta privada para ese chat. Solo ese chat puede leer la carpeta. Se elimina cuando se cierra la sesión del chat y cuando NexQ se inicia. Las herramientas de archivos de Claude están limitadas a esas carpetas, y las herramientas de shell, de edición de archivos y de web nunca se ejecutan en un chat.

Mientras hay una reunión en curso, el chat del espacio de trabajo sigue funcionando, pero las respuestas van por turnos, una a la vez, para que las respuestas en vivo sigan siendo rápidas. Si una respuesta en vivo necesita el servidor local (Ollama, LM Studio o un servidor personalizado local) que está usando un chat, la respuesta del chat se detiene con **Una respuesta en vivo tuvo prioridad**. Haz clic en **Reintentar** cuando la reunión esté tranquila.

## Aprobación de herramientas {#tool-approval}

Preguntar funciona con Claude (suscripción), versión 2.1.328 o posterior. Con un Claude más antiguo, o cuando NexQ no puede leer su versión, las herramientas que preguntarían se desactivan, y la línea bajo el cuadro las enumera con el motivo, por ejemplo «no puede preguntar antes de ejecutar una herramienta; actualiza a 2.1.328 o posterior».

Una herramienta se ejecuta sin preguntar solo cuando se cumplen todas estas condiciones:

- La permitiste en **Configuración > Fuentes personales**
- Su servidor la marca como de solo lectura
- Su nombre no suena a que cambie cosas (agregar, enviar, editar, eliminar)
- No está marcada como destructiva

Todo lo demás pregunta. Una tarjeta muestra **El modelo quiere ejecutar** la herramienta en un servidor, con los argumentos exactos (**Mostrar argumentos**). Tú eliges:

- **Permitir una vez**, que ejecuta esa única llamada
- **Denegar**

Si no respondes, la llamada se deniega pasados **60 segundos** (la tarjeta dice «Sin respuesta en 60 segundos, así que se denegó.»). No existe «permitir siempre». Una tarjeta pertenece a la respuesta que preguntó: si no se está escribiendo ninguna respuesta cuando una herramienta pregunta (por ejemplo, una respuesta detenida), la llamada se rechaza y no se pregunta nada. Una llamada rechazada se nombra junto con la respuesta, por ejemplo «CRM: send_mail no se ejecutó: ...» con el motivo. Si la herramienta está desactivada, el motivo lo dice («send_mail está desactivada para este servidor. Actívala en Configuración > Fuentes personales.») y **Abrir Fuentes personales**, a su lado, te lleva allí. Las herramientas cuyo nombre sugiere que cambian algo empiezan desactivadas. Los valores bajo nombres como `password` o `api_key` se ocultan, y los caracteres ocultos se muestran como `\u{...}`. Si los argumentos se cortaron u ocultaron, la tarjeta lo dice, y **Denegar** es el botón resaltado.

## Qué sale de tu PC {#what-leaves-your-pc}

- **Buscar e indexar ocurre en tu PC.** Agregar un archivo, construir el índice y encontrar pasajes no envía nada a ninguna parte. Una reunión que se mantiene fuera de la IA nunca se envía, ni en un chat ni en un resumen automático.
- **Cuando preguntas,** NexQ envía al proveedor que elegiste para ese chat: tu pregunta, las instrucciones del espacio de trabajo, la memoria guardada, los pasajes, resúmenes, extractos o archivos elegidos para esta respuesta, y la conversación reciente (cuando una conversación es larga, sus turnos más antiguos también van al mismo modelo para condensarlos). Con Ollama o LM Studio en tu PC, eso se queda en tu PC. Con un proveedor en la nube, va a ese proveedor. Con un **servidor personalizado**, va adonde se ejecute ese servidor.
- **Con una suscripción,** la CLI también envía a su proveedor lo que lee por sí misma: archivos de las carpetas del espacio de trabajo, archivos de reuniones y los resultados de las herramientas que permitiste.
- **Las carpetas que quitaste de la Biblioteca** no se buscan. Consulta [Espacios de trabajo](workspaces.md#folder-text-search).
- **Los demás espacios de trabajo** nunca se incluyen: ni sus reuniones, ni sus chats. Lo que dejaste fuera de un chat se queda fuera.
- **Tus chats** se almacenan en la base de datos de NexQ en tu PC, con las fuentes y los recuentos de tokens de cada respuesta. Eliminar un chat o su espacio de trabajo los quita.

## Consejos {#tips}

- **Pregunta por una sola cosa a la vez.** Una pregunta concreta encuentra mejores pasajes que una amplia.
- **Usa Ligera para consultas rápidas** y **Profunda** para preguntas como «¿qué cambió durante el último mes?».
- **Ancla el único documento que importa** (un briefing, un contrato) para que siempre esté delante del modelo.
- **Comprueba las fuentes.** Si una respuesta es incorrecta, la lista de fuentes muestra lo que vio el modelo.

## Siguientes pasos {#next-steps}

- [Espacios de trabajo](workspaces.md): qué contiene y comparte un espacio de trabajo
- [Notas en vivo y el briefing](live-notes-and-brief.md): ayuda durante la propia llamada
- [Guía de proveedores de IA](ai-providers.md): elegir un proveedor para el chat
- [Suscripción a Claude](claude-subscription.md#personal-sources): carpetas de notas y herramientas
