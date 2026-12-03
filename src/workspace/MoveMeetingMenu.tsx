import type { ReactNode } from "react";
import { FolderInput } from "lucide-react";
import { Menu, type MenuTriggerProps, Button, IconButton, Tooltip } from "../ui";
import { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import { showToast } from "../stores/toastStore";
import { useWorkspaceStore } from "../stores/workspaceStore";
import { cn } from "../lib/utils";
import { moveMeetingTo } from "./meetingScope";

export interface MoveMeetingMenuProps {
  meetingId: string;
  /** Where it is filed now (shown ticked); "general" when unknown. */
  currentWorkspaceId?: string;
  /** `icon` for a row, `button` for a header ("Move to workspace"). */
  variant?: "icon" | "button";
  /** The words on the `button` variant ("Move to workspace" by default). */
  buttonLabel?: string;
  onMoved?: (workspaceId: string) => void;
  className?: string;
}

/**
 * "Move to workspace": a menu of the workspaces a meeting can be filed in.
 * Exported for the rail and for the meeting details header.
 */
export function MoveMeetingMenu({ meetingId, currentWorkspaceId = "general", variant = "icon", buttonLabel, onMoved, className }: MoveMeetingMenuProps) {
  const t = useT("workspace");
  const buttonText = buttonLabel ?? t("move.label");
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const targets = workspaces.filter((w) => !w.archived || w.id === currentWorkspaceId);

  const items = targets.map((w) => ({
    id: w.id,
    label: workspaceDisplayName(w, t),
    checked: w.id === currentWorkspaceId,
    disabled: w.id === currentWorkspaceId,
    onSelect: () => {
      moveMeetingTo(meetingId, w.id)
        .then(() => {
          showToast(t("move.moved", { name: workspaceDisplayName(w, t) }), "success");
          onMoved?.(w.id);
        })
        .catch((e) => showToast(t("move.failed", { error: e instanceof Error ? e.message : String(e) }), "error"));
    },
  }));

  return (
    <Menu
      label={t("move.label")}
      items={items}
      align="end"
      className={className}
      renderTrigger={(props: MenuTriggerProps, state): ReactNode =>
        variant === "icon" ? (
          <Tooltip content={t("help.moveMeeting")}>
            <IconButton
              {...props}
              onClick={(e) => {
                e.stopPropagation();
                props.onClick();
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                props.onKeyDown(e);
              }}
              aria-label={t("move.label")} className={cn(state.open && "bg-accent text-foreground")}>
              <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
            </IconButton>
          </Tooltip>
        ) : (
          <Tooltip content={t("help.moveMeeting")}>
            <Button variant="ghost" {...props} className={cn(state.open && "bg-accent text-foreground")}>
              <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
              {buttonText}
            </Button>
          </Tooltip>
        )
      }
    />
  );
}
