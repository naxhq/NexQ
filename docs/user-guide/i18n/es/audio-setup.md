---
sourceHash: ce84095e1123
sidebarLabel: Configuración del audio
description: Cómo captura NexQ los dos lados de una llamada, cómo elegir micrófono y salida, distinguir hablantes, grabar y resolver problemas de audio.
---

# Guía de configuración del audio {#audio-setup-guide}

NexQ usa un modelo de audio de dos partes para capturar y transcribir por separado los dos lados de una conversación. Esta guía explica cómo funciona la captura de audio, cómo configurar tus dispositivos y cómo resolver los problemas de audio más habituales.

## Cómo funciona el audio de dos partes {#how-dual-party-audio-works}

NexQ captura dos flujos de audio independientes:

- **Canal «Tú»**: tu micrófono, que captura tu voz
- **Canal «Otros»**: captura de la salida del sistema (WASAPI en Windows, Core Audio taps en macOS 14.2 o posterior, PipeWire en Linux), que captura a los participantes remotos

Cada canal tiene su propio:
- Dispositivo de audio
- Proveedor de STT (se puede usar uno distinto para cada uno)
- Control de silencio (pausa la transcripción sin detener la captura de audio)
- Medidor del nivel de audio (para supervisarlo en tiempo real)

Esta separación garantiza una transcripción limpia con etiquetas de hablante precisas.

## Ajustes de los dispositivos de audio {#audio-device-settings}

![Panel de configuración de Audio y dispositivos](../../website/public/screenshots/docs/settings-audio-devices.webp)

El panel de ajustes de Audio y dispositivos ofrece controles para elegir y probar los dispositivos de entrada y de salida, configurar las opciones de grabación y supervisar los niveles de audio en tiempo real.

## Elegir tu micrófono {#selecting-your-microphone}

### Configuración {#configuration}

1. Abre Configuración (`Ctrl+,`) > Audio
2. En **«Tú» (Micrófono)**, elige tu dispositivo de entrada en la lista desplegable
3. Elige la entrada de tu micrófono; una interfaz de audio también puede aparecer como una entrada de salida distinta con el mismo nombre
4. Haz clic en **Probar** para verificarlo: el medidor de picos en vivo debe reaccionar cuando hablas

### Cómo elegir el micrófono adecuado {#choosing-the-right-microphone}

- **Micrófono integrado del portátil**: sirve para un uso informal, pero capta el ruido ambiental
- **Micrófono de auriculares USB**: el mejor para reuniones. Reduce el eco y el ruido de fondo
- **Micrófono USB externo**: el mejor para grabar clases o en entornos silenciosos
- **Auriculares Bluetooth**: funcionan, pero pueden introducir una ligera latencia de audio

### Comprobar los niveles del micrófono {#checking-microphone-levels}

Si el medidor de nivel apenas se mueve cuando hablas:

1. Abre **Configuración de Windows > Sistema > Sonido > Entrada**
2. Selecciona tu micrófono y sube el **Volumen de entrada**
3. Vuelve a NexQ y prueba de nuevo
4. El medidor debe mostrar picos claros cuando hablas a un volumen normal

## Captura del audio del sistema {#system-audio-capture}

### Cómo funciona {#how-it-works}

NexQ graba el audio que se reproduce por el dispositivo de salida que elijas, incluidos Zoom, Teams, Google Meet y otras aplicaciones.

- **Windows 10 y 11:** loopback nativo de WASAPI.
- **macOS 14.2 y posterior:** un tap nativo de Core Audio en la salida elegida. La entrada y la salida de la misma interfaz de audio siguen siendo independientes.
- **Linux (beta):** PipeWire graba lo que se reproduce en la salida elegida. La mayoría de las distribuciones desde 2022 usan PipeWire (con `pipewire-pulse` en lugar de PulseAudio). Sin él, NexQ recurre a ALSA y no puede grabar el otro lado.
- **No hace falta ningún cable virtual** en estas plataformas.
- **Permisos de macOS:** concede a NexQ acceso al micrófono y a la grabación del audio del sistema en **Ajustes del Sistema > Privacidad y seguridad**. Vuelve a abrir NexQ si macOS lo pide.
- **Versiones anteriores de macOS:** la captura nativa de la salida no está disponible. En su lugar se puede elegir un dispositivo de loopback virtual expuesto como entrada.

### Configuración {#configuration-1}

1. Abre Configuración > Audio
2. En **«Otros»**, deja **Escuchar** en **Sonido PC** y elige el dispositivo de salida por el que tu aplicación de reuniones reproduce el audio
3. Haz clic en **Probar**: el medidor debe reaccionar cuando hablan los participantes remotos o cuando se reproduce cualquier audio por ese dispositivo

### Qué dispositivo de salida elegir {#which-output-device-to-select}

Elige el dispositivo que tu aplicación de conferencias (Zoom, Teams, etc.) usa para la salida de audio:

- **Altavoces**: si usas altavoces externos (no se recomienda para reuniones por el eco)
- **Auriculares / diadema**: la mejor opción. NexQ captura el flujo de audio aunque vaya a tus auriculares
- **Dispositivo de salida predeterminado**: si no estás seguro, normalmente es el correcto

Puedes comprobarlo reproduciendo audio en tu aplicación de reuniones y viendo que el medidor de nivel de «Otros» de NexQ reacciona.

## Escuchar: lo que oyen «Otros» {#listen-to-what-them-hears}

