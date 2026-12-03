import { useEffect, useState } from "react";
import { getVocabularyUsage } from "../lib/ipc";
import type { VocabularyUsage } from "../lib/types";
import { DEEPGRAM_MAX_KEYTERMS } from "../lib/vocabulary";
import { useT } from "../i18n";
import { Button, SettingRow, Tooltip } from "../ui";
import { openSettingsTab } from "./settingsNav";
import { VocabularyOverflowNotice } from "./VocabularyOverflowNotice";

/**
 * The Deepgram card has no word box of its own any more: the keyterms are the Vocabulary's first
 * terms. This row says how many go out and opens the Vocabulary.
 */
export function KeytermsFromVocabularyRow() {
  const t = useT("vocabulary");
  const [usage, setUsage] = useState<VocabularyUsage | null>(null);

  useEffect(() => {
    let gone = false;
    getVocabularyUsage(null)
      .then((u) => !gone && setUsage(u))
      .catch(() => !gone && setUsage(null));
    return () => {
      gone = true;
    };
  }, []);

  const text =
    usage && !usage.deepgram_model_supported
      ? t("keytermsRow.noModel")
      : usage
        ? t("keytermsRow.from", { count: usage.deepgram, max: DEEPGRAM_MAX_KEYTERMS })
        : t("keytermsRow.fromLoading", { max: DEEPGRAM_MAX_KEYTERMS });

  return (
    <div className="flex flex-col gap-2">
      <SettingRow label={t("keytermsRow.label")} help={{ term: "keyterm", body: t("keytermsRow.help") }} description={text}>
        <Tooltip content={t("keytermsRow.editHelp")}>
          <Button size="sm" variant="quiet" onClick={() => openSettingsTab("vocabulary")}>
            {t("keytermsRow.edit")}
          </Button>
        </Tooltip>
      </SettingRow>
      <VocabularyOverflowNotice />
    </div>
  );
}
