---
sourceHash: 33b321e73f4b
sidebarLabel: Notas en vivo y briefing
description: Notas en vivo que ordenan por temas, decisiones y tareas lo que se habla, y un briefing con lo que tu espacio de trabajo ya sabe. Modelo, límite, privacidad.
---

# Notas en vivo y el briefing {#live-notes-and-the-brief}

Dos ayudantes pueden trabajar junto a las respuestas en vivo durante una reunión. Ambos están **desactivados hasta que los actives**.

- Las **notas en vivo** escriben una página ordenada de temas, decisiones, tareas y preguntas mientras hablas.
- El **briefing** mantiene una hoja breve con lo que tu espacio de trabajo ya sabe del tema que se está tratando ahora, para que las respuestas en vivo puedan usarla.

Funcionan con un modelo propio, con su propio límite, y nunca ralentizan ni bloquean una respuesta en vivo.

## Requisitos previos {#prerequisites}

- Un proveedor de LLM configurado ([Guía de proveedores de IA](ai-providers.md))
- Para el briefing, un [espacio de trabajo](workspaces.md) con algo dentro: reuniones pasadas, documentos, una carpeta que permitiste, puntos a tratar

## Mostrar los paneles {#show-the-panels}

Ambos son paneles de la ventana de la reunión. Están ocultos en el diseño predeterminado. Elige **Diseño > Paneles > Notas en vivo** (o **Briefing**), o elige el diseño **Notas**, que los coloca uno junto al otro a la derecha ([Diseño de la ventana de la reunión](meeting-layout.md)). Ocultar el panel no detiene las notas ni el briefing.

## Notas en vivo {#live-notes}

### Actívalas {#turn-them-on}

1. Abre el panel **Notas en vivo** en una reunión en curso.
2. En **Activar para**, elige **Esta reunión** o **Todas las reuniones**.
3. Haz clic en **Activar las notas**.

Antes de activarlas, el panel indica qué modelo usarán, por ejemplo **Automático, usa Ollama · llama3.2 (active model)**.

**Esta reunión** vuelve a desactivar las notas cuando termina la reunión. **Todas las reuniones** las inicia en cada reunión nueva.

También puedes usar el interruptor **Tomar notas en vivo** en **Configuración > Notas en vivo y briefing**. Para detener las notas de la reunión en la que estás, elige **Detener las notas de esta reunión** en el menú **...** del panel.

### Qué obtienes {#what-you-get}

Una página, no un chat. Se organiza así:

- **Temas** como encabezados, cada uno con la hora a la que empezó
- Una línea de resumen bajo un tema cuando la hay
- Líneas de notas, **Decisión**, **Tarea** y **Pregunta**, cada una marcada a su manera (no solo por el color)
- Personas, lugares, organizaciones, fechas y números destacados. **Colorear personas y lugares** activa o desactiva el tinte. Las fechas y los números se muestran en una letra más gruesa de todos modos

Haz clic en una hora para saltar a ese momento de la transcripción.

### Hazlas tuyas {#make-them-yours}

Puedes editar cualquier línea. Haz clic en ella y pulsa `Enter` (o `F2`) para editarla, `P` para anclarla, `Delete` para quitarla. El menú **...** de una línea tiene **Editar**, **Anclar**, **Agregar una línea debajo**, **Copiar como Markdown**, **Ir a ... en la transcripción** y **Eliminar**. Puedes cambiar una línea entre **Nota**, **Decisión**, **Tarea** y **Pregunta**. **Deshacer**, abajo, revierte tu último cambio.

NexQ nunca cambia ni quita una línea que editaste o anclaste. Solo toca los dos últimos temas, agrega como máximo 12 cambios en una actualización y limita la longitud de una línea.

### Cuándo se actualizan {#when-they-update}

Con **Actualizaciones** en **Automáticas** (el valor predeterminado), NexQ actualiza las notas:

- Tras unas 100 palabras nuevas y una breve pausa de 2 segundos, y al menos 20 segundos después de la última actualización
- Tras 90 segundos sin una actualización, si hay al menos 15 palabras nuevas esperando
- Cuando haces clic en **Actualizar ahora** o pulsas `N` en la ventana de la reunión
- Cuando termina la reunión, una vez más, hasta que lo que queda esté cubierto o se hayan usado unos 20 segundos. Nunca retrasa el final de la reunión

