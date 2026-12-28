// es: the landing page copy in this language. Same keys as en.ts (the reference); see website/I18N.md for the rules.
// Translate the VALUES only. Keep {placeholders} and <b>/<a:name> markup as in English. No em dashes.
import type { Dict } from './types';

// ─── meta ───
const meta = {
  title: 'NexQ: asistente de reuniones con IA, de código abierto, para Windows, Mac y Linux',
  /** At most 160 characters (90 for Japanese and Chinese), checked at build time. */
  description:
    'Asistente de reuniones gratuito y de código abierto, con un espacio de trabajo por cliente o clase. Oye ambos lados de la llamada y responde con tus notas.',
  /** Alt text of the social card (og:image). */
  ogAlt: 'Tarjeta social de NexQ: el titular «Oye ambos lados. Responde con tus notas.» entre una onda de sonido naranja arriba y una verde abajo.',
};

// ─── nav ───
// The navbar. "Docs", "Guides" and "Download" come from HEADER_LABELS in data/docs-locales.mjs, so the
// site and the docs header always use the same words.
const nav = {
  call: 'La llamada',
  workspaces: 'Espacios de trabajo',
  ai: 'Tu IA',
  after: 'Después de la llamada',
  privacy: 'Privacidad',
  /** aria-label of the logo link. */
  home: 'Inicio de NexQ',
  /** aria-label of the main navigation. */
  main: 'Principal',
  /** aria-label of the phone menu button. */
  menu: 'Menú',
};

// ─── common ───
// Words used by more than one section. Section-specific words live in the section's own file.
// "Docs", "Guides" and "Download" in the header come from HEADER_LABELS (data/docs-locales.mjs).
const common = {
  starOnGitHub: 'Dale una estrella en GitHub',
  /** Read by screen readers after the star count: "12k stars". */
  stars: 'estrellas',
  /** The phone-width download button label (hero, final call to action). */
  getItShort: 'Consíguelo para Windows, Mac o Linux',
  skipToContent: 'Ir al contenido',
  /** aria-label of a release waveform (the picture of one version). {version} is e.g. 3.9.0. */
  waveform: 'Onda de la versión v{version}',
};

// ─── footer ───
const footer = {
  /** Heading read by screen readers only. */
  title: 'Pie de página del sitio',
  tagline: 'Asistente de reuniones con IA de código abierto para Windows, Mac y Linux.',
  /** aria-label of the project links. */
  projectLinks: 'Enlaces del proyecto',
  /** aria-label of the guides links. */
  guidesNav: 'Guías',
  links: {
    userGuide: 'Guía de usuario en GitHub',
    changelog: 'Registro de cambios',
    releases: 'Versiones',
    github: 'GitHub',
    license: 'Licencia MIT',
    contributing: 'Cómo contribuir',
    issues: 'Incidencias',
  },
  /** {year} is the current year. */
  copyright: '© {year} Vahid Alizadeh y colaboradores',
};

// ─── langPicker ───
// The language picker in the navbar and in the docs header. Language names are written in their own
// language and live in data/docs-locales.mjs (LOCALES), not here.
const langPicker = {
  /** The button's accessible name, and the list's label. */
  label: 'Idioma',
};

// ─── banner ───
// The suggestion shown on an English page to a visitor whose browser prefers another language, in THAT language
// (each language's file holds its own sentence: "Diese Seite gibt es auch auf Deutsch."). The English values
// below are never shown; they are the reference the other languages are checked against. Write the sentence
// without a placeholder, in the natural grammar of the language.
const banner = {
  /** One sentence: this page also exists in this language. */
  message: 'Esta página también está disponible en español.',
  /** The link text that opens it. */
  open: 'Abrir en español',
  /** aria-label of the dismiss (x) button. */
  dismiss: 'Cerrar',
  /** aria-label of the banner. */
  label: 'Sugerencia de idioma',
};

// ─── docs ───
// Notices on translated docs pages (src/docs/PageTitle.astro). The docs themselves are
// docs/user-guide/i18n/<code>/*.md; the sidebar group names are in data/docs-nav.mjs.
const docs = {
  /** The quiet line under the title of a translated page. */
  translatedNotice: 'Traducido del inglés con ayuda de IA. La referencia es el texto en inglés.',
  /** Link text to the same page in English. */
  readEnglish: 'Leer la página en inglés',
  /** Link text to GitHub's "new issue" form. */
  reportProblem: 'Informar de un problema',
  /** Shown when the English page changed after the translation was made. */
  outdatedNotice: 'La página en inglés ha cambiado desde que se hizo esta traducción.',
};

