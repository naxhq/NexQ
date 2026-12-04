import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ThemSourceStatus } from "../lib/types";

const listeners = vi.hoisted(() => ({ map: new Map<string, Set<(e: { payload: unknown }) => void>>() }));
const ipc = vi.hoisted(() => ({
  setThemAudioSource: vi.fn(async (..._args: unknown[]) => {}),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, cb: (e: { payload: unknown }) => void) => {
    if (!listeners.map.has(name)) listeners.map.set(name, new Set());
    listeners.map.get(name)!.add(cb);
    return () => listeners.map.get(name)!.delete(cb);
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", () => ({
  getPerAppSupport: async () => ({ supported: true, reason: null }),
  listAudioApps: async () => [],
  getThemSourceStatus: async () => null,
  setThemAudioSource: (...args: unknown[]) => ipc.setThemAudioSource(...args),
}));

import { ThemSourceNotice } from "./ThemSourceNotice";
import { useThemSourceStore } from "../hooks/useThemSource";

const emit = (name: string, payload: unknown) =>
  act(() => listeners.map.get(name)?.forEach((cb) => (cb as (e: { payload: unknown }) => void)({ payload })));

const status = (over: Partial<ThemSourceStatus>): ThemSourceStatus => ({
  mode: "app",
  state: "capturing",
  app_name: "Zoom",
  exe: "zoom.exe",
  note: null,
  meeting_only: false,
  ...over,
});

describe("ThemSourceNotice", () => {
  beforeEach(() => {
    listeners.map.clear();
    ipc.setThemAudioSource.mockClear();
    useThemSourceStore.setState({ status: null, support: null });
  });
  afterEach(cleanup);

  const ready = () => waitFor(() => expect(listeners.map.get("them_source_status")?.size).toBe(1));

  it("shows nothing while the app is heard, or when everything is captured", async () => {
    const { container } = render(<ThemSourceNotice />);
    await ready();
    expect(container.textContent).toBe("");
    emit("them_source_status", status({ state: "capturing" }));
    expect(container.textContent).toBe("");
    emit("them_source_status", status({ mode: "call_app_auto", state: "all", app_name: null, exe: null, note: "No call detected" }));
    expect(container.textContent).toBe("");
  });

  it("says no audio from the app, and the button switches to all system audio for this meeting", async () => {
    render(<ThemSourceNotice />);
    await ready();
    emit("them_source_status", status({ state: "no_audio" }));
    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain("No audio from Zoom");
    fireEvent.click(screen.getByRole("button", { name: "Use all sound from this PC" }));
    await waitFor(() => expect(ipc.setThemAudioSource).toHaveBeenCalledWith({ mode: "all" }, true));
  });

  it("never switches by itself", async () => {
    render(<ThemSourceNotice />);
    await ready();
    emit("them_source_status", status({ state: "closed" }));
    expect(screen.getByRole("status").textContent).toContain("Zoom isn't running");
    expect(ipc.setThemAudioSource).not.toHaveBeenCalled();
  });

  it("goes away when sound returns, and comes back if it goes quiet again", async () => {
    render(<ThemSourceNotice />);
    await ready();
    emit("them_source_status", status({ state: "no_audio" }));
    expect(screen.queryByRole("status")).not.toBeNull();
    emit("them_source_status", status({ state: "capturing" }));
    expect(screen.queryByRole("status")).toBeNull();
    emit("them_source_status", status({ state: "no_audio" }));
    expect(screen.queryByRole("status")).not.toBeNull();
  });

  it("can be dismissed, and a different problem is news again", async () => {
    render(<ThemSourceNotice />);
    await ready();
    emit("them_source_status", status({ state: "no_audio" }));
    fireEvent.click(screen.getByRole("button", { name: /Dismiss/ }));
    expect(screen.queryByRole("status")).toBeNull();
    emit("them_source_status", status({ state: "closed" }));
    expect(screen.queryByRole("status")).not.toBeNull();
  });

  it("clears when the capture stops", async () => {
    render(<ThemSourceNotice />);
    await ready();
    emit("them_source_status", status({ state: "no_audio" }));
    emit("audio_capture_stopped", null);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
