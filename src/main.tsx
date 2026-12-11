import "./dev/sweepInstall";
import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { installFrontendLogging } from "./lib/logger";
import { registerAzureMaiSdk } from "./lib/azureMaiBridge";
import { loadScreen } from "./i18n/screens";

/** The saved UI language, for the small windows that run without the app's settings store. */
const followSavedLanguage = () => import("./i18n/followSavedLanguage").then((m) => m.followSavedLanguage());
import { installContextMenu } from "./ui/installContextMenu";
import { watchKeyboardLayout } from "./lib/keyboardLayout";

// Check if this window was opened as a detached DevLog view
const params = new URLSearchParams(window.location.search);
const view = params.get("view");

installFrontendLogging();
// No WebView menu in any window; the app draws its own (see ui/appContextMenu.ts).
installContextMenu();
// Shortcut labels follow the keyboard layout (a French keyboard prints Q where a US one prints A).
watchKeyboardLayout();

if (import.meta.env.DEV && view === "ui-gallery") {
  // Review page for the UI kit. Dev builds only: the branch is removed from release bundles.
  import("./ui/gallery").then(({ default: UiGallery }) => {
    ReactDOM.createRoot(document.getElementById("root")!).render(
      <React.StrictMode>
        <UiGallery />
      </React.StrictMode>
    );
  });
} else if (import.meta.env.DEV && view === "settings-harness") {
  // Review page: the Settings screen with stubbed Tauri calls, for screenshots. Dev builds only.
  loadScreen("settings", import("./settings/harness")).then(({ default: SettingsHarness }) => {
    ReactDOM.createRoot(document.getElementById("root")!).render(<SettingsHarness />);
  });
} else if (view === "meeting-prompt") {
  // Meeting detection prompt: its own tiny root, none of the app's hooks
  // (global shortcuts, config sync) run in this window.
  followSavedLanguage().then(() => loadScreen("meetingPrompt", import("./meeting-prompt/MeetingPrompt"))).then(({ MeetingPromptWindow }) => {
    ReactDOM.createRoot(document.getElementById("root")!).render(
      <React.StrictMode>
        <MeetingPromptWindow />
      </React.StrictMode>
    );
  });
} else if (view === "voice-pill") {
  // The dictation pill: its own tiny root, like the meeting prompt (no app hooks, no global keys).
  followSavedLanguage().then(() => loadScreen("voicePill", import("./voice/VoicePill"))).then(({ VoicePillWindow }) => {
    ReactDOM.createRoot(document.getElementById("root")!).render(
      <React.StrictMode>
        <VoicePillWindow />
      </React.StrictMode>
    );
  });
} else if (view === "voice-ask") {
  // The voice question window.
  followSavedLanguage().then(() => loadScreen("voiceAsk", import("./voice/VoiceAskWindow"))).then(({ VoiceAskWindow }) => {
    ReactDOM.createRoot(document.getElementById("root")!).render(
      <React.StrictMode>
        <VoiceAskWindow />
      </React.StrictMode>
    );
  });
} else if (view === "devlog") {
  // Render only the DevLog in this window — it subscribes to Tauri events
  // independently and reads from the shared devLogStore.
  import("./components/DevLogPanel").then(({ DevLogFullPage }) => {
    // The detached window also needs its own event subscription
    import("./hooks/useDevLog").then(({ useDevLog }) => {
      // Wrapper component that runs the useDevLog hook
      function DevLogWindow() {
        useDevLog();
        return <DevLogFullPage />;
      }
      ReactDOM.createRoot(document.getElementById("root")!).render(
        <React.StrictMode>
          <DevLogWindow />
        </React.StrictMode>
      );
    });
  });
} else {
  // Allow Rust to reach the launcher SDK before the user can start a meeting.
  void registerAzureMaiSdk().catch(() => console.warn("Azure MAI Streaming SDK registration failed"));
  // Loaded only here: the small windows above (the dictation pill stays open all day) never load the app.
  import("./App").then(({ default: App }) => {
    ReactDOM.createRoot(document.getElementById("root")!).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
  });
}
