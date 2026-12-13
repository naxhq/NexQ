import { useConfigStore } from "../stores/configStore";
import { useMeetingScenarios, useScenarioStore } from "../stores/scenarioStore";
import { useEffect, useState } from "react";
import { isLinuxPlatform, isMacPlatform } from "../lib/shortcutLabel";
import { getMeetingDetectionSupport, requestMeetingDetectionPermission } from "../lib/ipc";
import { Segmented, Select, SettingRow, Switch, TruncatedText, type SegmentedOption } from "../ui";
import { MEETING_APPS } from "../lib/meetingApps";
import { defaultWorkspaceOf, useWorkspaceStore } from "../stores/workspaceStore";
import { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import { SettingsSection } from "./SettingsSection";
import type { AIScenario, AppPolicy, MeetingDetectionConfig, MeetingDetectionSupport } from "../lib/types";

const WINDOWS_SUPPORT: MeetingDetectionSupport = { available: true, reason: null, browser_tabs: true, browser_note: null };

/**
 * Whether detection works here. Windows: always. macOS and Linux: the backend
 * says (macOS 14 or later, PipeWire running; and whether browser tabs can be
 * recognized). `null` until it has answered. Asked again on every mount, so a
 * permission granted meanwhile shows.
 */
export function useMeetingDetectionSupport(mac = isMacPlatform(), linux = isLinuxPlatform()): MeetingDetectionSupport | null {
  const native = mac || linux;
  const [support, setSupport] = useState<MeetingDetectionSupport | null>(native ? null : WINDOWS_SUPPORT);
  useEffect(() => {
    if (!native) return;
    let live = true;
    const ask = () =>
      getMeetingDetectionSupport()
        .then((s) => live && setSupport(s))
        .catch(() => live && setSupport({ available: false, reason: null, browser_tabs: false, browser_note: null }));
    void ask();
    // macOS: a permission granted in System Settings shows when NexQ comes back.
    window.addEventListener("focus", ask);
    return () => {
      live = false;
      window.removeEventListener("focus", ask);
    };
  }, [native]);
  return support;
}

const DISMISS_SECS = [30, 60, 120, 0] as const;
const CHECK_SECS = [1, 2, 3, 5, 10] as const;

/** Settings → General: offer to start NexQ when a call app starts a meeting. */
export function MeetingDetectionSettings() {
  const t = useT("settings");
  const config = useConfigStore((s) => s.meetingDetection);
  const setConfig = useConfigStore((s) => s.setMeetingDetection);
  const update = (patch: Partial<MeetingDetectionConfig>) => setConfig({ ...config, ...patch });
  const scenarios = useMeetingScenarios();
  const startAs = useScenarioStore((s) => s.resolveScenario(config.default_scenario));
  const filedIn = defaultWorkspaceOf(useWorkspaceStore((s) => s.workspaces));
  const support = useMeetingDetectionSupport();
  const unsupported = !support?.available;
  const unsupportedReason =
    support?.reason === "macos_too_old"
      ? t("detection.unsupportedMacos")
      : support?.reason === "no_pipewire"
        ? t("detection.unsupportedPipewire")
        : support
          ? t("detection.unsupported")
          : undefined;

  const policyOptions: SegmentedOption<AppPolicy>[] = [
    { value: "ask", label: t("detection.policy.ask"), ariaLabel: t("detection.policy.ask") },
    { value: "auto", label: t("detection.policy.auto"), ariaLabel: t("detection.policy.autoAria") },
    { value: "off", label: t("detection.policy.off"), ariaLabel: t("detection.policy.off") },
  ];

  return (
    <SettingsSection>
      <SettingRow
        label={t("detection.enabled.label")}
        description={t("detection.enabled.description")}
        help={{ body: t("detection.enabled.help"), defaultValue: t("common:on") }}
        disabledReason={unsupported ? unsupportedReason : undefined}
      >
        <Switch
          checked={config.enabled && !unsupported}
          onChange={(on) => update({ enabled: on })}
          disabled={unsupported}
          aria-label={t("detection.enabled.label")}
        />
      </SettingRow>

      {!unsupported && config.enabled && (
        <>
          <SettingRow
            label={t("detection.apps.label")}
            description={t("detection.apps.description")}
            help={{ body: t("detection.apps.help") }}
            layout="stacked"
          >
            {support && !support.browser_tabs && (
              <p className="mb-2 text-xs text-muted-foreground" role="note">
                {t(support.browser_note === "macos_permission" ? "detection.browserTabs.mac" : "detection.browserTabs.wayland")}{" "}
                {support.browser_note === "macos_permission" && (
                  <button
                    type="button"
                    className="text-primary underline-offset-2 hover:underline"
                    onClick={() => void requestMeetingDetectionPermission()}
                  >
                    {t("detection.browserTabs.allow")}
                  </button>
                )}
              </p>
            )}
            <div className="grid grid-cols-1 gap-y-1.5" role="group" aria-label={t("detection.apps.groupLabel")}>
              {MEETING_APPS.map(({ id, label }) => (
                <div key={id} className="flex items-center justify-between gap-3">
                  <TruncatedText text={label} className="min-w-[8rem] max-w-[11rem] flex-1 text-xs text-foreground/85" />
                  <Segmented
                    label={label}
                    value={config.app_policies[id] ?? "off"}
                    onChange={(policy) => update({ app_policies: { ...config.app_policies, [id]: policy } })}
                    options={policyOptions}
                    className="ml-auto"
                  />
                </div>
              ))}
            </div>
          </SettingRow>

          <SettingRow
            label={t("detection.endWhenCallEnds.label")}
            description={t("detection.endWhenCallEnds.description")}
            help={{ body: t("detection.endWhenCallEnds.help"), defaultValue: t("common:off") }}
          >
            <Switch
              checked={config.end_when_call_ends}
              onChange={(on) => update({ end_when_call_ends: on })}
              aria-label={t("detection.endWhenCallEnds.label")}
            />
          </SettingRow>

          <SettingRow
            label={t("detection.startAs.label")}
            description={t("detection.startAs.description", { workspace: workspaceDisplayName(filedIn, t) })}
            help={{ body: t("detection.startAs.help") }}
          >
            <Select
              label={t("detection.startAs.label")}
              className="w-48"
              value={startAs}
              onChange={(v) => update({ default_scenario: v as AIScenario })}
              options={scenarios.map((sc) => ({ value: sc.id, label: sc.name }))}
            />
          </SettingRow>

          <SettingRow
            label={t("detection.dismiss.label")}
            help={{ body: t("detection.dismiss.help"), defaultValue: t("detection.dismiss.options.60") }}
          >
            <Select
              label={t("detection.dismiss.label")}
              className="w-48"
              value={String(config.auto_dismiss_secs)}
              onChange={(v) => update({ auto_dismiss_secs: Number(v) })}
              options={DISMISS_SECS.map((s) => ({ value: String(s), label: t(`detection.dismiss.options.${s}`) }))}
            />
          </SettingRow>

          <SettingRow
            label={t("detection.check.label")}
            description={t("detection.check.description")}
            help={{ body: t("detection.check.help"), defaultValue: t("detection.check.options.3") }}
          >
            <Select
              label={t("detection.check.label")}
              className="w-48"
              value={String(config.check_interval_secs)}
              onChange={(v) => update({ check_interval_secs: Math.max(1, Number(v)) })}
              options={CHECK_SECS.map((s) => ({ value: String(s), label: t(`detection.check.options.${s}`) }))}
            />
          </SettingRow>
        </>
      )}
    </SettingsSection>
  );
}
