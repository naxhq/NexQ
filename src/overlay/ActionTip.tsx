import type { ReactNode } from "react";
import { Kbd } from "../ui";

/**
 * The content of a key action's tooltip: its name, its keyboard shortcut (when it has one) and,
 * in a second line, what it does. Plain text, so it stays inside the window under hide-from-screen-share.
 */
export function ActionTip({ name, shortcut, help }: { name: ReactNode; shortcut?: string; help?: ReactNode }) {
  return (
    <span className="block">
      <span className="flex items-center gap-1.5 font-semibold">
        {name}
        {shortcut ? <Kbd>{shortcut}</Kbd> : null}
      </span>
      {help ? <span className="mt-0.5 block text-muted-foreground">{help}</span> : null}
    </span>
  );
}
