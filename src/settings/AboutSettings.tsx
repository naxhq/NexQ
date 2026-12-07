import { FileText, AlertCircle, HelpCircle, FolderOpen, Copy, Check } from "lucide-react";
import { GithubMark } from "../components/icons/GithubMark";
import { NEXQ_VERSION, NEXQ_BUILD_DATE, NEXQ_DEVELOPER } from "../lib/version";
import { useEffect, useState, type ReactNode } from "react";
import { getLogInfo, getRecentLogs, openLogFolder, setVerboseLogging } from "../lib/ipc";
import type { LogInfo } from "../lib/types";
import { persistValue } from "../stores/configStore";
import { showToast } from "../stores/toastStore";
import { useUpdaterStore } from "../stores/updaterStore";
import {
  checkForUpdates,
  downloadUpdateNow,
  hydrateUpdater,
  openUpdateDialog,
  releaseNotesUrl,
  setAutoUpdate,
  skipVersion,
} from "../hooks/useUpdater";
import { open } from "@tauri-apps/plugin-shell";
import { formatDate, formatRelative, useT } from "../i18n";
import { Button, SettingRow, Switch, Tooltip } from "../ui";
import { SettingsSection } from "./SettingsSection";
import { TruncatedText } from "../ui/TruncatedText";
import { hostArch, platformLabel } from "../lib/hostPlatform";

const GITHUB_URL = "https://github.com/naxhq/NexQ";

function formatBuildDate(dateStr: string): string {
  try {
    return formatDate(dateStr, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return dateStr;
  }
}

/** The app log: where it is, a copy of its end for bug reports, verbose mode. */
function Diagnostics() {
  const t = useT("settings");
  const [info, setInfo] = useState<LogInfo | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getLogInfo().then(setInfo).catch(() => setInfo(null));
  }, []);

  const copyRecent = async () => {
    try {
      await navigator.clipboard.writeText(await getRecentLogs(400));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      showToast(t("about.diagnostics.copyFailed", { error: err instanceof Error ? err.message : String(err) }), "error");
    }
  };

  const toggleVerbose = async () => {
    if (!info) return;
    const verbose = !info.verbose;
    await setVerboseLogging(verbose);
    persistValue("verboseLogging", verbose);
    setInfo({ ...info, verbose });
  };

  const openFolder = () => openLogFolder().catch((err) => showToast(String(err), "error"));

  return (
    <SettingsSection title={t("about.diagnostics.title")} description={t("about.diagnostics.description")}>
      <SettingRow
        label={t("about.diagnostics.folder.label")}
        description={info ? <TruncatedText text={info.file} className="block font-mono text-meta text-muted-foreground/70" /> : undefined}
        help={{ body: t("about.diagnostics.folder.help") }}
      >
        <Button onClick={openFolder} disabled={!info}>
          <FolderOpen className="h-3.5 w-3.5" aria-hidden />
          {t("about.diagnostics.folder.open")}
        </Button>
      </SettingRow>

      <SettingRow label={t("about.diagnostics.copy.label")} help={{ body: t("about.diagnostics.copy.help") }}>
        <Button onClick={copyRecent} disabled={!info}>
          {copied ? <Check className="h-3.5 w-3.5 text-success" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
          {copied ? t("about.diagnostics.copy.done") : t("about.diagnostics.copy.action")}
        </Button>
      </SettingRow>

      <SettingRow
        label={t("about.diagnostics.verbose.label")}
        description={t("about.diagnostics.verbose.description")}
        help={{ body: t("about.diagnostics.verbose.help"), defaultValue: t("common:off") }}
      >
        <Switch checked={!!info?.verbose} onChange={() => void toggleVerbose()} disabled={!info} aria-label={t("about.diagnostics.verbose.label")} />
      </SettingRow>
    </SettingsSection>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border/30 bg-card/50 p-4">
      <p className="text-meta text-muted-foreground/60">{label}</p>
      <p className="mt-1 text-sm font-medium text-foreground">{children}</p>
    </div>
  );
}