Nada se ejecuta con el silencio, y solo se ejecuta una actualización a la vez. Si se está escribiendo una respuesta en vivo, las notas esperan.

**Manuales** (o **Actualizar solo cuando lo pida** en el menú **...**) nunca se ejecutan sin que lo pidas, y eso incluye el final de la reunión. El final solo marca lo que nunca se envió (las notas dicen entonces **No se actualizó automáticamente**), y **Actualizar notas** y **Seguir** funcionan a partir de la transcripción guardada como en cualquier otra reunión terminada, con una sola pulsación.

**Cómo terminaron las notas.** Cuando la reunión ha terminado, el panel y la pestaña **Notas** de la reunión dicen cómo terminaron las notas, con un encabezado y una frase:

| Encabezado | Frase |
|---------|----------|
| **Terminado** | Las notas cubren toda la llamada. |
| **Detenido en el límite** | Las notas se detuvieron en el límite que estableciste. |
| **Detenido por un error** | Las notas se detuvieron por un error (a continuación se muestra el error). |
| **Detenido por un límite de uso** | Las notas se detuvieron porque se alcanzó el límite de uso de tu plan. |
| **En pausa** | Las notas estaban en pausa cuando terminó la reunión. |
| **No se actualizó automáticamente** | Las notas estaban en modo manual, así que no se actualizaron solas. |
| **Detenido antes de tiempo** | La última actualización se quedó sin tiempo. |
| **Detenido** | Detuviste las notas, o las desactivaste, antes de que terminara la reunión. |
| **Interrumpido** | NexQ se cerró antes de que terminaran las notas. |
| **Nada que anotar** | Las notas leyeron toda la llamada y no encontraron nada que anotar. (La página de notas dice entonces **Nada que anotar** en lugar de estar vacía.) |
| **Detenido por otra reunión** | Las notas se detuvieron porque empezó otra reunión (mientras se estaban actualizando). |

**Sin cubrir.** NexQ calcula qué parte de la llamada nunca llegó a las notas a partir de lo que se guardó, así que se sabe sea cual sea la causa que las detuvo (incluso si NexQ se cerró a mitad). El panel y la pestaña lo indican, por ejemplo **Sin cubrir: de 2:00 a 40:00**.

**Actualizar notas** lo cubre. Una pulsación hace tantas actualizaciones sobre la transcripción guardada como haga falta, hasta que todo esté cubierto, se alcance el límite o falle una actualización (como máximo unos 10 minutos en total). Si las notas terminaron en el límite, **Seguir** sube el límite en la cantidad de tus ajustes y después cubre el resto en la misma pulsación. Estos dos botones también aparecen después de la reunión, en la pestaña **Notas**. Mientras la actualización trabaja, también entre sus pasadas, el estado sigue siendo **Tomando notas** y no se ofrece ningún botón. Dice por qué no puede ejecutarse cuando es así: hay otra reunión en vivo (nunca compite con una reunión en vivo: se rechaza mientras hay otra reunión en vivo, y una actualización en curso se detiene de inmediato cuando empieza una reunión nueva, con el mensaje **Detenido por otra reunión**), no hay notas, no hay nada nuevo que agregar, se alcanzó el límite, o la transcripción guardada no tiene nada en esa parte (el aviso **No se actualizó**). Eliminar la reunión, o detener las notas, detiene una actualización en curso. Al final de una reunión en vivo, tras tres fallos NexQ hace un último intento acotado, salvo que la causa no pueda cambiar por intentarlo (falta una clave) o sea un límite del plan.

El panel te dice con palabras lo que está haciendo:

| Lo que dice | Significado |
|--------------|---------|
| **Desactivado** | Las notas no están activadas |
| **Esperando voz** | Activadas, todavía no se ha dicho nada |
| **Activado** | Activadas, entre actualizaciones. En modo automático hace una cuenta atrás, por ejemplo «próxima actualización en 12 s» |
| **Tomando notas** | Hay una llamada al modelo en curso |
| **Esperando a que actúes**, pulsa Actualizar ahora | Modo manual |
| **En pausa** | En pausa por ti, en el límite o por un límite del plan |
| **Detenido** | Detenido por ti, o tras fallos repetidos |

