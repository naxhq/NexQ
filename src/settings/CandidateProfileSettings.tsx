import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useT } from "../i18n";
import { EMPTY_CANDIDATE_PROFILE, INTERVIEW_STAGES, readInterviewStage, type CandidateProfile } from "../lib/candidateProfile";
import { useScenarioStore } from "../stores/scenarioStore";
import { Button, IconButton, Select, SettingRow } from "../ui";
import { SettingsSection } from "./SettingsSection";

const fields = Object.keys(EMPTY_CANDIDATE_PROFILE) as Array<keyof CandidateProfile>;
const fieldClass = "ui-field ui-focus w-full rounded-md px-2.5 py-1.5 ui-body";

export function CandidateProfileSettings() {
  const t = useT("settings");
  const profiles = useScenarioStore((state) => state.candidateProfiles);
  const save = useScenarioStore((state) => state.setCandidateProfiles);
  const { profile, presets, activeId } = profiles;
  const [name, setName] = useState("");

  function editProfile(profile: CandidateProfile) {
    save({ ...profiles, profile, presets: presets.map((preset) =>
      preset.id === activeId ? { ...preset, profile } : preset,
    ) });
  }

  function saveNamedProfile() {
    const label = name.trim();
    if (!label) return;
    const id = crypto.randomUUID();
    save({ ...profiles, presets: [...presets, { id, name: label, profile }], activeId: id });
    setName("");
  }

  function removeProfile(id: string) {
    save({
      ...profiles,
      ...(activeId === id && { activeId: null, profile: EMPTY_CANDIDATE_PROFILE }),
      presets: presets.filter((preset) => preset.id !== id),
    });
  }

  return (
    <SettingsSection>
      <SettingRow label={t("candidateProfile.interviewStage")} help={{ body: t("candidateProfile.stageHelp") }}>
        <Select
          label={t("candidateProfile.interviewStage")}
          value={readInterviewStage(profiles.interviewStage)}
          onChange={(value) => save({ ...profiles, interviewStage: readInterviewStage(value) })}
          options={INTERVIEW_STAGES.map((stage) => ({ value: stage, label: t(`candidateProfile.stages.${stage}`) }))}
        />
      </SettingRow>
      <SettingRow label={t("candidateProfile.name")} help={{ body: t("candidateProfile.presetHelp") }}>
        {({ controlId }) => (
          <form className="flex items-center gap-2" onSubmit={(event) => {
            event.preventDefault();
            saveNamedProfile();
          }}>
            <input id={controlId} className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
            <Button type="submit" size="sm" disabled={!name.trim()}>{t("candidateProfile.save")}</Button>
          </form>
        )}
      </SettingRow>
      {presets.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("candidateProfile.title")}>
          {presets.map((preset) => (
            <li key={preset.id} className="flex items-center gap-1">
              <Button size="sm" variant={preset.id === activeId ? "primary" : "quiet"} aria-pressed={preset.id === activeId}
                onClick={() => save({ ...profiles, profile: preset.profile, activeId: preset.id })}>
                {preset.name}
              </Button>
              <IconButton aria-label={t("candidateProfile.remove", { name: preset.name })} onClick={() => removeProfile(preset.id)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <SettingRow label={t("candidateProfile.details")} description={t("candidateProfile.hint")}
        help={{ body: t("candidateProfile.detailsHelp") }} layout="stacked">
        <div className="grid gap-3 md:grid-cols-2">
          {fields.map((field) => {
            const multiline = field === "resume" || field === "vacancy";
            const props = {
              className: fieldClass,
              value: profile[field],
              maxLength: multiline ? 3000 : 500,
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => editProfile({
                ...profile, [field]: event.target.value,
              }),
            };
            return (
              <label key={field} className={multiline ? "ui-body md:col-span-2" : "ui-body"}>
                {t(`candidateProfile.${field}`)}
                {multiline ? <textarea {...props} rows={4} /> : <input {...props} />}
              </label>
            );
          })}
        </div>
        <Button size="sm" className="mt-3" onClick={() => save({ ...profiles, profile: EMPTY_CANDIDATE_PROFILE, activeId: null })}>
          {t("candidateProfile.clear")}
        </Button>
      </SettingRow>
    </SettingsSection>
  );
}
