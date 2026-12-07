import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { setKeepOnTop } = vi.hoisted(() => ({ setKeepOnTop: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  getStealthSupport: vi.fn(() => Promise.resolve({ supported: true, note: null })),
  setKeepOnTop,
}));

import { StealthSettings } from "./StealthSettings";
import { useConfigStore } from "../stores/configStore";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useConfigStore.setState({ keepOnTop: undefined });
});

describe("Settings: Keep NexQ on top", () => {
  it("sits with the hide-from-screen-share switch and reads as on for a config that never set it", () => {
    useConfigStore.setState({ keepOnTop: undefined });
    render(<StealthSettings />);
    const labels = screen.getAllByRole("switch").map((el) => el.getAttribute("aria-label"));
    expect(labels.slice(0, 2)).toEqual(["Hide from screen share", "Keep NexQ on top"]);
    expect(screen.getByRole("switch", { name: "Keep NexQ on top" }).getAttribute("aria-checked")).toBe("true");
  });

  it("turning it off saves false and tells the backend 'off'", async () => {
    render(<StealthSettings />);
    fireEvent.click(screen.getByRole("switch", { name: "Keep NexQ on top" }));
    expect(useConfigStore.getState().keepOnTop).toBe(false);
    await vi.waitFor(() => expect(setKeepOnTop).toHaveBeenCalledWith("off"));
    expect(screen.getByRole("switch", { name: "Keep NexQ on top" }).getAttribute("aria-checked")).toBe("false");
  });

  it("turning it on again saves true and tells the backend 'all'", async () => {
    useConfigStore.setState({ keepOnTop: false });
    render(<StealthSettings />);
    fireEvent.click(screen.getByRole("switch", { name: "Keep NexQ on top" }));
    expect(useConfigStore.getState().keepOnTop).toBe(true);
    await vi.waitFor(() => expect(setKeepOnTop).toHaveBeenCalledWith("all"));
  });
});
