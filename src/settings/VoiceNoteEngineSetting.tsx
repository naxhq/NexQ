import { useEffect, useState } from "react";
import { useConfigStore } from "../stores/configStore";
import { listImportProviders } from "../lib/ipc";
import { optionKey, providerDetail, providerReason, uploadTargets } from "../launcher/import/importForm";
import type { ImportProviderOption } from "../lib/types";
import { useT } from "../i18n";
import { Select, SettingRow } from "../ui";
import { SettingsSection } from "./SettingsSection";

/** The value of "the best model on this PC" in the list (no engine saved). */
const BEST_LOCAL = "";

/**
 * Settings > STT Providers > Voice notes: the engine that transcribes a voice note. By default the
 * best model on this PC, so the audio stays on it; a service is used only when picked here.
 */
export function VoiceNoteEngineSetting() {
  const t = useT("settings-stt");
  const engine = useConfigStore((s) => s.voiceNoteEngine);
  const setEngine = useConfigStore((s) => s.setVoiceNoteEngine);
  // The language notes are heard in: the person's own side of a meeting.
  const language = useConfigStore((s) => s.meetingAudioConfig?.you?.language || s.sttLanguage || "auto");
  const [options, setOptions] = useState<ImportProviderOption[]>([]);

  useEffect(() => {
    let cancelled = false;
    listImportProviders(language)
      .then((list) => !cancelled && setOptions(Array.isArray(list) ? list : []))
      .catch(() => !cancelled && setOptions([]));
    return () => {
      cancelled = true;
    };
  }, [language]);

  const value = engine ? optionKey(engine) : BEST_LOCAL;
  const chosen = engine ? options.find((o) => optionKey(o) === value) : undefined;
  const items = [
    { value: BEST_LOCAL, label: t("voiceNote.bestLocal"), description: t("voiceNote.bestLocalDetail") },
    ...options.map((o) => ({
      value: optionKey(o),
      label: o.label,
      description: providerReason(o) ?? providerDetail(o),
      // The saved engine stays listed even when it can't be used now, so the list shows what is chosen.
      disabled: !o.available && optionKey(o) !== value,
    })),
  ];

  return (
    <SettingsSection title={t("voiceNote.title")} description={t("voiceNote.description")}>
      <SettingRow
        label={t("voiceNote.engine")}
        help={{ body: t("voiceNote.help") }}
        description={chosen?.uploads ? t("voiceNote.sentTo", { names: uploadTargets([chosen]) }) : t("voiceNote.staysHere")}
      >
        {(ids) => (
          <Select
            label={t("voiceNote.engine")}
            value={value}
            describedBy={ids.describedBy}
            onChange={(key) => {
              const picked = options.find((o) => optionKey(o) === key);
              setEngine(picked ? { id: picked.id, model: picked.model ?? null } : null);
            }}
            options={items}
          />
        )}
      </SettingRow>
    </SettingsSection>
  );
}