// ─── faq ───
// The FAQ section and its FAQPage structured data (Layout.astro) read this one list, so they always agree.
// Plain text only (the JSON-LD answer is the same string). Provenance comments say which doc each answer comes from.
const faq = {
  title: 'Las preguntas más habituales.',
  /** {docs} is the docs home. */
  lede: '¿Algo más? La <a:docs>documentación</a> entra en más detalle.',
  items: [
    {
      q: '¿NexQ es realmente gratis?',
      a: 'Sí. NexQ es de código abierto, con licencia MIT, sin suscripción y sin límites de funciones. Si eliges un proveedor en la nube, como OpenAI o Deepgram, ese proveedor te cobra directamente. Los motores y modelos locales no cuestan nada.',
    },
    {
      q: '¿Se une un bot a mi reunión?',
      a: 'No. NexQ se ejecuta en tu PC y escucha tu micrófono y el audio del sistema, así que funciona con Zoom, Teams, Google Meet o cualquier otra aplicación sin añadir a ningún participante. Respeta las normas de grabación y consentimiento que te correspondan.',
    },
    {
      q: '¿Qué es un espacio de trabajo?',
      a: 'Un lugar con nombre para las reuniones, los chats y los archivos de un cliente, una clase o un proyecto. Cada espacio de trabajo tiene su propia Biblioteca de documentos, notas, carpetas y herramientas, además de sus propias instrucciones, puntos a tratar y memoria. Una reunión o un chat lee solo su propio espacio de trabajo, y General u otro espacio solo si tú lo eliges. «Mantener separado» aísla un espacio de trabajo en ambos sentidos. Empiezas con un espacio de trabajo llamado General.',
    },
    // docs/user-guide/getting-started.md "The first-run setup" (local first, Parakeet for both sides), audio-setup.md "Speakers" (the voice model runs on this PC).
    {
      q: '¿Mi audio sale de mi PC?',
      a: 'No con los ajustes con los que empieza una instalación nueva: ambos lados usan Parakeet, que se ejecuta en tu PC una vez que descargas su modelo. Si eliges un motor en línea, como Deepgram o Web Speech, tu audio va a ese servicio. Con un motor de voz en el dispositivo, como Parakeet, y un modelo local con Ollama o LM Studio, el audio, las transcripciones y las respuestas se quedan en tu equipo. Un proveedor en la nube recibe lo que le envías, y Web Speech y Windows Speech envían el audio de tu micrófono a internet aunque no necesiten clave. Las notas en vivo, el briefing y las sugerencias de memoria envían la transcripción al modelo que elijas para ellos, igual que el resumen automático y los títulos de IA (ambos se pueden desactivar en Configuración, General). La búsqueda en tus archivos y reuniones para el chat del espacio de trabajo se hace en tu PC. Las reuniones se guardan en una base de datos local en tu PC, y las claves de API están en el almacén de credenciales del sistema (el Administrador de credenciales de Windows, o el Llavero en un Mac). Las grabaciones y las transcripciones se quedan hasta que las elimines o elijas un periodo de conservación, desde un año hasta un día. Si tu red necesita un proxy, NexQ puede usarlo.',
    },
    // docs/user-guide/configuration.md "Keeping recordings and transcripts" (L100-126).
    {
      q: '¿Cuánto tiempo guarda NexQ mis grabaciones?',
      a: 'Para siempre, salvo que elijas otra cosa. En Configuración, General, las grabaciones y las transcripciones tienen cada una su propio periodo: 1 año, 3 meses, 1 mes, 1 semana o 1 día. Una grabación antigua va a la Papelera de reciclaje, así que puedes restaurarla. Una transcripción antigua se elimina, y la reunión conserva su título, su resumen y sus notas. El botón Conservar de una reunión la protege de todo esto. Antes de guardar un periodo más corto, NexQ cuenta lo que se eliminaría y te pide confirmación.',
    },
    // docs/user-guide/configuration.md "Network and proxy" (L19-42).
    {
      q: '¿Puedo usar NexQ detrás de un proxy de empresa?',
      a: 'Sí. En Configuración, General, Red, elige Sistema (el valor predeterminado, que sigue el proxy de Windows y las variables HTTPS_PROXY), Sin proxy, o Manual con una dirección http, https o socks5. Cubre los servicios de IA, de voz y de traducción, la descarga de actualizaciones y las herramientas de suscripción que NexQ inicia, y «Probar conexión» muestra si funciona. Ollama y LM Studio en tu propio PC nunca lo usan. Web Speech, Azure MAI Streaming y las notas de actualización siguen solo el ajuste de proxy de Windows, y los scripts de configuración automática del proxy (PAC, WPAD) no se admiten.',
    },
    // docs/user-guide/vocabulary.md "Add terms", "Which providers use it", "Not supported", "Import and export a CSV".
    {
      q: '¿Puedo enseñar a NexQ los nombres y términos que uso?',
      a: 'Sí. Agrega nombres, productos y jerga en Configuración, Vocabulario, para todas las reuniones o para un solo espacio de trabajo, o importa un CSV. La lista se envía a Deepgram (Nova-3 y Flux), Groq Whisper, Whisper API y Whisper local, y a la IA que escribe tus respuestas y resúmenes, así que un nombre puede quedar bien escrito en un resumen aunque la transcripción lo haya entendido mal. Azure Speech, Azure MAI Streaming, Cartesia, Web Speech, Windows Speech y los modelos de streaming en el dispositivo, como Parakeet y Sherpa, no pueden usarla. Una lista ayuda al reconocimiento, pero no lo fuerza, y un cambio se aplica desde tu próxima reunión. Una línea en la parte superior, En uso ahora, indica qué hace cada lado con ella.',
    },
    // docs/user-guide/other-ai-apps.md "What to know first", "Choose which workspaces they can read", "What the other app can do".
    {
      q: '¿Pueden Claude Desktop o Cursor leer mis reuniones?',
      a: 'Sí, si lo activas. Un pequeño servidor MCP que viene con NexQ permite a Claude Desktop, Claude Code, Cursor, Codex y OpenCode buscar en tus reuniones y leer resúmenes y transcripciones. Está desactivado hasta que lo actives en Configuración, solo lee, y puedes limitarlo a los espacios de trabajo que elijas. Funciona aunque NexQ esté cerrado. Lo que lee la aplicación pasa a formar parte de tu chat con ella, así que va al servicio de IA de esa aplicación.',
    },
    // docs/user-guide/import-recordings.md ("Add a recording", "What it reads", "Who transcribes it", "Privacy"), transcript-versions.md.
    {
      q: '¿Puedo agregar una grabación hecha en otro sitio?',
      a: 'Sí. Elige Agregar grabación en la lista de reuniones de un espacio de trabajo, o suelta un archivo de audio o de video en la ventana de NexQ. Se convierte en una reunión pasada con transcripción, resumen y búsqueda, y se procesa en segundo plano mientras trabajas. Elige un motor de tu PC o uno en la nube: con un motor de tu PC la grabación nunca sale de ella, y un motor en la nube recibe el archivo completo. La grabación más larga admitida es de 6 horas. Después puedes transcribirla de nuevo con otro motor, conservar todas las versiones y comparar dos de ellas palabra por palabra.',
    },
    // docs/user-guide/audio-setup.md "Speakers" (Tell speakers apart, off by default), "Recognize people" (Recognize people I've named, off by default; what is stored, and where;
    // Forget; Deepgram Nova names the lines and the voice model only matches them), "Speakers in a past meeting".
    {
      q: '¿Puede NexQ saber quién habla y recordar a las personas?',
      a: 'Sí, con dos interruptores en Configuración, Hablantes y personas, ambos desactivados hasta que los actives. «Distinguir hablantes» etiqueta a las personas del otro lado como Hablante 1, Hablante 2 y así sucesivamente: Deepgram Nova lo hace en línea, y para la mayoría de los demás motores lo hace en tu PC un modelo de voz de 28 MB. «Reconocer a las personas que he nombrado» va un paso más allá. Cambia el nombre de un hablante una vez y NexQ guarda una huella de voz de esa persona, de modo que en una reunión posterior puede nombrarla o sugerir un nombre con un signo de interrogación, como «¿Juan?», para que lo confirmes o lo rechaces. Un nombre que hayas escrito tú nunca se cambia. Si escribes un nombre que comparten dos personas, NexQ te pregunta a cuál te refieres, por ejemplo «¿Es el mismo Jack de Weekly sync?». Una huella de voz es una lista de números, no una grabación, y no se puede reproducir. Se guarda solo en tu PC. Nunca se envía a Deepgram ni a un modelo de IA, y las exportaciones, la búsqueda, el chat y el servidor MCP nunca la incluyen. En Configuración, Hablantes y personas, «Personas» te permite cambiar el nombre de una persona, combinarla con otra, o hacer que se olvide a una sola o a todas. Con Deepgram como motor, Deepgram sigue recibiendo el audio para escribir la transcripción, y el modelo de voz de tu PC solo asocia a sus hablantes con tus personas. «Reconocer personas» necesita el modelo de voz, así que no está disponible con Web Speech ni con Windows Speech. La asociación es una estimación, y otra sala u otro micrófono pueden dar menos coincidencias.',
    },
    // docs/user-guide/audio-setup.md "Speakers in a past meeting"; import-recordings.md "Who transcribes it"; transcript-versions.md.
    {
      q: '¿Puedo obtener los hablantes de una reunión que ya tengo?',
      a: 'Sí, si NexQ todavía conserva su grabación. Con «Reconocer a las personas que he nombrado» activado, abre la pestaña Hablantes de la reunión y pulsa Reconocer personas. Si la reunión aún no tiene hablantes, NexQ escucha la grabación guardada en tu PC con el modelo de voz, distingue las voces y guarda el resultado como una nueva versión de la transcripción llamada «Speakers found on this PC». Después compara cada voz con las personas que has nombrado, y una revisión, «¿Quién habló en esta reunión?», muestra quién cree que es quién. No se guarda nada hasta que pulsas Guardar nombres, y Deshacer lo revierte después. Las palabras siguen siendo las mismas, tus propias líneas y cualquier hablante al que hayas cambiado el nombre no se tocan, y la versión anterior se queda en Versiones por si quieres recuperarla. Nada sale de tu PC. Sirve para una reunión grabada sin hablantes, una grabación importada, o una que transcribiste de nuevo con un motor que no distingue hablantes. Si «Distinguir hablantes» está activado y el modelo de voz está descargado, los hablantes también se inician solos después de una importación o de «Transcribir de nuevo» cuando la transcripción no tiene hablantes.',
    },
    // docs/user-guide/interview-copilot.md (question detection), docs/contributing-question-detection.md; src-tauri/resources/question-packs (en stable, the other five preview).
    {
      q: '¿NexQ detecta preguntas en otros idiomas además del inglés?',
      a: 'Sí. Sin signo de interrogación, NexQ reconoce palabras interrogativas y fórmulas de inicio en inglés, alemán, español, francés, portugués de Brasil y ruso, y cada lado usa las palabras del idioma de su propia transcripción. También se detectan preguntas en chino y en japonés. Las cinco listas de palabras nuevas están marcadas como versión preliminar hasta que hablantes nativos las revisen, así que puede haber algún fallo ocasional. Cualquiera puede añadir un idioma: la guía para colaboradores explica cómo, y no hace falta código Rust.',
    },
    // docs/user-guide/audio-setup.md "Listen to: what \"Them\" hears" and "One app" (3.4.0: one Listen to row; 3.3.0: the feature).
    {
      q: '¿Puede NexQ escuchar solo una aplicación?',
      a: 'En Windows 11 (compilación 20348 o posterior), sí. En Configuración, Audio y dispositivos, la tarjeta Otros tiene una fila Escuchar: Sonido PC, Una app o Micrófono. Con «Una app» eliges la aplicación de llamadas que NexQ encuentra por sí mismo o cualquier aplicación de la lista, de modo que la música y los sonidos de notificación quedan fuera de la transcripción. Un navegador se captura entero, con todas sus pestañas. Tu micrófono no se ve afectado, y macOS todavía no tiene esta función.',
    },
    // docs/user-guide/configuration.md "Language" (L18); Russian from CHANGELOG.md 3.4.0 and src/i18n/locales/ru/language.json (Preview), not yet in the guide.
    {
      q: '¿NexQ está disponible en mi idioma?',
      a: 'Las pantallas de NexQ están disponibles en inglés, alemán, español, francés, portugués de Brasil, chino simplificado, japonés y ruso. Todo lo que no sea inglés está marcado como versión preliminar: la traducción es automática y todavía no la ha revisado un hablante nativo, así que algunas expresiones pueden sonar raras. Elige uno en Configuración, General, Idioma. Cambia al instante, no requiere reiniciar y nunca afecta a una reunión en curso. El texto de la licencia y de privacidad se queda en inglés. El idioma que hablas en una reunión es un ajuste aparte para cada lado.',
    },
    // docs/user-guide/calendar.md ("What it does", "Add a calendar", "Privacy").
    {
      q: '¿Puede NexQ leer mi calendario?',
      a: 'Sí, a partir de un enlace secreto de calendario (ICS) que pegas, así que no inicias sesión en nada. Cuando inicias una reunión cerca de un evento, la reunión toma el título del evento y recuerda quién estaba invitado. La pantalla de inicio muestra tu próxima reunión con un botón Unirse para los enlaces de Zoom, Teams, Google Meet, Webex, GoTo, Whereby y Jitsi. Puedes agregar hasta 5 calendarios. NexQ solo lee: no envía recordatorios y no escribe nada en tu calendario. El enlace se mantiene fuera de tus archivos de configuración y de los registros, y lo único que se envía es la solicitud del archivo de calendario, a la dirección que pegaste.',
    },
    // docs/user-guide/keyboard-shortcuts.md "Hotkey Configuration" (L9); src/hooks/useGlobalShortcut.ts.
    {
      q: '¿Puedo devolver Ctrl+M o Ctrl+B a otra aplicación?',
      a: 'Sí. NexQ usa Ctrl+M (Cmd+M en un Mac) para iniciar o terminar una reunión, Ctrl+B para alternar entre la superposición y el panel, y Ctrl+, para Configuración, desde cualquier aplicación. Esas teclas no se pueden cambiar, pero cada una tiene un interruptor que la desactiva, de modo que las demás aplicaciones recuperan la tecla.',
    },
    {
      q: '¿Puedo hacer preguntas sobre todas mis reuniones?',
      a: 'Sí, dentro de un espacio de trabajo. El chat del espacio de trabajo busca en las reuniones, los documentos y las carpetas de ese espacio de trabajo en tu PC, envía las mejores coincidencias al modelo que elegiste y cita cada fuente. Haz clic en una fuente para abrir la reunión en ese momento. Nunca lee las reuniones de otro espacio de trabajo.',
    },
    {
      q: '¿Las notas en vivo y el briefing cuestan algo?',
      a: 'Ambos están desactivados hasta que los actives. Cada uno se ejecuta con un modelo propio, con un límite por reunión (120k tokens de forma predeterminada). Con un proveedor de API cuesta lo que cobre tu proveedor, con un plan de Claude o ChatGPT usa tu plan, y con Ollama o LM Studio se ejecuta en tu PC.',
    },
    {
      q: '¿Pueden ver NexQ los demás cuando comparto pantalla?',
      a: 'Con «Ocultar al compartir pantalla» activado, la superposición se queda en tu pantalla y no aparece en pantallas compartidas, grabaciones ni capturas. En Windows 10 versión 2004 o posterior funciona con las herramientas habituales. En macOS 14 y posteriores, algunos grabadores que usan ScreenCaptureKit todavía pueden capturar NexQ, así que haz antes una prueba de pantalla compartida. Comprueba que se permite usar NexQ en tu llamada.',
    },
    {
      q: '¿Qué plataformas son compatibles?',
      a: 'Windows 10 y 11 (x64), con un instalador por usuario que no necesita derechos de administrador. macOS 12.3 o posterior en Apple Silicon y Linux (x86_64) están disponibles como versiones beta. Los Mac con Intel todavía no son compatibles. Las contribuciones son bienvenidas. NexQ puede detectar una llamada y ofrecer iniciarse en Windows, en macOS 14 o posterior y en Linux.',
    },
    {
      q: '¿Necesito una clave de API?',
      a: 'No. Web Speech y los motores en el dispositivo no necesitan clave, y Ollama o LM Studio pueden escribir las respuestas en local. Si ya pagas Claude o ChatGPT, NexQ puede usar ese plan a través de la herramienta de línea de comandos del propio proveedor (Claude Code o Codex), también sin clave de API.',
    },
    // docs/user-guide/ai-providers.md L134 (Codex on macOS: PATH, ~/.local/bin, /opt/homebrew/bin, /usr/local/bin).
    {
      q: '¿Puedo usar mi plan de ChatGPT?',
      a: 'Sí, en beta. Instala Codex, inicia sesión una vez desde Configuración y elige ahí los modelos Rápido y Profundo. NexQ lee su lista actual de modelos cada vez que se inicia. En un Mac, NexQ busca Codex en tu PATH y en las carpetas de instalación habituales, así que lo encuentra incluso cuando abres NexQ desde el Finder o el Dock. Funciona sin comandos, sin escritura de archivos y sin búsqueda en la web, y solo puede acceder a las carpetas de notas y a las herramientas que agregues, de modo que las mismas Fuentes personales funcionan con tus planes de Claude y de ChatGPT. Para Gemini, agrega una clave de API de Google AI Studio. Las capturas de pantalla y las imágenes pegadas siguen necesitando Claude.',
    },
    {
      q: '¿Cómo funciona la opción de suscripción a Claude?',
      a: 'NexQ inicia en tu PC la herramienta oficial de línea de comandos claude, con sus herramientas desactivadas, en una carpeta privada vacía. Inicias sesión dentro de la propia herramienta de Claude, así que NexQ nunca ve tus credenciales. Lo único a lo que puede acceder son las carpetas de notas y las herramientas que agregues en Fuentes personales, y tú decides en cada respuesta si se usan. Lo que lee en tus notas y herramientas va a Anthropic, igual que la transcripción. El uso cuenta para tu plan. NexQ muestra como estimación las cifras que informa Claude, y cambia a un proveedor de respaldo que elijas si Claude no está disponible.',
    },
    {
      q: '¿Por qué Windows muestra una advertencia de SmartScreen?',
      a: 'NexQ todavía no está firmado con un certificado de código, algo habitual en las aplicaciones de código abierto. Haz clic en «Más información» y luego en «Ejecutar de todas formas». También puedes compilarlo desde el código fuente, ya que todo el código está en GitHub. Las actualizaciones se firman con una clave Ed25519 y se comprueban antes de instalarse.',
    },
    {
      q: '¿Por qué mi Mac dice que no se puede abrir NexQ?',
      a: 'La versión beta para macOS no está notarizada, así que Gatekeeper bloquea el primer inicio. Después de arrastrar NexQ a Aplicaciones, ejecuta una vez xattr -cr /Applications/NexQ.app y luego ábrelo.',
    },
    {
      q: '¿Cómo instalo la versión beta para Linux?',
      a: 'Necesitas Ubuntu 24.04 o posterior, Debian 13 o posterior, Fedora 40 o posterior, u otro sistema con glibc 2.39 o más reciente. En la página de la versión elige el AppImage, el .deb o el .rpm. Para el AppImage, ejecuta chmod +x sobre él e inícialo. Solo el AppImage se actualiza solo; un .deb o .rpm se actualiza cuando instalas el paquete más reciente. NexQ necesita PipeWire para el otro lado de la llamada y un llavero, como GNOME Keyring o KWallet, para tus claves de API. Para leer el texto de la pantalla se necesita Tesseract, que el .deb y el .rpm recomiendan. En GNOME, una llamada en una pestaña del navegador se detecta en Firefox, y en otros navegadores solo cuando se ejecutan con XWayland. Escuchar solo una app todavía no está disponible en Linux. «Ocultar al compartir pantalla» funciona con KDE Plasma 6.6 o posterior (Wayland); en otros escritorios, comparte una sola ventana en su lugar.',
    },
    {
      q: '¿Qué pasa con mis reuniones cuando actualizo a la 3.0?',
      a: 'NexQ actualiza su base de datos la primera vez que se inicia y guarda una copia de la anterior durante 14 días. Tus reuniones, documentos, carpetas y herramientas pasan todos a General, y no se elimina nada. Si la actualización no puede terminar, no se cambia nada, NexQ sigue funcionando con todo en General y lo intenta de nuevo la próxima vez que se inicia.',
    },
    {
      q: '¿Cómo funcionan las actualizaciones?',
      a: 'NexQ consulta GitHub Releases en segundo plano y descarga las versiones nuevas sin hacer ruido. Cuando una está lista, una pastilla muestra las novedades con un botón Instalar, o se instala la próxima vez que salgas. Nunca se instala durante una reunión. Puedes desactivar las actualizaciones automáticas u omitir una versión en Configuración, Acerca de.',
    },
  ],
};

