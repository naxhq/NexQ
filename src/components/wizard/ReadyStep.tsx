import { Mic, Keyboard, Rocket, ArrowRight, FileText, CheckCircle, Volume2 } from "lucide-react";
import { useConfigStore } from "../../stores/configStore";
import { shortcutName } from "../../lib/shortcuts";
import { useShortcutLabel } from "../../hooks/useShortcutLabel";
import { STT_LABELS } from "../ServiceStatusBar";
import { useSttSetupIssues } from "../../hooks/useSttSetupIssues";
import { MODEL_ENGINES } from "../../lib/sttSetup";
import { FRESH_INSTALL_ENGINE } from "../../lib/freshInstall";
import { isBusy, selectDownload, useLocalDownloadStore } from "../../stores/localDownloadStore";
import { useT } from "../../i18n";
import { Button, HelpTip } from "../../ui";
import type { STTProviderType } from "../../lib/types";

interface ReadyStepProps {
  onStartMeeting: () => void;
  onGoToLauncher: () => void;
  onOpenContext: () => void;
  /** Takes the person back to the speech step ("Go back to the speech step"). */
  onFixSetup?: () => void;
}

function useShortcuts(t: ReturnType<typeof useT>) {
  const hotkeys = useConfigStore((s) => s.hotkeys);
  const assistKeys = useShortcutLabel("assistAnyApp");
  const startEndKeys = useShortcutLabel("startEnd");
  const switchViewKeys = useShortcutLabel("switchView");
  const settingsKeys = useShortcutLabel("settings");
  const during = t("ready.shortcutList.during");
  const everywhere = t("ready.shortcutList.global");
  return [
    { id: "assist", keys: hotkeys.mode_assist, action: t("ready.shortcutList.assist"), context: during },
    { id: "assistAnywhere", keys: assistKeys, action: t("ready.shortcutList.assistAnywhere"), context: during },
    { id: "startEnd", keys: startEndKeys, action: t("ready.shortcutList.startEnd"), context: everywhere },
    { id: "switchView", keys: switchViewKeys, action: shortcutName("switchView"), context: everywhere },
    { id: "say", keys: hotkeys.mode_say, action: t("ready.shortcutList.say"), context: during },
    { id: "shorten", keys: hotkeys.mode_shorten, action: t("ready.shortcutList.shorten"), context: during },
    { id: "followUp", keys: hotkeys.mode_followup, action: t("ready.shortcutList.followUp"), context: during },
    { id: "recap", keys: hotkeys.mode_recap, action: t("ready.shortcutList.recap"), context: during },
    { id: "ask", keys: hotkeys.mode_ask, action: t("ready.shortcutList.ask"), context: during },
    { id: "settings", keys: settingsKeys, action: t("ready.shortcutList.settings"), context: everywhere },
  ];
}

