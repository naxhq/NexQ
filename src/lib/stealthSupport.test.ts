import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ipc = vi.hoisted(() => ({ getStealthSupport: vi.fn() }));
vi.mock("./ipc", () => ({ getStealthSupport: () => ipc.getStealthSupport() }));
const os = vi.hoisted(() => ({ linux: true }));
vi.mock("./shortcutLabel", () => ({ isLinuxPlatform: () => os.linux }));

import { loadStealthSupport, resetStealthSupportForTests, stealthSupported, useStealthSupported } from "./stealthSupport";

const answer = (supported: boolean) => ({ supported, note: null, note_code: null });

describe("stealthSupported", () => {
  beforeEach(() => {
    resetStealthSupportForTests();
    ipc.getStealthSupport.mockReset();
    os.linux = true;
  });
  afterEach(() => resetStealthSupportForTests());

  it("is always on for Windows and macOS, without asking", async () => {
    os.linux = false;
    expect(stealthSupported()).toBe(true);
    await loadStealthSupport();
    expect(ipc.getStealthSupport).not.toHaveBeenCalled();
  });

  it("on Linux, is off until the backend says this desktop can (KDE Plasma 6.6+)", async () => {
    ipc.getStealthSupport.mockResolvedValue(answer(true));
    expect(stealthSupported()).toBe(false);
    await loadStealthSupport();
    expect(stealthSupported()).toBe(true);
  });

  it("on Linux, stays off where the desktop can't (GNOME, X11) or the backend doesn't answer", async () => {
    ipc.getStealthSupport.mockResolvedValue(answer(false));
    await loadStealthSupport();
    expect(stealthSupported()).toBe(false);

    resetStealthSupportForTests();
    ipc.getStealthSupport.mockRejectedValue(new Error("no backend"));
    await loadStealthSupport();
    expect(stealthSupported()).toBe(false);
  });

  it("asks the backend once", async () => {
    ipc.getStealthSupport.mockResolvedValue(answer(true));
    await Promise.all([loadStealthSupport(), loadStealthSupport()]);
    await loadStealthSupport();
    expect(ipc.getStealthSupport).toHaveBeenCalledTimes(1);
  });

  it("re-renders a component once the backend answers", async () => {
    let resolve!: (v: ReturnType<typeof answer>) => void;
    ipc.getStealthSupport.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => useStealthSupported());
    expect(result.current).toBe(false);
    await act(async () => resolve(answer(true)));
    expect(result.current).toBe(true);
  });
});
