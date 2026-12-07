import { UserRound } from "lucide-react";
import { cn } from "../lib/utils";
import { initialOf } from "./peopleModel";

/** The round mark of a person: their first letter in their color (a person icon for you). Decorative: the name sits next to it. */
export function PersonAvatar({ color, label, self = false, size = "md", className }: { color: string; label: string; self?: boolean; size?: "md" | "lg"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-foreground",
        size === "lg" ? "h-12 w-12 text-lg" : "h-9 w-9 text-sm",
        className,
      )}
      style={{ backgroundColor: `color-mix(in srgb, ${color} 24%, transparent)`, boxShadow: `inset 0 0 0 1.5px ${color}` }}
    >
      {self ? <UserRound className={size === "lg" ? "h-6 w-6" : "h-[1.125rem] w-[1.125rem]"} /> : initialOf(label)}
    </span>
  );
}
