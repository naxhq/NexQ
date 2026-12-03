import type { ReactNode } from "react";

/** The body of a tooltip: the control's name (with its key, if it has one), then one plain sentence on what it does. */
export function TipBody({ name, help, keys }: { name: string; help?: string; keys?: ReactNode }) {
  return (
    <span className="block">
      <span className="inline-flex items-center gap-2 font-medium">
        {name}
        {keys}
      </span>
      {help && <span className="mt-0.5 block text-muted-foreground">{help}</span>}
    </span>
  );
}
