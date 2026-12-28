// ja: the landing page copy in this language. Same keys as en.ts (the reference); see website/I18N.md for the rules.
// Translate the VALUES only. Keep {placeholders} and <b>/<a:name> markup as in English. No em dashes.
import type { Dict } from './types';

// ─── meta ───
const meta = {
  title: 'NexQ：Windows・Mac・Linux対応のオープンソースAI会議アシスタント',
  /** At most 160 characters (90 for Japanese and Chinese), checked at build time. */
  description:
    '顧客や授業ごとのワークスペースを備えた無料のオープンソース会議アシスタント。通話の両側を聞き取り、ノートから回答します。ボットは参加しません。',
  /** Alt text of the social card (og:image). */
  ogAlt: 'NexQのソーシャルカード。上にオレンジ、下に緑の音波があり、その間に見出し「両側の声を聞き取り、ノートから答えます。」があります。',
};

// ─── nav ───
// The navbar. "Docs", "Guides" and "Download" come from HEADER_LABELS in data/docs-locales.mjs, so the
// site and the docs header always use the same words.
const nav = {
  call: '通話',
  workspaces: 'ワークスペース',
  ai: 'あなたのAI',
  after: '通話のあと',
  privacy: 'プライバシー',
  /** aria-label of the logo link. */
  home: 'NexQ ホーム',
  /** aria-label of the main navigation. */
  main: 'メイン',
  /** aria-label of the phone menu button. */
  menu: 'メニュー',
};

// ─── common ───
// Words used by more than one section. Section-specific words live in the section's own file.
// "Docs", "Guides" and "Download" in the header come from HEADER_LABELS (data/docs-locales.mjs).
const common = {
  starOnGitHub: 'GitHubでスターを付ける',
  /** Read by screen readers after the star count: "12k stars". */
  stars: 'スター',
  /** The phone-width download button label (hero, final call to action). */
  getItShort: 'Windows・Mac・Linux版を入手',
  skipToContent: '本文へ移動',
  /** aria-label of a release waveform (the picture of one version). {version} is e.g. 3.9.0. */
  waveform: 'v{version}のリリース波形',
};

// ─── footer ───
const footer = {
  /** Heading read by screen readers only. */
  title: 'サイトのフッター',
  tagline: 'Windows・Mac・Linux向けのオープンソースAI会議アシスタント。',
  /** aria-label of the project links. */
  projectLinks: 'プロジェクトのリンク',
  /** aria-label of the guides links. */
  guidesNav: 'ガイド',
  links: {
    userGuide: 'GitHubのユーザーガイド',
    changelog: '変更履歴',
    releases: 'リリース',
    github: 'GitHub',
    license: 'MITライセンス',
    contributing: 'コントリビュート',
    issues: 'Issues',
  },
  /** {year} is the current year. */
  copyright: '© {year} Vahid Alizadeh とコントリビューター',
};

// ─── langPicker ───
// The language picker in the navbar and in the docs header. Language names are written in their own
// language and live in data/docs-locales.mjs (LOCALES), not here.
const langPicker = {
  /** The button's accessible name, and the list's label. */
  label: '言語',
};

// ─── banner ───
// The suggestion shown on an English page to a visitor whose browser prefers another language, in THAT language
// (each language's file holds its own sentence: "Diese Seite gibt es auch auf Deutsch."). The English values
// below are never shown; they are the reference the other languages are checked against. Write the sentence
// without a placeholder, in the natural grammar of the language.
const banner = {
  /** One sentence: this page also exists in this language. */
  message: 'このページは日本語でもご覧いただけます。',
  /** The link text that opens it. */
  open: '日本語で開く',
  /** aria-label of the dismiss (x) button. */
  dismiss: '閉じる',
  /** aria-label of the banner. */
  label: '言語の提案',
};

// ─── docs ───
// Notices on translated docs pages (src/docs/PageTitle.astro). The docs themselves are
// docs/user-guide/i18n/<code>/*.md; the sidebar group names are in data/docs-nav.mjs.
const docs = {
  /** The quiet line under the title of a translated page. */
  translatedNotice: 'AIの支援を受けて英語から翻訳したページです。基準は英語版です。',
  /** Link text to the same page in English. */
  readEnglish: '英語版のページを読む',
  /** Link text to GitHub's "new issue" form. */
  reportProblem: '問題を報告する',
  /** Shown when the English page changed after the translation was made. */
  outdatedNotice: 'この翻訳のあとで、英語版のページが更新されました。',
};

