import { useEffect, useMemo, useState } from "react";
import { getVoicePasteSupport, listAudioDevices, listImportProviders, listWorkspaces, prepareVoicePaste } from "../lib/ipc";
import { backendTextNow } from "../lib/backendMessage";
import { sttLanguageOptions } from "../lib/sttLanguages";
import { isMacPlatform } from "../lib/shortcutLabel";
import type { AudioDeviceList, ImportProviderOption, VoicePasteSupport, WorkspaceSummary } from "../lib/types";
import { intlLocale, useLanguage, useT } from "../i18n";
import { Button, Notice, Segmented, Select, SettingRow, Switch, type SelectOption } from "../ui";
import { useConfigStore } from "../stores/configStore";
import { MAX_INSTRUCTIONS, useVoiceStore } from "../stores/voiceStore";
import { optionKey, providerDetail } from "../launcher/import/importForm";
import { SettingsSection } from "./SettingsSection";
import { ShortcutLinkRow } from "./ShortcutLinkRow";
import { openSettingsTab } from "./settingsNav";

/** "" in a select: follow the meetings' choice (language, microphone) or pick the best (engine). */
const SAME = "";

/** Pasting needs a step from the person (a desktop that asks, a macOS permission). */
function PasteSetup() {
  const t = useT("voice");
  const [support, setSupport] = useState<VoicePasteSupport | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => getVoicePasteSupport().then(setSupport).catch(() => {});
  useEffect(() => {
    void refresh();
  }, []);
  if (!support) return null;
  if (support.needs_accessibility) {
    return <Notice tone="warning" text={t("settings.paste.accessibility")} />;
  }
  if (support.method === "native" || (support.method !== "none" && support.granted)) {
    return support.method === "portal" ? <Notice tone="info" text={t("settings.paste.portalReady")} /> : null;
  }
  if (support.method === "none") {
    return <Notice tone="warning" text={t("settings.paste.noWay")} help={t("settings.paste.noWayHelp")} />;
  }
  return (
    <Notice
      tone="info"
      text={error ?? t("settings.paste.portalAsk")}
      actions={
        <Button
          size="sm"
          variant="primary"
          disabled={asking}
          onClick={() => {
            setAsking(true);
            setError(null);
            prepareVoicePaste()
              .then(() => refresh())
              .catch((e) => setError(backendTextNow(e)))
              .finally(() => setAsking(false));
          }}
        >
          {t("settings.paste.allow")}
        </Button>
      }
    />
  );
}

