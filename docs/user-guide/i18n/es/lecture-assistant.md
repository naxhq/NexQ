---
sourceHash: efd568efe33c
sidebarLabel: Asistente de clases
description: Usa NexQ para transcribir clases en tiempo real, marcar momentos clave, extraer tareas y estudiar con IA. Sirve en clases presenciales y virtuales.
---

# Cómo usar NexQ como tu asistente de clases {#how-to-use-nexq-as-your-lecture-assistant}

![Superposición del asistente de clases de NexQ](../../website/public/screenshots/Lecture.png)

NexQ puede transcribir clases en tiempo real, detectar temas y extraer tareas automáticamente, y dejarte marcar momentos clave para repasarlos después.

## Requisitos previos {#prerequisites}

- NexQ instalado y en ejecución ([Primeros pasos](getting-started.md))
- Un proveedor de STT configurado ([Guía de proveedores de IA](ai-providers.md))
- Un proveedor de LLM configurado ([Guía de proveedores de IA](ai-providers.md))

## Prepararte para las clases {#setting-up-for-lectures}

### 1. Elige tu proveedor de STT {#1-choose-your-stt-provider}

Abre Configuración (`Ctrl+,`) > Proveedores de STT:

- **Web Speech API**: recomendado para clases. Es gratis, aguanta bien las sesiones largas (más de 2 horas) y ofrece una transcripción continua en tiempo real sin límites de sesión.
- **Groq**: mejor precisión que Web Speech API, con un plan gratuito disponible. Bueno para clases más cortas o cuando importa la precisión.
- **Deepgram**: la mayor precisión en transmisión en tiempo real. Lo mejor cuando necesitas una transcripción fiable de contenido técnico.

### 2. Elige tu proveedor de LLM {#2-choose-your-llm-provider}

Abre Configuración > Proveedores de LLM:

- **Ollama** (local, gratis): funciona bien para resumir clases y generar preguntas
- **Cualquier proveedor en la nube**: OpenAI, Anthropic, Groq o Gemini funcionan. Elige según tus preferencias y tu presupuesto.

### 3. Selecciona el escenario Clase {#3-select-the-lecture-scenario}

En la configuración de NexQ, selecciona el escenario **Clase**. Esto ajusta la IA para centrarse en el contenido educativo: resúmenes, extracción de conceptos clave y ayuda útil para estudiar.

## Configuración del audio para clases {#audio-setup-for-lectures}

La configuración del audio depende de si la clase es presencial o virtual.

### Clases presenciales {#in-person-lectures}

