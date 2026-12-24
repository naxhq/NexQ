---
sourceHash: 3587ee5b146e
sidebarLabel: Primeros pasos
description: Instala NexQ, recorre la configuración inicial, elige el reconocimiento de voz y el modelo de IA, e inicia tu primera reunión.
---

# Primeros pasos con NexQ {#getting-started-with-nexq}

NexQ es un asistente de reuniones con IA y un copiloto de entrevistas en tiempo real para Windows, con una beta para macOS y otra para Linux. Se ejecuta como aplicación de escritorio, con transcripción en tiempo real, ayuda de IA y una superposición siempre visible que puedes usar durante las reuniones.

## Requisitos del sistema {#system-requirements}

- Windows 10 o Windows 11
- macOS (beta, Apple Silicon): macOS 12.3 o posterior
- Linux (beta, x86_64): Ubuntu 24.04 o posterior, Debian 13 o posterior, Fedora 40 o posterior (glibc 2.39 o más reciente), con PipeWire para el otro lado de la llamada y un Secret Service, como GNOME Keyring o KWallet, para tus claves de API
- 8 GB de RAM como mínimo (16 GB recomendados para STT/LLM locales)
- Micrófono para capturar la voz
- Conexión a internet (para los proveedores de STT/LLM en la nube) o modelos locales instalados

## Instalación {#installation}

### 1. Descarga el instalador {#1-download-the-installer}

