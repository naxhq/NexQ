// Review-only page: index.html?view=settings-harness&tab=general, dev builds only (main.tsx
// guards the import with import.meta.env.DEV). It shows the real Settings screen in a plain
// browser with every Tauri call answered by an empty stub, so each tab can be screenshotted.
//   &lang=en-XA  pseudo-locale (+40% text)      &modal=1  the small modal layout

import { useEffect, useState } from "react";
import { SettingsOverlay } from "./SettingsOverlay";
import { useMeetingStore } from "../stores/meetingStore";
import { setLanguage } from "../i18n";

type Internals = {
  invoke: (cmd: string, args?: unknown) => Promise<unknown>;
  transformCallback: (cb: unknown) => number;
  unregisterCallback: (id: number) => void;
  metadata: unknown;
};

function installStub() {
  const w = window as unknown as { __TAURI_INTERNALS__?: Internals };
  if (w.__TAURI_INTERNALS__) return;
  let cb = 0;
  w.__TAURI_INTERNALS__ = {
    invoke: async (cmd) => {
      if (/^plugin:event\|listen/.test(cmd)) return 0;
      if (/^(list_|get_.*s$)/.test(cmd)) return [];
      return null;
    },
    transformCallback: () => ++cb,
    unregisterCallback: () => {},
    metadata: { currentWindow: { label: "launcher" }, currentWebview: { label: "launcher", windowLabel: "launcher" } },
  };
}
installStub();

export default function SettingsHarness() {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get("tab");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    useMeetingStore.setState({ settingsTab: tab });
    void setLanguage(params.get("lang") ?? "en").then(() => setReady(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!ready) return null;
  return (
    <div style={{ height: "100vh" }} className="bg-background text-foreground">
      <SettingsOverlay isModal={params.get("modal") === "1"} />
    </div>
  );
}
