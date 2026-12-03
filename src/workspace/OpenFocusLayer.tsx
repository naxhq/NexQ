import { Suspense, useEffect, useState } from "react";
import { Dialog, Button } from "../ui";
import { getLibraryFilePath, revealLibraryFile } from "../lib/ipc";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { TalkingPointsDialog } from "./slots";
import { hintClass } from "./styles";
import { messageOf } from "../lib/plainError";
import { useT } from "../i18n";


/** A file inside a Library folder: its path as the backend checked it, and a way to show it. */
function FolderFileDialog({ folderId, subPath, onClose }: { folderId: string; subPath: string; onClose: () => void }) {
  const t = useT("workspace");
  const [path, setPath] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getLibraryFilePath(folderId, subPath)
      .then((p) => live && setPath(p))
      .catch((e) => live && setRefused(messageOf(e)));
    return () => {
      live = false;
    };
  }, [folderId, subPath]);

  const reveal = async () => {
    setRevealError(null);
    try {
      await revealLibraryFile(folderId, subPath);
      onClose();
    } catch (e) {
      setRevealError(messageOf(e));
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t("openFile.title")}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>
            {t("common.close")}
          </Button>
          <Button variant="primary" onClick={() => void reveal()} disabled={!path}>
            {t("openFile.openFolder")}
          </Button>
        </>
      }
    >
      {refused ? (
        <p role="alert" className="ui-body text-foreground">
          {t("openFile.refused", { error: refused })}
        </p>
      ) : (
        <>
          <p className="ui-body break-all text-foreground">{path ?? t("openFile.looking")}</p>
          <p className={`${hintClass} mt-2`}>{t("openFile.note")}</p>
        </>
      )}
      {revealError && (
        <p role="alert" className="ui-body mt-2 text-destructive">
          {t("openFile.revealFailed", { error: revealError })}
        </p>
      )}
    </Dialog>
  );
}

/**
 * What a click on a source asks for beyond a meeting or a Library row: a file
 * inside a folder (the checked path, with "Open folder") and a talking point
 * (its editor). Documents and folders are marked in the Library itself.
 */
export function OpenFocusLayer() {
  const focus = useWorkspaceStore((s) => s.focus);
  const close = () => useWorkspaceStore.setState({ focus: null });

  if (!focus) return null;

  if (focus.kind === "talking_point") {
    return (
      <Suspense fallback={null}>
        {/* The slot resolves to the dialog when it exists; `initialId` opens on the note that was cited. */}
        <TalkingPointsDialog workspaceId={focus.workspaceId} {...({ open: true, onClose: close, initialId: focus.refId } as object)} />
      </Suspense>
    );
  }

  if (focus.kind === "folder" && focus.subRef) {
    return <FolderFileDialog key={focus.nonce} folderId={focus.refId} subPath={focus.subRef} onClose={close} />;
  }
  return null;
}
