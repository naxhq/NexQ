// Noise preset settings: the audio environment of in-person meetings.

import { useConfigStore } from "../stores/configStore";
import { NOISE_PRESETS } from "../lib/scenarios";
import { useT } from "../i18n";
import { Select, SettingRow } from "../ui";
import { SettingsSection } from "./SettingsSection";

const NONE = "none";

export function NoisePresetSettings() {
  const t = useT("settings");
  const noisePreset = useConfigStore((s) => s.noisePreset);
  const setNoisePreset = useConfigStore((s) => s.setNoisePreset);

  const current = NOISE_PRESETS.find((p) => p.id === noisePreset) ?? null;
  const nameOf = (id: string, fallback: string) => t(`noise.presets.${id}.name`, { defaultValue: fallback });
  const descriptionOf = (id: string, fallback: string) => t(`noise.presets.${id}.description`, { defaultValue: fallback });

  return (
    <SettingsSection>
      <SettingRow
        label={t("noise.label")}
        description={t("noise.description")}
        help={{ body: t("noise.help"), defaultValue: t("noise.none.name") }}
      >
        <Select
          label={t("noise.label")}
          className="w-56"
          value={current ? current.id : NONE}
          onChange={(v) => setNoisePreset(v === NONE ? null : (v as typeof noisePreset))}
          options={[
            { value: NONE, label: t("noise.none.name"), description: t("noise.none.description") },
            ...NOISE_PRESETS.map((p) => ({ value: p.id, label: nameOf(p.id, p.name), description: descriptionOf(p.id, p.description) })),
          ]}
        />
      </SettingRow>

      <p className="ui-meta tabular-nums text-muted-foreground" aria-live="polite">
        {current
          ? t("noise.summary", {
              name: nameOf(current.id, current.name),
              vad: Math.round(current.vad_sensitivity * 100),
              gate: current.noise_gate_db,
            })
          : t("noise.none.description")}
      </p>
    </SettingsSection>
  );
}
