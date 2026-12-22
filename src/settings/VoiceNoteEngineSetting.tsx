import { useEffect, useState } from "react";
import { useConfigStore } from "../stores/configStore";
import { listImportProviders, voiceNoteDefaultEngine } from "../lib/ipc";
import { BEST_LOCAL_ENGINE, meetingEngine } from "../lib/voiceNoteEngine";
import { backendTextNow, type BackendMessage } from "../lib/backendMessage";
import { optionKey, providerDetail, providerReason, uploadTargets } from "../launcher/import/importForm";
import type { ImportProviderOption, VoiceNoteEngine } from "../lib/types";
import { useT } from "../i18n";
import { Select, SettingRow } from "../ui";
import { SettingsSection } from "./SettingsSection";

/** The value of "Same as your meetings" in the list (no engine saved). */
const SAME_AS_MEETINGS = "";
const BEST_LOCAL = optionKey({ id: BEST_LOCAL_ENGINE, model: null });

/** What "Same as your meetings" uses right now, or why it can use nothing. */
type Resolved = { engine: VoiceNoteEngine } | { error: string } | null;

/**
 * Settings > STT Providers > Voice notes: the engine that transcribes a voice note. By default the
 * one that transcribes the person in meetings; the line under it says where the audio goes.
 * `refreshKey`: changes when a key or a model on the page does, so both are read again.
 */
export function VoiceNoteEngineSetting({ refreshKey = "" }: { refreshKey?: string }) {
  const t = useT("settings-stt");
  const engine = useConfigStore((s) => s.voiceNoteEngine);
  const setEngine = useConfigStore((s) => s.setVoiceNoteEngine);
  // The language notes are heard in: the person's own side of a meeting.
  const language = useConfigStore((s) => s.meetingAudioConfig?.you?.language || s.sttLanguage || "auto");
  const you = useConfigStore((s) => s.meetingAudioConfig?.you);
  const sttProvider = useConfigStore((s) => s.sttProvider);
  const activeModels = useConfigStore((s) => s.activeModelPerEngine);
  const meeting = meetingEngine(you, sttProvider, activeModels);
  const [options, setOptions] = useState<ImportProviderOption[]>([]);
  const [resolved, setResolved] = useState<Resolved>(null);

  useEffect(() => {
    let cancelled = false;
    listImportProviders(language)
      .then((list) => !cancelled && setOptions(Array.isArray(list) ? list : []))
      .catch(() => !cancelled && setOptions([]));
    return () => {
      cancelled = true;
    };
  }, [language, refreshKey]);

  useEffect(() => {
    let cancelled = false;
    setResolved(null);
    voiceNoteDefaultEngine(meeting, language)
      .then((found) => !cancelled && found && setResolved({ engine: found }))
      .catch((error) => !cancelled && setResolved({ error: backendTextNow(error as BackendMessage) }));
    return () => {
      cancelled = true;
    };
    // `meeting` is a new object on every render: its two parts say when it changed.
  }, [meeting?.id, meeting?.model, language, refreshKey]);

  // A service is matched by id: its model is whatever is set for it now.
  const chosen = engine ? options.find((o) => o.id === engine.id && (!o.local || o.model === engine.model)) : undefined;
  const value = engine ? optionKey(chosen ?? engine) : SAME_AS_MEETINGS;
  const now = resolved && ("engine" in resolved ? t("voiceNote.usesNow", { name: resolved.engine.name }) : resolved.error);
  // Where the audio goes, said only once it is known.
  const goes = (uploads: boolean, names: string) => (uploads ? t("voiceNote.sentTo", { names }) : t("voiceNote.staysHere"));
  const privacy = !engine
    ? resolved && ("engine" in resolved ? goes(resolved.engine.uploads, resolved.engine.name) : resolved.error)
    : engine.id === BEST_LOCAL_ENGINE
      ? t("voiceNote.staysHere")
      : chosen && goes(chosen.uploads, uploadTargets([chosen]));
  const items = [
    { value: SAME_AS_MEETINGS, label: t("voiceNote.sameAsMeetings"), description: now ?? undefined },
    { value: BEST_LOCAL, label: t("voiceNote.bestLocal"), description: t("voiceNote.bestLocalDetail") },
    ...options.map((o) => ({
      value: optionKey(o),
      label: o.label,
      description: providerReason(o) ?? providerDetail(o),
      // The saved engine stays listed even when it can't be used now, so the list shows what is chosen.
      disabled: !o.available && optionKey(o) !== value,
    })),
  ];

  return (
    <SettingsSection title={t("voiceNote.title")} description={t("voiceNote.description")}>
      <SettingRow
        label={t("voiceNote.engine")}
        help={{ body: t("voiceNote.help") }}
        description={privacy || undefined}
      >
        {(ids) => (
          <Select
            label={t("voiceNote.engine")}
            value={value}
            describedBy={ids.describedBy}
            onChange={(key) => {
              const picked = key === BEST_LOCAL ? { id: BEST_LOCAL_ENGINE, model: null } : options.find((o) => optionKey(o) === key);
              setEngine(picked ? { id: picked.id, model: picked.model ?? null } : null);
            }}
            options={items}
          />
        )}
      </SettingRow>
    </SettingsSection>
  );
}
