// About › Updates on a .deb or .rpm install: a newer version is announced with the way to get it, and
// there is no Automatic updates switch, since nothing is downloaded for such an install (#227).

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const shell = vi.hoisted(() => ({ open: vi.fn() }));
// What the backend says about this install (About hydrates the updater when it opens).
const install = vi.hoisted(() => ({ packageInstall: true }));
vi.mock("@tauri-apps/plugin-shell", () => ({ open: (url: string) => shell.open(url) }));
vi.mock("../lib/ipc", async (orig) => ({
  ...(await orig<typeof import("../lib/ipc")>()),
  getLogInfo: vi.fn(async () => ({ dir: "/logs", file: "/logs/nexq.log", verbose: false })),
  getRecentLogs: vi.fn(async () => ""),
  isPackageInstall: async () => install.packageInstall,
  getPendingUpdate: async () => null,
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

import { AboutSettings } from "./AboutSettings";
import { useUpdaterStore } from "../stores/updaterStore";

async function renderAbout() {
  render(<AboutSettings />);
  await act(async () => {});
}

describe("About › Updates on a .deb or .rpm install", () => {
  beforeEach(() => {
    shell.open.mockReset();
    useUpdaterStore.getState().reset();
    install.packageInstall = true;
    useUpdaterStore.setState({ packageInstall: true, autoUpdate: true });
  });

  afterEach(() => {
    cleanup();
    useUpdaterStore.setState({ packageInstall: false });
  });

  it("says a newer version exists and how to install it, instead of \"You're up to date\"", async () => {
    useUpdaterStore.setState({ version: "3.6.1", lastChecked: Date.now() });
    await renderAbout();

    expect(screen.getByText("v3.6.1 available")).toBeTruthy();
    expect(screen.getByText("Install the new .deb or .rpm to update")).toBeTruthy();
    expect(screen.queryByText("You're up to date")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Open release" }));
    expect(shell.open).toHaveBeenCalledWith("https://github.com/naxhq/NexQ/releases/tag/v3.6.1");
  });

  it("has no Automatic updates switch", async () => {
    await renderAbout();
    expect(screen.queryByRole("switch", { name: "Automatic updates" })).toBeNull();
  });

  it("keeps the switch for a copy that updates itself", async () => {
    install.packageInstall = false;
    useUpdaterStore.setState({ packageInstall: false });
    await renderAbout();
    expect(screen.getByRole("switch", { name: "Automatic updates" })).toBeTruthy();
  });
});
