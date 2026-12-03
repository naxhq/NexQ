import { useEffect, useRef, useState } from "react";
import { Dialog, Button, Tooltip } from "../ui";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import type { WorkspaceDetail, WorkspaceSummary } from "../lib/types";
import { fieldClass, hintClass, labelClass } from "./styles";

/** Copies name, look, instructions, library and talking points; not meetings, chats, memory or secrets. */
export function CloneDialog({
  workspace,
  onClose,
}: {
  workspace: WorkspaceSummary | null;
  onClose: (created?: WorkspaceDetail) => void;
}) {
  const t = useT("workspace");
  const clone = useWorkspaceStore((s) => s.clone);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (workspace) {
      setName(t("clone.defaultName", { name: workspaceDisplayName(workspace, t) }));
      setBusy(false);
      setError(null);
    }
  }, [workspace]);

  if (!workspace) return null;
  const trimmed = name.trim();
  const clash = workspaces.some((w) => [w.name, workspaceDisplayName(w, t)].some((n) => n.trim().toLowerCase() === trimmed.toLowerCase()));
  const invalid = !trimmed || clash;

  const run = async () => {
    if (invalid || busy) return;
    setBusy(true);
    setError(null);
    try {
      onClose(await clone(workspace.id, trimmed));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={() => !busy && onClose()}
      title={t("clone.title", { name: workspaceDisplayName(workspace, t) })}
      description={t("clone.description")}
      size="sm"
      dismissible={!busy}
      initialFocusRef={input}
      footer={
        <>
          <Button  onClick={() => onClose()} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Tooltip content={t("help.clone")}>
            <Button variant="primary" onClick={run} disabled={invalid || busy}>
              {busy ? t("clone.cloning") : t("clone.confirm")}
            </Button>
          </Tooltip>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <div className="mb-4 space-y-3">
          <section aria-label={t("clone.copiedLabel")}>
            <h3 className="ui-section text-foreground">{t("clone.copiedTitle")}</h3>
            <p className="ui-body text-muted-foreground">
              {t("clone.copiedBody")}
            </p>
          </section>
          <section aria-label={t("clone.notCopiedLabel")}>
            <h3 className="ui-section text-foreground">{t("clone.notCopiedTitle")}</h3>
            <p className="ui-body text-muted-foreground">
              {t("clone.notCopiedBody")}
            </p>
          </section>
        </div>
        <label htmlFor="ws-clone-name" className={labelClass}>
          {t("clone.nameLabel")}
        </label>
        <input id="ws-clone-name" ref={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={fieldClass} />
        {clash && trimmed && <p className={`${hintClass} mt-1 text-destructive`}>{t("clone.nameClash")}</p>}
        {error && (
          <p role="alert" className="ui-body mt-2 text-destructive">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
