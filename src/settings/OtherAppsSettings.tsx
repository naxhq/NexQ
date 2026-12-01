import { useCallback, useEffect, useState } from "react";
import { Plug } from "lucide-react";
import { getMcpStatus, installMcpApp, removeMcpApp, setMcpAccess } from "../lib/ipc";
import type { McpAppId, McpAppStatus, McpChange, McpStatus } from "../lib/types";
import { plainError } from "../lib/plainError";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { showToast } from "../stores/toastStore";
import { Button, Segmented, Switch, Tooltip } from "../ui";

type Pending = { app: McpAppId; action: "add" | "remove" } | null;

const STATE_LABEL: Record<McpAppStatus["state"], string> = {
  installed: "Added",
  different: "Points to another NexQ",
  not_installed: "Not added",
};

/** What was done, in a line the user can check against the file. */
export function changeMessage(app: string, action: "add" | "remove", change: McpChange): string {
  if (!change.changed) {
    return action === "add" ? `${app} already has NexQ.` : `${app} did not have NexQ.`;
  }
  const done = action === "add" ? `Added NexQ to ${app}.` : `Removed NexQ from ${app}.`;
  return change.backup ? `${done} The file as it was is saved next to it as ${change.backup}.` : done;
}

/** The problem text NexQ gives for the Microsoft Store build of Claude Desktop (see mcp_install). */
const STORE_BUILD = /Microsoft Store/;

/** Where the text goes once another app has read it. */
export const DATA_FLOW_NOTE = "Apps you connect send what they read to their own AI service.";

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`${what} copied`, "success");
  } catch {
    showToast("Couldn't copy. Select the text and copy it yourself.", "error");
  }
}

