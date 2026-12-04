import { useMemo, type ReactNode } from "react";
import { AppWindow, Mic, Monitor } from "lucide-react";
import { AudioAppIcon } from "../components/AudioAppIcon";
import { useAudioApps, useThemSource } from "../hooks/useThemSource";
import { listenToOf, nowLine, appLabel, CALL_APP_AUTO, type ListenTo } from "../lib/themSource";
import { changeListenTo } from "./listenTo";
import { Cell } from "./PartyCell";
import { useT } from "../i18n";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { Combobox, Segmented, Select, SettingRow, type SelectOption } from "../ui";
import type { AudioDeviceList, AudioApp, PartyAudioConfig, ThemAudioSource } from "../lib/types";
import { TruncatedText } from "../ui/TruncatedText";

const DEFAULT_DEVICE = "default";
const AUTO_VALUE = "auto";
const appValue = (exe: string) => `app:${exe}`;

/** The options of a device list, with the saved device kept when it is unplugged. */
function deviceOptions(
  list: AudioDeviceList["inputs"],
  saved: string,
  defaultLabel: string,
  notConnected: (name: string) => string,
  defaultMark: string,
): SelectOption[] {
  const options: SelectOption[] = [
    { value: DEFAULT_DEVICE, label: defaultLabel },
    ...list.map((d) => ({ value: d.id, label: d.is_default ? `${d.name} (${defaultMark})` : d.name })),
  ];
  if (saved !== DEFAULT_DEVICE && !list.some((d) => d.id === saved)) {
    options.push({ value: saved, label: notConnected(saved) });
  }
  return options;
}

/**
 * Everything about what "Them" hears, in one place: a "Listen to" row (sound from this PC, one app,
 * a microphone) and the one control that goes with the choice. One action changes the device and the
 * app together, so the two can never disagree. In a meeting, a line says what Them hears right now.
 */
export function ThemListenTo({
  them,
  devices,
  loadingDevices,
  inPerson,
  disabled = false,
}: {
  them: PartyAudioConfig;
  devices: AudioDeviceList;
  loadingDevices: boolean;
  inPerson: boolean;
  /** The saved config is not read yet: nothing here may be changed. */
  disabled?: boolean;
}) {
  const t = useT("audio");
  const saved = useConfigStore((s) => s.themAudioSource);
  const isRecording = useMeetingStore((s) => s.isRecording);
  const { status, perApp } = useThemSource();
  const choice = listenToOf(them, saved);
  const { apps, loaded } = useAudioApps(choice === "app" && perApp.supported);
  const appsReady = perApp.ready && perApp.supported;

  const change = changeListenTo;

  const unsupportedReason = perApp.ready && !perApp.supported ? (perApp.reason ?? t("listen.needsWindows11")) : null;

  const appOptions = useMemo<SelectOption[]>(() => {
    const rows: SelectOption[] = [
      { value: AUTO_VALUE, label: t("listen.callAppAuto"), description: t("listen.callAppAutoHint") },
    ];
    const list: AudioApp[] = [...apps];
    const savedApp = saved.mode === "app" ? saved : null;
    const known = new Set(list.map((a) => a.exe));
    for (const a of list) {
      rows.push({
        value: appValue(a.exe),
        label: a.name,
        description: a.playing ? t("listen.playing") : t("listen.running"),
        icon: <AudioAppIcon icon={a.icon} />,
      });
    }
    if (savedApp && !known.has(savedApp.exe)) {
      rows.push({
        value: appValue(savedApp.exe),
        label: appLabel(savedApp),
        description: t("listen.notRunningShort"),
        icon: <AudioAppIcon icon={null} />,
      });
    }
    return rows;
  }, [apps, saved, t]);

  const appSelected = saved.mode === "app" ? appValue(saved.exe) : AUTO_VALUE;

  const pickApp = (value: string) => {
    if (value === AUTO_VALUE) return change("app", { app: CALL_APP_AUTO });
    const exe = value.slice("app:".length);
    const found = apps.find((a) => a.exe === exe);
    const source: ThemAudioSource = { mode: "app", exe, name: found?.name ?? (saved.mode === "app" && saved.exe === exe ? saved.name : null) };
    change("app", { app: source });
  };

  // One line at any card width: an icon and a short word each. The longer words are the hover help.
  const segment = (icon: ReactNode, text: string) => (
    <>
      <span aria-hidden="true" className="shrink-0">
        {icon}
      </span>
      <TruncatedText text={text} className="min-w-0" />
    </>
  );
  const segments = [
    { value: "pc" as const, label: segment(<Monitor className="h-3 w-3" />, t("listen.pc")), tip: t("listen.pcTip"), disabled },
    {
      value: "app" as const,
      label: segment(<AppWindow className="h-3 w-3" />, t("listen.app")),
      tip: t("listen.appTip"),
      disabled: disabled || !appsReady || inPerson,
    },
    { value: "mic" as const, label: segment(<Mic className="h-3 w-3" />, t("listen.mic")), tip: t("listen.micTip"), disabled },
  ];

  const note = inPerson ? t("listen.inPersonNote") : unsupportedReason;
  const mark = t("device.defaultMark");
  const notConnected = (name: string) => t("device.notConnected", { name });

  // Two rows of the Them card (see Cell): what it listens to, then the one control that goes with it.
  return (
    <>
      <Cell row={2} className="pt-2">
        <SettingRow
          label={t("listen.label")}
          layout="stacked"
          disabledReason={note ?? undefined}
          help={{ title: t("listen.label"), body: t("listen.help"), defaultValue: t("listen.pc") }}
        >
          <Segmented<ListenTo> fill label={t("listen.label")} value={choice} onChange={(to) => change(to)} options={segments} />
        </SettingRow>
      </Cell>

      <Cell row={3} className="flex flex-col gap-1">
      {choice === "pc" && (
        <SettingRow label={t("listen.outputLabel")} layout="stacked" help={{ term: "soundFromThisPc" }}>
          <Select
            label={t("listen.outputLabel")}
            value={them.device_id}
            disabled={loadingDevices || disabled}
            onChange={(output) => change("pc", { output })}
            options={deviceOptions(devices.outputs, them.device_id, t("device.defaultOutput"), notConnected, mark)}
            className="w-full"
          />
        </SettingRow>
      )}

      {choice === "app" && (
        <SettingRow label={t("listen.appLabel")} layout="stacked" help={{ body: t("listen.appHelp") }}>
          <Combobox
            label={t("listen.appLabel")}
            value={appSelected}
            onChange={pickApp}
            options={appOptions}
            disabled={disabled || !appsReady}
            emptyText={loaded ? t("listen.noApps") : t("listen.loadingApps")}
            className="w-full"
          />
        </SettingRow>
      )}

      {choice === "mic" && (
        <SettingRow label={t("listen.micLabel")} layout="stacked" help={{ body: t("listen.micHelp") }}>
          <Select
            label={t("listen.micLabel")}
            value={them.device_id}
            disabled={loadingDevices || disabled}
            onChange={(mic) => change("mic", { mic })}
            options={deviceOptions(devices.inputs, them.device_id, t("device.defaultMic"), notConnected, mark)}
            className="w-full"
          />
        </SettingRow>
      )}

      {isRecording && (
        <p role="status" data-testid="them-now" className="ui-meta text-muted-foreground">
          {nowLine(status, saved, them.is_input_device)}
        </p>
      )}
      </Cell>
    </>
  );
}