Los botones siguen al estado. **Actualizar ahora** (también `N`) aparece atenuado mientras hay una llamada en curso. **Pausar** y **Reanudar** pausan y continúan las notas. Tras **Detener las notas de esta reunión**, **Empezar las notas de nuevo** las inicia otra vez. Un botón que ahora no puede hacer nada no se muestra. Un comando sin ninguna reunión en curso lo dice en lugar de no hacer nada.

### Modelo, detalle e idioma {#model-detail-and-language}

En **Configuración > Notas en vivo y briefing**, o **Modelo, detalle y límite** en el menú del panel:

| Ajuste | Opciones |
|---------|---------|
| **Modelo** | **Automático**, que indica el modelo que usará, o cualquier proveedor, modelo y esfuerzo que elijas |
| **Actualizaciones** | **Automáticas** o **Manuales** |
| **Detalle** | **Breve**, **Estándar** o **Detallado** |
| **Idioma de las notas** | **El idioma de la reunión**, o uno de 12 idiomas |
| **Límite por reunión** | 30k, 60k, 120k, 240k o 500k tokens |

**Automático** funciona así, y se calcula de nuevo antes de cada ejecución, de modo que un proveedor al que cambies, o una lista de modelos que llegue más tarde, se aplica a la siguiente ejecución (no a una que ya esté en curso). Con una suscripción (Claude, Codex o Antigravity) o con OpenCode (beta) usa el nivel rápido de la CLI. Con OpenAI, Anthropic, Gemini o Groq toma el primer modelo pequeño de una lista corta (un modelo nano, mini, Haiku, Flash o Llama 8B, por ejemplo) que contenga la propia lista de modelos de tu proveedor. Esa lista se obtiene en segundo plano, como máximo una vez al día, con tu clave, y nunca durante una respuesta en vivo. Hasta que llega, o cuando no se ofrece nada de la lista corta, usa tu modelo activo y lo indica («active model»). Con OpenRouter usa los precios que OpenRouter publica: entre los modelos de chat de texto con al menos 32k tokens de capacidad, saltándose los gratuitos salvo que tu modelo activo sea gratuito, toma el de menor precio de la lista corta, donde leer cuenta cuatro veces más que escribir. Con Ollama, LM Studio o un servidor personalizado siempre usa tu modelo activo, así que ahí no es más barato. La etiqueta dice **(cheapest)** solo cuando la elección es el primer modelo de la lista corta (o, en OpenRouter, nada elegible cuesta menos), y **(small model)** en los demás casos. Para usar un modelo concreto, elígelo tú. El briefing y las sugerencias de memoria siguen la misma regla.

Si tu modelo Automático pasa de Ollama o LM Studio (un modelo en tu PC) a un proveedor en línea, por ejemplo porque cambiaste de proveedor en Configuración, una línea dice **Las notas ahora usan (proveedor) (en línea).** con **Descartar**, para que sepas que la transcripción ahora sale de tu PC. El briefing dice lo mismo. Se muestra una vez por cambio, hasta que lo descartes.

Si el modelo no puede responder (falta una clave, límite del plan, servidor sin ejecutar), NexQ no cambia a otro. Un límite del plan muestra **Las notas están en pausa** con el motivo y **Reintentar**. Tres fallos seguidos muestran **Las notas se detuvieron** con el motivo. Ambos ofrecen **Cambiar modelo**, y **Reintentar** o **Empezar las notas de nuevo**. NexQ también puede leer notas de un modelo local pequeño que responde en líneas de texto plano en lugar de salida estructurada, y descarta lo que no puede leer.

### Coste y límite {#cost-and-the-limit}

Las notas usan los tokens de tu proveedor, así que cuestan lo que tu proveedor cobre por ellos. NexQ mantiene cada solicitud pequeña: envía las líneas nuevas de la transcripción y un breve esquema de las notas hasta el momento, no toda la reunión otra vez. Cuenta los tokens que el proveedor informa como entrada nueva más la salida (o una estimación cuando el proveedor no lo dice). El pie lo muestra, por ejemplo **12k de 120k tokens**.