// ─── finalCta ───
const finalCta = {
  title: 'Llega preparado a tu próxima llamada.',
  lede: 'Gratis, de código abierto y sin bots en tu llamada. Windows, Mac y Linux.',
  download: 'Descargar NexQ',
  /** After the version: v3.9.0 · MIT license. */
  license: 'Licencia MIT',
};

// ─── hero ───
// The top of the page: headline, download buttons, and the pinned "sample call" bar.
const hero = {
  /** `<br>` splits the headline in two lines. */
  title: 'Oye ambos lados.<br>Responde con tus notas.',
  sub: 'Un asistente de reuniones de código abierto para tu PC. Transcribe en directo ambos lados de una llamada, y una sola tecla responde la pregunta que acaban de hacer. Cada cliente, clase o proyecto tiene un espacio de trabajo para sus reuniones, archivos y notas. Sin bots. Usa modelos locales, cualquier API, o tu plan de Claude o ChatGPT.',
  downloadWin: 'Descargar para Windows',
  downloadMac: 'Descargar para Mac',
  downloadLinux: 'Descargar para Linux',
  watchDemo: 'Ver la demostración',
  /** The link goes to the releases page. */
  platforms: 'Windows 10 y 11, macOS en Apple Silicon (beta), Linux x86_64 (beta). <a:releases>Otras compilaciones</a>',
  proof: {
    ariaLabel: 'De un vistazo',
    /** {n} is the number of speech engines, counted from the engine list. */
    engines: '<b>{n}</b> motores de voz',
    /** {n} is the number of AI providers. */
    providers: '<b>{n}</b> proveedores de IA',
    bots: '<b>0</b> bots en tu llamada',
    license: 'Licencia <b>MIT</b>',
  },
  /** The bar under the pinned overlay. {version} is the release the waveform stands for. */
  waveLabel: 'Audio de la llamada de ejemplo, la onda de la versión v{version}. El naranja es la otra parte y el verde eres tú.',
  sampleConversation: 'Conversación de ejemplo',
  pause: 'Pausar el ejemplo',
  assist: 'Ayudar',
  /** What the page tells you (and screen readers) as the demo moves. {question} and {text} come from the sample. */
  live: {
    wait: 'Escuchando la llamada',
    hold: 'Pregunta detectada. Haz clic en Ayudar o pulsa Espacio.',
    holdTouch: 'Pregunta detectada. Toca Ayudar.',
    run: 'Respondiendo',
    done: 'Prueba otra acción, o las teclas 1 a 5 en la superposición.',
    doneTouch: 'Prueba otra acción en la superposición.',
    questionDetected: 'Pregunta detectada: {question}',
    answerSpoken: 'Respuesta de {label}: {text}',
  },
};

// ─── call ───
// "Scroll through one call": the five moments (beats) of the sample call.
// `hint` is the caption under the pinned overlay while the beat is on screen. Facts keep the product names as written.
const call = {
  title: 'Recorre una llamada.',
  lede: 'Sigue una llamada de ejemplo y mira qué hace NexQ en cada momento.',
  a: {
    hint: 'Cada lado tiene su propio idioma',
    title: 'Cada lado en su idioma.',
    lede: 'Cada lado se transcribe por separado, así que puedes hablar en español mientras la otra parte habla en inglés, y cambiar cualquiera de los dos idiomas desde la superposición.',
    fact1: 'La traducción en vivo aparece bajo cada línea, con DeepL, Google, Microsoft, tu propia IA o OPUS-MT sin conexión.',
    /** {engines} is a list of speech engines that detect the language: "A, B, C and D". */
    fact2: 'Algunos motores de voz detectan el idioma por ti, como {engines}.',
    also: '<b>Además:</b> la cancelación de eco deja a la otra parte fuera de tu micrófono, puedes cambiar el nombre de los hablantes, y las pantallas de NexQ están en ocho idiomas.',
  },
  b: {
    hint: 'Una pregunta se convierte en una tarjeta',
    title: 'La pregunta, detectada.',
    lede: 'Una pregunta de la otra parte se convierte en una tarjeta, y un clic en ella te da una respuesta.',
    fact1: 'Una pregunta sin signo de interrogación se detecta en inglés, alemán, español, francés, portugués de Brasil y ruso, según el idioma de cada lado. También en chino y japonés.',
    fact2: 'La Respuesta automática está desactivada de forma predeterminada y necesita la Detección de preguntas.',
    fact3: 'Con ella activada, NexQ responde tras 1,5 segundos de silencio, o en cuanto Cartesia o Deepgram Flux detectan que quien hablaba ha terminado.',
  },
  c: {
    hint: 'Una tecla para cada acción',
    title: 'Una tecla.',
    /** {assist} is the Assist key, {first} and {last} the first and last number key, {actions} the actions they pick ("A, B, C or D"). */
    lede: '<kbd>{assist}</kbd> responde, y las teclas <kbd>{first}</kbd> a <kbd>{last}</kbd> eligen {actions} mientras la superposición tiene el foco.',
    /** {keys} is where the key combination goes. */
    fact1: '{keys} pregunta desde cualquier aplicación, sin cambiar de ventana.',
    fact2: 'El selector de alcance define qué mira la respuesta: los últimos minutos, desde tu última respuesta o toda la llamada.',
    fact3: '{keys} te deja arrastrar sobre la parte de la pantalla que quieras y la pone en Preguntar, y también puedes pegar imágenes en Preguntar. Ambas opciones necesitan tu suscripción a Claude. «Leer texto de la pantalla» hace lo mismo solo con el texto y funciona con cualquier IA.',
  },
  d: {
    hint: 'Conocimiento y Herramientas, en la respuesta',
    title: 'Lo que sabe.',
    lede: 'Una respuesta puede usar los documentos, las notas y las carpetas del espacio de trabajo de la reunión y, con tu plan de Claude o ChatGPT, también puede llamar a tus herramientas.',
    /** {version} is the release that brought workspaces. */
    badge: 'Novedad en {version} · Limitado a un espacio de trabajo',
    fact1: 'Los documentos que cargas se indexan en local con búsqueda vectorial y por palabras clave, y funcionan con cualquier IA. Gemini también puede guardarlos en caché.',
    fact2: 'Una carpeta de notas, como una bóveda de Obsidian, es de solo lectura y NexQ la mantiene al día. Las herramientas son conectores con tus aplicaciones (servidores MCP), como un calendario, y las que parecen cambiar algo (agregar, enviar, editar, eliminar) empiezan desactivadas.',
    fact3: 'Los botones Conocimiento y Herramientas deciden qué puede usar una respuesta que pides. Conocimiento empieza activado y Herramientas desactivado. Una consulta puede añadir unos segundos, y las respuestas automáticas nunca los usan.',
  },
  e: {
    hint: 'Oculta al compartir, pero visible en tu pantalla',
    title: 'Fuera de lo compartido.',
    lede: 'Activa «Ocultar al compartir pantalla» y la superposición se queda en tu pantalla, pero no aparece en lo que compartes, grabas o capturas.',
    /** The switch's label: the app's own setting name. */
    toggle: 'Ocultar al compartir pantalla',
    statusOn: 'Activado. La superposición se queda en tu pantalla y no aparece en lo que ven los demás.',
    statusOff: 'Desactivado. La superposición está en lo compartido, así que los demás también la ven.',
    noJs: 'Con «Ocultar al compartir pantalla» activado, la superposición está en la primera pantalla y no en la segunda.',
    fact1: '{keys} lo activa o desactiva. NexQ también desaparece de la barra de tareas en Windows (Alt+Tab aún lo encuentra) y del Dock y de Cmd+Tab en macOS.',
    fact2: 'En Windows 10 versión 2004 o posterior funciona con las herramientas habituales para compartir pantalla. En macOS 14 y posteriores, algunos grabadores basados en ScreenCaptureKit todavía pueden capturarla, así que haz antes una prueba de pantalla compartida.',
    fact3: 'Mantiene tu pantalla privada, así que comprueba que se permite usar NexQ en tu llamada.',
  },
};

