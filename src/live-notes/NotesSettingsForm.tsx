import type { NotetakerSettings } from "../lib/types";
import { Segmented, Select, SettingRow, Switch } from "../ui";
import { useT } from "../i18n";
import { ModelField } from "../models/ModelField";

export const CAP_CHOICES = [30000, 60000, 120000, 240000, 500000];

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1000) {
    const k = n / 1000;
    return `${k < 10 ? k.toFixed(1).replace(/\.0$/, "") : Math.round(k)}k`;
  }
  return String(n);
}

const LANGUAGE_CODES = ["meeting", "en", "es", "fr", "de", "it", "pt", "nl", "ja", "ko", "zh", "ar", "hi"] as const;

/** Every notes setting, in one place (the panel's dialog and the Settings page share it). */
export function NotesSettingsForm({
  settings,
  onChange,
}: {
  settings: NotetakerSettings;
  onChange: (patch: Partial<NotetakerSettings>) => void;
}) {
  const t = useT("settings");
  const caps = CAP_CHOICES.includes(settings.cap) ? CAP_CHOICES : [...CAP_CHOICES, settings.cap].sort((a, b) => a - b);
  return (
    <div className="flex flex-col divide-y divide-border/20">
      <SettingRow
        label={t("liveNotes.enabled.label")}
        description={t("liveNotes.enabled.description")}
        help={{ body: t("liveNotes.enabled.help"), defaultValue: t("common:off") }}
      >
        <Switch checked={settings.enabled} onChange={(enabled) => onChange({ enabled })} aria-label={t("liveNotes.enabled.label")} />
      </SettingRow>
      {settings.enabled && (
        <SettingRow label={t("liveNotes.scope.label")} help={{ body: t("liveNotes.scope.help"), defaultValue: t("liveNotes.scope.meeting") }}>
          <Segmented
            label={t("liveNotes.scope.label")}
            value={settings.scope}
            onChange={(scope) => onChange({ scope })}
            options={[
              { value: "meeting", label: t("liveNotes.scope.meeting") },
              { value: "every", label: t("liveNotes.scope.every") },
            ]}
          />
        </SettingRow>
      )}
      <SettingRow
        label={t("liveNotes.updates.label")}
        description={t("liveNotes.updates.description")}
        help={{ body: t("liveNotes.updates.help"), defaultValue: t("liveNotes.updates.automatic") }}
      >
        <Segmented
          label={t("liveNotes.updates.label")}
          value={settings.update_mode}
          onChange={(update_mode) => onChange({ update_mode })}
          options={[
            { value: "automatic", label: t("liveNotes.updates.automatic") },
            { value: "manual", label: t("liveNotes.updates.manual") },
          ]}
        />
      </SettingRow>
      <SettingRow label={t("liveNotes.detail.label")} help={{ body: t("liveNotes.detail.help"), defaultValue: t("liveNotes.detail.standard") }}>
        <Segmented
          label={t("liveNotes.detail.label")}
          value={settings.detail}
          onChange={(detail) => onChange({ detail })}
          options={[
            { value: "brief", label: t("liveNotes.detail.brief") },
            { value: "standard", label: t("liveNotes.detail.standard") },
            { value: "detailed", label: t("liveNotes.detail.detailed") },
          ]}
        />
      </SettingRow>
      <SettingRow label={t("liveNotes.language.label")} help={{ body: t("liveNotes.language.help"), defaultValue: t("liveNotes.languages.meeting") }}>
        <Select
          label={t("liveNotes.language.label")}
          className="w-52"
          value={settings.language}
          onChange={(language) => onChange({ language })}
          options={LANGUAGE_CODES.map((value) => ({ value, label: t(`liveNotes.languages.${value}`) }))}
        />
      </SettingRow>
      <SettingRow label={t("liveNotes.model.label")} help={{ term: "llm", body: t("liveNotes.model.help"), defaultValue: t("liveNotes.model.default") }} layout="stacked">
        <ModelField value={{ provider: settings.provider, model: settings.model, effort: settings.effort }} onChange={(c) => onChange(c)} />
      </SettingRow>
      <SettingRow
        label={t("liveNotes.cap.label")}
        description={t("liveNotes.cap.notesDescription")}
        help={{ term: "tokens", body: t("liveNotes.cap.help"), defaultValue: t("liveNotes.cap.tokens", { amount: "120k" }) }}
      >
        <Select
          label={t("liveNotes.cap.label")}
          className="w-40"
          value={String(settings.cap)}
          onChange={(v) => onChange({ cap: Number(v) })}
          options={caps.map((c) => ({ value: String(c), label: t("liveNotes.cap.tokens", { amount: formatTokens(c) }) }))}
        />
      </SettingRow>
      <SettingRow
        label={t("liveNotes.colors.label")}
        description={t("liveNotes.colors.description")}
        help={{ body: t("liveNotes.colors.help"), defaultValue: t("common:on") }}
      >
        <Switch checked={settings.colors} onChange={(colors) => onChange({ colors })} aria-label={t("liveNotes.colors.label")} />
      </SettingRow>
    </div>
  );
}
