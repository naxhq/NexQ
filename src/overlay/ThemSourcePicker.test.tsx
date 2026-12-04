import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioApp, PerAppSupport, ThemSourceStatus } from "../lib/types";

const listeners = vi.hoisted(() => ({ map: new Map<string, Set<(e: { payload: unknown }) => void>>() }));
const ipc = vi.hoisted(() => ({
  support: { supported: true, reason: null } as { supported: boolean; reason: string | null },
  apps: [] as unknown[],
  status: null as unknown,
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
  getPerAppSupport: async () => ipc.support,
  listAudioApps: async () => ipc.apps,
  getThemSourceStatus: async () => ipc.status,
  setThemAudioSource: (...args: unknown[]) => ipc.setThemAudioSource(...args),
}));

import { ThemSourcePicker } from "./ThemSourcePicker";
import { useConfigStore } from "../stores/configStore";
import { useThemSourceStore } from "../hooks/useThemSource";

const emit = (name: string, payload: unknown) =>
  act(() => listeners.map.get(name)?.forEach((cb) => (cb as (e: { payload: unknown }) => void)({ payload })));

const app = (over: Partial<AudioApp>): AudioApp => ({
  exe: "zoom.exe",
  name: "Zoom",
  call_app: true,
  playing: false,
  icon: null,
  ...over,
});

const status = (over: Partial<ThemSourceStatus>): ThemSourceStatus => ({
  mode: "app",
  state: "capturing",
  app_name: "Zoom",
  exe: "zoom.exe",
  note: null,
  meeting_only: false,
  ...over,
});

async function openPicker() {
  const chip = await screen.findByRole("button", { name: /Them listens to/ });
  fireEvent.click(chip);
  return screen.findByRole("dialog", { name: "What Them listens to" });
}

