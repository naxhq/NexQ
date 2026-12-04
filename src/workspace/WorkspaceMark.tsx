import { VoiceprintMark } from "../voiceprint";
import { cn } from "../lib/utils";
import type { WorkspaceSummary } from "../lib/types";
import { useT } from "../i18n";
import { workspaceDisplayName } from "../lib/displayNames";
import { TruncatedText } from "../ui/TruncatedText";

/** The mark always sits beside the name (it is decoration for assistive tech, the name carries the meaning). */
export function WorkspaceName({
  workspace,
  size = 18,
  className,
  nameClassName,
}: {
  workspace: Pick<WorkspaceSummary, "id" | "name" | "color">;
  size?: number;
  className?: string;
  nameClassName?: string;
}) {
  const t = useT("workspace");
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <VoiceprintMark id={workspace.id} hue={workspace.color} size={size} />
      <TruncatedText text={workspaceDisplayName(workspace, t)} className={cn("", nameClassName)} />
    </span>
  );
}