En **Configuración > Audio y dispositivos**, la tarjeta «Otros» tiene una fila **Escuchar**. Siempre está ahí, en una línea con tres opciones cortas, y contiene todo lo relativo a lo que oyen «Otros». Pasa el cursor por una opción, o por la **i** junto a **Escuchar**, para ver la explicación más larga:

| Opción | Lo que oyen «Otros» |
|---|---|
| **Sonido PC** (sonido de este PC) | Todo lo que tu PC reproduce por la salida que elijas (altavoces o auriculares). Es el valor predeterminado y la forma en que NexQ oye una llamada. |
| **Una app** | Solo la aplicación que elijas de la lista, de modo que la música, un video en otra pestaña y los sonidos de notificación quedan fuera. |
| **Micrófono** (un micrófono) | Un micrófono que elijas, para una sala o un cable virtual. No es el sonido que reproduce tu PC: un micrófono oye el aire de la sala. |

Las tarjetas están alineadas: las filas **Reconocimiento de voz** e **Idioma** quedan a la misma altura en «Tú» y «Otros», y la barra de nivel de cada tarjeta está justo debajo de su propia fuente.

Elegir una opción define todo lo que va con ella, de modo que el dispositivo y la aplicación nunca pueden estar en desacuerdo. Si eliges **Una app** mientras «Otros» estaba en un micrófono, «Otros» pasa a esa aplicación al instante, y una aplicación elegida sin ninguna reunión en curso es la que usarán las próximas reuniones.

### Una app {#one-app}

Esto requiere **Windows 11 (compilación 20348 o posterior)**. En un Windows más antiguo, **Una app** aparece atenuado con **Requiere Windows 11** al lado, y **Sonido PC** sigue funcionando. En macOS el audio por aplicación todavía no está disponible. Tampoco se usa en una reunión presencial: la sala es un solo micrófono.

Elige la aplicación en la lista **Aplicación**. La primera fila, **Aplicación de llamadas, detectada automáticamente**, sigue la llamada que NexQ ve (Zoom, Teams, o el navegador en el que se ejecuta un Google Meet, mediante la [detección de reuniones](meeting-detection.md)) y usa todo el sonido mientras no hay llamada, para que no se pierdan las primeras palabras de una llamada. Debajo están las aplicaciones de llamadas que se están ejecutando, todos los navegadores en ejecución (Chrome, Edge, Firefox, Brave, Opera, Vivaldi y Arc, de modo que un Google Meet en Chrome está a un clic incluso mientras nadie habla) y cualquier otra aplicación que haya abierto un flujo de audio, cada una con su icono y **Reproduciendo** o **En ejecución**. Si tu aplicación guardada está cerrada, se queda en la lista como **No se está ejecutando**. El propio NexQ nunca aparece en la lista. Inicia primero la aplicación si no está.

Tu elección se guarda. NexQ recuerda la aplicación por el nombre de su programa, no por una copia en ejecución, así que la encuentra de nuevo cuando la aplicación se reinicia o cuando reinicias NexQ. Un navegador se captura entero: todas sus pestañas y ventanas, no solo la llamada.

Con un motor de voz local, las primeras palabras en vivo de una frase de «Otros» pueden tardar un poco más con **Una app**. En las pruebas, la mayoría de las primeras palabras aparecieron tras unos 0,5 segundos, y el 1 de cada 20 más lento tras entre 1,0 y 1,3 segundos, frente a unos 0,9 segundos cuando el mismo audio se leía desde un archivo. Es igual que en la 3.3.0, y la línea terminada llega aproximadamente 1 segundo después de que quien habla hace una pausa, como antes.

### Cambiar durante una reunión {#switch-in-a-meeting}

La elección se aplica al instante, y solo cambia «Otros»: la transcripción sigue funcionando y no se reinicia nada. Durante una reunión, una línea bajo la fila indica lo que oyen ahora «Otros» (por ejemplo **Ahora: solo Zoom**), y un pequeño indicador en la ventana de la reunión muestra las mismas palabras. Haz clic en el indicador para cambiar solo en esta reunión; tu ajuste guardado se mantiene. Si cambias el ajuste en Configuración mientras una reunión está en curso, se aplica al instante y sustituye la elección que hiciste en la reunión. Si «Otros» está en un micrófono, el indicador lo dice y remite a Configuración.

### Si la aplicación está en silencio o no se está ejecutando {#if-the-app-is-quiet-or-not-running}

- Si la aplicación no ha hecho ningún sonido durante unos 15 segundos, la ventana de la reunión muestra **Sin audio de Zoom** (con el nombre de la propia aplicación).
- Si no se está ejecutando, el aviso dice además **Zoom no se está ejecutando**, unos segundos después de que se cerró. «Otros» se queda en silencio hasta que se inicia de nuevo, y NexQ se conecta a ella por sí mismo cuando eso ocurre.
- El aviso tiene **Usar todo el sonido de este PC**, que cambia esta reunión a todo el sonido, y una X para descartarlo. Desaparece cuando vuelve el sonido.
- NexQ nunca cambia por su cuenta a todo el sonido, así que la música no puede colarse en tu transcripción sin que tú lo decidas.

### Cancelación de eco {#echo-cancellation}

