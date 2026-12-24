---
sourceHash: e3d8a35ef5af
sidebarLabel: Espacios de trabajo
description: Espacios de trabajo de NexQ: separa reuniones, chats y archivos por trabajo, cliente o curso, qué se comparte, mover, archivar y recuperar la base de datos.
---

# Espacios de trabajo {#workspaces}

Un espacio de trabajo es un lugar con nombre para las reuniones, los chats y los archivos de un trabajo, un cliente o un curso. Cada uno conserva sus propias reuniones y chats. Lo que la IA puede leer en una reunión o en un chat depende del espacio de trabajo al que pertenece, así que los documentos de un cliente no aparecen en las respuestas de otro cliente.

## Requisitos previos {#prerequisites}

- NexQ instalado y en ejecución ([Primeros pasos](getting-started.md))
- Nada más. Ya tienes un espacio de trabajo, llamado **General**

## La pantalla principal {#the-main-screen}

El lanzador se abre en tus espacios de trabajo. Tiene tres partes:

- **La lista de la izquierda.** Tus espacios de trabajo y, debajo, las reuniones del que está abierto, con un cuadro de búsqueda que mira **Aquí** o **En todas partes**. Cada espacio de trabajo tiene una pequeña marca de forma de onda de su propio color, para distinguirlos de un vistazo.
- **El centro.** El nombre del espacio de trabajo abierto, una barra por cada una de sus reuniones (más alta significa una reunión más larga; haz clic en una barra para abrirla; las 60 más recientes son barras sueltas, y las más antiguas se agrupan en una barra por mes, con un nombre como «12 reuniones anteriores»), el botón **Iniciar reunión** y el [chat del espacio de trabajo](workspace-chat.md).
- **La Biblioteca de la derecha.** Los documentos, carpetas y herramientas que usa este espacio de trabajo, sus instrucciones, sus [puntos a tratar](talking-points.md) y su memoria.

Cuánto ves depende del ancho de la ventana:

| Ancho | Lo que obtienes |
|-------|--------------|
| 1100 px o más | Las tres partes una junto a otra |
| De 820 a 1099 px | La Biblioteca se desliza cuando haces clic en **Biblioteca** (o pulsas `Ctrl+Shift+Y`) |
| Menos de 820 px | La lista se reduce a solo las marcas. Pasa el cursor por una marca para ver el nombre |

El lanzador se abre a 1180 por 740 píxeles, o al 92 por ciento de tu pantalla si esta es más pequeña. Recuerda su tamaño y posición, y la ventana de la reunión hace lo mismo.

## Leer reuniones anteriores {#read-past-meetings}

Haz clic en una reunión anterior, o pon el foco en su fila y pulsa `Enter`. La reunión se abre junto a la lista, con su fila resaltada. La Biblioteca se oculta mientras lees. Elige otra fila para cambiar de reunión, o usa la flecha de volver en el encabezado de la reunión para regresar al espacio de trabajo. En ventanas de menos de 820 px de ancho, usa el botón de reuniones de la izquierda para mostrar la lista.

Si cambias el tamaño de la ventana o arrastras el divisor, NexQ mantiene en su sitio, cuando es posible, la línea de la transcripción seleccionada o el resultado de búsqueda actual. Sin ninguna selección, usa una línea cercana al centro de la transcripción visible.

## General {#general}

**General** siempre existe. No se puede eliminar ni archivar. Antes de crear otro espacio de trabajo, todo lo que tienes está en él.

## Crear un espacio de trabajo {#create-a-workspace}

1. Haz clic en **+** junto a **Espacios de trabajo** en la lista, o pulsa `Ctrl+Shift+N`. **Espacio de trabajo nuevo** en la página **Todos los espacios de trabajo** hace lo mismo.
2. Rellena el formulario:

