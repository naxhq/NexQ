import type { ReactNode } from "react";
import { cn } from "../lib/utils";

export interface SettingsSectionProps {
  /** Short heading of the card. */
  title?: string;
  /** One quiet line under the heading. */
  description?: ReactNode;
  /** Right of the heading (a status chip, one action). */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * One card of a settings page. Its children are SettingRows (and other ui primitives):
 * rows are separated by a hairline, so no tab draws its own dividers.
 */
export function SettingsSection({ title, description, action, className, children }: SettingsSectionProps) {
  return (
    <section className={cn("rounded-xl border border-border/30 bg-card/50 px-5 py-4", className)}>
      {(title || action) && (
        <header className="mb-1 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h3 className="text-sm font-semibold text-primary/80">{title}</h3>}
            {description && <p className="ui-meta mt-0.5 max-w-[70ch] text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className="divide-y divide-border/20 [&>*]:py-3 [&>*:first-child]:pt-1 [&>*:last-child]:pb-1">{children}</div>
    </section>
  );
}