// ─── overlay ───
// Everything the overlay recreation says: the sample conversation, the answers, and the words of the app's own screens.
// The sample conversation is invented (the page labels it "Sample conversation"): translate it freely, keeping the story
// (Dana leads hiring for design, a design-system trade-off, a slow dashboard, a second round with the CTO).
// The words that mirror the APP (ui, modes, scope, services, phases, aria) must equal that language's app catalog strings in
// src/i18n/locales/<code>/*.json (the overlay's own screens: src/overlay/*.tsx).
const overlay = {
  // ── The sample conversation ──
  /** The overlay's title (the meeting's name). Also the title of the past meeting in "After the call". */
  title: 'Entrevista de diseño con Dana',
  convo: {
    /** The opening (00:00 to 00:38). The last line is the question the overlay catches. */
    hero1: 'Gracias por unirte. Soy Dana, dirijo la contratación del equipo de diseño.',
    hero2: 'Un placer conocerte, Dana. Me alegra estar aquí.',
    heroQuestion: '¿Cuál fue la disyuntiva más difícil de tu último proyecto?',
    /** Beat a (02:10): the other side speaks English here (keep these two lines English: in the Spanish page the sample's foreign language is English), you speak your language. tr1/tr2 are the live translations shown under them, in your language. */
    a1: 'Perfect. Shall I go on in English? I feel more comfortable.',
    a1Tr: 'Perfecto. ¿Sigo en inglés? Me siento más cómoda.',
    a2: 'Por supuesto. Yo seguiré en español por mi parte.',
    a3: 'Tell me how you work with engineering.',
    a3Tr: 'Cuéntame cómo trabajas con ingeniería.',
    /** Beat b and c (04:40, 05:35). */
    b1: 'Bien. El rendimiento importa mucho en nuestro producto.',
    b2: 'Yo también trato la velocidad como un problema de diseño.',
    bQuestion: '¿Cómo harías que un panel lento con cincuenta gráficos parezca rápido?',
    cReply: 'Mostraría algo útil primero. Cargaría el resumen enseguida y luego iría mostrando los gráficos a medida que lleguen.',
    /** Beat d and e (08:10, 09:05). */
    d1: 'Nos encantó tu portafolio.',
    d2: 'Gracias, disfruté mucho comentándolo.',
    dQuestion: '¿Podrías hacer una segunda ronda con nuestro director técnico la semana que viene?',
    eReply: 'Sí. El martes después de las 2 pm o el jueves por la mañana me vienen bien.',
  },
  /** Answers. `**bold**` becomes a bold word. */
  answers: {
    Assist: 'Elige una decisión y explica por qué. **Lanzamos el sistema de diseño antes del rediseño.** Costó dos semanas, y después cada pantalla llevó días, no semanas. Termina con lo que cambiarías.',
    WhatToSay: 'Dilo en dos frases. **«Lanzamos primero el sistema de diseño. Nos retrasó dos semanas y nos ahorró meses.»**',
    Shorten: '**Dos semanas más lentos, meses más rápidos.** Construimos primero el sistema.',
    FollowUp: 'Pregunta a Dana: **«¿Cómo equilibra hoy el equipo la velocidad y la coherencia?»**',
    Recap: '**Hasta ahora:** Dana dirige la contratación de diseño. Te presentaste. Ella pidió tu disyuntiva más difícil.',
    /** Beat c: a finished answer, mode Short. */
    shortDone: '**Mostraría algo útil primero.** Cargaría el resumen enseguida y luego iría mostrando los gráficos a medida que lleguen.',
    /** Beat d: an answer that used notes and a tool. */
    notesDone: '**Sí.** El martes después de las 2 pm o el jueves por la mañana me vienen bien. Las notas de Dana dicen que querías preguntar por la hoja de ruta del equipo, así que déjalo para la segunda ronda.',
  },
  /** What the answer did with the sources (src-tauri/src/sources/activity.rs L85-111). */
  activity: {
    searching: "Buscando en las notas «Dana»",
    reading: 'Leyendo Dana.md',
    calendar: 'Calendario: free_slots',
  },
  /** The source chips under that answer. */
  chips: { notes: 'Dana.md', tool: 'Calendario: free_slots' },

  // ── The app's words (match the app catalog) ──
  /** The action buttons: `label` is what the button shows, `name` the full action for screen readers. */
  modes: {
    Assist: { name: 'Ayudar', label: 'Ayudar' },
    WhatToSay: { name: 'Qué decir', label: 'Decir' },
    Shorten: { name: 'Acortar', label: 'Acortar' },
    FollowUp: { name: 'Seguimiento', label: 'Seguimiento' },
    Recap: { name: 'Recapitulación', label: 'Recapitulación' },
    AskQuestion: { name: 'Preguntar', label: 'Preguntar' },
  },
  ui: {
    badge: 'EN LÍNEA',
    /** The scenario chip (src/lib/scenarios.ts). */
    scenario: 'Entrevista',
    rec: 'REC',
    translate: 'Traducir',
    end: 'Finalizar',
    transcript: 'Transcripción',
    you: 'Tú',
    them: 'Otros',
    /** Read aloud before a line's live translation. */
    translation: 'Traducción:',
    assist: 'Ayudar',
    /** Read aloud after "Assist" on the question card. */
    assistThisQuestion: 'esta pregunta',
    answered: 'Respondida',
    knowledge: 'Conocimiento',
    tools: 'Herramientas',
    idleQuestion: 'Escuchando preguntas de la otra parte',
    /** The Ask box (AskImages.tsx: the Claude subscription can take a pasted screenshot). */
    askPlaceholder: 'Pregunta o pega una captura',
    askLabel: 'Haz una pregunta (ejemplo, no se envía)',
    /** The empty answer panel: "Press [Space] for AI assistance". On a touch screen it becomes a tap hint. */
    emptyPre: 'Pulsa',
    emptyKey: 'Espacio',
    emptyPost: 'para obtener ayuda de la IA',
    emptyTap: 'Toca Ayudar para obtener ayuda de la IA',
    /** The transcript scope chip, and the picker's rows. */
    scopeDefault: 'Según la acción',
    scopeChosen: 'Últimos 5 min',
    scopeHeading: 'Centrar las próximas respuestas en',
    scopeOptions: {
      actionDefault: { label: 'Según la acción', note: 'Claude decide a partir de toda la reunión' },
      sinceAnswer: { label: 'Desde la última respuesta', note: 'Lo nuevo dicho desde cualquier respuesta' },
      last5: { label: 'Últimos 5 min' },
      whole: { label: 'Toda la reunión', note: 'Todo lo dicho hasta ahora' },
    },
    /** The language chip while the speech engine restarts (SideLanguagePicker.tsx). */
    restarting: 'Reiniciando…',
  },
  /** Language chips in the footer bar: the language codes of the sample call (you, and the other side in beat a). */
  langs: { you: 'ES', them: 'EN' },
  /** The footer bar: the AI service and the speech engine of each side. */
  services: { you: 'TÚ', them: 'OTROS' },
  /** The line under the progress row: model and provider, then what was sent. */
  sent: { fast: 'Haiku · Claude', deep: 'Sonnet · Claude', lines: '3 líneas nuevas de transcripción enviadas' },
  /** The answer's progress text. */
  phases: {
    sending: 'Enviando…',
    waiting: 'Esperando las primeras palabras…',
    thinking: 'Pensando…',
    writing: 'Escribiendo…',
  },
  /** "1.4 s": the app's duration format. {n} is the number of seconds. */
  seconds: '{n} s',
  /** "1.4 s · first words 0.7 s" (AIResponsePanel.tsx). */
  timing: '{total} · primeras palabras {first}',

  // ── Accessible names ──
  aria: {
    group: 'Conversación de ejemplo, una superposición de NexQ reconstruida',
    transcript: 'Transcripción',
    questions: 'Preguntas detectadas',
    answer: 'Respuesta de IA',
    sourcesNext: 'Fuentes personales para tu próxima respuesta',
    sourcesThis: 'Fuentes personales para esta respuesta',
    services: 'Servicios',
    /** Read as the overlay's description while the first moment is on. */
    keys: 'Espacio responde, las teclas 1 a 5 eligen las demás acciones.',
    stillQuestion: 'Una pregunta detectada',
    stillActions: 'Acciones y alcance de la transcripción',
    stillAnswer: 'Una respuesta que usó notas y una herramienta',
    activity: 'Lo que hizo la respuesta con tus fuentes',
    sourcesUsed: 'Fuentes usadas',
    /** A mode button when its label and name are the same: "Assist, key Space". */
    modeKey: '{name}, tecla {key}',
    /** ... and when they differ: "Say, What to say, key 1". */
    modeKeyLong: '{label}, {name}, tecla {key}',
  },

  // ── The "Hide from screen share" demo ──
  slide: {
    title: 'Caso práctico de un sistema de diseño',
    item1: '140 pantallas auditadas',
    item2: 'Tokens antes que páginas',
    item3: 'Lanzado en seis semanas',
  },
  panes: { yours: 'Tu pantalla', theirs: 'Lo que ven los demás' },
};

