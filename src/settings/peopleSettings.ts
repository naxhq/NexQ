// Where the People settings live, and how other screens open them ("View People" on the message that says
// who was recognized, "Open Settings" next to a switch that is off).
import { useMeetingStore } from "../stores/meetingStore";
import { openSettingsTab, PEOPLE_SECTION_ID } from "./settingsNav";

/** The Settings page that holds "Recognize people I've named" and the People list. The one place that names it. */
export const PEOPLE_SETTINGS_TAB = "speakers";
/** The page that holds them until `PEOPLE_SETTINGS_TAB` exists (Settings shows this one for an unknown tab). */
export const PEOPLE_SETTINGS_FALLBACK_TAB = "meeting_audio";

/**
 * Opens Settings on the People page: from anywhere (the Settings view or the launcher), also when Settings is
 * already open. Settings falls back to the page the switch was on before when the page does not exist yet.
 */
export function openPeopleSettings(): void {
  useMeetingStore.getState().openSettings(PEOPLE_SETTINGS_TAB);
  // Settings may already be open: it listens for this.
  openSettingsTab(PEOPLE_SETTINGS_TAB, PEOPLE_SECTION_ID);
}

/**
 * Opens a meeting from the Settings page (a row of the meetings a person was in): the meeting opens in the
 * launcher and Settings closes, the way a memory's source meeting does from its dialog.
 */
export function openMeetingFromSettings(meetingId: string): void {
  const store = useMeetingStore.getState();
  store.openMeetingAt(meetingId);
  if (store.settingsOpen) store.setSettingsOpen(false);
  if (store.currentView === "settings") store.setCurrentView("launcher");
}
