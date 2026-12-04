// Settings > Audio & Devices > Levels: one box with two live lists. Devices (left) shows every
// microphone and output with a meter and a "You | Them" toggle; Apps (right) shows the apps that are
// running or playing sound with a meter and a "Them" toggle. The toggles change the same settings as
// the You and Them cards above, through the same actions, so the two always agree. Only what is
// really in use is highlighted, and each highlight says whose it is.

import { Check, Mic, RefreshCw, Volume2 } from "lucide-react";
import { AudioAppIcon } from "../components/AudioAppIcon";
import { useT } from "../i18n";
import {
  activeSources,
  appLevelKey,
  deviceKey,
  isSound,
  meterFill,
  type DeviceKind,
  type Levels,
} from "../lib/audioLevels";
import { appLabel } from "../lib/themSource";
import type { AudioApp, AudioDevice, AudioDeviceList, MeetingAudioConfig, ThemAudioSource, ThemSourceStatus } from "../lib/types";
import { cn } from "../lib/utils";
import { HelpTip, IconButton, Tooltip, TruncatedText } from "../ui";

type Side = "you" | "them";

/** The two sides' colours, the same as the You and Them cards. */
const SIDE_ON: Record<Side, string> = {
  you: "bg-sky-500/20 text-sky-300",
  them: "bg-amber-500/20 text-amber-300",
};

export interface AudioLevelsBoxProps {
  devices: AudioDeviceList;
  loadingDevices: boolean;
  onRefresh: () => void;
  config: MeetingAudioConfig;
  source: ThemAudioSource;
  status: ThemSourceStatus | null;
  /** The apps to list (running call apps, browsers and apps with an audio session). */
  apps: AudioApp[];
  appsLoaded: boolean;
  /** One app can be captured on this PC (Windows 11). Until the backend answers, nothing can be chosen. */
  appsReady: boolean;
  appsReason: string | null;
  levels: Levels;
  peaks: Levels;
  /** The room microphone is "Them": the label says Room, apps cannot be chosen. */
  inPerson: boolean;
  /** The saved config is not read yet: nothing here may be changed. */
  disabled: boolean;
  youName: string;
  themName: string;
  onYou: (kind: DeviceKind, id: string) => void;
  onThemDevice: (kind: DeviceKind, id: string) => void;
  onThemApp: (app: { exe: string; name: string | null }) => void;
}

