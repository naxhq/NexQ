import { useEffect } from "react";
import { useLiveNotesStore } from "../stores/liveNotesStore";
import { useLiveBriefStore } from "../stores/liveBriefStore";
import { NotesSettingsForm } from "../live-notes/NotesSettingsForm";
import { BriefSettingsForm } from "../live-brief/BriefSettingsForm";
import { useT } from "../i18n";
import { SettingsSection } from "./SettingsSection";

/** Settings for the two meeting helpers that run beside live answers. */
export function LiveNotesSettings() {
  const t = useT("settings");
  const notes = useLiveNotesStore((s) => s.settings);
  const brief = useLiveBriefStore((s) => s.settings);

  useEffect(() => {
    const offs: Array<() => void> = [];
    let gone = false;
    const keep = (p: Promise<() => void>) => void p.then((u) => (gone ? u() : offs.push(u))).catch(() => {});
    keep(useLiveNotesStore.getState().watchSettings());
    keep(useLiveBriefStore.getState().watchSettings());
    return () => {
      gone = true;
      offs.forEach((u) => u());
    };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <SettingsSection title={t("liveNotes.notesTitle")} description={t("liveNotes.notesDescription")}>
        {notes && <NotesSettingsForm settings={notes} onChange={(p) => void useLiveNotesStore.getState().patchSettings(p)} />}
      </SettingsSection>
      <SettingsSection title={t("liveNotes.briefTitle")} description={t("liveNotes.briefDescription")}>
        {brief && <BriefSettingsForm settings={brief} onChange={(p) => void useLiveBriefStore.getState().patchSettings(p)} />}
      </SettingsSection>
    </div>
  );
}
