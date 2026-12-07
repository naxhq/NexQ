// The About page names the platform NexQ runs on, not the one it was first written for.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const os = vi.hoisted(() => ({ platform: "linux", arch: "x86_64" }));
vi.mock("@tauri-apps/plugin-os", () => ({ platform: () => os.platform, arch: () => os.arch }));
vi.mock("../lib/ipc", async (orig) => ({
  ...(await orig<typeof import("../lib/ipc")>()),
  getLogInfo: vi.fn(async () => ({ dir: "/logs", file: "/logs/nexq.log", verbose: false })),
  getRecentLogs: vi.fn(async () => ""),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));

import { AboutSettings } from "./AboutSettings";

afterEach(cleanup);

describe("About: platform", () => {
  it.each([
    ["linux", "x86_64", "Linux x64"],
    ["macos", "aarch64", "macOS ARM64"],
    ["windows", "x86_64", "Windows x64"],
  ])("on %s %s it shows %s and the architecture", async (platform, arch, label) => {
    os.platform = platform;
    os.arch = arch;
    render(<AboutSettings />);
    await act(async () => {});
    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText(arch)).toBeTruthy();
  });

  it("never claims Windows on Linux", async () => {
    os.platform = "linux";
    os.arch = "x86_64";
    render(<AboutSettings />);
    await act(async () => {});
    expect(screen.queryByText(/Windows/)).toBeNull();
  });
});