export function AboutSettings() {
  const t = useT("settings");
  const phase = useUpdaterStore((s) => s.phase);
  const version = useUpdaterStore((s) => s.version);
  const packageInstall = useUpdaterStore((s) => s.packageInstall);
  const progress = useUpdaterStore((s) => s.progress);
  const error = useUpdaterStore((s) => s.error);
  const lastChecked = useUpdaterStore((s) => s.lastChecked);
  const autoUpdate = useUpdaterStore((s) => s.autoUpdate);
  const skippedVersion = useUpdaterStore((s) => s.skippedVersion);

  // The update loop lives in the launcher; this page may open in either window.
  useEffect(() => {
    hydrateUpdater();
  }, []);

  const pct = progress.total && progress.total > 0 ? Math.min(100, Math.round((progress.received / progress.total) * 100)) : null;
  const since = (ms: number) => (Date.now() - ms < 60_000 ? t("about.updates.justNow") : formatRelative(ms));

  let dotClass = "bg-success";
  let title = t("about.updates.upToDate");
  let detail = lastChecked ? t("about.updates.lastChecked", { when: since(lastChecked) }) : t("about.updates.notChecked");
  let action: { label: string; help: string; onClick: () => void; primary?: boolean; disabled?: boolean } | null = {
    label: t("about.updates.check"),
    help: t("about.updates.checkHelp"),
    onClick: () => checkForUpdates({ manual: true }),
  };

  if (phase === "checking") {
    dotClass = "animate-pulse bg-warning";
    title = t("about.updates.checking");
    detail = t("about.updates.connecting");
    action = { ...action, disabled: true };
  } else if (phase === "downloading") {
    dotClass = "animate-pulse bg-warning";
    title = version ? t("about.updates.downloadingVersion", { version }) : t("about.updates.downloading");
    detail = pct !== null ? `${pct}%` : t("about.updates.inBackground");
    action = null;
  } else if (phase === "ready" && version) {
    dotClass = "bg-primary";
    title = t("about.updates.ready", { version });
    detail = autoUpdate ? t("about.updates.installsOnQuit") : t("about.updates.openToInstall");
    action = { label: t("about.updates.whatsNew"), help: t("about.updates.whatsNewHelp"), onClick: () => openUpdateDialog(), primary: true };
  } else if (phase === "error") {
    dotClass = "bg-destructive";
    title = version ? t("about.updates.downloadFailed") : t("about.updates.checkFailed");
    detail = error ?? t("about.updates.unknownError");
    if (version) action = { label: t("about.updates.retry"), help: t("about.updates.retryHelp"), onClick: () => downloadUpdateNow({ explicit: true }) };
  } else if (version && packageInstall) {
    // A .deb or .rpm install updates through its package: say where the new one is.
    dotClass = "bg-primary";
    title = t("about.updates.available", { version });
    detail = t("about.updates.packageInstall");
    action = { label: t("about.updates.openRelease"), help: t("about.updates.openReleaseHelp"), onClick: () => void open(releaseNotesUrl(version)), primary: true };
  } else if (version) {
    dotClass = "bg-primary";
    title = t("about.updates.available", { version });
    detail = t("about.updates.autoOff");
    action = { label: t("about.updates.download"), help: t("about.updates.downloadHelp"), onClick: () => downloadUpdateNow({ explicit: true }), primary: true };
  }

  const canSkip = !!version && phase !== "checking" && phase !== "downloading" && skippedVersion !== version;

  const links: Array<{ id: string; icon: ReactNode; url: string }> = [
    { id: "github", icon: <GithubMark className="h-4 w-4 text-muted-foreground" />, url: GITHUB_URL },
    { id: "changelog", icon: <FileText className="h-4 w-4 text-muted-foreground" aria-hidden />, url: `${GITHUB_URL}/blob/main/CHANGELOG.md` },
    { id: "issue", icon: <AlertCircle className="h-4 w-4 text-muted-foreground" aria-hidden />, url: `${GITHUB_URL}/issues/new/choose` },
    { id: "docs", icon: <HelpCircle className="h-4 w-4 text-muted-foreground" aria-hidden />, url: `${GITHUB_URL}/tree/main/docs/user-guide` },
  ];

  return (
    <div className="space-y-6">
      {/* App identity */}
      <div className="rounded-xl border border-border/30 bg-card/50 p-6">
        <div className="flex items-start gap-5">
          <img src="/nexq-icon.png" alt="NexQ" className="h-14 w-14 shrink-0 rounded-2xl" />
          <div>
            <h3 className="text-lg font-bold text-foreground">NexQ</h3>
            <p className="text-xs text-muted-foreground">v{NEXQ_VERSION}</p>
            <p className="mt-2 text-sm text-muted-foreground">{t("about.tagline")}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {[t("about.chips.tauri"), t("about.chips.stack"), platformLabel()].map((label) => (
                <span key={label} className="inline-flex items-center rounded-full bg-secondary/50 px-3 py-1 text-meta font-medium text-muted-foreground">
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Fact label={t("about.facts.buildDate")}>{formatBuildDate(NEXQ_BUILD_DATE)}</Fact>
        <Fact label={t("about.facts.developer")}>{NEXQ_DEVELOPER}</Fact>
        <Fact label={t("about.facts.architecture")}>{hostArch() ?? "—"}</Fact>
        <Fact label={t("about.facts.license")}>{t("about.facts.licenseValue")}</Fact>
      </div>

      {/* Updates */}
      <SettingsSection title={t("about.updates.title")}>
        <SettingRow
          label={title}
          description={detail}
          help={{ body: t("about.updates.help"), defaultValue: t("common:on") }}
        >
          <span className="flex items-center gap-3">
            <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} aria-hidden />
            {action && (
              <Button variant={action.primary ? "primary" : "quiet"} onClick={action.onClick} disabled={action.disabled}>
                {action.label}
              </Button>
            )}
          </span>
        </SettingRow>

        {canSkip && version && (
          <SettingRow label={t("about.updates.skip.label")} help={{ body: t("about.updates.skip.help") }}>
            <Button variant="ghost" onClick={() => skipVersion(version)}>
              {t("about.updates.skip.action")}
            </Button>
          </SettingRow>
        )}

        {/* Nothing to download automatically for a .deb or .rpm install. */}
        {!packageInstall && (
          <SettingRow
            label={t("about.updates.auto.label")}
            description={t("about.updates.auto.description")}
            help={{ body: t("about.updates.auto.help"), defaultValue: t("common:on") }}
          >
            <Switch checked={autoUpdate} onChange={setAutoUpdate} aria-label={t("about.updates.auto.label")} />
          </SettingRow>
        )}
      </SettingsSection>

      <Diagnostics />

      {/* Quick links */}
      <div className="grid grid-cols-4 gap-3">
        {links.map(({ id, icon, url }) => (
          <Tooltip key={id} content={t(`about.links.${id}.help`)}>
            <button
              type="button"
              onClick={() => open(url)}
              className="ui-focus flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-border/30 bg-card/50 p-4 transition-colors hover:bg-secondary/30"
            >
              {icon}
              <span className="text-meta font-medium text-muted-foreground">{t(`about.links.${id}.label`)}</span>
            </button>
          </Tooltip>
        ))}
      </div>

      <div className="rounded-xl border border-border/30 bg-card/50 p-5">
        <p className="text-xs leading-relaxed text-muted-foreground/60">{t("about.footer")}</p>
        <Tooltip content={t("about.licenses.help")}>
          <button
            type="button"
            onClick={() => open(`${GITHUB_URL}/blob/main/THIRD_PARTY_NOTICES.md`)}
            className="ui-focus mt-2 cursor-pointer rounded text-xs text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
          >
            {t("about.licenses.label")}
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