// ─── faq ───
// The FAQ section and its FAQPage structured data (Layout.astro) read this one list, so they always agree.
// Plain text only (the JSON-LD answer is the same string). Provenance comments say which doc each answer comes from.
const faq = {
  title: 'よくある質問',
  /** {docs} is the docs home. */
  lede: '他にも知りたいことがあれば、<a:docs>ドキュメント</a>で詳しく説明しています。',
  items: [
    {
      q: 'NexQは本当に無料ですか？',
      a: 'はい。NexQはMITライセンスのオープンソースで、サブスクリプションも機能の制限もありません。OpenAIやDeepgramなどのクラウドプロバイダーを選んだ場合は、そのプロバイダーから直接請求されます。ローカルのエンジンとモデルは無料です。',
    },
    {
      q: 'ボットが会議に参加しますか？',
      a: 'いいえ。NexQはあなたのコンピューター上で動き、マイクとシステム音声を聞き取ります。そのため、参加者を増やすことなく、Zoom、Teams、Google Meetなどあらゆるアプリで使えます。録音や同意に関して、お住まいの地域のルールに従ってください。',
    },
    {
      q: 'ワークスペースとは何ですか？',
      a: '1つの顧客、授業、プロジェクトの会議、チャット、ファイルをまとめる、名前付きの場所です。ワークスペースごとに、ドキュメント、ノート、フォルダー、ツールのライブラリがあり、指示、話すポイント、記憶も専用です。会議やチャットが読むのは自分のワークスペースだけで、「全般」や別のワークスペースは、あなたが選んだときだけ読みます。「分離する」をオンにすると、そのワークスペースを双方向で切り離せます。最初は「全般」という名前のワークスペースが1つあります。',
    },
    // docs/user-guide/getting-started.md "The first-run setup" (local first, Parakeet for both sides), audio-setup.md "Speakers" (the voice model runs on this PC).
    {
      q: '音声はコンピューターの外に出ますか？',
      a: '新規インストール時の設定では出ません。両側とも、モデルをダウンロードするとあなたのコンピューター上で動くParakeetに設定されています。DeepgramやWeb Speechなどのオンラインのエンジンを選ぶと、音声はそのサービスに送られます。Parakeetのようなオンデバイスの音声認識エンジンと、OllamaまたはLM Studio経由のローカルモデルを使えば、音声、文字起こし、回答はすべてあなたのマシンの中にとどまります。クラウドプロバイダーには、あなたが送ったものが届きます。Web SpeechとWindows Speechは、キーが不要でも、マイクの音声をオンラインに送ります。ライブノート、ブリーフィング、記憶の提案は、それぞれに選んだモデルへ文字起こしを送ります。自動要約とAIによるタイトルも同様です（どちらも「設定 → 全般」でオフにできます）。ワークスペースチャットのためのファイルや会議の検索は、あなたのコンピューター上で行われます。会議はコンピューター上のローカルデータベースに保存され、APIキーはシステムの資格情報ストア（Windowsの資格情報マネージャー、Macではキーチェーン）に保管されます。録音と文字起こしは、あなたが削除するか、1年から1日までの保存期間を選ぶまで残ります。ネットワークでプロキシが必要な場合も、NexQは使えます。',
    },
    // docs/user-guide/configuration.md "Keeping recordings and transcripts" (L100-126).
    {
      q: 'NexQは録音をどのくらい保存しますか？',
      a: '別の設定にしない限り、ずっと保存します。「設定 → 全般」で、録音と文字起こしにそれぞれ保存期間（1年、3か月、1か月、1週間、1日）を選べます。古い録音はごみ箱に移るので、元に戻せます。古い文字起こしは削除されますが、会議にはタイトル、要約、ノートが残ります。会議の「保持」ボタンを押すと、その会議はこれらすべてから保護されます。NexQは、より短い期間を保存する前に、削除される対象を数えて、確認を求めます。',
    },
    // docs/user-guide/configuration.md "Network and proxy" (L19-42).
    {
      q: '社内プロキシの内側でNexQを使えますか？',
      a: 'はい。「設定 → 全般 → ネットワーク」で、「システム」（既定。Windowsのプロキシと環境変数HTTPS_PROXYに従います）、「プロキシなし」、またはhttp、https、socks5のアドレスを入力する「手動」を選びます。AI、音声認識、翻訳のサービス、更新のダウンロード、NexQが起動するサブスクリプションのツールが対象で、「接続をテスト」で動作を確認できます。あなたのコンピューター上のOllamaとLM Studioは、プロキシを使いません。Web Speech、Azure MAI Streaming、更新のリリースノートはWindowsのプロキシ設定にだけ従い、プロキシ自動構成スクリプト（PAC、WPAD）には対応していません。',
    },
    // docs/user-guide/vocabulary.md "Add terms", "Which providers use it", "Not supported", "Import and export a CSV".
    {
      q: '自分が使う名前や用語をNexQに教えられますか？',
      a: 'はい。「設定 → 会議 → 語彙」で、名前、製品名、専門用語を、すべての会議向け、または1つのワークスペース向けに追加できます。CSVの取り込みにも対応しています。この一覧は、Deepgram（Nova-3とFlux）、Groq Whisper、Whisper API、ローカルのWhisper、そして回答や要約を書くAIに渡されるため、文字起こしが聞き間違えた名前でも、要約では正しい綴りになることがあります。Azure Speech、Azure MAI Streaming、Cartesia、Web Speech、Windows Speech、ParakeetやSherpaなどのオンデバイスのストリーミングモデルは、この一覧を使えません。一覧は認識を助けますが、強制はしません。変更は次の会議から反映されます。一番上の「現在の使用状況」の行に、各側が一覧をどう使うかが表示されます。',
    },
    // docs/user-guide/other-ai-apps.md "What to know first", "Choose which workspaces they can read", "What the other app can do".
    {
      q: 'Claude DesktopやCursorから会議を読めますか？',
      a: 'はい。オンにすれば読めます。NexQに付属する小さなMCPサーバーを通じて、Claude Desktop、Claude Code、Cursor、Codex、OpenCodeが、会議を検索し、要約と文字起こしを読めます。設定でオンにするまでは無効で、読み取り専用です。読めるワークスペースを選んで制限することもできます。NexQを閉じていても動きます。そのアプリが読んだ内容は、そのアプリとのチャットの一部になるため、そのアプリ自身のAIサービスに送られます。',
    },
    // docs/user-guide/import-recordings.md ("Add a recording", "What it reads", "Who transcribes it", "Privacy"), transcript-versions.md.
    {
      q: '別の場所で録音したものを追加できますか？',
      a: 'はい。ワークスペースの会議リストで「録音を追加」を選ぶか、音声または動画のファイルをNexQのウィンドウにドロップします。文字起こし、要約、検索つきの過去の会議になり、作業の裏側で処理が進みます。エンジンは、お使いのPC上のものでもクラウドのものでも選べます。PC上のエンジンなら録音はPCの外に出ず、クラウドのエンジンにはファイル全体が送られます。録音の長さは最大6時間です。あとから別のエンジンでもう一度文字起こしでき、すべてのバージョンを残して、2つを単語単位で比べられます。',
    },
    // docs/user-guide/audio-setup.md "Speakers" (Tell speakers apart, off by default), "Recognize people" (Recognize people I've named, off by default; what is stored, and where;
    // Forget; Deepgram Nova names the lines and the voice model only matches them), "Speakers in a past meeting".
    {
      q: 'NexQは誰が話しているかを区別したり、人を覚えたりできますか？',
      a: 'はい。「設定 → 話者と人物」の2つのスイッチで使えます。どちらも、オンにするまでオフです。「話者を区別」は、相手側の人を話者1、話者2のように分けて表示します。Deepgram Novaはオンラインで、他のほとんどのエンジンでは28 MBの音声モデルがPC上で処理します。「名前を付けた人を認識」は、さらに一歩進みます。話者の名前を一度変更すると、NexQはその人の声紋を保存し、のちの会議でその人の名前を表示したり、「John？」のように疑問符つきで名前を提案して、確認や却下を求めたりできます。あなたが入力した名前は、変更されません。2人が同じ名前なら、NexQは「Weekly syncのJackと同じ人ですか？」のようにどちらかを尋ねます。声紋は数値の並びであり、録音ではないので、再生できません。保存先はあなたのPCだけです。DeepgramやAIモデルに送られることはなく、エクスポート、検索、チャット、MCPサーバーにも含まれません。「設定 → 話者と人物」の「人物」で、1人の名前変更、統合、削除、または全員の削除ができます。エンジンがDeepgramの場合も、文字起こしのために音声はDeepgramに届き、PC上の音声モデルは、その話者をあなたが名前を付けた人と照合するだけです。「人を認識」には音声モデルが必要なので、Web SpeechやWindows Speechでは使えません。照合は推測であり、部屋やマイクが変わると一致が減ることがあります。',
    },
    // docs/user-guide/audio-setup.md "Speakers in a past meeting"; import-recordings.md "Who transcribes it"; transcript-versions.md.
    {
      q: 'すでにある会議に話者を付けられますか？',
      a: 'はい。NexQにその録音が残っていれば可能です。「名前を付けた人を認識」がオンなら、会議の「話者」タブを開き、「人を認識」を押します。会議にまだ話者がない場合、NexQはPC上で音声モデルを使って保存済みの録音を聞き取り、声を区別して、結果を「Speakers found on this PC」という名前の新しい文字起こしバージョンとして保存します。そのあと各声を、名前を付けた人と比べ、確認画面「この会議で誰が話しましたか?」で、誰が誰だと考えているかを表示します。「名前を保存」を押すまで何も保存されず、「元に戻す」であとから取り消せます。言葉は同じままで、あなた自身の発言と名前を変更した話者には手を加えず、以前のバージョンは「バージョン」に残るので、いつでも戻せます。PCの外には何も出ません。話者なしで録音した会議、取り込んだ録音、話者を区別しないエンジンでもう一度文字起こしした会議で使えます。「話者を区別」がオンで音声モデルがダウンロード済みなら、取り込みや「もう一度文字起こしする」のあと、文字起こしに話者がない場合は、話者の検出が自動でも始まります。',
    },
    // docs/user-guide/interview-copilot.md (question detection), docs/contributing-question-detection.md; src-tauri/resources/question-packs (en stable, the other five preview).
    {
      q: '英語以外の言語の質問も検出できますか？',
      a: 'はい。疑問符がなくても、NexQは英語、ドイツ語、スペイン語、フランス語、ブラジルポルトガル語、ロシア語の疑問詞と文頭の表現を読み取り、各側は自分の文字起こし言語の言葉を使います。中国語と日本語の質問も検出します。新しい5つの単語リストは、ネイティブスピーカーに確認してもらうまでプレビュー扱いなので、見逃しがあるかもしれません。言語は誰でも追加できます。コントリビューター向けガイドに手順があり、Rustのコードは不要です。',
    },
    // docs/user-guide/audio-setup.md "Listen to: what \"Them\" hears" and "One app" (3.4.0: one Listen to row; 3.3.0: the feature).
    {
      q: '1つのアプリの音だけを聞き取れますか？',
      a: 'Windows 11（ビルド20348以降）では可能です。「設定 → 音声とデバイス」の「相手」カードに「聞き取る対象」の行が1つあり、「PC音声」、「特定アプリ」、「マイク」から選べます。「特定アプリ」では、NexQが自動で見つける通話アプリか、一覧にある任意のアプリを選ぶので、音楽や通知音が文字起こしに入りません。ブラウザーは、すべてのタブをまとめて取り込みます。あなたのマイクには影響せず、macOSにはまだこの機能がありません。',
    },
    // docs/user-guide/configuration.md "Language" (L18); Russian from CHANGELOG.md 3.4.0 and src/i18n/locales/ru/language.json (Preview), not yet in the guide.
    {
      q: 'NexQは日本語で使えますか？',
      a: 'NexQの画面は、英語、ドイツ語、スペイン語、フランス語、ブラジルポルトガル語、簡体字中国語、日本語、ロシア語で表示できます。英語以外はすべてプレビュー扱いです。機械翻訳で、ネイティブスピーカーによる確認はまだのため、不自然な表現が残っているかもしれません。「設定 → 全般 → 言語」で選ぶと、すぐに切り替わり、再起動は不要で、進行中の会議には影響しません。ライセンスとプライバシーの文面は英語のままです。会議で話す言語は、各側で別に設定します。',
    },
    // docs/user-guide/calendar.md ("What it does", "Add a calendar", "Privacy").
    {
      q: 'NexQはカレンダーを読めますか？',
      a: 'はい。貼り付けた秘密のカレンダーリンク（ICS）から読むので、どこにもサインインしません。予定の近くで会議を始めると、会議にその予定のタイトルが付き、招待された人も記憶されます。ホーム画面には次の会議が表示され、Zoom、Teams、Google Meet、Webex、GoTo、Whereby、Jitsiのリンクには「参加」ボタンが付きます。カレンダーは最大5つ追加できます。NexQは読み取るだけで、リマインダーも送らず、カレンダーに何も書き込みません。リンクは設定ファイルとログに残らず、送信されるのは、貼り付けたアドレスへのカレンダーファイルのリクエストだけです。',
    },
    // docs/user-guide/keyboard-shortcuts.md "Hotkey Configuration" (L9); src/hooks/useGlobalShortcut.ts.
    {
      q: 'Ctrl+MやCtrl+Bを他のアプリに返せますか？',
      a: 'はい。NexQは、どのアプリからでも、Ctrl+M（MacではCmd+M）で会議の開始と終了、Ctrl+Bでオーバーレイとダッシュボードの切り替え、Ctrl+, で設定を開きます。これらのキーは変更できませんが、それぞれオフにするスイッチがあるので、他のアプリにキーを返せます。',
    },
    {
      q: 'すべての会議にまたがって質問できますか？',
      a: 'はい。1つのワークスペースの中でできます。ワークスペースチャットは、そのワークスペースの会議、ドキュメント、フォルダーをあなたのコンピューター上で検索し、最も合う部分を選んだモデルに送って、出典を示します。出典をクリックすると、その場面で会議が開きます。他のワークスペースの会議は読みません。',
    },
    {
      q: 'ライブノートとブリーフィングに費用はかかりますか？',
      a: 'どちらも、オンにするまでオフです。それぞれ専用のモデルで動き、会議ごとに上限（既定は12万トークン）があります。APIプロバイダーなら、プロバイダーの料金がかかります。ClaudeやChatGPTのプランならそのプランを使い、OllamaやLM Studioならあなたのコンピューター上で動きます。',
    },
    {
      q: '画面を共有しているとき、他の人にNexQは見えますか？',
      a: '「画面共有で非表示」をオンにすると、オーバーレイはあなたの画面には表示されたまま、画面共有、録画、スクリーンショットには映りません。Windows 10 バージョン2004以降では、一般的なツールで有効です。macOS 14以降では、ScreenCaptureKitを使う一部の録画ツールにはNexQが映る場合があるため、先にテスト共有をしてみてください。通話でNexQを使うことが許可されているかも確認してください。',
    },
    {
      q: '対応しているプラットフォームは？',
      a: 'Windows 10と11（x64）に対応し、管理者権限が不要のユーザー単位のインストーラーを用意しています。macOS 12.3以降（Apple Silicon）とLinux（x86_64）はベータ版として提供しています。Intel Macにはまだ対応していません。コントリビューションを歓迎します。NexQは、Windows、macOS 14以降、Linuxで通話に気づいて、開始を提案できます。',
    },
    {
      q: 'APIキーは必要ですか？',
      a: 'いいえ。Web Speechとオンデバイスのエンジンはキーが不要で、OllamaやLM Studioなら回答もローカルで書けます。すでにClaudeやChatGPTの料金を払っているなら、NexQはそのプロバイダー自身のコマンドラインツール（Claude CodeまたはCodex）を通じて、そのプランを使えます。こちらもAPIキーは不要です。',
    },
    // docs/user-guide/ai-providers.md L134 (Codex on macOS: PATH, ~/.local/bin, /opt/homebrew/bin, /usr/local/bin).
    {
      q: 'ChatGPTのプランを使えますか？',
      a: 'はい（ベータ版）。Codexをインストールし、設定から一度サインインして、そこで高速モデルと高精度モデルを選びます。NexQは起動のたびに、現在のモデル一覧を読み込みます。Macでは、PATHと通常のインストール先フォルダーからCodexを探すので、Finderやドックから開いても見つかります。コマンドの実行、ファイルの書き込み、Web検索は行わず、あなたが追加したノートフォルダーとツールにしかアクセスできないため、同じ個人ソースがClaudeとChatGPTのプランのどちらでも使えます。Geminiには、Google AI StudioのAPIキーを追加してください。スクリーンショットや貼り付けた画像には、引き続きClaudeが必要です。',
    },
    {
      q: 'Claudeサブスクリプションの仕組みは？',
      a: 'NexQは、公式のclaudeコマンドラインツールをPC上で、ツールをオフにした状態で、空の専用フォルダー内に起動します。サインインはClaude自身のツールの中で行うので、NexQは認証情報を見ません。アクセスできるのは、個人ソースで追加したノートフォルダーとツールだけで、回答ごとに使うかどうかを選べます。ノートやツールから読んだ内容は、文字起こしと同じようにAnthropicに送られます。利用量はプランに計上されます。NexQはClaudeが報告する数値を推定値として表示し、Claudeが使えないときは、あなたが選んだ代替プロバイダーに切り替えます。',
    },
    {
      q: 'WindowsでSmartScreenの警告が出るのはなぜですか？',
      a: 'NexQはまだコード署名されていません。オープンソースのアプリでは珍しくないことです。「詳細情報」、「実行」の順にクリックしてください。コードはすべてGitHubにあるので、ソースからビルドすることもできます。更新はEd25519の鍵で署名され、インストールの前に検証されます。',
    },
    {
      q: 'Macで「NexQを開けません」と表示されるのはなぜですか？',
      a: 'macOSベータ版は公証されていないため、初回の起動はGatekeeperにブロックされます。NexQをアプリケーションフォルダーにドラッグしたあと、xattr -cr /Applications/NexQ.app を一度実行してから開いてください。',
    },
    {
      q: 'Linuxベータ版はどうインストールしますか？',
      a: 'Ubuntu 24.04以降、Debian 13以降、Fedora 40以降、またはglibc 2.39以降の他のシステムが必要です。リリースページで、AppImage、.deb、.rpmのいずれかを選びます。AppImageは、chmod +x を実行してから起動します。自動で更新されるのはAppImageだけで、.debと.rpmは、新しいパッケージをインストールしたときに更新されます。通話の相手側にはPipeWire、APIキーにはGNOME KeyringやKWalletなどのキーリングが必要です。画面のテキストの読み取りにはTesseractが必要で、.debと.rpmではTesseractが推奨パッケージになっています。GNOMEでは、ブラウザーのタブでの通話はFirefoxなら検出され、ほかのブラウザーではXWaylandで動作している場合にのみ検出されます。特定アプリの音だけを聞き取る機能は、Linuxにはまだありません。「画面共有で非表示」は、KDE Plasma 6.6以降（Wayland）で使えます。他のデスクトップでは、代わりにウィンドウを1つだけ共有してください。',
    },
    {
      q: '3.0に更新すると、会議はどうなりますか？',
      a: 'NexQは初回の起動時にデータベースをアップグレードし、古いデータベースのコピーを14日間保管します。会議、ドキュメント、フォルダー、ツールはすべて「全般」に入り、削除されるものはありません。アップグレードが完了しなかった場合、何も変更されず、NexQはすべてを「全般」に入れたまま動き続け、次の起動時にもう一度試します。',
    },
    {
      q: '更新はどのように行われますか？',
      a: 'NexQはGitHub Releasesをバックグラウンドで確認し、新しいバージョンを静かにダウンロードします。準備ができると、新機能を知らせるピルが「インストール」ボタンつきで表示され、そうでなければ次に終了するときにインストールされます。会議中は決してインストールしません。「設定 → バージョン情報」で、自動更新をオフにしたり、特定のバージョンをスキップしたりできます。',
    },
  ],
};

