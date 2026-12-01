import { AppWindow } from "lucide-react";

/** An app's icon (a PNG data URI from the backend), or a generic window icon when Windows gave none. */
export function AudioAppIcon({ icon, className = "h-4 w-4" }: { icon: string | null | undefined; className?: string }) {
  if (!icon) return <AppWindow className={`${className} shrink-0 text-muted-foreground/60`} aria-hidden="true" />;
  return <img src={icon} alt="" draggable={false} className={`${className} shrink-0 rounded-[3px] object-contain`} />;
}
