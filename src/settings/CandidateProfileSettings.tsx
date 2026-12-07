import { useState } from "react";
import { useT } from "../i18n";
import { EMPTY_CANDIDATE_PROFILE, INTERVIEW_STAGES, readInterviewStage, type CandidateProfile } from "../lib/candidateProfile";
import { useScenarioStore } from "../stores/scenarioStore";
import { Select } from "../ui";

const fields = Object.keys(EMPTY_CANDIDATE_PROFILE) as Array<keyof CandidateProfile>;
const fieldClass = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";

export function CandidateProfileSettings() {
  const t = useT("settings");
  const profiles = useScenarioStore((state) => state.candidateProfiles);
  const save = useScenarioStore((state) => state.setCandidateProfiles);
  const { profile, presets, activeId } = profiles;
  const [name, setName] = useState("");

  function update(profile: CandidateProfile) {
    save({ ...profiles, profile, presets: presets.map((preset) =>
      preset.id === activeId ? { ...preset, profile } : preset,
    ) });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t("candidateProfile.hint")}</p>
      <div className="flex items-center gap-3">
        <span className="text-sm">{t("candidateProfile.interviewStage")}</span>
        <Select
          label={t("candidateProfile.interviewStage")}
          value={readInterviewStage(profiles.interviewStage)}
          onChange={(value) => save({ ...profiles, interviewStage: readInterviewStage(value) })}
          options={INTERVIEW_STAGES.map((stage) => ({ value: stage, label: t(`candidateProfile.stages.${stage}`) }))}
        />
      </div>
      <form className="flex items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        const label = name.trim();
        if (!label) return;
        const id = crypto.randomUUID();
        save({ ...profiles, presets: [...presets, { id, name: label, profile }], activeId: id });
        setName("");
      }}>
        <label className="min-w-0 flex-1 text-sm">
          {t("candidateProfile.name")}
          <input className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
        </label>
        <button type="submit" className="rounded-lg bg-primary/15 px-3 py-2 text-sm text-primary disabled:opacity-40" disabled={!name.trim()}>
          {t("candidateProfile.save")}
        </button>
      </form>
      {presets.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <li key={preset.id} className="flex rounded-lg border border-border">
              <button type="button" className="px-3 py-1 text-sm aria-pressed:bg-primary/15" aria-pressed={preset.id === activeId}
                onClick={() => save({ ...profiles, profile: preset.profile, activeId: preset.id })}>
                {preset.name}
              </button>
              <button type="button" className="border-l border-border px-2 hover:text-destructive" aria-label={t("candidateProfile.remove", { name: preset.name })}
                onClick={() => save({ ...profiles, presets: presets.filter(({ id }) => id !== preset.id), activeId: activeId === preset.id ? null : activeId })}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {fields.map((field) => {
          const multiline = field === "resume" || field === "vacancy";
          const props = {
            className: fieldClass,
            value: profile[field],
            maxLength: multiline ? 3000 : 500,
            onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update({ ...profile, [field]: event.target.value }),
          };
          return (
            <label key={field} className={multiline ? "text-sm md:col-span-2" : "text-sm"}>
              {t(`candidateProfile.${field}`)}
              {multiline ? <textarea {...props} rows={4} /> : <input {...props} />}
            </label>
          );
        })}
      </div>
      <button type="button" className="rounded-lg border border-border px-3 py-2 text-sm" onClick={() => update(EMPTY_CANDIDATE_PROFILE)}>
        {t("candidateProfile.clear")}
      </button>
    </div>
  );
}
