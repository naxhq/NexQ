// Moving between Settings tabs from inside a tab ("Edit vocabulary" on the Deepgram card).
// SettingsOverlay listens (one effect) and shows the tab; nothing else in a page needs to know
// how the overlay is built.

const EVENT = "nexq:settings-tab";

/** Ids on the Speakers & People page that links from other pages scroll to: openSettingsTab("speakers", SPEAKERS_CARD_ID). */
export const SPEAKERS_CARD_ID = "settings-speakers-card";
export const PEOPLE_SECTION_ID = "settings-people-section";

/** The id of an action's row on the Hotkeys page: openSettingsTab("hotkeys", hotkeyRowId("stealth")) scrolls to it and flashes it. */
export function hotkeyRowId(actionId: string): string {
  return `settings-hotkey-${actionId}`;
}

interface TabRequest {
  tab: string;
  anchor?: string;
}

/**
 * Ask the open Settings to show another tab ("vocabulary", "speakers", ...). `anchorId` is the id of an
 * element on that tab (a card) to scroll into view once the tab is drawn; without it the tab opens at the top.
 */
export function openSettingsTab(tab: string, anchorId?: string): void {
  window.dispatchEvent(new CustomEvent<TabRequest>(EVENT, { detail: { tab, anchor: anchorId } }));
}

/** Calls `onTab` (with the anchor id, if any) whenever a page asks for a tab. Returns the function that stops listening. */
export function onOpenSettingsTab(onTab: (tab: string, anchorId?: string) => void): () => void {
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<TabRequest | undefined>).detail;
    if (detail && typeof detail.tab === "string" && detail.tab) {
      onTab(detail.tab, typeof detail.anchor === "string" && detail.anchor ? detail.anchor : undefined);
    }
  };
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