/** Settings > Voice: dictation into any app, and spoken questions to the AI. */
export function VoiceSettings() {
  const t = useT("voice");
  const s = useVoiceStore((st) => st.settings);
  const update = useVoiceStore((st) => st.update);
  const llmModel = useConfigStore((st) => st.llmModel);
  const llmProvider = useConfigStore((st) => st.llmProvider);
  const meetingLanguage = useConfigStore((st) => st.sttLanguage);
  const uiLanguage = useLanguage();
  const [providers, setProviders] = useState<ImportProviderOption[] | null>(null);
  const [devices, setDevices] = useState<AudioDeviceList["inputs"]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);

  useEffect(() => {
    void useVoiceStore.getState().load();
    listAudioDevices()
      .then((d) => setDevices(d.inputs))
      .catch(() => {});
    listWorkspaces()
      .then((list) => setWorkspaces(list.filter((w) => !w.archived)))
      .catch(() => {});
  }, []);

  // What can transcribe, for the language a take is in.
  const language = s.language || meetingLanguage || "auto";
  useEffect(() => {
    let gone = false;
    listImportProviders(language)
      .then((list) => !gone && setProviders(list))
      .catch(() => !gone && setProviders([]));
    return () => {
      gone = true;
    };
  }, [language]);

  const languages = useMemo(() => sttLanguageOptions(intlLocale(uiLanguage)), [uiLanguage]);
  const languageOptions: SelectOption[] = useMemo(() => [{ value: SAME, label: t("settings.sameAsMeetings") }, ...languages], [languages, t]);

  const best = providers?.find((p) => p.is_default && p.available) ?? providers?.find((p) => p.available);
  const engineOptions: SelectOption[] = useMemo(
    () => [
      { value: SAME, label: best ? t("settings.engine.best", { name: best.label }) : t("settings.engine.bestNone") },
      ...(providers ?? []).map((p) => ({ value: optionKey(p), label: p.label, description: providerDetail(p), disabled: !p.available })),
    ],
    [providers, best, t],
  );
  const engineValue = s.provider ? optionKey(s.provider) : SAME;
  const noEngine = providers !== null && !providers.some((p) => p.available);

  const micOptions: SelectOption[] = useMemo(
    () => [{ value: SAME, label: t("settings.sameAsMeetings") }, ...devices.map((d) => ({ value: d.id, label: d.name }))],
    [devices, t],
  );

  const workspaceOptions: SelectOption[] = useMemo(
    () => workspaces.map((w) => ({ value: w.is_default ? SAME : w.id, label: w.is_default ? t("settings.ask.defaultWorkspace", { name: w.name }) : w.name })),
    [workspaces, t],
  );
  const workspaceValue = workspaces.some((w) => !w.is_default && w.id === s.ask_options.workspace_id) ? s.ask_options.workspace_id : SAME;

  const on = t("settings.on");
  const off = t("settings.off");
  const pasteKeys = isMacPlatform() ? "⌘V" : "Ctrl+V";
  const model = llmModel || llmProvider;

  return (
    <div className="grid grid-cols-1 items-start gap-6 2xl:grid-cols-2">
      <div className="flex flex-col gap-6">
        <SettingsSection title={t("settings.dictation.title")} description={t("settings.dictation.description")}>
          <SettingRow label={t("settings.dictation.enable")} help={{ body: t("settings.dictation.enableHelp"), defaultValue: off }}>
            <Switch checked={s.dictation} onChange={(v) => update({ dictation: v })} aria-label={t("settings.dictation.enable")} />
          </SettingRow>
          <ShortcutLinkRow id="dictate" label={t("settings.shortcut")} />
          <SettingRow label={t("settings.trigger.label")} help={{ body: t("settings.trigger.help"), defaultValue: t("settings.trigger.toggle") }} disabled={!s.dictation && !s.ask}>
            <Segmented
              label={t("settings.trigger.label")}
              value={s.trigger}
              onChange={(v) => update({ trigger: v })}
              options={[
                { value: "toggle", label: t("settings.trigger.toggle") },
                { value: "hold", label: t("settings.trigger.hold") },
              ]}
            />
          </SettingRow>
          <SettingRow
            label={t("settings.delivery.label")}
            description={s.paste ? t("settings.delivery.pasteNote") : t("settings.delivery.copyNote", { keys: pasteKeys })}
            help={{ body: t("settings.delivery.help"), defaultValue: t("settings.delivery.paste") }}
            disabled={!s.dictation}
          >
            <Segmented
              label={t("settings.delivery.label")}
              value={s.paste ? "paste" : "copy"}
              onChange={(v) => update({ paste: v === "paste" })}
              options={[
                { value: "paste", label: t("settings.delivery.paste") },
                { value: "copy", label: t("settings.delivery.copy") },
              ]}
            />
          </SettingRow>
          <SettingRow label={t("settings.pill.label")} description={t("settings.pill.description")} help={{ body: t("settings.pill.help"), defaultValue: on }} disabled={!s.dictation}>
            <Switch checked={s.pill_always} onChange={(v) => update({ pill_always: v })} aria-label={t("settings.pill.label")} disabled={!s.dictation} />
          </SettingRow>
          {s.dictation && s.paste && (
            <div className="py-3">
              <PasteSetup />
            </div>
          )}
        </SettingsSection>

        <SettingsSection title={t("settings.speech.title")} description={t("settings.speech.description")}>
          <SettingRow
            label={t("settings.engine.label")}
            description={noEngine ? undefined : t("settings.engine.description")}
            disabledReason={noEngine ? t("settings.engine.none") : undefined}
            help={{ body: t("settings.engine.help"), defaultValue: t("settings.engine.bestShort") }}
            layout="stacked"
          >
            {(ids) => (
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  label={t("settings.engine.label")}
                  value={engineValue}
                  onChange={(v) => {
                    const chosen = providers?.find((p) => optionKey(p) === v);
                    update({ provider: chosen ? { id: chosen.id, model: chosen.model } : null });
                  }}
                  options={engineOptions}
                  describedBy={ids.describedBy}
                  className="w-[min(100%,26rem)]"
                />
                {noEngine && (
                  <Button size="sm" variant="quiet" onClick={() => openSettingsTab("stt")}>
                    {t("settings.engine.setUp")}
                  </Button>
                )}
              </div>
            )}
          </SettingRow>
          <SettingRow label={t("settings.language.label")} help={{ body: t("settings.language.help"), defaultValue: t("settings.sameAsMeetings") }}>
            <Select label={t("settings.language.label")} value={s.language} onChange={(v) => update({ language: v })} options={languageOptions} filterable className="w-56" />
          </SettingRow>
          <SettingRow label={t("settings.microphone.label")} help={{ body: t("settings.microphone.help"), defaultValue: t("settings.sameAsMeetings") }}>
            <Select label={t("settings.microphone.label")} value={micOptions.some((o) => o.value === s.microphone) ? s.microphone : SAME} onChange={(v) => update({ microphone: v })} options={micOptions} className="w-56" />
          </SettingRow>
          <SettingRow label={t("settings.sounds.label")} help={{ body: t("settings.sounds.help"), defaultValue: on }}>
            <Switch checked={s.sounds} onChange={(v) => update({ sounds: v })} aria-label={t("settings.sounds.label")} />
          </SettingRow>
        </SettingsSection>
      </div>

      <SettingsSection title={t("settings.ask.title")} description={t("settings.ask.description")}>
        <SettingRow label={t("settings.ask.enable")} help={{ body: t("settings.ask.enableHelp"), defaultValue: off }}>
          <Switch checked={s.ask} onChange={(v) => update({ ask: v })} aria-label={t("settings.ask.enable")} />
        </SettingRow>
        <ShortcutLinkRow id="voiceAsk" label={t("settings.shortcut")} />
        <SettingRow
          label={t("settings.ask.model")}
          description={model ? t("settings.ask.modelIs", { model }) : t("settings.ask.modelNone")}
          help={{ body: t("settings.ask.modelHelp") }}
        >
          <Button size="sm" variant="quiet" onClick={() => openSettingsTab("llm")}>
            {t("settings.ask.changeModel")}
          </Button>
        </SettingRow>
        <SettingRow label={t("settings.ask.documents")} description={t("settings.ask.documentsNote")} help={{ body: t("settings.ask.documentsHelp"), defaultValue: on }} disabled={!s.ask}>
          <Switch checked={s.ask_options.use_documents} onChange={(v) => update({ ask_options: { use_documents: v } })} aria-label={t("settings.ask.documents")} disabled={!s.ask} />
        </SettingRow>
        <SettingRow label={t("settings.ask.workspace")} help={{ body: t("settings.ask.workspaceHelp") }} disabled={!s.ask || !s.ask_options.use_documents}>
          <Select
            label={t("settings.ask.workspace")}
            value={workspaceValue}
            onChange={(v) => update({ ask_options: { workspace_id: v } })}
            options={workspaceOptions}
            disabled={!s.ask || !s.ask_options.use_documents || workspaceOptions.length === 0}
            className="w-56"
          />
        </SettingRow>
        <SettingRow label={t("settings.ask.length")} help={{ body: t("settings.ask.lengthHelp"), defaultValue: t("settings.ask.brief") }} disabled={!s.ask}>
          <Segmented
            label={t("settings.ask.length")}
            value={s.ask_options.length}
            onChange={(v) => update({ ask_options: { length: v } })}
            options={[
              { value: "brief", label: t("settings.ask.brief") },
              { value: "detailed", label: t("settings.ask.detailed") },
            ]}
          />
        </SettingRow>
        <SettingRow label={t("settings.ask.instructions")} description={t("settings.ask.instructionsNote")} help={{ body: t("settings.ask.instructionsHelp") }} layout="stacked" disabled={!s.ask}>
          {(ids) => (
            <InstructionsBox id={ids.controlId} describedBy={ids.describedBy} value={s.ask_options.instructions} disabled={!s.ask} onSave={(v) => update({ ask_options: { instructions: v } })} />
          )}
        </SettingRow>
      </SettingsSection>
    </div>
  );
}

/** The instructions, saved when the box loses the focus (not on every key). */
function InstructionsBox({ id, describedBy, value, disabled, onSave }: { id: string; describedBy?: string; value: string; disabled: boolean; onSave: (v: string) => void }) {
  const t = useT("voice");
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className="flex flex-col gap-1">
      <textarea
        id={id}
        aria-describedby={describedBy}
        value={draft}
        disabled={disabled}
        maxLength={MAX_INSTRUCTIONS}
        rows={3}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== value && onSave(draft)}
        placeholder={t("settings.ask.instructionsPlaceholder")}
        className="ui-focus w-full resize-y rounded-lg border border-border bg-background/60 px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/70 disabled:opacity-60"
      />
      <span className="self-end text-[11px] tabular-nums text-muted-foreground">
        {draft.length} / {MAX_INSTRUCTIONS}
      </span>
    </div>
  );
}
