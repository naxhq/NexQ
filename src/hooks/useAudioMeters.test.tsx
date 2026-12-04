import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";

const calls: string[] = [];
let finishStart: () => void = () => {};

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("../lib/ipc", () => ({
  startDeviceMonitor: () =>
    new Promise<void>((resolve) => {
      calls.push("start sent");
      finishStart = () => {
        calls.push("start done");
        resolve();
      };
    }),
  stopDeviceMonitor: async () => {
    calls.push("stop sent");
  },
}));

import { useAudioMeters } from "./useAudioMeters";

describe("useAudioMeters", () => {
  it("sends the stop only after a start that is still running, so the monitor can't stay on", async () => {
    const { unmount } = renderHook(() => useAudioMeters());
    await vi.waitFor(() => expect(calls).toEqual(["start sent"]));
    // The screen closes while the start is still on its way.
    unmount();
    await Promise.resolve();
    expect(calls).toEqual(["start sent"]);
    finishStart();
    await vi.waitFor(() => expect(calls).toEqual(["start sent", "start done", "stop sent"]));
  });
});
