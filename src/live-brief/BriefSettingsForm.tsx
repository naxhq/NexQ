import type { BriefSettings } from "../lib/types";
import { Select } from "../ui";
import { useT } from "../i18n";
import { ModelField } from "../models/ModelField";
import { formatTokens } from "../live-notes/NotesSettingsForm";

export const BRIEF_CAP_CHOICES = [30000, 60000, 120000, 240000];

/** Every brief setting (the panel's dialog and the Settings page share it). */
export function BriefSettingsForm({ settings, onChange }: { settings: BriefSettings; onChange: (patch: Partial<BriefSettings>) => void }) {
  const t = useT("liveBrief");
  const caps = BRIEF_CAP_CHOICES.includes(settings.cap) ? BRIEF_CAP_CHOICES : [...BRIEF_CAP_CHOICES, settings.cap].sort((a, b) => a - b);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <div className="ui-section">{t("settings.model")}</div>
        <ModelField value={{ provider: settings.provider, model: settings.model, effort: settings.effort }} onChange={(c) => onChange(c)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="ui-section">{t("settings.limit")}</div>
        <Select
          label={t("settings.limit")}
          value={String(settings.cap)}
          onChange={(v) => onChange({ cap: Number(v) })}
          options={caps.map((c) => ({ value: String(c), label: t("settings.capOption", { amount: formatTokens(c) }) }))}
        />
        <p className="ui-meta text-muted-foreground">{t("settings.limitHint")}</p>
      </div>
    </div>
  );
}
