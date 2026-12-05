import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";

const bus = vi.hoisted(() => ({ handlers: [] as Array<(e: { payload: unknown }) => void>, off: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (_name: string, h: (e: { payload: unknown }) => void) => {
    bus.handlers.push(h);
    return bus.off;
  },
  emit: async () => {},
}));
vi.mock("@tauri-apps/plugin-store", () => ({ load: async () => ({ get: async () => undefined, set: async () => {} }) }));

import { useWorkspaceOpenRequests } from "./useWorkspaceOpenRequests";
import { useMeetingStore } from "../stores/meetingStore";

function Host({ on }: { on: boolean }) {
  useWorkspaceOpenRequests(on);
  return null;
}

beforeEach(() => {
  bus.handlers.length = 0;
  bus.off.mockClear();
  useMeetingStore.setState({ currentView: "launcher", selectedMeetingId: null, selectedMeetingMoment: null });
});
afterEach(() => vi.restoreAllMocks());

const flush = () => act(async () => void (await Promise.resolve()));

describe("the launcher answers open requests for as long as it lives", () => {
  it("opens a meeting asked for by the meeting window (the event from another window)", async () => {
    render(<Host on />);
    await flush();
    act(() => bus.handlers[0]({ payload: { kind: "transcript", ref_id: "m-old", sub_ref: null, start_ms: 5000 } }));
    expect(useMeetingStore.getState().selectedMeetingId).toBe("m-old");
    expect(useMeetingStore.getState().selectedMeetingMoment?.ms).toBe(5000);
  });

  it("leaves Settings first, so the target is not opened out of sight", async () => {
    useMeetingStore.setState({ currentView: "settings" });
    render(<Host on />);
    await flush();
    act(() => bus.handlers[0]({ payload: { kind: "transcript", ref_id: "m-old", sub_ref: null, start_ms: null } }));
    expect(useMeetingStore.getState().currentView).toBe("launcher");
    expect(useMeetingStore.getState().selectedMeetingId).toBe("m-old");
  });

  it("answers a chat answer's request from this window too", async () => {
    render(<Host on />);
    await flush();
    act(() => void window.dispatchEvent(new CustomEvent("nexq:workspace_open", { detail: { kind: "meeting", meetingId: "m7" } })));
    expect(useMeetingStore.getState().selectedMeetingId).toBe("m7");
  });

  it("listens in no other window, and lets go when it goes", async () => {
    const { unmount } = render(<Host on={false} />);
    await flush();
    expect(bus.handlers).toHaveLength(0);
    act(() => void window.dispatchEvent(new CustomEvent("nexq:workspace_open", { detail: { kind: "meeting", meetingId: "m7" } })));
    expect(useMeetingStore.getState().selectedMeetingId).toBeNull();
    unmount();
    const second = render(<Host on />);
    await flush();
    second.unmount();
    expect(bus.off).toHaveBeenCalled();
  });
});
