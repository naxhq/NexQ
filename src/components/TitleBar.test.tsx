import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const win = vi.hoisted(() => ({
  maximized: false,
  minimize: vi.fn(async () => {}),
  maximize: vi.fn(async () => {}),
  unmaximize: vi.fn(async () => {}),
  close: vi.fn(async () => {}),
  unlisten: vi.fn(),
  resized: [] as Array<() => void>,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isMaximized: async () => win.maximized,
    minimize: win.minimize,
    maximize: win.maximize,
    unmaximize: win.unmaximize,
    close: win.close,
    onResized: async (cb: () => void) => {
      win.resized.push(cb);
      return win.unlisten;
    },
  }),
}));

import { TitleBar } from "./TitleBar";

beforeEach(() => {
  win.maximized = false;
  win.resized = [];
  for (const fn of [win.minimize, win.maximize, win.unmaximize, win.close, win.unlisten]) fn.mockClear();
});
afterEach(() => cleanup());

describe("TitleBar on Windows and Linux", () => {
  it("minimizes, maximizes and closes through the window", async () => {
    render(<TitleBar mac={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Minimize" }));
    expect(win.minimize).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Maximize" }));
    expect(win.maximize).toHaveBeenCalledTimes(1);
    expect(win.unmaximize).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(win.close).toHaveBeenCalledTimes(1);
  });

  it("shows Restore and unmaximizes while the window is maximized, and follows resizes", async () => {
    win.maximized = true;
    render(<TitleBar mac={false} />);
    const restore = await screen.findByRole("button", { name: "Restore" });
    expect(screen.queryByRole("button", { name: "Maximize" })).toBeNull();
    await userEvent.click(restore);
    expect(win.unmaximize).toHaveBeenCalledTimes(1);
    expect(win.maximize).not.toHaveBeenCalled();

    // The window leaves the maximized state (double-click, snap, keyboard): the next resize flips the button back.
    win.maximized = false;
    await waitFor(() => expect(win.resized).toHaveLength(1));
    act(() => win.resized[0]());
    expect(await screen.findByRole("button", { name: "Maximize" })).toBeInTheDocument();
  });

  it("stops listening for resizes when it unmounts", async () => {
    const { unmount } = render(<TitleBar mac={false} />);
    await waitFor(() => expect(win.resized).toHaveLength(1));
    await act(async () => {});
    unmount();
    expect(win.unlisten).toHaveBeenCalledTimes(1);
  });

  it("drags from the bar and any plain child, never from a control", () => {
    const { container } = render(<TitleBar mac={false} center={<button>Pill</button>} actions={<button>Gear</button>} />);
    expect(container.querySelector("header")).toHaveAttribute("data-tauri-drag-region", "deep");
    // Tauri's script ignores a click on a button unless the button itself carries the attribute.
    expect(container.querySelectorAll("button[data-tauri-drag-region]")).toHaveLength(0);
  });

  it("places the screen's own controls before the caption buttons", () => {
    render(<TitleBar mac={false} center={<button>Pill</button>} actions={<button>Gear</button>} />);
    const names = screen.getAllByRole("button").map((b) => b.textContent || b.getAttribute("aria-label"));
    expect(names).toEqual(["Pill", "Gear", "Minimize", "Maximize", "Close"]);
  });
});

describe("TitleBar on macOS", () => {
  it("leaves the window controls to the system and clears the traffic lights", () => {
    const { container } = render(<TitleBar mac center={<button>Pill</button>} />);
    for (const name of ["Minimize", "Maximize", "Restore", "Close"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.getByRole("button", { name: "Pill" })).toBeInTheDocument();
    expect(container.querySelector("header > div")?.className).toContain("pl-[78px]");
    expect(win.resized).toHaveLength(0);
  });
});
