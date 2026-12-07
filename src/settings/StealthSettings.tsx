import { useEffect, useState } from "react";
import { useConfigStore } from "../stores/configStore";
import { showToast } from "../stores/toastStore";
import { getStealthSupport } from "../lib/ipc";
import { providerReadsImages } from "../lib/imageAttachments";
import { screenCaptureSupported } from "../lib/shortcutLabel";
import { useStealthSupported } from "../lib/stealthSupport";
import { useKeepOnTop } from "../hooks/useKeepOnTop";
import { useT } from "../i18n";
import { backendTextNow } from "../lib/backendMessage";
import { SettingRow, Switch } from "../ui";
import { SettingsSection } from "./SettingsSection";
import { ShortcutLinkRow } from "./ShortcutLinkRow";
import type { StealthSupport } from "../lib/types";

/**
 * Settings → General: stealth mode ("Hide from screen share") and Keep on top. The keys that go with them
 * (hide, Assist from any app, capture the screen into Ask) are edited on the Hotkeys page; a link row
 * here shows each key and opens it there.
 */
export function StealthSettings() {
  const t = useT("settings");
  const stealthMode = useConfigStore((s) => s.stealthMode);
  const setStealthMode = useConfigStore((s) => s.setStealthMode);
  const { on: keepOnTop, toggle: toggleKeepOnTop } = useKeepOnTop();
  const canReadImages = useConfigStore((s) => providerReadsImages(s.llmProvider));
  // The capture shortcut doesn't exist where capturing isn't supported: its key stays free there.
  const captureSupported = screenCaptureSupported();
  // The same for hiding from screen share: no shortcut where it doesn't work (Linux for now).
  const stealthKeySupported = useStealthSupported();

  const [support, setSupport] = useState<StealthSupport | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getStealthSupport().then(setSupport).catch(() => setSupport(null));
  }, []);

  const unsupported = support?.supported === false;
  const supportNote = support?.note ? (support.note_code ? backendTextNow({ code: support.note_code, params: {}, message: support.note }) : support.note) : null;

  const toggle = async () => {
    setBusy(true);
    try {
      await setStealthMode(!stealthMode);
    } catch (e) {
      showToast(t("stealth.toggleFailed", { error: e instanceof Error ? e.message : String(e) }), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsSection>
      <SettingRow
        label={t("stealth.hide.label")}
        description={t("stealth.hide.description")}
        help={{ term: "hideFromScreenShare", body: t("stealth.hide.help"), defaultValue: t("common:off") }}
        disabledReason={unsupported ? supportNote ?? t("stealth.hide.unsupported") : undefined}
      >
        <Switch checked={stealthMode} onChange={() => void toggle()} disabled={busy || unsupported} aria-label={t("stealth.hide.label")} />
      </SettingRow>

      <SettingRow
        label={t("stealth.keepOnTop.label")}
        description={t("stealth.keepOnTop.description")}
        help={{ body: t("stealth.keepOnTop.help"), defaultValue: t("common:on") }}
      >
        <Switch checked={keepOnTop} onChange={toggleKeepOnTop} aria-label={t("stealth.keepOnTop.label")} />
      </SettingRow>

      {/* The keys for these live on the Hotkeys page: one editor, a link here. */}
      {stealthKeySupported && <ShortcutLinkRow id="stealth" label={t("hotkeys.link.stealthLabel")} />}
      <ShortcutLinkRow id="assistAnyApp" />
      {captureSupported && <ShortcutLinkRow id="capture" note={!canReadImages ? t("hotkeys.capture.noImages") : undefined} />}

      {supportNote && !unsupported && <p className="ui-meta text-muted-foreground/70">{supportNote}</p>}
    </SettingsSection>
  );
}
