import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

import { PEOPLE_SETTINGS_FALLBACK_TAB, PEOPLE_SETTINGS_TAB, openPeopleSettings } from "./peopleSettings";
import { onOpenSettingsTab } from "./settingsNav";
import { SettingsOverlay } from "./SettingsOverlay";
import { useMeetingStore } from "../stores/meetingStore";

afterEach(() => {
  cleanup();
  useMeetingStore.setState({ settingsTab: null });
});

describe("openPeopleSettings", () => {
  it("asks for the People tab by one constant, for a closed Settings and for one that is already open", () => {
    const seen: string[] = [];
    const stop = onOpenSettingsTab((tab) => seen.push(tab));
    openPeopleSettings();
    stop();
    expect(useMeetingStore.getState().settingsTab).toBe(PEOPLE_SETTINGS_TAB);
    expect(seen).toEqual([PEOPLE_SETTINGS_TAB]);
  });

  it("is a page that exists: Settings opened on it shows a page, never a blank one", () => {
    useMeetingStore.setState({ settingsTab: PEOPLE_SETTINGS_TAB });
    render(<SettingsOverlay />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBeTruthy();
  });

  it("an open Settings follows the request too", () => {
    useMeetingStore.setState({ settingsTab: "confidence" });
    render(<SettingsOverlay />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Confidence");
    act(() => openPeopleSettings());
    expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent("Confidence");
  });

  it("falls back to the page the switch was on until the People tab exists", () => {
    expect(PEOPLE_SETTINGS_FALLBACK_TAB).toBe("meeting_audio");
  });
});
