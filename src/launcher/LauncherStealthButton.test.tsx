import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { toggleStealthMode } = vi.hoisted(() => ({
  toggleStealthMode: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../hooks/useGlobalShortcut", () => ({ toggleStealthMode }));
const platform = vi.hoisted(() => ({ stealthSupported: true }));
vi.mock("../lib/shortcutLabel", () => ({ formatShortcut: (s: string) => s, shortcutCaps: (s: string) => [s], isMacPlatform: () => false, isLinuxPlatform: () => false }));
vi.mock("../lib/stealthSupport", () => ({ useStealthSupported: () => platform.stealthSupported }));

import { LauncherStealthButton } from "./LauncherStealthButton";
import { useConfigStore } from "../stores/configStore";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useConfigStore.setState({ stealthMode: false });
  platform.stealthSupported = true;
});

describe("LauncherStealthButton", () => {
  it("reads 'Visible in screen share' and the ScreenShare icon when stealth is off", () => {
    useConfigStore.setState({ stealthMode: false });
    render(<LauncherStealthButton />);
    const btn = screen.getByRole("button");
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(btn.getAttribute("aria-label")).toContain("Visible in screen share");
  });

  it("reads 'Hidden from screen share' and is pressed when stealth is on", () => {
    useConfigStore.setState({ stealthMode: true });
    render(<LauncherStealthButton />);
    const btn = screen.getByRole("button");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.getAttribute("aria-label")).toContain("Hidden from screen share");
  });

  it("names no key, and leaves no empty brackets, when the action has no key", () => {
    useConfigStore.setState({ stealthShortcut: "", stealthMode: false });
    const { rerender } = render(<LauncherStealthButton />);
    expect(screen.getByRole("button").getAttribute("aria-label")).toBe("Visible in screen share. Click to hide");
    useConfigStore.setState({ stealthMode: true });
    rerender(<LauncherStealthButton />);
    expect(screen.getByRole("button").getAttribute("aria-label")).toBe("Hidden from screen share. Click to show");
    useConfigStore.setState({ stealthShortcut: "CmdOrCtrl+Shift+H" });
  });

  it("toggles stealth on click (the off-switch available after a meeting ends)", () => {
    useConfigStore.setState({ stealthMode: true });
    render(<LauncherStealthButton />);
    fireEvent.click(screen.getByRole("button"));
    expect(toggleStealthMode).toHaveBeenCalledTimes(1);
  });

  it("is not offered where hiding from screen share doesn't work (most Linux desktops)", () => {
    platform.stealthSupported = false;
    const { container } = render(<LauncherStealthButton />);
    expect(container).toBeEmptyDOMElement();
  });
});
