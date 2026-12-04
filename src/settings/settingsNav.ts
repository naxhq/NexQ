// Moving between Settings tabs from inside a tab ("Edit vocabulary" on the Deepgram card).
// SettingsOverlay listens (one effect) and shows the tab; nothing else in a page needs to know
// how the overlay is built.

const EVENT = "nexq:settings-tab";

/** Ask the open Settings to show another tab ("vocabulary", "meeting_audio", ...). */
export function openSettingsTab(tab: string): void {
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: tab }));
}

/** Calls `onTab` whenever a page asks for a tab. Returns the function that stops listening. */
export function onOpenSettingsTab(onTab: (tab: string) => void): () => void {
  const handler = (event: Event) => {
    const tab = (event as CustomEvent<string>).detail;
    if (typeof tab === "string" && tab) onTab(tab);
  };
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
