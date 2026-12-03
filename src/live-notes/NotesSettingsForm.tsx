import type { NotetakerSettings } from "../lib/types";
import { Segmented, Select, Switch } from "../ui";
import { ModelField } from "../models/ModelField";
import i18n, { formatNumber, useT } from "../i18n";

export const CAP_CHOICES = [30000, 60000, 120000, 240000, 500000];

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return i18n.t("liveNotes:tokens.million", { n: formatNumber(n / 1_000_000, { maximumFractionDigits: 1 }) });
  if (n >= 1000) {
    const k = n / 1000;
    return i18n.t("liveNotes:tokens.thousand", { n: formatNumber(k < 10 ? k : Math.round(k), { maximumFractionDigits: 1 }) });
  }
  return formatNumber(n);
}

const LANGUAGE_CODES = ["meeting", "en", "es", "fr", "de", "it", "pt", "nl", "ja", "ko", "zh", "ar", "hi"];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="ui-section">{label}</div>
      {children}
    </div>
  );
}

/** Every notes setting, in one place (the panel's dialog and the Settings page share it). */
export function NotesSettingsForm({
  settings,
  onChange,
}: {
  settings: NotetakerSettings;
  onChange: (patch: Partial<NotetakerSettings>) => void;
}) {
  const t = useT("liveNotes");
  const caps = CAP_CHOICES.includes(settings.cap) ? CAP_CHOICES : [...CAP_CHOICES, settings.cap].sort((a, b) => a - b);
  return (
    <div className="flex flex-col gap-4">
      <Switch
        checked={settings.enabled}
        onChange={(enabled) => onChange({ enabled })}
        label={t("settings.takeNotes")}
        description={t("settings.takeNotesHint")}
      />
      {settings.enabled && (
        <Field label={t("settings.turnOnFor")}>
          <Segmented
            label={t("settings.turnOnFor")}
            value={settings.scope}
            onChange={(scope) => onChange({ scope })}
            options={[
              { value: "meeting", label: t("scope.meeting") },
              { value: "every", label: t("scope.every") },
            ]}
          />
        </Field>
      )}
      <Field label={t("settings.updates")}>
        <Segmented
          label={t("settings.updates")}
          value={settings.update_mode}
          onChange={(update_mode) => onChange({ update_mode })}
          options={[
            { value: "automatic", label: t("settings.updatesAutomatic") },
            { value: "manual", label: t("settings.updatesManual") },
          ]}
        />
        <p className="ui-meta text-muted-foreground">{t("settings.updatesHint")}</p>
      </Field>
      <Field label={t("settings.detail")}>
        <Segmented
          label={t("settings.detail")}
          value={settings.detail}
          onChange={(detail) => onChange({ detail })}
          options={[
            { value: "brief", label: t("settings.detailBrief") },
            { value: "standard", label: t("settings.detailStandard") },
            { value: "detailed", label: t("settings.detailDetailed") },
          ]}
        />
      </Field>
      <Field label={t("settings.language")}>
        <Select
          label={t("settings.language")}
          value={settings.language}
          onChange={(language) => onChange({ language })}
          options={LANGUAGE_CODES.map((value) => ({ value, label: t(`languages.${value}`) }))}
        />
      </Field>
      <Field label={t("settings.model")}>
        <ModelField
          value={{ provider: settings.provider, model: settings.model, effort: settings.effort }}
          onChange={(c) => onChange(c)}
        />
      </Field>
      <Field label={t("settings.limit")}>
        <Select
          label={t("settings.limit")}
          value={String(settings.cap)}
          onChange={(v) => onChange({ cap: Number(v) })}
          options={caps.map((c) => ({ value: String(c), label: t("tokens.amount", { amount: formatTokens(c) }) }))}
        />
        <p className="ui-meta text-muted-foreground">{t("settings.limitHint")}</p>
      </Field>
      <Switch
        checked={settings.colors}
        onChange={(colors) => onChange({ colors })}
        label={t("settings.colours")}
        description={t("settings.coloursHint")}
      />
    </div>
  );
}
