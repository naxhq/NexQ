// Sort and filter controls above the local model list. The choice is remembered (configStore).

import { SORT_KEYS, isDefaultPrefs, languageCodes, sortLabel } from "../lib/modelPicker";
import { intlLocale, useLanguage, useT } from "../i18n";
import { HelpTip, Select, Switch, Tooltip } from "../ui";
import { languageNames } from "./ModelDetails";
import type { LocalSTTModelInfo, ModelAvailability, ModelPickerPrefs, ModelSortKey } from "../lib/types";

/** A label with its help, and the control under it, in one cell of the toolbar. */
function Cell({ label, help, children }: { label: string; help: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1 text-meta text-muted-foreground" data-help-row="">
      <span>{label}</span>
      <HelpTip label={label} body={help} />
      {children}
    </div>
  );
}

export function ModelPickerToolbar({
  models,
  prefs,
  onChange,
  shown,
}: {
  /** Every model of the list (unfiltered), for the language choices. */
  models: LocalSTTModelInfo[];
  prefs: ModelPickerPrefs;
  onChange: (change: Partial<ModelPickerPrefs>) => void;
  /** How many models the current filters leave. */
  shown: number;
}) {
  const t = useT("models");
  const locale = intlLocale(useLanguage());
  const codes = languageCodes(models);
  const names = languageNames(codes, locale);
  const languages = codes
    .map((code, i) => ({ code, name: names[i] }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  // A remembered language that no model in this list covers still has to show as chosen.
  if (prefs.language !== "any" && prefs.language !== "multilingual" && !codes.includes(prefs.language)) {
    languages.push({ code: prefs.language, name: languageNames([prefs.language], locale)[0] });
  }
  const filtered = !isDefaultPrefs({ ...prefs, sort: "recommended" });

  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5" role="group" aria-label={t("toolbar.group")}>
      <Cell label={t("toolbar.sort")} help={t("toolbar.sortHelp")}>
        <Select
          label={t("toolbar.sort")}
          value={prefs.sort}
          onChange={(v) => onChange({ sort: v as ModelSortKey })}
          options={SORT_KEYS.map((key) => ({ value: key, label: sortLabel(key) }))}
        />
      </Cell>
      <Cell label={t("toolbar.language")} help={t("toolbar.languageHelp")}>
        <Select
          label={t("toolbar.language")}
          value={prefs.language}
          onChange={(v) => onChange({ language: v })}
          filterable
          options={[
            { value: "any", label: t("toolbar.any") },
            { value: "multilingual", label: t("toolbar.multilingual") },
            ...languages.map((lang) => ({ value: lang.code, label: lang.name })),
          ]}
        />
      </Cell>
      <Cell label={t("toolbar.use")} help={t("toolbar.useHelp")}>
        <Select
          label={t("toolbar.use")}
          value={prefs.availability}
          onChange={(v) => onChange({ availability: v as ModelAvailability })}
          options={[
            { value: "all", label: t("toolbar.all") },
            { value: "live", label: t("toolbar.live") },
            { value: "files", label: t("toolbar.files") },
          ]}
        />
      </Cell>
      <Cell label={t("toolbar.downloadedOnly")} help={t("toolbar.downloadedOnlyHelp")}>
        <Switch checked={prefs.downloadedOnly} onChange={(v) => onChange({ downloadedOnly: v })} aria-label={t("toolbar.downloadedOnly")} />
      </Cell>
      {filtered && (
        <span className="text-meta text-muted-foreground" role="status">
          {shown === 0 ? t("toolbar.noMatch") : t("toolbar.shown", { count: shown })}
          {" · "}
          <Tooltip content={t("toolbar.clearHelp")}>
            <button
              type="button"
              className="underline decoration-dotted underline-offset-2 hover:text-foreground"
              onClick={() => onChange({ language: "any", availability: "all", downloadedOnly: false })}
            >
              {t("toolbar.clear")}
            </button>
          </Tooltip>
        </span>
      )}
    </div>
  );
}