El límite predeterminado es de **120k tokens** por reunión. Cuando las notas lo alcanzan, se pausan y el panel pregunta:

> **¿Seguir tomando notas?** Las notas usaron 120k tokens, el límite que estableciste. Seguir agrega 120k más.

Elige **Seguir** para continuar (agrega la misma cantidad otra vez) o **Detener** para conservar las notas que tienes. No se envía nada más hasta que elijas. Elige un límite más pequeño en **Límite por reunión** si quieres un tope más ajustado. Un límite nuevo se aplica de inmediato: subirlo por encima de lo usado deja que sigan las notas que se detuvieron en el límite, y bajarlo por debajo las detiene.

Con una suscripción a Claude, Codex o Antigravity, las notas usan tu plan en lugar de dinero, y un límite del plan las pausa con el motivo. OpenCode (beta) usa la cuenta o la clave del proveedor que elegiste en él.

### Capítulos {#chapters}

Los **temas** de tus notas son también los **capítulos** de la reunión. Los capítulos no necesitan ninguna llamada extra al modelo ni ningún ajuste: siguen los encabezados de tema de las notas en vivo. Con las notas desactivadas, una reunión no tiene capítulos.

- **En la transcripción en vivo**, un capítulo aparece como una fina línea con su hora de inicio y su título, delante de la primera línea dicha después de que empezara. Un tema al que se cambia el nombre en las notas se renombra aquí, y uno que eliminas de las notas desaparece de la transcripción.
- **En una reunión guardada**, los capítulos se marcan en la forma de onda del audio como líneas discontinuas, y en las exportaciones por escenario se convierten en secciones con las líneas dichas en cada una: **Topics Covered** en Apuntes de estudio (Clase) y **Agenda Items** en Acta de la reunión (Reunión de equipo). Se guardan cuando las notas terminan, al final de la reunión, así que una reunión cuyas notas se interrumpieron (NexQ se cerró a mitad) no conserva ninguno.
- **Para otras aplicaciones**, la herramienta `get_meeting` de [Conectar aplicaciones de IA](other-ai-apps.md) enumera los capítulos de una reunión con sus horas de inicio y fin.

