---
sourceHash: a33b8721d922
sidebarLabel: Agregar desde una grabación
description: Convierte una grabación del teléfono, una nota de voz o un vídeo en una reunión de NexQ con transcripción, hablantes y resumen. Formatos admitidos y límites.
---

# Agregar una reunión desde una grabación {#add-a-meeting-from-a-recording}

Una grabación de tu teléfono, de una aplicación de notas de voz o el archivo de grabación de una videollamada puede convertirse en una reunión pasada en NexQ. Tiene transcripción, hablantes, resumen y el audio, como una reunión que hiciste en NexQ. Después puedes buscar en ella, preguntar sobre ella en el [chat del espacio de trabajo](workspace-chat.md) y editarla.

## Agregar una grabación {#add-a-recording}

Hay dos formas de empezar:

- **Agregar grabación** en la lista de reuniones de un espacio de trabajo. Abre **Agregar una reunión desde una grabación**.
- **Suelta un archivo** en la ventana de NexQ. Un archivo de audio o de vídeo abre el mismo diálogo con ese archivo ya elegido. Si sueltas varios, se abre el primero y NexQ indica que agregues los demás después. Los documentos que sueltas siguen yendo a la [Biblioteca](library.md) del espacio de trabajo.

En el diálogo:

1. Usa **Elegir una grabación** o la que soltaste. NexQ muestra su duración, formato y tamaño.
2. Define el **Título** (opcional: si lo dejas vacío se usa el nombre del archivo) y **Grabada el**. La fecha sale de los metadatos del propio archivo o, si no, de la última vez que se guardó el archivo. Cámbiala si sabes la correcta. Una fecha con más de un día en el futuro se rechaza.
3. Elige el **Espacio de trabajo** (se elige el que tienes abierto) y el **Idioma** de la grabación. Empieza en tu idioma de transcripción, o en **Detección automática**.
4. En **Transcribir con**, elige quién la transcribe. Haz clic en **Agregar reunión**.

Cada importación crea una reunión nueva. Una grabación nunca se agrega a una reunión que ya tienes. Para transcribir de nuevo la grabación de una reunión guardada, consulta [Versiones de la transcripción](transcript-versions.md).

## Qué lee {#what-it-reads}

NexQ lee WAV, MP3, AAC y M4A, ALAC, FLAC, Ogg Vorbis y Opus, y el audio de los archivos de vídeo MP4, MKV y WebM (la primera pista de audio). El selector de archivos también muestra algunas otras extensiones, como WMA y AMR. Si un archivo no se puede leer, NexQ dice qué puede leer.

Un archivo en un recurso compartido de red se rechaza («Elige un archivo de una unidad de este PC, no de un recurso de red ni de una ruta de dispositivo.»). Para importarlo, cópialo a este PC o asigna primero el recurso compartido a una letra de unidad.

La grabación más larga admitida es de **6 horas**. No hay límite para el tamaño del archivo, solo para su duración. Una más larga se rechaza con un mensaje.

## Quién la transcribe {#who-transcribes-it}

El diálogo muestra todos los motores que pueden aceptar un archivo. Los servicios que solo funcionan en vivo, como Web Speech, Windows Speech, Azure y Cartesia, no aparecen.

| Motor | Adónde va el audio | Hablantes |
|---|---|---|
| **Deepgram** (nova-3, a menos que elijas otro modelo en Configuración) | Se envía a Deepgram | Se distinguen: «Hablante 1», «Hablante 2» |
| **Groq** Whisper | Se envía a Groq | Un solo hablante al principio (ver abajo) |
| **OpenAI** Whisper, o tu propio servidor compatible con Whisper | Se envía a OpenAI, o a tu servidor | Un solo hablante al principio (ver abajo) |
| **Un modelo en este PC**: Whisper (whisper.cpp), Parakeet, los modelos de streaming de ORT, sherpa-onnx | Se queda en este PC | Un solo hablante al principio (ver abajo) |

Cada fila indica si el audio se queda en este PC o se envía fuera, y una nota bajo la lista lo repite cuando eliges un motor en la nube. Un motor en la nube necesita su clave en Configuración; uno local necesita su modelo descargado. Una fila que no se puede usar dice por qué, por ejemplo **Agrega tu clave de Deepgram en Configuración, Proveedores de STT.** Un modelo local que no cubre el idioma que elegiste también aparece atenuado («No cubre francés: este modelo solo admite inglés»). Algunos modelos de sherpa-onnx, como SenseVoice, necesitan además el programa de voz sin conexión, que descargas en Configuración.

