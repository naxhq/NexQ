/**
 * "Keep NexQ on top": which NexQ windows stay above other apps.
 *
 * The saved setting has three states so that nobody's window changes by an update:
 * - never set (every config saved before this setting existed, and a fresh install): the live meeting
 *   window stays on top, exactly as before, and the dashboard does not. The pin shows as on.
 * - `false` (the person turned it off): no NexQ window stays on top.
 * - `true` (the person turned it on): the live meeting window and the dashboard both do.
 *
 * The Rust side (`set_keep_on_top`) puts the windows in line with the mode.
 */
export type KeepOnTopMode = "meeting" | "all" | "off";

/** The mode a saved `keepOnTop` value means. */
export function keepOnTopMode(saved: boolean | undefined): KeepOnTopMode {
  if (saved === undefined) return "meeting";
  return saved ? "all" : "off";
}

/** Whether the pin and the Settings switch read as on: only an explicit "off" turns them off. */
export function keepOnTopShownOn(saved: boolean | undefined): boolean {
  return saved !== false;
}

/** Which windows stay on top in a mode (the same table `keep_on_top_commands.rs` applies). */
export function windowsOnTop(mode: KeepOnTopMode): { overlay: boolean; launcher: boolean } {
  switch (mode) {
    case "meeting":
      return { overlay: true, launcher: false };
    case "all":
      return { overlay: true, launcher: true };
    case "off":
      return { overlay: false, launcher: false };
  }
}