Un capítulo termina donde empieza el siguiente. Si quitas la transcripción de una reunión con la [retención](configuration.md#keeping-recordings-and-transcripts), sus capítulos se quedan.

### Conservar y exportar {#keep-and-export}

Las notas se guardan sobre la marcha, con la reunión. Abre una reunión pasada y usa la pestaña **Notas**: muestra la misma página, editable, con **Copiar como Markdown** y **Guardar como archivo** (un archivo `.md`). En el panel en vivo, **Copiar todo como Markdown** está en el menú **...**.

### Las notas en tus respuestas {#notes-in-your-answers}

Las respuestas de **Recapitulación** y **Seguimiento** llevan un breve esquema de las notas hasta el momento, de unos 700 tokens como máximo, como datos de referencia. Las demás acciones no. Una respuesta en vivo nunca espera a las notas.

### Qué ven las notas {#what-notes-see}

Las notas en vivo leen **solo la transcripción**: las líneas nuevas con su hora y su hablante, y las notas hasta el momento. Nunca leen tus documentos, carpetas, herramientas, memoria ni puntos a tratar, y no usan el espacio de trabajo en absoluto. La transcripción va al modelo que elegiste para las notas. Un modelo local la mantiene en tu PC.

## El briefing {#the-brief}

### Actívalo {#turn-it-on}

El briefing se activa **por espacio de trabajo**, y ese es su único interruptor. En el panel **Briefing**, haz clic en **Activar el briefing**. Antes de hacerlo, el panel indica qué modelo usará. A partir de entonces se inicia en cada reunión de ese espacio de trabajo. **Desactivar el briefing** en el menú **...** del panel lo desactiva para el espacio de trabajo. El briefing está desactivado en un espacio de trabajo hasta que hagas esto. No es un interruptor de activado y desactivado en Configuración: **Configuración > Notas en vivo y briefing** solo contiene su modelo y su límite.

### Qué obtienes {#what-you-get-1}

Una hoja breve que sigue la conversación:

- **Se está hablando de**: el tema que se está tratando, y la antigüedad de la hoja (por ejemplo «hace 12 s»). Debajo, una línea con el punto que conviene recordar, cuando lo hay.
- Hasta **3 datos** de tu espacio de trabajo. Cada dato tiene un color y un icono según su origen: una reunión pasada (azul), un documento (violeta), un archivo de tu carpeta (ámbar) o un punto a tratar (verde). Las cantidades, las fechas y los porcentajes van en negrita, y también una breve introducción antes de los dos puntos.
- Bajo cada dato, un **chip de fuente**. Haz clic en él para abrir de dónde salió el dato, en la ventana principal:
  - una **reunión** se abre en el momento citado (el chip muestra la hora, como 1:05)
  - un **documento** abre la Biblioteca con su fila marcada
  - un **archivo de una carpeta** muestra ese archivo, con un botón para abrir su carpeta
  - un **punto a tratar** lo abre en el editor de puntos a tratar
- **Preguntar sobre esto**, para preguntar al asistente sobre el tema con sus datos, y **Fijar**, para mantener el tema arriba y abierto después de que la conversación siga adelante
- **Temas anteriores**: cada tema que ya terminó, plegado en una sola línea. Haz clic en él para abrirlo. Se conservan los últimos 30 de la reunión.

Nada se corta en pantalla: un dato, un tema o un nombre de fuente largos pasan a más líneas, y la hoja conserva el texto completo. Solo se corta un texto de unos 1000 caracteres o más, y entonces termina con puntos suspensivos (...); al pasar el cursor lo indica, y su fuente tiene el resto. (A las respuestas en vivo se les da una forma más corta de cada línea, así que la longitud de lo que ves no cambia lo que cuestan.) Pasa el cursor por un chip de fuente para ver su nombre completo, qué es y qué hace un clic.

Una fuente de la que NexQ no conservó el origen se muestra como una etiqueta discontinua simple, no como un botón, y su texto de ayuda al pasar el cursor dice por qué.

Abrir una fuente muestra la ventana principal y oculta la ventana de la reunión; el botón **Volver a la reunión** de la parte superior de la ventana principal devuelve la reunión. Con **Ocultar al compartir pantalla** activado durante una reunión, la ventana principal nunca se muestra desde el briefing: la fuente se deja lista allí, recibes un mensaje y puedes abrirla después de la reunión.

Si la hoja es demasiado antigua para las respuestas, su antigüedad lo indica al pasar el cursor y el botón **Actualizar** de la parte superior destaca.

Si nada del espacio de trabajo coincide, el panel dice «Todavía no hay nada sobre esto en tu espacio de trabajo».

Un dato solo aparece si cita un pasaje que de verdad se envió al modelo, y si sus nombres y números están en ese pasaje. Cuando cambia el tema, la hoja anterior se oculta de inmediato («La hoja anterior está oculta para que las respuestas no la usen.») y se prepara una nueva.

**Las respuestas en vivo lo usan.** Cada respuesta en vivo lleva la hoja más reciente cuando tiene menos de 4 minutos y pertenece a la configuración actual del espacio de trabajo. Las respuestas nunca la esperan. El panel dice **Las respuestas usan este briefing mientras está reciente**, o **Demasiado antigua para las respuestas. Actualiza para volver a usarla.** Si cambias lo que usa la reunión, la hoja se borra.

### Cómo funciona {#how-it-works}

1. Aproximadamente cada 30 segundos de voz, NexQ busca en el espacio de trabajo **en tu PC**. Es una búsqueda por palabras clave en las reuniones pasadas del espacio de trabajo, los documentos, las carpetas de su Biblioteca ([Carpetas](workspaces.md#folder-text-search)), los puntos a tratar marcados como contexto de IA y la memoria guardada. No hace ninguna llamada al modelo.
2. Pide al modelo una hoja nueva solo cuando ha cambiado la mitad de los pasajes principales, ha cambiado el tema o haces clic en **Actualizar**, y nunca más a menudo que cada 45 segundos. Envía unos 2500 tokens de pasajes, la transcripción reciente, tu memoria guardada, las instrucciones del espacio de trabajo y las notas en vivo de la reunión, si las hay.
3. El modelo escribe la hoja en 350 tokens como máximo.

**Pausar** y **Reanudar** la pausan y la continúan, y **Actualizar** crea una hoja nueva ahora (aparece atenuado mientras se está creando una). Si se detuvo, **Empezar de nuevo** lo inicia. Un botón que ahora no puede hacer nada no se muestra. El estado se dice con palabras: **Desactivado**, **Esperando voz**, **Activado** (con «próxima actualización en 12 s» entre llamadas), **Revisando el espacio de trabajo** (hay una llamada en curso), **En pausa** o **Detenido**. Mientras todavía no hay hoja, el panel dice **Aún no hay nada que mostrar**.

### Modelo y límite {#model-and-the-limit}

**Modelo y límite** en el menú **...** del panel, o **Configuración > Notas en vivo y briefing**, definen el modelo (**Automático** indica el modelo que usa, según la [misma regla que las notas](#model-detail-and-language)) y el **Límite por reunión**: 30k, 60k, 120k (el predeterminado) o 240k tokens. Un límite nuevo se aplica de inmediato. Un briefing usa aproximadamente 60k tokens por hora de conversación, así que el valor predeterminado cubre unas dos horas.

Cuando se alcanza el límite, el briefing se pausa y dice **Límite de tokens alcanzado**, con **Seguir** (agrega la misma cantidad) o **Detener**. Si el modelo falla, el panel da el motivo y ofrece **Cambiar modelo** y, cuando puede, **Reintentar**. Nunca cambia por su cuenta a otro proveedor.

El briefing no se puede exportar, ya que solo existe para el momento en vivo.

### Qué envía el briefing {#what-the-brief-sends}

La transcripción reciente, los pasajes encontrados en el espacio de trabajo para este tema, tu memoria guardada, las instrucciones del espacio de trabajo y las notas en vivo de la reunión van al modelo que elegiste para el briefing. Solo se busca en el espacio de trabajo de la propia reunión, y en lo que también usa. El briefing nunca abre archivos por su cuenta. Los archivos que parecen secretos (nombres como `.env`, `*.key`, o que contienen `credential`, `secret`, `token` o `password`) no se indexan en primer lugar.

## La privacidad de un vistazo {#privacy-at-a-glance}

| | Notas | Briefing |
|---|-------|-------|
| Envía al modelo | Las líneas de la transcripción y las notas hasta el momento | La transcripción, pasajes del espacio de trabajo, la memoria guardada, las instrucciones del espacio de trabajo, las notas en vivo |
| Lee el espacio de trabajo | **Nunca** | Sí, solo el espacio de trabajo de la reunión y lo que usa |
| Se ejecuta | En el modelo que elijas, con tu clave o tu plan | Igual |
| Desactivado de forma predeterminada | Sí | Sí |
| Puede usar un modelo local | Sí | Sí |

## Consejos {#tips}

- **Empieza con Automático y Estándar.** Con una suscripción es el nivel rápido. Con los principales proveedores de API es un modelo pequeño una vez que se conoce la lista de tu proveedor, y con servidores locales es tu modelo activo. El panel indica el modelo antes de que actives nada, así que puedes ver cuánto va a costar.
- **Usa un modelo local para las notas** si no quieres que la conversación salga de tu PC. Puede ser más lento en una reunión larga.
- **Activa el briefing en los espacios de trabajo que tienen mucho material**, como un cliente con el que has hablado muchas veces.
- **Pulsa N antes del final** si quieres las notas hasta el último minuto. En modo automático se ejecuta de todos modos una actualización final cuando terminas la reunión. En modo manual no.

## Siguientes pasos {#next-steps}

- [Diseño de la ventana de la reunión](meeting-layout.md): coloca los paneles donde quieras
- [Espacios de trabajo](workspaces.md): lo que busca el briefing
- [Chat del espacio de trabajo](workspace-chat.md): haz preguntas después de la reunión
- [Guía de proveedores de IA](ai-providers.md): elige el modelo para las notas y el briefing