// ─── after ───
// "Everything is still there afterwards": the past-meeting view. The app words (tab names, Summary, Actions, AI Log, "Ask about this
// meeting…") must equal that language's app catalog strings. The meeting is the same made-up interview as the demo above.
const after = {
  /** {duration} is the length of the meeting ("47:12"). */
  eyebrow: 'después de {duration}',
  title: 'Todo sigue ahí después.',
  lede1: 'La entrevista con Dana termina a los {duration}, y el trabajo no ha acabado. NexQ guarda la grabación, con una transcripción que la acompaña, y las notas que de otro modo escribirías a mano.',
  /** Two links: workspace chat and memory (the guides). */
  lede2: 'Desde la 3.0 la reunión también tiene una pestaña Notas con las notas en vivo que tomaste, y su espacio de trabajo la recuerda. Pregunta por todas las reuniones del espacio de trabajo con el <a:chat>chat del espacio de trabajo</a>, y guarda una <a:memory>memoria</a> que enlaza con el momento del que salió.',
  lede3: 'NexQ también pone nombre a la reunión a partir de lo que se dijo, y puedes cambiarlo. Un título que escribas tú nunca se cambia. Cuando la reunión termina, puede guardar una copia en una carpeta que elijas, como Markdown, SRT, WebVTT o JSON.',
  lede4: 'Una grabación de tu teléfono o de otra aplicación también puede convertirse en una reunión: suelta el archivo en NexQ y la grabación obtiene una transcripción, un resumen y búsqueda. Transcribe una reunión de nuevo con otro motor y se conservan todas las versiones, para que puedas comparar dos palabra por palabra. Edita una línea y el original queda a su lado, con una marca en la línea y un botón para restaurarlo. La vista Estadísticas suma tus horas, quién habló, a qué velocidad habla cada lado y cuántas tareas se completaron, todo contado en tu PC.',
  lede5: 'Con un modelo de IA configurado, NexQ empieza a escribir un resumen de la reunión 30 segundos después de que termine, lo que te da tiempo de dejar antes esa reunión fuera de la IA. Las reuniones muy cortas, y las que se mantienen fuera de la IA, no reciben ninguno, y puedes desactivar el resumen automático. Con «Distinguir hablantes» activado, cada voz del otro lado aparece como un hablante propio en la pestaña Hablantes.',
  lede6: 'Una reunión que ya tienes también puede obtener sus hablantes. Con «Reconocer a las personas que he nombrado» activado, pulsa Reconocer personas en su pestaña Hablantes: NexQ escucha la grabación guardada en tu PC, distingue las voces y guarda el resultado como una versión nueva, de modo que la primera transcripción se conserva, y luego te muestra quién cree que es quién y no guarda nada hasta que pulsas Guardar nombres. Los hablantes también se inician solos después de una importación cuando «Distinguir hablantes» está activado, el modelo de voz está descargado y la transcripción no tiene hablantes. NexQ también puede nombrar a un hablante que ya ha oído antes, o sugerir un nombre, como «¿Juan?», para que lo confirmes. Las sugerencias de memoria pueden empezar desde el menú contextual de la lista de reuniones, y cuando una ejecución automática no añade nada, la sección Memoria explica por qué.',

  /** The window. */
  windowLabel: 'Reunión pasada de ejemplo, Entrevista de diseño con Dana, 47 minutos y 12 segundos. La misma entrevista inventada de la demostración anterior.',
  /** "2h ago" as the app writes it, then {duration} (the length) and {n} (the number of transcript segments). */
  meta: 'hace 2 h · {duration} · {n} segmentos',
  tabsLabel: 'Vistas de la reunión',
  tabs: {
    transcript: 'Transcripción',
    summary: 'Resumen',
    ask: 'Preguntar',
    ai: 'Registro de IA',
    actions: 'Tareas',
    bookmarks: 'Marcadores',
  },
  transcriptLabel: 'Líneas de la transcripción. Las flechas arriba y abajo se mueven entre ellas.',
  /** The accessible name of a transcript line: "8:30 Dana: text". */
  lineLabel: '{time} {who}: {text}',
  who: { you: 'Tú', dana: 'Dana' },
  /** Transcript lines that are not on screen in the demo above (the first is You at 0:49, then the end of the call). */
  lines: {
    design: 'Lanzamos el sistema de diseño antes del rediseño. Costó dos semanas al principio, y después cada pantalla llevó días.',
    wrapUp: 'Eso es todo por mi parte. ¿Alguna pregunta antes de terminar?',
    roadmap: 'Sí, sobre la hoja de ruta del equipo. ¿Podemos verla en la segunda ronda?',
    invite: 'Por supuesto. Mañana te mando la invitación para la ronda con el director técnico.',
  },
  topics: {
    intro: 'Presentación y disyuntivas',
    engineering: 'Trabajo con ingeniería',
    dashboard: 'Velocidad del panel',
    secondRound: 'Segunda ronda',
  },
  bookmarks: {
    tradeoff: 'Disyuntiva más difícil: primero el sistema de diseño',
    dashboard: 'Un panel lento con cincuenta gráficos',
    secondRound: 'Segunda ronda con el director técnico la semana que viene',
  },
  actions: {
    offer: 'Ofrecer a Dana el martes después de las 2 pm o el jueves por la mañana',
    roadmap: 'Preguntar por la hoja de ruta del equipo en la segunda ronda',
    invite: 'Enviar la invitación para la ronda con el director técnico',
    /** Read aloud after a ticked action. */
    done: '(hecha)',
    /** The button that jumps to a moment: "Jump to 8:13". */
    jump: 'Ir a {time}',
  },
  summary: {
    p1: 'Entrevista de diseño con Dana, que dirige la contratación del equipo de diseño. Hablaste de la disyuntiva más difícil de tu último proyecto, de cómo trabajas con ingeniería y de cómo hacer que un panel lento parezca rápido. Dana pidió una segunda ronda con el director técnico la semana que viene.',
    keyPoints: 'Puntos clave',
    k1: 'Disyuntiva más difícil: el sistema de diseño fue antes del rediseño. Dos semanas más lentos, y después días por pantalla.',
    k2: 'Trabajas con ingeniería desde el primer día.',
    k3: 'Un panel lento: mostrar algo útil primero y luego ir cargando los gráficos.',
    k4: 'Segunda ronda con el director técnico la semana que viene: el martes después de las 2 pm o el jueves por la mañana.',
    k5: 'Tus preguntas sobre la hoja de ruta esperan a esa ronda.',
  },
  ask: {
    question: '¿Qué dijo Dana sobre la segunda ronda?',
    answer: 'Preguntó si puedes hacer una segunda ronda con el director técnico la semana que viene.',
    a1: 'Ofreciste el martes después de las 2 pm o el jueves por la mañana.',
    a2: 'Ella enviará mañana la invitación para la ronda con el director técnico.',
    a3: 'Pediste tratar la hoja de ruta del equipo en esa ronda.',
    placeholder: 'Pregunta sobre esta reunión…',
  },
  log: {
    summaryLabel: 'Resumen',
    summaryTitle: 'Resumen de la reunión',
    actionsLabel: 'Tareas',
    actionsTitle: 'Tareas',
    askGroup: 'Preguntar sobre esta reunión',
    askLabel: 'Preguntar sobre la reunión',
    askTitle: '¿Qué dijo Dana sobre la segunda ronda?',
  },
  /** The player bar. */
  play: 'Reproducir',
  pause: 'Pausar',
  position: 'Posición de reproducción',
  /** The slider's value: "8:30 of 47:12". */
  positionValue: '{now} de {total}',
  caption: 'La misma entrevista inventada de la demostración anterior. Aquí no hay sonido: el cursor avanza rápido para que veas cómo la transcripción lo sigue. Las líneas verdes marcan cambios de tema y los puntos ámbar marcan marcadores.',
  /** The list beside the window: each item opens the tab it is about. */
  features: {
    transcript: { title: 'Una grabación que sigue a la transcripción', text: 'Haz clic en una línea para saltar a ese momento. Arrastra la forma de onda y la transcripción se desplaza contigo. Las grabaciones nuevas mantienen Tú y Otros en pistas separadas, y se reproducen como una sola mezcla.' },
    summary: { title: 'Resumen', text: 'Se escribe para ti un momento después de que termine la reunión, una vez configurado un proveedor de IA. También puedes generar uno tú mismo.' },
    actions: { title: 'Tareas', text: 'Extraídas de la conversación, con la persona a la que corresponde cada una. Márcalas como hechas.' },
    bookmarks: { title: 'Marcadores y secciones por tema', text: 'Marca tú mismo un momento o deja que la IA los sugiera. Las líneas verdes de la forma de onda son los puntos donde cambió el tema.' },
    ask: { title: 'Pregunta sobre una reunión pasada', text: 'Chatea con la reunión. Las preguntas y las respuestas se guardan con ella.' },
    ai: { title: 'Registro de llamadas de IA', text: 'Cada prompt y la respuesta que obtuvo, con tiempos, tokens y el modelo que hay detrás. También se registran los resúmenes y las tareas, no solo las respuestas que pediste.' },
  },
};

// ─── hotkeys ───
// What each shortcut does, by the ids in data/site.ts HOTKEYS. The keys themselves are not translated.
// Verified against docs/user-guide/keyboard-shortcuts.md. The action names match the overlay buttons (overlay.modes).
const hotkeys = {
  /** Between the two keys of a pair: "Ctrl or ⌘" (Windows or Mac). */
  or: 'o',
  meeting: { action: 'Iniciar o terminar una reunión' },
  overlay: { action: 'Alternar entre la superposición y el panel' },
  assistAny: { action: 'Ayudar desde cualquier aplicación', note: 'Responde sin cambiar a NexQ.' },
  hide: { action: 'Ocultar al compartir pantalla' },
  capture: { action: 'Capturar la pantalla en Preguntar', note: 'Solo con suscripción a Claude.' },
  assist: { action: 'Ayudar' },
  whatToSay: { action: 'Qué decir' },
  shorten: { action: 'Acortar' },
  followUp: { action: 'Seguimiento' },
  recap: { action: 'Recapitulación' },
  ask: { action: 'Preguntar' },
};

// ─── workspaces ───
// Components/Workspaces.astro. Facts and sources: see the comment at the top of that component.
// Markup: <strong>, and links as <a:name> (the URL comes from the component).
const workspaces = {
  eyebrow: 'antes de las 00:00',
  title: 'Un espacio de trabajo para cada cliente.',
  lede: 'Mantén juntas las reuniones, los archivos y las notas de un cliente, una clase o un proyecto, y aparte de todo lo demás. NexQ ahora se abre en tus espacios de trabajo, y una llamada empieza en el que elijas, o en el predeterminado.',
  frame: {
    alt: 'Un espacio de trabajo de NexQ llamado Renovación de Acme. A la izquierda, la lista de espacios de trabajo y sus 22 reuniones. En el centro, un chat con una respuesta y fuentes. A la derecha, la Biblioteca, las instrucciones, los puntos a tratar y la memoria.',
    caption: 'Un espacio de trabajo en NexQ 3.0, con datos de demostración inventados.',
  },
  lead: {
    facts: [
      'Cada espacio de trabajo tiene sus propias <strong>reuniones, chats, Biblioteca, instrucciones, puntos a tratar, memoria y vocabulario</strong>. Cada espacio de trabajo tiene su propia marca de onda, y cada reunión es una barra: cuanto más alta, más larga.',
      'Una reunión o un chat lee solo su propio espacio de trabajo. También lee General, u otro espacio de trabajo, solo cuando tú lo eliges. <strong>Mantener separado</strong> aísla un espacio de trabajo en ambos sentidos.',
      '¿Actualizas desde la 2.x? Tus reuniones y archivos pasan a General, y NexQ guarda una copia de tu base de datos antigua durante 14 días.',
    ],
    link: 'Cómo funcionan los espacios de trabajo',
  },
  chat: {
    title: 'Pregunta a todo el espacio de trabajo.',
    intro: 'Pregunta por las reuniones, los documentos y las carpetas de un espacio de trabajo. Cada respuesta cita sus fuentes, y un clic abre la reunión en el momento del que salió.',
    facts: [
      'La vista de contexto muestra lo que verá la próxima respuesta, incluso antes de preguntar, y lo que solo se buscó.',
      'Un modelo que puede llamar a herramientas busca más por sí mismo, con herramientas de solo lectura, y se muestra cada paso que da. Un plan de Claude o ChatGPT lee tus reuniones y carpetas por sí mismo. Otros modelos reciben antes palabras de búsqueda adicionales.',
      'Ligera, Equilibrada y Profunda definen cuánto material entra. El margen sigue la ventana del modelo y nunca ocupa más del 60 por ciento de ella.',
      'Una herramienta que podría cambiar algo pregunta primero: <strong>Permitir una vez</strong> o <strong>Denegar</strong>. No existe «permitir siempre».',
    ],
    link: 'Chat del espacio de trabajo y la vista de contexto',
    alt: 'Chat del espacio de trabajo con la vista de contexto abierta: una barra por cada elemento que verá la próxima respuesta, agrupados como instrucciones y memoria, reuniones, documentos, carpetas y conversación.',
  },
  talking: {
    title: 'Notas que siguen tu voz.',
    intro: 'Escribe los puntos a tratar una vez y léelos en la ventana de la reunión. Elige <strong>Manual</strong>, <strong>Auto</strong> o <strong>Mi voz</strong>, que se desplaza hasta donde estás mientras hablas.',
    facts: [
      'Solo escucha tu lado, en tu PC, y no hace ninguna solicitud a la IA para ello.',
      'Las líneas que ya dijiste se marcan como hechas. <strong>Ir a</strong> propone el punto en el que parece que estás, y tú haces clic en él.',
      'Es tan bueno como la transcripción de tu motor de voz. Compara palabras, no significado, así que ten Manual a un clic.',
    ],
    link: 'Puntos a tratar y Mi voz',
    alt: 'La ventana de la reunión con el diseño Presentación. Los puntos a tratar en modo Mi voz se marcan a medida que se dicen, junto al asistente con sus botones Conocimiento y Herramientas.',
  },
  notes: {
    title: 'Notas y un briefing, mientras hablas.',
    intro: 'Las <strong>notas en vivo</strong> mantienen una página ordenada de temas, decisiones, tareas y preguntas. El <strong>briefing</strong> mantiene una hoja breve de lo que el espacio de trabajo ya sabe sobre el tema, con una fuente para cada dato.',
    facts: [
      'Ambos están desactivados hasta que los actives, y cada uno se ejecuta con un modelo propio, con un límite por reunión.',
      'El briefing pasa a tus respuestas en vivo mientras está fresco. Recapitulación y Seguimiento también llevan un breve esquema de las notas.',
      'Puedes editar cualquier línea de las notas. NexQ nunca sobrescribe una línea que hayas editado o fijado.',
    ],
    link: 'Notas en vivo y briefing',
    altNotes: 'La ventana de la reunión con el diseño Notas: la transcripción sobre el asistente, y las notas en vivo a la derecha con temas, una decisión, una tarea y una pregunta.',
    altBrief: 'El panel Briefing: el tema que se está tratando y tres datos del espacio de trabajo, cada uno con una etiqueta del documento o la reunión de la que salió.',
  },
  memory: {
    title: 'Memoria, y una Biblioteca que la llamada puede usar.',
    intro: 'La <strong>memoria</strong> guarda personas, decisiones, asuntos pendientes, datos y preferencias. NexQ puede sugerirlos después de una reunión, cada uno con un enlace al momento del que salió, y no se guarda nada hasta que tú lo guardas.',
    facts: [
      'La <strong>Biblioteca</strong> guarda documentos, notas, carpetas y herramientas. Una carpeta se lee y se mantiene al día sola.',
      'En una reunión, los botones <strong>Conocimiento</strong> y <strong>Herramientas</strong> deciden qué puede usar una respuesta del espacio de trabajo. Conocimiento empieza activado, Herramientas desactivado, y un botón desactivado deja fuera todo lo de su tipo.',
      'La búsqueda y la indexación se hacen en tu PC. Solo lo que usa una respuesta va al modelo que elegiste.',
    ],
    linkMemory: 'Memoria',
    linkLibrary: 'La Biblioteca, Conocimiento y Herramientas',
    altLibrary: 'La Biblioteca de un espacio de trabajo: un contrato fijado, una nota, un cuestionario, una carpeta de notas indexada con 540 archivos y una herramienta conectada.',
    altMemory: 'La sección Memoria de un espacio de trabajo: una persona, una decisión, un asunto pendiente, un dato y una preferencia, con Sugerir después de las reuniones activado.',
  },
  more: 'Más en la guía de usuario: <a:layout>cómo organizar la ventana de la reunión</a>, y <a:workspaces>todo lo que puede hacer un espacio de trabajo</a>.',
};