Descarga el instalador `.exe` más reciente desde la página de [GitHub Releases](https://github.com/naxhq/NexQ/releases). El archivo se llama `NexQ_x.x.x_x64-setup.exe`.

### 2. Ejecuta el instalador {#2-run-the-installer}

Haz doble clic en el archivo `.exe` descargado. Puede aparecer una advertencia de Windows SmartScreen, porque la aplicación todavía no está firmada con un certificado de código.

**Si aparece Windows SmartScreen:**

1. Haz clic en **«Más información»** (el enlace de texto, no el botón)
2. Haz clic en **«Ejecutar de todas formas»**

El instalador usa NSIS y se instala por usuario (no requiere derechos de administrador). La ubicación predeterminada es `%LOCALAPPDATA%\NexQ`.

### Linux (beta) {#linux-beta}

Descarga el AppImage, el `.deb` o el `.rpm` desde la misma página de versiones. Para el AppImage, ejecuta `chmod +x NexQ_*.AppImage` y luego inícialo. Solo el AppImage se actualiza solo; una instalación con `.deb` o `.rpm` se actualiza cuando instalas el paquete más reciente. Escuchar una sola aplicación todavía no está disponible en Linux. Las [capturas y el texto de la pantalla](keyboard-shortcuts.md#screenshots-and-screen-text-on-macos-and-linux) funcionan, y para leer texto se necesita Tesseract. Lo que reconoce la [detección de reuniones](meeting-detection.md#macos-and-linux) depende de tu escritorio. Ocultar NexQ al compartir pantalla funciona en KDE Plasma 6.6 o posterior con Wayland ([otros escritorios](troubleshooting.md#hide-from-screen-share-on-linux)).

### 3. Primer inicio {#3-first-launch}

Después de la instalación, NexQ se inicia automáticamente. La primera vez, una breve configuración te guía por el audio, el motor de voz y el modelo de IA (consulta [La configuración inicial](#the-first-run-setup)). Verás:

- **Ventana del lanzador**: tus espacios de trabajo: reuniones, un chat sobre ellas, los archivos que puede usar la IA y los ajustes. Se abre a 1180x740 (más pequeña en una pantalla pequeña) y recuerda su tamaño y posición. Consulta [Espacios de trabajo](workspaces.md)
- **Icono en la bandeja del sistema**: NexQ vive en la bandeja de la barra de tareas; al cerrar la ventana se oculta en la bandeja en lugar de cerrarse. Haz clic en el icono para recuperar NexQ

## La configuración inicial {#the-first-run-setup}

La configuración es local primero. **No se envía nada a un servicio en línea a menos que tú lo elijas.** Sin ajustes guardados, NexQ empieza con Parakeet, un modelo de voz que se ejecuta en tu propio PC, para Tú (tu micrófono) y para Otros (el otro lado).

1. **Bienvenida.** NexQ busca Ollama y LM Studio solo en este PC. No sale nada de tu PC.
2. **Audio.** Elige tu micrófono y los altavoces o la salida por la que sale la llamada. **Detectar fuentes** escucha brevemente cada dispositivo y elige los que tienen sonido. No guarda nada.
3. **Reconocimiento de voz.** La tarjeta superior es **En este PC (recomendado)**. **Descargar 466 MB** obtiene Parakeet TDT 0.6B v3 (25 idiomas, el más preciso). La opción más pequeña es **Parakeet 110M** (inglés, 100 MB). Ves el progreso, y **Cancelar** lo detiene y elimina la parte que llegó. Si falla, **Reintentar** vuelve a empezar. Puedes pasar al siguiente paso mientras se descarga. Debajo de la tarjeta, **O envía el audio a un servicio en línea** muestra los motores en línea. Cada uno indica adónde va tu audio, también Web Speech. Elegir uno es un clic que haces a propósito.
4. **Modelo de IA.** Elige Ollama o LM Studio si se ejecutan en este PC, un inicio de sesión de suscripción como Claude Code u OpenCode, o un proveedor en línea con tu propia clave.
5. **Todo listo.** El último paso muestra lo que usará cada lado. Si un lado todavía **Requiere configuración** (por ejemplo, porque el modelo aún no se ha descargado), **Iniciar reunión** está desactivado, y una nota debajo indica qué falta. **Volver al paso de voz** te lleva allí. **Omitir** en el paso de voz mantiene este estado, de modo que puedes terminar más tarde en Configuración > Proveedores de STT.

Los ajustes que guardaste en una versión anterior nunca los cambia la configuración inicial ni una actualización.

## Configuración rápida {#quick-setup}

![Panel de configuración General](../../website/public/screenshots/docs/settings-general.webp)

Abre Configuración (haz clic en el icono del engranaje o pulsa `Ctrl+,`) para acceder a todas las opciones. Arriba se muestra el panel de ajustes General.

### Configura un proveedor de reconocimiento de voz {#configure-a-speech-to-text-provider}

NexQ necesita un proveedor de STT para transcribir el audio. La forma más rápida de empezar:

**Opción A: en este PC, gratis y privado (recomendado)**

1. Abre Configuración (haz clic en el icono del engranaje o pulsa `Ctrl+,`)
2. Ve a **Proveedores de STT**, selecciona **Parakeet TDT**, descarga el modelo (una sola vez, 466 MB) y haz clic en **Activar**
3. Ve a **Audio y dispositivos > Ajustes predefinidos** y elige **Solo local (Parakeet)**. Está marcado como **Recomendado**: Parakeet para Tú y para Otros, sin conexión una vez descargado

El ajuste predefinido solo guarda la configuración; no descarga el modelo por ti. **Gratis** es la otra opción sin clave: Web Speech para Tú (el audio de tu micrófono va a un servicio en línea) y Parakeet para Otros.

Web Speech solo lo puede usar una de las partes, y solo con un micrófono. Para «Otros» (audio del sistema) elige un modelo local o un proveedor en la nube como Deepgram.

**Opción B: Deepgram o Groq (en línea, alta precisión)**

El ajuste predefinido **Mejor calidad (en línea)** usa Deepgram para Otros. Tu audio va a los servidores de Deepgram.

1. Abre Configuración > Proveedores de STT
2. Selecciona **Deepgram** o **Groq**
3. Introduce tu clave de API (consigue una en [deepgram.com](https://deepgram.com) o [groq.com](https://groq.com))
4. Haz clic en **Probar conexión** para verificarla

### Configura un proveedor de LLM {#configure-an-llm-provider}

NexQ usa un LLM para generar la ayuda de IA durante las reuniones. La opción local más sencilla:

**Opción A: Ollama (local, gratis, privado)**

1. Instala [Ollama](https://ollama.ai) en tu equipo
2. Descarga un modelo: `ollama pull llama3.2` (o el que prefieras)
3. NexQ detecta Ollama automáticamente al iniciarse: no hace falta configurar nada
4. Abre Configuración > LLM para verificar la conexión y elegir tu modelo

**Opción B: OpenAI, Anthropic o Groq (en la nube)**

1. Abre Configuración > LLM
2. Selecciona tu proveedor
3. Introduce tu clave de API
4. Elige un modelo en la lista desplegable
5. Haz clic en **Probar conexión** para verificarla

## Inicia tu primera reunión {#start-your-first-meeting}

1. **Elige los dispositivos de audio**: en el lanzador, elige tu micrófono (para «Tú») y la salida de audio del sistema (para «Otros» / participantes remotos)
2. **Pulsa Iniciar reunión**, o usa el atajo de teclado `Ctrl+M`. El botón abre un pequeño diálogo donde confirmas el modo de audio, el espacio de trabajo y el escenario. `Ctrl+M` inicia de inmediato en tu espacio de trabajo predeterminado
3. Aparece la **ventana de superposición** (siempre visible, 500x700) con:
   - La transcripción en vivo con etiquetas de hablante (Tú / Otros)
   - El panel de ayuda de IA con sugerencias según el contexto
4. **Pulsa Espacio** durante la reunión para activar la ayuda de IA sobre la conversación actual
5. **Pulsa Ctrl+M** de nuevo para terminar la reunión

La reunión se guarda automáticamente con la transcripción completa, las interacciones con la IA y el resumen. Ábrela desde la lista para leerla. El menú **IA** de los detalles de la reunión tiene **Generar resumen** (**Regenerar resumen** cuando ya hay uno), **Extraer tareas** y **Sugerir marcadores**. Aparecen atenuados hasta que la reunión tiene una transcripción.

En los detalles de la reunión, **Palabras** cuenta cada carácter chino y cada kana japonés por separado, porque esos idiomas no ponen espacios entre las palabras. El resto del texto, incluido el coreano, se cuenta por palabras separadas por espacios. La puntuación sola no se cuenta. **Ritmo** y los porcentajes de hablantes del encabezado usan los mismos recuentos.

## Muestra tu calendario {#show-your-calendar}

NexQ puede leer tu calendario para que una reunión lleve el nombre de su evento y la pantalla de inicio muestre tu próxima reunión con un botón **Unirse**. Pegas un enlace secreto, sin iniciar sesión. Consulta [Calendario](calendar.md).

## Agrega tus propios archivos {#add-your-own-files}

Para dar a la IA tu currículum, tus notas o el material de un curso, abre el espacio de trabajo que vas a usar (empiezas con **General**) y haz clic en **Agregar** en la **Biblioteca** de la derecha. Agrega archivos, una carpeta o una herramienta, o pega texto. Después de unas cuantas reuniones puedes hacer preguntas sobre ellas en el chat del espacio de trabajo. Consulta [Espacios de trabajo](workspaces.md) y [Chat del espacio de trabajo](workspace-chat.md).

## Siguientes pasos {#next-steps}

- [Guía del copiloto de entrevistas](interview-copilot.md): usa NexQ como tu asistente de entrevistas en tiempo real
- [Guía del asistente de clases](lecture-assistant.md): transcribe y estudia a partir de clases
- [Guía de configuración del audio](audio-setup.md): configuración detallada de los dispositivos de audio y solución de problemas
- [Guía de proveedores de IA](ai-providers.md): compara todos los proveedores de STT y LLM para encontrar el que mejor te encaja
- [Espacios de trabajo](workspaces.md): mantén separados las reuniones, los chats y los archivos de cada trabajo, cliente o curso
- [Chat del espacio de trabajo](workspace-chat.md): haz preguntas sobre las reuniones y los archivos de un espacio de trabajo
- [Diseño de la ventana de la reunión](meeting-layout.md): elige y organiza los paneles
- [Detección de reuniones](meeting-detection.md): inicia y termina reuniones cuando lo hace una aplicación de llamadas
- [Calendario](calendar.md): pon a las reuniones el nombre de su evento y mira qué viene a continuación
- [Agregar una reunión desde una grabación](import-recordings.md): convierte una grabación del teléfono o de una videollamada en una reunión pasada
- [Versiones de la transcripción](transcript-versions.md): transcribe de nuevo una reunión guardada y compara los resultados
- [Estadísticas](stats.md): horas, días con más actividad, quién habló y a qué ritmo hablas
- [Puntos a tratar](talking-points.md): notas que lees durante una llamada, con seguimiento de tu voz
- [Notas en vivo y briefing](live-notes-and-brief.md): notas escritas para ti mientras hablas
- [Memoria](memory.md): datos que guarda un espacio de trabajo, con un enlace al momento del que salieron
- [La Biblioteca](library.md): documentos, carpetas y herramientas, y los botones Conocimiento y Herramientas
- [Usar Context Intelligence (RAG)](rag-context.md): carga documentos para obtener respuestas de IA mejoradas
- [Guía de configuración](configuration.md): configuración completa de proveedores y demás opciones
- [Atajos de teclado](keyboard-shortcuts.md): referencia completa de atajos
- [Solución de problemas](troubleshooting.md): problemas habituales y soluciones