La cancelación de eco sigue usando todo el sonido de este PC, elijas lo que elijas. Tu micrófono se mantiene limpio aunque «Otros» escuche una sola aplicación. No aparece en la tarjeta cuando «Otros» es un micrófono. Consulta [Eco o retroalimentación](#echo-or-feedback).

### Niveles {#levels}

El cuadro **Niveles** (antes Live Monitor) muestra medidores en vivo, para que veas que el dispositivo o la aplicación correctos están haciendo sonido, antes de una reunión y durante ella. Tiene el botón de actualizar arriba a la derecha y dos listas:

- **Dispositivos** (izquierda): cada micrófono y cada salida de este PC con un medidor en vivo. Cada fila tiene un pequeño interruptor **Tú | Otros**. **Tú** hace de ese dispositivo la fuente de «Tú». **Otros** lo hace la fuente de «Otros»: un micrófono pone **Escuchar** en **Micrófono**, y una salida lo pone en **Sonido PC** con esa salida.
- **Aplicaciones** (derecha): las aplicaciones que se están ejecutando o reproduciendo sonido, navegadores incluidos, cada una con un medidor en vivo y un interruptor **Otros**. **Otros** pone **Escuchar** en **Una app** con esa aplicación. Mientras «Otros» sigue **Aplicación de llamadas, detectada automáticamente**, una línea lo indica y la aplicación seguida se marca cuando se encuentra una llamada.

Los cuadros y las tarjetas de arriba siempre coinciden: cambia uno y el otro lo sigue. Solo se marca lo que realmente está en uso, cada uno con una marca de verificación y el nombre del lado: «Tú» en su dispositivo, y «Otros» en su micrófono, en su salida (Sonido PC) o en su aplicación. Con **Una app**, la salida que usabas antes no se marca, porque solo lleva la referencia del eco. En ese caso, la barra de nivel de «Otros» de la tarjeta sigue el medidor propio de la aplicación, aunque la aplicación reproduzca por otra salida.

## Reuniones presenciales {#in-person-meetings}

Elige **Presencial** cuando inicies una reunión en una sala. Un solo micrófono graba a todos, y la transcripción lo etiqueta como **Sala** ([Hablantes](#speakers) puede distinguir las voces). Tú y Otros no se usan.

Bajo las dos tarjetas, **Micrófono de la sala** elige ese micrófono. Empieza con:

- el micrófono de Otros, cuando **Escuchar** está en **Micrófono** (un micrófono de sala o de conferencias que hayas configurado para esto)
- en caso contrario, tu micrófono de **Tú**

La elección es solo para esa reunión. Tu configuración para las reuniones en línea no cambia, así que **Otros** sigue oyendo este PC en la próxima llamada. Una reunión iniciada desde el atajo o la bandeja usa el valor predeterminado.

Durante la reunión, la tarjeta **Otros** de **Configuración > Audio y dispositivos** muestra el micrófono de la sala. Elegir otro micrófono ahí, o en **Niveles**, graba la sala con él al instante. **Sonido PC** y **Una app** aparecen atenuados: una sala no tiene sonido de PC que grabar.

## Transcripción en macOS {#transcription-on-macos}

La captura de audio y el reconocimiento de voz son cosas distintas. Elige un proveedor para **cada** parte:

- **Parakeet TDT local:** descarga el modelo una vez y luego elígelo para «Tú» y «Otros». Consume cada flujo de audio nativo elegido sin una clave de API.
- **Proveedores en la nube:** configura su clave de API antes de iniciar la captura.
- **Web Speech:** depende del servicio de voz del navegador integrado y puede devolver `service-not-allowed` en macOS. No sustituye la captura de la salida elegida.

Parakeet muestra las palabras mientras hablas, como parciales en vivo que se asientan en una línea. Una línea termina con una pausa corta de unos 0,6 segundos (algo menos cuando la línea ya es larga), y ninguna línea dura más de 15 segundos. El procesamiento del modelo añade latencia; un medidor de nivel activo no implica una transcripción inmediata.

## Idioma de cada lado {#language-for-each-side}

Cada tarjeta de **Configuración > Audio y dispositivos** tiene un menú **Idioma**. Empieza en **Predeterminado**, que sigue el idioma de transcripción; elige otro para transcribir ese lado (Tú, Otros o Sala) en su propio idioma, por ejemplo tú en inglés y los demás en español. Consulta [Un idioma distinto para cada lado](ai-providers.md#a-different-language-for-each-side).

## Hablantes {#speakers}

**Configuración > Hablantes y personas** (en el grupo Reunión, justo después de Calendario) tiene una tarjeta **Hablantes** con el interruptor **Distinguir hablantes** (desactivado de forma predeterminada). Un segundo interruptor debajo, [Reconocer a las personas que he nombrado](#recognize-people), también está desactivado de forma predeterminada. Nombra a las personas del otro lado de una llamada, o de la sala en una reunión presencial, como **Hablante 1**, **Hablante 2** y así sucesivamente. Tu propia voz siempre es **Tú**. No hay un segundo interruptor de hablantes en los ajustes de voz: este controla ambas formas de hacerlo.

Bajo el interruptor, **Cómo** elige quién hace el trabajo:

- **La mejor disponible**: lo hace Deepgram cuando «Otros» (o la Sala) usa Deepgram Nova. Para todos los demás motores, incluidos Deepgram Flux, Groq y los motores locales, lo hace el propio modelo de voz de NexQ en este PC.
- **Solo en este PC**: nunca pide a un servicio en línea; lo hace el modelo de voz de este PC para todos los motores.

Cuando lo hace Deepgram, una línea se corta donde cambia su hablante. Como en una grabación importada, una sola palabra o una frase de menos de medio segundo dentro de la frase de alguien se queda en su línea. Durante una reunión, hasta tres palabras atribuidas a otra persona en mitad de una frase también vuelven a esa línea en cuanto la primera persona sigue hablando.

Una línea debajo indica qué ocurre ahora con «Otros», por ejemplo **Otros: Deepgram distingue hablantes**, **Otros: este PC**, o **Requiere el modelo de voz de 28 MB** con un botón **Descargar**. Activar el interruptor para un lado que gestiona este PC descarga el modelo una sola vez. Durante una reunión, solo uno de los dos nombra las líneas de un lado. Cuando lo hace Deepgram y el modelo de voz también está en este PC, NexQ escucha las voces mientras tanto y comprueba los hablantes de Deepgram una vez, justo después de la reunión: una línea que suena como otra persona de la reunión pasa a esa persona, y un hablante formado solo por palabras de otras personas desaparece. Una línea que tú diste a alguien se queda, y también todos los nombres que escribiste. Si en ese lado hay una sola voz, no se comprueba nada. Cambiar durante la reunión a un motor cuyos hablantes se distinguen de otra forma reinicia los números de los hablantes: entonces no se comprueba nada y no se aprende ninguna voz de esa reunión para el otro lado. Si NexQ no puede comprobar si el modelo de voz está en tu PC, la línea lo dice y un botón **Reintentar** vuelve a preguntar (no descarga nada).

Una configuración sin motor de voz guardado (una instalación nueva, o una antigua que nunca eligió) empieza en este PC: Parakeet en ambos lados, mostrado como **Requiere configuración** hasta que descargues el modelo o elijas otro motor. NexQ nunca empieza con Web Speech ni con un motor en línea que no hayas elegido.

El modelo de voz es CAM++ (Apache-2.0, entrenado con VoxCeleb) y cuesta aproximadamente el 4 % de un núcleo. Se ejecuta en tu PC: no sale ningún audio de él. No se puede usar con Web Speech ni con Windows Speech, que escuchan fuera de NexQ; la línea lo indica.

- Cambia el nombre de un hablante en una línea de la transcripción. El nombre se mantiene durante toda la reunión.
- Si una línea está bajo la persona equivocada, haz clic en su etiqueta de hablante (o haz clic derecho en la línea y elige **Cambiar hablante**) y luego en la persona correcta. NexQ pregunta entonces qué mover: **Solo esta línea** o **Todas las líneas de Hablante 2**. Todas las líneas incluye lo que esa persona diga después, así que si cada línea de «Hablante 2» es en realidad de Alice, un solo paso las corrige todas. Si escribes el nombre de alguien que ya está en la reunión y pulsas **Renombrar en todas** (o Enter), también se mueven todas las líneas, en lugar de crear dos personas con el mismo nombre. Para mover solo una línea, también a una persona nueva, escribe el nombre y pulsa **Solo esta línea**. **Deshacer** vuelve a poner al hablante detectado en esa línea, y **Deshacer para todas las líneas** revierte todo el cambio. Si cambias el motor de voz o su idioma durante la reunión, o se corta la conexión con Deepgram, los números de hablante pueden empezar de nuevo: las líneas ya movidas se quedan donde están, pero las nuevas ya no se mueven. La reunión guardada y la IA usan la persona que elegiste. Las líneas de **Tú** y **Sala** no se pueden cambiar.
- Cuando termina la reunión, NexQ examina la reunión entera una vez más y une los hablantes que al principio distinguió por error. Un hablante al que cambiaste el nombre nunca se une a otro.
- Dos personas hablando a la vez, las respuestas muy cortas («sí», «claro») y las voces parecidas son los casos difíciles: espera una línea de vez en cuando bajo el hablante equivocado.
- Tu propio micrófono («Tú») nunca se analiza en una reunión en línea. En una reunión presencial todos están en el micrófono de la sala, así que se analizan todas las voces, y el motor usado es el definido para «Otros» (mostrado como Sala).
- Las reuniones que ya tienes no se cambian por sí solas, salvo justo después de una importación o de **Transcribir de nuevo** (siguiente sección). Para agregar hablantes tú mismo a una, pulsa **Reconocer personas** en ella.

### Hablantes en una reunión pasada {#speakers-in-a-past-meeting}

Una reunión que se grabó sin hablantes, se importó desde un archivo o se transcribió de nuevo con un motor que no distingue hablantes tiene a todos los del otro lado como un solo **Hablante**. NexQ puede escuchar la grabación guardada en este PC con el mismo modelo de voz, distinguir las voces y asignar un hablante a las líneas de las otras personas. No sale nada de tu PC. Se inicia de dos maneras:

- Por sí solo, después de una importación o de **Transcribir de nuevo** con un motor sin hablantes, cuando el interruptor **Distinguir hablantes** está activado, el modelo de voz está en este PC y la transcripción no tiene hablantes. Desactiva el interruptor para evitarlo.
- Cuando pulsas **Reconocer personas** en la reunión (consulta [Reuniones pasadas e importadas](#past-and-imported-meetings)). Necesita **Reconocer a las personas que he nombrado** activado. Con ese interruptor desactivado no hay botón para esto, solo la ejecución automática.

En ambos casos:

- Necesita la grabación guardada y el modelo de voz en este PC (el botón **Descargar** de arriba).
- Se ejecuta en segundo plano, una reunión cada vez, y aparece en los trabajos de la parte superior de la lista de reuniones. Como otros trabajos que usan tu procesador, espera mientras hay una reunión en curso.
- El resultado es una **nueva versión de la transcripción** llamada **Speakers found on this PC**. Las palabras son las que tenías; solo los hablantes son nuevos. Si la transcripción que usabas es aquella de la que partió, la nueva pasa a ser la que se usa, y la anterior se queda en **Versiones**, así que puedes volver a ella con **Usar esta transcripción**. Las ediciones que hiciste en las líneas se conservan.
- Nunca se cambian: tus propias líneas (**Tú**), una línea que diste a otro hablante, y cualquier hablante al que cambiaste el nombre o que vinculaste a una persona (conserva sus líneas y su número).
- Una grabación de una llamada se lee solo en la pista del otro lado. Una grabación mezclada, o una con todos en una sola pista, se lee entera, y una reunión presencial se lee desde la sala.
- Una reunión grabada en vivo con un motor de voz de este PC tiene tiempos de línea que solo se acercan al audio. NexQ calcula dónde se dijo cada línea y le da un hablante solo cuando una voz cubre claramente ese tramo. Una línea que no puede ubicar se queda como estaba.
- Si se encuentra una sola voz, no se cambia nada y no se crea ninguna versión.
- Una reunión que ya tiene hablantes de su servicio de voz, por ejemplo Deepgram, los conserva: la ejecución automática la deja como está, y **Reconocer personas** solo calcula sus voces, sin cambiar la transcripción.
- Cuando se inicia por sí solo con **Reconocer a las personas que he nombrado** activado, las voces de la nueva versión se guardan y se comparan con las personas que conoces, con las mismas reglas que en una reunión en vivo (una coincidencia cercana nombra al hablante, una aceptable muestra **¿Juan?**, y un nombre que escribiste nunca se cambia).
- Para cambiar tú mismo quién dijo una línea, haz clic en el nombre del hablante en una línea del otro lado (o haz clic derecho en la línea y elige **Cambiar hablante**) y luego en la persona correcta de esta reunión. NexQ pregunta qué darle: **Solo esta línea** o **Todas las líneas de Hablante 2 (9)**, con el número de líneas. Una línea sin ningún hablante ofrece **Todas las líneas sin hablante (97)**, así que una reunión transcrita de nuevo con un motor que no distingue hablantes se arregla en un solo paso, siempre que la reunión ya tenga una persona con líneas a la que dárselas. Si ninguna línea tiene hablante (por ejemplo, con la detección de hablantes desactivada), no hay nadie entre quien elegir y no se ofrece **Cambiar hablante**. El cambio se guarda junto a la línea original como cualquier otra edición, así que las palabras que editaste se conservan, y **Deshacer** o **Restaurar todas las ediciones** lo revierte. Un hablante que se queda sin líneas desaparece de la transcripción y de la pestaña **Hablantes**, y los números de ahí siguen a las líneas. **Reconocer personas** deja estas líneas donde las pusiste. Las líneas de **Tú** no se pueden cambiar, y no se ofrece mientras **Mostrar original** está activado. Para cambiar el nombre de la persona, usa **Renombrar a Hablante 2** en el mismo cuadro.

### Reconocer personas {#recognize-people}

Bajo el interruptor **Distinguir hablantes** hay un segundo, **Reconocer a las personas que he nombrado** (desactivado de forma predeterminada). Con él activado, NexQ recuerda la voz de cada persona a la que pones nombre, de modo que las reuniones posteriores nombran a esa persona por ti. Necesita el modelo de voz en este PC (Configuración muestra **Requiere el modelo de voz de 28 MB** y un botón **Descargar** hasta que esté) y un motor al que NexQ escuche, así que no está disponible con Web Speech ni con Windows Speech. También funciona cuando Deepgram Nova nombra las líneas: durante la reunión, el modelo de voz solo escucha voces.

Cómo funciona:

- Pon nombre a un hablante (en la pestaña Hablantes, o en la superposición durante la reunión). Durante una reunión en vivo, NexQ agrega a esa persona y guarda una huella de voz suya cuando se guarda la reunión. En una reunión que ya tienes, NexQ pregunta primero (consulta [Reuniones pasadas e importadas](#past-and-imported-meetings)). Un hablante necesita unos 10 segundos de habla en la reunión para tener una.
- En una reunión posterior, cuando un hablante ha hablado durante unos 10 segundos de habla clara, NexQ compara la voz con las personas que conoce, y vuelve a mirar cada 10 segundos más o menos. Una coincidencia cercana nombra al hablante en la transcripción en vivo y en la lista de hablantes, con una pequeña marca que indica que el nombre salió de una voz que NexQ recuerda. Una coincidencia aceptable muestra un nombre con un signo de interrogación, por ejemplo **¿Juan?**, con una marca para confirmar y una cruz para decir que no (también en una tarjeta en la parte inferior de la superposición). Todo lo más débil se queda como **Hablante 1**.
- Un nombre que ya se muestra solo cambia cuando otra persona es claramente una mejor coincidencia en dos comprobaciones seguidas. La reunión nunca crea personas ni huellas de voz por sí misma: una voz solo se guarda después de que se guarda la reunión, y una coincidencia que no confirmaste no enseña nada a NexQ.
- Cuando termina la reunión, NexQ comprueba cada voz una vez más con la grabación completa. Lo que decidiste durante la reunión (un nombre que escribiste, un **¿Juan?** que confirmaste o rechazaste) siempre prevalece sobre esa comprobación final.
- Un nombre que escribiste nunca lo cambia una coincidencia, ni en vivo ni después de la reunión. Cada persona se usa una vez por reunión. Decir que no a **¿Juan?** enseña a NexQ que esa voz no es de Juan.
- Si escribes un nombre que ya pertenece a alguien (un segundo **Jack**) en una reunión pasada, NexQ comprueba la voz. Cuando un Jack conocido se parece claramente a ella, pregunta **¿Actualizar la voz de Jack con esta reunión?**. En caso contrario pregunta **¿Es el mismo Jack de Weekly sync?** con un botón por persona y **Persona nueva**. Las personas que comparten un nombre aparecen como **Jack** y **Jack · 2**.
- Una persona mantiene un solo color en todas las reuniones. Si una reunión tiene a la persona en la invitación del calendario, eso hace una coincidencia ligeramente más probable.
- Las reuniones celebradas con el interruptor activado se comparan automáticamente. Para las reuniones que ya tienes, o las importadas, usa **Reconocer personas** (siguiente sección).
- La comparación es una estimación. En nuestras pruebas con grabaciones de reuniones no nombró mal a nadie con el ajuste que usa NexQ, pero esas grabaciones se hicieron con los mismos micrófonos; espera menos coincidencias, no más errores, en salas y dispositivos distintos.

#### Reuniones pasadas e importadas {#past-and-imported-meetings}

Puedes enseñar a NexQ voces de una reunión que ya tienes, no solo de las reuniones grabadas después de activar el interruptor. Necesita el modelo de voz en este PC y, salvo que las voces de la reunión ya estén guardadas, su grabación guardada. Todo se ejecuta en este PC.

**Reconocer personas.** Pulsa **Reconocer personas** en la parte superior de la pestaña Hablantes de la reunión, junto al recuento de sus hablantes (por ejemplo **11 hablantes, 4 con nombre**, o **Aún no hay hablantes**). También puedes elegirlo en el menú **IA** de la reunión (sección **Memoria y personas**), o hacer clic derecho en la reunión de la lista y elegir **Reconocer personas**. Con **Reconocer a las personas que he nombrado** desactivado, está desactivado en todas partes: la pestaña Hablantes dice que actives el interruptor en Ajustes y tiene un botón **Abrir Ajustes**, y los menús dicen lo mismo. Con el interruptor activado también está desactivado, y su texto al pasar el cursor dice por qué, mientras la reunión todavía se está grabando o ya hay otro trabajo de hablantes en curso en ella y, cuando todavía hay que leer voces, cuando falta el modelo de voz o la grabación.

- NexQ lee la voz de cada hablante a partir de la grabación. Si la reunión aún no tiene hablantes, primero distingue las voces y lo guarda como una nueva transcripción llamada **Speakers found on this PC** en **Versiones**, con las reglas de [Hablantes en una reunión pasada](#speakers-in-a-past-meeting). Una reunión que ya tiene hablantes, por ejemplo de Deepgram, conserva su transcripción tal como está. Si las voces de la reunión ya están guardadas (se grabó con el interruptor activado), la grabación no se lee de nuevo. Los hablantes a los que ya pusiste nombre también están en la revisión, con las personas cuyo nombre coincide.
- Se ejecuta en segundo plano. En lugar del botón, una barra de progreso muestra el paso (**Separando voces**, **Leyendo voces 4/11**, **Comparando**) y un porcentaje, con **Cancelar** al lado, y la lista de reuniones también muestra el trabajo. Si se detiene con un error, la pestaña Hablantes dice **El reconocimiento de personas se detuvo** y por qué, con **Reintentar** y **Quitar**.
- Cuando termina, se abre la revisión **¿Quién habló en esta reunión?** si estás viendo esa reunión. En cualquier otro sitio, un mensaje dice **Reconocer personas terminó en «Weekly sync». Revisa quién habló.** con **Revisar**, que abre la reunión y la revisión. Si no hay nada que revisar, el mensaje dice **No hay nada que revisar en «Weekly sync».** **Omitir** cierra la revisión sin cambiar nada, y **Revisar resultados**, junto a **Reconocer personas**, la abre de nuevo.
- La revisión tiene una fila por hablante, primero el que más habló, y una línea como **Reconocidos: 3 · Voces nuevas: 2 · Por revisar: 1**. Cada fila puede reproducir una muestra corta de la voz y pregunta **¿Quién es?**: una persona a la que NexQ cree que se parece la voz, con un porcentaje, **Persona nueva** u **Otra persona**. Cuando dos personas suenan parecido, lo dice y eliges una. Cuando un nombre ya pertenece a alguien, pregunta **La misma persona** o **Una persona distinta**. Una voz con muy poca voz limpia lo dice. Tu propia voz aparece como **Tú**, y los hablantes que ya confirmaste esperan en **Ya confirmados (2)**.
- Dos hablantes que suenan como la misma persona reciben **Unir con Jack**: al guardar, sus líneas pasan a ese hablante y sus voces se combinan. **Deshacer unión** lo revierte antes de eso.
- No se nombra, crea ni guarda nada hasta que pulsas **Guardar nombres**, y solo se guardan las filas marcadas. Una fila guardada vincula al hablante con la persona, le cambia el nombre por el de la persona y enseña a la persona la voz de esta reunión; **Persona nueva** crea a la persona.
- Después de guardar, un mensaje dice **Nombres guardados.** con **Deshacer**, que revierte las personas, los nombres y las voces que añadió la revisión. Solo vale para el último guardado: se rechaza después de uno más reciente, o después de que la reunión haya cambiado.

**Cambiar el nombre de un hablante en una reunión que ya tienes.** Con el interruptor activado, el nuevo nombre se guarda al instante. Si el hablante tiene una huella de voz en esa reunión, aparece bajo el nombre una breve pregunta, sin ventana:

- Un nombre que nadie tiene: **¿Recordar la voz de Jill?** con **Recordar** y **Ahora no**. **Recordar** agrega a Jill como persona con esta voz.
- El nombre de una persona que NexQ conoce, y la voz coincide: **¿Actualizar la voz de Jill con esta reunión?** con **Actualizar** y **Ahora no**. **Actualizar** agrega la voz de esta reunión a Jill. NexQ guarda hasta 8 voces por persona, y las 2 primeras nunca se descartan.
- Un nombre que comparten varias personas sigue preguntando primero **¿Es el mismo Jack de Weekly sync?**.
- **Ahora no** conserva el nombre y no aprende nada.
- Si el hablante todavía no tiene una huella de voz en esta reunión, la pregunta es **Buscar esta voz**, que ejecuta **Reconocer personas** para esta reunión y, cuando termina, abre la revisión.

Con el interruptor desactivado, cambiar un nombre es solo cambiar un nombre, y no se pregunta ni se guarda nada.

#### Tu propia voz {#your-own-voice}

NexQ también aprende tu propia voz, a partir de tu micrófono en las reuniones en línea. Cuando has hablado durante al menos 10 segundos de habla clara en una reunión en línea, esa reunión agrega una muestra de tu voz. Solo se usa el micrófono, y solo mientras nadie del otro lado está hablando, de modo que la voz de la otra parte que se cuela en tu micrófono no se confunda con la tuya. Las reuniones presenciales nunca la aumentan, porque allí un solo micrófono oye a todos.

En una reunión presencial, un hablante cuya voz coincide con la tuya se muestra como **Tú**, en vivo y después de la reunión, con las mismas reglas que para las demás personas (una coincidencia cercana nombra al hablante, una aceptable pregunta **¿Tú?**). En la lista de hablantes de la reunión, la coincidencia se guarda como la persona **Tú**; las líneas de la transcripción conservan sus etiquetas de hablante normales.

En **Personas**, **Tú** aparece primero con su propia barra de calidad (crece con cada reunión en línea en la que se te oyó). No puedes cambiarle el nombre, combinarla ni olvidarla por separado. **Olvidar a todos** también la elimina, y NexQ la vuelve a aprender en tu próxima reunión en línea. NexQ la aprende y la usa solo mientras **Reconocer a las personas que he nombrado** está activado.

**Configuración > Hablantes y personas**, bajo la tarjeta Hablantes, tiene una sección **Personas**. Enumera a todos los que NexQ recuerda, con sus reuniones, cuándo se les oyó por última vez y qué tan bien se conoce su voz. Puedes cambiar el nombre de una persona, combinar dos entradas que son la misma persona, ver sus reuniones, olvidar a una persona u **Olvidar a todos**. Al desactivar el interruptor se conserva lo que se recuerda y se pregunta si también quieres olvidarlo.

Qué se guarda y dónde:

- Para cada persona: un nombre, un color y hasta 8 huellas de voz (más hasta 8 huellas de «esta no es esa persona»). Para cada hablante de una reunión: una huella de voz de esa reunión. Una huella de voz es una lista de números que describe una voz. No es una grabación y no se puede reproducir.
- Todo se guarda en la base de datos de NexQ en este PC. Nunca se envía a Deepgram, a un proveedor de IA ni a nadie más. Las exportaciones, la búsqueda, el chat Preguntar sobre la reunión, el chat del espacio de trabajo y el servidor MCP nunca incluyen huellas de voz ni la lista de personas. Solo ven los nombres de hablante escritos en una reunión.
- NexQ guarda copias de seguridad locales de su archivo de base de datos (por ejemplo antes de una actualización, y copias de recuperación). Están junto a la base de datos en este PC y también contienen estas huellas.
- Eliminar una reunión elimina sus propias huellas de voz. Las huellas que una persona aprendió de ella se quedan con esa persona hasta que olvides a la persona.
- **Olvidar** elimina a la persona y todas sus huellas. Los nombres ya escritos en las reuniones se quedan, pero ya no están vinculados a nadie y usan su color normal.

## Grabación {#recording}

NexQ puede grabar el audio de la reunión junto con la transcripción en vivo.

### Activar la grabación {#enabling-recording}

1. Abre Configuración > Audio
2. Activa **Grabación**
3. Las grabaciones se guardan en el directorio de datos de la aplicación (`%APPDATA%\com.nexq.app\`)

### Cómo se guardan las grabaciones {#how-recordings-are-stored}

Las grabaciones nuevas mantienen tu micrófono («Tú») y el otro lado («Otros») en dos pistas separadas dentro de un mismo archivo. En NexQ se reproducen como una sola mezcla, así que oyes toda la llamada. Mantener los lados separados permite que NexQ trabaje después con cada uno por su cuenta. El coste es el tamaño: una grabación nueva es aproximadamente un 50 por ciento más grande que una hecha con una versión anterior. Una grabación en la que solo se oyó un lado se queda como una sola pista. Las grabaciones hechas antes de este cambio siguen funcionando y no se modifican.

Para eliminar automáticamente las grabaciones antiguas, consulta [Conservar grabaciones y transcripciones](configuration.md#keeping-recordings-and-transcripts).

### Reproducción {#playback}

- Abre una reunión pasada desde el historial de reuniones del lanzador
- Usa los controles de reproducción para volver a oír el audio con la transcripción sincronizada
- Salta a momentos concretos con los marcadores o las secciones por tema

## Problemas de audio habituales {#common-audio-issues}

### No se detecta el audio del sistema {#no-system-audio-detected}

**Problema**: El medidor de nivel de «Otros» no muestra actividad, aunque oyes a los participantes remotos.

**Solución**:

1. Comprueba que elegiste el **dispositivo de salida** correcto en NexQ: debe coincidir con el dispositivo por el que tu aplicación de reuniones reproduce el audio
2. Mira la salida que usa tu aplicación de reuniones en **Configuración de Windows > Sistema > Sonido** o en **Ajustes del Sistema > Sonido > Salida** de macOS
3. En macOS, comprueba los permisos de micrófono y de grabación del audio del sistema en **Ajustes del Sistema > Privacidad y seguridad**
4. Si el inicio falla, lee la notificación de error; NexQ no sustituye en silencio la salida no disponible por el micrófono

### El micrófono suena demasiado bajo {#microphone-too-quiet}

**Problema**: El medidor de nivel de «Tú» apenas se mueve, o la transcripción pierde palabras.

**Solución**:

1. Abre **Configuración de Windows > Sistema > Sonido > Entrada**
2. Selecciona tu micrófono y sube el control deslizante **Volumen de entrada**
3. Si el control ya está al máximo, revisa el control de ganancia físico de tu micrófono (si lo tiene)
4. Prueba a acercarte al micrófono
5. Cambia a unos auriculares USB o a un micrófono externo para tener más sensibilidad

### Eco o retroalimentación {#echo-or-feedback}

**Problema**: Las palabras del otro lado aparecen también en «Tú», tu propia voz aparece en la transcripción de «Otros», o oyes eco.

**Solución**:

- **Mantén activada la Cancelación de eco** (Configuración > Audio, activada de forma predeterminada). Con altavoces, tu micrófono también oye al otro lado; NexQ quita del micrófono lo que reproduce por la salida de «Otros» antes de transcribirlo. Funciona cuando «Otros» es un dispositivo de salida.
- **Usa auriculares.** Es la solución más eficaz. Los altavoces devuelven tu voz al loopback del audio del sistema.
- Elige una **entrada** para «Tú» y una **salida** para «Otros». Ambas pueden pertenecer a la misma interfaz de audio; elegir su entrada dos veces duplica el micrófono a propósito.
- Activa la cancelación de eco en tu aplicación de reuniones (Zoom, Teams, etc.)

### Se eligió un dispositivo de audio equivocado {#wrong-audio-device-selected}

**Problema**: NexQ está capturando el audio de un dispositivo equivocado.

**Solución**:

1. Abre Configuración > Audio
2. Revisa las selecciones de dispositivo de «Tú» y de «Otros»
3. Usa el botón **Probar** de cada dispositivo para comprobar cuál reacciona al audio
4. Si acabas de conectar o desconectar dispositivos de audio, puede que la lista de dispositivos necesite actualizarse: cierra y vuelve a abrir Configuración

### El audio se corta durante reuniones largas {#audio-cuts-out-during-long-meetings}

**Problema**: La transcripción se detiene o la captura de audio se pausa durante sesiones largas.

**Solución**:

- Comprueba que tu sistema no entra en suspensión durante la reunión (Configuración de Windows > Sistema > Energía y suspensión)
- En los dispositivos de audio USB, desactiva la suspensión selectiva de USB en las Opciones de energía
- Web Speech API gestiona mejor las sesiones largas: plantéate cambiar a ella para reuniones extensas
- Si el problema continúa, termina y reinicia la reunión para reinicializar la captura de audio

## Ruido y calidad del audio {#noise-and-audio-quality}

![Panel de configuración de los ajustes de ruido](../../website/public/screenshots/docs/settings-noise-presets.webp)

NexQ puede adaptarse a la sala en la que estás. En **Configuración > Ajustes de ruido**, la lista **Entorno de ruido** define lo sensible que es NexQ a la voz y cuánto ruido de fondo ignora. Elige **Oficina tranquila**, **Aula**, **Sala de conferencias** o **Cafetería / espacio abierto**, o déjalo en **Predeterminado** (sin filtrado de ruido) si no estás seguro. Afecta sobre todo a las reuniones presenciales. Consulta [Ajustes de ruido](configuration.md#noise-preset) para ver qué hace cada uno.

## Consejos {#tips}

- **Prueba siempre antes de las reuniones importantes.** Usa los botones Probar de Configuración > Audio para verificar ambos canales antes de empezar.
- **Usa auriculares en las reuniones.** Así evitas el eco y obtienes una transcripción más limpia del canal «Otros».
- **Revisa la selección de dispositivos después de conectar dispositivos nuevos.** Windows puede cambiar el dispositivo predeterminado, y eso puede afectar a la captura de audio de NexQ.
- **En reuniones virtuales**, NexQ captura el audio del sistema de cualquier aplicación: Zoom, Teams, Google Meet, Discord o incluso una llamada telefónica reproducida por los altavoces.
- **Silenciar un canal** pausa la transcripción STT de esa fuente, pero no detiene la captura de audio ni la grabación. Úsalo si quieres detener la transcripción un momento sin terminar la reunión.

## Siguientes pasos {#next-steps}

- [Guía de proveedores de IA](ai-providers.md): elige el mejor proveedor de STT para tu configuración de audio
- [Guía del copiloto de entrevistas](interview-copilot.md): optimiza el audio para las entrevistas
- [Guía del asistente de clases](lecture-assistant.md): configuración del audio para grabar clases
- [Solución de problemas](troubleshooting.md): más soluciones para el audio y otros problemas
