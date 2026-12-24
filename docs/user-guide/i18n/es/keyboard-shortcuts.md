---
sourceHash: 496953d8561b
sidebarLabel: Atajos de teclado
description: Todos los atajos de teclado de NexQ: globales, de la reunión, de la superposición y del panel, con sus teclas predeterminadas y cómo cambiarlas.
---

# Atajos de teclado {#keyboard-shortcuts}

NexQ tiene tres tipos de atajos de teclado: los **atajos globales**, que funcionan aunque la aplicación no tenga el foco; los **atajos de la reunión**, que funcionan durante una reunión activa cuando la ventana de NexQ tiene el foco; y las **teclas de la superposición**, una sola tecla para cada panel de la superposición de la reunión. Todos se pueden cambiar en Configuración > Atajos (Escape, que cierra los paneles abiertos, es la única excepción). Las teclas de las tablas siguientes son las predeterminadas.

## Configuración de los atajos {#hotkey-configuration}

![Panel de configuración de los atajos](../../website/public/screenshots/docs/settings-hotkeys.webp)

Configuración > Atajos es una sola lista de todos los atajos, agrupados por lo que hacen: Reuniones, Ventanas y vista, IA y Preguntar, Privacidad y Paneles de la superposición. Cada fila tiene la acción, una descripción breve, una etiqueta que indica dónde funciona la tecla (Cualquier app, Superposición, Ventana de la reunión o En NexQ) y la propia tecla. El cuadro de búsqueda de la parte superior encuentra una acción por su nombre o por su tecla, como `ctrl+m`.

- **Cambiar una tecla**: haz clic en ella y pulsa la nueva. `Esc` cancela, y `Tab` sale sin cambiar nada. El cambio surte efecto al instante y se guarda.
- **Sin asignar**: si dos acciones se guardaron con la misma tecla (una versión anterior lo permitía), la segunda conserva su tecla predeterminada cuando está libre, y si no muestra **Sin asignar**. No cambia nada más. Haz clic en la fila para darle una tecla.
- **Restablecer**: una fila que no está en su tecla predeterminada tiene un pequeño botón de restablecer. **Restablecer todo** en el encabezado devuelve todas las teclas a su valor (los interruptores de abajo se quedan como están).
- **Dónde funciona una tecla**: una tecla para **Cualquier app** necesita Ctrl, Alt o Cmd/Win pulsadas junto con otra tecla, por ejemplo `Ctrl+Shift+H`. Una tecla para **En NexQ** es una sola tecla, con o sin modificadores; las teclas del espacio de trabajo y la tecla del Registro de desarrollo son teclas En NexQ que necesitan Ctrl, Alt o Cmd, para que no estorben al escribir. Una tecla de **Superposición** es una sola letra o número, pulsada sola.
- **Una sola comprobación de conflictos**: una tecla solo puede pertenecer a una acción. Si eliges una que ya está ocupada, NexQ dice qué acción la tiene y conserva la tecla anterior. No se pueden usar las teclas que NexQ se reserva (`Escape`, Ctrl+C y las demás teclas de edición, y `Ctrl+Shift+D`, que activa el modo de demostración, una tecla de desarrollador que no aparece en la lista).
- **Otra aplicación tiene la tecla**: si el sistema rechaza una tecla para Cualquier app porque otro programa ya la tiene, NexQ te lo dice y puedes elegir otra distinta. Si eso ocurre más tarde, al iniciarse NexQ, un aviso nombra la acción que está desactivada.
- **Interruptores**: cada tecla de Cualquier app tiene un interruptor. Desactívalo para devolver la tecla a otras aplicaciones mientras NexQ se ejecuta; la acción sigue funcionando desde los menús y los botones.

Las filas de ocultar al compartir pantalla, Ayudar desde cualquier aplicación y captura de Configuración > General muestran su tecla y un enlace **Cambiar en Atajos**: abre esta página en esa fila y la resalta un momento.

## Atajos globales {#global-shortcuts}

Estos atajos están registrados en todo el sistema y funcionan sea cual sea la aplicación que tenga el foco.