/** Settings → Intelligence: let other AI apps read the meetings, and add NexQ to them. */
export function OtherAppsSettings() {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Partial<Record<McpAppId, { ok: boolean; text: string }>>>({});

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
      setNotes((n) => ({ ...n, [app.id]: { ok: true, text: changeMessage(app.name, action, change) } }));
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
        {loadError ?? "Loading…"}
      </p>
    );
  }

  const live = workspaces.filter((w) => !w.archived);

  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Use NexQ in other AI apps" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <p className="ui-body text-muted-foreground">
            Claude, Cursor, Codex and OpenCode can search your meetings, read summaries and read transcripts, even when NexQ is closed. They only read; NexQ changes nothing.
          </p>
          <p className="ui-body text-muted-foreground">{DATA_FLOW_NOTE}</p>
        </div>
        <div className="rounded-xl border border-border/30 bg-card/50 p-5 flex flex-col gap-4">
          <Switch
            checked={status.enabled}
            onChange={(on) => void saveAccess(on, status.workspace_ids)}
            label="Let other AI apps read your meetings"
            description="Off until you turn it on. While it is off, those apps get an error that says how to turn it on."
          />
          {status.enabled && (
            <div>
              <span className="text-xs font-medium text-foreground/80">Workspaces they can read</span>
              <div className="mt-2">
                <Segmented<"all" | "only">
                  label="Workspaces other apps can read"
                  value={onlyThese ? "only" : "all"}
                  onChange={(v) => (v === "all" ? chooseAll() : chooseOnly())}
                  options={[
                    { value: "all", label: "All workspaces" },
                    { value: "only", label: "Only these", disabled: live.length === 0 },
                  ]}
                />
              </div>
              {onlyThese && (
                <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Workspaces other apps can read">
                  {live.map((w) => {
                    const on = status.workspace_ids.includes(w.id);
                    const last = on && status.workspace_ids.length === 1;
                    return (
                      <Tooltip key={w.id} content="Pick another first, or choose All workspaces" disabled={!last}>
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
                          {w.name}
                        </button>
                      </Tooltip>
                    );
                  })}
                </div>
              )}
              <p className="mt-1.5 text-meta text-muted-foreground/70">
                {onlyThese
                  ? "Only the picked workspaces can be read. Other meetings do not show up at all. To stop all access, turn the switch off."
                  : "Every workspace can be read."}
              </p>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="oa-apps" className="flex flex-col gap-3">
        <div>
          <h2 id="oa-apps" className="ui-dialog-title">Add NexQ to an app</h2>
          <p className="ui-body text-muted-foreground">
            Each button shows the file first and changes nothing until you confirm. Your other entries stay as they are, and a dated copy of the file is saved next to it before it is changed.
          </p>
        </div>
        <ul className="flex flex-col gap-2">
          {status.apps.map((app) => {
            const asking = pending?.app === app.id ? pending.action : null;
            const note = notes[app.id];
            const installed = app.state !== "not_installed";
            return (
              <li key={app.id} className="rounded-xl border border-border/30 bg-card/50 p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="ui-body font-medium">{app.name}</span>
                    <span
                      className={`ml-2 text-meta ${app.state === "installed" ? "text-primary" : "text-muted-foreground"}`}
                    >
                      {STATE_LABEL[app.state]}
                    </span>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {app.state !== "installed" && (
                      <Button
                        size="sm"
                        variant="quiet"
                        disabled={busy || !!app.problem}
                        onClick={() => setPending({ app: app.id, action: "add" })}
                        aria-label={`${app.state === "different" ? "Update" : "Add to"} ${app.name}`}
                      >
                        {app.state === "different" ? "Update" : "Add"}
                      </Button>
                    )}
                    {installed && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || !!app.problem}
                        onClick={() => setPending({ app: app.id, action: "remove" })}
                        aria-label={`Remove from ${app.name}`}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
                <p className="text-meta text-muted-foreground/70 break-all">{app.path}</p>
                {app.problem && (
                  <div className="flex items-start justify-between gap-3">
                    {/* The Store build of Claude Desktop is not an error: NexQ leaves its file alone on purpose. */}
                    <p
                      className={`text-meta ${STORE_BUILD.test(app.problem) ? "text-muted-foreground" : "text-destructive"}`}
                      role={STORE_BUILD.test(app.problem) ? "status" : "alert"}
                    >
                      {app.problem}
                    </p>
                    <Button size="sm" variant="quiet" className="shrink-0" aria-label={`Copy config for ${app.name}`} onClick={() => void copy(status.config_json, "Config")}>
                      <Plug className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Copy config
                    </Button>
                  </div>
                )}
                {asking && (
                  <div className="rounded-lg border border-border/40 bg-secondary/20 p-3 flex flex-col gap-2" role="group" aria-label={`Confirm for ${app.name}`}>
                    <p className="ui-body">
                      {asking === "add" ? "NexQ will add itself to" : "NexQ will take itself out of"}{" "}
                      <span className="break-all font-medium">{app.path}</span>
                      {app.method === "cli" && ` using ${app.name}'s own command`}.
                      {app.file_exists ? " The file as it is now is copied first." : " The file does not exist yet and will be created."}
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="primary" disabled={busy} onClick={() => void run(app, asking)}>
                        {asking === "add" ? "Add NexQ" : "Remove NexQ"}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPending(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
                {note && (
                  <p className={`text-meta break-all ${note.ok ? "text-muted-foreground" : "text-destructive"}`} role={note.ok ? "status" : "alert"}>
                    {note.text}
                    {!note.ok && " You can copy the config below and add it yourself."}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-meta text-muted-foreground/70">Restart the app after adding NexQ so it picks the change up.</p>
      </section>

      <section aria-labelledby="oa-copy" className="flex flex-col gap-3">
        <div>
          <h2 id="oa-copy" className="ui-dialog-title">Any other app</h2>
          <p className="ui-body text-muted-foreground">
            For an app that takes MCP servers from a JSON file, copy this. It starts <code>{status.exe_path}</code> with <code>--mcp</code>.
          </p>
        </div>
        <pre className="rounded-xl border border-border/30 bg-card/50 p-4 text-xs overflow-x-auto select-text">{status.config_json}</pre>
        <div>
          <Button size="sm" onClick={() => void copy(status.config_json, "Config")}>
            <Plug className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Copy config
          </Button>
        </div>
      </section>
    </div>
  );
}