| Campo | Qué hace |
|-------|--------------|
| **Empezar desde** | **En blanco**, o cualquier espacio de trabajo que ya tengas (los archivados aparecen al final). Al elegir uno, rellena el formulario a partir de él y muestra **Traer** (consulta [Empezar desde otro espacio de trabajo](#start-from-another-workspace)) |
| **Nombre** | Hasta 60 caracteres. Dos espacios de trabajo no pueden tener el mismo nombre |
| **Color** | Da color a su marca. Solo sirve para distinguir los espacios de trabajo |
| **Para qué sirve** | Una línea opcional (160 caracteres) que se muestra bajo el nombre |
| **Instrucciones para la IA** | Cómo trabajar aquí: quiénes son las personas, en qué centrarse, el tono. Se leen en cada reunión y chat de este espacio de trabajo, después de tus instrucciones generales |
| **Empieza como** | El escenario que usan las reuniones cuando las inicias aquí. Déjalo en **Sin ajuste predefinido, usar el habitual** para usar el tuyo de siempre |
| **Usar también General** | Permite que este espacio de trabajo use también los archivos y herramientas de General. Desactivado en un espacio de trabajo nuevo. La línea de debajo indica cuántos archivos y herramientas tiene General |
| **Mantener separado** | Aísla este espacio de trabajo de todos los demás (consulta [Qué se comparte](#what-is-shared-between-workspaces)) |
| **Establecer como predeterminado** | Hace de este el espacio de trabajo en el que empiezan las reuniones cuando no elegiste ninguno |

3. Haz clic en **Crear espacio de trabajo**. Se abre de inmediato.

Para cambiar algo de esto más adelante, haz clic en **Editar espacio de trabajo** en la parte superior del espacio de trabajo, o abre **Configuración** desde el menú **...** de su fila.

### El menú de la fila {#the-row-menu}

Cada espacio de trabajo tiene un menú **...** en la lista y en la página **Todos los espacios de trabajo**:

- **Configuración**
- **Anclar arriba** o **Desanclar**
- **Establecer como predeterminado**
- **Duplicar** (abre **Espacio de trabajo nuevo** ya empezado a partir de este)
- **Archivar** o **Recuperar**
- **Eliminar**

**Ver todo** (sobre la lista) abre **Todos los espacios de trabajo**, una página con búsqueda, orden (**Mi orden**, **Nombre**, **Última actividad**, **Más reuniones**), **Subir** y **Bajar** en **Mi orden**, y un interruptor para los espacios de trabajo archivados.

Pulsa `Ctrl+Shift+O` en cualquier lugar del lanzador, o haz clic en el nombre del espacio de trabajo en la parte superior, para saltar a otro espacio de trabajo escribiendo parte de su nombre.

## El espacio de trabajo predeterminado {#the-default-workspace}

Hay un espacio de trabajo predeterminado. Al principio es General. Las reuniones van a él cuando las inicias sin elegir un espacio de trabajo:

- El atajo `Ctrl+M`
- El menú del icono de la bandeja
- El aviso de detección de llamadas, a menos que elijas otro espacio de trabajo allí

Cuando pulsas **Iniciar reunión** en el lanzador, primero se abre un diálogo de configuración. Sugiere el espacio de trabajo que está abierto. De arriba abajo tiene:

1. **Espacio de trabajo**, y debajo **Usar también** (solo cuando tienes más de un espacio de trabajo). Con más de seis espacios de trabajo, **Espacio de trabajo** es un campo en el que puedes buscar en lugar de una fila de botones
2. **Escenario**
3. **Modo de audio**
4. **Grabar audio**
5. **Recordar esta configuración para la próxima vez**
6. **Iniciar reunión**

Cuando tienes una configuración recordada, el diálogo se abre compacto: una línea de insignias (modo de audio, espacio de trabajo, escenario) y un botón **Iniciar reunión**, con **Cambiar configuración** para abrir la lista completa. La insignia del espacio de trabajo dice **Cambiar**; al hacer clic en ella se abre la lista completa. El aviso de detección de llamadas tiene un botón de espacio de trabajo por la misma razón.

El escenario sale del primero de estos que se aplique:

1. El que elegiste para esta reunión
2. El **Empieza como** del espacio de trabajo
3. El tuyo de siempre: el escenario que recordaste con **Recordar esta configuración para la próxima vez**, o **Iniciar como** en los ajustes de detección de llamadas cuando una llamada empieza desde el aviso de detección
4. El **Escenario activo** de Configuración, en Escenarios de IA (Reunión de equipo hasta que elijas otro). Con este empiezan `Ctrl+M` y la bandeja cuando no se aplica nada de lo anterior

Iniciar una reunión nunca cambia el **Escenario activo**: una reunión iniciada como Entrevista no convierte Entrevista en el predeterminado de la siguiente.

Nada cambia el escenario de una reunión que ya está en marcha.

Para cambiar el predeterminado, elige **Establecer como predeterminado** en otro espacio de trabajo. El espacio de trabajo predeterminado no se puede archivar ni eliminar hasta que otro ocupe su lugar.

## Reuniones sin espacio de trabajo {#meetings-in-no-workspace}

**Un espacio de trabajo que ya no está.** Si el espacio de trabajo en el que se pide iniciar una reunión se ha archivado, eliminado o no se puede leer, NexQ no clasifica la reunión en otro sitio, porque eso usaría material que no elegiste. La reunión empieza **sin clasificar en un espacio de trabajo** y no usa material de nadie. Un aviso lo indica, y el botón del espacio de trabajo en la ventana de la reunión dice **Sin espacio de trabajo**. Elige uno en ese botón para clasificarla. Hasta entonces tampoco puede usar otros espacios de trabajo.

**Sin clasificar.** Las reuniones sin espacio de trabajo se agrupan en **Sin clasificar**: una fila en la lista de la izquierda (con su número) y una fila en la página **Todos los espacios de trabajo**. Ambas solo aparecen cuando hay al menos una. La página las enumera, de la más reciente a la más antigua, con un cuadro de búsqueda cuando hay más de cinco. **Clasificar en…** en una reunión la mueve a un espacio de trabajo que elijas, y **Clasificar todas en…** las mueve todas a un espacio de trabajo. Clasificar es el movimiento normal, así que sigue [las reglas para mover una reunión](#move-a-meeting).

## Qué hay en un espacio de trabajo {#what-is-in-a-workspace}

El panel **Biblioteca** enumera lo que la IA puede usar en este espacio de trabajo. Cada fila muestra el nombre que le diste, de qué tipo es (**Documento**, **Carpeta** o **Herramienta**) y su estado en palabras.

### Agregar documentos {#add-documents}

Haz clic en **Agregar** en la parte superior de la Biblioteca, o usa **Elegir archivos** bajo la lista. También puedes soltar archivos en la ventana. NexQ lee archivos PDF, de texto, Markdown, Word y Excel (`.xlsx`). Un archivo que agregas aquí pertenece a este espacio de trabajo. **Pegar texto como nota** guarda lo que pegas como un documento Markdown.

Si usas la base de conocimiento local (consulta [Usar Context Intelligence](rag-context.md)), los documentos nuevos se indexan para ella automáticamente.

### Agregar una carpeta {#add-a-folder}

Elige **Agregar > Carpeta** y selecciona una carpeta, por ejemplo una bóveda de notas. La IA la lee pero nunca la cambia. Una carpeta de la Biblioteca se usa: NexQ la lee y la mantiene al día por sí solo (consulta [Carpetas](#folder-text-search)). Quítala de la Biblioteca para dejar de usarla.

### Agregar una herramienta (servidor MCP) {#add-a-tool-mcp-server}

Elige **Agregar > Herramienta (servidor MCP)** y sigue el formulario. El servidor se une a la biblioteca y a este espacio de trabajo a la vez. Los interruptores de las herramientas y los valores secretos se quedan en **Configuración > Fuentes personales**. Usa **Administrar en Configuración** en una fila para llegar allí.

### Reutilizar algo que ya agregaste {#reuse-something-you-already-added}

Todo existe una sola vez en la **biblioteca**, y los espacios de trabajo apuntan a ella. Para usar un archivo, una carpeta o una herramienta en otro espacio de trabajo, elige **Agregar > De la biblioteca: archivos, notas, carpetas, herramientas**, marca lo que quieras y haz clic en **Agregar**. No se copia nada.

### Qué puedes hacer con una fila {#what-you-can-do-with-a-row}

- **Cambiarle el nombre.** Haz clic en el nombre. Tu nombre es solo una etiqueta; el archivo conserva el suyo. Una carpeta o herramienta cuyo registro ya no existe aparece como **Una carpeta que se quitó** o **Una herramienta que se quitó**, nunca como un código.
- **Anclar un documento.** Un documento anclado se ofrece primero a cada respuesta del chat del espacio de trabajo, hasta una cuarta parte de lo que cabe en una respuesta.
- **Quitar de este espacio de trabajo.** La biblioteca lo conserva, y los demás espacios de trabajo siguen usándolo.
- **Quitar de la biblioteca** (documentos). Sale de todos los espacios de trabajo que lo usan y se quita su índice. El archivo de tu disco no se toca.
- **Volver a indexar** (documentos, cuando la base de conocimiento local está activada).

El estado de una fila es uno de estos:

| Lo que ves | Qué significa |
|--------------|---------------|
| **Listo**, con un recuento de tokens | Un documento que NexQ ha leído |
| **Leyendo su texto** o **Indexando** | NexQ todavía está trabajando en él |
| **Indexado · 638 archivos** | Una carpeta que NexQ ha leído, con el número de archivos |
| **Indexando 120 de 638** | NexQ está leyendo la carpeta ahora |
| **Actualizado ahora mismo** | Un archivo de la carpeta cambió y NexQ lo leyó de nuevo |
| **Falta** | El archivo o la carpeta se movió o se eliminó. Haz clic en **Quitar**, o vuelve a ponerlo |
| **Desactivado en Configuración** | Lo desactivaste en Configuración > Fuentes personales |

### Búsqueda de texto en carpetas {#folder-text-search}

Se usa cada carpeta de la Biblioteca de un espacio de trabajo. No hay ningún interruptor que activar. NexQ lee los archivos que contiene, así que el chat del espacio de trabajo, el [briefing](live-notes-and-brief.md) y el asistente de la reunión pueden encontrar pasajes en ella. Con un proveedor de API, los pasajes que coinciden con una pregunta van a ese proveedor. Para dejar de usar una carpeta, quítala de la Biblioteca.

NexQ lee archivos `.md`, `.txt`, `.pdf`, `.docx` y `.xlsx` y omite:

- Las carpetas ocultas y del sistema, y `node_modules`
- Los archivos que parecen secretos: nombres que empiezan por `.env` o `id_`, que terminan en `.pem`, `.key` o similar, o que contienen `credential`, `secret`, `token` o `password`
- Los archivos de más de 2 MB, y todo lo que pase de 5000 archivos en una carpeta
- Los enlaces y las uniones (junctions), que nunca se siguen

Los archivos omitidos se enumeran. Una carpeta con archivos omitidos muestra **N archivos omitidos** en su fila. Haz clic en él para abrir **Omitidos en (carpeta)**, con la ruta de cada archivo y el motivo (demasiado grande, un nombre que parece un secreto, oculto, por encima del límite). No se cambia ni se quita nada. Los archivos omitidos que no se pueden asociar a una carpeta se enumeran bajo la Biblioteca como **N archivos omitidos**.

NexQ vigila cada carpeta de la Biblioteca: un archivo que agregas, editas, renombras o eliminas se lee de nuevo un par de segundos después de que deja de cambiar. Cada 30 minutos también lo revisa todo una vez, por si se pasó por alto algún cambio (una unidad de red, por ejemplo). Si algo parece ir mal, abre el menú **...** de la fila de la carpeta y elige **Reindexar ahora**. La indexación espera mientras hay una reunión en curso.

Mientras se construye el índice, la Biblioteca dice **Aún indexando: 312 de 540**, y el cuadro del chat y la estimación del contexto dicen que los resultados pueden omitir archivos que todavía no están indexados.

Con una suscripción (Claude, Codex o Antigravity) o con OpenCode (beta), un chat o una reunión también puede leer los archivos de las carpetas del propio espacio de trabajo (consulta [Fuentes personales](claude-subscription.md#personal-sources)).

### Resúmenes y extractos {#summaries-and-extracts}

Una reunión tiene un solo resumen: el que escribiste tú o escribió NexQ en su pestaña **Resumen**. El chat lo lee primero cuando busca en muchas reuniones. Una reunión sin resumen envía en su lugar un breve **extracto**: su título, fecha, términos clave y algunas líneas de su transcripción, hecho en tu PC sin ninguna llamada a la IA.

NexQ ya no escribe «recapitulaciones» aparte en segundo plano. De forma predeterminada escribe el resumen normal por sí mismo cuando termina una reunión (**Escribir un resumen después de cada reunión** en **Configuración > General**, activado de forma predeterminada; consulta [Configuración](configuration.md#write-a-summary-after-each-meeting)). Envía la transcripción a tu modelo de IA, así que nunca lo hace con una reunión que se mantiene fuera de la IA ni con una muy corta. Si falla, la pestaña Resumen de la reunión muestra el error con **Reintentar**. Nada se reintenta por sí solo.

Las reuniones antiguas no se resumen en bloque. Para escribir el resumen de una, haz clic derecho en ella en una lista y elige **Resumir**, o ábrela y usa la pestaña Resumen.

Si usaste **Preparar recapitulaciones con IA** en una versión anterior, esas recapitulaciones se eliminan cuando NexQ se inicia. Tus propios resúmenes no se tocan, y el ajuste ya no existe.

### Los botones de la base de conocimiento {#the-knowledge-base-buttons}

Cuando la base de conocimiento local está activada, la parte inferior de la Biblioteca muestra **Crear la base de conocimiento** o **Actualizar la base de conocimiento**, **Probar una búsqueda**, y una advertencia cuando cambió la configuración y hace falta reconstruirla. Funcionan como siempre.

## Qué se comparte entre espacios de trabajo {#what-is-shared-between-workspaces}

Los espacios de trabajo comparten **material**: documentos, carpetas, herramientas, puntos a tratar y memoria guardada. Nunca comparten reuniones ni chats. Las reuniones y los chats de un espacio de trabajo solo vienen de ese espacio de trabajo.

Una reunión usa:

- El espacio de trabajo en el que está clasificada (su **espacio base**)
- **General**, cuando el espacio base tiene **Usar también General** activado
- Cualquier espacio de trabajo que elegiste como **Usar también** para esta reunión (esto se llama tomar prestado)

Las instrucciones salen solo del espacio de trabajo base.

Un chat del espacio de trabajo usa su propio espacio de trabajo y, si **Usar también General** está activado, General. Tomar prestado es para las reuniones.

### Mantener separado {#keep-separate}

**Mantener separado** es para el trabajo que no debe mezclarse con nada más, por ejemplo el de un cliente. Un espacio de trabajo mantenido separado:

- Nunca usa el material de General
- No puede tomar prestado otro espacio de trabajo
- No puede ser tomado prestado por otro espacio de trabajo

NexQ explica por qué cuando lo intentas. Si un espacio de trabajo pasa a mantenerse separado, termina todo préstamo en el que participe.

### Cambiarlo durante una reunión {#changing-it-during-a-meeting}

La ventana de la reunión tiene un botón de espacio de trabajo en su encabezado. Su menú tiene opciones **Clasificar en ...** (el espacio base) e interruptores **Usar también ...**. El cambio se aplica a partir de la siguiente respuesta, y NexQ lo dice: lo que ya se dijo se queda en la llamada. Una sesión de suscripción a Claude puede reiniciarse en segundo plano para recoger el cambio. Si un cambio quita material, también se va lo que se hizo con ese material para esta reunión: su briefing, sus propias versiones de los puntos a tratar y sus casillas marcadas.

## Mover una reunión {#move-a-meeting}

Usa **Mover a un espacio de trabajo** en una reunión de la lista o en los detalles de la reunión. No puedes mover una reunión a un espacio de trabajo archivado.

Cuando una reunión sale de un espacio de trabajo, ese espacio de trabajo olvida lo que aprendió de ella:

- Se quitan las sugerencias de memoria hechas a partir de ella. La memoria que guardaste conserva su texto pero pierde su enlace con la reunión
- Sus chats dejan de usar la reunión. Se descartan sus resúmenes condensados, porque pueden citarla, y las fuentes que apuntaban a ella pierden su título y su texto
- Los préstamos que ya no tienen sentido terminan

## Archivos, carpetas y herramientas sin espacio de trabajo {#files-folders-and-tools-in-no-workspace}

NexQ solo llena General una vez, en la actualización. Después, un documento, una carpeta o una herramienta que llega a la biblioteca sin clasificarse en ninguna parte aparece como **no está en ningún espacio de trabajo** en **Agregar > De la biblioteca: archivos, notas, carpetas, herramientas**, y ninguna reunión ni chat lo usa. Agrégalo a un espacio de trabajo desde esa lista. Lo que agregas desde un espacio de trabajo, o desde Configuración, se clasifica junto con la adición (desde Configuración va al espacio de trabajo predeterminado).

## Empezar desde otro espacio de trabajo {#start-from-another-workspace}

Cualquier espacio de trabajo puede ser la plantilla de uno nuevo. En **Espacio de trabajo nuevo**, elígelo en **Empezar desde** (o elige **Duplicar** en el menú **...** de un espacio de trabajo, que abre el mismo formulario con ese espacio de trabajo ya elegido).

El formulario se rellena a partir del espacio de trabajo: nombre (con «copia» agregado), color, para qué sirve, instrucciones, **Empieza como**, **Usar también General** y **Mantener separado**. Los dos interruptores que no ves en el formulario, las sugerencias de memoria y el briefing en vivo, también pasan. Todo sigue siendo editable antes de hacer clic en **Crear espacio de trabajo**. **Establecer como predeterminado** nunca pasa. Si cambias un campo tú mismo, elegir después otro espacio de trabajo o **En blanco** deja tu cambio como está.

**Traer** enumera lo que contiene el espacio de trabajo, con todo marcado:

| Tipo | Qué ocurre |
|------|--------------|
| **Documentos**, **Notas**, **Carpetas**, **Herramientas** | Enlazados, no duplicados: ambos espacios de trabajo usan los mismos archivos, carpetas y herramientas (con tus nombres y anclajes), y no se vuelve a leer ni indexar nada. Una nota se comparte, así que editarla en uno la cambia en el otro. El permiso para buscar en el texto de una carpeta no pasa: vuelve a permitirlo en el espacio de trabajo nuevo |
| **Puntos de conversación** | Se copian como puntos nuevos |
| **Memoria** | Solo las entradas guardadas, copiadas como entradas nuevas. Las sugerencias que no has guardado nunca pasan |
| **Vocabulario** | La lista propia de nombres y términos del espacio de trabajo, copiada (tu vocabulario global se aplica en todas partes de todos modos) |

Cada tipo es una fila con una casilla, su icono y **n de m**. Una casilla mixta significa que solo algunos de sus elementos están marcados. Haz clic en una fila para abrir sus elementos y marcarlos uno por uno; una lista que se hace larga se desplaza dentro del formulario, y aparece un cuadro de filtro cuando contiene más de doce elementos. **No seleccionar nada** trae solo la configuración. Pasa el cursor por un tipo para ver la ayuda.

Es una copia única: después, los dos espacios de trabajo son independientes. Las reuniones, los chats y los préstamos nunca pasan.

## Archivar y eliminar {#archive-and-delete}

**Archivar** oculta un espacio de trabajo de la lista. Todo se conserva, y **Mostrar archivados** lo vuelve a enumerar. **Recuperar** lo deshace. No puedes iniciar una reunión en un espacio de trabajo archivado ni tomar prestado uno.

**Eliminar** pregunta qué pasa con lo que contiene:

| Opción | Qué ocurre |
|--------|--------------|
| **Mover a General** (el valor predeterminado) | Sus reuniones, chats y puntos a tratar pasan a General. Su memoria guardada se elimina con él, y el diálogo dice cuántos elementos son. Los archivos se quedan en tu biblioteca |
| **Archivarlo en su lugar** | Lo oculta. Todo se conserva, memoria incluida |
| **Eliminar todo lo que contiene** | Quita de forma permanente sus reuniones (con sus grabaciones), chats, puntos a tratar y memoria. No se puede deshacer |

Los chats de otros espacios de trabajo que usaban material de este dejan de usarlo, y una respuesta de chat que se está escribiendo a partir de él se detiene (consulta [Chat del espacio de trabajo](workspace-chat.md#when-something-an-answer-used-leaves-the-workspace)). Eliminar un espacio de trabajo nunca elimina documentos de la biblioteca. Las reuniones que tomaron prestado el espacio de trabajo pierden lo que venía de él.

## Qué pasa cuando actualizas {#what-happens-when-you-upgrade}

NexQ agrega los espacios de trabajo a tus datos existentes, y lo hace con seguridad:

1. **Primero una copia.** Antes de cambiar tu base de datos por primera vez, NexQ guarda una copia con el nombre `nexq-before-workspaces.db` en la carpeta de datos de la aplicación, junto a `nexq.db` (`%APPDATA%\com.nexq.app\` en Windows). Lo hace solo si tienes reuniones o documentos, y solo una vez. La copia se elimina en el primer inicio pasados 14 días, porque todavía contiene transcripciones que quizá hayas eliminado desde entonces. Si no se puede hacer la copia, NexQ lo escribe en su registro y continúa, ya que la actualización solo agrega cosas.
2. **Todo va a General.** Todas tus reuniones, documentos, carpetas y herramientas están en General, y General es el espacio de trabajo predeterminado. Hasta que crees otro espacio de trabajo, las respuestas funcionan como antes. Una nota en la parte superior lo dice hasta que la descartes: «Tus reuniones y archivos están en General. Los espacios de trabajo nuevos tienen los suyos.»
3. **La actualización es todo o nada.** Si falla un paso de la actualización de los espacios de trabajo, no se cambia nada. NexQ muestra «Los espacios de trabajo no están disponibles ahora. Todo está en General y NexQ funciona como antes.» y lo intenta de nuevo la próxima vez que se inicia.
4. **Las carpetas se leen una vez que están en un espacio de trabajo.** Una carpeta de General se lee en segundo plano, poco a poco, y nunca durante una reunión.

## Si NexQ no puede abrir tus reuniones {#if-nexq-cant-open-your-meetings}

NexQ nunca crea, actualiza ni sobrescribe una base de datos que no puede usar. En lugar de los espacios de trabajo, el lanzador muestra una pantalla que dice qué falla, que no se eliminó nada y la ruta completa de tu archivo (`nexq.db`). Configuración y el pie siguen funcionando, y no puedes iniciar una reunión desde ella. Los cuatro casos:

| Título | Qué significa | Qué puedes hacer |
|-------|---------------|-----------------|
| **NexQ no pudo abrir tus reuniones** | No se pudo leer el archivo (dañado, cortado, vacío) | **Restaurar una copia**, **Abrir carpeta de datos**, o **Empezar con una base de datos vacía** |
| **Una versión más reciente de NexQ guardó tus reuniones** | Esta versión es anterior a la que las usó por última vez, así que no las toca | **Instalar la versión más reciente de NexQ**, **Abrir carpeta de datos** |
| **NexQ no pudo terminar de actualizar tus datos** | No se completó la actualización de tus reuniones a esta versión | **Reintentar** (reinicia NexQ), **Abrir carpeta de datos** |
| **Tus reuniones están en uso** | Otro NexQ u otro programa está usando el archivo | **Reintentar** cuando hayas cerrado el otro programa, **Abrir carpeta de datos** |

**Copias.** Para un archivo dañado, **Restaurar una copia** enumera las copias que NexQ puede abrir y comprobar, con la fecha, la hora, el número de reuniones y el tamaño. NexQ crea `nexq-before-workspaces.db` en la actualización (se conserva 14 días); una restauración también conserva los archivos que reemplaza, como `nexq.db.damaged-` y un número. Una restauración, y **Empezar con una base de datos vacía** (que pregunta antes), apartan los archivos antiguos con nombres nuevos. Nunca eliminan nada, y NexQ te pide que reinicies después. Si se va la luz a mitad, el siguiente inicio deshace una recuperación que no había apartado todos los archivos antiguos, y deja tu archivo como estaba. Si todos los archivos antiguos ya estaban apartados, termina la recuperación. Ninguna de las dos funciona mientras hay una reunión o una grabación en curso.

**Una comprobación diaria.** Unos dos minutos después de que NexQ se inicia, y después como máximo una vez al día (nunca durante una reunión ni mientras se guarda una grabación), NexQ comprueba si el archivo abierto está dañado, sin cambiarlo. Si encuentra daños, un aviso dice **El archivo de tus reuniones está dañado**, que NexQ sigue funcionando con él y no ha cambiado nada, y dónde están las copias de tus reuniones. Al cerrar el aviso se oculta hasta el siguiente inicio, y vuelve mientras el daño siga ahí.

## Consejos {#tips}

- **Un espacio de trabajo por cliente, trabajo o curso.** Pon en él los documentos y las instrucciones que van juntos. Cuanto más dejes fuera, más relevantes serán las respuestas.
- **Reserva General para lo que de verdad es común.** Activa **Usar también General** en los espacios de trabajo que lo necesiten.
- **Usa Mantener separado para todo lo confidencial.** Es el único ajuste que se aplica en ambos sentidos.
- **Pon nombre a tus archivos.** Un nombre como «Precios 2026» te ayuda a leer la Biblioteca y las fuentes de las respuestas.

## Siguientes pasos {#next-steps}

- [Chat del espacio de trabajo](workspace-chat.md): haz preguntas sobre las reuniones y los archivos de un espacio de trabajo
- [Diseño de la ventana de la reunión](meeting-layout.md): organiza los paneles
- [Puntos a tratar](talking-points.md): notas que lees durante una llamada
- [Notas en vivo y el briefing](live-notes-and-brief.md): notas escritas mientras hablas
- [Memoria](memory.md): datos que conserva el espacio de trabajo
- [La Biblioteca](library.md): documentos, carpetas y herramientas, y los botones Conocimiento y Herramientas
- [Usar Context Intelligence](rag-context.md): documentos y la base de conocimiento local
