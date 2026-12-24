// Settings tabs: every tab opens at the top (the scroll box is shared, so it kept the last tab's offset),
// the new Speakers & People page sits in the Meeting group, and a link can name a card to scroll to.
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: async () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
// The pages are not what is tested here: small stand-ins with the ids a link scrolls to.
vi.mock("./MeetingAudioSettings", () => ({ MeetingAudioSettings: () => <div data-testid="page-audio">Audio page</div> }));
vi.mock("./CalendarSettings", () => ({ CalendarSettings: () => <div data-testid="page-calendar">Calendar page</div> }));
vi.mock("./SpeakersPeopleSettings", () => ({
  SpeakersPeopleSettings: () => (
    <div data-testid="page-speakers">
      <div id="settings-speakers-card">Speakers card</div>
      <div id="settings-people-section">People section</div>
    </div>
  ),
}));

import { SettingsOverlay } from "./SettingsOverlay";
import { hotkeyRowId, openSettingsTab } from "./settingsNav";
import { useMeetingStore } from "../stores/meetingStore";

const scrollIntoView = vi.fn();

beforeEach(() => {
  useMeetingStore.setState({ settingsTab: "meeting_audio" });
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
  scrollIntoView.mockReset();
  useMeetingStore.setState({ settingsTab: null });
});

/** The box that scrolls: the content area in the page layout, the panel in the small modal. */
const scrollBox = () => screen.getByRole("tabpanel");

describe.each([
  ["page", false],
  ["modal", true],
])("Settings tabs (%s layout)", (_name, isModal) => {
  it("lists Speakers & People in the Meeting group after Calendar", () => {
    render(<SettingsOverlay isModal={isModal} />);
    const names = screen.getAllByRole("tab").map((tab) => tab.textContent);
    const at = names.indexOf("Calendar");
    expect(at).toBeGreaterThan(-1);
    expect(names[at + 1]).toBe("Speakers & People");
    expect(names[at - 2]).toBe("Audio & Devices");
  });

  it("opens every tab at the top, not where the last tab was scrolled to", async () => {
    const user = userEvent.setup();
    render(<SettingsOverlay isModal={isModal} />);
    scrollBox().scrollTop = 900;
    await user.click(screen.getByRole("tab", { name: "Calendar" }));
    expect(screen.getByTestId("page-calendar")).toBeInTheDocument();
    expect(scrollBox().scrollTop).toBe(0);

    scrollBox().scrollTop = 400;
    await user.click(screen.getByRole("tab", { name: "Speakers & People" }));
    expect(screen.getByTestId("page-speakers")).toBeInTheDocument();
    expect(scrollBox().scrollTop).toBe(0);
  });

  it("opens the tab a link asks for, at the top", () => {
    render(<SettingsOverlay isModal={isModal} />);
    scrollBox().scrollTop = 700;
    act(() => openSettingsTab("calendar"));
    expect(screen.getByTestId("page-calendar")).toBeInTheDocument();
    expect(scrollBox().scrollTop).toBe(0);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("brings the card a link names into view once its tab is drawn", () => {
    render(<SettingsOverlay isModal={isModal} />);
    act(() => openSettingsTab("speakers", "settings-people-section"));
    expect(screen.getByTestId("page-speakers")).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById("settings-people-section"));
  });

  it("scrolls to the card again when the tab is already open", () => {
    render(<SettingsOverlay isModal={isModal} />);
    act(() => openSettingsTab("speakers", "settings-speakers-card"));
    scrollBox().scrollTop = 600;
    act(() => openSettingsTab("speakers", "settings-people-section"));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(scrollIntoView.mock.contexts[1]).toBe(document.getElementById("settings-people-section"));
  });

  it("a General link opens Hotkeys at that action's row, centred and lit for a moment", () => {
    // Linux without compositor support omits the stealth row.
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    render(<SettingsOverlay isModal={isModal} />);
    act(() => openSettingsTab("hotkeys", hotkeyRowId("stealth")));
    const row = document.getElementById(hotkeyRowId("stealth"));
    expect(row).not.toBeNull();
    expect(screen.getByRole("tab", { name: "Hotkeys" }).getAttribute("aria-selected")).toBe("true");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(row);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    expect(row!.classList.contains("ui-anchor-flash")).toBe(true);
  });

  it("ignores a tab that does not exist", () => {
    render(<SettingsOverlay isModal={isModal} />);
    act(() => openSettingsTab("nope", "settings-people-section"));
    expect(screen.getByTestId("page-audio")).toBeInTheDocument();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
