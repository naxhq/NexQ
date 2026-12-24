# [3.10.0](https://github.com/naxhq/NexQ/compare/v3.9.6...v3.10.0) (2026-12-24)


### Bug Fixes

* **chat:** custom server models can be picked while another provider is active ([23aef08](https://github.com/naxhq/NexQ/commit/23aef08bd891864e669d6c8879eaf97f502d30cc)), closes [#322](https://github.com/naxhq/NexQ/issues/322)
* **hotkeys:** leave the Capture key free on Wayland while the AI can't read images ([a814f0b](https://github.com/naxhq/NexQ/commit/a814f0b306e75f8b48c36af66c069e39134e9f06))
* **hotkeys:** wait for the saved settings before taking system-wide keys ([4306807](https://github.com/naxhq/NexQ/commit/4306807c5e3bc73a0268b5ecf661c53b883d229a))
* **i18n:** quote the Japanese voice note option as it is labelled ([2bd777b](https://github.com/naxhq/NexQ/commit/2bd777b3fa171da30f3752b8ca136bd59b37987a))
* **import:** remove the temporary audio file however the engine run ends ([713e5ac](https://github.com/naxhq/NexQ/commit/713e5acb8770c05ab13f7bc0ea7d97ed87d905d0))
* **import:** wait until a stretch is decoded instead of guessing ([18213a1](https://github.com/naxhq/NexQ/commit/18213a1178eecf617787fa716fde76ecc9c8a0f6))
* **installer:** bring over Tauri 2.13.1's installer fixes ([fa253a4](https://github.com/naxhq/NexQ/commit/fa253a49ae7ddc7162b854d280c0bea126fec887))
* **installer:** delete saved API keys when uninstalling with "Also delete my data" ([efc23c7](https://github.com/naxhq/NexQ/commit/efc23c7fad372f9f5a6add05861e244b58d5c944))
* **launcher:** handle partial bulk deletes and wrap narrow transcript controls ([81314e9](https://github.com/naxhq/NexQ/commit/81314e93dde9c1be50c0b95d3e48e7c70a82efd5))
* **launcher:** keep list and divider keys separate from audio playback ([736d116](https://github.com/naxhq/NexQ/commit/736d116eb12d02e4e4327320b89615523005fe4c))
* **launcher:** keep the reader in sync with meeting list actions ([2b7437d](https://github.com/naxhq/NexQ/commit/2b7437dbf9ee06dcef87725ba5229a3891a6139a))
* **launcher:** preserve reader navigation and transcript position across updates ([ae0a68d](https://github.com/naxhq/NexQ/commit/ae0a68d1b0716f12f8fce1566922b4adad1242e3))
* **linux:** let the .rpm install on openSUSE and recommend the OCR program there too ([b301eb4](https://github.com/naxhq/NexQ/commit/b301eb4a76c7963281efa4e0602f9a5a0bbcda8f))
* **llm:** support Claude Opus 5.6 and Sonnet 5.6 ([2233794](https://github.com/naxhq/NexQ/commit/223379420018944e33f92a57f562445c479439fe))
* **meeting-detect:** keep the prompt on top without taking the focus on KDE Plasma ([19c3f60](https://github.com/naxhq/NexQ/commit/19c3f6079cc0f0f21fd1904ff9d50f82513864e5))
* **meeting-detect:** read the Accessibility window list as an untyped CFArray on macOS ([714ac81](https://github.com/naxhq/NexQ/commit/714ac818a5a3292fd709a476f44d0bc4dd76b168))
* **meeting-detect:** say that Firefox tabs are recognized on GNOME Wayland ([29da20a](https://github.com/naxhq/NexQ/commit/29da20a9d6a4a92ed4b38275a37101d51bb877cf))
* **meeting:** keep the meeting actions on one row beside the title when the list is open ([0ef4299](https://github.com/naxhq/NexQ/commit/0ef4299d9dc53e4cfe1c124b652b8fd057796b81))
* **screen:** delete the desktop's picture when the pick was cancelled first (Linux) ([57fbb8d](https://github.com/naxhq/NexQ/commit/57fbb8d027d3d97b197932512a63bc1c546a2a7a))
* **screen:** enable ScreenCaptureKit's process ids ([be9b93c](https://github.com/naxhq/NexQ/commit/be9b93cf160771dbf17c1b06fb983ebdec32c238))
* **screen:** let the picker wait while the desktop asks for screenshot permission ([04bd4e0](https://github.com/naxhq/NexQ/commit/04bd4e0d75c76567d615b71596684c96f3ed0d66))
* **screen:** review fixes for capture and OCR on macOS and Linux ([ad3ca7d](https://github.com/naxhq/NexQ/commit/ad3ca7d8290886f5b7201b1bacc02a97b6dc5ce0))
* **screen:** say where NexQ's windows can show in a screenshot, and shorten the Tesseract message ([d54f377](https://github.com/naxhq/NexQ/commit/d54f377e7dd4825aa7e6e818bc8b2fad31a4f616))
* **settings:** let the text under a setting use the width of its card ([3837fa5](https://github.com/naxhq/NexQ/commit/3837fa5ec89f66780053aa998dea014df7ad5eb4))
* **stt:** SenseVoice gets its options and results the way sherpa-onnx gives them ([ab5373e](https://github.com/naxhq/NexQ/commit/ab5373e2cc18784115f76444e9c02d1e89d0dc51))
* **stt:** SenseVoice keeps the last words of a live meeting ([9c4ebd5](https://github.com/naxhq/NexQ/commit/9c4ebd5ea0d1c0cc5f45fb7bf5db4806045bf0f1))
* **stt:** SenseVoice works when the Windows user name has accents or non-Latin letters ([a77edbf](https://github.com/naxhq/NexQ/commit/a77edbf2ebf18ce0df19334e51aac63bd88b8802))
* **transcript:** preserve the reading position when the pane changes width ([f254b49](https://github.com/naxhq/NexQ/commit/f254b4929987a3f81c4a195903d9399a4d3cb710))
* **voice-note:** a double click on Record a note presses once ([51798ad](https://github.com/naxhq/NexQ/commit/51798ad6a0a384ad6bf7dafd56a3a9f41d2dcbb4))
* **voice-note:** a note that couldn't be saved survives quitting NexQ ([7f17223](https://github.com/naxhq/NexQ/commit/7f17223f9decd2a89d9907e91d5257df3bec2341))
* **voice-note:** default to Ctrl+Shift+U, not Ctrl+Alt+N ([4624c46](https://github.com/naxhq/NexQ/commit/4624c46b3df02f336a288c0a0f1f2d4883f0a8bf))
* **voice-note:** keep a chosen service selected when its model changes ([646e8c6](https://github.com/naxhq/NexQ/commit/646e8c6f8f446f43c0a344662b54165e9f7e83bc))
* **voice-note:** protect a waiting note and tidy its card ([0d2b978](https://github.com/naxhq/NexQ/commit/0d2b978c1a3b4572cceabe05f45e046392516de7))
* **voice-note:** save the note being recorded when a meeting starts ([eff3f83](https://github.com/naxhq/NexQ/commit/eff3f83888acc7dedc238a0283317306d8eef467))
* **voice-note:** sync the chosen engine to the other window ([117a127](https://github.com/naxhq/NexQ/commit/117a12756e22c8b7f4008e91de93f29a59cf31c6))
* **voice-note:** widen the card so workspace names stay readable ([9bd843a](https://github.com/naxhq/NexQ/commit/9bd843a10620081655ecb932789cba4744c8a130))


### Features

* **launcher:** keep the meeting list visible while reading a past meeting ([0e4e634](https://github.com/naxhq/NexQ/commit/0e4e634de8bf13d5797f8ed22f9827c5d1c46fc9))
* **meeting-detect:** detect calls on macOS and Linux ([aa45a30](https://github.com/naxhq/NexQ/commit/aa45a305b9f8fa0b71f067076a29ae418037dfcf))
* **screen:** screenshots and screen text on macOS and Linux ([d5895b7](https://github.com/naxhq/NexQ/commit/d5895b77b71e1e44d5cdbc60eca4d878048ac952))
* **stt:** decode a clip while it is still being recorded ([2134333](https://github.com/naxhq/NexQ/commit/213433373b2d134b3275f3903a5052c9cb6372b7))
* **voice-note:** a microphone beside the Library's Add button ([53b1462](https://github.com/naxhq/NexQ/commit/53b1462211b2f8209e6d2ff582c55a6f66473f00))
* **voice-note:** choose the note's workspace from the card ([9acd860](https://github.com/naxhq/NexQ/commit/9acd860b94f796c5358a5eea2771ad5975f4870d))
* **voice-note:** keep a note that couldn't be saved and let it be retried ([0e4aa55](https://github.com/naxhq/NexQ/commit/0e4aa550e4eb57313369567e0fd3d3e6c022e68e))
* **voice-note:** put the card on one row ([a6defb1](https://github.com/naxhq/NexQ/commit/a6defb1c0f5e2e903b7a360ff16f6ac296cda31a))
* **voice-note:** record a note from the Library's Add menu ([68d5988](https://github.com/naxhq/NexQ/commit/68d5988fe426ef4e1f28d8d96bf65d79ae29d2f9))
* **voice-note:** speak a note into the workspace you're in ([84e1e71](https://github.com/naxhq/NexQ/commit/84e1e71e9798b00b8369800ed936c7ea1cce5f0d))
* **voice-note:** transcribe with the meeting engine by default ([e78a453](https://github.com/naxhq/NexQ/commit/e78a453f78f6d4419a944de0c16e4f0c05d98c86))
* **voice-note:** work out the text while the note is recorded ([f552297](https://github.com/naxhq/NexQ/commit/f552297eb480c5708238d03f9e9b84fc1e0dcbf4))
## [3.9.6](https://github.com/naxhq/NexQ/compare/v3.9.5...v3.9.6) (2026-12-18)


### Bug Fixes

* **ai:** ask for the My Take section in the answer's language ([23d0f52](https://github.com/naxhq/NexQ/commit/23d0f52bc68628eca548f508ac309def256422fa))
* **export:** put each line under its chapter whatever clock the engine stamps with ([38c9de8](https://github.com/naxhq/NexQ/commit/38c9de859dab7c52af06a71f1dc76492e9a7c721))
* **gemini:** an answer with web search gets the library as text, not the old local index ([f7042f3](https://github.com/naxhq/NexQ/commit/f7042f341b40647e28efd4d89197c9a3dc832614))
* **gemini:** keep NexQ's instructions when a context cache is used ([dd20d20](https://github.com/naxhq/NexQ/commit/dd20d207c8b44285bd345004127069d3c35bc654))
* **gemini:** never send web search tools next to the context cache ([38d360f](https://github.com/naxhq/NexQ/commit/38d360ffafdaf97dc62cf2c01c3521a793197b5b))
* **meeting:** forget the whole meeting when the meeting window ends it ([cd7b987](https://github.com/naxhq/NexQ/commit/cd7b987e464e24719bb4145d515c97b8e11d7815))
* **meeting:** never start a meeting while one runs or is starting, from any entry ([1365c13](https://github.com/naxhq/NexQ/commit/1365c13788e07b48cc8425cf04c0320a8f6b1572))
* **meeting:** the end of an old meeting no longer clears a meeting started while it saved ([0c94438](https://github.com/naxhq/NexQ/commit/0c944385346ff41c562617e88895ae58a589189e))
* **models:** download the current Parakeet TDT 0.6B v3 archive ([c877bbc](https://github.com/naxhq/NexQ/commit/c877bbc316e36068008f1ca20ddd9513711d2a98))
* **models:** say what a mismatched download means, and show the new Parakeet size (466 MB) ([4572fe2](https://github.com/naxhq/NexQ/commit/4572fe27ece4015b402a5fe730cf77ea873fe304))
* **overlay:** keep the scenario chip of a meeting whose custom scenario was deleted ([3783315](https://github.com/naxhq/NexQ/commit/37833151de96d80158389ac92add518132c3d302))
* **scenarios:** let the i18n scan skip the legacy custom starter text ([4efd5e7](https://github.com/naxhq/NexQ/commit/4efd5e7e984654d3a4eb737f49f9b3c542b0fa71))
* **scenarios:** put the scenario's System Prompt above the task in a live answer on API and local models ([ffcba38](https://github.com/naxhq/NexQ/commit/ffcba38a24336fd4a357c4dcf5d6fce7137e6726))
* **scenarios:** save the Active Scenario under its own key and follow it in every window ([ff83d13](https://github.com/naxhq/NexQ/commit/ff83d137c4728905d9ccf4c51cab14920ddeddd8))
* **scenarios:** start a meeting with the Active Scenario of Settings and never change it ([a4edc6a](https://github.com/naxhq/NexQ/commit/a4edc6a69e7cbd89b891b52fa60e4edd1da4d4d8))
* **scenarios:** start a new custom scenario with the standard summary prompt ([f4346cb](https://github.com/naxhq/NexQ/commit/f4346cbfde7bfcd9a4c7ff492147fd1d01f337b6))
* **settings:** correct the scenario and Gemini cache help that was not true ([94408d7](https://github.com/naxhq/NexQ/commit/94408d78c3223003f8f0a61d0df58c9ec6f5f8fd))
* **settings:** make the Gemini cache help say one true thing for web search answers ([3346bd7](https://github.com/naxhq/NexQ/commit/3346bd781070d26a1a8021fb287aa581f60d98aa))
* **settings:** remove the Question Detection prompt of a scenario ([12d2f66](https://github.com/naxhq/NexQ/commit/12d2f6613899a5155838895335b9b137b4bd15f9))
* **settings:** reset one prompt of a scenario alone and drop an unsaved draft on a switch ([2eca0a9](https://github.com/naxhq/NexQ/commit/2eca0a974d77339a6d6c7c1679ea68c1e3aff5fe))
* **settings:** say the opinion section is headed in the answer's language ([1574a4b](https://github.com/naxhq/NexQ/commit/1574a4bc79810d0b18f44f5582bf7e93d1b80ece))
* **summary:** ask for times only where the transcript lines show them ([10ca7a2](https://github.com/naxhq/NexQ/commit/10ca7a2b373130640ffdba7f917f3cb83975b6ac))
* **summary:** keep the live meeting's question and speakers out of a past meeting's summary ([fcc7ab4](https://github.com/naxhq/NexQ/commit/fcc7ab4d9e5e79034c91a9b03536061a155f5aa6))
* **summary:** let a scenario's summary prompt ask for its own language ([791697e](https://github.com/naxhq/NexQ/commit/791697ea28f97f13883b9ab53dde528dc5305c70))
* **summary:** send the standard prompt for an unedited Team Meeting ([ffc34dd](https://github.com/naxhq/NexQ/commit/ffc34ddaf9bdad6fd68bd348de649cf82abaa5f1))
* **summary:** write a summary with the prompt of its meeting's scenario ([ddc0506](https://github.com/naxhq/NexQ/commit/ddc0506811b7cc13b41ab2867ea6984bf34304b7))
* **tray:** keep the windows put until a tray start works, and show the launcher when it fails ([6de7f6c](https://github.com/naxhq/NexQ/commit/6de7f6c9ca26b40fb4854930a243a09e45b99889))
* **tray:** start a meeting and bring the windows from the launcher only, once ([4289bde](https://github.com/naxhq/NexQ/commit/4289bde985c946aaaf9c06426f93b0ba10ebbc68))
* **tray:** word a failed tray start from the shell's own catalog ([b0b3782](https://github.com/naxhq/NexQ/commit/b0b378245fea9df792e10e0f52fe743ec4995c4e))
## [3.9.5](https://github.com/naxhq/NexQ/compare/v3.9.4...v3.9.5) (2026-12-17)


### Bug Fixes

* **meetings:** change who said a line in a saved meeting ([25a9cd3](https://github.com/naxhq/NexQ/commit/25a9cd3d72d349509d4143024e6d739e192e036d)), closes [#298](https://github.com/naxhq/NexQ/issues/298)
* **meetings:** review fixes for changing who said a line in a saved meeting ([4eff8dc](https://github.com/naxhq/NexQ/commit/4eff8dc960d344b5e3deb333aaeaa961330975b6))
* **meetings:** show the saved names when choosing who said a line ([674f2c7](https://github.com/naxhq/NexQ/commit/674f2c7129ce66c059b1a726caf0cfd55273e460))
* **summary:** write summaries in the language of the meeting ([a128f24](https://github.com/naxhq/NexQ/commit/a128f24a1f99b478b389442800e26e5e2b096d1f)), closes [#306](https://github.com/naxhq/NexQ/issues/306)
## [3.9.4](https://github.com/naxhq/NexQ/compare/v3.9.3...v3.9.4) (2026-12-17)


### Bug Fixes

* **overlay:** move all lines of a speaker to another person in one step ([e105d64](https://github.com/naxhq/NexQ/commit/e105d643b37fe6fb7c82b346ff653da9acdc2892))
## [3.9.3](https://github.com/naxhq/NexQ/compare/v3.9.2...v3.9.3) (2026-12-17)


### Bug Fixes

* **overlay:** change the speaker of one line without renaming the others ([5998519](https://github.com/naxhq/NexQ/commit/599851907b2ca1897742d95d5e5b2aaaa0f62c38))
* **speakers:** a small cluster that sounds like a bigger voice is that voice, not a person ([#298](https://github.com/naxhq/NexQ/issues/298)) ([15086ba](https://github.com/naxhq/NexQ/commit/15086baaa8953a6f073852f53a7759a4588d0456))
* **speakers:** check who said each line once the meeting is saved ([#298](https://github.com/naxhq/NexQ/issues/298)) ([7a7ece2](https://github.com/naxhq/NexQ/commit/7a7ece23cd8261c2574770505cb6440081da4017))
* **speakers:** learn no voice after the engine changed during a meeting ([84e4658](https://github.com/naxhq/NexQ/commit/84e46583451a40f34fca6537216701a936b2cda1))
## [3.9.2](https://github.com/naxhq/NexQ/compare/v3.9.1...v3.9.2) (2026-12-16)


### Bug Fixes

* **meetings:** answer a past meeting's questions in the question's language ([cd46194](https://github.com/naxhq/NexQ/commit/cd4619447141ad8628819b0567bdc045fdde1804))
## [3.9.1](https://github.com/naxhq/NexQ/compare/v3.9.0...v3.9.1) (2026-12-16)


### Bug Fixes

* **credentials:** explain how to unlock a locked Login keyring on Linux ([5a5eff1](https://github.com/naxhq/NexQ/commit/5a5eff10b63d2d867171555a7613552bc674b89a))
* **credentials:** name KWallet too when the login keyring is locked ([a72b7e5](https://github.com/naxhq/NexQ/commit/a72b7e5f09ff6e7064787fbf6416b59b698cff02))
* **hotkeys:** refuse a system-wide symbol key that the keyboard layout moves ([8388600](https://github.com/naxhq/NexQ/commit/8388600218be011df344388f599f553afa94cb29))
* **hotkeys:** stop a key press during a key registration from freezing the app on X11 ([7a32ffc](https://github.com/naxhq/NexQ/commit/7a32ffc5e82a4c8252a60b74cbe601a5d093cffe))
* **linux:** let WebKit's helpers end before an AppImage unmounts on quit ([d5095d9](https://github.com/naxhq/NexQ/commit/d5095d954e087a34040adf0186e65802f9254aa9))
* **notes:** write live notes in the meeting's language and apply setting changes mid-meeting ([e62c3de](https://github.com/naxhq/NexQ/commit/e62c3de1099abc68c595b233479fbf202d7485d5))
* **overlay:** let the meeting window float over full-screen apps on macOS ([76495ba](https://github.com/naxhq/NexQ/commit/76495ba13ac7965bb00ecc5d53b455c1d7160c34)), closes [#297](https://github.com/naxhq/NexQ/issues/297)
* **rag:** read the saved RAG config from the same data folder it is saved to ([ba81745](https://github.com/naxhq/NexQ/commit/ba81745a270e360ff7df59d1fca9ddc08102985e))
* **rag:** save local search settings across restarts ([705682e](https://github.com/naxhq/NexQ/commit/705682ef26030c644c03ea0ffb5eed8f10116cbe))
* **settings:** name the active CLI agent on options it does not use ([79975d3](https://github.com/naxhq/NexQ/commit/79975d3e0e7a1eb871ae0c225c29377734185c37)), closes [#292](https://github.com/naxhq/NexQ/issues/292)
* **speakers:** short replies no longer become speakers of their own ([9cd09b4](https://github.com/naxhq/NexQ/commit/9cd09b455c53bf32b8697cbd2a5cac00776e139c)), closes [#298](https://github.com/naxhq/NexQ/issues/298)


### Features

* **hotkeys:** accept symbol, arrow and page keys in the shortcut recorder ([8dcdba5](https://github.com/naxhq/NexQ/commit/8dcdba5039e44189ab38d9f824c0001e9bef0d05))
* **questions:** German pack — add du-form starters and missing sie-forms ([3a1191c](https://github.com/naxhq/NexQ/commit/3a1191cde85f5a4da49097e8ee0f752c866277ae)), closes [#215](https://github.com/naxhq/NexQ/issues/215)
# [3.9.0](https://github.com/naxhq/NexQ/compare/v3.8.0...v3.9.0) (2026-12-12)


### Bug Fixes

* **ask:** disable screenshots for models that can't read images ([b38ad01](https://github.com/naxhq/NexQ/commit/b38ad01bf775c817a2065be9dfbac8465ddde96e))
* **ask:** keep the capture key free for models that can't read images ([1c4dd52](https://github.com/naxhq/NexQ/commit/1c4dd527d3ac9160b08d764a76df601f357230a9))
* **context:** read Excel dates as dates and keep blank cells in their column ([e874530](https://github.com/naxhq/NexQ/commit/e874530692e677d2f2fbd0e82c62c6ab2a5b71bc))
* **meetings:** check the AI in the background when a meeting starts instead of blocking it ([e81ce1a](https://github.com/naxhq/NexQ/commit/e81ce1acde2fc1ca5b4d907e327a00e885c18d99))
* **meetings:** keep the AI check notice short when a provider's error is long ([ff8f6c9](https://github.com/naxhq/NexQ/commit/ff8f6c987e223ab41736cec8976bbf09bc143161))
* **ollama:** retry a reply Ollama cut off before any text, and stream the retry ([dba6a3a](https://github.com/naxhq/NexQ/commit/dba6a3aa1e17641dec50f1bac7104ac373dc7cfe))
* **ollama:** retry only empty chat streams ([02d844e](https://github.com/naxhq/NexQ/commit/02d844e34c245ba66800413ac42d72a56bb8d1d3))
* **overlay:** keep the Ask box readable in a narrow panel and name the read-screen-text button on hover ([f2a33c3](https://github.com/naxhq/NexQ/commit/f2a33c376cf2fe6b3538223ec6836f578a75c0cd))
* **screen:** leave NexQ's windows out of captures and read screen text at full resolution ([ee418c9](https://github.com/naxhq/NexQ/commit/ee418c9c887f9b8c1e9f8e37718e9390c8d63af9))
* **transcript:** show elapsed time for providers with relative stamps ([#262](https://github.com/naxhq/NexQ/issues/262)) ([3145587](https://github.com/naxhq/NexQ/commit/31455878a10fa4336d74b47b87ad37eb00fe0c6e))


### Features

* **ask:** read screen text into the draft on Windows ([c8b50d9](https://github.com/naxhq/NexQ/commit/c8b50d94a77f634fad53f94615b5e010108e0c0e))
* **calllog:** show latency percentiles and sample counts ([49e9385](https://github.com/naxhq/NexQ/commit/49e938576dcfb0637919fe93eaba0d3fe96f6cbd))
* **context:** import visible Excel worksheets ([f7a2d89](https://github.com/naxhq/NexQ/commit/f7a2d8942eded23d8bbb2e5bdd1eb0dd36b05515))
* **meetings:** add an optional readiness check ([4e9892c](https://github.com/naxhq/NexQ/commit/4e9892c2b3dcd65060fcc8e13ec2e29ab6685523))
* **screen:** pick an area of the screen for screen text and screenshots ([4e6dce2](https://github.com/naxhq/NexQ/commit/4e6dce2c8b003a0158f24c23daa2aaf019a8830d))
* **workspace:** copy chosen items when starting a workspace from another ([846c313](https://github.com/naxhq/NexQ/commit/846c31315469679280edc41ff7e207d69a9b7942))
* **workspace:** start a new workspace from another one and pick what comes along ([28d2135](https://github.com/naxhq/NexQ/commit/28d21357735f41906488be9dc4f5e0402008c84b))
# [3.8.0](https://github.com/naxhq/NexQ/compare/v3.7.0...v3.8.0) (2026-12-07)


### Bug Fixes

* **brief:** keep earlier topics, never title a topic with a keyword list, and treat a reply with no facts as nothing found ([af126d1](https://github.com/naxhq/NexQ/commit/af126d140cb2b492c1abe1f1463a7f580a3d551a))
* **brief:** show a repeated source breadcrumb once (Guide > Guide becomes Guide) ([4613b73](https://github.com/naxhq/NexQ/commit/4613b735271299ff957a99acaf34bf482bac846f))
* **claude:** find the Claude CLI on the login shell PATH on macOS ([e813dc3](https://github.com/naxhq/NexQ/commit/e813dc391eb40218141116925543c1b5817a6a94)), closes [#255](https://github.com/naxhq/NexQ/issues/255)
* **claude:** read the macOS login shell PATH in the background at start ([fd44431](https://github.com/naxhq/NexQ/commit/fd444315a8f355e75ce1779e6c910cc4b26a7234))
* **deps:** read the Windows speech text with HSTRING::to_string_lossy for windows 0.101 ([82a93ca](https://github.com/naxhq/NexQ/commit/82a93ca356c2a93699996c51dbe2e17cca403ee7))
* **hotkeys:** a saved key clash leaves only the losing action with no key instead of resetting every key ([4065805](https://github.com/naxhq/NexQ/commit/406580506dffd218042676fcf1aae3171a8fd933))
* **hotkeys:** give the per-row reset button its hover help ([38d07b9](https://github.com/naxhq/NexQ/commit/38d07b985bb1a69f8cacaefe33f24ca30e39ce6c))
* **hotkeys:** labels and hints no longer show empty brackets or key caps for an action with no key ([118b8e6](https://github.com/naxhq/NexQ/commit/118b8e639731251f6412b5a32ac9051b6a441b0f))
* **jobs:** ignore an open report for a job that already ended, so Recognize people no longer sticks on Waiting to start ([5e77404](https://github.com/naxhq/NexQ/commit/5e774049c5343ecf9eeaf22b818e07863f3c2a51))
* **linux:** don't keep an updated AppImage's old copy running ([8e0d905](https://github.com/naxhq/NexQ/commit/8e0d905b8b2eb946ed62a0c6f52282a1bb7e3731)), closes [#230](https://github.com/naxhq/NexQ/issues/230)
* **linux:** keep the linux_capture module Linux-only after merging the AppImage module ([2c2abec](https://github.com/naxhq/NexQ/commit/2c2abec6f113ddc848fac4b11ae094c37ec2df4d))
* **linux:** leave out "Hide from screen share" where it doesn't work ([ecf3aea](https://github.com/naxhq/NexQ/commit/ecf3aea58c83507540456c7c91f071b04deafe03))
* **linux:** make the .deb and .rpm require OpenSSL 3 ([490ab30](https://github.com/naxhq/NexQ/commit/490ab308de3f97f8fc4abda32cfb6f751a11f490)), closes [#220](https://github.com/naxhq/NexQ/issues/220)
* **linux:** never keep an API key in the in-memory session keyring ([81ba581](https://github.com/naxhq/NexQ/commit/81ba58123e41760c046eb6fd6435ec3827a171bd)), closes [#221](https://github.com/naxhq/NexQ/issues/221)
* **linux:** play recordings back on Linux ([3524624](https://github.com/naxhq/NexQ/commit/35246244847858c73d2ba203de7430aa1891ba71)), closes [#259](https://github.com/naxhq/NexQ/issues/259)
* **linux:** write the KWin script to the person's runtime directory, not the shared /tmp ([a7328fe](https://github.com/naxhq/NexQ/commit/a7328fe8390a7833fbeef5443b51a86250b64431))
* **live:** a run that works again leaves Paused(Failures), and Stop on the limit prompt pauses ([9dc63b3](https://github.com/naxhq/NexQ/commit/9dc63b3d23392cdef54e69bacdd8fb045afddcef))
* **llm:** remove the stored API key when its field is emptied ([dc8de4e](https://github.com/naxhq/NexQ/commit/dc8de4e009320e010a76b9c041544e89abbf29de)), closes [#229](https://github.com/naxhq/NexQ/issues/229)
* **memory:** a quote of function words proves nothing, and German meetings are not flagged for capitalised nouns ([f538aaf](https://github.com/naxhq/NexQ/commit/f538aafd50328b30802a7ea3d041b167dbacd947))
* **memory:** check suggestions against the whole transcript, not a window around a guessed time ([db97b5b](https://github.com/naxhq/NexQ/commit/db97b5bab70b326e272d2865f50a5f165ad6d6b5))
* **overlay:** register the Hide from screen share shortcut once ([51b0512](https://github.com/naxhq/NexQ/commit/51b05126969d025328300aff2934520aa10f2955))
* **paths:** copy to a .part file and give it its name only when whole, and compare bytes before taking an existing file as the same ([24c5f49](https://github.com/naxhq/NexQ/commit/24c5f49928cdae9d121cb3b6ea8922395db4bec1))
* **paths:** flush the copy through a handle that can write (Windows refuses a read-only one) ([36ac1b8](https://github.com/naxhq/NexQ/commit/36ac1b82b835c9c364f34c35008b01e9b1be0ea6))
* **paths:** keep recordings and context documents in the data folder on macOS and Linux ([eeddda8](https://github.com/naxhq/NexQ/commit/eeddda89f9dd942e7b0cece7285e45929a715984)), closes [#231](https://github.com/naxhq/NexQ/issues/231)
* **playback:** type the recording's Blob with slice() instead of copying it into a second buffer ([320d1b2](https://github.com/naxhq/NexQ/commit/320d1b24ef0ea8fa3ce546ed14d0df59a48730a1))
* **settings:** meeting rows use an icon tile instead of a side stripe; cancelling Merge or Forget returns to the person dialog ([6d74ace](https://github.com/naxhq/NexQ/commit/6d74ace336a3e639e99e5bbd158ae13f54dec8f2))
* **settings:** show the real platform and architecture on the About page ([4faf246](https://github.com/naxhq/NexQ/commit/4faf246e3aca7de09ac6d2d96126971a7e926985)), closes [#225](https://github.com/naxhq/NexQ/issues/225)
* **settings:** stop naming Windows things on other platforms ([f8d2c3f](https://github.com/naxhq/NexQ/commit/f8d2c3f048193c8e4d64a8c69533b4cfdf55c123))
* **settings:** the key row for hiding from screen share no longer repeats the switch's name ([866d4e7](https://github.com/naxhq/NexQ/commit/866d4e7ec6423087ea6c0da1b177c2e91d7e2863))
* **speakers:** drop an old guessed voice when the clean read finds none, keep the validation harness off the voice tables ([a8658e8](https://github.com/naxhq/NexQ/commit/a8658e868a2f88b80c01213892f8bd6a1fdcf3b2))
* **speakers:** newest save always offers Undo, a refused Undo says why, toolbar follows the backend's reasons, versions refresh on transcript_versions_changed ([cd098d5](https://github.com/naxhq/NexQ/commit/cd098d55f647d5da41a111c5ce00774d8242b2ab))
* **speakers:** review fixes for Recognize people: forget during a job, newest-only checked undo, active-version merges, and clear errors ([f830b0b](https://github.com/naxhq/NexQ/commit/f830b0b3c5768db7b00b49ffc4e553460cf478f4))
* **speakers:** say plainly when a speaker had no usable speech, and show a second person of one name as "Bob · 2" in the review too ([640494f](https://github.com/naxhq/NexQ/commit/640494f8aa5a25befb63605d389854b93a84e907))
* **stt:** a saved config's engine this platform can't run moves to Parakeet at load, once ([18a1cc6](https://github.com/naxhq/NexQ/commit/18a1cc65db50ff8aa465e3a0d660f06aa60f0209))
* **stt:** leave out the meeting presets whose speech engine this platform lacks ([09092c0](https://github.com/naxhq/NexQ/commit/09092c068027f8da398c390eb7e952f805473413))
* **stt:** offer only the speech engines this platform can run ([1d6834c](https://github.com/naxhq/NexQ/commit/1d6834cff338afc207b171492c6255b0989bd362)), closes [#224](https://github.com/naxhq/NexQ/issues/224)
* **ui:** draw native controls in the app's theme ([aa1f5c3](https://github.com/naxhq/NexQ/commit/aa1f5c33f25e80a11cce2cd199c469d34d0a038f)), closes [#226](https://github.com/naxhq/NexQ/issues/226)
* **ui:** keep a notice's icon on the sentence's first line when it wraps ([9642336](https://github.com/naxhq/NexQ/commit/96423367d3f2e5932014590335fff4c215dac2aa))
* **updater:** tell .deb and .rpm installs that a new version is out ([854dfb2](https://github.com/naxhq/NexQ/commit/854dfb216c4e89c8293c5815a203328254eeb42a)), closes [#227](https://github.com/naxhq/NexQ/issues/227)
* **w39:** review fixes for the folder move, the brief, the shell PATH, the player and doubled names ([936b7f5](https://github.com/naxhq/NexQ/commit/936b7f550f8e5447cfdbb94c96e784d85ca9f594))


### Features

* **audio:** in-person meetings record the room with a microphone picked at start ([bd7dbb0](https://github.com/naxhq/NexQ/commit/bd7dbb0485ab8d94fc7799b7feaf0bee9d852c1e))
* **brief:** one status surface at a time, one compact Notice, a quiet no-facts line ([bd4f8e9](https://github.com/naxhq/NexQ/commit/bd4f8e9b406e027dfeac95ff57c9c8c1fa6329bf))
* **hotkeys:** one grouped list where every shortcut can be changed ([a2f3e0d](https://github.com/naxhq/NexQ/commit/a2f3e0dd6f43d8ee94593e653b171fbbdc9c8f06))
* **hotkeys:** the workspace keys and the dev log are listed with a lock, and the row's reset has no second hover help ([06ca301](https://github.com/naxhq/NexQ/commit/06ca301c43b51c9db5a53448af0b271c0cec3674))
* **hotkeys:** the workspace keys and the dev log key can be changed ([fa20653](https://github.com/naxhq/NexQ/commit/fa20653b04ca3cea4f1a0083d578d4cfcce467df))
* **linux:** fit the portal shortcuts to the hotkey model ([744290c](https://github.com/naxhq/NexQ/commit/744290ce9dbe1ed91d8bfdd571089aa92211696e))
* **linux:** global shortcuts through the desktop portal on Wayland ([c34b8b8](https://github.com/naxhq/NexQ/commit/c34b8b8ca090f2a46132559975d6f6a70e2e5fc5)), closes [#222](https://github.com/naxhq/NexQ/issues/222)
* **linux:** hide from screen share on KDE Plasma, explain other desktops ([352866d](https://github.com/naxhq/NexQ/commit/352866d6bb1402d79a0baa1c2ba512dcc5df9765))
* **settings:** redesign Speakers & People with search, sort, person cards, voice confidence meter, person and merge dialogs ([0c974cb](https://github.com/naxhq/NexQ/commit/0c974cbc9c5da4b906c891560fb0ee06407e9802))
* **settings:** the Settings page grows with the window and a row reached from a link lights up ([4727b2d](https://github.com/naxhq/NexQ/commit/4727b2d810f703c3d76bb4b041b7f449651be96d))
* **speakers:** one Recognize people action with a review dialog, toolbar progress and Undo ([009b9f6](https://github.com/naxhq/NexQ/commit/009b9f61cb3209e21c8e0daf79e91a25c13d4896))
* **speakers:** one Recognize people flow with a review, clean voice clips, apply and undo ([b0cb913](https://github.com/naxhq/NexQ/commit/b0cb913ef87bd73f99ba512c93f30a4ebc1aabb9))
* **speakers:** Recognize people stub, toolbar and review dialog tests, sticky header fix ([cfd4a62](https://github.com/naxhq/NexQ/commit/cfd4a6205178498cd90e4946ea5171819a5f9d0f))
* **speakers:** review counts without plural wording, many=1 stub flag for 33 speakers ([80602b8](https://github.com/naxhq/NexQ/commit/80602b81b242469670605f7cf2a03afd8f0c7d1c))
# [3.7.0](https://github.com/naxhq/NexQ/compare/v3.6.0...v3.7.0) (2026-12-07)


### Bug Fixes

* **meeting:** hover help on workspace items, reasons for disabled menu items, and plain groups ([8efa32c](https://github.com/naxhq/NexQ/commit/8efa32c8284239bf58104fc1afc10f6f0ad1331c))
* **meeting:** the meeting actions sit beside the title and drop below it only when the header runs out of room ([8f7f619](https://github.com/naxhq/NexQ/commit/8f7f6196baecc42e002a07da0ef3f7665bcac1a1))
* **speakers:** the Speakers tab follows a finished or undone Recognize run, renaming a speaker back to its person relinks it, and the Transcript tab offers Find this voice ([3a8cf3e](https://github.com/naxhq/NexQ/commit/3a8cf3eace256cf321c3b02984b8baa88737ff69))
* **speakers:** Undo only takes back this run's own people, and a stop while listening to the microphone writes nothing ([a82ee29](https://github.com/naxhq/NexQ/commit/a82ee29644711c3f0f211986a042b16f998118c5))
* **ui:** menus open upward when the room below is short, Keep out of AI reads as a toggle, and the speaker model message names Speakers & People ([cc45c90](https://github.com/naxhq/NexQ/commit/cc45c9033259eb9268cca9f47ac254fc941658e1))


### Features

* **meeting:** grouped action row for a past meeting, and icons and sections in menus ([13064e7](https://github.com/naxhq/NexQ/commit/13064e7881bb04e93f969baf1e2b9d9a6705405b))
* **speakers:** Recognize people learns the speakers you named, and your own voice ([1f287e0](https://github.com/naxhq/NexQ/commit/1f287e0f72138ba79b7bf7f03071b69b8aa0313c))
* **ui:** the launcher draws its own title bar on every OS ([1bc4615](https://github.com/naxhq/NexQ/commit/1bc461589a0dc053e7b42af3e0bbff8395345dba))
* **window:** a pin keeps NexQ on top of other apps, next to Hide from screen share ([054b294](https://github.com/naxhq/NexQ/commit/054b294c8279b0bfac39bb3814dc956cbb0a8516))
# [3.6.0](https://github.com/naxhq/NexQ/compare/v3.5.0...v3.6.0) (2026-12-05)


### Bug Fixes

* **linux:** extract ONNX Runtime from the NuGet package with unzip ([9395caf](https://github.com/naxhq/NexQ/commit/9395caf2125f6af4a49cf5dc13a08adbe49210d9))
* **linux:** PipeWire speakers no longer listed as microphones ([7b646a9](https://github.com/naxhq/NexQ/commit/7b646a98c118597c159b410790ff3a6b4b97c689))
* **linux:** share one Secret Service connection and find a keyring without a default alias ([0284b23](https://github.com/naxhq/NexQ/commit/0284b23e1f8684f33093c77da7b9a33687df5a7a))
* **linux:** shortcut labels and screen capture follow the platform ([0793867](https://github.com/naxhq/NexQ/commit/0793867d3b6823602fefd80f8d1a5333527da925))
* **notes:** match note names ignoring case only on Linux ([c518ac6](https://github.com/naxhq/NexQ/commit/c518ac653db779f17da1a03fc0c35bb7d91b5cd0))
* **notes:** note paths ignore case on Linux too ([9ad3614](https://github.com/naxhq/NexQ/commit/9ad36143a52d6f215c9fe4cff8e28979eee2ba9e))
* **settings:** the Deepgram model cards use the small provider badge, on the latest model only ([c8f0c52](https://github.com/naxhq/NexQ/commit/c8f0c52078c76d088bf0b1691195ba4a96ca9ff5))
* **sources:** name the keyring message helper for what it returns ([75d5fa9](https://github.com/naxhq/NexQ/commit/75d5fa9c878f3140a87a942aa73753e19215f468))
* **ui:** cn keeps the text-meta size when a text colour follows it ([372cf0a](https://github.com/naxhq/NexQ/commit/372cf0a598bca8ee8590928c07db8afcc0619358))
* **ui:** the Flux note reads at the row size inside a padded box, and the context card's highlight ring has room ([cc5a273](https://github.com/naxhq/NexQ/commit/cc5a273f3d33420361fb1020c64a24e66b6e4db7))
* **updater:** a .deb or .rpm install on Linux sees no update entry as nothing to install ([454729f](https://github.com/naxhq/NexQ/commit/454729f10e594bfecc5deed64fb7f40a64002522))


### Features

* **brief:** redesign the live brief as topic cards ([953d853](https://github.com/naxhq/NexQ/commit/953d8532a3d20b4b6d6bf648f649780d915e9f43))
* **brief:** topic cards in the sheet model (takeaway, topic id, topics kept for the meeting) ([14645ba](https://github.com/naxhq/NexQ/commit/14645ba586e26d9b8ca2d910ea01020c4c182840))
* **linux:** API keys in the Secret Service, the other side through PipeWire ([013f468](https://github.com/naxhq/NexQ/commit/013f4681606216415ba66066fc0ce7bfd91fd624))
* **linux:** name each platform's secret store and keep Windows-only features off Linux ([0ec969a](https://github.com/naxhq/NexQ/commit/0ec969aea7a5ca376ab4e92d73e11add2f7d7ded))
* recognize people in past and imported meetings ([c9ccba4](https://github.com/naxhq/NexQ/commit/c9ccba4d100c22108c5e5e95e92312ab1743bad9))
* **settings:** Deepgram model cards, flat Deepgram list, Speakers & People page, tab scroll reset ([75d79da](https://github.com/naxhq/NexQ/commit/75d79da440e912b5dbd8313db51000582f70c137))
* **workspace:** one context card in the library panel, a slim strip over the chat box ([9c9ca1a](https://github.com/naxhq/NexQ/commit/9c9ca1aecf05de13266bacaf7c335a9f9f255d9e))
# [3.5.0](https://github.com/naxhq/NexQ/compare/v3.4.0...v3.5.0) (2026-12-05)


### Bug Fixes

* **ai:** a provider that needs a model and has none is no AI model, not a request with an empty model ([b162486](https://github.com/naxhq/NexQ/commit/b162486b506b37ef20d4703c2368453664105ab8))
* **brief:** a folder source carries its file, and a fact whose source cannot be named lists none ([aec55bf](https://github.com/naxhq/NexQ/commit/aec55bf9e259a94afbee70d8ee7d90467cbb91a5))
* **brief:** a tagged line of a diarized person reads under that person's saved name, as the transcript view does ([d7a1a92](https://github.com/naxhq/NexQ/commit/d7a1a92ae946a14b00461e3a0b04d7b2e09d6c1e))
* **brief:** a topic change is looked up without more speech, Refresh always answers, and the panel never waits on finding forever ([bc4c78e](https://github.com/naxhq/NexQ/commit/bc4c78eef525cac0e0010c45301543ea1c792f4d))
* **brief:** every button has hover help, a cut topic or earlier point is marked, and the fact card no longer looks clickable ([1db01c9](https://github.com/naxhq/NexQ/commit/1db01c9686f46b78e50377d5e40d4e911399de95))
* **brief:** passages and transcripts built from a past meeting use the meeting's saved speaker names, and a rename is read again by the index ([90cda20](https://github.com/naxhq/NexQ/commit/90cda20163c2244692e7bdd1acf0eeb10a363df9))
* **brief:** the sheet keeps the whole grounded text for the screen; only the live-answer prompt gets the short form ([7b1dc4c](https://github.com/naxhq/NexQ/commit/7b1dc4c5c2ec2dac478df8151dfcb9eb571728d0))
* **chat:** a chat with no model chosen on a fresh install says to choose one instead of sending an empty model ([9c47a3b](https://github.com/naxhq/NexQ/commit/9c47a3b444725fb00bb1d72ea372fe51b26ece16))
* **i18n:** the German speaker texts address the person with Sie like the rest of the app, and a test keeps du out ([ed77d65](https://github.com/naxhq/NexQ/commit/ed77d65865aeb155f190cf7563eb4867d8b0e28c))
* **import:** importing a file with a local Whisper model no longer fails with 'failed to encode' ([549d1af](https://github.com/naxhq/NexQ/commit/549d1af1da72e6a9fd2fab79a039ed6d6012d8c2))
* **memory:** a resumed automatic run waits for the window to set the active AI, and an imported recording gets the automatic suggestions too ([95c14ec](https://github.com/naxhq/NexQ/commit/95c14ec8e7ff5cb8e304c252ac97480f10054671))
* **memory:** every automatic suggestion run that adds nothing says why on the Memory page, and a run waiting when NexQ closes carries on after the restart ([8eecdf4](https://github.com/naxhq/NexQ/commit/8eecdf43f8c46ee2c997e7b7ca18c7d8bba729cf))
* **overlay:** only a question you clicked or Auto-Answer answered names its asker ([1e87cde](https://github.com/naxhq/NexQ/commit/1e87cdebc73e8d834bd3da6b8cac195490330218))
* **questions:** Auto-detect no longer reads less than it did ([d4b2f31](https://github.com/naxhq/NexQ/commit/d4b2f313e18625c8cd222d710b610508ac9d2cb3))
* review findings on 3.5.0 ([3e77863](https://github.com/naxhq/NexQ/commit/3e7786337ed953484e6d7b26d0dd38f9de60eae1))
* **security:** check the credential pointer before reading it; strip HTML until no tag is left ([690d007](https://github.com/naxhq/NexQ/commit/690d0073f0536019a91a3898f0f10166a0fa92aa))
* **security:** match raw element end tags with fixed patterns ([72d6f53](https://github.com/naxhq/NexQ/commit/72d6f53224c34c5cf109975960ef67ee9540cb44))
* **security:** strip HTML in one loop so the scan sees it repeat until no tag is left ([70c2609](https://github.com/naxhq/NexQ/commit/70c260933b74eaf3dfb0e471876348b2c7977440))
* **settings:** the empty People list no longer says to turn on a switch that is already on ([5e73410](https://github.com/naxhq/NexQ/commit/5e734101a5bf1483a6e909eaa3f7dcea0bef8d5c))
* **speaker memory:** the switch hides suggestions and questions, docs match the code ([ddfb238](https://github.com/naxhq/NexQ/commit/ddfb238f4d65d7bb5dd0c703ba29783cc801d5bf))
* **speakers:** going back renames a lone speaker only when the version is an import ([e2e0f1f](https://github.com/naxhq/NexQ/commit/e2e0f1fb02464f425c4ef58758cc0dc432c0839b))
* **speakers:** going back to the first transcript puts the speaker rows back as they were ([3a92c91](https://github.com/naxhq/NexQ/commit/3a92c9152b5766c9f38d4adee8b37c6f21a0c8a5))
* **speakers:** Match voices and Find speakers never make people from names already on a meeting ([dd47cb1](https://github.com/naxhq/NexQ/commit/dd47cb1556d5964fea1be910e013750f48d4891f))
* **speakers:** naming a live speaker tells the backend only while Recognize people is on, so the switch off behaves as before ([fc9ee6a](https://github.com/naxhq/NexQ/commit/fc9ee6a484beb3552ba29be38d9c5fa69876e23d))
* **speakers:** the open meeting follows a finished Find speakers on every tab ([92bcae0](https://github.com/naxhq/NexQ/commit/92bcae09f5ec2c0373aa725c77b9fe15efdd90dc))


### Features

* **brief:** the in-meeting brief has structure and color, shows all of its text, and every source opens ([0cdf123](https://github.com/naxhq/NexQ/commit/0cdf1239c1c13e0511bbe849211d45e64ad0ad6a))
* **i18n:** the check fails on English keys no code uses, and the 73 left behind are removed ([c68f139](https://github.com/naxhq/NexQ/commit/c68f1398bff4acaca5891dc9621574c795a75a65))
* **intelligence:** question detection reads German, Spanish, French, Portuguese and Russian by the side's transcription language ([3573aba](https://github.com/naxhq/NexQ/commit/3573ababc198951f79e084f8ac8b756f96cf7ecf)), closes [#215](https://github.com/naxhq/NexQ/issues/215)
* **memory:** Suggest memory in the meeting list's right-click menu, next to Summarize ([8cc0213](https://github.com/naxhq/NexQ/commit/8cc02138a5aa21a207f4f5940483d023d4291968))
* **overlay:** the question card and the live answer know who asked ([4ff7ab1](https://github.com/naxhq/NexQ/commit/4ff7ab1ede7c5e6e0802d22672028a8600b796a9))
* **questions:** remove the old word lists, add the contributor guide ([d04ad26](https://github.com/naxhq/NexQ/commit/d04ad26f2cc2a8c1777deaba7e2cf4c6b9b886e9))
* **questions:** word lists become language packs with cases files ([e165913](https://github.com/naxhq/NexQ/commit/e165913fe39bba3a8d9db12b1b12c32a2fbfea13))
* **speaker memory:** people, voiceprints and the matching backend ([af6efe3](https://github.com/naxhq/NexQ/commit/af6efe3c62396840012f76c5f6759701d737d822))
* **speaker memory:** the switch, the People page, "John?" and the docs ([523e91c](https://github.com/naxhq/NexQ/commit/523e91c55f4df24ac54d1b660548c175e283f097))
* **speaker memory:** voiceprint matching and the calibration run ([20c6c02](https://github.com/naxhq/NexQ/commit/20c6c02bc5d0b863746cd8bd8666125c522b1ddf))
* **speakers:** a pure live matcher that names speakers during the meeting from 10 s of clean speech ([8fc25cb](https://github.com/naxhq/NexQ/commit/8fc25cb59850accaf7fd865aaeb8ccacce5aac1d))
* **speakers:** find speakers in past meetings on this PC ([b9b70db](https://github.com/naxhq/NexQ/commit/b9b70db985c02ee4ddf12e7c19634c05d0326074))
* **speakers:** Find speakers in the meeting's Speakers tab, with docs ([035495a](https://github.com/naxhq/NexQ/commit/035495ad18fdf11d3ec018a6f8c9158640b7767f))
* **speakers:** live names and "John?" show in the overlay, your own voice has a row in People, and the docs explain both ([1393080](https://github.com/naxhq/NexQ/commit/139308066cb8740c88671cef52ea0f73321ea39a))
* **speakers:** live names reach the screen, the user's own voice is learned from the online microphone, and what the user decides live is stored after the meeting ([b391048](https://github.com/naxhq/NexQ/commit/b391048f07563d06351cbead0fb5a61893cedc90))
* **stt:** cut Deepgram lines where the word speaker changes ([9f6af38](https://github.com/naxhq/NexQ/commit/9f6af388738aa73e81eeb94b6a7196f2db3b6ea2))
# [3.4.0](https://github.com/naxhq/NexQ/compare/v3.3.0...v3.4.0) (2026-12-04)


### Bug Fixes

* **audio:** a click that changes nothing never restarts capture; app meters reach zero; auto fallback lights the output ([244f2a5](https://github.com/naxhq/NexQ/commit/244f2a5732b0771a660d78158443a857748cf3d0))
* **audio:** a closed Audio & Devices screen can't leave the level monitor running; i18n loaders are Map lookups (CodeQL) ([0f438fa](https://github.com/naxhq/NexQ/commit/0f438fadd1ba68d3a0bdc7b737cc729a86e3efc5))
* **audio:** a missing audio config starts on this PC, never Web Speech or Deepgram; help and axe tests for Audio & Devices ([7effc8d](https://github.com/naxhq/NexQ/commit/7effc8dc25ce8c2274cc1ea08c424e96d655cdc0))
* **calendar:** a slow machine keeps the events of a valid feed; log-proof test runs in its own process; looser debug time limits ([f8f8e99](https://github.com/naxhq/NexQ/commit/f8f8e9977b8d103da63340ffc0a5b579f03b1fa6))
* **chat:** an HTML comment that is never closed is removed to the end of the instruction text, in the dialog and the backend (CodeQL) ([4756297](https://github.com/naxhq/NexQ/commit/4756297a88f6b3befa97fd1252cd75841be4308d))
* **chat:** strip comments and tags from instruction text until none is left (CodeQL) ([6eb4a53](https://github.com/naxhq/NexQ/commit/6eb4a53cdc689bbd55a862a5a7af45cf71d9a135))
* **chat:** tell a subscription agent where the transcripts are; the graphic follows how the answer finds its material ([9b8d164](https://github.com/naxhq/NexQ/commit/9b8d164fbff00b2c0641fd3d95ced6a145c1b6c5))
* **config:** a refused export folder shows its specific reason in the toast; test ([6160e95](https://github.com/naxhq/NexQ/commit/6160e952065cfe9a62b6bc4dd7242243ff2b3a48))
* **context:** a panic while the library lock is held no longer breaks every later library command ([6a4dc79](https://github.com/naxhq/NexQ/commit/6a4dc7985960b1affcb834104fa66228107bedd9))
* **context:** automatic memory suggestions run after a meeting, folders and the meeting list read the same in both panels, every meeting has a card ([e008b70](https://github.com/naxhq/NexQ/commit/e008b70a8406c97cbd376ac06797c42efc47aaa7))
* **context:** cover every PDF read with the parser guard, test damaged and encrypted PDFs ([b90269f](https://github.com/naxhq/NexQ/commit/b90269fd125a97fa59746f05c3a3d6c056e15a8c)), closes [#207](https://github.com/naxhq/NexQ/issues/207)
* **context:** meetings are two legend entries, recaps sent and transcripts searched, with plain bar tooltips ([3b70276](https://github.com/naxhq/NexQ/commit/3b70276251435061787dedded6d6fe5ae5b643cf))
* **context:** recover gracefully from PDF extraction errors ([abacd9e](https://github.com/naxhq/NexQ/commit/abacd9e9e5a0896922f6999143d717f602d715a4))
* **context:** the graphic says what is really sent, and labels the pre-chat numbers as an estimate ([33133b8](https://github.com/naxhq/NexQ/commit/33133b8764e379c888275ecac07cb4ced1010e73))
* **context:** Word files are parsed behind the same panic guard as PDFs ([4e21856](https://github.com/naxhq/NexQ/commit/4e21856386290767adc1f95aaad65aa598ff00eb))
* **db:** copy the database to nexq-before-v<target>.db before any pending migration step, and check foreign keys and a whole-database hash in the 23 to 24 smoke test ([aab5031](https://github.com/naxhq/NexQ/commit/aab5031f7ad2a640bba6a90d02627a651c8e6f4a))
* **detect:** a meeting that starts by itself no longer freezes the app when its pill window is first built ([6659d11](https://github.com/naxhq/NexQ/commit/6659d11ac021aa4412e397c8797a1e818687973e))
* **detection:** the Start as line names the default workspace in the UI language ([8575bda](https://github.com/naxhq/NexQ/commit/8575bdafbbe458e77b3d9f839dc2f998dd969c1d))
* **errors:** plainError never replaces a coded catalog sentence, and 'is not valid JSON' only counts when it ends a JSON.parse failure; test ([c2f2e69](https://github.com/naxhq/NexQ/commit/c2f2e6973c84f16d2c232810638e43a586b5aba2))
* **gigaam:** coded user errors in all languages, a bounded audio queue that drops and logs when the model is behind, GigaAM counted as a local live engine for the labeler (never for jobs); tests ([c790c44](https://github.com/naxhq/NexQ/commit/c790c444f2d9b7d104fa3d08797d0717ad919c04))
* **i18n-check:** closing fragments are not self-closing; allow Claude Code, Web Speech, Windows Speech ([b576712](https://github.com/naxhq/NexQ/commit/b5767127356e6bf2a6bb93a2c75803cae6f18f7a))
* **i18n:** call a catalog loader only if it is a function (CodeQL) ([b70181b](https://github.com/naxhq/NexQ/commit/b70181bca4c701df6ecaf7dcd11c234dde498228))
* **i18n:** detection grid room, translated relative times, month labels, durations and Auto-detect text; drop dead MeetingDetails; steadier tests; docs ([3da010c](https://github.com/naxhq/NexQ/commit/3da010c2f8271f33cb094ac48744c44348757462))
* **i18n:** GigaAM and the Orukeet-aware language warning in Russian ([7711c34](https://github.com/naxhq/NexQ/commit/7711c343c8c00e01189574143523ae4fde8f0873))
* **i18n:** load only catalog files the build found, and count pseudo-locale length from the split parts (CodeQL) ([fefb7d1](https://github.com/naxhq/NexQ/commit/fefb7d134434279f8acdc1c2fbf5c42c60a10f50))
* **i18n:** load the catalogs shared stores and helpers use with every screen ([ddee224](https://github.com/naxhq/NexQ/commit/ddee224be0f848d746791616285afeffd7363819))
* **i18n:** pseudo-locale layout sweep, wrap or truncate with a tip instead of overflowing ([ba9de10](https://github.com/naxhq/NexQ/commit/ba9de109fce0d820b728f1575c46d03d232275c8))
* **i18n:** relative times and the Them chip follow the UI language; wider settings nav ([fcbc04b](https://github.com/naxhq/NexQ/commit/fcbc04b64e354d826315d451459687da516b4201))
* **i18n:** round 5 text fixes, Auto-detect refusals, clone name, custom action names, de/ja tests ([077ad35](https://github.com/naxhq/NexQ/commit/077ad354fc6fa74529f565ed0e123c337d1102bc))
* **i18n:** ru catches up with the strings added and removed by the other 3.4.0 merges ([237b82f](https://github.com/naxhq/NexQ/commit/237b82f3c360d241d53b602d776fe0fd5b9a9d85))
* **i18n:** the chat panel says workspace chats never use a private meeting, in line with the ask-first rule ([83ca563](https://github.com/naxhq/NexQ/commit/83ca5635e232dc3891ca4f61a8d28256951c57cb))
* **i18n:** translate the English still shown in a translated UI, and tighten the gate ([fda1ba6](https://github.com/naxhq/NexQ/commit/fda1ba6c22ed3d3bd3c089d6a1767c58333c34f5))
* **images:** OpenCode reads images too; image copy in its own catalog and the settings note, docs and comments say so ([7100b15](https://github.com/naxhq/NexQ/commit/7100b159658eb18cb695a9551bf620e533f07864))
* **launcher:** meeting cards show the scenario's name in the UI language ([f2ee6b9](https://github.com/naxhq/NexQ/commit/f2ee6b973813c900d7c7ebb0d1800c3500bc8c46))
* **library:** a coded load error keeps its code through the store so the PDF and restart hints are reached; no English-text match; test ([897a8f4](https://github.com/naxhq/NexQ/commit/897a8f44bf09246f2caf237f2f4a19f2e4bcf146))
* **library:** failureHint narrows a plain string before reading its code (typecheck) ([e7b84c4](https://github.com/naxhq/NexQ/commit/e7b84c437460f4c047ab193256807579bf5bca92))
* **llm:** detect the Codex CLI on macOS ([b997f76](https://github.com/naxhq/NexQ/commit/b997f76a7fa9db31e37c3cbb3e5bed4541ec7852))
* **meeting:** the Speakers tab saves a speaker rename and shows an error when it fails ([fdba0b7](https://github.com/naxhq/NexQ/commit/fdba0b76b685e80ee859c18242c5681ed0c72c03))
* **memory:** a failed automatic memory run is logged as a warning and shown on the Memory page with its reason ([381ca8c](https://github.com/naxhq/NexQ/commit/381ca8cec93ee7b5cd41190b256e50508010de69))
* **memory:** the automatic run tells the privacy refusal by its code, not by comparing English text ([5ff12e6](https://github.com/naxhq/NexQ/commit/5ff12e6d2ac9edad87d5d6eb8ab285b57063ee35))
* **models:** download Distil Large v3 from distil-whisper ([2f741a8](https://github.com/naxhq/NexQ/commit/2f741a874b459a4f932f83047522fc81cb4d4fdb))
* **models:** Orukeet and GigaAM carry their license, languages, memory and published numbers; downloads are pinned to a full commit and a checksum ([e1eefb0](https://github.com/naxhq/NexQ/commit/e1eefb0b52b7ba3035c9b7b7c7fe02b999378133))
* **models:** pin the SHA-256 of Distil Large v3 and drop the 404 skip from the checksum test ([d8a579f](https://github.com/naxhq/NexQ/commit/d8a579f8ea33f855632321d2c38f0b77feb13d1e))
* opening the app no longer starts a meeting when Start on Login is on ([2287a9a](https://github.com/naxhq/NexQ/commit/2287a9a074036dca5873efa7de593f170a2e994b))
* **post-meeting:** a resumed run waits out the rest of the keep-out-of-AI wait counted from the meeting end; test ([4a4c9f2](https://github.com/naxhq/NexQ/commit/4a4c9f28afd2687ddd10e5429e083480001fc909))
* **privacy:** automatic summary, title and memory suggestions wait 30 s after a meeting ends, then read Keep out of AI again ([bd48cf8](https://github.com/naxhq/NexQ/commit/bd48cf89c95341f3c0606b17862b35901aa44d05))
* **privacy:** bookmark, summary and action-item requests about a private meeting ask first and the backend refuses without the yes; core catalogs back under the size limit ([00dd5c0](https://github.com/naxhq/NexQ/commit/00dd5c04503cfe0973264dbdf25b12a19be4fc22))
* **privacy:** notes update and keep going, selection translate and notes save ask first for a private meeting; one rule in every privacy tip; hover help; no private switch while live; CJK token clamp ([06f43cc](https://github.com/naxhq/NexQ/commit/06f43cc1abb4b003ed8ec896418b4ed43bc57262))
* **recovery:** the database recovery screen calls commands through lib/invoke so a coded refusal shows its reason; guard test ([7e9f49e](https://github.com/naxhq/NexQ/commit/7e9f49eccce023d4ac46c2eab4f55c3e946301a9))
* **security:** calendar events can't blow up memory ([546b533](https://github.com/naxhq/NexQ/commit/546b533de2d4ac12894cf6f1592797839bab052d))
* **security:** calendar feeds can't hang or crash the app ([fe39ba0](https://github.com/naxhq/NexQ/commit/fe39ba0829bc53ef041fd4193874fd9219ff32e5))
* **security:** calendar nesting check reads unfolded lines ([ff16a0a](https://github.com/naxhq/NexQ/commit/ff16a0ab1358444a5b44a62105231fafaf019106))
* **settings:** one atomic keyterm move in the backend, complete Deepgram configs, notice saved before keyterms are cleared, first-run provider from the resolved audio config ([d853002](https://github.com/naxhq/NexQ/commit/d853002c62c6c295eba0a1429e44ccabd1e750ec))
* **speakers:** renaming a speaker that has no row (and is not a remote tag) is an error, not a silent success; test ([adfbfb7](https://github.com/naxhq/NexQ/commit/adfbfb7cf64db9195c00c6019833c44dc42f63c5))
* **stt:** a Parakeet or Orukeet segment that comes out almost empty is decoded again with a different framing ([d4effd9](https://github.com/naxhq/NexQ/commit/d4effd931a86217cfd04dc5d8fec2497619ff9fb))
* **stt:** GigaAM and Orukeet in the catalogs, help and docs: translated strings in all seven languages, the interval as a help-tipped select, hint text from the catalog, user guide section ([9ff2f4f](https://github.com/naxhq/NexQ/commit/9ff2f4f5548532fe813758ed3cf3ddde0041abf6))
* **stt:** GigaAM has no built-in model folder, lines end after 15 seconds, a reinstall replaces an old folder, and a smoke test runs the real model ([0e9e9f4](https://github.com/naxhq/NexQ/commit/0e9e9f47b29646a3fcc8aa549ab265f62ebb4bcf))
* **stt:** retry a collapsed Parakeet decode only for finals, not partials ([9f7e8e8](https://github.com/naxhq/NexQ/commit/9f7e8e898ebc0b1264714757d6da75e1844894d7))
* **stt:** the speaker model definition carries the new info field after the merge ([a371815](https://github.com/naxhq/NexQ/commit/a3718152b31cd2ab006391cfa78092a9be0e6045))
* **transcript:** a result behind a final that waits for its speaker label is not held up ([7c27a88](https://github.com/naxhq/NexQ/commit/7c27a88239de5165010a5fb2199c548bd65f806f))
* **transcript:** the labeler ends a final's wait early for local engines only; a cloud engine's finals keep the full wait ([a802f38](https://github.com/naxhq/NexQ/commit/a802f3870aa90f790a25b0a2d21a4ea964cd0bb3))
* **ui:** a tooltip keeps Esc to itself only inside a dialog, so one Esc still returns to a list row ([6362b9c](https://github.com/naxhq/NexQ/commit/6362b9cedd9996ec55358daf0ec8cbf7926dffb5))
* **ui:** in agent mode the folder box hover says the agent reads it, not that it is searched when you ask ([8f05859](https://github.com/naxhq/NexQ/commit/8f05859914b4b3bdd125bba435f1950df3d8eb49))
* **ui:** pinned help is announced only while pinned, tests follow the hover grace ([e6c2ab7](https://github.com/naxhq/NexQ/commit/e6c2ab7b7a8318db487ec4c497ac8c4050957855))
* **ui:** private-meeting lines use TruncatedText, so the trimmed-text guard passes after the merge ([da8307e](https://github.com/naxhq/NexQ/commit/da8307efe36ab819503e100fcb01d5e5ac135cf5))
* **ui:** Tab leaves the help bubble, Esc closes only the tooltip or bar bubble, Russian wording fixes ([469a43f](https://github.com/naxhq/NexQ/commit/469a43f6ab3d067110a1daf05e651cfcf4d6c463))
* **vocabulary:** ME review fixes for the vocabulary, rail, action items and docs ([5c82b7b](https://github.com/naxhq/NexQ/commit/5c82b7bd71915d557b8943a478ec4f87a14d7589))


### Features

* **audio:** balanced Them card, one-line Listen to, browsers in the app list, per-app Them level, Devices and Apps levels box ([f20b938](https://github.com/naxhq/NexQ/commit/f20b938b3e72ae5cadc1a49cf5434b933463f9e0))
* **audio:** one Listen to row for Them, a Speakers card, and a calmer Audio & Devices page ([f6391e7](https://github.com/naxhq/NexQ/commit/f6391e7fafb5453bccbaec904e5ed826e1450eba))
* **audio:** per-app capture timing at debug level, and the capture thread in the Audio scheduling class ([915376e](https://github.com/naxhq/NexQ/commit/915376ea8fd0305de9d8c0e1fe1bc56e741dd43b))
* **audio:** tell speakers apart on this PC ([898accd](https://github.com/naxhq/NexQ/commit/898accd2e3c7d735e54fae816dc5150b3009f65e))
* **calendar:** Calendar settings with hover help and strings in the calendar catalog, server-backed series test, no link in any log line ([0a122c8](https://github.com/naxhq/NexQ/commit/0a122c8818e96de5bf71bfae10c859e947453d0f))
* **chat:** legend, help and inspector follow the answer's mode; meeting list item; limit and extract steps ([39ca48a](https://github.com/naxhq/NexQ/commit/39ca48ad85e492ea61c454a6c7457bf7743c1dfe))
* **chat:** step trace, live step events and plain help for each kind of model ([bf4c8ce](https://github.com/naxhq/NexQ/commit/bf4c8ce9ee868c8b1faff2cb729147fce68522a5))
* **chat:** tool calling for API and local models, search-term rewrite, lean CLI start, step events ([0ccd2ca](https://github.com/naxhq/NexQ/commit/0ccd2ca33f9661f5e45823073cfe8e3041defb96))
* **config:** speakers, vocabulary move, fresh install defaults, UI language and stats prefs ([09db65d](https://github.com/naxhq/NexQ/commit/09db65d5bd8beb148c871ae9cc216eaa96a3a0ab))
* **context:** real recap numbers before the first chat, plain help text, and per-meeting Keep out of AI ([2823cab](https://github.com/naxhq/NexQ/commit/2823cab6f0c14af93b1a6ec612c525c1911c2e8d))
* **hotkeys:** switches to give Ctrl+M, Ctrl+B and Ctrl+, back to other apps ([a0835b6](https://github.com/naxhq/NexQ/commit/a0835b6f2af5996b82fae06de6001054ec5d0027))
* **i18n:** add a language by adding a folder, with i18n:new and i18n:status ([852da20](https://github.com/naxhq/NexQ/commit/852da20a1336574dc9d63b99414c7339db254c46))
* **i18n:** add Brazilian Portuguese (pt-BR) catalogs ([5e7206c](https://github.com/naxhq/NexQ/commit/5e7206cd1784bace2511e84d5ccfeece82f90290))
* **i18n:** add Japanese (ja) translation of all 31 catalogs ([9db738a](https://github.com/naxhq/NexQ/commit/9db738ad24d14913af5a16e98323f0a4dec1ea6c))
* **i18n:** add Russian (ru) as a Preview UI language ([293ee94](https://github.com/naxhq/NexQ/commit/293ee9444c8152dc3e0337b828fa2f632cc6cde7))
* **i18n:** backend messages in de, es, fr, ja, pt-BR, ru and zh-CN, and a docs section for them ([4a9b2bc](https://github.com/naxhq/NexQ/commit/4a9b2bccf861ce6b5f5762b0e71b9014c56e2509))
* **i18n:** call log, shared components, model picker and app shell strings; no native titles ([fd3cff7](https://github.com/naxhq/NexQ/commit/fd3cff711115b2212a67efb484ea5ff97da79b1b))
* **i18n:** context, memory and voiceprint strings in the context catalog ([a9faafa](https://github.com/naxhq/NexQ/commit/a9faafaedf5473aa72789745b3f3314734ac861e))
* **i18n:** every user-visible backend message is a code the window translates ([e191dd7](https://github.com/naxhq/NexQ/commit/e191dd7e0f5390b314bc11ce791d5f50c64cb6ea))
* **i18n:** French (fr) translation of all 31 catalogs ([d969657](https://github.com/naxhq/NexQ/commit/d969657bc3ebde363e31fd29ff1cf7be8b9c3f37))
* **i18n:** French delta for 3.4.0, 293 new keys and reworded strings ([2543703](https://github.com/naxhq/NexQ/commit/25437038cc8d621073a2743fda4c1eb9836e7393))
* **i18n:** German (de) UI catalogs ([7d2e5e8](https://github.com/naxhq/NexQ/commit/7d2e5e8e36f923c285eeacbcc6ecdb4d687e7d54))
* **i18n:** German delta for 3.4.0, 282 new entries and the reworded English keys ([044ad6e](https://github.com/naxhq/NexQ/commit/044ad6e6b419393d3fd20c32133d5309de13175a))
* **i18n:** i18n-check script for catalogs, placeholders, plurals and raw literals ([62467f8](https://github.com/naxhq/NexQ/commit/62467f86b299344d0860a83af32195a5b5e52fe9))
* **i18n:** i18next setup with namespaces, format helpers and the en-XA pseudo-locale ([b06ea8b](https://github.com/naxhq/NexQ/commit/b06ea8b8272fb2da20e53fda6ce2ab62c51cbd4d))
* **i18n:** launcher and meeting prompt strings in the launcher catalog, hover help on key actions ([f428e1f](https://github.com/naxhq/NexQ/commit/f428e1ff783c3e0d5f33d464a4effb0b8c43ebe0))
* **i18n:** live notes and live brief strings in their catalogs ([ea5a70f](https://github.com/naxhq/NexQ/commit/ea5a70ff7ace9a11b8edc302220e624e7cccca3c))
* **i18n:** meeting details strings in catalogs, hover help on transcript and summary actions ([df1bac5](https://github.com/naxhq/NexQ/commit/df1bac5f66ce698dfbca2e1269b0e273dea2d345))
* **i18n:** move the remaining English prose out of code, no em dashes, platform trash name, real tab names, localized picker titles ([c61169a](https://github.com/naxhq/NexQ/commit/c61169ac7be420a1d144f9b21ceb735c7a17f77a))
* **i18n:** move the remaining raw English literals into the catalogs ([c01fcd1](https://github.com/naxhq/NexQ/commit/c01fcd10b1c650555b70041e40cb62cf9674396b))
* **i18n:** overlay strings in the overlay catalog, header help and coverage tests ([89f8b74](https://github.com/naxhq/NexQ/commit/89f8b741e3483352a8e885bd8677382d3b27a2bf))
* **i18n:** pt-BR delta for 3.4.0, new strings and reworded settings paths ([3692e18](https://github.com/naxhq/NexQ/commit/3692e18d1075e072ea180c1094c3b7fc4d781d6a))
* **i18n:** ru consistency pass, open questions and doc fixes ([1bcd621](https://github.com/naxhq/NexQ/commit/1bcd621ca345334da40d45f166e6a7d262bfb364))
* **i18n:** show built-in AI action names in the interface language ([e7beca6](https://github.com/naxhq/NexQ/commit/e7beca6adef41d78ef816e71004b22e19f6bebe3))
* **i18n:** show the saved default speaker and workspace names in the UI language ([e6b4908](https://github.com/naxhq/NexQ/commit/e6b49080cd091f907331cf7f183dd4f18a66b1f4))
* **i18n:** Simplified Chinese (zh-CN) translation of all 31 catalogs ([8d2b048](https://github.com/naxhq/NexQ/commit/8d2b04842384d4dc5e76c7fc91513884be782472))
* **i18n:** source activity lines, run errors, live notes endings and file checks are codes the window translates ([cc4a6b5](https://github.com/naxhq/NexQ/commit/cc4a6b54d2bb2be60661a145bbf0c44849cc06f1))
* **i18n:** Spanish (es) translation, 31 namespaces ([8953c0f](https://github.com/naxhq/NexQ/commit/8953c0f90f7388676e9077d9ca5ec7b9456ab45c))
* **i18n:** Spanish delta for 3.4.0, 282 new keys and 27 reworded keys ([13c5b12](https://github.com/naxhq/NexQ/commit/13c5b127187787cfb2d92529788a1c0efe4177f2))
* **i18n:** talking points strings in their catalog ([16b7817](https://github.com/naxhq/NexQ/commit/16b78172b21cfae57c3d0985d8e4e53f27cf929f))
* **i18n:** the backend sends user-facing errors as a code, values and an English fallback ([c83292c](https://github.com/naxhq/NexQ/commit/c83292ced0606ba0b22aea81038f37804825b54a))
* **i18n:** the string check sees English in toasts, dialogs, store errors and ui defaults, and they are translated ([71d81dd](https://github.com/naxhq/NexQ/commit/71d81dd3047a062546edfa5a611b17f60b08bcfa))
* **i18n:** the windows show backend messages in the user's language ([a324351](https://github.com/naxhq/NexQ/commit/a3243515362c9244409744f36014cf2f699bd5d8))
* **i18n:** translate the tray menu and tooltip into de, es, fr, pt-BR, zh-CN and ja ([f3f096e](https://github.com/naxhq/NexQ/commit/f3f096e33f9b52f8fa79f1b9cc3d71fcca115b18))
* **i18n:** translation term base with do-not-translate list and per-language style ([fb359c3](https://github.com/naxhq/NexQ/commit/fb359c3d195d3b04b262b1eacff80accde149c42))
* **i18n:** tray and dialog text lives in each language's tray.json, read by build.rs ([fc1a5f2](https://github.com/naxhq/NexQ/commit/fc1a5f275d1eb60eb99b94976cd5ac8d0db8844b))
* **i18n:** tray menu and tooltip text come from a catalog, set_ui_language command ([10190ea](https://github.com/naxhq/NexQ/commit/10190eabe635a3d21c77b1b11bdc2eaecea88296))
* **i18n:** workspace and chat strings in catalogs, help coverage tests for the chat context panel ([7754393](https://github.com/naxhq/NexQ/commit/775439333e5064d3618dd0e99118b81e35a19917))
* **i18n:** zh-CN delta for 3.4.0, 271 new keys and the 27 reworded ones ([afd677e](https://github.com/naxhq/NexQ/commit/afd677e50584fd34ec6aec0c3703063d990ebb40))
* **ipc:** stats report extras, MCP problem kind and OpenCode image support ([83ebc0a](https://github.com/naxhq/NexQ/commit/83ebc0a64b3a9518b5bee5905664de68ada8d104))
* **llm:** OpenCode reports which models read images, and one text for a failed model call ([224aafb](https://github.com/naxhq/NexQ/commit/224aafbd5aa7ff6641b8ac2419f3647b3046fca1))
* **llm:** paste and screenshot ask work with OpenCode, and a model that cannot see images says so before sending ([5065b09](https://github.com/naxhq/NexQ/commit/5065b09ac806ba8a9d740f6ee32a367d686bab78))
* **mcp:** find the live Claude Desktop folder for the Store build, Connect AI apps label and wider nav ([4b263fe](https://github.com/naxhq/NexQ/commit/4b263fe1a69e4cbc8b3f48a733817cec4d405d5e))
* **meetings:** calendar events from an ICS link ([94f1e9b](https://github.com/naxhq/NexQ/commit/94f1e9ba6004cfac8750f66d61a80eb7ebd1d238))
* **meeting:** the Speakers tab lists each remote voice as its own speaker ([f241c16](https://github.com/naxhq/NexQ/commit/f241c165d0c704f05ab8e85b0d7d7ea712122185))
* **models:** pin SHA-256 for 13 more built-in STT model entries ([f23960c](https://github.com/naxhq/NexQ/commit/f23960c81b8d020111fa043745b04a2971966ead))
* **models:** Published accuracy with one link per source, help on every model control ([2b7d02b](https://github.com/naxhq/NexQ/commit/2b7d02b311a2a0ea5e6842ceffcd5ed3090700d7))
* **presets:** Local only (Parakeet) is recommended, Deepgram reads Best quality (online) ([56daf48](https://github.com/naxhq/NexQ/commit/56daf48c6a047f7ae9b0153f141343b71e23e277))
* **privacy:** a private meeting asks first for what you start, and the help gaps from the ME review ([08d8e1f](https://github.com/naxhq/NexQ/commit/08d8e1f11d3623b87261c198ee1d7b5ef6557453))
* **privacy:** manual memory suggestion asks first for a private meeting, Ask keeps the question on a no, help on every row menu item, one bubble on cut rail labels, backend gate tests ([cc5df7c](https://github.com/naxhq/NexQ/commit/cc5df7c05e9f916c31622039103ceff89f8e40f4))
* **settings:** AI Actions on SettingRow with hover help and translated text ([1ab60d0](https://github.com/naxhq/NexQ/commit/1ab60d07e8805abb72588954dc0004e91851b14c))
* **settings:** AI providers tab uses SettingRow, hover help and the settings-llm catalog ([6ab66a3](https://github.com/naxhq/NexQ/commit/6ab66a32775d87fbf672ae78b2cd1e54beb19116))
* **settings:** CLI agent settings use the help and i18n system; no title attributes left anywhere ([65a3086](https://github.com/naxhq/NexQ/commit/65a30861ad1ecfedf70de6fdbc96a81531480699))
* **settings:** Context Strategy uses SettingRow, ui primitives and the settings-context catalog ([fa3c8b6](https://github.com/naxhq/NexQ/commit/fa3c8b612977a72c4504654d030e3383e1f9618c))
* **settings:** General, Hotkeys, About, Network, Retention and the smaller tabs use SettingRow help, ui primitives and t() ([12aed5b](https://github.com/naxhq/NexQ/commit/12aed5b8b3fc65807d0eb6608a28436de107ee24))
* **settings:** personal sources and translation tabs use SettingRow help, ui primitives and t() ([714ea95](https://github.com/naxhq/NexQ/commit/714ea95f9e16685dba0b3bb2e149410312b0d3a7))
* **settings:** show the Language picker; no-engine note points to STT Providers ([fd0f486](https://github.com/naxhq/NexQ/commit/fd0f4869203d8fee3ca1484fbbf1eb564f7c0ef6))
* **settings:** STT tab uses SettingRow, hover help on every control and the settings-stt catalog ([4033cd5](https://github.com/naxhq/NexQ/commit/4033cd55598e18f705b55ff152798b43311563c3))
* **speakers:** speakers is the only switch, one pure method chooser decides who tells voices apart ([752f616](https://github.com/naxhq/NexQ/commit/752f616c8fb5904b1bbbb4604fc8fd23d8d46de2))
* Start on Login registers a hidden tray start at Windows sign-in ([12f46a0](https://github.com/naxhq/NexQ/commit/12f46a06b7fc1d45de67a1f3913c879ddf5ee401))
* **stats:** Stats row in the rail, This month card, pace for You and Them, turns, when you meet, length and kinds ([fd7f312](https://github.com/naxhq/NexQ/commit/fd7f3128afd478fe2e8b0ec68d165e0400fda13f))
* **stats:** them pace, turns, when, length, kinds and 12-week talk balance ([e1afff5](https://github.com/naxhq/NexQ/commit/e1afff5be03d619145429d503d9091988fe810f7))
* **stt:** add Orukeet as a local Parakeet TDT model ([b5d9ff4](https://github.com/naxhq/NexQ/commit/b5d9ff4b470145c516ddb9d16334755b7a0aefdd))
* **stt:** add streaming GigaAM v4 ([218b283](https://github.com/naxhq/NexQ/commit/218b283eb3723b008befb3a2f3863725b7b07187))
* **summary:** one Summary concept: no background AI recaps, a summary after each meeting, Summarize for the rest ([ab06d34](https://github.com/naxhq/NexQ/commit/ab06d342ac2c0268b125495d3a0191239882dc5c))
* **ui:** app context menu, livelier meeting list, Add recording beside Start, Stats entry ([8707c67](https://github.com/naxhq/NexQ/commit/8707c6704108eb99f812d46a8c6a1509fcd9c2bf))
* **ui:** HelpTip, Term and SettingRow, hoverable Tooltip, glossary of 31 terms ([55ae014](https://github.com/naxhq/NexQ/commit/55ae014d9a0d7116011d10b53db250ebdabf12e2))
* **ui:** one hover bubble for every help and hover popup ([155a0b7](https://github.com/naxhq/NexQ/commit/155a0b7764363ab654bbcd06b88fe781d6879e4c))
* **ui:** trimmed text shows its full text on hover everywhere ([feacf52](https://github.com/naxhq/NexQ/commit/feacf52292965e742e77fd6501819d6653c78542))
* **vocabulary:** Used now first, keyterms read from the Vocabulary, one speakers setting, extra prompt for Groq ([9c256d3](https://github.com/naxhq/NexQ/commit/9c256d33ad2e48f943cdccbeedefc08a85eece86))
* **wizard:** local-first first run, Parakeet download with progress, hover help on every step ([9f1d94e](https://github.com/naxhq/NexQ/commit/9f1d94e3b53fd9277dff59cb63ff4b63d7e9a63d))
* **workspace:** compact stats line, Stats apart from the workspace list, context graphic in every state ([854cfaa](https://github.com/naxhq/NexQ/commit/854cfaa1b718bfb403c73ed9f102bcb60f6b1abb))


### Performance Improvements

* **i18n:** load catalogs per screen, only common, help and app stay in the entry chunk ([3280375](https://github.com/naxhq/NexQ/commit/32803754bf44ab23c6ac954498e3ad06c241d767))
* **search:** ensure_cards finds the meetings without a card in one query and writes the cards in one transaction ([7cebee6](https://github.com/naxhq/NexQ/commit/7cebee6a1a18fc7f2e384b6aa3c7b28e20bcd35b))


### Reverts

* **i18n:** leave the live notes and brief settings forms to the settings work ([120bba4](https://github.com/naxhq/NexQ/commit/120bba4d2239fce81e051e49da20268bd183b447))
# [3.3.0](https://github.com/naxhq/NexQ/compare/v3.2.2...v3.3.0) (2026-12-03)


### Bug Fixes

* **audio:** a web call is followed in the browser it was seen in, else the one playing audio ([52178ee](https://github.com/naxhq/NexQ/commit/52178ee6a2a724cd7d95247f1e0c7c24eb2966cd))
* **audio:** per-app capture covers every app the meeting detector recognizes ([5166c8a](https://github.com/naxhq/NexQ/commit/5166c8a2443412f61b6dd5a8ca00413c7e8ef31b))
* **detect:** a start waits for a meeting that is still setting up, so two starts at once make one meeting ([ee5eb6b](https://github.com/naxhq/NexQ/commit/ee5eb6bbb793f7fb33611f53d36b2d1a050917dd))
* **detect:** an Undo that does not delete the meeting lets its summary, title and export run again ([60e5e43](https://github.com/naxhq/NexQ/commit/60e5e43d5471cc80a72afe0f28bde683046455e2))
* **detect:** Undo after the first minute says it's too late instead of doing nothing ([57c21e4](https://github.com/naxhq/NexQ/commit/57c21e4766afc0b8a171476c5734eab846cb25e0))
* **import:** an imported meeting is dated from when it was added, so retention counts its age from the import ([2dc4741](https://github.com/naxhq/NexQ/commit/2dc4741a64a64d8f53dfa66f2e76f9d56f907e0d))
* **import:** one provider list for both dialogs with the radio keyboard pattern; the upload note names every cloud service; the language reason names the language ([c161e20](https://github.com/naxhq/NexQ/commit/c161e2017a56bbf258adba75889a5bc83071ad65))
* **import:** only files on a drive letter of this PC are taken, whatever the slashes in a network or device path ([df8dd38](https://github.com/naxhq/NexQ/commit/df8dd384006229b8aa1c294ec39080646dd575c2))
* **import:** the provider list follows the radio keyboard pattern; unambiguous easing class ([302410e](https://github.com/naxhq/NexQ/commit/302410e6c8d92d3b995c74b8bb71572b6ddecffa))
* **jobs:** an import that finished before the launcher listened still gets its summary, title and export ([1e9008c](https://github.com/naxhq/NexQ/commit/1e9008c4783413e1ecebdfe10abe4a86b7525753))
* **jobs:** classify the take_finished_jobs command for the workspace guard ([f92a22c](https://github.com/naxhq/NexQ/commit/f92a22c77a9eb199c44e8d173b0adedb8b5e6b6c))
* **jobs:** reports that arrive while the job list is being read are laid over it, not lost ([a8a1922](https://github.com/naxhq/NexQ/commit/a8a1922c8998c05a8d172879c34e2f0883603474))
* **jobs:** retention leaves a meeting alone while a job for it waits or runs ([7d4058c](https://github.com/naxhq/NexQ/commit/7d4058ce63899fe3c605d493ca464bede4f62510))
* **jobs:** retranscribe is local when either side is, one job per meeting, no file path after a job ends; import languages come from the registry ([260a05f](https://github.com/naxhq/NexQ/commit/260a05fcd5404efcab81ff66838e258cacbb6fef))
* **meeting-prompt:** Undo only in a meeting's first minute, and hover holds the pill for a capped time ([794429b](https://github.com/naxhq/NexQ/commit/794429b888c6d00e95417bf264c7d5e94ac22fc0))
* **models:** the 2023-06-26 zipformer is 66M parameters, not 20M ([7dfb24f](https://github.com/naxhq/NexQ/commit/7dfb24fb571b51445e578aaae8e040ae015703dc))
* **models:** whisper models that cannot keep up read Files only on most PCs, matching the live labels ([6024189](https://github.com/naxhq/NexQ/commit/6024189bdd1c23908f7a8c0b05f93e7042cc72e8))
* **notes:** deleting the last topic clears the chapters saved before when the notes end ([0b69cca](https://github.com/naxhq/NexQ/commit/0b69ccaac56f091c668f23415e68aad09c9e96df))
* **notes:** the final pass loop no longer trips clippy's while_immutable_condition ([5102e3b](https://github.com/naxhq/NexQ/commit/5102e3bb3a5897cfdf3881c60d8f8066e41fc5b8))
* **retranscribe:** a failed or stopped job shows its error with Retry and Remove, and Transcribe again comes back after Cancel or Remove ([dde9cfc](https://github.com/naxhq/NexQ/commit/dde9cfc11ef3f76217067b6709c5570c5a802274))
* **security:** custom model paths stay inside the custom folder, and imports refuse network and device paths ([c9640cf](https://github.com/naxhq/NexQ/commit/c9640cf58ca3291b5cb9f9c10552548c17e06a33))
* **security:** model file parser refuses bad lengths ([d5fd9dd](https://github.com/naxhq/NexQ/commit/d5fd9ddf6fe8989f95c2b2ec4474faaa1b2ba934))
* **stats:** a meeting's day uses the time zone offset in force when it was held ([a12144e](https://github.com/naxhq/NexQ/commit/a12144ee3e33fb42ad042ffaab979296058f0c10))
* **stt:** local live text comes sooner after a soft start: first partial at 300 ms, 150 ms retry after an empty decode, 600 ms between partials ([ca463ca](https://github.com/naxhq/NexQ/commit/ca463ca8e067676145e63f4c5f5782e4a46073e1))
* **stt:** the Nemotron thread rule uses the session thread count, and the residency test ignores the session counter ([3c3e3f0](https://github.com/naxhq/NexQ/commit/3c3e3f0febb7dd29e0f45899615322da9afe6856))
* **transcripts:** compare lines versions on the meeting clock, relative or epoch ([7b648de](https://github.com/naxhq/NexQ/commit/7b648de843819ad830f24aca6fffcda1f6c969ea))
* **ui:** a named settle easing for the workspace chevron, and the import module drops its unused import ([070bbec](https://github.com/naxhq/NexQ/commit/070bbec840ad5e4b1d46e3cbd21e95c124ecf1b0))


### Features

* **audio:** capture only the call app for Them ([1cd8287](https://github.com/naxhq/NexQ/commit/1cd8287c422b043fff163c2aeedd47463fc15be8))
* **detection:** more call apps, a per-app choice, and a pill that ends the meeting with the call ([4e71815](https://github.com/naxhq/NexQ/commit/4e71815ff7d591a45a7c9a7ad23ff9cb7fd17aa1))
* **import:** turn a recording file into a meeting in the background ([a97770f](https://github.com/naxhq/NexQ/commit/a97770ff6003a6070c6a127d0570345c4519657d))
* **launcher:** meeting stats ([cb5c765](https://github.com/naxhq/NexQ/commit/cb5c76552f34d7e02c1bd9ea754e79fdc1d15c85))
* **meetings:** add a meeting from a recording ([7c8792b](https://github.com/naxhq/NexQ/commit/7c8792b2c90767297a877633ceefff0b8788a56b))
* **meetings:** edit transcripts without losing the original ([03e66f1](https://github.com/naxhq/NexQ/commit/03e66f11ecadd01fce92a7bdfae85f9788564932))
* **meetings:** transcript versions and re-transcribe ([6792173](https://github.com/naxhq/NexQ/commit/6792173e040dc689e28b856694d84a572d9db96c))
* **overlay:** live chapters from live notes ([bf941e3](https://github.com/naxhq/NexQ/commit/bf941e32a14d1dfead1331497ffdc4ac107ca42a))
* **stt:** add your own model file ([34c2a15](https://github.com/naxhq/NexQ/commit/34c2a151f0e5e8bf3e982373fa2cf4561da51ddd))
* **stt:** free idle models ([3205acb](https://github.com/naxhq/NexQ/commit/3205acb59311a9323eb2fbc04af3cb48c5de0b5c))
* **stt:** model details and speed check ([bdfb20b](https://github.com/naxhq/NexQ/commit/bdfb20b9043de55e3d60afb1328a7db33e759425))
* **stt:** Nemotron streaming models for live transcripts ([addc5fd](https://github.com/naxhq/NexQ/commit/addc5fde651b2add7cb577eba7c39530dbdef404))
* **stt:** sort and filter models ([3ec7415](https://github.com/naxhq/NexQ/commit/3ec7415a92a22f718f096c4be24ca32a8fe6e628))


### Performance Improvements

* **import:** Deepgram gets Ogg Opus instead of a WAV copy, and the decode buffer is reserved from the file's length ([cb6ede0](https://github.com/naxhq/NexQ/commit/cb6ede003bad9dac9b113d861140375aeb9d8251))
## [3.2.2](https://github.com/naxhq/NexQ/compare/v3.2.1...v3.2.2) (2026-12-01)


### Bug Fixes

* **llm:** OpenCode's Google models work with a GEMINI_API_KEY, and a refused key asks to sign in again ([#197](https://github.com/naxhq/NexQ/issues/197)) ([08a0bc2](https://github.com/naxhq/NexQ/commit/08a0bc239d00a91bb27b7598c543cdab06013a1b))
## [3.2.1](https://github.com/naxhq/NexQ/compare/v3.2.0...v3.2.1) (2026-12-01)


### Bug Fixes

* **llm:** OpenCode is on (Windows, Beta), with your own provider accounts and the models you pick ([#195](https://github.com/naxhq/NexQ/issues/195)) ([8e96d60](https://github.com/naxhq/NexQ/commit/8e96d60a3fc9a35afadb0262b2dbfeb9e44ac79c))
# [3.2.0](https://github.com/naxhq/NexQ/compare/v3.1.0...v3.2.0) (2026-12-01)


### Bug Fixes

* **db:** a failed new step doesn't hide workspaces ([c72b4fd](https://github.com/naxhq/NexQ/commit/c72b4fddffe2985436a4bb54da09c2b5c2091a5a))
* **launcher:** a blocked Start is one message, and a start error clears when the setup changes ([a518881](https://github.com/naxhq/NexQ/commit/a5188815d148fe4e682da49a3ffef80899117bb5))
* **mcp:** Claude Desktop from the Microsoft Store is copy-config only ([5cec275](https://github.com/naxhq/NexQ/commit/5cec2751328a586e470643d36c277d660c804e6c))
* **meetings:** auto-summary never blocks your questions ([35a47c0](https://github.com/naxhq/NexQ/commit/35a47c0e6dd9b1dbf96bb0bdc5e8b50f41736672))
* **meetings:** live AI titles during the meeting ([e266ac6](https://github.com/naxhq/NexQ/commit/e266ac6e44414ff491c0fdbbdec3bafb9a73138c))
* **meetings:** post-meeting marker can't come back ([4663c78](https://github.com/naxhq/NexQ/commit/4663c78d77e6dd43db093c118feef5e2d83a8bb3))
* **meetings:** post-meeting waits for both windows ([fbdc36e](https://github.com/naxhq/NexQ/commit/fbdc36e282e836a505653a52a9689a85ff764dab))
* **meetings:** upgrade notice says what actually runs ([1dd0d27](https://github.com/naxhq/NexQ/commit/1dd0d27809b67bd8368f7d1d6ecc502c30fa0016))
* **meetings:** views update after cleanup and auto-summary ([e09630b](https://github.com/naxhq/NexQ/commit/e09630b9388378fc948698ef33257113a921a452))
* **network:** CLI agents don't inherit a proxy you turned off ([0f0af84](https://github.com/naxhq/NexQ/commit/0f0af843c04ee0a1039e4ee2c11c80dde66712d9))
* **network:** proxy password survives a mode switch ([ffae26c](https://github.com/naxhq/NexQ/commit/ffae26c6afb085c733ac20798d8923664fed39ae))
* **notices:** upgrade notice says during and after each meeting, and names a custom AI server ([eba3c06](https://github.com/naxhq/NexQ/commit/eba3c06b8537928f65dcebe03877cad1dae81ed9))
* **player:** right volume when switching meetings ([da23e52](https://github.com/naxhq/NexQ/commit/da23e5214e962f49c983ff1024df03400d113cab))
* **post-meeting:** a resumed run does not export a second time ([c5b4cd2](https://github.com/naxhq/NexQ/commit/c5b4cd2d8a49ff4481cb5c25ce3702c24258cfc0))
* **privacy:** never switch a side to a cloud provider on load ([eaad97f](https://github.com/naxhq/NexQ/commit/eaad97f5c16131b1afc8b9dfdccccb536da07eda))
* **security:** backend-only credential keys checked after normalization ([6fc5c4d](https://github.com/naxhq/NexQ/commit/6fc5c4d03b8f1f80033eda7a7e3b19b93ab7ee03))
* **security:** credential names must be plain ASCII ([b4a6421](https://github.com/naxhq/NexQ/commit/b4a64214eb647c37e23a109f11f469f251feb1cc))
* **security:** export folder chosen and kept by the backend ([bc803ac](https://github.com/naxhq/NexQ/commit/bc803acd58525e1f704b56d2ad3e055ddbcd2d78))
* **security:** export folder kept in the credential store ([011b13a](https://github.com/naxhq/NexQ/commit/011b13ab9d0baa6010e524fa0e9d54fbb689ab89))
* **security:** reserved credential names match every case folding ([8aff869](https://github.com/naxhq/NexQ/commit/8aff86912ee88fd1f4eb8539472dc3a055264b05))
* **security:** safe title cleanup and locked-down export writes ([7854f0f](https://github.com/naxhq/NexQ/commit/7854f0fb7855bb6311cd5040789033b03621fd7b))
* **security:** webview file access can't reach the export folder file ([2cf75fe](https://github.com/naxhq/NexQ/commit/2cf75fe02f0c05a844d1fe74a140cf98a1228a02))
* **settings:** calm Store-build Claude Desktop row with an inline Copy config ([a9b1f3c](https://github.com/naxhq/NexQ/commit/a9b1f3cc662c65517a89285de239917cff4c79b5))
* **settings:** clearer AI apps access and proxy help ([3b85ec0](https://github.com/naxhq/NexQ/commit/3b85ec0a4ddffbb311f25677dd66e1c171dcc713))
* **stt:** Deepgram keyterms stay within limits ([52b4bee](https://github.com/naxhq/NexQ/commit/52b4beef40cef8219eb52bd0014976e3f519bec1))
* **stt:** first live words come sooner ([6bd7cd0](https://github.com/naxhq/NexQ/commit/6bd7cd04aae1f6a578de592f79698cd772059bd9))
* **stt:** honest whisper.cpp live labels ([796a051](https://github.com/naxhq/NexQ/commit/796a051e0182590a7ae612bd3baf513ad468717a))
* **stt:** honest whisper.cpp live labels, and the live note where the engine is chosen ([0b93b17](https://github.com/naxhq/NexQ/commit/0b93b17e756b20a6e3f58f7a37486c250814948b))
* **stt:** live text no longer waits for 20 s segments ([82ac42a](https://github.com/naxhq/NexQ/commit/82ac42aadcb693ffb9774abb72b4d4a8c0364270))
* **stt:** two local sides share the CPU ([7e30087](https://github.com/naxhq/NexQ/commit/7e300871703768c0cb90fe59dccd052c99f90b54))
* **stt:** whisper.cpp uses the VAD for silence and line ends ([ea81d9a](https://github.com/naxhq/NexQ/commit/ea81d9ac1370524195857cac61c25344685cda32))
* **toast:** an action runs once ([9678788](https://github.com/naxhq/NexQ/commit/96787886cdf8cb891320aedfb2e05303b7fa3f1b))
* **types:** close the vocabulary type after merge ([20cedc3](https://github.com/naxhq/NexQ/commit/20cedc318a21d795948caadd4445a0dcab6a21d7))
* **ui:** app tooltips instead of native titles for Keep, the kept pin and the last workspace chip ([ca4ff65](https://github.com/naxhq/NexQ/commit/ca4ff65ee53a5dfeaaa4cebced4f307dd416f85f))


### Features

* **about:** open source licenses link ([a48a37a](https://github.com/naxhq/NexQ/commit/a48a37ae845f2a304fff5602323eb93c0f80fe7e))
* **llm:** OpenCode as a CLI agent ([f6a47d7](https://github.com/naxhq/NexQ/commit/f6a47d7f06e49c31bb382c600a838a06c41b9679))
* **mcp:** let other AI apps read your meetings ([4b253f8](https://github.com/naxhq/NexQ/commit/4b253f87706b77df3f5b54110b3f6c7f49084882))
* **meetings:** AI titles, auto-summary that runs, WebVTT and auto-export ([e5ce350](https://github.com/naxhq/NexQ/commit/e5ce350d4cdd93713fe5b679cf0bf466f7c41b7b))
* **meetings:** choose how long recordings and transcripts are kept ([f924ad4](https://github.com/naxhq/NexQ/commit/f924ad47fe1cd4b2a374985435b44e3081a9c369))
* **meetings:** tell upgraders that Auto-Summary now runs ([bd5ea25](https://github.com/naxhq/NexQ/commit/bd5ea25422cf9d37476ef6cebe70145e33610bb7))
* **network:** proxy support for all outgoing connections ([68f7376](https://github.com/naxhq/NexQ/commit/68f73768840e3ef1fadda3316c8904c7e063b720))
* **recording:** keep You and Them on separate tracks ([8bd0974](https://github.com/naxhq/NexQ/commit/8bd09747056c4396ba3f7ab6650790299a6fe067))
* **stt:** custom vocabulary for better names and terms ([389aa45](https://github.com/naxhq/NexQ/commit/389aa450bb7618567e846a9fbc48f1f341ea6699))
* **stt:** Silero VAD for local engines ([73ae009](https://github.com/naxhq/NexQ/commit/73ae0094b4bcab746cfd7d431c8d8a4099950f75))
* **stt:** tell the person once per meeting when Deepgram refused their vocabulary ([c27c75e](https://github.com/naxhq/NexQ/commit/c27c75eda8630e3b18d129aaf977ee95fc1bd219))
# [3.1.0](https://github.com/naxhq/NexQ/compare/v3.0.0...v3.1.0) (2026-12-01)


### Features

* **overlay:** pick transcript lines to ask about ([#183](https://github.com/naxhq/NexQ/issues/183)) ([31fab37](https://github.com/naxhq/NexQ/commit/31fab377f607adfb251dd070f5f846b980d62f3c)), closes [#182](https://github.com/naxhq/NexQ/issues/182)
# [3.0.0](https://github.com/naxhq/NexQ/compare/v2.45.0...v3.0.0) (2026-11-26)


### Bug Fixes

* **a11y:** every dialog and control has a name, the start dialog keeps focus ([71b0668](https://github.com/naxhq/NexQ/commit/71b0668cab015e2bf63a8bc93adeaf2af4c4a463))
* **app:** one place for data paths, unreadable settings are recovered, and startup waits for the upgrade ([e4f3609](https://github.com/naxhq/NexQ/commit/e4f3609dcd1f09de96c6d2fc7f9962ded54e30af))
* **app:** plain sentences instead of JavaScript errors in the new panels ([6da26c6](https://github.com/naxhq/NexQ/commit/6da26c668feaa708767b64579b485ddb9e10b066))
* **app:** the damaged-settings notice asks once and ignores an odd answer ([55e010c](https://github.com/naxhq/NexQ/commit/55e010c7397b1c7208ec984b7d66a0dd1943f24a))
* **brief:** the workspace's switch is the only one, so it can be turned on ([3e2427e](https://github.com/naxhq/NexQ/commit/3e2427ebb80333a1dba5f0fb1f321c9eb8be74d7))
* **chat:** tool approvals and activity reach the answer they belong to ([faf03ce](https://github.com/naxhq/NexQ/commit/faf03cefcd20b502876311f3172cb10bab828be3))
* **ci:** no local report file in a test; folder files on macOS are checked by the open descriptor's path ([880b5b8](https://github.com/naxhq/NexQ/commit/880b5b803547d6e992109437fd168cea301d728b))
* **db:** a locked database is never treated as damaged, and a failed recovery changes nothing ([fa9f84b](https://github.com/naxhq/NexQ/commit/fa9f84b9bf5e29286438240a0a0e14c2d1258c29))
* **live-notes:** consent changes act only on the live meeting and always tell the truth ([3707f0c](https://github.com/naxhq/NexQ/commit/3707f0ce9f58b98e59b390f6733c69d688e8443f))
* **live-notes:** follows the workspace restart rules ([2fb91b3](https://github.com/naxhq/NexQ/commit/2fb91b31205a57108cf9d045c554d5460d952160))
* **live-notes:** one scope for brief and memory, instant revocation, nothing revived after deletion ([688f1db](https://github.com/naxhq/NexQ/commit/688f1dbb89b6b99c7422ee61eac16a4d1ddc5430))
* **live:** a raised cap survives restarts, one last try at the end, and the brief's topic is never empty ([9f8b998](https://github.com/naxhq/NexQ/commit/9f8b99800f52e126bf73c85737427c46270d716d))
* **live:** no path starts a run over the token cap ([6ac05d6](https://github.com/naxhq/NexQ/commit/6ac05d6035c67deaf070e199791a24899b5ed311))
* **live:** notes and brief report their true state, resume, and name the cheapest model ([de279e1](https://github.com/naxhq/NexQ/commit/de279e18e8f25fd9162c85cded8f830767b2da61))
* **live:** notes say what they missed and fill it in, and a changed provider applies to the next run ([a3e6f03](https://github.com/naxhq/NexQ/commit/a3e6f033a44bea75b87592785a1cfd0917985532))
* **notes:** a run still going when the meeting ends is bounded, and what it missed is said ([66cc733](https://github.com/naxhq/NexQ/commit/66cc733ef6cb1b2342e46385ce588c3787880b99))
* **notes:** how notes ended in one sentence, recaps can be tried again, readable text on every screen ([052d7be](https://github.com/naxhq/NexQ/commit/052d7bec29c569bca24d78390fce6fbd8c8c59e1))
* **notes:** moving from LM Studio to an online provider is announced too; docs for this round ([49c24df](https://github.com/naxhq/NexQ/commit/49c24df6f06144824ce6225234e0bd640e269648))
* **notes:** panels follow the backend's state and actions ([b49af0a](https://github.com/naxhq/NexQ/commit/b49af0abb2f7b085f4629a3240d63407e357bdc7))
* **notes:** the notes tab shows how the notes ended, panels keep readable contrast ([b306a57](https://github.com/naxhq/NexQ/commit/b306a57f53bf000404bb7bcd6d556b0257a62ad3))
* **notes:** true end reasons, manual updates in one press, running between passes; no build warnings ([20f3bd7](https://github.com/naxhq/NexQ/commit/20f3bd79274d9595147354feed660bfcc2970ca9))
* **notes:** what the notes missed is worked out from what was saved, whatever ended them ([642a4a3](https://github.com/naxhq/NexQ/commit/642a4a32bcbcfe4784dd784365d29058525b742d))
* **overlay:** a configured provider stays in the footer list, meeting text is readable in both themes ([f5096ab](https://github.com/naxhq/NexQ/commit/f5096ab4d322f92410625f3fe9976a539e719007))
* **overlay:** an off Last N min, Notes or Tools chip is a plain outline with readable text ([9a721f4](https://github.com/naxhq/NexQ/commit/9a721f482515d4279b09cc541227a0fd08a950fe))
* **overlay:** an old Notes pill turned off never turns Knowledge off ([9071687](https://github.com/naxhq/NexQ/commit/9071687b2c52bf778a56722de3aedbf4387ee78b))
* **overlay:** Brief and Live notes empty states read on one line and wrap only when the panel is narrow ([0aeed23](https://github.com/naxhq/NexQ/commit/0aeed23bba16e884cef5811fa3528afe178c7014))
* **overlay:** Checked off strikes only the words that were spoken, in every block ([d0b5c0a](https://github.com/naxhq/NexQ/commit/d0b5c0ac0794390d882ea6b4e1905f950da7658f))
* **overlay:** every menu stays inside the window, tabs stay reachable, panel titles aren't repeated ([dd85f9d](https://github.com/naxhq/NexQ/commit/dd85f9d2c962a84fdeb932a74af10655dd9cadd1))
* **overlay:** every picker opens inside the window at any size, light theme reaches the meeting window ([9b22d30](https://github.com/naxhq/NexQ/commit/9b22d30f6c6e2a1c516950a12fa5a8f4b8d6d725))
* **overlay:** every transparency level is really see-through, text stays readable through a halo ([174d3e2](https://github.com/naxhq/NexQ/commit/174d3e2b8422f1b87a6a8bcd08bee7b23022177d))
* **overlay:** footer pickers and the model card grow from their button instead of sliding in from the top of the window ([7b87f55](https://github.com/naxhq/NexQ/commit/7b87f554365988c65a655cb37656162123676d07))
* **overlay:** locked layouts still show and hide panels, narrow windows tab the smallest pair ([0f30d50](https://github.com/naxhq/NexQ/commit/0f30d502e45f4a0ec3ce0587bb291687a5b078a9))
* **overlay:** My voice keeps the spoken line on the reading line, and the Checked off strike follows the spoken word ([c658d16](https://github.com/naxhq/NexQ/commit/c658d166222adf05e787e2b180a29f6b75036406))
* **overlay:** one header row, locked panels explain themselves, layout delete has undo ([2835544](https://github.com/naxhq/NexQ/commit/28355443d87388faaaa2c97b0ccd67648669b92a))
* **overlay:** panels stay readable when see-through, small sizes fit, every control named ([04f9827](https://github.com/naxhq/NexQ/commit/04f9827c81fd36a009a071d8b95c8574d8c50a53))
* **overlay:** Resume, Back and Go to share one bottom column and never overlap ([91843bd](https://github.com/naxhq/NexQ/commit/91843bd5f92b971b4cb74be02949b0b63a7eab9f))
* **overlay:** the footer never overlaps, whatever the names ([0091f16](https://github.com/naxhq/NexQ/commit/0091f1659174d4be649e4857bd3f82bfc8568477))
* **overlay:** Tools start off in a meeting until turned on, as in 2.45 ([4800032](https://github.com/naxhq/NexQ/commit/4800032bb262d799de184606e71beeba6a12c266))
* **security:** an update of ended notes stops at once, role tags never pass as generics, edited documents are never served stale ([4e09b95](https://github.com/naxhq/NexQ/commit/4e09b95dae3244dea125c7805daa2f392aad41d2))
* **security:** API keys never appear in a request's address or error text ([4df979a](https://github.com/naxhq/NexQ/commit/4df979a9943305067c703a9a2aafcfaca12d698d))
* **security:** cancelling reaches the call in flight with a hard bound, closing tags checked strictly ([19a752f](https://github.com/naxhq/NexQ/commit/19a752f0d693fc8d89c8db3c38e3a1460d717c9b))
* **security:** documents and talking points are fenced data in every prompt, checks see look-alikes, ordinary text is unchanged ([0637187](https://github.com/naxhq/NexQ/commit/06371873fb2bd2f64a81179ddf73dd4ea9a2210a))
* **security:** every invisible character is removed, checked for every code point on both sides ([54fd2c6](https://github.com/naxhq/NexQ/commit/54fd2c692d526051109e289c7fed9142dd33266f))
* **security:** prompt markers survive look-alikes, spacing, file names and size caps ([7d40296](https://github.com/naxhq/NexQ/commit/7d4029652af920c15d51c36377acfd723fb55a0b))
* **sources:** a server or folder exists once in Settings, workspaces only link to it ([6398841](https://github.com/naxhq/NexQ/commit/63988414b9ca6fc636872089a006bd89ede6aa37))
* **sources:** merging saved duplicates is decided by the backend from what it holds, never from the webview ([78c447c](https://github.com/naxhq/NexQ/commit/78c447cd38601458bba1bc3e276501f9651831b8))
* **talking-points:** a meeting's edit never overwrites a newer one ([264ade4](https://github.com/naxhq/NexQ/commit/264ade410c78deb6852ac985f5ba8eaeb6966d08))
* **talking-points:** filler words never make a Go to offer, and a clearly better place is offered at once ([d971ed4](https://github.com/naxhq/NexQ/commit/d971ed407db621a6d907eb29e08cc9aab8ade822))
* **talking-points:** Go to offers appear in time and expire ([f1b340e](https://github.com/naxhq/NexQ/commit/f1b340e65a4de8fc6e79da6964e84914d13fe6ae))
* **talking-points:** no stale writes, deleted notes stay deleted ([09a7dae](https://github.com/naxhq/NexQ/commit/09a7daeeb8617c3e7c17e38429366361bfe8c80f))
* **talking-points:** notes are stored exactly as typed and autosave never moves the caret ([f0a3bbe](https://github.com/naxhq/NexQ/commit/f0a3bbe3dca2db0d12a579804253ab43ffc7bfba))
* **talking-points:** pasted text is cleaned after it is parsed, with the shared rule ([3419e81](https://github.com/naxhq/NexQ/commit/3419e8144c8f12bad528c47805fe9fde2b5e8eb4))
* **talking-points:** the editor opens wide and Go to suggestions stay while off script ([b62fe12](https://github.com/naxhq/NexQ/commit/b62fe1209e0e616a3dba27b36aef3b38fb058f4c))
* **ui:** bullets visible, no Windows-drawn tooltips in the meeting window, first maximise remembered, one sentence per notes ending ([002c4fb](https://github.com/naxhq/NexQ/commit/002c4fbd852cc48629f756f3a3dfd247140027aa))
* **ui:** meeting tabs fit with one AI menu, quiet scrollbars, one dialog style, notes headings without a stray line ([2a15164](https://github.com/naxhq/NexQ/commit/2a15164ef5f6f4155d5e6c7aea29e0b68759d137))
* **ui:** primary buttons in the new screens have readable labels ([d1d5eea](https://github.com/naxhq/NexQ/commit/d1d5eea674fb6beff7490476c8fd47e726ef393e))
* **ui:** readable colours in both themes, kept by a contrast test ([6880419](https://github.com/naxhq/NexQ/commit/6880419ab43275ee5423c5141932ac7dd4947055))
* **ui:** readable text on every remaining screen, notices stack, meeting window reads when see-through ([dbfadb5](https://github.com/naxhq/NexQ/commit/dbfadb5c7dc037d9955777ba84442b425f1951ce))
* **ui:** small windows fit, refused tools link to their setting, empty notes in plain words ([cb09bd3](https://github.com/naxhq/NexQ/commit/cb09bd32a90aa8e4643ab717393a5269004d3e07))
* **windows:** a taskbar or captions change moves nothing, reset reaches both windows ([6b6f681](https://github.com/naxhq/NexQ/commit/6b6f6810239b5784cd937b2f91238e4c470aa5fe))
* **windows:** a window whose monitor is unplugged moves to the main monitor, and returns when it is back ([b50d538](https://github.com/naxhq/NexQ/commit/b50d538cfb5ccd4f192585c6bc81b769682db63a))
* **workspace:** a meeting always starts, note edits restart once, dead commands removed ([8c4e564](https://github.com/naxhq/NexQ/commit/8c4e56453b163f4396360f41da4a174f5d4361ef))
* **workspace:** a Not filed place, answers keep their room, dialogs name what they removed ([03dbb6e](https://github.com/naxhq/NexQ/commit/03dbb6eaf0e49e68385847ca881a40acd267c706))
* **workspace:** a refused tool's line stays with the saved answer ([1f7f13d](https://github.com/naxhq/NexQ/commit/1f7f13d979530a68e90f2f88129578cea7c0e311))
* **workspace:** a stuck index never blocks recaps, empty notes say so, refused tools say why ([61f3778](https://github.com/naxhq/NexQ/commit/61f377862177b79aa70930ec66fe90f96a6d9541))
* **workspace:** access is checked and the answer saved in one step, on every way a run can end ([f6ba91b](https://github.com/naxhq/NexQ/commit/f6ba91b342a80e5ad87dc8a74bb84e5d417a020f))
* **workspace:** an answer stops when something it used leaves the workspace ([ceee3eb](https://github.com/naxhq/NexQ/commit/ceee3eb32741b294ba47fc1ae094fe98c3007b46))
* **workspace:** answers carry their sources, cached context, errors that stay errors ([17eb2cd](https://github.com/naxhq/NexQ/commit/17eb2cd1cd69c2651449c86080cfa1ee1e9637fa))
* **workspace:** background runs are cancelled after a change commits, and memory runs follow the meeting ([63519fe](https://github.com/naxhq/NexQ/commit/63519fe091b0776d3d176096d20db6d11d7912e0))
* **workspace:** chat status for screen readers, invisible characters never shown ([37d2f0a](https://github.com/naxhq/NexQ/commit/37d2f0aba146ffc484389164fe9b0c9165053e25))
* **workspace:** citations open near their line, recaps follow one meeting, one rule cancels background runs ([003d5ed](https://github.com/naxhq/NexQ/commit/003d5ed40ecde293fdc371e3a2aa0d2a8246bd39))
* **workspace:** content is never altered, recaps report failures, unfiled meetings are refused memory ([36c5fb2](https://github.com/naxhq/NexQ/commit/36c5fb21696f07d4ffb309b80699df4f1c250e55))
* **workspace:** context shows what is available against what is sent, small documents go in whole, depth text follows the real budget ([b759904](https://github.com/naxhq/NexQ/commit/b759904f17d08cfacafbf4de898907c16d5c420e))
* **workspace:** get_context_budget sits with its neighbours in the command lists and wrappers ([b64158a](https://github.com/naxhq/NexQ/commit/b64158ab90012e99ed80addaffbc803f68ccbc16))
* **workspace:** hidden characters are removed after formatting too, and from questions ([19d312f](https://github.com/naxhq/NexQ/commit/19d312fff8c2e89d1d9d6a25e640a613e2487f30))
* **workspace:** notes end states and one-press updates, excerpts fenced, cheap library checks, recap retry, window restore before showing ([5fb9fb2](https://github.com/naxhq/NexQ/commit/5fb9fb215cb7df1d1fc60b18ce106596d6512b81))
* **workspace:** only changed material wakes the indexer, and citations at 0:00 keep their time ([b818da3](https://github.com/naxhq/NexQ/commit/b818da33ecab393d2f1f0135f475e4fa96345365))
* **workspace:** review what is stored, open citations near the line, show and delete recaps ([049d554](https://github.com/naxhq/NexQ/commit/049d554e881396c1e6bf00f3d2263b5b3bb43021))
* **workspaces:** a session that is starting can't survive a workspace switch ([5258729](https://github.com/naxhq/NexQ/commit/525872908fc1b8c806b548dacb148cec23e61fdc))
* **workspaces:** a waiting restart follows the strictest change, unreadable counts as lost ([d2b96a4](https://github.com/naxhq/NexQ/commit/d2b96a48fea6d40f5aa2e6dbc0a3ee3e9e3cd7b7))
* **workspaces:** access changes and their cleanup happen together, unreadable means no material ([5576ac6](https://github.com/naxhq/NexQ/commit/5576ac60d965b15666bf48ffba13e2ecb9a1fc5f))
* **workspaces:** cited files are revealed by a checked backend command ([1150a6c](https://github.com/naxhq/NexQ/commit/1150a6c29e20861f016ba8f5c54b0f56b92c766c))
* **workspaces:** every change restarts whoever could see the old or new material ([362bb38](https://github.com/naxhq/NexQ/commit/362bb388c294e626e06c0a0ed3e37e193b8e7daa))
* **workspaces:** more room for answers, nothing is sent until exclusions and settings are saved ([789daf9](https://github.com/naxhq/NexQ/commit/789daf9d1e65b41d515b8ff2509fb4dbc83f39fd))
* **workspaces:** removed sources show why, as the backend sends them ([6e98577](https://github.com/naxhq/NexQ/commit/6e9857762f33187b752e8d80a66ff62582132ee7))
* **workspaces:** reveal only files inside an enabled library folder ([95f9c34](https://github.com/naxhq/NexQ/commit/95f9c3483c7fbdb493e825daf2c2b6ca58e1b06f))
* **workspaces:** revoking restarts at once, additions wait, deletes clear every table ([992d2c9](https://github.com/naxhq/NexQ/commit/992d2c94a75adc21d61f71ff9075262453969b9f))
* **workspace:** start dialog keeps its button, recaps switch, real names everywhere ([309bf91](https://github.com/naxhq/NexQ/commit/309bf91b37b1e3220b94a99d133529a4627b1d95))
* **workspaces:** the chat start screen tolerates missing data ([d24a039](https://github.com/naxhq/NexQ/commit/d24a0395c2204a6819d6d8a4ee24abbc29998aa6))
* **workspaces:** tool approval denies anything unclear, stale or not fully shown ([a55c4b6](https://github.com/naxhq/NexQ/commit/a55c4b62819985e5d72e3e43db38b7337808bddf))
* **workspaces:** tool approval verified live with Claude, off for Codex and Antigravity ([5fa042b](https://github.com/naxhq/NexQ/commit/5fa042bce033ca49f901dc028787adcb614b0fc6))
* **workspace:** the chat box keeps its width beside the pickers ([67be00a](https://github.com/naxhq/NexQ/commit/67be00a97f8a138bf14cca3d1ee709140bcc3379))
* **workspace:** the header truncates instead of overlapping at small sizes ([f89bd8b](https://github.com/naxhq/NexQ/commit/f89bd8b06aaebba757ef5721b862694c4f40bc8a))
* **workspace:** the start screen scrolls as one and never clips the chat box ([e595391](https://github.com/naxhq/NexQ/commit/e5953915aff710b7fcfbb5fa1409dba4867cbd85))
* **workspace:** times count from the meeting's start, hidden characters never reach a model, recaps run as promised ([194f3cc](https://github.com/naxhq/NexQ/commit/194f3cc2cc73e58f1ce5cfb70a1e1816b4c26504))
* **workspace:** token counts of a million and more read as 1.2M ([e454521](https://github.com/naxhq/NexQ/commit/e454521141e9a5d7986e87cbaa4dcec7f4d3db87))
* **workspace:** writes take their turn instead of failing as locked, and recaps check consent when sent ([4407681](https://github.com/naxhq/NexQ/commit/44076816641aa76fe788364e6b3e2ef98a404cbe))


### Features

* **a11y:** one tab stop per list, regions with F6 and skip links ([a8b95b6](https://github.com/naxhq/NexQ/commit/a8b95b6f55ab1b45cf0b20309d522bdd21c0340b))
* **app:** say when damaged settings were restored or reset ([6ca5f47](https://github.com/naxhq/NexQ/commit/6ca5f477ef082787e078369be2b4f20a5e89f335))
* **db:** an unreadable database is reported, never overwritten, and can be restored ([d6c8e40](https://github.com/naxhq/NexQ/commit/d6c8e4054d8adf4cab183d7acd461aeb97a8357f))
* **live-notes:** engines for live notes, the brief and workspace memory ([d9796c0](https://github.com/naxhq/NexQ/commit/d9796c0d1a2d5062c4972c857a99ed552805b4d1))
* **live-notes:** live notes and brief panels ([d452b07](https://github.com/naxhq/NexQ/commit/d452b073f88e61bd24ee864d5febda571a395656))
* **live-notes:** live notes, brief and memory connected to the app ([4269dbc](https://github.com/naxhq/NexQ/commit/4269dbce4f4aa60fc2257480a509a53522d7d282))
* **llm:** AI run service for chat, notes and brief that never blocks live answers ([82c20d6](https://github.com/naxhq/NexQ/commit/82c20d6b6a49e30581f54df8a9faa7bfa27d7b7b))
* **overlay:** dockable panels in the meeting window, remembered size and place ([d6da21a](https://github.com/naxhq/NexQ/commit/d6da21aec732dc62a461e149277ddf9e2a5c2649))
* **overlay:** docking engine for the meeting window's panels ([4a82867](https://github.com/naxhq/NexQ/commit/4a828673e11ecb8f89fa72461a9282c22953e2ab))
* **overlay:** footer chips are buttons, the window stays readable when see-through, the drag chip says what you'll see ([3110f1a](https://github.com/naxhq/NexQ/commit/3110f1acaed87dd0cc420d47b2f2c1506d09fb03))
* **overlay:** panels show a drag grip, a hover tip and where they will land ([a19a9ee](https://github.com/naxhq/NexQ/commit/a19a9eec635d6aa494bdec62da9534d0a052ca0f))
* **overlay:** talking points text style presets with live hover previews ([96d3454](https://github.com/naxhq/NexQ/commit/96d3454190501e6f66bb9489a0bfc61c4e77b111))
* **talking-points:** a dialog with its own title row, Close button and a pinned formatting bar over a clear writing surface ([875fd0d](https://github.com/naxhq/NexQ/commit/875fd0daf3b386e5e970887d55df83d2142e55ff))
* **talking-points:** editor and teleprompter with voice-following ([85e3271](https://github.com/naxhq/NexQ/commit/85e3271683f511cb2e4d65e520874b70aaed34ea))
* **talking-points:** far jumps need strong evidence or become a suggestion ([dfe939f](https://github.com/naxhq/NexQ/commit/dfe939f34e556e86bfd4e1cbc8de1049a1700768))
* **talking-points:** follow the speaker's voice and tick what was said ([1ff21ac](https://github.com/naxhq/NexQ/commit/1ff21ac38d2ab2b496414766328d9d7057cda45e))
* **talking-points:** formatting bar on the body only, clear title and body fields, AI context chip in the note's header row, sortable notes list ([9aa71b4](https://github.com/naxhq/NexQ/commit/9aa71b4dc5a53e23338eb706c9bd2f73ecf3021b))
* **talking-points:** Go to suggestions have their own scorer, measured on unseen lines ([1a0bcd1](https://github.com/naxhq/NexQ/commit/1a0bcd1f71200602695111e9a9749557c670b95c))
* **talking-points:** notes in the library, suggested jumps, a third unseen set ([a4a007e](https://github.com/naxhq/NexQ/commit/a4a007e93f43db15f7b7be5ab4123122bd9ed52f))
* **talking-points:** offer a jump instead of taking it when unsure ([1cb57fe](https://github.com/naxhq/NexQ/commit/1cb57fe59c08bd210cbf61330326126177f9d325))
* **talking-points:** safer voice-following for off-script talk, siblings, numbers and CJK ([7bda8e6](https://github.com/naxhq/NexQ/commit/7bda8e6f77bf0ded4734b07002e26bb0864b720f))
* **talking-points:** undo for jumps, honest language notes, softer automatic ticks ([44f2fd1](https://github.com/naxhq/NexQ/commit/44f2fd178cf94c599cf2cd270ff65b97618c6d9e))
* **ui:** shared buttons and one model picker across the new screens ([37f7e30](https://github.com/naxhq/NexQ/commit/37f7e3052f293e906a8debaaa3541cf29235e696))
* **ui:** workspace types, UI parts, voiceprints and the context wave ([cb0ac9c](https://github.com/naxhq/NexQ/commit/cb0ac9cc888883a00f8255c0a5ed8820de180ec6))
* **windows:** each monitor setup keeps its own window places, maximised included, and no jump at start ([9bcc2f7](https://github.com/naxhq/NexQ/commit/9bcc2f797e10b79a125552ecca98246ffa9f2917))
* **workspace:** a calmer right panel with Note and kind tags, compact scrolling library and folding sections ([5303efa](https://github.com/naxhq/NexQ/commit/5303efa2d67f0904f9e4ab5b2b40e08e2b4e2faa))
* **workspace:** context budget follows the model's window, one number everywhere, no speech providers in the model list ([30c8055](https://github.com/naxhq/NexQ/commit/30c8055684c9ba9519b2f0b542fc81ed92bb7c8e))
* **workspace:** database recovery screen, citations open at their moment, skipped files listed ([9931f69](https://github.com/naxhq/NexQ/commit/9931f69e73e1e5d21e1e8058845b07f7d4281e0a))
* **workspace:** Knowledge and Tools pills scoped to the meeting's workspace, folders watched and always used ([c616316](https://github.com/naxhq/NexQ/commit/c6163164b0e2c3e4407e9c62d1f95ff9ccc86d8a))
* **workspace:** one compact design for Library, Instructions, Talking points and Memory in the right panel ([90e04be](https://github.com/naxhq/NexQ/commit/90e04be2aeef3adfc0538de4f10410b58e4853d7))
* **workspace:** pasted text is saved as a note that can be edited later ([b641ecd](https://github.com/naxhq/NexQ/commit/b641ecdbe96ab44b55cec3ef4159599a7fb3926a))
* **workspaces:** AI runs wired in, safe scope switches, memberships never dropped on a push ([09f63b8](https://github.com/naxhq/NexQ/commit/09f63b8066b0e3c79c74f8ca69196222a8d983ac))
* **workspaces:** chat engine, indexing service and hardened extraction ([16dd2ad](https://github.com/naxhq/NexQ/commit/16dd2ad83e3d935cdd63ea810493e7a352e3d7ec))
* **workspaces:** chat tools that change things ask before they run ([3b05742](https://github.com/naxhq/NexQ/commit/3b05742a7240a33a2e8661d8fe066077d2306ef0))
* **workspaces:** data layer, safe upgrade and one scope for everything a meeting may use ([a57c6ba](https://github.com/naxhq/NexQ/commit/a57c6ba649dbe8a7bcc20ea19b9954a0a40f3848))
* **workspaces:** last contract pieces in the screens ([1d554f0](https://github.com/naxhq/NexQ/commit/1d554f0b0efe0f5f7bc29af52015eaa0dcb7ecb2))
* **workspaces:** memory, the workspace chip in the meeting window and a calmer home ([fb31c42](https://github.com/naxhq/NexQ/commit/fb31c422f86dd2c92d18230341427764b4c260ca))
* **workspaces:** open any source from an answer or the brief ([73a062f](https://github.com/naxhq/NexQ/commit/73a062f134d4a291954cc2926ba721a02a86db54))
* **workspaces:** search index and context handling that stay fast as a workspace grows ([dd07344](https://github.com/naxhq/NexQ/commit/dd073443eb0f506f70c533b9d6d283dea82d6b73))
* **workspaces:** workspace chat ([fdb944b](https://github.com/naxhq/NexQ/commit/fdb944bec79ff281c4df52b89748702bd7fd482a))
* **workspaces:** workspace home, all-workspaces page, library and workspace picker ([600ed5e](https://github.com/naxhq/NexQ/commit/600ed5ec07d4c7f33bb67f702fe760001fd34194))
* **workspace:** the header condenses with the chat's scroll, from the full block to a bar with a mini wave and back ([16a7882](https://github.com/naxhq/NexQ/commit/16a7882cd79e55c448c7e617304e967accdd8e8e))


### Performance Improvements

* **app:** each window loads only its own screens ([9ed978b](https://github.com/naxhq/NexQ/commit/9ed978ba810f61fff780ccc2142b771328a48b10))
* **db:** live-path reads use their own connections, and a daily check of the database file ([08aaf27](https://github.com/naxhq/NexQ/commit/08aaf270946dd338a337e8d4ab05d9b208d251e6))
* **overlay:** a hidden or still prompter runs no frames, and the clock updates one text node ([90d207d](https://github.com/naxhq/NexQ/commit/90d207d1b72c9cb6274c80ee09c087fa14f63929))
* **overlay:** pulses rest after three beats, so an idle meeting window costs almost nothing ([83d3c8b](https://github.com/naxhq/NexQ/commit/83d3c8bec73cefd93722a569e862b4af03e3d888))
* **talking-points:** a hidden or still prompter draws nothing, wherever its panel goes ([d25a0c7](https://github.com/naxhq/NexQ/commit/d25a0c758777abbd1899b10f444da73abaa2b82d))
# [2.45.0](https://github.com/naxhq/NexQ/compare/v2.44.1...v2.45.0) (2026-11-24)


### Bug Fixes

* **claude:** say when Claude Code is too old instead of crashing ([a67d2f8](https://github.com/naxhq/NexQ/commit/a67d2f889457281ca6fec0a0b13e4ddbebc2b7cd)), closes [#171](https://github.com/naxhq/NexQ/issues/171)
* **launcher:** group meeting history by local calendar day ([#163](https://github.com/naxhq/NexQ/issues/163)) ([3c8d2d4](https://github.com/naxhq/NexQ/commit/3c8d2d43b0e32d96a79919a67259ac77987897d3))
* **launcher:** X cancels an action item edit instead of saving it ([#168](https://github.com/naxhq/NexQ/issues/168)) ([5f4b146](https://github.com/naxhq/NexQ/commit/5f4b146569d0122af1a8f6b2204dd13b62a5b957))
* **macos:** show Cmd in the remaining shortcut hints ([#164](https://github.com/naxhq/NexQ/issues/164)) ([ac95e3d](https://github.com/naxhq/NexQ/commit/ac95e3d51940390858acdf44d55fbd0efeeef1ec))
* **security:** never take a CLI from the current folder ([a47556b](https://github.com/naxhq/NexQ/commit/a47556bf3e9b530a227214141ce4c0c21a1596ef))
* **settings:** confidence help text says dotted underline, not amber ([#170](https://github.com/naxhq/NexQ/issues/170)) ([e605dbc](https://github.com/naxhq/NexQ/commit/e605dbc2f7be7081bb5b0883b1fed65c910fd817))
* **settings:** confidence slider labels the right way round ([#166](https://github.com/naxhq/NexQ/issues/166)) ([94e1ae9](https://github.com/naxhq/NexQ/commit/94e1ae9f4f79f301331640bcbc5f074f1170bf37))
* **settings:** Documentation opens the user guide, not a missing wiki ([4c6a6b6](https://github.com/naxhq/NexQ/commit/4c6a6b64ea8b0ed62b812a6d7218d74ee69a76d1))


### Features

* **launcher:** ask for a GitHub star once, after the fifth finished meeting ([87cb1c9](https://github.com/naxhq/NexQ/commit/87cb1c9cd16ad5454100cb93249c844104c347a6))
## [2.44.1](https://github.com/naxhq/NexQ/compare/v2.44.0...v2.44.1) (2026-11-24)


### Bug Fixes

* correct local and GPU claims, add responsible use, reframe Oral Exam ([#154](https://github.com/naxhq/NexQ/issues/154)) ([9d304fd](https://github.com/naxhq/NexQ/commit/9d304fda24bb7faaf58cf2d3d0b03cdbfab8b543))
# [2.44.0](https://github.com/naxhq/NexQ/compare/v2.43.0...v2.44.0) (2026-11-23)


### Features

* **llm:** Antigravity and Codex as subscription providers ([#143](https://github.com/naxhq/NexQ/issues/143)) ([34ae02f](https://github.com/naxhq/NexQ/commit/34ae02fd12c2ab72f7757a9b246f630da6dd3f72))
# [2.43.0](https://github.com/naxhq/NexQ/compare/v2.42.0...v2.43.0) (2026-11-22)


### Features

* **stt:** custom OpenAI-compatible endpoint for Whisper API ([#140](https://github.com/naxhq/NexQ/issues/140)) ([2d1274e](https://github.com/naxhq/NexQ/commit/2d1274e2cc4c0273afde1d43c2a93cd02d62d544))
# [2.42.0](https://github.com/naxhq/NexQ/compare/v2.41.4...v2.42.0) (2026-11-22)


### Bug Fixes

* macOS Hotkeys capture row, clearer Custom LLM auth error, download verification docs ([#136](https://github.com/naxhq/NexQ/issues/136)) ([35d4297](https://github.com/naxhq/NexQ/commit/35d4297908d96016f3e46a09cbd2c63e5a2b43bf))


### Features

* **stt:** add Azure MAI Streaming provider ([#139](https://github.com/naxhq/NexQ/issues/139)) ([45c73eb](https://github.com/naxhq/NexQ/commit/45c73ebc0841f4b6ab8112e172b843630ef7bc59))
## [2.41.4](https://github.com/naxhq/NexQ/compare/v2.41.3...v2.41.4) (2026-11-22)


### Bug Fixes

* demo mode, hotkeys, Ctrl+, and first-run fixes, plus README star history ([#135](https://github.com/naxhq/NexQ/issues/135)) ([5aa57d1](https://github.com/naxhq/NexQ/commit/5aa57d11ebcf5b0e4a724c7c728026dd0b067c12))
## [2.41.3](https://github.com/naxhq/NexQ/compare/v2.41.2...v2.41.3) (2026-11-22)


### Bug Fixes

* **stt:** speech after a pause shows on its own line right away, and Assist drops the old question ([#134](https://github.com/naxhq/NexQ/issues/134)) ([6607899](https://github.com/naxhq/NexQ/commit/66078996969300be972e1f4d8da78c28f5915b9e)), closes [#36](https://github.com/naxhq/NexQ/issues/36)
## [2.41.2](https://github.com/naxhq/NexQ/compare/v2.41.1...v2.41.2) (2026-11-21)


### Bug Fixes

* **sources:** wait for the backend at startup before sending the sources ([#131](https://github.com/naxhq/NexQ/issues/131)) ([0b3b366](https://github.com/naxhq/NexQ/commit/0b3b36628a91309e3696514c2da087b53f024e7c))
## [2.41.1](https://github.com/naxhq/NexQ/compare/v2.41.0...v2.41.1) (2026-11-20)


### Bug Fixes

* **sources:** a Check's answer is kept after a restart ([#130](https://github.com/naxhq/NexQ/issues/130)) ([521bc51](https://github.com/naxhq/NexQ/commit/521bc515e3e0977f69622bae518fc319f1e70ea3))
# [2.41.0](https://github.com/naxhq/NexQ/compare/v2.40.0...v2.41.0) (2026-11-20)


### Bug Fixes

* **settings:** show which LLM provider is in use, which one you're viewing, and which are ready ([#127](https://github.com/naxhq/NexQ/issues/127)) ([bff1fc6](https://github.com/naxhq/NexQ/commit/bff1fc65355d7c4ecf49d95ae5bd75421e70c2ca))


### Features

* **sources:** notes folders and MCP servers for Claude answers ([#129](https://github.com/naxhq/NexQ/issues/129)) ([6adb9c2](https://github.com/naxhq/NexQ/commit/6adb9c2b843808dd01258a994f9ab7bd9abdb979))
# [2.40.0](https://github.com/naxhq/NexQ/compare/v2.39.0...v2.40.0) (2026-11-20)


### Features

* **llm:** choose how much each provider's model thinks ([#126](https://github.com/naxhq/NexQ/issues/126)) ([e8db163](https://github.com/naxhq/NexQ/commit/e8db1632ee88293b24688dc9904addee6639beba)), closes [#125](https://github.com/naxhq/NexQ/issues/125)
# [2.39.0](https://github.com/naxhq/NexQ/compare/v2.38.0...v2.39.0) (2026-11-20)


### Bug Fixes

* **audio:** report a side's late start reliably after a slow first open ([#122](https://github.com/naxhq/NexQ/issues/122)) ([0bfb26b](https://github.com/naxhq/NexQ/commit/0bfb26b27425454f46eb0bc8cf1526130f327289)), closes [#118](https://github.com/naxhq/NexQ/issues/118)
* **recording:** keep mic and system audio aligned after a gap ([#121](https://github.com/naxhq/NexQ/issues/121)) ([08a207a](https://github.com/naxhq/NexQ/commit/08a207a0744a97ebdf9b444c9ad0f0869504c593)), closes [#116](https://github.com/naxhq/NexQ/issues/116)


### Features

* **overlay:** switch each side's transcription language from the meeting overlay ([#123](https://github.com/naxhq/NexQ/issues/123)) ([8a8db9c](https://github.com/naxhq/NexQ/commit/8a8db9c21a167bb3f6fb3a8071242fffb379ef22)), closes [#108](https://github.com/naxhq/NexQ/issues/108)
* **stt:** a language change restarts only that side's transcription ([#124](https://github.com/naxhq/NexQ/issues/124)) ([5a476ef](https://github.com/naxhq/NexQ/commit/5a476ef1937d3dd14018812386254b919e9cc129))
# [2.38.0](https://github.com/naxhq/NexQ/compare/v2.37.0...v2.38.0) (2026-11-20)


### Bug Fixes

* **audio:** echo cancellation keeps working for the whole meeting ([#104](https://github.com/naxhq/NexQ/issues/104)) ([a6891c7](https://github.com/naxhq/NexQ/commit/a6891c77b4ba0a9ccc6c2ee0e64a6e3e9d08c582))
* **audio:** reconnect a side whose device goes away mid-meeting ([#115](https://github.com/naxhq/NexQ/issues/115)) ([5f7f2ec](https://github.com/naxhq/NexQ/commit/5f7f2ec5c0fc3e9b867146ef1a03babdbfe1ef76)), closes [#113](https://github.com/naxhq/NexQ/issues/113)
* **deps:** move cpal, the audio capture library, to 0.18.2 ([#98](https://github.com/naxhq/NexQ/issues/98)) ([91d18ca](https://github.com/naxhq/NexQ/commit/91d18cac855f850965607dddab6641292664c1e6))
* **overlay:** Auto-Answer turned on in Settings works without restarting NexQ ([#101](https://github.com/naxhq/NexQ/issues/101)) ([7198775](https://github.com/naxhq/NexQ/commit/719877556cd3c209b26121c76d9f9d8fce123126))
* **stt:** Parakeet CTC 110M works out of the box, nothing extra to download ([#102](https://github.com/naxhq/NexQ/issues/102)) ([30ce050](https://github.com/naxhq/NexQ/commit/30ce050c718045b4cde9f4e767bb94c1a9a82d0f))


### Features

* **overlay:** paste screenshots into Ask with Claude (subscription) ([#107](https://github.com/naxhq/NexQ/issues/107)) ([15fce8d](https://github.com/naxhq/NexQ/commit/15fce8d962320c5960df2859add93ca08bd5d13c)), closes [#105](https://github.com/naxhq/NexQ/issues/105)
* **shortcuts:** capture the screen into Ask with Ctrl+Shift+S ([#120](https://github.com/naxhq/NexQ/issues/120)) ([e1a3c59](https://github.com/naxhq/NexQ/commit/e1a3c597df2b97a9c32acf0221d5b3534e3dcd88)), closes [#106](https://github.com/naxhq/NexQ/issues/106)
* **stt:** add Ukrainian transcription language ([#109](https://github.com/naxhq/NexQ/issues/109)) ([288db16](https://github.com/naxhq/NexQ/commit/288db16824b5e266a98791698e717cbf6941b590))
* **stt:** Auto-detect the spoken language ([#110](https://github.com/naxhq/NexQ/issues/110)) ([9480917](https://github.com/naxhq/NexQ/commit/94809178a60e1584d52f0700b6dc14f8a417f303)), closes [#108](https://github.com/naxhq/NexQ/issues/108)
* **stt:** each side of a meeting can be transcribed in its own language ([#119](https://github.com/naxhq/NexQ/issues/119)) ([d57d3a9](https://github.com/naxhq/NexQ/commit/d57d3a987e5e6a769b994c5e9d7d95402e0797cc)), closes [#108](https://github.com/naxhq/NexQ/issues/108)
# [2.37.0](https://github.com/naxhq/NexQ/compare/v2.36.1...v2.37.0) (2026-11-10)


### Features

* **tray:** click the tray icon to bring NexQ back; the menu opens the dashboard ([e1d10f1](https://github.com/naxhq/NexQ/commit/e1d10f179cc8702b56d32e28c7484a2a4f73d0ab))
## [2.36.1](https://github.com/naxhq/NexQ/compare/v2.36.0...v2.36.1) (2026-11-09)
# [2.36.0](https://github.com/naxhq/NexQ/compare/v2.35.1...v2.36.0) (2026-11-08)


### Features

* **audio:** echo cancellation keeps the speakers' sound from being transcribed as you ([#83](https://github.com/naxhq/NexQ/issues/83)) ([e877dc8](https://github.com/naxhq/NexQ/commit/e877dc8b924c0f73c9d7c8105218598338f6dca9)), closes [#82](https://github.com/naxhq/NexQ/issues/82)
* **stealth:** stealth mode also hides NexQ from the taskbar and keeps the overlay cursor still ([#81](https://github.com/naxhq/NexQ/issues/81)) ([0939d6c](https://github.com/naxhq/NexQ/commit/0939d6cd464b4436fc0a06dc9e4adb0fb87d0b56)), closes [#80](https://github.com/naxhq/NexQ/issues/80)
## [2.35.1](https://github.com/naxhq/NexQ/compare/v2.35.0...v2.35.1) (2026-11-06)


### Bug Fixes

* **release:** Mac updates are back after GitHub retired the macOS 14 build machines ([ccc0f6d](https://github.com/naxhq/NexQ/commit/ccc0f6dd12455877fa1eaec24a5dc67141b7494d))
# [2.35.0](https://github.com/naxhq/NexQ/compare/v2.34.0...v2.35.0) (2026-11-06)


### Bug Fixes

* **installer:** first-time downloads pulse the waveform instead of opening a gray panel ([4c1f3a5](https://github.com/naxhq/NexQ/commit/4c1f3a5b5a05b5e4a12c64555b6dbe64a340e632))
* **updater:** the changelog copes with long jumps and releases with nothing listed ([4a4c234](https://github.com/naxhq/NexQ/commit/4a4c234ef5df85f6315e46f7f0b3db1b0f6f2d3b))


### Features

* **installer:** first installs say what NexQ does and what happens next ([942785a](https://github.com/naxhq/NexQ/commit/942785aba2d69b3b63c72411d892ff9b4a0e7ebd))
* **installer:** NexQ's own install, update and uninstall screens ([2c7a8cd](https://github.com/naxhq/NexQ/commit/2c7a8cd18776871202889581f8f68a694e54fef7))
* **updater:** show what's new before installing, and always install the newest version ([308165c](https://github.com/naxhq/NexQ/commit/308165c3959c389db9975b2fbc459f115d7e0ec8))
# [2.34.0](https://github.com/naxhq/NexQ/compare/v2.33.0...v2.34.0) (2026-11-05)


### Bug Fixes

* **llm:** a custom endpoint shows its real error and uses a new token at once ([#79](https://github.com/naxhq/NexQ/issues/79)) ([010a632](https://github.com/naxhq/NexQ/commit/010a6325b76f64eaaa3e58deefddd33104cc6f67)), closes [#78](https://github.com/naxhq/NexQ/issues/78)


### Features

* **stt:** Auto-Answer replies as soon as Cartesia or Deepgram Flux says the speaker finished ([#77](https://github.com/naxhq/NexQ/issues/77)) ([7127c1b](https://github.com/naxhq/NexQ/commit/7127c1bff827d893f3076f489843981e4bb497a9)), closes [#76](https://github.com/naxhq/NexQ/issues/76)
# [2.33.0](https://github.com/naxhq/NexQ/compare/v2.32.0...v2.33.0) (2026-11-04)


### Bug Fixes

* **overlay:** question cards are back for anyone with saved AI settings ([2e0c258](https://github.com/naxhq/NexQ/commit/2e0c258473854bc3473db6d95f2afe6be95a988f))


### Features

* **overlay:** Auto-Answer is off by default ([e5d85d4](https://github.com/naxhq/NexQ/commit/e5d85d48e89bb517688c42632afc851fb5c89573))
* **stt:** Cartesia isn't billed while a party is muted ([#75](https://github.com/naxhq/NexQ/issues/75)) ([4951b8c](https://github.com/naxhq/NexQ/commit/4951b8ced5481f3719d0bc1cb208e5edf4d166d6)), closes [#74](https://github.com/naxhq/NexQ/issues/74)
# [2.32.0](https://github.com/naxhq/NexQ/compare/v2.31.0...v2.32.0) (2026-11-04)


### Bug Fixes

* **intelligence:** a bare "Right?" is no longer treated as a question ([441c771](https://github.com/naxhq/NexQ/commit/441c77159c217985c05495d03ca52cdcc3971f66))
* **meetings:** in-person meetings no longer run a muted "You" transcriber ([#73](https://github.com/naxhq/NexQ/issues/73)) ([d78f182](https://github.com/naxhq/NexQ/commit/d78f182168bf14e7bbbf47124cf696695df17f25))
* **overlay:** coming back to the overlay no longer re-answers old questions ([559956f](https://github.com/naxhq/NexQ/commit/559956f3ef505ec9b91ab2c76d9536601f0730da))
* **overlay:** edited scenario prompts and Speaker Stats no longer crash the overlay ([5a60c9e](https://github.com/naxhq/NexQ/commit/5a60c9efaf545472571901f3798a13f06a3cab23)), closes [#185](https://github.com/naxhq/NexQ/issues/185) [#72](https://github.com/naxhq/NexQ/issues/72)
* **overlay:** the scenario chip shows the running meeting's scenario ([506b44f](https://github.com/naxhq/NexQ/commit/506b44f6dab1f307d0853a0cad9dbea2acfab89a))
* **scenarios:** an edit in one window no longer overwrites the other's ([3dc69de](https://github.com/naxhq/NexQ/commit/3dc69deccf283998a9a6900a57d15a542ccc90db))
* **transcript:** an interim no final follows no longer hangs in the transcript ([17e4770](https://github.com/naxhq/NexQ/commit/17e4770439d58b768dc4eb3dc18d6638e70cc56f))


### Features

* **overlay:** separate question detection from auto-answer ([7da5ee7](https://github.com/naxhq/NexQ/commit/7da5ee7674cc9dbec3a7ee39726580f963da580b))
* **scenarios:** meetings can use custom scenarios ([63e0371](https://github.com/naxhq/NexQ/commit/63e037188bd42d31683faf559702d601f7dc4263))
# [2.31.0](https://github.com/naxhq/NexQ/compare/v2.30.0...v2.31.0) (2026-11-02)


### Bug Fixes

* **intelligence:** detect Chinese and Japanese questions ([#61](https://github.com/naxhq/NexQ/issues/61)) ([e5f099f](https://github.com/naxhq/NexQ/commit/e5f099fe9f2ecd6b73e2253120e9f15f5c088bb7))
* **meetings:** count CJK characters in meeting statistics ([#63](https://github.com/naxhq/NexQ/issues/63)) ([a683744](https://github.com/naxhq/NexQ/commit/a683744af124b026e3b1cca0a627a12aaf38032c))
* **meetings:** preserve Unicode export filenames ([#62](https://github.com/naxhq/NexQ/issues/62)) ([730a233](https://github.com/naxhq/NexQ/commit/730a2332202c2aabb266dccbc8a02b2c2ef35719))


### Features

* **stt:** add Cartesia ink-2 streaming provider ([#71](https://github.com/naxhq/NexQ/issues/71)) ([ee2c518](https://github.com/naxhq/NexQ/commit/ee2c5186cca2ef4856762ee6646e6f6c040c1ffc)), closes [#59](https://github.com/naxhq/NexQ/issues/59)
# [2.30.0](https://github.com/naxhq/NexQ/compare/v2.29.1...v2.30.0) (2026-11-02)


### Bug Fixes

* **claude:** interim text rides along with one request, never recorded as sent ([0bec9f1](https://github.com/naxhq/NexQ/commit/0bec9f1a3276fb088247f2526294afaca8c94fcc))


### Features

* **stt:** support Vietnamese and preserve live context ([#58](https://github.com/naxhq/NexQ/issues/58)) ([8ae8f23](https://github.com/naxhq/NexQ/commit/8ae8f239580e8b51c03dca775ba1ae2ae3bd7b04))
## [2.29.1](https://github.com/naxhq/NexQ/compare/v2.29.0...v2.29.1) (2026-10-31)


### Bug Fixes

* **audio:** a device change mid-meeting keeps the meeting's recording ([#53](https://github.com/naxhq/NexQ/issues/53)) ([89cf8c7](https://github.com/naxhq/NexQ/commit/89cf8c7b796438f55163a971f49266c7afd262a4))
* **intelligence:** meeting summary covers the whole meeting by default ([#52](https://github.com/naxhq/NexQ/issues/52)) ([6eb1398](https://github.com/naxhq/NexQ/commit/6eb1398c7e58e7820f058981511f30ecdb74e0c9))
* **meeting:** keep the meeting open when End can't save the transcript ([#51](https://github.com/naxhq/NexQ/issues/51)) ([d40075d](https://github.com/naxhq/NexQ/commit/d40075dd206973834f5f56beae3c345c39f165bb))
* **stt:** reconnect Deepgram in the background without stalling the audio loop ([#50](https://github.com/naxhq/NexQ/issues/50)) ([898cdc2](https://github.com/naxhq/NexQ/commit/898cdc2de9149561ecc779c29c1874fa912a8781)), closes [#46](https://github.com/naxhq/NexQ/issues/46)
# [2.29.0](https://github.com/naxhq/NexQ/compare/v2.28.3...v2.29.0) (2026-10-30)


### Bug Fixes

* **audio:** a missing microphone no longer stops all capture ([d726234](https://github.com/naxhq/NexQ/commit/d72623449abde6c32fdd383f3997443c428d282f)), closes [#47](https://github.com/naxhq/NexQ/issues/47)
* **deps:** move zip to 9.1.3 for the Zip Cloaking advisory (GHSA-m665-v7pm-7grj) ([30ae24e](https://github.com/naxhq/NexQ/commit/30ae24e648cce5779b1e8a380d2270e3ce4e7158))


### Features

* **overlay:** Auto-Trigger answers the other party's questions on its own ([26a5d11](https://github.com/naxhq/NexQ/commit/26a5d11bbac058acc2a84adc9a9510179ffaff2f)), closes [#48](https://github.com/naxhq/NexQ/issues/48)
* **shortcuts:** Assist from any app with Ctrl+Shift+Space during a meeting ([9945d5d](https://github.com/naxhq/NexQ/commit/9945d5dce3f0f2e7060f34e0dba9117847550410)), closes [#49](https://github.com/naxhq/NexQ/issues/49)
## [2.28.3](https://github.com/naxhq/NexQ/compare/v2.28.2...v2.28.3) (2026-10-29)


### Bug Fixes

* **llm:** Anthropic lists the models your key can use, and current models work ([b50d0f7](https://github.com/naxhq/NexQ/commit/b50d0f7166957efd0e795c8ada01ca77465cbf52)), closes [#37](https://github.com/naxhq/NexQ/issues/37)
* **stt:** Deepgram speech after a long pause starts a new transcript line ([f4e5d76](https://github.com/naxhq/NexQ/commit/f4e5d76a0fe03a8c5a3e6591597178af1175a395)), closes [#36](https://github.com/naxhq/NexQ/issues/36)
* **stt:** find the sherpa-onnx offline program on macOS and Linux; log how NexQ quits ([d07e86a](https://github.com/naxhq/NexQ/commit/d07e86a642053c448d52538a09223c757f5bef14)), closes [#43](https://github.com/naxhq/NexQ/issues/43)
## [2.28.2](https://github.com/naxhq/NexQ/compare/v2.28.1...v2.28.2) (2026-10-28)


### Bug Fixes

* **llm:** don't log the provider config (it contains the API key) ([#44](https://github.com/naxhq/NexQ/issues/44)) ([cf664e3](https://github.com/naxhq/NexQ/commit/cf664e322d16abc3d446b53c44ab88b3fc0ab358))
* **logging:** mask a custom LLM provider's auth_value in the log ([ea5a3e0](https://github.com/naxhq/NexQ/commit/ea5a3e02fc67f9df920afe1b34dda13238b298c6))
* **macos:** implement find_claude_binary for unix ([#42](https://github.com/naxhq/NexQ/issues/42)) ([ac8a941](https://github.com/naxhq/NexQ/commit/ac8a941c4e51660417596bc7e58bfb990efbd64a))
* **stt:** don't panic when the Deepgram debug log truncates non-ASCII text ([#45](https://github.com/naxhq/NexQ/issues/45)) ([cb5740e](https://github.com/naxhq/NexQ/commit/cb5740ec9e68be0b742059c2bdf51162cd410971))
* **stt:** Groq Whisper no longer panics on long non-English transcripts ([253e88a](https://github.com/naxhq/NexQ/commit/253e88a42344b8601743c680cf34a4128d8cf2f3))
## [2.28.1](https://github.com/naxhq/NexQ/compare/v2.28.0...v2.28.1) (2026-10-28)


### Bug Fixes

* **stealth:** dashboard no longer turns into a white window when the meeting window comes up ([0a12b73](https://github.com/naxhq/NexQ/commit/0a12b733c17629076427dcb3acda23c5199a5704))
# [2.28.0](https://github.com/naxhq/NexQ/compare/v2.27.2...v2.28.0) (2026-10-25)


### Bug Fixes

* **settings:** Free preset transcribes the other side with Parakeet, not Windows Speech ([cfa2d60](https://github.com/naxhq/NexQ/commit/cfa2d60f94ba012d79e63b786613514cd29df2a0))


### Features

* **transcript:** warn when a party's audio comes in but its provider returns nothing ([fbd169c](https://github.com/naxhq/NexQ/commit/fbd169c1d06189befe6363d885431e5fee27a48a))
## [2.27.2](https://github.com/naxhq/NexQ/compare/v2.27.1...v2.27.2) (2026-10-25)


### Bug Fixes

* **overlay:** apply the overlay blur once it is shown (Windows ignores it on a hidden window) ([2f55ff7](https://github.com/naxhq/NexQ/commit/2f55ff78c147db988c394b35b45cdabd256d9c81))
* **overlay:** turn the overlay's desktop blur off while it's hidden ([975080a](https://github.com/naxhq/NexQ/commit/975080a08427ba7d3a9377295b3398b8d119d9c6))
## [2.27.1](https://github.com/naxhq/NexQ/compare/v2.27.0...v2.27.1) (2026-10-25)


### Bug Fixes

* **stealth:** never leave a hidden window on screen after a stealth change; log overlay shows ([27c4f63](https://github.com/naxhq/NexQ/commit/27c4f6367dd928038f3a89460ed569c034a0a8cd))
* **stealth:** no blurred box on screen when a hidden window is excluded from capture ([94621c7](https://github.com/naxhq/NexQ/commit/94621c7f005e32e502417c837695d8040772af52))
# [2.27.0](https://github.com/naxhq/NexQ/compare/v2.26.1...v2.27.0) (2026-10-25)


### Features

* **diagnostics:** rotating app log file with Settings → About → Diagnostics ([70f79ec](https://github.com/naxhq/NexQ/commit/70f79ec67c3fd06a306d60495894d17ee4c41fc0))
## [2.26.1](https://github.com/naxhq/NexQ/compare/v2.26.0...v2.26.1) (2026-10-24)


### Bug Fixes

* **audio:** distinguish same-named input and output devices ([a28dce2](https://github.com/naxhq/NexQ/commit/a28dce2de3cdc7d945db7b1e02038133c897c146))
* **audio:** keep transcribing your mic when the other side can't be captured ([d964ab8](https://github.com/naxhq/NexQ/commit/d964ab8b4677e96cf66726c797953e81fab236ad)), closes [#26](https://github.com/naxhq/NexQ/issues/26)
* **audio:** report loopback startup failures; NeMo stop, silence and timestamps ([bb725d1](https://github.com/naxhq/NexQ/commit/bb725d1849243ba87122e3186da4ad54a6457bfe))
* **deps:** resolve Rust security alerts and fold in Dependabot Cargo updates ([0e98df0](https://github.com/naxhq/NexQ/commit/0e98df07f380f6adc76e6622e2ca76561f9b6106)), closes [#23](https://github.com/naxhq/NexQ/issues/23) [#25](https://github.com/naxhq/NexQ/issues/25) [#24](https://github.com/naxhq/NexQ/issues/24)
* **macos:** separate output capture and restore local transcription ([803d2a1](https://github.com/naxhq/NexQ/commit/803d2a111c053351341ea256e95cfda061f40ee0))
* **meetings:** styled meeting-type menu in the detection prompt ([33cd1f0](https://github.com/naxhq/NexQ/commit/33cd1f0d7469d538a8e884ba9d37655695f4a1ae))
# [2.26.0](https://github.com/naxhq/NexQ/compare/v2.25.0...v2.26.0) (2026-10-24)


### Bug Fixes

* **overlay:** bring the meeting overlay back after minimizing, fix tray Show Overlay ([280e0af](https://github.com/naxhq/NexQ/commit/280e0afce466f78e6eb99a0a5cec760b8b4a9e76))


### Features

* **meetings:** check for calls every 3 s by default, configurable down to 1 s ([5eec839](https://github.com/naxhq/NexQ/commit/5eec839ae218328a01c0f05ec8fa0fc543e659c3))
* **meetings:** detect Zoom, Teams, Meet and Webex calls and offer to start NexQ ([cc8e5fa](https://github.com/naxhq/NexQ/commit/cc8e5fa7c6fa1972d35fa4a8c47326ba6c618048))


### Performance Improvements

* **meetings:** lighter detection passes and no idle prompt window ([c733504](https://github.com/naxhq/NexQ/commit/c7335040eb7586eeb615520e69754b89a6a169ad))
# [2.25.0](https://github.com/naxhq/NexQ/compare/v2.24.0...v2.25.0) (2026-10-23)


### Bug Fixes

* **audio:** don't overwrite saved STT provider when reopening settings ([35cd0c6](https://github.com/naxhq/NexQ/commit/35cd0c6495a29090e607de6376b14896a8f54d9f))
* **build:** use macOS-compatible xattr when installing the app ([5214ca3](https://github.com/naxhq/NexQ/commit/5214ca3b3d0961db8c83e2d2017245814ab8069e))
* **context:** pass attached documents to Assist when RAG returns nothing ([6514b61](https://github.com/naxhq/NexQ/commit/6514b61bd32a42b542d9e4bd3fc4edd07d0609a7))
* **llm:** persist custom provider URL, auth and model across restarts ([09dc9a0](https://github.com/naxhq/NexQ/commit/09dc9a0a16204741c71c82bd8cbf3fe3b9c79f1b))
* **macos:** keep Windows builds working and harden the macOS port ([83acafe](https://github.com/naxhq/NexQ/commit/83acafecb4b03a86f3597a0b1c16bd28abafee71))
* **meeting:** fully reset per-meeting state when a new meeting starts ([429f326](https://github.com/naxhq/NexQ/commit/429f32611f73dee2687540a813d88e600c86f60e))
* **stealth:** atomic transitions, native restore at startup, safe shortcut rebinding ([9e57b21](https://github.com/naxhq/NexQ/commit/9e57b21dff8a8e52c944170618177894036972a9))
* **stt:** stop Deepgram auto-reconnect from stacking reader tasks ([3be41ca](https://github.com/naxhq/NexQ/commit/3be41ca60b672afb08f7e69faba496264aa46417))


### Features

* **macos:** add native macOS support ([035e9c4](https://github.com/naxhq/NexQ/commit/035e9c49e9acc114a97948973514df374a78e9e9))
* **stealth:** hide NexQ from screen sharing while it stays visible to you ([#10](https://github.com/naxhq/NexQ/issues/10)) ([476e9d3](https://github.com/naxhq/NexQ/commit/476e9d3d12ba8fe679be5961a2896dd588a20e42))
* **stt:** add Czech to meeting transcription languages ([5da1f16](https://github.com/naxhq/NexQ/commit/5da1f1619124e4dbab24fd227c6a945595614b33))
* **website:** add optimized media, icons and social image ([f045656](https://github.com/naxhq/NexQ/commit/f04565630e2c0e1789cd9082ccb80c26c7f29889))
* **website:** redesign landing page with v2.22-v2.25 features ([ca60e52](https://github.com/naxhq/NexQ/commit/ca60e52203ff78ee2749a04b64d5bd812e537856))
# [2.24.0](https://github.com/naxhq/NexQ/compare/v2.23.0...v2.24.0) (2026-10-22)


### Bug Fixes

* **ai:** review fixes for transcript time bases, grown questions and double presses ([f1d0e93](https://github.com/naxhq/NexQ/commit/f1d0e933fab09fd416b62e6cbe9434e75b33214f))
* **calllog:** stop failing slow answers and show actual usage and timing ([22ce035](https://github.com/naxhq/NexQ/commit/22ce03525c3752a8bd4bd3e9c0fa11e9d46a04d1))
* **claude:** send the new words of a transcript line that grew after it was sent ([f155660](https://github.com/naxhq/NexQ/commit/f15566055b370b120132400da8f7a69f2988d71d))
* **intelligence:** replace a grown paragraph in the transcript buffer ([54723ab](https://github.com/naxhq/NexQ/commit/54723ab467704f867efaef9fefa40289542fc19a))
* **overlay:** fall back to the backend latency when no UI timing exists ([e28efd1](https://github.com/naxhq/NexQ/commit/e28efd16621895ab1d2cbdf90f3dd3e6345026c1))
* **stt:** merge continuous speech into paragraphs and tag remote speakers ([53c254a](https://github.com/naxhq/NexQ/commit/53c254ab132515e790ca7023d1936f7f4f3168de))


### Features

* **ai:** show the thinking phase and transcript scope in the panel and AI log ([1edaf0f](https://github.com/naxhq/NexQ/commit/1edaf0fdf81a4f5d1834cd10216d4c7d69f7baac))
* **claude:** extended thinking setting and accurate per-turn usage ([dd16d99](https://github.com/naxhq/NexQ/commit/dd16d994015b7bf5b1bd55a0c1d739a7958d7819))
* **claude:** per-tier extended thinking toggle and full usage types ([08a3600](https://github.com/naxhq/NexQ/commit/08a3600a1194a485d1f973571ca2c1bc9b59b4d1))
* **footer:** live answer timer and Claude hover card ([47db166](https://github.com/naxhq/NexQ/commit/47db166adb4b1d76ee83a547616342c7a44d11d3))
* **intelligence:** transcript scope for user actions ([3df3000](https://github.com/naxhq/NexQ/commit/3df30005e6bc9eadb9120f09ace50483788e887b))
* **meetings:** store the remote speaker tag of transcript segments ([c30f158](https://github.com/naxhq/NexQ/commit/c30f1588a5e76ea5af5f4cda47d082e7522b95c5))
* **overlay:** context scope setting and request-time resolution ([9f4b231](https://github.com/naxhq/NexQ/commit/9f4b2317cec454af4b8a4e9d1a6ffa9522fb94be))
* **overlay:** stream progress phases and full response history ([6884dcf](https://github.com/naxhq/NexQ/commit/6884dcf3f6eb3498d51d221be76cbe4e389d0493))
* **overlay:** transcript scope picker, answer history and progress block ([476b453](https://github.com/naxhq/NexQ/commit/476b4530606d58d1b85aa7f2d2112af565da4a6a))
* **overlay:** user actions send the picked transcript scope ([e6a78e4](https://github.com/naxhq/NexQ/commit/e6a78e44329d697d5ea3eae2b3b5ce00cc620301))
* **transcript:** show remote speakers apart and keep growing lines final ([58b32bc](https://github.com/naxhq/NexQ/commit/58b32bc89c538b2c2817452ed229830ae91d42d2))
# [2.23.0](https://github.com/naxhq/NexQ/compare/v2.22.0...v2.23.0) (2026-10-21)


### Bug Fixes

* **claude:** return the model catalog without waiting for the CLI to exit ([3cf0489](https://github.com/naxhq/NexQ/commit/3cf04895d43c85da2f95c5dadb742db38f0907fa))
* **claude:** seed the backend model catalog from the saved list on startup ([38c1b87](https://github.com/naxhq/NexQ/commit/38c1b87689238466700349132959479b3ea8b040))
* **footer:** show the last stream's provider only while it streams ([23ff142](https://github.com/naxhq/NexQ/commit/23ff1426216dd7d8df40b6179e905a105d1452dd))
* **settings:** activate Claude from its Settings panel; keep Settings and footer in sync ([b26ef1c](https://github.com/naxhq/NexQ/commit/b26ef1c3bde712eb6f2f82b03dd3190d8e76e6a5))
* **settings:** Check connection covers the model list refresh and reports its failure ([3c03ec3](https://github.com/naxhq/NexQ/commit/3c03ec3a817931af6a91756daf4c28e1f96da199))
* **settings:** report a model the backend refuses instead of recording it ([9db6617](https://github.com/naxhq/NexQ/commit/9db661713b6fae8c38e545a9e537bb4e2c1ae47e))


### Features

* **claude:** model pickers from the CLI catalog, per-model effort and Check connection feedback ([fcf8c21](https://github.com/naxhq/NexQ/commit/fcf8c21c9e0c63e47a89b37f24eb483d22d723e1))
* **claude:** read the model catalog from the CLI and clamp effort per model ([71e187f](https://github.com/naxhq/NexQ/commit/71e187f94cc064219e5f485909e050f60322644d))
# [2.22.0](https://github.com/naxhq/NexQ/compare/v2.21.1...v2.22.0) (2026-10-20)


### Bug Fixes

* **app:** launching NexQ again during a meeting shows the overlay ([c354625](https://github.com/naxhq/NexQ/commit/c354625e663d68a34f8fa89b41218665df3e72e0))
* **claude-cli:** drop-safe manager ask and atomic idle reaping ([9517f11](https://github.com/naxhq/NexQ/commit/9517f11ca9ffd618a09e2bb4173e31ff48da6f12))
* **claude-cli:** identity delta cursor; benign close; rate-limit backoff; overflow recovery ([cf54ad5](https://github.com/naxhq/NexQ/commit/cf54ad5b7a337a28262e2e1c19af4683611e53a0))
* **claude-cli:** per-segment ids everywhere; close races; classification order ([0505de4](https://github.com/naxhq/NexQ/commit/0505de4581bd094682f1cf1f94bd2b3cd15abad1))
* **claude-cli:** recycle utility session; robust login launch ([3bdb088](https://github.com/naxhq/NexQ/commit/3bdb088761bbe2736bd2f2c629810e6ddb2058dd))
* **claude:** never recreate an ended meeting's session from an in-flight request ([1a5a875](https://github.com/naxhq/NexQ/commit/1a5a8756a08f6c083a667b46ecebf0f979aebfac))
* **claude:** never show an API-billed login as connected; detect npm installs ([d0b1a02](https://github.com/naxhq/NexQ/commit/d0b1a02bac5887cc16e727e383f44c4080ac7de8))
* **launcher:** make rename cancel authoritative ([64fe873](https://github.com/naxhq/NexQ/commit/64fe8734534d2cc88ac50e659ae80a86f7eaf6e7))
* **launcher:** renaming a meeting from the list now saves ([5940e06](https://github.com/naxhq/NexQ/commit/5940e06b5edc830cacbb85729871cfc07a8a5870))
* **llm:** awaitable cancel token; no stray end/error after stop ([023e323](https://github.com/naxhq/NexQ/commit/023e3233abd1b42f258bc502fb4372b73a6283ae))
* **llm:** cancel stops in-flight streams ([c5c86a1](https://github.com/naxhq/NexQ/commit/c5c86a12b2a7c30d005bb7ce580b4b5ff11d8895))
* **llm:** no wrong-provider fallback; embed test manifest; browse without activating ([4d00206](https://github.com/naxhq/NexQ/commit/4d002063a99056dc544da6546e21967f51b2b8bd))
* **llm:** provider browsing and tests no longer switch active provider ([f7b33d2](https://github.com/naxhq/NexQ/commit/f7b33d26d3ef84cace599042595924d9e15f0e01))
* **llm:** request-scoped streams; stop translation token leakage ([49daf37](https://github.com/naxhq/NexQ/commit/49daf37256fe9abf13a2ed7e6cf3fc0bb401ba44))
* **meeting:** end an overlay-held meeting in every window from the launcher ([5917d49](https://github.com/naxhq/NexQ/commit/5917d499d832178edcb1bb719830bbebc7d7a08c))
* **meetings:** single authoritative window persists speaker data ([bd132e5](https://github.com/naxhq/NexQ/commit/bd132e567df95ecacd738cc4885aaa18175ce311))
* **settings:** remember models per provider; settings edge cases ([6590a94](https://github.com/naxhq/NexQ/commit/6590a943cf71b8c7ddeb5178b9236280d411fadb))
* **tray:** prevent second app instance and duplicate tray icon ([d52c4f7](https://github.com/naxhq/NexQ/commit/d52c4f7ccbd555a34233a94862dba012e1d66923))
* **ui:** reliable fallback toast window; usage-limit state from error kind ([a615b23](https://github.com/naxhq/NexQ/commit/a615b230a6cb102708bc2378065b64f46e62d65e))
* **updater:** installing on quit no longer reopens NexQ ([2b4cd4a](https://github.com/naxhq/NexQ/commit/2b4cd4a0c787c7e20a321a6e4493d074fb783954))
* **updater:** never lose meeting data when updating ([df334d2](https://github.com/naxhq/NexQ/commit/df334d26cd28fee4909a03a33d4e7367efe7fd8c))


### Features

* **claude-cli:** persistent hidden claude session with FIFO turns ([02c096d](https://github.com/naxhq/NexQ/commit/02c096d466dc8c4eb0dcefc30d61fcffa359f9b5))
* **claude-cli:** provider type, status and config commands ([9c200cb](https://github.com/naxhq/NexQ/commit/9c200cbbdca4050617abc54cef4731f47fc1d90f))
* **claude-cli:** session manager, delta cursor and preload builders ([7706758](https://github.com/naxhq/NexQ/commit/77067584098f11a5b1098f711cd29e6c13220fec))
* **claude-cli:** stream-json protocol, detection and launch args ([be4e677](https://github.com/naxhq/NexQ/commit/be4e67726c0cc1d12c4e0e7f40e4df7e9f24d8ae))
* **claude-cli:** warm meeting sessions with delta prompts and fallback ([7ffe316](https://github.com/naxhq/NexQ/commit/7ffe316a01d0714caad38d31e5b441c9653c84da))
* **meetings:** ask a past meeting with saved chat history ([c9beab0](https://github.com/naxhq/NexQ/commit/c9beab0e1c4005f0d4cd9317e298700455398c97))
* **settings:** Claude subscription provider settings (beta) ([f866004](https://github.com/naxhq/NexQ/commit/f8660040876bb62a56e1a0fbb40f7fab5c84b99e))
* **ui:** Claude session status and usage in footer ([0ec7770](https://github.com/naxhq/NexQ/commit/0ec77705d2c5c97cf64212798ea4fd1e73fa0464))
* **updater:** silent background updates with restart pill and install on quit ([3eb1f04](https://github.com/naxhq/NexQ/commit/3eb1f0472ebf7f16384d24c7499bb9fc6f7c382f))


### Performance Improvements

* **meeting-details:** virtualize transcript and keep tabs mounted ([b215f20](https://github.com/naxhq/NexQ/commit/b215f20145df00715028e0843735d2013b89a88d))
* **player:** cache waveform layer and cap peaks ([ac0c684](https://github.com/naxhq/NexQ/commit/ac0c6848b27f4b725479013b1727a7903829ae7d))
* **player:** stream audio via asset protocol and throttle playback time ([1a5c535](https://github.com/naxhq/NexQ/commit/1a5c535340faef60c848a3e1f4dbab8bdf0823f4))
## [2.21.1](https://github.com/naxhq/NexQ/compare/v2.21.0...v2.21.1) (2026-09-28)


### Bug Fixes

* **onnx:** load ONNX Runtime dynamically to fix launch crash on older/ARM CPUs ([a36439a](https://github.com/naxhq/NexQ/commit/a36439a65fa70e27ccb18f45c181a8dec5a1e6af)), closes [#6](https://github.com/naxhq/NexQ/issues/6) [#6](https://github.com/naxhq/NexQ/issues/6)
# [2.21.0](https://github.com/VahidAlizadeh/NexQ/compare/v2.20.8...v2.21.0) (2026-09-28)


### Bug Fixes

* **build:** compile whisper.cpp/ggml for a portable CPU baseline ([dab1236](https://github.com/VahidAlizadeh/NexQ/commit/dab12363d498275f5599016bd5ef4331cc1c49f7)), closes [#6](https://github.com/VahidAlizadeh/NexQ/issues/6)
* **build:** resolve MSVC CRT linking conflict for ort_sys and whisper_rs_sys ([7184093](https://github.com/VahidAlizadeh/NexQ/commit/7184093bc54a2ab2a4d6cdf086a41dfcd8ab1b4d))
* **context:** surface PDF empty-text as error, clean up orphan file on failure ([9c5c09f](https://github.com/VahidAlizadeh/NexQ/commit/9c5c09f5237190e47106270bbd4c53610fb7c62b))
* **demo:** correct past meeting timestamps and segment timing ([5675084](https://github.com/VahidAlizadeh/NexQ/commit/5675084b5738e15f1c8698f49b1dc0276ef57e25))
* **demo:** past meeting scenario now navigates into meeting detail view ([787288d](https://github.com/VahidAlizadeh/NexQ/commit/787288d635eec159ad88a60e5993698daba0de5c)), closes [#1](https://github.com/VahidAlizadeh/NexQ/issues/1)
* **demo:** update RAG scenario with interview-prep documents ([a4a209e](https://github.com/VahidAlizadeh/NexQ/commit/a4a209e8abbf2cbd1e6dbbb20121bbc9f60ad98e))
* **demo:** use absolute timestamps in past meeting segments and bookmarks ([d51e775](https://github.com/VahidAlizadeh/NexQ/commit/d51e7754db54e9198e884f6ff5673d78bf08a6b0))
* **embed:** panic on multibyte char boundary + halving retry loop ([0c01fba](https://github.com/VahidAlizadeh/NexQ/commit/0c01fba91f75033f55739455651c1c5530b48964))
* **embed:** set nomic-embed-text limit to 2400 chars (observed safe floor) ([8563055](https://github.com/VahidAlizadeh/NexQ/commit/85630550c2875c4369bce4d946b7f88d5b57b9e4))
* **llm:** cut pre-response latency for AI assist on CPU-only machines ([4f8ecbf](https://github.com/VahidAlizadeh/NexQ/commit/4f8ecbf7ef61d04a5c7cf53e2b25f61de80d96b0)), closes [#4](https://github.com/VahidAlizadeh/NexQ/issues/4)
* **pdf:** add lopdf fallback extractor for Type1/CID font PDFs ([b2401c9](https://github.com/VahidAlizadeh/NexQ/commit/b2401c912afbac3e98f773aa2c41b4f1e0b51ee8))
* **pdf:** full font encoding resolution for Type1/custom-encoding PDFs ([142e2b3](https://github.com/VahidAlizadeh/NexQ/commit/142e2b31c07835cee10dcfb075025a1a055887dc))
* **pdf:** replace multi-codepoint fi/fl ligature char literals with 'f' ([78a9ccd](https://github.com/VahidAlizadeh/NexQ/commit/78a9ccd4a9846f881162d479330dd6e655975b3a))
* **rag:** embed retry on 400, lower unknown model limit; fix pdf icon color ([12e8d5d](https://github.com/VahidAlizadeh/NexQ/commit/12e8d5da4779f2a96248c26480236d2ebd038ba6))
* remove duplicate set_stt_language command introduced by merge ([24b4598](https://github.com/VahidAlizadeh/NexQ/commit/24b4598e82f407ec8be2db158946da236044137e))
* remove duplicate sttLanguage declarations in configStore merge ([e477591](https://github.com/VahidAlizadeh/NexQ/commit/e477591c2ca363125829c2e63d1abbaeae3d4cea))
* remove duplicate sttLanguage/setSttLanguage from configStore merge ([8d41e79](https://github.com/VahidAlizadeh/NexQ/commit/8d41e798378cc5809e41df88a2bc33f04250d9bf))
* **spans:** speaker detection, DevLog filters, and translation settings ([daf3fc1](https://github.com/VahidAlizadeh/NexQ/commit/daf3fc108612c2fb8928bad051ade0ce9b1642d0))
* **stt:** persist language selection, fix Groq language override, fix provider hot-swap ([91404dd](https://github.com/VahidAlizadeh/NexQ/commit/91404dd32b8ac750ef89f20c206fd5bb3c8a3756))
* **stt:** persist selected language ([7d5c3bd](https://github.com/VahidAlizadeh/NexQ/commit/7d5c3bd81f32ccea439392fc156d35840f0350e5))
* **stt:** restore transcription in two-window overlay architecture ([972c7b2](https://github.com/VahidAlizadeh/NexQ/commit/972c7b2f405c9713e33b37eab662cfab207908c9))
* **website:** add real screenshots and replace Hero mockup with GIF ([760c075](https://github.com/VahidAlizadeh/NexQ/commit/760c075ccd63f4bee2a01fa4891958aae4576edf))
* **website:** consistent image size in feature tabs ([3daf9ac](https://github.com/VahidAlizadeh/NexQ/commit/3daf9ac97e83f372430c78d1707942b3afe69cd7))
* **website:** remove duplicate pain points, fix docs links ([3e097d5](https://github.com/VahidAlizadeh/NexQ/commit/3e097d57000c9037db5ae779853d8336825fe645))
* **website:** upgrade live meeting demo GIF quality ([71ef900](https://github.com/VahidAlizadeh/NexQ/commit/71ef90087d7c92f6d1f12f18f34d169df999029a))


### Features

* **demo:** add demo engine with snapshot/restore and scenario orchestration ([dd2e689](https://github.com/VahidAlizadeh/NexQ/commit/dd2e689a031c570cc66fd0b2704786e909ca698f))
* **demo:** add DemoPicker modal UI ([fc019ec](https://github.com/VahidAlizadeh/NexQ/commit/fc019ecafe8f7242e091a2485c85f235a3b7b13c))
* **demo:** add demoStore and DemoScenario type interface ([cbcca5a](https://github.com/VahidAlizadeh/NexQ/commit/cbcca5aa62a709440058e4674df905646f1f5ee0))
* **demo:** add EXIT DEMO badge and Ctrl+Shift+D shortcut hook ([708060d](https://github.com/VahidAlizadeh/NexQ/commit/708060de80525a6a84cb70e804fe1122db0a313c))
* **demo:** add live interview scenario with play timeline ([9cc724d](https://github.com/VahidAlizadeh/NexQ/commit/9cc724d31f26b7d07ba5f79c47145a66a0c9052d))
* **demo:** add live lecture scenario with bookmarks, topics, action items ([26174bf](https://github.com/VahidAlizadeh/NexQ/commit/26174bf4772b1b6bef39321aca8f971f11b72cc2))
* **demo:** add past meeting scenario with 5 meetings and detail data ([0216599](https://github.com/VahidAlizadeh/NexQ/commit/0216599fb58802df1d864ba3534f5bad390bbd7e))
* **demo:** add play mode to past meeting scenario with summary generation ([1504bd5](https://github.com/VahidAlizadeh/NexQ/commit/1504bd57ff524c397f222dc46df19de218d4cc07))
* **demo:** add RAG/context scenario with 4 indexed documents ([d53eef3](https://github.com/VahidAlizadeh/NexQ/commit/d53eef3b26e9385bf8178dc8e90425cba48badfe))
* **demo:** add scenario index re-exporting all 5 scenarios ([5ed0cb5](https://github.com/VahidAlizadeh/NexQ/commit/5ed0cb531c6ba3d2f1de3cc75bf0ddfb411a7d98))
* **demo:** add settings scenario with configured providers ([09a2c53](https://github.com/VahidAlizadeh/NexQ/commit/09a2c5338e879df3541f3f6991b34131acd6f24e))
* **demo:** integrate demo mode into app root (picker, badge, shortcut) ([ef5c922](https://github.com/VahidAlizadeh/NexQ/commit/ef5c922a979003125f169be0f88bd2c38714d14b))
* **gemini:** add Gemini Context Cache for zero-latency context on CPU-only machines ([aa361bf](https://github.com/VahidAlizadeh/NexQ/commit/aa361bf5f0121656c48036a6d434e129c903d24c))
* **overlay:** question dismiss, layout focus toggle, prompter text controls ([059dcf3](https://github.com/VahidAlizadeh/NexQ/commit/059dcf3a462d7a1d9981e7f8e7078f369548e18e))
* **overlay:** true desktop transparency via separate window + web search grounding ([f232bea](https://github.com/VahidAlizadeh/NexQ/commit/f232beaa50f6dd8be4a5bdd73e5c8261b76f214c))
* v2.20.10 — session reset, Oral Exam scenario, STT language fixes ([df0655a](https://github.com/VahidAlizadeh/NexQ/commit/df0655adf4b019014b99173d7763973e4bebf6af))
* **website:** add animated live meeting demo GIF ([f7f73d5](https://github.com/VahidAlizadeh/NexQ/commit/f7f73d5b58c4ca6ffe40fa10b2140ceac8cf26c8))
* **website:** add Comparison section with pain points and competitor matrix ([1735a2e](https://github.com/VahidAlizadeh/NexQ/commit/1735a2e4fdf13888e82fa8452602aa5ffae6fc57))
* **website:** add feature inventory and competitor comparison data ([594702e](https://github.com/VahidAlizadeh/NexQ/commit/594702ee96f7f42b2763d2755888d7cb5934d026))
* **website:** add filterable Feature Grid with animated layout transitions ([e35f15a](https://github.com/VahidAlizadeh/NexQ/commit/e35f15a4ba7f292c03ae2199e5448a084fb46118))
* **website:** add Final CTA and Footer sections ([fa84af4](https://github.com/VahidAlizadeh/NexQ/commit/fa84af4a2fbd6409329c9e5f5f4727157c664937))
* **website:** add generated OG social preview image ([fd004ae](https://github.com/VahidAlizadeh/NexQ/commit/fd004ae169087a1a8d1e805e83c3e3cfdf2a4d52))
* **website:** add global styles, Layout.astro with Lenis, brand assets ([6d90780](https://github.com/VahidAlizadeh/NexQ/commit/6d90780034be4ab4c324944232c73774261eabfc))
* **website:** add Hero section with animated interview demo mockup ([acc3b78](https://github.com/VahidAlizadeh/NexQ/commit/acc3b7847f8c909d49ed69ccaa9ff7630773456e))
* **website:** add How It Works, Tech Stack, and Open Source sections ([903c9bb](https://github.com/VahidAlizadeh/NexQ/commit/903c9bb51f0df9d31bcc9b9775ecd2bd5bea5dab))
* **website:** add lightbox modal to feature screenshots ([2b45de3](https://github.com/VahidAlizadeh/NexQ/commit/2b45de3a3eacc8df1ac2c94e0b4244f6398219ad))
* **website:** add Pain Points section with scroll-triggered reveal ([b615138](https://github.com/VahidAlizadeh/NexQ/commit/b6151384b9f9347e336e008b446c06f910e431bb))
* **website:** add sticky Navbar with anchor links and GitHub stars ([3c050ca](https://github.com/VahidAlizadeh/NexQ/commit/3c050caa85d719545baefc4af50e357c5f57b17c))
* **website:** add sticky scroll Feature Navigator with screenshot transitions ([cefec83](https://github.com/VahidAlizadeh/NexQ/commit/cefec83953dea8bc6fcf7ad7aa7b0ef43b151e99))
* **website:** add tabbed Use Cases section (Interview/Lecture/Team) ([e4d8895](https://github.com/VahidAlizadeh/NexQ/commit/e4d88956a8be845e9099d4aff9959d6d99190561))
* **website:** larger hero, click-based feature tabs, settings lightbox ([c5232d3](https://github.com/VahidAlizadeh/NexQ/commit/c5232d331622cca7a121111c241dbb37bb744bc6))
* **website:** polish page assembly with section dividers ([dc1ba47](https://github.com/VahidAlizadeh/NexQ/commit/dc1ba47ab69ff5a96e1cb9c21f624cc62b7e27bf))
* **website:** responsive design and prefers-reduced-motion support ([3f6256d](https://github.com/VahidAlizadeh/NexQ/commit/3f6256d1de1681fe9778023d66621fea82dc1e2b))
* **website:** scaffold Astro project with React, Tailwind, Framer Motion ([52f3a42](https://github.com/VahidAlizadeh/NexQ/commit/52f3a42d919415575c0ffc8ed1dad64bbdbc6dbb))
* **website:** update with real screenshots, fix scroll speed, add settings showcase ([11f123b](https://github.com/VahidAlizadeh/NexQ/commit/11f123b923501eac9d29d98ec056fe27443e8ad8))
## [2.20.8](https://github.com/VahidAlizadeh/NexQ/compare/v2.20.7...v2.20.8) (2026-03-27)


### Bug Fixes

* **installer:** auto-install VC++ Redistributable if missing ([00b1e79](https://github.com/VahidAlizadeh/NexQ/commit/00b1e79c73c6e8f0ba85d3fff5d23568c71ee436))
## [2.20.7](https://github.com/VahidAlizadeh/NexQ/compare/v2.20.6...v2.20.7) (2026-03-27)


### Bug Fixes

* **build:** statically link MSVC C runtime to eliminate MSVCP140.dll dependency ([dff1f1d](https://github.com/VahidAlizadeh/NexQ/commit/dff1f1d9758803212dbc1b2e04be96f8aa8b2c9d))
* **release:** remove broken updater fallback script ([9a95a21](https://github.com/VahidAlizadeh/NexQ/commit/9a95a21dafd8fe569233a1cc66bfab2853550a7f))
## [2.20.6](https://github.com/VahidAlizadeh/NexQ/compare/v2.20.5...v2.20.6) (2026-03-27)


### Bug Fixes

* **updater:** add createUpdaterArtifacts + fix ESM script extension ([582f4f3](https://github.com/VahidAlizadeh/NexQ/commit/582f4f33bf0c0e1e6f315b6b552d4c221f294867))
## [2.20.5](https://github.com/VahidAlizadeh/NexQ/compare/v2.20.4...v2.20.5) (2026-03-27)


### Bug Fixes

* **release:** use committed node script for updater upload (no shell compat issues) ([ecc456d](https://github.com/VahidAlizadeh/NexQ/commit/ecc456d6f3a749c0c5ea003624e9d34f4898f758))
## [2.20.4](https://github.com/VahidAlizadeh/NexQ/compare/v2.20.3...v2.20.4) (2026-03-27)


### Bug Fixes

* **release:** use bash find + printf for updater JSON (no node dependency) ([4334097](https://github.com/VahidAlizadeh/NexQ/commit/43340978471f8465c78f9eab20d616de3441b44e))
## [2.20.3](https://github.com/VahidAlizadeh/NexQ/compare/v2.20.2...v2.20.3) (2026-03-27)


### Bug Fixes

* **release:** add shell: bash to upload step (PowerShell mangles node quotes) ([409d683](https://github.com/VahidAlizadeh/NexQ/commit/409d6832842a613ead5a4ae90428ced1dbe050fa))
## [2.20.2](https://github.com/VahidAlizadeh/NexQ/compare/v2.20.1...v2.20.2) (2026-03-27)


### Bug Fixes

* **release:** use node script for latest.json generation (Windows compat) ([380260c](https://github.com/VahidAlizadeh/NexQ/commit/380260c703fa34c1006a487126d565e745acd469))
## [2.20.1](https://github.com/VahidAlizadeh/NexQ/compare/v2.20.0...v2.20.1) (2026-03-27)


### Bug Fixes

* **release:** manually generate latest.json for updater ([d66166a](https://github.com/VahidAlizadeh/NexQ/commit/d66166a11666ab69474f9f17cac15744cc846851))
# [2.20.0](https://github.com/VahidAlizadeh/NexQ/compare/v2.19.4...v2.20.0) (2026-03-27)


### Bug Fixes

* **release:** upgrade tauri-action to v0.5 for updater JSON generation ([9c1d8c9](https://github.com/VahidAlizadeh/NexQ/commit/9c1d8c9ea1095e8b9fb05dee5a641e96b5bba877))
* **settings:** replace Mic icon with custom NexQ icon on About page ([c29821a](https://github.com/VahidAlizadeh/NexQ/commit/c29821aa072a5835ee95598659d8977fea47034a))


### Features

* **installer:** add branded NSIS header and sidebar images ([8005cf6](https://github.com/VahidAlizadeh/NexQ/commit/8005cf6a0e53d198aabc6c63c304d6bc5a01907e))
## [2.19.4](https://github.com/VahidAlizadeh/NexQ/compare/v2.19.3...v2.19.4) (2026-03-26)


### Bug Fixes

* remove white background from icon — transparent for dark surfaces ([10e77f9](https://github.com/VahidAlizadeh/NexQ/commit/10e77f990c04d90fcbcd2818279296a56db3bcbf))
## [2.19.3](https://github.com/VahidAlizadeh/NexQ/compare/v2.19.2...v2.19.3) (2026-03-26)


### Bug Fixes

* use custom icon in installer, dashboard header, and improve README badges ([233f225](https://github.com/VahidAlizadeh/NexQ/commit/233f22509b066485274ae9f214a7553a840d6df8))
## [2.19.2](https://github.com/VahidAlizadeh/NexQ/compare/v2.19.1...v2.19.2) (2026-03-26)
## [2.19.1](https://github.com/VahidAlizadeh/NexQ/compare/v2.19.0...v2.19.1) (2026-03-26)


### Bug Fixes

* convert icon PNGs to RGBA format (required by Tauri build) ([43b1022](https://github.com/VahidAlizadeh/NexQ/commit/43b1022982761ca42c0a0abd275ca140ee5881f2))
# 2.19.0 (2026-03-26)


### Bug Fixes

* **actions:** broader extraction prompt + toast notifications ([b468b10](https://github.com/VahidAlizadeh/NexQ/commit/b468b10696359ef36980a560f8fddc65ff0d6eca))
* **actions:** fix drag reorder + add double-click to edit ([3312d88](https://github.com/VahidAlizadeh/NexQ/commit/3312d88c8b4b5a43a94c6a7c8e6f3627bea9ec45))
* **actions:** hide meaningless 0:00 timestamps and Unassigned labels ([3bd64f6](https://github.com/VahidAlizadeh/NexQ/commit/3bd64f6fa34ee8bc29d9958b56a0d4230a9d9c56))
* **actions:** rewrite drag reorder with container-level handlers ([d57089b](https://github.com/VahidAlizadeh/NexQ/commit/d57089b843a98547f0f0c09d64dd307cb0f8bddc))
* **actions:** save with meeting_id + no_think prompts + empty handling ([db2625e](https://github.com/VahidAlizadeh/NexQ/commit/db2625e6a61aab18032b8b2a610eb3e0641ab078))
* **actions:** strip think tags from action items + add Extract Actions button ([478f2c2](https://github.com/VahidAlizadeh/NexQ/commit/478f2c21f6ac404f5cbf3e6a42d795ad3403e65c))
* add diagnostic logging for IPolicyConfig and Parakeet model lookup ([fde75d9](https://github.com/VahidAlizadeh/NexQ/commit/fde75d9177ecd3a7581c8f8dc3c4b2e36f32efc7))
* **audio:** add EMA smoothing to audio level monitoring bar ([994862e](https://github.com/VahidAlizadeh/NexQ/commit/994862ed0b06a720f6f3b1ac787741d85d09e61a))
* **audio:** clear IPolicy target endpoint on restore ([9965280](https://github.com/VahidAlizadeh/NexQ/commit/996528042f2ffee916aa0d040893903cd316f035))
* **audio:** replace broken convertFileSrc with blob URLs and fs plugin ([c575f69](https://github.com/VahidAlizadeh/NexQ/commit/c575f69ed11d0205c5fc1a9f4300711631dcbf98))
* **bookmarks:** clear suggestion state when switching meetings ([ff94fbe](https://github.com/VahidAlizadeh/NexQ/commit/ff94fbedda269ff865b5be03d629f4866c1e2a0b))
* **bookmarks:** compact prompt to fit small-model token limits ([3c83f0a](https://github.com/VahidAlizadeh/NexQ/commit/3c83f0aeb014d86d86ae3482005095774928490d))
* **bookmarks:** friendly message when no suggestions found for short meetings ([fcee4bc](https://github.com/VahidAlizadeh/NexQ/commit/fcee4bc32bd0392d1ec8662cb5e734fffc774818))
* **bookmarks:** harden prompt and add markdown fallback parser ([b3b6622](https://github.com/VahidAlizadeh/NexQ/commit/b3b66229d3b66276a712b6cb699e45c1a0982889))
* **bookmarks:** include segment IDs + timestamps in transcript for LLM ([12e3449](https://github.com/VahidAlizadeh/NexQ/commit/12e34499367c78ad9adeb415fb8ee07a8bc5aa87))
* **bookmarks:** navigate to correct transcript segment on bookmark click ([883ad28](https://github.com/VahidAlizadeh/NexQ/commit/883ad286fc47bea03cfcf1c81cd14920a38964d5))
* **bookmarks:** replace window.prompt with in-app note modal ([c774acc](https://github.com/VahidAlizadeh/NexQ/commit/c774acc9b286282174be24120693d5e53a82ac36))
* **bookmarks:** rewrite AI suggestion prompt with schema + timestamp resolution ([8191c91](https://github.com/VahidAlizadeh/NexQ/commit/8191c91ec12d75fac4d20f4cac8ee392c3d93ce7))
* **bookmarks:** strip thinking tags from LLM response + debug logging ([54fbfde](https://github.com/VahidAlizadeh/NexQ/commit/54fbfde2db487a606b6fa91a75585bce93809211))
* **bookmarks:** use border indicator, fix timestamps, add click-to-scroll ([bce1b06](https://github.com/VahidAlizadeh/NexQ/commit/bce1b0623f4f8d8d9d907c91469963480d1c5a44))
* boost audio level bar sensitivity with 2.5× gain multiplier ([aa3f7ff](https://github.com/VahidAlizadeh/NexQ/commit/aa3f7ff99b32c6648e476f5329dc15ae7437c93a))
* clear all AI state on meeting end/start — persist AI interactions to past meetings ([078541f](https://github.com/VahidAlizadeh/NexQ/commit/078541f4531b0b2ccf84c05e517cc95a15b6f419))
* COM threading mode, SenseVoice offline sidecar, non-transducer model discovery ([bf9d5c4](https://github.com/VahidAlizadeh/NexQ/commit/bf9d5c4ae6b183429cda1b31fb453080e6a752ea))
* composed instructions (tone/format/custom text) now reach LLM prompt ([1259753](https://github.com/VahidAlizadeh/NexQ/commit/1259753e9cb1823703e723cd8cde248014debeee))
* **config:** migrate dual-exclusive STT configs on load ([35940bc](https://github.com/VahidAlizadeh/NexQ/commit/35940bc5e7cfaa02d51d6fc03c80030a2dbf8aec))
* consolidate opacity from ~18 tiers to 10 clean tiers ([8e9b2ac](https://github.com/VahidAlizadeh/NexQ/commit/8e9b2ac0ee9dc85fa0dfb62e363f2046b46492bd))
* consolidate typography to 4-step scale (text-meta/xs/sm/base) ([b543f99](https://github.com/VahidAlizadeh/NexQ/commit/b543f99670285a56bcdd1618cfc86dbd94c371dc))
* correct config defaults — diarization on, confidence 0.7, highlight on ([4777d38](https://github.com/VahidAlizadeh/NexQ/commit/4777d38b209d899322d3974e021047c2bac2026e))
* **db:** cascade delete to feature tables when deleting a meeting ([0b24cab](https://github.com/VahidAlizadeh/NexQ/commit/0b24cab1f11ce23fa6cef9d893832040f5fc5712))
* disable mic capture in in-person mode and fix diarized label propagation ([44d9850](https://github.com/VahidAlizadeh/NexQ/commit/44d9850310b2487885f93eadbd8b02d86b96637b))
* **export:** resolve speaker display names and include bookmarks in Markdown export ([2341e76](https://github.com/VahidAlizadeh/NexQ/commit/2341e76bc60dd70de1e66148c32240ce46654fb4))
* **intelligence:** always use custom_question for effective_question when provided ([30c4702](https://github.com/VahidAlizadeh/NexQ/commit/30c4702d13cd013f7e30a7d196817537f081ed7d))
* joiner rank adaptation for Parakeet TDT, IPolicyConfig diagnostics, ORT streaming stats ([451701f](https://github.com/VahidAlizadeh/NexQ/commit/451701f11ebbca51b1d5c49b9796cf045ec15dae))
* **meeting-details:** rename AI actions, always-visible summary button ([9d6b888](https://github.com/VahidAlizadeh/NexQ/commit/9d6b888549bc5543689569674f1e89a0e498dc2f))
* MeetingDetails readability overhaul — proper text sizing, contrast, timeline timestamps ([76b9f72](https://github.com/VahidAlizadeh/NexQ/commit/76b9f724fa54d04c789df42143524541bff0916a))
* minor design refinements — floating animation, border visibility, streaming opacity ([1aec4be](https://github.com/VahidAlizadeh/NexQ/commit/1aec4be362a6997a07d4d4c5f40aa71e695a817e))
* **openrouter:** defensive pricing parsing + clean up import placement ([7355cfc](https://github.com/VahidAlizadeh/NexQ/commit/7355cfce2887f06e6a1dad6124dd61224ad81b0a))
* **openrouter:** review fixes — reset visibleCount on filter change, add name tooltip, preserve catalog on refresh error ([400436a](https://github.com/VahidAlizadeh/NexQ/commit/400436a8ae0c19665c3c86898c51ca84fccd3110))
* **overlay:** improve transcript typography and translation visibility ([c2f0d1b](https://github.com/VahidAlizadeh/NexQ/commit/c2f0d1b5f9a97bd1077dc950655fd179c6fc0d99))
* **overlay:** pass specific question text to generateAssist when clicking past questions ([8210686](https://github.com/VahidAlizadeh/NexQ/commit/8210686f1dbb991e248c99b5fdd7f4b361a3ad32))
* **overlay:** portal-render tooltip & context menu to fix positioning ([444a61b](https://github.com/VahidAlizadeh/NexQ/commit/444a61b58b1ad34b0429d020a963fb9d9313a73d)), closes [#1a1a2e](https://github.com/VahidAlizadeh/NexQ/issues/1a1a2e)
* **overlay:** prevent hover translation tooltips from getting stuck ([040fdcd](https://github.com/VahidAlizadeh/NexQ/commit/040fdcdc4f09597f85411cbc54d236c7f5800f83))
* **overlay:** refined color picker, fix hover translation mode switch ([55c6251](https://github.com/VahidAlizadeh/NexQ/commit/55c62514902a2d6fcb6666362bec381329e7322a)), closes [#0f0f1a](https://github.com/VahidAlizadeh/NexQ/issues/0f0f1a)
* **overlay:** solid tooltip, fix context menu, compact color picker popups ([a666321](https://github.com/VahidAlizadeh/NexQ/commit/a6663219cb21699ba6ecf21221fa4bbb76959a3c))
* **overlay:** speaker stats for Web Speech segments + auto-scroll stability ([94c55d5](https://github.com/VahidAlizadeh/NexQ/commit/94c55d56b832036a6da488c2c14790bd3326fb78))
* Parakeet auto-detect transducer/CTC, quick switch, Win Speech fixes ([f76057f](https://github.com/VahidAlizadeh/NexQ/commit/f76057fb7c4b0115f1d2b1422368585fae47dcff))
* Parakeet download URLs (404), Windows Speech auto-restart on timeout ([ba2cdc6](https://github.com/VahidAlizadeh/NexQ/commit/ba2cdc6d5390458cee9d603251f15da087103762))
* **parsers:** find JSON array via [{ not [ to avoid [Speaker] matches ([452fdc5](https://github.com/VahidAlizadeh/NexQ/commit/452fdc5e7eab859201d1af7126652f9f1795d178))
* **parsers:** robust JSON array detection + truncated response recovery ([18114a6](https://github.com/VahidAlizadeh/NexQ/commit/18114a62881efaaa9bc1de2adeabda8ae9671b87))
* pass diarized speaker_id through transcript events and stop settings auto-reset ([e76e196](https://github.com/VahidAlizadeh/NexQ/commit/e76e196b3bc930db87ecbac2bdbd67af1d433792))
* **persistence:** transform feature store data to match Rust struct shapes before saving ([398a0e3](https://github.com/VahidAlizadeh/NexQ/commit/398a0e3a10727b9b190fbd6509bd0505b8ce2833))
* question panel only shows Them/Interviewer questions — filter out User's own speech ([2331057](https://github.com/VahidAlizadeh/NexQ/commit/2331057758fb3571796706699612d401a0d68a75))
* quick switch uses per-engine active model instead of legacy global ([ec0ba55](https://github.com/VahidAlizadeh/NexQ/commit/ec0ba55a145d6d992212f8001b0b8c91fa964249))
* **rag:** remove redundant config.enabled check that blocked AI action RAG search ([67979e5](https://github.com/VahidAlizadeh/NexQ/commit/67979e5af0c972c4f6f6fc67c8e35836b7ea0975))
* **rag:** use custom_question as RAG query source, implement dual search ([408279e](https://github.com/VahidAlizadeh/NexQ/commit/408279e4347ff52949294426149a5146c6205e46))
* **recording:** 10x recording gain + working volume slider via audio.volume ([3eba897](https://github.com/VahidAlizadeh/NexQ/commit/3eba897a1691b21a9c9400d8edd5876229d2f273))
* **recording:** fix low volume, flat waveform, and speed cycle stuck ([a0630b2](https://github.com/VahidAlizadeh/NexQ/commit/a0630b2b1257862a2c610d7f226def9555cbce67))
* **recording:** move mixing to processing loops where recorder is accessible ([7c8f24b](https://github.com/VahidAlizadeh/NexQ/commit/7c8f24b68c40fe99b22d15dfaae9c50c1187fd9f))
* **recording:** prevent audio.volume crash by keeping it at 1.0 ([85e3eb7](https://github.com/VahidAlizadeh/NexQ/commit/85e3eb7c33801716a72e4eb6e71d89ad07b80512))
* **recording:** properly mix mic + system audio instead of interleaving ([364096c](https://github.com/VahidAlizadeh/NexQ/commit/364096c986e45efc1521821a09fbca332f47ae09))
* **recording:** reduce mix gain from 10x to 4x to preserve waveform dynamics ([41d88d3](https://github.com/VahidAlizadeh/NexQ/commit/41d88d3529942dc2999d113fcebe947572807083))
* **recording:** remove dead recording_info from Meeting type, make v5 migration private ([08d1d0c](https://github.com/VahidAlizadeh/NexQ/commit/08d1d0c24b3bbbbc6020faf4786e73cd804aa633))
* **recording:** remove duplicate write_samples in audio processing loops ([3003b70](https://github.com/VahidAlizadeh/NexQ/commit/3003b7095444abe352d29b61d7a5beb99c44f22b))
* **recording:** smooth, accurate waveform with RMS peaks + sqrt scaling ([8439f29](https://github.com/VahidAlizadeh/NexQ/commit/8439f29b95a8864c411f89f75a5083e03ff618bd))
* **recording:** sync recordingEnabled to backend before capture starts ([ef346cd](https://github.com/VahidAlizadeh/NexQ/commit/ef346cd42ba12d3ca668079a87233ebe40a89463))
* redesign empty states to feel alive and confident ([7764b8e](https://github.com/VahidAlizadeh/NexQ/commit/7764b8e72cba80cad3f1b07ce272d23707555898))
* redesign LLM settings badges and footer quick-swap dropdown ([e258f0c](https://github.com/VahidAlizadeh/NexQ/commit/e258f0cd5fe653b38a35006fda3bff06cc72995f))
* reduce border proliferation — one delineation strategy per context ([5e41ca9](https://github.com/VahidAlizadeh/NexQ/commit/5e41ca98276ca3282d80bee28d91a0a9365f23f5))
* **release:** add shell:true to execFileSync for Windows compatibility ([c2b25c8](https://github.com/VahidAlizadeh/NexQ/commit/c2b25c8745eff01707f73371fb3baeaafaa00724))
* **release:** quote commit message for Windows shell compatibility ([be380ab](https://github.com/VahidAlizadeh/NexQ/commit/be380ab5d254f19f9f642b5244679bd7e88d10c1))
* reliable mid-meeting STT hot-swap — timestamps, per-engine models, segment IDs ([f708c74](https://github.com/VahidAlizadeh/NexQ/commit/f708c74e332891b1facf6da4b421397de1b465dd))
* remove all hardcoded mode instructions from user prompt — universal data-driven architecture ([33bc4c5](https://github.com/VahidAlizadeh/NexQ/commit/33bc4c56b774833f81c4eb752045ea23e6d37d6c))
* remove format toolbar from meeting overlay for glanceable density ([c2e823f](https://github.com/VahidAlizadeh/NexQ/commit/c2e823f63685c25f386afd5be2eac32b4b3070f9))
* resolve 13 in-person meeting mode bugs ([4172725](https://github.com/VahidAlizadeh/NexQ/commit/4172725055488fe92a75c9457ce9a2bc3fad5611))
* resolve DOM nesting warning and hotkey registration error ([e696b95](https://github.com/VahidAlizadeh/NexQ/commit/e696b95f12d28589b6d043c06b61fbce3cd58387))
* revert dropdown to ready-only, add Parakeet TDT to STT Providers page ([8c3214e](https://github.com/VahidAlizadeh/NexQ/commit/8c3214ef70e47e2f264ec634074bfe5787d7dc51))
* revert unintended version bump back to 2.17.5 ([cff9dd2](https://github.com/VahidAlizadeh/NexQ/commit/cff9dd2c95366df595c3d4b0702a522d3c04f4af))
* sherpa_offline AudioChunk.pcm_data field name, clone provider_type ([16f88b5](https://github.com/VahidAlizadeh/NexQ/commit/16f88b5a422ef8fd9f9bc514e8c76a8c1ec330c1))
* sherpa_offline build errors, show Parakeet in provider dropdown ([e09122b](https://github.com/VahidAlizadeh/NexQ/commit/e09122bc38c71e3138edefd2b57a42daae6c5535))
* **speakers:** recompute stats from transcript, fix timeline mapping + navigation ([137a905](https://github.com/VahidAlizadeh/NexQ/commit/137a905b2cff6ef1a69dea9bab59cf770d0c24a1))
* STT hot-swap race condition, Chinese model label, dev log lifecycle events ([b885e0a](https://github.com/VahidAlizadeh/NexQ/commit/b885e0a238ead83b6d64e54da79c6b6f2bd64e8e))
* STT provider stabilization — Parakeet 128-dim, IPolicyConfig timing, provider switching ([91d4f3b](https://github.com/VahidAlizadeh/NexQ/commit/91d4f3bfc4ead0394ca8b7f0b048622a12aad13a))
* STT round 4 — TDT decoder LSTM state management, CTC sidecar diagnostics ([32a64de](https://github.com/VahidAlizadeh/NexQ/commit/32a64de30fa5419702c315f913e0259e10a0078f))
* STT round 5 — StateTensor I32 variant, sidecar diagnostics, past meeting timestamps ([6173fda](https://github.com/VahidAlizadeh/NexQ/commit/6173fda071a62a8282d1451f7d3434251096a226))
* STT round 6 — Web Speech hot-swap cleanup, TDT decoder i32 output, sidecar arg split ([d02510e](https://github.com/VahidAlizadeh/NexQ/commit/d02510e748e342abd858ca2c69792ec994987847))
* STT stabilization round 2 — Parakeet dynamic dims, Win Speech, monitoring bars, provider guard ([adf38b9](https://github.com/VahidAlizadeh/NexQ/commit/adf38b904f40a450451692900b243cf93523bdab))
* STT stabilization round 3 — Win Speech non-default device, Parakeet TDT int32 decoder, footer model defaults ([f21d584](https://github.com/VahidAlizadeh/NexQ/commit/f21d584770dc8e07a5530a807663e89f1c80e8bc))
* **stt:** add conditional SegmentAccumulator to You loop in start_capture_per_party ([d515e98](https://github.com/VahidAlizadeh/NexQ/commit/d515e98698c421fd97ea29e4a5aebd63ec5e0623))
* **stt:** add SegmentAccumulator to Them loop in start_capture_per_party ([b446b17](https://github.com/VahidAlizadeh/NexQ/commit/b446b17e68797c540692933cb942e9b0800e0e46))
* **stt:** propagate speaker_id from Deepgram diarization in per-party payload ([9a3ac49](https://github.com/VahidAlizadeh/NexQ/commit/9a3ac49a0bf6e1875162a0ed9a6f8bcaa2ad4061))
* **stt:** use same segment ID for interims to prevent duplicate transcript lines ([d920121](https://github.com/VahidAlizadeh/NexQ/commit/d920121b8083901076b0a284baee37498f733823))
* **stt:** verify IPolicy before Web Speech restart to prevent device drift ([dc3addb](https://github.com/VahidAlizadeh/NexQ/commit/dc3addb1873ebda5d5c90fdfb9aec26e5ef35be2))
* summary badge inline, sidebar refresh after summary gen, timeline scrubber tooltip ([2cf4be3](https://github.com/VahidAlizadeh/NexQ/commit/2cf4be30c6275fedb30b63737960f11a385e59cd))
* **summary:** proper markdown rendering + strip think tags from export ([ba57a55](https://github.com/VahidAlizadeh/NexQ/commit/ba57a55c019abbd14cb8b87323e0969b05f12108))
* **summary:** proper markdown rendering for tables, headers, and bullets ([69ad3de](https://github.com/VahidAlizadeh/NexQ/commit/69ad3de5de129a45f0b7ab631db9263c3c705435))
* symmetric YOU/THEM treatment, Web Speech stability, Groq pause splitting ([49c4bb7](https://github.com/VahidAlizadeh/NexQ/commit/49c4bb796ea8d62b7a61d5ae9f40f0f2559a6eb6))
* sync LLM provider to backend on startup and add LLM quick-swap to footer ([caa635d](https://github.com/VahidAlizadeh/NexQ/commit/caa635d5d7b02ea86a23fd0183a6e9ddbc2043f8))
* transcript panel scroll — add min-h-0 to flex height chain ([4373a95](https://github.com/VahidAlizadeh/NexQ/commit/4373a959ac768f482914af33f64e239709de5dd1))
* transcript scroll — use absolute positioning to bypass flex min-height ([6f57081](https://github.com/VahidAlizadeh/NexQ/commit/6f57081a28e7288309bbdf11ad23400ab9d0b354))
* **translation:** add language token prefix for multilingual models + refresh language list ([f8f54de](https://github.com/VahidAlizadeh/NexQ/commit/f8f54dee7385f00759daf30e633e7f010c02fdf6))
* **translation:** allow Make Active for stored keys without re-testing ([b2843a0](https://github.com/VahidAlizadeh/NexQ/commit/b2843a0c29fbfa0e76252325893d1fe2df184a8e))
* **translation:** auto-correct target language when options are filtered ([8c8f3e4](https://github.com/VahidAlizadeh/NexQ/commit/8c8f3e4f6b80cf77fc27ce71412ebbf8695b01eb))
* **translation:** badge logic, activation gating, dynamic languages, two-column layout ([f42b132](https://github.com/VahidAlizadeh/NexQ/commit/f42b13219646d79e91ffeda173566e05a38bd74d))
* **translation:** banner uses full language list for name lookup ([14123d2](https://github.com/VahidAlizadeh/NexQ/commit/14123d256cda46329301acfaade1778784a886d9))
* **translation:** batch progress counter going backward on last chunk ([c2b94a2](https://github.com/VahidAlizadeh/NexQ/commit/c2b94a2f0b5392c542a5fd4006688fc13195682e))
* **translation:** cloud providers 2 per row for readable labels ([0b24aea](https://github.com/VahidAlizadeh/NexQ/commit/0b24aea9ec2656fb48902991971fe2ab855c97d9))
* **translation:** coverage badge counts merged segments to match visible rows ([bf5955c](https://github.com/VahidAlizadeh/NexQ/commit/bf5955c856ae739bed14237f81ad8eb927ba3327))
* **translation:** guard against undefined targetLang in all callers ([c04c9b8](https://github.com/VahidAlizadeh/NexQ/commit/c04c9b88ecae1032bf2e32b4fd9bde0a1e73e896))
* **translation:** instant banner + dropdown update on model activation ([c98ac42](https://github.com/VahidAlizadeh/NexQ/commit/c98ac42b0639754b9dcfd158ced5aaa7eba64217))
* **translation:** lazy ONNX loading to prevent mutex poisoning on activation ([850359f](https://github.com/VahidAlizadeh/NexQ/commit/850359fa811296d4b144d9ea843294171056ace0))
* **translation:** load Microsoft region on startup to fix unauthorized error ([86176a3](https://github.com/VahidAlizadeh/NexQ/commit/86176a377ddbd9e97777b155f621358a7d29fd08))
* **translation:** load ONNX models in blocking thread, not async context ([df8538a](https://github.com/VahidAlizadeh/NexQ/commit/df8538a6e9b03854742c4efebf2b51e5781d75c9))
* **translation:** make target_lang required String, not Option ([6518549](https://github.com/VahidAlizadeh/NexQ/commit/651854951742c193c12077252c06972aa7f97669))
* **translation:** patch tokenizer.json null normalizer before loading ([e755003](https://github.com/VahidAlizadeh/NexQ/commit/e75500371e3d0a963e0defef0f3e67430360c1de))
* **translation:** provide use_cache_branch and empty past_key_values to merged decoder ([adfad9d](https://github.com/VahidAlizadeh/NexQ/commit/adfad9d50cca2ed6e42f744c8c20f17c0468f334))
* **translation:** refresh language dropdown immediately on model activate/delete ([c76f14a](https://github.com/VahidAlizadeh/NexQ/commit/c76f14ad4306de578ca2e5ffcce0e485d365ffc8))
* **translation:** remove auto-correct effect that fought with model activation ([0c757f2](https://github.com/VahidAlizadeh/NexQ/commit/0c757f2760080d77db63018f07917e57398af76d))
* **translation:** remove duplicate auto-translate and display mode from settings ([bcc4fd5](https://github.com/VahidAlizadeh/NexQ/commit/bcc4fd515137ab1a21548ac65e302495e43c05ba))
* **translation:** remove duplicate Make Active, add Clear Key button ([b825717](https://github.com/VahidAlizadeh/NexQ/commit/b82571720603737e3d75cb2c06311f58af3175f5))
* **translation:** remove Farsi models — no Xenova ONNX export available ([b84b884](https://github.com/VahidAlizadeh/NexQ/commit/b84b884c8aa3f67c2f8e92b59bee4ca3f42fdb21))
* **translation:** remove Farsi OPUS-MT models — unusable quality ([c1df57a](https://github.com/VahidAlizadeh/NexQ/commit/c1df57abbb61c540ff2ed8148ee23197289cc829)), closes [hi#quality](https://github.com/hi/issues/quality)
* **translation:** require target_lang parameter, remove "es" fallback ([a390895](https://github.com/VahidAlizadeh/NexQ/commit/a39089559b05d3ef5deb13f9a17065b660dc0801))
* **translation:** show actual ONNX load error instead of generic panic message ([59fb801](https://github.com/VahidAlizadeh/NexQ/commit/59fb801d91d876218bd3af569d871f2508b5d06e))
* **translation:** show OPUS-MT download errors as toasts ([dde6cab](https://github.com/VahidAlizadeh/NexQ/commit/dde6cabc67bf7db403e95ff6e201a50f3a62901e))
* **translation:** skip already-translated segments in Translate All ([0f12b2f](https://github.com/VahidAlizadeh/NexQ/commit/0f12b2f1233ff92929648a99152b5f710f1be683))
* **translation:** strict activation flow — test required before activate ([88f0a10](https://github.com/VahidAlizadeh/NexQ/commit/88f0a1095bef9219e97517e8d6d217880f259f91))
* **translation:** sync backend provider on startup, don't switch on failed test ([9975294](https://github.com/VahidAlizadeh/NexQ/commit/9975294f54e5f5ec406241d8625093e5c1a3b1ce))
* **translation:** sync target language on OPUS-MT model activation ([9dc2e72](https://github.com/VahidAlizadeh/NexQ/commit/9dc2e72ca641bf1de69ac924a077844b7ff017de))
* **translation:** sync target language to backend on every settings change ([97fe428](https://github.com/VahidAlizadeh/NexQ/commit/97fe428fa8a1bdc847886096f566609e215cb0c7))
* **translation:** sync targetLang to active OPUS-MT model on page load ([36b5ff5](https://github.com/VahidAlizadeh/NexQ/commit/36b5ff5650c6eaf08d8c41368dfc72d54780a855))
* **translation:** target language dropdown shows only active model's target ([9d5eda0](https://github.com/VahidAlizadeh/NexQ/commit/9d5eda0c36f1ec94548df4c6c0127a0fde904a59))
* **translation:** use camelCase arg names for Tauri 2 IPC commands ([8e996e2](https://github.com/VahidAlizadeh/NexQ/commit/8e996e2c1c99c6b2d9d7316e4b477c1cbcb6c761))
* **translation:** use full 38-language list, merge provider languages ([b50d7cc](https://github.com/VahidAlizadeh/NexQ/commit/b50d7cc94ee8c9bcc4c862311e38fb848ec04eca))
* **translation:** validate API key on test, show actual error messages ([634c627](https://github.com/VahidAlizadeh/NexQ/commit/634c627dc633a2c82605f49b3eab98c80869e375))
* **translation:** widen settings layout, remove label truncation ([3c7adeb](https://github.com/VahidAlizadeh/NexQ/commit/3c7adeb8e70ed4e54b8851a4aaa70ba355385302))
* **tray:** disable menu on left click, fix click/double-click behavior ([89c50a8](https://github.com/VahidAlizadeh/NexQ/commit/89c50a8a9d6287d8a9396d6c579f4513729fbaf7))
* **tray:** fix settings back button and overlay showing as black screen ([ae16a1f](https://github.com/VahidAlizadeh/NexQ/commit/ae16a1f4021963da1a44391aac7e5c02bad7ceb4))
* **tray:** fix settings back button by guarding previousView overwrite ([43449be](https://github.com/VahidAlizadeh/NexQ/commit/43449bebdca22e0f4bb5dca0c2545f7eabe375da))
* **tray:** fix stealth mode TS errors — await async getByLabel, correct import path ([b136699](https://github.com/VahidAlizadeh/NexQ/commit/b136699459747b58210eb295111ce51c337ca949))
* **tray:** flatten menus (no Submenu) and make setup non-fatal ([9a3655d](https://github.com/VahidAlizadeh/NexQ/commit/9a3655d58531fffb92815bf03b098627c6c163b0))
* **tray:** make tray operations resilient to WebView2 init race ([bb1f8cf](https://github.com/VahidAlizadeh/NexQ/commit/bb1f8cf77b4e67fc19e56a872674c4dcac6f108e))
* **tray:** remove duplicate meeting toasts — existing views already show them ([6660b52](https://github.com/VahidAlizadeh/NexQ/commit/6660b52ffb62348e3047e9d91df597047baba13d))
* **tray:** use double-click for toggle, ignore single-click ([977bb9f](https://github.com/VahidAlizadeh/NexQ/commit/977bb9f27823334b923b128760279ec0aab2638f))
* **tray:** use in-app toast instead of Windows notification ([7703203](https://github.com/VahidAlizadeh/NexQ/commit/77032036c552129fe79deaf973585b7cd6d932bc))
* **ui:** add bottom padding to transcript scroll to prevent last segment clipping ([934641f](https://github.com/VahidAlizadeh/NexQ/commit/934641fcb9825d09d7c7d5bc6df9f782850280cf))
* **ui:** add min-h-0 to AIResponsePanel scroll container and root ([6b05337](https://github.com/VahidAlizadeh/NexQ/commit/6b05337924e6c76eeb614129d1fdff35f7df747d))
* **ui:** add overflow-hidden + min-h-0 to right column for response scrolling ([7ac90e1](https://github.com/VahidAlizadeh/NexQ/commit/7ac90e128095c2a784396e37d280fa8bfc8ca0d1))
* **ui:** add toast deduplication to prevent duplicate notifications ([75790fd](https://github.com/VahidAlizadeh/NexQ/commit/75790fdfa0b678dca1789239c9e25d5ee5d44b33))
* **ui:** bulletproof overlay layout with relative/absolute pattern for AI response scrolling ([871d6f2](https://github.com/VahidAlizadeh/NexQ/commit/871d6f23767d3752ab430c28980a344c007f887b))
* **ui:** eliminate double scrollbar in post-meeting transcript view ([06e0439](https://github.com/VahidAlizadeh/NexQ/commit/06e0439447cd575a8813a87bf8b9ecd21ec36eaf))
* **ui:** fix response area scrolling by delegating overflow to inner scrollRef ([28fb628](https://github.com/VahidAlizadeh/NexQ/commit/28fb62811167d066e254931dcc33242c80a6a494))
* **ui:** fix transcript scroll layout — add min-h-0 and flex to tabpanel ([b87510d](https://github.com/VahidAlizadeh/NexQ/commit/b87510d835c024cb578c8e1ec68c90c16baf061d))
* **ui:** improve search box typography and layout in dashboard sidebar ([74856d0](https://github.com/VahidAlizadeh/NexQ/commit/74856d02e0512b7eff4b521c7e5693ab5a7ee7ac))
* **ui:** reactive speaker labels, pending indicator, inline rename in TranscriptLine ([1510470](https://github.com/VahidAlizadeh/NexQ/commit/151047017f63cede4f40ac4dfeed906add8858e5))
* **ui:** redesign bookmark note as proportional quote block ([bac4368](https://github.com/VahidAlizadeh/NexQ/commit/bac4368c52254dbec7ec4a2a5aeb9c1d14f3500b))
* **ui:** redesign color picker — no overlap, portal render, refined spacing ([a058efb](https://github.com/VahidAlizadeh/NexQ/commit/a058efbf75720bd3c1e7d2bfe4b2442896635f19))
* **ui:** restructure tab bar overflow and change export dropdown to open downward ([0639dcd](https://github.com/VahidAlizadeh/NexQ/commit/0639dcdf554c118dc0aa0c1ea84f53680fc6b309))
* universal transcript — frontend store is single source of truth for all STT engines ([d616bae](https://github.com/VahidAlizadeh/NexQ/commit/d616bae5c46151d5678399e9215c746b2f727517))
* Web Speech stability + Them monitoring bar for input devices ([6b3919a](https://github.com/VahidAlizadeh/NexQ/commit/6b3919a8377a3ec04ed8d0cee83a6f09bf98449e))


### Features

* **actions:** add ActionItemsExtraction mode with prompt template ([432067a](https://github.com/VahidAlizadeh/NexQ/commit/432067a5e22379153659d2aa8b3bedc6f77cb0a1))
* **actions:** add individual update/delete IPC commands for action items ([f2fdf40](https://github.com/VahidAlizadeh/NexQ/commit/f2fdf403b2f4d677c5067969e4f30c15aaef446a))
* **actions:** add useActionItemsExtraction hook mirroring summary generation pattern ([fa58d4a](https://github.com/VahidAlizadeh/NexQ/commit/fa58d4a0f67a0317a46a5c3e5bf98c59fa7d49d5))
* **actions:** inline edit, drag reorder, delete, and export ([c618206](https://github.com/VahidAlizadeh/NexQ/commit/c6182065df00a5a36e75c6c5c9f7d7be12a13154))
* **actions:** rewrite ActionItemsTab with on-demand LLM extraction ([c18674c](https://github.com/VahidAlizadeh/NexQ/commit/c18674c7e67cd748f2d7bff8128af6af12629cce))
* add AI scenario settings with prompt editing ([ef424c9](https://github.com/VahidAlizadeh/NexQ/commit/ef424c92c5752e2cce0b0afab2ca57271e2d5633))
* add AudioSource::Room and mode-aware capture for in-person meetings ([c5eeabb](https://github.com/VahidAlizadeh/NexQ/commit/c5eeabbc5939f316d62a1746a375f3ecd5cef8f0))
* add Ctrl+B bookmark hotkey ([3527936](https://github.com/VahidAlizadeh/NexQ/commit/3527936f9393b85ca10ab3113a525bf3ab8b16aa))
* add DB migration for meeting mode, speakers, bookmarks, actions, topic sections ([fca5c0c](https://github.com/VahidAlizadeh/NexQ/commit/fca5c0c19ccb09ee7cf2691b68f785a3cfd74632))
* add IPC commands for speakers, bookmarks, action items, topic sections ([71b7385](https://github.com/VahidAlizadeh/NexQ/commit/71b73854809d7bfbbe25a960714b4cf553d381d9))
* add live topic and action item detection hooks ([fc00ea3](https://github.com/VahidAlizadeh/NexQ/commit/fc00ea37552c06e1a74f3cd2a19a3ce40c728059))
* add MeetingSetupModal for audio mode and scenario selection ([da40e29](https://github.com/VahidAlizadeh/NexQ/commit/da40e290f0efe0aba5bc2828043472f80b344a85))
* add mode badge, scenario chip, and new toolbar buttons to overlay header ([5eaf482](https://github.com/VahidAlizadeh/NexQ/commit/5eaf4829749d5f1e42e5b1bd70fd4e31f2f46cc3))
* add mode badges, filter tabs, speaker count to meeting history ([d8589b5](https://github.com/VahidAlizadeh/NexQ/commit/d8589b520ef05a1102471fdb175cb3b3d514b5f2))
* add multi-format export with scenario-specific formats ([bb29516](https://github.com/VahidAlizadeh/NexQ/commit/bb29516c0540417fd3d5b4a74896749c1f204ce0))
* add noise presets and confidence threshold settings ([d9afde5](https://github.com/VahidAlizadeh/NexQ/commit/d9afde5fe64c5cceb625c1fde7ab9b88fbbe87c2))
* add room audio level support ([081a2cb](https://github.com/VahidAlizadeh/NexQ/commit/081a2cbf0ca3da164f37938f264a179fae3c9150))
* add scenarioStore for AI scenario templates and prompt management ([262c3f5](https://github.com/VahidAlizadeh/NexQ/commit/262c3f5e91992f1c8bda2d796b97847b41fe8e1e))
* add speaker naming banner, bookmark marker, topic dividers ([83a5c41](https://github.com/VahidAlizadeh/NexQ/commit/83a5c417f9858168ff4d045c968a4853447b22e5))
* add speaker stats panel and action items panel ([dd986c3](https://github.com/VahidAlizadeh/NexQ/commit/dd986c3376e8651036c0af78726665229c42fc36))
* add Speakers, Action Items, Bookmarks tabs to meeting detail ([b47cc8d](https://github.com/VahidAlizadeh/NexQ/commit/b47cc8d5e6b404b972b3332a7ce4997c6ea67f42))
* add speakerStore for identity, renaming, stats, and color management ([1bc7ad5](https://github.com/VahidAlizadeh/NexQ/commit/1bc7ad5286f69a350995b38e01e24301d25aa1d3))
* add stores for bookmarks, action items, and topic sections ([c7a762d](https://github.com/VahidAlizadeh/NexQ/commit/c7a762dbe8fe4257dcc5d839287ccb33f7a995b5))
* add STT diarization flag, speaker_detected events, and detection hook ([87c2963](https://github.com/VahidAlizadeh/NexQ/commit/87c296367373fcd789844380b25fceb1c4168cc4))
* **audio:** add ensure_ipolicy_override command for Web Speech restart ([8631df2](https://github.com/VahidAlizadeh/NexQ/commit/8631df2ab859275e32723ee5bcc390d137c1801d))
* **audio:** add exclusive provider constants for Web Speech mutual exclusion ([f84b096](https://github.com/VahidAlizadeh/NexQ/commit/f84b096bf655c74fab5ee892987b3df287f8c7b6))
* **audio:** add Web Speech mutual exclusion to ProviderSelect with click-to-steal ([359e6ea](https://github.com/VahidAlizadeh/NexQ/commit/359e6eaedbe772a52911a6b9efc001521d4a1453))
* **audio:** add Web Speech mutual exclusion to STTPickerDropdown with click-to-steal ([b78d304](https://github.com/VahidAlizadeh/NexQ/commit/b78d304782c0911d8f47dd098050fc94747c92e5))
* **audio:** store IPolicy target endpoint during initial override ([d6a5b52](https://github.com/VahidAlizadeh/NexQ/commit/d6a5b5281af36b24528f61c4bfcf1cde76c46e76))
* **bookmarks:** add AI-suggested bookmarks via LLM extraction ([d7d60d9](https://github.com/VahidAlizadeh/NexQ/commit/d7d60d913cf5fbfcc4900c3bf783de2b67843ac3))
* **bookmarks:** add BookmarkPanel for live meeting bookmark list ([47a78a1](https://github.com/VahidAlizadeh/NexQ/commit/47a78a15e4c5452c9b338c72956e9ba6a1022789))
* **bookmarks:** add hover bookmark icon and right-click context menu to TranscriptLine ([20436ae](https://github.com/VahidAlizadeh/NexQ/commit/20436ae229def35b71681e0c45a11345413d024a))
* **bookmarks:** add hover/right-click bookmark interactions to past meeting transcript ([161b725](https://github.com/VahidAlizadeh/NexQ/commit/161b725a5571412ee37a6cd6351d33ac8d43c908))
* **bookmarks:** add individual CRUD IPC commands for past meeting bookmark editing ([c836d84](https://github.com/VahidAlizadeh/NexQ/commit/c836d8455c591738f5c8bc344a79aac236e7e014))
* **bookmarks:** add segment_id field for segment-anchored bookmarks ([ac5187f](https://github.com/VahidAlizadeh/NexQ/commit/ac5187f3e490defd8cb683da31cd2a0938e6deb3))
* **bookmarks:** add shared TranscriptContextMenu for right-click actions ([e99b831](https://github.com/VahidAlizadeh/NexQ/commit/e99b831443ce289d2f180250d391a6a6ca66b840))
* **bookmarks:** add standalone hybrid BookmarkToast with note expansion ([8f46c12](https://github.com/VahidAlizadeh/NexQ/commit/8f46c1279a15f7df741e2d2d56ef1206143330b3))
* **bookmarks:** enhance BookmarksTab with editing, delete, and navigation ([1462c1c](https://github.com/VahidAlizadeh/NexQ/commit/1462c1c3bdee26efc35f7638b0cd6f4bcb197072))
* **bookmarks:** update store with segment anchoring, toggle, and lookup ([0fa0946](https://github.com/VahidAlizadeh/NexQ/commit/0fa0946e0915e50a932dfcca3d7474e5765e281c))
* **bookmarks:** wire bookmark panel toggle, toast, and panel into overlay ([a874c85](https://github.com/VahidAlizadeh/NexQ/commit/a874c8583bf3c33800cbf15bf2942aafc5f8b5bc))
* **calllog:** add RAG chunks section with scores, token budget bar, query preview ([d66fbf0](https://github.com/VahidAlizadeh/NexQ/commit/d66fbf041c23ddfcb70c1354cd72e55d145eb8a9))
* **calllog:** add temperature badge to AI log entry row ([3a96d37](https://github.com/VahidAlizadeh/NexQ/commit/3a96d37b0f1812ed9bcf8f341d56cbe3ce17bce3))
* **calllog:** capture temperature, RAG metadata, transcript info from StreamStartEvent ([1b0a388](https://github.com/VahidAlizadeh/NexQ/commit/1b0a3883bae56c31841d4ae1dc59e7b61b845d35))
* complete MeetingDetails redesign — data-dense layout, split view, interactive timeline ([41aa975](https://github.com/VahidAlizadeh/NexQ/commit/41aa975e15a916000a257d461f4ba2d8c990ad72))
* comprehensive frontend quality pass — 13 impeccable passes (v1.15.9→v1.17.1) ([e71779b](https://github.com/VahidAlizadeh/NexQ/commit/e71779b76ca27f4df658b20e194b5a9b6c9a93b4))
* **config:** add showPostMeetingTranslation setting ([0424bed](https://github.com/VahidAlizadeh/NexQ/commit/0424bedb70e844f58d0bc9716bc4613610334f6f))
* **config:** change default transcript window to 5min, add serde(default) for backward compat ([634e2f3](https://github.com/VahidAlizadeh/NexQ/commit/634e2f3dcf4cab8f289ef7643a291b61220812a1))
* **db:** add list functions for meeting speakers, bookmarks, action items, topic sections ([6a92a94](https://github.com/VahidAlizadeh/NexQ/commit/6a92a94da97ec7bbcad2b3e71a351ccf3851ec01))
* **db:** extend Meeting struct and get_meeting to load all feature tables with speaker ID mapping ([fee9af0](https://github.com/VahidAlizadeh/NexQ/commit/fee9af0017f8a5caeec8e86cbb9f0ee74872686e))
* dynamic speaker colors and confidence underline in transcript ([ba17596](https://github.com/VahidAlizadeh/NexQ/commit/ba17596e51821e1d8ad9247565399fbdc8fdf9f5))
* extend configStore with meeting setup, diarization, noise, confidence settings ([de08d0e](https://github.com/VahidAlizadeh/NexQ/commit/de08d0e81fcc173128aa542d2a52ed23114d2fb8))
* finalize packaging — icon, GitHub repo URLs, About page cleanup, .gitignore ([cc237fd](https://github.com/VahidAlizadeh/NexQ/commit/cc237fd59c7b3a814ce3ebad9c55a0a5bb808167))
* fix AskQuestion pipeline, fix context assembly leak, call log shows actual prompts + redesigned panel ([625d386](https://github.com/VahidAlizadeh/NexQ/commit/625d38623bec0d952b661b7503a192df9a5d3d3c))
* init scenario store on startup and process speakers in transcript hook ([8167dc3](https://github.com/VahidAlizadeh/NexQ/commit/8167dc3de90eda59b582fe147ec34964a5c7e6e9))
* **installer:** configure currentUser install mode and updater signing gitignore ([bd576b0](https://github.com/VahidAlizadeh/NexQ/commit/bd576b0d8e7df5f8bffed55f0e6f80e940238445))
* **intelligence:** fix detected question selection, dual-source RAG query, settings consolidation ([2dad880](https://github.com/VahidAlizadeh/NexQ/commit/2dad8801586fdb298311276c4726e1ec0b4baa23))
* **intelligence:** populate StreamStartEvent with temperature, RAG metadata, transcript info ([d692f46](https://github.com/VahidAlizadeh/NexQ/commit/d692f469b045b83ac35cfc45b831500afe0f1dd3))
* **ipc:** add IpolicyStatus type and ensureIpolicyOverride wrapper ([b519e61](https://github.com/VahidAlizadeh/NexQ/commit/b519e6130f211f073891049b2097c3d90e129de5))
* IPolicyConfig device routing, SenseVoice/distil-whisper models, Parakeet TDT engine ([98a6303](https://github.com/VahidAlizadeh/NexQ/commit/98a6303448fa57ead08b8f15293b0ab125a42bb8))
* **lib:** register ensure_ipolicy_override command ([0ebc828](https://github.com/VahidAlizadeh/NexQ/commit/0ebc828470ae80af4793cd1f40cdfc160e15ad16))
* make status bar mode-aware for in-person meetings ([b07dc9f](https://github.com/VahidAlizadeh/NexQ/commit/b07dc9fbcb5dca68fdbb147ffe22d001c94b0ab3))
* **meeting-details:** redesign summary view, AI actions in tab bar ([9c81b80](https://github.com/VahidAlizadeh/NexQ/commit/9c81b80af367cebe06ca965953c4ede5922d93fb))
* MeetingDetails redesign — inline rename, AI summary generation, transcript search, stats footer, autosave ([6c9bd3d](https://github.com/VahidAlizadeh/NexQ/commit/6c9bd3d37be512f57245165d4f128ac3d0a2d1f8))
* **meeting:** wire translation loading, events, and toolbar into post-meeting view ([ce90d5c](https://github.com/VahidAlizadeh/NexQ/commit/ce90d5ccd46379eedc6788a61e20c37e3a0f1e7d))
* **openrouter:** add favorites + recently used to configStore ([ecc3c49](https://github.com/VahidAlizadeh/NexQ/commit/ecc3c49cbd7c6edabef45e4e20d246fcdbdf28d4))
* **openrouter:** add list_openrouter_models IPC command with cache ([37ec7f2](https://github.com/VahidAlizadeh/NexQ/commit/37ec7f2dd1279fc32b718ebd0ff1a16027d853ec))
* **openrouter:** add listOpenRouterModels IPC wrapper ([1b87abb](https://github.com/VahidAlizadeh/NexQ/commit/1b87abb408d93067f015d29894c971aa36a82f65))
* **openrouter:** add OpenRouterModel TypeScript interface ([d91d429](https://github.com/VahidAlizadeh/NexQ/commit/d91d4292e6bfdedb422a9dcf339f63c7114b080d))
* **openrouter:** add Rust model struct, parsing, and cache ([29fbb27](https://github.com/VahidAlizadeh/NexQ/commit/29fbb279499d9085ca7ca5a881c8e4111a1f6924))
* **openrouter:** create FavoritesSection component ([f790015](https://github.com/VahidAlizadeh/NexQ/commit/f790015ce2d8ff2724563d5d4c0497654b514009))
* **openrouter:** create FilterBar with search, sort, capability chips ([2b24a75](https://github.com/VahidAlizadeh/NexQ/commit/2b24a75a383ab2cacb38ce06a521f26d6f5207e5))
* **openrouter:** create ModelCard component with pricing + badges ([ba76b62](https://github.com/VahidAlizadeh/NexQ/commit/ba76b62381b8f4f1444fd0c71265848c00a3dab8))
* **openrouter:** create OpenRouterModelCatalog main container ([e008fc2](https://github.com/VahidAlizadeh/NexQ/commit/e008fc29b47b568c792332c675b124215669b283))
* **openrouter:** create RecentlyUsedSection component ([b58a855](https://github.com/VahidAlizadeh/NexQ/commit/b58a8552fee2ff9a8258fa154c689e020b115681))
* **openrouter:** integrate model catalog into LLMSettings ([e90f216](https://github.com/VahidAlizadeh/NexQ/commit/e90f216f466ce04a9a1518980e146b9b5889ea4a))
* **openrouter:** recently used wraps, individual remove, clear all ([bfd6f32](https://github.com/VahidAlizadeh/NexQ/commit/bfd6f323471c3a6868def0c15693e668b9f03d0f))
* overdrive dashboard — orchestrated page-load, spring interactions, ambient life (v1.19.0) ([18dfab9](https://github.com/VahidAlizadeh/NexQ/commit/18dfab91984a606565198b7fdfdc86ef8d75174a))
* **overlay:** fix translation visibility, add color/size controls for transcript and AI panels ([df47b21](https://github.com/VahidAlizadeh/NexQ/commit/df47b21a6110237959c98e62ba5cd56399fe27d8))
* **overlay:** improve transcript typography, solid translation tooltip, add typeset controls ([17d00cd](https://github.com/VahidAlizadeh/NexQ/commit/17d00cd99a03627b4ebf19c338c317c36131e938)), closes [#1a1a2e](https://github.com/VahidAlizadeh/NexQ/issues/1a1a2e)
* **rag:** add score normalization and threshold filtering in all search modes ([3fbeb00](https://github.com/VahidAlizadeh/NexQ/commit/3fbeb008cfebbb27d19552c2dbc8de3bd10d64ff))
* **recording:** add audio-transcript sync hook ([64ee83f](https://github.com/VahidAlizadeh/NexQ/commit/64ee83f507595cdda1ac65fbec8e8d2f744931b9))
* **recording:** add AudioPlayer bottom bar with waveform, speed, download ([85715e9](https://github.com/VahidAlizadeh/NexQ/commit/85715e9a0d30bf6b2e7369fafffc8039a68a6d30))
* **recording:** add AudioPlayerStore (Zustand) for playback state ([48c0aea](https://github.com/VahidAlizadeh/NexQ/commit/48c0aea10ed4c23f714c73ee6cc0954cbe47eee1))
* **recording:** add IPC commands + frontend wrappers for recording playback ([a6609f6](https://github.com/VahidAlizadeh/NexQ/commit/a6609f6791c73561d48a62b4590e6906de55d3f2))
* **recording:** add keyboard shortcuts for audio playback ([da59864](https://github.com/VahidAlizadeh/NexQ/commit/da598648728abe193f2d8c237258d09b12406e27))
* **recording:** add offset capture + post-meeting processing pipeline ([e4dbab7](https://github.com/VahidAlizadeh/NexQ/commit/e4dbab72f9a84d7c5663409ddc06a21212982974))
* **recording:** add Opus encoding module (WAV to OGG/Opus) ([c3b4f94](https://github.com/VahidAlizadeh/NexQ/commit/c3b4f94e8898d74975ec36339a720c0aaa2d48aa))
* **recording:** add recording toggle to MeetingSetupModal ([1ef4fef](https://github.com/VahidAlizadeh/NexQ/commit/1ef4fef490c59a7c874ff61a7fb9e74b832b3b44))
* **recording:** add RecordingInfo types + v5 DB migration for recording columns ([9f8ed68](https://github.com/VahidAlizadeh/NexQ/commit/9f8ed68f47ea578ed9fce8accde39cf5ec3f019f))
* **recording:** add waveform peak extraction module ([ba539fa](https://github.com/VahidAlizadeh/NexQ/commit/ba539fa4b6fdfb2a1fdbc588a76969d4127e6d30))
* **recording:** add WaveformCanvas component with markers and scrubbing ([ccbf322](https://github.com/VahidAlizadeh/NexQ/commit/ccbf322ce6d23880a63b1b88594fd4a2c0322de6))
* **recording:** boost recording volume 3x + add volume slider (0-300%) ([6f38954](https://github.com/VahidAlizadeh/NexQ/commit/6f389540800930e9d742fa64493094711386a9f7))
* **recording:** integrate player + bidirectional transcript sync ([f7758d9](https://github.com/VahidAlizadeh/NexQ/commit/f7758d948c80c82acb736a8cffac14f46fd4eb2e))
* **recording:** remove settings toggle, fix REC badge to use recordingEnabled ([19c2e44](https://github.com/VahidAlizadeh/NexQ/commit/19c2e44560947f10f204219aad1931304d879c8d))
* **recording:** volume slider 0-200% with Web Audio GainNode amplification ([7defa02](https://github.com/VahidAlizadeh/NexQ/commit/7defa02c6a8e0e7bbd3c08b68827866f9556eaf1))
* **recording:** wire seekToTimestamp into bookmarks, speakers, action items ([8df1bee](https://github.com/VahidAlizadeh/NexQ/commit/8df1bee1169bccb9e45562f59282e08d780462b6))
* relabel Them/Room audio settings with diarization toggle ([0e4c938](https://github.com/VahidAlizadeh/NexQ/commit/0e4c938dc8949dbaac312215f04d5bb5ba68fd50))
* **release:** add version sync and release scripts with conventional changelog ([0a07436](https://github.com/VahidAlizadeh/NexQ/commit/0a0743697ff80c8c6cda3c40849e2c90abe8ad01))
* scenario-aware intelligence pipeline with IPC bridge ([8cd0eed](https://github.com/VahidAlizadeh/NexQ/commit/8cd0eeda281ae49677e46191c9728e1c77468276))
* **scenarios:** add built-in AI scenario templates (Task 3) ([64f163b](https://github.com/VahidAlizadeh/NexQ/commit/64f163b68a004c5b040c785cfe263f495ec04f0b))
* **settings:** add post-meeting translation visibility toggle ([8d82183](https://github.com/VahidAlizadeh/NexQ/commit/8d821838fc952c8128915984a05477931a4bb686))
* **settings:** consolidate RAG top-K to Context Strategy, change default transcript window to 5min ([7c230d1](https://github.com/VahidAlizadeh/NexQ/commit/7c230d1b830e8561aa120ea6afb7967db4da8dac))
* **settings:** redesign About page with dynamic version, update check, and links ([0842642](https://github.com/VahidAlizadeh/NexQ/commit/084264295e998f11c62a58c9a9b5431767cbe956))
* Sherpa-ONNX uses in-process ORT engine, no sidecar binary needed ([f93dea1](https://github.com/VahidAlizadeh/NexQ/commit/f93dea1cf9635552df2267e5a218a47cce07cdde))
* **shortcuts:** add single-key keyboard shortcuts for live meeting actions ([d071dd7](https://github.com/VahidAlizadeh/NexQ/commit/d071dd7bfb79a875401175a39866f56d6a8c79af))
* **speakers:** add temporal timeline visualization showing when each speaker talked ([5e8736b](https://github.com/VahidAlizadeh/NexQ/commit/5e8736b69862358a5c48288022c69b0f29f0206e))
* **state:** add ipolicy_target_endpoint field to AppState ([5d68319](https://github.com/VahidAlizadeh/NexQ/commit/5d6831939749f77bedfd9213b13e67c227ab0b50))
* **store:** add mergeSpeaker action to speaker store ([059e456](https://github.com/VahidAlizadeh/NexQ/commit/059e456d290305cbebad4030cc376b354757f02f))
* **store:** add reassignSpeaker action to transcript store ([eb28019](https://github.com/VahidAlizadeh/NexQ/commit/eb28019c7014eb6e0b54f0e14d1092a4fe7b7037))
* **transcript:** add __pending speaker indicator for in-person interims ([576ec45](https://github.com/VahidAlizadeh/NexQ/commit/576ec45e099f15cbf4fb83cc4a13594928558c55))
* **translation:** add auto-translate trigger and meeting translation preload ([fb4ee52](https://github.com/VahidAlizadeh/NexQ/commit/fb4ee529d7ef9df60bedaaeecda4899b9d28c6ac))
* **translation:** add batch translate and export to call log ([c7369db](https://github.com/VahidAlizadeh/NexQ/commit/c7369dbabb2b24bc5216b08a54b03002802077af))
* **translation:** add Farsi/Persian OPUS-MT models (en↔fa) ([66a6116](https://github.com/VahidAlizadeh/NexQ/commit/66a6116e08f51396d38b5704e94c7bd957f88cd8))
* **translation:** add get_all_meeting_translations IPC for post-meeting view ([9fd4827](https://github.com/VahidAlizadeh/NexQ/commit/9fd482703d35c08a46b5009825e5eaea02e45915))
* **translation:** add inline-below and hover translation display to TranscriptLine ([d9d4078](https://github.com/VahidAlizadeh/NexQ/commit/d9d4078b3b2cde341bfd204abcf07310c5173800))
* **translation:** add IPC commands + register in AppState and lib.rs ([90d8e08](https://github.com/VahidAlizadeh/NexQ/commit/90d8e08f0f33291b37f3e732cf45de99d065386d))
* **translation:** add OPUS-MT provider with model discovery (inference TBD) ([66013a0](https://github.com/VahidAlizadeh/NexQ/commit/66013a00e417d8fd847318b02b4aaacac68ecab6))
* **translation:** add select-to-translate mini toolbar and popup ([6fb1849](https://github.com/VahidAlizadeh/NexQ/commit/6fb18494c44905147b0f35cc20236effedca879a))
* **translation:** add transcript_translations DB migration and CRUD ([59788b0](https://github.com/VahidAlizadeh/NexQ/commit/59788b0b0c4384aec65dc1f708ac62dc2ba7656b))
* **translation:** add translate toggle and view switch to overlay toolbar ([607c299](https://github.com/VahidAlizadeh/NexQ/commit/607c2993eb7878bff02b14359a65ff233071dc9d))
* **translation:** add Translation tab to settings navigation ([c6bdb1f](https://github.com/VahidAlizadeh/NexQ/commit/c6bdb1f467c44e56c97ad8bc37767e595ea3ca35))
* **translation:** add TranslationProvider trait, router, and provider stubs ([454beb1](https://github.com/VahidAlizadeh/NexQ/commit/454beb1297079c3e0b798725aa9f32f66f6a4304))
* **translation:** add TranslationSettings page matching STT/LLM pattern ([0d798eb](https://github.com/VahidAlizadeh/NexQ/commit/0d798ebdf62c4f1d20969edc3448cc8fcb5364d7))
* **translation:** add translationStore with persistence and cross-window sync ([acb8c24](https://github.com/VahidAlizadeh/NexQ/commit/acb8c24df2d95d9dd23c0dfe1e30673533b5ad3b))
* **translation:** add TypeScript types, IPC wrappers, and event listeners ([8adffa7](https://github.com/VahidAlizadeh/NexQ/commit/8adffa725264c3b5cea4ac3f6bf910e851809b9a))
* **translation:** add useTranslation hook for event subscriptions ([625387e](https://github.com/VahidAlizadeh/NexQ/commit/625387e6b2205b379e8cc327061b3e59e8a15b7b))
* **translation:** Farsi export script + activate-to-see-languages banner ([341c816](https://github.com/VahidAlizadeh/NexQ/commit/341c8164cd22ac88d13a5e287da7b702b390d292))
* **translation:** host Farsi ONNX models on GitHub, remove export workflow ([8241843](https://github.com/VahidAlizadeh/NexQ/commit/8241843b535cb866723e66e59bf8916240f55e20))
* **translation:** implement DeepL provider ([379e2e8](https://github.com/VahidAlizadeh/NexQ/commit/379e2e8082c7fcf08cc6fa27cd92189207fa37f9))
* **translation:** implement Google Cloud Translation provider ([66a7aa6](https://github.com/VahidAlizadeh/NexQ/commit/66a7aa6a9f673327960ec3d24a39ddd31a287a04))
* **translation:** implement LLM translation provider marker ([0a1920b](https://github.com/VahidAlizadeh/NexQ/commit/0a1920b216a280fe19ee57a730f5abe5cbd6feef))
* **translation:** implement Microsoft Translator provider ([3951bf5](https://github.com/VahidAlizadeh/NexQ/commit/3951bf5614025d72cea8ac80d63e32768c9da071))
* **translation:** implement OPUS-MT local model download, selection, and ONNX inference ([4b04780](https://github.com/VahidAlizadeh/NexQ/commit/4b047804ccbac406c9861fe0a30587d3a8b27750))
* **translation:** toast notification with stats when Translate All completes ([7002ccf](https://github.com/VahidAlizadeh/NexQ/commit/7002ccf4a24bbc56d0db05a19ffa88001bb9b511))
* **translation:** version bump to 2.12.0 + final wiring ([b2a9aaa](https://github.com/VahidAlizadeh/NexQ/commit/b2a9aaac108bda8512237e43bfc6070098a3dc48))
* **tray:** add frontend IPC wrappers and event listeners for tray system ([3989da1](https://github.com/VahidAlizadeh/NexQ/commit/3989da175353a800a955d0c360cf9eb455b43fee))
* **tray:** add icon compositing with badge overlays for all states ([a16ed78](https://github.com/VahidAlizadeh/NexQ/commit/a16ed78ab84da9cfc0f31277026e87155392b858))
* **tray:** add IPC commands for tray state, tooltip, menu, and meeting time ([bb43678](https://github.com/VahidAlizadeh/NexQ/commit/bb4367827a94a53632aea3c59cd6da44f1353e8a))
* **tray:** add notification toasts for meeting start/stop with rate limiting ([f17650e](https://github.com/VahidAlizadeh/NexQ/commit/f17650ef1b19330ae320d965545d68d03d583ec1))
* **tray:** add state-aware menu builder and click handler ([f890022](https://github.com/VahidAlizadeh/NexQ/commit/f89002280ea5ee88ddd6f9e3f213d067ee4b6602))
* **tray:** add tray settings to config store with persistence ([6ccc721](https://github.com/VahidAlizadeh/NexQ/commit/6ccc7211ac0f161b0f8311b3c0c0188faffb86b4))
* **tray:** add TrayManager core with tooltip formatting and timer management ([ad59c35](https://github.com/VahidAlizadeh/NexQ/commit/ad59c35d1b370f7c6f9e0b11e8dd04c4faf08a54))
* **tray:** add TrayState enum and TypeScript types ([a42009e](https://github.com/VahidAlizadeh/NexQ/commit/a42009e9c7e85e760d8bc1eaf4e7f4373cdd7d1e))
* **tray:** add useTraySync hook, overlayHidden state, wire tray events in App ([65f32a7](https://github.com/VahidAlizadeh/NexQ/commit/65f32a716113f69a68a05f37b9b15ccb402d0c45))
* **tray:** implement stealth mode with overlay hide and capture stealth ([b09b6c7](https://github.com/VahidAlizadeh/NexQ/commit/b09b6c7cf79aecfdebcce7b72abc2bcfd6702787))
* **tray:** wire TrayManager into app setup, replace inline tray code ([d87d676](https://github.com/VahidAlizadeh/NexQ/commit/d87d676d5292c880aa99ea01b791435fc2f63f40))
* **types:** add in-person meeting mode types & enums (Task 1) ([15fdc6a](https://github.com/VahidAlizadeh/NexQ/commit/15fdc6a1352d4ccd9f3924154e37b4af6bd81b8d))
* **types:** add RagChunkInfo, expand StreamStartEvent and LogEntry, remove global ragTopK ([daae44d](https://github.com/VahidAlizadeh/NexQ/commit/daae44d5a768915bde728dca1cbf5626d910053e))
* **types:** expand StreamStartPayload with temperature, RAG metadata, transcript info ([bb4f6a5](https://github.com/VahidAlizadeh/NexQ/commit/bb4f6a5d85cb47840fb789c171424ee8947b6f8f))
* **ui:** add speaker color palette for in-person mode (Task 2) ([f7f5aa2](https://github.com/VahidAlizadeh/NexQ/commit/f7f5aa26eb735b8744beaf58b0f8fa3995e3fa2d))
* **ui:** add translation rendering with language badges to post-meeting transcript ([0fd3b53](https://github.com/VahidAlizadeh/NexQ/commit/0fd3b538832258210128f536605635871ec8390b))
* **ui:** add typeset controls + quote-style bookmarks to post-meeting view ([98678d7](https://github.com/VahidAlizadeh/NexQ/commit/98678d726ea9ce5545f9cb1a227b839d74833ad8))
* **ui:** create PostMeetingTranslationToolbar component ([cb0cb09](https://github.com/VahidAlizadeh/NexQ/commit/cb0cb09ec1cc457097e90700cdbf664e799ecb5a))
* **ui:** redesign speaker naming banner with merge support ([ea52fd6](https://github.com/VahidAlizadeh/NexQ/commit/ea52fd6d4450aa8ae4c18d9f761b10e96e503825))
* **ui:** replace hidden search overlay with always-visible search bar in past meeting transcript ([cbd8957](https://github.com/VahidAlizadeh/NexQ/commit/cbd8957c360fd6adb4a1a5bbf51df45fffbc2038))
* update meeting flow for audio mode, scenario, and new feature stores ([cab4c6d](https://github.com/VahidAlizadeh/NexQ/commit/cab4c6d00e2520874a154304600194b36683671d))
* **updater:** add Rust backend commands for check, download, install, restart ([82b31ab](https://github.com/VahidAlizadeh/NexQ/commit/82b31ab3491ad22af1addb2f1852f52de6041b79))
* **updater:** add signing public key ([3cf844e](https://github.com/VahidAlizadeh/NexQ/commit/3cf844e7e95bfc28dc264bcb95275170e7fe47b6))
* **updater:** add signing public key ([e6f3eb4](https://github.com/VahidAlizadeh/NexQ/commit/e6f3eb49a2ec8052455ae098d989d7761c06d700))
* **updater:** add signing public key ([3c7cb26](https://github.com/VahidAlizadeh/NexQ/commit/3c7cb2664dcbbd692ebb65eb16234735334b814e))
* **updater:** add TypeScript types, IPC wrappers, and event listeners ([0b03e1b](https://github.com/VahidAlizadeh/NexQ/commit/0b03e1b68a536c1beff3623b123a8ed3598e549a))
* **updater:** add UpdateDialog modal and UpdateToast components ([dc96f9f](https://github.com/VahidAlizadeh/NexQ/commit/dc96f9f46d794d65b4291e59259cc15c0a91889a))
* **updater:** add useUpdater hook with startup check, periodic check, skip version ([44bbced](https://github.com/VahidAlizadeh/NexQ/commit/44bbced0a69aec251b25d5ae5c70492adc566edf))
* **updater:** add Zustand store for update check and download state ([2ea917c](https://github.com/VahidAlizadeh/NexQ/commit/2ea917c88ebb8a9465ab6abe4c1936491315d41a))
* **updater:** wire UpdateDialog and UpdateToast into launcher window ([be5c85d](https://github.com/VahidAlizadeh/NexQ/commit/be5c85d221ad4d4c25cea6039da55013fc071592))
* visual quality pass — toast redesign, settings animations, gradient audio bars, button feedback (v1.18.0) ([c4306f1](https://github.com/VahidAlizadeh/NexQ/commit/c4306f1c628ec45c122fbaa02fcdc90c9c13118e))
* wire actual IPC persistence for speakers, bookmarks, actions, topics ([c2c978a](https://github.com/VahidAlizadeh/NexQ/commit/c2c978ac56449de318a0219778d159eecb1e35c9))
* wire MeetingSetupModal into launcher dashboard ([407ae55](https://github.com/VahidAlizadeh/NexQ/commit/407ae55f7312b3d6c02a7355941e2c99e1bc4de7))
# 2.18.0 (2026-03-26)


### Bug Fixes

* **actions:** broader extraction prompt + toast notifications ([b468b10](https://github.com/VahidAlizadeh/NexQ/commit/b468b10696359ef36980a560f8fddc65ff0d6eca))
* **actions:** fix drag reorder + add double-click to edit ([3312d88](https://github.com/VahidAlizadeh/NexQ/commit/3312d88c8b4b5a43a94c6a7c8e6f3627bea9ec45))
* **actions:** hide meaningless 0:00 timestamps and Unassigned labels ([3bd64f6](https://github.com/VahidAlizadeh/NexQ/commit/3bd64f6fa34ee8bc29d9958b56a0d4230a9d9c56))
* **actions:** rewrite drag reorder with container-level handlers ([d57089b](https://github.com/VahidAlizadeh/NexQ/commit/d57089b843a98547f0f0c09d64dd307cb0f8bddc))
* **actions:** save with meeting_id + no_think prompts + empty handling ([db2625e](https://github.com/VahidAlizadeh/NexQ/commit/db2625e6a61aab18032b8b2a610eb3e0641ab078))
* **actions:** strip think tags from action items + add Extract Actions button ([478f2c2](https://github.com/VahidAlizadeh/NexQ/commit/478f2c21f6ac404f5cbf3e6a42d795ad3403e65c))
* add diagnostic logging for IPolicyConfig and Parakeet model lookup ([fde75d9](https://github.com/VahidAlizadeh/NexQ/commit/fde75d9177ecd3a7581c8f8dc3c4b2e36f32efc7))
* **audio:** add EMA smoothing to audio level monitoring bar ([994862e](https://github.com/VahidAlizadeh/NexQ/commit/994862ed0b06a720f6f3b1ac787741d85d09e61a))
* **audio:** clear IPolicy target endpoint on restore ([9965280](https://github.com/VahidAlizadeh/NexQ/commit/996528042f2ffee916aa0d040893903cd316f035))
* **audio:** replace broken convertFileSrc with blob URLs and fs plugin ([c575f69](https://github.com/VahidAlizadeh/NexQ/commit/c575f69ed11d0205c5fc1a9f4300711631dcbf98))
* **bookmarks:** clear suggestion state when switching meetings ([ff94fbe](https://github.com/VahidAlizadeh/NexQ/commit/ff94fbedda269ff865b5be03d629f4866c1e2a0b))
* **bookmarks:** compact prompt to fit small-model token limits ([3c83f0a](https://github.com/VahidAlizadeh/NexQ/commit/3c83f0aeb014d86d86ae3482005095774928490d))
* **bookmarks:** friendly message when no suggestions found for short meetings ([fcee4bc](https://github.com/VahidAlizadeh/NexQ/commit/fcee4bc32bd0392d1ec8662cb5e734fffc774818))
* **bookmarks:** harden prompt and add markdown fallback parser ([b3b6622](https://github.com/VahidAlizadeh/NexQ/commit/b3b66229d3b66276a712b6cb699e45c1a0982889))
* **bookmarks:** include segment IDs + timestamps in transcript for LLM ([12e3449](https://github.com/VahidAlizadeh/NexQ/commit/12e34499367c78ad9adeb415fb8ee07a8bc5aa87))
* **bookmarks:** navigate to correct transcript segment on bookmark click ([883ad28](https://github.com/VahidAlizadeh/NexQ/commit/883ad286fc47bea03cfcf1c81cd14920a38964d5))
* **bookmarks:** replace window.prompt with in-app note modal ([c774acc](https://github.com/VahidAlizadeh/NexQ/commit/c774acc9b286282174be24120693d5e53a82ac36))
* **bookmarks:** rewrite AI suggestion prompt with schema + timestamp resolution ([8191c91](https://github.com/VahidAlizadeh/NexQ/commit/8191c91ec12d75fac4d20f4cac8ee392c3d93ce7))
* **bookmarks:** strip thinking tags from LLM response + debug logging ([54fbfde](https://github.com/VahidAlizadeh/NexQ/commit/54fbfde2db487a606b6fa91a75585bce93809211))
* **bookmarks:** use border indicator, fix timestamps, add click-to-scroll ([bce1b06](https://github.com/VahidAlizadeh/NexQ/commit/bce1b0623f4f8d8d9d907c91469963480d1c5a44))
* boost audio level bar sensitivity with 2.5× gain multiplier ([aa3f7ff](https://github.com/VahidAlizadeh/NexQ/commit/aa3f7ff99b32c6648e476f5329dc15ae7437c93a))
* clear all AI state on meeting end/start — persist AI interactions to past meetings ([078541f](https://github.com/VahidAlizadeh/NexQ/commit/078541f4531b0b2ccf84c05e517cc95a15b6f419))
* COM threading mode, SenseVoice offline sidecar, non-transducer model discovery ([bf9d5c4](https://github.com/VahidAlizadeh/NexQ/commit/bf9d5c4ae6b183429cda1b31fb453080e6a752ea))
* composed instructions (tone/format/custom text) now reach LLM prompt ([1259753](https://github.com/VahidAlizadeh/NexQ/commit/1259753e9cb1823703e723cd8cde248014debeee))
* **config:** migrate dual-exclusive STT configs on load ([35940bc](https://github.com/VahidAlizadeh/NexQ/commit/35940bc5e7cfaa02d51d6fc03c80030a2dbf8aec))
* consolidate opacity from ~18 tiers to 10 clean tiers ([8e9b2ac](https://github.com/VahidAlizadeh/NexQ/commit/8e9b2ac0ee9dc85fa0dfb62e363f2046b46492bd))
* consolidate typography to 4-step scale (text-meta/xs/sm/base) ([b543f99](https://github.com/VahidAlizadeh/NexQ/commit/b543f99670285a56bcdd1618cfc86dbd94c371dc))
* correct config defaults — diarization on, confidence 0.7, highlight on ([4777d38](https://github.com/VahidAlizadeh/NexQ/commit/4777d38b209d899322d3974e021047c2bac2026e))
* **db:** cascade delete to feature tables when deleting a meeting ([0b24cab](https://github.com/VahidAlizadeh/NexQ/commit/0b24cab1f11ce23fa6cef9d893832040f5fc5712))
* disable mic capture in in-person mode and fix diarized label propagation ([44d9850](https://github.com/VahidAlizadeh/NexQ/commit/44d9850310b2487885f93eadbd8b02d86b96637b))
* **export:** resolve speaker display names and include bookmarks in Markdown export ([2341e76](https://github.com/VahidAlizadeh/NexQ/commit/2341e76bc60dd70de1e66148c32240ce46654fb4))
* **intelligence:** always use custom_question for effective_question when provided ([30c4702](https://github.com/VahidAlizadeh/NexQ/commit/30c4702d13cd013f7e30a7d196817537f081ed7d))
* joiner rank adaptation for Parakeet TDT, IPolicyConfig diagnostics, ORT streaming stats ([451701f](https://github.com/VahidAlizadeh/NexQ/commit/451701f11ebbca51b1d5c49b9796cf045ec15dae))
* **meeting-details:** rename AI actions, always-visible summary button ([9d6b888](https://github.com/VahidAlizadeh/NexQ/commit/9d6b888549bc5543689569674f1e89a0e498dc2f))
* MeetingDetails readability overhaul — proper text sizing, contrast, timeline timestamps ([76b9f72](https://github.com/VahidAlizadeh/NexQ/commit/76b9f724fa54d04c789df42143524541bff0916a))
* minor design refinements — floating animation, border visibility, streaming opacity ([1aec4be](https://github.com/VahidAlizadeh/NexQ/commit/1aec4be362a6997a07d4d4c5f40aa71e695a817e))
* **openrouter:** defensive pricing parsing + clean up import placement ([7355cfc](https://github.com/VahidAlizadeh/NexQ/commit/7355cfce2887f06e6a1dad6124dd61224ad81b0a))
* **openrouter:** review fixes — reset visibleCount on filter change, add name tooltip, preserve catalog on refresh error ([400436a](https://github.com/VahidAlizadeh/NexQ/commit/400436a8ae0c19665c3c86898c51ca84fccd3110))
* **overlay:** improve transcript typography and translation visibility ([c2f0d1b](https://github.com/VahidAlizadeh/NexQ/commit/c2f0d1b5f9a97bd1077dc950655fd179c6fc0d99))
* **overlay:** pass specific question text to generateAssist when clicking past questions ([8210686](https://github.com/VahidAlizadeh/NexQ/commit/8210686f1dbb991e248c99b5fdd7f4b361a3ad32))
* **overlay:** portal-render tooltip & context menu to fix positioning ([444a61b](https://github.com/VahidAlizadeh/NexQ/commit/444a61b58b1ad34b0429d020a963fb9d9313a73d)), closes [#1a1a2e](https://github.com/VahidAlizadeh/NexQ/issues/1a1a2e)
* **overlay:** prevent hover translation tooltips from getting stuck ([040fdcd](https://github.com/VahidAlizadeh/NexQ/commit/040fdcdc4f09597f85411cbc54d236c7f5800f83))
* **overlay:** refined color picker, fix hover translation mode switch ([55c6251](https://github.com/VahidAlizadeh/NexQ/commit/55c62514902a2d6fcb6666362bec381329e7322a)), closes [#0f0f1a](https://github.com/VahidAlizadeh/NexQ/issues/0f0f1a)
* **overlay:** solid tooltip, fix context menu, compact color picker popups ([a666321](https://github.com/VahidAlizadeh/NexQ/commit/a6663219cb21699ba6ecf21221fa4bbb76959a3c))
* **overlay:** speaker stats for Web Speech segments + auto-scroll stability ([94c55d5](https://github.com/VahidAlizadeh/NexQ/commit/94c55d56b832036a6da488c2c14790bd3326fb78))
* Parakeet auto-detect transducer/CTC, quick switch, Win Speech fixes ([f76057f](https://github.com/VahidAlizadeh/NexQ/commit/f76057fb7c4b0115f1d2b1422368585fae47dcff))
* Parakeet download URLs (404), Windows Speech auto-restart on timeout ([ba2cdc6](https://github.com/VahidAlizadeh/NexQ/commit/ba2cdc6d5390458cee9d603251f15da087103762))
* **parsers:** find JSON array via [{ not [ to avoid [Speaker] matches ([452fdc5](https://github.com/VahidAlizadeh/NexQ/commit/452fdc5e7eab859201d1af7126652f9f1795d178))
* **parsers:** robust JSON array detection + truncated response recovery ([18114a6](https://github.com/VahidAlizadeh/NexQ/commit/18114a62881efaaa9bc1de2adeabda8ae9671b87))
* pass diarized speaker_id through transcript events and stop settings auto-reset ([e76e196](https://github.com/VahidAlizadeh/NexQ/commit/e76e196b3bc930db87ecbac2bdbd67af1d433792))
* **persistence:** transform feature store data to match Rust struct shapes before saving ([398a0e3](https://github.com/VahidAlizadeh/NexQ/commit/398a0e3a10727b9b190fbd6509bd0505b8ce2833))
* question panel only shows Them/Interviewer questions — filter out User's own speech ([2331057](https://github.com/VahidAlizadeh/NexQ/commit/2331057758fb3571796706699612d401a0d68a75))
* quick switch uses per-engine active model instead of legacy global ([ec0ba55](https://github.com/VahidAlizadeh/NexQ/commit/ec0ba55a145d6d992212f8001b0b8c91fa964249))
* **rag:** remove redundant config.enabled check that blocked AI action RAG search ([67979e5](https://github.com/VahidAlizadeh/NexQ/commit/67979e5af0c972c4f6f6fc67c8e35836b7ea0975))
* **rag:** use custom_question as RAG query source, implement dual search ([408279e](https://github.com/VahidAlizadeh/NexQ/commit/408279e4347ff52949294426149a5146c6205e46))
* **recording:** 10x recording gain + working volume slider via audio.volume ([3eba897](https://github.com/VahidAlizadeh/NexQ/commit/3eba897a1691b21a9c9400d8edd5876229d2f273))
* **recording:** fix low volume, flat waveform, and speed cycle stuck ([a0630b2](https://github.com/VahidAlizadeh/NexQ/commit/a0630b2b1257862a2c610d7f226def9555cbce67))
* **recording:** move mixing to processing loops where recorder is accessible ([7c8f24b](https://github.com/VahidAlizadeh/NexQ/commit/7c8f24b68c40fe99b22d15dfaae9c50c1187fd9f))
* **recording:** prevent audio.volume crash by keeping it at 1.0 ([85e3eb7](https://github.com/VahidAlizadeh/NexQ/commit/85e3eb7c33801716a72e4eb6e71d89ad07b80512))
* **recording:** properly mix mic + system audio instead of interleaving ([364096c](https://github.com/VahidAlizadeh/NexQ/commit/364096c986e45efc1521821a09fbca332f47ae09))
* **recording:** reduce mix gain from 10x to 4x to preserve waveform dynamics ([41d88d3](https://github.com/VahidAlizadeh/NexQ/commit/41d88d3529942dc2999d113fcebe947572807083))
* **recording:** remove dead recording_info from Meeting type, make v5 migration private ([08d1d0c](https://github.com/VahidAlizadeh/NexQ/commit/08d1d0c24b3bbbbc6020faf4786e73cd804aa633))
* **recording:** remove duplicate write_samples in audio processing loops ([3003b70](https://github.com/VahidAlizadeh/NexQ/commit/3003b7095444abe352d29b61d7a5beb99c44f22b))
* **recording:** smooth, accurate waveform with RMS peaks + sqrt scaling ([8439f29](https://github.com/VahidAlizadeh/NexQ/commit/8439f29b95a8864c411f89f75a5083e03ff618bd))
* **recording:** sync recordingEnabled to backend before capture starts ([ef346cd](https://github.com/VahidAlizadeh/NexQ/commit/ef346cd42ba12d3ca668079a87233ebe40a89463))
* redesign empty states to feel alive and confident ([7764b8e](https://github.com/VahidAlizadeh/NexQ/commit/7764b8e72cba80cad3f1b07ce272d23707555898))
* redesign LLM settings badges and footer quick-swap dropdown ([e258f0c](https://github.com/VahidAlizadeh/NexQ/commit/e258f0cd5fe653b38a35006fda3bff06cc72995f))
* reduce border proliferation — one delineation strategy per context ([5e41ca9](https://github.com/VahidAlizadeh/NexQ/commit/5e41ca98276ca3282d80bee28d91a0a9365f23f5))
* **release:** add shell:true to execFileSync for Windows compatibility ([c2b25c8](https://github.com/VahidAlizadeh/NexQ/commit/c2b25c8745eff01707f73371fb3baeaafaa00724))
* reliable mid-meeting STT hot-swap — timestamps, per-engine models, segment IDs ([f708c74](https://github.com/VahidAlizadeh/NexQ/commit/f708c74e332891b1facf6da4b421397de1b465dd))
* remove all hardcoded mode instructions from user prompt — universal data-driven architecture ([33bc4c5](https://github.com/VahidAlizadeh/NexQ/commit/33bc4c56b774833f81c4eb752045ea23e6d37d6c))
* remove format toolbar from meeting overlay for glanceable density ([c2e823f](https://github.com/VahidAlizadeh/NexQ/commit/c2e823f63685c25f386afd5be2eac32b4b3070f9))
* resolve 13 in-person meeting mode bugs ([4172725](https://github.com/VahidAlizadeh/NexQ/commit/4172725055488fe92a75c9457ce9a2bc3fad5611))
* resolve DOM nesting warning and hotkey registration error ([e696b95](https://github.com/VahidAlizadeh/NexQ/commit/e696b95f12d28589b6d043c06b61fbce3cd58387))
* revert dropdown to ready-only, add Parakeet TDT to STT Providers page ([8c3214e](https://github.com/VahidAlizadeh/NexQ/commit/8c3214ef70e47e2f264ec634074bfe5787d7dc51))
* revert unintended version bump back to 2.17.5 ([cff9dd2](https://github.com/VahidAlizadeh/NexQ/commit/cff9dd2c95366df595c3d4b0702a522d3c04f4af))
* sherpa_offline AudioChunk.pcm_data field name, clone provider_type ([16f88b5](https://github.com/VahidAlizadeh/NexQ/commit/16f88b5a422ef8fd9f9bc514e8c76a8c1ec330c1))
* sherpa_offline build errors, show Parakeet in provider dropdown ([e09122b](https://github.com/VahidAlizadeh/NexQ/commit/e09122bc38c71e3138edefd2b57a42daae6c5535))
* **speakers:** recompute stats from transcript, fix timeline mapping + navigation ([137a905](https://github.com/VahidAlizadeh/NexQ/commit/137a905b2cff6ef1a69dea9bab59cf770d0c24a1))
* STT hot-swap race condition, Chinese model label, dev log lifecycle events ([b885e0a](https://github.com/VahidAlizadeh/NexQ/commit/b885e0a238ead83b6d64e54da79c6b6f2bd64e8e))
* STT provider stabilization — Parakeet 128-dim, IPolicyConfig timing, provider switching ([91d4f3b](https://github.com/VahidAlizadeh/NexQ/commit/91d4f3bfc4ead0394ca8b7f0b048622a12aad13a))
* STT round 4 — TDT decoder LSTM state management, CTC sidecar diagnostics ([32a64de](https://github.com/VahidAlizadeh/NexQ/commit/32a64de30fa5419702c315f913e0259e10a0078f))
* STT round 5 — StateTensor I32 variant, sidecar diagnostics, past meeting timestamps ([6173fda](https://github.com/VahidAlizadeh/NexQ/commit/6173fda071a62a8282d1451f7d3434251096a226))
* STT round 6 — Web Speech hot-swap cleanup, TDT decoder i32 output, sidecar arg split ([d02510e](https://github.com/VahidAlizadeh/NexQ/commit/d02510e748e342abd858ca2c69792ec994987847))
* STT stabilization round 2 — Parakeet dynamic dims, Win Speech, monitoring bars, provider guard ([adf38b9](https://github.com/VahidAlizadeh/NexQ/commit/adf38b904f40a450451692900b243cf93523bdab))
* STT stabilization round 3 — Win Speech non-default device, Parakeet TDT int32 decoder, footer model defaults ([f21d584](https://github.com/VahidAlizadeh/NexQ/commit/f21d584770dc8e07a5530a807663e89f1c80e8bc))
* **stt:** add conditional SegmentAccumulator to You loop in start_capture_per_party ([d515e98](https://github.com/VahidAlizadeh/NexQ/commit/d515e98698c421fd97ea29e4a5aebd63ec5e0623))
* **stt:** add SegmentAccumulator to Them loop in start_capture_per_party ([b446b17](https://github.com/VahidAlizadeh/NexQ/commit/b446b17e68797c540692933cb942e9b0800e0e46))
* **stt:** propagate speaker_id from Deepgram diarization in per-party payload ([9a3ac49](https://github.com/VahidAlizadeh/NexQ/commit/9a3ac49a0bf6e1875162a0ed9a6f8bcaa2ad4061))
* **stt:** use same segment ID for interims to prevent duplicate transcript lines ([d920121](https://github.com/VahidAlizadeh/NexQ/commit/d920121b8083901076b0a284baee37498f733823))
* **stt:** verify IPolicy before Web Speech restart to prevent device drift ([dc3addb](https://github.com/VahidAlizadeh/NexQ/commit/dc3addb1873ebda5d5c90fdfb9aec26e5ef35be2))
* summary badge inline, sidebar refresh after summary gen, timeline scrubber tooltip ([2cf4be3](https://github.com/VahidAlizadeh/NexQ/commit/2cf4be30c6275fedb30b63737960f11a385e59cd))
* **summary:** proper markdown rendering + strip think tags from export ([ba57a55](https://github.com/VahidAlizadeh/NexQ/commit/ba57a55c019abbd14cb8b87323e0969b05f12108))
* **summary:** proper markdown rendering for tables, headers, and bullets ([69ad3de](https://github.com/VahidAlizadeh/NexQ/commit/69ad3de5de129a45f0b7ab631db9263c3c705435))
* symmetric YOU/THEM treatment, Web Speech stability, Groq pause splitting ([49c4bb7](https://github.com/VahidAlizadeh/NexQ/commit/49c4bb796ea8d62b7a61d5ae9f40f0f2559a6eb6))
* sync LLM provider to backend on startup and add LLM quick-swap to footer ([caa635d](https://github.com/VahidAlizadeh/NexQ/commit/caa635d5d7b02ea86a23fd0183a6e9ddbc2043f8))
* transcript panel scroll — add min-h-0 to flex height chain ([4373a95](https://github.com/VahidAlizadeh/NexQ/commit/4373a959ac768f482914af33f64e239709de5dd1))
* transcript scroll — use absolute positioning to bypass flex min-height ([6f57081](https://github.com/VahidAlizadeh/NexQ/commit/6f57081a28e7288309bbdf11ad23400ab9d0b354))
* **translation:** add language token prefix for multilingual models + refresh language list ([f8f54de](https://github.com/VahidAlizadeh/NexQ/commit/f8f54dee7385f00759daf30e633e7f010c02fdf6))
* **translation:** allow Make Active for stored keys without re-testing ([b2843a0](https://github.com/VahidAlizadeh/NexQ/commit/b2843a0c29fbfa0e76252325893d1fe2df184a8e))
* **translation:** auto-correct target language when options are filtered ([8c8f3e4](https://github.com/VahidAlizadeh/NexQ/commit/8c8f3e4f6b80cf77fc27ce71412ebbf8695b01eb))
* **translation:** badge logic, activation gating, dynamic languages, two-column layout ([f42b132](https://github.com/VahidAlizadeh/NexQ/commit/f42b13219646d79e91ffeda173566e05a38bd74d))
* **translation:** banner uses full language list for name lookup ([14123d2](https://github.com/VahidAlizadeh/NexQ/commit/14123d256cda46329301acfaade1778784a886d9))
* **translation:** batch progress counter going backward on last chunk ([c2b94a2](https://github.com/VahidAlizadeh/NexQ/commit/c2b94a2f0b5392c542a5fd4006688fc13195682e))
* **translation:** cloud providers 2 per row for readable labels ([0b24aea](https://github.com/VahidAlizadeh/NexQ/commit/0b24aea9ec2656fb48902991971fe2ab855c97d9))
* **translation:** coverage badge counts merged segments to match visible rows ([bf5955c](https://github.com/VahidAlizadeh/NexQ/commit/bf5955c856ae739bed14237f81ad8eb927ba3327))
* **translation:** guard against undefined targetLang in all callers ([c04c9b8](https://github.com/VahidAlizadeh/NexQ/commit/c04c9b88ecae1032bf2e32b4fd9bde0a1e73e896))
* **translation:** instant banner + dropdown update on model activation ([c98ac42](https://github.com/VahidAlizadeh/NexQ/commit/c98ac42b0639754b9dcfd158ced5aaa7eba64217))
* **translation:** lazy ONNX loading to prevent mutex poisoning on activation ([850359f](https://github.com/VahidAlizadeh/NexQ/commit/850359fa811296d4b144d9ea843294171056ace0))
* **translation:** load Microsoft region on startup to fix unauthorized error ([86176a3](https://github.com/VahidAlizadeh/NexQ/commit/86176a377ddbd9e97777b155f621358a7d29fd08))
* **translation:** load ONNX models in blocking thread, not async context ([df8538a](https://github.com/VahidAlizadeh/NexQ/commit/df8538a6e9b03854742c4efebf2b51e5781d75c9))
* **translation:** make target_lang required String, not Option ([6518549](https://github.com/VahidAlizadeh/NexQ/commit/651854951742c193c12077252c06972aa7f97669))
* **translation:** patch tokenizer.json null normalizer before loading ([e755003](https://github.com/VahidAlizadeh/NexQ/commit/e75500371e3d0a963e0defef0f3e67430360c1de))
* **translation:** provide use_cache_branch and empty past_key_values to merged decoder ([adfad9d](https://github.com/VahidAlizadeh/NexQ/commit/adfad9d50cca2ed6e42f744c8c20f17c0468f334))
* **translation:** refresh language dropdown immediately on model activate/delete ([c76f14a](https://github.com/VahidAlizadeh/NexQ/commit/c76f14ad4306de578ca2e5ffcce0e485d365ffc8))
* **translation:** remove auto-correct effect that fought with model activation ([0c757f2](https://github.com/VahidAlizadeh/NexQ/commit/0c757f2760080d77db63018f07917e57398af76d))
* **translation:** remove duplicate auto-translate and display mode from settings ([bcc4fd5](https://github.com/VahidAlizadeh/NexQ/commit/bcc4fd515137ab1a21548ac65e302495e43c05ba))
* **translation:** remove duplicate Make Active, add Clear Key button ([b825717](https://github.com/VahidAlizadeh/NexQ/commit/b82571720603737e3d75cb2c06311f58af3175f5))
* **translation:** remove Farsi models — no Xenova ONNX export available ([b84b884](https://github.com/VahidAlizadeh/NexQ/commit/b84b884c8aa3f67c2f8e92b59bee4ca3f42fdb21))
* **translation:** remove Farsi OPUS-MT models — unusable quality ([c1df57a](https://github.com/VahidAlizadeh/NexQ/commit/c1df57abbb61c540ff2ed8148ee23197289cc829)), closes [hi#quality](https://github.com/hi/issues/quality)
* **translation:** require target_lang parameter, remove "es" fallback ([a390895](https://github.com/VahidAlizadeh/NexQ/commit/a39089559b05d3ef5deb13f9a17065b660dc0801))
* **translation:** show actual ONNX load error instead of generic panic message ([59fb801](https://github.com/VahidAlizadeh/NexQ/commit/59fb801d91d876218bd3af569d871f2508b5d06e))
* **translation:** show OPUS-MT download errors as toasts ([dde6cab](https://github.com/VahidAlizadeh/NexQ/commit/dde6cabc67bf7db403e95ff6e201a50f3a62901e))
* **translation:** skip already-translated segments in Translate All ([0f12b2f](https://github.com/VahidAlizadeh/NexQ/commit/0f12b2f1233ff92929648a99152b5f710f1be683))
* **translation:** strict activation flow — test required before activate ([88f0a10](https://github.com/VahidAlizadeh/NexQ/commit/88f0a1095bef9219e97517e8d6d217880f259f91))
* **translation:** sync backend provider on startup, don't switch on failed test ([9975294](https://github.com/VahidAlizadeh/NexQ/commit/9975294f54e5f5ec406241d8625093e5c1a3b1ce))
* **translation:** sync target language on OPUS-MT model activation ([9dc2e72](https://github.com/VahidAlizadeh/NexQ/commit/9dc2e72ca641bf1de69ac924a077844b7ff017de))
* **translation:** sync target language to backend on every settings change ([97fe428](https://github.com/VahidAlizadeh/NexQ/commit/97fe428fa8a1bdc847886096f566609e215cb0c7))
* **translation:** sync targetLang to active OPUS-MT model on page load ([36b5ff5](https://github.com/VahidAlizadeh/NexQ/commit/36b5ff5650c6eaf08d8c41368dfc72d54780a855))
* **translation:** target language dropdown shows only active model's target ([9d5eda0](https://github.com/VahidAlizadeh/NexQ/commit/9d5eda0c36f1ec94548df4c6c0127a0fde904a59))
* **translation:** use camelCase arg names for Tauri 2 IPC commands ([8e996e2](https://github.com/VahidAlizadeh/NexQ/commit/8e996e2c1c99c6b2d9d7316e4b477c1cbcb6c761))
* **translation:** use full 38-language list, merge provider languages ([b50d7cc](https://github.com/VahidAlizadeh/NexQ/commit/b50d7cc94ee8c9bcc4c862311e38fb848ec04eca))
* **translation:** validate API key on test, show actual error messages ([634c627](https://github.com/VahidAlizadeh/NexQ/commit/634c627dc633a2c82605f49b3eab98c80869e375))
* **translation:** widen settings layout, remove label truncation ([3c7adeb](https://github.com/VahidAlizadeh/NexQ/commit/3c7adeb8e70ed4e54b8851a4aaa70ba355385302))
* **tray:** disable menu on left click, fix click/double-click behavior ([89c50a8](https://github.com/VahidAlizadeh/NexQ/commit/89c50a8a9d6287d8a9396d6c579f4513729fbaf7))
* **tray:** fix settings back button and overlay showing as black screen ([ae16a1f](https://github.com/VahidAlizadeh/NexQ/commit/ae16a1f4021963da1a44391aac7e5c02bad7ceb4))
* **tray:** fix settings back button by guarding previousView overwrite ([43449be](https://github.com/VahidAlizadeh/NexQ/commit/43449bebdca22e0f4bb5dca0c2545f7eabe375da))
* **tray:** fix stealth mode TS errors — await async getByLabel, correct import path ([b136699](https://github.com/VahidAlizadeh/NexQ/commit/b136699459747b58210eb295111ce51c337ca949))
* **tray:** flatten menus (no Submenu) and make setup non-fatal ([9a3655d](https://github.com/VahidAlizadeh/NexQ/commit/9a3655d58531fffb92815bf03b098627c6c163b0))
* **tray:** make tray operations resilient to WebView2 init race ([bb1f8cf](https://github.com/VahidAlizadeh/NexQ/commit/bb1f8cf77b4e67fc19e56a872674c4dcac6f108e))
* **tray:** remove duplicate meeting toasts — existing views already show them ([6660b52](https://github.com/VahidAlizadeh/NexQ/commit/6660b52ffb62348e3047e9d91df597047baba13d))
* **tray:** use double-click for toggle, ignore single-click ([977bb9f](https://github.com/VahidAlizadeh/NexQ/commit/977bb9f27823334b923b128760279ec0aab2638f))
* **tray:** use in-app toast instead of Windows notification ([7703203](https://github.com/VahidAlizadeh/NexQ/commit/77032036c552129fe79deaf973585b7cd6d932bc))
* **ui:** add bottom padding to transcript scroll to prevent last segment clipping ([934641f](https://github.com/VahidAlizadeh/NexQ/commit/934641fcb9825d09d7c7d5bc6df9f782850280cf))
* **ui:** add min-h-0 to AIResponsePanel scroll container and root ([6b05337](https://github.com/VahidAlizadeh/NexQ/commit/6b05337924e6c76eeb614129d1fdff35f7df747d))
* **ui:** add overflow-hidden + min-h-0 to right column for response scrolling ([7ac90e1](https://github.com/VahidAlizadeh/NexQ/commit/7ac90e128095c2a784396e37d280fa8bfc8ca0d1))
* **ui:** add toast deduplication to prevent duplicate notifications ([75790fd](https://github.com/VahidAlizadeh/NexQ/commit/75790fdfa0b678dca1789239c9e25d5ee5d44b33))
* **ui:** bulletproof overlay layout with relative/absolute pattern for AI response scrolling ([871d6f2](https://github.com/VahidAlizadeh/NexQ/commit/871d6f23767d3752ab430c28980a344c007f887b))
* **ui:** eliminate double scrollbar in post-meeting transcript view ([06e0439](https://github.com/VahidAlizadeh/NexQ/commit/06e0439447cd575a8813a87bf8b9ecd21ec36eaf))
* **ui:** fix response area scrolling by delegating overflow to inner scrollRef ([28fb628](https://github.com/VahidAlizadeh/NexQ/commit/28fb62811167d066e254931dcc33242c80a6a494))
* **ui:** fix transcript scroll layout — add min-h-0 and flex to tabpanel ([b87510d](https://github.com/VahidAlizadeh/NexQ/commit/b87510d835c024cb578c8e1ec68c90c16baf061d))
* **ui:** improve search box typography and layout in dashboard sidebar ([74856d0](https://github.com/VahidAlizadeh/NexQ/commit/74856d02e0512b7eff4b521c7e5693ab5a7ee7ac))
* **ui:** reactive speaker labels, pending indicator, inline rename in TranscriptLine ([1510470](https://github.com/VahidAlizadeh/NexQ/commit/151047017f63cede4f40ac4dfeed906add8858e5))
* **ui:** redesign bookmark note as proportional quote block ([bac4368](https://github.com/VahidAlizadeh/NexQ/commit/bac4368c52254dbec7ec4a2a5aeb9c1d14f3500b))
* **ui:** redesign color picker — no overlap, portal render, refined spacing ([a058efb](https://github.com/VahidAlizadeh/NexQ/commit/a058efbf75720bd3c1e7d2bfe4b2442896635f19))
* **ui:** restructure tab bar overflow and change export dropdown to open downward ([0639dcd](https://github.com/VahidAlizadeh/NexQ/commit/0639dcdf554c118dc0aa0c1ea84f53680fc6b309))
* universal transcript — frontend store is single source of truth for all STT engines ([d616bae](https://github.com/VahidAlizadeh/NexQ/commit/d616bae5c46151d5678399e9215c746b2f727517))
* Web Speech stability + Them monitoring bar for input devices ([6b3919a](https://github.com/VahidAlizadeh/NexQ/commit/6b3919a8377a3ec04ed8d0cee83a6f09bf98449e))


### Features

* **actions:** add ActionItemsExtraction mode with prompt template ([432067a](https://github.com/VahidAlizadeh/NexQ/commit/432067a5e22379153659d2aa8b3bedc6f77cb0a1))
* **actions:** add individual update/delete IPC commands for action items ([f2fdf40](https://github.com/VahidAlizadeh/NexQ/commit/f2fdf403b2f4d677c5067969e4f30c15aaef446a))
* **actions:** add useActionItemsExtraction hook mirroring summary generation pattern ([fa58d4a](https://github.com/VahidAlizadeh/NexQ/commit/fa58d4a0f67a0317a46a5c3e5bf98c59fa7d49d5))
* **actions:** inline edit, drag reorder, delete, and export ([c618206](https://github.com/VahidAlizadeh/NexQ/commit/c6182065df00a5a36e75c6c5c9f7d7be12a13154))
* **actions:** rewrite ActionItemsTab with on-demand LLM extraction ([c18674c](https://github.com/VahidAlizadeh/NexQ/commit/c18674c7e67cd748f2d7bff8128af6af12629cce))
* add AI scenario settings with prompt editing ([ef424c9](https://github.com/VahidAlizadeh/NexQ/commit/ef424c92c5752e2cce0b0afab2ca57271e2d5633))
* add AudioSource::Room and mode-aware capture for in-person meetings ([c5eeabb](https://github.com/VahidAlizadeh/NexQ/commit/c5eeabbc5939f316d62a1746a375f3ecd5cef8f0))
* add Ctrl+B bookmark hotkey ([3527936](https://github.com/VahidAlizadeh/NexQ/commit/3527936f9393b85ca10ab3113a525bf3ab8b16aa))
* add DB migration for meeting mode, speakers, bookmarks, actions, topic sections ([fca5c0c](https://github.com/VahidAlizadeh/NexQ/commit/fca5c0c19ccb09ee7cf2691b68f785a3cfd74632))
* add IPC commands for speakers, bookmarks, action items, topic sections ([71b7385](https://github.com/VahidAlizadeh/NexQ/commit/71b73854809d7bfbbe25a960714b4cf553d381d9))
* add live topic and action item detection hooks ([fc00ea3](https://github.com/VahidAlizadeh/NexQ/commit/fc00ea37552c06e1a74f3cd2a19a3ce40c728059))
* add MeetingSetupModal for audio mode and scenario selection ([da40e29](https://github.com/VahidAlizadeh/NexQ/commit/da40e290f0efe0aba5bc2828043472f80b344a85))
* add mode badge, scenario chip, and new toolbar buttons to overlay header ([5eaf482](https://github.com/VahidAlizadeh/NexQ/commit/5eaf4829749d5f1e42e5b1bd70fd4e31f2f46cc3))
* add mode badges, filter tabs, speaker count to meeting history ([d8589b5](https://github.com/VahidAlizadeh/NexQ/commit/d8589b520ef05a1102471fdb175cb3b3d514b5f2))
* add multi-format export with scenario-specific formats ([bb29516](https://github.com/VahidAlizadeh/NexQ/commit/bb29516c0540417fd3d5b4a74896749c1f204ce0))
* add noise presets and confidence threshold settings ([d9afde5](https://github.com/VahidAlizadeh/NexQ/commit/d9afde5fe64c5cceb625c1fde7ab9b88fbbe87c2))
* add room audio level support ([081a2cb](https://github.com/VahidAlizadeh/NexQ/commit/081a2cbf0ca3da164f37938f264a179fae3c9150))
* add scenarioStore for AI scenario templates and prompt management ([262c3f5](https://github.com/VahidAlizadeh/NexQ/commit/262c3f5e91992f1c8bda2d796b97847b41fe8e1e))
* add speaker naming banner, bookmark marker, topic dividers ([83a5c41](https://github.com/VahidAlizadeh/NexQ/commit/83a5c417f9858168ff4d045c968a4853447b22e5))
* add speaker stats panel and action items panel ([dd986c3](https://github.com/VahidAlizadeh/NexQ/commit/dd986c3376e8651036c0af78726665229c42fc36))
* add Speakers, Action Items, Bookmarks tabs to meeting detail ([b47cc8d](https://github.com/VahidAlizadeh/NexQ/commit/b47cc8d5e6b404b972b3332a7ce4997c6ea67f42))
* add speakerStore for identity, renaming, stats, and color management ([1bc7ad5](https://github.com/VahidAlizadeh/NexQ/commit/1bc7ad5286f69a350995b38e01e24301d25aa1d3))
* add stores for bookmarks, action items, and topic sections ([c7a762d](https://github.com/VahidAlizadeh/NexQ/commit/c7a762dbe8fe4257dcc5d839287ccb33f7a995b5))
* add STT diarization flag, speaker_detected events, and detection hook ([87c2963](https://github.com/VahidAlizadeh/NexQ/commit/87c296367373fcd789844380b25fceb1c4168cc4))
* **audio:** add ensure_ipolicy_override command for Web Speech restart ([8631df2](https://github.com/VahidAlizadeh/NexQ/commit/8631df2ab859275e32723ee5bcc390d137c1801d))
* **audio:** add exclusive provider constants for Web Speech mutual exclusion ([f84b096](https://github.com/VahidAlizadeh/NexQ/commit/f84b096bf655c74fab5ee892987b3df287f8c7b6))
* **audio:** add Web Speech mutual exclusion to ProviderSelect with click-to-steal ([359e6ea](https://github.com/VahidAlizadeh/NexQ/commit/359e6eaedbe772a52911a6b9efc001521d4a1453))
* **audio:** add Web Speech mutual exclusion to STTPickerDropdown with click-to-steal ([b78d304](https://github.com/VahidAlizadeh/NexQ/commit/b78d304782c0911d8f47dd098050fc94747c92e5))
* **audio:** store IPolicy target endpoint during initial override ([d6a5b52](https://github.com/VahidAlizadeh/NexQ/commit/d6a5b5281af36b24528f61c4bfcf1cde76c46e76))
* **bookmarks:** add AI-suggested bookmarks via LLM extraction ([d7d60d9](https://github.com/VahidAlizadeh/NexQ/commit/d7d60d913cf5fbfcc4900c3bf783de2b67843ac3))
* **bookmarks:** add BookmarkPanel for live meeting bookmark list ([47a78a1](https://github.com/VahidAlizadeh/NexQ/commit/47a78a15e4c5452c9b338c72956e9ba6a1022789))
* **bookmarks:** add hover bookmark icon and right-click context menu to TranscriptLine ([20436ae](https://github.com/VahidAlizadeh/NexQ/commit/20436ae229def35b71681e0c45a11345413d024a))
* **bookmarks:** add hover/right-click bookmark interactions to past meeting transcript ([161b725](https://github.com/VahidAlizadeh/NexQ/commit/161b725a5571412ee37a6cd6351d33ac8d43c908))
* **bookmarks:** add individual CRUD IPC commands for past meeting bookmark editing ([c836d84](https://github.com/VahidAlizadeh/NexQ/commit/c836d8455c591738f5c8bc344a79aac236e7e014))
* **bookmarks:** add segment_id field for segment-anchored bookmarks ([ac5187f](https://github.com/VahidAlizadeh/NexQ/commit/ac5187f3e490defd8cb683da31cd2a0938e6deb3))
* **bookmarks:** add shared TranscriptContextMenu for right-click actions ([e99b831](https://github.com/VahidAlizadeh/NexQ/commit/e99b831443ce289d2f180250d391a6a6ca66b840))
* **bookmarks:** add standalone hybrid BookmarkToast with note expansion ([8f46c12](https://github.com/VahidAlizadeh/NexQ/commit/8f46c1279a15f7df741e2d2d56ef1206143330b3))
* **bookmarks:** enhance BookmarksTab with editing, delete, and navigation ([1462c1c](https://github.com/VahidAlizadeh/NexQ/commit/1462c1c3bdee26efc35f7638b0cd6f4bcb197072))
* **bookmarks:** update store with segment anchoring, toggle, and lookup ([0fa0946](https://github.com/VahidAlizadeh/NexQ/commit/0fa0946e0915e50a932dfcca3d7474e5765e281c))
* **bookmarks:** wire bookmark panel toggle, toast, and panel into overlay ([a874c85](https://github.com/VahidAlizadeh/NexQ/commit/a874c8583bf3c33800cbf15bf2942aafc5f8b5bc))
* **calllog:** add RAG chunks section with scores, token budget bar, query preview ([d66fbf0](https://github.com/VahidAlizadeh/NexQ/commit/d66fbf041c23ddfcb70c1354cd72e55d145eb8a9))
* **calllog:** add temperature badge to AI log entry row ([3a96d37](https://github.com/VahidAlizadeh/NexQ/commit/3a96d37b0f1812ed9bcf8f341d56cbe3ce17bce3))
* **calllog:** capture temperature, RAG metadata, transcript info from StreamStartEvent ([1b0a388](https://github.com/VahidAlizadeh/NexQ/commit/1b0a3883bae56c31841d4ae1dc59e7b61b845d35))
* complete MeetingDetails redesign — data-dense layout, split view, interactive timeline ([41aa975](https://github.com/VahidAlizadeh/NexQ/commit/41aa975e15a916000a257d461f4ba2d8c990ad72))
* comprehensive frontend quality pass — 13 impeccable passes (v1.15.9→v1.17.1) ([e71779b](https://github.com/VahidAlizadeh/NexQ/commit/e71779b76ca27f4df658b20e194b5a9b6c9a93b4))
* **config:** add showPostMeetingTranslation setting ([0424bed](https://github.com/VahidAlizadeh/NexQ/commit/0424bedb70e844f58d0bc9716bc4613610334f6f))
* **config:** change default transcript window to 5min, add serde(default) for backward compat ([634e2f3](https://github.com/VahidAlizadeh/NexQ/commit/634e2f3dcf4cab8f289ef7643a291b61220812a1))
* **db:** add list functions for meeting speakers, bookmarks, action items, topic sections ([6a92a94](https://github.com/VahidAlizadeh/NexQ/commit/6a92a94da97ec7bbcad2b3e71a351ccf3851ec01))
* **db:** extend Meeting struct and get_meeting to load all feature tables with speaker ID mapping ([fee9af0](https://github.com/VahidAlizadeh/NexQ/commit/fee9af0017f8a5caeec8e86cbb9f0ee74872686e))
* dynamic speaker colors and confidence underline in transcript ([ba17596](https://github.com/VahidAlizadeh/NexQ/commit/ba17596e51821e1d8ad9247565399fbdc8fdf9f5))
* extend configStore with meeting setup, diarization, noise, confidence settings ([de08d0e](https://github.com/VahidAlizadeh/NexQ/commit/de08d0e81fcc173128aa542d2a52ed23114d2fb8))
* finalize packaging — icon, GitHub repo URLs, About page cleanup, .gitignore ([cc237fd](https://github.com/VahidAlizadeh/NexQ/commit/cc237fd59c7b3a814ce3ebad9c55a0a5bb808167))
* fix AskQuestion pipeline, fix context assembly leak, call log shows actual prompts + redesigned panel ([625d386](https://github.com/VahidAlizadeh/NexQ/commit/625d38623bec0d952b661b7503a192df9a5d3d3c))
* init scenario store on startup and process speakers in transcript hook ([8167dc3](https://github.com/VahidAlizadeh/NexQ/commit/8167dc3de90eda59b582fe147ec34964a5c7e6e9))
* **installer:** configure currentUser install mode and updater signing gitignore ([bd576b0](https://github.com/VahidAlizadeh/NexQ/commit/bd576b0d8e7df5f8bffed55f0e6f80e940238445))
* **intelligence:** fix detected question selection, dual-source RAG query, settings consolidation ([2dad880](https://github.com/VahidAlizadeh/NexQ/commit/2dad8801586fdb298311276c4726e1ec0b4baa23))
* **intelligence:** populate StreamStartEvent with temperature, RAG metadata, transcript info ([d692f46](https://github.com/VahidAlizadeh/NexQ/commit/d692f469b045b83ac35cfc45b831500afe0f1dd3))
* **ipc:** add IpolicyStatus type and ensureIpolicyOverride wrapper ([b519e61](https://github.com/VahidAlizadeh/NexQ/commit/b519e6130f211f073891049b2097c3d90e129de5))
* IPolicyConfig device routing, SenseVoice/distil-whisper models, Parakeet TDT engine ([98a6303](https://github.com/VahidAlizadeh/NexQ/commit/98a6303448fa57ead08b8f15293b0ab125a42bb8))
* **lib:** register ensure_ipolicy_override command ([0ebc828](https://github.com/VahidAlizadeh/NexQ/commit/0ebc828470ae80af4793cd1f40cdfc160e15ad16))
* make status bar mode-aware for in-person meetings ([b07dc9f](https://github.com/VahidAlizadeh/NexQ/commit/b07dc9fbcb5dca68fdbb147ffe22d001c94b0ab3))
* **meeting-details:** redesign summary view, AI actions in tab bar ([9c81b80](https://github.com/VahidAlizadeh/NexQ/commit/9c81b80af367cebe06ca965953c4ede5922d93fb))
* MeetingDetails redesign — inline rename, AI summary generation, transcript search, stats footer, autosave ([6c9bd3d](https://github.com/VahidAlizadeh/NexQ/commit/6c9bd3d37be512f57245165d4f128ac3d0a2d1f8))
* **meeting:** wire translation loading, events, and toolbar into post-meeting view ([ce90d5c](https://github.com/VahidAlizadeh/NexQ/commit/ce90d5ccd46379eedc6788a61e20c37e3a0f1e7d))
* **openrouter:** add favorites + recently used to configStore ([ecc3c49](https://github.com/VahidAlizadeh/NexQ/commit/ecc3c49cbd7c6edabef45e4e20d246fcdbdf28d4))
* **openrouter:** add list_openrouter_models IPC command with cache ([37ec7f2](https://github.com/VahidAlizadeh/NexQ/commit/37ec7f2dd1279fc32b718ebd0ff1a16027d853ec))
* **openrouter:** add listOpenRouterModels IPC wrapper ([1b87abb](https://github.com/VahidAlizadeh/NexQ/commit/1b87abb408d93067f015d29894c971aa36a82f65))
* **openrouter:** add OpenRouterModel TypeScript interface ([d91d429](https://github.com/VahidAlizadeh/NexQ/commit/d91d4292e6bfdedb422a9dcf339f63c7114b080d))
* **openrouter:** add Rust model struct, parsing, and cache ([29fbb27](https://github.com/VahidAlizadeh/NexQ/commit/29fbb279499d9085ca7ca5a881c8e4111a1f6924))
* **openrouter:** create FavoritesSection component ([f790015](https://github.com/VahidAlizadeh/NexQ/commit/f790015ce2d8ff2724563d5d4c0497654b514009))
* **openrouter:** create FilterBar with search, sort, capability chips ([2b24a75](https://github.com/VahidAlizadeh/NexQ/commit/2b24a75a383ab2cacb38ce06a521f26d6f5207e5))
* **openrouter:** create ModelCard component with pricing + badges ([ba76b62](https://github.com/VahidAlizadeh/NexQ/commit/ba76b62381b8f4f1444fd0c71265848c00a3dab8))
* **openrouter:** create OpenRouterModelCatalog main container ([e008fc2](https://github.com/VahidAlizadeh/NexQ/commit/e008fc29b47b568c792332c675b124215669b283))
* **openrouter:** create RecentlyUsedSection component ([b58a855](https://github.com/VahidAlizadeh/NexQ/commit/b58a8552fee2ff9a8258fa154c689e020b115681))
* **openrouter:** integrate model catalog into LLMSettings ([e90f216](https://github.com/VahidAlizadeh/NexQ/commit/e90f216f466ce04a9a1518980e146b9b5889ea4a))
* **openrouter:** recently used wraps, individual remove, clear all ([bfd6f32](https://github.com/VahidAlizadeh/NexQ/commit/bfd6f323471c3a6868def0c15693e668b9f03d0f))
* overdrive dashboard — orchestrated page-load, spring interactions, ambient life (v1.19.0) ([18dfab9](https://github.com/VahidAlizadeh/NexQ/commit/18dfab91984a606565198b7fdfdc86ef8d75174a))
* **overlay:** fix translation visibility, add color/size controls for transcript and AI panels ([df47b21](https://github.com/VahidAlizadeh/NexQ/commit/df47b21a6110237959c98e62ba5cd56399fe27d8))
* **overlay:** improve transcript typography, solid translation tooltip, add typeset controls ([17d00cd](https://github.com/VahidAlizadeh/NexQ/commit/17d00cd99a03627b4ebf19c338c317c36131e938)), closes [#1a1a2e](https://github.com/VahidAlizadeh/NexQ/issues/1a1a2e)
* **rag:** add score normalization and threshold filtering in all search modes ([3fbeb00](https://github.com/VahidAlizadeh/NexQ/commit/3fbeb008cfebbb27d19552c2dbc8de3bd10d64ff))
* **recording:** add audio-transcript sync hook ([64ee83f](https://github.com/VahidAlizadeh/NexQ/commit/64ee83f507595cdda1ac65fbec8e8d2f744931b9))
* **recording:** add AudioPlayer bottom bar with waveform, speed, download ([85715e9](https://github.com/VahidAlizadeh/NexQ/commit/85715e9a0d30bf6b2e7369fafffc8039a68a6d30))
* **recording:** add AudioPlayerStore (Zustand) for playback state ([48c0aea](https://github.com/VahidAlizadeh/NexQ/commit/48c0aea10ed4c23f714c73ee6cc0954cbe47eee1))
* **recording:** add IPC commands + frontend wrappers for recording playback ([a6609f6](https://github.com/VahidAlizadeh/NexQ/commit/a6609f6791c73561d48a62b4590e6906de55d3f2))
* **recording:** add keyboard shortcuts for audio playback ([da59864](https://github.com/VahidAlizadeh/NexQ/commit/da598648728abe193f2d8c237258d09b12406e27))
* **recording:** add offset capture + post-meeting processing pipeline ([e4dbab7](https://github.com/VahidAlizadeh/NexQ/commit/e4dbab72f9a84d7c5663409ddc06a21212982974))
* **recording:** add Opus encoding module (WAV to OGG/Opus) ([c3b4f94](https://github.com/VahidAlizadeh/NexQ/commit/c3b4f94e8898d74975ec36339a720c0aaa2d48aa))
* **recording:** add recording toggle to MeetingSetupModal ([1ef4fef](https://github.com/VahidAlizadeh/NexQ/commit/1ef4fef490c59a7c874ff61a7fb9e74b832b3b44))
* **recording:** add RecordingInfo types + v5 DB migration for recording columns ([9f8ed68](https://github.com/VahidAlizadeh/NexQ/commit/9f8ed68f47ea578ed9fce8accde39cf5ec3f019f))
* **recording:** add waveform peak extraction module ([ba539fa](https://github.com/VahidAlizadeh/NexQ/commit/ba539fa4b6fdfb2a1fdbc588a76969d4127e6d30))
* **recording:** add WaveformCanvas component with markers and scrubbing ([ccbf322](https://github.com/VahidAlizadeh/NexQ/commit/ccbf322ce6d23880a63b1b88594fd4a2c0322de6))
* **recording:** boost recording volume 3x + add volume slider (0-300%) ([6f38954](https://github.com/VahidAlizadeh/NexQ/commit/6f389540800930e9d742fa64493094711386a9f7))
* **recording:** integrate player + bidirectional transcript sync ([f7758d9](https://github.com/VahidAlizadeh/NexQ/commit/f7758d948c80c82acb736a8cffac14f46fd4eb2e))
* **recording:** remove settings toggle, fix REC badge to use recordingEnabled ([19c2e44](https://github.com/VahidAlizadeh/NexQ/commit/19c2e44560947f10f204219aad1931304d879c8d))
* **recording:** volume slider 0-200% with Web Audio GainNode amplification ([7defa02](https://github.com/VahidAlizadeh/NexQ/commit/7defa02c6a8e0e7bbd3c08b68827866f9556eaf1))
* **recording:** wire seekToTimestamp into bookmarks, speakers, action items ([8df1bee](https://github.com/VahidAlizadeh/NexQ/commit/8df1bee1169bccb9e45562f59282e08d780462b6))
* relabel Them/Room audio settings with diarization toggle ([0e4c938](https://github.com/VahidAlizadeh/NexQ/commit/0e4c938dc8949dbaac312215f04d5bb5ba68fd50))
* **release:** add version sync and release scripts with conventional changelog ([0a07436](https://github.com/VahidAlizadeh/NexQ/commit/0a0743697ff80c8c6cda3c40849e2c90abe8ad01))
* scenario-aware intelligence pipeline with IPC bridge ([8cd0eed](https://github.com/VahidAlizadeh/NexQ/commit/8cd0eeda281ae49677e46191c9728e1c77468276))
* **scenarios:** add built-in AI scenario templates (Task 3) ([64f163b](https://github.com/VahidAlizadeh/NexQ/commit/64f163b68a004c5b040c785cfe263f495ec04f0b))
* **settings:** add post-meeting translation visibility toggle ([8d82183](https://github.com/VahidAlizadeh/NexQ/commit/8d821838fc952c8128915984a05477931a4bb686))
* **settings:** consolidate RAG top-K to Context Strategy, change default transcript window to 5min ([7c230d1](https://github.com/VahidAlizadeh/NexQ/commit/7c230d1b830e8561aa120ea6afb7967db4da8dac))
* **settings:** redesign About page with dynamic version, update check, and links ([0842642](https://github.com/VahidAlizadeh/NexQ/commit/084264295e998f11c62a58c9a9b5431767cbe956))
* Sherpa-ONNX uses in-process ORT engine, no sidecar binary needed ([f93dea1](https://github.com/VahidAlizadeh/NexQ/commit/f93dea1cf9635552df2267e5a218a47cce07cdde))
* **shortcuts:** add single-key keyboard shortcuts for live meeting actions ([d071dd7](https://github.com/VahidAlizadeh/NexQ/commit/d071dd7bfb79a875401175a39866f56d6a8c79af))
* **speakers:** add temporal timeline visualization showing when each speaker talked ([5e8736b](https://github.com/VahidAlizadeh/NexQ/commit/5e8736b69862358a5c48288022c69b0f29f0206e))
* **state:** add ipolicy_target_endpoint field to AppState ([5d68319](https://github.com/VahidAlizadeh/NexQ/commit/5d6831939749f77bedfd9213b13e67c227ab0b50))
* **store:** add mergeSpeaker action to speaker store ([059e456](https://github.com/VahidAlizadeh/NexQ/commit/059e456d290305cbebad4030cc376b354757f02f))
* **store:** add reassignSpeaker action to transcript store ([eb28019](https://github.com/VahidAlizadeh/NexQ/commit/eb28019c7014eb6e0b54f0e14d1092a4fe7b7037))
* **transcript:** add __pending speaker indicator for in-person interims ([576ec45](https://github.com/VahidAlizadeh/NexQ/commit/576ec45e099f15cbf4fb83cc4a13594928558c55))
* **translation:** add auto-translate trigger and meeting translation preload ([fb4ee52](https://github.com/VahidAlizadeh/NexQ/commit/fb4ee529d7ef9df60bedaaeecda4899b9d28c6ac))
* **translation:** add batch translate and export to call log ([c7369db](https://github.com/VahidAlizadeh/NexQ/commit/c7369dbabb2b24bc5216b08a54b03002802077af))
* **translation:** add Farsi/Persian OPUS-MT models (en↔fa) ([66a6116](https://github.com/VahidAlizadeh/NexQ/commit/66a6116e08f51396d38b5704e94c7bd957f88cd8))
* **translation:** add get_all_meeting_translations IPC for post-meeting view ([9fd4827](https://github.com/VahidAlizadeh/NexQ/commit/9fd482703d35c08a46b5009825e5eaea02e45915))
* **translation:** add inline-below and hover translation display to TranscriptLine ([d9d4078](https://github.com/VahidAlizadeh/NexQ/commit/d9d4078b3b2cde341bfd204abcf07310c5173800))
* **translation:** add IPC commands + register in AppState and lib.rs ([90d8e08](https://github.com/VahidAlizadeh/NexQ/commit/90d8e08f0f33291b37f3e732cf45de99d065386d))
* **translation:** add OPUS-MT provider with model discovery (inference TBD) ([66013a0](https://github.com/VahidAlizadeh/NexQ/commit/66013a00e417d8fd847318b02b4aaacac68ecab6))
* **translation:** add select-to-translate mini toolbar and popup ([6fb1849](https://github.com/VahidAlizadeh/NexQ/commit/6fb18494c44905147b0f35cc20236effedca879a))
* **translation:** add transcript_translations DB migration and CRUD ([59788b0](https://github.com/VahidAlizadeh/NexQ/commit/59788b0b0c4384aec65dc1f708ac62dc2ba7656b))
* **translation:** add translate toggle and view switch to overlay toolbar ([607c299](https://github.com/VahidAlizadeh/NexQ/commit/607c2993eb7878bff02b14359a65ff233071dc9d))
* **translation:** add Translation tab to settings navigation ([c6bdb1f](https://github.com/VahidAlizadeh/NexQ/commit/c6bdb1f467c44e56c97ad8bc37767e595ea3ca35))
* **translation:** add TranslationProvider trait, router, and provider stubs ([454beb1](https://github.com/VahidAlizadeh/NexQ/commit/454beb1297079c3e0b798725aa9f32f66f6a4304))
* **translation:** add TranslationSettings page matching STT/LLM pattern ([0d798eb](https://github.com/VahidAlizadeh/NexQ/commit/0d798ebdf62c4f1d20969edc3448cc8fcb5364d7))
* **translation:** add translationStore with persistence and cross-window sync ([acb8c24](https://github.com/VahidAlizadeh/NexQ/commit/acb8c24df2d95d9dd23c0dfe1e30673533b5ad3b))
* **translation:** add TypeScript types, IPC wrappers, and event listeners ([8adffa7](https://github.com/VahidAlizadeh/NexQ/commit/8adffa725264c3b5cea4ac3f6bf910e851809b9a))
* **translation:** add useTranslation hook for event subscriptions ([625387e](https://github.com/VahidAlizadeh/NexQ/commit/625387e6b2205b379e8cc327061b3e59e8a15b7b))
* **translation:** Farsi export script + activate-to-see-languages banner ([341c816](https://github.com/VahidAlizadeh/NexQ/commit/341c8164cd22ac88d13a5e287da7b702b390d292))
* **translation:** host Farsi ONNX models on GitHub, remove export workflow ([8241843](https://github.com/VahidAlizadeh/NexQ/commit/8241843b535cb866723e66e59bf8916240f55e20))
* **translation:** implement DeepL provider ([379e2e8](https://github.com/VahidAlizadeh/NexQ/commit/379e2e8082c7fcf08cc6fa27cd92189207fa37f9))
* **translation:** implement Google Cloud Translation provider ([66a7aa6](https://github.com/VahidAlizadeh/NexQ/commit/66a7aa6a9f673327960ec3d24a39ddd31a287a04))
* **translation:** implement LLM translation provider marker ([0a1920b](https://github.com/VahidAlizadeh/NexQ/commit/0a1920b216a280fe19ee57a730f5abe5cbd6feef))
* **translation:** implement Microsoft Translator provider ([3951bf5](https://github.com/VahidAlizadeh/NexQ/commit/3951bf5614025d72cea8ac80d63e32768c9da071))
* **translation:** implement OPUS-MT local model download, selection, and ONNX inference ([4b04780](https://github.com/VahidAlizadeh/NexQ/commit/4b047804ccbac406c9861fe0a30587d3a8b27750))
* **translation:** toast notification with stats when Translate All completes ([7002ccf](https://github.com/VahidAlizadeh/NexQ/commit/7002ccf4a24bbc56d0db05a19ffa88001bb9b511))
* **translation:** version bump to 2.12.0 + final wiring ([b2a9aaa](https://github.com/VahidAlizadeh/NexQ/commit/b2a9aaac108bda8512237e43bfc6070098a3dc48))
* **tray:** add frontend IPC wrappers and event listeners for tray system ([3989da1](https://github.com/VahidAlizadeh/NexQ/commit/3989da175353a800a955d0c360cf9eb455b43fee))
* **tray:** add icon compositing with badge overlays for all states ([a16ed78](https://github.com/VahidAlizadeh/NexQ/commit/a16ed78ab84da9cfc0f31277026e87155392b858))
* **tray:** add IPC commands for tray state, tooltip, menu, and meeting time ([bb43678](https://github.com/VahidAlizadeh/NexQ/commit/bb4367827a94a53632aea3c59cd6da44f1353e8a))
* **tray:** add notification toasts for meeting start/stop with rate limiting ([f17650e](https://github.com/VahidAlizadeh/NexQ/commit/f17650ef1b19330ae320d965545d68d03d583ec1))
* **tray:** add state-aware menu builder and click handler ([f890022](https://github.com/VahidAlizadeh/NexQ/commit/f89002280ea5ee88ddd6f9e3f213d067ee4b6602))
* **tray:** add tray settings to config store with persistence ([6ccc721](https://github.com/VahidAlizadeh/NexQ/commit/6ccc7211ac0f161b0f8311b3c0c0188faffb86b4))
* **tray:** add TrayManager core with tooltip formatting and timer management ([ad59c35](https://github.com/VahidAlizadeh/NexQ/commit/ad59c35d1b370f7c6f9e0b11e8dd04c4faf08a54))
* **tray:** add TrayState enum and TypeScript types ([a42009e](https://github.com/VahidAlizadeh/NexQ/commit/a42009e9c7e85e760d8bc1eaf4e7f4373cdd7d1e))
* **tray:** add useTraySync hook, overlayHidden state, wire tray events in App ([65f32a7](https://github.com/VahidAlizadeh/NexQ/commit/65f32a716113f69a68a05f37b9b15ccb402d0c45))
* **tray:** implement stealth mode with overlay hide and capture stealth ([b09b6c7](https://github.com/VahidAlizadeh/NexQ/commit/b09b6c7cf79aecfdebcce7b72abc2bcfd6702787))
* **tray:** wire TrayManager into app setup, replace inline tray code ([d87d676](https://github.com/VahidAlizadeh/NexQ/commit/d87d676d5292c880aa99ea01b791435fc2f63f40))
* **types:** add in-person meeting mode types & enums (Task 1) ([15fdc6a](https://github.com/VahidAlizadeh/NexQ/commit/15fdc6a1352d4ccd9f3924154e37b4af6bd81b8d))
* **types:** add RagChunkInfo, expand StreamStartEvent and LogEntry, remove global ragTopK ([daae44d](https://github.com/VahidAlizadeh/NexQ/commit/daae44d5a768915bde728dca1cbf5626d910053e))
* **types:** expand StreamStartPayload with temperature, RAG metadata, transcript info ([bb4f6a5](https://github.com/VahidAlizadeh/NexQ/commit/bb4f6a5d85cb47840fb789c171424ee8947b6f8f))
* **ui:** add speaker color palette for in-person mode (Task 2) ([f7f5aa2](https://github.com/VahidAlizadeh/NexQ/commit/f7f5aa26eb735b8744beaf58b0f8fa3995e3fa2d))
* **ui:** add translation rendering with language badges to post-meeting transcript ([0fd3b53](https://github.com/VahidAlizadeh/NexQ/commit/0fd3b538832258210128f536605635871ec8390b))
* **ui:** add typeset controls + quote-style bookmarks to post-meeting view ([98678d7](https://github.com/VahidAlizadeh/NexQ/commit/98678d726ea9ce5545f9cb1a227b839d74833ad8))
* **ui:** create PostMeetingTranslationToolbar component ([cb0cb09](https://github.com/VahidAlizadeh/NexQ/commit/cb0cb09ec1cc457097e90700cdbf664e799ecb5a))
* **ui:** redesign speaker naming banner with merge support ([ea52fd6](https://github.com/VahidAlizadeh/NexQ/commit/ea52fd6d4450aa8ae4c18d9f761b10e96e503825))
* **ui:** replace hidden search overlay with always-visible search bar in past meeting transcript ([cbd8957](https://github.com/VahidAlizadeh/NexQ/commit/cbd8957c360fd6adb4a1a5bbf51df45fffbc2038))
* update meeting flow for audio mode, scenario, and new feature stores ([cab4c6d](https://github.com/VahidAlizadeh/NexQ/commit/cab4c6d00e2520874a154304600194b36683671d))
* **updater:** add Rust backend commands for check, download, install, restart ([82b31ab](https://github.com/VahidAlizadeh/NexQ/commit/82b31ab3491ad22af1addb2f1852f52de6041b79))
* **updater:** add signing public key ([3cf844e](https://github.com/VahidAlizadeh/NexQ/commit/3cf844e7e95bfc28dc264bcb95275170e7fe47b6))
* **updater:** add signing public key ([e6f3eb4](https://github.com/VahidAlizadeh/NexQ/commit/e6f3eb49a2ec8052455ae098d989d7761c06d700))
* **updater:** add signing public key ([3c7cb26](https://github.com/VahidAlizadeh/NexQ/commit/3c7cb2664dcbbd692ebb65eb16234735334b814e))
* **updater:** add TypeScript types, IPC wrappers, and event listeners ([0b03e1b](https://github.com/VahidAlizadeh/NexQ/commit/0b03e1b68a536c1beff3623b123a8ed3598e549a))
* **updater:** add UpdateDialog modal and UpdateToast components ([dc96f9f](https://github.com/VahidAlizadeh/NexQ/commit/dc96f9f46d794d65b4291e59259cc15c0a91889a))
* **updater:** add useUpdater hook with startup check, periodic check, skip version ([44bbced](https://github.com/VahidAlizadeh/NexQ/commit/44bbced0a69aec251b25d5ae5c70492adc566edf))
* **updater:** add Zustand store for update check and download state ([2ea917c](https://github.com/VahidAlizadeh/NexQ/commit/2ea917c88ebb8a9465ab6abe4c1936491315d41a))
* **updater:** wire UpdateDialog and UpdateToast into launcher window ([be5c85d](https://github.com/VahidAlizadeh/NexQ/commit/be5c85d221ad4d4c25cea6039da55013fc071592))
* visual quality pass — toast redesign, settings animations, gradient audio bars, button feedback (v1.18.0) ([c4306f1](https://github.com/VahidAlizadeh/NexQ/commit/c4306f1c628ec45c122fbaa02fcdc90c9c13118e))
* wire actual IPC persistence for speakers, bookmarks, actions, topics ([c2c978a](https://github.com/VahidAlizadeh/NexQ/commit/c2c978ac56449de318a0219778d159eecb1e35c9))
* wire MeetingSetupModal into launcher dashboard ([407ae55](https://github.com/VahidAlizadeh/NexQ/commit/407ae55f7312b3d6c02a7355941e2c99e1bc4de7))
# Changelog

All notable changes to NexQ will be documented in this file.

This changelog is automatically generated from [conventional commits](https://www.conventionalcommits.org/).
