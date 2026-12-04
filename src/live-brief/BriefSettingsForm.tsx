import type { BriefSettings } from "../lib/types";
import { Select, SettingRow } from "../ui";
import { useT } from "../i18n";
import { ModelField } from "../models/ModelField";
import { formatTokens } from "../live-notes/NotesSettingsForm";

export const BRIEF_CAP_CHOICES = [30000, 60000, 120000, 240000];

/** Every brief setting (the panel's dialog and the Settings page share it). */
export function BriefSettingsForm({ settings, onChange }: { settings: BriefSettings; onChange: (patch: Partial<BriefSettings>) => void }) {
  const t = useT("settings");
  const caps = BRIEF_CAP_CHOICES.includes(settings.cap) ? BRIEF_CAP_CHOICES : [...BRIEF_CAP_CHOICES, settings.cap].sort((a, b) => a - b);
  return (
    <div className="flex flex-col divide-y divide-border/20">
      <SettingRow label={t("liveNotes.model.label")} help={{ term: "llm", body: t("liveNotes.briefModel.help"), defaultValue: t("liveNotes.model.default") }} layout="stacked">
        <ModelField value={{ provider: settings.provider, model: settings.model, effort: settings.effort }} onChange={(c) => onChange(c)} />
      </SettingRow>
      <SettingRow
        label={t("liveNotes.cap.label")}
        description={t("liveNotes.cap.briefDescription")}
        help={{ term: "tokens", body: t("liveNotes.cap.briefHelp"), defaultValue: t("liveNotes.cap.tokens", { amount: "120k" }) }}
      >
        <Select
          label={t("liveNotes.cap.label")}
          className="w-40"
          value={String(settings.cap)}
          onChange={(v) => onChange({ cap: Number(v) })}
          options={caps.map((c) => ({ value: String(c), label: t("liveNotes.cap.tokens", { amount: formatTokens(c) }) }))}
        />
      </SettingRow>
    </div>
  );
}
