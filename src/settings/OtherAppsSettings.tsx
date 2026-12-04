import { useCallback, useEffect, useState } from "react";
import type { TFunction } from "i18next";
import { Trans } from "react-i18next";
import { Plug } from "lucide-react";
import { getMcpStatus, installMcpApp, removeMcpApp, setMcpAccess } from "../lib/ipc";
import type { McpAppId, McpAppStatus, McpChange, McpStatus } from "../lib/types";
import { plainError } from "../lib/plainError";
import { codedText } from "../lib/sourcesText";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { showToast } from "../stores/toastStore";
import { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import connectEn from "../i18n/locales/en/connect.json";
import { Button, Segmented, SettingRow, Switch, Tooltip } from "../ui";

type Pending = { app: McpAppId; action: "add" | "remove" } | null;

/** What was done, in a line the user can check against the file. */
export function changeMessage(t: TFunction, app: string, action: "add" | "remove", change: McpChange): string {
  if (!change.changed) {
    return action === "add" ? t("connect:change.alreadyHas", { app }) : t("connect:change.didNotHave", { app });
  }
  const done = action === "add" ? t("connect:change.added", { app }) : t("connect:change.removed", { app });
  return change.backup ? `${done} ${t("connect:change.backup", { backup: change.backup })}` : done;
}

/** Where the text goes once another app has read it (English source text, for tests). */
export const DATA_FLOW_NOTE = connectEn.dataFlow;

/** Settings, Intelligence, "Connect AI apps": let other AI apps read the meetings, and add NexQ to them. */
export function OtherAppsSettings() {
  const t = useT("connect");
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Partial<Record<McpAppId, { ok: boolean; text: string }>>>({});

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(t("copied", { what: t("copiedConfig") }), "success");
    } catch {
      showToast(t("copyFailed"), "error");
    }
  };

  const refresh = useCallback(async () => {
    try {
      setStatus(await getMcpStatus());
      setLoadError(null);
    } catch (e) {
      setLoadError(plainError(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const saveAccess = async (enabled: boolean, workspaceIds: string[]) => {
    if (!status) return;
    const before = status;
    setStatus({ ...status, enabled, workspace_ids: workspaceIds });
    try {
      await setMcpAccess(enabled, workspaceIds);
    } catch (e) {
      setStatus(before);
      showToast(plainError(e), "error");
    }
  };

  // The saved list is the whole truth: empty means every workspace, so "Only these"
  // always has at least one workspace picked, and the last one cannot be unpicked.
  const onlyThese = (status?.workspace_ids.length ?? 0) > 0;

  const chooseAll = () => {
    if (status && onlyThese) void saveAccess(status.enabled, []);
  };

  const chooseOnly = () => {
    if (!status || onlyThese) return;
    const first = workspaces.find((w) => !w.archived);
    if (first) void saveAccess(status.enabled, [first.id]);
  };

  const toggleWorkspace = (id: string) => {
    if (!status) return;
    const on = status.workspace_ids.includes(id);
    if (on && status.workspace_ids.length === 1) return; // would widen to every workspace
    void saveAccess(status.enabled, on ? status.workspace_ids.filter((w) => w !== id) : [...status.workspace_ids, id]);
  };

  const run = async (app: McpAppStatus, action: "add" | "remove") => {
    setBusy(true);
    try {
      const change = action === "add" ? await installMcpApp(app.id) : await removeMcpApp(app.id);
      setNotes((n) => ({ ...n, [app.id]: { ok: true, text: changeMessage(t, app.name, action, change) } }));
    } catch (e) {
      setNotes((n) => ({ ...n, [app.id]: { ok: false, text: plainError(e) } }));
    } finally {
      setBusy(false);
      setPending(null);
      await refresh();
    }
  };

  if (!status) {
    return (
      <p className="ui-body text-muted-foreground" role={loadError ? "alert" : "status"}>
        {loadError ?? t("loading")}
      </p>
    );
  }

  const live = workspaces.filter((w) => !w.archived);

  return (
    <div className="flex flex-col gap-8">
      <section aria-label={t("access.section")} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <p className="ui-body text-foreground">{t("subtitle")}</p>
          <p className="ui-body text-muted-foreground">{t("intro")}</p>
          <p className="ui-body text-muted-foreground">{t("dataFlow")}</p>
        </div>
        <div className="rounded-xl border border-border/30 bg-card/50 px-5 py-2 flex flex-col">
          <SettingRow
            label={t("access.label")}
            description={t("access.description")}
            help={{ body: t("access.help"), defaultValue: t("common:off") }}
          >
            <Switch checked={status.enabled} onChange={(on) => void saveAccess(on, status.workspace_ids)} aria-label={t("access.label")} />
          </SettingRow>
          {status.enabled && (
            <SettingRow
              label={t("access.workspaces")}
              layout="stacked"
              help={{ body: t("access.workspacesHelp"), defaultValue: t("access.all") }}
            >
              <Segmented<"all" | "only">
                label={t("access.workspacesGroup")}
                value={onlyThese ? "only" : "all"}
                onChange={(v) => (v === "all" ? chooseAll() : chooseOnly())}
                options={[
                  { value: "all", label: t("access.all") },
                  { value: "only", label: t("access.only"), disabled: live.length === 0 },
                ]}
              />
              {onlyThese && (
                <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t("access.workspacesGroup")}>
                  {live.map((w) => {
                    const on = status.workspace_ids.includes(w.id);
                    const last = on && status.workspace_ids.length === 1;
                    return (
                      <Tooltip key={w.id} content={last ? t("access.lastPicked") : t("access.chipHelp")}>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-disabled={last || undefined}
                          onClick={() => toggleWorkspace(w.id)}
                          className={`rounded-full border px-3 py-1 text-xs transition-colors duration-150 ${last ? "cursor-default" : "cursor-pointer"} ${
                            on
                              ? "border-primary/30 bg-primary/10 text-primary"
                              : "border-border/40 bg-secondary/20 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {workspaceDisplayName(w, t)}
                        </button>
                      </Tooltip>
                    );
                  })}
                </div>
              )}
              <p className="mt-1.5 text-meta text-muted-foreground/70">{onlyThese ? t("access.noteOnly") : t("access.noteAll")}</p>
            </SettingRow>
          )}
        </div>
      </section>

      <section aria-labelledby="oa-apps" className="flex flex-col gap-3">
        <div>
          <h2 id="oa-apps" className="ui-dialog-title">{t("apps.heading")}</h2>
          <p className="ui-body text-muted-foreground">{t("apps.intro")}</p>
        </div>
        <ul className="flex flex-col gap-2">
          {status.apps.map((app) => {
            const asking = pending?.app === app.id ? pending.action : null;
            const note = notes[app.id];
            const installed = app.state !== "not_installed";
            // The Store build of Claude Desktop is not an error: NexQ leaves its file alone on purpose.
            const calm = app.problem_kind === "store_unknown";
            const via = app.method === "cli" ? t("apps.viaCli", { app: app.name }) : "";
            const fileNote = app.file_exists ? t("apps.fileExists") : t("apps.fileNew");
            return (
              <li key={app.id} className="rounded-xl border border-border/30 bg-card/50 px-4 py-2 flex flex-col gap-1">
                <SettingRow
                  label={app.name}
                  help={{ body: t("apps.rowHelp") }}
                  description={
                    <>
                      <span className={app.state === "installed" ? "text-primary" : undefined}>{t(`apps.state.${app.state}`)}</span>
                      <span className="mt-0.5 block break-all text-muted-foreground/70">{app.path}</span>
                    </>
                  }
                >
                  <div className="flex gap-2">
                    {app.state !== "installed" && (
                      <Button
                        size="sm"
                        variant="quiet"
                        disabled={busy || !!app.problem}
                        onClick={() => setPending({ app: app.id, action: "add" })}
                        aria-label={app.state === "different" ? t("apps.updateIn", { app: app.name }) : t("apps.addTo", { app: app.name })}
                      >
                        {app.state === "different" ? t("apps.update") : t("apps.add")}
                      </Button>
                    )}
                    {installed && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || !!app.problem}
                        onClick={() => setPending({ app: app.id, action: "remove" })}
                        aria-label={t("apps.removeFrom", { app: app.name })}
                      >
                        {t("apps.remove")}
                      </Button>
                    )}
                  </div>
                </SettingRow>
                {app.problem && (
                  <div className="flex items-start justify-between gap-3 pb-1">
                    <p className={`text-meta ${calm ? "text-muted-foreground" : "text-destructive"}`} role={calm ? "status" : "alert"}>
                      {codedText(app.problem_code, app.problem_params, app.problem)}
                    </p>
                    <Tooltip content={t("apps.copyHelp")}>
                      <Button size="sm" variant="quiet" className="shrink-0" aria-label={t("apps.copyConfigFor", { app: app.name })} onClick={() => void copy(status.config_json)}>
                        <Plug className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        {t("apps.copyConfig")}
                      </Button>
                    </Tooltip>
                  </div>
                )}
                {asking && (
                  <div className="mb-1 rounded-lg border border-border/40 bg-secondary/20 p-3 flex flex-col gap-2" role="group" aria-label={t("apps.confirmFor", { app: app.name })}>
                    <p className="ui-body">
                      <Trans
                        t={t}
                        i18nKey={asking === "add" ? "apps.willAdd" : "apps.willRemove"}
                        values={{ path: app.path, via, fileNote }}
                        components={{ path: <span className="break-all font-medium" /> }}
                      />
                    </p>
                    {app.id === "claude_desktop" && app.app_running && (
                      <p className="ui-body font-medium" role="status">
                        {t("apps.quitClaude")}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Tooltip content={asking === "add" ? t("apps.confirmAddHelp") : t("apps.confirmRemoveHelp")}>
                        <Button size="sm" variant="primary" disabled={busy} onClick={() => void run(app, asking)}>
                          {asking === "add" ? t("apps.confirmAdd") : t("apps.confirmRemove")}
                        </Button>
                      </Tooltip>
                      <Tooltip content={t("apps.cancelHelp")}>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPending(null)}>
                          {t("apps.cancel")}
                        </Button>
                      </Tooltip>
                    </div>
                  </div>
                )}
                {note && (
                  <p className={`pb-1 text-meta break-all ${note.ok ? "text-muted-foreground" : "text-destructive"}`} role={note.ok ? "status" : "alert"}>
                    {note.text}
                    {!note.ok && ` ${t("apps.copyFallback")}`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-meta text-muted-foreground/70">{t("apps.restart")}</p>
      </section>

      <section aria-labelledby="oa-copy" className="flex flex-col gap-3">
        <div>
          <h2 id="oa-copy" className="ui-dialog-title">{t("any.heading")}</h2>
          <p className="ui-body text-muted-foreground">
            <Trans t={t} i18nKey="any.intro" values={{ exe: status.exe_path }} components={{ code: <code /> }} />
          </p>
        </div>
        <pre className="rounded-xl border border-border/30 bg-card/50 p-4 text-xs overflow-x-auto select-text">{status.config_json}</pre>
        <div>
          <Tooltip content={t("apps.copyAnyHelp")}>
            <Button size="sm" onClick={() => void copy(status.config_json)}>
              <Plug className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("apps.copyConfig")}
            </Button>
          </Tooltip>
        </div>
      </section>
    </div>
  );
}
