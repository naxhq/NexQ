import type { ReactNode } from "react";
import { HelpTip } from "./HelpTip";

export interface InfoTipProps {
  /** What the help says. */
  children: ReactNode;
  /** What it explains ("About searching a folder's text"). */
  label: string;
  className?: string;
}

/**
 * Kept so older call sites keep working: it is a HelpTip. New code uses HelpTip, Term or SettingRow.
 * HelpTip names its button "About <label>", so a leading "About " is dropped here.
 */
export function InfoTip({ children, label, className }: InfoTipProps) {
  return (
    <HelpTip label={label.replace(/^About\s+/i, "")} className={className}>
      {children}
    </HelpTip>
  );
}