// ─── finalCta ───
const finalCta = {
  title: '次の通話に、準備万端で臨みましょう。',
  lede: '無料でオープンソース。通話にボットは参加しません。Windows、Mac、Linuxに対応しています。',
  download: 'NexQをダウンロード',
  /** After the version: v3.9.0 · MIT license. */
  license: 'MITライセンス',
};

// ─── hero ───
// The top of the page: headline, download buttons, and the pinned "sample call" bar.
const hero = {
  /** `<br>` splits the headline in two lines. */
  title: '両側の声を聞き取り、<br>ノートから答えます。',
  sub: 'あなたのコンピューターで動くオープンソースの会議アシスタントです。通話の両側をリアルタイムで文字起こしし、キー1つで、いま聞かれた質問に答えます。顧客、授業、プロジェクトごとにワークスペースがあり、会議、ファイル、ノートをまとめて管理できます。ボットは参加しません。ローカルモデル、好きなAPI、ClaudeやChatGPTのプランから選べます。',
  downloadWin: 'Windows版をダウンロード',
  downloadMac: 'Mac版をダウンロード',
  downloadLinux: 'Linux版をダウンロード',
  watchDemo: 'デモを見る',
  /** The link goes to the releases page. */
  platforms: 'Windows 10と11、Apple SiliconのmacOS（ベータ版）、Linux x86_64（ベータ版）。<a:releases>その他のビルド</a>',
  proof: {
    ariaLabel: '概要',
    /** {n} is the number of speech engines, counted from the engine list. */
    engines: '<b>{n}</b>種類の音声認識エンジン',
    /** {n} is the number of AI providers. */
    providers: '<b>{n}</b>種類のAIプロバイダー',
    bots: '通話内のボットは<b>0</b>体',
    license: '<b>MIT</b>ライセンス',
  },
  /** The bar under the pinned overlay. {version} is the release the waveform stands for. */
  waveLabel: 'サンプル通話の音声（v{version}のリリース波形）です。オレンジが相手、緑があなたです。',
  sampleConversation: 'サンプルの会話',
  pause: 'サンプルを一時停止',
  assist: 'アシスト',
  /** What the page tells you (and screen readers) as the demo moves. {question} and {text} come from the sample. */
  live: {
    wait: '通話を聞いています',
    hold: '質問を検出しました。「アシスト」をクリックするか、Spaceキーを押してください。',
    holdTouch: '質問を検出しました。「アシスト」をタップしてください。',
    run: '回答中',
    done: '別のアクションを試すか、オーバーレイで1～5のキーを押してください。',
    doneTouch: 'オーバーレイで別のアクションを試してください。',
    questionDetected: '質問を検出しました：{question}',
    answerSpoken: '{label}の回答：{text}',
  },
};

