// A .deb or .rpm install (Linux) updates by installing the newer package: a newer version is announced,
// never downloaded (#227).

import { beforeEach, describe, expect, it, vi } from "vitest";

const checkForUpdate = vi.fn();
const downloadUpdate = vi.fn();
const isPackageInstall = vi.fn();
vi.mock("../lib/ipc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/ipc")>()),
  checkForUpdate: () => checkForUpdate(),
  downloadUpdate: () => downloadUpdate(),
  isPackageInstall: () => isPackageInstall(),
  getPendingUpdate: async () => null,
}));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ get: async () => undefined, set: async () => {}, save: async () => {} }),
}));

import { checkForUpdates, downloadUpdateNow, hydrateUpdater } from "./useUpdater";
import { useUpdaterStore } from "../stores/updaterStore";

const state = () => useUpdaterStore.getState();

describe("updates on a .deb or .rpm install", () => {
  beforeEach(() => {
    checkForUpdate.mockReset();
    downloadUpdate.mockReset();
    isPackageInstall.mockReset().mockResolvedValue(true);
    state().reset();
    useUpdaterStore.setState({ autoUpdate: true, skippedVersion: undefined, packageInstall: false });
  });

  it("learns the install kind when the updater starts", async () => {
    await hydrateUpdater();
    expect(state().packageInstall).toBe(true);
  });

  it("announces a newer version without downloading it, even with automatic updates on", async () => {
    checkForUpdate.mockResolvedValue({ version: "3.6.1", body: null, date: null, package_install: true });

    await checkForUpdates();

    expect(downloadUpdate).not.toHaveBeenCalled();
    expect(state().phase).toBe("idle");
    expect(state().version).toBe("3.6.1");
  });

  it("never starts a download by hand either", async () => {
    useUpdaterStore.setState({ packageInstall: true, version: "3.6.1" });

    await downloadUpdateNow({ explicit: true });

    expect(downloadUpdate).not.toHaveBeenCalled();
    expect(state().phase).toBe("idle");
  });

  it("still downloads for a copy that updates itself (AppImage, Windows, macOS)", async () => {
    checkForUpdate.mockResolvedValue({ version: "3.6.1", body: null, date: null, package_install: false });
    downloadUpdate.mockResolvedValue({ version: "3.6.1", body: null, date: null, package_install: false });

    await checkForUpdates();

    expect(downloadUpdate).toHaveBeenCalledTimes(1);
    expect(state().phase).toBe("ready");
  });
});
