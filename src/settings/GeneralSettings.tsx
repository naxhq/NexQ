import { useCallback, useEffect } from "react";
import { MEETING_RESERVE_LOCAL_PROVIDERS, MEETING_RESERVE_PROVIDERS, meetingReserveUrl, useConfigStore } from "../stores/configStore";
import { FolderOpen, Sun, Moon, Monitor } from "lucide-react";
import type { ThemeMode, AutoExportFormat } from "../lib/types";
import { LLM_LABELS } from "../lib/llmLabels";
import { normalizeUiLanguage } from "../lib/uiLanguage";
import { StealthSettings } from "./StealthSettings";
import { MeetingDetectionSettings } from "./MeetingDetectionSettings";
import { NetworkSettings } from "./NetworkSettings";
import { RetentionSettings } from "./RetentionSettings";
import { SettingsSection } from "./SettingsSection";
import { resetWindowPositions } from "../lib/windowReset";
import { LANGUAGES, useT } from "../i18n";
import { isLinuxPlatform } from "../lib/shortcutLabel";
import { Button, Segmented, Select, SettingRow, Switch } from "../ui";
import { TruncatedText } from "../ui/TruncatedText";

/** General > Language: English by default, the others are previews you opt into. Switching needs no restart. */
export function LanguageSetting() {
  const t = useT("settings");
  const uiLanguage = useConfigStore((s) => s.uiLanguage);
  const setUiLanguage = useConfigStore((s) => s.setUiLanguage);
  return (
    <SettingRow
      label={t("general.language.label")}
      description={t("general.language.description")}
      help={{ body: t("general.language.help"), defaultValue: "English" }}
    >
      <Select
        label={t("general.language.label")}
        className="w-52"
        value={normalizeUiLanguage(uiLanguage)}
        onChange={(code) => setUiLanguage(normalizeUiLanguage(code))}
        options={[
          { value: "auto", label: t("general.language.followRecognition") },
          ...LANGUAGES.map((l) => ({ value: l.code, label: l.preview ? t("general.language.preview", { name: l.name }) : l.name })),
        ]}
      />
    </SettingRow>
  );
}

const EXPORT_FORMATS: AutoExportFormat[] = ["markdown", "srt", "vtt", "json"];
const RESERVE_INPUT = "w-full rounded-lg border border-border/50 bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20";

function MeetingAiReserveSettings() {
  const t = useT("settings");
  const reserve = useConfigStore((s) => s.meetingAiReserve);
  const setReserve = useConfigStore((s) => s.setMeetingAiReserve);
  return (
    <>
      <SettingRow label={t("general.aiReserve.label")} help={{ body: t("general.aiReserve.help"), defaultValue: t("common:off") }}>
        <Select
          label={t("general.aiReserve.label")}
          className="w-52"
          value={reserve?.provider ?? "off"}
          onChange={(value) => {
            const provider = MEETING_RESERVE_PROVIDERS.find((option) => option === value);
            setReserve(provider ? { provider, model: "" } : null);
          }}
          options={[
            { value: "off", label: t("common:off") },
            ...MEETING_RESERVE_PROVIDERS.map((provider) => ({ value: provider, label: LLM_LABELS[provider] })),
          ]}
        />
      </SettingRow>
      {reserve && (
        <SettingRow label={t("general.aiReserve.model")} help={{ body: t("general.aiReserve.modelHelp") }} layout="stacked">
          {({ controlId }) => (
            <input id={controlId} key={`${reserve.provider}/${reserve.model}`}
              defaultValue={reserve.model} className={RESERVE_INPUT} spellCheck={false}
              onBlur={(e) => {
                if (e.target.value.trim() !== reserve.model) setReserve({ ...reserve, model: e.target.value });
              }}
            />
          )}
        </SettingRow>
      )}
      {reserve && MEETING_RESERVE_LOCAL_PROVIDERS.includes(reserve.provider) && (
        <SettingRow label={t("general.aiReserve.url")} help={{ body: t("general.aiReserve.urlHelp") }} layout="stacked">
          {({ controlId }) => (
            <input id={controlId} key={reserve.base_url} defaultValue={reserve.base_url}
              placeholder="http://127.0.0.1:8080/v1" className={RESERVE_INPUT} spellCheck={false} autoComplete="off"
              onChange={(e) => e.currentTarget.setCustomValidity("")}
              onBlur={(e) => {
                const text = e.currentTarget.value.trim();
                const endpoint = meetingReserveUrl(text);
                if (text && !endpoint) {
                  e.currentTarget.setCustomValidity(t("general.aiReserve.invalidUrl"));
                  e.currentTarget.reportValidity();
                  return;
                }
                if (endpoint !== reserve.base_url) setReserve({ ...reserve, base_url: endpoint });
              }}
            />
          )}
        </SettingRow>
      )}
    </>
  );
}