// ─── madeFor ───
// Components/MadeFor.astro. Facts and sources: see the comment at the top of that component.
// Markup: <kbd> (rendered with the .kbd style), and links as <a:name> (the URL comes from the component).
const madeFor = {
  title: 'Hecho para las llamadas que tienes.',
  lede: 'Elige un escenario antes de la llamada. Da forma a las respuestas en vivo de la IA y al resumen que se escribe después de la reunión.',
  // The scenario names, by id (ids live in data/site.ts SCENARIOS). Names and purpose: src/lib/scenarios.ts.
  scenarios: {
    interview: 'Entrevista',
    meeting: 'Reunión de equipo',
    lecture: 'Clase',
    webinar: 'Seminario web',
    custom: 'El tuyo',
  },
  // One line per scenario: what NexQ does there.
  details: {
    interview: 'Te ayuda a responder cada pregunta, con el currículum y las notas que cargaste, y anota los seguimientos. El resumen lista cada pregunta con su respuesta.',
    meeting: 'Sigue las decisiones, las tareas y los temas pendientes, y quién dijo qué, para que salgas con la lista.',
    lecture: 'Extrae los conceptos clave, las definiciones, los ejemplos y las preguntas que se hicieron, y escribe apuntes de estudio para repasar después.',
    webinar: 'Guarda los puntos principales de la presentación y las preguntas y respuestas del público mientras tú miras, y termina con las conclusiones.',
    custom: 'Escribe tus propias instrucciones para las respuestas en vivo de la IA y para el resumen, y elige el escenario para cualquier reunión. Novedad en la 2.32.',
  },
  readGuide: 'Leer la guía',
  /** Read by screen readers after "Read the guide": "Read the guide for Interview". */
  readGuideFor: 'de {name}',
  detect: {
    label: 'Detección de llamadas',
    title: 'Zoom, Teams, Meet, Webex y más ofrecen iniciar NexQ',
    p1: 'Cuando una aplicación de llamadas empieza a usar tu micrófono, un pequeño aviso te pregunta si quieres empezar. <kbd>Enter</kbd> inicia, <kbd>Esc</kbd> lo descarta. En cada aplicación puedes, en su lugar, hacer que NexQ empiece sin preguntar o que nunca pregunte. Una pastilla «Reunión iniciada» tiene un Deshacer durante el primer minuto, y cuando termina la llamada también termina la reunión, tras una cuenta atrás de 30 segundos que puedes cancelar.',
    p2: 'NexQ comprueba cada 3 segundos de forma predeterminada, y nunca escucha audio antes de que empiece una reunión: solo lee qué aplicación tiene el micrófono abierto y los títulos de las ventanas de esa aplicación. También se detectan GoTo, RingCentral, Whereby y Jitsi. Las llamadas de Slack, Discord, WhatsApp, Gather y Element se pueden activar. Funciona en Windows, en macOS 14 o posterior y en Linux, donde lo que puede detectar en un navegador depende de tu escritorio.',
    p3: 'Agrega un enlace de calendario de Google Calendar u Outlook, y una reunión que inicies cerca de un evento toma su título. La pantalla de inicio muestra tu próxima reunión con un botón Unirse. NexQ solo lee el calendario, y no inicias sesión en nada.',
    linkDetection: 'Cómo funciona la detección de llamadas',
    linkCalendar: 'Agrega tu calendario',
  },
};

// ─── compare ───
// Components/Compare.astro. src: README.md "How NexQ compares". Competitor cells: each vendor's own pages, read on 24 Nov 2026.
// Vendor names (Otter.ai, Granola, Krisp) and the NexQ counts are facts and are passed in as {a} {b} {c} {nexq} {stt} {llm}.
const compare = {
  title: 'Tus llamadas no deberían ser una suscripción.',
  lede: '{a}, {b} y {c} traen cada uno su propio motor. NexQ te deja elegir tus proveedores de voz y de IA, y ejecutarlo todo en tu propio PC.',
  regionLabel: 'Comparación de {nexq} con {a}, {b} y {c}',
  caption: 'Comprobado en nov. de 2026',
  featureHeader: 'Función',
  yes: 'Sí',
  no: 'No',
  note: 'Los datos de la competencia proceden de las páginas de cada proveedor del 24 de noviembre de 2026 y cambian con el tiempo, así que consulta la página de cada proveedor. «Opción totalmente local» en NexQ significa elegir un motor de voz en el dispositivo y un modelo local.',
  // Row labels, in table order.
  rows: {
    price: 'Precio',
    openSource: 'Código abierto',
    noBot: 'Funciona sin un bot en la reunión',
    local: 'Opción totalmente local',
    providers: 'Motores de voz / proveedores de IA',
    localLlm: 'LLM local',
    documents: 'Tus propios documentos como contexto',
  },
  // Cells that are words, not Yes/No. Which cell of which row uses which is set in the component.
  cells: {
    free: 'Gratis',
    freePlan: 'Plan gratuito, luego de pago',
    freeTrial: 'Prueba gratuita, luego de pago',
    desktopApp: 'Aplicación de escritorio',
    paidPlan: 'Plan de pago',
    fixed: 'Fijo',
    aiFromList: 'IA de una lista',
    connectors: 'Conectores',
    inChat: 'En el chat',
  },
};

// ─── demo ───
// Components/Demo.astro and scripts/demo-video.ts (the script reads the labels from data attributes).
const demo = {
  title: 'Mira la aplicación real en una llamada.',
  // {version} is the app version the video was recorded on.
  lede: 'Este es el modo de demostración integrado de NexQ en la v{version}, con una entrevista guionizada. La respuesta va más lenta para que puedas leerla, y la grabación no tiene sonido.',
  /** The play button. */
  play: 'Reproducir el video de demostración (sin sonido)',
  /** The player once it is playing. */
  videoLabel: 'Modo de demostración de NexQ, una conversación guionizada. Sin sonido.',
};

// ─── ai ───
// "Your AI, your call" (#ai). Facts the section also shows (provider names, model names Haiku and Sonnet, counts) come from data/site.ts
// and the component. Where a source note exists it is in the header comment of components/YourAI.astro.
const ai = {
  title: 'Tu IA, tu decisión.',
  lede: 'NexQ no elige por ti un motor de voz ni un modelo, y nunca se interpone entre tú y tu proveedor. Tú decides adónde van tus palabras.',
  counts: {
    stt: '{n} motores de voz',
    llm: '{n} proveedores de IA',
    translation: '{n} proveedores de traducción',
  },

  /** The dial that switches between the three panels. */
  dialLabel: 'Adónde van tus palabras',
  /** Heading of one panel. {position} is that position's `labelInline`. */
  panelTitle: 'Adónde van tus palabras: {position}',
  /** aria-label of the data path figure. {position} is `labelInline`, {verdict} the position's verdict. */
  flowLabel: 'Recorrido de los datos, {position}: {verdict}',
  /** "7 of 13" next to a list title: how many of the engines or providers belong in this position. */
  rowCount: '{n} de {total}',

  positions: {
    local: {
      label: 'Todo en este PC',
      /** The label inside a sentence (lowercase in English). */
      labelInline: 'todo en este PC',
      tag: 'Se queda aquí',
      verdict: 'Tu audio y tus palabras se quedan en este PC.',
      detail:
        'Descarga los modelos una vez y todo funciona sin conexión. La lista de modelos muestra la licencia, los idiomas y la precisión publicada de cada uno, y puede medir el tiempo de un modelo en tu PC.',
      speechNode: { title: 'Motor de voz', sub: 'en este PC' },
      aiNode: { title: 'Modelo de IA', sub: 'en este PC' },
    },
    keys: {
      label: 'Tus claves en la nube',
      labelInline: 'tus claves en la nube',
      tag: 'Tú pones las claves',
      verdict: 'Cada proveedor recibe solo lo que le envías, y te cobra directamente.',
      detail:
        'El audio va a tu proveedor de voz y el texto de la transcripción a tu proveedor de IA. Mézclalos como quieras: un motor de voz en el dispositivo con una IA en la nube mantiene tu audio en casa. Las claves están en el almacén del sistema.',
      speechNode: { title: 'Motor de voz', sub: 'sale: tu proveedor de voz' },
      aiNode: { title: 'Proveedor de IA', sub: 'sale: tu proveedor de IA' },
    },
    plan: {
      label: 'Tu plan de IA',
      labelInline: 'tu plan de IA',
      tag: 'Sin clave en NexQ',
      verdict: 'El texto va a tu proveedor a través de su propia herramienta, con tu cuenta.',
      detail:
        'Claude, ChatGPT, o los proveedores que usas en OpenCode. Sigues eligiendo cualquier motor de voz, así que mantenlo en el dispositivo si el audio debe quedarse en casa. Inicias sesión dentro de la herramienta de cada proveedor.',
      speechNode: { title: 'Motor de voz', sub: 'a tu elección, aquí o en la nube' },
      aiNode: { title: 'Tu plan', sub: 'sale: el proveedor, con su propia CLI' },
    },
  },

  /** The data path figure. */
  flow: {
    microphone: 'Tu micrófono',
    theirAudio: 'Su audio',
    audio: 'audio',
    text: 'texto',
    answer: 'respuesta',
    youTitle: 'Tú',
    youSub: 'la superposición, en este PC',
  },

  rows: {
    speech: 'Voz',
    ai: 'IA',
    translation: 'Traducción',
  },
  /** The speech row of "Your AI plan": any engine will do. */
  anySpeech: { name: 'Cualquier motor de voz', note: 'en este PC o en la nube' },

  /** Short notes shown next to a provider's name in the lists, keyed by the provider's exact name (the long ones are providers.notes). */
  shortNotes: {
    Parakeet: 'incluye Orukeet',
    GigaAM: 'ruso e inglés',
    'ORT Streaming': 'incluye Nemotron y Cohere Transcribe',
    'Whisper.cpp': 'solo grabaciones',
    'Windows Speech': 'sin clave, pero en línea, Windows, solo tu micrófono',
    'Web Speech': 'sin clave, pero en la nube, solo tu micrófono',
    'Whisper API': 'OpenAI o tu propio servidor',
    'Azure MAI Streaming': 'versión preliminar pública',
    'Custom endpoint': 'cualquier servidor compatible con OpenAI',
    'OPUS-MT': 'modelos sin conexión, descargados una vez',
    'Your AI provider': 'el que hayas configurado',
    'Claude subscription': 'Pro o Max, sin clave de API',
    'Codex subscription': 'plan de ChatGPT, sin clave de API',
    OpenCode: 'tus cuentas de OpenCode, Windows, beta',
  },

  /** Claude subscription spotlight. Facts: docs/user-guide/claude-subscription.md (see the component header). */
  claude: {
    label: 'Tu plan de Claude, de cerca',
    title: '¿Ya pagas Claude? Úsalo.',
    intro: 'Pro o Max, a través de la herramienta oficial de línea de comandos Claude Code en tu PC. Sin clave de API.',
    beta: 'Beta',
    /** The big figure, as drawn (hidden from screen readers) and as read aloud. */
    statShort: '<1 s',
    statSpoken: 'Menos de 1 segundo',
    statLabel: 'normalmente, hasta las primeras palabras, con el pensamiento desactivado (el valor predeterminado de Rápido)',
    guideLink: 'Guía de la suscripción a Claude',
    providersLink: 'Elegir proveedores',
    tableCaption: 'Valores predeterminados de los niveles Rápido y Profundo de la suscripción a Claude',
    tiers: {
      fast: 'Rápido',
      deep: 'Profundo',
      usedFor: 'Se usa para',
      model: 'Modelo',
      effort: 'Esfuerzo',
      thinking: 'Pensamiento',
      fastFor: 'Respuestas en vivo: Ayudar, Qué decir, Acortar, Seguimiento, Preguntar',
      deepFor: 'Recapitulaciones, resúmenes, tareas, Preguntar sobre esta reunión',
      fastEffort: 'Bajo',
      deepEffort: 'Medio',
      fastThinking: 'Desactivado',
      deepThinking: 'Activado',
    },
    /** {models} is the list of model names, as written. */
    tiersNote: 'Valores predeterminados. Cada nivel admite cualquier modelo ({models}) y un esfuerzo mayor, a costa de respuestas más lentas.',
    spec: {
      signIn: { label: 'Inicio de sesión', text: 'En la propia herramienta de Claude. NexQ nunca ve tus credenciales.' },
      sessions: { label: 'Sesiones', text: 'Se mantienen abiertas durante cada reunión. Tras la primera solicitud, NexQ envía solo la transcripción nueva.' },
      thinking: { label: 'Pensamiento', text: 'Un interruptor por nivel aquí. Cada uno de los demás proveedores tiene su propio Auto, Desactivado, Bajo o Alto.' },
      numbers: { label: 'Cifras', text: 'Tokens, coste y tiempo reales de cada solicitud, tal como los informa Claude. Es una estimación, porque tu plan cubre el coste.' },
      reach: { label: 'Alcance', text: 'Herramientas desactivadas, en una carpeta privada vacía. Las excepciones son las carpetas de notas y las herramientas que agregues.' },
      fallback: { label: 'Respaldo', text: 'Si Claude no está disponible, NexQ responde con el proveedor que elegiste, y vuelve a Claude cuando se recupera.' },
    },
  },

  /** "Other AI apps": the MCP server that comes with NexQ (docs/user-guide/other-ai-apps.md). */
  apps: {
    label: 'Otras aplicaciones de IA',
    title: 'Pregunta a Claude Desktop por tus reuniones.',
    intro:
      'Claude Desktop, Claude Code, Cursor, Codex y OpenCode pueden buscar en tus reuniones y leer resúmenes y transcripciones, a través de un pequeño servidor MCP que viene con NexQ. «¿Qué decidimos sobre los precios la semana pasada?»',
    link: 'Usa NexQ en otras aplicaciones de IA',
    spec: {
      off: { label: 'Desactivado', text: 'Hasta que lo actives en Configuración. Al desactivarlo se corta el acceso al instante.' },
      readOnly: { label: 'Solo lectura', text: 'La otra aplicación puede listar, buscar y leer tus reuniones. No puede cambiar, agregar ni eliminar nada.' },
      closed: { label: 'Cerrado', text: 'Lee tus reuniones guardadas, así que NexQ no tiene que estar en ejecución.' },
      workspaces: { label: 'Espacios de trabajo', text: 'Todos, o solo los que elijas. Los demás no aparecen, ni siquiera en la búsqueda.' },
      setup: { label: 'Configuración', text: 'NexQ se agrega a los ajustes de la aplicación después de que confirmes, y antes guarda una copia del archivo con la fecha.' },
      reach: { label: 'Alcance', text: 'Lo que lee la aplicación pasa a formar parte de tu chat con ella, y va al servicio de IA de esa aplicación. NexQ no envía nada por su cuenta.' },
    },
  },
};

