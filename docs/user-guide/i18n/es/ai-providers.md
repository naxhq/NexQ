---
sourceHash: 78f4ec1f264e
sidebarLabel: Proveedores de IA
description: Compara los proveedores de reconocimiento de voz y de modelos de lenguaje de NexQ, locales o en la nube, y elige los que mejor se adaptan a tu caso.
---

# Cómo elegir proveedores de IA {#choosing-ai-providers}

NexQ usa dos tipos de proveedores de IA: **reconocimiento de voz (STT)** para la transcripción y **modelos de lenguaje grandes (LLM)** para la ayuda de IA. Esta guía compara todos los proveedores disponibles y te ayuda a elegir los adecuados para tu caso.

## Comparación de proveedores de STT {#stt-provider-comparison}

![Panel de configuración de los proveedores de STT](../../website/public/screenshots/docs/settings-stt-providers.webp)

NexQ admite 13 proveedores de STT. Cada canal («Tú» y «Otros») puede usar un proveedor distinto.

| Proveedor | Tipo | Coste | Precisión | Velocidad | Ideal para |
|----------|------|------|----------|-------|----------|
| Web Speech API | Integrado, en línea (sin clave) | Gratis | Buena | En tiempo real | Configuración rápida, sesiones largas, inglés |
| Deepgram | Nube | Pago por uso | Excelente | En tiempo real | Uso en producción, alta precisión; Flux sabe cuándo termina de hablar alguien |
| Groq Whisper | Nube | Nivel gratuito | Muy buena | Muy rápida | Alta precisión sin coste |
| [Whisper API](#custom-whisper-endpoint-local-servers) | Nube o autoalojado | Precios de OpenAI / gratis si es autoalojado | Muy buena | Por lotes (~5 s) | OpenAI o tu propio servidor compatible |
| Cartesia | Nube | Pago por segundo | Muy buena | En tiempo real | Líneas que terminan cuando termina de hablar quien habla (inglés, francés, hindi, japonés, español) |
| Whisper.cpp (local) | Local | Gratis | Excelente | Lenta | Tiny puede seguir el ritmo en vivo en PC rápidos. Base y los modelos más grandes aparecen como «Solo archivos en la mayoría de los PC»: leen bien las grabaciones pero se pueden seguir eligiendo para uso en vivo. Parakeet es la opción local en vivo |
| ONNX Runtime | Local | Gratis | Buena | Media | Opción local equilibrada |
| Sherpa-ONNX | Local | Gratis | Buena | Media | Opción local ligera |
| ORT Streaming | Local | Gratis | Buena | Media | Inferencia local en streaming |
| Parakeet TDT | Local | Gratis | Muy buena | Media | Opción local de alta calidad. Orukeet, un ajuste fino multilingüe de Parakeet TDT 0.6B v3 (25 idiomas europeos), es un segundo modelo dentro de él, con licencia CC BY-SA 4.0 |
| GigaAM Streaming | Local | Gratis | Muy buena | Media | Texto en vivo en ruso e inglés mientras la gente habla, con un modelo de 250 MB por lado. Descárgalo en Configuración > Proveedores de STT > GigaAM Streaming |
| Nemotron streaming (dentro de ORT Streaming) | Local | Gratis | Muy buena | Media | Texto en vivo mientras la gente habla, con un modelo de 0,75 GB por lado; inglés o 28 idiomas. Límite conocido: en una CPU de portátil las primeras palabras en vivo pueden tardar entre 1,3 y 1,6 segundos; Parakeet es más rápido |
| Azure Speech | Nube | Pago por uso | Excelente | Por lotes (~5 s) | Transcripción REST de Azure Speech ya existente |
| Azure MAI Streaming | Nube | [Precios de Azure](https://azure.microsoft.com/en-us/pricing/details/speech/) | Aún sin valorar (versión preliminar) | Streaming en tiempo real | Transcripción en vivo multilingüe; actualizaciones provisionales y resultados finales de Azure |
| Windows Speech | Integrado, en línea (sin clave) | Gratis | Aceptable | En tiempo real | Alternativa sin clave para tu micrófono en Windows |

**Azure Speech** y **Azure MAI Streaming** son proveedores distintos. Azure Speech sigue siendo la opción basada en REST y por lotes; Azure MAI Streaming usa el modelo `mai-transcribe-2-streaming` de Microsoft para transcripciones incrementales en vivo. Consulta la [configuración de Azure MAI Streaming](#azure-mai-streaming-public-preview) más abajo.

### Cómo elegir un proveedor de STT {#choosing-an-stt-provider}

**Empieza con Web Speech API** si quieres una transcripción sin configurar nada. Funciona nada más abrirlo, no cuesta nada y gestiona bien las sesiones largas.

**Usa Deepgram o Groq** si necesitas más precisión. El modelo Nova-3 de Deepgram es la opción en tiempo real más precisa. Groq ofrece una precisión excelente con un nivel gratuito. Si dependes de la **Respuesta automática**, elige el modelo **Flux** de Deepgram (Configuración > Proveedores de STT > Deepgram > Modelo): Flux decide cuándo ha terminado de hablar alguien, así que NexQ responde una pregunta en cuanto se hace en lugar de esperar 1,5 segundos de silencio, y puede empezar ante un probable final. Elige **Flux** para inglés o **Flux Multilingual** para inglés, español, francés, alemán, hindi, ruso, portugués, japonés, italiano y neerlandés. Flux no distingue hablantes, así que las reuniones presenciales con Flux muestran un único hablante «Sala». NexQ envía silencio a Flux, que lo necesita para oír dónde termina un turno, así que el tiempo en silencio cuenta para tu uso de Deepgram; con Nova, NexQ omite los silencios largos. Silenciar un canal cierra su flujo de Flux, así que el tiempo silenciado no cuesta nada.

**Usa Cartesia** si quieres que cada línea de la transcripción termine donde quien habla realmente acaba una idea. El modelo ink-2 de Cartesia decide dónde termina cada turno a partir de lo que se dice, no solo de las pausas. Transcribe inglés, francés, hindi, japonés y español, y detecta cuál se habla. Cartesia factura cada segundo de audio que recibe mientras un canal no está silenciado, incluido el silencio: unos 3 créditos por segundo por cada canal que lo usa. Silenciar un canal cierra su flujo de Cartesia, así que el tiempo silenciado no cuesta nada. Para reducir el coste a la mitad, usa Cartesia para «Otros» y Web Speech para «Tú».

**Usa un proveedor local** si la privacidad es fundamental o necesitas funcionar sin conexión. Para transcripción en vivo, empieza con Parakeet TDT 0.6B v3: sigue el ritmo de una reunión en la mayoría de los PC. Para ruso en vivo, prueba **GigaAM Streaming**: escribe las palabras mientras la gente habla y gestiona solo ruso e inglés (no puede detectar el idioma, así que elige uno en ese lado). Whisper con el modelo large-v3 ofrece la mejor precisión local, pero requiere mucha CPU/RAM. Está marcado como **Solo archivos en la mayoría de los PC**, así que úsalo para grabaciones, o compruébalo con **Comprobar la velocidad en este PC** antes de depender de él en vivo. Los modelos más pequeños (tiny, base) son más rápidos pero menos precisos.

**Para la transcripción en ucraniano**, selecciona **ucraniano** en Configuración > Proveedores de STT > Idioma de transcripción. Para transcripción en vivo sin conexión, usa Parakeet TDT 0.6B v3 o un modelo Sherpa-ONNX/ORT sin conexión. Los modelos de Whisper.cpp distintos de Tiny están marcados como **Solo archivos en la mayoría de los PC**, así que sirven mejor para grabaciones que para llamadas en vivo. Entre las opciones en la nube están Deepgram Nova-3, Azure Speech, Azure MAI Streaming, Groq Whisper y la Whisper API de OpenAI. Inicia una reunión nueva después de cambiar el idioma. Un lado con su propio idioma (consulta [Un idioma distinto para cada lado](#a-different-language-for-each-side)) ignora este ajuste.

**Para la transcripción en vietnamita**, selecciona **vietnamita** en Configuración > Proveedores de STT > Idioma de transcripción. Deepgram Nova-3, Azure Speech, Azure MAI Streaming y los modelos Whisper multilingües admiten vietnamita; elige un modelo que admita el idioma para cada canal. Los modelos Parakeet incluidos no admiten vietnamita. Un cambio de idioma surte efecto cuando el proveedor de STT se vuelve a conectar, así que inicia una reunión nueva después de cambiarlo. Un lado con su propio idioma ignora este ajuste.

**Para detectar el idioma hablado**, elige **Detección automática** en Configuración > Proveedores de STT > Idioma de transcripción o en Audio y dispositivos > Idioma de transcripción. Elige un proveedor que pueda detectar el idioma para cada lado definido en Detección automática: Deepgram Nova-3 o Flux Multilingual, Azure MAI Streaming, Parakeet TDT 0.6B v3, Orukeet, Nemotron 3.5 ASR Streaming (un modelo de ORT Streaming), Groq Whisper, Whisper API o Cartesia. Los idiomas detectados dependen del modelo. Inicia una reunión nueva después de cambiar el idioma.

Estos no pueden detectar el idioma: Web Speech, Windows Speech, Azure Speech, GigaAM Streaming, Sherpa-ONNX, los zipformers de ORT Streaming y Nemotron Speech Streaming EN, y Parakeet CTC 110M. Si un lado definido en Detección automática usa uno, NexQ muestra una advertencia en los ajustes, y cuando empieza una reunión ese lado no se transcribe (un cambio a uno de ellos a mitad de reunión se rechaza, salvo Web Speech, que se detiene con un aviso). Elige un idioma o cambia el proveedor de ese lado.

**Para un habla que cambia de idioma a mitad de frase**, como el ucraniano con términos técnicos en inglés, usa **Deepgram Nova-3** con **Detección automática**. Esta combinación activa la [transcripción multilingüe de Nova-3](https://developers.deepgram.com/docs/nova-3-language-prompting), que Deepgram factura a una tarifa más alta que Nova-3 de un solo idioma (consulta los [precios de Deepgram](https://deepgram.com/pricing)).

**Qué motores cubren qué idiomas:** Parakeet TDT 0.6B v3 y Orukeet cubren 25 idiomas europeos (incluidos ucraniano y ruso, pero no chino, japonés, coreano, hindi, árabe ni turco). Deepgram Flux es solo para inglés; Flux Multilingual cubre inglés, español, francés, alemán, hindi, ruso, portugués, japonés, italiano y neerlandés. Azure MAI Streaming admite detección automática multilingüe y configuraciones regionales explícitas compatibles; consulta la [lista de idiomas de Microsoft](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming). Nemotron 3.5 ASR Streaming cubre 28 idiomas (inglés, español, francés, italiano, portugués, neerlandés, alemán, turco, ruso, árabe, hindi, japonés, coreano, vietnamita, ucraniano, polaco, sueco, checo, noruego bokmål, danés, búlgaro, finés, croata, eslovaco, chino, húngaro, rumano y estonio). GigaAM Streaming cubre solo ruso e inglés. Parakeet CTC 110M, los zipformers de ORT Streaming, Nemotron Speech Streaming EN, los zipformers de Sherpa-ONNX en inglés y los modelos `.en` y Distil de Whisper.cpp son solo para inglés. De los demás modelos de Sherpa-ONNX, el zipformer Chinese/Multilingual cubre solo chino (no inglés) y SenseVoice Small cubre chino, inglés, japonés y coreano. Para chino, usa Deepgram Nova-3, un modelo Whisper multilingüe, Azure Speech, Azure MAI Streaming o Sherpa-ONNX SenseVoice Small.

### Whisper con punto de conexión personalizado (servidores locales) {#custom-whisper-endpoint-local-servers}

El proveedor **Whisper API** puede enviar el audio a cualquier servidor que hable la API `/v1/audio/transcriptions` de OpenAI en lugar de a OpenAI, por ejemplo [faster-whisper-server / Speaches](https://github.com/speaches-ai/speaches) o un envoltorio de otro modelo de voz. Solo el audio va al servidor que elijas, así que un servidor en tu propio equipo lo mantiene fuera de internet.

1. Abre Configuración > Proveedores de STT y elige **Whisper API**.
2. En **Punto de conexión**, introduce la URL base del servidor, por ejemplo `http://127.0.0.1:8000/v1`. Si pegas una URL `.../audio/transcriptions`, se recorta por ti. Debe empezar por `http://` o `https://`.
3. En **Modelo**, introduce el nombre del modelo que espera el servidor, por ejemplo `Systran/faster-whisper-small`.
4. Deja el campo de la clave vacío si el servidor no necesita ninguna y luego haz clic en **Guardar y probar**.

Lo que conviene saber:

- **Tu clave de OpenAI se mantiene aparte.** Con un punto de conexión definido, el campo de la clave es «Clave de API de este servidor (opcional)» y se guarda por separado. La clave de OpenAI nunca se envía a un servidor personalizado. Vacía el campo Punto de conexión para volver a OpenAI y a tu clave de OpenAI guardada.
- **Vacío significa OpenAI.** Con Punto de conexión y Modelo vacíos, NexQ usa `https://api.openai.com/v1` y `whisper-1`, lo que necesita una clave de OpenAI. También puedes definir solo **Modelo** (por ejemplo `gpt-4o-transcribe`) para quedarte en OpenAI con otro modelo.
- **No es streaming en vivo.** Whisper API envía el audio en lotes de unos 5 segundos, así que el texto aparece unos segundos después de pronunciarse. Para texto palabra por palabra, usa Deepgram, Cartesia o un motor local de streaming.
- **Guardar y probar** envía medio segundo de silencio al punto de conexión de transcripción del servidor, de modo que un servidor que no puede transcribir falla la prueba en lugar de superarla.
- **`http://` hacia otra máquina** envía la clave sin cifrar. NexQ avisa cuando hay una clave definida. Usa `https://` o mantén el servidor en este equipo.

### Azure MAI Streaming (versión preliminar pública) {#azure-mai-streaming-public-preview}

**Azure MAI Streaming** es un proveedor distinto (`azure_mai_streaming`) que usa el modelo `mai-transcribe-2-streaming` de Microsoft. No es el proveedor **Azure Speech** (`azure_speech`) ya existente, que sigue enviando lotes cortos de audio a la API REST de Azure Speech. El proveedor nuevo usa el [SDK oficial de Azure Speech para JavaScript](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk), incluido con NexQ; no necesitas instalar Node.js, el SDK ni otro entorno de ejecución.

El modelo transmite texto **provisional** que se actualiza mientras alguien habla, seguido de resultados **finales** de Azure para los segmentos confirmados. De forma predeterminada usa detección automática multilingüe del idioma; en su lugar puedes definir una configuración regional explícita compatible para cada lado. **No** distingue hablantes. NexQ sigue manteniendo tu micrófono («Tú») y el audio del sistema («Otros») en canales separados, pero este proveedor no identificará a varios hablantes dentro de un canal. Este modelo está en versión preliminar pública; Microsoft indica actualmente que las funciones en versión preliminar no tienen SLA y no se recomiendan para cargas de trabajo de producción. Consulta la [descripción general](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming) de Microsoft para ver la disponibilidad actual y las limitaciones de la versión preliminar.

#### Configurar Azure MAI Streaming {#set-up-azure-mai-streaming}

1. Abre el [portal de Azure](https://portal.azure.com/) y ve a [Recursos de Azure AI Services](https://portal.azure.com/#browse/Microsoft.CognitiveServices%2Faccounts).
2. Crea un recurso de **Speech** en una de las regiones de servicio compatibles con el modelo: `swedencentral`, `centralus`, `eastus2` o `southeastasia`. Consulta la [información sobre regiones de servicio](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming#availability-and-regions) de Microsoft.
3. Abre la página **Claves y punto de conexión** del recurso. Copia una clave del recurso Speech y anota el identificador de su región. La clave y la región deben proceder del mismo recurso.
4. En NexQ, abre **Configuración > Proveedores de STT**, selecciona **Azure MAI Streaming**, introduce la clave y la región y luego haz clic en **Guardar y probar**.
5. En **Configuración > Audio y dispositivos**, elige **Azure MAI Streaming** para **Tú**, **Otros** o ambos. Define el idioma de cada lado en **Detección automática** o en una configuración regional compatible.

La [integración con el SDK de Azure Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-speech-sdk) es el camino que usa NexQ. La [API Realtime de Foundry](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe-2-streaming-realtime) de Microsoft, que es independiente, usa una integración WebSocket compatible con OpenAI y requiere un despliegue de modelo de Foundry. **No** necesitas crear un despliegue de Foundry ni configurar esa API Realtime para usar Azure MAI Streaming en NexQ.

#### Verificar la transcripción en vivo {#verify-live-transcription}

- En una reunión de prueba, habla en el micrófono elegido y reproduce voz por el dispositivo de audio del sistema elegido. Comprueba cada lado que hayas configurado.
- Confirma que las palabras provisionales se actualizan mientras hablas y que los resultados finales de Azure se asientan en la transcripción.
- Prueba **Detección automática** y luego una configuración regional compatible explícita si quieres comparar.
- Si varias personas comparten un canal, espera que sus palabras aparezcan sin etiquetas de hablante de Azure; la diarización no está admitida.

### Un idioma distinto para cada lado {#a-different-language-for-each-side}

Cuando tú y los demás habláis idiomas distintos, da a cada lado el suyo. Abre **Configuración > Audio y dispositivos** y usa el menú **Idioma** de cada tarjeta: **Tú**, **Otros** o **Sala** en una reunión presencial. El menú empieza en **Predeterminado** (indica el idioma de transcripción actual), que sigue el **Idioma de transcripción** compartido (Configuración > Proveedores de STT, y en la parte superior de Audio y dispositivos), así que no cambia nada hasta que elijas uno.

Por ejemplo, si tú hablas inglés y los demás hablan español, deja Tú en **Predeterminado** (inglés) y define Otros en **español**. El proveedor de cada lado escucha entonces en su propio idioma. Un lado también puede definirse en **Detección automática**, lo que necesita un proveedor que pueda detectar el idioma (consulta la lista de arriba); el otro lado conserva su propio idioma.

Cambiar el idioma de un lado durante una reunión reinicia brevemente la transcripción, igual que cambiar de proveedor, así que no necesitas iniciar una reunión nueva. Las sugerencias de idioma de cada tarjeta (por ejemplo, Flux no transcribe ucraniano) siguen el idioma propio de ese lado.

## Comparación de proveedores de LLM {#llm-provider-comparison}

![Panel de configuración de los proveedores de LLM](../../website/public/screenshots/docs/settings-llm-providers.webp)

NexQ admite 12 proveedores de LLM. El LLM impulsa todas las funciones de IA: Ayudar, Qué decir, Acortar, Seguimiento, Recapitulación, Preguntar, Resumen de la reunión y Tareas.

| Proveedor | Tipo | Coste | Velocidad | Ideal para |
|----------|------|------|-------|----------|
| Ollama | Local | Gratis | Varía según el modelo | Privacidad, gratis, sin conexión |
| OpenAI | Nube | Pago por uso | Rápida | La mejor calidad en general |
| Anthropic | Nube | Pago por uso | Rápida | Respuestas matizadas y detalladas |
| Groq | Nube | Nivel gratuito | Muy rápida | Velocidad, nivel gratuito |
| Google Gemini | Nube | Nivel gratuito | Rápida | Contexto largo, multimodal |
| LM Studio | Local | Gratis | Varía según el modelo | Local con gestión de modelos con interfaz gráfica |
| OpenRouter | Nube | Pago por uso | Varía | Acceso a cientos de modelos |
| Claude (suscripción, Beta) | CLI local | Incluido en tu plan de Claude | Rápida | Usar tu propio inicio de sesión de Claude Pro/Max, sin clave de API |
| Antigravity (suscripción, Beta) | CLI local | Incluido en tu plan de Google AI | Rápida | Modelos Gemini (y otros) con tu inicio de sesión de Google, sin clave de API |
| Codex (suscripción, Beta) | CLI local | Incluido en tu plan de ChatGPT | Rápida | Modelos de OpenAI con tu inicio de sesión de ChatGPT, sin clave de API |
| OpenCode (Beta, solo Windows) | CLI local | Tu propia cuenta o clave de proveedor | Varía según el modelo | Usar las cuentas y claves que ya diste a OpenCode |
| Personalizado | Configurable | Varía | Varía | Puntos de conexión autoalojados o personalizados |

### Cómo elegir un proveedor de LLM {#choosing-an-llm-provider}

**Empieza con Ollama** si quieres una ayuda de IA gratuita y privada. Instala Ollama, descarga un modelo y NexQ se conecta automáticamente.

**Usa OpenAI (GPT-4o)** si quieres las sugerencias de mejor calidad. GPT-4o ofrece las respuestas más precisas y más conscientes del contexto.

**Usa Groq** si quieres las respuestas más rápidas sin coste. El nivel gratuito de Groq con modelos Llama ofrece inferencia rápida con buena calidad.

**Usa Claude (suscripción, Beta)** si ya pagas Claude Pro o Max y quieres usarlo sin clave de API. Consulta la [guía de la suscripción a Claude](claude-subscription.md).

**Usa Antigravity o Codex (suscripción, Beta)** del mismo modo si pagas Google AI o ChatGPT. Instala la CLI (Antigravity desde antigravity.google, Codex con `npm i -g @openai/codex`), inicia sesión una vez con el botón de inicio de sesión en Configuración > Proveedores de LLM y luego elige ahí los modelos Rápido y Profundo. NexQ obtiene la lista actual de modelos de cada CLI cada vez que se inicia. Las carpetas de notas y los servidores MCP de Fuentes personales funcionan con los tres. Antigravity y Codex leen tus notas solo a través de la herramienta de notas de solo lectura propia de NexQ, y no pueden ejecutar comandos, escribir archivos ni buscar en la web. Los archivos adjuntos de imagen necesitan Claude u OpenCode.

En macOS, NexQ busca Codex primero en tu PATH y luego en `~/.local/bin`, `/opt/homebrew/bin` y `/usr/local/bin`, de modo que también encuentra una instalación estándar cuando abres NexQ desde el Finder o el Dock. Una instalación con npm se inicia a través del programa nativo de Codex incluido en su paquete, así que Node tampoco tiene que estar en el PATH.

**Usa OpenCode (Beta, solo Windows)** si ya usas [OpenCode](https://opencode.ai) con tus propias cuentas de proveedor o claves de API.

- **Instala e inicia sesión.** NexQ está probado con OpenCode 1.19.x y te avisa si hay instalada otra versión, así que instala esa: `npm i -g opencode-ai@1.19`. Luego ejecuta `opencode auth login` en una terminal y elige un proveedor. También sirve una clave de proveedor ya definida en este PC, como `GEMINI_API_KEY`, y entonces ese proveedor te factura por uso (NexQ lo indica junto a sus modelos). Tus credenciales se quedan con OpenCode: NexQ solo mira con qué proveedores has iniciado sesión, nunca las claves. Después abre Configuración > Proveedores de LLM, elige OpenCode y haz clic en Comprobar conexión. Si dice «Requiere OpenCode 1.19.x» o «Elige un modelo», consulta [Solución de problemas](troubleshooting.md#opencode-says-pick-a-model).
- **Elige tú los modelos.** NexQ enumera los modelos de los proveedores a los que estás conectado, agrupados por proveedor, cada vez que se inicia. No se elige nada por ti: elige un modelo Rápido y uno Profundo. OpenCode ejecuta cada modelo con su propio nivel de esfuerzo, así que no hay ajuste de esfuerzo.
- **Sin modelos gratuitos en la nube.** OpenCode también ofrece algunos modelos gratuitos sin iniciar sesión. NexQ no los ofrece: [la propia página de OpenCode sobre sus modelos](https://opencode.ai/docs/console/models) pone sus modelos gratuitos ahí para el propio OpenCode, y dice que algunos conservan lo que envías para mejorar el modelo, algo que no conviene para transcripciones de reuniones. Los modelos servidos por el propio OpenCode (OpenCode Zen) también se dejan fuera, porque su nivel gratuito no se distingue del de pago. No aparecen en NexQ aunque OpenCode los enumere.
- **Tu configuración de OpenCode se queda fuera.** NexQ ejecuta OpenCode con sus propios ajustes vacíos, así que tu configuración de OpenCode, tus plugins, servidores MCP, skills y sesiones anteriores no se cargan y no se modifican. OpenCode no guarda nada de tu reunión: sus sesiones viven solo en memoria, así que no se escribe ningún historial de ellas en ninguna parte. NexQ desactiva todas las herramientas de OpenCode salvo su propia herramienta de notas de solo lectura y los servidores MCP que permitiste en Fuentes personales, de modo que OpenCode no puede ejecutar comandos, escribir archivos ni abrir páginas web para NexQ. NexQ da por supuesta una ventana de 128k para sus modelos.
- **Lo que todavía no puede hacer.** No puede preguntar antes de ejecutar una herramienta, así que las herramientas que cambian cosas están desactivadas, como con Codex y Antigravity. Los archivos adjuntos de imagen funcionan solo cuando tu modelo Rápido lee imágenes (un modelo solo de texto está marcado en la lista). Funciona solo en Windows.

**Usa Anthropic (Claude)** si prefieres respuestas matizadas y bien razonadas, sobre todo para temas complejos o delicados.

### Cómo elegir un modelo para el chat, las notas y el briefing {#choosing-a-model-for-chat-notes-and-the-brief}

Las respuestas en vivo usan el proveedor que definiste arriba. Tres funciones más nuevas pueden usar otro distinto, así que un modelo lento y cuidadoso para las preguntas no tiene que responder en vivo:

- El **[chat del espacio de trabajo](workspace-chat.md)** tiene un selector de **Modelo** en cada chat. Un chat nuevo empieza con tu proveedor y modelo activos (con tu modelo **Profundo** si el proveedor es una suscripción). La lista tiene todos los proveedores que hayas configurado, incluido un servidor personalizado una vez que su URL base está guardada en **Configuración > Proveedores de LLM > Personalizado**, sea cual sea el proveedor activo. Si el servidor no enumera sus modelos, se ofrece el último que usaste con él.
- Las **[notas en vivo y el briefing](live-notes-and-brief.md)** tienen su propio **Modelo** en **Configuración > Notas en vivo y briefing**. El valor predeterminado, **Automático**, indica qué modelo usará y se recalcula antes de cada ejecución, así que cambiar de proveedor se aplica a la siguiente ejecución. Con una suscripción es el nivel rápido de la CLI. Con OpenAI, Anthropic, Gemini o Groq es un modelo pequeño de la lista de tu propio proveedor una vez que se conoce esa lista (se obtiene en segundo plano), y si no, tu modelo activo. Con OpenRouter se elige por el precio indicado. Con Ollama, LM Studio o un servidor personalizado es tu modelo activo, así que elige tú uno más pequeño para gastar menos.
- Las **[sugerencias de memoria](talking-points.md#memory)** también tienen su propio modelo, **Automático** de forma predeterminada, mientras que el resumen escrito después de cada reunión (**Escribir un resumen después de cada reunión** en **Configuración > General**) usa el mismo modelo que la pestaña Resumen y le envía la transcripción de esa reunión.

Ninguno cambia a otro proveedor si falla el tuyo. Dicen qué falló y te dejan elegir. Una respuesta en vivo siempre va primero: en un servidor local (Ollama, LM Studio o un servidor personalizado local) puede detener una respuesta del chat o retrasar notas que usan el mismo servidor.

Solo los proveedores de suscripción y OpenCode (Claude, Codex, Antigravity, OpenCode) pueden leer carpetas y usar herramientas en un chat. Claude pregunta antes de una herramienta que podría cambiar algo (versión 2.1.328 o posterior); Codex, Antigravity y OpenCode todavía no pueden preguntar, así que esas herramientas están desactivadas para ellos. Los modelos de API y los locales responden a partir de los pasajes que NexQ encuentra y no pueden usar herramientas.

## Local frente a nube: ventajas e inconvenientes {#local-vs-cloud-tradeoffs}

| Factor | Local (Ollama, Whisper, LM Studio) | Nube (OpenAI, Deepgram, Groq) |
|--------|--------------------------------------|--------------------------------|
| **Privacidad** | Los datos nunca salen de tu equipo | Los datos se envían a los servidores del proveedor |
| **Coste** | Gratis | Nivel gratuito o pago por uso |
| **Configuración** | Descargar e instalar modelos | Introducir una clave de API |
| **Precisión** | De buena a excelente (según el modelo) | Excelente |
| **Velocidad** | Depende del hardware | Rápida de forma constante |
| **Sin conexión** | Funciona sin internet | Requiere internet |
| **Uso de recursos** | Mucha CPU/RAM durante la inferencia | Recursos locales mínimos |

**Recomendación**: Usa proveedores en la nube para obtener la mejor experiencia. Cambia a local si la privacidad es un requisito estricto o necesitas funcionar sin conexión.

## Configurar Ollama (LLM local) {#setting-up-ollama-local-llm}

Ollama es la forma más fácil de ejecutar un LLM local. NexQ lo detecta automáticamente al iniciarse.

1. Descarga e instala Ollama desde [ollama.ai](https://ollama.ai)
2. Abre una terminal y descarga un modelo:
   ```
   ollama pull llama3.2
   ```
3. Verifica que el modelo está disponible:
   ```
   ollama list
   ```
4. Inicia NexQ. Detecta Ollama automáticamente en `http://localhost:11434`
5. Abre Configuración > LLM para verificar la conexión y elegir tu modelo

La primera respuesta puede tardar más mientras Ollama carga el modelo o piensa. El chat puede seguir en marcha mientras el servidor envía datos. Si Ollama detiene una respuesta antes de que llegue ningún texto, NexQ lo pide una vez más. Si se detiene después de que haya aparecido texto, NexQ muestra un error. Los errores de conexión y de lectura se quedan visibles.

### La comprobación de la IA cuando empieza una reunión {#the-ai-check-when-a-meeting-starts}

Unos segundos después de que empieza una reunión, NexQ envía a la IA elegida una breve solicitud de prueba («Reply with OK.») en segundo plano. Nunca retrasa la grabación ni la transcripción, y no envía transcripción, material del espacio de trabajo ni notas. Con un modelo local en Ollama o LM Studio, la solicitud también carga el modelo en memoria, de modo que la primera respuesta real llega más rápido. Con un proveedor de CLI de suscripción, NexQ comprueba la conexión en su lugar. No se muestra nada cuando la IA responde.

Si la IA no responde, un mensaje dice por qué, por ejemplo que Ollama no se está ejecutando, con un botón para abrir los ajustes de IA. Un modelo que todavía se está cargando muestra en su lugar una nota más suave de «tarda en cargarse». El mensaje desaparece solo cuando la IA responde, y puedes cerrarlo en cualquier momento. Si todavía no se ha elegido ninguna IA ni ningún modelo, se omite la comprobación.

### Modelos de Ollama recomendados {#recommended-ollama-models}

| Modelo | Tamaño | Calidad | Velocidad | Caso de uso |
|-------|------|---------|-------|----------|
| llama3.2 (3B) | ~2 GB | Buena | Rápida | Respuestas rápidas, hardware más modesto |
| llama3.1 (8B) | ~4,7 GB | Muy buena | Media | El mejor equilibrio entre calidad y velocidad |
| mistral (7B) | ~4 GB | Muy buena | Media | Buen rendimiento general |
| gemma2 (9B) | ~5,4 GB | Muy buena | Media | Bueno para resumir |

## Configurar Whisper local (STT local) {#setting-up-local-whisper-local-stt}

Whisper local ofrece transcripción de alta precisión sin enviar audio a la nube.

1. Abre Configuración > Reconocimiento de voz
2. Selecciona un motor local para reuniones en vivo: **GigaAM Streaming**, **Sherpa-ONNX**, **ORT Streaming** o **Parakeet TDT**. También se puede elegir **whisper.cpp**, pero solo su modelo tiny puede seguir el ritmo en un PC rápido. Base y los más grandes están marcados como **Solo archivos en la mayoría de los PC**. Se pueden seguir eligiendo, y **Comprobar la velocidad en este PC** te dice si el tuyo aguanta
3. Haz clic en **Descargar modelo** y elige un tamaño de modelo:

| Modelo | Tamaño | Precisión | Velocidad | RAM necesaria |
|-------|------|----------|-------|-------------|
| tiny | ~75 MB | Aceptable | Muy rápida | ~1 GB |
| base | ~150 MB | Buena | Rápida | ~1 GB |
| small | ~500 MB | Buena | Media | ~2 GB |
| medium | ~1,5 GB | Muy buena | Lenta | ~4 GB |
| large-v3 | ~3 GB | Excelente | Muy lenta | ~8 GB |

4. Espera a que termine la descarga
5. Selecciona el modelo en la lista desplegable de proveedores de STT
6. Prueba con los medidores de nivel de audio para verificar la transcripción

**Consejo**: Empieza con el modelo `small` para un buen equilibrio entre precisión y velocidad. Pasa a `large-v3` si la precisión es crítica y tu hardware lo soporta.

### GigaAM Streaming (ruso e inglés) {#gigaam-streaming-russian-and-english}

GigaAM Streaming es un motor local que escribe palabras en ruso e inglés mientras la gente habla. Su audio nunca sale de tu PC.

1. Abre Configuración > Proveedores de STT y selecciona **GigaAM Streaming**.
2. Descarga el modelo (unos 250 MB, una sola vez). NexQ lo comprueba con una suma de verificación fija y lo guarda en su propia carpeta de modelos; el motor solo funciona cuando están sus cinco archivos.
3. En Audio y dispositivos, elige **GigaAM Streaming** para un lado y define el idioma de ese lado en ruso o inglés. La Detección automática no está disponible para él, y NexQ te avisa de cualquier otro idioma.
4. Cada lado que usa GigaAM tiene su propio **Intervalo de procesamiento**: 160 ms (el predeterminado), 320 ms o 640 ms. Define cuánto audio lee el motor en cada paso, así que un intervalo más largo actualiza el texto con menos frecuencia. El retraso real también depende de lo rápido que sea tu PC. Cambiarlo durante una reunión reinicia la captura de audio.

El modelo es GigaAM v4 de Salute Devices con licencia MIT, en una exportación ONNX INT8 de terceros (consulta los [avisos de terceros](../../THIRD_PARTY_NOTICES.md)). La fila del modelo en la lista de modelos muestra su licencia y las cifras de precisión que publicaron sus autores.

### Cómo se comportaron los modelos locales con audio real {#how-the-local-models-did-on-real-audio}

Estas cifras las midió NexQ el 4 de diciembre de 2026 con la propia canalización en vivo de NexQ (detección de voz, segmentos de 15 segundos, el mismo decodificador), en un PC de escritorio rápido (AMD Ryzen 9 9950X3D2, 16 núcleos), solo con CPU, con los modelos que descarga NexQ. Un portátil es más lento, así que toma las cifras de velocidad como el mejor caso. No son las cifras de precisión que publicaron los autores de los modelos (están en la lista de modelos). El WER es la proporción de palabras de referencia que son erróneas o faltan: cuanto menor, mejor.

**Inglés de estilo reunión** del [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/) (CC BY 4.0), mezcla de auriculares, con las propias transcripciones manuales del corpus como referencia. Se puntúan los cuatro hablantes, incluido el habla superpuesta, así que estos WER son más altos que los de un habla leída limpia.

| Modelo | ES2008a (17 min) WER | IS1009a (14 min) WER | Velocidad, 4 hilos (tiempo de decodificación / tiempo de audio) | Memoria máxima |
| --- | --- | --- | --- | --- |
| Parakeet TDT 0.6B v3 | 21,7 % | 31,7 % | 0,14 a 0,18 | 1,2 GB |
| Orukeet | 19,3 % | 22,6 % | 0,09 a 0,12 | 1,2 GB |
| GigaAM Streaming (160, 320 o 640 ms) | 15,7 %, 15,0 %, 16,0 % | no medido | 0,03 a 0,11 | 0,4 GB |

En el conjunto de micrófonos de campo lejano de ES2008a, Parakeet v3 y Orukeet quedan igualados (34,4 %). Con dos hilos (dos lados a la vez), ES2008a funciona a 0,18 (Parakeet v3) y 0,14 (Orukeet), todavía mucho más rápido que el tiempo real. GigaAM se midió solo en ES2008a.

**Ruso** de [FLEURS](https://huggingface.co/datasets/google/fleurs) ruso, partición de prueba (CC BY 4.0): 194 frases, unas 3900 palabras, habla leída.

| Modelo | WER | Velocidad (tiempo de decodificación / tiempo de audio) | Primer texto tras empezar el habla | Memoria máxima |
| --- | --- | --- | --- | --- |
| GigaAM Streaming, 160 ms | 5,5 % | 0,10 | 0,65 s (mediana) | 0,54 GB |
| GigaAM Streaming, 320 ms | 5,0 % | 0,07 | 0,76 s | 0,54 GB |
| GigaAM Streaming, 640 ms | 4,7 % | 0,06 | 0,95 s | 0,54 GB |
| Parakeet TDT 0.6B v3 | 11,5 % | 0,13 | | 1,2 GB |
| Orukeet | 12,0 % | 0,11 | | 1,2 GB |

Los tiempos del primer texto proceden de una ejecución de 20 frases reproducidas a velocidad real (es decir, una reunión en vivo): primeras palabras tras empezar el habla, con la línea terminada unos 0,3 a 0,5 s después de que acaba la frase. En esa ejecución GigaAM usó de media unos 0,7 (160 ms), 0,4 (320 ms) y 0,2 (640 ms) de un núcleo de CPU. Esa ejecución es pequeña, así que su WER es solo una comprobación aproximada. Los números escritos con cifras cuentan como errores cuando la referencia los escribe con letras (alrededor del 2 % de las palabras).

Qué significa esto en la práctica:

- **Orukeet frente a Parakeet v3**: con audio de reuniones Orukeet pierde menos palabras, produce menos líneas casi vacías y es un 30 % más rápido aproximadamente. En ruso están cerca.
- **Texto perdido**: NexQ corta un tramo largo de habla en trozos de 15 segundos como máximo. En los 15 cortes de este tipo de las dos reuniones, ninguno perdió texto con ninguno de los dos modelos. Los archivos INT8 de ambos modelos pueden escribir de vez en cuando casi nada durante unos segundos de habla clara, sea cual sea el corte. Ahora NexQ vuelve a decodificar un trozo así con un encuadre ligeramente distinto, lo que redujo el WER de Parakeet v3 en 1,2 y 0,9 puntos en las dos reuniones (medido de nuevo con el código de la 3.4.0) y dejó Orukeet sin cambios. Solo se vuelve a decodificar el trozo que se convierte en una línea final; la línea provisional que se muestra mientras alguien sigue hablando nunca se reintenta. No rescata todos los casos, así que todavía es posible que falte una frase.
- **GigaAM** es el modelo más preciso de aquí para el ruso, y además lo hizo mejor que los modelos Parakeet en la única reunión en inglés probada. Funciona solo para ruso e inglés.

## Configurar proveedores en la nube (claves de API) {#setting-up-cloud-providers-api-keys}

Todos los proveedores en la nube requieren una clave de API. Aquí tienes dónde conseguirlas:

| Proveedor | Obtener la clave de API | Panel |
|----------|-------------|-----------|
| Deepgram | [deepgram.com](https://deepgram.com) | Console > API Keys |
| Groq | [groq.com](https://groq.com) | Console > API Keys |
| Cartesia | [play.cartesia.ai](https://play.cartesia.ai/keys) | API Keys |
| OpenAI | [platform.openai.com](https://platform.openai.com) | API Keys |
| Anthropic | [console.anthropic.com](https://console.anthropic.com) | API Keys |
| Google Gemini | [aistudio.google.com](https://aistudio.google.com) | Get API Key |
| OpenRouter | [openrouter.ai](https://openrouter.ai) | Keys |
| Azure Speech | [portal.azure.com](https://portal.azure.com) | Cognitive Services > Speech |
| Azure MAI Streaming | [Portal de Azure](https://portal.azure.com/) | Recurso Speech > Claves y punto de conexión; consulta los [pasos de configuración](#set-up-azure-mai-streaming) |

### Introducir las claves de API en NexQ {#entering-api-keys-in-nexq}

1. Abre Configuración (`Ctrl+,`)
2. Ve a la sección del proveedor (STT o LLM)
3. Selecciona el proveedor en la lista desplegable
4. Pega tu clave de API en el campo Clave de API
5. Haz clic en **Probar conexión** para verificarla
6. La clave se guarda de forma segura en el **Administrador de credenciales de Windows**, no en archivos de configuración ni en texto plano

### Seguridad de las claves de API {#api-key-security}

- Las claves se guardan en el Administrador de credenciales de Windows, asociadas a tu cuenta de usuario de Windows
- Las claves se conservan entre actualizaciones de la aplicación
- Para quitar una clave: Configuración > Proveedor > Quitar clave de API
- También puedes gestionar las claves en Configuración de Windows > Administrador de credenciales
- Desinstalar NexQ en Windows conserva tus claves, a menos que marques **Also delete my meetings, recordings, settings and API keys** (eliminar también mis reuniones, grabaciones, ajustes y claves de API) en el desinstalador

## Cualquier API compatible con OpenAI (ejemplo con DeepSeek) {#any-openai-compatible-api-deepseek-example}

El proveedor Personalizado se comunica con cualquier servicio que siga la API de OpenAI, no solo con servidores locales. DeepSeek es un ejemplo:

1. Abre Configuración > Proveedores de LLM y elige **Personalizado**.
2. Define **URL base** como `https://api.deepseek.com`. NexQ añade `/chat/completions` y `/models` por sí mismo, así que no los incluyas.
3. Define **Tipo de autenticación** como **Token Bearer** y pega tu clave de API en el campo **Token**. Las API en la nube rechazan las solicitudes sin él (un 401 o un 403 de **Probar conexión** suele significar que esto está mal).
4. Haz clic en **Probar conexión**, luego en **Cargar modelos** y elige un modelo de la lista.
5. Haz clic en **Usar Personalizado para las respuestas de IA**.

Los mismos pasos sirven para otros servicios compatibles con OpenAI: usa la URL base de la documentación del servicio. Si prefieres usar una sola clave para muchos modelos, elige el proveedor **OpenRouter** en lugar de Personalizado.

## Consejos {#tips}

- **Combina proveedores.** Puedes usar proveedores de STT distintos para los canales «Tú» y «Otros», y un proveedor de LLM distinto para la ayuda de IA. Por ejemplo: Web Speech API para el micrófono, Deepgram para el audio del sistema y Ollama como LLM.
- **Empieza con las opciones gratuitas.** Web Speech API (STT) + Ollama (LLM) te da una configuración totalmente funcional sin coste.
- **Prueba la conexión antes de las reuniones.** Haz clic siempre en Probar conexión después de configurar un proveedor nuevo para detectar pronto los problemas de configuración.
- **Vigila el uso de los proveedores de pago.** Los proveedores en la nube cobran por uso. Revisa tu panel con regularidad para evitar costes inesperados.
- **Groq ofrece niveles gratuitos tanto para STT como para LLM.** Es la mejor opción si quieres la precisión de la nube sin pagar.

## Siguientes pasos {#next-steps}

- [Guía de configuración del audio](audio-setup.md): configura los dispositivos de audio para una captura óptima
- [Usar Context Intelligence (RAG)](rag-context.md): mejora las respuestas de IA con tus documentos
- [Guía de configuración](configuration.md): opciones detalladas de configuración de proveedores
- [Primeros pasos](getting-started.md): guía rápida de configuración
