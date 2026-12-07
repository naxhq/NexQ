import type { LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { Tooltip } from "./Tooltip";

export type Tone = "primary" | "success" | "warning" | "info" | "muted";

/** The colours of a status pill, all from the theme: the fill is the same hue at 15%, the text its readable token. */
export const TONES: Record<Tone, string> = {
  primary: "bg-primary/15 text-primary",
  success: "bg-success/15 text-success",
  warning: "bg-warning/15 text-warning",
  info: "bg-info/15 text-info",
  muted: "bg-muted text-muted-foreground",
};

/** One status pill: an icon and a word, with what it means on hover. Used by the dashboard's meeting rows and the People dialog. */
export function StatusPill({ tone, icon: Icon, label, help, pulse }: { tone: Tone; icon: LucideIcon; label: string; help: string; pulse?: boolean }) {
  return (
    <Tooltip content={help}>
      <span className={cn("ui-meta inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-px font-medium", TONES[tone])}>
        <Icon className={cn("h-3 w-3", pulse && "animate-pulse motion-reduce:animate-none")} aria-hidden="true" />
        {label}
      </span>
    </Tooltip>
  );
}