export function GeneralSettings() {
  const t = useT("settings");
  const theme = useConfigStore((s) => s.theme);
  const setTheme = useConfigStore((s) => s.setTheme);
  const autoSummary = useConfigStore((s) => s.autoSummary);
  const requireAiBeforeMeeting = useConfigStore((s) => s.requireAiBeforeMeeting);
  const setRequireAiBeforeMeeting = useConfigStore((s) => s.setRequireAiBeforeMeeting);
  const setAutoSummary = useConfigStore((s) => s.setAutoSummary);
  const aiTitles = useConfigStore((s) => s.aiTitles);
  const setAiTitles = useConfigStore((s) => s.setAiTitles);
  const autoExport = useConfigStore((s) => s.autoExport);
  const setAutoExport = useConfigStore((s) => s.setAutoExport);
  const startOnLogin = useConfigStore((s) => s.startOnLogin);
  const setStartOnLogin = useConfigStore((s) => s.setStartOnLogin);
  const dataDirectory = useConfigStore((s) => s.dataDirectory);
  const overlayOpacity = useConfigStore((s) => s.overlayOpacity);
  const setOverlayOpacity = useConfigStore((s) => s.setOverlayOpacity);

  const pickExportFolder = useConfigStore((s) => s.pickExportFolder);

  // the folder is kept by the backend: ask it what it holds whenever this page opens
  useEffect(() => {
    void useConfigStore.getState().refreshExportFolder();
  }, []);

  const handlePickExportFolder = useCallback(() => pickExportFolder(), [pickExportFolder]);

  const toggleExportFormat = useCallback((format: AutoExportFormat) => {
    const current = useConfigStore.getState().autoExport.formats;
    const next = current.includes(format) ? current.filter((f) => f !== format) : [...current, format];
    useConfigStore.getState().setAutoExport({ formats: next });
  }, []);

  const handleChangeDataDir = useCallback(async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({ directory: true, title: t("general.dataDir.pickerTitle") });
      if (selected && typeof selected === "string") {
        useConfigStore.getState().setDataDirectory(selected);
      }
    } catch (err) {
      console.error("Failed to open directory picker:", err);
    }
  }, [t]);

  const themeOptions: { value: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { value: "dark", label: t("general.theme.dark"), icon: <Moon className="h-3.5 w-3.5" aria-hidden /> },
    { value: "light", label: t("general.theme.light"), icon: <Sun className="h-3.5 w-3.5" aria-hidden /> },
    { value: "system", label: t("general.theme.system"), icon: <Monitor className="h-3.5 w-3.5" aria-hidden /> },
  ];

  const exportNeedsSetup = !autoExport.folder || autoExport.formats.length === 0;

  return (
    <div className="space-y-6">
      <SettingsSection>
        <LanguageSetting />
        <SettingRow
          label={t("general.theme.label")}
          description={t("general.theme.description")}
          help={{ body: t("general.theme.help"), defaultValue: t("general.theme.dark") }}
        >
          <Segmented
            label={t("general.theme.label")}
            value={theme}
            onChange={setTheme}
            options={themeOptions.map((o) => ({
              value: o.value,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  {o.icon}
                  {o.label}
                </span>
              ),
              ariaLabel: o.label,
            }))}
          />
        </SettingRow>
      </SettingsSection>

      <StealthSettings />

      <MeetingDetectionSettings />

      <NetworkSettings />

      <SettingsSection title={t("general.behavior.title")}>
        <SettingRow label={t("general.requireAi.label")} help={{ body: t("general.requireAi.description"), defaultValue: t("common:off") }}>
          <Switch checked={requireAiBeforeMeeting} onChange={setRequireAiBeforeMeeting} aria-label={t("general.requireAi.label")} />
        </SettingRow>
        {requireAiBeforeMeeting && <MeetingAiReserveSettings />}
        <SettingRow
          label={t("general.autoSummary.label")}
          description={t("general.autoSummary.description")}
          help={{ body: t("general.autoSummary.help"), defaultValue: t("common:on") }}
        >
          <Switch checked={autoSummary} onChange={setAutoSummary} aria-label={t("general.autoSummary.label")} />
        </SettingRow>

        <SettingRow
          label={t("general.aiTitles.label")}
          description={t("general.aiTitles.description")}
          help={{ body: t("general.aiTitles.help"), defaultValue: t("common:on") }}
        >
          <Switch checked={aiTitles} onChange={setAiTitles} aria-label={t("general.aiTitles.label")} />
        </SettingRow>

        <SettingRow
          label={t("general.startOnLogin.label")}
          description={t("general.startOnLogin.description")}
          help={{ body: t(isLinuxPlatform() ? "general.startOnLogin.helpLinux" : "general.startOnLogin.help"), defaultValue: t("common:off") }}
        >
          <Switch checked={startOnLogin} onChange={setStartOnLogin} aria-label={t("general.startOnLogin.label")} />
        </SettingRow>
      </SettingsSection>

      <SettingsSection title={t("general.export.title")}>
        <SettingRow
          label={t("general.export.label")}
          description={t("general.export.description")}
          help={{ body: t("general.export.help"), defaultValue: t("common:off") }}
        >
          <Switch
            checked={autoExport.enabled}
            onChange={(enabled) => setAutoExport({ enabled })}
            aria-label={t("general.export.label")}
          />
        </SettingRow>
        {autoExport.enabled && (
          <>
            <SettingRow
              label={t("general.export.folder.label")}
              description={exportNeedsSetup && !autoExport.folder ? <span className="text-warning/80">{t("general.export.folder.choose")}</span> : undefined}
              help={{ body: t("general.export.folder.help") }}
              layout="stacked"
            >
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 rounded-lg border border-border/50 bg-secondary/30 px-3.5 py-2">
                  <TruncatedText as="p" text={autoExport.folder || t("general.export.folder.none")} className="text-xs text-muted-foreground" />
                </div>
                <Button size="md" onClick={handlePickExportFolder}>
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden />
                  {t("general.export.folder.pick")}
                </Button>
              </div>
            </SettingRow>
            <SettingRow
              label={t("general.export.formats.label")}
              description={autoExport.folder && autoExport.formats.length === 0 ? <span className="text-warning/80">{t("general.export.formats.pickOne")}</span> : undefined}
              help={{ body: t("general.export.formats.help"), defaultValue: t("general.export.formats.default") }}
              layout="stacked"
            >
              <div className="flex flex-wrap gap-2" role="group" aria-label={t("general.export.formats.groupLabel")}>
                {EXPORT_FORMATS.map((id) => {
                  const on = autoExport.formats.includes(id);
                  return (
                    <Button key={id} size="sm" variant={on ? "primary" : "quiet"} aria-pressed={on} onClick={() => toggleExportFormat(id)}>
                      {t(`general.export.formats.names.${id}`)}
                    </Button>
                  );
                })}
              </div>
            </SettingRow>
          </>
        )}
      </SettingsSection>

      <p className="rounded-xl border border-info/20 bg-info/5 px-5 py-3 text-xs text-info/80">{t("general.moved")}</p>

      <SettingsSection title={t("general.window.title")}>
        <SettingRow
          label={t("general.opacity.label")}
          description={t("general.opacity.description")}
          help={{ body: t("general.opacity.help"), defaultValue: "85%" }}
          layout="stacked"
        >
          {({ controlId }) => (
            <div>
              <div className="flex items-center gap-3">
                <input
                  id={controlId}
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.01}
                  value={overlayOpacity}
                  onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-secondary accent-primary"
                />
                <span className="w-10 shrink-0 text-right font-mono text-xs text-muted-foreground">{Math.round(overlayOpacity * 100)}%</span>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-meta text-muted-foreground/60">{t("general.opacity.transparent")}</span>
                <span className="text-meta text-muted-foreground/60">{t("general.opacity.solid")}</span>
              </div>
            </div>
          )}
        </SettingRow>

        <SettingRow
          label={t("general.positions.label")}
          description={t("general.positions.description")}
          help={{ body: t("general.positions.help") }}
        >
          <Button onClick={() => void resetWindowPositions("primary")}>{t("general.positions.reset")}</Button>
        </SettingRow>
      </SettingsSection>

      {/* How long recordings and transcripts are kept (next to where they are stored) */}
      <RetentionSettings />

      <SettingsSection title={t("general.dataDir.title")}>
        <SettingRow
          label={t("general.dataDir.label")}
          description={t("general.dataDir.description")}
          help={{ body: t("general.dataDir.help"), defaultValue: t("general.dataDir.default") }}
          layout="stacked"
        >
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 rounded-lg border border-border/50 bg-secondary/30 px-3.5 py-2">
              <TruncatedText as="p" text={dataDirectory || t("general.dataDir.default")} className="text-xs text-muted-foreground" />
            </div>
            <Button onClick={handleChangeDataDir}>
              <FolderOpen className="h-3.5 w-3.5" aria-hidden />
              {t("general.dataDir.change")}
            </Button>
          </div>
        </SettingRow>
      </SettingsSection>
    </div>
  );
}
