// Review only (see sweepStub.ts). Imported first by main.tsx so the stub is in place before any
// other module reads the Tauri bridge. In a release build the condition is false and this is empty.
import { installSweepStub } from "./sweepStub";
import { getLanguage, setLanguage } from "../i18n";

if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("stub")) {
  installSweepStub();
  const lang = new URLSearchParams(window.location.search).get("lang");
  if (lang) {
    // The saved language only knows the real ones, and the config load sets it after it finishes:
    // keep the review language on top (a no-op while it already is).
    window.setInterval(() => {
      if (getLanguage() !== lang) void setLanguage(lang);
    }, 250);
  }
}
