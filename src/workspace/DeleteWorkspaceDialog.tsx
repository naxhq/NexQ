import { useEffect, useState } from "react";
import { Dialog, Button, Tooltip } from "../ui";
import i18n, { formatList, useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { listMemory } from "../lib/ipc";
import type { WorkspaceSummary } from "../lib/types";
import { hintClass } from "./styles";

type Choice = "move" | "archive" | "delete";

/** What deleting a workspace would touch, in words ("12 meetings and 2 chats"). */
export function describeContents(w: Pick<WorkspaceSummary, "meeting_count" | "chat_count">): string {
  return formatList([i18n.t("workspace:allWorkspaces.countMeetings", { count: w.meeting_count }), i18n.t("workspace:allWorkspaces.countChats", { count: w.chat_count })]);
}

/** What the memory of a deleted workspace does: it is deleted with it, and the number is said. */
export function memoryDeleted(count: number | null): string {
  if (count === null) return i18n.t("workspace:deleteWorkspace.memoryUnknown");
  if (count === 0) return i18n.t("workspace:deleteWorkspace.memoryNone");
  return i18n.t("workspace:deleteWorkspace.memoryCount", { count });
}

/**
 * Deleting a workspace asks what happens to its meetings and chats: move them
 * to General (the default), archive the workspace instead, or delete them.
 * Files in the library are never deleted from here.
 */
export function DeleteWorkspaceDialog({
  workspace,
  onClose,
}: {
  workspace: WorkspaceSummary | null;
  onClose: (done: boolean) => void;
}) {
  const t = useT("workspace");
  const remove = useWorkspaceStore((s) => s.remove);
  const archive = useWorkspaceStore((s) => s.archive);
  const [choice, setChoice] = useState<Choice>("move");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Saved memory goes with the workspace in every choice but Archive: say how much.
  const [memory, setMemory] = useState<number | null>(null);

  useEffect(() => {
    if (workspace) {
      setChoice("move");
      setBusy(false);
      setError(null);
    }
  }, [workspace]);
  const workspaceId = workspace?.id;
  useEffect(() => {
    if (!workspaceId) return;
    let live = true;
    setMemory(null);
    listMemory(workspaceId)
      .then((items) => live && setMemory(Array.isArray(items) ? items.filter((m) => m.status === "saved").length : 0))
      .catch(() => live && setMemory(null));
    return () => {
      live = false;
    };
  }, [workspaceId]);

  if (!workspace) return null;
  const contents = describeContents(workspace);
  const options: Array<{ id: Choice; title: string; body: string }> = [
    {
      id: "move",
      title: t("deleteWorkspace.moveTitle"),
      body: t("deleteWorkspace.moveBody", { contents, memory: memoryDeleted(memory) }),
    },
    { id: "archive", title: t("deleteWorkspace.archiveTitle"), body: t("deleteWorkspace.archiveBody") },
    {
      id: "delete",
      title: t("deleteWorkspace.deleteTitle"),
      body: memory ? t("deleteWorkspace.deleteBodyWithMemory", { contents, count: memory }) : t("deleteWorkspace.deleteBody", { contents }),
    },
  ];
  const confirmLabel = choice === "move" ? t("deleteWorkspace.confirmMove") : choice === "archive" ? t("deleteWorkspace.confirmArchive") : t("deleteWorkspace.confirmDelete");
  const confirmHelp = choice === "move" ? t("help.deleteMove") : choice === "archive" ? t("help.deleteArchive") : t("help.deleteEverything");

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      if (choice === "archive") await archive(workspace.id, true);
      else await remove(workspace.id, choice);
      onClose(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={() => !busy && onClose(false)}
      title={t("deleteWorkspace.title", { name: workspaceDisplayName(workspace, t) })}
      description={t("deleteWorkspace.description")}
      dismissible={!busy}
      footer={
        <>
          <Button onClick={() => onClose(false)} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Tooltip content={confirmHelp}>
            <Button variant={choice === "delete" ? "danger" : "primary"} onClick={run} disabled={busy}>
              {busy ? t("deleteWorkspace.working") : confirmLabel}
            </Button>
          </Tooltip>
        </>
      }
    >
      <div role="radiogroup" aria-label={t("deleteWorkspace.groupLabel")} className="space-y-1">
        {options.map((o) => (
          <label
            key={o.id}
            className={`flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-accent ${choice === o.id ? "bg-accent" : ""}`}
          >
            <input
              type="radio"
              name="ws-delete-choice"
              checked={choice === o.id}
              onChange={() => setChoice(o.id)}
              className="mt-1 h-3.5 w-3.5 accent-[hsl(var(--primary))]"
            />
            <span className="min-w-0">
              <span className="ui-section block text-foreground">{o.title}</span>
              <span className={`${hintClass} block`}>{o.body}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="ui-body mt-3 text-destructive">
          {error}
        </p>
      )}
    </Dialog>
  );
}
