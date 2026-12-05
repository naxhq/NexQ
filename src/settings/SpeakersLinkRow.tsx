import { useT } from "../i18n";
import { Button, SettingRow } from "../ui";
import { openSettingsTab, SPEAKERS_CARD_ID } from "./settingsNav";

/**
 * Telling speakers apart is one setting for every engine now (Speakers & People, the Speakers card),
 * so the Deepgram card only points to it instead of keeping a switch of its own.
 */
export function SpeakersLinkRow() {
  const t = useT("models");
  return (
    <SettingRow
      label={t("stt.speakers.label")}
      description={t("stt.speakers.description")}
      help={{ term: "tellingSpeakersApart", body: t("stt.speakers.help") }}
    >
      <Button size="sm" variant="quiet" onClick={() => openSettingsTab("speakers", SPEAKERS_CARD_ID)}>
        {t("stt.speakers.open")}
      </Button>
    </SettingRow>
  );
}