describe("ThemSourcePicker", () => {
  beforeEach(() => {
    listeners.map.clear();
    ipc.support = { supported: true, reason: null } satisfies PerAppSupport;
    ipc.apps = [
      app({}),
      app({ exe: "teams.exe", name: "Microsoft Teams", icon: "data:image/png;base64,AAAA" }),
      app({ exe: "spotify.exe", name: "Spotify", call_app: false, playing: true }),
    ];
    ipc.status = null;
    ipc.setThemAudioSource.mockClear();
    useThemSourceStore.setState({ status: null, support: null });
    useConfigStore.setState({ themAudioSource: { mode: "all" } });
  });
  afterEach(cleanup);

  it("shows all system audio by default and lists the call apps and apps playing audio with their icons", async () => {
    render(<ThemSourcePicker />);
    expect(await screen.findByRole("button", { name: /Them listens to: Listening to: All sound from this PC/ })).toBeTruthy();
    const dialog = await openPicker();
    await waitFor(() => expect(within(dialog).getByRole("radio", { name: /Spotify/ })).toBeTruthy());
    const names = within(dialog).getAllByRole("radio").map((r) => r.textContent);
    expect(names[0]).toContain("All sound from this PC");
    expect(names[1]).toContain("Call app, found automatically");
    expect(names.slice(2).map((n) => n?.replace(/Playing|✓/g, "").trim())).toEqual(["Zoom", "Microsoft Teams", "Spotify"]);
    expect(within(dialog).getByRole("radio", { name: /All sound from this PC/ }).getAttribute("aria-checked")).toBe("true");
    // a real icon is shown when the backend sent one
    expect(dialog.querySelector("img[src='data:image/png;base64,AAAA']")).not.toBeNull();
    // the apps playing audio are marked, and the list says it is for this meeting
    expect(within(dialog).getByRole("radio", { name: /Spotify/ }).textContent).toContain("Playing");
    expect(dialog.textContent).toContain("this meeting only");
  });

  it("switching to an app is for this meeting only, by exe name", async () => {
    render(<ThemSourcePicker />);
    const dialog = await openPicker();
    fireEvent.click(await within(dialog).findByRole("radio", { name: /Microsoft Teams/ }));
    await waitFor(() =>
      expect(ipc.setThemAudioSource).toHaveBeenCalledWith({ mode: "app", exe: "teams.exe", name: "Microsoft Teams" }, true),
    );
    // the saved setting is not changed by a switch made in the meeting
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "all" });
  });

  it("picking the source already in use does nothing", async () => {
    render(<ThemSourcePicker />);
    const dialog = await openPicker();
    fireEvent.click(within(dialog).getByRole("radio", { name: /All sound from this PC/ }));
    expect(ipc.setThemAudioSource).not.toHaveBeenCalled();
  });

  it("without Windows 11 the per-app options are off and say why, all system audio still works", async () => {
    ipc.support = { supported: false, reason: "Needs Windows 11" };
    render(<ThemSourcePicker />);
    const dialog = await openPicker();
    const auto = await within(dialog).findByRole("radio", { name: /Call app, found automatically/ });
    await waitFor(() => expect(auto.getAttribute("aria-disabled")).toBe("true"));
    expect(auto.textContent).toContain("Needs Windows 11");
    const zoom = await within(dialog).findByRole("radio", { name: /Zoom/ });
    expect(zoom.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(zoom);
    fireEvent.click(auto);
    expect(ipc.setThemAudioSource).not.toHaveBeenCalled();
  });

  it("the chip follows the backend: the app being heard, or all audio when no call was found", async () => {
    render(<ThemSourcePicker />);
    await screen.findByRole("button", { name: /Them listens to/ });
    await waitFor(() => expect(listeners.map.get("them_source_status")?.size).toBe(1));
    emit("them_source_status", status({}));
    expect(screen.getByRole("button", { name: /Listening to Zoom only/ }).textContent).toContain("Zoom");

    emit("them_source_status", status({ mode: "call_app_auto", state: "all", app_name: null, exe: null, note: "No call detected, so all system audio is captured" }));
    const chip = screen.getByRole("button", { name: /Them listens to/ });
    expect(chip.textContent).toContain("All sound");
    expect(chip.getAttribute("aria-label")).toContain("No call detected");
    // Windows would draw a native title in a screen share
    expect(chip.hasAttribute("title")).toBe(false);

    emit("them_source_status", status({ state: "no_audio" }));
    expect(screen.getByRole("button", { name: /No audio from Zoom/ })).toBeTruthy();

    // capture stopped: back to the saved choice
    emit("audio_capture_stopped", null);
    expect(screen.getByRole("button", { name: /Listening to: All sound from this PC/ })).toBeTruthy();
  });

  it("on a microphone the chip says so and points to Settings instead of offering apps", async () => {
    useConfigStore.setState({
      meetingAudioConfig: {
        you: { role: "You", device_id: "default", is_input_device: true, stt_provider: "web_speech" },
        them: { role: "Them", device_id: "default", is_input_device: true, stt_provider: "parakeet_tdt" },
        recording_enabled: false,
        preset_name: null,
      },
    });
    try {
      render(<ThemSourcePicker />);
      const chip = await screen.findByRole("button", { name: /Them listens to: Them is on a microphone/ });
      expect(chip.textContent).toContain("Microphone");
      fireEvent.click(chip);
      const dialog = await screen.findByRole("dialog", { name: "What Them listens to" });
      expect(within(dialog).queryAllByRole("radio")).toHaveLength(0);
      expect(dialog.textContent).toContain("Change it in Settings");
    } finally {
      useConfigStore.setState({ meetingAudioConfig: null });
    }
  });

  it("a window opening mid-meeting asks for the status it missed", async () => {
    ipc.status = status({ state: "no_audio" });
    render(<ThemSourcePicker />);
    expect(await screen.findByRole("button", { name: /No audio from Zoom/ })).toBeTruthy();
  });

  it("works from the keyboard: arrows move, Enter chooses, Escape closes", async () => {
    render(<ThemSourcePicker />);
    const chip = await screen.findByRole("button", { name: /Them listens to/ });
    fireEvent.keyDown(chip, { key: "Enter" });
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("radio", { name: /Spotify/ })).toBeTruthy());
    const all = within(dialog).getByRole("radio", { name: /All sound from this PC/ });
    await waitFor(() => expect(document.activeElement).toBe(all));
    fireEvent.keyDown(all, { key: "ArrowDown" });
    const auto = within(dialog).getByRole("radio", { name: /Call app, found automatically/ });
    await waitFor(() => expect(document.activeElement).toBe(auto));
    fireEvent.keyDown(auto, { key: "Enter" });
    await waitFor(() => expect(ipc.setThemAudioSource).toHaveBeenCalledWith({ mode: "call_app_auto" }, true));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
