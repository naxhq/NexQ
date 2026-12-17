---
sourceHash: c2a99db13690
sidebarLabel: Calendario
description: Conecta tu calendario de Google u Outlook a NexQ con un enlace ICS secreto, sin iniciar sesión: nombra las reuniones, muestra la próxima y un botón para unirte.
---

# Calendario {#calendar}

NexQ puede leer tu calendario. Cuando empieza una reunión, le pone el nombre del evento y recuerda quién estaba invitado, y la pantalla de inicio muestra tu próxima reunión con un botón **Unirse**. No inicias sesión en nada: pegas el enlace secreto de un calendario.

Abre **Configuración > Reunión > Calendario**. Cada control tiene al lado un botón **i** que explica qué hace.

## Qué hace {#what-it-does}

- **Pone nombre a la reunión.** Cuando inicias una reunión dentro de los 15 minutos anteriores al inicio de un evento (o mientras hay uno en marcha), la reunión toma el título del evento. Un título que escribiste tú nunca se reemplaza.
- **Recuerda a las personas.** El organizador del evento y las personas invitadas se guardan con la reunión.
- **Muestra qué viene después.** Bajo el encabezado de la pantalla de inicio aparece una línea como «Siguiente: Weekly sync a las 14:00» cuando hay un evento en marcha o que empieza dentro del próximo día. **Unirse** abre en tu navegador su enlace de Zoom, Teams, Google Meet, Webex, GoTo, Whereby o Jitsi. Solo se abren enlaces que vienen de tu propio calendario.
- **Ayuda a la detección de reuniones.** Cuando se detecta una aplicación de llamadas y no muestra título, el aviso puede ofrecer el título del evento que está en curso.

No envía recordatorios ni escribe en tu calendario. Los eventos nuevos o modificados aparecen en la siguiente lectura (ver más abajo).

## Agregar un calendario {#add-a-calendar}

1. Consigue el enlace secreto del calendario (ver más abajo).
2. Pégalo en **Enlace del calendario** y pulsa **Agregar** (o Enter).
3. NexQ lo lee una vez para comprobarlo. Si el enlace es incorrecto, la página dice por qué y no se guarda nada. Si funciona, ves una forma abreviada y enmascarada como `calendar.google.com/…cdef` y cuándo se actualizó por última vez.

Puedes agregar hasta 5 calendarios. Para cambiar un enlace, usa **Quitar** en el calendario y pega el nuevo. La página nunca vuelve a mostrar un enlace guardado.

### Google Calendar {#google-calendar}

Abre Google Calendar en la web. Ve a Configuración, elige el calendario en «Configuración de mis calendarios» y después **Integrar calendario**. Copia la **Dirección secreta en formato iCal**.

### Outlook {#outlook}

Abre Outlook en la web. Ve a Configuración, Calendario, Calendarios compartidos, **Publicar un calendario**. Elige el calendario y **Puede ver todos los detalles**, selecciona **Publicar** y copia el **enlace ICS**. Algunas organizaciones desactivan la publicación. En ese caso no hay ningún enlace que pegar.

Un enlace que empieza por `webcal://` también funciona. NexQ lo lee como `https://`. Los enlaces `http://` normales se rechazan, porque un enlace secreto no debe viajar sin cifrar.

## Mantenerlo al día {#keeping-it-up-to-date}

NexQ lee cada enlace cada 15 minutos, y de nuevo cuando pulsas **Actualizar ahora**. Una lectura que no encuentra nada nuevo no descarga nada (pregunta al servidor si el archivo cambió). La ventana va desde ayer hasta los próximos 7 días. Se entienden los eventos repetidos (diarios, semanales, etc.), los días quitados de una serie, las repeticiones movidas y las zonas horarias, incluidos los nombres de zona de Windows como «Eastern Standard Time». Una serie conserva su hora local a través de un cambio de horario de verano.

Si una lectura falla, se conservan los últimos eventos correctos y la línea de estado dice qué pasó, por ejemplo «No se pudo acceder al calendario. Última actualización: 10:42». «El enlace del calendario ya no funciona» significa que el enlace se restableció o se quitó en el lado del calendario: pega uno nuevo.

## Privacidad {#privacy}

- **El enlace es un secreto.** Quien lo tenga puede leer ese calendario. NexQ lo guarda en el Administrador de credenciales de Windows (el llavero de macOS o el Secret Service de Linux en esos sistemas), no en tus archivos de ajustes, y nunca lo escribe en su registro ni en un mensaje de error. La página de ajustes solo muestra una forma enmascarada.
- **Qué sale de tu equipo.** Solo la solicitud del archivo del calendario, a través de tu configuración de red (proxy incluido), a la dirección que pegaste. NexQ no envía ningún inicio de sesión ni nada sobre ti o tus reuniones.
- **Qué se conserva.** Los eventos se mantienen en memoria durante la ventana indicada arriba. Una reunión que recibió su nombre de un evento conserva con la reunión el título, la hora, las personas y el enlace para unirse de ese evento.
- **Si el enlace se filtra,** restablécelo en la propia configuración del calendario, y luego quítalo aquí y pega el nuevo.

## Solución de problemas {#troubleshooting}

- **«Ese enlace no lleva a un calendario».** Pegaste la dirección de una página normal, no la dirección ICS secreta. Copia el enlace siguiendo los pasos de arriba.
- **«El archivo del calendario es demasiado grande».** NexQ lee archivos de hasta 15 MB. Publica un calendario más pequeño, por ejemplo uno sin años de eventos antiguos.
- **No hay botón Unirse.** El evento no tiene ningún enlace que NexQ reconozca. Mira la ubicación del evento, su descripción y su campo de conferencia.
- **No aparece nada bajo el encabezado.** La línea muestra solo un evento que está en curso o que empieza dentro de 24 horas, y no los eventos de todo el día ni los bloques de más de 8 horas.

Consulta también [Detección de reuniones](meeting-detection.md) y [Primeros pasos](getting-started.md).