- Inicia la reunión como **Presencial** y elige el micrófono en **Micrófono de la sala** (el micrófono de tu portátil o uno externo). Consulta [Reuniones presenciales](audio-setup.md#in-person-meetings)
- Tu configuración para las reuniones en línea se queda como está
- Siéntate lo bastante cerca para que el micrófono capte con claridad a quien da la clase
- Un micrófono USB externo mejora mucho la calidad de la captura en salas grandes

### Clases virtuales (Zoom, Teams, Google Meet) {#virtual-lectures-zoom-teams-google-meet}

- NexQ captura el audio del sistema automáticamente mediante el loopback de WASAPI
- Configura el **canal «Otros»** con el dispositivo de salida de audio que usa tu aplicación de reuniones
- El audio de quien da la clase se captura a través del audio del sistema: no hace falta ninguna configuración adicional
- Configura el canal «Tú» con tu micrófono si quieres capturar tus propias preguntas

Consulta la [Guía de configuración del audio](audio-setup.md) para la configuración detallada de los dispositivos.

## Durante la clase {#during-the-lecture}

### Transcripción en tiempo real {#real-time-transcription}

Inicia la reunión con `Ctrl+M` antes de que empiece la clase. NexQ transcribe de forma continua con etiquetas de hablante («Tú» y «Otros»).

### Marcar momentos clave {#bookmarking-key-moments}

Cuando quien da la clase dice algo importante:

- Haz clic en el **botón de marcador** de la superposición para marcar el momento actual
- Los marcadores llevan marca de tiempo y están vinculados a la posición de la transcripción
- Usa los marcadores para señalar definiciones clave, fechas importantes, pistas del examen o cualquier cosa que quieras repasar

### Detección de temas {#topic-detection}

NexQ divide automáticamente la clase en temas a medida que avanza la conversación. Cada sección de tema recibe una etiqueta según el contenido tratado, lo que facilita moverse por la transcripción más tarde.

### Extracción de tareas {#action-item-extraction}

NexQ detecta el contenido accionable y lo extrae automáticamente:

- Tareas para casa
- Lecturas asignadas
- Fechas límite de proyectos
- Fechas y temas de exámenes
- Recomendaciones de estudio

### Ayuda de la IA durante la clase {#ai-assistance-during-the-lecture}

- Pulsa **Espacio** para obtener un resumen instantáneo de la IA sobre lo que se acaba de tratar
- Pulsa **4** (Recapitulación) para un resumen continuo de toda la clase hasta ahora
- Pulsa **3** (Seguimiento) para generar preguntas de estudio basadas en el contenido
- Pulsa **5** (Preguntar) para preguntar a la IA lo que quieras sobre el contenido de la clase

## Después de la clase {#after-the-lecture}

### Repasa la transcripción {#review-the-transcript}

Abre el lanzador para acceder al registro completo de la reunión:

1. **Recorre los momentos marcados**: ve directamente a las partes que señalaste como importantes
2. **Navega por temas**: usa las secciones de tema generadas automáticamente para encontrar contenido concreto
3. **Revisa las tareas**: consulta la lista extraída de tareas para casa, fechas límite y pendientes

### Usa la IA para estudiar {#use-ai-for-study}

- Selecciona una sección de la transcripción y pide a la IA que la **resuma**
- Usa **Preguntar** para ponerte a prueba con el material
- Genera **preguntas de seguimiento** para profundizar en tu comprensión

### Exporta las notas {#export-notes}

- Copia la transcripción completa o secciones seleccionadas
- Las tareas y los marcadores se incluyen en la exportación
- Usa las notas exportadas como guía de estudio

Los nombres de archivo sugeridos para la exportación conservan el texto Unicode del título de tu reunión, incluidos el chino, el japonés y el coreano. Los caracteres que no son válidos en los nombres de archivo se eliminan; si el resultado queda vacío, se usa `meeting`.

## Consejos {#tips}

- **Para clases largas (más de 2 horas)**, usa Web Speech API. Aguanta sesiones prolongadas sin tiempos de espera de sesión ni preocupaciones por el coste de la API.
- **Marca generosamente.** Es más fácil repasar demasiados marcadores que perderse algo importante. Siempre puedes eliminar después los que no sirvan.
- **Carga el material del curso con RAG.** Antes de la clase, carga tu programa, extractos del libro de texto o apuntes de clases anteriores en la Biblioteca de un [espacio de trabajo](workspaces.md) para el curso. Así la IA puede consultarlos al responder tus preguntas. Después de unas cuantas clases, el [chat del espacio de trabajo](workspace-chat.md) puede responder abarcándolas todas. Consulta [Usar Context Intelligence (RAG)](rag-context.md).
- **Repasa el mismo día.** Las transcripciones son más útiles cuando se repasan con el contenido todavía fresco. Usa el resumen de la IA para crear apuntes de estudio condensados.
- **Para clases presenciales**, un micrófono USB externo colocado cerca del frente de la sala capta un audio mucho mejor que el micrófono de un portátil.

## Siguientes pasos {#next-steps}

- [Guía de configuración del audio](audio-setup.md): optimiza la captura del micrófono y del audio del sistema
- [Usar Context Intelligence (RAG)](rag-context.md): carga el material del curso para dar contexto a la IA
- [Guía de proveedores de IA](ai-providers.md): compara proveedores para la mejor transcripción de clases
- [Atajos de teclado](keyboard-shortcuts.md): referencia completa de atajos
