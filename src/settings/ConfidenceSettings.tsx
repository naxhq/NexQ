// Confidence highlighting settings: toggle and threshold for low-confidence transcript words.

import { useConfigStore } from "../stores/configStore";
import { useT } from "../i18n";
import { SettingRow, Switch } from "../ui";
import { SettingsSection } from "./SettingsSection";

export function ConfidenceSettings() {
  const t = useT("settings");
  const confidenceHighlightEnabled = useConfigStore((s) => s.confidenceHighlightEnabled);
  const setConfidenceHighlightEnabled = useConfigStore((s) => s.setConfidenceHighlightEnabled);
  const confidenceThreshold = useConfigStore((s) => s.confidenceThreshold);
  const setConfidenceThreshold = useConfigStore((s) => s.setConfidenceThreshold);

  const thresholdPercent = Math.round(confidenceThreshold * 100);

  return (
    <SettingsSection title={t("confidence.title")}>
      <SettingRow
        label={t("confidence.enabled.label")}
        description={t("confidence.enabled.description")}
        help={{ body: t("confidence.enabled.help"), defaultValue: t("common:on") }}
      >
        <Switch checked={confidenceHighlightEnabled} onChange={setConfidenceHighlightEnabled} aria-label={t("confidence.enabled.label")} />
      </SettingRow>

      <SettingRow
        label={t("confidence.threshold.label")}
        description={t("confidence.threshold.description")}
        help={{ body: t("confidence.threshold.help"), defaultValue: "70%" }}
        disabled={!confidenceHighlightEnabled}
        disabledReason={confidenceHighlightEnabled ? undefined : t("confidence.threshold.disabledReason")}
        layout="stacked"
      >
        {({ controlId }) => (
          <div>
            <div className="flex items-center gap-3">
              <input
                id={controlId}
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={confidenceThreshold}
                onChange={(e) => setConfidenceThreshold(parseFloat(e.target.value))}
                disabled={!confidenceHighlightEnabled}
                className="w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
              />
              <span className="w-10 shrink-0 text-right text-sm font-semibold tabular-nums text-primary">{thresholdPercent}%</span>
            </div>
            <div className="mt-1.5 flex justify-between text-meta text-muted-foreground/60">
              <span>{t("confidence.threshold.never")}</span>
              <span>{t("confidence.threshold.half")}</span>
              <span>{t("confidence.threshold.always")}</span>
            </div>
          </div>
        )}
      </SettingRow>
    </SettingsSection>
  );
}