// ─── call ───
// "Scroll through one call": the five moments (beats) of the sample call.
// `hint` is the caption under the pinned overlay while the beat is on screen. Facts keep the product names as written.
const call = {
  title: '1本の通話を、スクロールでたどる。',
  lede: 'サンプルの通話を追いながら、NexQが各場面で何をするかを見てみましょう。',
  a: {
    hint: '各側が、それぞれの言語で',
    title: '各側が、それぞれの言語で。',
    lede: '各側は別々に文字起こしされます。あなたは日本語で話し、相手はスペイン語で話すことができ、どちらの言語もオーバーレイから切り替えられます。',
    fact1: 'ライブ翻訳が各行の下に表示されます。DeepL、Google、Microsoft、お使いのAI、オフラインのOPUS-MTから選べます。',
    /** {engines} is a list of speech engines that detect the language: "A, B, C and D". */
    fact2: '{engines}など、言語を自動で検出する音声認識エンジンもあります。',
    also: '<b>ほかにも：</b>エコーキャンセルが相手側の音をあなたのマイクから締め出し、話者の名前も変更でき、NexQの画面は8つの言語で表示できます。',
  },
  b: {
    hint: '質問がカードになる',
    title: '質問を、逃さない。',
    lede: '相手側の質問がカードになり、クリックするだけで回答が得られます。',
    fact1: '疑問符のない質問も、英語、ドイツ語、スペイン語、フランス語、ブラジルポルトガル語、ロシア語で、各側の言語に合わせて検出します。中国語と日本語にも対応しています。',
    fact2: '「自動回答」は既定ではオフで、「質問の検出」が必要です。',
    fact3: 'オンにすると、NexQは1.5秒の無音のあとに回答します。CartesiaやDeepgram Fluxなら、話者が話し終えたと判断した時点ですぐに回答します。',
  },
  c: {
    hint: 'アクションごとに1つのキー',
    title: 'キー1つで。',
    /** {assist} is the Assist key, {first} and {last} the first and last number key, {actions} the actions they pick ("A, B, C or D"). */
    lede: '<kbd>{assist}</kbd>で回答し、オーバーレイにフォーカスがあるときは、<kbd>{first}</kbd>～<kbd>{last}</kbd>のキーで{actions}を選べます。',
    /** {keys} is where the key combination goes. */
    fact1: '{keys}を押すと、ウィンドウを切り替えずに、どのアプリからでも質問できます。',
    fact2: '「文字起こしの範囲」で、回答が参照する範囲を、直近の数分、前回の回答以降、通話全体から選べます。',
    fact3: '{keys}で画面の範囲をドラッグして選ぶと「質問」に取り込まれ、画像を「質問」に貼り付けることもできます。どちらもClaudeサブスクリプションが必要です。「画面のテキストを読み取る」は、テキストだけを同じように扱い、どのAIでも使えます。',
  },
  d: {
    hint: 'ナレッジとツールを、回答に',
    title: '知っていることを、使う。',
    lede: '回答には、その会議のワークスペースのドキュメント、ノート、フォルダーを使えます。ClaudeやChatGPTのプランなら、ツールを呼び出すこともできます。',
    /** {version} is the release that brought workspaces. */
    badge: '{version}の新機能 · ワークスペースごとに範囲を限定',
    fact1: '読み込んだドキュメントは、ベクトル検索とキーワード検索でローカルにインデックスされ、どのAIでも使えます。Geminiならキャッシュもできます。',
    fact2: 'Obsidianのvaultなどのノートフォルダーは、読み取り専用で、NexQが最新の状態に保ちます。ツールは、カレンダーなどあなたのアプリへのコネクター（MCPサーバー）で、何かを変更しそうなツール（追加、送信、編集、削除）は、最初はオフです。',
    fact3: '「ナレッジ」と「ツール」のピルで、あなたが質問したときに、回答が何を使えるかを決めます。ナレッジは最初からオン、ツールは最初はオフです。検索で数秒かかることがあり、自動の回答はこれらを使いません。',
  },
  e: {
    hint: '共有からは消え、自分の画面には残る',
    title: '共有には、映らない。',
    lede: '「画面共有で非表示」をオンにすると、オーバーレイはあなたの画面には表示されたまま、共有、録画、スクリーンショットには映りません。',
    /** The switch's label: the app's own setting name. */
    toggle: '画面共有で非表示',
    statusOn: 'オン。オーバーレイはあなたの画面に残り、相手が見る画面には映りません。',
    statusOff: 'オフ。オーバーレイが共有に映るので、相手にも見えます。',
    noJs: '「画面共有で非表示」をオンにすると、オーバーレイは1つ目の画面に映り、2つ目には映りません。',
    fact1: '{keys}で切り替えます。NexQは、Windowsではタスクバー（Alt+Tabでは見つかります）から、macOSではDockとCmd+Tabからも姿を消します。',
    fact2: 'Windows 10 バージョン2004以降では、一般的な画面共有ツールで有効です。macOS 14以降では、ScreenCaptureKitを使う一部の録画ツールには映る場合があるため、先にテスト共有をしてみてください。',
    fact3: '自分の画面を非公開にする機能です。通話でNexQを使うことが許可されているか、確認してください。',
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
  title: 'Danaとのデザイナー面接',
  convo: {
    /** The opening (00:00 to 00:38). The last line is the question the overlay catches. */
    hero1: 'ご参加ありがとうございます。デザインチームの採用を担当しているDanaです。',
    hero2: 'はじめまして、Danaさん。お会いできてうれしいです。',
    heroQuestion: '直近のプロジェクトで、一番難しかったトレードオフは何ですか？',
    /** Beat a (02:10): the other side speaks Spanish (keep these two lines Spanish, they are the sample's foreign language), you speak your language. tr1/tr2 are the live translations shown under them, in your language. */
    a1: 'Perfecto. ¿Sigo en español? Me siento más cómoda.',
    a1Tr: 'いいですね。スペイン語で続けてもいいですか？ そのほうが話しやすいです。',
    a2: 'もちろんです。私は日本語で話しますね。',
    a3: 'Cuéntame cómo trabajas con ingeniería.',
    a3Tr: 'エンジニアリングとはどのように仕事をしていますか？',
    /** Beat b and c (04:40, 05:35). */
    b1: 'いいですね。うちのプロダクトでは、パフォーマンスがとても大切なんです。',
    b2: '私は、速さもデザインの課題だと考えています。',
    bQuestion: '50個のグラフがある遅いダッシュボードを、どうやって速く感じさせますか？',
    cReply: 'まず役に立つ情報を見せます。サマリーをすぐに読み込み、グラフは届いたものから順に表示します。',
    /** Beat d and e (08:10, 09:05). */
    d1: 'ポートフォリオ、とても気に入りました。',
    d2: 'ありがとうございます。じっくりお話しできて楽しかったです。',
    dQuestion: '来週、CTOとの2次面接をお願いできますか？',
    eReply: 'はい。火曜日の午後2時以降か、木曜日の午前中なら大丈夫です。',
  },
  /** Answers. `**bold**` becomes a bold word. */
  answers: {
    Assist: '決断を1つ選んで、理由を話しましょう。**リデザインの前に、デザインシステムを出荷しました。**2週間かかりましたが、その後はどの画面も数週間ではなく数日で作れました。最後に、いまなら何を変えるかを添えます。',
    WhatToSay: '2文で伝えましょう。**「先にデザインシステムを出荷しました。2週間遅れましたが、数か月分の時間を節約できました。」**',
    Shorten: '**2週間遅れて、数か月早く。**先にシステムを作りました。',
    FollowUp: 'Danaさんに聞いてみましょう。**「いま、チームではスピードと一貫性をどう天秤にかけていますか？」**',
    Recap: '**ここまで：**Danaさんはデザインの採用を担当しています。あなたは自己紹介をしました。彼女は、一番難しかったトレードオフを尋ねました。',
    /** Beat c: a finished answer, mode Short. */
    shortDone: '**まず役に立つ情報を見せます。**サマリーをすぐに読み込み、グラフは届いたものから順に表示します。',
    /** Beat d: an answer that used notes and a tool. */
    notesDone: '**はい。**火曜日の午後2時以降か、木曜日の午前中なら大丈夫です。Danaさんのノートには、チームのロードマップについて聞きたいとあるので、それは2次面接に取っておきましょう。',
  },
  /** What the answer did with the sources (src-tauri/src/sources/activity.rs L85-111). */
  activity: {
    searching: "ノートで「Dana」を検索中",
    reading: 'Dana.mdを読み込み中',
    calendar: 'カレンダー：free_slots',
  },
  /** The source chips under that answer. */
  chips: { notes: 'Dana.md', tool: 'カレンダー：free_slots' },

  // ── The app's words (match the app catalog) ──
  /** The action buttons: `label` is what the button shows, `name` the full action for screen readers. */
  modes: {
    Assist: { name: 'アシスト', label: 'アシスト' },
    WhatToSay: { name: '発言案', label: '発言案' },
    Shorten: { name: '短くする', label: '短くする' },
    FollowUp: { name: '追加質問', label: '追加質問' },
    Recap: { name: '振り返り', label: '振り返り' },
    AskQuestion: { name: '質問する', label: '質問する' },
  },
  ui: {
    badge: 'オンライン',
    /** The scenario chip (src/lib/scenarios.ts). */
    scenario: '面接',
    rec: 'REC',
    translate: '翻訳する',
    end: '終了',
    transcript: '文字起こし',
    you: '自分',
    them: '相手',
    /** Read aloud before a line's live translation. */
    translation: '翻訳：',
    assist: 'アシスト',
    /** Read aloud after "Assist" on the question card. */
    assistThisQuestion: 'この質問',
    answered: '回答済み',
    knowledge: 'ナレッジ',
    tools: 'ツール',
    idleQuestion: '相手側からの質問を待っています',
    /** The Ask box (AskImages.tsx: the Claude subscription can take a pasted screenshot). */
    askPlaceholder: '質問するか、スクリーンショットを貼り付け',
    askLabel: '質問する（サンプルのため送信されません）',
    /** The empty answer panel: "Press [Space] for AI assistance". On a touch screen it becomes a tap hint. */
    emptyPre: 'AIのサポートを使うには',
    emptyKey: 'Space',
    emptyPost: 'を押します',
    emptyTap: '「アシスト」をタップするとAIのサポートを使えます',
    /** The transcript scope chip, and the picker's rows. */
    scopeDefault: 'アクションの既定',
    scopeChosen: '直近5分',
    scopeHeading: '次の回答で重視する範囲',
    scopeOptions: {
      actionDefault: { label: 'アクションの既定', note: 'Claudeが会議全体から判断します' },
      sinceAnswer: { label: '前回の回答以降', note: 'どの回答よりも後の新しい発言' },
      last5: { label: '直近5分' },
      whole: { label: '会議全体', note: 'これまでに話されたすべて' },
    },
    /** The language chip while the speech engine restarts (SideLanguagePicker.tsx). */
    restarting: '再起動中…',
  },
  /** Language chips in the footer bar: the language codes of the sample call (you, and the other side in beat a). */
  langs: { you: 'JA', them: 'ES' },
  /** The footer bar: the AI service and the speech engine of each side. */
  services: { you: '自分', them: '相手' },
  /** The line under the progress row: model and provider, then what was sent. */
  sent: { fast: 'Haiku · Claude', deep: 'Sonnet · Claude', lines: '新しい文字起こしの3行を送信しました' },
  /** The answer's progress text. */
  phases: {
    sending: '送信しています…',
    waiting: '最初の応答を待っています…',
    thinking: '考え中…',
    writing: '作成中…',
  },
  /** "1.4 s": the app's duration format. {n} is the number of seconds. */
  seconds: '{n}秒',
  /** "1.4 s · first words 0.7 s" (AIResponsePanel.tsx). */
  timing: '{total} · 最初の応答 {first}',

  // ── Accessible names ──
  aria: {
    group: 'サンプルの会話。NexQのオーバーレイを再現したものです',
    transcript: '文字起こし',
    questions: '検出された質問の一覧',
    answer: 'AIの回答',
    sourcesNext: '次の回答に使う個人ソース',
    sourcesThis: 'この回答に使った個人ソース',
    services: 'サービス',
    /** Read as the overlay's description while the first moment is on. */
    keys: 'Spaceキーで回答し、1～5のキーでほかのアクションを選びます。',
    stillQuestion: '検出された質問',
    stillActions: 'アクションと文字起こしの範囲',
    stillAnswer: 'ノートとツールを使った回答',
    activity: '回答が個人ソースに対して行ったこと',
    sourcesUsed: '使用したソース',
    /** A mode button when its label and name are the same: "Assist, key Space". */
    modeKey: '{name}、キー {key}',
    /** ... and when they differ: "Say, What to say, key 1". */
    modeKeyLong: '{label}、{name}、キー {key}',
  },

  // ── The "Hide from screen share" demo ──
  slide: {
    title: 'デザインシステムの事例',
    item1: '140画面を監査',
    item2: 'ページより先にトークン',
    item3: '6週間で出荷',
  },
  panes: { yours: 'あなたの画面', theirs: '相手に見える画面' },
};

// ─── after ───
// "Everything is still there afterwards": the past-meeting view. The app words (tab names, Summary, Actions, AI Log, "Ask about this
// meeting…") must equal that language's app catalog strings. The meeting is the same made-up interview as the demo above.
const after = {
  /** {duration} is the length of the meeting ("47:12"). */
  eyebrow: '{duration}のあと',
  title: '通話のあとも、すべて残っています。',
  lede1: 'Danaさんとの面接は{duration}で終わりますが、作業はまだ終わりません。NexQは、文字起こしと連動する録音と、本来なら手で書くはずのノートを残します。',
  /** Two links: workspace chat and memory (the guides). */
  lede2: '3.0からは、会議にライブノート用の「ノート」タブが加わり、ワークスペースもその会議を覚えています。<a:chat>ワークスペースチャット</a>で、ワークスペースのすべての会議にまたがって質問でき、<a:memory>記憶</a>には、その元になった場面へのリンクが付きます。',
  lede3: 'NexQは、話された内容から会議の名前も付けます。名前は変更でき、あなたが入力したタイトルは決して書き換えられません。会議が終わると、あなたが選んだフォルダーに、Markdown、SRT、WebVTT、JSONのいずれかでコピーを保存することもできます。',
  lede4: 'スマートフォンなど別のアプリで録音したものも会議にできます。ファイルをNexQにドロップするだけで、文字起こし、要約、検索が付きます。別のエンジンでもう一度文字起こしすると、すべてのバージョンが残るので、2つを単語単位で比べられます。行を編集しても元の行はそばに残り、その行には印が付いて、元に戻すボタンもあります。「統計」ビューでは、時間の合計、誰が話したか、各側の話す速さ、完了したアクションアイテムの数を、あなたのコンピューター上で集計します。',
  lede5: 'AIモデルを設定してあると、NexQは会議が終わった30秒後に、その会議の要約を1つ書き始めます。その間に、その会議をAIに使わせない設定にできます。とても短い会議や、AIに使わせない会議には要約は作られず、自動要約はオフにもできます。「話者を区別」がオンなら、相手側の声は「話者」タブに、それぞれ別の話者として表示されます。',
  lede6: 'すでにある会議にも、話者を付けられます。「名前を付けた人を認識」がオンなら、「話者」タブで「人を認識」を押すと、NexQはコンピューター上で保存済みの録音を聞き取り、声を区別して、結果を新しいバージョンとして保存するので、最初の文字起こしは残ります。そのあと誰が誰だと考えているかを表示し、「名前を保存」を押すまで何も保存しません。「話者を区別」がオンで、音声モデルがダウンロード済みで、文字起こしに話者がない場合は、取り込みのあとに話者の検出が自動でも始まります。NexQは、以前に聞いた話者の名前を表示したり、「John？」のように名前を提案して、あなたに確認を求めたりもできます。記憶の提案は、会議リストの右クリックメニューから始められ、自動で実行しても何も追加されなかったときは、「記憶」セクションにその理由が表示されます。',

  /** The window. */
  windowLabel: 'サンプルの過去の会議。Danaさんとのデザイナー面接、47分12秒。上のデモと同じ、作り話の面接です。',
  /** "2h ago" as the app writes it, then {duration} (the length) and {n} (the number of transcript segments). */
  meta: '2時間前 · {duration} · {n}個のセグメント',
  tabsLabel: '会議のビュー',
  tabs: {
    transcript: '文字起こし',
    summary: '要約',
    ask: '質問',
    ai: 'AIログ',
    actions: 'アクション',
    bookmarks: 'ブックマーク',
  },
  transcriptLabel: '文字起こしの行。上下の矢印キーで行を移動できます。',
  /** The accessible name of a transcript line: "8:30 Dana: text". */
  lineLabel: '{time} {who}：{text}',
  who: { you: '自分', dana: 'Dana' },
  /** Transcript lines that are not on screen in the demo above (the first is You at 0:49, then the end of the call). */
  lines: {
    design: 'リデザインの前に、デザインシステムを出荷しました。最初に2週間かかりましたが、その後はどの画面も数日で作れました。',
    wrapUp: '私からは以上です。終わる前に、何か質問はありますか？',
    roadmap: 'はい、チームのロードマップについてです。2次面接でお聞きしてもいいですか？',
    invite: 'もちろんです。CTOとの面接の招待は、明日送りますね。',
  },
  topics: {
    intro: '自己紹介とトレードオフ',
    engineering: 'エンジニアリングとの協働',
    dashboard: 'ダッシュボードの速さ',
    secondRound: '2次面接',
  },
  bookmarks: {
    tradeoff: '一番難しかったトレードオフ：先にデザインシステム',
    dashboard: '50個のグラフがある遅いダッシュボード',
    secondRound: '来週のCTOとの2次面接',
  },
  actions: {
    offer: 'Danaさんに、火曜日の午後2時以降か木曜日の午前中を伝える',
    roadmap: '2次面接で、チームのロードマップについて聞く',
    invite: 'CTOとの面接の招待を送る',
    /** Read aloud after a ticked action. */
    done: '（完了）',
    /** The button that jumps to a moment: "Jump to 8:13". */
    jump: '{time}に移動',
  },
  summary: {
    p1: 'デザインチームの採用を担当するDanaさんとのデザイナー面接です。直近のプロジェクトで一番難しかったトレードオフ、エンジニアとの協働の仕方、遅いダッシュボードを速く感じさせる方法について話しました。Danaさんから、来週CTOとの2次面接をお願いされました。',
    keyPoints: '要点',
    k1: '一番難しかったトレードオフ：リデザインより先にデザインシステム。2週間遅れましたが、その後は1画面あたり数日。',
    k2: '初日からエンジニアとペアで作業する。',
    k3: '遅いダッシュボード：まず役に立つ情報を見せ、そのあとでグラフを順次表示する。',
    k4: '来週のCTOとの2次面接：火曜日の午後2時以降か、木曜日の午前中。',
    k5: 'ロードマップに関する質問は、その2次面接まで取っておく。',
  },
  ask: {
    question: '2次面接について、Danaさんは何と言っていましたか？',
    answer: '来週、CTOとの2次面接ができるかどうかを聞かれました。',
    a1: 'あなたは、火曜日の午後2時以降か木曜日の午前中を伝えました。',
    a2: '彼女は、CTOとの面接の招待を明日送ってくれます。',
    a3: 'あなたは、その面接でチームのロードマップを取り上げたいと伝えました。',
    placeholder: 'この会議について質問…',
  },
  log: {
    summaryLabel: '要約',
    summaryTitle: '会議の要約',
    actionsLabel: 'アクション',
    actionsTitle: 'アクションアイテム',
    askGroup: 'この会議に質問',
    askLabel: '会議に質問',
    askTitle: '2次面接について、Danaさんは何と言っていましたか？',
  },
  /** The player bar. */
  play: '再生',
  pause: '一時停止',
  position: '再生位置',
  /** The slider's value: "8:30 of 47:12". */
  positionValue: '{total}のうち{now}',
  caption: '上のデモと同じ、作り話の面接です。ここでは音は出ません。再生位置が速く進むので、文字起こしがそれに付いていく様子を見られます。緑の線は話題の切り替わり、黄色の点はブックマークです。',
  /** The list beside the window: each item opens the tab it is about. */
  features: {
    transcript: { title: '文字起こしと連動する録音', text: '行をクリックすると、その場面に移動します。波形をドラッグすると、文字起こしもいっしょにスクロールします。新しい録音では、「自分」と「相手」が別々のトラックに保存され、再生は1つにミックスされます。' },
    summary: { title: '要約', text: 'AIプロバイダーを設定してあれば、会議が終わってすぐに書かれます。自分で生成することもできます。' },
    actions: { title: 'アクションアイテム', text: '会話から、誰の担当かとともに抜き出されます。済んだものはチェックを付けます。' },
    bookmarks: { title: 'ブックマークと話題のセクション', text: '場面に自分で印を付けることも、AIに提案させることもできます。波形の緑の線は、話題が変わった場所です。' },
    ask: { title: '過去の会議に質問', text: '会議とチャットします。質問と回答は、その会議といっしょに保存されます。' },
    ai: { title: 'AI呼び出しログ', text: 'すべてのプロンプトと、その回答を、所要時間、トークン数、使ったモデルとともに記録します。あなたが質問した回答だけでなく、要約やアクションアイテムも記録されます。' },
  },
};

// ─── hotkeys ───
// What each shortcut does, by the ids in data/site.ts HOTKEYS. The keys themselves are not translated.
// Verified against docs/user-guide/keyboard-shortcuts.md. The action names match the overlay buttons (overlay.modes).
const hotkeys = {
  /** Between the two keys of a pair: "Ctrl or ⌘" (Windows or Mac). */
  or: 'または',
  meeting: { action: '会議の開始と終了' },
  overlay: { action: 'オーバーレイとダッシュボードの切り替え' },
  assistAny: { action: 'どのアプリからでもアシスト', note: 'NexQに切り替えずに回答します。' },
  hide: { action: '画面共有で非表示' },
  capture: { action: '画面をキャプチャして質問に追加', note: 'Claudeサブスクリプションのみ。' },
  assist: { action: 'アシスト' },
  whatToSay: { action: '発言案' },
  shorten: { action: '短くする' },
  followUp: { action: '追加質問' },
  recap: { action: '振り返り' },
  ask: { action: '質問する' },
};

// ─── workspaces ───
// Components/Workspaces.astro. Facts and sources: see the comment at the top of that component.
// Markup: <strong>, and links as <a:name> (the URL comes from the component).
const workspaces = {
  eyebrow: '00:00の前に',
  title: '顧客ごとに、ワークスペースを。',
  lede: '1つの顧客、授業、プロジェクトの会議、ファイル、ノートを1か所にまとめ、他のものとは分けて保管します。NexQはワークスペースの画面から始まり、通話は、あなたが選んだワークスペースか、既定のワークスペースで始まります。',
  frame: {
    alt: '「Acme renewal」というNexQのワークスペース。左にワークスペースの一覧と22件の会議、中央に回答と出典のあるチャット、右にライブラリ、指示、話すポイント、記憶があります。',
    caption: 'NexQ 3.0のワークスペース。デモ用の架空のデータです。',
  },
  lead: {
    facts: [
      'ワークスペースごとに、専用の<strong>会議、チャット、ライブラリ、指示、話すポイント、記憶、語彙</strong>があります。ワークスペースにはそれぞれ専用の波形マークがあり、会議は1本のバーで表され、バーが高いほど長い会議です。',
      '会議やチャットが読むのは、自分のワークスペースだけです。「全般」や別のワークスペースは、あなたが選んだときだけ読みます。<strong>分離する</strong>をオンにすると、そのワークスペースを双方向で切り離せます。',
      '2.xからの更新ですか？ 会議とファイルは「全般」に入り、NexQは古いデータベースのコピーを14日間保管します。',
    ],
    link: 'ワークスペースの仕組み',
  },
  chat: {
    title: 'ワークスペース全体に質問する。',
    intro: 'ワークスペースの会議、ドキュメント、フォルダーにまたがって質問できます。どの回答にも出典が付き、クリックすると、その元になった場面で会議が開きます。',
    facts: [
      'コンテキストのビューには、質問する前から、次の回答が見られるものと、検索しただけのものが表示されます。',
      'ツールを呼び出せるモデルは、読み取り専用のツールで自分でさらに調べ、その手順はすべて表示されます。ClaudeやChatGPTのプランは、会議とフォルダーを自分で読みます。他のモデルには、先に追加の検索語が渡されます。',
      '「軽量」「バランス」「徹底」で、渡す資料の量を決めます。使える枠はモデルのウィンドウに合わせて決まり、その60パーセントを超えることはありません。',
      '何かを変更しうるツールは、先に確認を求めます。<strong>1回だけ許可</strong>か<strong>拒否</strong>のどちらかです。「常に許可」はありません。',
    ],
    link: 'ワークスペースチャットとコンテキストのビュー',
    alt: 'コンテキストのビューを開いたワークスペースチャット。次の回答が見る項目ごとにバーがあり、指示と記憶、会議、ドキュメント、フォルダー、会話に分かれています。',
  },
  talking: {
    title: '声に付いてくるノート。',
    intro: '話すポイントを一度書いておけば、会議のウィンドウで読めます。<strong>手動</strong>、<strong>自動</strong>、<strong>自分の声</strong>から選べます。「自分の声」は、あなたが話すのに合わせて、いまの位置までスクロールします。',
    facts: [
      'あなた側の音声だけを、PC上で聞き取るので、そのためのAIリクエストは発生しません。',
      '話した行にはチェックが付きます。<strong>移動</strong>は、いま話していそうなポイントを提案し、クリックするのはあなたです。',
      '精度は、音声認識エンジンの文字起こしの質しだいです。意味ではなく言葉を照らし合わせるので、手動にいつでも切り替えられるようにしておいてください。',
    ],
    link: '話すポイントと「自分の声」',
    alt: '「発表者」レイアウトの会議ウィンドウ。「自分の声」モードの話すポイントが、話すそばからチェックされていき、横には「ナレッジ」と「ツール」のピルを備えたアシスタントがあります。',
  },
  notes: {
    title: '話しながら、ノートとブリーフィングを。',
    intro: '<strong>ライブノート</strong>は、トピック、決定、タスク、質問をきれいな1ページにまとめます。<strong>ブリーフィング</strong>は、そのトピックについてワークスペースがすでに知っていることを、事実ごとに出典を付けて、短い1枚にまとめます。',
    facts: [
      'どちらも、オンにするまでオフです。それぞれ専用のモデルで動き、会議ごとに上限があります。',
      'ブリーフィングは、新しいうちはライブの回答にも使われます。「振り返り」と「追加質問」には、ノートの短いアウトラインも付きます。',
      'ノートの行はどれも編集できます。NexQは、あなたが編集した行や固定した行を、上書きすることはありません。',
    ],
    link: 'ライブノートとブリーフィング',
    altNotes: '「ノート」レイアウトの会議ウィンドウ。アシスタントの上に文字起こしがあり、右にはトピック、決定、タスク、質問を載せたライブノートがあります。',
    altBrief: 'ブリーフィングのパネル。話し合っているトピックと、ワークスペースからの3つの事実があり、それぞれに元のドキュメントや会議を示すチップが付いています。',
  },
  memory: {
    title: '記憶と、通話で使えるライブラリ。',
    intro: '<strong>記憶</strong>には、人物、決定、未解決の項目、事実、好みを保存します。NexQが会議のあとに提案でき、それぞれ元になった場面へのリンクが付きますが、保存するまで何も残りません。',
    facts: [
      '<strong>ライブラリ</strong>には、ドキュメント、ノート、フォルダー、ツールを置きます。フォルダーは自動で読み込まれ、最新の状態に保たれます。',
      '会議中は、<strong>ナレッジ</strong>と<strong>ツール</strong>のピルで、回答がワークスペースのどれを使えるかを決めます。ナレッジは最初からオン、ツールは最初はオフで、オフのピルは、その種類のものをすべて使わせません。',
      '検索とインデックスはあなたのPC上で行われます。選んだモデルに送られるのは、回答が使ったものだけです。',
    ],
    linkMemory: '記憶',
    linkLibrary: 'ライブラリ、ナレッジ、ツール',
    altLibrary: 'ワークスペースのライブラリ。固定された契約書、ノート、アンケート、540ファイルをインデックスしたノートフォルダー、接続済みのツールが並んでいます。',
    altMemory: 'ワークスペースの「記憶」セクション。人物、決定、未解決の項目、事実、好みがあり、「会議の後に提案する」がオンになっています。',
  },
  more: 'ユーザーガイドには、さらにこんな内容があります。<a:layout>会議ウィンドウの配置</a>と、<a:workspaces>ワークスペースでできることのすべて</a>です。',
};

// ─── madeFor ───
// Components/MadeFor.astro. Facts and sources: see the comment at the top of that component.
// Markup: <kbd> (rendered with the .kbd style), and links as <a:name> (the URL comes from the component).
const madeFor = {
  title: 'あなたの通話のために。',
  lede: '通話の前にシナリオを選びます。AIのライブ回答と、会議後に書かれる要約の形が決まります。',
  // The scenario names, by id (ids live in data/site.ts SCENARIOS). Names and purpose: src/lib/scenarios.ts.
  scenarios: {
    interview: '面接',
    meeting: 'チーム会議',
    lecture: '講義',
    webinar: 'ウェビナー',
    custom: 'カスタム',
  },
  // One line per scenario: what NexQ does there.
  details: {
    interview: '読み込んだ履歴書とノートを使って各質問への回答を手伝い、フォローアップも記録します。要約には、すべての質問がその回答とともに並びます。',
    meeting: '決定事項、アクションアイテム、未解決の質問、誰が何を言ったかを追跡するので、リストを持って会議を終えられます。',
    lecture: '重要な概念、定義、例、出た質問を抜き出し、あとで復習できる学習ノートにまとめます。',
    webinar: '見ている間に、発表の要点と参加者のQ&Aを記録し、最後に持ち帰れる要点をまとめます。',
    custom: 'AIのライブ回答と要約のための指示を自分で書き、どの会議でもそのシナリオを選べます。2.32の新機能です。',
  },
  readGuide: 'ガイドを読む',
  /** Read by screen readers after "Read the guide": "Read the guide for Interview". */
  readGuideFor: '（{name}）',
  detect: {
    label: '通話の検出',
    title: 'Zoom、Teams、Meet、Webexなどで、NexQの開始を提案します',
    p1: '通話アプリがマイクを使い始めると、開始するかどうかを尋ねる小さなプロンプトが表示されます。<kbd>Enter</kbd>で開始、<kbd>Esc</kbd>で閉じます。アプリごとに、確認せずにNexQを開始する設定や、まったく尋ねない設定も選べます。「会議を開始しました」のピルには最初の1分間は「元に戻す」が付き、通話が終わると、キャンセルできる30秒のカウントダウンのあと、会議も終了します。',
    p2: 'NexQは既定で3秒ごとに確認しますが、会議が始まる前に音声を聞くことはありません。読み取るのは、どのアプリがマイクを開いているかと、そのアプリのウィンドウのタイトルだけです。GoTo、RingCentral、Whereby、Jitsiも検出します。Slackのハドル、Discord、WhatsApp、Gather、Elementはオンにできます。Windows、macOS 14以降、Linuxで動作します。Linuxでは、ブラウザーで何を検出できるかは、デスクトップ環境によって異なります。',
    p3: 'GoogleカレンダーやOutlookのカレンダーリンクを追加すると、予定の近くで始めた会議にその予定のタイトルが付きます。ホーム画面には次の会議が「参加」ボタンつきで表示されます。NexQはカレンダーを読み取るだけで、どこにもサインインしません。',
    linkDetection: '通話の検出の仕組み',
    linkCalendar: 'カレンダーを追加する',
  },
};

// ─── compare ───
// Components/Compare.astro. src: README.md "How NexQ compares". Competitor cells: each vendor's own pages, read on 24 Nov 2026.
// Vendor names (Otter.ai, Granola, Krisp) and the NexQ counts are facts and are passed in as {a} {b} {c} {nexq} {stt} {llm}.
const compare = {
  title: '通話のために、サブスクリプションはいりません。',
  lede: '{a}、{b}、{c}はどれも専用のエンジンが付属しています。NexQでは、音声認識とAIのプロバイダーを自分で選べ、すべてを自分のコンピューター上で動かすこともできます。',
  regionLabel: '{nexq}と{a}、{b}、{c}の比較',
  caption: '2026年11月に確認',
  featureHeader: '機能',
  yes: 'はい',
  no: 'いいえ',
  note: '競合の情報は、2026年11月24日時点の各社の公式ページによるもので、時間とともに変わるため、各社の公式ページで確認してください。NexQの「完全ローカルで使える」は、オンデバイスの音声認識エンジンとローカルモデルを選ぶことを指します。',
  // Row labels, in table order.
  rows: {
    price: '価格',
    openSource: 'オープンソース',
    noBot: '会議ボットなしで使える',
    local: '完全ローカルで使える',
    providers: '音声認識エンジン / AIプロバイダー',
    localLlm: 'ローカルLLM',
    documents: '自分のドキュメントをコンテキストにできる',
  },
  // Cells that are words, not Yes/No. Which cell of which row uses which is set in the component.
  cells: {
    free: '無料',
    freePlan: '無料プランあり、その後は有料',
    freeTrial: '無料トライアル、その後は有料',
    desktopApp: 'デスクトップアプリ',
    paidPlan: '有料プラン',
    fixed: '固定',
    aiFromList: '一覧から選ぶAI',
    connectors: 'コネクター',
    inChat: 'チャット内',
  },
};

// ─── demo ───
// Components/Demo.astro and scripts/demo-video.ts (the script reads the labels from data attributes).
const demo = {
  title: '実際のアプリが、通話で動くところを。',
  // {version} is the app version the video was recorded on.
  lede: 'v{version}のNexQに内蔵されたデモモードが、台本どおりの面接を再生しています。回答は読みやすいようにゆっくり表示され、録画に音声はありません。',
  /** The play button. */
  play: 'デモ動画を再生（音声なし）',
  /** The player once it is playing. */
  videoLabel: 'NexQのデモモード。台本どおりの会話です。音声なし。',
};

// ─── ai ───
// "Your AI, your call" (#ai). Facts the section also shows (provider names, model names Haiku and Sonnet, counts) come from data/site.ts
// and the component. Where a source note exists it is in the header comment of components/YourAI.astro.
const ai = {
  title: 'あなたのAIは、あなたが決める。',
  lede: 'NexQは、音声認識エンジンもモデルも勝手には選びません。あなたとプロバイダーの間に入ることもありません。言葉をどこに送るかは、あなたが決めます。',
  counts: {
    stt: '音声認識エンジン{n}種類',
    llm: 'AIプロバイダー{n}種類',
    translation: '翻訳プロバイダー{n}種類',
  },

  /** The dial that switches between the three panels. */
  dialLabel: '言葉の行き先',
  /** Heading of one panel. {position} is that position's `labelInline`. */
  panelTitle: '言葉の行き先：{position}',
  /** aria-label of the data path figure. {position} is `labelInline`, {verdict} the position's verdict. */
  flowLabel: 'データの経路、{position}：{verdict}',
  /** "7 of 13" next to a list title: how many of the engines or providers belong in this position. */
  rowCount: '{total}のうち{n}',

  positions: {
    local: {
      label: 'すべてこのコンピューターで',
      /** The label inside a sentence (lowercase in English). */
      labelInline: 'すべてこのコンピューターで',
      tag: 'ここにとどまる',
      verdict: '音声も言葉も、このコンピューターの外には出ません。',
      detail:
        'モデルを一度ダウンロードすれば、すべてオフラインで動きます。モデル一覧には、各モデルのライセンス、対応言語、公表されている精度が表示され、お使いのPCでの処理時間も測れます。',
      speechNode: { title: '音声認識エンジン', sub: 'このコンピューター上' },
      aiNode: { title: 'AIモデル', sub: 'このコンピューター上' },
    },
    keys: {
      label: 'ご自身のクラウドキー',
      labelInline: 'ご自身のクラウドキー',
      tag: 'キーはご自身で用意',
      verdict: '各プロバイダーには、あなたが送ったものだけが届き、請求も直接届きます。',
      detail:
        '音声は音声認識のプロバイダーへ、文字起こしのテキストはAIプロバイダーへ送られます。自由に組み合わせられます。オンデバイスの音声認識エンジンとクラウドのAIを組み合わせれば、音声は手元にとどまります。キーはシステムの保管庫に保存されます。',
      speechNode: { title: '音声認識エンジン', sub: '外に出る：音声認識のプロバイダー' },
      aiNode: { title: 'AIプロバイダー', sub: '外に出る：AIプロバイダー' },
    },
    plan: {
      label: 'ご自身のAIプラン',
      labelInline: 'ご自身のAIプラン',
      tag: 'NexQにキーは不要',
      verdict: 'テキストは、プロバイダー自身のツールを通じて、あなたのアカウントで送られます。',
      detail:
        'Claude、ChatGPT、またはOpenCodeで使っているプロバイダーです。音声認識エンジンは自由に選べるので、音声を手元にとどめたいなら、オンデバイスのままにしておきます。サインインは、各プロバイダー自身のツールの中で行います。',
      speechNode: { title: '音声認識エンジン', sub: '選んだもの。このコンピューターかクラウド' },
      aiNode: { title: 'ご自身のプラン', sub: '外に出る：プロバイダー（専用のCLI経由）' },
    },
  },

  /** The data path figure. */
  flow: {
    microphone: 'あなたのマイク',
    theirAudio: '相手の音声',
    audio: '音声',
    text: 'テキスト',
    answer: '回答',
    youTitle: '自分',
    youSub: 'オーバーレイ、このコンピューター上',
  },

  rows: {
    speech: '音声認識',
    ai: 'AI',
    translation: '翻訳',
  },
  /** The speech row of "Your AI plan": any engine will do. */
  anySpeech: { name: 'どの音声認識エンジンでも可', note: 'このコンピューター上でもクラウドでも' },

  /** Short notes shown next to a provider's name in the lists, keyed by the provider's exact name (the long ones are providers.notes). */
  shortNotes: {
    Parakeet: 'Orukeetを含む',
    GigaAM: 'ロシア語と英語',
    'ORT Streaming': 'NemotronとCohere Transcribeを含む',
    'Whisper.cpp': '録音のみ',
    'Windows Speech': 'キー不要だがオンライン、Windows、自分のマイクのみ',
    'Web Speech': 'キー不要だがクラウド、自分のマイクのみ',
    'Whisper API': 'OpenAIまたは自前のサーバー',
    'Azure MAI Streaming': 'パブリックプレビュー',
    'Custom endpoint': 'OpenAI互換のあらゆるサーバー',
    'OPUS-MT': 'オフラインのモデル、一度ダウンロード',
    'Your AI provider': '設定済みのどれでも',
    'Claude subscription': 'ProまたはMax、APIキー不要',
    'Codex subscription': 'ChatGPTプラン、APIキー不要',
    OpenCode: 'OpenCodeのアカウント、Windows、ベータ版',
  },

  /** Claude subscription spotlight. Facts: docs/user-guide/claude-subscription.md (see the component header). */
  claude: {
    label: 'Claudeプランを詳しく',
    title: 'すでにClaudeの料金を払っていますか？ それを使えます。',
    intro: 'ProまたはMaxを、PC上の公式Claude Codeコマンドラインツール経由で使います。APIキーは不要です。',
    beta: 'ベータ',
    /** The big figure, as drawn (hidden from screen readers) and as read aloud. */
    statShort: '<1秒',
    statSpoken: '1秒未満',
    statLabel: '思考をオフにした場合（高速の既定）に、最初の応答が返るまでの、通常の時間',
    guideLink: 'Claudeサブスクリプションのガイド',
    providersLink: 'プロバイダーの選び方',
    tableCaption: 'Claudeサブスクリプションの高速と高精度の既定値',
    tiers: {
      fast: '高速',
      deep: '高精度',
      usedFor: '用途',
      model: 'モデル',
      effort: '思考レベル',
      thinking: '思考',
      fastFor: 'ライブの回答：アシスト、発言案、短くする、追加質問、質問する',
      deepFor: '振り返り、要約、アクションアイテム、この会議に質問',
      fastEffort: '低',
      deepEffort: '中',
      fastThinking: 'オフ',
      deepThinking: 'オン',
    },
    /** {models} is the list of model names, as written. */
    tiersNote: '既定値です。どちらの段階でも、好きなモデル（{models}）と、より高い思考レベルを選べますが、そのぶん回答は遅くなります。',
    spec: {
      signIn: { label: 'サインイン', text: 'Claude自身のツールの中で行います。NexQが認証情報を見ることはありません。' },
      sessions: { label: 'セッション', text: '会議ごとに起動したままにします。最初のリクエストのあとは、NexQは新しい文字起こしだけを送ります。' },
      thinking: { label: '思考', text: 'ここでは段階ごとのスイッチです。他のすべてのプロバイダーには、それぞれ自動、オフ、低、高があります。' },
      numbers: { label: '数値', text: 'リクエストごとの実際のトークン数、コスト、時間を、Claudeの報告どおりに表示します。コストはプランに含まれるため、推定値です。' },
      reach: { label: 'アクセス範囲', text: 'ツールはオフで、空の専用フォルダー内で動きます。例外は、あなたが追加したノートフォルダーとツールです。' },
      fallback: { label: '代替', text: 'Claudeが使えないときは、NexQはあなたが選んだプロバイダーで回答し、Claudeが復旧すると切り替えて戻します。' },
    },
  },

  /** "Other AI apps": the MCP server that comes with NexQ (docs/user-guide/other-ai-apps.md). */
  apps: {
    label: '他のAIアプリ',
    title: 'Claude Desktopに、会議について聞く。',
    intro:
      'Claude Desktop、Claude Code、Cursor、Codex、OpenCodeが、NexQに付属する小さなMCPサーバーを通じて、会議を検索し、要約と文字起こしを読めます。「先週、価格について何を決めたっけ？」',
    link: '他のAIアプリでNexQを使う',
    spec: {
      off: { label: 'オフ', text: '設定でオンにするまで無効です。オフにすれば、すぐにアクセスを遮断します。' },
      readOnly: { label: '読み取り専用', text: '他のアプリは、会議の一覧、検索、読み取りができます。変更、追加、削除はできません。' },
      closed: { label: '閉じていても', text: '保存済みの会議を読むので、NexQを起動しておく必要はありません。' },
      workspaces: { label: 'ワークスペース', text: 'すべて、または選んだものだけ。他のワークスペースは、検索にも表示されません。' },
      setup: { label: 'セットアップ', text: '確認すると、NexQがそのアプリの設定に自分自身を追加し、先に日付付きのファイルのコピーを保存します。' },
      reach: { label: 'アクセス範囲', text: 'アプリが読んだ内容は、そのアプリとのチャットの一部になり、そのアプリ自身のAIサービスに送られます。NexQ自身は何も送りません。' },
    },
  },
};

// ─── providers ───
// What each provider is, in one sentence, keyed by the provider's exact name in src/data/site.ts (names are not translated).
// Only providers with something to say have a note. The Your AI section shows the short versions (ai.shortNotes).
const providers = {
  notes: {
    stt: {
    'Parakeet': '25のヨーロッパ言語に対応する多言語モデルのOrukeetを含みます。',
    'ORT Streaming': 'ストリーミングのNemotron（英語、または28言語）とCohere Transcribe 2 Nano（14言語）を含みます。',
    'Whisper.cpp': '録音の文字起こし専用で、ライブの通話には使えません。',
    'GigaAM': 'ロシア語と英語のストリーミング。',
    'Windows Speech': 'キーは不要ですが、音声はMicrosoftのオンライン音声認識サービスに送られます。Windowsのみで、自分側（マイク）だけです。',
    'Web Speech': 'キーは不要ですが、音声はクラウドサービスに送られます。自分側（マイク）だけです。',
    'Whisper API': 'OpenAI、またはOpenAI互換の自前サーバー（たとえば、お使いのマシン上のfaster-whisper）。',
    'Azure MAI Streaming': 'Microsoft MAI-Transcribe-2-Streamingによるライブの文字起こし（パブリックプレビュー）。',
    },
    llm: {
    'Custom endpoint': 'OpenAI互換のあらゆるサーバー。',
    'Claude subscription': 'ClaudeのProまたはMaxプラン。APIキー不要。',
    'Codex subscription': 'ChatGPTプランを通じて使うOpenAIのモデル。APIキー不要。',
    'OpenCode': 'ベータ版、Windowsのみ。OpenCodeにすでに渡してあるプロバイダーのアカウントまたはキーを、選んだモデルで使います。会議の内容は何も保持しません。',
    },
    translation: {
    'Your AI provider': 'すでに設定してあるAIプロバイダーを、そのまま使います。',
    'OPUS-MT': '一度ダウンロードして使う、オフラインのモデル。',
    },
  },
};

// ─── privacy ───
// #privacy. Each row's lead word (k), headline (h) and paragraph (p); the link rows add the link text.
// The claims and their sources are listed at the top of components/Privacy.astro.
const privacy = {
  title: 'コンピューターの外に出るものは、あなたが決める。',
  lede: '通話はあなたのものです。コードは公開されているので、私たちの言葉を信じなくても、自分で確かめられます。',
  note: '通話の相手には、文字起こししていることを伝えてください。多くの地域で義務づけられています。',
  rows: {
    capture: {
      k: '取り込み',
      h: '通話に、ボットはいません。',
      p: 'NexQは、あなた自身のデバイス上で、マイクとシステム音声から音声を取り込みます。会議に誰かが追加されることはないので、どの会議アプリでも使えます。Windows 11では、PCが再生するすべての音の代わりに、1つのアプリから相手側の音声を取り込めます。',
    },
    choice: {
      k: '選択',
      h: '言葉の行き先は、あなたが決めます。',
      p: '新規インストールは、あなたのコンピューター上で始まります。両側ともParakeetで、あなたが操作しない限り、オンラインのサービスには何も送られません。Deepgramなどのオンラインのエンジンを選べば、音声はそのプロバイダーに送られます。両側をオンデバイスのエンジンにして、回答をOllamaやLM Studioで書けば、音声も言葉もコンピューターの外に出ません。追加した録音がクラウドに送られるのは、その録音にクラウドのエンジンを選んだときだけです。',
      link: 'ローカルで使い続ける方法',
    },
    speakers: {
      k: '話者',
      h: '話者の区別は、あなたのPC上で。',
      p: '「話者を区別」は、オンにするまでオフです。Deepgram Novaなら、エンジン自身が相手側の人を区別して名前を付けます。Web SpeechとWindows Speechを除く他のすべてのエンジンでは、28 MBの音声モデル（CAM++）があなたのPC上で処理し、声を区別するために、何かが外へ送られることはありません。「このPCのみ」は、話者の区別のためにオンラインのサービスを使うことは決してありません。すでにある会議でも、保存済みの録音から、あなたのPC上で同じことが行われます。選んだ音声認識エンジンは別の話で、オンラインのエンジンは、文字起こしを書くために、引き続き音声を受け取ります。',
    },
    people: {
      k: '人物',
      h: '名前を付けた声は、あなたのPCに残ります。',
      p: '「名前を付けた人を認識」は、オンにするまでオフです。オンにすると、NexQは名前を付けた人ごとに声紋を保存し、のちの会議でその人の名前を表示したり、確認用の名前を提案したりできます。声紋は数値の並びであり、録音ではないので、再生できません。保存先はあなたのPCで、Deepgram、AIモデル、その他のどこにも送られず、エクスポート、検索、チャット、MCPサーバーにも含まれません。PC上にあるNexQのデータベースの安全用コピーにも、声紋は含まれます。誰かを削除するには、「設定 → 話者と人物」の「人物」を使います。「削除」は1人とその声紋を削除し、「全員を削除」はすべてを削除します。会議を削除すると、その会議が持つ声紋も削除されますが、その会議からその人が学習した内容は、その人を削除するまで残ります。エンジンがDeepgramの場合も、文字起こしのために音声はDeepgramに届き、PC上の音声モデルは、その話者をあなたが名前を付けた人と照合するだけです。',
    },
    private: {
      k: '非公開',
      h: '会議を、AIに使わせない。',
      p: 'どの会議でもこれをオンにすると、その会議が、勝手にAIモデルへ送られることはなくなります。AIが必要な操作を始めるときは、先にNexQが確認します。ワークスペースチャットと自動の要約は、その会議を使いません。会議の終了後にオンにすることもでき、自動の要約、タイトル、記憶の提案は、その会議を読むまでに30秒待ちます。',
    },
    storage: {
      k: '保存',
      h: 'あなたのマシンに保存します。',
      p: '会議、文字起こし、録音、モデル、記憶、検索インデックスは、コンピューター上のローカルのデータベースとフォルダーにあります。NexQのクラウドはなく、アカウントも不要です。録音と文字起こしの保存期間は、1日から無期限まで選べ、期間を選ばない限り何も削除されません。',
    },
    network: {
      k: 'ネットワーク',
      h: 'プロキシの内側でも動きます。',
      p: 'プロキシが必要なネットワークでは、NexQはシステムのプロキシ、または入力したプロキシを使えます。AI、音声認識、翻訳のサービス、更新のダウンロード、NexQが起動するサブスクリプションのツールが対象です。あなたのコンピューター上のOllamaとLM Studioは、プロキシを通りません。Web SpeechとAzure MAI Streamingは、NexQでの選択にかかわらず、Windowsのプロキシ設定にだけ従います。',
    },
    workspaces: {
      k: 'ワークスペース',
      h: 'ワークスペースが、資料を分けて保ちます。',
      p: '会議やチャットが読むのは、自分のワークスペースだけで、「全般」や別のワークスペースは、あなたが選んだときだけです。「分離する」をオンにすると、そのワークスペースを双方向で切り離せます。検索とインデックスはコンピューター上で行われ、選んだモデルに送られるのは、回答が使ったものだけです。ライブノートとブリーフィングは、オンにするまでオフで、それぞれに選んだモデルへ文字起こしを送ります。',
      link: 'ワークスペースが分けて保つ仕組み',
    },
    keys: {
      k: 'キー',
      h: 'キーは、システムの保管庫に。',
      p: 'APIキーと、個人ソースの認証情報は、Windowsの資格情報マネージャー、macOSのキーチェーン、またはLinuxのSecret Serviceに保存されます。NexQの設定ファイルに書き込まれることはありません。',
    },
    updates: {
      k: '更新',
      h: '署名つきの更新、検証済みのモデル。',
      p: 'すべての更新は、インストールの前にEd25519の署名で検証されます。更新は静かにダウンロードされ、終了時にインストールされ、会議中に始まることはありません。ダウンロードする内蔵の音声認識モデルは、それぞれSHA-256のチェックサムで検証され、破損したファイルは削除されます。',
    },
    code: {
      k: 'コード',
      h: 'オープンソース、MIT。',
      p: 'コードを読み、このページのあらゆる主張を確かめ、自分でビルドもできます。アカウントも、利用の上限もありません。',
      link: 'GitHubのコード',
    },
    tracking: {
      k: 'トラッキング',
      h: 'トラッキングなし。',
      p: 'NexQにテレメトリーや分析機能はありません。あなたが設定したプロバイダーと、ダウンロードを選んだモデルを除くと、通信先は、更新の確認とリリースノートの表示のためのGitHubだけです。このウェブサイトにも、アクセス解析はありません。',
    },
  },
};

// ─── releases ───
// #releases. Release timeline copy. oneLiners: hand-written one-liner per version ("2.41.0"). A release without one shows its
// first changelog line. Keep each one plain and true to that release's CHANGELOG entry. A language may translate only some
// versions: a missing one falls back to the English line (data/releases.ts oneLinerOf). A key for a version that is not
// in CHANGELOG.md yet is allowed (written before the release); one for a version that never had features fails the build.
const releases = {
  title: 'リリースごとに、固有の声があります。',
  lede: 'NexQは、バージョン番号から波形を描きます。インストーラーと更新ダイアログにも同じ波形が表示されるので、形でリリースを見分けられます。',
  // src: CLAUDE.md "Updater" (silent background download, what's-new dialog, install on quit, never mid-meeting); CHANGELOG.md 2.35.0 "show what's new before installing"
  updates: '更新はバックグラウンドで静かにダウンロードされます。NexQはインストールの前に新機能を表示し、終了時にインストールし、会議の最中には決してインストールしません。',
  count: '{n}件のリリース（新しい順）',
  newer: '新しいリリース',
  older: '古いリリース',
  tablist: 'NexQのリリース',
  current: '現在',
  showAll: '{n}件のリリースをすべて表示',
  showFewer: '表示するリリースを減らす',
  waveLabel: '{version}のリリース波形',
  newIn: 'v{version}の新機能、{date}',
  more: 'ほか{n}件。',
  fullChangelog: '変更履歴の全文',
  oneLiners: {
    // CHANGELOG.md 3.10.0: voice notes (#319), screen capture and call detection on macOS and Linux (#316, #317), the list beside a past meeting (#318).
    '3.10.0': 'どのワークスペースにもメモを声で残せます。画面のキャプチャと通話の検出が、MacとLinuxでも使えるようになりました。',
    // CHANGELOG.md 3.9.0: area picker for screen text and screenshots (#266), workspaces from another, background AI check (#268).
    '3.9.1': 'ライブノートは会議の言語で書かれます。ショートカットに記号、矢印、ページのキーを使えます。',
    '3.9.0': '画面のテキストの読み取りや添付に使う範囲を選べます。別のワークスペースからワークスペースを始められます。AIが応答しないときは通知が出ます。',
    // 3.5.0, written before the release (releases.ts skips it until CHANGELOG.md has 3.5.0). docs/user-guide/audio-setup.md ("Recognize people", "Speakers in a past meeting"),
    // interview-copilot.md (question detection), docs/contributing-question-detection.md.
    '3.5.0': 'NexQが、名前を付けた人を覚え、過去の会議で話者を検出し、6つの言語で質問を捉えます。',
    // CHANGELOG.md 3.4.0 and docs/user-guide/configuration.md (Language), workspace-chat.md, audio-setup.md (Speakers), calendar.md.
    '3.4.0': '8つの言語のNexQ、自分で調べるチャット、PC上での話者の区別、そしてカレンダー。',
    // CHANGELOG.md 3.3.0 (PR #200). 3.2.1 and 3.2.2 only fixed things, so they get no line: the timeline lists releases with new features.
    '3.3.0': '録音から会議を追加でき、文字起こしのバージョンをすべて残せます。NexQが通話に合わせて会議を開始、終了します。',
    // CHANGELOG.md 3.2.0: AI titles, auto-summary that runs, custom vocabulary, proxy support, the MCP server for other AI apps.
    // OpenCode as a CLI agent is in that entry too but is switched off in the 3.2.0 build (src/lib/cliAgents.ts:53), so it is left out.
    '3.2.0': 'タイトルと要約が自動で書かれ、語彙の登録、プロキシ対応、他のAIアプリからの会議の読み取りに対応しました。',
    '3.1.0': '文字起こしの行を選んで、その部分だけについて質問できます。',
    '3.0.0': 'ワークスペース、会議をまたぐチャット、話すポイント、ライブノート、記憶。',
    '2.45.0': 'Claude Codeが古すぎるときのわかりやすい案内と、より安全なCLIの検索。',
    '2.44.0': 'Codexを通じて、ChatGPTのプランを使えます。',
    '2.43.0': 'Whisper APIを、自前の音声認識サーバーに向けられます。',
    '2.42.0': 'Azure MAI Streamingが、音声認識エンジンに加わりました。',
    '2.41.0': 'Claudeの回答で、ノートとツールを使えます。',
    '2.40.0': 'AIプロバイダーごとに、どのくらい考えさせるかを選べます。',
    '2.39.0': '各側の文字起こしの言語を、オーバーレイから切り替えられます。',
    '2.38.0': '各側がそれぞれの言語で話せ、自動検出と、「質問」でのスクリーンショットに対応しました。',
    '2.37.0': 'トレイのアイコンをクリックして、NexQを呼び戻せます。',
    '2.36.0': 'エコーキャンセルに対応し、ステルス機能がタスクバーからも隠れます。',
    '2.35.0': 'NexQ専用のインストーラーと、更新前の新機能の表示。',
    '2.34.0': 'CartesiaやDeepgram Fluxが話者の終了を判断したら、すぐに自動回答が返ります。',
    '2.33.0': '自動回答は既定でオフになり、Cartesiaはミュート中の側には課金されません。',
    '2.32.0': '質問の検出と自動回答が、別の設定になりました。',
    '2.31.0': 'Cartesia ink-2が音声認識エンジンに加わりました。中国語と日本語の質問も検出します。',
    '2.30.0': 'ベトナム語の文字起こし。',
    '2.29.0': 'ショートカット1つで、どのアプリからでもアシストできます。',
    '2.28.0': '音声は入っているのにエンジンが何も返さないときに、警告が出ます。',
    '2.27.0': 'ローテーションするログファイルと、「設定 → バージョン情報」の診断。',
    '2.26.0': 'Windowsで、NexQがZoom、Teams、Meet、Webexの通話に気づいて、開始を提案します。',
    '2.25.0': 'macOSに対応し、NexQが画面共有から隠れられます。',
    '2.24.0': 'Claude向けの思考の設定、正確な使用量、文字起こしの範囲ピッカー。',
    '2.23.0': 'ClaudeのモデルをCLIから読み込み、モデルごとに思考レベルを設定できます。',
    '2.22.0': 'Claudeサブスクリプションをプロバイダーとして使え、更新は静かにバックグラウンドで行われます。',
  } as Record<string, string>,
};

// ─── download ───
// #download. File names (x64-setup.exe, .dmg, .AppImage), the commands and the OS names are facts and stay in the component.
// Markup in a string: <code> for a file name, <strong> for a button the visitor clicks.
const download = {
  title: 'NexQをダウンロード',
  lede: '無料でオープンソース。お使いのシステムを選んでインストーラーを実行すれば、次の通話からすぐに使えます。',
  /** After the lede, when GitHub reports a count: "12k installer downloads so far." */
  installerDownloads: 'インストーラーのダウンロードは、これまでに{count}件です。',
  yourSystem: 'お使いのシステム',
  beta: 'ベータ',
  windows: {
    // src: README.md "Quick start" (the x64-setup.exe installer, SmartScreen, not code-signed); docs/user-guide/getting-started.md L16-27 (per-user NSIS installer, no admin rights, More info then Run anyway)
    spec: 'Windows 10と11、x64',
    pick: 'リリースページで、<code>x64-setup.exe</code>で終わるファイルを選びます。ユーザー単位のインストーラーなので、管理者権限は不要です。',
    smartscreen: 'インストーラーはまだコード署名されていないため、WindowsにSmartScreenの警告が表示されることがあります。<strong>詳細情報</strong>、<strong>実行</strong>の順に選んでください。',
    button: 'Windows版をダウンロード',
  },
  mac: {
    // src: README.md "Quick start" (Apple Silicon beta, the .dmg on the releases page, not notarized so Gatekeeper blocks it, xattr -cr, mic access); site FAQ "Which platforms are supported?"
    spec: 'macOS 12.3以降（Apple Silicon）。Intel Macにはまだ対応していません。',
    pick: 'リリースページで、<code>.dmg</code>で終わるファイルを選びます。',
    gatekeeper: 'ベータ版は公証されていないため、初回の起動はGatekeeperにブロックされます。NexQをアプリケーションフォルダーにドラッグしたあと、隔離フラグを一度だけ解除します。',
    microphone: 'macOSから求められたら、マイクへのアクセスを許可してください。',
    button: 'Mac版をダウンロード',
  },
  linux: {
    // src: README.md "Quick start" (Linux x86_64 beta: glibc 2.39 or newer, AppImage, .deb, .rpm, only the AppImage updates itself, PipeWire and a Secret Service); docs/user-guide/getting-started.md "Linux (beta)"
    spec: 'x86_64。Ubuntu 24.04以降、Debian 13以降、Fedora 40以降（glibc 2.39以降）。',
    pick: 'リリースページで、<code>.AppImage</code>、<code>.deb</code>（Debian、Ubuntu）、<code>.rpm</code>（Fedora、openSUSE）のいずれかを選びます。',
    appimageRun: 'AppImageは、実行可能にしてから起動します。',
    appimageUpdates: '自動で更新されるのはAppImageだけです。.debと.rpmは、新しいパッケージをインストールしたときに更新されます。',
    needs: 'NexQには、通話の相手側の音声にPipeWire、APIキーの保存にキーリング（GNOME KeyringまたはKWallet）が必要です。画面のテキストの読み取りにはTesseractが必要です。Linuxにまだない機能は、特定アプリの音だけを聞き取る機能です。「画面共有で非表示」は、KDE Plasma 6.6以降（Wayland）で使えます。',
    button: 'Linux版をダウンロード',
  },
  // src: src/components/UpdateDialog.tsx L16-33 (the release wave doubles as the progress bar), scripts/nsis-release-info.mjs L60 (the installer draws releaseWave(version, 72))
  waveLine: 'インストーラーには、この波形が表示されます。',
  waveNote: 'NexQのインストールに合わせて波形が満ちていき、更新ダイアログにも同じ波形が表示されます。',
  otherBuilds: 'その他のビルドとチェックサム',
  buildFromSource: 'ソースからビルド',
};

const ja: Dict = {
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
export default ja;