export function ReadyStep({ onStartMeeting, onGoToLauncher, onOpenContext, onFixSetup }: ReadyStepProps) {
  const t = useT("wizard");
  const SHORTCUTS = useShortcuts(t);
  const meetingAudioConfig = useConfigStore((s) => s.meetingAudioConfig);
  const issues = useSttSetupIssues();
  const byKey = useLocalDownloadStore((s) => s.byKey);

  // A side that cannot run (no model yet, or an engine that cannot hear that audio): Start says why.
  const blockedSides = (["you", "them"] as const).filter((side) => issues[side]);
  const blocked = blockedSides.length > 0;
  const reason = blockedSides.some((side) => issues[side]?.reason === "model") ? "model" : "other";
  const sides = t(`ready.blocked.sides.${blockedSides.length === 2 ? "both" : (blockedSides[0] ?? "both")}`);
  const running = (["you", "them"] as const)
    .map((side) => meetingAudioConfig?.[side])
    .filter((p) => p?.stt_provider === FRESH_INSTALL_ENGINE)
    .map((p) => selectDownload(byKey, FRESH_INSTALL_ENGINE, p?.local_model_id ?? ""))
    .find(isBusy);

  const sideLabel = (provider: STTProviderType) => {
    const name = provider === "web_speech" ? "Web Speech API" : STT_LABELS[provider] || provider.replaceAll("_", " ");
    return t(MODEL_ENGINES.includes(provider) ? "ready.onThisPc" : "ready.online", { name });
  };
  const needsSetup = (
    <span className="rounded-md border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-meta font-semibold text-warning">{t("ready.needsSetup")}</span>
  );

  return (
    <div className="flex flex-col items-center">
      {/* Success header */}
      <div className="mb-8 text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-success/10">
          <CheckCircle className="h-8 w-8 text-success" aria-hidden="true" />
        </div>
        <h2 className="text-2xl font-semibold text-foreground">{t("ready.title")}</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t("ready.subtitle")}</p>
        <p className="mt-2 text-xs text-muted-foreground">{t("ready.consent")}</p>
      </div>

      <div className="w-full max-w-lg space-y-6">
        {/* Configured Parties Summary */}
        {meetingAudioConfig && (
          <div className="space-y-2.5 rounded-xl border border-border/40 bg-secondary/20 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("ready.audioHeading")}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Mic className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="font-medium text-foreground">{t("ready.you")}</span>
              <span className="text-muted-foreground">{sideLabel(meetingAudioConfig.you.stt_provider)}</span>
              {issues.you && needsSetup}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Volume2 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <span className="font-medium text-foreground">{t("ready.them")}</span>
              <span className="text-muted-foreground">{sideLabel(meetingAudioConfig.them.stt_provider)}</span>
              {issues.them && needsSetup}
            </div>
          </div>
        )}

        {/* Keyboard Shortcuts Reference */}
        <div className="overflow-hidden rounded-xl border border-border/40 bg-secondary/20">
          <div className="flex items-center gap-2.5 border-b border-border/20 px-5 py-3">
            <Keyboard className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-semibold text-foreground">{t("ready.shortcuts")}</p>
          </div>
          <div className="max-h-52 overflow-y-auto p-1.5">
            <table className="w-full">
              <tbody>
                {SHORTCUTS.filter((s) => s.keys).map((s) => (
                  <tr key={s.id} className="group border-b border-border/20 last:border-0">
                    <td className="px-3 py-1.5">
                      <kbd className="inline-flex items-center rounded border border-border/50 bg-background px-1.5 py-0.5 font-mono text-xs text-foreground">{s.keys}</kbd>
                    </td>
                    <td className="px-2 py-1.5 text-xs text-foreground">{s.action}</td>
                    <td className="px-3 py-1.5 text-right text-meta text-muted-foreground/60">{s.context}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Why Start is off */}
        {blocked && (
          <div id="wizard-start-blocked" role="status" className="rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-xs leading-relaxed text-foreground">
            <p>{running ? t("ready.blocked.downloading", { percent: Math.round(running.percent) }) : t(`ready.blocked.${reason}`, { sides })}</p>
            {onFixSetup && (
              <span data-help-row="" className="mt-2 inline-flex items-center">
                <Button variant="quiet" size="sm" onClick={onFixSetup}>
                  {t("ready.blocked.fix")}
                </Button>
                <HelpTip label={t("ready.blocked.fix")} body={t("ready.blocked.fixHelp")} className="ml-0.5" />
              </span>
            )}
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-3">
          {/* Primary: Start Meeting. Off (and says why) while a side cannot run. */}
          <div data-help-row="" className="flex items-center gap-1">
            <button
              type="button"
              onClick={onStartMeeting}
              disabled={blocked}
              aria-describedby={blocked ? "wizard-start-blocked" : undefined}
              className="ui-focus group flex w-full items-center justify-center gap-3 rounded-2xl bg-primary px-6 py-4 text-base font-semibold text-primary-foreground shadow-md shadow-primary/10 outline-none transition-all duration-200 hover:shadow-lg hover:shadow-primary/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            >
              <Mic className="h-5 w-5" aria-hidden="true" />
              {t("ready.start")}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
            <HelpTip label={t("ready.start")} body={blocked ? t("ready.startBlockedHelp") : t("ready.startHelp")} />
          </div>

          {/* Secondary: Go to Launcher */}
          <div data-help-row="" className="flex items-center gap-1">
            <button
              type="button"
              onClick={onGoToLauncher}
              className="ui-focus flex w-full items-center justify-center gap-2.5 rounded-2xl border border-border/40 bg-secondary/20 px-6 py-3.5 text-sm font-semibold text-foreground outline-none transition-all duration-200 hover:bg-secondary/40"
            >
              <Rocket className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              {t("ready.launcher")}
            </button>
            <HelpTip label={t("ready.launcher")} body={t("ready.launcherHelp")} />
          </div>
        </div>

        {/* Upload Resume Link */}
        <div data-help-row="" className="flex items-center justify-center gap-1 text-center">
          <button
            type="button"
            onClick={onOpenContext}
            className="ui-focus inline-flex items-center gap-1.5 rounded text-xs text-muted-foreground outline-none transition-colors hover:text-primary"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {t("ready.resume")}
          </button>
          <HelpTip label={t("ready.resume")} body={t("ready.resumeHelp")} />
        </div>
      </div>
    </div>
  );
}
