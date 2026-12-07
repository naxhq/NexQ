import { register, unregister } from "@tauri-apps/plugin-global-shortcut";

/**
 * Does the operating system let NexQ have this system-wide key right now? It is registered and given back
 * at once: false means another app holds it. Outside the app (a browser preview) there is no OS to ask,
 * so the key is accepted.
 */
export async function osAcceptsKey(key: string): Promise<boolean> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return true;
  try {
    await register(key, () => {});
  } catch {
    return false;
  }
  await unregister(key).catch(() => {});
  return true;
}
