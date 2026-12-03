import { useCallback, useEffect, useId, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderPlus, HelpCircle, Plus } from "lucide-react";
import { useT } from "../i18n";
import { Button, HelpTip, Tooltip } from "../ui";
import type { McpServer, NotesFolderInfo } from "../lib/types";
import { checkMcpServer, deleteMcpSecrets, inspectNotesFolder } from "../lib/ipc";
import { useConfigStore } from "../stores/configStore";
import { useSourcesStore } from "../stores/sourcesStore";
import { showToast } from "../stores/toastStore";
import { NotesFolderCard } from "./NotesFolderCard";
import { McpServerCard } from "./McpServerCard";
import { AddMcpServerDialog } from "./AddMcpServerDialog";
import { SourcesGuideModal } from "./SourcesGuideModal";
import { McpPermissionNotice } from "./McpPermissionNotice";
import {
  addNotesFolder,
  errorText,
  folderNameOf,
  markMcpNoticeSeen,
  patchMcpServer,
  patchNotesFolder,
  removeMcpServerDurably,
  samePath,
  removeNotesFolder,
  applyCheckResult,
} from "./sourcesActions";
import { isCliAgent } from "../lib/cliAgents";

interface PersonalSourcesEditorProps {
  /** `compact` on the launcher main screen, `full` in Settings. */
  variant: "compact" | "full";
}

function GroupHeader({
  title,
  help,
  tone,
  onGuide,
  children,
}: {
  title: string;
  help: string;
  tone: "highlight" | "primary";
  onGuide: () => void;
  children: React.ReactNode;
}) {
  const t = useT("settings-sources");
  return (
    <div className="mb-2 flex items-center gap-1" data-help-row>
      <span className={`mr-1 h-1.5 w-1.5 rounded-full ${tone === "highlight" ? "bg-highlight" : "bg-primary"}`} aria-hidden />
      <h3 className="text-xs font-semibold text-foreground">{title}</h3>
      <HelpTip label={title} body={help} />
      <Tooltip content={t("guide.linkHelp")}>
        <Button size="sm" variant="ghost" onClick={onGuide} className="ml-1 h-6 px-1.5 text-xs">
          <HelpCircle className="h-3 w-3" />
          {t("guide.link")}
        </Button>
      </Tooltip>
      <div className="ml-auto">{children}</div>
    </div>
  );
}

const addButton =
  "ui-focus flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-border/40 bg-card/30 px-2.5 py-1 text-xs font-medium text-muted-foreground outline-none transition-all duration-150 hover:border-border/60 hover:bg-accent/30 hover:text-foreground active:scale-[0.98]";