| Atajo | Acción | Descripción |
|----------|--------|-------------|
| `Ctrl+M` | Iniciar o finalizar reunión | Inicia una reunión nueva si no hay ninguna activa; termina la reunión actual si hay una en curso |
| `Ctrl+B` | Cambiar entre superposición y panel | Alterna entre el lanzador (el panel) y la ventana de superposición (la reunión). Sin ninguna reunión en curso, recupera el panel. En un editor de texto de NexQ, como el editor de puntos a tratar, pone la selección en negrita en su lugar |
| `Ctrl+,` | Abrir / cerrar Configuración | Alterna el panel de configuración |
| `Ctrl+Shift+H` | Ocultar al compartir pantalla | Activa o desactiva Ocultar al compartir pantalla |
| `Ctrl+Shift+Space` | Ayudar desde cualquier aplicación | Durante una reunión, genera la ayuda de IA sin cambiar a NexQ. Detiene una respuesta automática en curso |
| `Ctrl+Shift+S` | Capturar la pantalla en Preguntar | Durante una reunión con Claude (suscripción) u OpenCode, congela tus pantallas para que arrastres un área (`Enter` toma toda la pantalla en la que está el ratón, `Esc` o un clic derecho cancelan), luego adjunta una imagen de esa área al cuadro Preguntar, lo abre y pone el cursor ahí; pulsa Enter para enviar. En Windows, las ventanas propias de NexQ se dejan fuera de la imagen; en [macOS y Linux](#screenshots-and-screen-text-on-macos-and-linux) depende del sistema. No se usa con otros proveedores, ni con un modelo de OpenCode que no puede ver imágenes, de modo que la tecla queda libre para tus otras aplicaciones (usa ahí **Leer texto de la pantalla**) |
| `Ctrl+Shift+U` | Nota de voz | Desactivado hasta que lo actives. Graba una nota con tu micrófono y la guarda en el espacio de trabajo abierto en el panel; vuelve a pulsarlo para guardar. Consulta [Notas de voz](#voice-notes) |

**En Linux con Wayland**, **Iniciar o finalizar reunión**, **Cambiar entre superposición y panel**, **Capturar la pantalla en Preguntar** y **Nota de voz** (`Ctrl+M`, `Ctrl+B`, `Ctrl+Shift+S` y `Ctrl+Shift+U`, salvo que las hayas cambiado; Capturar solo mientras tu proveedor de IA admite imágenes, Nota de voz solo una vez que la activas) pasan por el servicio de atajos globales de tu escritorio (GNOME 48 o posterior, KDE Plasma 6), así que funcionan desde cualquier aplicación. La primera vez que se inicia NexQ, el escritorio te pide que las confirmes (ahí puedes elegir otras teclas) y recuerda tu elección. A partir de entonces el escritorio es el dueño de las teclas: Configuración > Atajos muestra la tecla que informa y te envía a los ajustes del sistema para cambiarla (GNOME: Configuración > Aplicaciones > NexQ; KDE Plasma: Preferencias del sistema > Teclado > Atajos). Desactivar una en Configuración > Atajos devuelve la tecla a otras aplicaciones; volver a activarla muestra de nuevo el diálogo del escritorio. En Wayland el escritorio retiene la tecla de Capturar también entre reuniones, cuando no hace nada en NexQ: si necesitas `Ctrl+Shift+S` en otra aplicación, por ejemplo para Guardar como, desactiva Capturar o dale otra tecla. Los demás atajos globales (Configuración, Ocultar al compartir pantalla, Ayudar desde cualquier aplicación) siguen pasando por X11 por ahora: en KDE Plasma y en X11 funcionan desde cualquier aplicación, pero en GNOME con Wayland solo mientras una aplicación X11 (una que se ejecuta a través de XWayland) tiene el foco. Los atajos de la reunión de abajo funcionan como siempre dentro de las ventanas de NexQ.

## Notas de voz {#voice-notes}

**Nota de voz** dicta una nota directamente a un espacio de trabajo, para que una idea que tienes entre reuniones quede ahí para Preguntar y para la próxima reunión. Está desactivada hasta que actives su interruptor en Configuración > Atajos.

1. Pulsa `Ctrl+Shift+U` (`Cmd+Shift+U` en un Mac) en cualquier aplicación. Una pequeña tarjeta en la parte superior de la pantalla muestra **Escuchando…**, cuánto llevas hablando y el espacio de trabajo al que va la nota: el que está abierto en el panel, o tu espacio de trabajo predeterminado. Para poner la nota en otro sitio, haz clic en el nombre del espacio de trabajo en la tarjeta y elige otro mientras hablas.
2. Habla y vuelve a pulsar la tecla (o haz clic en **Guardar** en la tarjeta). **Cancelar** descarta la nota.
3. La nota se transcribe y se guarda en la Biblioteca del espacio de trabajo, titulada con sus primeras palabras. Allí puedes editarla como cualquier otra nota.

Con un motor de voz en este PC, el texto se va obteniendo mientras hablas, así que guardar tarda solo un momento, por larga que sea la nota. Un servicio no recibe nada mientras hablas: el audio se envía una sola vez, después de **Guardar**, y una nota cancelada nunca sale del PC.

De forma predeterminada, la nota la transcribe el motor que te transcribe en las reuniones (el lado **Tú**), en el idioma de ese lado y con su micrófono. Si ese motor es un servicio para el que tienes una clave, como Deepgram o Groq, se le envía el audio de la nota, y la tarjeta muestra su nombre mientras hablas. Si no admite una grabación (Web Speech, Windows Speech, Azure, Cartesia, GigaAM), o no tiene clave o modelo, se usa en su lugar el mejor modelo de voz descargado en este PC. NexQ nunca envía una nota a un servicio que no hayas elegido. Si ninguno de los dos funciona, la tarjeta lo dice antes de grabar nada.

Puedes cambiarlo en **Notas de voz**, en Configuración > Proveedores de STT:

- **Igual que en tus reuniones** (predeterminado). La línea de debajo muestra qué motor es en este momento y adónde va el audio.
- **Mejor modelo de este PC**. El audio de tus notas nunca sale del PC.
- Uno de los motores de la lista. Si eliges un servicio, se le envía el audio de cada nota.

También puedes empezar una nota desde el panel: haz clic en el micrófono que está junto al botón **Agregar** (+) de la Biblioteca. La nota va a ese espacio de trabajo, y esto funciona incluso con la tecla desactivada. Vuelve a hacer clic en el micrófono para detener y guardar.

Si una nota no se puede transcribir o guardar, no se pierde. Lo mismo pasa con una nota de más de unos segundos en la que no se reconoció ninguna palabra. La tarjeta se queda en pantalla con el motivo: pulsa **Reintentar** (o la tecla) para volver a intentarlo, por ejemplo después de descargar un modelo o elegir otro motor, o **Descartar** para desechar la grabación. Si el problema es del motor, **Abrir ajustes** te lleva a Configuración > Proveedores de STT. NexQ no se reinicia para una actualización mientras haya una nota pendiente. Una nota que no se pudo transcribir o guardar se almacena en este PC, así que sobrevive al cierre de NexQ: su tarjeta vuelve la próxima vez que lo abras. Lo mismo ocurre con una nota que todavía estás grabando, o que todavía se está transcribiendo, cuando sales. NexQ la elimina una vez que se guarda o que la descartas.

Las notas de voz están desactivadas mientras hay una reunión en curso: la transcripción de la propia reunión necesita entonces los modelos de voz del PC. Una nota que todavía estás grabando cuando empieza una reunión se detiene y se guarda. Una nota que espera un reintento se puede ocultar con **Ocultar**; su tarjeta vuelve cuando termina la reunión. Una nota se detiene sola a los 10 minutos.

Una nota que se guarda enseguida nunca se escribe en disco como grabación: NexQ mantiene su audio en memoria hasta entonces. Algunos motores de voz de este PC necesitan cada fragmento de habla como un archivo temporal de corta duración, que se elimina justo después.


## Atajos de la reunión {#meeting-shortcuts}

Estos atajos funcionan cuando hay una reunión activa y la ventana de NexQ (el lanzador o la superposición) tiene el foco. No se activan al escribir en campos de entrada, áreas de texto o listas desplegables.

| Atajo | Acción | Modo de IA |
|----------|--------|---------|
| `Space` | Generar ayuda de IA | Ayudar: analiza la conversación y ofrece ayuda según el contexto. Detiene una respuesta automática en curso |
| `1` | Qué decir | Sugiere qué deberías decir a continuación a partir de la conversación |
| `2` | Acortar | Condensa la conversación reciente en un resumen breve |
| `3` | Seguimiento | Genera preguntas de seguimiento o puntos de debate |
| `4` | Recapitulación | Ofrece un resumen de la conversación hasta ahora |
| `5` | Preguntar | Abre el cuadro de pregunta libre para consultas de IA personalizadas |

Estas teclas de la superposición necesitan una reunión en curso. Funcionan solo como teclas sueltas (sin Ctrl, Alt, Meta ni Shift pulsadas), y cada una se puede cambiar por otra letra o número en Configuración > Atajos. `Escape` es fija, y es la única que también funciona mientras escribes en un campo de entrada.

| Atajo | Acción |
|----------|--------|
| `B` | Agregar un marcador en el punto actual de la reunión |
| `S` | Abrir o cerrar el panel de estadísticas de hablantes |
| `K` | Abrir o cerrar el panel de marcadores |
| `M` | Silenciar o reactivar tu micrófono («Tú») |
| `N` | Actualizar ahora las notas en vivo (cuando están activadas y no se están actualizando ya) |
| `Escape` | Borra las líneas de la transcripción que elegiste; si no hay ninguna elegida, cierra los paneles que abriste sobre la marcha (estadísticas de hablantes, marcadores, Registro de llamadas de IA, registro de desarrollo) |

`Ctrl+Shift+L` muestra u oculta el panel Registro de desarrollo. Como las teclas del espacio de trabajo de abajo, se puede cambiar en Configuración > Atajos.

Con líneas de la transcripción elegidas (pasa el cursor por una línea y haz clic en su círculo, o haz clic en ella con `Ctrl`; con `Shift` para un rango), las teclas Ayudar, Qué decir y Seguimiento preguntan por esas líneas en lugar de por toda la conversación, y `5` abre el cuadro de pregunta de la barra de selección. Consulta [Pregunta sobre las líneas que elijas](interview-copilot.md#ask-about-lines-you-pick).

> En el cuadro Preguntar, `Ctrl+V` adjunta una captura de pantalla copiada (suscripción a Claude, u OpenCode con un modelo que lee imágenes). `Ctrl+Shift+S` captura la pantalla por ti; consulta [Preguntar por algo en la pantalla](claude-subscription.md#asking-about-something-on-screen). Las capturas pueden incluir el video o los documentos de otras personas y van, con tu pregunta, a la empresa que está detrás del modelo que elegiste (Anthropic para Claude, o el proveedor de tu modelo de OpenCode); NexQ no las guarda.

**Leer texto de la pantalla** en Preguntar congela tus pantallas como la tecla de captura: arrastra el área que quieras (un área más pequeña deja fuera el texto que no viene al caso), o pulsa `Enter` para toda la pantalla en la que está el ratón, o `Esc` para cancelar. NexQ reconoce el texto en local, a la resolución completa de la pantalla, y solo de esa área. En Windows, las ventanas propias de NexQ se dejan fuera de lo que lee; en macOS y Linux depende del sistema (ver abajo). Funciona con todos los modelos, porque solo se envía el texto. El resultado aparece en el borrador editable (hasta 2000 caracteres; NexQ te avisa si el texto se recortó para que quepa). Revísalo antes de pulsar Enter, porque puede incluir texto de ventanas o documentos de otras personas. Enviar el borrador comparte su texto con el modelo que has elegido. El área capturada se descarta después del reconocimiento. Las capturas de pantalla, en cambio, necesitan un modelo que lea imágenes; con cualquier otro modelo, usa Leer texto de la pantalla.

> **Nota:** Las teclas numéricas (`1` a `5`) funcionan tanto con el teclado principal como con el teclado numérico. Solo se activan cuando no hay teclas modificadoras (Ctrl, Alt, Meta, Shift) pulsadas, y lo mismo vale para las demás teclas de acción.

### Capturas y texto de la pantalla en macOS y Linux {#screenshots-and-screen-text-on-macos-and-linux}

El selector funciona igual que en Windows. Lo que cambia es el permiso, si las ventanas propias de NexQ salen en la imagen y qué lee el texto:

| Sistema | Permiso | Ventanas propias de NexQ | Lee el texto |
|--------|------------|--------------------|----------------|
| macOS 14 o posterior | Grabación de pantalla | Quedan fuera | Vision de Apple, en tu Mac |
| macOS 12.3 a 13 | Grabación de pantalla | Pueden salir, salvo que **Ocultar al compartir pantalla** esté activado | Vision de Apple, en tu Mac |
| KDE Plasma 6.6 o posterior (Wayland) | Ninguno | Quedan fuera | Tesseract, en tu PC |
| GNOME y otros escritorios Wayland | El escritorio puede preguntar una vez | Pueden salir | Tesseract, en tu PC |
| X11 | Ninguno | Pueden salir | Tesseract, en tu PC |

Donde las ventanas de NexQ pueden salir, una captura de un área que está bajo la ventana de la reunión incluye tu transcripción y tus respuestas. Aparta antes la ventana, o elige un área sin ella.

**macOS:** autoriza a NexQ en **Ajustes del Sistema > Privacidad y seguridad > Grabación de pantalla**, y después ciérralo y vuelve a abrirlo: macOS aplica el permiso solo después de un reinicio. Si tras una actualización NexQ sigue diciendo que necesita el permiso aunque su interruptor esté activado, quita NexQ de esa lista, agrégalo de nuevo y vuelve a abrirlo.

**Linux:** el texto de la pantalla necesita [Tesseract](https://github.com/tesseract-ocr/tesseract). Los paquetes `.deb` y `.rpm` lo recomiendan, así que tu gestor de paquetes normalmente lo instala junto con NexQ. Con el AppImage, o si NexQ dice que falta, instálalo:

- **Ubuntu y Debian:** `sudo apt install tesseract-ocr`
- **Fedora:** `sudo dnf install tesseract`
- **openSUSE:** `sudo zypper install tesseract-ocr`
- **Arch:** `sudo pacman -S tesseract tesseract-data-eng`

Lee inglés, el idioma de NexQ y el idioma de tu sistema, cuando sus paquetes de idioma están instalados (para el alemán, `tesseract-ocr-deu` en Ubuntu, `tesseract-langpack-deu` en Fedora).

En Wayland la imagen viene del servicio de capturas de tu escritorio (`xdg-desktop-portal`). Llega como un archivo, que NexQ elimina en cuanto lo ha leído.

## Espacios de trabajo {#workspaces}

Estos funcionan en el lanzador (`Cmd` sustituye a `Ctrl` en macOS). Las teclas de abajo son las predeterminadas; cada una se puede cambiar en Configuración > Atajos.

| Atajo | Acción |
|----------|--------|
| `Ctrl+Shift+O` | Cambiar de espacio de trabajo: escribe parte de un nombre, `Up` y `Down` para moverte, `Enter` para abrirlo |
| `Ctrl+Shift+N` | Crear un espacio de trabajo nuevo |
| `Ctrl+Shift+Y` | Mostrar u ocultar la Biblioteca, cuando la ventana es demasiado estrecha para mostrarla junto al chat |

En el [chat del espacio de trabajo](workspace-chat.md), `Enter` envía la pregunta y `Shift+Enter` añade una línea.

### Moverse por el panel {#moving-around-the-dashboard}

Cada lista es una sola parada del tabulador, así que no tienes que pasar con Tab por cada reunión o archivo para saltarla. Tab aterriza en la fila que usaste por última vez.

| Atajo | Acción |
|----------|--------|
| `Up` y `Down` | Fila anterior o siguiente en la lista de espacios de trabajo, la lista de reuniones o la Biblioteca |
| `Home` y `End` | Primera o última fila |
| `Enter` | Abrir la fila |
| `Right`, tecla `Menu` o `Shift+F10` | Pasar a las acciones propias de la fila (marcar con estrella, cambiar nombre, mover, eliminar, menú); `Right` otra vez va a la siguiente |
| `Left` o `Escape` | Volver a la fila |
| `F6` y `Shift+F6` | Área siguiente o anterior: espacios de trabajo y reuniones, chat, Biblioteca, barra de estado |
| `Tab` desde la parte superior de la página | Enlaces para saltar: a los espacios de trabajo y reuniones, al chat, a la Biblioteca |

## Paneles de la ventana de la reunión {#meeting-window-panels}

Con una pestaña de panel enfocada (consulta [Diseño de la ventana de la reunión](meeting-layout.md)):

| Atajo | Acción |
|----------|--------|
| `Left` y `Right` | Pestaña anterior o siguiente |
| `Home` y `End` | Primera o última pestaña |
| `Alt+Shift+Left` y `Alt+Shift+Right` | Mover la pestaña un lugar en su fila |
| Tecla `Menu`, `Shift+F10` o `Alt+Down` | Abrir el menú Mover del panel |
| `Escape` | Cancelar un arrastre en curso |

Con un separador entre paneles enfocado:

| Atajo | Acción |
|----------|--------|
| Teclas de flecha | Cambiar el tamaño en 16 píxeles |
| `Shift` y teclas de flecha | Cambiar el tamaño en 64 píxeles |
| `Home` y `End` | Tamaño mínimo y máximo |
| `Enter` | Igualar los dos paneles |

## Panel de puntos a tratar {#talking-points-panel}

Con la nota enfocada en el panel Puntos a tratar ([Puntos a tratar](talking-points.md)):

| Atajo | Acción |
|----------|--------|
| `Space` | Reproducir o pausar el desplazamiento automático (aquí no inicia una respuesta de IA) |
| `Enter` | Marcar la línea actual, o ir al punto sugerido |
| `Backspace` | Volver adonde estabas después de un salto grande |
| `+` y `-` | Texto más grande o más pequeño |
| Flechas, `Page Up`, `Page Down`, `Home`, `End` | Desplazarte tú mismo |

En el editor: `Ctrl+B`, `Ctrl+I` y `Ctrl+U` para negrita, cursiva y subrayado, `Ctrl+Alt+1` a `3` para los títulos, `Ctrl+Shift+8` y `Ctrl+Shift+7` para las listas con viñetas y numeradas.

## Bandeja del sistema {#system-tray}

NexQ vive en la bandeja del sistema de Windows. Formas de interactuar:

| Acción | Resultado |
|--------|--------|
| Clic en el icono de la bandeja | Recupera NexQ: la superposición de la reunión durante una reunión, y si no, el panel |
| Clic central en el icono de la bandeja | Alterna el silencio del micrófono |
| Clic derecho en el icono de la bandeja | Abre el menú contextual: Abrir panel (y Mostrar superposición durante una reunión) primero, luego iniciar o detener la reunión, copia rápida, configuración y salir |

Con **Ocultar al compartir pantalla** activado, NexQ no tiene botón en la barra de tareas, así que el icono de la bandeja y `Ctrl+B` son el camino de vuelta. En macOS, al hacer clic en el icono de la barra de menús se abre el menú.

## Consejos {#tips}

- **Superposición durante las reuniones**: Usa `Ctrl+B` para mostrar la superposición siempre visible mientras tu aplicación de reuniones (Zoom, Teams, etc.) está en primer plano. La superposición es transparente y se queda por encima de las demás ventanas.
- **Ayuda de IA rápida**: Durante una reunión, pulsa `Ctrl+Shift+Space` desde cualquier aplicación (incluida tu aplicación de reuniones) para obtener una respuesta de IA al instante sin cambiar a NexQ, algo que importa cuando compartes tu pantalla. `Space` hace lo mismo mientras la ventana de NexQ tiene el foco.
- **Silencia las fuentes por separado**: Puedes silenciar el STT de «Tú» (micrófono) o de «Otros» (audio del sistema) por separado desde los controles de la superposición. Esto pausa la transcripción de esa fuente sin detener la captura de audio ni la grabación.