export function AudioLevelsBox(props: AudioLevelsBoxProps) {
  const t = useT("audio");
  const { devices, config, source, status, levels, peaks, inPerson, disabled } = props;
  const active = activeSources(config, source, status, devices, props.apps);
  const autoFollowing = !config.them.is_input_device && source.mode === "call_app_auto";

  const appRows: Array<AudioApp & { missing?: boolean }> = [...props.apps];
  if (source.mode === "app" && !config.them.is_input_device && !appRows.some((a) => a.exe === source.exe)) {
    appRows.unshift({ exe: source.exe, name: appLabel(source), call_app: false, playing: false, icon: null, missing: true });
  }

  const themApps = props.appsReady && !inPerson && !disabled;
  const appsBlocked = !props.appsReady ? (props.appsReason ?? t("listen.needsWindows11Short")) : inPerson ? t("listen.inPersonNote") : null;

  return (
    <section aria-labelledby="audio-levels-title" className="flex flex-col rounded-xl border border-border/20 bg-card/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <h3 id="audio-levels-title" className="text-xs font-semibold text-foreground">
            {t("levels.title")}
          </h3>
          <div className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" aria-hidden="true" />
          <HelpTip label={t("levels.title")} body={t("levels.help")} />
        </div>
        <Tooltip content={t("levels.refreshHelp")}>
          <IconButton aria-label={t("levels.refresh")} onClick={props.onRefresh} disabled={props.loadingDevices}>
            <RefreshCw className={`h-3 w-3 ${props.loadingDevices ? "animate-spin" : ""}`} aria-hidden="true" />
          </IconButton>
        </Tooltip>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-3">
        {/* ── Devices ── */}
        <div className="min-w-0 rounded-lg border border-border/20 bg-background/30 p-2.5">
          <PanelTitle title={t("levels.devices")} help={t("levels.devicesHelp")} />
          {devices.inputs.length + devices.outputs.length === 0 && !props.loadingDevices ? (
            <p className="px-1 py-2 text-meta text-muted-foreground/70">{t("levels.noDevices")}</p>
          ) : (
            <ul aria-label={t("levels.devices")} className="flex max-h-96 flex-col gap-1 overflow-y-auto">
              {([["in", devices.inputs], ["out", devices.outputs]] as const).flatMap(([kind, list]) =>
                list.map((d: AudioDevice) => {
                  const key = deviceKey(kind, d.id);
                  const you = active.you === key;
                  const them = active.themDevice === key;
                  return (
                    <Row key={key} active={you || them} level={levels[d.id] ?? 0} peak={peaks[d.id] ?? 0}>
                      <span className={cn("shrink-0", you || them ? "text-primary" : "text-muted-foreground/60")} aria-hidden="true">
                        {kind === "in" ? <Mic className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                      </span>
                      <TruncatedText text={d.name} className={cn("min-w-0 flex-1 text-xs", you || them ? "font-medium text-foreground" : "text-muted-foreground")} />
                      <span className="sr-only">{kind === "in" ? t("device.microphone") : t("device.output")}</span>
                      <div role="group" aria-label={d.name} className="flex shrink-0 overflow-hidden rounded-md border border-border/40">
                        <SideButton
                          side="you"
                          label={props.youName}
                          name={d.name}
                          on={you}
                          tip={t("levels.youTip")}
                          disabled={disabled}
                          onPress={() => props.onYou(kind, d.id)}
                        />
                        <SideButton
                          side="them"
                          label={props.themName}
                          name={d.name}
                          on={them}
                          tip={t("levels.themTip")}
                          disabled={disabled}
                          onPress={() => props.onThemDevice(kind, d.id)}
                        />
                      </div>
                    </Row>
                  );
                }),
              )}
            </ul>
          )}
        </div>

        {/* ── Apps ── */}
        <div className="min-w-0 rounded-lg border border-border/20 bg-background/30 p-2.5">
          <PanelTitle title={t("levels.apps")} help={t("levels.appsHelp")} />
          {appsBlocked && <p className="px-1 pb-1.5 text-meta text-muted-foreground/70">{appsBlocked}</p>}
          {autoFollowing && !appsBlocked && <p className="px-1 pb-1.5 text-meta text-muted-foreground/70">{t("levels.autoNote")}</p>}
          {appRows.length === 0 ? (
            <p className="px-1 py-2 text-meta text-muted-foreground/70">{props.appsLoaded ? t("listen.noApps") : t("listen.loadingApps")}</p>
          ) : (
            <ul aria-label={t("levels.apps")} className="flex max-h-96 flex-col gap-1 overflow-y-auto">
              {appRows.map((a) => {
                const them = active.themApp === a.exe.toLowerCase();
                const key = appLevelKey(a.exe);
                return (
                  <Row key={a.exe} active={them} level={levels[key] ?? 0} peak={peaks[key] ?? 0}>
                    <AudioAppIcon icon={a.icon} className="h-3.5 w-3.5" />
                    <TruncatedText text={a.name} className={cn("min-w-0 flex-1 text-xs", them ? "font-medium text-foreground" : "text-muted-foreground")} />
                    <span className="shrink-0 text-meta text-muted-foreground/60">
                      {a.missing ? t("listen.notRunningShort") : a.playing ? t("listen.playing") : t("listen.running")}
                    </span>
                    <div role="group" aria-label={a.name} className="flex shrink-0 overflow-hidden rounded-md border border-border/40">
                      <SideButton
                        side="them"
                        label={props.themName}
                        name={a.name}
                        on={them}
                        tip={appsBlocked ?? t("levels.appThemTip")}
                        disabled={disabled}
                        blocked={!themApps}
                        onPress={() => props.onThemApp({ exe: a.exe, name: a.name })}
                      />
                    </div>
                  </Row>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function PanelTitle({ title, help }: { title: string; help: string }) {
  return (
    <div className="mb-1.5 flex items-center px-1">
      <h4 className="text-meta font-semibold uppercase tracking-wider text-muted-foreground/70">{title}</h4>
      <HelpTip label={title} body={help} className="ml-0.5" />
    </div>
  );
}

/** One list row: a line of name and toggle, and the live meter under it. */
function Row({ active, level, peak, children }: { active: boolean; level: number; peak: number; children: React.ReactNode }) {
  return (
    <li
      data-active={active ? "true" : undefined}
      className={cn("rounded-md px-1.5 py-1.5 transition-colors", active ? "bg-muted/30 ring-1 ring-border/50" : "")}
    >
      <div className="flex items-center gap-1.5">{children}</div>
      <LevelMeter level={level} peak={peak} />
    </li>
  );
}

/** The bar and its percentage; "—" while silent. */
function LevelMeter({ level, peak }: { level: number; peak: number }) {
  const fill = meterFill(level);
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-muted/20" aria-hidden="true">
        <div className="absolute inset-y-0 left-0 rounded-full audio-level-gradient audio-bar-spring" style={{ width: `${fill * 100}%` }} />
        {isSound(peak) && (
          <div className="absolute inset-y-0 w-[2px] rounded-full bg-foreground/30 transition-all duration-150" style={{ left: `${meterFill(peak) * 100}%` }} />
        )}
      </div>
      <span className="w-7 text-right text-meta tabular-nums text-muted-foreground/70">{isSound(level) ? `${Math.round(fill * 100)}%` : "—"}</span>
    </div>
  );
}

/**
 * One half of a toggle chip. Pressed means "this is in use by that side": filled in the side's colour
 * with a check, so it reads as a badge. A blocked one stays focusable (its hover help says why) and does nothing.
 */
function SideButton({
  side,
  label,
  name,
  on,
  tip,
  disabled,
  blocked = false,
  onPress,
}: {
  side: Side;
  label: string;
  name: string;
  on: boolean;
  tip: string;
  disabled: boolean;
  blocked?: boolean;
  onPress: () => void;
}) {
  const t = useT("audio");
  return (
    <Tooltip content={tip}>
      <button
        type="button"
        aria-pressed={on}
        aria-disabled={blocked || undefined}
        aria-label={t("levels.chipName", { side: label, name })}
        disabled={disabled}
        // A chip that is already pressed changes nothing, so it must not restart the capture either.
        onClick={() => !blocked && !on && onPress()}
        // Joined by hand: tailwind-merge reads text-meta (a size) as a colour and drops it.
        className={[
          "inline-flex h-5 items-center gap-0.5 px-1.5 text-meta font-medium outline-none ui-focus transition-colors disabled:cursor-default disabled:opacity-50",
          side === "them" ? "border-l border-border/40 first:border-l-0" : "",
          blocked && !on ? "cursor-default opacity-50" : "cursor-pointer",
          on ? SIDE_ON[side] : blocked ? "text-muted-foreground/70" : "text-muted-foreground/70 hover:bg-accent/50 hover:text-foreground",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {on && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
        <span aria-hidden="true">{label}</span>
      </button>
    </Tooltip>
  );
}
