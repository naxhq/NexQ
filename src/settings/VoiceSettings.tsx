import { useEffect, useMemo, useState } from "react";
import { getVoicePasteSupport, listAudioDevices, listImportProviders, listWorkspaces, prepareVoicePaste } from "../lib/ipc";
import { backendTextNow } from "../lib/backendMessage";
import { sttLanguageOptions } from "../lib/sttLanguages";
import { isMacPlatform } from "../lib/shortcutLabel";
import type { AudioDeviceList, ImportProviderOption, VoicePasteSupport, VoicePillPosition, WorkspaceSummary } from "../lib/types";
import { intlLocale, useLanguage, useT } from "../i18n";
import { Button, Notice, Segmented, Select, SettingRow, Switch, Tooltip, type SelectOption } from "../ui";
import { cn } from "../lib/utils";
import { useConfigStore } from "../stores/configStore";
import { MAX_INSTRUCTIONS, PILL_POSITIONS, useVoiceStore } from "../stores/voiceStore";
import { optionKey, providerDetail, providerReason } from "../launcher/import/importForm";
import { SettingsSection } from "./SettingsSection";
import { ShortcutLinkRow } from "./ShortcutLinkRow";
import { openSettingsTab } from "./settingsNav";

/** "" in a select: follow the meetings' choice (language, microphone) or pick the best (engine). */
const SAME = "";

/**
 * Where the pill sits: a small screen with the six places it can go, the chosen one showing the pill.
 * A radio group: the arrow keys move the choice, like the screen's own directions.
 */
function PositionPicker({ value, onChange, disabled }: { value: VoicePillPosition; onChange: (v: VoicePillPosition) => void; disabled?: boolean }) {
  const t = useT("voice");
  const move = (from: VoicePillPosition, key: string): VoicePillPosition | null => {
    const i = PILL_POSITIONS.indexOf(from);
    const [row, col] = [Math.floor(i / 3), i % 3];
    const next =
      key === "ArrowLeft" ? [row, Math.max(0, col - 1)] : key === "ArrowRight" ? [row, Math.min(2, col + 1)] : key === "ArrowUp" ? [0, col] : key === "ArrowDown" ? [1, col] : null;
    return next ? PILL_POSITIONS[next[0] * 3 + next[1]] : null;
  };
  return (
    <div
      role="radiogroup"
      aria-label={t("settings.position.group")}
      aria-disabled={disabled || undefined}
      className={cn(
        "relative h-[68px] w-[108px] shrink-0 rounded-lg border border-border bg-muted/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]",
        disabled && "opacity-50",
      )}
    >
      {PILL_POSITIONS.map((p) => {
        const [vertical, horizontal] = p.split("_");
        const chosen = p === value;
        const name = t(`settings.position.${p}`);
        return (
          <Tooltip key={p} content={name} disabled={disabled}>
            <button
              type="button"
              role="radio"
              aria-checked={chosen}
              aria-label={name}
              tabIndex={chosen ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(p)}
              onKeyDown={(e) => {
                const next = move(p, e.key);
                if (!next) return;
                e.preventDefault();
                onChange(next);
                (e.currentTarget.parentElement?.querySelector(`[data-spot="${next}"]`) as HTMLElement | null)?.focus();
              }}
              data-spot={p}
              className={cn(
                "group absolute flex h-6 w-8 items-center justify-center rounded-md outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/60",
                vertical === "top" ? "top-1" : "bottom-1",
                horizontal === "left" ? "left-1" : horizontal === "right" ? "right-1" : "left-1/2 -translate-x-1/2",
                !disabled && !chosen && "hover:bg-foreground/[0.06]",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "block rounded-full transition-all duration-150",
                  chosen ? "h-2 w-5 bg-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.18)]" : "h-1 w-1 bg-muted-foreground/50 group-hover:bg-foreground/70",
                )}
              />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Pasting needs a step from the person (a desktop that asks, a macOS permission). */
function PasteSetup({ support, onRefresh }: { support: VoicePasteSupport | null; onRefresh: () => void }) {
  const t = useT("voice");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
              .then(() => onRefresh())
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
  const [pasteSupport, setPasteSupport] = useState<VoicePasteSupport | null>(null);

  const refreshPasteSupport = () => {
    void getVoicePasteSupport().then(setPasteSupport).catch(() => {});
  };

  useEffect(() => {
    void useVoiceStore.getState().load();
    refreshPasteSupport();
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
  const selectedProvider = useMemo(() => {
    if (!s.provider || !providers) return null;
    const targetKey = optionKey(s.provider);
    return providers.find((p) => optionKey(p) === targetKey) ?? providers.find((p) => p.id === s.provider!.id) ?? null;
  }, [s.provider, providers]);
  const engineValue = selectedProvider ? optionKey(selectedProvider) : SAME;
  const engineReason = selectedProvider && !selectedProvider.available ? providerReason(selectedProvider) : null;
  const noEngine = providers !== null && !providers.some((p) => p.available);
  const needsEngineSetup = noEngine || Boolean(engineReason);
  const gnomeWayland = Boolean(pasteSupport?.gnome_wayland);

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
          <SettingRow
            label={t("settings.position.label")}
            description={t("settings.position.description")}
            help={{ body: t("settings.position.help"), defaultValue: t("settings.position.bottom_center") }}
            disabled={!s.dictation || gnomeWayland}
          >
            <PositionPicker value={s.pill_position} onChange={(v) => update({ pill_position: v })} disabled={!s.dictation || gnomeWayland} />
          </SettingRow>
          {s.dictation && gnomeWayland && (
            <div className="py-2">
              <Notice tone="info" text={t("settings.position.gnomeWaylandNote")} />
            </div>
          )}
          {s.dictation && s.paste && (
            <div className="py-3">
              <PasteSetup support={pasteSupport} onRefresh={refreshPasteSupport} />
            </div>
          )}
        </SettingsSection>

        <SettingsSection title={t("settings.speech.title")} description={t("settings.speech.description")}>
          <SettingRow
            label={t("settings.engine.label")}
            description={noEngine ? undefined : (engineReason ?? t("settings.engine.description"))}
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
                {needsEngineSetup && (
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
        <SettingRow label={t("settings.ask.nameFirst")} description={t("settings.ask.nameFirstNote")} help={{ body: t("settings.ask.nameFirstHelp"), defaultValue: on }} disabled={!s.ask}>
          <Switch checked={s.ask_options.name_first} onChange={(v) => update({ ask_options: { name_first: v } })} aria-label={t("settings.ask.nameFirst")} disabled={!s.ask} />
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
