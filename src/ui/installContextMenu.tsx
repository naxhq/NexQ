import { createRoot } from "react-dom/client";
import { ContextMenuHost } from "./ContextMenu";
import { installAppContextMenu } from "./appContextMenu";

/**
 * Every window calls this once (src/main.tsx): the WebView's own menu never opens, and the app's menu
 * (a text field's Cut, Copy, Paste and Select all, Copy for selected text, a screen's own items) is drawn
 * by a host of its own, so it works the same in the launcher, the overlay and the small windows.
 */
export function installContextMenu(): void {
  installAppContextMenu();
  const host = document.createElement("div");
  host.setAttribute("data-context-menu-host", "");
  document.body.appendChild(host);
  createRoot(host).render(<ContextMenuHost />);
}
