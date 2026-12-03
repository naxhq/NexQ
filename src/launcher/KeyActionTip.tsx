import { Kbd } from "../ui";

/**
 * What a key action's tooltip says: its name, its keyboard shortcut (when it has one) and what it does.
 * Text arrives already translated; the shortcut is already formatted for this platform.
 */
export function KeyActionTip({ name, shortcut, effect }: { name: string; shortcut?: string; effect: string }) {
  return (
    <span className="block">
      <span className="flex items-center gap-1.5">
        <span className="font-semibold">{name}</span>
        {shortcut ? <Kbd>{shortcut}</Kbd> : null}
      </span>
      <span className="mt-0.5 block text-muted-foreground">{effect}</span>
    </span>
  );
}