NexQ te sugiere uno: el motor que usas para «Otros» en Configuración > Audio y dispositivos cuando puede aceptar un archivo; si no, el mejor modelo descargado en este PC; si no, el primer motor en la nube que esté configurado. Tu última elección se recuerda. Los nombres y términos de tu [vocabulario](vocabulary.md) se pasan a los motores que los admiten.

Cuando el motor no puede distinguir a los hablantes, todo es un solo hablante llamado **Hablante**. Cámbiale el nombre en la pestaña Hablantes de la reunión, o deja que NexQ distinga las voces en este PC: con **Distinguir hablantes** activado en Configuración > Hablantes y personas y el modelo de voz descargado, empieza por sí solo en cuanto se guarda la importación (un segundo trabajo en la lista, **Distinguiendo hablantes**), y el resultado es una nueva versión de la transcripción llamada **Speakers found on this PC**. Con **Reconocer a las personas que he nombrado** activado, también puedes pulsar **Reconocer personas** en la pestaña Hablantes de la reunión cuando quieras: primero distingue las voces cuando no hay ninguna, y después compruebas quién es quién antes de guardar nada. Consulta [Hablantes en una reunión pasada](audio-setup.md#speakers-in-a-past-meeting).

Con Deepgram, una línea termina donde cambia el hablante, incluso en medio de lo que Deepgram llama una sola intervención. Una sola palabra, o una frase corta de menos de medio segundo, que Deepgram atribuye a otra persona en medio de la frase de alguien se queda en la línea de esa persona, porque es con mucha más frecuencia una etiqueta equivocada que un cambio de turno real.

## Progreso y trabajos {#progress-and-jobs}

Una importación es un trabajo en segundo plano. Puedes seguir trabajando y cerrar el diálogo justo después de iniciarla. La parte superior de la lista de reuniones muestra una fila por cada grabación en curso, importaciones y grabaciones que se transcriben de nuevo:

- **Leyendo el archivo**, después **Transcribiendo... 42 %**, después **Guardando la reunión**. **Cancelar** lo detiene.
- Los trabajos se ejecutan de uno en uno, en el orden en que los agregaste.
- Si falla, la fila dice por qué y tiene **Reintentar**. La X lo quita de la lista. Una grabación sin voz falla con un mensaje que lo indica.
- Si NexQ estaba cerrado mientras se ejecutaba un trabajo, la fila dice **Interrumpido**. Pulsa **Reintentar** para empezar de nuevo. Un trabajo que todavía no había empezado continúa por sí solo.

La reunión aparece en la lista cuando termina el trabajo. El título, el resumen y los demás pasos posteriores a la reunión se ejecutan entonces como después de cualquier reunión, según tus ajustes.

El audio también se conserva, así que la reunión se reproduce con su transcripción. Su transcripción es la versión **Imported**. La [retención](configuration.md#keeping-recordings-and-transcripts) cuenta la antigüedad de la reunión desde el día en que la agregaste, no desde el día en que se grabó.

### Durante una reunión en vivo {#during-a-live-meeting}

Un motor en este PC usa mucho el procesador, así que **espera mientras hay una reunión en curso**. La fila dice **Esperando a que termine tu reunión**. Si ya había uno en ejecución cuando iniciaste una reunión, se aparta y vuelve a empezar desde el principio después. Una importación que usa un motor en la nube continúa durante una reunión, ya que la transcripción se hace en otro lugar.

## Privacidad {#privacy}

Con un motor local, la grabación nunca sale de tu PC. Con un motor en la nube, la grabación completa se envía a ese servicio para transcribirla (Deepgram la recibe de una sola vez; Groq y OpenAI la reciben en fragmentos de menos de 20 MB). Comprueba que tienes derecho a enviarla, e informa a las personas que aparecen en ella si esperarían que se les avisara.

## Siguientes pasos {#next-steps}

- [Versiones de la transcripción](transcript-versions.md): transcribe de nuevo una reunión guardada y compara
- [Editar una transcripción](edit-transcripts.md): corrige las líneas de la transcripción importada
- [Cómo elegir proveedores](ai-providers.md): configura los motores
