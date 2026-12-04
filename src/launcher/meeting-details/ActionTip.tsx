import type { ReactElement } from "react";
import { Kbd, Tooltip } from "../../ui";

interface Props {
  /** What the control is called. */
  name: string;
  /** The key that does the same, as the person reads it ("Ctrl+Z"). */
  shortcut?: string;
  /** What it does, one or two plain sentences. */
  effect: string;
  /** The one element it describes. */
  children: ReactElement<Record<string, unknown>>;
}

/** A Tooltip for a key action: its name, its shortcut when there is one, and what it does. */
export function ActionTip({ name, shortcut, effect, children }: Props) {
  return (
    <Tooltip
      content={
        <span className="block space-y-0.5">
          <span className="flex items-center gap-1.5 font-semibold">
            <span>{name}</span>
            {shortcut && <Kbd>{shortcut}</Kbd>}
          </span>
          <span className="block text-muted-foreground">{effect}</span>
        </span>
      }
    >
      {children}
    </Tooltip>
  );
}
