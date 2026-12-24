---
sourceHash: b1e093ea69c5
sidebarLabel: Suscripción a Claude
description: Usa tu suscripción a Claude Pro o Max en NexQ sin clave de API: configuración, modelos Rápido y Profundo, capturas de pantalla, sesiones y privacidad.
---

# Usar tu suscripción a Claude (beta) {#using-your-claude-subscription-beta}

NexQ puede usar tu propia suscripción a Claude (Pro o Max) como proveedor de IA, sin clave de API. NexQ inicia la herramienta oficial de línea de comandos `claude` instalada en tu PC y habla con ella de forma local.

> **Beta.** Usa tu propio inicio de sesión de Claude en este PC. NexQ nunca ve tus credenciales.

## Configuración {#setup}

1. **Instala Claude Code.** Sigue las instrucciones oficiales en [code.claude.com/docs/en/setup](https://code.claude.com/docs/en/setup). NexQ encuentra el comando `claude` automáticamente una vez instalado.
2. **Inicia sesión, en tu propia terminal.** Abre una terminal, ejecuta `claude` e inicia sesión con tu cuenta de Claude cuando te lo pida (`/login`). Solo tienes que hacerlo una vez.
3. **Elige Claude en NexQ.** Abre Configuración (`Ctrl+,`) > Proveedores de LLM > **Suscripción (CLI local)** > **Claude**, y haz clic en **Comprobar conexión**. Un punto verde muestra la ruta detectada, la versión y la cuenta con la que has iniciado sesión.

Si NexQ indica que no has iniciado sesión, haz clic en **Abrir terminal para iniciar sesión**. Se abre una ventana de terminal normal con `claude` en ejecución. Inicias sesión allí, no dentro de NexQ.

## Modelos Rápido y Profundo {#fast-and-deep-models}

Eliges un modelo y un nivel de esfuerzo para dos tipos de trabajo:

| Nivel | Se usa para | Predeterminado |
|------|----------|---------|
| **Rápido** | Respuestas en vivo durante la reunión: Ayudar, Qué decir, Acortar, Seguimiento, Preguntar | Haiku · Bajo |
| **Profundo** | Recapitulación y trabajo sobre reuniones pasadas: resúmenes, tareas, Preguntar sobre esta reunión | Sonnet · Medio |

Haiku es el más rápido y el que menos gasta de tus límites de uso. Sonnet razona con más cuidado. Puedes elegir cualquier modelo disponible (Haiku, Sonnet, Opus, Fable) y un nivel de esfuerzo más alto para cualquiera de los dos niveles, a costa de respuestas más lentas y más uso. Los cambios se aplican a la próxima sesión; una sesión en curso muestra «Se aplica a la próxima sesión».

Cada nivel tiene además un interruptor de **Pensamiento extendido**. Con el pensamiento desactivado (el valor predeterminado de Rápido), Claude responde de inmediato: las primeras palabras suelen llegar en menos de un segundo. Con el pensamiento activado (el valor predeterminado de Profundo), razona antes de responder, lo que ayuda con las solicitudes más difíciles pero tarda más y gasta más de tus límites.

## Elegir qué mira la IA {#choosing-what-the-ai-looks-at}

El **chip de ámbito de la transcripción**, junto a los botones de acción en la vista de la reunión, define sobre qué parte de la transcripción trabaja una acción: el valor predeterminado de la propia acción, todo lo dicho desde la última respuesta, desde la última respuesta de la misma acción, los últimos 2, 5, 10 o 15 minutos (o un número personalizado), o toda la reunión. Activa **Mantener para las próximas acciones** para conservar tu elección; si no, vuelve al valor predeterminado después de una acción. Una sesión de Claude ya contiene toda la reunión, así que cada solicitud envía solo la transcripción nueva desde la anterior, más una nota sobre el ámbito que elegiste.

## Preguntar sobre algo que está en la pantalla {#asking-about-something-on-screen}

Cuando lo que necesitas solo se ve en la pantalla (un ejercicio, una pregunta en un chat o en una diapositiva, un diagrama), envía una imagen en lugar de volver a escribirlo:

1. Copia una captura de pantalla solo de la parte que necesitas, por ejemplo con `Win+Shift+S`.
2. Abre **Preguntar** en la vista de la reunión.
3. Pulsa `Ctrl+V` en el cuadro de Preguntar. La imagen aparece como una pequeña miniatura.
4. Pulsa Enter.

**O captura una zona de la pantalla con una sola tecla.** Durante una reunión, pulsa `Ctrl+Shift+S` desde cualquier aplicación, o haz clic en el botón de la cámara del cuadro de Preguntar. Tus pantallas se congelan y se atenúan, con un selector por monitor, así que funciona con la reunión en un segundo monitor:

- **Arrastra** un rectángulo en cualquier pantalla. Se muestra sin atenuar con su tamaño en píxeles, y al soltar se captura.
- **Enter** captura la pantalla completa en la que está el puntero del ratón.
- **Esc**, un clic derecho o 60 segundos sin respuesta cancelan. No se captura nada y el cuadro de Preguntar queda como estaba.
- Un arrastre de menos de unos 8 por 8 píxeles se ignora, para que un clic accidental no capture nada.

Después, NexQ muestra la superposición, abre el cuadro de Preguntar, adjunta la imagen de la zona y pone el cursor en el cuadro de Preguntar; pulsa Enter para enviar. No se envía nada hasta que lo hagas. Cambia la tecla en Configuración > Atajos. Al terminar la reunión se cierra cualquier selector abierto.

- Las capturas de pantalla necesitan un modelo que lea imágenes (**Claude (suscripción)**, u OpenCode con un modelo con visión). Con cualquier otro modelo, el botón de captura del cuadro de Preguntar aparece atenuado y te dice por qué, y `Ctrl+Shift+S` queda libre para tus otras aplicaciones (Configuración explica por qué el atajo está desactivado). Usa **Leer texto de la pantalla** en su lugar.
- En Windows, las propias ventanas de NexQ no salen en la imagen, tengas o no activado **Ocultar al compartir pantalla**. No se ocultan ni se mueven: durante el instante en que se copian las pantallas para el selector, se le indica a Windows que las omita, y después vuelve su ajuste habitual. Las ventanas del selector sí siguen **Ocultar al compartir pantalla**, como cualquier otra ventana de NexQ. En macOS y Linux [depende del sistema](keyboard-shortcuts.md#screenshots-and-screen-text-on-macos-and-linux), y macOS pide antes un permiso.
- Si la captura falla (por ejemplo, porque la pantalla está bloqueada o muestra un vídeo protegido), un mensaje breve lo indica.
- Puedes adjuntar hasta 3 imágenes (PNG, JPEG, GIF o WebP). NexQ reduce las grandes antes de enviarlas, así que una captura de pantalla completa funciona. Haz clic en la **x** de una miniatura para quitarla.
- Con el cuadro vacío, la propia imagen es la pregunta: Claude la lee y responde o la resuelve, en lugar de describirla.
- Funciona con **Claude (suscripción)** y con **OpenCode** cuando su modelo Rápido lee imágenes (un modelo que no puede está marcado como «solo texto» en la lista, y NexQ rechaza la imagen). Con otro proveedor, NexQ no adjunta la imagen y te dice qué proveedores admiten imágenes. Cuando Claude no está disponible y NexQ respondería con el proveedor de respaldo, te pide que lo intentes de nuevo o quites la imagen, en lugar de responder sin ella.
- Si el envío falla, tu texto y tus imágenes se quedan en el cuadro de Preguntar para que puedas enviarlos de nuevo.
- Las imágenes no se reenvían si NexQ tiene que reiniciar la sesión de Claude; solo se reenvía el texto.

## Cómo funcionan las sesiones {#how-sessions-work}

NexQ mantiene abierta una sesión de Claude y le envía solo lo que es nuevo, así las respuestas siguen siendo rápidas y no gastas en reenviar toda la reunión cada vez.

- **Reunión en vivo.** Al iniciar una reunión, NexQ inicia en segundo plano una sesión Rápido. Contiene el prompt de tu escenario, tus instrucciones personalizadas y tus documentos de contexto (hasta unos 100 000 tokens; por encima de eso, NexQ recurre a la búsqueda normal de documentos para cada pregunta). Cada vez que usas una acción de IA, NexQ envía solo la transcripción desde tu solicitud anterior más la pregunta. El pie muestra «Sesión lista» cuando ya está preparada. La recapitulación usa una sesión Profundo aparte, que se inicia la primera vez que la usas. Las sesiones se cierran cuando termina la reunión.
- **Reunión pasada.** Al abrir una reunión pasada se inicia una sesión Profundo con la transcripción ya cargada (hablantes y marcas de tiempo) y el resumen, si lo hay. Los documentos de contexto no se incluyen. La sesión se cierra cuando sales de la reunión o tras 15 minutos de inactividad. Al volver a abrirla se reinicia rápidamente.
- **Preguntar sobre esta reunión.** En una reunión pasada, la pestaña **Preguntar** te permite conversar con la reunión. Las preguntas y las respuestas se guardan con la reunión, se restauran cuando la vuelves a abrir y aparecen en el Registro de IA, así que las preguntas de seguimiento conservan su contexto.
- **Otros usos.** Lo que no está ligado a una reunión (como la traducción con LLM y la prueba de tu base de conocimiento) usa su propia sesión Rápido pequeña, de modo que nunca se mezcla con una reunión.

Algunas opciones por acción no se aplican en el modo Claude (ventana de transcripción, temperatura, búsqueda web), porque la sesión ya contiene toda la reunión. Aparecen desactivadas con «No se usa con Claude CLI» en los ajustes de Acciones de IA.

## Si Claude no está disponible {#if-claude-is-unavailable}

Si Claude no puede responder (no está instalado, la sesión está cerrada, se alcanzó un límite de uso o se bloquea una y otra vez), NexQ cambia a tu **proveedor de respaldo** y muestra un aviso como «Claude no está disponible (sin sesión): se usa Groq». Elige el proveedor de respaldo en el mismo grupo de ajustes; de forma predeterminada es el último proveedor de API o de Ollama que usaste, o ninguno. Mientras Claude no está disponible, NexQ lo comprueba de nuevo cada minuto y vuelve a él cuando está en buen estado. Tras un límite de uso o de velocidad, espera unos 15 minutos antes de volver a comprobarlo.

## Indicador de uso {#usage-indicator}

Al pasar el cursor por el chip de Claude del pie se muestran los modelos, el número de solicitudes de esta reunión, cuándo se hizo la última y cuánto tardó, el tiempo medio de respuesta y de las primeras palabras, los tokens de entrada (incluida la entrada en caché) y de salida (incluido el pensamiento), y el coste que informa Claude. El encabezado del Registro de IA muestra los mismos totales, y cada entrada del registro muestra los tokens y el coste reales de esa solicitud. Tómalo como una **estimación**: con un inicio de sesión de suscripción está incluido en tu plan, y Claude no expone tu cuota restante real, así que NexQ no puede mostrarla. Si Claude informa de un límite de uso o de velocidad, NexQ te avisa y usa el proveedor de respaldo.

## Fuentes personales {#personal-sources}

Deja que la IA consulte tus propias notas y herramientas mientras te responde. Abre **Configuración > Fuentes personales**, o agrégalas desde la **Biblioteca** de un [espacio de trabajo](workspaces.md). Ambas usan la misma lista. Una reunión o un [chat del espacio de trabajo](workspace-chat.md) solo usa las carpetas y herramientas que pertenecen a su espacio de trabajo (más General, cuando el espacio de trabajo también lo usa, y los espacios de trabajo que elegiste usar también para una reunión), y una carpeta o herramienta desactivada en Configuración queda desactivada en todas partes. Las herramientas funcionan solo con los proveedores de suscripción. Con un proveedor de API o local, las respuestas de una reunión siguen usando los documentos y las notas del espacio de trabajo, y NexQ busca en sus carpetas y envía los pasajes que mejor coinciden ([Proveedores de IA](ai-providers.md)).

- **Carpetas de notas.** Agrega una carpeta de archivos `.md`, como una bóveda de Obsidian. La IA puede buscar en ella y leerla, pero nunca cambiarla. Se rechaza una carpeta que contenga toda tu carpeta de usuario, tus archivos de inicio de sesión de Claude o los archivos privados de NexQ.
- **Herramientas (servidores MCP).** Elige **Agregar servidor**, pega el JSON de `mcpServers` del README del servidor (o rellena un formulario, o importa un servidor desde Claude Code). NexQ comprueba el nuevo servidor al instante y muestra sus herramientas, para que puedas verlas antes de activarlo. Cada herramienta tiene su propio interruptor; las herramientas cuyo nombre sugiere que cambian algo (agregar, enviar, editar, eliminar) empiezan desactivadas.
- **Por respuesta.** En una reunión y en el chat de una reunión pasada, los botones **Conocimiento** y **Herramientas** deciden qué puede usar la respuesta que pides del espacio de trabajo de esa reunión. **Conocimiento** es su Biblioteca: documentos, notas y carpetas, y funciona con todos los proveedores. **Herramientas** son sus servidores de herramientas y necesitan una suscripción. Conocimiento empieza activado en cada reunión. Herramientas empieza desactivado hasta que lo actives. Un botón desactivado deja fuera de la respuesta todo lo de su tipo. Pasa el cursor por un botón para ver qué cubre. Las respuestas automáticas (resúmenes, tareas) nunca usan tus carpetas ni tus herramientas. Consultar fuentes puede agregar unos segundos.
- **Enlaces en las respuestas.** Un enlace en una respuesta nunca se abre solo. Al hacer clic se muestra la dirección completa, y tu navegador se abre solo después de que lo confirmes.

### Si falla la comprobación de un servidor {#if-a-servers-check-fails}

La tarjeta muestra el motivo, además del último mensaje del propio servidor cuando lo tiene.

| Lo que ves | Qué significa y qué hacer |
|---|---|
| «No pudo iniciar npx: ...» | El comando no está instalado o no se encuentra. Los servidores escritos como `npx ...` necesitan [Node.js](https://nodejs.org/); `uvx ...` necesita [uv](https://docs.astral.sh/uv/). Instálalo, abre un NexQ nuevo para que vea el PATH actualizado y vuelve a usar Comprobar. |
| «El servidor no se pudo iniciar» y «Se detuvo enseguida (código de salida N). Su último mensaje: ...» | El servidor arrancó y se cerró. Lee el mensaje: normalmente falta una clave o es incorrecta, o hay una ruta o un argumento equivocado. Edita el servidor (el lápiz de su tarjeta) y vuelve a usar Comprobar. |
| «El servidor no respondió a tiempo» | La primera ejecución de un servidor `npx` o `uvx` lo descarga, y eso puede tardar cerca de un minuto. Comprobar espera hasta 60 segundos; vuelve a usar Comprobar cuando termine la descarga. Las respuestas de una reunión esperan solo 20 segundos, así que usa Comprobar una vez con un servidor nuevo antes de contar con él. |
| «El servidor respondió 401 Unauthorized» (o 403) en un servidor con URL | La dirección o el valor del encabezado (por ejemplo, un token) es incorrecto o ha caducado. |
| «Requiere iniciar sesión, aún no se admite» | El servidor quiere un inicio de sesión OAuth en un navegador. NexQ todavía no lo admite; solo funcionan los servidores que aceptan una clave o un token en un encabezado o una variable. |

En Windows, escribe el servidor exactamente como lo hace su README, por ejemplo `{"command":"npx","args":["-y","some-package"]}`: la herramienta de Claude que ejecuta NexQ encuentra `npx` por sí sola, y la comprobación de NexQ también. `{"command":"cmd","args":["/c","npx","-y","some-package"]}` también funciona. Los valores secretos (claves, tokens) se guardan en el almacén de credenciales de Windows, no en el archivo de ajustes de NexQ.

## Privacidad {#privacy}

- NexQ nunca lee tu carpeta `~/.claude`, tus credenciales ni ningún token. El inicio de sesión se hace solo en la propia herramienta de Claude.
- NexQ ejecuta el programa `claude` sin modificar, con todas las herramientas desactivadas, en una carpeta privada vacía. Claude no puede leer tus archivos, ejecutar comandos ni navegar en nombre de NexQ. La única excepción son las carpetas de notas y los servidores de herramientas que agregas en [Fuentes personales](#personal-sources): una sesión que puede usarlos puede leer esas carpetas y llamar a las herramientas que activaste, nada más. Lo que lee allí va a Anthropic igual que la transcripción.
- Las variables de entorno de la API de Claude (como `ANTHROPIC_API_KEY`) se eliminan del proceso, así que NexQ nunca pasa una clave de API a Claude. La sesión usa la cuenta con la que iniciaste sesión: si ese inicio de sesión factura a una cuenta de API en lugar de a un plan Pro o Max, Configuración y el pie muestran «Este inicio de sesión de Claude factura a una cuenta de API, no a tu suscripción.» (en ámbar, nunca «Conectado»). Sigue funcionando, a precios de API; inicia sesión con tu cuenta de Claude para usar tu suscripción en su lugar.
- Las imágenes que pegas o capturas en Preguntar van con tu pregunta, igual que la transcripción, a la empresa que está detrás del modelo que elegiste (Anthropic para Claude, o el proveedor de tu modelo de OpenCode). Una captura de pantalla puede incluir el vídeo o los documentos de otras personas. NexQ no las guarda; el Registro de IA conserva solo el texto.
- La transcripción y el texto de contexto que envías los procesa Anthropic según las condiciones de tu cuenta de Claude, como cualquier conversación con Claude. Elige un proveedor local (Ollama, Whisper local) si el audio y el texto deben quedarse en tu equipo.

## Solución de problemas {#troubleshooting}

| Problema | Solución |
|---------|-----|
| «No se encontró Claude» | Instala Claude Code ([guía de instalación](https://code.claude.com/docs/en/setup)) y haz clic en **Comprobar conexión**. |
| «Se encontró una instalación de Claude Code con npm» | NexQ necesita el instalador nativo (`claude.exe`), no el paquete de npm. Instálalo desde la [guía de instalación](https://code.claude.com/docs/en/setup). |
| «Cuenta de API» | Tu inicio de sesión de Claude es de API (Console). Ejecuta `claude` y luego `/login` con tu cuenta de Claude. |
| «Sin iniciar sesión» | Haz clic en **Abrir terminal para iniciar sesión**, inicia sesión y vuelve a comprobar. |
| Primera respuesta lenta | La primera respuesta de una sesión es más lenta mientras se prepara; las siguientes son más rápidas. |
| Límite de uso o de velocidad | Espera a que se restablezca tu límite, o usa el proveedor de respaldo. |

Consulta también: [Cómo elegir proveedores de IA](ai-providers.md), [Guía de configuración](configuration.md), [Solución de problemas](troubleshooting.md).
