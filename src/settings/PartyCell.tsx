import type { ReactNode } from "react";
import { cn } from "../lib/utils";

/**
 * One row of a party card (You or Them). The two cards share their rows (a CSS subgrid), so each row is
 * as tall as the taller of the two and the same rows line up across the cards (the source, the level,
 * speech to text, language). A row with nothing in it takes no space.
 */
export function Cell({ row, className, children }: { row: number; className?: string; children?: ReactNode }) {
  return (
    <div style={{ gridRow: row }} className={cn("min-w-0 px-4 empty:hidden", className)}>
      {children}
    </div>
  );
}
