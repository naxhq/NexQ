import { useEffect, useSyncExternalStore } from "react";
import { getStealthSupport } from "./ipc";
import { isLinuxPlatform } from "./shortcutLabel";

/**
 * Whether "Hide from screen share" works here. Windows and macOS: always. Linux: only where the
 * compositor can leave a window out of capture (KDE Plasma 6.6+ on Wayland), which the backend
 * works out (`get_stealth_support`). Until it has answered, Linux counts as not supported, so
 * nothing offers a switch that might not work.
 */
let linuxAnswer: boolean | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function stealthSupported(linux = isLinuxPlatform()): boolean {
  return !linux || linuxAnswer === true;
}

/** Ask the backend once (Linux only); everything reading `useStealthSupported` updates. */
export function loadStealthSupport(linux = isLinuxPlatform()): Promise<void> {
  if (!linux) return Promise.resolve();
  loading ??= getStealthSupport()
    .then((support) => {
      linuxAnswer = support.supported;
    })
    .catch(() => {
      linuxAnswer = false;
    })
    .finally(() => listeners.forEach((notify) => notify()));
  return loading;
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** `stealthSupported()` for a component: asks the backend on first use and re-renders with its answer. */
export function useStealthSupported(): boolean {
  useEffect(() => {
    void loadStealthSupport();
  }, []);
  return useSyncExternalStore(subscribe, () => stealthSupported());
}

/** Forget the backend's answer (tests). */
export function resetStealthSupportForTests(): void {
  linuxAnswer = null;
  loading = null;
}
