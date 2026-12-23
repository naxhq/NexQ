; Plainer wording than Tauri's stock "kill it". {{product_name}} is filled in at run
; time by the CheckIfAppIsRunning macro. Included after Tauri's language file.
!pragma warning push
!pragma warning disable 6030
LangString appRunning ${LANG_ENGLISH} "{{product_name}} is still open. Close it, then run this installer again."
LangString appRunningOkKill ${LANG_ENGLISH} "{{product_name}} is open.$\nClick OK to close it and continue."
LangString noPermissionToCloseApp ${LANG_ENGLISH} "{{product_name}} is running as administrator. Close it yourself, then run this installer again."
LangString failedToKillApp ${LANG_ENGLISH} "Couldn't close {{product_name}}. Please close it yourself, then try again."
LangString webview2Downloading ${LANG_ENGLISH} "Downloading WebView2, which ${PRODUCTNAME} needs to run..."
LangString webview2AbortError ${LANG_ENGLISH} "Couldn't install WebView2. Check your internet connection, then run this installer again."
LangString unableToUninstall ${LANG_ENGLISH} "Couldn't uninstall ${PRODUCTNAME}. Close it if it's open, then try again."
LangString deleteAppData ${LANG_ENGLISH} "Also delete my meetings, recordings, settings and API keys"
LangString ^Extract ${LANG_ENGLISH} "Copying "
LangString ^OutputFolder ${LANG_ENGLISH} "Preparing "
!pragma warning pop
