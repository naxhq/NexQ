import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  getStealthSupport: vi.fn(() => Promise.resolve({ supported: true, note: null })),
}));

import { StealthSettings } from "./StealthSettings";
import { useConfigStore } from "../stores/configStore";
import { useToastStore } from "../stores/toastStore";
import { hotkeyRowId, onOpenSettingsTab } from "./settingsNav";

const NOTE = /can't read images/i;
const WINDOWS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const LINUX_UA = "Mozilla/5.0 (X11; Linux x86_64)";

beforeEach(() => {
  useConfigStore.setState({
    llmProvider: "claude_cli",
    stealthShortcut: "CmdOrCtrl+Shift+H",
    assistShortcut: "CmdOrCtrl+Shift+Space",
    captureShortcut: "CmdOrCtrl+Shift+S",
  });
  useToastStore.setState({ toasts: [] });
});

afterEach(cleanup);

describe("StealthSettings shortcut link rows", () => {
  // Capturing is Windows only: pin the platform so the tests don't follow the host's.
  beforeEach(() => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(WINDOWS_UA);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("no longer edits a key here: no recorder, only a link to Hotkeys", () => {
    render(<StealthSettings />);
    expect(screen.queryByRole("button", { name: /^Change shortcut/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Change hotkey for/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /in Hotkeys, currently/ })).toHaveLength(3);
  });

  it("shows each key as it is now, and no note while the AI can read images", () => {
    render(<StealthSettings />);
    expect(screen.getByRole("img", { name: "Ctrl+Shift+H" })).toBeTruthy();
    expect(screen.getByText("Assist from any app")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Ctrl+Shift+Space" })).toBeTruthy();
    expect(screen.getByText("Capture screen into Ask")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Ctrl+Shift+S" })).toBeTruthy();
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it("follows a key changed on the Hotkeys page", () => {
    render(<StealthSettings />);
    act(() => useConfigStore.getState().setShortcut("capture", "CmdOrCtrl+Alt+K"));
    expect(screen.getByRole("img", { name: "Ctrl+Alt+K" })).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Ctrl+Shift+S" })).toBeNull();
  });

  it("shows Not set, not an empty key cap, for an action that has no key", () => {
    useConfigStore.setState({ assistShortcut: "" });
    render(<StealthSettings />);
    expect(screen.getByRole("img", { name: "Not set" }).textContent).toBe("Not set");
    expect(screen.getByRole("button", { name: "Change Assist from any app in Hotkeys, currently Not set" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Ctrl+Shift+H" })).toBeTruthy();
  });

  it("adds a one-line note when the chosen AI can't read images", () => {
    useConfigStore.setState({ llmProvider: "openai" });
    render(<StealthSettings />);
    expect(screen.getAllByText(NOTE)).toHaveLength(1);
  });

  it("each link opens the Hotkeys tab at that action's row", () => {
    const requests: Array<[string, string | undefined]> = [];
    const stop = onOpenSettingsTab((tab, anchor) => requests.push([tab, anchor]));
    render(<StealthSettings />);
    fireEvent.click(screen.getByRole("button", { name: /Change Hide from screen share in Hotkeys/ }));
    fireEvent.click(screen.getByRole("button", { name: /Change Assist from any app in Hotkeys/ }));
    fireEvent.click(screen.getByRole("button", { name: /Change Capture screen into Ask in Hotkeys/ }));
    stop();
    expect(requests).toEqual([
      ["hotkeys", hotkeyRowId("stealth")],
      ["hotkeys", hotkeyRowId("assistAnyApp")],
      ["hotkeys", hotkeyRowId("capture")],
    ]);
  });

  it("is not offered on macOS, where capturing isn't supported yet", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)");
    render(<StealthSettings />);
    expect(screen.queryByText("Capture screen into Ask")).toBeNull();
    expect(screen.getByText("Assist from any app")).toBeTruthy();
  });

  it("is not offered on Linux, where capturing isn't supported yet", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(LINUX_UA);
    render(<StealthSettings />);
    expect(screen.queryByText("Capture screen into Ask")).toBeNull();
  });
});
