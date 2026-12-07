import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../lib/windows", async () => {
  const actual = await vi.importActual<typeof import("../lib/windows")>("../lib/windows");
  return { ...actual, showLauncherWindow: vi.fn().mockResolvedValue(undefined) };
});

import { OverlayView } from "./OverlayView";
import { SelectionBar } from "./SelectionBar";
import { useConfigStore } from "../stores/configStore";
import { useMeetingStore } from "../stores/meetingStore";
import { useTranslationStore } from "../stores/translationStore";
import { expectHelpOnEveryControl } from "../test/helpCoverage";
import type { Meeting } from "../lib/types";

// Mounts the real overlay (the way OverlayView.test.tsx does) and checks the header: every control
// in it explains itself on hover or focus.
function renderOverlay() {
  useMeetingStore.setState({
    activeMeeting: { id: "help-meeting", title: "Standup" } as Meeting,
    currentView: "overlay",
    audioMode: "online",
    aiScenario: "team_meeting",
    isRecording: true,
  });
  return render(<OverlayView />);
}

beforeAll(() => {
  mockWindows("overlay");
  mockIPC(() => []);
  Object.assign(window, { __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} } });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1200 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
});

afterEach(() => {
  cleanup();
  useMeetingStore.setState({ activeMeeting: null, currentView: "launcher", isRecording: false });
  useTranslationStore.setState({ autoTranslateActive: false });
  useConfigStore.setState({ stealthMode: false, keepOnTop: undefined });
});

function header(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>(".no-select[data-tauri-drag-region]");
  expect(el).toBeTruthy();
  return el as HTMLElement;
}

describe("overlay header help", () => {
  it("every header control has hover help", () => {
    const { container } = renderOverlay();
    const bar = header(container);
    expect(bar.querySelectorAll("button").length).toBeGreaterThan(8);
    expectHelpOnEveryControl(bar);
  });

  it("every header control has hover help while hidden from screen share and translating", () => {
    useConfigStore.setState({ stealthMode: true });
    useTranslationStore.setState({ autoTranslateActive: true });
    const { container } = renderOverlay();
    expectHelpOnEveryControl(header(container));
  });

  it("the header has a pin: pressed for a config that never set it, and a click turns it off", () => {
    useConfigStore.setState({ keepOnTop: undefined });
    renderOverlay();
    const pin = screen.getByRole("button", { name: /Click to let other apps cover it/ });
    expect(pin.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(pin);
    expect(useConfigStore.getState().keepOnTop).toBe(false);
    const off = screen.getByRole("button", { name: /Click to keep it on top/ });
    expect(off.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(off);
    expect(useConfigStore.getState().keepOnTop).toBe(true);
  });

  it("the layout menu's actions have hover help", () => {
    renderOverlay();
    fireEvent.click(screen.getByRole("button", { name: "Layout" }));
    const menu = screen.getByRole("dialog", { name: "Layout" });
    expectHelpOnEveryControl(menu, {
      allow: [
        // The names of the panels are checkboxes whose label already says what they do.
        /^(Transcript|Assistant|Live notes|Brief|Talking points|Bookmarks|Stats|AI Call Log|Dev Log)$/,
        // The name field of "save this layout" and its Save button explain themselves by their label.
        "Name for the new layout",
        "Save",
      ],
    });
  });

  it("the selection bar's actions have hover help", () => {
    const { container } = render(<SelectionBar count={2} />);
    expect(container.querySelectorAll("button").length).toBeGreaterThan(2);
    expectHelpOnEveryControl(container);
  });

  it("the assistant panel's controls have hover help", () => {
    const { container } = renderOverlay();
    const panel = container.querySelector<HTMLElement>('[data-dock-panel="assistant"]');
    expect(panel).toBeTruthy();
    expectHelpOnEveryControl(panel as HTMLElement);
  });
});
