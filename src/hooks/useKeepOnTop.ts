import { useConfigStore } from "../stores/configStore";
import { keepOnTopShownOn } from "../lib/keepOnTop";

/**
 * "Keep NexQ on top" for the pin buttons and the Settings switch: whether it reads as on (a config that
 * never set it reads as on) and a toggle that saves and applies the opposite choice.
 */
export function useKeepOnTop(): { on: boolean; toggle: () => void } {
  const saved = useConfigStore((s) => s.keepOnTop);
  const setKeepOnTop = useConfigStore((s) => s.setKeepOnTop);
  const on = keepOnTopShownOn(saved);
  return { on, toggle: () => setKeepOnTop(!on) };
}
