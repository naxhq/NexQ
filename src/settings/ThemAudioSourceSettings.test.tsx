import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioApp } from "../lib/types";

const ipc = vi.hoisted(() => ({
  support: { supported: true, reason: null } as { supported: boolean; reason: string | null },
  apps: [] as unknown[],
  setThemAudioSource: vi.fn(async (..._args: unknown[]) => {}),
}));

vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-store", () => ({
  load: async () => ({ set: async () => {}, get: async () => undefined, onKeyChange: async () => () => {} }),
}));
vi.mock("../lib/ipc", () => ({
  getPerAppSupport: async () => ipc.support,
  listAudioApps: async () => ipc.apps,
  getThemSourceStatus: async () => null,
  setThemAudioSource: (...args: unknown[]) => ipc.setThemAudioSource(...args),
  syncThemAudioSource: async () => {},
}));

import { ThemAudioSourceSettings } from "./ThemAudioSourceSettings";
import { useConfigStore } from "../stores/configStore";
import { useThemSourceStore } from "../hooks/useThemSource";

const app = (over: Partial<AudioApp>): AudioApp => ({
  exe: "zoom.exe",
  name: "Zoom",
  call_app: true,
  playing: false,
  icon: null,
  ...over,
});

const choice = (name: RegExp) => screen.getByRole("radio", { name });

describe("ThemAudioSourceSettings", () => {
  beforeEach(() => {
    ipc.support = { supported: true, reason: null };
    ipc.apps = [app({}), app({ exe: "chrome.exe", name: "Google Chrome", call_app: false, playing: true })];
    ipc.setThemAudioSource.mockClear();
    useThemSourceStore.setState({ status: null, support: null });
    // a config saved before the setting is the store's default
    useConfigStore.setState({ themAudioSource: { mode: "all" } });
  });
  afterEach(cleanup);

  it("an old config shows All system audio as the choice", async () => {
    render(<ThemAudioSourceSettings />);
    expect(choice(/All system audio/).getAttribute("aria-checked")).toBe("true");
    expect(choice(/Call app \(auto\)/).getAttribute("aria-checked")).toBe("false");
    expect(choice(/A specific app/).getAttribute("aria-checked")).toBe("false");
    await waitFor(() => expect(choice(/Call app \(auto\)/).getAttribute("aria-disabled")).toBeNull());
  });

  it("choosing the call app saves it and applies it", async () => {
    render(<ThemAudioSourceSettings />);
    await waitFor(() => expect(useThemSourceStore.getState().support).not.toBeNull());
    fireEvent.click(choice(/Call app \(auto\)/));
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "call_app_auto" });
    await waitFor(() => expect(ipc.setThemAudioSource).toHaveBeenCalledWith({ mode: "call_app_auto" }, false));
    expect(choice(/Call app \(auto\)/).getAttribute("aria-checked")).toBe("true");
  });

  it("a specific app is picked from the running apps and saved by exe name", async () => {
    render(<ThemAudioSourceSettings />);
    await waitFor(() => expect(useThemSourceStore.getState().support).not.toBeNull());
    fireEvent.click(choice(/A specific app/));
    // choosing "a specific app" alone changes nothing until an app is picked
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "all" });
    const list = await screen.findByRole("radiogroup", { name: "App to listen to" });
    fireEvent.click(await within(list).findByRole("radio", { name: /Google Chrome/ }));
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "app", exe: "chrome.exe", name: "Google Chrome" });
    await waitFor(() =>
      expect(ipc.setThemAudioSource).toHaveBeenCalledWith({ mode: "app", exe: "chrome.exe", name: "Google Chrome" }, false),
    );
  });

  it("the saved app is listed even when it isn't running", async () => {
    useConfigStore.setState({ themAudioSource: { mode: "app", exe: "webex.exe", name: "Webex" } });
    render(<ThemAudioSourceSettings />);
    const list = await screen.findByRole("radiogroup", { name: "App to listen to" });
    const row = within(list).getByRole("radio", { name: /Webex/ });
    expect(row.getAttribute("aria-checked")).toBe("true");
    expect(row.textContent).toContain("Not running");
  });

  it("without Windows 11 the per-app choices are off with the reason, and all system audio stays", async () => {
    ipc.support = { supported: false, reason: "Needs Windows 11" };
    render(<ThemAudioSourceSettings />);
    await waitFor(() => expect(screen.getAllByText("Needs Windows 11").length).toBeGreaterThan(0));
    expect(choice(/Call app \(auto\)/).getAttribute("aria-disabled")).toBe("true");
    expect(choice(/A specific app/).getAttribute("aria-disabled")).toBe("true");
    expect(choice(/All system audio/).getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(choice(/Call app \(auto\)/));
    fireEvent.click(choice(/A specific app/));
    expect(useConfigStore.getState().themAudioSource).toEqual({ mode: "all" });
    expect(screen.queryByRole("radiogroup", { name: "App to listen to" })).toBeNull();
    expect(ipc.setThemAudioSource).not.toHaveBeenCalled();
  });

  it("says the echo reference stays on all system audio and that nothing switches by itself", () => {
    render(<ThemAudioSourceSettings />);
    expect(document.body.textContent).toContain("Echo cancellation keeps using all system audio");
    expect(document.body.textContent).toContain("never switches on its own");
  });
});