// ─── providers ───
// What each provider is, in one sentence, keyed by the provider's exact name in src/data/site.ts (names are not translated).
// Only providers with something to say have a note. The Your AI section shows the short versions (ai.shortNotes).
const providers = {
  notes: {
    stt: {
    'Parakeet': 'Incluye Orukeet, un modelo multilingüe para 25 idiomas europeos.',
    'ORT Streaming': 'Incluye Nemotron en streaming, en inglés o en 28 idiomas, y Cohere Transcribe 2 Nano, en 14 idiomas.',
    'Whisper.cpp': 'Transcribe solo grabaciones, no llamadas en vivo.',
    'GigaAM': 'Streaming en ruso e inglés.',
    'Windows Speech': 'Sin clave, pero el audio va al servicio de voz en línea de Microsoft. Solo en Windows, y solo tu lado (el micrófono).',
    'Web Speech': 'Sin clave, pero el audio va a un servicio en la nube. Solo tu lado (el micrófono).',
    'Whisper API': 'OpenAI, o tu propio servidor compatible con OpenAI (por ejemplo faster-whisper en tu equipo).',
    'Azure MAI Streaming': 'Transcripción en vivo con Microsoft MAI-Transcribe-2-Streaming (versión preliminar pública).',
    },
    llm: {
    'Custom endpoint': 'Cualquier servidor compatible con OpenAI.',
    'Claude subscription': 'Tu plan Claude Pro o Max, sin clave de API.',
    'Codex subscription': 'Modelos de OpenAI con tu plan de ChatGPT, sin clave de API.',
    'OpenCode': 'Beta, solo en Windows. Usa las cuentas o claves de proveedor que ya diste a OpenCode, con los modelos que elijas. No guarda nada de tu reunión.',
    },
    translation: {
    'Your AI provider': 'Usa el proveedor de IA que ya hayas configurado.',
    'OPUS-MT': 'Modelos sin conexión que descargas una vez.',
    },
  },
};

// ─── privacy ───
// #privacy. Each row's lead word (k), headline (h) and paragraph (p); the link rows add the link text.
// The claims and their sources are listed at the top of components/Privacy.astro.
const privacy = {
  title: 'Tú eliges lo que sale de tu PC.',
  lede: 'Tus llamadas son tuyas, y el código es abierto, así que puedes comprobarlo en lugar de fiarte de nuestra palabra.',
  note: 'Avisa a las demás personas de la llamada de que la estás transcribiendo. En muchos lugares es obligatorio.',
  rows: {
    capture: {
      k: 'captura',
      h: 'Sin bots en tu llamada.',
      p: 'NexQ captura el audio en tu propio dispositivo, desde tu micrófono y el audio de tu sistema. No se añade a nadie a la reunión, así que funciona con cualquier aplicación de reuniones. En Windows 11 el otro lado puede venir de una sola aplicación en lugar de todo lo que reproduce tu PC.',
    },
    choice: {
      k: 'elección',
      h: 'Tú decides adónde van tus palabras.',
      p: 'Una instalación nueva empieza en tu PC: Parakeet para ambos lados, y nada va a un servicio en línea a menos que tú lo elijas. Si eliges un motor en línea como Deepgram, tu audio va a ese proveedor. Si mantienes ambos lados en un motor en el dispositivo y respondes con Ollama o LM Studio, tu audio y tus palabras se quedan en tu PC. Una grabación que agregas solo se envía fuera si eliges un motor en la nube para ella.',
      link: 'Cómo mantenerlo todo en local',
    },
    speakers: {
      k: 'hablantes',
      h: 'Hablantes distinguidos en tu PC.',
      p: '«Distinguir hablantes» está desactivado hasta que lo actives. Deepgram Nova puede nombrar él mismo a las personas del otro lado. Para todos los demás motores, excepto Web Speech y Windows Speech, lo hace en tu PC un modelo de voz de 28 MB (CAM++), y distinguir voces no envía nada a ninguna parte. «Solo en este PC» nunca pide a un servicio en línea que distinga hablantes. Con una reunión que ya tienes ocurre lo mismo, a partir de su grabación guardada, en tu PC. El motor de voz que elegiste es independiente: un motor en línea sigue recibiendo el audio para escribir la transcripción.',
    },
    people: {
      k: 'personas',
      h: 'Las voces que nombras se quedan en tu PC.',
      p: '«Reconocer a las personas que he nombrado» está desactivado hasta que lo actives. Con él activado, NexQ guarda una huella de voz de cada persona a la que pones nombre, para que una reunión posterior pueda nombrarla o sugerir un nombre que tú confirmes. Una huella de voz es una lista de números, no una grabación, y no se puede reproducir. Se guarda en tu PC y nunca se envía a Deepgram, a un modelo de IA ni a nadie más, y las exportaciones, la búsqueda, el chat y el servidor MCP nunca la incluyen. Las copias de seguridad de la base de datos de NexQ en tu PC también contienen las huellas. Para olvidar a alguien, usa Configuración, Hablantes y personas, Personas: Olvidar quita a una persona y sus huellas, y Olvidar a todos las quita todas. Eliminar una reunión elimina las huellas que contiene, pero lo que una persona aprendió de ella se queda con esa persona hasta que la olvides. Con Deepgram como motor, Deepgram sigue recibiendo el audio para escribir la transcripción, y el modelo de voz de tu PC solo asocia a sus hablantes con tus personas.',
    },
    private: {
      k: 'privado',
      h: 'Mantén una reunión fuera de la IA.',
      p: 'Actívalo en cualquier reunión y esa reunión nunca se envía por sí sola a un modelo de IA. Si inicias algo que necesita IA, NexQ pregunta antes. Los chats del espacio de trabajo y los resúmenes automáticos nunca lo usan. Puedes activarlo cuando la reunión ya ha terminado, de modo que el resumen automático, el título y las sugerencias de memoria esperan 30 segundos antes de leerla.',
    },
    storage: {
      k: 'almacenamiento',
      h: 'Guardado en tu equipo.',
      p: 'Las reuniones, las transcripciones, las grabaciones, los modelos, la memoria y el índice de búsqueda están en una base de datos local y una carpeta de tu PC. No hay una nube de NexQ ni cuenta. Tú eliges cuánto tiempo se conservan las grabaciones y las transcripciones, desde un día hasta siempre, y no se elimina nada a menos que elijas un periodo.',
    },
    network: {
      k: 'red',
      h: 'Funciona detrás de tu proxy.',
      p: 'En una red que necesita un proxy, NexQ puede usar el de tu sistema o el que escribas. Cubre los servicios de IA, de voz y de traducción, la descarga de actualizaciones y las herramientas de suscripción que NexQ inicia. Ollama y LM Studio en tu propio PC nunca pasan por él. Web Speech y Azure MAI Streaming siguen solo el ajuste de proxy de Windows, elijas lo que elijas en NexQ.',
    },
    workspaces: {
      k: 'espacios de trabajo',
      h: 'Los espacios de trabajo mantienen el material separado.',
      p: 'Una reunión o un chat lee solo su propio espacio de trabajo, y General u otro espacio de trabajo solo cuando tú lo eliges. «Mantener separado» aísla un espacio de trabajo en ambos sentidos. La búsqueda y la indexación se hacen en tu PC, y solo lo que usa una respuesta va al modelo que elegiste. Las notas en vivo y el briefing están desactivados hasta que los actives, y envían la transcripción al modelo que elijas para ellos.',
      link: 'Cómo los espacios de trabajo mantienen todo separado',
    },
    keys: {
      k: 'claves',
      h: 'Claves en el almacén del sistema.',
      p: 'Las claves de API, y los secretos de tus fuentes personales, van al Administrador de credenciales de Windows, al Llavero de macOS o al Secret Service de Linux. Nunca se escriben en el archivo de ajustes de NexQ.',
    },
    updates: {
      k: 'actualizaciones',
      h: 'Actualizaciones firmadas, modelos comprobados.',
      p: 'Cada actualización se verifica con una firma Ed25519 antes de instalarse. Las actualizaciones se descargan en silencio, se instalan cuando sales y nunca empiezan durante una reunión. Cada modelo de voz integrado que descargas se comprueba con una suma de verificación SHA-256, y un archivo dañado se elimina.',
    },
    code: {
      k: 'código',
      h: 'Código abierto, MIT.',
      p: 'Lee el código, comprueba cada afirmación de esta página o compílalo tú mismo. Sin cuenta y sin límites de uso.',
      link: 'El código en GitHub',
    },
    tracking: {
      k: 'rastreo',
      h: 'Sin rastreo.',
      p: 'NexQ no tiene telemetría ni analíticas. Aparte de los proveedores que configuras y los modelos que eliges descargar, solo se conecta con GitHub, para buscar actualizaciones y mostrar sus notas de la versión. Este sitio web tampoco tiene analíticas.',
    },
  },
};

