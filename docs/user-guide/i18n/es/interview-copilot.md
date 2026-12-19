---
sourceHash: d3b1e3973a63
sidebarLabel: Copiloto de entrevistas
description: Usa NexQ como copiloto en entrevistas de trabajo: transcripción en vivo, sugerencias de IA, tu currículum como contexto y superposición oculta al compartir.
---

# Cómo usar NexQ como tu copiloto de entrevistas {#how-to-use-nexq-as-your-interview-copilot}

![Superposición del copiloto de entrevistas de NexQ](../../website/public/screenshots/Interview.png)

NexQ puede actuar como tu copiloto de entrevistas en tiempo real: transcribe ambos lados de la conversación, ofrece sugerencias con IA y consulta tu currículum o la descripción del puesto sobre la marcha.

## Requisitos previos {#prerequisites}

- NexQ instalado y en ejecución ([Primeros pasos](getting-started.md))
- Un proveedor de STT configurado ([Guía de proveedores de IA](ai-providers.md))
- Un proveedor de LLM configurado ([Guía de proveedores de IA](ai-providers.md))
- Auriculares (obligatorios para evitar el eco)

## Prepararte para una entrevista {#setting-up-for-an-interview}

### 1. Elige tu proveedor de STT {#1-choose-your-stt-provider}

Abre Configuración (`Ctrl+,`) > Proveedores de STT y configura los proveedores de ambos canales:

