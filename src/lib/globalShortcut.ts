// The page's way to hold a system-wide key. Same calls as @tauri-apps/plugin-global-shortcut, but a key
// is held through the backend (`hold_global_shortcut`): the plugin's own register keeps its lock while
// it waits for the key thread, and on X11 a key pressed meanwhile froze the app.
import { Channel } from "@tauri-apps/api/core";
import { invoke } from "./invoke";

export { unregister } from "@tauri-apps/plugin-global-shortcut";

export interface ShortcutEvent {
  shortcut: string;
  id: number;
  state: "Pressed" | "Released";
}

/** Holds `shortcut` system-wide; `handler` gets its presses and releases. Rejects when the OS refuses the key. */
export async function register(shortcut: string, handler: (event: ShortcutEvent) => void): Promise<void> {
  const onEvent = new Channel<ShortcutEvent>(handler);
  await invoke("hold_global_shortcut", { shortcut, onEvent });
}