// ─── releases ───
// #releases. Release timeline copy. oneLiners: hand-written one-liner per version ("2.41.0"). A release without one shows its
// first changelog line. Keep each one plain and true to that release's CHANGELOG entry. A language may translate only some
// versions: a missing one falls back to the English line (data/releases.ts oneLinerOf). A key for a version that is not
// in CHANGELOG.md yet is allowed (written before the release); one for a version that never had features fails the build.
const releases = {
  title: 'Cada versión tiene su propia voz.',
  lede: 'NexQ dibuja una forma de onda a partir de cada número de versión. El instalador y el diálogo de actualización muestran la misma, así que puedes reconocer una versión por su forma.',
  // src: CLAUDE.md "Updater" (silent background download, what's-new dialog, install on quit, never mid-meeting); CHANGELOG.md 2.35.0 "show what's new before installing"
  updates: 'Las actualizaciones se descargan en silencio en segundo plano. NexQ muestra las novedades antes de que instales, instala cuando sales y nunca en mitad de una reunión.',
  count: '{n} versiones, la más reciente primero',
  newer: 'Versión más reciente',
  older: 'Versión anterior',
  tablist: 'Versiones de NexQ',
  current: 'Actual',
  showAll: 'Mostrar las {n} versiones',
  showFewer: 'Mostrar menos versiones',
  waveLabel: 'Onda de la versión {version}',
  newIn: 'Novedades de la v{version}, {date}',
  more: 'y {n} más.',
  fullChangelog: 'Registro de cambios completo',
  oneLiners: {
    // CHANGELOG.md 3.10.0: voice notes (#319), screen capture and call detection on macOS and Linux (#316, #317), the list beside a past meeting (#318).
    '3.10.0': 'Dicta una nota en cualquier espacio de trabajo, y la captura de pantalla y la detección de llamadas llegan a Mac y Linux.',
    // CHANGELOG.md 3.9.0: area picker for screen text and screenshots (#266), workspaces from another, background AI check (#268).
    '3.9.1': 'Las notas en vivo siguen el idioma de la reunión y los atajos admiten teclas de símbolos, flechas y página.',
    '3.9.0': 'Elige una parte de la pantalla para leerla o adjuntarla, crea un espacio de trabajo a partir de otro y recibe un aviso cuando la IA no responde.',
    // 3.5.0, written before the release (releases.ts skips it until CHANGELOG.md has 3.5.0). docs/user-guide/audio-setup.md ("Recognize people", "Speakers in a past meeting"),
    // interview-copilot.md (question detection), docs/contributing-question-detection.md.
    '3.5.0': 'NexQ puede recordar a las personas que nombras, buscar hablantes en reuniones pasadas y detectar preguntas en seis idiomas.',
    // CHANGELOG.md 3.4.0 and docs/user-guide/configuration.md (Language), workspace-chat.md, audio-setup.md (Speakers), calendar.md.
    '3.4.0': 'NexQ en ocho idiomas, un chat que busca por sí mismo, hablantes distinguidos en tu PC y tu calendario.',
    // CHANGELOG.md 3.3.0 (PR #200). 3.2.1 and 3.2.2 only fixed things, so they get no line: the timeline lists releases with new features.
    '3.3.0': 'Agrega reuniones a partir de grabaciones, conserva todas las versiones de la transcripción, y NexQ inicia y termina las reuniones junto con tus llamadas.',
    // CHANGELOG.md 3.2.0: AI titles, auto-summary that runs, custom vocabulary, proxy support, the MCP server for other AI apps.
    // OpenCode as a CLI agent is in that entry too but is switched off in the 3.2.0 build (src/lib/cliAgents.ts:53), so it is left out.
    '3.2.0': 'Títulos y resúmenes que NexQ escribe por ti, vocabulario personalizado, compatibilidad con proxy, y otras aplicaciones de IA pueden leer tus reuniones.',
    '3.1.0': 'Elige líneas de la transcripción y pregunta solo sobre ellas.',
    '3.0.0': 'Espacios de trabajo, chat sobre tus reuniones, puntos a tratar, notas en vivo y memoria.',
    '2.45.0': 'Ayuda clara cuando Claude Code es demasiado antiguo, y una búsqueda de la CLI más segura.',
    '2.44.0': 'Tu plan de ChatGPT, a través de Codex.',
    '2.43.0': 'Apunta Whisper API a tu propio servidor de voz.',
    '2.42.0': 'Azure MAI Streaming se une a los motores de voz.',
    '2.41.0': 'Notas y herramientas para tus respuestas de Claude.',
    '2.40.0': 'Elige cuánto piensa cada proveedor de IA.',
    '2.39.0': 'Cambia desde la superposición el idioma de transcripción de cada lado.',
    '2.38.0': 'Cada lado en su propio idioma, detección automática y capturas de pantalla en Preguntar.',
    '2.37.0': 'Haz clic en el icono de la bandeja para recuperar NexQ.',
    '2.36.0': 'Cancelación de eco, y el modo oculto también deja la barra de tareas.',
    '2.35.0': 'El instalador propio de NexQ, y las novedades antes de actualizar.',
    '2.34.0': 'La Respuesta automática responde en cuanto Cartesia o Deepgram Flux detectan que quien hablaba ha terminado.',
    '2.33.0': 'La Respuesta automática está desactivada de forma predeterminada, y Cartesia no se factura mientras un lado está silenciado.',
    '2.32.0': 'La detección de preguntas y la Respuesta automática ahora son independientes.',
    '2.31.0': 'Cartesia ink-2 se une a los motores de voz. También se detectan preguntas en chino y japonés.',
    '2.30.0': 'Transcripción en vietnamita.',
    '2.29.0': 'Ayuda desde cualquier aplicación con un solo atajo.',
    '2.28.0': 'Un aviso cuando entra audio pero el motor no devuelve nada.',
    '2.27.0': 'Un archivo de registro rotativo, y Diagnóstico en Configuración, Acerca de.',
    '2.26.0': 'En Windows, NexQ detecta las llamadas de Zoom, Teams, Meet y Webex y ofrece iniciarse.',
    '2.25.0': 'Llega macOS, y NexQ puede ocultarse al compartir pantalla.',
    '2.24.0': 'Un ajuste de pensamiento para Claude, uso preciso y un selector del alcance de la transcripción.',
    '2.23.0': 'Los modelos de Claude se leen de la CLI, con el esfuerzo definido por modelo.',
    '2.22.0': 'Tu suscripción a Claude como proveedor, y actualizaciones silenciosas en segundo plano.',
  } as Record<string, string>,
};

// ─── download ───
// #download. File names (x64-setup.exe, .dmg, .AppImage), the commands and the OS names are facts and stay in the component.
// Markup in a string: <code> for a file name, <strong> for a button the visitor clicks.
const download = {
  title: 'Descargar NexQ',
  lede: 'Gratis y de código abierto. Elige tu sistema, ejecuta el instalador y empieza tu próxima llamada con NexQ abierto.',
  /** After the lede, when GitHub reports a count: "12k installer downloads so far." */
  installerDownloads: '{count} descargas del instalador hasta ahora.',
  yourSystem: 'Tu sistema',
  beta: 'Beta',
  windows: {
    // src: README.md "Quick start" (the x64-setup.exe installer, SmartScreen, not code-signed); docs/user-guide/getting-started.md L16-27 (per-user NSIS installer, no admin rights, More info then Run anyway)
    spec: 'Windows 10 y 11, x64',
    pick: 'En la página de la versión, elige el archivo que termina en <code>x64-setup.exe</code>. Es un instalador por usuario, así que no hacen falta derechos de administrador.',
    smartscreen: 'Windows puede mostrar una advertencia de SmartScreen, porque el instalador todavía no está firmado con un certificado de código. Elige <strong>Más información</strong> y luego <strong>Ejecutar de todas formas</strong>.',
    button: 'Descargar para Windows',
  },
  mac: {
    // src: README.md "Quick start" (Apple Silicon beta, the .dmg on the releases page, not notarized so Gatekeeper blocks it, xattr -cr, mic access); site FAQ "Which platforms are supported?"
    spec: 'macOS 12.3 o posterior en Apple Silicon. Los Mac con Intel todavía no son compatibles.',
    pick: 'En la página de la versión, elige el archivo que termina en <code>.dmg</code>.',
    gatekeeper: 'La beta no está notarizada, así que Gatekeeper bloquea el primer inicio. Después de arrastrar NexQ a Aplicaciones, quita una vez la marca de cuarentena:',
    microphone: 'Permite el acceso al micrófono cuando macOS te lo pida.',
    button: 'Descargar para Mac',
  },
  linux: {
    // src: README.md "Quick start" (Linux x86_64 beta: glibc 2.39 or newer, AppImage, .deb, .rpm, only the AppImage updates itself, PipeWire and a Secret Service); docs/user-guide/getting-started.md "Linux (beta)"
    spec: 'x86_64. Ubuntu 24.04+, Debian 13+, Fedora 40+ (glibc 2.39 o posterior).',
    pick: 'En la página de la versión, elige el <code>.AppImage</code>, el <code>.deb</code> (Debian, Ubuntu) o el <code>.rpm</code> (Fedora, openSUSE).',
    appimageRun: 'Para el AppImage, hazlo ejecutable e inícialo:',
    appimageUpdates: 'Solo el AppImage se actualiza solo. Un .deb o .rpm se actualiza cuando instalas el paquete más reciente.',
    needs: 'NexQ necesita PipeWire para el otro lado de la llamada y un llavero (GNOME Keyring o KWallet) para tus claves de API. Para leer el texto de la pantalla se necesita Tesseract. Todavía no está disponible en Linux: escuchar solo una app. «Ocultar al compartir pantalla» funciona con KDE Plasma 6.6 o posterior (Wayland).',
    button: 'Descargar para Linux',
  },
  // src: src/components/UpdateDialog.tsx L16-33 (the release wave doubles as the progress bar), scripts/nsis-release-info.mjs L60 (the installer draws releaseWave(version, 72))
  waveLine: 'Tu instalador muestra esta onda.',
  waveNote: 'Se va llenando mientras NexQ se instala, y el diálogo de actualización dibuja la misma.',
  otherBuilds: 'Otras compilaciones y sumas de verificación',
  buildFromSource: 'Compilar desde el código fuente',
};

const es: Dict = {
  meta,
  nav,
  common,
  footer,
  langPicker,
  banner,
  docs,
  faq,
  finalCta,
  hero,
  call,
  overlay,
  after,
  hotkeys,
  workspaces,
  madeFor,
  compare,
  demo,
  ai,
  providers,
  privacy,
  releases,
  download,
};
export default es;
