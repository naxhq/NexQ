---
sourceHash: 45350f01d3ac
sidebarLabel: Solución de problemas
description: Problemas habituales de NexQ y cómo resolverlos: instalación, audio, reconocimiento de voz, IA, superposición, datos, y cómo reunir registros para un informe.
---

# Solución de problemas {#troubleshooting}

Problemas habituales de NexQ y sus soluciones. Para instrucciones de configuración detalladas, consulta la [Guía de configuración del audio](audio-setup.md) y la [Guía de proveedores de IA](ai-providers.md).

¿Vas a informar de un error? Empieza por [Reunir registros para un informe de error](#collecting-logs-for-a-bug-report).

## Problemas de instalación {#installation-issues}

### Advertencia de Windows SmartScreen {#windows-smartscreen-warning}

**Problema**: Windows muestra «Windows protegió su PC» al ejecutar el instalador.

**Solución**: Esto ocurre porque la aplicación todavía no está firmada con un certificado de código. Es seguro continuar:

1. Haz clic en **«Más información»** (el pequeño enlace de texto bajo el mensaje de advertencia)
2. Haz clic en **«Ejecutar de todas formas»**

Esto solo aparece la primera vez que instalas. Los inicios posteriores no activarán SmartScreen.

### El instalador no se ejecuta {#installer-fails-to-run}

**Problema**: El instalador no se inicia o se cierra inmediatamente.

**Solución**:
- Comprueba que descargaste la arquitectura correcta (x64)
- Prueba a hacer clic derecho en el instalador y elegir «Ejecutar como administrador»
- Comprueba que tu versión de Windows es la 10 o posterior
- Desactiva temporalmente el antivirus si está bloqueando el instalador

## Problemas de audio {#audio-issues}

### No se detecta audio {#no-audio-detected}

**Problema**: Los medidores de nivel de audio no muestran actividad, o la transcripción no muestra nada.

**Solución**:

1. **Comprueba la selección de dispositivos**: Abre Configuración > Audio y verifica que están elegidos los dispositivos correctos para «Tú» (micrófono) y «Otros» (audio del sistema)
2. **Prueba los dispositivos**: Haz clic en el botón **Probar** junto a cada dispositivo para verificar los niveles de audio
3. **Comprueba los permisos de Windows**: Ve a Configuración de Windows > Privacidad > Micrófono y asegúrate de que NexQ tiene acceso al micrófono
4. **Comprueba el estado de silencio**: Asegúrate de que ni «Tú» ni «Otros» están silenciados en los controles de la superposición
5. **Reinicia el audio**: Termina la reunión actual e inicia una nueva para reinicializar la captura de audio

### El audio del sistema no se captura {#system-audio-not-capturing}

**Problema**: La transcripción de «Otros» está vacía aunque oyes a los participantes remotos.

**Solución**:

1. Comprueba que el **dispositivo de salida** correcto está elegido para «Otros»: debe ser el dispositivo por el que tu aplicación de reuniones reproduce el audio
2. Comprueba que realmente se está reproduciendo audio por ese dispositivo (el mezclador de sonido de Windows debería mostrar actividad)
3. Abre **Configuración de Windows > Sistema > Sonido** y confirma que el dispositivo de salida predeterminado es el correcto
4. Algunos dispositivos pueden no admitir la captura por loopback de WASAPI. Prueba a elegir otro dispositivo de salida
5. Si usas un cable de audio virtual o software de enrutamiento, comprueba que está bien configurado
6. Consulta la [Guía de configuración del audio](audio-setup.md) para resolver con detalle los problemas del loopback de WASAPI

### Un dispositivo se desconecta durante la reunión {#a-device-disconnects-mid-meeting}

**Problema**: Se apaga unos auriculares, se desconecta un micrófono USB o Windows cambia el dispositivo predeterminado mientras una reunión está en curso.

**Qué hace NexQ**:

- Reconecta ese lado por sí mismo en aproximadamente un segundo. La reunión, la grabación y el otro lado siguen, y no se abre ninguna ventana
- Si el dispositivo que elegiste ya no está, el micrófono o la salida predeterminados lo sustituyen. NexQ vuelve a tu dispositivo por sí mismo cuando regresa
- Si pasado un minuto no vuelve nada, te lo dice una vez y sigue intentándolo cada pocos segundos, de modo que se detecta un dispositivo que vuelvas a conectar más tarde. También puedes elegir otro dispositivo en Audio y dispositivos
- Una reconexión rápida al mismo dispositivo es silenciosa. Pasados unos segundos, una nota «Reconectando…» se queda hasta que el lado vuelve, y aparece un mensaje cuando cambia el dispositivo o un lado no vuelve
- Un cable de audio virtual o una entrada compartida por ambos lados no tiene sustituto, porque el micrófono predeterminado captaría tu propia voz para el otro lado. NexQ espera a que vuelva ese mismo dispositivo
- Cuenta las reconexiones y los fallos de audio de cada lado en la línea de estadísticas de audio del registro, que es la forma de comprobar con qué frecuencia ocurrió

Si un lado se queda en silencio después de volver a conectar el dispositivo, elige el dispositivo de nuevo en Audio y dispositivos, o termina la reunión e inicia una nueva.

### Eco o retroalimentación del micrófono {#microphone-echo-or-feedback}

**Problema**: Las palabras del otro lado aparecen también en «Tú», tu propia voz aparece en la transcripción de «Otros», o hay eco.

**Solución**:

- Mantén activada la **Cancelación de eco** en Configuración > Audio (activada de forma predeterminada). Quita del micrófono el sonido de los altavoces cuando «Otros» es un dispositivo de salida
- Usa auriculares para evitar que tus altavoces se realimenten en el micrófono
- Comprueba que «Tú» y «Otros» usan dispositivos físicos distintos
- Comprueba que tu aplicación de reuniones tiene activada la cancelación de eco

## Problemas de reconocimiento de voz {#speech-to-text-issues}

### El STT no funciona {#stt-not-working}

**Problema**: Los niveles de audio muestran actividad pero no aparece ninguna transcripción. Tras unos 30 segundos de audio sin texto, la ventana de la reunión muestra una advertencia «Sin transcripción de Tú/Otros» con el nombre del proveedor.

**Solución**:

1. **Actualiza NexQ**: las versiones anteriores a la v2.26.1 no podían decodificar el modelo Parakeet TDT 0.6B v3, así que oía audio pero no devolvía texto. Actualiza desde Configuración > Acerca de.
2. **No uses Windows Speech para «Otros»**: Windows Speech solo escucha tu micrófono predeterminado. No puede transcribir el audio que se reproduce en tu PC (Zoom, Teams, YouTube). Usa Parakeet TDT, Deepgram o Groq para el otro lado.
3. **Comprueba la configuración del proveedor**: Abre Configuración > STT y verifica que tu proveedor está bien configurado
4. **Prueba la conexión**: Haz clic en **Probar conexión** para verificar que se puede acceder al proveedor de STT
5. **Comprueba la clave de API**: En los proveedores en la nube (Deepgram, Groq, Cartesia, Azure Speech y Azure MAI Streaming), comprueba que tu clave de API es válida y pertenece al recurso configurado
6. **Comprueba la conexión a internet**: Los proveedores de STT en la nube requieren una conexión estable a internet. Si tu conexión es intermitente, la transcripción puede fallar en silencio
7. **Prueba Web Speech API**: Cambia temporalmente a Web Speech API para verificar que el audio llega a la canalización de STT. Si Web Speech funciona pero el proveedor que elegiste no, el problema está en la configuración del proveedor
8. **Revisa el Registro de desarrollo**: pulsa `Ctrl+Shift+L` en la ventana de la reunión para ver los errores de STT, o envía tu registro (consulta [Reunir registros](#collecting-logs-for-a-bug-report))
9. Consulta la [Guía de proveedores de IA](ai-providers.md) para las instrucciones de configuración de cada proveedor

### Azure MAI Streaming {#azure-mai-streaming}

**Problema**: **Guardar y probar** falla, Azure informa de un error de autenticación o de disponibilidad del modelo, o no aparece texto en vivo.

**Solución**:

- **Fallo de autenticación / 401 / 403**: Vuelve a introducir una clave de la página **Claves y punto de conexión** del recurso Speech. Comprueba que el identificador de región configurado coincide exactamente con ese recurso; las claves y las regiones deben coincidir.
- **Modelo no disponible**: Crea el recurso Speech en una región compatible con Azure MAI Streaming: `swedencentral`, `centralus`, `eastus2` o `southeastasia`. Que otras regiones de Azure Speech existan no implica que este modelo en versión preliminar esté disponible allí.
- **No hay transcripción, pero los medidores de audio se mueven**: En **Configuración > Audio y dispositivos**, confirma que Azure MAI Streaming está elegido en el lado que estás probando. Comprueba que el idioma del lado es **Detección automática** o una configuración regional compatible con el modelo. Prueba «Tú» y «Otros» por separado para aislar la ruta de captura.
- **Fallo de red / conexión**: NexQ reintenta automáticamente los fallos temporales mientras el canal está activo. El habla durante una interrupción no se reenvía a Azure tras reconectar. Comprueba el acceso a internet y si una VPN, un proxy, una inspección TLS o un cortafuegos bloquea la conexión segura del SDK de Speech (incluidos los WebSockets por el puerto saliente 443). En una red administrada, pide a TI que permita los puntos de conexión del servicio Azure Speech; la [guía de solución de problemas del SDK de Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/troubleshooting) de Microsoft tiene diagnósticos actuales.
- **Aparece texto provisional, pero no un resultado final**: Los provisionales son actualizaciones provisionales, no segmentos confirmados de la transcripción. Revisa el Registro de desarrollo en busca de errores del SDK o del servicio y comprueba que el habla de prueba está en un idioma compatible. La función está en versión preliminar pública, así que la disponibilidad y el comportamiento pueden cambiar.

Para una comprobación práctica, inicia una reunión de prueba, habla en cada lado configurado, verifica que las palabras provisionales se actualizan mientras hablas y luego comprueba que los resultados finales de Azure se asientan en la transcripción. Este proveedor no distingue hablantes; varias personas en un mismo lado no recibirán etiquetas de hablante de Azure. Consulta la [configuración de Azure MAI Streaming](ai-providers.md#azure-mai-streaming-public-preview).

### Web Speech API deja de funcionar {#web-speech-api-stops-working}

**Problema**: La transcripción de Web Speech API se detiene a mitad de reunión o deja de responder.

**Solución**:

- Web Speech API tiene límites de sesión en algunos motores de navegador. Terminar y reiniciar la reunión restablece la sesión
- No cambies de proveedor de STT en mitad de una sesión sin detenerla primero: cambiar Web Speech API en caliente rompe la sesión de reconocimiento del navegador
- Comprueba que tienes una conexión activa a internet (Web Speech API puede requerirla según el sistema)

### Problemas con Cartesia {#cartesia-problems}

**Problema**: Cartesia transcribe palabras equivocadas, muestra «reconectando» o usa más créditos de lo esperado.

**Solución**:

- **Idioma**: Cartesia transcribe solo inglés, francés, hindi, japonés y español. Para otros idiomas, elige un proveedor distinto. Configuración > STT muestra una advertencia cuando el idioma elegido no es compatible
- **Reconexión**: si se cae la conexión, NexQ se reconecta por sí mismo (tras 1, 2, 4 y 8 segundos, y después cada 15 segundos) y conserva la frase en curso. El habla durante la desconexión no se transcribe
- **«Cartesia rechazó la clave de API o la cuenta»**: NexQ deja de reintentar. Comprueba la clave en Configuración > STT y tu saldo de créditos en [play.cartesia.ai](https://play.cartesia.ai/usage)
- **Créditos**: Cartesia factura cada segundo de audio que recibe mientras un canal no está silenciado, incluido el silencio. Un canal sin silenciar usa unos 10 800 créditos por hora; Cartesia en «Tú» y en «Otros» usa unos 21 600. Silenciar un canal cierra su flujo de Cartesia, así que el tiempo silenciado no cuesta nada; al reactivar el sonido se reconecta en una fracción de segundo y conserva tus primeras palabras. En las reuniones presenciales el micrófono de la sala se transcribe como «Otros», así que NexQ no inicia ningún proveedor de «Tú», y «Tú» no usa créditos

### Whisper con punto de conexión personalizado {#custom-whisper-endpoint}

**Problema**: Whisper API con tu propio servidor falla la prueba, o la transcripción se detiene durante una reunión.

**Solución**: Guardar y probar muestra el mensaje del propio servidor. Los más habituales:

- **«No se pudo acceder a ... ¿Está en ejecución el servidor?»**: el servidor no está en ejecución, o la dirección o el puerto son incorrectos. Abre la misma dirección en un navegador (por ejemplo `http://127.0.0.1:8000/docs`) para comprobarlo
- **«El servidor respondió 404»**: normalmente a la URL le falta `/v1`, o el servidor no tiene la ruta `/v1/audio/transcriptions`. Usa la URL base que termina en `/v1`, no la ruta completa de transcripción
- **«El servidor respondió 400» o «model not found»**: el nombre del **Modelo** no coincide con un modelo que tenga el servidor. Usa el nombre exacto que enumera
- **«Este servidor necesita una clave de API»**: introduce la clave que espera tu servidor en «Clave de API de este servidor». Tu clave de OpenAI nunca se envía a un servidor personalizado
- **Ollama y LM Studio** no hacen reconocimiento de voz, así que no se pueden usar aquí. Usa un servidor pensado para transcripción, como faster-whisper-server (Speaches)
- **Falla a mitad de reunión**: NexQ muestra el error una vez y lo borra cuando el siguiente segmento tiene éxito. Whisper API envía el audio en lotes de unos 5 segundos, así que un servidor lento retrasa el texto; una solicitud que tarda más de 30 segundos se descarta

### Modelo Whisper local lento o impreciso {#local-whisper-model-slow-or-inaccurate}

**Problema**: La transcripción con Whisper local tiene mucha latencia o poca precisión.

**Solución**:

- **Usa un modelo más grande** para más precisión (large-v3 > medium > small > base > tiny)
- **Usa un modelo más pequeño** para menos latencia si la precisión es aceptable
- Para reuniones en vivo, cambia a Parakeet TDT 0.6B v3 (local y rápido) antes de pasar a la nube. Todos los modelos de Whisper salvo Tiny están marcados como **Solo archivos en la mayoría de los PC**: pueden ir con retraso en una llamada en vivo aunque se puedan elegir. **Comprobar la velocidad en este PC**, bajo el modelo, indica si el tuyo aguanta
- Cambia a un proveedor en la nube (Deepgram, Groq) para el mejor equilibrio entre velocidad y precisión
- Cierra otras aplicaciones que consuman mucha CPU para liberar recursos para el modelo

## Problemas de LLM {#llm-issues}

### La ayuda de IA no responde {#ai-assist-not-responding}

**Problema**: Pulsar Espacio o hacer clic en las acciones de IA no produce ninguna respuesta.

**Solución**:

1. **Comprueba la configuración del proveedor**: Abre Configuración > LLM y verifica que tu proveedor está conectado
2. **Prueba la conexión**: Haz clic en **Probar conexión** para verificar que se puede acceder al proveedor de LLM
3. **Comprueba la clave de API**: En los proveedores en la nube, comprueba que tu clave de API es válida
4. **Ollama**: Comprueba que Ollama está en ejecución (`ollama list` en la terminal) y tiene al menos un modelo descargado
5. **Comprueba la selección del modelo**: Asegúrate de que hay un modelo elegido en la lista desplegable de los ajustes de LLM
6. **Punto de conexión personalizado**: el error nombra cada ruta que NexQ probó (`/chat/completions`, y luego `/api/chat`) y lo que respondió el punto de conexión. `401 Unauthorized` significa que el token o la clave son incorrectos: pégalo de nuevo en Configuración > LLM > Personalizado, y se aplica al instante. `404` con «model not found» significa que el nombre del modelo es incorrecto. Para Ollama Cloud, usa la URL base `https://ollama.com/v1`, **Token Bearer** y un nombre de modelo como `gemma4:31b`

### No se detecta Ollama {#ollama-not-detected}

**Problema**: NexQ muestra «No se puede acceder a Ollama» o no aparece ningún modelo.

**Solución**:

1. Comprueba que Ollama está instalado y en ejecución: abre una terminal y ejecuta `ollama list`
2. Si no aparece ningún modelo, descarga uno: `ollama pull llama3.2`
3. Comprueba que Ollama está sirviendo en el puerto predeterminado: `http://localhost:11434`
4. Reinicia NexQ después de iniciar Ollama: la detección automática se ejecuta al iniciarse

### Las respuestas de IA son lentas {#ai-responses-slow}

**Problema**: Las sugerencias de IA tardan mucho en aparecer, o las respuestas llegan muy despacio.

**Solución**:

1. **Cambia a un proveedor de LLM más rápido.** Groq ofrece la inferencia en la nube más rápida con un nivel gratuito. Consulta la [Guía de proveedores de IA](ai-providers.md) para las comparaciones de velocidad.
2. **Usa un modelo local más pequeño.** Si usas Ollama, cambia de un modelo grande a uno más pequeño (por ejemplo, llama3.2 3B en lugar de 8B).
3. **Comprueba tu conexión a internet.** Los proveedores en la nube requieren una conexión estable. Las conexiones lentas o intermitentes retrasan las respuestas.
4. **Reduce la ventana de contexto.** En Configuración, reduce la cantidad de datos de la transcripción que se envían al LLM. Menos entrada significa respuestas más rápidas.
5. **Cierra otras aplicaciones que consuman muchos recursos.** Los LLM locales compiten con otras aplicaciones por la CPU/RAM.
6. **¿Las respuestas automáticas empiezan 1,5 segundos después de la pregunta?** Es la espera en silencio de los motores que pueden terminar una línea a mitad de frase. Transcribe a la otra parte con Cartesia o Deepgram Flux (Configuración > Proveedores de STT): ambos indican cuándo ha terminado de hablar quien hablaba, así que la Respuesta automática empieza al instante. Con Flux, el tiempo en silencio cuenta para el uso de Deepgram, ya que NexQ le envía silencio; el tiempo silenciado no.

## Espacios de trabajo, chat y ayudantes en vivo {#workspaces-chat-and-live-helpers}

### «Los espacios de trabajo no están disponibles ahora» {#workspaces-arent-available-right-now}

**Problema**: Una nota en la Biblioteca y en la parte superior del espacio de trabajo dice que los espacios de trabajo no están disponibles, y todo está en General.

**Qué ocurrió**: La actualización que añade los espacios de trabajo no terminó. Es todo o nada, así que no se cambió nada y NexQ funciona como antes.

**Solución**:

1. Reinicia NexQ. Intenta la actualización de nuevo.
2. Si la nota se queda, copia tu registro (**Configuración > Acerca de > Diagnóstico > Copiar el registro reciente**) e [infórmalo](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml).
3. No elimines `nexq-before-workspaces.db` en la carpeta de datos de la aplicación. Es una copia de tus datos de antes de la actualización, que se conserva durante 14 días.

### «No se pudieron abrir tus reuniones» {#your-meetings-could-not-be-opened}

NexQ muestra una pantalla en lugar de tus espacios de trabajo cuando no puede usar `nexq.db`: no se pudo leer, lo guardó una versión más reciente de NexQ, su actualización no terminó, o lo está usando otro programa. No se eliminó nada, y la pantalla muestra la ruta del archivo. Sigue la pantalla: **Restaurar** una copia, **Instalar la versión más reciente de NexQ**, **Reintentar** o **Abrir carpeta de datos**. Los detalles y lo que hace cada opción están en [Espacios de trabajo](workspaces.md#if-nexq-cant-open-your-meetings). Una restauración o **Empezar con una base de datos vacía** conserva los archivos antiguos aparte como `nexq.db.damaged-` y un número.

### «Tu archivo de reuniones tiene algún daño» {#your-meetings-file-has-some-damage}

La comprobación diaria encontró daño en el archivo abierto. NexQ sigue funcionando con él y no ha cambiado nada. El aviso nombra la carpeta de datos de la aplicación e indica cuántas copias de tus reuniones hay allí. Comprueba que tienes una copia de confianza e [infórmalo](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml) con tu registro si se repite.

### Una reunión dice que no está archivada en un espacio de trabajo {#a-meeting-says-it-is-not-filed-in-a-workspace}

El espacio de trabajo en el que la iniciaste se archivó, se eliminó o no se pudo leer, así que NexQ no usó otro. La reunión no usa material de ningún espacio de trabajo. Elige un espacio de trabajo en el botón de espacio de trabajo de la ventana de la reunión para archivarla, o más tarde desde **Sin clasificar** en la lista de espacios de trabajo, una por una o todas a la vez ([detalles](workspaces.md#meetings-in-no-workspace)).

### No se puede leer un documento {#a-document-cannot-be-read}

Si no se puede leer un PDF concreto, prueba a exportar un PDF nuevo con capa de texto, o conviértelo a un archivo TXT o Markdown. Si tampoco se pueden agregar documentos válidos ni notas nuevas, cierra NexQ por completo desde su menú de la bandeja (Salir de NexQ), vuelve a abrirlo y prueba con un archivo de texto pequeño. Cerrar solo la ventana puede dejar la aplicación en ejecución.

### Un documento o una carpeta muestra «Falta» {#a-document-or-folder-shows-missing}

El archivo o la carpeta se movió o se eliminó. Haz clic en **Quitar** en su fila, o ponlo de nuevo donde estaba. Si es una carpeta o una herramienta, revisa **Configuración > Fuentes personales**: después de un [restablecimiento de la configuración](#settings-restored-or-reset), puede que haya que volver a llenar la lista de ahí.

### Una carpeta no parece estar al día {#a-folder-doesnt-seem-up-to-date}

NexQ vigila las carpetas de la Biblioteca y lee un archivo cambiado un par de segundos después de que deja de cambiar. En una unidad de red puede que esto no funcione: la carpeta se sigue comprobando cada 30 minutos. Abre el menú **...** de la fila de la carpeta y elige **Reindexar ahora** para comprobarla al instante. Consulta [Espacios de trabajo](workspaces.md#folder-text-search).

### El chat del espacio de trabajo no encuentra algo {#workspace-chat-doesnt-find-something}

- Revisa las fuentes de la respuesta y abre **Contexto** para ver lo que vio la respuesta.
- Si dice «N cosas no cupieron», haz clic en **Buscar más a fondo**.
- No se usan una reunión que dejaste fuera del chat, un documento que quitaste del espacio de trabajo ni nada de otro espacio de trabajo. Consulta [Qué se comparte entre espacios de trabajo](workspaces.md#what-is-shared-between-workspaces).
- Los archivos de más de 2 MB, los archivos ocultos y los archivos con nombres como `.env` o que contienen `secret` o `password` se omiten. La fila de la carpeta muestra **N archivos omitidos**, y al hacer clic en ella se enumera cada archivo con el motivo.
- Si la Biblioteca dice **Aún indexando**, o la respuesta dice «Aún indexando: 40 de 300 reuniones se pueden buscar», puede que falten reuniones antiguas hasta que termine. La indexación espera mientras hay una reunión en curso, así que una reunión que acabas de terminar puede tardar un momento.

### El chat del espacio de trabajo dice que una herramienta está desactivada {#workspace-chat-says-a-tool-is-off}

Codex, Antigravity y OpenCode todavía no pueden preguntar antes de una herramienta que cambia algo, así que esas herramientas están desactivadas en el chat. Con Claude, actualiza la herramienta de línea de comandos de Claude a la versión 2.1.328 o posterior. Los modelos de API y los locales no pueden usar herramientas en absoluto. Consulta [Chat del espacio de trabajo](workspace-chat.md#tool-approval).

### OpenCode dice «Elige un modelo» {#opencode-says-pick-a-model}

OpenCode tiene la sesión iniciada pero un nivel todavía no tiene modelo, así que NexQ no lo está usando. NexQ nunca elige un modelo por ti, porque el primero de la lista de OpenCode podría ser una clave de tu entorno que te factura. Abre **Configuración > Proveedores de LLM > OpenCode** y elige un modelo para **Rápido** y para **Profundo**. Los modelos están agrupados por proveedor, y un proveedor que está ahí solo por una clave de este PC se marca como **pago por uso**. Si la lista está vacía, ejecuta `opencode auth login` en una terminal y luego haz clic en **Comprobar conexión**. Un modelo que OpenCode ya no ofrece tampoco se sustituye por ti: elige otro.

### OpenCode dice «Requiere OpenCode 1.19.x» {#opencode-says-needs-opencode-119x}

NexQ solo funciona con OpenCode 1.19.x, porque su bloqueo (los ajustes que impiden que OpenCode ejecute comandos o lea tus archivos) está escrito para esa línea de versiones, y otra distinta podría no respetarlo. NexQ no inicia OpenCode en absoluto con otra versión, ni más nueva ni más antigua. En una terminal, ejecuta `npm i -g opencode-ai@1.19`; esto también te devuelve desde una versión más nueva. Luego haz clic en **Comprobar conexión**. OpenCode puede actualizarse por sí mismo más allá de la 1.19; para quedarte en la 1.19, define `"autoupdate": false` en tu propia configuración de OpenCode (`opencode.json`). Cuando se haya probado una línea más nueva, una actualización de NexQ lo indicará.

### «Algo que usó esta respuesta se sacó de este espacio de trabajo» {#something-this-answer-used-was-moved-out-of-this-workspace}

Moviste o eliminaste una reunión, sacaste un archivo, o cambiaste lo que usa el espacio de trabajo mientras se escribía la respuesta, o justo después. La respuesta se detuvo y se eliminó, y solo se queda tu pregunta. Haz clic en **Preguntar de nuevo**. Consulta [Chat del espacio de trabajo](workspace-chat.md#when-something-an-answer-used-leaves-the-workspace).

### «Una respuesta en vivo tuvo prioridad» {#a-live-answer-took-priority}

Hay una reunión en curso, y su respuesta en vivo necesitaba el mismo servidor local (Ollama, LM Studio o un servidor personalizado local) que tu respuesta del chat. Haz clic en **Reintentar** cuando termine la respuesta en vivo, o usa otro proveedor para el chat.

### La ventana de la reunión perdió un panel {#the-meeting-window-lost-a-panel}

Abre **Diseño** en la ventana de la reunión y marca el panel en **Paneles**. Un panel oculto no está perdido. **Restablecer a Clásico** recupera la disposición predeterminada. Si **Diseño bloqueado** está activado, desbloquéalo primero. Consulta [Diseño de la ventana de la reunión](meeting-layout.md).

### Seguir mi voz no está disponible o pierde el lugar {#follow-my-voice-is-unavailable-or-loses-the-place}

El panel dice por qué cuando no está disponible: una reunión presencial, un micrófono silenciado, o ningún motor de voz para tu lado. Si pierde tu lugar, desplázate hasta donde estás y se retoma. Consulta los [límites sin adornos](talking-points.md#honest-limits).

### Notas en vivo o briefing en pausa {#live-notes-or-the-brief-paused}

- **¿Seguir tomando notas?** o **¿Mantener el briefing en marcha?** significa que se alcanzó el límite. Elige **Seguir** o **Detener**. Consulta [Notas en vivo y briefing](live-notes-and-brief.md#cost-and-the-limit).
- **Las notas están en pausa** o **Las notas se detuvieron** (y **El briefing está en pausa** o **El briefing se detuvo**) con un motivo significa que el modelo no pudo responder: una clave que falta, un límite del plan o un servidor que no está en ejecución. Haz clic en **Cambiar modelo** y luego en **Reintentar** o **Empezar las notas de nuevo**.
- **Sin cubrir: 2:00 a 40:00** significa que una parte de la llamada nunca llegó a las notas (las notas estaban en manual, o la última actualización falló o se quedó sin tiempo). Haz clic en **Actualizar notas**, en el panel o en la pestaña **Notas** de la reunión: una pulsación lo cubre todo, dentro del límite. Si las notas se detuvieron en el límite, **Seguir** lo sube y cubre el resto. Si dice **No se actualizó**, se da el motivo: hay otra reunión en vivo, se alcanzó el límite, o no hay nada nuevo que añadir. El encabezado de las notas (por ejemplo **Detenidas por un límite de uso**) indica cómo terminaron.
- Un botón que esperas, como **Reanudar** o **Reintentar**, solo se muestra cuando puede hacer algo en el estado actual.
- **Las notas ahora usan (proveedor) (en línea)** significa que tu modelo Automático pasó de un modelo en tu PC (Ollama) a un proveedor en línea, así que la transcripción ahora va a internet. Descártalo, o elige tú mismo el modelo en **Configuración > Notas en vivo y briefing**.
- **No se pudo escribir el resumen** en la pestaña Resumen de una reunión: falló el resumen automático (una clave que falta, un límite del plan o un servidor que no está en ejecución). Arregla la causa y luego haz clic en **Reintentar**. Nada se reintenta por sí solo.
- El briefing dice **El briefing está desactivado en este espacio de trabajo** cuando el interruptor del espacio de trabajo está desactivado. Actívalo en el panel Briefing. Ese interruptor es el único.

## Problemas de la superposición {#overlay-issues}

### La superposición no aparece {#overlay-not-showing}

**Problema**: La ventana de superposición no aparece al iniciar una reunión.

**Solución**:

1. **Comprueba que hay una reunión activa.** La superposición solo aparece durante una reunión activa. Pulsa `Ctrl+M` para iniciar primero una reunión.
2. Pulsa `Ctrl+B` para alternar la ventana de superposición
3. Puede que la superposición esté fuera de alcance, por ejemplo después de desconectar un monitor. Usa **Configuración > General > Restablecer posiciones**, o la opción del menú de la bandeja **Traer ventanas a esta pantalla**. Ambas devuelven el panel y la ventana de la reunión a una sola pantalla ([detalles](meeting-layout.md#where-the-windows-come-back))
4. Mira en la barra de tareas de Windows si hay una segunda entrada de ventana de NexQ: la superposición podría estar minimizada
5. Reinicia NexQ. La superposición vuelve donde se guardó para los monitores que tienes ahora, dentro de una pantalla. Si no, usa el restablecimiento del paso 3

### La superposición no se queda encima {#overlay-not-staying-on-top}

**Problema**: La superposición desaparece detrás de otras ventanas.

**Solución**:

- La superposición está configurada como siempre visible de forma predeterminada. Si no se queda encima, algunas aplicaciones a pantalla completa pueden anular este comportamiento
- Prueba a ejecutar tu aplicación de reuniones en modo ventana en lugar de pantalla completa
- En macOS, comprueba que **Mantener NexQ encima** esté activado: la ventana de la reunión flota entonces también sobre las aplicaciones a pantalla completa, y NexQ no tiene icono en el Dock mientras se muestra
- Comprueba que ninguna otra aplicación siempre visible compite por la posición superior

**En Linux con Wayland** (el valor predeterminado en GNOME y KDE Plasma), las aplicaciones no pueden mantenerse encima por sí mismas: Wayland no tiene forma de que una aplicación lo pida, así que la superposición se queda detrás de la ventana en la que haces clic. En X11 se queda encima. Tu escritorio puede mantenerla ahí en su lugar:

- **GNOME**: haz clic en la ventana de la reunión, pulsa `Alt+Space` y elige **Siempre encima**. GNOME lo recuerda para esa ventana hasta que salgas de NexQ.
- **KDE Plasma**: haz clic en la ventana de la reunión, pulsa `Alt+F3` y elige **Mantener sobre las demás**. Para mantenerlo así entre reuniones, abre el mismo menú y elige **Más acciones > Configurar opciones especiales de la ventana…**, luego **Añadir propiedad… > Mantener sobre las demás ventanas** y ponla en **Forzar**. La regla coincide con la clase de ventana de NexQ; para limitarla a la ventana de la reunión, haz coincidir también el título de la ventana `NexQ Overlay`.

### Ocultar al compartir pantalla en Linux {#hide-from-screen-share-on-linux}

**Problema**: Ocultar al compartir pantalla aparece en gris en Linux, o NexQ sigue apareciendo cuando compartes tu pantalla.

En Linux una aplicación no puede ocultar su propia ventana de una pantalla compartida: el escritorio decide qué entra en una captura, así que depende del tuyo. **Configuración > General** indica qué puede hacer el tuyo.

- **KDE Plasma 6.6 o posterior (Wayland)**: compatible. NexQ pide a KWin que mantenga sus ventanas fuera de las pantallas compartidas, las grabaciones y las capturas, igual que **Ocultar de capturas y grabaciones de pantalla** en el menú de la ventana (`Alt+F3 > Más acciones`).
- **KDE Plasma anterior a la 6.6**: actualiza Plasma, o comparte una sola ventana en lugar de toda la pantalla.
- **GNOME**: GNOME todavía no ofrece esto a las aplicaciones. Comparte una sola ventana (tu navegador o la aplicación de reuniones) en lugar de toda la pantalla, y NexQ se queda fuera.
- **Hyprland**: añade a tu configuración una regla de ventana para NexQ con `no_screen_share` (Hyprland 0.52 y posteriores; `noscreenshare` en la 0.50 y la 0.51). `hyprctl clients` muestra la clase con la que hacerla coincidir. Hyprland dibuja entonces las ventanas de NexQ como cuadros negros en una pantalla compartida.
- **Sesiones X11**: no es posible: cualquier aplicación puede capturar toda la pantalla en X11. Usa una sesión Wayland, o comparte una sola ventana.

## Problemas de rendimiento {#performance-issues}

### Uso alto de CPU {#high-cpu-usage}

**Problema**: NexQ usa demasiada CPU y ralentiza el sistema.

**Solución**:

- **El STT con Whisper local** es la causa más habitual. Cambia a un proveedor de STT en la nube (Web Speech API, Deepgram o Groq) para reducir mucho el uso de CPU
- **El LLM local** (Ollama con modelos grandes) también puede consumir mucha CPU durante la generación. Plantéate usar un proveedor de LLM en la nube para gastar menos recursos
- Cierra la barra lateral del Registro de llamadas de IA si no necesitas depurar las llamadas en tiempo real
- Reduce la duración de la ventana de contexto en Configuración para enviar menos datos de la transcripción al LLM

### Uso alto de memoria {#high-memory-usage}

**Problema**: El uso de memoria de NexQ crece con el tiempo durante las reuniones largas.

**Solución**:

- Las reuniones largas acumulan segmentos de la transcripción en memoria. Es un comportamiento esperado
- Termina y reinicia las reuniones periódicamente en sesiones muy largas (más de 4 horas)
- Quita de la Biblioteca de tus espacios de trabajo los documentos que ya no necesites
- Si usas RAG local, el índice de embeddings consume memoria proporcional al tamaño de los documentos

## Datos y almacenamiento {#data-and-storage}

### ¿Dónde se guardan mis datos? {#where-is-my-data-stored}

NexQ guarda todos los datos en el directorio de datos de la aplicación:

```
%APPDATA%\com.nexq.app\
```

En macOS: `~/Library/Application Support/com.nexq.app/`

En Linux: `~/.local/share/com.nexq.app/`

Esto incluye:
- La base de datos SQLite `nexq.db` (espacios de trabajo, reuniones, transcripciones, chats, notas, interacciones con la IA)
- `nexq-before-workspaces.db`, una copia de seguridad hecha una sola vez cuando actualizaste por primera vez a los espacios de trabajo. Se elimina después de 14 días ([detalles](workspaces.md#what-happens-when-you-upgrade))
- Archivos de configuración: `config.json`, `nexq-settings.json` y `translation-config.json`, cada uno con una copia `.bak`
- Modelos de STT descargados (subdirectorio `models/`)
- Grabaciones de audio, si la grabación está activada (subdirectorio `recordings/`)
- Copias de los documentos que agregas a la biblioteca (subdirectorio `context/`)
- Índice de RAG y embeddings

Hasta la versión 3.7, macOS y Linux guardaban las grabaciones en `~/.config/com.nexq.app/recordings` y los documentos de la biblioteca en `~/.nexq/context`. Una versión más nueva los mueve a la carpeta de datos la primera vez que se inicia. Si un archivo no se puede mover, se queda donde estaba y NexQ lo intenta de nuevo en el siguiente inicio; hasta que se mueva, esa grabación no se puede reproducir en NexQ (no se elimina nada).

### Configuración restaurada o restablecida {#settings-restored-or-reset}

**Problema**: Después de iniciar NexQ, un aviso dice **Configuración restaurada** o **Se restablecieron algunos ajustes**.

**Qué ocurrió**: NexQ comprueba sus archivos de configuración cada vez que se inicia. Si un archivo no se puede leer (por ejemplo, porque el PC perdió la corriente mientras se escribía), NexQ nunca lo sustituye en silencio por los valores predeterminados.

- Mueve el archivo dañado aparte como `config.json.corrupt-` seguido de un número (igual para los otros dos archivos). Se conservan los tres más recientes.
- Si tiene una buena copia (`config.json.bak`, renovada a partir de un archivo válido al iniciar y aproximadamente cada 10 minutos), la vuelve a poner. El aviso dice **Configuración restaurada** y «NexQ restauró la última copia buena». Puedes perder los cambios de los últimos minutos.
- Si no hay una buena copia, ese archivo empieza con los valores predeterminados. El aviso dice **Se restablecieron algunos ajustes**, e indica cuáles: tus ajustes (`config.json`), tus preferencias de actualización o tus ajustes de traducción. Puede que vuelvas a ver la configuración inicial.

El aviso nombra el archivo dañado y se queda hasta que lo cierras.

**Solución**:

- Si se restauró la configuración, comprueba que el proveedor, el motor de voz y los atajos son los que esperas.
- Si se restablecieron, configura de nuevo tu proveedor y tu motor de voz. Las claves de API se guardan en el Administrador de credenciales de Windows, no en estos archivos, así que no se pierden.
- Tus carpetas de notas y herramientas pueden aparecer como **Falta** en la Biblioteca de un espacio de trabajo hasta que las agregues de nuevo. Su lugar en tus espacios de trabajo se conserva.
- Conserva el archivo `.corrupt-` hasta que estés seguro de que no falta nada. Si un problema se repite, [infórmalo](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml) con tu registro.

### Claves de API {#api-keys}

Las claves de API se guardan en el **Administrador de credenciales de Windows**, no en archivos. Puedes verlas o quitarlas desde Configuración de Windows > Administrador de credenciales, o desde el panel de Configuración de NexQ. Desinstalar NexQ las conserva, a menos que marques **Also delete my meetings, recordings, settings and API keys** (eliminar también mis reuniones, grabaciones, ajustes y claves de API) en el desinstalador. Esa casilla también elimina tus reuniones, grabaciones y ajustes, y no se puede deshacer.

## Reunir registros para un informe de error {#collecting-logs-for-a-bug-report}

NexQ (v2.27 y posteriores) escribe un archivo de registro en tu PC. Registra lo que hizo la aplicación: dispositivos de audio abiertos, conexiones de STT, errores y cuántas líneas de transcripción produjo cada lado. Nunca contiene el texto de tu transcripción, y las claves de API se eliminan automáticamente.

### Forma rápida: copiar el registro reciente {#quick-way-copy-the-recent-log}

1. Abre **Configuración → Acerca de → Diagnóstico**.
2. Haz clic en **Copiar el registro reciente**.
3. Pégalo en el campo **Logs** del [informe de error](https://github.com/naxhq/NexQ/issues/new?template=bug_report.yml).

### Adjuntar el archivo completo {#attach-the-whole-file}

Haz clic en **Abrir la carpeta del registro** en la misma sección y luego arrastra `nexq.log` al informe de error. La carpeta es:

| Windows | macOS | Linux |
|---|---|---|
| `%LOCALAPPDATA%\com.nexq.app\logs\` | `~/Library/Logs/com.nexq.app/` | `~/.local/share/com.nexq.app/logs/` |

Los registros antiguos se guardan como `nexq.1.log` a `nexq.4.log`; la carpeta nunca crece más de unos 20 MB.

### Para problemas difíciles de reproducir {#for-hard-to-reproduce-problems}

1. Activa **Registro detallado** en Configuración → Acerca de → Diagnóstico.
2. Reproduce el problema (por ejemplo, inicia una reunión y habla durante 30 segundos).
3. Copia el registro reciente o adjunta `nexq.log`, y luego vuelve a desactivar el registro detallado.

### Durante una reunión {#during-a-meeting}

El **Registro de desarrollo** muestra en vivo los mismos mensajes de STT y de audio: pulsa `Ctrl+Shift+L` en la ventana de la reunión (o haz clic en el icono de terminal). Una captura de pantalla de él ayuda cuando el archivo de registro no está disponible, por ejemplo en versiones anteriores a la v2.27.

Echa un vistazo a un registro antes de publicarlo: pueden aparecer en él nombres de archivos, nombres de dispositivos y mensajes de error de los proveedores.

## ¿Sigues necesitando ayuda? {#still-need-help}

Si tu problema no está cubierto aquí, estas guías pueden ayudarte:

- [Guía de configuración del audio](audio-setup.md): configuración detallada de los dispositivos de audio y solución de problemas
- [Guía de proveedores de IA](ai-providers.md): configuración, comparación y opciones de los proveedores
- [Usar Context Intelligence (RAG)](rag-context.md): problemas de carga e indexación de documentos
- [Espacios de trabajo](workspaces.md): espacios de trabajo, la Biblioteca y la actualización
- [Chat del espacio de trabajo](workspace-chat.md): preguntas sobre reuniones y archivos
- [Primeros pasos](getting-started.md): guía de la configuración inicial
