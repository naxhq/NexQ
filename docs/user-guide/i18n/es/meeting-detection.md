---
sourceHash: 94b1d9f135b5
sidebarLabel: Detección de reuniones
description: Detecta llamadas de Zoom, Teams, Meet y Webex: NexQ pregunta, inicia la reunión solo o no hace nada, y la termina cuando acaba la llamada.
---

# Detección de reuniones {#meeting-detection}

Cuando empieza una llamada en Zoom, Microsoft Teams, Google Meet, Webex u otra aplicación de llamadas, NexQ lo nota. Para cada aplicación eliges qué pasa: NexQ te pregunta, inicia una reunión por sí solo o deja esa aplicación en paz. Cuando termina la llamada, NexQ también puede terminar la reunión.

La detección de reuniones funciona en Windows, en macOS 14 (Sonoma) o posterior y en Linux con PipeWire. Lo que puede reconocer en un Mac o en Linux depende de tu sistema: consulta [macOS y Linux](#macos-and-linux). Donde no puede funcionar, el interruptor está desactivado y dice por qué.

## Cómo funciona {#how-it-works}

NexQ comprueba cada 3 segundos qué aplicación usa tu micrófono (puedes cambiarlo, de cada segundo a cada 10 segundos). Cada comprobación tarda unos milisegundos. Cuando una aplicación de llamadas mantiene el micrófono durante unos segundos, NexQ lo trata como una reunión. **Nunca escucha el audio antes de que empiece una reunión**: solo lee qué proceso tiene el micrófono abierto y los títulos de las ventanas de esa aplicación.

- **Aplicaciones de escritorio.** Una aplicación de llamadas cuenta en cuanto usa el micrófono.
- **Navegadores.** Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc y, en un Mac, Safari cuentan solo cuando su pestaña activa es una llamada. Los navegadores también usan el micrófono para otras cosas, como el dictado por voz y las grabadoras.
- **Un aviso por llamada.** Si descartas el aviso, no vuelve a aparecer para la misma llamada. Una llamada se considera terminada unos 10 segundos después de que la aplicación libere el micrófono.
- **Nunca mientras grabas.** No aparece ningún aviso mientras ya hay una reunión de NexQ en marcha.

## Qué aplicaciones se detectan {#which-apps-are-detected}

| Aplicación | Aplicación de escritorio | En un navegador (el título de la pestaña) | Predeterminado |
|---|---|---|---|
| Zoom | Zoom | "Zoom Meeting" o "Zoom Webinar" | Preguntar |
| Microsoft Teams | Teams | "... \| Microsoft Teams" | Preguntar |
| Google Meet | ninguna | "Meet - ..." o "Google Meet" | Preguntar |
| Webex | Webex | "Webex" | Preguntar |
| GoTo | GoTo, GoToMeeting | "GoTo Meeting", "GoToMeeting", "GoTo Webinar", "GoToWebinar" | Preguntar |
| RingCentral | RingCentral, RingCentral Meetings | "RingCentral" | Preguntar |
| Whereby | ninguna | "Whereby" | Preguntar |
| Jitsi | Jitsi Meet | "Jitsi" en el título, también en uno autoalojado | Preguntar |
| Gather | Gather | "Gather" o "Gather Town" | No preguntar |
| Element | Element | "Element" | No preguntar |
| Huddles de Slack | Slack | una página o ventana emergente de Slack que dice "huddle" | No preguntar |
| Discord | Discord | "Discord" | No preguntar |
| WhatsApp | WhatsApp | "WhatsApp" | No preguntar |

Las aplicaciones de chat vienen desactivadas de forma predeterminada porque una llamada en ellas es una función secundaria, y un mensaje de voz también ocupa el micrófono. Activa una en Configuración si haces reuniones en ella.

Una aplicación que no está en esta lista no se detecta. Para grabarla de todos modos, inicia tú mismo la reunión.

## macOS y Linux {#macos-and-linux}

Las aplicaciones de llamadas de escritorio se reconocen en todos los sistemas compatibles. Para una llamada en una pestaña del navegador, NexQ tiene que leer los títulos de las ventanas del navegador, y no todos los sistemas se lo permiten:

| Sistema | Llamadas en una pestaña del navegador |
|---|---|
| macOS 14 o posterior | Una vez que autorizas a NexQ en **Ajustes del Sistema > Privacidad y seguridad > Accesibilidad**. El acceso de Grabación de pantalla también sirve. |
| Linux en X11 | Sí |
| Linux en KDE Plasma (Wayland) | Sí |
| Linux en otro escritorio Wayland, como GNOME | En Firefox. En otros navegadores, solo cuando se ejecutan con XWayland. |

Cuando falta algo, **Configuración > General > Detectar reuniones** lo indica. En un Mac, ahí **Permitir en Ajustes del Sistema** pide el acceso. Si tras una actualización NexQ sigue diciendo que falta el acceso aunque su interruptor esté activado, quita NexQ de la lista de Accesibilidad y agrégalo de nuevo.

Si una aplicación de llamadas suelta el micrófono mientras estás en silencio, NexQ puede tomarlo como el final de la llamada. Haz clic en **Seguir** cuando aparezca la cuenta atrás, o desactiva [terminar la reunión con la llamada](#ending-the-meeting-when-the-call-ends).

## Elige qué pasa con cada aplicación {#choose-what-happens-for-each-app}

Abre **Configuración > General > Detectar reuniones**. En **Cuando empieza una llamada en**, cada aplicación tiene tres opciones:

| Opción | Qué hace NexQ |
|---|---|
| **Preguntar** | Muestra el aviso en la parte superior de la pantalla. Haz clic en **Iniciar NexQ** para empezar. |
| **Inicio automático** (Iniciar automáticamente) | Inicia una reunión sin preguntar. Empieza en silencio: la ventana de la reunión no le quita a la llamada la pantalla ni el teclado. |
| **No preguntar** | Deja la aplicación en paz. |

Las aplicaciones de reuniones empiezan en **Preguntar**. Las aplicaciones de chat (Gather, Element, huddles de Slack, Discord, WhatsApp) empiezan en **No preguntar**.

Una reunión iniciada automáticamente recibe el nombre de la llamada (o el de la aplicación cuando la llamada no tiene título), se guarda en tu espacio de trabajo predeterminado y empieza con el escenario de ese espacio de trabajo, o con **Iniciar como** cuando el espacio de trabajo no tiene ninguno.

### Si usabas una versión anterior {#if-you-used-an-earlier-version}

Las versiones anteriores tenían un interruptor de activado/desactivado para cada una de Zoom, Teams, Google Meet, Webex, Slack y Discord. NexQ conserva tus elecciones: una aplicación que estaba activada ahora está en **Preguntar**, y una que estaba desactivada está en **No preguntar**. Así que Slack y Discord, que empezaban desactivadas, siguen en **No preguntar** a menos que las cambiaras. Las aplicaciones nuevas de la versión 3.3.0 usan los valores predeterminados de arriba. Nada se pasa a **Inicio automático** por ti.

## El nombre de la reunión {#the-meeting-name}

El aviso rellena el título de la llamada cuando la aplicación muestra uno:

| Aplicación | De dónde sale el título |
|---|---|
| Microsoft Teams | El título de la ventana de la reunión (`Weekly sync \| Microsoft Teams` da «Weekly sync») |
| Google Meet | El título de la pestaña cuando Meet muestra el nombre del evento del calendario. Un código de reunión solo (`abc-defg-hij`) significa que no hay título. |
| Zoom | La ventana de la reunión de Zoom suele titularse solo «Zoom Meeting», así que el nombre suele quedar en blanco. |
| Webex | El título de la ventana de la reunión, cuando lo tiene |
| GoTo, RingCentral, Whereby, Jitsi | En un navegador, lo que queda del título de la pestaña después del nombre de la aplicación. Sus aplicaciones de escritorio no muestran título. |
| Slack, Discord, WhatsApp, Element, Gather | Ninguno. Una llamada allí lleva el nombre de una persona o de una sala, así que NexQ usa el nombre de la aplicación. |

Haz clic en el nombre del aviso para escribir el tuyo. NexQ lo pone delante del nombre habitual y une los dos con un guion. Si escribes `Weekly sync`, la reunión se llama `Weekly sync`, un guion y después `Meeting 2026-10-23 15:02`. Sin título, el nombre de la aplicación va primero, por ejemplo `Zoom`, un guion y después `Meeting 2026-10-23 15:02`.

La flecha junto a **Iniciar NexQ** elige el tipo de reunión (Reunión de equipo, Entrevista, Clase…) para esta llamada, y el botón del espacio de trabajo elige el espacio de trabajo.

## La píldora {#the-pill}

Cuando una reunión ha empezado a partir de una llamada, tanto si pulsaste **Iniciar NexQ** como si la aplicación estaba en **Inicio automático**, el aviso se convierte en una pequeña píldora en la parte superior de la pantalla: **Reunión iniciada · Zoom**. Tiene dos botones:

- **Deshacer** termina la reunión y la elimina. Solo está durante los primeros 60 segundos de la reunión. Después, el botón es **Finalizar**, que detiene la reunión y la conserva.
- **Abrir** muestra la ventana de la reunión. Una reunión iniciada automáticamente no te estorba hasta que pulsas esto.

La píldora desaparece sola tras unos 4 segundos. Mantén el ratón sobre ella, o ponle el foco con el teclado, para que siga abierta hasta 15 segundos. Después se cierra de todos modos, de modo que un ratón olvidado encima no puede mantenerla ahí. **Esc** la cierra.

## Terminar la reunión cuando termina la llamada {#ending-the-meeting-when-the-call-ends}

**Finalizar la reunión cuando termine la llamada** está activado de forma predeterminada, y sigue activado si actualizas desde una versión anterior. Solo se aplica a una reunión iniciada a partir de una llamada detectada. Una reunión que iniciaste tú, o una presencial, nunca se termina así.

Cuando termina la llamada, aparece una píldora: **Llamada terminada · Termina en 30 s**.

- **Seguir** la cancela. Esta reunión ya no se termina automáticamente.
- **Finalizar ya** termina la reunión al instante, como si hubieras pulsado Detener.
- Si no haces nada, la reunión termina pasados los 30 segundos. Si la llamada vuelve antes (te reconectaste), la cuenta atrás se cancela.

Reconectarse y cambiar de dispositivo de audio son interrupciones lo bastante cortas como para no contar: la cuenta atrás solo empieza cuando la llamada lleva unos 10 segundos desaparecida. Si otra llamada toma el relevo, por ejemplo sales de una llamada de Zoom y entras en una de Teams, la primera reunión termina al instante y la nueva llamada se trata según la opción de su aplicación (un aviso, un inicio automático o nada).

Desactiva el interruptor en **Configuración > General > Detectar reuniones** y ninguna reunión termina por sí sola.

## Otros ajustes {#other-settings}

**Configuración > General > Detectar reuniones** también tiene:

- **Activado/desactivado.** La detección está activada de forma predeterminada.
- **Iniciar como.** El tipo de reunión con el que empieza un aviso.
- **Ocultar el aviso tras.** 30 segundos, 1 minuto (predeterminado), 2 minutos, o hasta que termine la llamada. El temporizador se detiene mientras el ratón está sobre el aviso.
- **Buscar llamadas.** Cada cuánto comprueba NexQ: cada 1, 2, 3 (predeterminado), 5 o 10 segundos.

Teclado: **Enter** inicia la reunión y **Esc** descarta el aviso. Cuando [Ocultar al compartir pantalla](../../README.md#privacy) está activado, el aviso y la píldora también se ocultan al compartir pantalla.

Avisa siempre a los demás participantes de que la reunión se está transcribiendo.
