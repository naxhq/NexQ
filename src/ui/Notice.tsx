import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, Info, type LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { TruncatedText } from "./TruncatedText";

export type NoticeTone = "warning" | "info" | "danger";

const LOOK: Record<NoticeTone, { Icon: LucideIcon; box: string; mark: string }> = {
  warning: { Icon: AlertTriangle, box: "border-warning/40 bg-warning/10", mark: "text-warning" },
  info: { Icon: Info, box: "border-info/40 bg-info/10", mark: "text-info" },
  danger: { Icon: AlertCircle, box: "border-destructive/40 bg-destructive/10", mark: "text-destructive" },
};

export interface NoticeProps {
  tone?: NoticeTone;
  /** One short sentence. It is cut after two lines when the room is small, with the whole of it on hover. */
  text: string;
  /** What hovering the sentence says besides the text (the full reason, what to do). */
  help?: ReactNode;
  /** Small buttons (`Button size="sm"`, at most one `primary`), drawn right after the sentence. */
  actions?: ReactNode;
  /** `status` for a note, `alert` for something that went wrong (the default follows the tone). */
  role?: "status" | "alert";
  className?: string;
  "data-testid"?: string;
}

/**
 * The one way a panel tells a person something that is not part of its content: a small tone icon, one sentence, and
 * the actions right after it, all in a single row that wraps when the room is small. Not a banner: the buttons sit by the
 * words, not at the far edge. The colours are the theme's own (tinted fill, same-hue edge).
 */
export function Notice({ tone = "info", text, help, actions, role, className, ...rest }: NoticeProps) {
  const { Icon, box, mark } = LOOK[tone];
  return (
    <div
      role={role ?? (tone === "info" ? "status" : "alert")}
      data-tone={tone}
      data-testid={rest["data-testid"]}
      className={cn("ui-body flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border px-2.5 py-1.5", box, className)}
    >
      {/* The icon stays on the sentence's first line when the sentence wraps. */}
      <span className="flex min-w-0 max-w-full items-start gap-2">
        <Icon className={cn("mt-[3px] h-3.5 w-3.5 shrink-0", mark)} aria-hidden="true" />
        <TruncatedText text={text} tip={help} lines={2} className="min-w-0 break-words" />
      </span>
      {actions && <span className="flex flex-wrap items-center gap-1.5">{actions}</span>}
    </div>
  );
}
