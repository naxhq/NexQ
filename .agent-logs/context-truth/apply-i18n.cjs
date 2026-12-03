const fs = require("fs");
const T = {
  en: {
    groupSentHelp: "Goes to the AI with every question: the instructions, saved memory, pinned items, notes and files small enough to send whole, the conversation so far and, when the workspace does not all fit, recaps of the 10 newest meetings. When everything fits the token budget, all of it is sent whole, transcripts included. All of this counts toward the token budget.",
    groupSearchedHelp: "When the workspace does not all fit, meeting transcripts, folders and larger notes and files are searched for each question, and only what matches is sent. The dotted boxes show what there is to find; they use none of the token budget until something is found. A tool is used only when the AI needs it.",
    layerMeetings: "Meetings of this workspace. When everything fits, whole transcripts are sent; otherwise the recaps of the 10 newest go with every question and the transcripts are searched, so only matching passages are sent.",
    layerFolders: "Folders on your PC, indexed so they can be searched. When everything fits they are sent whole; otherwise they are searched for each question and only the passages that match are sent.",
    recapsOne: "{{count}} recap sent", recapsOther: "{{count}} recaps sent",
    summaryEstimate: "About {{used}} of {{budget}} tokens (estimate)", estimateLabel: "Estimate",
    estimateHelp: "An estimate from what the workspace holds, until you ask your first question. It leaves out the size of meeting transcripts and recaps and the question itself, so the real count can be higher.",
    numbersEstimate: "About {{used}} of {{budget}} (estimate)",
    full: "The whole workspace fits, so all of it is sent.",
    ladder: "Small items go in whole, with recaps of the 10 newest meetings; the rest is searched for your question.",
    noticePins: "Pinned items may use a quarter of the budget. Some would be shortened or left out.",
    noticeMemory: "Saved memory is limited to {{tokens}} tokens. Some of it would be left out.",
    noticeInstructions: "The workspace instructions are long; the end would be cut after {{tokens}} tokens.",
  },
  de: {
    groupSentHelp: "Geht bei jeder Frage an die KI: die Anweisungen, das gespeicherte Gedächtnis, angeheftete Einträge, Notizen und Dateien, die klein genug sind, um ganz gesendet zu werden, das bisherige Gespräch und, wenn nicht der ganze Arbeitsbereich hineinpasst, Rückblicke der 10 neuesten Meetings. Passt alles ins Token-Budget, wird alles ganz gesendet, auch die Transkripte. All das zählt zum Token-Budget.",
    groupSearchedHelp: "Passt nicht der ganze Arbeitsbereich hinein, werden Transkripte von Meetings, Ordner sowie größere Notizen und Dateien bei jeder Frage durchsucht, und nur das Passende wird gesendet. Die gepunkteten Kästchen zeigen, was gefunden werden kann; sie verbrauchen kein Token-Budget, bis etwas gefunden wird. Ein Werkzeug wird nur genutzt, wenn die KI es braucht.",
    layerMeetings: "Meetings dieses Arbeitsbereichs. Passt alles hinein, werden ganze Transkripte gesendet; sonst gehen die Rückblicke der 10 neuesten Meetings bei jeder Frage mit, und die Transkripte werden durchsucht, sodass nur passende Stellen gesendet werden.",
    layerFolders: "Ordner auf Ihrem PC, indexiert, damit sie durchsucht werden können. Passt alles hinein, werden sie ganz gesendet; sonst werden sie bei jeder Frage durchsucht, und nur passende Stellen gehen mit.",
    recapsOne: "{{count}} Rückblick gesendet", recapsOther: "{{count}} Rückblicke gesendet",
    summaryEstimate: "Etwa {{used}} von {{budget}} Tokens (Schätzung)", estimateLabel: "Schätzung",
    estimateHelp: "Eine Schätzung aus dem Inhalt des Arbeitsbereichs, bis Sie die erste Frage stellen. Die Größe der Meeting-Transkripte und Rückblicke und die Frage selbst fehlen darin, die tatsächliche Zahl kann also höher sein.",
    numbersEstimate: "Etwa {{used}} von {{budget}} (Schätzung)",
    full: "Der ganze Arbeitsbereich passt hinein, daher wird alles gesendet.",
    ladder: "Kleine Einträge kommen ganz hinein, dazu Rückblicke der 10 neuesten Meetings; der Rest wird nach Ihrer Frage durchsucht.",
    noticePins: "Angeheftete Einträge dürfen ein Viertel des Budgets nutzen. Manche würden gekürzt oder weggelassen.",
    noticeMemory: "Das gespeicherte Gedächtnis ist auf {{tokens}} Tokens begrenzt. Ein Teil würde weggelassen.",
    noticeInstructions: "Die Anweisungen des Arbeitsbereichs sind lang; nach {{tokens}} Tokens würde das Ende abgeschnitten.",
  },
  es: {
    groupSentHelp: "Va a la IA con cada pregunta: las instrucciones, la memoria guardada, los elementos anclados, las notas y archivos lo bastante pequeños para enviarse completos, la conversación hasta ahora y, cuando el espacio de trabajo no cabe entero, recapitulaciones de las 10 reuniones más recientes. Si todo cabe en el presupuesto de tokens, se envía todo completo, con las transcripciones incluidas. Todo esto cuenta para el presupuesto de tokens.",
    groupSearchedHelp: "Cuando el espacio de trabajo no cabe entero, las transcripciones de las reuniones, las carpetas y las notas y archivos más grandes se buscan en cada pregunta, y solo se envía lo que coincide. Los recuadros punteados muestran lo que hay para encontrar; no gastan presupuesto de tokens hasta que se encuentra algo. Una herramienta se usa solo cuando la IA la necesita.",
    layerMeetings: "Reuniones de este espacio de trabajo. Si todo cabe, se envían las transcripciones completas; si no, las recapitulaciones de las 10 más recientes van con cada pregunta y las transcripciones se buscan, de modo que solo se envían los pasajes que coinciden.",
    layerFolders: "Carpetas de tu PC, indexadas para poder buscar en ellas. Si todo cabe, se envían completas; si no, se buscan en cada pregunta y solo se envían los pasajes que coinciden.",
    recapsOne: "{{count}} recapitulación enviada", recapsOther: "{{count}} recapitulaciones enviadas",
    summaryEstimate: "Unos {{used}} de {{budget}} tokens (estimación)", estimateLabel: "Estimación",
    estimateHelp: "Una estimación de lo que contiene el espacio de trabajo, hasta que hagas tu primera pregunta. No incluye el tamaño de las transcripciones ni de las recapitulaciones, ni la pregunta misma, así que la cifra real puede ser mayor.",
    numbersEstimate: "Unos {{used}} de {{budget}} (estimación)",
    full: "Todo el espacio de trabajo cabe, así que se envía completo.",
    ladder: "Los elementos pequeños entran completos, junto con las recapitulaciones de las 10 reuniones más recientes; en el resto se busca lo relacionado con tu pregunta.",
    noticePins: "Los elementos anclados pueden usar un cuarto del presupuesto. Algunos se acortarían o se dejarían fuera.",
    noticeMemory: "La memoria guardada está limitada a {{tokens}} tokens. Parte de ella se dejaría fuera.",
    noticeInstructions: "Las instrucciones del espacio de trabajo son largas; el final se cortaría después de {{tokens}} tokens.",
  },
  fr: {
    groupSentHelp: "Part vers l'IA avec chaque question : les instructions, la mémoire enregistrée, les éléments épinglés, les notes et fichiers assez petits pour être envoyés en entier, la conversation jusqu'ici et, quand l'espace de travail ne tient pas en entier, les récapitulatifs des 10 réunions les plus récentes. Si tout tient dans le budget de jetons, tout est envoyé en entier, transcriptions comprises. Tout cela compte dans le budget de jetons.",
    groupSearchedHelp: "Quand l'espace de travail ne tient pas en entier, les transcriptions des réunions, les dossiers et les notes et fichiers plus volumineux sont recherchés à chaque question, et seul ce qui correspond est envoyé. Les cases en pointillés montrent ce qui peut être trouvé ; elles ne consomment pas de budget de jetons tant que rien n'est trouvé. Un outil n'est utilisé que lorsque l'IA en a besoin.",
    layerMeetings: "Réunions de cet espace de travail. Si tout tient, les transcriptions entières sont envoyées ; sinon, les récapitulatifs des 10 plus récentes partent avec chaque question et les transcriptions sont recherchées, donc seuls les passages correspondants sont envoyés.",
    layerFolders: "Dossiers de votre PC, indexés pour pouvoir être recherchés. Si tout tient, ils sont envoyés en entier ; sinon ils sont recherchés à chaque question et seuls les passages correspondants sont envoyés.",
    recapsOne: "{{count}} récapitulatif envoyé", recapsOther: "{{count}} récapitulatifs envoyés",
    summaryEstimate: "Environ {{used}} jetons sur {{budget}} (estimation)", estimateLabel: "Estimation",
    estimateHelp: "Une estimation de ce que contient l'espace de travail, jusqu'à votre première question. Elle ne compte ni la taille des transcriptions et des récapitulatifs ni la question elle-même, donc le chiffre réel peut être plus élevé.",
    numbersEstimate: "Environ {{used}} sur {{budget}} (estimation)",
    full: "Tout l'espace de travail tient, donc tout est envoyé.",
    ladder: "Les petits éléments sont inclus en entier, avec les récapitulatifs des 10 réunions les plus récentes ; le reste est recherché en fonction de votre question.",
    noticePins: "Les éléments épinglés peuvent utiliser un quart du budget. Certains seraient raccourcis ou laissés de côté.",
    noticeMemory: "La mémoire enregistrée est limitée à {{tokens}} jetons. Une partie serait laissée de côté.",
    noticeInstructions: "Les instructions de l'espace de travail sont longues ; la fin serait coupée après {{tokens}} jetons.",
  },
  "pt-BR": {
    groupSentHelp: "Vai para a IA a cada pergunta: as instruções, a memória salva, os itens fixados, as notas e arquivos pequenos o bastante para serem enviados inteiros, a conversa até agora e, quando o espaço de trabalho não cabe todo, recapitulações das 10 reuniões mais recentes. Se tudo cabe no orçamento de tokens, tudo é enviado inteiro, com as transcrições. Tudo isso conta para o orçamento de tokens.",
    groupSearchedHelp: "Quando o espaço de trabalho não cabe todo, as transcrições das reuniões, as pastas e as notas e arquivos maiores são pesquisados a cada pergunta, e só o que corresponde é enviado. As caixas pontilhadas mostram o que pode ser encontrado; elas não gastam orçamento de tokens até que algo seja encontrado. Uma ferramenta só é usada quando a IA precisa dela.",
    layerMeetings: "Reuniões deste espaço de trabalho. Se tudo cabe, as transcrições inteiras são enviadas; se não, as recapitulações das 10 mais recentes vão com cada pergunta e as transcrições são pesquisadas, então só os trechos que correspondem são enviados.",
    layerFolders: "Pastas do seu PC, indexadas para poderem ser pesquisadas. Se tudo cabe, são enviadas inteiras; se não, são pesquisadas a cada pergunta e só os trechos que correspondem são enviados.",
    recapsOne: "{{count}} recapitulação enviada", recapsOther: "{{count}} recapitulações enviadas",
    summaryEstimate: "Cerca de {{used}} de {{budget}} tokens (estimativa)", estimateLabel: "Estimativa",
    estimateHelp: "Uma estimativa do que o espaço de trabalho contém, até você fazer a primeira pergunta. Ela não inclui o tamanho das transcrições e das recapitulações nem a própria pergunta, então o número real pode ser maior.",
    numbersEstimate: "Cerca de {{used}} de {{budget}} (estimativa)",
    full: "O espaço de trabalho inteiro cabe, então tudo é enviado.",
    ladder: "Itens pequenos entram inteiros, junto com as recapitulações das 10 reuniões mais recentes; no restante, busca-se o que serve à sua pergunta.",
    noticePins: "Os itens fixados podem usar um quarto do orçamento. Alguns seriam encurtados ou deixados de fora.",
    noticeMemory: "A memória salva é limitada a {{tokens}} tokens. Parte dela seria deixada de fora.",
    noticeInstructions: "As instruções do espaço de trabalho são longas; o final seria cortado após {{tokens}} tokens.",
  },
  "zh-CN": {
    groupSentHelp: "每次提问都会发送给 AI：指令、已保存的记忆、已固定的项目、小到可以整份发送的笔记和文件、到目前为止的对话，以及在整个工作区放不下时最近 10 个会议的回顾。如果所有内容都在 Token 预算之内，则全部整份发送，包括转录文本。这些都会占用 Token 预算。",
    groupSearchedHelp: "整个工作区放不下时，会议的转录文本、文件夹以及较大的笔记和文件会在每次提问时搜索，只发送与问题相符的内容。虚线框表示可以找到的内容；在找到之前，它们不占用 Token 预算。工具只有在 AI 需要时才会使用。",
    layerMeetings: "此工作区的会议。全部放得下时会发送完整的转录文本；否则每次提问都会附上最近 10 个会议的回顾，并搜索转录文本，只发送相符的片段。",
    layerFolders: "电脑上的文件夹，已建立索引以便搜索。全部放得下时会整份发送；否则每次提问时搜索，只发送相符的片段。",
    recapsOne: null, recapsOther: "已发送 {{count}} 个回顾",
    summaryEstimate: "约 {{used}}/{{budget}} 个 Token（估算）", estimateLabel: "估算",
    estimateHelp: "在你提出第一个问题之前，这是根据工作区内容做出的估算。其中不含会议转录文本和回顾的大小，也不含问题本身，因此实际数字可能更高。",
    numbersEstimate: "约 {{used}}/{{budget}}（估算）",
    full: "整个工作区都放得下，所以全部发送。",
    ladder: "小项目会整个放入，并附上最近 10 个会议的回顾，其余部分会按你的问题进行搜索。",
    noticePins: "固定的项目最多可占用预算的四分之一。其中一些会被缩短或不发送。",
    noticeMemory: "已保存的记忆限制为 {{tokens}} 个 Token。其中一部分不会发送。",
    noticeInstructions: "工作区指令较长；超过 {{tokens}} 个 Token 的部分会被截断。",
  },
  ja: {
    groupSentHelp: "質問のたびにAIへ送られます。指示、保存した記憶、固定した項目、まるごと送れる小さなノートとファイル、これまでの会話、そしてワークスペース全体が収まらないときは新しい10件の会議の振り返りです。すべてがトークン予算に収まるときは、文字起こしを含めてすべてまるごと送られます。これらはトークン予算に含まれます。",
    groupSearchedHelp: "ワークスペース全体が収まらないときは、会議の文字起こし、フォルダー、大きめのノートやファイルが質問のたびに検索され、合うものだけが送られます。点線の枠は見つかる可能性のあるものを示し、見つかるまでトークン予算は使いません。ツールはAIが必要としたときだけ使われます。",
    layerMeetings: "このワークスペースの会議です。すべて収まるときは文字起こし全体が送られ、収まらないときは新しい10件の振り返りが質問のたびに送られ、文字起こしは検索されて合う部分だけが送られます。",
    layerFolders: "PC上のフォルダーで、検索できるようにインデックスされています。すべて収まるときはまるごと送られ、収まらないときは質問のたびに検索されて合う部分だけが送られます。",
    recapsOne: null, recapsOther: "振り返り{{count}}件を送信",
    summaryEstimate: "{{budget}}トークン中およそ{{used}}トークン（見積もり）", estimateLabel: "見積もり",
    estimateHelp: "最初の質問をするまでは、ワークスペースの内容からの見積もりです。会議の文字起こしと振り返りの大きさ、質問そのものは含まれないため、実際の数はもっと多くなることがあります。",
    numbersEstimate: "{{budget}}中およそ{{used}}（見積もり）",
    full: "ワークスペース全体が収まるため、すべて送られます。",
    ladder: "小さい項目はそのまま含め、新しい10件の会議の振り返りも加え、残りは質問に合わせて検索します。",
    noticePins: "固定した項目は予算の4分の1まで使えます。一部は短くされるか、送られません。",
    noticeMemory: "保存した記憶は{{tokens}}トークンまでです。一部は送られません。",
    noticeInstructions: "ワークスペースの指示が長いため、{{tokens}}トークンを超える部分は切り取られます。",
  },
};
function edit(lang, file, fn) {
  const p = `src/i18n/locales/${lang}/${file}.json`;
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  fn(j);
  fs.writeFileSync(p, JSON.stringify(j, null, 2).replace(/\n/g, "\r\n") + "\r\n");
}
// insert a key right after another, keeping the file readable
function setAfter(obj, key, value, after) {
  const entries = Object.entries(obj).filter(([k]) => k !== key);
  const out = {};
  let done = false;
  for (const [k, v] of entries) {
    out[k] = v;
    if (k === after) {
      out[key] = value;
      done = true;
    }
  }
  if (!done) out[key] = value;
  for (const k of Object.keys(obj)) delete obj[k];
  Object.assign(obj, out);
}
for (const [lang, s] of Object.entries(T)) {
  edit(lang, "context", (j) => {
    const v = j.voiceprint;
    v.legend.groupSentHelp = s.groupSentHelp;
    v.legend.groupSearchedHelp = s.groupSearchedHelp;
    if (s.recapsOne) setAfter(v.legend, "recapsSent_one", s.recapsOne, "groupSearchedHelp");
    setAfter(v.legend, "recapsSent_other", s.recapsOther, s.recapsOne ? "recapsSent_one" : "groupSearchedHelp");
    v.layerHelp.meetings = s.layerMeetings;
    v.layerHelp.folders = s.layerFolders;
    setAfter(v.context, "summaryEstimate", s.summaryEstimate, "summary");
    setAfter(v.context, "estimateLabel", s.estimateLabel, "summaryEstimate");
    setAfter(v.context, "estimateHelp", s.estimateHelp, "estimateLabel");
  });
  edit(lang, "chatContext", (j) => {
    setAfter(j, "numbersEstimate", s.numbersEstimate, "numbers");
    setAfter(j, "estimateLabel", s.estimateLabel, "numbersEstimate");
    j.strategy.full = s.full;
    j.strategy.ladder = s.ladder;
    j.help.estimate = s.estimateHelp;
  });
  edit(lang, "workspace", (j) => {
    j.contextMeter.noticePins = s.noticePins;
    j.contextMeter.noticeMemory = s.noticeMemory;
    j.contextMeter.noticeInstructions = s.noticeInstructions;
  });
}
console.log("ok");
