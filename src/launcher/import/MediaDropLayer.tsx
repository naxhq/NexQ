import { FileAudio } from "lucide-react";
import { useCallback } from "react";
import { useTauriFileDrop } from "../../context/FileUpload";
import { showToast } from "../../stores/toastStore";
import { dropOverlayFor, routeDrop } from "./importForm";
import { useImportDialog } from "./importDialogStore";

/**
 * Audio and video files dropped on the launcher open "Add a meeting from a recording".
 * Documents are left alone: the workspace's own drop handler adds them to its library
 * (see `WorkspaceHome`). A drop of both kinds does both.
 *
 * While media is dragged over the window a full-window overlay says what the drop will do.
 */
export function MediaDropLayer({ enabled = true }: { enabled?: boolean }) {
  const show = useImportDialog((s) => s.show);
  const { dragging, paths: over } = useTauriFileDrop(
    useCallback(
      (ok, skipped) => {
        const { media } = routeDrop([...ok, ...skipped]);
        if (media.length === 0) return;
        if (media.length > 1) showToast("One recording at a time: the first one is open. Add the others after it.", "info");
        show(media[0]);
      },
      [show],
    ),
    enabled,
  );

  if (!dragging || dropOverlayFor(over) !== "meeting") return null;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-0 z-[60] flex flex-col items-center justify-center gap-2 border-2 border-dashed border-primary bg-background/90">
      <FileAudio className="h-7 w-7 text-primary" aria-hidden="true" />
      <p className="ui-section text-foreground">Drop to add a meeting</p>
      <p className="ui-meta text-muted-foreground">Audio or video: it becomes a past meeting with a transcript</p>
    </div>
  );
}
