// Sort and filter controls above the local model list. The choice is remembered (configStore).

import { SORT_KEYS, SORT_LABELS, isDefaultPrefs, languageCodes } from "../lib/modelPicker";
import { languageNames } from "./ModelDetails";
import type { LocalSTTModelInfo, ModelAvailability, ModelPickerPrefs, ModelSortKey } from "../lib/types";

const selectClass =
  "rounded-md border border-border/40 bg-background px-1.5 py-1 text-meta text-foreground focus:outline-none focus-visible:ring-1 focus-visible:ring-primary";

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
  const codes = languageCodes(models);
  const names = languageNames(codes);
  const languages = codes
    .map((code, i) => ({ code, name: names[i] }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // A remembered language that no model in this list covers still has to show as chosen.
  if (prefs.language !== "any" && prefs.language !== "multilingual" && !codes.includes(prefs.language)) {
    languages.push({ code: prefs.language, name: languageNames([prefs.language])[0] });
  }
  const filtered = !isDefaultPrefs({ ...prefs, sort: "recommended" });

  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5" role="group" aria-label="Sort and filter models">
      <label className="flex items-center gap-1 text-meta text-muted-foreground">
        Sort
        <select
          className={selectClass}
          value={prefs.sort}
          onChange={(e) => onChange({ sort: e.target.value as ModelSortKey })}
        >
          {SORT_KEYS.map((key) => (
            <option key={key} value={key}>
              {SORT_LABELS[key]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1 text-meta text-muted-foreground">
        Language
        <select className={selectClass} value={prefs.language} onChange={(e) => onChange({ language: e.target.value })}>
          <option value="any">Any</option>
          <option value="multilingual">Multilingual</option>
          {languages.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1 text-meta text-muted-foreground">
        Use
        <select
          className={selectClass}
          value={prefs.availability}
          onChange={(e) => onChange({ availability: e.target.value as ModelAvailability })}
        >
          <option value="all">Live and Files only</option>
          <option value="live">Live</option>
          <option value="files">Files only</option>
        </select>
      </label>
      <label className="flex items-center gap-1 text-meta text-muted-foreground">
        <input
          type="checkbox"
          checked={prefs.downloadedOnly}
          onChange={(e) => onChange({ downloadedOnly: e.target.checked })}
        />
        Downloaded only
      </label>
      {filtered && (
        <span className="text-meta text-muted-foreground" role="status">
          {shown === 0 ? "No model matches" : `${shown} shown`}
          {" · "}
          <button
            type="button"
            className="underline decoration-dotted underline-offset-2 hover:text-foreground"
            onClick={() => onChange({ language: "any", availability: "all", downloadedOnly: false })}
          >
            Clear filters
          </button>
        </span>
      )}
    </div>
  );
}