export function PersonalSourcesEditor({ variant }: PersonalSourcesEditorProps) {
  const t = useT("settings-sources");
  const config = useSourcesStore((s) => s.config);
  const pushError = useSourcesStore((s) => s.pushError);
  const provider = useConfigStore((s) => s.llmProvider);
  const gatingId = useId();
  const gated = !isCliAgent(provider);

  const [infos, setInfos] = useState<Record<string, NotesFolderInfo>>({});
  const [folderError, setFolderError] = useState<string | null>(null);
  const [checking, setChecking] = useState<Set<string>>(new Set());
  // Servers whose tool list opens by itself once their first Check worked.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [guide, setGuide] = useState<"notes" | "tools" | null>(null);
  const [dialog, setDialog] = useState<{ editing?: McpServer } | null>(null);
  const [showNotice, setShowNotice] = useState(false);

  // Look at each folder when it appears or its path changes, not on every edit.
  const inspected = useRef(new Map<string, string>());
  const lookAt = useCallback((id: string, path: string) => {
    inspected.current.set(id, path);
    inspectNotesFolder(path)
      .then((info) => setInfos((prev) => ({ ...prev, [id]: info })))
      .catch(() => setInfos((prev) => ({ ...prev, [id]: { exists: false, md_count: 0, truncated: false, problem: null } })));
  }, []);
  useEffect(() => {
    for (const f of config.notes_folders) {
      if (inspected.current.get(f.id) !== f.path) lookAt(f.id, f.path);
    }
  }, [config.notes_folders, lookAt]);

  const addFolder = async () => {
    setFolderError(null);
    let picked: string | string[] | null;
    try {
      picked = await open({ directory: true, title: t("notes.choose") });
    } catch (e) {
      setFolderError(errorText(e));
      return;
    }
    if (!picked || typeof picked !== "string") return;
    if (config.notes_folders.some((f) => samePath(f.path, picked))) {
      setFolderError(t("notes.alreadyAdded"));
      return;
    }
    let info: NotesFolderInfo;
    try {
      info = await inspectNotesFolder(picked);
    } catch (e) {
      setFolderError(errorText(e));
      return;
    }
    // A folder that can't be used is not added, and never switched on.
    if (!info.exists) {
      setFolderError(t("folder.notFound"));
      return;
    }
    if (info.problem) {
      setFolderError(info.problem);
      return;
    }
    const id = crypto.randomUUID();
    inspected.current.set(id, picked);
    setInfos((prev) => ({ ...prev, [id]: info }));
    await addNotesFolder({ id, label: folderNameOf(picked), path: picked, enabled: true });
  };

  const check = async (server: McpServer, expand = false) => {
    setChecking((prev) => new Set(prev).add(server.id));
    try {
      const result = await checkMcpServer(server.id);
      await applyCheckResult(result);
      if (expand && result.last_check?.ok) setExpanded((prev) => new Set(prev).add(server.id));
    } catch (e) {
      showToast(t("toast.checkFailed", { name: server.label, error: errorText(e) }), "error");
    } finally {
      setChecking((prev) => {
        const next = new Set(prev);
        next.delete(server.id);
        return next;
      });
    }
  };

  const removeServer = async (server: McpServer) => {
    // The removal is saved first; the secrets go only after that (and the backend,
    // which forgets them too, hears of it last). A failed save keeps the server.
    try {
      await removeMcpServerDurably(server.id, async () => {
        try {
          await deleteMcpSecrets(server.id);
        } catch (e) {
          showToast(t("toast.forgetFailed", { name: server.label, error: errorText(e) }), "warning");
        }
      });
    } catch (e) {
      showToast(t("toast.removeFailed", { name: server.label, error: errorText(e) }), "error");
    }
  };

  const compact = variant === "compact";

  return (
    <div className="space-y-3">
      {gated && (
        <p id={gatingId} className="rounded-lg border border-border/40 bg-secondary/30 px-3 py-2 text-xs text-muted-foreground">
          {t("gating")}
        </p>
      )}

      <div className={`space-y-5 transition-opacity duration-200 ${gated ? "opacity-60" : ""}`} aria-describedby={gated ? gatingId : undefined}>
        {!compact && (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t("intro")}
          </p>
        )}

        {pushError && (
          <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-1.5 text-xs text-destructive">
            {pushError}
          </p>
        )}

        {/* Notes */}
        <section aria-label={t("notes.sectionLabel")}>
          <GroupHeader title={t("notes.title")} help={t("notes.help")} tone="highlight" onGuide={() => setGuide("notes")}>
            <Tooltip content={t("notes.addHelp")}>
              <button type="button" onClick={addFolder} className={addButton}>
                <FolderPlus className="h-3 w-3" />
                {t("notes.add")}
              </button>
            </Tooltip>
          </GroupHeader>
          {folderError && (
            <p role="alert" className="mb-2 text-xs text-destructive">
              {folderError}
            </p>
          )}
          {config.notes_folders.length === 0 ? (
            <p className="text-xs text-muted-foreground/80">{t("notes.empty")}</p>
          ) : (
            <div className="space-y-2">
              {config.notes_folders.map((f) => (
                <NotesFolderCard
                  key={f.id}
                  folder={f}
                  info={infos[f.id]}
                  onToggle={(enabled) => void patchNotesFolder(f.id, { enabled })}
                  onRename={(label) => void patchNotesFolder(f.id, { label })}
                  onRemove={() => void removeNotesFolder(f.id)}
                />
              ))}
            </div>
          )}
        </section>

        {/* Tools */}
        <section aria-label={t("tools.sectionLabel")}>
          <GroupHeader title={t("tools.title")} help={t("tools.help")} tone="primary" onGuide={() => setGuide("tools")}>
            <Tooltip content={t("tools.addHelp")}>
              <button type="button" onClick={() => setDialog({})} className={addButton}>
                <Plus className="h-3 w-3" />
                {t("tools.add")}
              </button>
            </Tooltip>
          </GroupHeader>
          {config.mcp_servers.length === 0 ? (
            <p className="text-xs text-muted-foreground/80">{t("tools.empty")}</p>
          ) : (
            <div className="space-y-2">
              {config.mcp_servers.map((s) => (
                <McpServerCard
                  key={s.id}
                  server={s}
                  checking={checking.has(s.id)}
                  autoOpen={expanded.has(s.id)}
                  onToggle={(enabled) => void patchMcpServer(s.id, (cur) => ({ ...cur, enabled }))}
                  onCheck={() => void check(s)}
                  onEdit={() => setDialog({ editing: s })}
                  onRemove={() => void removeServer(s)}
                  onToolToggle={(name, allowed) =>
                    void patchMcpServer(s.id, (cur) => ({
                      ...cur,
                      tools: cur.tools.map((tool) => (tool.name === name ? { ...tool, allowed } : tool)),
                    }))
                  }
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {guide && <SourcesGuideModal kind={guide} onClose={() => setGuide(null)} />}
      {dialog && (
        <AddMcpServerDialog
          editing={dialog.editing}
          onClose={() => setDialog(null)}
          onAdded={(servers, alreadySaved) => {
            // Only an added server, not an edit of one the user already knew.
            if (!dialog.editing && !useSourcesStore.getState().config.mcp_notice_seen) setShowNotice(true);
            // A new or edited server starts off: check it now and show its tools,
            // so the switch can be turned on. One Settings already had is only linked.
            for (const s of servers) if (!s.needs_sign_in && !alreadySaved.some((a) => a.id === s.id)) void check(s, true);
          }}
        />
      )}
      {showNotice && (
        <McpPermissionNotice
          onDismiss={() => {
            setShowNotice(false);
            void markMcpNoticeSeen();
          }}
        />
      )}
    </div>
  );
}
