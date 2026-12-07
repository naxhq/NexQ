import { Pin, PinOff } from "lucide-react";
import { useKeepOnTop } from "../hooks/useKeepOnTop";
import { useT } from "../i18n";
import { Tooltip } from "../ui";
import { KeyActionTip } from "./KeyActionTip";

/**
 * "Keep NexQ on top" pin for the launcher header, next to the stealth button. Pressed means NexQ stays
 * above other apps; the overlay header has the same pin for the live meeting window.
 */
export function LauncherKeepOnTopButton() {
  const t = useT("launcher");
  const { on, toggle } = useKeepOnTop();

  return (
    <Tooltip content={<KeyActionTip name={t(on ? "keepOnTop.on" : "keepOnTop.off")} effect={t(on ? "help.keepOnTopOn" : "help.keepOnTopOff")} />}>
      <button
        onClick={toggle}
        className={`rounded-lg p-2 transition-all duration-150 active:scale-90 cursor-pointer ${
          on
            ? "bg-primary/10 text-primary hover:bg-primary/20"
            : "text-muted-foreground/50 hover:bg-secondary hover:text-foreground"
        }`}
        aria-label={t(on ? "keepOnTop.onAria" : "keepOnTop.offAria")}
        aria-pressed={on}
      >
        {on
          ? <Pin className="h-4 w-4" aria-hidden="true" />
          : <PinOff className="h-4 w-4" aria-hidden="true" />}
      </button>
    </Tooltip>
  );
}
