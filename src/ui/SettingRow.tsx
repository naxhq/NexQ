import { useId, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { HelpTip, type HelpContent } from "./HelpTip";

/** The ids a row gives its control, for controls that need to point at the label or the notes. */
export interface SettingRowIds {
  /** Put on the control (an input, a select) so the label is its name. */
  controlId: string;
  labelId: string;
  /** The description and the disabled reason, for aria-describedby. */
  describedBy: string | undefined;
}

export interface SettingRowProps {
  /** Plain words, one line. Also what the help button is named after ("About <label>"). */
  label: string;
  description?: ReactNode;
  /** Help is required: what it does, the trade-off, the default. See HelpContent. */
  help: HelpContent;
  /** Why the control cannot be used right now, shown under the description. */
  disabledReason?: string;
  /** Dims the row's text. The control itself still needs its own `disabled`. */
  disabled?: boolean;
  /** "inline": the control sits at the right (default). "stacked": it goes under the text. */
  layout?: "inline" | "stacked";
  className?: string;
  /** The control. A function receives the row's ids. */
  children: ReactNode | ((ids: SettingRowIds) => ReactNode);
}

/**
 * One setting: label, short description, control, and the help button (always there).
 * Every settings screen is made of these, so each control has the same help behaviour.
 */
export function SettingRow({ label, description, help, disabledReason, disabled, layout = "inline", className, children }: SettingRowProps) {
  const id = useId();
  const ids: SettingRowIds = {
    controlId: `${id}-c`,
    labelId: `${id}-l`,
    describedBy: [description ? `${id}-d` : null, disabledReason ? `${id}-r` : null].filter(Boolean).join(" ") || undefined,
  };
  return (
    <div
      role="group"
      aria-labelledby={ids.labelId}
      data-help-row=""
      className={cn(
        "group/row flex gap-x-4 gap-y-2 py-2.5",
        // The control goes under the text when the row is too narrow for both (a long label, a small window).
        layout === "inline" ? "flex-wrap items-start justify-between" : "flex-col",
        className,
      )}
    >
      <div className={cn("min-w-0", layout === "inline" && "min-w-[12rem] flex-1", disabled && "opacity-60")}>
        <div className="flex items-center">
          <label id={ids.labelId} htmlFor={ids.controlId} className="ui-body min-w-0 text-foreground">
            {label}
          </label>
          <HelpTip label={label} {...help} className="ml-0.5" />
        </div>
        {description && (
          <p id={`${id}-d`} className="ui-meta max-w-[70ch] text-muted-foreground">
            {description}
          </p>
        )}
        {disabledReason && (
          <p id={`${id}-r`} className="ui-meta mt-0.5 max-w-[70ch] text-muted-foreground">
            {disabledReason}
          </p>
        )}
      </div>
      <div className={cn(layout === "inline" && "max-w-full shrink-0")}>{typeof children === "function" ? children(ids) : children}</div>
    </div>
  );
}
