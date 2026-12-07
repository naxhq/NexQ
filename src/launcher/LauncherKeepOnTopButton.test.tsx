import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { setKeepOnTop } = vi.hoisted(() => ({ setKeepOnTop: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  setKeepOnTop,
}));

import { LauncherKeepOnTopButton } from "./LauncherKeepOnTopButton";
import { useConfigStore } from "../stores/configStore";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useConfigStore.setState({ keepOnTop: undefined });
});

describe("LauncherKeepOnTopButton", () => {
  it("is pressed for a config that never set it", () => {
    useConfigStore.setState({ keepOnTop: undefined });
    render(<LauncherKeepOnTopButton />);
    const btn = screen.getByRole("button");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.getAttribute("aria-label")).toContain("Kept on top");
  });

  it("is not pressed once it is turned off", () => {
    useConfigStore.setState({ keepOnTop: false });
    render(<LauncherKeepOnTopButton />);
    const btn = screen.getByRole("button");
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(btn.getAttribute("aria-label")).toContain("Other apps can cover NexQ");
  });

  it("turning it off saves false and tells the backend 'off'", async () => {
    useConfigStore.setState({ keepOnTop: undefined });
    render(<LauncherKeepOnTopButton />);
    fireEvent.click(screen.getByRole("button"));
    expect(useConfigStore.getState().keepOnTop).toBe(false);
    await vi.waitFor(() => expect(setKeepOnTop).toHaveBeenCalledWith("off"));
  });

  it("turning it back on saves true and tells the backend 'all'", async () => {
    useConfigStore.setState({ keepOnTop: false });
    render(<LauncherKeepOnTopButton />);
    fireEvent.click(screen.getByRole("button"));
    expect(useConfigStore.getState().keepOnTop).toBe(true);
    await vi.waitFor(() => expect(setKeepOnTop).toHaveBeenCalledWith("all"));
  });
});