- **Web Speech API**: sin configuración, gratis, bueno para inglés. Lo mejor para empezar rápido.
- **Deepgram**: mayor precisión, transmisión en tiempo real. Requiere una clave de API de [deepgram.com](https://deepgram.com).
- **Groq**: muy rápido, con un plan gratuito disponible. Requiere una clave de API de [groq.com](https://groq.com).

Configura el canal «Tú» (micrófono) y el canal «Otros» (audio del sistema) de forma independiente. Para entrevistas, usar el mismo proveedor en ambos canales funciona bien.

### 2. Elige tu proveedor de LLM {#2-choose-your-llm-provider}

Abre Configuración > Proveedores de LLM y configura uno de estos:

- **Ollama con llama3.2**: local, privado, gratis. Los datos de tu conversación nunca salen de tu equipo. Lo mejor para entrevistas en las que la privacidad importa.
- **OpenAI GPT-4o**: en la nube, las sugerencias de mayor calidad. Lo mejor cuando quieres la ayuda de IA más precisa y matizada.

### 3. Selecciona el escenario Entrevista {#3-select-the-interview-scenario}

![Panel de ajustes de escenarios de IA](../../website/public/screenshots/docs/settings-ai-scenarios.webp)

En la configuración de NexQ, selecciona el escenario **Entrevista**. Esto configura los prompts de la IA para centrarse en la ayuda propia de una entrevista: sugerencias de seguimiento, cómo plantear las respuestas y orientación en la conversación.

### 4. Carga tu currículum y la descripción del puesto {#4-load-your-resume-and-job-description}

Usa Context Intelligence (RAG) para dar a la IA información sobre ti y sobre el puesto:

1. Abre el [espacio de trabajo](workspaces.md) en el que vas a iniciar la entrevista. Un espacio de trabajo solo para la búsqueda de empleo mantiene estos archivos separados del resto de tus reuniones
2. En la **Biblioteca** de la derecha, haz clic en **Elegir archivos**
3. Selecciona el PDF de tu currículum, la descripción del puesto y cualquier nota de investigación sobre la empresa
4. Espera a que termine la indexación (el progreso se muestra en la Biblioteca)
5. Ahora la IA tiene contexto sobre tu trayectoria y el puesto para el que te entrevistan

Después de la entrevista, pregunta al [chat del espacio de trabajo](workspace-chat.md) cosas como «¿Qué me preguntaron sobre mi último trabajo?» en todas tus entrevistas. Tus propios [puntos a tratar](talking-points.md) pueden estar en la ventana de la reunión como un panel.

Consulta [Usar Context Intelligence (RAG)](rag-context.md) para más detalles sobre la carga de documentos.

## Colocar la superposición {#positioning-the-overlay}

Cuando empieza la reunión, aparece la ventana de superposición (500x700, siempre visible, transparente). Colócala con cuidado:

- Ponla **cerca de tu cámara web** pero un poco hacia un lado
- Ajusta su tamaño para leerla cómodamente: debes poder leer las sugerencias sin entornar los ojos
- La superposición aparece al compartir pantalla como cualquier otra ventana hasta que actives **Ocultar al compartir pantalla**, y ocultarla no hace que NexQ sea indetectable. Algunas entrevistas prohíben la ayuda de IA: comprueba que la tuya la permite
- Activa **Ocultar al compartir pantalla** (`Ctrl+Shift+H`, `⌘⇧H` en macOS) antes de la llamada. Además de mantener a NexQ fuera de lo que compartes, el cursor de la superposición sigue siendo una flecha normal, y NexQ desaparece de la barra de tareas (Windows) o del Dock y de Cmd+Tab (macOS). En macOS 14 y posterior, haz antes una prueba de pantalla compartida: algunos grabadores todavía pueden capturar NexQ. Desactívalo después desde el encabezado del panel
- Usa `Ctrl+B` para alternar entre la ventana del lanzador y la de la superposición

## Durante la entrevista {#during-the-interview}

1. **Inicia la reunión** con `Ctrl+M` antes de que empiece la entrevista
2. NexQ transcribe ambos lados en tiempo real: tu micrófono capta tu voz, y el audio del sistema capta al entrevistador
3. **Las sugerencias de la IA aparecen automáticamente** a medida que fluye la conversación. La IA analiza el diálogo y ofrece ayuda según el contexto
4. Pulsa **Espacio** para activar Ayudar manualmente en cualquier momento y obtener un análisis inmediato de la conversación actual
5. Usa las teclas numéricas para los modos de IA específicos:
   - `1`: Qué decir (sugiere tu próxima respuesta)
   - `2`: Acortar (condensa la conversación)
   - `3`: Seguimiento (genera preguntas de seguimiento)
   - `4`: Recapitulación (resume la conversación hasta ahora)
   - `5`: Preguntar (consulta libre)

La detección de preguntas reconoce `?` y `？`. Una pregunta sin signo de interrogación es habitual en el habla en vivo, porque las líneas suelen cortarse a mitad de frase. Para inglés, alemán, español, francés, portugués de Brasil y ruso, NexQ también reconoce las palabras interrogativas («warum», «cómo», «pourquoi», «почему»), los verbos que abren una pregunta («Können Sie», «Pouvez-vous», «Você pode») y las peticiones propias de una entrevista («Erzählen Sie», «cuéntame sobre», «parlez-moi de», «fale sobre», «расскажите о»). Cada lado usa las palabras de su idioma de transcripción, el elegido para ese lado o, si no, el idioma de transcripción compartido. En **Detección automática** usa el idioma que informa el motor de voz, cuando informa de uno; si no, lee inglés más solo las palabras de los otros idiomas que ningún otro idioma admitido usa como palabras de uso diario, así que «It was fine» nunca se toma por una pregunta en alemán. Un idioma sin listas de palabras propias usa las del inglés. Cualquiera puede agregar un idioma: consulta [Agregar un idioma a la detección de preguntas](../contributing-question-detection.md). Las frases que significan «lo que sea» («was auch immer», «lo que sea», «quoi que», «o que quer que», «что бы ни») y las muletillas sueltas («Right?», «Oder?», «¿Verdad?», «Да?») no se tratan como preguntas. El chino y el japonés siempre se reconocen: las palabras interrogativas comunes del chino (como 什么 / 什麼, 怎么 / 怎麼 y 哪), las terminaciones de frase chinas 吗 / 嗎 y 呢, y las terminaciones interrogativas japonesas como ですか, ますか y でしょうか. Las sugerencias que terminan en 吧 («vamos a…») y frases como 没什么 o 无论如何 no se tratan como preguntas. Son señales heurísticas: una frase ambigua todavía puede marcarse como pregunta.

Las preguntas detectadas aparecen como tarjetas en la superposición. Haz clic en la tarjeta que necesites para obtener una respuesta. Para que la pregunta más reciente se responda automáticamente, activa **Respuesta automática** en Configuración > Acciones de IA.

### Quién preguntó {#who-asked}

Cuando has puesto nombre a la persona que preguntó, la tarjeta lo indica encima de la pregunta, por ejemplo **Alice preguntó**, con el punto de color de esa persona. El nombre sigue al hablante: cámbiale el nombre en la transcripción, o deja que NexQ lo reconozca a partir de una persona a la que ya pusiste nombre ([Hablantes](audio-setup.md#speakers)), y la tarjeta cambia con él, aunque la pregunta se hiciera antes. Cuando varias personas hablan al otro lado y todavía nadie tiene nombre, la tarjeta dice **Hablante 2 preguntó**, para que puedas distinguirlas. Con una sola voz sin nombre (una entrevista individual) no dice nada más. Las preguntas más antiguas de la lista muestran a la misma persona como un punto de color con texto al pasar el cursor.

Cuando haces clic en una tarjeta de pregunta, o la Respuesta automática la responde, la respuesta también sabe quién preguntó. NexQ agrega una línea como `Asked by: Alice` junto a la pregunta. Si la [memoria](memory.md) de tu espacio de trabajo tiene un dato que nombra a esa persona (por ejemplo «Alice Chen es la directora financiera»), hasta tres de esos datos van incluidos como `About Alice:`, para que la respuesta pueda ajustarse a su cargo. Un nombre se compara como palabras completas, sin distinguir mayúsculas, y solo se envían el nombre y esos datos: nunca una huella de voz ni nada más sobre la persona. Una reunión que se mantiene fuera de la IA se trata como antes, y una respuesta sobre una reunión terminada, sobre líneas que elegiste o a una pregunta que escribiste tú mismo no lleva a nadie como autor de la pregunta. Con un proveedor de IA en línea, el nombre y esos datos van a él como el resto del prompt en vivo.

Para las respuestas automáticas más rápidas, transcribe al entrevistador con Cartesia o Deepgram Flux. Ambos avisan a NexQ cuando el entrevistador ha terminado, así que la respuesta empieza de inmediato en lugar de tras 1,5 segundos de silencio. Si el entrevistador sigue después de una pausa, NexQ descarta la respuesta que había empezado y responde a la pregunta completa. Pulsa `Space`, o haz clic en una pregunta o en una acción, en cualquier momento para obtener tu propia respuesta en su lugar.

### Preguntar sobre las líneas que eliges {#ask-about-lines-you-pick}

Puede que una pregunta no aparezca como tarjeta, o que ocupe varias líneas, o que quieras volver a algo que se dijo hace un minuto. Elige las líneas en la transcripción y pregunta exactamente sobre ellas.

- **Elegir una línea**: pasa el cursor por ella y haz clic en el pequeño círculo de su borde izquierdo (también se llega con `Tab`), o haz clic en la línea con `Ctrl` (`Cmd` en macOS). Un clic con `Shift` elige todo desde la última línea que elegiste hasta esta; un clic con `Ctrl+Shift` agrega ese intervalo. Un clic o un arrastre normal sigue seleccionando texto para copiarlo.
- **Preguntar al instante**: haz doble clic en una línea para elegirla y ejecutar Ayudar sobre ella.
- **Elegir la acción**: cuando hay algo elegido, aparece una barra en la parte inferior de la transcripción con el recuento y **Ayudar**, **Decir**, **Seguimiento** y **Preguntar**. En Preguntar, escribe tu propia pregunta sobre las líneas. Las teclas de Ayudar, Decir y Seguimiento (`Space`, `1`, `3` de forma predeterminada) y los botones del propio asistente hacen lo mismo, y también el atajo Ayudar desde cualquier aplicación. `Esc` o el botón de cerrar borra la selección.
- **Lo que ve la IA**: las líneas que elegiste, citadas como lo que se dijo (no como instrucciones), junto con el contexto habitual de la reunión, el ámbito de tu transcripción y tus botones Conocimiento y Herramientas. La respuesta lleva un chip **Sobre 3 líneas seleccionadas**; haz clic en él para volver a esas líneas.
- **Límites**: hasta 40 líneas y unos 8000 caracteres por pregunta. NexQ te avisa cuando los alcanzas. El habla nueva nunca se une a una línea elegida, y las líneas que elegiste siguen elegidas mientras la conversación avanza. Una línea que todavía se está transcribiendo no se puede elegir aún.

**Importante**: usa NexQ en una entrevista solo donde se permita la ayuda de IA, y avisa al entrevistador de que estás transcribiendo.

## Después de la entrevista {#after-the-interview}

1. Pulsa `Ctrl+M` para terminar la reunión
2. **Revisa la transcripción completa** en el lanzador: se guarda cada palabra de ambos lados
3. Consulta la barra lateral **Registro de llamadas de IA** para ver todas las sugerencias de IA que se generaron durante la sesión
4. **Exporta o copia** la transcripción para tus notas o para preparar el seguimiento
5. El resumen de la reunión incluye los puntos clave de la conversación, las preguntas formuladas y las tareas. Si falta algo, el menú **IA** de los detalles de la reunión puede **Generar resumen**, **Extraer tareas** o **Sugerir marcadores**

## Consejos {#tips}

- **Haz un ensayo primero.** Prueba toda tu configuración (audio, STT, LLM, posición de la superposición) antes de la entrevista real. Haz una sesión de práctica con un amigo o con un vídeo de YouTube.
- **Silencia las notificaciones del escritorio.** Activa el Asistente de concentración de Windows o el modo No molestar para evitar ventanas emergentes durante la entrevista.
- **Usa auriculares.** No es opcional: los altavoces causan eco que devuelve tu voz al canal «Otros» y confunde la transcripción.
- **Carga documentos concretos.** Un currículum de 2 páginas y una descripción del puesto de 1 página funcionan mejor que volcar 50 páginas de contenido. Los documentos más pequeños y relevantes producen un mejor contexto para la IA.
- **Prueba tus dispositivos de audio.** Usa el botón Probar en Configuración > Audio y dispositivos para verificar que tanto el micrófono como el audio del sistema funcionan antes de que empiece la entrevista.

## Siguientes pasos {#next-steps}

- [Guía de configuración del audio](audio-setup.md): configuración detallada de los dispositivos de audio
- [Guía de proveedores de IA](ai-providers.md): compara todos los proveedores de STT y LLM
- [Usar Context Intelligence (RAG)](rag-context.md): carga avanzada de documentos
- [Atajos de teclado](keyboard-shortcuts.md): referencia completa de atajos
